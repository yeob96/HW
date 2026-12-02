# syntax=docker/dockerfile:1
#
# 경공매 정보 사이트 API (Spring Boot 4.1 / Java 25)
#
# 빌드 컨텍스트는 저장소 루트다. processResources 가 ../docs/api-samples/onbid/codes.json 을 넣기 때문.
#   docker build -f hw_bnd/Dockerfile -t gongmae-api .
#
# 비밀값(API 키, DB 비밀번호, JWT 서명키)은 이미지에 넣지 않고 실행할 때 환경변수로 준다 (.env.example 참고).
# Oracle 전자지갑(Wallet)도 이미지에 복사하지 않는다 — 실행할 때 /wallet 으로 읽기 전용 마운트한다 (docs/deploy.md).

# ─────────── 1단계: Gradle 빌드 (JDK 25) ───────────
FROM eclipse-temurin:25-jdk AS build
WORKDIR /workspace/hw_bnd

# 래퍼와 빌드 스크립트만 먼저 복사해 의존성 내려받기 레이어를 캐시한다
COPY hw_bnd/gradlew hw_bnd/settings.gradle hw_bnd/build.gradle ./
COPY hw_bnd/gradle ./gradle
# 윈도우에서 체크아웃하면 gradlew 가 CRLF·실행권한 없음으로 들어올 수 있다
RUN sed -i 's/\r$//' gradlew && chmod +x gradlew
RUN --mount=type=cache,target=/root/.gradle \
    ./gradlew dependencies --no-daemon -q > /dev/null

COPY docs/api-samples/onbid/codes.json /workspace/docs/api-samples/onbid/codes.json
COPY hw_bnd/src ./src
# 테스트는 CI(.github/workflows/ci.yml)에서 돌린다
RUN --mount=type=cache,target=/root/.gradle \
    ./gradlew bootJar -x test --no-daemon \
 && cp "$(find build/libs -name '*.jar' ! -name '*-plain.jar' | head -n 1)" /workspace/app.jar

# 레이어별로 풀어 두면 코드만 바뀐 경우 의존성 레이어를 재사용한다
RUN java -Djarmode=tools -jar /workspace/app.jar extract --layers --launcher --destination /workspace/extracted

# ─────────── 2단계: 실행 (JRE 25) ───────────
FROM eclipse-temurin:25-jre-alpine AS runtime

# root 가 아닌 전용 사용자로 실행한다
RUN addgroup -S app && adduser -S -G app -h /app app
WORKDIR /app

COPY --from=build --chown=app:app /workspace/extracted/dependencies/ ./
COPY --from=build --chown=app:app /workspace/extracted/spring-boot-loader/ ./
COPY --from=build --chown=app:app /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build --chown=app:app /workspace/extracted/application/ ./

# H2 파일 DB(./data/h2)와 업로드한 등기부등본(./data/registry)이 여기에 쌓인다 → 볼륨으로 마운트
# /wallet 은 Oracle 전자지갑 마운트 자리 (oracle 프로파일에서 ORACLE_WALLET_DIR=/wallet)
RUN mkdir -p /app/data /wallet && chown -R app:app /app/data

ENV TZ=Asia/Seoul \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError -Dfile.encoding=UTF-8"

USER app
EXPOSE 8080

# 컨테이너 안에서만 확인한다. 첫 기동(JPA 스키마 갱신, Oracle 접속)이 느려 start-period 를 넉넉히 둔다
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/api/health > /dev/null || exit 1

ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
