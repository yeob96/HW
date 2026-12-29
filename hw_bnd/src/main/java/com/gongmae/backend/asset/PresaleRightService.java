package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.asset.AssetMath.Money;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.property.PropertyLocator;
import com.gongmae.backend.realestate.PresaleRightValuer;
import com.gongmae.backend.realestate.PresaleRightValuer.Deal;
import com.gongmae.backend.realestate.PresaleRightValuer.Nearby;

/** 가진 분양권 — 낸 돈·중도금 대출 이자와 분양가 대비 지금 시세. 동의 확인은 {@link AssetService} 가 한다 */
@Service
public class PresaleRightService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final int MAX_RIGHTS = 10;
	private static final int MAX_PAYMENTS = 40;

	/** 화면이 보내는 한 건. 비운 옵션비·웃돈은 0, 비운 이자 방식은 이자후불제 */
	public record Input(String name, String noticeNo, String address, Double areaM2, String unit, LocalDate moveInOn,
			Long basePrice, Long optionPrice, Long premium, Double loanRate, PresaleRight.InterestMode interestMode,
			Long manualValue, String memo, List<PaymentInput> payments) {
	}

	/** @param loan 이 가운데 대출로 내는 돈. 비우면 0 */
	public record PaymentInput(PresalePayment.Kind kind, LocalDate dueOn, Long amount, Long loan) {
	}

	/** 시세를 어디서 가져왔는지 */
	public enum Basis {
		/** 직접 적은 값 */
		MANUAL,
		/** 이 단지의 분양권 전매 실거래 */
		RIGHT_TRADE,
		/** 주변 새 아파트로 어림 */
		NEARBY,
		/** 알 수 없음 */
		NONE
	}

	/** 뜻은 {@link PresaleRightValuer.Quote} 와 같다 */
	public record Price(Long price, Basis basis, int count, List<Deal> deals, List<Nearby> nearby) {
	}

	/**
	 * @param baseGain    분양가와 견준 지금 시세. 시세를 모르면 null
	 * @param baseGainPct 분양가 대비 비율(%)
	 */
	public record Item(PresaleRight right, Price price, PresaleMath.Status status, Money money, Long baseGain,
			Double baseGainPct) {
	}

	private final PresaleRightRepository rights;
	private final PropertyLocator locator;
	private final PresaleRightValuer valuer;

	public PresaleRightService(PresaleRightRepository rights, PropertyLocator locator, PresaleRightValuer valuer) {
		this.rights = rights;
		this.locator = locator;
		this.valuer = valuer;
	}

	List<Item> items(UUID memberId) {
		LocalDate today = LocalDate.now(KST);
		return rights.findByMemberIdOrderByMoveInOnAscCreatedAtAsc(memberId).stream().map(r -> item(r, today)).toList();
	}

	int count(UUID memberId) {
		return (int) rights.countByMemberId(memberId);
	}

	@Transactional
	void deleteAll(UUID memberId) {
		rights.deleteByMemberId(memberId);
	}

	@Transactional
	Item create(UUID memberId, Input input) {
		if (rights.countByMemberId(memberId) >= MAX_RIGHTS) {
			throw ApiException.badRequest("분양권은 " + MAX_RIGHTS + "건까지 적을 수 있어요.");
		}
		return save(new PresaleRight(memberId), input);
	}

	@Transactional
	Item update(UUID memberId, UUID id, Input input) {
		return save(mine(memberId, id), input);
	}

	@Transactional
	void delete(UUID memberId, UUID id) {
		rights.delete(mine(memberId, id));
	}

	/** 내 것만. 남의 것이면 있다는 것도 알리지 않는다 */
	private PresaleRight mine(UUID memberId, UUID id) {
		return rights.findByIdAndMemberId(id, memberId)
				.orElseThrow(() -> ApiException.notFound("분양권을 찾지 못했어요."));
	}

	private Item save(PresaleRight target, Input raw) {
		Input in = check(raw);
		target.apply(in, locator.site(in.address()));
		return item(rights.save(target), LocalDate.now(KST));
	}

	private Item item(PresaleRight r, LocalDate today) {
		Price price = price(r);
		PresaleMath.Status status = PresaleMath.status(r, today);
		Long gain = price.price() == null ? null : price.price() - r.getBasePrice();
		return new Item(r, price, status, PresaleMath.money(r, status, price.price()), gain,
				gain == null ? null : Math.round(gain * 1000.0 / r.getBasePrice()) / 10.0);
	}

	private Price price(PresaleRight r) {
		if (r.getManualValue() != null) {
			return new Price(r.getManualValue(), Basis.MANUAL, 0, List.of(), List.of());
		}
		PresaleRightValuer.Quote q = valuer.value(r.getLawdCd(), r.getName(), r.getAddress(), r.getLat(), r.getLng(),
				r.getAreaM2());
		return new Price(q.price(), Basis.valueOf(q.basis().name()), q.count(), q.deals(), q.nearby());
	}

	static Input check(Input in) {
		Long base = InputCheck.money(in.basePrice(), "분양가");
		if (base == null || base == 0) {
			throw ApiException.badRequest("분양가를 입력해 주세요.");
		}
		LocalDate moveIn = date(in.moveInOn(), "입주 예정일");
		List<PaymentInput> payments = in.payments() == null ? List.of() : in.payments().stream()
				.map(PresaleRightService::check).toList();
		if (payments.isEmpty()) {
			throw ApiException.badRequest("계약금부터 잔금까지 내는 일정을 적어 주세요.");
		}
		if (payments.size() > MAX_PAYMENTS) {
			throw ApiException.badRequest("내는 일정은 " + MAX_PAYMENTS + "번까지 적을 수 있어요.");
		}
		return new Input(InputCheck.required(in.name(), 100, "단지 이름"), InputCheck.text(in.noticeNo(), 20, "공고 번호"),
				InputCheck.required(in.address(), 200, "주소"),
				InputCheck.required(InputCheck.range(in.areaM2(), 1, 1_000, "전용면적"), "전용면적"),
				InputCheck.text(in.unit(), 40, "동·호"), moveIn, base,
				AssetMath.orZero(InputCheck.money(in.optionPrice(), "옵션비")),
				AssetMath.orZero(InputCheck.money(in.premium(), "웃돈")),
				InputCheck.range(in.loanRate(), 0, 30, "금리"),
				in.interestMode() == null ? PresaleRight.InterestMode.DEFERRED : in.interestMode(),
				InputCheck.money(in.manualValue(), "시세"), InputCheck.text(in.memo(), 500, "메모"), payments);
	}

	private static PaymentInput check(PaymentInput p) {
		if (p == null) {
			throw ApiException.badRequest("내는 일정이 올바르지 않아요.");
		}
		long amount = AssetMath.orZero(InputCheck.money(p.amount(), "내는 돈"));
		long loan = AssetMath.orZero(InputCheck.money(p.loan(), "대출"));
		if (loan > amount) {
			throw ApiException.badRequest("대출로 내는 돈이 그 회차에 내는 돈보다 많아요.");
		}
		return new PaymentInput(InputCheck.required(p.kind(), "내는 돈의 종류"), date(p.dueOn(), "내는 날"), amount, loan);
	}

	/** 해를 잘못 적은 날(0026년 따위)은 이자가 터무니없이 커진다 */
	private static LocalDate date(LocalDate day, String name) {
		if (day == null) {
			throw ApiException.badRequest(name + "을(를) 입력해 주세요.");
		}
		if (day.getYear() < 2000 || day.getYear() > 2100) {
			throw ApiException.badRequest(name + "이(가) 올바르지 않아요.");
		}
		return day;
	}
}
