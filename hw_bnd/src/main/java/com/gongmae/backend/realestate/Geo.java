package com.gongmae.backend.realestate;

/** 좌표 계산 */
public final class Geo {

	private Geo() {
	}

	/** 두 좌표 사이 직선거리(km, 하버사인) */
	public static double km(double lat1, double lng1, double lat2, double lng2) {
		double r = 6371.0;
		double dLat = Math.toRadians(lat2 - lat1);
		double dLng = Math.toRadians(lng2 - lng1);
		double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(Math.toRadians(lat1))
				* Math.cos(Math.toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
		return 2 * r * Math.asin(Math.sqrt(a));
	}

	/** 국내 좌표인지 대략 본다 (마라도 33.1 ~ 강원 고성 38.6, 백령도 124.6 ~ 독도 131.9) */
	public static boolean inKorea(double lat, double lng) {
		return lat >= 33.0 && lat <= 39.0 && lng >= 124.0 && lng <= 132.0;
	}
}
