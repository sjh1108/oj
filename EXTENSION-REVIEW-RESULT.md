# 스터디 크롬 확장 + algoj 예제 실행 검토 결과

> 작성: 2026-12-14 · 검토만 했다. 운영 서버·레포·cron·관리 앱은 바꾸지 않았다.
> 비밀값(토큰·`.env`·쿠키)은 읽거나 적지 않았다.

## 0. 검토 범위와 한계 (먼저 읽을 것)

| 대상 | 확인 방법 | 결과 |
|---|---|---|
| algoj 레포(`sjh1108/oj`, master `4a6fd60`) | 코드·배포 문서 읽기 | ✅ 확인 |
| 관리 앱(`study-admin`) 소스 | `sjh1108/ssagorithm` 공개 레포 확인 | ❌ **레포에 없음** (풀이 코드·README만 있음). 서버 `~/ssagorithm`에만 있는 것으로 보인다 |
| 관리 API 형식 | study-schedule 스킬 문서 | ⚠️ 응답 형식만 확인. `SecurityConfig` 등 코드는 못 봄 |
| 운영 서버(`ssh MC`) 실제 상태 | — | ❌ **이 클라우드 세션에서는 SSH 불가.** 아래 §1.5의 읽기 전용 명령으로 직접 확인 필요 |
| `algoj.duckdns.org`, `www.acmicpc.net` | HTTP 요청 1회 | ❌ 세션 네트워크 정책에서 차단 (403/DNS 실패). 재시도하지 않음 |

그래서 §1은 **"레포에 적힌 설계 상태"** 이고, 박스가 실제로 그 상태인지는 §1.5로 확인해야 한다.
백준 화면 구조(§3)도 직접 보지 못해서 알려진 구조 + 확인 방법으로 적었다.

---

## 1. Judge0·OJ 현재 상태

### 1.1 핵심 결론: **Judge0는 이미 없다**

요청서의 "Lightsail(2GB) + Judge0 v1.13.1"은 **옛 기록**이다. 레포 기준 현재 구성:

- AWS 크레딧 소진 후 **Oracle Cloud Ampere 한 대(aarch64, 2 OCPU / 12GB)** 로 전부 이전
  (`deploy/oracle-cloud-migration.md`, 2026-09 AWS 정리 완료).
- Judge0 공식 이미지는 amd64 전용이라 ARM에서 못 돌려서, **직접 만든 `judge-runner`로 교체**했다
  (`judge-runner/`). Judge0의 `POST /submissions?wait=true`, `GET /languages` 두 개만 같은 형식으로 구현.
  앱은 여전히 `Judge0Client`라는 이름으로 부른다.
- 따라서 **CVE-2024-28185 / 28189 / 29021(Judge0 isolate 탈출)는 해당 없음.** `judge0.conf`
  (`ENABLE_NETWORK`, `CALLBACKS`, `AUTHN_TOKEN` 등)도 존재하지 않는다. 대신 아래 judge-runner 격리 모델을 본다.
- **cgroup v1 전환 작업도 더 이상 필요 없다** — isolate가 아니라 docker의 cgroup(v2 그대로)으로 메모리·PID를 건다.

> ⚠️ "OJ 백엔드가 있는 박스 = 마인크래프트 쓰던 오라클 인스턴스를 정리해 재활용"이라고 런북에
> 적혀 있다(3단계 "마크 서버 잔재 제거"). **관리 앱(`study-admin`, :8090)과 cron도 같은 `MC` 박스**라면
> algoj·채점기·관리 앱·(남아 있다면) 마크 서버가 2코어를 나눠 쓴다. §1.5에서 확인할 것.

### 1.2 구성 (레포 기준)

| 컴포넌트 | 위치 | 외부 노출 |
|---|---|---|
| nginx | 호스트, TLS 종단, `location / → API` | 80/443 |
| API (Spring Boot) | `algoj-api-blue/green`, 127.0.0.1:8081/8082 | nginx 경유만 |
| MySQL 8, RabbitMQ 4 | `algoj-net` 도커 네트워크 | **포트 publish 없음** |
| judge-runner | `algoj-net`, :2358 | **포트 publish 없음** (API만 서비스 이름으로 호출) |
| 프론트 | Vercel (`oj-oui2.vercel.app`) | — |
| 관리 앱 `/study` | 호스트 systemd, 127.0.0.1:8090 | nginx 설정은 **레포 밖**(박스에서 손으로 추가한 것으로 보임) |

