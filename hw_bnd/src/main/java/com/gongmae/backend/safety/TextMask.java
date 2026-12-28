package com.gongmae.backend.safety;

import java.util.regex.Pattern;

/** AI 에 보내기 전에 연락처·계좌·주민등록번호·주소의 상세를 가린다. 이름은 아예 보내지 않는다 */
final class TextMask {

	private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+");
	private static final Pattern LINK = Pattern.compile("https?://\\S+|www\\.\\S+");
	private static final Pattern RESIDENT = Pattern.compile("\\d{6}\\s?-\\s?[1-8]\\d{6}");
	private static final Pattern PHONE = Pattern.compile("(\\+?82[-. ]?)?0?1[016789][-. ]?\\d{3,4}[-. ]?\\d{4}|0\\d{1,2}[-. )]\\s?\\d{3,4}[-. ]\\d{4}");
	private static final Pattern ACCOUNT = Pattern.compile("\\d{2,6}-\\d{2,6}-\\d{2,8}(-\\d{1,4})?|\\d{10,16}");
	private static final Pattern UNIT = Pattern.compile("\\d{1,4}\\s?동\\s?\\d{1,4}\\s?호|\\d{2,4}\\s?호(?=\\D|$)");

	private TextMask() {
	}

	static String hide(String text) {
		if (text == null) {
			return "";
		}
		String t = EMAIL.matcher(text).replaceAll("[이메일]");
		t = LINK.matcher(t).replaceAll("[링크]");
		t = RESIDENT.matcher(t).replaceAll("[주민번호]");
		t = PHONE.matcher(t).replaceAll("[전화번호]");
		t = ACCOUNT.matcher(t).replaceAll("[번호]");
		return UNIT.matcher(t).replaceAll("[동호수]");
	}
}
