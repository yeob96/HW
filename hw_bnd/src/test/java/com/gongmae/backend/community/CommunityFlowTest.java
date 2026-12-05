package com.gongmae.backend.community;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.jayway.jsonpath.JsonPath;

/** 매물·공고 커뮤니티 — 읽기는 누구나, 쓰기는 로그인, 사진 검사, 내 글만 지우기 */
@SpringBootTest(properties = "app.community.storage-dir=${java.io.tmpdir}/hw-community-test")
class CommunityFlowTest {

	/** 가장 작은 PNG 머리 (내용 검사는 앞 바이트만 본다) */
	private static final byte[] PNG = { (byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0 };

	private static final byte[] JPEG = { (byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10 };

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private String signup() throws Exception {
		String loginId = "c_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	private static String target() {
		return "T" + UUID.randomUUID().toString().substring(0, 8);
	}

	@Test
	@DisplayName("사진 두 장과 글을 올리면 목록에 순서대로 보이고, 사진은 원래 형식으로 내려온다")
	void writeWithImages() throws Exception {
		String me = signup();
		String target = target();
		String body = mvc.perform(multipart("/api/community/RENTAL/" + target)
				.file(new MockMultipartFile("images", "a.png", "image/png", PNG))
				.file(new MockMultipartFile("images", "b.jpg", "application/octet-stream", JPEG))
				.param("content", "  여기 채광 어때요?  ")
				.header("Authorization", me))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content").value("여기 채광 어때요?"))
				.andExpect(jsonPath("$.mine").value(true))
				.andExpect(jsonPath("$.images.length()").value(2))
				.andReturn().getResponse().getContentAsString();
		String secondUrl = JsonPath.read(body, "$.images[1].url");

		mvc.perform(get("/api/community/RENTAL/" + target))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.total").value(1))
				.andExpect(jsonPath("$.items[0].mine").value(false))
				.andExpect(jsonPath("$.items[0].images[0].url").isString());
		mvc.perform(get(secondUrl))
				.andExpect(status().isOk())
				.andExpect(header().string("Content-Type", "image/jpeg"))
				.andExpect(content().bytes(JPEG));
	}

	@Test
	@DisplayName("로그인 없이 쓰면 401, 빈 글·사진이 아닌 파일·11장은 거절")
	void rejects() throws Exception {
		String target = target();
		mvc.perform(multipart("/api/community/COMPLEX/" + target).param("content", "hi"))
				.andExpect(status().isUnauthorized());

		String me = signup();
		mvc.perform(multipart("/api/community/COMPLEX/" + target).param("content", "   ").header("Authorization", me))
				.andExpect(status().isBadRequest());
		mvc.perform(multipart("/api/community/COMPLEX/" + target)
				.file(new MockMultipartFile("images", "x.png", "image/png", "<script>".getBytes()))
				.header("Authorization", me))
				.andExpect(status().isUnsupportedMediaType());
		var tooMany = multipart("/api/community/COMPLEX/" + target);
		for (int i = 0; i < CommunityService.MAX_IMAGES + 1; i++) {
			tooMany.file(new MockMultipartFile("images", i + ".png", "image/png", PNG));
		}
		mvc.perform(tooMany.header("Authorization", me)).andExpect(status().isBadRequest());

		mvc.perform(get("/api/community/COMPLEX/" + target)).andExpect(jsonPath("$.total").value(0));
	}

	@Test
	@DisplayName("내 글만 지울 수 있다")
	void deleteOwnOnly() throws Exception {
		String me = signup();
		String other = signup();
		String target = target();
		String body = mvc.perform(multipart("/api/community/AUCTION/" + target).param("content", "입찰 고민 중")
				.header("Authorization", me))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		String id = JsonPath.read(body, "$.id");

		mvc.perform(delete("/api/community/posts/" + id).header("Authorization", other)).andExpect(status().isForbidden());
		mvc.perform(delete("/api/community/posts/" + id)).andExpect(status().isUnauthorized());
		mvc.perform(delete("/api/community/posts/" + id).header("Authorization", me)).andExpect(status().isNoContent());
		mvc.perform(get("/api/community/AUCTION/" + target)).andExpect(jsonPath("$.total").value(0));
	}
}
