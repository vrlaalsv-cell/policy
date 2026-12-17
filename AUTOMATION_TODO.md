# 자동화 잔여 과제 — API 붙일 것들

> **한 줄 요약**: 지금 대시보드에서 **자동으로 도는 건 기사 수집(매일 07시 1회 — 2026-10-30 하루 5회에서 줄임) 하나뿐**이다.
> 청와대 회의록 판정과 인물별 AI 종합분석은 **사람이 Claude Code 대화창에서 돌려야** 갱신된다.
> 이 둘을 무인화하려면 Anthropic API 를 붙여야 하고, 그때 같이 손봐야 할 것들을 여기 모았다.
>
> 작성 2026-08-08. 근거는 전부 이 저장소의 실제 파일에서 확인한 것이고, 파일:줄 을 달아 뒀다.

---

## 0. 현재 자동/수동 경계

| 산출물 | 만드는 스크립트 | 지금 누가 돌리나 |
|---|---|---|
| `web/news.js` (최근 기사) | `5_collect_news` → `6_fetch_excerpts` → `build_news_web` | ✅ **자동** — 컨테이너 `policy-scheduler`, 매일 07시(2026-10-30 전엔 06/09/12/15/18시) |
| 코드 배포 | `scripts/autodeploy.sh` | 🔴 **안 돈다** — NAS 폴더명은 원복됐지만 DSM 작업 스케줄러에 작업이 없다(2026-10-24 실측). 아래 F 참고. 지금은 사람이 SSH 로 배포. |
| 회의록 PDF **원본 확보** | `update-cabinet` | ✅ **자동**(2026-08-12~) — 컨테이너 `policy-scheduler`, **매일 05:30 + 컨테이너 시작 시**. 🔴 행안부가 오래된 첨부를 순차적으로 내려서 **놓치면 영구 소실**이라 자동화했다(실측: 3일 만에 4건이 400으로 바뀜). PDF 는 볼륨(`/app/data/cabinet_raw`)에 쌓인다. |
| `web/cabinet.js` (청와대 발언·성향) | `update-cabinet` → `extract_minutes.py` → `cab_todo`(남은 회의만) → **AI 판정**(wf_cabinet) → `collect_cab` → `build_cabinet2` | ⚠️ **원본 확보만 자동, 판정은 사람**(AI 비용 단계라 일부러 자동화 안 함). `cab_todo.mjs`(2026-08-12 신설)를 건너뛰면 이미 판정한 회의까지 재판정된다. |
| `members.ai` / `speakers.ai` (AI 종합분석) | `build_ai_input` → **AI 분석** → `build_ai` | ❌ **전부 사람** |
| `web/data.js` (국회 발언·성향) | `collect_assembly_speeches` → `build_tag_batches --only-new` → **AI 태깅** → `build_assembly_speeches` | ⚠️ 1단계만 자동, **태깅은 사람** — 2026-08-09 이후 갱신 경로 확보(아래 E 참고). `--only-new` 가 판정 아카이브 기준으로 걸러 이미 판정한 건 안 보낸다(2026-08-12). 옛 `build_assembly2`·`build_board_input`(입력 `utt_ctx.json` 없어 동결)는 **2026-08-12 삭제**. |
| `web/bizboard.js` (사업별 보드) | `build_board_input2` → **AI 선정·요약** → `build_board` | ⚠️ 자동 트리거 없음. `build_board_input2`(2026-08-09 신설)가 `web/data.js` 를 직접 읽어 후보를 재계산 — 국회 발언을 갱신한 뒤 반드시 먼저 돌릴 것. 옛 `build_board_input`(입력 `utt_ctx.json` 없어 동결)는 **2026-08-12 삭제**. |

**원본과 DB의 위치 규칙** (2026-08-08 확정)
- **회의록 PDF 원본 = 내 PC에만.** `data/cabinet_minutes/*` 는 `.gitignore` 대상 — 용량이 크고 공개 자료라 굳이 안 올린다.
- **추출·판정 결과(DB) = 항상 커밋해서 서버로.** `_cab_minutes_raw.json`(추출 원문) · `_cab_results.json`(판정) ·
  `cabinet.json` · `web/cabinet.js` · `cabinet_minutes_index.json` 전부 git 에 넣는다.
  → PDF 없이도 재판정·재빌드가 되고, NAS 는 git pull 만으로 최신 데이터를 받는다.

