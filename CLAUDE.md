@AGENTS.md

# policy — 정책돋보기 (SK E&S 판, 회사 조별과제 7조)

## 🟢 지금 상태 (2026-10-24 NAS 실측)

- 🟢 **운영 계속 — 폐지 보류**(2026-10-25 사용자 정정: '회사에서 아직 평가 중' — 내리지 말 것). 10-24 에 적었던 '10-31 까지만 운영 후 폐지'는 취소됐다. 폐지가 다시 정해지면 순서는 `C:\AI\CLAUDE.md` '앱을 종료·폐기할 땐' 체크리스트(컨테이너 내리기 → NAS 보관 → 주소·터널 정리 → home-watch `docker.ignore` → 8888·공통 문서).
- ✅ 2026-10-28 사용자 결정으로 막음: 공개 주소(터널)로 온 수집 실행 요청은 `pipeline/serve.mjs` 가 403 으로 거절한다. 실행은 `ys:8007` 에서만(CHANGELOG 10-28).
- **사이트는 운영 중이다.** 2026-08-24 에 개발 '종료'로 정했지만 배포는 내리지 않았고(8/27 복구), **2026-10-19 데이터 전면 갱신**을 했다(CHANGELOG).
- NAS `/volume2/docker/policy` — `policy-web`(호스트 `127.0.0.1:8007` → 8137 — 2026-10-30 집 와이파이 주소 막음, healthy) · `policy-scheduler`(기사 매일 07시 1번 — 2026-10-30 하루 5번에서 줄임 + 회의록 PDF 05:30) ·
  `policy-tunnel` → `https://7.yes-i-can.kr`(응답 200, **Cloudflare Access 없음** — 주소만 알면 열린다). `policy-collect` 는 10-19 갱신 때 쓴 1회용 수집 컨테이너(멈춘 채, 재시작 안 함).
- 🔴 **자동배포는 안 돈다** — DSM 작업 스케줄러에 autodeploy 작업이 없고(crontab 에 없음) 루프 프로세스도 없다. `runtime/autodeploy.log` 마지막 기록 2026-08-08.
  push 뒤 NAS 반영은 SSH 로 `git pull` + `compose up -d --build`(DEPLOY.md E). NAS 폴더명(`policy.종료_20260824`)은 원복돼 있다.
- 로컬 `C:\AI\policy` 는 2026-10-19 노트북(SKES23)에 GitHub 에서 **다시 clone** 한 것이다. `C:\AI\_corpus`·`C:\AI\SKpolicy` 는 이 PC 에 없다 —
  회의록 `corpus.db`(131회의) 정본은 NAS `/volume2/homes/yongsilver/work/policy_upd/_corpus/`, 8/24 묶음은 NAS `Archive/2026-08-24_종료프로젝트/`.
- 커밋은 `main` 에 바로 한다(8월 이후 전부). 팀 브랜치(`minjeong`·`jiyechoi`·`feature/*`)는 2026-07-23 이후 새 커밋 없음.

## 📝 남은 것 (2026-11-01 전수감사에서 넘긴 것)

- **사용자 결정**
  - Next 앱(`app/`·`components/`·`public/`·`next.config.ts`·`AGENTS.md` 등) — 배포 밖이고 아무도 안 쓴다. 지울지(팀 저장소라 팀 의견도). 11-01 에 `next`·`react` 는 운영 의존성에서 개발용으로만 내렸다(이미지에 안 들어감).
  - 화면 '🔄 업데이트' 단추 + `/api/update`·`/api/update-cabinet` — NAS `.env` 에 `ASSEMBLY_API_KEY` 가 없어 국회 쪽은 늘 실패하고, 회의록은 스케줄러가 매일 받는다. 접을지. (11-01: 이 화면이 보낸 요청만·한 번에 하나만 받게 막았고, 국회 단추가 쓰는 `data/members.json` 을 기사 수집이 더는 안 읽는다.)
  - `scripts/autodeploy.sh`·`autodeploy-loop.sh` — 등록 안 돼 안 돈다(위 '지금 상태'). 지울지, 다른 방처럼 `git push nas main` 훅으로 바꿀지.
