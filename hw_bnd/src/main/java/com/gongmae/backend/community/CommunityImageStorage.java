package com.gongmae.backend.community;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** 커뮤니티 사진을 로컬 디스크에 둔다 — yyyy/MM/{id}.{확장자} */
@Component
class CommunityImageStorage {

	private final Path root;

	CommunityImageStorage(@Value("${app.community.storage-dir:./data/community}") String dir) {
		this.root = Paths.get(dir).toAbsolutePath().normalize();
	}

	String store(UUID id, String extension, byte[] bytes) throws IOException {
		LocalDate today = LocalDate.now();
		String key = "%04d/%02d/%s.%s".formatted(today.getYear(), today.getMonthValue(), id, extension);
		Path target = resolve(key);
		Files.createDirectories(target.getParent());
		Files.write(target, bytes);
		return key;
	}

	byte[] read(String key) throws IOException {
		return Files.readAllBytes(resolve(key));
	}

	void deleteQuietly(String key) {
		try {
			Files.deleteIfExists(resolve(key));
		} catch (IOException | RuntimeException e) {
			// 파일이 남아도 글은 지워진다 — 다음 정리 때 치우면 된다
		}
	}

	/** 저장 키가 보관 디렉터리 밖을 가리키지 못하게 */
	private Path resolve(String key) {
		Path path = root.resolve(key).normalize();
		if (!path.startsWith(root)) {
			throw new IllegalArgumentException("보관 디렉터리를 벗어난 경로입니다.");
		}
		return path;
	}
}
