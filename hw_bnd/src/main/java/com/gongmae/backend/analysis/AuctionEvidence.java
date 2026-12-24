package com.gongmae.backend.analysis;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.gongmae.backend.analysis.AnalysisFinding.FindingType;
import com.gongmae.backend.analysis.AnalysisFinding.Verdict;
import com.gongmae.backend.analysis.AnalysisSource.SourceType;
import com.gongmae.backend.analysis.AnalysisSource.Status;
import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.auction.CautionRules;
import com.gongmae.backend.auction.CautionRules.Caution;
import com.gongmae.backend.market.MarketCompareService;
import com.gongmae.backend.market.MarketCompareService.MarketView;
import com.gongmae.backend.registry.AnalysisPayload;
import com.gongmae.backend.registry.RegistryRight;
import com.gongmae.backend.registry.RightsAnalyzer;

/**
 * 등기부 밖의 자료 — 온비드 물건상세의 임차·권리 주의와 주변 실거래. 등기 분석에 덧붙이고, 무엇을 근거로 했는지 남긴다.
 *
 * <p>등기부만으로는 전입한 임차인을 알 수 없다. 온비드 압류재산은 물건상세에 임차·권리 정보가 있어 그것을 쓴다.
 */
@Component
class AuctionEvidence {

	private static final Logger log = LoggerFactory.getLogger(AuctionEvidence.class);

	/** 온비드 물건. {@code checked} 면 물건상세(임차·권리)까지 봤다 */
	record Item(AuctionItem item, boolean checked, List<Caution> cautions) {

		long warnings() {
			return cautions.stream().filter(c -> c.level() == CautionRules.Level.WARNING).count();
		}
	}

	private final AuctionItemRepository items;
	private final MarketCompareService market;
	private final AnalysisSourceRepository sources;
	private final AnalysisFindingRepository findings;
	private final AnalysisComparableRepository comparables;

	AuctionEvidence(AuctionItemRepository items, MarketCompareService market, AnalysisSourceRepository sources,
			AnalysisFindingRepository findings, AnalysisComparableRepository comparables) {
		this.items = items;
		this.market = market;
		this.sources = sources;
		this.findings = findings;
		this.comparables = comparables;
	}

	/** 물건이 연결되지 않았거나 이미 지워졌으면 null */
	Item item(Long auctionId) {
		return auctionId == null ? null
				: items.findById(auctionId).map(i -> new Item(i, i.getDtlCheckedAt() != null, i.cautions())).orElse(null);
	}

	/** 주변 실거래 비교. 실패해도 분석은 계속해야 하므로 예외를 던지지 않고 null 을 준다 */
	MarketView market(Item item) {
		if (item == null) {
			return null;
		}
		try {
			return market.compare(item.item().getOnbidCltrno());
		} catch (RuntimeException e) {
			log.warn("등기 분석의 실거래 비교 실패 onbidCltrno={}: {}", item.item().getOnbidCltrno(), e.getMessage());
			return null;
		}
	}

	/** 화면용 요약 — 결과 payload 의 "onbid" */
	static Map<String, Object> summary(Item item, MarketView market) {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("onbidCltrno", item.item().getOnbidCltrno());
		out.put("checked", item.checked());
		out.put("cautions", item.cautions().stream().map(c -> Map.of("code", c.code(), "message", c.message(),
				"level", c.level().name())).toList());
		if (market != null && market.available()) {
			Map<String, Object> m = new LinkedHashMap<>();
			m.put("medianPrice", market.medianPrice());
			m.put("scopeLabel", market.scopeLabel());
			m.put("sampleCount", market.sampleCount());
			m.put("lowestToMarketPct", market.lowestToMarketPct());
			out.put("market", m);
		}
		return out;
	}