- **보고만(low)**
  - 아무도 안 읽는 데이터 파일: `data/_manual_assembly.json`·`_manual_statements.json`·`_excerpts_missing.md`·`utterances.json`(옛 2단계 산출물)·`cabinet.json`(build_cabinet2 가 쓰지만 화면은 web/cabinet.js 만 읽음).
  - compose 의 `env_file: .env` 를 웹·스케줄러가 통째로 받는다(지금 `.env` 엔 터널 토큰뿐). 키가 늘면 서비스별로 나눌 것.
  - `googleapis` 173 아래 `glob`·`minimatch` 중간(moderate) 취약점 5건 — 고치려면 googleapis 189 로 큰 판 올림. 드라이브 올리기는 `GOOGLE_*` 가 없어 NAS 에서 안 돈다.
  - 큰 파일 쪼개기 후보(시험 없음): `web/app.js` 600줄, `collect_assembly_speeches.mjs`. `merge_cabinet_judged.mjs`(옛 수동 판정 병합 — 판정 대장을 안 고침)는 문서에서 `collect_cab.mjs` 로 바꿔 두기만 했다.
- ✅ **헤드방에 넘겼던 것 — 끝남**: home-watch `config.toml` `[[files]]` 에 `policy/runtime/cabinet_last_success.json` 낡음 감시(max_age_h 30)가 등록돼 있다(2026-11-08 감사 확인). 회의록 받기가 30시간 넘게 멈추면 home-watch 가 알린다.

## 🔒 업데이트 중단 (2026-11-08 사용자 결정 — "정책사이트는 업데이트 중단.")

- **코드는 더 고치지 않는다.** 위 '남은 것' 도 그대로 둔다(다시 열 때 참고용). 사이트·컨테이너·주소(`7.yes-i-can.kr`·`ys:8007`)는 **그대로 운영** — 종료 = 개발 중단일 뿐, 내리라는 뜻이 아니다.
  - 예외(2026-11-12 사용자 "정책저장소도 지적이 있으면 그냥 고쳐줘"): 그날 Codex 감사 지적 5건만 고쳤다(CHANGELOG 11-12). 결정 자체는 그대로 — 그 뒤로도 새로 고치지 않는다.
  - 예외: 2026-12-17 사용자 요청으로 데이터 전면 최신화 1회(개발 아님). 조직도·직위·회의록·국회 발언·기사·AI 총평·보드 모두 반영 끝(CHANGELOG 12-17). 판정 대장 `data/_assembly_tagged.json` 도 사용자 허락으로 실명 검사 예외 커밋(AUTOMATION_TODO §G).
- 주간 코드 감사에서 뺐다: `C:\AI\_공통규칙\code_scan.py` `EXCLUDE` · `C:\AI\.claude\skills\rule-check\SKILL.md` 모델 표(취소선). 기준선 `last_full.json` 의 `policy: 13ad9f9` 는 남겨 둠 — 다시 열면 그 해시..HEAD 가 감사 범위.
- 11-08 주간 감사 low 4건은 고치지 않고 닫음(CHANGELOG 2026-11-08). 보안·개인정보 위험은 없다고 판단.
- **용도 = 가끔 남에게 포트폴리오로 보여주기**(링크 `https://7.yes-i-can.kr`). 보관(8888 카드 빼기·컨테이너 내리기)으로 바꾸지 말 것. 매일 자동 수집(05:30 회의록·07:00 기사)도 **그대로 둔다**(2026-11-08 사용자 '그냥 놔둬' — 굳히자고 다시 묻지 말 것).
- **배포 뒤 확인할 것**: 다음 05:30 회의록 받기 뒤 `runtime/cabinet_last_success.json` 이 생기면 성공(받기 실패가 있으면 안 생기고 로그에 '실패 code=1'). 다음 07:00 기사 수집 뒤 `runtime/news.json` 에 'Google 뉴스가 전세계…' 발췌가 0건이면 성공(11-01 NAS 8건).

## 📜 당시 기록(참고) — 2026-08-14 토큰 절감 인수인계