### 1.3 격리 설정 (judge-runner)

제출(케이스)마다 새 컨테이너:

- `--network none`, `--cap-drop ALL`, `--security-opt no-new-privileges`, `--user 65534`
- `--read-only` 루트 + `/tmp` tmpfs 64MB, 작업 디렉터리만 쓰기, 실행 후 삭제
- `--memory` = `--memory-swap`(스왑 없음), `--pids-limit 128`, `--cpus 1`
- 시간: `ulimit -t`(CPU) + 벽시계 `timeout`(= max(5, 2×CPU+5)초) + 바깥 가드
- 출력: `ulimit -f` (기본 4096KB), 러너가 읽어 들이는 양도 상한
- 컴파일 타임아웃 20초, 최소 메모리 64MB, 자바는 `-Xmx = 메모리-96MB`
- **동시 실행 `JUDGE_MAX_PARALLEL=2`** (세마포어), API 큐 리스너 동시성 2(최대 4)

**위험 항목**

| # | 위험 | 평가 |
|---|---|---|
| R1 | runner 컨테이너가 **docker 소켓**을 들고 있음 = 박스 root 상당 | 외부에서 :2358에 닿지 않는 한 안전. 포트 publish 금지 유지가 전제 |
| R2 | 컨테이너는 **호스트 커널 공유** (VM 경계 아님) | README가 "스터디원 전용이라 수용한 위험, 불특정 다수에게 열면 gVisor 필요"라고 명시 |
| R3 | **회원가입이 열려 있음** (`/api/auth/signup` permitAll, 초대 코드 없음) | 누구나 가입 → `/api/run`으로 임의 코드 실행 가능. 지금도 해당되는 위험 |
| R4 | `/api/run`에 **요청 횟수 제한 없음**, `RunRequest.sourceCode`·`stdin`에 **크기 검증 없음** (`SubmitRequest`만 65535자 제한) | nginx 1MB가 유일한 상한. 남용 시 채점 슬롯 2개를 점유해 정식 채점이 밀림 |
| R5 | judge-runner HTTP 서버는 스레드 무제한, 세마포어 대기열 무제한 | 몰리면 API 쪽 read-timeout(제한시간+15초)까지 매달림 |

R3·R4는 확장 기능과 무관하게 **지금 있는 문제**다. 예제 실행을 열기 전에 막아야 한다.

### 1.4 OJ 백엔드가 채점기를 부르는 방식

- **제출 채점**: RabbitMQ `judge.queue` → 리스너가 케이스마다 **동기 `wait=true`** 호출, 첫 실패에서 해당 서브태스크 중단.
  자바는 `JavaSourceNormalizer`로 public class를 `Main`으로 바꿔 보냄.
- **실행(`POST /api/run`)**: 이미 있다. 큐 없이 API 스레드에서 **동기 `wait=true` 1회**, `expected_output` 없이 실행만.
  algoj 문제의 `problemId`가 필수이고 그 문제의 시간·메모리 제한을 씀. **`JavaSourceNormalizer`를 안 거친다**(제출과 다름 — `public class Solution`이면 실행만 실패).
- 언어 ID: C 50, C++ 54, **Java 62 (OpenJDK 21)**, JS 63, Python3 71, PyPy3 200.
- 출력 비교(`normalize_output`): CRLF→LF, **줄 끝 공백 무시, 끝 개행 무시**. 줄 앞 공백·중간 빈 줄은 유효. 백준 일반 채점과 사실상 같다.
- 시간은 CPU 시간(user+sys), 메모리는 max RSS(KB). 자바는 JVM 기동 시간이 포함된다.

### 1.5 박스에서 직접 확인할 것 (읽기 전용)

이 세션에서 SSH가 안 돼서 못 본 항목이다.

```bash
uname -m; nproc; free -m; df -h /
```

