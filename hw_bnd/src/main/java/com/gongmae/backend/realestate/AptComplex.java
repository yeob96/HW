package com.gongmae.backend.realestate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.regex.Pattern;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 아파트 단지. 실거래가에는 단지 식별자가 없어서 (시군구코드, 법정동, 지번, 단지명)을 묶어 단지로 본다.
 * 좌표는 카카오 주소 검색으로 나중에 채운다.
 *
 * <p>향후 중개사 매물이 붙으면 이 단지에 매물을 매달면 된다.
 */
@Entity
@Table(name = "apt_complex", indexes = @Index(name = "idx_complex_lawd", columnList = "lawd_cd"))
public class AptComplex {

	public enum GeoStatus {
		PENDING, OK, FAILED
	}

	@Id
	@Column(name = "id", length = 16)
	private String id;

	@Column(name = "lawd_cd", length = 5, nullable = false)
	private String lawdCd;

	@Column(name = "umd_nm", length = 40)
	private String umdNm;

	@Column(name = "jibun", length = 40)
	private String jibun;

	@Column(name = "apt_nm", length = 120, nullable = false)
	private String aptNm;

	@Column(name = "build_year")
	private Integer buildYear;

	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	@Column(name = "geo_status", length = 10, nullable = false)
	private String geoStatus;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected AptComplex() {
		// JPA
	}

	public AptComplex(String lawdCd, String umdNm, String jibun, String aptNm, Integer buildYear) {
		this.id = idOf(lawdCd, umdNm, jibun, aptNm);
		this.lawdCd = lawdCd;
		this.umdNm = umdNm;
		this.jibun = jibun;
		this.aptNm = aptNm;
		this.buildYear = buildYear;
		this.geoStatus = GeoStatus.PENDING.name();
		this.updatedAt = Instant.now();
	}

	public static String idOf(String lawdCd, String umdNm, String jibun, String aptNm) {
		try {
			byte[] hash = MessageDigest.getInstance("SHA-256").digest(
					(lawdCd + "|" + nz(umdNm) + "|" + nz(jibun) + "|" + nz(aptNm)).getBytes(StandardCharsets.UTF_8));
			return HexFormat.of().formatHex(hash).substring(0, 16);
		} catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}

	private static String nz(String value) {
		return value == null ? "" : value.trim();
	}

	public void located(double lat, double lng) {
		this.lat = lat;
		this.lng = lng;
		this.geoStatus = GeoStatus.OK.name();
		this.updatedAt = Instant.now();
	}

	public void locateFailed() {
		this.geoStatus = GeoStatus.FAILED.name();
		this.updatedAt = Instant.now();
	}

	public void fillBuildYear(Integer year) {
		if (this.buildYear == null && year != null) {
			this.buildYear = year;
		}
	}

	public String getId() {
		return id;
	}

	public String getLawdCd() {
		return lawdCd;
	}

	public String getUmdNm() {
		return umdNm;
	}

	public String getJibun() {
		return jibun;
	}

	public String getAptNm() {
		return aptNm;
	}

	/** 이름 자리에 지번만 '(185-5)' · '(산 12)' 로 오는 건물 */
	private static final Pattern LOT_ONLY = Pattern.compile("\\(\\s*(산\\s*)?\\d+(-\\d+)?\\s*\\)");

	/**
	 * 화면에 보이는 이름. 실거래 원자료에 이름 없이 지번만 오는 건물은 '방이동 185-5' 로 보인다.
	 * 저장한 값(aptNm)과 id, 이름 맞추기(관리비·분양 이력)는 그대로다.
	 */
	public String displayName() {
		if (aptNm != null && !aptNm.isBlank() && !LOT_ONLY.matcher(aptNm.trim()).matches()) {
			return aptNm;
		}
		String lot = (nz(umdNm) + " " + nz(jibun)).trim();
		return lot.isEmpty() ? aptNm : lot;
	}

	public Integer getBuildYear() {
		return buildYear;
	}

	public Double getLat() {
		return lat;
	}

	public Double getLng() {
		return lng;
	}

	public GeoStatus geoStatus() {
		return GeoStatus.valueOf(geoStatus);
	}
}
