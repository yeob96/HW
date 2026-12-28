package com.gongmae.backend.ai;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.MemberService;

import io.swagger.v3.oas.annotations.Hidden;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 연결한 AI 가 말을 거는 곳 — MCP(Model Context Protocol) 서버, Streamable HTTP. 상태도 세션도 두지 않고 늘 JSON 하나로 답한다.
 *
 * <p>2026-07-28 판(악수 없이 요청마다 판을 적는다)과 그 앞의 판(initialize 로 시작)을 함께 받는다 —
 * AI 서비스마다 옮겨 가는 때가 달라서다.
 */
@Hidden
@RestController
@ConditionalOnProperty(name = "app.ai-access.enabled", havingValue = "true")
public class AiMcpController {

	private static final Logger log = LoggerFactory.getLogger(AiMcpController.class);
	static final String MODERN = "2026-07-28";
	private static final List<String> LEGACY = List.of("2025-11-25", "2025-06-18", "2025-03-26");
	private static final String META = "io.modelcontextprotocol/";
	private static final int MAX_BODY = 64 * 1024;

	private static final int INVALID_REQUEST = -32600;
	private static final int NO_METHOD = -32601;
	private static final int INVALID_PARAMS = -32602;
	private static final int HEADER_MISMATCH = -32020;
	private static final int UNSUPPORTED_VERSION = -32022;

	private static final Map<String, Object> SERVER = Map.of("name", "hw-homes", "title", "HW 집 구하기", "version", "1");
	private static final Map<String, Object> CAPABILITIES = Map.of("tools", Map.of());

	private final AiAccess access;
	private final AiHomeTools tools;
	private final ObjectMapper json;

	AiMcpController(AiAccess access, AiHomeTools tools, ObjectMapper json) {
		this.access = access;
		this.tools = tools;
		this.json = json;
	}

	private static final class Problem extends RuntimeException {
		private final HttpStatus status;
		private final int code;
		private final transient Object data;

		Problem(HttpStatus status, int code, String message, Object data) {
			super(message);
			this.status = status;
			this.code = code;
			this.data = data;
		}
	}