```bash
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

```bash
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'
```

```bash
docker inspect -f '{{json .HostConfig.PortBindings}}' algoj-judge-runner
```

```bash
sudo ss -tlnp | grep -E ':(2358|3306|5672|8080|8081|8082|8090|25565)\b'
```

```bash
systemctl status study-admin --no-pager | head -15
```

```bash
systemctl list-units --type=service | grep -iE 'minecraft|paper|spigot'
```

```bash
grep -c . /opt/algoj/.env && grep -oE '^(JUDGE0_URL|CORS_ALLOWED_ORIGINS)=' /opt/algoj/.env
```

```bash
sudo nginx -T 2>/dev/null | grep -nE 'location|proxy_pass|server_name'
```

```bash
crontab -l | grep -v '^#'
```

볼 것: `algoj-judge-runner`의 Ports가 비어 있는지, :2358이 0.0.0.0에 안 떠 있는지, 마크 서버(:25565)가 남아 있는지,
`JUDGE0_URL`이 `judge-runner`를 가리키는지(값은 출력하지 말고 키만), 관리 앱 nginx `location /study` 블록.

---

## 2. 예제 실행 기능 (백준 문제 페이지 → algoj 채점기)

### 2.1 가능 여부: **가능. 새로 만들 것은 적다.**

채점기·언어·출력 비교·격리가 다 있고, `RunService`가 거의 같은 일을 이미 한다. 남은 일은 **백준 문제용
엔드포인트 + 인증 + 남용 방지**다.

### 2.2 재사용 / 새로 만들 것

| 재사용 | 새로 |
|---|---|
| `Judge0Client.submitAndWait` (base64, 타임아웃) | `POST /api/ext/run` (기존 `/api/run`은 `problemId` 필수라 그대로 못 씀) |
| `Judge0Results.mapStatus`, `pickErrorMessage` | 요청 DTO: `{language, code, cases:[{input, expected}], timeLimitMs?, memoryMb?}` + `@Size` 검증 |
| judge-runner의 `expected_output` 비교 → 3/4 상태 (그대로 AC/WA 판정) | 케이스 루프(최대 N개, 컴파일 에러면 즉시 중단) |
| `JavaSourceNormalizer` (기존 `/api/run`에도 붙이는 게 맞음) | 확장 토큰 인증 필터 + 횟수 제한 |
| `CorsConfig` | 확장 출처(`chrome-extension://<ID>`)를 CORS 목록에 추가 |

**제안 응답**: `{results:[{status: AC|WA|TLE|RE|CE|SYSTEM, output, timeMs, memoryKb, error?}]}`
— `output`은 케이스당 앞 4KB만 잘라 돌려준다. 시간·메모리는 공개 예제라 노출해도 algoj 정책(비공개 데이터 탐침 방지)과 충돌하지 않는다.

**참고 — 비용**: judge-runner는 케이스마다 컨테이너를 새로 띄우고 **매번 다시 컴파일**한다. 자바 예제 3개면
javac 3번 + JVM 3번, 대략 5~10초. 처음에는 순차 호출로 충분하고, 느리면 judge-runner에 "케이스 여러 개를
한 컨테이너에서" 실행하는 엔드포인트를 추가하는 것을 검토한다(러너 변경 = 이미지 재빌드 + 박스 pull).

**시간 제한**: 백준 제한을 확장이 페이지에서 읽어 보내되, 서버가 상한(예: CPU 2초·메모리 256MB)으로 자른다.
"예제 통과 여부"가 목적이니 정확한 TLE 판정은 기대하지 않는다고 UI에 적는다.

### 2.3 인증 (2안)

| 안 | 방법 | 장점 | 단점 |
|---|---|---|---|
| **A (권장)** 확장 전용 토큰 | algoj 계정 마이페이지에서 "확장 토큰 발급" → 무작위 32바이트, DB에는 해시만(`extension_tokens` 테이블: user_id, hash, created_at, last_used_at, revoked). 확장 옵션에 붙여 넣음. 폐기 버튼 | 계정 비밀번호를 확장에 안 줌. 토큰별 폐기·횟수 제한. 권한을 `/api/ext/**`로만 제한 | 발급 화면·테이블 추가 |
| B | 확장에서 algoj 로그인 → 기존 JWT(access 1h, refresh 7d) | 새 테이블 없음 | refresh 처리를 확장에서 구현, JWT가 모든 API 권한을 가짐 |

스터디원 7명은 이미 algoj 계정이 있다(`ssagorithm/_20261214/README.md`가 algoj 문제 링크를 쓰는 것으로 보아
OJ를 지금도 일부 쓰고 있다). 발급 권한은 **관리자가 승인한 계정만**으로 두면 R3(열린 가입)도 같이 막힌다.

### 2.4 남용 방지 (권장 기본값)