---

## A. 국무회의 회의록 판정 → API

### 지금 흐름
```
node pipeline/update-cabinet.mjs            # ① 행안부에서 PDF 수집 (자동화 가능, 무료)
python pipeline/extract_minutes.py          # ② PDF → 발언 원문 (자동화 가능, 무료)
node pipeline/cab_todo.mjs                  # ②' 아직 판정 안 한 회의만 추림(0건이면 아래를 건너뜀) · --json 이면 wf_cabinet args
   ↓  ★ 여기서 끊긴다 — Claude Code 워크플로로 사람이 판정 (②'가 준 목록만!)
node pipeline/collect_cab.mjs <워크플로 출력>                 # ③ 증분 병합 + 판정 대장 갱신 (자동화 가능)
node pipeline/build_cabinet2.mjs && node pipeline/build_ai.mjs  # ④ 빌드
```

### 만들 것
`pipeline/judge_cabinet.mjs` — ②의 출력을 읽어 Anthropic API 로 판정하고 ③의 입력 형식으로 저장.
프롬프트·스키마는 이미 검증된 것이 있다: `pipeline/merge_cabinet_judged.mjs` 헤더 주석의 4중 검증 + 아래 필드.
- 입력: `{ meeting, date, speaker, role, text }`
- 출력: `{ idx, relevant, quote, businesses[], stance, note }`
- **`quote` 는 원문에서 글자 그대로 잘라낸 연속 구간**이어야 한다. 요약을 허용하면 병합 단계에서 전부 걸러진다.

### 비용 (실측 기반)
- 추출 원문은 건당 평균 약 930자, 한 회의당 3~17건.
- 신규 회의는 **주 2회**(국무회의·차관회의) → 한 번에 수십 건 수준.
- 한글 1자 ≈ 1.5토큰으로 잡으면 회의 1건 판정은 입력 5만~10만 토큰 / 출력 1만~2만 토큰 규모.
- Sonnet 5 기준 **회당 수백 원, 월 2~3천 원**. Opus 5 면 그 3~5배.
- 판정은 사실 추출에 가까워 **Sonnet 5 로 충분**하다. 판단이 갈리는 건 `stance` 뿐인데, 이건 애매하면 `neutral` 로 두면 된다.

### ⚠️ 이미 겪은 함정 — 코드에 방어가 들어가 있으니 지우지 말 것
1. **2단 조판** — 회의록 591페이지 중 253페이지가 두 칼럼이다. 그냥 뽑으면 좌우가 뒤섞여 문장이 깨진다.
   `extract_minutes.py` 의 거터 폭 판별(`GUTTER_MIN = 0.03`)이 이걸 잡는다. 실측: 1단 0~1.2% / 2단 4.5~9.6%.
2. **불릿 문자가 문서마다 다르다** — 차관회의록은 `ᄋ`(U+110B 첫가끝 초성)을 쓰는데
   호환 자모 `ㅇ`(U+3147)과 **다른 문자**다. 전체 실측: `•` 1334 · `ᄋ` 1044 · `▸` 490 · `ㅇ` 264.
   U+110B 를 빼면 차관회의 발언이 통째로 유실된다.
3. **차관회의록은 발언록이 아니라 의안 심의표다** — `ᄋ 제안설명 : 산업통상부기획조정실장 오승철` /
   `ᄋ 제안이유` 형식이고, 육성 발언 대신 법령 제안이유가 실린다. 발언자 정규식이 두 벌 필요하다.
4. **AI 가 인용문을 지어낸다** — 요약·윤문한 문장을 인용처럼 내놓는다.
   `merge_cabinet_judged.mjs` 가 인용문이 원문에 실제로 있는지 대조해서 버린다.
