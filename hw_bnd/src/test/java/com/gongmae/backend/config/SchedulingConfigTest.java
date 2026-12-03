package com.gongmae.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

/** 주기 작업 스위치 — 로컬·개발 서버가 운영과 같은 DB·키로 수집을 겹쳐 돌지 않게 */
class SchedulingConfigTest {

	private final ApplicationContextRunner runner = new ApplicationContextRunner()
			.withUserConfiguration(SchedulingConfig.class);

	private static final String PROCESSOR = TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME;

	@Test
	@DisplayName("값이 없으면 켠다 (테스트·예전 설정 그대로)")
	void enabledByDefault() {
		runner.run(ctx -> assertThat(ctx.containsBean(PROCESSOR)).isTrue());
	}

	@Test
	@DisplayName("app.scheduling.enabled=false 면 @Scheduled 를 하나도 돌리지 않는다")
	void disabled() {
		runner.withPropertyValues("app.scheduling.enabled=false")
				.run(ctx -> assertThat(ctx.containsBean(PROCESSOR)).isFalse());
	}
}
