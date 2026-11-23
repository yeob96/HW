package com.gongmae.backend.config;

import java.util.concurrent.Executor;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/** MQ 대신 쓰는 분석 작업 스레드 풀, 외부 API 병렬 호출 풀, 온비드 수집 스케줄러. 설계 문서 §4.3 */
@Configuration
@EnableAsync
@EnableScheduling
public class AsyncConfig {

	@Bean("analysisExecutor")
	public Executor analysisExecutor() {
		ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
		executor.setCorePoolSize(2);
		executor.setMaxPoolSize(4);
		executor.setQueueCapacity(100);
		executor.setThreadNamePrefix("analysis-");
		executor.initialize();
		return executor;
	}

	/**
	 * 공공데이터·카카오 API 를 병렬로 부를 때 쓰는 풀. 너무 키우면 공공데이터포털이 429 를 준다.
	 * 호출하는 쪽이 결과를 기다리므로 큐가 차면 호출한 스레드에서 직접 돌린다.
	 */
	@Bean("publicApiExecutor")
	public Executor publicApiExecutor() {
		ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
		executor.setCorePoolSize(6);
		executor.setMaxPoolSize(6);
		executor.setQueueCapacity(2000);
		executor.setThreadNamePrefix("public-api-");
		executor.setRejectedExecutionHandler(new java.util.concurrent.ThreadPoolExecutor.CallerRunsPolicy());
		executor.initialize();
		return executor;
	}
}