5. **회의록 목차 찌꺼기** — `[법제처] ᄋ 토 의 : 의견 없음` 같은 게 인용문에 섞인다. 같은 파일에서 거른다.
6. **중복 게시** — 같은 발언을 기존 데이터와 두 번 싣지 않도록 회의·발언자별 인용문 겹침을 본다.
7. **회의명 날짜 포맷** — 추출기는 `(2026.06.23)`, 기존 데이터는 `(2026-06-23)`.
   섞이면 `build_ai_input.mjs` 의 최신순 정렬이 조용히 무너져 **새 발언이 AI 입력에서 잘려나간다**.
   `merge_cabinet_judged.mjs` 의 `fixMeeting()` 이 대시로 통일한다.
8. **증분 기준을 회의일로 잡지 말 것** — 등록일 ≠ 회의일이고 **회의 후 약 6주 뒤** 공개된다
   (제27회 국무회의: 회의일 2026-06-23, 등록일 2026-08-06). 새 PDF 의 회의일은 항상 과거라
   `--since <마지막 판정일>` 로 거르면 신규분이 전부 탈락한다.
   → 증분은 `cabinet_minutes_index.json` 의 `posts` 와 판정 완료 회의 목록을 대조해서 정한다.

---

## B. 인물별 AI 종합분석 → API

### 지금 흐름
```
node pipeline/build_ai_input.mjs --todo --batch=8   # 근거가 바뀐 사람만 배치로 (+ 근거해시 대장 _index.json)
   ↓  ★ Claude Code 워크플로(pipeline/wf_ai_verified.js)로 사람이 실행 — 생성 + 근거 적대검증
node pipeline/collect_ai.mjs <워크플로.output>      # → data/_ai_results.json 에 증분 병합 + 해시 기록
node pipeline/build_ai.mjs            # → web/data.js(members.ai) + web/cabinet.js(speakers.ai)
```
🔴 **`--todo` 없이 돌리면 근거가 그대로인 사람까지 전원 재생성한다**(2026-08-29 신설).
판단 기준은 "기사가 갱신됐나"가 아니라 **"이 사람에게 들어가는 payload 가 달라졌나"**(srcHash)다 —
기사는 하루 5번 갱신되지만 사람의 성향이 하루 다섯 번 바뀌지는 않는다(아래 "증분 전략" 절과 같은 취지).
워크플로도 무검증 `wf_ai.js` 가 아니라 검증이 붙은 **`wf_ai_verified.js`** 를 쓴다.

### 만들 것
`pipeline/run_ai.mjs` — `data/_ai/*.json` 배치를 API 로 처리해 `_ai_results.json` 을 직접 만든다.
**`wf_ai_verified.js`** 의 프롬프트·스키마를 옮긴다(무검증 `wf_ai.js` 아님 — 아래 참고). 고칠 곳:
- "파일을 Read 도구로 읽어라" → 배치 JSON 을 프롬프트 본문에 인라인
- `agent(..., { schema })` → `output_config.format`
- 🔴 **생성 → 근거 검증 → 탈락분 재생성, 3단을 그대로 옮길 것.** 검증을 빼면 안 된다.
  2026-08-29 실측: 130명 중 **17명(13%)** 이 근거를 넘어서 탈락했다(원문에 없는 연료 추가,
  다른 의원의 논점 차용, "태양광"을 "수면 태양광"으로 구체화, 자료없음 사업에 성향 단정 등).
  전부 그럴듯해서 **사람 눈으로는 안 걸린다.** 자동화하면 검토자가 더 없어지므로 게이트가 더 중요하다.
- 🔴 **증분 판단(`--todo` + `srcHash`)도 같이 옮길 것.** 안 그러면 매 실행이 전원 재생성이 된다
  (2026-08-29 실측: 279명 중 149명이 근거 무변경 → 건너뛰어 약 절반 절감).

### 비용 (실측 기반)
- 배치 42개(국회 35 + 청와대 7) = 약 19만자, 결과 246명분 약 9.9만자.
- 한글 1자 ≈ 1.5토큰 → **전원 1회 재생성 = 입력 약 0.33M / 출력 약 0.15M 토큰**.
- Sonnet 5 약 **3,000원** / Opus 5 약 **7,500원** (1,400원/달러).