	@PostMapping(path = AiAccess.MCP_PATH, consumes = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<Object> post(@RequestHeader HttpHeaders headers, @RequestBody byte[] body) {
		// 다른 사이트의 화면이 브라우저로 부르는 것은 막는다 (AI 서비스는 서버에서 부르므로 Origin 이 없다)
		String origin = headers.getOrigin();
		if (origin != null && !origin.equals(access.site())) {
			return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
		}
		Optional<AiAccess.Caller> caller = bearer(headers).flatMap(access::caller);
		if (caller.isEmpty()) {
			return ResponseEntity.status(HttpStatus.UNAUTHORIZED).header(HttpHeaders.WWW_AUTHENTICATE,
					"Bearer resource_metadata=\"" + access.site() + "/.well-known/oauth-protected-resource"
							+ AiAccess.MCP_PATH + "\", scope=\"" + AiAccess.SCOPE + "\"")
					.build();
		}
		JsonNode message = body.length > MAX_BODY ? null : parse(body);
		if (message == null || !message.isObject() || !message.path("method").isString()) {
			return answer(HttpStatus.BAD_REQUEST, null, "error", error(INVALID_REQUEST, "JSON-RPC 요청 하나를 보내 주세요.", null));
		}
		JsonNode id = message.get("id");
		if (id == null || id.isNull()) {
			return ResponseEntity.accepted().build();
		}
		try {
			boolean modern = modern(headers, message);
			Map<String, Object> result = new LinkedHashMap<>(run(caller.get(), message));
			if (modern) {
				result.put("resultType", "complete");
				result.put("_meta", Map.of(META + "serverInfo", SERVER));
			}
			return answer(HttpStatus.OK, id, "result", result);
		} catch (Problem p) {
			return answer(p.status, id, "error", error(p.code, p.getMessage(), p.data));
		}
	}

	private static Optional<String> bearer(HttpHeaders headers) {
		String value = headers.getFirst(HttpHeaders.AUTHORIZATION);
		return value != null && value.regionMatches(true, 0, "Bearer ", 0, 7) ? Optional.of(value.substring(7).strip())
				: Optional.empty();
	}

	private JsonNode parse(byte[] body) {
		try {
			return json.readTree(body);
		} catch (JacksonException e) {
			return null;
		}
	}

	/** 새 판의 요청인지. 새 판이면 머리말과 본문이 서로 맞는지도 본다 */
	private static boolean modern(HttpHeaders headers, JsonNode message) {
		String header = headers.getFirst("MCP-Protocol-Version");
		JsonNode params = message.path("params");
		String inBody = params.path("_meta").path(META + "protocolVersion").asString(null);
		if (inBody == null && (header == null || LEGACY.contains(header))) {
			return false;
		}
		String method = message.path("method").asString();
		if (inBody == null || !inBody.equals(header) || !method.equals(headers.getFirst("Mcp-Method"))
				|| (method.equals("tools/call")
						&& !params.path("name").asString("").equals(headers.getFirst("Mcp-Name")))) {
			throw new Problem(HttpStatus.BAD_REQUEST, inBody == null && !MODERN.equals(header) ? UNSUPPORTED_VERSION
					: HEADER_MISMATCH, "머리말과 본문이 맞지 않거나 지원하지 않는 판입니다.", supported());
		}
		if (!MODERN.equals(header)) {
			throw new Problem(HttpStatus.BAD_REQUEST, UNSUPPORTED_VERSION, "지원하지 않는 판입니다.", supported());
		}
		return true;
	}

	private static Map<String, Object> supported() {
		return Map.of("supported", List.of(MODERN));
	}

	private Map<String, Object> run(AiAccess.Caller caller, JsonNode message) {
		JsonNode params = message.path("params");
		return switch (message.path("method").asString()) {
			case "initialize" -> {
				String asked = params.path("protocolVersion").asString("");
				yield Map.of("protocolVersion", LEGACY.contains(asked) ? asked : LEGACY.get(0), "capabilities",
						CAPABILITIES, "serverInfo", SERVER, "instructions", AiHomeTools.INSTRUCTIONS);
			}
			case "server/discover" -> Map.of("supportedVersions", List.of(MODERN), "capabilities", CAPABILITIES,
					"instructions", AiHomeTools.INSTRUCTIONS);
			case "ping" -> Map.of();
			case "tools/list" -> Map.of("tools", AiHomeTools.LIST);
			case "tools/call" -> call(caller, params);
			default -> throw new Problem(HttpStatus.OK, NO_METHOD, "없는 기능입니다.", null);
		};
	}

	private static final Set<String> TOOLS = Set.of(AiHomeTools.GET, AiHomeTools.SAVE, AiHomeTools.RECOMMEND);

	/** 사람이 고칠 수 있는 잘못은 결과로 돌려준다 — AI 가 읽고 사람에게 다시 묻는다 */
	private Map<String, Object> call(AiAccess.Caller caller, JsonNode params) {
		String name = params.path("name").asString("");
		if (!TOOLS.contains(name)) {
			throw new Problem(HttpStatus.OK, INVALID_PARAMS, "없는 도구입니다.", null);
		}
		try {
			access.countCall(caller);
			Map<String, Object> out = tools.call(caller, name, params.path("arguments"));
			return Map.of("content", List.of(Map.of("type", "text", "text", json.writeValueAsString(out))),
					"structuredContent", out, "isError", false);
		} catch (ApiException | MemberService.Rejected | AiAccess.LimitReached e) {
			return failed(e.getMessage());
		} catch (RuntimeException e) {
			log.error("AI 도구 {} 실패", name, e);
			return failed("지금은 답할 수 없어요. 잠시 뒤에 다시 불러 주세요.");
		}
	}

	private static Map<String, Object> failed(String message) {
		return Map.of("content", List.of(Map.of("type", "text", "text", message)), "isError", true);
	}

	private static Map<String, Object> error(int code, String message, Object data) {
		return data == null ? Map.of("code", code, "message", message)
				: Map.of("code", code, "message", message, "data", data);
	}

	private static ResponseEntity<Object> answer(HttpStatus status, JsonNode id, String key, Object value) {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("jsonrpc", "2.0");
		if (id != null) {
			out.put("id", id);
		}
		out.put(key, value);
		return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(out);
	}
}
