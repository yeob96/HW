# Oracle Cloud Autonomous Database 연결 가이드

백엔드(Spring Boot)를 Oracle Cloud **Autonomous Database(ADB) — Always Free** 에 붙이는 순서입니다.
코드 쪽 준비(드라이버 `ojdbc11`·`oraclepki`, `oracle` 프로파일)는 이미 끝나 있으니 아래 1~7단계만 따라 하면 됩니다.

> ⚠️ 2026-11-23 기준, 이 프로젝트는 아직 실제 ADB 에 붙여 본 적이 없습니다 (H2 로만 검증).
> 처음 붙일 때 나오는 오류는 맨 아래 **문제 해결** 표를 보세요.

---

## 0. 미리 알아둘 것

| 항목 | 내용 |
|---|---|
| 무료 범위 | Always Free ADB 2개, 각 1 OCPU·20GB. 동시 세션이 적어서 커넥션 풀을 5개로 묶어 뒀습니다 |
| 홈 리전 | 가입할 때 고른 리전에서만 Always Free 를 만들 수 있고, **나중에 못 바꿉니다**. 한국이면 `South Korea Central (Seoul)` 또는 `South Korea North (Chuncheon)` |
| 자동 정지 | Always Free ADB 는 일정 기간(현재 7일) 접속이 없으면 자동으로 멈춥니다. 콘솔에서 **Start** 를 누르면 다시 켜집니다. 오래 멈춰 두면 회수될 수 있으니 콘솔 안내를 확인하세요 |
| 접속 방식 | 기본은 **mTLS(전자지갑, Wallet)** 입니다. 이 가이드도 지갑 방식으로 갑니다. 지갑 없는 TLS 방식은 7-2 참고 |

---

## 1. Oracle Cloud 가입

1. https://www.oracle.com/kr/cloud/free/ → **무료로 시작하기**
2. 국가: 대한민국, 홈 리전: **서울** 또는 **춘천** (위 0번 참고 — 바꿀 수 없음)
3. 카드 인증이 있지만 Always Free 만 쓰면 청구되지 않습니다. 가입 후 콘솔 우측 상단에 **Always Free** 표시가 있는 리소스만 만드세요.

## 2. Autonomous Database 만들기

1. 콘솔 왼쪽 위 ☰ → **Oracle Database** → **Autonomous Database**
2. 왼쪽 **Compartment** 를 확인 (기본은 루트) → **Create Autonomous Database**
3. 입력값

   | 칸 | 값 |
   |---|---|
   | Display name | `HW` |
   | Database name | `hwdb` (영문·숫자만, 이 이름이 지갑 별칭 앞부분이 됩니다 → `hwdb_low`) |
   | Workload type | **Transaction Processing** |
   | Deployment type | Serverless |
   | **Always Free** | **켜기** (이걸 안 켜면 과금됩니다) |
   | Database version | 기본값(최신, 23ai 이상) |
   | ADMIN password | 12자 이상, 대·소문자·숫자 포함. 어딘가에 안전하게 적어 두세요 |
   | Network access | **Secure access from everywhere** (기본) |
   | Require mutual TLS (mTLS) | **체크된 상태 그대로** |

4. **Create** → 상태가 `AVAILABLE`(초록)이 될 때까지 2~3분 기다립니다.

## 3. 전자지갑(Wallet) 내려받기

1. 만든 DB 상세 화면 → **Database connection**
2. Wallet type: **Instance wallet** → **Download wallet**
3. 지갑 비밀번호를 정하고 받습니다 (zip)
4. 압축을 **저장소 바깥** 폴더에 풉니다. 예: `C:\oracle\wallet_hwdb`
   - 안에 `tnsnames.ora`, `sqlnet.ora`, `cwallet.sso`, `ewallet.p12` 등이 있어야 합니다
   - **절대 깃에 올리지 마세요.** 지갑 + 비밀번호면 DB 에 접속됩니다
5. `tnsnames.ora` 를 열면 `hwdb_high`, `hwdb_medium`, `hwdb_low`, `hwdb_tp`, `hwdb_tpurgent` 별칭이 보입니다. 이 프로젝트는 **`hwdb_low`** 를 씁니다 (가볍고 동시 접속에 유리).

## 4. 앱 전용 사용자 만들기

ADMIN 으로 앱을 돌리지 않습니다. 권한을 좁힌 사용자를 따로 만듭니다.

1. DB 상세 화면 → **Database actions** → **SQL**
2. 아래를 붙여넣고 비밀번호만 바꿔 실행 (▶ Run Script)

```sql
CREATE USER HW_APP IDENTIFIED BY "여기에_새_비밀번호_12자이상";

GRANT CREATE SESSION   TO HW_APP;
GRANT CREATE TABLE     TO HW_APP;
GRANT CREATE SEQUENCE  TO HW_APP;
GRANT CREATE VIEW      TO HW_APP;

-- ADB 의 기본 테이블스페이스는 DATA
ALTER USER HW_APP QUOTA 2G ON DATA;
```

