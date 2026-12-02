# 🧩 HUFS Quest 기능 구조도

> 기능이 어디에 있고 무엇과 연결되는지 한눈에 보는 문서입니다. **기능 상태가 바뀌면 이 파일도 같은 PR에서 고칩니다.**
> 마지막 수정: 2026-12-01(맵 새 그림체 표본 구역 `?mapStyle=b`) · 2026-11-28(실시간 행사 기능 삭제) · 일정과 담당자는 [ROADMAP.md](ROADMAP.md) · 만들지 않는 것은 [PRD.md](PRD.md)

## 구조도

```mermaid
flowchart LR
    user["사용자<br/>재학생 로그인 · 게스트"]

    subgraph game["게임 화면 · src/ (Phaser)"]
        explore["캠퍼스 탐험<br/>맵 이동 · 미니맵 · 정문 기둥 · 현수막<br/>새 그림체 표본 구역(?mapStyle=b, 잔디광장 · 도서관)"]
        search["빠른 검색창<br/>공식 문서 근거 답변 · 출처 수집일"]
        quiz["O/X 퀴즈<br/>100문항 · 경험치"]
        daily["일일 퀘스트<br/>스탬프 랠리 4곳(부스 · 팻말) · 일일 퀴즈 · HUD 창"]
        notice["마감 임박 공지<br/>D-day 정렬"]
        mapInfo["건물 정보 · 맵 기준일<br/>buildingInfo.js · 형식·화면 완료, 내용 입력 중"]
        progress["진행 저장 연결<br/>progressApi.js · 지금은 가짜 모드"]
        login["학교 이메일 로그인<br/>메일 아이디 · 6자리 코드 · 진짜 메일 로그인 완료"]
    end

    rules["진행 규칙<br/>shared/progressRules.js · 서버와 화면이 같이 씀"]
        rallyBank["부스 문제 은행<br/>shared/stampRally.js · 서버와 화면이 같이 씀"]
    calRoute["학사일정 바로 찾기<br/>shared/calendarRoute.js · 날짜 질문 학기 고르기<br/>shared/academicCalendar.js 2026 · 2027학년도"]
    calRoute["학사일정 바로 찾기<br/>shared/calendarRoute.js · 날짜 질문 학기 고르기<br/>shared/academicCalendar.js 2026 · 2027학년도"]
    rallyBank["부스 문제 은행<br/>shared/stampRally.js · 서버와 화면이 같이 씀"]
    subgraph server["서버 함수 · api/ (Vercel)"]
        ask["ask.js<br/>질문 쪼개기 · 하위 질문별 동시 검색 · 답변 생성 · 날짜 근거 검사"]
        sourceDates["sourceDates.js<br/>조각 수집일 조회 · 한국 날짜 변환"]
        campusNotice["campusNotice.js<br/>글로벌캠퍼스 질문 · 근거 없는 글로벌 문장 → 서울캠퍼스 기준 안내 + 학교 페이지 링크"]
        deadlines["deadlines.js<br/>공지 D-day 계산"]
        rewardNotice["reward-notices.js<br/>지도 신고 반영 보상 알림 가져가기"]
        mapReport["map-report.js<br/>게임 안 지도 신고 · 하루 5건"]
        newApi["진행 저장 서버 함수<br/>progress · quiz · quest · check-in"]
        limiter["사용량 제한 · 답변 캐시<br/>학생 계정 · 게스트 IP 해시 · 하루 상한"]
    end

    subgraph external["외부 서비스"]
        clova["CLOVA Studio<br/>질문 정제 · 임베딩 · 답변"]
        supaAuth["Supabase Auth<br/>이메일 OTP · 학교 메일만"]
        vector["Supabase 벡터 DB<br/>학사 문서 242조각"]
        userDb["Supabase 사용자 DB<br/>진행 · 포인트 · 사용량 카운터"]
        vectorNext["Supabase 시험용 벡터 DB<br/>chunks_next · 문서 확대 시험"]
    end

    collect["학사 페이지 수집<br/>scripts/ · 공개 페이지 27곳 · 표 정리 4곳 · 11/20 사이트맵 후보 48곳 추가"]

    user --> game
    user --> login
    login -.->|"VITE_AUTH_MODE=real"| supaAuth
    login -->|"로그인 토큰"| progress
    search --> ask
    notice --> deadlines
    progress -.->|"재학생 접속 중 15초마다 · 접속 때 바로"| rewardNotice
    rewardNotice -->|"지도 신고 알림만 셈"| userDb
    mapInfo -->|"실제와 달라요(로그인 학생)"| mapReport
    mapReport -->|"저장 · 팀 accepted → 트리거가 경험치 20 · 알림"| userDb
    quiz --> progress
    quiz -->|"오늘 정답 수"| daily
    explore -->|"부스 · 시설 안내문 팻말"| daily
    daily -->|"부스 답 · 완주 · 보너스"| progress
    mapInfo -->|"문제 · 보기의 근거(공식 출처 항목)"| rallyBank
    rallyBank --> daily
    rallyBank -->|"오늘의 문제 다시 골라 채점"| newApi
    progress -.->|"서버 완성 후 real 모드"| newApi
    rules --> progress
    rules --> newApi
    explore --> mapInfo
    ask --> limiter
    ask --> calRoute
    limiter --> userDb
    ask --> clova
    ask --> vector
    ask --> sourceDates
    ask --> campusNotice
    sourceDates -->|"collected_at 조회"| vector
    sourceDates -->|"시험 DB 사용 시"| vectorNext
    newApi --> userDb
    collect --> vector
    collect -.->|"ingest --target next"| vectorNext

    classDef done fill:#E1F5EE,stroke:#0F6E56,color:#085041
    classDef partial fill:#FAEEDA,stroke:#854F0B,color:#633806
    classDef todo fill:#FAECE7,stroke:#993C1D,color:#712B13,stroke-dasharray:5 3

    class search,ask,deadlines,clova,vector,collect,supaAuth done
    class explore,quiz,notice,progress,rules,userDb,login,limiter,mapInfo,newApi,vectorNext,sourceDates,rewardNotice,mapReport,daily,rallyBank,calRoute,campusNotice partial
```

| 색 | 상태 |
| --- | --- |
| 🟩 초록 | 동작 중 |
| 🟨 노랑 | 일부 구현 (예: 공지는 예시 데이터, 진행 저장은 서버 없이 가짜 모드) |
| 🟥 빨강 점선 | 본선에서 만들 것 |

화면 전체에 걸친 기능인 **한/영 다국어**와 **외부인(게스트) 모드**는 이미 동작 중이라 상자로 따로 그리지 않았습니다.

## 구조도 고치는 법

상자 색은 맨 아래 `class` 세 줄이 정합니다. 기능이 완성되면 그 이름을 다른 줄로 옮기면 됩니다.

```
class search,ask,deadlines,clova,vector,collect,supaAuth done      ← 동작 중
class explore,quiz,notice,progress,rules,userDb,login,limiter,mapInfo,newApi,vectorNext,sourceDates,rewardNotice,mapReport,calRoute,campusNotice partial    ← 일부 구현(지도 신고 보상 알림은 SQL 010 실행. 학사일정 바로 찾기는 11/27 코드 · 시험용 DB 반영, Preview 평가 전. 글로벌캠퍼스 안내는 12/2 코드, 평가 대기)
(만들 것 todo: 11/19 기준 없음. 새로 만들 기능이 생기면 `class 이름 todo` 줄을 다시 추가)
```

- 예: 건물 정보 분리가 완성되면 `mapInfo`를 `todo` 줄에서 지우고 `done` 줄에 넣습니다.
- 건물 내부 진입과 행사 마커는 PRD '하지 않을 것'에 따라 11/18 구조도에서 뺐습니다. 11/28 실시간 행사 기능(행사 표 · 행사 제보 · `api/events.js` · `api/event-report.js`)도 삭제(PM 결정: 이종헌)해 상자와 연결선을 뺐습니다. Supabase 표(008 · 009)와 SQL 파일은 기록으로 남깁니다.
- 새 기능을 추가하면 알맞은 `subgraph` 안에 `이름["제목<br/>한 줄 설명"]` 한 줄을 넣고, 연결선(`A --> B`)과 `class` 줄도 추가합니다.
- 점선(`-.->`)은 아직 실제로 오가지 않는 연결입니다. 진행 저장은 서버가 생기면 `VITE_PROGRESS_MODE=real`로, 로그인은 Supabase 메일 설정 후 `VITE_AUTH_MODE=real`로 전환해 실선이 됩니다. 두 값은 따로 고릅니다([AUTH_SETUP.md](AUTH_SETUP.md) 0장).
- GitHub에서 파일을 열면 바로 그림으로 보입니다. 그림이 깨지면 따옴표나 괄호가 빠졌는지 확인하세요.

## 상자별 파일과 담당