- 토큰당 **분당 6회, 하루 200회** (메모리 내 카운터로 충분 — 박스 1대. blue-green 전환 시 리셋은 허용)
- 코드 64KB, 케이스 최대 10개, 케이스 입력·기대출력 각 64KB, 요청 전체는 nginx 1MB 안
- 실행은 **전용 세마포어 1개** — 정식 채점(슬롯 2)과 나란히 돌 때 박스 2코어를 넘지 않도록,
  또는 `JUDGE_MAX_PARALLEL`을 3으로 올릴지 박스 여유를 보고 결정
- 같은 R4 대응으로 **기존 `/api/run`에도** `@Size`와 횟수 제한을 붙인다
- 실패 응답에서 서버 내부 메시지를 그대로 돌려주지 않는다(`JUDGE0_ERROR` 메시지 정리)

### 2.5 CORS

- MV3 확장에서 `host_permissions`에 `https://algoj.duckdns.org/*`를 넣으면 **서비스 워커(background)의 fetch는 CORS 검사를 받지 않는다.**
  콘텐츠 스크립트에서 직접 부르면 acmicpc.net 출처로 CORS가 걸린다.
- 그래서 **콘텐츠 스크립트 → `chrome.runtime.sendMessage` → 서비스 워커가 fetch** 구조로 하면 서버 CORS 변경이 필요 없다.
  안전장치로 `CORS_ALLOWED_ORIGINS`에 `chrome-extension://<고정 ID>`를 추가해도 되지만 필수는 아니다.
- `acmicpc.net`을 CORS 허용 목록에 넣지는 않는다(백준 페이지의 다른 스크립트가 토큰 없이 부를 이유가 없음).

### 2.6 백준 예제 읽기

- 알려진 구조: `<pre class="sampledata" id="sample-input-1">`, `<pre class="sampledata" id="sample-output-1">`, 번호가 1부터 증가.
  **이 세션에서 acmicpc.net 접근이 막혀 직접 확인하지 못했다.** 확장 개발 첫날 개발자 도구에서
  `document.querySelectorAll('pre[id^="sample-input-"]')`로 확인할 것.
- `textContent` 그대로 쓰고 CRLF·끝 공백은 서버 비교가 흡수한다.
- **스페셜 저지·여러 정답**: 문제 제목 옆 라벨(`스페셜 저지`, `부분 점수`, `서브태스크`, `함수 구현`, `언어 제한` 등)을 읽어
  스페셜 저지면 판정 대신 **"출력 비교 불가 — 출력만 표시"** 로 바꾼다(`expected`를 보내지 않으면 judge-runner가 실행만 함).
  함수 구현·인터랙티브 문제는 실행 버튼을 끈다. 라벨 선택자도 위와 같은 방법으로 첫날 확인.
- 예제가 없는 문제 / 예제 설명이 이미지인 문제 → 사용자가 입력 칸을 직접 채우는 "직접 입력" 칸을 둔다.

### 2.7 대안 비교: 공개 확장 안내 (BOJ Extended 계열, BOJ Editor 등)

| | algoj 연동 | 공개 확장 안내 |
|---|---|---|
| 작업량 | 서버 API + 토큰 + 확장 UI, 수 일 | 0 |
| 운영 부담 | 박스 CPU·보안(R1~R5) 책임 | 없음 |
| 기능 | 원하는 대로 (스터디 문제 표시와 한 확장으로 묶기 가능) | 확장마다 다름. 실행 기능은 보통 외부 컴파일러 서비스(코드가 제3자 서버로 감) |
| 포트폴리오 | algoj 재활용 사례가 됨 | 없음 |

공개 확장의 이름·기능은 이번에 확인하지 못했다(네트워크 제한). 결정 전에 웹 스토어에서 "실행 기능이 있는지·코드를 어디로 보내는지"만 확인하면 된다.

---

## 3. 확장 1(출제 도우미), 확장 2(스터디 확장)

### 3.1 백준 연습 만들기 화면 (`/group/practice/create/24136`)

**직접 보지 못했다** (로그인 필요 + 세션 네트워크 차단). 개발 시 확인할 체크리스트:

