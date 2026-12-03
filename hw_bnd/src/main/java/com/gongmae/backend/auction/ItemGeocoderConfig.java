package com.gongmae.backend.auction;

import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.realestate.GeocodeService;

/** 물건 좌표 찾기 빈과 주기 실행. 설정값은 application.yml 의 {@code app.kakao.item-geocode} */
@Configuration
class ItemGeocoderConfig {

	@Bean
	ItemGeocoder itemGeocoder(AuctionItemRepository items, GeocodeService geocode, TransactionTemplate tx,
			CollectRunLog runLog, @Value("${app.kakao.item-geocode.batch-size:200}") int batchSize) {
		ItemGeocoder.Locator locator = new ItemGeocoder.Locator() {

			@Override
			public boolean isConfigured() {
				return geocode.isConfigured();
			}

			@Override
			public Optional<double[]> find(String address) {
				return geocode.address(address).map(p -> new double[] { p.lat(), p.lng() });
			}
		};
		return new ItemGeocoder(items, locator, tx, runLog, batchSize);
	}

	/** 카카오 키가 없으면 건너뛴다 */
	@Component
	static class Job {

		private final ItemGeocoder geocoder;

		Job(ItemGeocoder geocoder) {
			this.geocoder = geocoder;
		}

		@Scheduled(fixedDelayString = "${app.kakao.item-geocode.interval:PT10M}",
				initialDelayString = "${app.kakao.item-geocode.initial-delay:PT2M}")
		void run() {
			if (geocoder.isConfigured()) {
				geocoder.locate();
			}
		}
	}
}
