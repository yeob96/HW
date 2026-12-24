package com.gongmae.backend.config;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.util.List;
import java.util.Locale;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 예전에 NOT NULL 이던 칸을 비울 수 있게 바꾼 것을 이미 있는 DB 에도 반영한다.
 *
 * <p>{@code ddl-auto: update} 는 칸을 더하기만 하고 NOT NULL 을 풀지 않는다. 그대로 두면 새 코드가 빈 값을 넣는 순간
 * ORA-01400 이 난다. 바꾼 칸을 {@link #RELAXED} 에 적어 두면 기동할 때 아직 NOT NULL 인 것만 푼다 —
 * 제약을 푸는 것뿐이라 있던 값은 그대로고, 이미 풀려 있으면 아무것도 하지 않는다.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RelaxedColumnPatcher implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(RelaxedColumnPatcher.class);

	record Target(String table, String column) {
	}

	/** 매물 알림이 생기면서 공매 물건번호가 필수가 아니게 됐다 */
	static final List<Target> RELAXED = List.of(new Target("alert_notification", "onbid_cltrno"));

	private final DataSource dataSource;

	public RelaxedColumnPatcher(DataSource dataSource) {
		this.dataSource = dataSource;
	}

	@Override
	public void run(ApplicationArguments args) {
		for (Target t : RELAXED) {
			try {
				patch(t);
			} catch (Exception e) {
				log.warn("{}.{} 의 NOT NULL 을 풀지 못했습니다: {}", t.table(), t.column(), e.getMessage());
			}
		}
	}

	/** @return 실제로 바꿨으면 true */
	boolean patch(Target t) throws Exception {
		String ddl;
		try (Connection c = dataSource.getConnection()) {
			DatabaseMetaData meta = c.getMetaData();
			boolean oracle = meta.getDatabaseProductName().toLowerCase(Locale.ROOT).contains("oracle");
			if (!mandatory(c, meta, t)) {
				return false;
			}
			ddl = oracle ? "alter table " + t.table() + " modify (" + t.column() + " null)"
					: "alter table " + t.table() + " alter column " + t.column() + " drop not null";
		}
		new JdbcTemplate(dataSource).execute(ddl);
		log.info("{}.{} 을(를) 비울 수 있게 바꿨습니다.", t.table(), t.column());
		return true;
	}

	/** DB 에 그 칸이 있고 아직 NOT NULL 인지 */
	private static boolean mandatory(Connection c, DatabaseMetaData meta, Target t) throws Exception {
		String table = meta.storesUpperCaseIdentifiers() ? t.table().toUpperCase(Locale.ROOT) : t.table();
		String column = meta.storesUpperCaseIdentifiers() ? t.column().toUpperCase(Locale.ROOT) : t.column();
		try (ResultSet rs = meta.getColumns(c.getCatalog(), c.getSchema(), table, column)) {
			return rs.next() && rs.getInt("NULLABLE") == DatabaseMetaData.columnNoNulls;
		}
	}
}