1. 각 입력 칸의 `name`/`id` — 개발자 도구에서 `document.querySelectorAll('form input, form select')`.
2. **날짜 칸**: 날짜 선택기(jQuery 플러그인류로 보임)가 `input` 값만 읽는지, 내부 상태를 따로 갖는지.
   값 넣기: `el.value = '2026-12-14 14:00'` 후 `el.dispatchEvent(new Event('input', {bubbles:true}))`와 `'change'`를
   둘 다 발생. 페이지가 jQuery라면 콘텐츠 스크립트는 **격리된 world**라서 페이지의 `$(el).trigger()`를 못 부른다 —
   필요하면 `chrome.scripting.executeScript({world: 'MAIN'})`로 페이지 world에서 실행.
3. **문제 번호 추가(Enter로 한 줄씩)**: `KeyboardEvent('keydown', {key:'Enter', keyCode:13, which:13, bubbles:true})`는
   `isTrusted=false`라 무시될 수 있다. 그 경우 (a) MAIN world에서 페이지의 추가 함수를 직접 호출하거나,
   (b) 숨은 필드(문제 목록이 실제로 담기는 hidden input)에 값을 넣는 방식을 쓴다. 제출 직전 폼 데이터를 확인해서 판단.
4. **시작 시간을 과거로**: 서버 검증 여부는 실제 생성으로만 알 수 있다. 권장은 "지금 시각 +1분 이후"를 기본값으로 채우고,
   과거면 경고만 띄우는 것. 이번 주 사례(14:00 시작)처럼 사람이 확인 후 만들기 버튼을 누르는 흐름이라 문제 없다.
5. 만들기 버튼은 **절대 자동 클릭하지 않는다**(요청서대로). 값 채우기 후 "확인 후 만들기 누르세요" 배너만.

이름 규칙(예: `12월 2주차 선정 문제 (7문제)`)과 기간(공지 당일 14:00 ~ 다음 월요일 09:00)은 관리 API의 `label`과
날짜에서 만든다. 도전 문제를 연습에 넣을지(“7문제” 표기)는 결정 필요(§5).

### 3.2 관리 앱에 공개 읽기 API

관리 앱 코드를 못 봐서 설계안만 적는다.

```
GET /study/api/public/current      (토큰 없음, GET만)
{
  "postDate": "2026-12-14",
  "label": "12월 2주차",
  "meetingSkipped": false,
  "problems": [ {"id":1234, "title":"...", "url":"https://www.acmicpc.net/problem/1234", "kind":"필수"|"응용"} ],
  "challenge": {"id":..., "title":"...", "url":"...", "kind":"도전"}
}
```

- 지금 `history` 응답은 `problems`/`challenge`가 `{id,url}`뿐이다. **제목과 필수/응용 구분이 없다.**
  → `StudySetPicker`가 뽑을 때 solved.ac에서 받은 제목·구분을 출제 기록에 같이 저장하도록 바꾸는 게 가장 싸다
  (공개 API가 요청마다 solved.ac를 부르지 않게).
- `SecurityConfig`: `/api/**` Bearer 필터에서 `/api/public/**`만 `permitAll` + **GET만 허용**. 필터가 경로 prefix로
  토큰을 검사하는 커스텀 필터라면 그 필터의 제외 목록에도 넣어야 한다(Spring Security `permitAll`만으로는 커스텀 필터가 막을 수 있음).
- 응답 캐시: 데이터가 주 1회 바뀌므로 `Cache-Control: public, max-age=300` 정도. 서버 쪽은 메모리 캐시 불필요.
- CORS: 확장은 서비스 워커에서 부르면 필요 없다(§2.5). 공개 데이터라 `Access-Control-Allow-Origin: *`를 줘도 무방.
- nginx: `/study` location이 이미 있다면 그 아래 경로라 추가 설정 없음. **이 nginx 블록은 레포에 없으니 박스에서 확인**.
- 노출 범위: 문제 번호·제목·주차는 공개돼도 되는 정보인지 스터디원에게 한 번 확인(그룹 연습이 비공개라면).

### 3.3 확장 구조 (Manifest V3)

| | 확장 1 출제 도우미 | 확장 2 스터디 확장 |
|---|---|---|
| `host_permissions` | `https://www.acmicpc.net/group/practice/*`, `https://algoj.duckdns.org/*` | `https://www.acmicpc.net/problem/*`, `https://algoj.duckdns.org/*` |
| `permissions` | `storage`, `scripting`(MAIN world 필요 시) | `storage` |
| 콘텐츠 스크립트 | 연습 만들기 페이지 | (나중) 문제 페이지 — 실행 패널 |
| 토큰 | 관리 토큰: `chrome.storage.local` (sync 금지 — 구글 계정 동기화로 다른 기기에 퍼짐) | 1단계 없음, 예제 실행 단계에서 확장 토큰(§2.3) `storage.local` |
| 배포 | 개발자 모드 "압축해제된 확장 로드" (1명) | 웹 스토어 **비공개(unlisted) 등록** 권장 — 자동 업데이트. 등록비 1회 $5. 개발자 모드는 업데이트마다 7명이 다시 받아야 함 |

