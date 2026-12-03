package com.gongmae.backend.code;

import java.time.Instant;
import java.util.Objects;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * 온비드 공통코드 한 건 (재산유형 0007 = 압류재산 등).
 *
 * <p>PK 는 {@code 그룹:코드} 문자열. 그룹마다 코드 값이 겹치므로(0001 이 매각이기도 전자입찰이기도 하다)
 * 코드만으로는 키가 안 된다. 용도 분류는 {@code parentCode} 로 대·중·소 계층을 잇는다.
 *
 * <p>지금 값은 공식 코드표가 아니라 물건목록 응답에서 역추출한 것({@code source = SAMPLE})이다.
 * 공식 코드 API({@code OnbidCodeSrvc}) 활용신청이 승인되면 {@code OFFICIAL} 로 덮어쓴다.
 */
@Entity
@Table(name = "onbid_code",
		uniqueConstraints = @UniqueConstraint(name = "uk_code_group_code", columnNames = { "code_group", "code" }),
		indexes = @Index(name = "idx_code_parent", columnList = "parent_code"))
public class OnbidCode {

	@Id
	@Column(name = "id", length = 40)
	private String id;

	/** 코드 그룹 — {@link CodeGroup} 이름 */
	@Column(name = "code_group", nullable = false, length = 30)
	private String codeGroup;

	@Column(name = "code", nullable = false, length = 10)
	private String code;

	@Column(name = "name", nullable = false, length = 60)
	private String name;

	/** 용도 중분류·소분류의 상위 코드. 나머지 그룹은 null */
	@Column(name = "parent_code", length = 10)
	private String parentCode;

	/** 역추출 때 이 코드가 나온 물건 수. 화면에서 많이 쓰는 순으로 보여줄 때 쓴다 */
	@Column(name = "sample_count")
	private Integer sampleCount;

	/** SAMPLE(응답 역추출) · OFFICIAL(공식 코드 API) */
	@Column(name = "source", nullable = false, length = 10)
	private String source;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected OnbidCode() {
		// JPA
	}

	OnbidCode(CodeGroup group, String code) {
		this.id = idOf(group, code);
		this.codeGroup = group.name();
		this.code = code;
	}

	static String idOf(CodeGroup group, String code) {
		return group.name() + ":" + code;
	}

	/** @return 값이 바뀌었으면 true */
	boolean apply(String name, String parentCode, Integer sampleCount, String source) {
		boolean changed = !name.equals(this.name) || !Objects.equals(parentCode, this.parentCode)
				|| !Objects.equals(sampleCount, this.sampleCount) || !source.equals(this.source);
		if (changed || updatedAt == null) {
			this.name = name;
			this.parentCode = parentCode;
			this.sampleCount = sampleCount;
			this.source = source;
			this.updatedAt = Instant.now();
		}
		return changed;
	}

	public String getId() {
		return id;
	}

	public String getCodeGroup() {
		return codeGroup;
	}

	public String getCode() {
		return code;
	}

	public String getName() {
		return name;
	}

	public String getParentCode() {
		return parentCode;
	}

	public Integer getSampleCount() {
		return sampleCount;
	}

	public String getSource() {
		return source;
	}
}
