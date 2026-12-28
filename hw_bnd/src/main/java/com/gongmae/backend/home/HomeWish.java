package com.gongmae.backend.home;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.asset.MemberProperty.Tenure;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.CommuteService;

/**
 * 집 구하기 인터뷰의 답 — 회원마다 하나. 여러 개 고르는 답은 쉼표로 이어 둔다(그 값으로 찾는 일은 없다 —
 * 매물 알림과 '찾는 사람 수' 는 이 답으로 만든 buyer_need 줄이 맡는다).
 */
@Entity
@Table(name = "home_wish")
public class HomeWish {

	@Id
	@Column(name = "member_id")
	private UUID memberId;

	// 1:1 이지만 @OneToOne 으로 두면 Hibernate 가 외래키를 만들지 않아 탈퇴해도 답이 남는다 (AnalysisResultEntity 와 같다)
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_home_wish_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "now_address", length = 200)
	private String nowAddress;

	@Column(name = "now_lat")
	private Double nowLat;

	@Column(name = "now_lng")
	private Double nowLng;

	@Enumerated(EnumType.STRING)
	@Column(name = "now_tenure", length = 10)
	private Tenure nowTenure;

	@Enumerated(EnumType.STRING)
	@Column(name = "now_type", length = 10)
	private PropertyType nowType;

	/** 시군구 코드 */
	@Column(name = "regions", nullable = false, length = 60)
	private String regions;

	@Column(name = "property_types", length = 60)
	private String types;

	@Column(name = "trade_types", length = 40)
	private String trades;

	@Column(name = "cash")
	private Long cash;

	@Column(name = "loan")
	private Long loan;

	@Column(name = "monthly_max")
	private Long monthlyMax;

	@Column(name = "area_min")
	private Double areaMin;

	@Column(name = "area_max")
	private Double areaMax;

	@Column(name = "rooms_min")
	private Integer roomsMin;

	@Column(name = "build_year_min")
	private Integer buildYearMin;

	@Enumerated(EnumType.STRING)
	@Column(name = "commute_mode", length = 10)
	private CommuteService.Mode commuteMode;

	@Column(name = "commute_max")
	private Integer commuteMax;

	@Column(name = "move_in_by")
	private LocalDate moveInBy;

	@Column(name = "priorities", length = 80)
	private String priorities;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected HomeWish() {
		// JPA
	}

	HomeWish(UUID memberId) {
		this.memberId = memberId;
	}

	void apply(Wish w) {
		this.nowAddress = w.now().address();
		this.nowLat = w.now().lat();
		this.nowLng = w.now().lng();
		this.nowTenure = w.now().tenure();
		this.nowType = w.now().type();
		this.regions = String.join(",", w.lawdCds());
		this.types = join(w.types());
		this.trades = join(w.trades());
		this.cash = w.cash();
		this.loan = w.loan();
		this.monthlyMax = w.monthlyMax();
		this.areaMin = w.areaMin();
		this.areaMax = w.areaMax();
		this.roomsMin = w.roomsMin();
		this.buildYearMin = w.buildYearMin();
		this.commuteMode = w.commuteMode();
		this.commuteMax = w.commuteMax();
		this.moveInBy = w.moveInBy();
		this.priorities = join(w.priorities());
		this.updatedAt = Instant.now();
	}

	Wish wish() {
		return new Wish(new Wish.Now(nowAddress, nowLat, nowLng, nowTenure, nowType),
				split(regions, Function.identity()), split(types, PropertyType::valueOf),
				split(trades, TradeType::valueOf), cash, loan, monthlyMax, areaMin, areaMax, roomsMin, buildYearMin,
				commuteMode, commuteMax, moveInBy, split(priorities, Wish.Priority::valueOf));
	}

	private static String join(List<? extends Enum<?>> list) {
		return list.isEmpty() ? null : list.stream().map(Enum::name).collect(Collectors.joining(","));
	}

	private static <T> List<T> split(String text, Function<String, T> read) {
		return text == null ? List.of() : Arrays.stream(text.split(",")).map(read).toList();
	}
}
