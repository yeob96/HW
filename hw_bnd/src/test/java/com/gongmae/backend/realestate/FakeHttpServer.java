package com.gongmae.backend.realestate;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Function;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * 외부 API 대신 응답을 돌려주는 작은 HTTP 서버. 127.0.0.1 의 빈 포트(운영체제가 고른다)에 뜬다.
 *
 * <p>국토부·카카오·청약홈·건축물대장·JEV 에이전트 클라이언트는 안에서 RestClient 를 직접 만들어 부르므로
 * 주소(base-url)만 이 서버로 바꿔 실제 HTTP 왕복으로 확인한다.
 */
public final class FakeHttpServer implements AutoCloseable {

	/** 돌려줄 응답 */
	public record Reply(int status, String contentType, String body) {

		public static Reply json(String body) {
			return new Reply(200, "application/json;charset=UTF-8", body);
		}

		public static Reply xml(String body) {
			return new Reply(200, "application/xml;charset=UTF-8", body);
		}
	}

	private final HttpServer server;
	/** 받은 요청의 경로+쿼리(디코딩한 것)와 Authorization 헤더 */
	public final List<String> requests = new CopyOnWriteArrayList<>();
	public final List<String> authorizations = new CopyOnWriteArrayList<>();
	/** 받은 요청 본문 (POST) */
	public final List<String> bodies = new CopyOnWriteArrayList<>();

	public FakeHttpServer(Function<String, Reply> handler) throws IOException {
		server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0);
		server.createContext("/", exchange -> respond(exchange, handler));
		server.start();
	}

	private void respond(HttpExchange exchange, Function<String, Reply> handler) throws IOException {
		String uri = exchange.getRequestURI().getPath()
				+ (exchange.getRequestURI().getQuery() == null ? "" : "?" + exchange.getRequestURI().getQuery());
		requests.add(uri);
		String auth = exchange.getRequestHeaders().getFirst("Authorization");
		authorizations.add(auth == null ? "" : auth);
		bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
		Reply reply = handler.apply(uri);
		byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);
		exchange.getResponseHeaders().add("Content-Type", reply.contentType());
		exchange.sendResponseHeaders(reply.status(), bytes.length == 0 ? -1 : bytes.length);
		if (bytes.length > 0) {
			try (OutputStream out = exchange.getResponseBody()) {
				out.write(bytes);
			}
		}
		exchange.close();
	}

	public String baseUrl() {
		return "http://127.0.0.1:" + server.getAddress().getPort();
	}

	@Override
	public void close() {
		server.stop(0);
	}
}
