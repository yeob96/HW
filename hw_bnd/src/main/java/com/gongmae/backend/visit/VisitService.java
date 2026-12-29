package com.gongmae.backend.visit;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 방문 통계 — 화면이 보낸 것을 쌓고, 관리자에게 날짜·화면·들어온 곳별로 묶어 준다.
 * 방문자 번호가 하루마다 바뀌므로 여러 날의 방문자는 '날마다 센 방문자의 합'이다.
 */
@Service
public class VisitService {

	/** 한 화면에 머문 시간의 상한(초) — 켜 두고 잊은 화면 하나가 평균을 끌어올리지 않게 */
	static final int MAX_STAY = 1_800;
	/** 이보다 짧으면(초) 금방 나간 것 */
	static final int QUICK = 10;
	private static final int KEEP_DAYS = 365;
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final Pattern PAGE = Pattern.compile("(/[a-z]{1,15}|/:id){1,3}");
	private static final Pattern HOST = Pattern.compile("[a-z0-9.-]{1,60}");
	private static final List<String> DEVICES = List.of("PHONE", "TABLET", "PC");

	/**
	 * 화면 하나를 본 것. 열 때와 떠날 때(또는 가릴 때) 같은 번호로 보낸다.
	 *
	 * @param seconds 지금까지 머문 시간
	 */
	public record Hit(UUID id, UUID visitor, String page, Integer seconds, boolean entry, boolean returning,
			String device, String source) {
	}

	public record Day(LocalDate day, long views, long visitors, long staySeconds) {
	}

	/** @param quick 10초 안에 나간 횟수, entries 그날 처음 연 화면이었던 횟수 */
	public record PageStat(String page, long views, long visitors, long staySeconds, long quick, long entries) {
	}

	/** 이름마다 방문자 수 — 이름이 null 이면 바로 들어온 것 */
	public record Share(String name, long visitors) {
	}

	/** @param onePage 화면 하나만 보고 나간 방문자, returning 전에도 온 적 있는 방문자 */
	public record Total(long visitors, long views, long staySeconds, long onePage, long returning) {
	}

	/**
	 * @param before    바로 앞의 같은 길이 — 그때 아직 세기 전이었으면 null
	 * @param firstDay  세기 시작한 날. 아직 아무도 안 왔으면 null
	 * @param dailyLimit 하루에 쌓는 최대 줄 수, full 오늘 거기에 닿았는지
	 */
	public record Stats(LocalDate from, LocalDate to, LocalDate firstDay, Total total, Total before, List<Day> days,
			List<PageStat> pages, List<Share> sources, List<Share> devices, int dailyLimit, boolean full) {
	}

	private final PageVisitRepository visits;
	private final int dailyLimit;
	private LocalDate countingDay;
	private int counted;

	VisitService(PageVisitRepository visits, @Value("${app.visits.daily-limit:50000}") int dailyLimit) {
		this.visits = visits;
		this.dailyLimit = dailyLimit;
	}

	/** 형식이 이상하면 조용히 버린다 — 통계 때문에 화면에 오류를 띄울 일은 없다 */
	void record(Hit hit) {
		if (hit == null || hit.id() == null || hit.visitor() == null || hit.page() == null || hit.page().length() > 40
				|| !PAGE.matcher(hit.page()).matches() || !DEVICES.contains(hit.device())) {
			return;
		}
		int seconds = hit.seconds() == null ? 0 : Math.clamp(hit.seconds(), 0, MAX_STAY);
		if (seconds > 0 && visits.stay(hit.id(), seconds) > 0) {
			return;
		}
		LocalDate today = LocalDate.now(KST);
		if (!room(today)) {
			return;
		}
		String source = hit.entry() && hit.source() != null && HOST.matcher(hit.source()).matches() ? hit.source() : null;
		try {
			visits.saveAndFlush(new PageVisit(hit.id(), today, hit.visitor(), hit.page(), seconds, hit.entry(),
					hit.returning(), hit.device(), source));
		} catch (DataIntegrityViolationException e) {
			// 연 것과 떠난 것이 거의 함께 와서 다른 요청이 먼저 만들었다
			visits.stay(hit.id(), seconds);
		}
	}

	/** 누가 거짓 방문을 쏟아부어도 디스크(20GB)를 채우지 못하게 — 서버를 다시 켜면 0 부터 센다 */
	private synchronized boolean room(LocalDate today) {
		if (!today.equals(countingDay)) {
			countingDay = today;
			counted = 0;
		}
		return counted < dailyLimit && ++counted > 0;
	}

	private synchronized boolean full() {
		return LocalDate.now(KST).equals(countingDay) && counted >= dailyLimit;
	}

	/** @param length 오늘까지 며칠 */
	@Transactional(readOnly = true)
	public Stats stats(int length) {
		LocalDate to = LocalDate.now(KST);
		LocalDate from = to.minusDays(length - 1L);
		LocalDate firstDay = visits.firstDay();
		LocalDate beforeTo = from.minusDays(1);
		LocalDate beforeFrom = from.minusDays(length);
		List<Day> days = days(from, to);
		return new Stats(from, to, firstDay, total(days, from, to),
				// 앞 기간의 중간부터 세기 시작했으면 견주는 뜻이 없다
				firstDay == null || firstDay.isAfter(beforeFrom) ? null
						: total(days(beforeFrom, beforeTo), beforeFrom, beforeTo),
				days,
				visits.byPage(from, to, QUICK).stream().map(r -> new PageStat((String) r[0], number(r[1]), number(r[2]),
						number(r[3]), number(r[4]), number(r[5]))).toList(),
				shares(visits.bySource(from, to)), shares(visits.byDevice(from, to)), dailyLimit, full());
	}

	private List<Day> days(LocalDate from, LocalDate to) {
		return visits.byDay(from, to).stream()
				.map(r -> new Day((LocalDate) r[0], number(r[1]), number(r[2]), number(r[3]))).toList();
	}

	private Total total(List<Day> days, LocalDate from, LocalDate to) {
		return new Total(days.stream().mapToLong(Day::visitors).sum(), days.stream().mapToLong(Day::views).sum(),
				days.stream().mapToLong(Day::staySeconds).sum(), visits.onePage(from, to), visits.returning(from, to));
	}

	private static List<Share> shares(List<Object[]> rows) {
		return rows.stream().map(r -> new Share((String) r[0], number(r[1]))).toList();
	}

	private static long number(Object value) {
		return value == null ? 0 : ((Number) value).longValue();
	}

	/** 1년 지난 것은 지운다 — 하루 한 번, 그리고 서버를 켤 때 (예약 작업을 꺼 둔 서버에서도 기간을 지키게) */
	@EventListener(ApplicationReadyEvent.class)
	@Scheduled(cron = "0 50 4 * * *", zone = "Asia/Seoul")
	void sweep() {
		visits.deleteBefore(LocalDate.now(KST).minusDays(KEEP_DAYS));
	}
}