| 상자 | 주요 파일 | 담당 |
| --- | --- | --- |
| 캠퍼스 탐험 | `src/scenes/CampusScene.js`, `src/scenes/MapScene.js`(전체 지도 · 나침반), `src/data/world.js`(맵 선택: 기본 v2, `?map=v1`이면 옛 타일맵 — 12/3 밤 동결 뒤 이상 없으면 v1 삭제). **v2**: `src/data/campusV2Data.js`(미터 좌표 다각형. 12/2 18차부터 건물 항목의 `b` 칸 = 새 그림체 전용 모양, 재질 격자는 `campusV2.js` `rasterOf(variant)`로 그림체마다 하나씩) → `src/data/campusV2.js`(정문 진입로 기준 65.6° 회전 · 픽셀 채우기 · 1m 판정 격자 · 발 상자 이동 · 입구 · 퀴즈 상자 자리) → `src/gfx/campusV2Paint.js` · `campusV2Texture.js`(2×2 조각 텍스처, 축소 지도). **새 그림체 B방식(12/1, 표본 구역 단계)**: 주소에 `?mapStyle=b`가 있을 때만 `campusV2Texture.js`가 `src/gfx/campusV2PaintB.js` `pickPaintRegion`으로 새 색칠(`paintRegionB`)을 고름 — 기존 그림을 칠한 뒤 새 그림체 구역(`campusV2Data.js` `MAP_B_ZONES_M`: 표본 → A 정문 진입로 → B 본관 · 역사관 → C 인문과학관 → D 서쪽 → E 나머지, 12/1 밤 기준 캠퍼스 전체)의 바닥과 구역 건물 픽셀만 덮어씀. 건물 외관(벽 높이 · 무늬 · 지붕)은 `src/gfx/campusV2BuildingsB.js`, 색은 `src/gfx/campusV2PaletteB.js`. 배포 때 `scripts/map/bake-campus-b.mjs`(`prebuild`)가 맵 전체를 `public/maps/campus-b.png`로 미리 굽고(커밋 안 함) 게임은 그 그림을 불러 씀 — 없으면 브라우저에서 그림. 본관 앞 데크 계단 · 지하주차장 입구 · 역사관 밑 미네르바 입구는 `campusV2Data.js` `DECK_STEPS_M` · `PARKING_RAMP_M` · `MINERVA_ENTRANCE_M`이 자리를 정하고, 새 그림체에서만 걷기 판정 · Minerva Complex 이름표 · 안내 자리가 바뀜(`campusV2.js` `walkGridOf("b")` · `groundDropB`). 세워 놓는 물체(분수 물결 · 긴 의자 묶음)는 `src/gfx/mapPropsB.js` + `public/sprites/map/`의 PNG(PixelLab + Aseprite, `?mapProps=0`이면 끔). 파라미터가 없으면 기존 `paintRegion` 그대로. 지형 높이 데이터 `ELEVATION_LINE_M` · `STAIR_ZONES_M`(경사로 · 계단 · 스탠드)는 **그림 전용**이며 `campusV2.js`(판정 · 재질 격자)는 가져오지 않음. 테스트 `tests/campusElevation.test.js`(판정 격자 · 재질 격자가 작업 전과 같음, 표본 사각형 밖은 기존 그림과 같음). 확인용 스크립트 `scripts/map/`(`elevation-overlay.mjs` 높이 대조 그림 · `sample-capture.mjs` 표본 구역 전후 · 도서관 확대 · `screen-capture.mjs` 개발 서버의 실제 게임 화면 · `png.mjs`, 새 패키지 없음). 규칙은 [`docs/GRAPHICS.md`](GRAPHICS.md) 14장. **정문 기둥 · 현수막(11/27, v2 전용)**: `campusV2Data.js` `GATE_PILLARS_M`(받침 미터 다각형) → `campusV2.js` `GATE`(받침 6m×2m를 판정 격자에서만 막음 · 그림 사각형 · 깊이 = 받침 바닥 − 8, `gateRects`로 퀴즈 상자 후보 제외) → `src/gfx/campusGate.js`(비대칭 기둥 동 · 서 거울 · 현수막 도트와 5×7 도트 글꼴을 코드로 찍어 텍스처 3장, `addCampusGate`가 이미지 3장으로 세움). 시작 위치 `SPAWN_M`은 첫 화면에서 정문이 미니맵 · HUD에 가리지 않는 자리(11/27 서쪽 6m), "정문 & 진입광장" 이름표 자리는 `OPEN_SPACES_M` `tagM`. 정문 그림은 `CampusScene`이 세움(v2일 때만, 건물 이름표는 정문 그림을 피하고 가리면 `buildingLabels.js` `liftClear`로 위로). 테스트 `tests/campusGate.test.js`. **v1**: `src/data/campus.js`(88×90 타일), `src/gfx/textures.js`. 기준은 [`docs/GRAPHICS.md`](GRAPHICS.md). 건물 이름표: `src/data/buildingLabels.js`(입구에 가까운 지붕 위, 넘치면 작게 → 두 줄 → 지붕 가운데, 캐릭터보다 아래 깊이, 안내원 글자 칸은 피함). **정문 고정값**: `campusV2Data.js` `DOOR_OVERRIDES`(11개 건물, 11/25 종헌 지정 자리 · 외벽 면) → `campusV2.js` `computeDoors`가 자동 입구를 덮어씀, 문 그림은 면 방향대로. **건물 소개 안내원**(13곳: 정문 지정 11곳 + 법학관 + Minerva Complex(정문 대신 이름표 옆, `guides.js` `GUIDE_NEAR_LABEL`), 정문안내실은 `officeView.js` `GUIDE_EXCLUDED`로 제외): `src/data/guides.js`(문 바로 옆 칸 · 발밑 이름표 칸) → `world.js` `place.guide` → `CampusScene`(안내원 · 발밑 "건물 소개 안내원" 작은 이름표 · 머리 위 말풍선 `src/ui/guidePrompt.js` "[Enter] 시설 소개"(남색 반투명 + 키 모양), Enter · 안내원 클릭 · 문구 터치로 `src/ui/officeOverlay.js` 창, 거리 `src/ui/officeView.js` `GUIDE_RANGE`, 안내원 칸은 지나갈 수 없음). 테스트 `tests/buildingGuide.test.js` · `tests/campusV2.test.js`(통로 · 끼임 방지 포함) · `tests/buildingLabels.test.js` · `tests/campusDrawn.test.js`(모든 건물이 텍스처 · 축소 지도에 그려지고 윤곽선이 있는지, 두 줄 이름) · `tests/campusLayout.test.js`(v1) **주인공 그림(11/30)**: `public/sprites/player/player.png` + `player.json`(PixelLab 32×32 걷기 4방향 × 6장, Aseprite로 묶은 시트) → `TitleScene` preload → `src/gfx/playerSprite.js`(기본 2/3 배율, `?charScale=1`이면 32px 그대로, `?char=v1` 또는 불러오기 실패면 `textures.js`의 옛 16×16 코드 그림, 발 상자 10×7은 그대로 두고 origin · offset 계산) → `textures.js` `registerTextures`(walk-down/up/left/right) · `CampusScene`. 테스트 `tests/playerSprite.test.js`. 크기는 2/3 배율로 확정(11/30), west 걷기 얼굴 색 수정 스크립트 `scripts/sprites/fix-west-skin.lua` | 이종헌 |
| 빠른 검색창 | `src/ui/searchBar.js`(12/2~ 터치 기기에서는 입력칸을 누르면 `src/ui/mobileSearch.js`의 휴대폰 검색 화면이 열림 — 화면 맨 위 고정, 높이 = 보이는 화면, 닫히면 `CampusScene.resumeFromMobileSearch`가 질문을 넘김, 테스트 `tests/mobileSearch.test.js`. 포커스 판단은 `src/ui/searchBarFocus.js` — 맵을 누르거나 질문을 보내거나 Esc를 누르면 입력칸 · "질문" 버튼의 포커스를 빼서 방향키가 게임에 닿게 함, 12/1 · 테스트 `tests/searchBarFocus.test.js`) → `src/data/askApi.js` → `api/ask.js` (11/20~ `shared/academicDate.js`: 한국 시간 오늘 날짜 · 현재 학기를 지시문에 붙이고, 답변의 날짜(연-월-일 · 월-일)나 연도(YYYY학년도 · YYYY년)가 근거 조각에 없으면 "찾지 못함"으로 바꿈. 테스트 `tests/academicDate.test.js`. 11/20~ `api/_lib/decompose.js`: 질문을 하위 질문 최대 2개로 쪼개(`parseQueries`) 하위 질문마다 동시에 벡터 검색하고 `mergeDocs`로 합침, RPC는 `CHUNKS_RPC`(match_chunks · match_chunks_next만 허용). 테스트 `tests/decompose.test.js`. `api/_lib/answerFormat.js`: 답변의 줄 맨 앞 번호 목록을 지우고, 넘긴 자료 수를 넘는 인용 번호를 지움. 11/22~ 출력 상한(400)에 걸려 끊긴 답은 끝난 문장까지만(`trimTruncated`). 테스트 `tests/answerFormat.test.js`. 11/27~ `api/_lib/contactGuard.js`: 답의 이메일 · 전화번호 · 인터넷 주소가 근거 조각(제목 · 본문 · 출처 주소)이나 질문에 없으면 원문 보여 주기로. 테스트 `tests/contactGuard.test.js`. 12/2~ `api/_lib/campusNotice.js`: 글로벌캠퍼스만 물으면 AI 답 대신 "서울캠퍼스 기준" 안내(mode `campus`), 근거에 글로벌 내용이 없는데 답에 글로벌캠퍼스 문장이 있으면 지우고 안내를 붙임. 안내 링크는 출처 목록 맨 위 "↗ 글로벌캠퍼스 기준: 페이지"(`DialogScene.js` · `state.js` `aiCampusLink`). 테스트 `tests/campusNotice.test.js`) | 신중혁 |
| 학사일정 바로 찾기(C03) | `shared/calendarRoute.js`(날짜 질문 판별 · 대상 학기 규칙 · 근거 줄 · termBasis · alternatives · clarify), `shared/calendarTerms.js`(동의어 표), `shared/academicCalendar.js`(`npm run calendar`로 생성, 11/27~ 2026 · 2027학년도 126행) ← `api/ask.js`가 검색 앞단에서 호출, 화면 `src/scenes/DialogScene.js`(기준 학기 작은 글씨 · 다른 학기 버튼), 규칙 `docs/ACADEMIC_CALENDAR.md` 10장, 테스트 `tests/calendarRoute.test.js` | 이종헌(11/27 이어받음) · 신중혁 |
| 출처 수집일 | `api/_lib/sourceDates.js`: 검색된 조각 ID로 `chunks` 또는 `chunks_next`의 `collected_at` 일괄 조회, 한국 시간 기준 YYYY-MM-DD 변환. `api/ask.js`의 `citedSources()`가 기존 출처에 `collectedAt` 추가. 동일 URL은 확인 가능한 날짜 중 가장 오래된 수집일 표시. 조회 실패 또는 날짜가 없으면 기존 출처 유지. `src/scenes/DialogScene.js` · `src/state.js`에서 한·영 표시. 테스트 `tests/sourceDates.test.js` · `tests/answerCache.test.js`. SQL 변경 없음, Preview 검수 예정 | 신중혁(서버·테스트) · 이종헌(화면 주 담당) |
| O/X 퀴즈 | `src/scenes/QuizScene.js`, `src/quizBoxes.js`(상자 자리는 `world.js` `WORLD.quizSpots`), `src/quizProgress.js`, `src/data/quiz.js` | 이종헌(배치) · 신중혁(문항) |
| 일일 퀘스트 (11/27 PM 결정: 이종헌) | **스탬프 랠리 4곳**(도서관 · 국제학사 및 학생회관 · 본관 · 인문과학관): `shared/stampRally.js`(대상 · 도장 약칭 · 건물별 3지선다 후보 8개 · 인문과학관 6개 = 모두 30문제 → 12/1 도서관 library-7을 근거 미확인으로 빼 도서관 7개 · 모두 29문제 → 12/1 오후 종헌 확인으로 library-7을 되살리고 노트북 · 24시간 열람실 문제 4개를 더해 도서관 12개 · 모두 34문제 → 12/2 PM 결정으로 층 문제 · 하는 일 문제 · 개발팀 현장 확인 근거를 허용해 국제학사 17 · 본관 14 · 인문과학관 8개 · 모두 51문제 → 12/2 정보 채우기로 편의점 문제(union-18, 오답 보기 예외 1건)를 더해 국제학사 18개 · 모두 52문제 → 같은 날 개발팀 결정으로 층 문제 함정 오답 3개 정정 · humanities-9 추가(인문과학관 9개 · 모두 53문제) · 도서관 포함 네 부스 출제 순서(`LIBRARY_ORDER` 등)를 12/3~12/9에 학생 대부분에게 쓸모 있는 문제로 다시 맞춤, 부스마다 12/3~12/9 출제 순서 고정(11/30, 난이도 쉬움 · 보통 · 어려움) · 한국 날짜로 정해지는 오늘의 문제 · 채점 → **12/2 개발팀 결정(하루 2문제)**: 날짜 고정 순서(`LIBRARY_ORDER` 등)를 없애고 `boothQuestionsFor`가 날짜 · 부스로 정해지는 섞기로 그날의 2문제를 고름(근거 시설 · 정답 글자가 다르고 어려움 ≤ 1. 12/3~12/9는 사람이 정한 고정표 `BOOTH_FIXED_WEEK`, 12/10부터 세는 한 바퀴 안에서는 같은 문제 없음), `gradeBoothChoices`가 보기 id 2개를 한 번에 채점(둘 다 맞아야 스탬프), 사실 문제(`kind: "fact"`, 정답 값이 시설 안내 근거 줄에 있음) 8개를 포함해 도서관 15 · 국제학사 18 · 본관 14 · 인문과학관 14개 · 모두 61문제. 문제 · 보기는 `buildingInfo.js` 공식 출처 항목에서만. **11/30 결정: 어려움 문제만 같은 건물 오답 허용**, 확인 표 `docs/booth-facilities-check.md`), `src/data/stampRallySpots.js`(출입구 옆 팻말 · 반대쪽 부스 자리 계산, 통과 불가 판정), `src/gfx/rallyTextures.js`(캐노피 부스 · 나무 팻말 그림, 도서관은 3/4 각도), `src/scenes/BoothScene.js`(부스 문제 창), `src/ui/stampMark.js`(도장 · 색종이 연출). 11/27 오후: **"건물 소개 안내원" NPC를 모두 없애고 시설 소개가 있는 13곳에 "[시설 안내문]" 팻말**(`signSpotOf`, 문과 같은 외벽에 붙임, 그림은 팻말 80% `SIGN_SCALE` · 부스 72% `BOOTH_SCALE` — 12/2 19차: 부스 그림을 화소 함수 `boothPixels`로 다시 그리고 자리를 `BOOTH_PINNED`에 고정, union 부스만 새 그림체에서 잔디광장 쪽, 지도 표식 `src/ui/quizDot.js` `drawQuizDot` · `drawBoothDot`을 미니맵과 일일 퀘스트 창 범례가 같이 씀)을 세워 거기서 `[Enter] 시설 소개`(`officeView.js` `officeSpot`)가 열림. 부스는 랠리 4곳만(문을 사이에 두고 팻말 반대쪽, 팻말 ↔ 부스 거리 예전의 1.5배). 출입문 그림은 1.5배(`campusV2.js` `DOOR_ART_SCALE` · `doorArtRect`, 팻말 · 부스가 2px 여유로 피함), 가로수는 길 위 · 크게 겹친 나무를 뺀 목록만 그림(`cleanedTrees`). **일일 퀴즈**: 오늘 맞춘 정답 n/5, 5개(`DAILY_QUIZ_GOAL`, 11/27 저녁 10 → 5)면 보너스. 화면 로직 `src/dailyQuests.js`(게스트는 메모리, 자정 넘김 30초마다 확인), HUD 창 `HudScene.renderDailyPanel` + 배치 `src/ui/hudLayout.js`, 상세 창 `src/ui/questOverlay.js`. 서버는 새 함수 · 새 SQL 없이 `api/quiz-answer.js`(`kind: "booth"` → `reward_log` source `stamp`) · `api/quest-complete.js`(`stampRally` · `dailyQuiz`를 날짜 붙인 id로) · `progress.daily`. 테스트 `tests/stampRally.test.js` · `stampRallySpots.test.js` · `dailyQuests.test.js` · `dailyQuestsServer.test.js` · `hudLayout.test.js` | 이종헌 |
| 마감 임박 공지 | `src/ui/deadlineOverlay.js` → `api/deadlines.js` ← `shared/deadlines.js` | 이종헌(화면) · 임현규(데이터) · 신중혁(추출) |
| 새 공지 알림 · 초안(운영 도구) | `.github/workflows/notice-watch.yml`(하루 3회) → `scripts/notice-watch.mjs` · `scripts/lib/noticeWatch.mjs`(고정된 목록 페이지 4곳에서 제목 · 게시일 · 글 번호만, 본문 안 엶) → 새 글 GitHub 이슈(담당 임현규). 사람이 본문을 `.local/notices/`에 복사 → `scripts/notice-draft.mjs` · `scripts/lib/noticeDraft.mjs`(공지 추출 도우미 실행 → `shared/deadlines.js`에 `checked` 없이 추가 → Draft PR). `api/deadlines.js`는 `checked` 있는 항목만 응답. 사용법 `docs/NOTICE_FLOW.md` | 임현규 |
| 공지 추출 도우미(CLI) | 팀원이 직접 복사한 공지 원문 → `scripts/extract-notice.mjs`(HyperCLOVA X 추출) → `scripts/lib/noticeDate.mjs`(날짜 해석) · `noticeEvidence.mjs`(원문 근거 연결) · `noticeExtract.mjs`(검증) → 입력용 JSON 초안 → 팀 검수 후 `shared/deadlines.js`에 수동 반영. 게시판 자동 수집 및 자동 데이터 반영 없음 | 신중혁 |
| 공지 추출 도우미(HCX-007, 연동 대기) | `scripts/extract-notice-hcx007.mjs`(원문 파일 · URL · 선택 게시일) → `scripts/lib/noticeHcx007.mjs`(Structured Outputs · 추론 끔 · 전화번호 · 이메일 줄 가림(12/1) · 개인정보 사전 검사) → `noticeHcx007Draft.mjs` · `noticeHcx007Date.mjs`(원문 날짜 검증 · 23:59 보완 · 연도 추정 · 복수 마감 · 요일 검증 · 줄 앞 번호와 ※ 문구(12/1)) · `noticeDept.mjs`(12/1 새 파일. 부서 판정: 기존 목록 대조 · 끝말 규칙 · 못 찾으면 부서 칸만 비움) · 기존 원문 검증 함수 → JSON 초안과 별도 `reviewNotes` · `extraNotes`(부서 · ※ 문구 메모) · 가린 줄 수 출력. `noticeDraft.mjs` · `notice-draft.mjs`가 게시일 전달 및 검수 메모를 기존 확인 목록에 연결. 실제 공지 데이터에는 메모와 `checked` 미포함. 검증 실패 시 종료 코드 1. 기존 HCX-005 EXTRACTOR 경로 유지, 11/30 담당자 전환 예정. 성능 검증 `docs/NCP_USAGE.md` | 신중혁 |
| 이미지 공지 OCR(운영 도구, 12/1) | 사람이 받아 둔 포스터 · 배너 이미지(`.local/`) → `scripts/notice-ocr.mjs` · `scripts/lib/noticeOcr.mjs`(12/1 새 파일. CLOVA OCR General V2, 표 추출 안 씀 · sha256 캐시 `.local/ocr-cache/` · 줄 묶기 (a) break · (b) position(기본, 여러 칸: 가로 간격 글자 높이 2배 이상이면 나눔 · 높이 1.6배 이상 다르면 안 묶음, 문장부호 · 기호만 된 조각은 높이 비교 없이 가장 가까운 줄에) · OCR 줄만 콜론 없는 "항목 이름 + 날짜"에 콜론 보완(기존 항목 이름 목록만) · 키 없음 · HTTP 오류 · 빈 결과 · 신뢰도 낮은 글자 많음이면 멈춤) → `notice-draft.mjs --image` · `notice-next.mjs --image`가 OCR 텍스트를 원문으로 기존 흐름(연락처 줄 가림 → HCX-007 → 원문 근거 검사 → 초안)에 넣고 '확인할 것' · 검수 문서 · Draft PR 맨 위에 "원문 출처: 이미지(OCR)" 문구. 키 `CLOVA_OCR_URL` · `CLOVA_OCR_SECRET`은 사람 PC `.env`에만(Actions 없음), OCR은 현금 과금. 제목은 OCR 입력에서만 연속 1~3줄을 이은 것도 근거로 인정(`noticeHcx007Draft.mjs` `findOcrTitleEvidence` · `validateHcx007Draft`의 `ocrTitle` · 추출 도우미 `--ocr`). 자동 초안은 표본 1장(273911)에서 아직 0건이라 `.local` OCR 줄 결과를 notice:next에 붙여 넣는 반자동으로 사용. 시험 `scripts/lib/noticeOcr.test.mjs` · 가짜 픽스처 `fixtures/ocr-poster-fake.json`. 사용법 `docs/NOTICE_FLOW.md` | 임현규 |
| HUD | `src/scenes/HudScene.js`. **게스트 상태창 [로그인하기] 버튼(12/1)**: 왼쪽 위 "게스트 모드" 창 안 오른쪽, 누르면 `CampusScene.goToLogin()`(지도 신고 창의 "로그인하고 제보하기"와 같은 흐름 → 타이틀의 재학생 로그인 창). 자리 · 크기 · 누를 수 있는 조건은 `src/ui/hudLayout.js` `guestLoginRect` · `guestLoginTouchRect` · `canGoToLogin`(창 크기 248×58은 그대로, 창이 열려 있으면 눌러도 아무 일 없음), 테스트 `tests/hudLayout.test.js`. 11/27 배치(PM 결정: 이종헌, 계산은 `src/ui/hudLayout.js` `hudSideLayout`): 왼쪽 위 상태창(그대로), **오른쪽 위 미니맵**(PC 216px · 휴대폰 180px — 11/27 오후 7% 줄임, 오른쪽 선 = 화면 폭 − 12, 위쪽 = 질문창 · KO/EN 아래 끝 + 8px — 질문창 숫자는 `src/ui/searchBarLayout.js`, 휴대폰은 질문창 최소 44px를 게임 좌표로 바꿔 계산, 이름표 8px, 건물명은 한 줄 `name`, 가장자리 이름표는 안쪽으로 당기고 겹치면 비켜 놓음), 그 바로 아래 **일일 퀘스트 창**(오른쪽 선 같음, 접힘 = 오른쪽 끝 탭 "◀ 일일 퀘스트", 펼침 = 왼쪽으로 열리는 낮고 넓은 창 "▶ 일일 퀘스트", 11/27 오후 7% 줄이고 제목 탭만 불투명 · 본문 바탕은 반투명 `DAILY_BODY_ALPHA` 0.55 · 글자는 불투명 + 1px 테두리), 오른쪽 아래 아이콘 버튼 줄(마감 공지 N — 11/28 행사 V는 행사 기능 삭제로 뺌, 퀘스트 버튼은 일일 퀘스트 창으로 대체, Q 키는 일일 퀘스트 상세 창). **첫 화면**(`src/ui/firstScreen.js`): 오른쪽 위 HUD가 정문 기둥 · 현수막 · 정문 쪽 이름표를 가리면 가리는 만큼 + 8px 카메라를 가로로 옮김(`CampusScene.applyCameraOffset` → `setFollowOffset`, PC 960×540 93px · 휴대폰 가로 844×390 0), 목적지 화살표는 플레이어 화면 위치 기준. 휴대폰 방향키는 정중앙 x = 왼쪽 위 상태창의 가로 정중앙 x(`hudLayout.js` `statusCenterX`, 11/28: 가로로 든 휴대폰에서 화면 가운데 쪽이라 불편해 사이버관 팻말 기준에서 바꿈), 아래에서 12 + 16px(`PAD_LIFT`), 누르는 범위도 패드 가운데 기준. 퀘스트 창 `src/ui/questOverlay.js`. 테스트 `tests/quests.test.js` · `hudLayout.test.js` · `campusGate.test.js` | 이종헌 |
| 건물 정보 · 맵 기준일 | `src/data/buildingInfo.js`(건물 ID 기준: 이름·용도·층별 사무실·출처·확인일·상태, `MAP_BASE_DATE` · `OFFICIAL_MAP_URL` · `REPORT_FORM_URL` · `REPORT_FORM_PLACE_ENTRY` · `reportFormUrl()`) → `src/data/campus.js`(ID·위치만, 이름은 여기서 붙여 내보냄. `onMap: false`인 장소는 맵에 그리지 않음) · `src/data/npcs.js`(대사 없는 건물은 확인된 용도 표시) · `src/scenes/MapScene.js` `drawMapBasis`(기준일 · 공식 지도 · 신고 버튼, 폼 주소가 비면 신고 버튼 숨김) · `scripts/report-form/`(구글 폼 생성 Apps Script, 건물 이름 목록은 `buildPlaceList.mjs`가 `buildingInfo.js`에서 만듦) · `tests/reportFormUrl.test.js`. **형식·화면 완료, 신고 폼 연결 완료, 근처 건물 미리 채움**(폼에는 건물 이름 하나만 보냄). **11/26 게임 안 신고로 교체(PM 결정: 이종헌)**: 건물 상세 · 전체 지도의 "실제와 달라요 (신고)"는 `src/ui/mapReportOverlay.js`(진짜 로그인이면 폼 — 건물 · 무엇이 다른지 · 설명 200자 · 근거 주소, 게스트 · mock이면 "로그인하고 제보하기") → `api/map-report.js`(로그인 필수, `shared/mapReport.js` 검사 · 연락처는 `contactProblem` 재사용, 하루 5건) → `supabase/010_map_reports.sql`(`map_reports`, 팀이 open → accepted · rejected, accepted면 트리거가 경험치 20 + 009 알림 표 `kind='map'`). `REPORT_FORM_URL` · `reportFormUrl` · `tests/reportFormUrl.test.js`는 화면에서 안 쓰고 남김. 테스트 `tests/mapReport.test.js`. 사무실 안내 창: `src/ui/officeOverlay.js` · `src/ui/officeView.js`(층별 묶음 지하 → 라운지층 → 지상 → 건물 밖, 호실이 있으면 호실만, 묶음 항목 `children`: 층 → 동아리방 · 단과대학 → 하위 목록 → 상세, 위쪽 위치 한 줄 · 뒤로) · `tests/officeView.test.js` · `tests/buildingInfo.test.js`(호수 → 층 `floorFromRoom`, 동아리 66 · 학과 42, AED 없음, 010 없음, 외부 참고 출처). 11/25 길라잡이 76~77p 동아리방 · 80p 학과사무실 · 88p 편의시설 전화 반영 | 이종헌(형식·화면) · 임현규(내용) |
| 사용량 제한 · 답변 캐시 | `api/_lib/usageLimit.js` (한도 상수 분당 10 · 학생 하루 50 · 게스트 IP 하루 150 · 전체 하루 2000(11/27 500 → 2000). **11/19~ 로그인 학생은 계정 기준**: 요청의 로그인 토큰을 Supabase `/auth/v1/user`로 확인해 `@hufs.ac.kr`이면 "user:<id>" 해시로, 아니면(게스트 · 토큰 오류 · 확인 실패) IP 해시로 셈. 해시 = SHA-256(`ASK_IP_SALT` + 한국 날짜 + 계정 또는 IP), 화면 `src/data/askApi.js`가 로그인 토큰을 붙여 보냄, 1차 메모리 제한 → 2차 `ask_hit`, Supabase 실패 시 메모리 제한으로 대체, **eval 토큰은 11/27부터 `ask_hit`을 부르지 않아 사용자 · 전체 한도에 세지 않음**(인스턴스 메모리 1분 120회만, 로그 `limit: "eval-bypass"`)) ← `api/ask.js`가 첫 AI 호출 전에 호출(429 `{ error, reason, retryAfter }`, 200자 초과 400). DB는 `supabase/003_usage_limits.sql`(11/18 실행). 화면 안내 `src/data/askApi.js`(`busy` · `limit`), 테스트 `tests/usageLimit.test.js`. **사용량 제한은 Preview 확인 전, 답변 캐시는 아직** | 임현규 · 신중혁 |
| 첫 접속 튜토리얼 (12/2 PM 결정: 이종헌) | `src/tutorial.js`(9단계 순서 · 글 · 쪽 나누기 · 넘기기 진행 · 본 기록 `localStorage`, 숫자는 `shared/progressRules.js` 상수에서) · `src/ui/tutorialLayout.js`(밝게 하는 자리 = 실제 HUD 자리, 대화창 자리, 어둡게 덮는 조각) · `src/scenes/TutorialScene.js`(어둡게 + 금색 테두리 · 별 반짝임, 아래 대화창에 한 글자씩, ▼ · [→ (다음)] · [건너뛰기]). `CampusScene.openTutorial`이 처음 들어왔을 때 한 번 자동으로, 그 뒤에는 상태창 아래 [?] 버튼(`hudLayout.js` `helpButtonRect`)으로 엽니다. 떠 있는 동안 이동 · 키 입력 · HUD 버튼을 멈추고 검색창은 입력만 끔(`searchBar.setTutorial`). **서버 변경 없음.** 다트 · 돌림판 설명은 없음(이번 대회 제외). 테스트 `tests/tutorial.test.js` | 이종헌 |
| 출석 창 (12/2 PM 결정: 이종헌) | `src/checkIn.js`(오늘부터 7일 칸 계산) · `src/scenes/CheckInScene.js`(창) · 상태창 아래 [도움말] · [출석] 버튼(`src/ui/hudLayout.js` `helpButtonRect` · `attendButtonRect`, 휴대폰은 44px 이상으로 커짐). 값은 서버 진행 응답의 `daily.checkIn`(`api/_lib/progressServer.js`, 규칙 `shared/progressRules.js` `checkInStatus` · `checkInWeek`, **새 SQL 없음**). 그날 첫 로그인이면 `TitleScene`이 표시해 두고 `CampusScene.showPendingCheckIn`이 한 번 자동으로 엽니다(튜토리얼이 뜨는 날은 그 뒤에). 튜토리얼 · 출석 창은 `CampusScene.openHudModal`로 같은 방식으로 열어 이동 · 검색창 · 다른 창을 막습니다. 테스트 `tests/checkIn.test.js` | 이종헌 · 임현규(서버 응답) |
| 진행 저장 연결 | `src/data/progressApi.js` (화면은 이 파일로만 진행 상태를 주고받음), `src/data/progressMock.js` (가짜 서버), `src/state.js` `applyProgress`, `src/quizProgress.js`, `src/ui/streakBurst.js`(12/2 연속 정답 가운데 연출), `src/searchReward.js`(12/2 검색 경험치 요청 · 답변 창 "+20 경험치 (오늘 2/3)"), 테스트 `tests/progressMock.test.js` | 이종헌 (`state.js`·`quizProgress.js`는 임현규와 공동) |
| 학교 이메일 로그인 | `src/ui/loginOverlay.js` (로그인 창, 1단계에 개인정보 안내 4줄 + 동의 체크박스 · 문구는 `state.js` `loginPrivacy*`) → `src/data/auth.js` (화면은 이 파일로만 로그인, `VITE_AUTH_MODE`로 가짜/진짜 전환) ← `src/data/authRules.js` (메일 아이디 규칙 · 도메인 목록 · 코드 6자리 · 재발송 60초 · 만료 10분), `src/data/authMock.js` (가짜 인증). 타이틀 연결 `src/scenes/TitleScene.js`, 로그아웃 `HudScene.js` · `CampusScene.js`, 테스트 `tests/auth.test.js` · `tests/progressMode.test.js`, 설정 순서 `docs/AUTH_SETUP.md`. **진짜 메일 로그인 완료(11/19, 임현규)** | 이종헌 (서버 설정 · Auth Hook: 임현규) |
| 진행 규칙 | `shared/progressRules.js` (**12/2 경험치 개편**: 레벨 n → n+1에 50 + 20(n − 1), 퀴즈 연속 보너스 · 하루 5개 · 120(`quizAnswerOutcome`), 출석 경험치 10 + 연속 보너스 7일 주기(`checkInOutcome`), 스탬프 20 · 완주 80(12/2 하루 2문제로 10 · 50에서 올림), 포인트 0, 보상 퀘스트 목록, 한국 시간 날짜. 숫자는 전부 이 파일 상수). 스탬프 반납 · 잠금 · 보기 섞기 규칙은 `shared/stampRally.js`(`rallyBoothAnswer` · `rallySignView` · `boothOptions`). 테스트 `tests/progressRules.test.js` · `tests/expRework.test.js` | 임현규 · 이종헌 |
| 진행 저장 서버 함수 | `api/progress.js`, `api/quiz-answer.js`, `api/quest-complete.js`, `api/check-in.js`, `api/search-reward.js`(12/2 검색 경험치: `api/ask.js`가 답에 붙인 서명 영수증 `api/_lib/searchReceipt.js`를 확인해 지급, 테스트 `tests/searchReward.test.js`), `api/_lib/progressServer.js`, 테스트 `tests/progressApiServer.test.js` · `tests/dailyQuestsServer.test.js` (**구현 완료, 11/19 확인 완료**. 12/2 경험치 개편: 새 DB 함수 `record_quiz_answer_v2` · `daily_check_in_v2` · `answer_rally_booth` · `record_sign_view`를 부르고 숫자는 `progressRules.js` 상수를 인자로 넘김. `quiz-answer`에 `kind: "sign"` 추가) | 임현규 |
| Supabase 사용자 DB | `supabase/014_search_reward.sql` (**12/2 작성, 실행 전** — 검색 경험치 함수 `grant_search_reward` 1개, 새 표 없음), `supabase/013_exp_rework.sql` (**12/2 작성, 실행 전** — 새 표 `daily_state` · `rally_booth_state`(RLS) · 새 함수 4개, 기존 표 · 함수는 그대로. Merge 전에 이종헌이 실행), `supabase/001_progress_schema.sql` (진행 저장 테이블 4개 · RLS · 보상 함수 3개), `supabase/002_revoke_match_chunks.sql` (검색 함수 브라우저 호출 차단), `supabase/003_usage_limits.sql` (사용량 카운터, 11/18 실행), `supabase/005_chunks_next.sql` (시험용 벡터 DB `chunks_next` · 검색 함수 `match_chunks_next`, service_role만 실행, 11/20 실행 · 이종헌. 맨 아래에 실서비스 `match_chunks` 원본 정의 기록) | 임현규 |
| CLOVA Studio · Supabase 벡터 DB | `api/ask.js`, `scripts/ingest.mjs` (11/20~ `--target next`: 실서비스 `chunks` 대신 시험용 `chunks_next`에 저장 · 옛 조각 삭제 · 개수 확인, 첫 줄에 대상 테이블 출력, `--dry-run`과 함께 사용 가능. `api/ask.js`는 계속 `chunks`만 검색. 11/21~ `scripts/lib/retry.mjs`: 임베딩 · 저장 실패 시 2 · 5 · 10초 뒤 최대 3번 다시 시도, 그래도 실패하면 멈춘 조각 번호 · id를 출력하고 옛 조각 삭제 없이 종료 코드 1, 진행 표시는 50조각마다. 테스트 `scripts/lib/retry.test.mjs`) | 신중혁 |
| 서버 함수 실행 지역 | 저장소 루트 `vercel.json`의 `"regions": ["icn1"]`(서울). Supabase(ap-northeast-2 서울) · CLOVA Studio가 한국에 있고 개인정보 처리 위치도 한국으로 두기 위함. Vercel 문서상 `vercel.json` 값이 대시보드 Function Regions 설정보다 우선 | 이종헌 |
| 범위 밖 기능 숨김 | `src/data/features.js`의 `SHOW_OUT_OF_SCOPE`(지금 `false`). false면 HUD "수강신청 추천 서비스" 버튼(`HudScene.renderPlannerButton`)을 만들지 않고, 퀘스트 목록(`state.js` `QUEST_LIST`)에서 `outOfScope` 퀘스트(`mockReg`)를 빼고, `CampusScene.openPlanner` · `openMockReg` 진입을 막음. 숨김 대상 파일(`public/planner/`, `plannerOverlay.js`, `MockRegScene.js`, `teammate/`)과 `main.js` 장면 등록은 그대로 | 이종헌 |
| 학사 페이지 수집 | `scripts/urls.txt`, `scripts/collect.mjs`, `scripts/lib/hufsPage.mjs` (11/20~ 사람 이름 표시(담당자 ○○○ · ○○○ 선생님 · 주무관 · 교수)가 있는 줄은 이름과 그 구간의 메일 · 직통번호만 "(개인 연락처 생략)"으로 가림(줄 · 대표번호 · 부서 메일은 남김). 이름 표시 없는 개인 메일은 `PERSONAL_MAIL_IDS` 목록으로 가림, 각주 기호(`*`) 정리, 본문 40자 미만 조각 제거(부서 연락처 조각은 예외), 캠퍼스 표시 `[서울]` · `[글로벌]`. 테스트 `scripts/lib/hufsPage.test.mjs`), collect는 `[글로벌]` 표시 조각을 저장하지 않고(서울캠퍼스 서비스, 11/20 eval 2025학번 졸업학점 오답 원인), 본문이 같은 조각을 해시로 하나만 남기고 "글로벌 전용 조각 제외 n개(표 정리 포함), 중복 제거 n개, 개인 연락처 가림 n줄"과 가린 메일 아이디를 출력. 학사일정 `scripts/lib/calendarPage.mjs`는 조각마다 적용 학년도 범위 문장 · 겨울방학 조각에 다음 학년도 개강일 없음 문장(11/27~ 다음 학년도 화면 `subview.do?year=YYYY`도 수집해 `11360-YYYY-NN` 조각으로, 그때는 "다음 학년도 일정은 그 조각 참고") | 신중혁 |
| 표 정리 조각 | `scripts/tablePages.mjs`, `scripts/lib/tableGrid.mjs`, `scripts/lib/tableSentences.mjs`, `scripts/lib/tableCheck.mjs` → `data/table-check.md` (11/20~ 표 제목에 글로벌캠퍼스만 있는 문장은 `excludeGlobalOnlyTables`로 빼고, 검수표에 "제외"로 표시) | 이종헌 (검색창 개선 1~4단계) |
| 정확도 평가 · 반복 평가 | `scripts/eval.mjs`(문항 · 채점, 12/01~ `--out <경로>`로 결과 위치 지정 가능), `scripts/eval-repeat.mjs`(12/01: 두 대상을 번갈아 여러 회차 돌려 다수결 · 흔들리는 문항 · 나빠진 문항 집계, 회차마다 `debug.rpc` 확인, 결과는 `.local/eval-repeat/`), 집계 `scripts/lib/evalRepeat.mjs`(테스트 `evalRepeat.test.mjs`). 사용법 `docs/EVAL_REPEAT.md` | 신중혁 · 이종헌 |

