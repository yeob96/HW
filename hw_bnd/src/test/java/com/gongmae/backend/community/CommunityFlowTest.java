package com.gongmae.backend.community;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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

	private String write(String auth, String type, String target, String content, String parentId) throws Exception {
		var req = multipart("/api/community/" + type + "/" + target).param("content", content).header("Authorization",
				auth);
		if (parentId != null) {
			req.param("parentId", parentId);
		}
		String body = mvc.perform(req).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		return JsonPath.read(body, "$.id");
	}

	@Test
	@DisplayName("답글은 원글 아래 오래된 순으로, 답글의 답글은 안 된다")
	void repliesOneLevel() throws Exception {
		String me = signup();
		String other = signup();
		String target = target();
		String root = write(me, "COMPLEX", target, "원글", null);
		String r1 = write(other, "COMPLEX", target, "첫 답글", root);
		write(me, "COMPLEX", target, "둘째 답글", root);

		mvc.perform(multipart("/api/community/COMPLEX/" + target).param("content", "답글의 답글").param("parentId", r1)
				.header("Authorization", me)).andExpect(status().isBadRequest());
		mvc.perform(multipart("/api/community/AUCTION/" + target).param("content", "다른 대상").param("parentId", root)
				.header("Authorization", me)).andExpect(status().isBadRequest());

		mvc.perform(get("/api/community/COMPLEX/" + target))
				.andExpect(jsonPath("$.total").value(1))
				.andExpect(jsonPath("$.items[0].replies.length()").value(2))
				.andExpect(jsonPath("$.items[0].replies[0].content").value("첫 답글"))
				.andExpect(jsonPath("$.items[0].replies[1].parentId").value(root));
	}

	@Test
	@DisplayName("고치기는 내 글만, 답글 달린 원글을 지우면 자리만 남고 마지막 답글이 지워지면 사라진다")
	void editAndSoftDelete() throws Exception {
		String me = signup();
		String other = signup();
		String target = target();
		String root = write(me, "PRESALE", target, "처음 글", null);
		String reply = write(other, "PRESALE", target, "답글", root);

		mvc.perform(patch("/api/community/posts/" + root).header("Authorization", other)
				.contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"남의 글\"}"))
				.andExpect(status().isForbidden());
		mvc.perform(patch("/api/community/posts/" + root).header("Authorization", me)
				.contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"고친 글\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.content").value("고친 글"))
				.andExpect(jsonPath("$.editedAt").isString());

		mvc.perform(delete("/api/community/posts/" + root).header("Authorization", me)).andExpect(status().isNoContent());
		mvc.perform(get("/api/community/PRESALE/" + target))
				.andExpect(jsonPath("$.items[0].deleted").value(true))
				.andExpect(jsonPath("$.items[0].content").doesNotExist())
				.andExpect(jsonPath("$.items[0].authorName").doesNotExist())
				.andExpect(jsonPath("$.items[0].replies.length()").value(1));

		mvc.perform(delete("/api/community/posts/" + reply).header("Authorization", other))
				.andExpect(status().isNoContent());
		mvc.perform(get("/api/community/PRESALE/" + target)).andExpect(jsonPath("$.total").value(0));
	}

	@Test
	@DisplayName("신고는 남의 글에 한 번만, 차단한 사람의 글·답글은 나에게만 안 보이고 다시 보기로 돌린다")
	void reportAndHide() throws Exception {
		String me = signup();
		String other = signup();
		String target = target();
		String mine = write(me, "RENTAL", target, "내 글", null);
		String theirs = write(other, "RENTAL", target, "남의 글", null);
		write(other, "RENTAL", target, "남의 답글", mine);

		String report = "{\"targetType\":\"POST\",\"targetId\":\"%s\",\"reasons\":[\"%s\"]}";
		mvc.perform(post("/api/reports").header("Authorization", me).contentType(MediaType.APPLICATION_JSON)
				.content(report.formatted(mine, "SPAM"))).andExpect(status().isBadRequest());
		mvc.perform(post("/api/reports").header("Authorization", me).contentType(MediaType.APPLICATION_JSON)
				.content(report.formatted(theirs, "SOLD"))).andExpect(status().isBadRequest());
		mvc.perform(post("/api/reports").header("Authorization", me).contentType(MediaType.APPLICATION_JSON)
				.content(report.formatted(theirs, "SPAM"))).andExpect(status().isCreated());
		mvc.perform(post("/api/reports").header("Authorization", me).contentType(MediaType.APPLICATION_JSON)
				.content(report.formatted(theirs, "SPAM"))).andExpect(status().isConflict());

		String hidden = mvc.perform(post("/api/blocks").header("Authorization", me)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"targetType\":\"POST\",\"targetId\":\"" + theirs + "\"}"))
				.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
		String blockId = JsonPath.read(hidden, "$.id");

		mvc.perform(get("/api/community/RENTAL/" + target).header("Authorization", me))
				.andExpect(jsonPath("$.total").value(1))
				.andExpect(jsonPath("$.items[0].content").value("내 글"))
				.andExpect(jsonPath("$.items[0].replies.length()").value(0));
		mvc.perform(get("/api/community/RENTAL/" + target)).andExpect(jsonPath("$.total").value(2));
		mvc.perform(get("/api/blocks").header("Authorization", me))
				.andExpect(jsonPath("$.length()").value(1));

		mvc.perform(delete("/api/blocks/" + blockId).header("Authorization", me))
				.andExpect(status().isNoContent());
		mvc.perform(get("/api/community/RENTAL/" + target).header("Authorization", me))
				.andExpect(jsonPath("$.total").value(2));
	}
}