### ⚡ 토큰 줄이기 — API 로 옮길 때 반드시 같이 할 것 (2026-08-12)
운영 중 체감상 **회의록 판정 워크플로가 토큰을 가장 많이 먹는다.** 원인은 두 가지고 둘 다 구조 문제다.

1. **한 거 또 하기.** 2026-08-12에 국회·청와대 **양쪽 다 고쳤다.**
   - 국회: `build_tag_batches --only-new` 가 판정 아카이브(`data/_assembly_tagged.json`)를 보고
     **이미 판정한 발언을 건너뛴다.** 그전에는 화면에 실린 채택분만 제외해서 기각 7,764건이 증분마다 재판정.
   - 청와대: `pipeline/cab_todo.mjs` 가 `_cab_results.json` 의 **`judgedMeetings` 대장**을 보고
     아직 판정 안 한 회의만 추린다. 0건 판정된 회의(46건 중 22건)는 발췌가 안 남아 *안 한 것*과
     구분이 안 되던 게 원인이었다 → 대장에 회의명을 남겨 해결.
   - ⚠ **API 판(`judge_cabinet.mjs`)도 이 대장을 그대로 읽고 쓸 것.** 안 그러면 낭비가 그대로 재발한다.
2. **프롬프트 캐싱.** `wf_*.js` 프롬프트는 **변하는 부분(파일 경로·그룹 인덱스)을 맨 뒤**에 둔다.
   앞에 끼면 뒤 지시문 전체가 매번 새 토큰이 된다. 실측 공통 접두사: wf_cabinet 1,133자·wf_ai 727자.
   → SDK 로 옮길 때 이 공통 접두사 블록에 `cache_control: {type:"ephemeral"}` 을 걸면 그대로 캐시된다.
   지시문을 고칠 때 **이 순서를 깨지 말 것**(각 파일 주석에도 적어 뒀다).
   ⚠ 배치 JSON 을 프롬프트에 인라인할 때도 **공통 지시문 먼저 → 배치 데이터 나중** 순서를 지킬 것.

### 증분 전략 — 매번 전원 재생성하지 말 것
기사는 하루 5번 갱신되지만, 사람의 **성향**이 하루에 다섯 번 바뀌지는 않는다. 재생성 기준은:
- 그 사람의 **발언이 추가됐을 때** (회의록 판정 후)
- 그 사람의 **기사가 새로 붙었을 때**, 그리고 **직전 생성 이후 7일 이상** 지났을 때
- 그 외에는 그대로 둔다 → 주간 재생성 대상은 보통 수십 명 → **월 1천 원 안팎**

### ⚠️ 함정
1. **`data/_ai_manual.json` 이 `_ai_results.json` 을 덮어쓴다** (`build_ai.mjs`, 나중에 로드되는 쪽이 이김).
   여기에 옛 1차 스냅샷 51건이 남아 있어서, 2026-08-08 에 재생성한 분석이 **화면에 안 나오고 있었다.**
   지금은 비워 뒀다. 손으로 고친 것만 넣을 것.
2. ~~**`build_ai.mjs` 는 실패하면 기존 분석을 지운다.**~~ → **2026-08-27 가드 추가로 해결.**
   예전엔 결과가 비면 `catch` 로 `[]` 가 되고 `web/data.js`·`web/cabinet.js` 의 `ai` 필드를
   전부 `delete` 한 뒤 덮어써서 원본이 안 남았다. 지금은 **지금 붙어 있는 ai 수의 60% 미만**이면
   아무것도 쓰지 않고 `exit 1` 한다(강행은 `--force`). 본보기는 `5_collect_news.mjs` 의
   "🛑 대량 실패 안전장치"(2026-08-08 에 336명 중 9명만 성공해 기사가 0건으로 덮인 사고 이후 도입).
   ⚠️ **`build_cabinet2.mjs` 에는 아직 같은 가드가 없다**(아래 3번).
