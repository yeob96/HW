package com.gongmae.backend.config;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Duration;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.common.RateWindow;
import com.gongmae.backend.member.AdminAccess;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 시세·매물을 통째로 긁어 가거나 마구 두드리는 접근을 막는다. 사람이 쓰는 속도로는 닿지 않게 넉넉히 잡았다.
 *
 * <ul>
 *   <li>수집 로봇이라고 밝힌 것은 API 를 부르지 못한다 (hw_fnd/public/robots.txt 와 같은 뜻)</li>
 *   <li>1분에 부르는 수 — 로그인했으면 회원마다, 아니면 IP 마다</li>
 *   <li>하루에 여는 서로 다른 집·시군구 수 — 느리게 전부 훑는 것을 막는다</li>
 *   <li>로그인·가입 시도 수</li>
 * </ul>
 *
 * <p>서버 한 대의 메모리에서 센다. 회선을 가득 채우는 공격(DDoS)은 여기까지 오기 전에, 앞단(클라우드 방화벽·CDN)에서 막아야 한다.
 */
@Configuration
@ConditionalOnProperty(name = "app.guard.enabled", havingValue = "true", matchIfMissing = true)
class AccessGuard implements WebMvcConfigurer {

	/** 긁어 가는 로봇·도구가 스스로 밝히는 이름 */
	private static final Pattern ROBOT = Pattern.compile(
			"GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai|CCBot|Bytespider|PerplexityBot|Perplexity-User"
					+ "|Amazonbot|meta-external|Applebot|cohere-ai|Diffbot|DataForSeoBot|SemrushBot|AhrefsBot|MJ12bot|PetalBot"
					+ "|Scrapy|python-requests|python-httpx|aiohttp|Go-http-client|libwww-perl|HeadlessChrome",
			Pattern.CASE_INSENSITIVE);
	/** 한 곳을 자세히 보는 주소 */
	private static final Pattern PLACE = Pattern
			.compile("/api/(complexes|listings|auction-items|rental-notices|presales?)/([^/]+)(/.*)?");
	private static final Pattern REGION = Pattern.compile("/api/regions/(\\d{5})/.*");
	private static final Pattern SIGN_IN = Pattern.compile("/api/auth/(login|signup)");
	/** 따로 한도를 두는 곳 — 많은 회원이 한 AI 회사의 IP 로 들어온다 */
	private static final String AI = "/api/ai/";
	private static final int MAX_VISITORS = 50_000;

	/** 한 사람이 오늘 연 서로 다른 집·시군구 */
	private static final class Today {
		private final LocalDate day = LocalDate.now();
		private final Set<String> places = new HashSet<>();
		private final Set<String> regions = new HashSet<>();
	}

	private final int places;
	private final int regions;
	private final RateWindow<String> calls;
	private final RateWindow<String> signIns;
	private final ConcurrentHashMap<String, Today> visitors = new ConcurrentHashMap<>();

	AccessGuard(@Value("${app.guard.calls-per-minute:600}") int calls,
			@Value("${app.guard.sign-ins-per-minute:20}") int signIns,
			@Value("${app.guard.places-per-day:600}") int places,
			@Value("${app.guard.regions-per-day:100}") int regions) {
		this.calls = new RateWindow<>(calls, Duration.ofMinutes(1));
		this.signIns = new RateWindow<>(signIns, Duration.ofMinutes(1));
		this.places = places;
		this.regions = regions;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new HandlerInterceptor() {
			@Override
			public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
				check(request, response, AdminAccess.currentMemberId());
				return true;
			}
		}).addPathPatterns("/api/**").order(-10);
	}

	void check(HttpServletRequest request, HttpServletResponse response, UUID member) {
		String path = request.getRequestURI();
		String ip = network(request.getRemoteAddr());
		// ip 가 null 이면 같은 PC·내부망 (개발, 또는 앞단이 실제 IP 를 넘기지 않는 구성) — 모두를 한 사람으로 보고 막지 않게 센다
		if (path.startsWith(AI) || ip == null) {
			return;
		}
		String agent = request.getHeader(HttpHeaders.USER_AGENT);
		if (agent != null && ROBOT.matcher(agent).find()) {
			throw new ApiException(ErrorCode.FORBIDDEN, "자동 수집은 허용하지 않아요.");
		}
		if (SIGN_IN.matcher(path).matches() && !signIns.allow(ip)) {
			throw tooMany(response, 60, "로그인 시도가 너무 많아요. 1분 뒤에 다시 해 주세요.");
		}
		String who = member == null ? ip : member.toString();
		if (!calls.allow(who)) {
			throw tooMany(response, 60, "잠시 요청이 너무 많았어요. 1분 뒤에 다시 해 주세요.");
		}
		if (!today(who, path)) {
			// 손님은 회사·통신사에서 여럿이 한 IP 를 쓰기도 한다 — 로그인하면 자기 몫으로 이어서 본다
			throw tooMany(response, 3_600, member == null ? "오늘 이 인터넷 주소에서 너무 많은 집을 열었어요. 로그인하면 이어서 볼 수 있어요."
					: "오늘 볼 수 있는 만큼 다 봤어요. 내일 다시 볼 수 있어요.");
		}
	}

	/** 처음 여는 곳이면 적고, 한도를 넘으면 false. 이미 연 곳은 몇 번이든 다시 볼 수 있다 */
	private boolean today(String who, String path) {
		Matcher region = REGION.matcher(path);
		Matcher place = PLACE.matcher(path);
		boolean isRegion = region.matches();
		if (!isRegion && !place.matches()) {
			return true;
		}
		LocalDate now = LocalDate.now();
		if (visitors.size() > MAX_VISITORS) {
			visitors.values().removeIf(t -> !t.day.equals(now) || t.places.size() + t.regions.size() < 5);
		}
		boolean[] ok = { true };
		visitors.compute(who, (k, t) -> {
			Today seen = t == null || !t.day.equals(now) ? new Today() : t;
			Set<String> set = isRegion ? seen.regions : seen.places;
			String key = isRegion ? region.group(1) : place.group(1) + place.group(2);
			if (!set.contains(key)) {
				ok[0] = set.size() < (isRegion ? regions : places);
				if (ok[0]) {
					set.add(key);
				}
			}
			return seen;
		});
		return ok[0];
	}

	private static ApiException tooMany(HttpServletResponse response, int seconds, String message) {
		response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(seconds));
		return new ApiException(ErrorCode.TOO_MANY_REQUESTS, message);
	}

	/** 바깥에서 온 IP. IPv6 는 한 집이 통째로 받는 /64 로 묶는다. 안쪽 주소면 null */
	static String network(String address) {
		try {
			InetAddress ip = InetAddress.getByName(address);
			if (ip.isLoopbackAddress() || ip.isSiteLocalAddress() || ip.isLinkLocalAddress() || ip.isAnyLocalAddress()) {
				return null;
			}
			if (!(ip instanceof Inet6Address)) {
				return ip.getHostAddress();
			}
			byte[] b = ip.getAddress();
			StringBuilder s = new StringBuilder("6");
			for (int i = 0; i < 8; i++) {
				s.append(':').append(b[i] & 0xff);
			}
			return s.toString();
		} catch (UnknownHostException e) {
			return address;
		}
	}
}
