package com.gongmae.backend.config;

import java.lang.reflect.Field;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import jakarta.persistence.Column;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import jakarta.persistence.metamodel.EntityType;

/**
 * Oracle 에서 enum 에 값을 더했을 때 예전 CHECK 제약을 새 값 목록으로 바꿔 단다.
 *
 * <p>Hibernate 는 {@code @Enumerated(STRING)} 칸에 {@code check (col in ('A','B'))} 를 만들지만,
 * {@code ddl-auto: update} 는 이미 있는 제약을 고치지 않는다. 그래서 enum 에 값을 더하면
 * 새 값을 넣는 순간 ORA-02290 이 난다. 기동할 때 엔티티의 enum 칸을 훑어, 제약이 모르는
 * 값이 있으면 그 제약만 지우고 지금 enum 값 전부로 다시 만든다. 다른 DB 에서는 아무것도 안 한다.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class OracleEnumCheckPatcher implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(OracleEnumCheckPatcher.class);

	private static final Pattern QUOTED = Pattern.compile("'([^']*)'");

	private static final Pattern SAFE_NAME = Pattern.compile("[A-Za-z][A-Za-z0-9_$#]{0,127}");

	private final DataSource dataSource;

	private final EntityManagerFactory emf;

	public OracleEnumCheckPatcher(DataSource dataSource, EntityManagerFactory emf) {
		this.dataSource = dataSource;
		this.emf = emf;
	}

	/** 패치 대상: 표·칸 이름과 지금 enum 이 가진 값 */
	record EnumColumn(String table, String column, List<String> values) {
	}

	@Override
	public void run(ApplicationArguments args) {
		try {
			if (!isOracle()) {
				return;
			}
			JdbcTemplate jdbc = new JdbcTemplate(dataSource);
			for (EnumColumn target : enumColumns()) {
				try {
					patch(jdbc, target);
				} catch (RuntimeException e) {
					log.warn("enum CHECK 제약을 고치지 못했습니다 ({}.{}): {}", target.table(), target.column(),
							e.getMessage());
				}
			}
		} catch (Exception e) {
			log.warn("enum CHECK 제약 점검을 건너뜁니다: {}", e.getMessage());
		}
	}

	private boolean isOracle() throws Exception {
		try (Connection c = dataSource.getConnection()) {
			return c.getMetaData().getDatabaseProductName().toLowerCase(Locale.ROOT).contains("oracle");
		}
	}

	List<EnumColumn> enumColumns() {
		List<EnumColumn> result = new ArrayList<>();
		for (EntityType<?> entity : emf.getMetamodel().getEntities()) {
			Class<?> type = entity.getJavaType();
			Table table = type.getAnnotation(Table.class);
			if (table == null || table.name().isBlank()) {
				continue;
			}
			for (Field field : type.getDeclaredFields()) {
				Enumerated enumerated = field.getAnnotation(Enumerated.class);
				if (enumerated == null || enumerated.value() != EnumType.STRING || !field.getType().isEnum()) {
					continue;
				}
				Column column = field.getAnnotation(Column.class);
				if (column == null || column.name().isBlank()) {
					continue;
				}
				List<String> values = Arrays.stream(field.getType().getEnumConstants())
						.map(v -> ((Enum<?>) v).name()).toList();
				result.add(new EnumColumn(table.name(), column.name(), values));
			}
		}
		return result;
	}

	private void patch(JdbcTemplate jdbc, EnumColumn target) {
		String table = target.table().toUpperCase(Locale.ROOT);
		String column = target.column().toUpperCase(Locale.ROOT);
		if (!SAFE_NAME.matcher(table).matches() || !SAFE_NAME.matcher(column).matches()) {
			return;
		}
		List<java.util.Map<String, Object>> checks = jdbc.queryForList("""
				select constraint_name, search_condition_vc
				  from user_constraints
				 where table_name = ? and constraint_type = 'C'
				""", table);
		for (var row : checks) {
			String name = (String) row.get("CONSTRAINT_NAME");
			String condition = (String) row.get("SEARCH_CONDITION_VC");
			if (name == null || condition == null || !refersTo(condition, column)) {
				continue;
			}
			Set<String> allowed = quoted(condition);
			if (allowed.isEmpty() || allowed.containsAll(target.values())) {
				continue;
			}
			if (!SAFE_NAME.matcher(name).matches()) {
				continue;
			}
			String list = String.join(",", target.values().stream().map(v -> "'" + v + "'").toList());
			jdbc.execute("alter table " + table + " drop constraint " + name);
			jdbc.execute("alter table " + table + " add check (" + column.toLowerCase(Locale.ROOT) + " in (" + list
					+ "))");
			log.info("{}.{} CHECK 제약을 새 enum 값으로 바꿨습니다: {} → {}", table, column, allowed, target.values());
		}
	}

	/** "target_type in ('A','B')" 처럼 이 칸의 in 목록 제약인지 */
	static boolean refersTo(String condition, String column) {
		String c = condition.toLowerCase(Locale.ROOT).replace("\"", "");
		return Pattern.compile("\\b" + Pattern.quote(column.toLowerCase(Locale.ROOT)) + "\\s+in\\s*\\(").matcher(c)
				.find();
	}

	static Set<String> quoted(String condition) {
		Set<String> values = new LinkedHashSet<>();
		Matcher m = QUOTED.matcher(condition);
		while (m.find()) {
			values.add(m.group(1));
		}
		return values;
	}
}