> ✅ **2026-10-24 점검 정정: 아래 6가지는 2026-08-14 에 적용 끝났다**(§1 = `593fe6e`, §4·§5 = `32cd224`). `cab_todo.mjs` 는 이제 `corpus.db` 에서 읽는다.
> 남은 미준수는 하나 — `collect_assembly_speeches.mjs` 가 아직 엑셀(xlsx)을 직접 읽는다(원본 기본 위치 `C:/AI/_corpus/assembly_raw` 는 NAS 아카이브로 내려가 이 PC 에 없고, 없으면 `data/raw_speeches/` 를 쓴다).
> 아래 글은 당시 상태를 그대로 둔 것이라 "안 지키고 있다" 같은 문장은 **지금 사실이 아니다.**


**`HANDOFF_토큰절감_SKpolicy에서.md`** — 이 방에서 분기해 나간 `C:\AI\SKpolicy`(AI보좌관, SK 그룹사 판)에서
하루 동안 44M 토큰을 쓰며 실측·정정한 것들이다. 여기 적용해야 할 것이 6가지 있고,
그중 **§1 은 토큰 0으로 청와대 판정이 78→112회의가 된다**(호환성 실측 완료).

특히 아래 두 가지는 **규칙**이라 매번 지켜야 한다:

### ① 원본(PDF·엑셀·HWPX)은 최초 1회만 읽는다 — 그 뒤 모든 소비는 corpus.db 에서

> 사용자 지시(2026-08-14): "엑셀·PDF 원본은 최초 1회 json으로 DB화 하고 **다시 읽지 않는 것을 원칙**으로 하고,
> 모든 데이터는 최초에 json 같은 읽기 쉬운 것으로 DB화를 하고 **거기서만 읽는 것**으로 모든 경로를 바꿔줘."

```
[원본 PDF·엑셀·HWPX]  ──최초 1회──▶  [corpus.db]  ──▶  판정·검색·화면빌드
   _corpus/*_raw/                     여기서만 읽는다
```

⚠ ~~**지금 이 방은 이 원칙을 안 지키고 있다**~~(2026-08-14 실측 — 같은 날 고침, 위 정정 참고):
`cab_todo.mjs` 가 PDF 경로를 AI 에 넘기고, `collect_assembly_speeches.mjs` 는 엑셀을 **매 실행 전량 재파싱**한다.
`corpus.db` 를 만들어 놓고도 아무도 안 쓴다. 상세·고치는 법은 위 문서 §4.

### ② 토큰의 주범은 "에이전트 개수"다 — 파일 크기가 아니다

에이전트 1개당 고정비가 약 **66K 토큰**(시스템 프롬프트+도구정의+지시문+스키마)이라,
"항목 1개 = 에이전트 1개" 구조면 고정비가 항목 수만큼 곱해진다.
파일 형식을 PDF→텍스트로 바꾸는 건 **5.3%뿐**이었다(A/B 실측).
→ **줄이려면 에이전트 1개가 더 많은 일을 하게 하라.** 상세는 위 문서 §2·§3.

🔴 **"파일이 크니까 비싸겠지" 같은 직관으로 큰 결정을 내리지 말 것.** 같은 작업을 조건만 바꿔
2회 돌리고 `subagent_tokens` 를 비교하면 30초에 끝난다. SKpolicy 는 이 착각으로 "5배 절감"이라
잘못 보고했다가 A/B 에서 5.3%로 정정했다.

## 워크스페이스 공통 규칙

상위 `C:\AI\CLAUDE.md` 가 자동으로 읽힌다. 특히 §①-B(원본 1회 파싱)·§①-C(아끼려고 쓰는 사용량은 옳다)·
§①-D(에이전트 개수가 진짜 레버)가 이 방에 그대로 적용된다.

## 이 저장소 특성

- **6인 협업 repo**(`vrlaalsv-cell/policy`). 이 PC 의 git 이름은 `minjeong`, 작업은 `main` 에 직접 한다(위 '지금 상태').
  커밋·푸시 전에 `git status`·`git log` 로 팀 변경을 먼저 확인하고, 가능하면 팀에 알릴 것.
- 배포: NAS 8007 · Cloudflare 터널 **7.yes-i-can.kr** (조 번호 = 서브도메인)
- 원문 코퍼스는 `C:\AI\_corpus` 를 `SKpolicy` 와 **공유**했었다(git 밖, 규칙은 `_corpus/README.md`). 2026-08-24 로컬에서 내렸다 — 지금 위치는 위 '지금 상태'.
