package com.gongmae.backend.retention;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Parameter;
import jakarta.persistence.Query;
import jakarta.persistence.TypedQuery;

/**
 * 보존 기간이 지난 행을 조금씩 나눠 지운다.
 *
 * <p>한 번에 수만 건을 지우면 Always Free ADB 가 눈에 띄게 느려지고 UNDO 도 커진다.
 * 그래서 <b>키를 묶음으로 뽑아 묶음마다 별도 트랜잭션으로 지운다</b>.
 * 중간에 멈춰도 지운 데까지는 커밋되어 있고, 다음 실행이 이어받는다.
 *
 * <p>묶음 트랜잭션을 분리하려면 프록시를 거쳐야 하므로, 반복은 호출하는 쪽(작업 클래스)에서 돈다.
 */
@Component
public class RetentionSweeper {

	private final EntityManager em;

	RetentionSweeper(EntityManager em) {
		this.em = em;
	}

	/**
	 * 한 테이블의 정리 규칙.
	 *
	 * @param label 사람이 읽는 이름
	 * @param table 실제 테이블명 (결과 표시용)
	 * @param countJpql 지울 대상 수를 세는 JPQL ({@code select count(...)})
	 * @param selectKeysJpql 지울 행의 키를 뽑는 JPQL
	 * @param deleteJpql {@code :keys} 를 받아 지우는 JPQL
	 * @param params 위 세 쿼리가 함께 쓰는 파라미터
	 */
	public record Rule(String label, String table, String countJpql, String selectKeysJpql, String deleteJpql,
			Map<String, Object> params) {
	}

	@Transactional(readOnly = true)
	public long count(Rule rule) {
		TypedQuery<Long> query = em.createQuery(rule.countJpql(), Long.class);
		bind(query, rule.params());
		Long value = query.getSingleResult();
		return value == null ? 0 : value;
	}

	/** 다음 묶음의 키를 뽑는다. 빈 목록이면 더 지울 게 없다는 뜻 */
	@Transactional(readOnly = true)
	public List<?> nextKeys(Rule rule, int chunkSize) {
		Query query = em.createQuery(rule.selectKeysJpql());
		bind(query, rule.params());
		query.setMaxResults(chunkSize);
		return query.getResultList();
	}

	/**
	 * 묶음 하나를 지운다. 묶음마다 새 트랜잭션을 연다.
	 *
	 * @return 지운 행 수
	 */
	@Transactional(propagation = Propagation.REQUIRES_NEW)
	public int deleteKeys(Rule rule, List<?> keys) {
		if (keys.isEmpty()) {
			return 0;
		}
		Query query = em.createQuery(rule.deleteJpql());
		bind(query, rule.params());
		query.setParameter("keys", keys);
		return query.executeUpdate();
	}

	/**
	 * 쿼리가 실제로 선언한 파라미터만 넣는다.
	 *
	 * <p>같은 규칙의 세 쿼리가 쓰는 파라미터가 서로 다르다. 예를 들어 공매 물건의 DELETE 는
	 * 키 목록만 받고 기간·관심목록 조건은 쓰지 않는다. 전부 넣으면 UnknownParameterException 이 난다.
	 */
	private static void bind(Query query, Map<String, Object> params) {
		if (params.isEmpty()) {
			return;
		}
		Set<String> declared = query.getParameters().stream()
				.map(Parameter::getName)
				.filter(Objects::nonNull)
				.collect(Collectors.toSet());
		params.forEach((name, value) -> {
			if (declared.contains(name)) {
				query.setParameter(name, value);
			}
		});
	}
}
