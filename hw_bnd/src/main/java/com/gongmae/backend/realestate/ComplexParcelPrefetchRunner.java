package com.gongmae.backend.realestate;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Component;

/**
 * 단지 대지(필지 경계) 미리 받기 — 한 번 돌고 끝나는 명령. 운영 서버는 해외(일본) 리전이라 브이월드가 막으므로
 * 같은 DB 를 쓰는 국내 PC 에서 돌려 apt_complex_parcel 을 채운다. 대지를 다 받으면 이어서 그 안의 동 번호도
 * apt_complex_dong 에 채운다 (ComplexDongService). 이미 받은 단지는 건너뛴다.
 *
 * <pre>
 * cd hw_bnd
 * ./gradlew bootRun --args="--app.vworld.prefetch=true --server.port=0"
 * </pre>
 *
 * 웹 서버 없이 띄우면 보안 설정이 HttpSecurity 를 못 찾아 뜨지 않으므로, 빈 포트(server.port=0)로 띄웠다가 끝나면 내린다.
 *
 * 한 번에 받을 수(app.vworld.prefetch-limit, 기본 20000)·동시 호출 수(app.vworld.prefetch-threads, 기본 4)를 바꿀 수 있다
 */
@Component
@ConditionalOnProperty(name = "app.vworld.prefetch", havingValue = "true")
class ComplexParcelPrefetchRunner implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(ComplexParcelPrefetchRunner.class);

	private final ComplexParcelService parcels;
	private final ComplexDongService dongs;
	private final ApplicationContext context;
	private final int limit;
	private final int threads;

	ComplexParcelPrefetchRunner(ComplexParcelService parcels, ComplexDongService dongs, ApplicationContext context,
			@Value("${app.vworld.prefetch-limit:20000}") int limit,
			@Value("${app.vworld.prefetch-threads:4}") int threads) {
		this.parcels = parcels;
		this.dongs = dongs;
		this.context = context;
		this.limit = limit;
		this.threads = Math.max(1, Math.min(threads, 8));
	}

	@Override
	public void run(ApplicationArguments args) {
		ComplexParcelService.PrefetchResult r = parcels.prefetchAll(limit, threads);
		log.info("단지 대지 미리 받기 끝 — 대상 {} · 찾음 {} · 칠할 필지 없음 {} · 실패 {}{}", r.targets(), r.found(), r.none(),
				r.failed(), r.stoppedBy() == null ? "" : " · 멈춤: " + r.stoppedBy());
		if (r.stoppedBy() != null) {
			System.exit(SpringApplication.exit(context, () -> 1));
		}
		ComplexDongService.PrefetchResult d = dongs.prefetchAll(limit, threads);
		log.info("단지 동 번호 미리 받기 끝 — 대상 {} · 동 번호 있음 {} · 없음 {} · 실패 {}{}", d.targets(), d.found(), d.none(),
				d.failed(), d.stoppedBy() == null ? "" : " · 멈춤: " + d.stoppedBy());
		System.exit(SpringApplication.exit(context, () -> d.stoppedBy() == null ? 0 : 1));
	}
}