- 관리 토큰은 `skip` 쓰기 권한까지 있다. 확장 1에는 **읽기 전용 토큰**을 따로 두는 게 좋다(관리 앱에 토큰 2종: 읽기/쓰기).
  확장 1이 필요한 건 `GET /api/schedule`, `GET /api/history`뿐이다 — 혹은 공개 API(§3.2)만으로도 충분해서 **토큰 없이** 만들 수 있다.
- `algoj.duckdns.org` 하나에 관리 앱과 OJ가 같이 있어서 확장 권한 1개로 둘 다 닿는다.
- 고정 확장 ID: 비공개 등록하면 ID가 고정된다. 개발자 모드는 manifest의 `key`로 고정.

---

## 4. 권장 진행 순서와 작업량

| 순서 | 일 | 어디서 | 대략 |
|---|---|---|---|
| 0 | §1.5 박스 확인(읽기 전용), 마크 서버 잔존·자원 여유 확인 | 박스 | 30분 |
| 1 | 관리 앱: 출제 기록에 제목·구분 저장 + `GET /study/api/public/current` | ssagorithm(박스) | 반나절 |
| 2 | 확장 2 v1: 팝업에 이번 주 문제 링크 | 새 확장 | 반나절 |
| 3 | 확장 1: 연습 만들기 자동 채움 (날짜·Enter 동작 확인이 대부분) | 새 확장 | 1일 |
| 4 | algoj 보안 선행: 가입 제한(초대/승인), 기존 `/api/run` 크기·횟수 제한, `JavaSourceNormalizer` 적용 | algoj PR | 반나절~1일 |
| 5 | algoj: 확장 토큰 발급·폐기(마이페이지) + `POST /api/ext/run` | algoj PR (Flyway 마이그레이션 포함) | 1~2일 |
| 6 | 확장 2 v2: 문제 페이지 실행 패널(에디터는 textarea 또는 CodeMirror 번들) | 확장 | 1~2일 |
| 7 | (필요하면) judge-runner 다중 케이스 실행 | algoj PR + 박스 이미지 pull | 1일 |

1~3은 algoj와 무관해서 먼저 해도 된다. 4는 확장과 상관없이 해야 할 일이다.

**박스에서 할 일 / PR로 반영되는 것**

- PR(algoj, CD 자동): 4·5·7의 API 코드, `CORS_ALLOWED_ORIGINS` 사용법 문서
- 박스 수동: `.env`에 새 설정값 추가 시 반영, 7은 `docker compose -f docker-compose.judge.yml pull && up -d`,
  관리 앱(1)은 레포 밖이라 전부 박스 작업(빌드·`systemctl restart study-admin`)

---

## 5. 결정이 필요한 질문

1. **예제 실행을 algoj로 할지, 공개 확장을 안내할지.** (박스 보안 책임 vs 0 작업)
2. algoj **회원가입을 막을지**(초대 코드/관리자 승인). 예제 실행을 열면 사실상 필요.
3. 확장 인증: **확장 전용 토큰(권장)** vs algoj 로그인(JWT).
4. 확장 1에 관리 토큰을 넣을지, **공개 API만으로** 만들지(쓰기 권한이 필요 없으면 후자).
5. 백준 연습에 **도전 문제를 포함**할지(이번 주는 "7문제" — 미포함).
6. 공개 API에 문제 번호·제목을 **토큰 없이** 노출해도 되는지(스터디원 동의).
7. 확장 2 배포: 웹 스토어 비공개($5, 자동 업데이트) vs 개발자 모드.
8. 실행 동시성: 확장 실행용 슬롯을 따로 둘지, `JUDGE_MAX_PARALLEL`을 올릴지(§1.5 자원 확인 후).
9. 관리 앱 소스를 GitHub에 올릴지 — 지금은 서버에만 있어 리뷰·백업·CD가 안 된다.