3. **`build_cabinet2.mjs` 도 같은 위험 — 아직 가드 없음** — `_cab_results.json` 을 통째로 읽어
   `cabinet.json`/`cabinet.js` 를 전량 재작성한다. 판정이 대부분 비면 청와대 화면이 통째로 빈다.
   🔴 **이 위험이 실제로 터졌다(2026-08-14 → 08-27, 13일간 발견 못 함).** 회의록 112회의를 반영하며
   이걸 돌렸는데 `build_ai.mjs` 를 이어서 안 돌려, 재작성된 `speakers` 에서 **청와대 총평 33명분이
   통째로 사라진 채 배포됐다.** 에러도 경고도 없었다.
   → 2026-08-27 에 **ai 필드 인계**를 넣어 그 경로는 막았다(재빌드 시 기존 `speakers[].ai` 를
   이름 기준으로 물려받는다). 하지만 **판정 자체가 급감할 때의 가드는 여전히 없다.**
4. **`extract_minutes.py` 는 0건이어도 성공처럼 끝난다** (`OK 0 records`, exit 0).
   조판이 바뀌어 판별이 깨지면 조용히 0건이 된다. → 0건이거나 직전 대비 급감이면 exit 1 로 바꿀 것.

---

## C. 컨테이너에서 돌리려면

1. **API 키** — `C:\AI\CLAUDE.md` 의 표준 절차대로 **NAS 안에서** 만든다.
   ⚠ 이 프로젝트는 `.env` 에 이미 Cloudflare 터널 토큰이 있으니 **반드시 `>>` 로 덧붙일 것** (`>` 면 토큰이 날아간다).
   ```
   echo 'ANTHROPIC_API_KEY=sk-ant-...' >> /volume2/docker/policy/.env
   ```
   `docker-compose.yml` 이 `env_file` 로 두 컨테이너에 이미 주입하므로 코드 수정은 없다. `.env.example` 에 키 이름만 추가.

2. **Python + pdfplumber** — 현재 이미지는 `node:22-alpine` 이라 파이썬이 없다.
   alpine(musl)은 휠이 없어 소스 빌드로 떨어질 위험이 있고 NAS CPU(Celeron J4125)에선 수십 분 걸린다.
   `node:22-bookworm-slim` + `python3-venv` 로 바꿔 manylinux 휠을 쓰는 편이 낫다. 이미지 +150~250MB, 빌드 +2~4분.
   ⚠ 베이스를 바꾸면 `deploy/Dockerfile` 의 `HEALTHCHECK` 가 깨진다 — `wget` 은 alpine(busybox) 내장이라 있는 것이고
   Debian slim 에는 없다. `node -e "fetch(...)"` 로 바꿀 것.

3. **`runtime/` 마운트** — `./runtime:/app/data` 바인드 마운트가 이미지의 `/app/data` 를 통째로 가린다.
   커밋한 `_cab_results.json`·`_ai_results.json` 이 컨테이너에서 안 보이므로 첫 배포 때 `runtime/` 으로 복사해야 한다.
   또 산출물이 `web/` 으로 나가는데 `web/` 은 공유 볼륨이 아니라, 스케줄러가 만든 `cabinet.js`/`data.js` 는
   `app` 컨테이너에 도달하지 않는다. 기사만 `serve.mjs` 가 `data/news.js` 를 우선 서빙하는 우회가 돼 있다 —
   같은 폴백을 `cabinet.js`·`data.js` 로 넓혀야 한다.

4. **스케줄** — `scheduler.mjs` 는 지금 `run_news.mjs` 하나만 도는 단일 작업 구조라 요일 개념이 없다.
   회의록은 주 1회면 충분하니 jobs 배열로 일반화하고 `CAB_AT`/`CAB_DOW` 를 추가한다.
   ⚠ **시각을 06/09/12/15/18 과 겹치지 말 것.** 자동배포(3시간 간격)도 그 시각이라,
   겹치면 `docker compose up -d --build` 가 진행 중인 작업을 죽인다. 유료 호출이 붙으면
   "토큰 쓰고 저장 직전에 kill → 재시작 → 같은 돈 재지출" 이 정기적으로 일어난다. **04:30 권장.**
   ⚠ `CAB_ON_START` 는 기본 0 으로. 켜 두면 **커밋할 때마다** 컨테이너가 재시작되며 API 호출이 한 세트 나간다.

