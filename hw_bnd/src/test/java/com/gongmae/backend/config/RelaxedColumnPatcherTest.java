package com.gongmae.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class RelaxedColumnPatcherTest {

	@Test
	@DisplayName("아직 NOT NULL 인 칸만 풀고, 있던 값은 그대로 둔다")
	void relax() throws Exception {
		DriverManagerDataSource ds = new DriverManagerDataSource("jdbc:h2:mem:relax-test;DB_CLOSE_DELAY=-1");
		JdbcTemplate jdbc = new JdbcTemplate(ds);
		jdbc.execute("create table alert_notification (id int primary key, onbid_cltrno bigint not null)");
		jdbc.update("insert into alert_notification values (1, 10)");
		RelaxedColumnPatcher patcher = new RelaxedColumnPatcher(ds);
		RelaxedColumnPatcher.Target target = RelaxedColumnPatcher.RELAXED.get(0);

		assertThat(patcher.patch(target)).isTrue();
		jdbc.update("insert into alert_notification values (2, null)");
		assertThat(jdbc.queryForObject("select onbid_cltrno from alert_notification where id = 1", Long.class))
				.isEqualTo(10);
		assertThat(patcher.patch(target)).as("이미 풀려 있으면 아무것도 하지 않는다").isFalse();
		assertThat(patcher.patch(new RelaxedColumnPatcher.Target("no_such_table", "x"))).isFalse();
	}
}
