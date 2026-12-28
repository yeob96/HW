package com.gongmae.backend.member;

import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.realestate.Geo;
import com.gongmae.backend.realestate.GeocodeService;
import com.gongmae.backend.realestate.KakaoLocalClient;

/**
 * 회원의 다니는 곳 위치 — 매물에서 다니는 곳까지 이동 시간을 잴 도착지.
 *
 * <p>화면은 보통 장소 검색(/api/geo/search) 결과의 좌표를 그대로 보낸다.
 * 좌표 없이 주소만 오면 카카오로 좌표를 찾아 넣는다.
 */
@Service
public class WorkplaceService {

	private final MemberService members;
	private final GeocodeService geocode;

	public WorkplaceService(MemberService members, GeocodeService geocode) {
		this.members = members;
		this.geocode = geocode;
	}

	/**
	 * 다니는 곳을 저장한다. 좌표(lat·lng)를 같이 주거나, 좌표 없이 주소만 주면 주소로 좌표를 찾는다.
	 *
	 * @param name 회사·건물 이름 (없어도 된다)
	 */
	@Transactional
	public Member set(UUID memberId, String name, String address, Double lat, Double lng) {
		Member member = members.get(memberId);
		String cleanName = clean(name, 100, "다니는 곳 이름");
		String cleanAddress = clean(address, 200, "다니는 곳 주소");
		if ((lat == null) != (lng == null)) {
			throw new MemberService.Rejected(HttpStatus.BAD_REQUEST, "위도와 경도를 함께 보내 주세요.");
		}
		if (lat == null) {
			if (cleanAddress == null) {
				throw new MemberService.Rejected(HttpStatus.BAD_REQUEST, "다니는 곳 주소나 좌표를 입력해 주세요.");
			}
			KakaoLocalClient.LatLng found = geocode.address(GeocodeService.geocodable(cleanAddress))
					.orElseThrow(() -> new MemberService.Rejected(HttpStatus.BAD_REQUEST,
							"주소로 위치를 찾지 못했습니다. 장소 검색으로 골라 주세요."));
			lat = found.lat();
			lng = found.lng();
		}
		if (!Geo.inKorea(lat, lng)) {
			throw new MemberService.Rejected(HttpStatus.BAD_REQUEST, "국내 위치만 다니는 곳으로 정할 수 있습니다.");
		}
		member.setWorkplace(new Member.Workplace(cleanName, cleanAddress, round(lat), round(lng)));
		return member;
	}

	@Transactional
	public Member clear(UUID memberId) {
		Member member = members.get(memberId);
		member.setWorkplace(null);
		return member;
	}

	/** 다니는 곳을 정하지 않았으면 400 — 이동 시간을 잴 수 없다 */
	@Transactional(readOnly = true)
	public Member.Workplace require(UUID memberId) {
		Member.Workplace workplace = members.get(memberId).workplace();
		if (workplace == null) {
			throw new MemberService.Rejected(HttpStatus.BAD_REQUEST, "먼저 내 정보에서 다니는 곳 위치를 정해 주세요.");
		}
		return workplace;
	}

	/** 소수 6자리(약 10cm)면 충분하다 */
	private static double round(double value) {
		return Math.round(value * 1_000_000) / 1_000_000.0;
	}

	private static String clean(String value, int max, String label) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String v = value.strip().replaceAll("\\s+", " ");
		if (v.length() > max) {
			throw new MemberService.Rejected(HttpStatus.BAD_REQUEST, label + "은(는) " + max + "자까지입니다.");
		}
		return v;
	}
}