	/** 무엇을 보고 어떻게 판정했는지 남긴다 — 자료 출처·판정·비교 거래. 결과 저장과 같은 거래 안에서 부른다 */
	void record(UUID analysisId, UUID documentId, LocalDate issuedOn, RightsAnalyzer.Analysis analysis,
			List<RegistryRight> rights, Item item, MarketView marketView) {
		sources.save(new AnalysisSource(analysisId, SourceType.REGISTRY, "업로드", Status.OK).registry(documentId,
				issuedOn));
		sources.save(item == null
				? new AnalysisSource(analysisId, SourceType.AUCTION_INFO, "온비드", Status.MISSING)
						.failed(Status.MISSING, "수집한 물건과 연결되지 않음")
				: new AnalysisSource(analysisId, SourceType.AUCTION_INFO, "온비드", Status.OK)
						.ref(item.item().getCltrMngNo(), item.item().getLtnoPnu(), null, null));
		sources.save(item != null && item.checked()
				? new AnalysisSource(analysisId, SourceType.TENANT, "온비드 물건상세", Status.OK)
						.ref(item.item().getCltrMngNo(), null, null, null)
				: new AnalysisSource(analysisId, SourceType.TENANT, "온비드 물건상세", Status.MISSING)
						.failed(Status.MISSING, "임차·권리 정보를 받지 못함"));
		boolean priced = marketView != null && marketView.available();
		sources.save(priced ? new AnalysisSource(analysisId, SourceType.MARKET, "국토교통부", Status.OK)
				.registry(null, LocalDate.now(ZoneId.of("Asia/Seoul")))
				: new AnalysisSource(analysisId, SourceType.MARKET, "국토교통부", Status.MISSING).failed(Status.MISSING,
						marketView == null ? "비교하지 않음" : marketView.reason()));
		if (priced) {
			marketView.comparables().forEach(c -> comparables.save(new AnalysisComparable(analysisId, null, c.name(),
					c.dealDate(), c.area(), c.floor(), Math.round(c.price() / 10_000.0))));
		}
		findings.saveAll(findings(analysisId, analysis, rights, item));
	}

	static List<AnalysisFinding> findings(UUID analysisId, RightsAnalyzer.Analysis analysis,
			List<RegistryRight> rights, Item item) {
		AnalysisPayload p = analysis.payload();
		List<AnalysisFinding> out = new ArrayList<>();
		out.add(finding(analysisId, FindingType.BASE_RIGHT,
				p.baseRight().found() ? Verdict.EXTINGUISHED : Verdict.UNDECIDED, "BASE_RIGHT", p.baseRight().reason()));

		// RightsAnalyzer 는 살아 있는 권리를 순서대로, 그 뒤에 말소된 권리를 순서대로 판정한다
		List<RegistryRight> ordered = new ArrayList<>(rights.stream().filter(r -> !r.isCancelled()).toList());
		ordered.addAll(rights.stream().filter(RegistryRight::isCancelled).toList());
		for (int i = 0; i < p.rights().size(); i++) {
			AnalysisPayload.RightVerdict v = p.rights().get(i);
			AnalysisFinding f = finding(analysisId, FindingType.RIGHT_VERDICT, verdict(v.verdict()), "RIGHT_ORDER",
					v.kind() + " — " + v.reason());
			out.add(i < ordered.size() ? f.aboutRight(ordered.get(i).getId()) : f);
		}
		out.add(finding(analysisId, FindingType.TENANCY, verdict(p.tenancy().verdict()), "TENANCY",
				p.tenancy().reason()));
		if (item != null) {
			for (Caution c : item.cautions()) {
				out.add(finding(analysisId, FindingType.RISK, Verdict.UNDECIDED, "ONBID_" + c.code(), c.message()));
			}
		}
		p.openQuestions().forEach(q -> out.add(finding(analysisId, FindingType.OPEN_QUESTION, Verdict.UNDECIDED,
				"OPEN_QUESTION", q)));
		return out;
	}

	private static AnalysisFinding finding(UUID analysisId, FindingType type, Verdict verdict, String rule,
			String reason) {
		return new AnalysisFinding(analysisId, type, verdict, rule,
				reason == null || reason.length() <= 1000 ? reason : reason.substring(0, 1000));
	}

	private static Verdict verdict(AnalysisPayload.Verdict v) {
		return switch (v) {
			case 소멸 -> Verdict.EXTINGUISHED;
			case 인수 -> Verdict.ASSUMED;
			case 판단보류 -> Verdict.UNDECIDED;
			case 해당없음 -> Verdict.NOT_APPLICABLE;
		};
	}
}