5. **PDF 가 PC 에만 있다** — 판정을 NAS 로 옮기면 NAS 가 PDF 를 다시 받아야 한다.
   `update-cabinet.mjs` 기본 `--pages=2` 가 과거분을 커버하는지는 검증된 바 없다(등록이 몰아서 된다). 첫 실행은 `--pages=5` 이상으로.

---

## D. 발표 전에 고칠 것 / 나중에 해도 될 것

### 발표 전 (전부 코드 몇 줄)
- [x] `serve.mjs` — 🔄 업데이트 버튼을 누르면 **정확히 5분 뒤 웹서버가 죽던** 문제 (타이머 미해제 → 이미 끝난 응답에 헤더 재작성 → uncaughtException). 2026-08-08 수정.
- [x] `build_ai_input.mjs` — 국무위원 기사(`CAB:<이름>` 키) 13명 53건이 AI 분석 입력에서 빠지던 문제. 2026-08-08 수정.
      → **수정 후 청와대 40명 AI 분석을 다시 만들어야 반영된다.**
- [x] `.gitignore` — `__pycache__/` 추가.
- [ ] **🔄 업데이트 버튼** — 남겨 둘 거면 두 가지를 같이 고쳐야 한다.
      ① `update-assembly.mjs` 가 만드는 `data/members.json` 의 id 는 열린국회 `MONA_CD`(7자리)인데
         화면 데이터 id 는 `M001~M300` 이다. `5_collect_news.mjs` 는 `members.json` 이 있으면 그걸 **우선** 쓰므로,
         버튼을 한 번 누르면 다음 정기 수집부터 뉴스 키 체계가 갈라져 **대시보드의 최근 기사가 영구 동결**된다.
         화면·로그상으로는 정상으로 보이고 대량실패 가드도 못 잡는다.
      ② `web/app.js` 가 `data.success` 를 보지 않고 무조건 "✓ 완료" 를 띄운다. 실패해도 성공으로 보인다.
      → 발표 동안은 버튼을 감추는 게 가장 싸고 확실하다.
- [x] `DEPLOY.md` 문구 정정(2026-08-09) — "컨테이너 2개"→3개, "비용 0원"→자동 재수집(①)만 0원 + 범위 밖 경고 추가, "매일 04:30 수집"→실제 06/09/12/15/18시.

### 나중에 (자동화 착수 시)
- [ ] `wf_cabinet.js`·**`wf_ai_verified.js`**(무검증 `wf_ai.js` 아님) → Anthropic SDK 스크립트로 재작성 (위 A·B).
      생성만 옮기지 말고 **근거 검증 단계와 `--todo` 증분 판단까지** 같이 옮길 것 — 근거는 §B "만들 것".
- [x] ~~대량 실패 가드를 **AI 쪽**에 이식~~ — 2026-08-27 완료. `build_ai.mjs` 가 지금 붙어 있는 ai 수를
      세어, 이번에 붙일 게 60% 미만이면 **아무것도 쓰지 않고 exit 1**. 강행은 `--force`.
- [ ] 대량 실패 가드를 **회의록**(`build_cabinet2.mjs`) 쪽에도 이식 (`5_collect_news.mjs` 패턴).
      단 ai 필드 유실 위험은 2026-08-27 에 따로 막았다 — 재빌드 시 기존 `speakers[].ai` 를 이름 기준으로
      물려받는다(그전엔 재빌드가 총평을 통째로 날렸고, 실제로 13일간 그 상태로 배포돼 있었다).