게임 상태(경험치·포인트)는 `src/state.js`에 있고, 서버 저장과 연결하는 부분은 이종헌·임현규 공동 담당입니다. 재학생의 레벨·경험치·포인트·완료 퀘스트는 서버 응답으로만 바뀌고(`applyProgress`), 게스트는 서버를 부르지 않고 메모리에서만 동작합니다.

## 주요 흐름

**빠른 검색창 질문 하나가 답이 되기까지**
1. `HCX-DASH-002`가 구어체 질문을 공식 학사 용어 검색어로 정리하고 `{"queries": [...]}` JSON으로 돌려줍니다. 주제가 하나면 1개, 서로 다른 제도 · 일정을 함께 물을 때만 2개(예: "이중전공과 부전공은 각각 몇 학점이야?")입니다. `api/_lib/decompose.js`의 `parseQueries`가 읽고(최대 2개 · 각 80자), JSON이 아니면 예전 방식처럼 한 줄 검색어(`fallbackQuery`, 1~80자 · `{ }` 없음)로, 그것도 아니면 원래 질문 하나로 검색합니다(로그 `rewriteFormat`: json · line · none).
2. 하위 질문마다 동시에 CLOVA 임베딩 v2로 벡터화해 Supabase RPC(`CHUNKS_RPC`, 기본 `match_chunks`)에서 하위 질문당 6개까지 찾고, 1등과의 유사도 차이 필터는 하위 질문별로 겁니다. 한 하위 질문만 실패하면 그 질문만 `shared/kb.js` 키워드 검색으로 대신합니다.
3. `mergeDocs`가 중복 조각을 빼고 하위 질문마다 3개를 보장해 최대 6개(하위 질문 1개면 4개)로 합칩니다. 하위 질문이 둘 이상이면 그 3개를 고를 때 같은 페이지 조각은 2개까지만 먼저 넣습니다(11/21~, 한 페이지의 비슷한 조각이 몫을 다 차지해 필요한 근거가 잘리는 것 방지). 로그 `subQueryIds`에 하위 질문별로 최종 근거에 들어간 조각 id가 남습니다. 근거가 없으면 전체를 키워드 검색으로 다시 찾고, 그래도 없으면 AI를 부르지 않고 "찾지 못했다"고 답합니다.
4. 근거와 하위 질문 목록을 넘겨 `HCX-005`가 답하고(출력 상한 `ANSWER_MAX_TOKENS` 400, 11/22~), 상한에 걸려 끊긴 답은 마지막으로 끝난 문장까지만 남기며 끝난 문장이 없으면 원문 보여 주기로 바꿉니다(`trimTruncated`, 로그 `truncated`). 실제 인용된 출처 링크만 보여 줍니다. 답변의 줄 맨 앞 번호 목록은 지우고, 넘긴 자료 수를 넘는 인용 번호([4] 등)도 지웁니다(`api/_lib/answerFormat.js`, 로그 `droppedCitations`). 하위 질문이 둘이면 각각 따로 답하고 근거가 없는 쪽만 "찾지 못했어요"라고 합니다. 지시문에는 한국 시간 오늘 날짜 · 현재 학기가 붙습니다. 로그에는 하위 질문 개수 · 하위 질문별 근거 수 · RPC 이름만 남깁니다.
5. 답변에 근거 조각에 없는 날짜(연-월-일 · 월-일)나 연도(YYYY학년도 · YYYY년)가 있으면 "찾지 못했다"로 바꾸고(로그 `mode: guard`), 근거에 없는 숫자가 있거나, 11/27부터 근거 조각에도 질문에도 없는 이메일 · 전화번호 · 인터넷 주소가 있으면(`api/_lib/contactGuard.js` `unsupportedContacts`, 로그 `reason: unsupported_contact`, 연락처 값은 남기지 않음) 근거 원문을 대신 보여 줍니다(`mode: evidence`). AI 호출 실패 · 숫자 · 연락처 검사 실패로 원문을 보여 줄 때 하위 질문이 둘이면 각 하위 질문의 1등 근거를 하나씩(`evidenceDocs`), 하나면 앞의 2개를 보여 줍니다.
6. AI 답변 또는 공식 원문 반환 시 `api/_lib/sourceDates.js`가 검색 조각의 수집일을 일괄 조회합니다. 기존 출처 선정 규칙을 유지하면서 `collectedAt`을 추가하고, 검색창에 한국어 `11/24 수집` 또는 영어 `collected Nov 24` 형식으로 표시합니다. 조회 실패 시 날짜만 생략하며 답변과 기존 출처는 그대로 반환합니다. 캐시 적중 시 저장된 수집일을 그대로 사용합니다.
7. 글로벌캠퍼스(12/2, `api/_lib/campusNotice.js`, 검색 DB에 글로벌 전용 조각 없음): 질문에 글로벌캠퍼스(글로벌 · 글캠 · Global Campus, 글로벌홀 · 교양 '글로벌 의사소통' 같은 이름은 제외)만 있고 서울이 없으면 검색까지만 하고 답변 AI를 부르지 않은 채 "이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [페이지] 페이지에서 확인하세요."만 돌려줍니다(mode `campus`, 캐시 · 검색 경험치 없음, 로그 `reason: global_only`). 그 밖의 질문은 근거 검사(4 · 5번)를 AI 원래 답으로 끝낸 뒤, 근거 조각에 글로벌 내용이 없는데 답에 글로벌캠퍼스 문장(쉼표로 이어진 절)이 있으면 지우고 같은 안내를 끝에 붙입니다(질문에 서울 · 글로벌이 둘 다 있으면 서울 답 + 안내, 로그 `campusNotice`). 근거에 글로벌 내용이 있으면 그대로. 안내 링크 페이지는 쓴 근거 중 [서울] 표시 조각의 페이지, 없으면 가장 관련 높은 근거 페이지이고, 출처 목록 맨 위 한 줄(`campus: true`)로 갑니다.


