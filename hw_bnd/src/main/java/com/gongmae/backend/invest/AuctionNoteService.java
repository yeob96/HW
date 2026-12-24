package com.gongmae.backend.invest;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.property.InputCheck;

/** 권리조사 노트 — 본인만 본다 */
@Service
public class AuctionNoteService {

	private static final int MAX_NOTES = 200;

	public record CheckInput(RightsChecklist.Item item, AuctionNoteCheck.Result result, String memo) {
	}

	public record Input(AuctionNote.Stage stage, Long myBid, Long assumedCost, Long repairCost, Long evictionCost,
			Long loanAmount, String memo, List<CheckInput> checks) {
	}

	/** @param item 물건. 노트가 있는 동안에는 지워지지 않는다 */
	public record Note(AuctionNote note, List<AuctionNoteCheck> checks, AuctionItem item) {
	}

	private final AuctionNoteRepository notes;
	private final AuctionNoteCheckRepository checks;
	private final AuctionItemRepository items;

	public AuctionNoteService(AuctionNoteRepository notes, AuctionNoteCheckRepository checks,
			AuctionItemRepository items) {
		this.notes = notes;
		this.checks = checks;
		this.items = items;
	}

	public List<Note> mine(UUID memberId) {
		return with(notes.findByMemberIdOrderByUpdatedAtDesc(memberId));
	}

	public Optional<Note> find(UUID memberId, long onbidCltrno) {
		return notes.findByMemberIdAndOnbidCltrno(memberId, onbidCltrno).map(n -> with(List.of(n)).get(0));
	}

	/** 저장 — 없으면 만들고, 점검 항목은 보낸 것으로 통째로 바꾼다 */
	@Transactional
	public Note save(UUID memberId, long onbidCltrno, Input in) {
		if (!items.existsById(onbidCltrno)) {
			throw ApiException.notFound("물건을 찾지 못했어요.");
		}
		AuctionNote note = notes.findByMemberIdAndOnbidCltrno(memberId, onbidCltrno).orElseGet(() -> {
			if (notes.countByMemberId(memberId) >= MAX_NOTES) {
				throw ApiException.badRequest("권리조사 노트는 " + MAX_NOTES + "건까지 만들 수 있어요.");
			}
			return new AuctionNote(memberId, onbidCltrno);
		});
		note.apply(new Input(in.stage() == null ? AuctionNote.Stage.RESEARCH : in.stage(),
				InputCheck.money(in.myBid(), "입찰가"), InputCheck.money(in.assumedCost(), "인수 금액"),
				InputCheck.money(in.repairCost(), "수리비"), InputCheck.money(in.evictionCost(), "명도 비용"),
				InputCheck.money(in.loanAmount(), "대출"), InputCheck.text(in.memo(), 1000, "메모"), null));
		notes.saveAndFlush(note);

		Map<RightsChecklist.Item, CheckInput> byItem = (in.checks() == null ? List.<CheckInput>of() : in.checks())
				.stream().filter(c -> c.item() != null)
				.collect(Collectors.toMap(CheckInput::item, Function.identity(), (a, b) -> b));
		checks.deleteByNoteId(note.getId());
		checks.flush();
		byItem.values().stream().map(c -> new CheckInput(c.item(), c.result(), InputCheck.text(c.memo(), 300, "메모")))
				.filter(c -> c.result() != null || c.memo() != null)
				.forEach(c -> checks.save(new AuctionNoteCheck(note.getId(), c.item(), c.result(), c.memo())));
		checks.flush();
		return with(List.of(note)).get(0);
	}

	@Transactional
	public void delete(UUID memberId, long onbidCltrno) {
		notes.delete(notes.findByMemberIdAndOnbidCltrno(memberId, onbidCltrno)
				.orElseThrow(() -> ApiException.notFound("노트를 찾지 못했어요.")));
	}

	private List<Note> with(List<AuctionNote> list) {
		if (list.isEmpty()) {
			return List.of();
		}
		Map<UUID, List<AuctionNoteCheck>> byNote = checks
				.findByNoteIdIn(list.stream().map(AuctionNote::getId).toList()).stream()
				.collect(Collectors.groupingBy(AuctionNoteCheck::getNoteId));
		Map<Long, AuctionItem> byId = items.findAllById(list.stream().map(AuctionNote::getOnbidCltrno).toList())
				.stream().collect(Collectors.toMap(AuctionItem::getOnbidCltrno, Function.identity()));
		return list.stream().map(n -> new Note(n, byNote.getOrDefault(n.getId(), List.of()),
				byId.get(n.getOnbidCltrno()))).toList();
	}
}
