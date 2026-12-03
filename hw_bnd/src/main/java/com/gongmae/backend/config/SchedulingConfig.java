package com.gongmae.backend.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * 주기 작업(온비드·건축물대장·좌표 수집, 마감 알림, 분석 복구, 보관기간 정리)을 켜고 끈다.
 *
 * <p>로컬과 운영이 같은 DB·같은 공공데이터 키를 쓰므로 둘 다 수집하면 같은 일을 두 번 하고 하루 호출 한도를 나눠 쓴다.
 * 그래서 기본은 끄고(운영 포함, 일단), 수집을 맡을 한 곳에서만 {@code APP_SCHEDULING_ENABLED=true} 로 켠다.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.scheduling.enabled", havingValue = "true", matchIfMissing = true)
public class SchedulingConfig {
}