3. 결과에 `User HW_APP created.` / `Grant succeeded.` 가 나오면 됩니다.

## 5. `.env` 채우기

저장소 루트 `.env` 에 추가합니다 (`.env` 는 커밋되지 않습니다).

```properties
# Oracle Autonomous Database
ORACLE_WALLET_DIR=C:/oracle/wallet_hwdb
ORACLE_TNS_ALIAS=hwdb_low
ORACLE_DB_USER=HW_APP
ORACLE_DB_PASSWORD=4단계에서_정한_비밀번호
```

- 윈도우 경로도 **슬래시(`/`)** 로 씁니다. JDBC URL 안에 들어가기 때문입니다.
- 지갑 비밀번호는 필요 없습니다. 접속에는 자동 로그인 지갑(`cwallet.sso`)을 씁니다.

## 6. 백엔드를 oracle 프로파일로 실행

PowerShell:

```powershell
cd backend
$env:SPRING_PROFILES_ACTIVE = 'oracle'
./gradlew bootRun
```

Git Bash:

```bash
cd backend && SPRING_PROFILES_ACTIVE=oracle ./gradlew bootRun
```

정상이면 로그에 다음이 보입니다.

```
HikariPool-1 - Start completed.
Started BackendApplication in ... seconds
```

`ddl-auto: update` 라서 처음 실행할 때 테이블이 자동으로 만들어집니다. 확인:

```sql
-- Database actions → SQL 에서 HW_APP 로 로그인하거나, ADMIN 으로
SELECT table_name FROM all_tables WHERE owner = 'HW_APP' ORDER BY 1;
```

`APP_MEMBER`, `SOCIAL_ACCOUNT`, `APT_COMPLEX`, `APT_TRADE`, `AUCTION_ITEM`, `ANALYSIS_RESULT` … 가 보이면 끝입니다.

> H2 에 있던 데이터는 옮겨지지 않습니다. 실거래가·단지는 화면을 열 때 API 에서 다시 받고,
> 온비드 물건은 수집기가 다시 모읍니다. 회원은 새로 가입해야 합니다.

## 7. 선택 사항

### 7-1. 접속 IP 제한 (권장)

`Secure access from everywhere` 는 지갑만 있으면 어디서든 접속됩니다. 집·서버 IP 로 묶으려면
DB 상세 → **Network** → **Access control list** → **Edit** → 내 공인 IP(또는 배포 서버 IP) 추가.

### 7-2. 지갑 없이 TLS 로 접속

1. 7-1 처럼 ACL 을 먼저 설정 (ACL 이 있어야 mTLS 를 끌 수 있습니다)
2. DB 상세 → **Mutual TLS (mTLS) authentication** → **Edit** → `Require mutual TLS` 해제
3. **Database connection** → TLS authentication: **TLS** → `hwdb_low` 의 연결 문자열 복사
4. `application-oracle.yml` 의 url 을 다음 형태로 바꿉니다

```yaml
url: jdbc:oracle:thin:@(description=(retry_count=20)(retry_delay=3)(address=(protocol=tcps)(port=1521)(host=adb.ap-seoul-1.oraclecloud.com))(connect_data=(service_name=..._hwdb_low.adb.oraclecloud.com))(security=(ssl_server_dn_match=yes)))
```

---

## 문제 해결

| 증상 | 원인 / 해결 |
|---|---|
| `ORA-01017: invalid username/password` | 4단계 비밀번호와 `.env` 가 다름. 사용자 이름은 대문자 `HW_APP` |
| `IO Error: ... TNS_ADMIN` / `ORA-12263` / 지갑 파일 못 찾음 | `ORACLE_WALLET_DIR` 경로 확인. 역슬래시 대신 슬래시, 폴더 안에 `tnsnames.ora` 가 바로 있어야 함 (압축을 풀며 폴더가 한 겹 더 생기지 않았는지) |
| `ORA-12506` / `ORA-12541` / 접속 시간 초과 | ACL 에 내 IP 가 없음, 회사 방화벽이 1522(mTLS)·1521(TLS) 포트를 막음, 또는 DB 가 **Stopped** 상태 → 콘솔에서 Start |
| `ORA-01950: no privileges on tablespace 'DATA'` | 4단계의 `QUOTA` 문을 실행하지 않음 |
| `ORA-00942: table or view does not exist` | 다른 사용자로 접속했거나, ddl-auto 가 꺼져 있음 |
| 처음 실행 시 `Hibernate ... ORA-00904` 같은 DDL 오류 | 예약어 충돌일 수 있습니다. 엔티티에서 `member`·`floor` 같은 이름은 이미 피했지만(`app_member`, `floor_no`) 새로 나오면 컬럼 이름을 바꿉니다 |

## 다음 단계 (스키마가 굳으면)

- `ddl-auto: update` → `validate` 로 바꾸고 Flyway 마이그레이션 도입
- 배포 서버(예: Oracle Cloud Always Free Compute VM)에서 돌릴 때는 지갑 폴더를 서버에 올리고 같은 환경변수를 넣습니다
