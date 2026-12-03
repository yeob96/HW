package com.gongmae.backend.common;

import org.springframework.data.domain.Persistable;

import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Transient;

/**
 * 키를 코드에서 직접 정하는(온비드 번호, UUID) 엔티티 중 한 번에 수천 건씩 쓰는 것들의 부모.
 *
 * <p>Spring Data 의 {@code save} 는 키가 채워진 엔티티를 "이미 있는 행"으로 보고 {@code merge} 한다.
 * merge 는 행마다 SELECT 를 먼저 보내므로, 왕복 지연이 30ms 쯤 되는 클라우드 DB(Oracle ADB)에서는
 * 5000건 한 페이지에 SELECT 만 2–3분이 걸린다. 새로 만든 객체는 새 행이라고 알려 바로 INSERT 하게 한다.
 *
 * <p>DB 에서 읽은 객체와 저장을 마친 객체는 새 행이 아니다. 그래서 같은 키를 가진 행이 있는지 모르는 채로
 * {@code new} 로 만들어 저장하면 안 된다 — 먼저 조회해서 있으면 그 객체를 고친다 (upsert 하는 Writer 들이 그렇게 한다).
 */
@MappedSuperclass
public abstract class AssignedIdEntity<ID> implements Persistable<ID> {

	@Transient
	private boolean isNew = true;

	@Override
	public boolean isNew() {
		return isNew;
	}

	@PostLoad
	@PostPersist
	void markNotNew() {
		isNew = false;
	}
}