**재학생 퀴즈 답 하나가 저장되기까지**
1. `QuizScene`이 고른 답(O/X)을 `quizProgress.recordAnswer` → `progressApi.answerQuiz`로 보냅니다. 화면은 경험치를 계산하지 않습니다.
2. 서버(`api/quiz-answer.js` → DB 함수 `record_quiz_answer_v2`, 가짜 모드는 `progressMock.js`)가 `src/data/quiz.js`의 정답과 비교하고, 중복 지급 · 연속 정답 보너스(10 → 20 → 30) · 한국 날짜 하루 상한(정답 5개 · 120, 12/2)을 확인해 `ok` · `wrong` · `already` · `cap`, `streak: { count, bonus }`, 최신 `progress`를 돌려줍니다. 연속 보너스를 받으면 `QuizScene`이 가운데 연출(`src/ui/streakBurst.js`)을 띄웁니다.
3. 화면은 `applyProgress`로 `session`을 덮어쓰고 HUD를 다시 그립니다. 저장에 실패하면 경험치를 주지 않고 "저장하지 못했어요"를 보여 줍니다.
4. 가짜 모드는 새로고침하면 초기화됩니다. 주소에 `?mock=cap` · `streak` · `checkin6` · `daily` · `already` · `error` · `slow`를 붙여 상황을 재현할 수 있습니다.