- [ ] Dockerfile 파이썬/베이스 결정, `scheduler.mjs` 다중 작업화
- [x] `web/data.js` 재생성 입력 복구 — ~~`utt_ctx.json`·`_ab2_results.json` 복구~~ 대신 새 경로로 해결(2026-08-09):
      `collect_assembly_speeches.mjs`(국회도서관 발언 빅데이터, 인증키 불필요) → `build_tag_batches` → AI 태깅 →
      `build_assembly_speeches`. 22대 상임위 17개 **전 위원회 수집 완료**(2026-08-09) — 기후에너지환경노동위·
      산업통상자원중소벤처기업위(전량) + 나머지 15개(`--by-keyword` 서버 필터 서브셋: 기획재정·과방·국토교통 +
      국회운영·법제사법·정무·교육·외교통일·국방·행정안전·문화체육관광·농림축산식품해양수산·보건복지·정보·
      여성가족). 이후로는 같은 경로로 **주기적 증분**(신규 회의분만)만 반복하면 된다. 🔴 2026-10 부터 `재정경제기획위원회`·`성평등가족위원회`(이름 바뀜)도 `--committees=` 에 같이 넣을 것.
      자세한 절차·함정은 `pipeline/README.md` "국회(상임위 발언) 갱신" 절과 `node pipeline/findings.mjs 발언` 참고.
      2026-08-09 사업 카테고리를 6개→8개(에너지솔루션·분산에너지 추가)로 확장하며 12,887건 전량을 8개 기준으로
      재태깅(발언 근거 4,711건·의원 203명, AI 종합분석 국회 224명+청와대 34명) — 정확한 수치는 커밋마다
      바뀌니 여기 박아두지 말고 `data/_assembly_tagged.json`(count 필드)·`web/data.js` 실물을 확인할 것.
- [x] `web/bizboard.js` 재생성 입력 복구 — `build_board_input2.mjs`(2026-08-09 신설)가 `web/data.js` 를
      직접 읽어 해결. 옛 `build_board_input.mjs`(입력 없어 동결)는 폐기.
- [ ] `data/cabinet.json` 은 아무도 안 읽는 산출물 — 정리할지 결정
- [ ] Next.js 랜딩 앱(`app/`)은 배포 경로 밖이다 (`.dockerignore` 제외, `serve.mjs` 만 뜬다). 쓸지 말지 정리

---

## G. 2026-10-19 갱신 뒤 남은 것

> **2026-12-17 갱신 뒤 상태**: 회의록 corpus.db 정본은 그대로 NAS `/volume2/homes/yongsilver/work/policy_upd/_corpus/`(146회의 — 12-17 에 15건 추가). 작업 저장소는 `repo`(12-17 GitHub 새 clone), 옛 것은 `repo_1019`.
> 10월 국정감사분은 12-17 에 `--since=2026-10-01` 로 받았다(2026-10: 2,119건). 국회 판정은 이번부터 Codex(지시문·보정 시험은 CHANGELOG 12-17).
> 🔴 **판정 대장 `data/_assembly_tagged.json` 은 12-17 커밋에서 뺐다** — 전역 실명 검사가 이 파일(한 줄짜리) 안 공개 발언 본문의 낱말 하나를 아이 실명으로 잡았다(10-19 판에도 같은 말 10곳 — 그땐 검사 전). 넘기려면 사용자 허락(`ALLOW_FAMILY_NAMES=1`)이 필요해 사용자에게 물었다. 갱신본(3,101건 추가·17,416건) 사본: NAS `work/policy_upd/_assembly_tagged_1217.json`. 이 파일이 커밋되기 전에 `build_tag_batches --only-new` 를 돌리면 3,101건을 다시 판정하게 되니 먼저 이 사본을 `data/` 에 놓을 것.
> 🔴 Codex 가 쓴 총평·보드 요약에 `(in.json:N)` 같은 작업 파일 인용 꼬리가 붙었다(12-17, 259곳 — 커밋 전 규칙 점검에서 잡아 지움). Codex 결과를 합치기 전에 `grep -c "in.json"` 이 0인지 볼 것.
> 이번에도 '명단에 없는 이름' 48건이 빠졌다(아래 두 줄과 같은 원인일 가능성 — 확인 안 함). 후보자 목록은 `cabinet_roles.json` `notYetAppointed`(홍익표 통일·강금실 국정원장·교육부 공석).
- [ ] 국회 발언 이름 정규화 — 회의록에 한자로 적힌 `李憲昇`(이헌승) 발언 7건이 '명단에 없는 이름'으로 빠졌다. 수집 단계에서 한자 이름을 한글로 바꾸는 표가 필요하다(키에 이름이 들어가 판정 아카이브와 맞춰야 함).
- [ ] 의원 명단 — `김의겸` 발언 2건이 명단에 없어 빠졌다. 22대 재·보궐 당선자 반영 여부 확인.
- [ ] 10월 국정감사 회의록 — 10/19 기준 국회도서관에 10월분 21건뿐. 올라오면 `--since=2026-10-01` 로 다시 수집·판정.
- [ ] 회의록 corpus.db(131회의) — 지금 정본은 NAS `/volume2/homes/yongsilver/work/policy_upd/_corpus/`(8/24 Archive 의 112회의 + 이번 19건). 다음 갱신은 여기서 이어받는다. 작업 폴더를 지울 거면 `_corpus` 를 Archive 로 다시 묶어 둘 것.
- [ ] 청와대 후보자 — `data/cabinet_roles.json` 의 `notYetAppointed`(김승원·용혜인)가 임명되면 조직도·직위 반영.

