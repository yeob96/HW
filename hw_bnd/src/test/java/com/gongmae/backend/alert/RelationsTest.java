package com.gongmae.backend.alert;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;

import com.gongmae.backend.analysis.AnalysisRequestEntity;
import com.gongmae.backend.analysis.AnalysisResultEntity;
import com.gongmae.backend.analysis.AnalysisResultRepository;
import com.gongmae.backend.analysis.AnalysisStep;
import com.gongmae.backend.analysis.AnalysisStepName;
import com.gongmae.backend.analysis.AnalysisStepRepository;
import com.gongmae.backend.analysis.AnalysisRequestRepository;
import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberRepository;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.member.SocialAccount;
import com.gongmae.backend.member.SocialAccountRepository;
import com.gongmae.backend.registry.RegistryDocument;
import com.gongmae.backend.registry.RegistryDocumentRepository;
import com.gongmae.backend.registry.RegistryParser;

/**
 * 외래키가 DB 에 실제로 걸려 있는지 — 회원 탈퇴 때 딸린 데이터가 함께 지워지거나 비워지고,
 * 없는 대상을 가리키는 행은 저장이 거절되는지 본다. (docs/erd.md 3장 관계 정리)
 */
@SpringBootTest
class RelationsTest {

	@Autowired
	MemberRepository members;

	@Autowired
	MemberService memberService;

	@Autowired
	SocialAccountRepository socials;

	@Autowired
	FavoriteRepository favorites;

	@Autowired
	AlertSubscriptionRepository subscriptions;

	@Autowired
	AlertNotificationRepository notifications;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AnalysisRequestRepository analyses;

	@Autowired
	RegistryDocumentRepository documents;

	private Member newMember() {
		String id = "rel" + UUID.randomUUID().toString().substring(0, 8);
		return members.saveAndFlush(Member.withPassword(id, null, null, null, null));
	}

	@Test
	@DisplayName("회원을 지우면 소셜 계정·관심 목록·알림 구독·알림이 함께 지워진다")
	void deletingMemberCascades() {
		Member m = newMember();
		AuctionItem item = items.saveAndFlush(new AuctionItem(Math.abs(UUID.randomUUID().getMostSignificantBits())));
		socials.saveAndFlush(new SocialAccount(m.getId(), "kakao", UUID.randomUUID().toString(), null, "닉"));
		favorites.saveAndFlush(new Favorite(m.getId(), Favorite.TargetType.COMPLEX, "abc123"));
		AlertSubscription sub = subscriptions.saveAndFlush(new AlertSubscription(m.getId(), "분당 아파트"));
		AlertNotification noti = notifications.saveAndFlush(
				new AlertNotification(m.getId(), sub, item.getOnbidCltrno(), null, "제목", "본문"));

		memberService.delete(m.getId(), null);

		assertThat(members.findById(m.getId())).isEmpty();
		assertThat(socials.findByMemberIdOrderByLinkedAtAsc(m.getId())).isEmpty();
		assertThat(favorites.findByMemberIdOrderByCreatedAtDesc(m.getId())).isEmpty();
		assertThat(subscriptions.findById(sub.getId())).isEmpty();
		assertThat(notifications.findById(noti.getId())).isEmpty();
		assertThat(items.findById(item.getOnbidCltrno())).as("물건은 회원과 상관없이 남는다").isPresent();
	}

	@Test
	@DisplayName("회원을 지워도 그가 요청한 분석과 올린 등기부는 남고, 회원 칸만 비워진다")
	void deletingMemberKeepsAnalysesButNullsOwner() {
		Member m = newMember();
		RegistryDocument doc = documents.saveAndFlush(new RegistryDocument(UUID.randomUUID().toString().replace("-", ""),
				"a.pdf", 1, "x", 1, RegistryParser.PARSE_VERSION, true, m.getId()));
		AnalysisRequestEntity req = analyses.saveAndFlush(new AnalysisRequestEntity("REL-" + UUID.randomUUID(), null,
				doc.getId(), m.getId(), "REGISTRY", "1.0"));

		memberService.delete(m.getId(), null);

		assertThat(analyses.findById(req.getId())).get().extracting(AnalysisRequestEntity::getMemberId).isNull();
		assertThat(documents.findById(doc.getId())).get().extracting(RegistryDocument::getUploaderId).isNull();
	}

	@Test
	@DisplayName("관심조건을 지우면 알림은 남고 조건 연결만 비워진다")
	void deletingSubscriptionKeepsNotifications() {
		Member m = newMember();
		AuctionItem item = items.saveAndFlush(new AuctionItem(Math.abs(UUID.randomUUID().getMostSignificantBits())));
		AlertSubscription sub = subscriptions.saveAndFlush(new AlertSubscription(m.getId(), "조건"));
		AlertNotification noti = notifications.saveAndFlush(
				new AlertNotification(m.getId(), sub, item.getOnbidCltrno(), null, "제목", "본문"));

		subscriptions.deleteById(sub.getId());
		subscriptions.flush();

		assertThat(notifications.findById(noti.getId())).get().satisfies(n -> {
			assertThat(n.getSubscriptionName()).isEqualTo("조건");
		});
		assertThat(notifications.existsBySubscriptionIdAndOnbidCltrno(sub.getId(), item.getOnbidCltrno())).isFalse();
	}

	@Autowired
	AnalysisResultRepository results;

	@Autowired
	AnalysisStepRepository steps;

	@Test
	@DisplayName("분석 요청을 지우면 결과와 단계 이력도 지워지고, 요청 없는 결과는 저장되지 않는다")
	void analysisChildrenFollowRequest() {
		AnalysisRequestEntity req = analyses.saveAndFlush(new AnalysisRequestEntity("REL-A-" + UUID.randomUUID(), null,
				null, null, "REGISTRY", "1.0"));
		results.saveAndFlush(new AnalysisResultEntity(req.getId(), req.getTargetKey(), null, "1.0", "LOW", "h", "{}",
				Instant.now().plusSeconds(60)));
		steps.saveAndFlush(AnalysisStep.start(req.getId(), AnalysisStepName.LOAD_DOCUMENT, 1));

		analyses.deleteById(req.getId());
		analyses.flush();

		assertThat(results.findById(req.getId())).isEmpty();
		assertThat(steps.findByAnalysisIdOrderByStartedAtAsc(req.getId())).isEmpty();
		assertThatThrownBy(() -> results.saveAndFlush(new AnalysisResultEntity(UUID.randomUUID(), "x", null, "1.0",
				"LOW", "h", "{}", Instant.now()))).isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	@DisplayName("없는 회원·없는 물건을 가리키는 행은 DB 가 거절한다")
	void rejectsOrphans() {
		assertThatThrownBy(() -> favorites.saveAndFlush(new Favorite(UUID.randomUUID(), Favorite.TargetType.AUCTION, "1")))
				.isInstanceOf(DataIntegrityViolationException.class);

		Member m = newMember();
		AlertSubscription sub = subscriptions.saveAndFlush(new AlertSubscription(m.getId(), "조건"));
		assertThatThrownBy(() -> notifications.saveAndFlush(
				new AlertNotification(m.getId(), sub, 987_654_321_987L, null, "제목", "본문")))
				.isInstanceOf(DataIntegrityViolationException.class);
	}
}