**스탬프 랠리 스탬프 하나가 찍히기까지 (11/27)**
1. 대상 4곳의 출입구 옆 "[시설 안내문]" 팻말에서 `[Enter] 시설 소개`로 그 건물 시설 안내(`officeOverlay.js`)를 읽습니다.
2. 반대쪽 "[스탬프 랠리 부스]" 앞에서 `[Enter] 스탬프 랠리` → `BoothScene`이 `shared/stampRally.js` `boothQuestionsFor(건물 ID, 한국 날짜)`로 오늘의 3지선다 **두 문제**를 차례로(창 머리에 1/2 · 2/2) 보여 줍니다(12/2 개발팀 결정. 12/3~12/9는 고정표, 그 밖의 날은 날짜 · 부스로 정해지는 섞기라 그날은 누구에게나, 재도전해도 같은 두 문제).
3. 두 문제의 보기를 다 고르면 `dailyQuests.submitBoothAnswer` → 재학생은 `progressApi.answerBooth`(`POST /api/quiz-answer` `{ kind: "booth", buildingId, choiceIds: [보기 id, 보기 id] }`. 옛 화면의 보기 1개짜리 요청은 스탬프를 건드리지 않고 409 새로고침 안내). 서버가 같은 함수로 오늘의 두 문제를 다시 골라 한 번에 채점하고(둘 다 맞아야 정답, 응답 `results`로 결과 창에 문제별 정답 · 오답 표시), **12/2부터** DB 함수 `answer_rally_booth`가 스탬프 경험치 20(날짜 · 부스당 1회) · 오답 시 부스 잠금을 처리하며(12/2 23시 PM 결정으로 반납은 없앰, `supabase/015_booth_no_return.sql`)(잠금은 그 건물 팻말을 다시 열면 `{ kind: "sign" }` → `record_sign_view`로 풀리고, 다시 열면 보기 순서가 섞임), 12/2 이전에는 정답이면 `reward_log`에 source `stamp` · ref_id `"날짜:건물 ID"` · 경험치 0으로 기록합니다(같은 날 같은 부스는 한 번). 게스트는 서버 없이 화면에서 채점해 메모리에만 둡니다.
4. 4번째 스탬프 직후 화면이 `POST /api/quest-complete` `{ questId: "stampRally" }`를 보내고, 서버가 오늘 스탬프 4곳을 확인한 뒤 `complete_quest`를 `stampRally:날짜`로 불러 경험치 80(12/2 하루 2문제로 50에서 올림, 포인트는 12/2부터 0)을 줍니다(하루 한 번). 일일 퀴즈도 같은 방식으로 5번째 정답 직후 `dailyQuiz`를 보냅니다(보너스 경험치 50).
5. 응답의 `progress.daily`로 HUD 일일 퀘스트 창(도장 4칸 · 맞춘 정답 n/5)을 다시 그립니다. 한국 시간 자정이 지나면 30초마다 하는 확인에서 0으로 바뀝니다.

**재학생 로그인부터 캠퍼스 입장까지**
1. 타이틀 "재학생 로그인" → `loginOverlay`에서 학교 메일 아이디(영문 대 · 소문자 · 숫자 · `.` `_` `-`, 최대 64자 — 12/1 특수문자 허용, 보낼 때 소문자로 변환) + 도메인 목록(`@hufs.ac.kr`)으로 이메일을 조립합니다. 아이디 · 이메일은 저장하거나 로그로 남기지 않습니다.
2. `auth.sendCode`가 6자리 코드를 보냅니다(진짜: Supabase `signInWithOtp`, 가짜: 화면 왼쪽 아래에 개발용 코드). 같은 주소는 60초 뒤에만 다시 받을 수 있고, 코드는 10분 뒤 만료됩니다.
3. `auth.verifyCode`가 통과하면 `getProgress` → `checkIn` → 캠퍼스 입장. 로그인은 브라우저에 남아 새로고침해도 유지되고, HUD "로그아웃"으로 지웁니다.
4. 진행 API 요청에는 `progressApi`가 로그인 토큰(`Authorization: Bearer`)을 붙입니다. 학교 메일이 아닌 가입은 Supabase Auth Hook과 진행 API의 403이 서버에서 막습니다([AUTH_SETUP.md](AUTH_SETUP.md) 4장).

**학사 문서가 벡터 DB에 들어가기까지**
1. `scripts/urls.txt`의 공개 페이지를 `npm run collect`가 1.5초 간격으로 받아 `data/chunks.json`에 조각으로 저장합니다.
2. `scripts/tablePages.mjs`에 있는 페이지(졸업이수학점·전과·수료·학석사연계과정)는 기존 조각에 더해 **표 정리 조각**(`<페이지>-t01` …)도 만듭니다. 표의 rowspan/colspan을 풀어 행마다 캠퍼스·학번·단과대학·이수 유형을 붙인 한 문장으로 바꾸므로, 숫자가 다른 표의 조건과 섞이지 않습니다. 숫자는 원문 칸에서만 가져오고, 괄호 값처럼 뜻이 애매한 행은 문장을 만들지 않고 보류합니다.
3. collect가 원문 행과 생성 문장을 나란히 보여 주는 `data/table-check.md`를 만듭니다. **사람이 숫자를 검수한 뒤에만** ingest를 실행합니다. (표 문장 규칙 테스트: `npm test`)
4. `npm run ingest`가 조각마다 CLOVA 임베딩(1024차원)을 만들어 Supabase `chunks` 테이블에 저장하고, 이번에 없는 옛 조각은 지웁니다. **실제 서비스 DB가 바뀌므로 실행 전에 단톡에 알리고, 실행한 사실과 조각 수 변화를 PR에 적습니다.** 문서를 크게 늘릴 때는 먼저 `npm run ingest -- --target next`로 시험용 `chunks_next`에 넣어 봅니다(실서비스 검색에는 쓰이지 않음).

## 변경 기록

