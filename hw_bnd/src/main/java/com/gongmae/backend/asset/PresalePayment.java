package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 분양 대금을 내는 한 번 — 계약금·중도금 n회·잔금·옵션비. 금액은 원 */
@Entity
@Table(name = "member_presale_payment", indexes = @Index(name = "idx_member_presale_payment_right", columnList = "right_id"))
public class PresalePayment {

	public enum Kind {
		CONTRACT, MIDDLE, BALANCE, OPTION
	}

	@Id
	private UUID id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "right_id", nullable = false, foreignKey = @ForeignKey(name = "fk_member_presale_payment_right"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private PresaleRight right;

	/** 적은 순서 — 같은 날에 여러 번 내면 이 순서로 */
	@Column(name = "seq", nullable = false)
	private int seq;

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", nullable = false, length = 10)
	private Kind kind;

	@Column(name = "due_on", nullable = false)
	private LocalDate dueOn;

	@Column(name = "amount", nullable = false)
	private long amount;

	/** 이 가운데 중도금 대출로 내는 돈 */
	@Column(name = "loan_amount", nullable = false)
	private long loan;

	protected PresalePayment() {
		// JPA
	}

	PresalePayment(PresaleRight right, int seq, PresaleRightService.PaymentInput in) {
		this.id = UUID.randomUUID();
		this.right = right;
		this.seq = seq;
		this.kind = in.kind();
		this.dueOn = in.dueOn();
		this.amount = in.amount();
		this.loan = in.loan();
	}

	public Kind getKind() {
		return kind;
	}

	public LocalDate getDueOn() {
		return dueOn;
	}

	public long getAmount() {
		return amount;
	}

	public long getLoan() {
		return loan;
	}
}