## F. 🔴 NAS 폴더명 원복 — autodeploy 가 멈춰 있다 (2026-08-24~)

> **2026-10-24 실측**: ✅ 폴더명은 원복됐다(`/volume2/docker/policy` — 10-19 배포 컨테이너도 이 경로). 아래 '고치는 법' 의 3줄은 할 필요 없다.
> 🔴 그런데 **DSM 작업 스케줄러에 autodeploy 작업이 없다**(NAS `/etc/crontab` 에 없음, `autodeploy-loop.sh` 프로세스도 없음, `runtime/deployed.sha` 없음).
> 남은 일은 하나 — DSM 에 다시 등록(사용자 GUI 작업, DEPLOY.md ②). 등록 전까지는 push 해도 NAS 에 안 따라온다.

**증상**: GitHub 에 푸시해도 NAS 에 자동 반영되지 않는다. 매번 사람이 SSH 로 배포해야 한다.

**원인**: 2026-08-24 프로젝트 종료 작업 때 NAS 폴더를 `policy` → **`policy.종료_20260824`** 로 바꿨는데,
`scripts/autodeploy.sh`·`scripts/autodeploy-loop.sh` 가 `DIR=/volume2/docker/policy` 를 **하드코딩**한다.
DSM 작업 스케줄러 등록 명령도 `sh /volume2/docker/policy/scripts/autodeploy-loop.sh` 라 경로를 못 찾는다.
같은 이유로 그 사이 사이트도 3일간 죽어 있었다(컨테이너까지 `compose down` 돼 있었음 — 2026-08-27 복구).

**고치는 법** — 폴더명을 되돌리는 게 정답이다(스크립트 3곳을 고치는 것보다 안전하다).
```
sudo /usr/local/bin/docker compose -p policy down
sudo mv /volume2/docker/policy.종료_20260824 /volume2/docker/policy
cd /volume2/docker/policy && git pull && sudo /usr/local/bin/docker compose up -d --build
```
- 🔴 폴더명이 바뀐 상태에서 띄울 땐 **`-p policy` 필수** — 안 붙이면 compose 기본 프로젝트명이 달라져
  기존 `policy-app:latest` 이미지를 못 찾고 J4125 로 5~10분 재빌드한다.
- 되돌린 뒤엔 `-p` 없이 그냥 `docker compose up -d` 로 충분하다.
- 원복 후 DSM 작업 스케줄러의 autodeploy 작업이 다시 도는지 확인할 것
  (부팅 트리거 루프라, 필요하면 스케줄러에서 수동 1회 실행).

**교훈**: "이제 개발 안 한다"는 배포를 내리라는 뜻이 아니다. 종료 작업에 `compose down`·폴더명 변경을
묶지 말 것 — 이 프로젝트는 Claude API 를 안 써서 띄워두는 비용이 사실상 0이다.