| 날짜 | 변경 내용 | 작성 |
| --- | --- | --- |
| 2026-11-17 | 구조도 첫 작성 | 이종헌 |
| 2026-11-17 | 표 정리 조각 추가(벡터 DB 216 → 242조각), 수집 흐름에 검수 단계 추가 | 이종헌 |
| 2026-11-17 | 진행 저장 연결(`progressApi.js`, 가짜 모드)과 진행 규칙(`shared/progressRules.js`) 상자 추가, 일부 구현으로 표시 | 이종헌 |
| 2026-11-18 | Supabase 사용자 DB를 일부 구현으로 표시(진행 저장 스키마 실행, `supabase/`에 SQL 기록) | 이종헌 |
| 2026-11-18 | 학교 이메일 로그인 상자(일부 구현: 가짜 모드 완료, 진짜 메일 미시험)와 Supabase Auth 상자 추가, 파일 표에 로그인 파일 추가 | 이종헌 |
| 2026-11-18 | 사전교육 피드백 반영: 건물 내부 진입 · 행사 마커 상자 제외, 건물 정보 · 맵 기준일과 사용량 제한 · 답변 캐시 상자 추가 | 이종헌 |
| 2026-11-18 | 로그인 아이디를 학번 9자리에서 학교 메일 아이디(영문 대 · 소문자와 숫자, 최대 64자)로 고침 | 이종헌 |
| 2026-11-18 | 파일 표에 `supabase/003_usage_limits.sql`(검색창 공용 사용량 카운터) 추가, 같은 날 대시보드 실행. 사용량 제한 상자는 `api/ask.js` 연결 전이라 "만들 것" 그대로 | 이종헌 |
| 2026-11-19 | `api/_lib/usageLimit.js`로 `api/ask.js`와 `ask_hit` 연결, 사용량 제한 상자를 "일부 구현"으로(Preview 확인 · 답변 캐시 남음) | 이종헌 |
| 2026-11-19 | 서버 함수 실행 지역을 iad1(미국)에서 icn1(서울)로(`vercel.json`), 파일 표에 추가 | 이종헌 |
| 2026-11-19 | 범위 밖 기능(수강신청 추천 버튼 · 모의 수강신청 퀘스트)을 `src/data/features.js` 설정 하나로 숨김, 파일 표에 추가 | 이종헌 |
| 2026-11-19 | 로그인 창 1단계에 개인정보 안내 4줄과 동의 체크박스 추가(파일 표 로그인 줄) | 이종헌 |
| 2026-11-19 | 신고 폼 연결 완료, 근처 건물 미리 채움(파일 표 건물 정보 줄에 `scripts/report-form/` · 테스트 추가) | 이종헌 |
| 2026-11-19 | 진짜 메일 로그인 적용·확인 완료(supaAuth 완료로 이동, 004_auth_hook_hufs_only.sql 정리, 설정 기록 추가) | 임현규 |
| 2026-11-19 | 진행 저장 서버 함수 4종(progress, quiz-answer, quest-complete, check-in) 및 공통 모듈·단위 테스트 구현(newApi 일부 구현으로 이동, todo 줄 비움) | 임현규 |
| 2026-11-19 | 검색창 사용량 제한을 로그인 학생은 계정 기준, 게스트는 IP 기준으로 변경(같은 와이파이 사용자끼리 한도를 나눠 쓰던 버그, 임현규 제보). 사용량 제한 상자 · 파일 표 갱신 | 이종헌 |
| 2026-11-20 | 검색창 날짜 근거 검사(`shared/academicDate.js`, 오늘 날짜 · 현재 학기 전달, 근거에 없는 날짜 차단): ask.js 상자 · 파일 표 · 주요 흐름 갱신 | 이종헌 |
| 2026-11-20 | 검색창 복합 질문 나눠 찾기(`api/_lib/decompose.js`, 하위 질문 최대 2개 동시 검색 · 합치기, `CHUNKS_RPC`): ask.js 상자 · 파일 표 · 주요 흐름 갱신. Preview eval 확인 전 | 이종헌 |
| 2026-11-20 | 문서 확대 준비: 시험용 벡터 DB `chunks_next` 상자 · `ingest --target next` 점선 추가, 수집 정리 규칙(개인 연락처 줄 · 각주 · 짧은 조각 · 캠퍼스 표시 · 중복 제거)과 학사일정 범위 문장을 파일 표에 반영 | 이종헌 |
| 2026-11-20 | `supabase/005_chunks_next.sql`(11/20 대시보드 실행분 기록)을 파일 표에 추가 | 이종헌 |
| 2026-11-20 | 수집 표에 `[글로벌]` 조각 저장 제외 · 지운 메일 아이디 출력 반영 | 이종헌 |
| 2026-11-20 | 개인 연락처를 줄 삭제 대신 이름 · 메일 · 직통번호 가림으로 변경, 표 정리 조각의 글로벌캠퍼스 전용 문장 제외 | 이종헌 |
| 2026-11-20 | 수집의 40자 미만 조각 버리기에 예외 추가(숫자 · 학점 · 기간 · 인원 같은 규칙 조각은 남김, 468 → 485조각) | 이종헌 |
| 2026-11-21 | ingest 재시도(`scripts/lib/retry.mjs`)와 50조각마다 진행 표시: CLOVA · Supabase 상자 파일 표 갱신 | 이종헌 |
| 2026-11-21 | 질문 쪼개기 합치기 규칙: 하위 질문이 둘 이상이면 질문별 몫에 같은 페이지 조각 2개까지(조기졸업 · 졸업 평점 오답 수정), 로그 `subQueryIds` 추가 | 이종헌 |
| 2026-11-22 | 검색창 답변 출력 상한 1000 → 400(11/22 eval 출력 토큰 최대 202), 끊긴 답 정리(`api/_lib/answerFormat.js` `trimTruncated`) · 로그 `truncated`: 주요 흐름 4번 갱신 | 이종헌 |
| 2026-11-25 | 검색창 출처 수집일 표시 구현: `sourceDates.js` 추가, 기존 SQL 및 출처 선정 규칙 유지, 한국 시간 변환 · 한영 표시 · 캐시 연동 · 테스트 추가. 적용 기준 표시는 대회 이후로 연기, Preview 검수 예정 | 신중혁 |
| 2026-11-26 | 일정 변경(11/26): v1 삭제 시점을 12/3 밤 동결 뒤로 | 이종헌 |
| 2026-11-26 | 앱 안 행사 제보 1단계(DB · 서버): `api/event-report.js` · `shared/eventReport.js` · `supabase/008_event_reports.sql`(실행 전) 상자와 연결선, `api/events.js` 학생 제보 묶음 합치기, 제보 흐름 단락 | 행사 제보 1단계 PR |
| 2026-11-26 | 행사 제보 2단계(화면): 행사 창 안 제보 폼(로그인 학생) · 비로그인 구글 폼 안내, 학생 제보 배지(미확인 · 팀 확인) · 영어 원문 안내, `src/data/eventReportApi.js` 추가, 행사 표 → event-report.js 연결선 | 행사 제보 2단계 PR |
| 2026-11-26 | 행사 제보 보상: 팀 확인(confirmed) 시 공개 전 제보자에게 경험치 20 · 게임 안 알림(접속 중 15초마다, 오프라인이면 다음 접속 때). `supabase/009_event_report_rewards.sql`(11/26 실행 · 확인) · `api/reward-notices.js` · `src/data/rewardNotices.js` · `src/ui/noticeToast.js` 상자 · 연결선 · 파일 표 | 행사 제보 보상 PR |
| 2026-11-26 | 게스트 제보 닫음(PM 결정: 이종헌): 행사창의 구글 폼 링크 · 안내 대신 "로그인하고 제보하기" → 타이틀 로그인 창, 로그인하면 앱 제보 폼 | 게스트 제보 닫음 PR |
| 2026-11-26 | 게임 안 지도 신고: "실제와 달라요"를 구글 폼 대신 게임 안 창으로(`mapReportOverlay.js` · `api/map-report.js` · `shared/mapReport.js` · `supabase/010_map_reports.sql` 실행 전), 반영되면 경험치 20 · 알림(009 알림 표에 kind 추가) | 게임 안 지도 신고 PR |
| 2026-11-27 | 사용량 제한: 전체 하루 상한 500 → 2000, eval 토큰 요청은 `ask_hit` 없이 메모리 1분 120회만(`eval-bypass`). 파일 표 사용량 제한 줄 갱신(상자 · 연결선 변화 없음) | eval 한도 분리 PR |
| 2026-11-27 | 학사일정 바로 찾기(C03): `calRoute` 상자 · `ask --> calRoute` 연결선(일부 구현), 파일 표 줄 추가, 학사 페이지 수집 줄에 다음 학년도 화면 수집 | 학사일정 학기 자동 선택 PR |
| 2026-11-27 | 일일 퀘스트 추가(PM 결정: 이종헌): 캠퍼스 스탬프 랠리 4곳(부스 · 시설 안내문 팻말 · 부스 문제 은행) + 일일 퀴즈 + HUD 일일 퀘스트 창, 미니맵 20% 축소, 퀴즈 하루 상한 50 → 100. 상자 `daily` · `rallyBank`와 연결선 추가, 파일 표 "일일 퀘스트" 줄 추가 · HUD 줄 갱신, 주요 흐름 추가. 새 서버 함수 · 새 SQL 없음 | 일일 퀘스트 PR |
| 2026-11-27 | HUD 배치 변경(PM 결정: 이종헌): 미니맵(232 · 194px)과 일일 퀘스트 창을 오른쪽 위로, 첫 화면 카메라 가로 오프셋(정문이 가리면), 휴대폰 방향키를 사이버관 안내원 화면 x에. 파일 표 HUD 줄 갱신(상자 · 연결선 변화 없음), 새 파일 `src/ui/firstScreen.js` · `src/ui/searchBarLayout.js` | 일일 퀘스트 PR |
| 2026-11-27 | 오후 다듬기(PM 결정: 이종헌): 미니맵 · 일일 퀘스트 창 7% 줄임 · 본문 반투명, 팻말 · 부스 80% · 팻말 외벽에 붙임 · 부스 거리 1.5배, 안내원 NPC → 팻말 13곳, 출입문 그림 1.5배, 가로수 정리(100 → 49그루, 11/27 저녁에 보도 가장자리 가로수 줄 32그루를 되살려 81그루 `TREE_ROW`), 지도 위 내 위치 표시 흰색(`HERE_COLOR`). 파일 표 HUD · 일일 퀘스트 줄 갱신(상자 · 연결선 변화 없음), 새 테스트 `tests/campusTrees.test.js` | 일일 퀘스트 PR |
| 2026-11-27 | 근거에 없는 연락처 · 주소 검사(`api/_lib/contactGuard.js` `unsupportedContacts`, PM 결정: 이종헌): 주요 흐름 5번 · 빠른 검색창 파일 표 갱신(상자 · 연결선 변화 없음) | 연락처 검사 PR |
| 2026-11-28 | 휴대폰 방향키 가로 자리를 왼쪽 위 상태창의 가로 정중앙 세로선으로(PM 결정: 이종헌). 사이버관 팻말 기준 · 정문 기둥 비킴 계산 삭제. 파일 표 HUD 줄 갱신(상자 · 연결선 변화 없음) | `fix/dpad-left` |
| 2026-11-28 | 실시간 행사 기능 삭제(PM 결정: 이종헌): 행사 표 · 행사 제보 상자(`events` · `eventsApi` · `eventReport`)와 연결선, 파일 표의 학교 행사 · 행사 제보 · 행사 제보 보상 줄, 행사 제보 흐름 단락 삭제. 연락처 검사 · 로그인 분기는 지도 신고(`shared/mapReport.js` · `src/data/mapReportApi.js`)로 옮김, 보상 알림은 지도 신고만. Supabase 표 · SQL 파일은 그대로 | 임현규 |
| 2026-11-30 | 랠리 4곳 시설 안내 보강(도서관 고시 연구실 603~608호 · 무인반납기, 국제학사 진로취업 상담실 · 시너지플레이스, 본관 장비대출실 · iBT FLEX 시험장, 인문과학관 대강당 출처를 공식 페이지로)과 부스 문제 12 → 30개(건물당 8 · 인문과학관 6, 난이도 3단계). 11/30 결정(이종헌): 어려움 문제만 같은 건물 오답 허용. 파일 표 일일 퀘스트 줄 · 주요 흐름 갱신(상자 · 연결선 변화 없음), 새 문서 `docs/booth-facilities-check.md`. 서버 · 화면 코드 변화 없음 | `feat/booth-facilities-1130` |
| 2026-12-01 | 맵 새 그림체(B방식) 표본 구역: `explore` 상자에 한 줄 추가(상태는 그대로 일부 구현). 새 파일 `src/gfx/campusV2PaintB.js`(새 색칠, `?mapStyle=b`일 때만) · `scripts/map/`(캡처 · 대조 그림) · `tests/campusElevation.test.js`, `campusV2Data.js`에 지형 높이 · 표본 구역 데이터(그림 전용), `campusV2Texture.js`에 스위치. 새 연결선 · 서버 · DB 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체를 구역 목록으로 넓힘(`?mapStyle=b`에서 캠퍼스 전체): 새 파일 `src/gfx/campusV2BuildingsB.js`(건물 외관) · `src/gfx/campusV2PaletteB.js`(색), `campusV2Data.js` `MAP_B_ZONES_M`. 기본 그림 · 판정 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 도서관 기말고사 기간 운영시간 점검(종헌 확인): `buildingInfo.js` 출처 키 `libExamNotice2026` · `libExamBanner2026`, 스마트플라자 · 휴플레이스 · 스터디라운지에 12.7~12.20 24시간 줄, 로비 공휴일 휴관, 법학도서관 자료실 일요일, 도서관 안내에 21시 이후 출입구 줄. `shared/stampRally.js`는 출처 키만 맞춤. 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 도서관 자유열람실 데이터 · 부스 문제(종헌 결정): `buildingInfo.js` 제2 · 3 · 4자유열람실에 기말고사 기간(2026.12.1~12.21) 줄 · 출처 키 `team1201`, `shared/stampRally.js` 도서관 12문제(library-7 되살림 + library-9~12) · 운영시간 규칙 예외(24시간 개방 여부만) · 날짜에 맞춘 출제 순서. 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-02 | 시설 안내문 갱신(종헌 현장 확인 · 2026-1 자치공간 현황 도면): `buildingInfo.js` 국제학사 및 학생회관 1~4층 · B1 · Minerva B1 · B2 · 사회과학관 B1(학생회실 · 과방 · 학생자치기구 · 학내언론 묶음, 원스톱 118호, 119호 문패 두 곳), 출처 키 `team1202` 등 10개, `shared/stampRally.js` 보기 · 근거 키, `quiz.js` 해설 호실. 사이버관 1~5층(종합안내도 · 현장 정정 `team1202cyber`, 513호 경영대학 사무실 · 512호 경영대학원 사무실 · 2층 HUFS 경영대학 디지털도서관, 사이버한국외국어대학교 시설은 넣지 않음). 본관(층별 안내판 · 현장 정정 `team1202main`): 종헌이 고른 새 줄 · 단과대학 학장실 8곳 · 층마다 강의실 한 줄, 안내실 101호, 영미문학·문화학과 415호, 출처 `flexSite` · `hufsQna`. 시설 안내 창(목록 · 묶음 · 상세) 맨 아래 고정 안내 문구(`state.js` `officeDisclaimer`, `officeOverlay.js` `setOfficeFooter`, `hudOverlay.css` `.ho-disclaimer`, 공용 틀 `hudOverlay.js`는 그대로). 새 문서 `docs/facility-sign-1202-check.md`. 상자 · 연결선 · 서버 코드 변화 없음(화면은 시설 안내 창 아래 안내 한 줄만). 이름 정리: 화면에 나오는 출처 제목을 "개발팀 (현장) 확인(날짜)"로(팀원 이름 뺌), 국제학사 240호 일본학대학 학생회실. 부스 문제 갱신: `shared/stampRally.js` 34 → 51문제(층 문제 `kind: "floor"` · 하는 일 문제 `kind: "does"`, 출제 순서 `UNION_ORDER` 등), `tests/stampRally.test.js` 규칙 갱신, `docs/booth-facilities-check.md` 2-1장. **정보 채우기**: 공식 자료로 확인한 전화 25줄 · 호실 2곳 · 행사용 시설 좌석 수 3곳 · 하는 일 2곳을 `buildingInfo.js`에 덧붙이고(새 출처 `ebook2026` · `oisVenues` · `hellohufsDorm` · `orgChart`), Minerva B2-06을 "국제회의실"로, 부스 문제 union-18(편의점, 오답 보기 예외 `BRAND_EXCEPTION`) 추가 — 상자 · 연결선 변화 없음, 대조표 9장 · 부스 문서 2-2장 | `feat/facility-sign-1202` |
| 2026-12-01 | 게스트 상태창에 [로그인하기] 버튼(종헌 요청): `HudScene.renderStatus` 게스트 창 안 오른쪽, `hudLayout.js`에 자리 · 터치 칸 · 누를 수 있는 조건, `state.js` 문구 `guestLogin`. 새 로그인 흐름 없음(`CampusScene.goToLogin` 재사용). 상자 · 연결선 · 서버 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 로그인 아이디 특수문자 허용(종헌 · 교수님 미팅 요청): `src/data/authRules.js` 허용 글자에 마침표 · 밑줄 · 하이픈 추가, 마침표 위치 규칙(`mailIdProblem` "dot"), `loginOverlay.js` 안내 문구, `state.js` `loginIdRule` · `loginIdDotRule`. 서버(도메인만 확인)는 그대로. 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 빠른 검색창 포커스 버그 수정: 새 파일 `src/ui/searchBarFocus.js`(포커스 판단, 브라우저 없이 테스트) · `tests/searchBarFocus.test.js`. `searchBar.js`가 캔버스를 누를 때 · 질문을 보낼 때 · 숨길 때 · Esc에서 검색창 안 포커스를 뺌. 상자 · 연결선 · 서버 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 반복 평가 도구: 파일 표에 "정확도 평가 · 반복 평가" 줄 추가(`scripts/eval-repeat.mjs` · `scripts/lib/evalRepeat.mjs`, `eval.mjs --out`). 서비스 상자 · 연결선 변화 없음(로컬 평가 스크립트) | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 2차 다듬기(`?mapStyle=b`에서만): 새 파일 `src/gfx/mapPropsB.js`(맵 물체 PNG 불러오기 · 굽기 · 스프라이트) · `public/sprites/map/`(분수 · 깃발 · 긴 의자 묶음) · `tests/mapPropsB.test.js`. `TitleScene.preload` · `CampusScene` · `campusV2Texture.js`에 연결. 새 그림체 맵은 타이틀 화면에서 조금씩 미리 그림(`prepaintCampusV2` · `stepLayer`). 기본 그림 · 판정 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 3차(`?mapStyle=b`에서만): 새 파일 `scripts/map/bake-campus-b.mjs`(배포 때 맵 그림 미리 굽기, `package.json` `prebuild` · `bake:map`) · `tests/campusBake.test.js`, `campusV2Texture.js`가 구운 PNG를 불러 쓰고 없으면 브라우저 그리기로 전환. 깃발 물체 삭제. 기본 그림 · 판정 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-02 | 맵 새 그림체 기본 전환 준비(Draft, 12/3 판정 전): `campusV2.js` `mapVariantOf` 기본값을 새 그림체로, 예전 그림은 `?mapStyle=classic`. 새 테스트 `tests/mapClassic.test.js`(classic = 전환 전 main). 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 16차(새 그림체에서만): 옛 빵명장 자리를 보도로 메움(`campusV2Data.js` `LIB_BACK_PX.bread.fill`), 빵명장 남쪽 ~ 횡단보도 사이 찻길을 보도로(`plaza.lane`, 판정 `campusV2.js` `libBackKindPx`). 새 그림체 걷기 격자 61,876 → 62,146칸, 예전 그림 격자 그대로. 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 15차(새 그림체에서만): 빵명장을 도서관 서쪽 찻길 자리로 옮기고 둘레 찻길을 보도로(`campusV2Data.js` `LIB_BACK_PX.plaza` · `bread.site`, 판정 `campusV2.js` `libBackFinalPx` · `breadSitePt`, 그림 `campusV2PaintB.js` 8-7, 이름표 `CampusScene.js`). 새 그림체 걷기 격자 61,744 → 61,876칸, 예전 그림 격자 그대로. 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 14차(새 그림체에서만): 사이버관 뒤 화단 상자 통과, 도서관 ~ 교수연구동 사이 넓은 보도 · 가로수 화단 · 빵명장(`campusV2Data.js` `LIB_BACK_PX`, 판정 `campusV2.js` `libBackKindPx` · `libBackChangePx` · `breadKindPx`, 그림 `campusV2PaintB.js` 8-7 · `campusV2BuildingsB.js` 도서관 좁은 면 유리, 이름표 `CampusScene.js`). 새 그림체 걷기 격자 61,618 → 61,744칸, 예전 그림 격자 그대로. 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 13차(새 그림체에서만, 그림만): Minerva Square 잔디 범위 축소(`MAIN_FRONT_M`), 데크 계단 옆 경사로 표현, 턱 · 옆벽 · 경사면 명암 등 높이감 1.5배(`campusV2PaintB.js` `LEDGE_PX` 8, `campusV2PaletteB.js` 경사로 색). 걷기 판정 · 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 12차 3 · 4단계(새 그림체에서만, 그림만): 본관 앞 판석 보도 · 잔디 · 화단(`campusV2Data.js` `MAIN_FRONT_M`), Minerva 보완 · 채광창(`MINERVA_EXTRAS_M`), 역사기념관 외관(`campusV2BuildingsB.js`). 걷기 판정 · 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 12차 1 · 2단계(새 그림체에서만): 사이버관 뒤편(`campusV2Data.js` `CYBER_BACK_PX` — 보도 · 계단 · 높은 마당, 걷기 판정은 `campusV2.js` `cyberBackBlockPx`로 로비 띠 · 화단 상자 39칸만 막음), 도서관 뒤편 교수연구동 쪽 보도(`FACULTY_WALK_PX`, 그림만). 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-02 | 맵 새 그림체: 전체 지도(M)에서 역사기념관 · Minerva Complex 이름표를 위 · 아래로 나란히(`MapScene.js`, `buildingLabels.js` `stackMapLabels`, 새 그림체에서만). 새 파일 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 8차 검토 반영(`?mapStyle=b`에서만): 역사기념관 문을 남쪽 면 분수 수반 옆으로 정정(`campusV2Data.js` `DOOR_OVERRIDES_B`), 금색 "MINERVA COMPLEX"를 5×7 글꼴로(`campusV2BuildingsB.js`), 미니맵 이름표가 부스 점을 피하게(`HudScene.js`). 새 파일 없음. 기본 그림 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 8차(`?mapStyle=b`에서만): #154 이름 변경 반영 — 이름표 2개를 지붕 그림 안 px 자리로 고정하고 폭을 넘으면 글자만 줄임(`campusV2Data.js` `HISTORY_LABEL_M` · `MINERVA_ENTRANCE_M.labelPx`, `buildingLabels.js`), 미니맵에서 역사기념관 · Minerva Complex가 모두 보이게(`HudScene.js`). 새 파일 없음. 기본 그림 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 7차(`?mapStyle=b`에서만): 역사기념관 문을 분수 수반 옆으로(`campusV2Data.js` `DOOR_OVERRIDES_B`, 그림은 `campusV2.js` `doorOfB`), 미네르바 입구를 동쪽 면 가운데로, 이름표 2개를 지붕 위 고정 자리로(`HISTORY_LABEL_M` · `MINERVA_ENTRANCE_M.label`). 새 파일 없음. 기본 그림 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 6차(`?mapStyle=b`에서만): 미네르바 입구를 역사관 동쪽 면 부채꼴 계단으로(`campusV2.js` `minervaPitM` · `minervaSideWallM`), 역사관 남쪽 분수 수반(`campusV2Data.js` `HISTORY_FOUNTAIN_M`, 물줄기는 `mapPropsB.js` `jetFrames` — 코드로 만든 스프라이트), 사이버관 외관 다시 그림, 기본 전환 스위치를 `campusV2.js` `mapVariantOf` 한 곳으로. 새 파일 없음. 기본 그림 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 5차(`?mapStyle=b`에서만): 본관 탑을 바닥 텍스처와 따로 올리는 이미지로(`campusV2PaintB.js` `overlayPlacementsB` · `campusV2Texture.js` `addCampusV2Overlays`, 굽기 스크립트가 `public/maps/campus-b-tower.png`도 만듦), 미네르바 입구를 역사관 남쪽 면 아래로(높이 구역 ③ 교체), 본관 팻말 자리(`stampRallySpots.js`), 미니맵 데크 색. 기본 그림 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 맵 새 그림체 본관 다시 그리기 + 본관 앞 데크 계단 · 지하주차장 입구 · 미네르바 입구(`?mapStyle=b`에서만): `campusV2Data.js`에 지형 데이터 3개, `campusV2.js`에 변형 판정(`walkGridOf` · `terrainChangeB` · `groundDropB` · `inTerrainB`), `buildingLabels.js` · `guides.js`에 미네르바 이름표 · 안내 자리 고정, `CampusScene`이 마당에서 캐릭터 · 팻말을 내려 그림. 새 파일 `tests/terrainB.test.js`. 기본 그림의 판정 · 자리 · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-01 | 공지 AI 초안 통과율 개선: 새 파일 `scripts/lib/noticeDept.mjs`(부서 판정 분리) · `noticeDept.test.mjs` · `noticePassRate.test.mjs`. `noticeHcx007.mjs`에 전화번호 · 이메일 줄 가림(`redactNoticeContacts`)과 AI 날짜 형식 보정, `noticeHcx007Date.mjs`에 줄 앞 번호 · ※ 문구, `noticeHcx007Draft.mjs`가 가린 원문 하나로 전송 · 검증. `noticeDraft.mjs` · `notice-draft.mjs`가 `extraNotes` · 가린 줄 수를 확인 목록 · 화면에 전달. 상자 · 연결선 · 서버 변화 없음. 규칙은 `docs/NOTICE_FLOW.md` | 이종헌(Claude 작성) |
| 2026-12-01 | 이미지 공지 OCR: 새 파일 `scripts/lib/noticeOcr.mjs` · `scripts/notice-ocr.mjs`(CLOVA OCR General, `.local/ocr-cache/` 캐시) · `noticeOcr.test.mjs` · `fixtures/ocr-poster-fake.json`. `notice-draft.mjs` · `notice-next.mjs`에 `--image`(OCR 텍스트(콜론 없는 항목 이름 줄은 OCR 입력에서만 `항목 이름: 날짜`로 보완) → 연락처 줄 가림 → HCX-007 → 원문 근거 검사 → 초안, 출처 문구 자동 삽입), `noticeDraft.mjs`에 검수 문서 · PR 본문 함수(텍스트 경로 글자 그대로), `package.json` `notice:ocr`. (b) 여러 칸 규칙(간격 2배 · 높이 1.6배, 기호 조각은 높이 비교 제외). OCR 입력만 연속 1~3줄 제목 인정(`noticeHcx007Draft.mjs` · `extract-notice-hcx007.mjs` `--ocr`, 텍스트 경로 그대로). 자동 초안 0/2라 반자동 사용. 운영 도구라 상자 · 연결선 · 서버 변화 없음. 사용법 `docs/NOTICE_FLOW.md` | 이종헌(Claude 작성) |
| 2026-12-02 | 주인공 상의를 한국외대 학잠으로: 새 파일 `scripts/sprites/hufs-jacket.mjs`(원본 시트의 상의 픽셀만 바꿔 `public/sprites/player/player.png`를 다시 만듦, 새 패키지 없음) · `scripts/sprites/player-base.png`(PixelLab 원본 시트 보관) · `tests/playerJacket.test.js`. 게임 코드 · `player.json` · 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-02 | 경험치 개편 1/3(규칙 · 서버, PM 결정: 이종헌): `shared/progressRules.js`(레벨 50 + 20(n − 1) · 퀴즈 연속 보너스 · 출석 연속 보너스 · 스탬프 10 · 포인트 0) · `shared/stampRally.js`(보기 id · 섞기 · 반납 · 잠금), 새 SQL `supabase/013_exp_rework.sql`(실행 전), 서버 함수 4개가 새 DB 함수를 부름, 새 파일 `src/ui/streakBurst.js` · `tests/expRework.test.js`. 파일 표 · 퀴즈 · 스탬프 흐름 갱신 | 이종헌(Claude 작성) |
| 2026-12-02 | 경험치 개편 2/3(검색창 · 검색 경험치, PM 결정: 이종헌): 검색창 키우기(`src/ui/searchBarLayout.js` 왼쪽 272 → 232 · 높이 36 → 44, `index.html` `.search-bar` 밝은 테두리 · 돋보기, 상태창 `hudLayout.js` 248×84 · 248×58 → 208×58). 검색 경험치: `api/ask.js`가 로그인 학생의 ai · evidence 답에 서명 영수증 한 칸을 덧붙이고(**지시문 · 검색 설정 · 답변 · 캐시 동작은 그대로**), 새 `api/search-reward.js` · `api/_lib/searchReceipt.js` · `supabase/014_search_reward.sql`(실행 전) · `src/searchReward.js`가 판정 · 지급 · 표시. **다트 · 돌림판은 이번 대회에서 뺌(만들지 않음)** | 이종헌(Claude 작성) |
| 2026-12-02 | 경험치 개편 3/3(첫 접속 튜토리얼, PM 결정: 이종헌): 새 파일 `src/tutorial.js` · `src/ui/tutorialLayout.js` · `src/scenes/TutorialScene.js` · `tests/tutorial.test.js`. `main.js` 장면 목록 맨 끝에 추가, `CampusScene.openTutorial`(자동 한 번 + [?] 다시 보기), `HudScene.renderHelpButton`, `searchBar.setTutorial`. 서버 · DB 변경 없음. 파일 표에 줄 추가 | 이종헌(Claude 작성) |
| 2026-12-02 | 터치 진단 기록: 새 파일 `src/ui/touchDebug.js` · `tests/touchDebug.test.js`. 주소에 `?debug=touch`가 있을 때만 화면 구석에 터치가 어디까지 오는지(window → 캔버스 → Phaser 장면 → 튜토리얼 누르는 칸) · 화면 크기 · 마지막 오류를 보여 줌(아이폰에서 튜토리얼 탭이 안 되는 문제 확인용, 평소에는 아무것도 하지 않음. 서버로 보내거나 저장하지 않음). `main.js`에서 켜고 `TutorialScene`이 누른 횟수를 알림 | 이종헌(Claude 작성) |
| 2026-12-02 | #179 수정 + 출석 창: 튜토리얼을 다시 열면 멈추던 버그 수정(닫힘 표시를 장면 객체가 아니라 열 때마다 새로 만드는 진행 상태 `createTutorialFlow`에 둠). `?debug=touch` 진단 기록(`src/ui/touchDebug.js` · 테스트) **삭제**. [?] → [도움말], 그 아래 [출석] 버튼. 새 파일 `src/checkIn.js` · `src/scenes/CheckInScene.js` · `tests/checkIn.test.js`, 진행 응답에 `daily.checkIn` 추가(새 SQL 없음), 파일 표에 출석 창 줄 추가 | 이종헌(Claude 작성) |
| 2026-12-02 | 경험치 알림에 오늘 한도 표시(표시만, 규칙 · 서버 · SQL 그대로): 새 파일 `src/rewardText.js` · `tests/rewardText.test.js`. 퀴즈 "+10 EXP · 오늘 퀴즈 2/5문제", 검색 "+20 EXP · 오늘 검색 2/3번", 스탬프 "+10 EXP · 오늘 스탬프 2/4", 한도에 닿으면 "… 다 받았어요". 숫자는 서버 응답(`daily.quizCorrect` · `today.count` · `daily.stamps`)에서. `QuizScene` · `BoothScene` · `HudScene` · `searchReward.js` · `quizProgress.js`가 씀 | 이종헌(Claude 작성) |
| 2026-12-02 | 휴대폰 화면 맞춤 · 검색 화면: `index.html` 높이 `100dvh` · `viewport-fit=cover` · 노치 안전 영역, `src/viewport.js`가 보이는 화면(`visualViewport`) 높이로 비율을 정하고 입력 중(`freezeViewport` · 입력칸 포커스)에는 크기를 그대로 둠(#180의 `getParentBounds` → `refresh` 순서 유지). 새 파일 `src/ui/mobileSearch.js` · `tests/mobileSearch.test.js`: 터치 기기에서 검색창을 누르면 화면 맨 위에 붙는 HTML 검색 화면(큰 입력칸 · [질문] · [닫기])을 열고 게임을 멈춤, 질문하면 키보드를 내리고 화면 크기가 돌아온 뒤 답변 창을 엶. 튜토리얼 · 출석 창 · 다른 창이 떠 있으면 열리지 않음. PC는 그대로. **서버 · `api/ask.js` · 검색 설정 변경 없음** | 이종헌(Claude 작성) |
| 2026-12-02 | 맵 새 그림체 18차(새 그림체에서만): 국제관 · 대학원 각도, 출판부 → 신관. `campusV2Data.js`에 그림체별 건물 칸(`BUILDINGS_M[].b`) · `AREAS_B` · `NEWHALL_FRONT_PX` · `DOOR_OVERRIDES_B`(intl · grad · newhall), `campusV2.js`에 `shapeOf` · `rasterOf(variant)`(재질 격자를 그림체마다) · 신관 이름표 자리(`labelAt.depth`), `campusV2BuildingsB.js` `NEWHALL` · `newhallWall`(별도 이미지 `campus-b-newhall.png`), `buildingInfo.js`에서 `press` 삭제 · `newhall` 추가(내용 없음), `scripts/report-form/createReportForm.gs` 선택지 갱신, 새 테스트 `tests/newhall.test.js`. 구조도의 상자 · 연결선은 그대로(새 기능 · 새 연결 없음) | 이종헌(Claude 작성) |
| 2026-12-02 | 맵 18차 손질(그림만): `campusV2BuildingsB.js` `GRAD_ROOF` · `gradRoof`(일반대학원 지붕), `campusV2PaintB.js` 지붕 무늬 고리 `roof.art` · 갇힌 틈 메우기 `spec.fillGaps` · 방향이 있는 긴 그림자 `shadow.dir`, 색 `campusV2PaletteB.js` `gd*`. 구조도 · 연결은 그대로 | 이종헌(Claude 작성) |
| 2026-12-02 | 글로벌캠퍼스 안내(PM 결정: 이종헌, 글로벌 자료는 넣지 않음): 새 파일 `api/_lib/campusNotice.js` · `tests/campusNotice.test.js`. `api/ask.js`는 부르는 줄만(글로벌만 묻는 질문 → mode `campus` 안내, AI 답의 근거 없는 글로벌 문장 → 지우고 안내). `DialogScene.js`가 출처 맨 위에 "↗ 글로벌캠퍼스 기준: 페이지" 줄, `state.js` `aiCampusLink`, `askApi.js` 주석. 검색 · 수집 · DB · 지시문 · 캐시 규칙 · 원문 보여 주기 그대로. 상자 `campusNotice` · 연결선 `ask --> campusNotice`, 주요 흐름 7번 추가. 평가 대기 | 이종헌(Claude 작성) |
| 2026-12-02 | 맵 19차(그림 · 자리 · 표식, 새 파일 · 새 연결 없음): `src/gfx/rallyTextures.js` 부스 그림 다시 그림(`boothPixels` 50×50), `src/data/stampRallySpots.js` `BOOTH_SCALE` 0.72 · `BOOTH_PINNED`(union 부스는 새 그림체에서 잔디광장 쪽), `src/ui/quizDot.js` 퀴즈 점 10% 키움 · `drawBoothDot` 추가, `HudScene.renderDailyPanel` 범례. 상자 · 연결선 변화 없음 | 이종헌(Claude 작성) |
| 2026-12-02 | 부스 하루 2문제 · 새 문제 8개(개발팀 결정, 새 파일 · 새 연결 · 새 SQL 없음): `shared/stampRally.js` 날짜 고정 순서 삭제 → `boothQuestionsFor`(하루 2문제: 12/3~12/9는 고정표 `BOOTH_FIXED_WEEK`, 12/10부터 날짜 · 부스로 정해지는 섞기) · `gradeBoothChoices`(보기 id 2개를 한 번에 채점) · 사실 문제 `kind: "fact"`(library-13~15 · humanities-10~12 · 14, union-18도 이 유형으로) · humanities-13, 모두 61문제. `shared/progressRules.js` 스탬프 10 → 20 · 완주 50 → 80. `api/quiz-answer.js` 부스 요청이 `choiceIds` 2개(옛 1개짜리 요청은 409). `src/scenes/BoothScene.js` 1/2 → 2/2 · 결과 창에 문제별 정답 · 오답. `src/data/buildingInfo.js` 인문과학관 건물번호 · 학식 가격 · 연결 통로 · Boo's Booth 줄, 도서관 좌석 배정 · 연장 · 연체료 줄(출처 키 `team1202hum` · `team1202lib` · `bbNotice` · `libLoan` · `koreanFacilities`). 구조도 상자 · 연결선은 그대로 |
| 2026-12-02 | 부스 오답 반납 취소 · 부스 표식 · 부스 이름(23시 PM 결정: 이종헌, 새 연결 없음): `shared/stampRally.js` `rallyBoothAnswer`에서 반납 단계 삭제(틀려도 받은 스탬프 그대로, 그 부스만 잠김) · `boothPlaceName`, 새 SQL `supabase/015_booth_no_return.sql`(`answer_rally_booth`를 같은 인자 · 반환 모양으로 다시 정의, **실행 전**), `src/scenes/BoothScene.js` 반납 표시 · `src/ui/stampMark.js` `addStampDrop` 삭제, `src/ui/quizDot.js` 부스 점을 흰 테두리 빨간 원으로(`BOOTH_DOT` · `boothLegendK`, 범례는 미니맵 것의 1.5배) · 다음 부스 강조를 노란 고리로(`HudScene.js`), 부스 이름표 · 부스 창 머리를 "[도서관 스탬프 랠리 부스]"처럼 건물마다 다르게(`CampusScene.js` · `state.js`). 구조도 상자 · 연결선은 그대로 |
| 2026-12-02 | 화면 맞춤 2가지(`fix/screen-fit-1202`): ① **PC 배율 상한** — `src/viewport.js` `pcViewportSize`: PC도 창 비율(4:3~21:9)에 맞춰 게임 크기를 늘려 검은 여백 없이 채우고, 게임 1칸이 그려지는 크기가 상한 `PC_MAX_SCALE` 0.75 css px(화면 배율 100%면 1 — 게임 1칸이 화면 1픽셀보다 작아지지 않게)을 넘으면 HUD · 창 대신 보이는 지도가 넓어짐(최소 960×540, 최대 3840×2160). ② **위 · 아래 안전 영역** — `index.html` `#game`이 `safe-area-inset-top · bottom`도 비우고 `viewport.js` `safeArea()`만큼 보이는 높이에서 뺌(아이폰 카카오톡 인앱 브라우저 가로에서 주소창이 상태창 · 검색창을 가리던 문제, 실제 기기 확인 필요). 새 파일 `src/ui/vpDebug.js`: 주소에 `?vp=1`이 있을 때만 화면 크기 · 안전 영역 숫자를 화면 왼쪽에 표시(평소에는 불러오지 않음). 휴대폰 · 태블릿 크기 계산은 그대로. 서버 · SQL 변경 없음 | 이종헌(Claude 작성) |
| 2026-12-03 | 타이틀 화면 개편 · 서비스 이름 변경(PM 결정: 이종헌, `feat/title-1203`, 서버 · SQL 변경 없음): 화면에 나오는 이름 "HUFS Quest" → **"HUFS All in One"**(`src/state.js` `title` · 튜토리얼 첫 인사, `index.html` 탭 제목. 주소 · 저장소 · 문서 제목은 그대로). 타이틀 화면을 Phaser 그림 대신 **HTML 덮개**로 — 새 파일 `src/ui/titleOverlay.js` · `src/ui/titleOverlay.css`(사진 배경 `public/title/main-hall.jpg`를 창 전체에 꽉 채움 + 흐리게 + 남색 덮개, 글자 · 버튼 · KO/EN 알약은 캔버스 자리에 960×540 기준 배율 `--u`로 배치, 글자는 `textContent`만). `src/scenes/TitleScene.js`는 그림을 그리지 않고 덮개를 보이고 숨기며 진행 문구만 넘김(도트 건물 · 잔디 · 걷는 주인공 삭제). 글꼴 **Pretendard**(SIL OFL, `public/fonts/pretendard/` 4개 파일 + `LICENSE.txt`, npm pretendard 1.3.9에서 그대로 옮김 · CDN 없음) — 새 파일 `src/ui/pretendard.css`, 타이틀 화면과 로그인 창(`index.html` `.login-box`)에서만 사용, `src/main.js` 글꼴 기다리기에 추가. 문구: `titleTagline` · `liveNote` 추가, `demoNote` 삭제 |
| 2026-12-03 | 타이틀 사진 출처 표기(PM 결정: 이종헌): 타이틀 배경: 한국외대 제공 사진(한국경제 2023.08.30 기사 사진, 캡션 '한국외대 제공'). 타이틀 화면 오른쪽 아래에 "사진: 한국외국어대학교"(영어 "Photo: Hankuk University of Foreign Studies") — `src/ui/titleOverlay.js` · `.title-credit`, 문구 `photoCredit`. 출처 기록은 `docs/GRAPHICS.md` 11장 · `public/title/README.md` |
| 2026-12-03 | 게임 전체 화면 스타일 변경(PM 결정: 이종헌, `feat/ui-restyle-1203`, 겉모습만 — 문구 · 데이터 · 동작 · 배치 · 도트 그림 · 서버 변경 없음): 타이틀 시안의 느낌을 게임 안 창 전체에. 새 파일 `src/ui/theme.js`(캔버스 화면의 글꼴 · 글자색 · 창 색 · 모서리 값을 한곳에서 정함), HTML 창은 `index.html` `<style>` 맨 위 `:root` 변수(`--ui-font` · `--ui-panel` · `--ui-line` · `--ui-accent` · `--ui-radius` 등)가 같은 값을 가짐(`src/ui/hudOverlay.css`도 이 변수를 씀). 글꼴 Galmuri → **Pretendard**(`src/ui/widgets.js` `FONT`), 창은 남색 반투명 92% · 둥근 모서리 · 얇은 밝은 테두리 · 부드러운 그림자(`drawPanel`), 버튼은 주요 = 노랑 채움 · 보조 = 밝은 테두리(`addButton` `primary` · `selected`). **Galmuri로 남긴 곳**(확대 화면에서 Pretendard가 더 거칠어서): 캔버스 12px 미만 글자(`widgets.js` `fontFor`), 일일 퀘스트 창 글자, 미니맵 · 전체 지도 건물 이름, 도장 안 글자(`stampMark.js`). 대화창 · 답변 창 바탕만 97%(`DialogScene.js` `READ_ALPHA`, 맵 이름표가 비치지 않게). 구조도 상자 · 연결선은 그대로 |
| 2026-12-03 | 여는 단축키로 창 닫기 · 검색창 안내 문구(PM 결정: 이종헌, `feat/title-1203`, 서버 변경 없음): 새 파일 `src/ui/hotkeys.js`(글자 단축키를 한/영 상태와 상관없이 키 자리 `event.code`로 알아봄 · 반복 입력과 Ctrl/Alt/Cmd 조합 제외) + 테스트 `tests/hotkeys.test.js`. `src/ui/deadlineOverlay.js` 마감 공지 창이 N으로도 닫힘(닫기 버튼 문구 `deadlineCloseKeys` "닫기 (N · Esc)"), `src/scenes/CampusScene.js` M · N 열기를 `addKey` 대신 키 자리 기준 keydown으로(닫은 키 눌림은 `hotkeyBlockedUntil`로 무시), `src/scenes/MapScene.js` M 닫기도 같은 규칙. `src/state.js` `searchPlaceholder`에 예시 질문 추가(960×540 창 · 휴대폰 가로의 맨 위 검색창에서는 끝이 잘림 — 문구는 그대로 두고 보고) |
| 2026-12-03 | Q 키도 N · M과 같은 방식(PM 결정: 이종헌, `feat/ui-restyle-1203`, 새 파일 · 서버 변경 없음): `src/scenes/CampusScene.js` Q(퀘스트 창 열기)를 `addKey(Q)` 대신 M · N과 같은 keydown 핸들러에서 키 자리(`isLetterKey`)로 받아 한글 상태에서도 열림. `src/ui/hudOverlay.js`에 `closeLetter` 옵션 추가 — `src/ui/questOverlay.js`만 "Q"를 넘겨 퀘스트 창만 Q로도 닫힘(사무실 안내 · 지도 신고 창은 그대로, 입력칸에서 친 글자는 닫는 키로 치지 않음). 문구 변경 없음 |
