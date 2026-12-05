/*
 * 캠퍼스 건물·공간 정보입니다. 맵 배치(위치·크기·지붕 색)는 campus.js에, 이름과 안내 내용은 이 파일에 둡니다.
 * 두 파일은 건물 ID(id)로만 연결됩니다. 건물이 바뀌면 이 파일만 고치고, 위치가 바뀔 때만 campus.js를 고칩니다.
 *
 * 건물 항목
 * - name / nameEn: 화면에 쓰는 한국어 · 영어 이름
 * - mapName: 전체 지도 · 게임 이름표에서 두 줄로 보여 줄 이름. 줄바꿈은 띄어쓰기가 아니라 "\n"으로 넣습니다
 *   (띄어쓰기를 넣으면 한 줄로 쓰는 화면에서 "인문 과학관"처럼 보임). 없으면 name
 * - use: 건물 용도 한 줄 { ko, en }. offices에 적힌 내용만 요약합니다. 확인 전에는 null
 * - offices: 건물 안의 사무실 · 시설 · 주요 기능 목록(아래 형식). 확인 전에는 []
 * - checkedAt: 마지막으로 공식 페이지와 대조한 날짜 "YYYY-MM-DD". 확인 전에는 null
 * - status: "open"(운영 중) · "construction"(공사 중) · "new"(신규)
 * - onMap: false면 맵(campus.js)에 그리지 않는 장소입니다(좌표 미확인 등). 항목은 지우지 않고 남깁니다. 없으면 맵에 있음
 * - nameEn이 null이면 영어 공식 표기를 확인하지 못한 것입니다(PENDING에 이유). 화면은 한국어 이름으로 대신 보여 줍니다
 *
 * offices 한 줄: { name: {ko,en}, floor, room, does: {ko,en}, src, category, phone, hours, details, extraSrc?, checkedAt?, where?, children? }
 * - name.en: 근거에 적힌 영어 공식 표기만. 없으면 null(화면은 한국어 이름으로 대신 보여 줌)
 * - floor: "1F" · "LF"(라운지층, 도서관) · "B1"(지하 1층)처럼 근거에 층이 적혀 있을 때, 여러 층이면 "2F · 3F" · "B1 · B2".
 *   "OUT"은 건물 밖(지금은 도서관 뒤 빵명장 하나, where에 위치 글). 안내 창은 이 값으로 층별 묶음을 만듭니다
 *   (지하 2층 → 지하 1층 → 라운지층 → 1층 → … → 건물 밖 → 층 안내 없음). 도서관은 지하층 줄을 두지 않습니다.
 * - 호수로 층 정하기(11/25 종헌 결정, floorFromRoom): floor가 비어 있고 room이 있으면 room에서 층을 계산합니다.
 *   마지막 두 자리를 뺀 앞자리가 층(321호 → 3F, 1201호 → 12F), 붙은 번호는 무시(101-2호 → 1F, 122-1~6호 → 1F).
 *   "B1-08" · "B2-05"는 지하 그 층(B1 · B2), "B101~B105"는 B 뒤 첫 숫자가 지하 층, 사회과학관 "B001~B007"은 지하 1층(종헌 확정).
 *   floor가 적혀 있고 room으로 계산한 층과 다르면 테스트가 실패합니다(충돌은 바꾸지 말고 보고).
 * - top: true면 층 묶음 위, 목록 맨 위에 묶음 제목 없이 보여 줍니다(건물 전체 안내 한 줄용)
 * - room: "118호" · "B1-08호"처럼 근거에 적힌 그대로 + "호". 없으면 null. 화면 위치는 호실이 있으면 호실만(층 생략)
 * - children: 누르면 아래 목록이 열리는 묶음 줄(층마다 "동아리방", 단과대학). 하위 줄도 같은 형식이고 호실 오름차순으로 보여 줍니다
 * - does: 하는 일 한 줄. 근거 페이지에 적힌 범위 안에서만
 * - src: 아래 SOURCES의 키. 항목마다 근거가 다를 수 있어 줄마다 붙입니다
 * - category: "office"(행정 · 센터 · 도서관 안 시설) · "amenity"(식당 · 카페 · 매점 · 휴게 공간 등 편의시설). 편의시설은 화면에서 이름 뒤에 "(편의시설)"
 * - phone: 전화번호 문자열 배열(근거에 적힌 그대로 "02-2173-2152~4"). 없으면 null. 11/25 규칙(종헌 확정):
 *   010(개인 번호)은 넣지 않음, 0507 업체 안심번호는 넣음, 지역번호 없는 직통(969-0050)은 "02-969-0050", 교내 4자리(2212)는 "02-2173-2212".
 *   전화번호는 이 칸에만 넣습니다(does · details · hours 글에 넣지 않음). 팩스 · 이메일은 넣지 않습니다
 * - hours: 운영시간 { ko, en }. 없으면 null(화면에 "안내 없음")
 * - details: 주요 기능 · 지원 사업 { ko: [], en: [] }. 최대 5줄, 줄마다 40자 안팎. 없으면 null
 * - extraSrc: 기존 줄에 phone · hours · details를 덧붙였거나, 그 칸의 근거가 src와 다를 때 그 칸의 근거.
 *   문자열(덧붙인 칸 모두 같은 근거) 또는 { phone, hours, details, room, floor, does } 칸별 SOURCES 키.
 *   한 칸의 근거가 두 곳이면 키 배열(11/30: 일반자료실 층 = 도서관 층별안내 + 길라잡이)
 * - checkedAt: 새로 넣거나 덧붙인 줄을 확인한 날("YYYY-MM-DD"). 건물의 checkedAt과 따로 둡니다
 *
 * 규칙
 * - use · offices를 채우면 checkedAt도 같이 채웁니다. 모든 offices 줄에는 src가 있어야 합니다(근거 없는 내용 금지).
 * - 근거는 학교 공식 사이트(*.hufs.ac.kr)만 씁니다. 공식 페이지가 옛 정보일 때만 팀 현장 확인(SOURCES.team)을 씁니다. 두 공식 페이지가 서로 다르면 넣지 않고 PENDING에 적어 둡니다.
 * - 예외: 종헌이 직접 준 외부 주소만 kind: "external" 출처로 씁니다(제목에 "외부 참고", 화면 출처에도 보임). Claude가 찾은 외부 사이트는 쓰지 않습니다.
 * - 이름은 2026-11 서울캠퍼스 조감도의 범례를 따랐습니다(이전 campus.js에서 옮김).
 * - 키 · 개인 연락처(담당자 이름 · 개인 전화)는 넣지 않습니다(공개 저장소).
 * - lifeguide2026(PDF)은 서울캠퍼스 표기 · 서울 번호(02-) · 서울 칸으로 확인한 값만 씁니다. 기존 값(이 파일 · 검색창 조각)과 다르면 넣지 않습니다.
 * - team1124: 공식 자료에 없는 도서관 시험기간 운영, 종헌 확인으로 예외 허용.
 * - libExamNotice2026 · libExamBanner2026: 도서관 2026-2학기 기말시험기간 운영시간 확대 안내(공지 글 · 첫 화면 배너 이미지). 12/1 종헌이 이미지와 대조 확인. 공지 주소는 게시판(/bbs/)이라 출처 링크로만 적고 자동으로 열거나 수집하지 않음.
 * - team1201: 도서관 자유열람실 노트북 사용 여부 · 2026년 2학기 기말고사 기간 24시간 확대(12/1 종헌 확인). 원본 안내 이미지가 페이지에서 내려가 팀 확인으로 함께 적음.
 * - team1202: 국제학사 1층 안내판 · 119 · 122호 문패 · 국제학사운영팀 근무시간 안내판(12/2 종헌 현장 촬영)과 2026-1 자치공간 현황 도면(종헌 제공).
 *   국제학사 및 학생회관 1~4층 · B1, Minerva Complex B1 · B2, 사회과학관 B1의 호실 · 이름은 이 자료가 기존 값보다 우선입니다(종헌 직접 확인).
 *   시트 주소 · 사진은 공개 저장소에 넣지 않습니다. 원자료 → 반영 대조표는 docs/facility-sign-1202-check.md.
 *   하는 일은 공식 페이지 · 길라잡이에서 찾은 것만 쓰고, 못 찾으면 공간 종류만("학생회 사무실" · "학과(부) 학생 공간(과방)") 적습니다.
 * - team1202cyber: 사이버관 종합안내도(12/2 종헌 촬영)와 종헌 현장 정정. 사이버관의 호실 · 이름은 이 자료가 기존 값보다 우선이고, [정정]이 안내도보다 우선입니다.
 *   학생이 찾아갈 일이 있는 부서 · 센터 · 강의실 묶음만 넣고, 새 사무실은 경영대학 · 경영대학원 소속만(종헌 결정). 사이버한국외국어대학교 시설과
 *   회의실 · 비서실 · 서버실 · 교수연구실 · 7~8층 · 지하층은 넣지 않습니다(대조표 7장).
 * - team1202main: 본관 층별 안내판(12/2 종헌 촬영)과 종헌 현장 정정(정정이 안내판보다 우선). 학부생이 자주 찾을 곳으로 종헌이 고른 목록만 넣고(대조표 8장),
 *   안내판에 영어 표기가 없어 새 줄 영어 이름은 null(근거 페이지의 공식 영어 표기만 예외). 강의실은 층마다 한 줄로 묶습니다.
 * - team1204: 대학원 · 교수회관 · 인문과학관 · 사회과학관(강의실) · 교수학습개발원 개발팀 현장 전수조사(12/4, 오타는 개발팀이 정리). 세 건물의 호실 · 이름은 이 자료가 기존 값보다 우선이고, 기존 줄은 지우지 않습니다.
 *   하는 일은 이름으로 뻔한 곳은 공간 용도(KIND_1204), 그 밖은 공식 페이지에서 찾은 것만, 못 찾으면 "안내 없음"(대조표 11장).
 * - 위 규칙은 tests/buildingInfo.test.js가 확인합니다(npm test).
 */

// 화면에 보여 줄 맵 기준일입니다. 맵을 다시 현행화하면 이 값을 고칩니다.
export const MAP_BASE_DATE = "2026-12";

// 전체 지도 화면의 링크입니다. 학교 공식 캠퍼스 안내 페이지(서울캠퍼스 탭 선택)입니다.
export const OFFICIAL_MAP_URL = "https://www.hufs.ac.kr/campusMap/hufs/view.do";

// "실제와 달라요" 신고 폼(외부 구글 폼) 응답 주소입니다. 폼에는 건물 이름과 다른 점만 묻고 이메일·이름은 받지 않습니다.
// 비어 있으면 신고 버튼을 숨깁니다. 폼은 scripts/report-form/createReportForm.gs로 만들었습니다(응답 확인: 이종헌).
// 11/26 게임 안 신고로 교체(src/ui/mapReportOverlay.js · api/map-report.js): 화면에서 사용 안 함. 되돌릴 수 있게 상수 · reportFormUrl · 테스트는 남겨 둡니다.
export const REPORT_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSflRuhX1PZp05LIotk9WIhYKX4pVasef7ZUcH_ZMF7dINSFEA/viewform";

// 폼 1번 문항(어느 건물·공간인가요?)의 미리 채우기 이름입니다. 폼을 새로 만들면 바뀝니다.
export const REPORT_FORM_PLACE_ENTRY = "entry.1318155621";

// 근거 목록입니다. offices의 src가 이 키를 가리킵니다. 모두 2026-11-19에 확인했습니다.
// url이 null인 것은 팀이 현장에서 직접 확인한 내용입니다(공식 페이지끼리 다르거나 옛 정보일 때만 씀).
export const SOURCES = {
  phone: { title: "전화안내", url: "https://www.hufs.ac.kr/hufs/11159/subview.do" },
  welfare: { title: "시설이용 > 복지", url: "https://www.hufs.ac.kr/hufs/11316/subview.do" },
  health: { title: "학생지원 > 보건진료", url: "https://www.hufs.ac.kr/hufs/11301/subview.do" },
  parking: { title: "시설이용 > 주차시설", url: "https://www.hufs.ac.kr/hufs/11323/subview.do" },
  cert: { title: "학생지원 > 증명서", url: "https://www.hufs.ac.kr/hufs/11304/subview.do" },
  onestop: { title: "원스톱서비스센터 > 위치 및 연락처", url: "https://dep.hufs.ac.kr/onestop/13394/subview.do" },
  iei: { title: "교육혁신원", url: "https://iei.hufs.ac.kr/" },
  team: { title: "개발팀 현장 확인(2026-11-19)", url: null },
  guide2026: { title: "2026학년도 신입생 대학생활안내(교무처 학사종합지원센터, 2026.2.20) 서울캠퍼스 표기 부분", url: "https://www.hufs.ac.kr/sites/hufs/download/studentlifeguide2026.pdf" },
  counseling: { title: "학생상담센터", url: "https://sccs.hufs.ac.kr/" },
  disability: { title: "장애학생지원센터", url: "http://support.hufs.ac.kr/" },
  flttc: { title: "외국어연수평가원", url: "https://flttc.hufs.ac.kr/" },
  academic: { title: "학사종합지원센터(학사 공지)", url: "https://www.hufs.ac.kr/hufs/11282/subview.do" },
  // 아래 두 개는 2026-11-24에 추가했습니다. lifeguide2026 주소는 학교 홈페이지 '대학생활 길라잡이' 게시판(2026판 게시)입니다.
  lifeguide2026: { title: "Life@HUFS 2026 대학생활 길라잡이(2026.3)", url: "https://www.hufs.ac.kr/hufs/11415/subview.do" },
  team1124: { title: "개발팀 확인(2026-11-24)", url: null },
  // 서울도서관 홈페이지(2026-11-24 확인). 층별 상세는 floor-detail?tabIndex=1(B1F)~8(6F). 로그인 없이 열리는 공개 메뉴입니다.
  libFloor: { title: "서울도서관 홈페이지 > 층별안내", url: "https://lib.hufs.ac.kr/service/facility/floor" },
  libHours: { title: "서울도서관 홈페이지 > 이용시간", url: "https://lib.hufs.ac.kr/service/facility/hours" },
  // 같은 이용시간 페이지에 걸린 이번 학기 전용 안내 이미지입니다(11/30 이종헌이 캡처해 글자로 옮김, 이미지 파일은 저장소에 넣지 않음).
  // 페이지의 공통 표는 "평일 · 토요일 · 공휴일" 열이고, 이 이미지는 "평일 · 토요일 · 일요일" 열 + "공휴일은 휴관입니다.(자유열람실 정상운영)" 주석입니다. 학기 전용 안내를 따릅니다.
  // 자유열람실 일요일 운영 · 노트북 사용 여부, 라운지층(로비) 운영시간의 근거. 옮긴 표 전체는 docs/booth-facilities-check.md 1장에 있습니다. 12/21 뒤(방학)에는 시간이 바뀝니다.
  libHoursFall2026: { title: "서울도서관 홈페이지 > 이용시간(2026년 2학기 운영시간 안내 이미지, 9/1~12/21, 2026-11-30 확인)", url: "https://lib.hufs.ac.kr/service/facility/hours" },
  // 개인스터디룸 이용안내는 홈페이지에서 팝업으로 열려 따로 주소가 없습니다(문구는 이종헌이 홈페이지에서 옮김).
  libStudyRoom: { title: "서울도서관 홈페이지 > 개인스터디룸 이용안내", url: "https://lib.hufs.ac.kr/" },
  // 12/1 추가: ① "2026년 2학기 도서관 운영시간 안내" 이미지(9/1~12/21, libHoursFall2026)가 도서관 페이지에서 내려가, 종헌이 갖고 있는 원본 이미지로 다시 확인(자유열람실 운영시간 · 노트북 사용 여부).
  // ② 도서관 첫 화면 배너 "2026년 2학기 기말고사기간 열람실 운영시간 확대 안내(12/1~12/21)" — 종헌 확인: 자유열람실 24시간 확대가 맞음. 주소가 따로 없어 팀 확인으로 적습니다.
  team1201: { title: "개발팀 확인(2026-12-01)", url: null },
  // 12/1 추가(도서관 기말고사 기간 운영시간 2단계: 12/1~12/6 · 12/21은 평소와 같고 자유열람실만 24시간, 12/7~12/20은 스마트플라자 · 휴플레이스 · 로비도 24시간).
  // 원본 이미지 2장은 PR #160 댓글에 종헌이 올렸고, 글자로 옮긴 표와 시설별 대조표는 docs/booth-facilities-check.md 1장에 있습니다.
  // libExamNotice2026의 주소는 도서관 공지 게시판(/bbs/)입니다. 출처 링크로 보여 주기만 하고, 스크립트 · 테스트 · 수집에서 이 주소를 자동으로 열지 않습니다(CLAUDE.md 규칙).
  libExamNotice2026: { title: "서울도서관 공지 > 2026-2학기 기말시험기간 도서관 운영시간 확대 안내(2026-12-05 확인)", url: "https://lib.hufs.ac.kr/library/bbs/notice/1goih5n2zgqu6ybo" },
  libExamBanner2026: { title: "서울도서관 홈페이지 첫 화면 > 2026년 2학기 기말고사기간 열람실 운영시간 확대 안내(이미지, 2026-12-01 확인)", url: "https://lib.hufs.ac.kr/" },
  // 11/25 추가(#71 피드백)
  team1125: { title: "개발팀 확인(2026-11-25)", url: null },
  campus3d: { title: "HUFS 3D 복셀 캠퍼스(서울캠퍼스)", url: "https://www.hufs.ac.kr/sites/hufs/campus3d/index.html?campus=seoul" },
  // 11/30: 정보지원팀 · 정보전략팀도 이 출처를 써서 제목을 "정보처 > 정보시스템팀"에서 넓혔습니다.
  ois: { title: "정보처(정보지원팀 · 정보전략팀 · 정보시스템팀)", url: "https://ois.hufs.ac.kr/ois/index.do" },
  // 11/30 추가(랠리 4곳 시설 보강, 종헌 승인). 인문과학관 대강당의 근거는 나무위키(외부 참고)에서 access로 바꿨습니다.
  rental: { title: "시설이용 > 시설대관", url: "https://www.hufs.ac.kr/hufs/11321/subview.do" },
  software: { title: "S/W > 소프트웨어 이용안내", url: "https://www.hufs.ac.kr/hufs/11338/subview.do" },
  access: { title: "장애학생지원 > 주요시설 및 설비", url: "https://www.hufs.ac.kr/hufs/11308/subview.do" },
  // 11/30 영어 이름의 근거: 학과 · 기관 공식 홈페이지 첫 화면의 영문 이름(학교 영문 사이트 hufsenglish는 학과 · 기관 페이지 본문이 비어 있음)
  deutschSite: { title: "독일어과 홈페이지 첫 화면(영문 학과명 DEPARTMENT OF GERMAN)", url: "https://deutsch.hufs.ac.kr/deutsch/index.do" },
  chufs1Site: { title: "중국언어문화학부 홈페이지 첫 화면(영문 학부명)", url: "https://chufs1.hufs.ac.kr/chufs/index.do" },
  chufs2Site: { title: "중국외교통상학부 홈페이지 첫 화면(영문 학부명)", url: "https://chufs2.hufs.ac.kr/chufs2/index.do" },
  hufsjp1Site: { title: "일본언어문화학부 홈페이지 첫 화면(영문 학부명, 대소문자만 맞춤)", url: "https://hufsjp1.hufs.ac.kr/hufsjp/index.do" },
  examSite: { title: "공공인재개발원 홈페이지 첫 화면(영문 기관명)", url: "https://exam.hufs.ac.kr/exam/index.do" },
  // 12/2 추가: 국제학사 1층 안내판 · 문패 · 근무시간 안내판, 2026-1 자치공간 현황 도면(대조표 docs/facility-sign-1202-check.md)
  team1202: { title: "개발팀 현장 확인(2026-12-02): 국제학사 1층 안내판 · 119 · 122호 문패 · 국제학사운영팀 근무시간 안내판(개발팀 현장 촬영) · 2026-1 자치공간 현황 도면", url: null },
  // 12/2 추가: 하는 일의 근거로 쓴 학생자치기구 · 예비군 공식 페이지(2026-12-02 확인). 위치가 도면과 다르면 도면(team1202)을 따르고 대조표에 적었습니다.
  studentCouncil: { title: "대학생활 > 자치기구·단체 > 총학생회", url: "https://www.hufs.ac.kr/hufs/11166/subview.do" },
  hufsJournal: { title: "대학생활 > 자치기구·단체 > 교지 편집위원회", url: "https://www.hufs.ac.kr/hufs/11168/subview.do" },
  modelUN: { title: "대학생활 > 자치기구·단체 > 모의국제연합", url: "https://www.hufs.ac.kr/hufs/11169/subview.do" },
  iso: { title: "대학생활 > 자치기구·단체 > 국제학생회(ISO)", url: "https://www.hufs.ac.kr/hufs/11170/subview.do" },
  hufsMedia: { title: "대학생활 > 자치기구·단체 > 영상사업단", url: "https://www.hufs.ac.kr/hufs/11173/subview.do" },
  pungmul: { title: "대학생활 > 자치기구·단체 > 한국외대풍물패연합회", url: "https://www.hufs.ac.kr/hufs/11174/subview.do" },
  interpreters: { title: "대학생활 > 자치기구·단체 > 한국외대통역협회", url: "https://www.hufs.ac.kr/hufs/11175/subview.do" },
  rotc: { title: "대학생활 > 자치기구·단체 > 한국외대119학군단", url: "https://www.hufs.ac.kr/hufs/11176/subview.do" },
  reserve: { title: "대학생활 > 예비군", url: "https://www.hufs.ac.kr/hufs/11296/subview.do" },
  // 12/2 추가: 사이버관 종합안내도(종헌 촬영, 사진은 저장소에 넣지 않음)와 종헌 현장 정정. 사이버관 호실 · 이름은 이 자료가 기존 값보다 우선(대조표 docs/facility-sign-1202-check.md 7장)
  team1202cyber: { title: "개발팀 현장 확인(2026-12-02): 사이버관 종합안내도(개발팀 현장 촬영) · 개발팀 현장 정정", url: null },
  // 12/2 추가: 사이버관 경영대학원 사무실의 하는 일 근거(2026-12-02 확인). 위치는 안내도(team1202cyber)를 따르고 대조표에 적었습니다.
  bizMba: { title: "경영대학 · 경영대학원 > 경영대학원 > 소개", url: "https://biz.hufs.ac.kr/biz/7873/subview.do" },
  // 12/2 추가: 본관 층별 안내판(종헌 촬영, 사진은 저장소에 넣지 않음)과 종헌 현장 정정. 본관 호실 · 이름은 이 자료가 기존 값보다 우선(대조표 8장)
  team1202main: { title: "개발팀 현장 확인(2026-12-02): 본관 층별 안내판(개발팀 현장 촬영) · 개발팀 현장 정정", url: null },
  // 12/2 추가: 본관 새 줄의 하는 일 근거(2026-12-02 확인)
  flexSite: { title: "FLEX 센터 홈페이지 첫 화면(하단 위치: FLEX CENTER 본관 709호)", url: "https://flex.hufs.ac.kr/" },
  // 12/2 추가(정보 채우기): 전화 · 호실 · 좌석 수 · 하는 일의 공식 근거(2026-12-02 확인)
  ebook2026: { title: "2026학년도 신입생 대학생활 안내(서울캠퍼스) 2쪽 주요 문의처", url: "http://e-book.hufs.ac.kr/src/viewer/main.php?host=main&site=20260213_f_h1" },
  oisVenues: { title: "정보처 > 행사용시설", url: "https://ois.hufs.ac.kr/ois/12357/subview.do" },
  hellohufsDorm: { title: "Hello HUFS > Seoul Campus > Dormitories", url: "https://hellohufs.hufs.ac.kr/Campus-Life/Seoul-Campus/Dormitories" },
  orgChart: { title: "기구표", url: "https://www.hufs.ac.kr/hufs/11113/subview.do" },
  // 12/2 추가(부스 하루 2문제 · 새 문제 8개): 인문과학관 · 도서관 새 줄과 덧붙인 칸의 근거
  team1202hum: { title: "개발팀 현장 확인(2026-12-02): 인문과학관 학생 식당 가격 · 통로 · Boo's Booth 대여 안내(2025.9 자료)", url: null },
  team1202lib: { title: "개발팀 확인(2026-12-02): 도서관 열람실 좌석 배정 · 연장 안내", url: null },
  bbNotice: { title: "교육혁신원 공지 > Boo's Booth(BB) 안내", url: "https://iei.hufs.ac.kr/bbs/iei/2598/222725/artclView.do" },
  libLoan: { title: "서울도서관 홈페이지 첫 화면 > 대출도서 연체료 변경 안내(2026-12-02 확인)", url: "https://lib.hufs.ac.kr/library/bbs/notice/26074" },
  koreanFacilities: { title: "학교생활 > 학교시설 > 1. 교내 시설 안내(건물번호 표)", url: "https://dep.hufs.ac.kr/hufskorean/13706/subview.do" },
  hufsQna: { title: "대학 생활 > HUFS 문의 > 1:1 문의(문의 부서별 업무)", url: "https://www.hufs.ac.kr/hufs/11287/subview.do" },
  // 12/4 추가: 대학원 · 교수회관 · 인문과학관 현장 전수조사(대조표 docs/facility-sign-1202-check.md 11장). 호실 · 이름은 이 자료가 기존 값보다 우선
  team1204: { title: "개발팀 현장 전수조사(2026-12-04)", url: null },
  // 12/4 추가: 하는 일 · 전화의 공식 근거(2026-12-04 확인)
  gradWay: { title: "일반대학원 > 오시는 길(일반대학원 대학원 102호, 업무별 전화)", url: "https://gra.hufs.ac.kr/gra/6500/subview.do" },
  gradDepts: { title: "일반대학원 > 학과 소개(학과별 위치 · 내선번호)", url: "https://gra.hufs.ac.kr/gra/6634/subview.do" },
  gskflSite: { title: "KFL대학원 홈페이지 하단(대학원 1층 106-1호)", url: "https://gskfl.hufs.ac.kr/gskfl/7525/subview.do" },
  gspsSite: { title: "글로벌공공리더십대학원 홈페이지 하단(대학원 1층 111호 대학원 사무2팀)", url: "https://gsps.hufs.ac.kr/gsps/7624/subview.do" },
  oisRooms: { title: "정보처 > 강의실 현황(특수강의실 · 세미나실)", url: "https://ois.hufs.ac.kr/ois/12355/subview.do" },
  // 12/4 추가(교수학습개발원): 방송제작실습실 · 멀티미디어제작 실습실의 하는 일
  commuFacilities: { title: "미디어커뮤니케이션학부 > 관련시설(방송제작실습실: 교수학습개발원 6층)", url: "https://commu.hufs.ac.kr/commu/m01_s06.do" },
  oisStudy: { title: "정보처 > 학생자율학습시설현황(멀티프라자 교수학습개발원 1층 · 멀티미디어제작 실습실)", url: "https://ois.hufs.ac.kr/ois/12356/subview.do" },
  yeeSite: {
    title: "터키문화원(유누스엠레 인스티튜트) 홈페이지 > 원장 인사말(하단 주소: 교수회관 208호)",
    url: "https://builder.hufs.ac.kr/user/indexSub.action?codyMenuSeq=121276649&siteId=yee&menuType=T&uId=1&sortChar=A&menuFrame=left&linkUrl=1_2.html&mainFrame=right",
  },
  // 외부 참고: 종헌이 직접 준 주소만(학교 공식 사이트가 아님)
  oliveyoung: { title: "올리브영(외부 참고) > 매장 안내", url: "https://www.oliveyoung.co.kr/store/store/store-detail.do?strNo=B205", kind: "external" },
  naverArtisee: { title: "네이버 지도(외부 참고) > 아티제", url: "https://map.naver.com/p/entry/place/33860204", kind: "external" },
  naverBread: { title: "네이버 지도(외부 참고) > 빵명장", url: "https://map.naver.com/p/entry/place/1149726279", kind: "external" },
  naverNamuRadio: { title: "네이버 지도(외부 참고) > 나무라듸오", url: "https://map.naver.com/p/entry/place/1811791118", kind: "external" },
  naverHufsCoffee: { title: "네이버 지도(외부 참고) > HUFS동문커피", url: "https://map.naver.com/p/entry/place/1880518736", kind: "external" },
};

// 공식 페이지끼리 다르거나 건물이 분명하지 않아 아직 넣지 않은 것입니다. 확인되면 offices로 옮기고 여기서 지웁니다.
export const PENDING = [
  "전화안내의 '1층안내데스크 · 2층안내데스크': 건물 이름이 적혀 있지 않음",
  "진로취업지원센터 · 국제교류팀 · 학생지원팀: 공식 페이지에서 위치를 찾지 못함",
  "Minerva Complex(오바마홀): 전화안내(전기실만 기재), 공식 캠퍼스맵, 2026 신입생 대학생활안내 PDF 확인했으나 층·호수 및 입주 시설 공식 안내 미기재 → 동아리방은 lifeguide2026 76~77p로 확인(11/25). 11/25 종헌 확인: B1·B2 대강당(오바마홀, 존재는 공식 3D 복셀 캠퍼스)",
  "역사기념관(옛 표기 역사관): 전화안내(동일 명칭 없음) 및 공식 캠퍼스맵 확인했으나 층·호수·용도 설명 미기재",
  "교수연구동: 전화안내에 '제1교수연구동 안내실'로 표기되어 있으나 맵 건물이 제1교수연구동인지 확인 근거가 없어 PENDING 이동",
  "정문 & 진입광장 영어 이름: HUFS MAP English 목록에서 같은 위도 · 경도의 항목이 'Main(Administration) Building'(본관 이름)으로 적혀 있어 오기로 보고 넣지 않음(2026-11-22 확인). → 12/3 PM 결정(이종헌)으로 지도 이름표 이름을 '정문' · 'Main Gate'로 정함(학교 공식 표기 근거가 아니라 지도 이름표 이름)",
  "정보지원팀 위치: 2026 신입생 대학생활안내(guide2026)는 교수학습개발원 301호, 정보처 사이트(ois) · S/W 이용안내(11338) · 시설대관(11321)은 본관 443호 → 443호로 확정(이종헌 확인 · PM 결정, 2026-11-30). 신입생 대학생활안내는 옛 정보",
  "원스톱서비스센터 호수: 원스톱 사이트(dep.hufs.ac.kr/onestop)는 118호, 증명서 페이지(학생지원 > 증명서)는 국제학사 1층 114호 → 11/20에 114호로 정했으나, 12/2 종헌 현장 재확인(1층 안내판 · team1202)으로 118호로 확정. 증명서 페이지의 114호가 옛 정보",
  "국제학사 120호 '창업플랫폼(Start-up Platform)': 1층 안내판에만 있고 119호 문패는 '서울캠퍼스타운 창업플랫폼'(12/2). 같은 조직의 다른 방인지 확인 전이라 넣지 않음",
  "학생복지위원회: 공식 페이지(11172)는 국제학사 302호, 2026-1 자치공간 도면은 302호 '총학생회 세미나실'(12/2). 도면을 따라 302호는 총학생회 세미나실로 넣고 학생복지위원회는 넣지 않음",
  "국제학사 1층 도면에만 있는 이름(호실 없음): 진로취업 LOUNGE · LOUNGE · LOBBY · 무인택배실 · 우편실 · 관제실, Minerva B1 '애플라운지' — 이용 대상 · 용도 근거가 없어 넣지 않음(12/2)",
];

const CHECKED = "2026-11-19";

// 호수로 층 정하기(11/25 종헌 결정). "321호" → "3F", "B1-08호" → "B1", "B105호" → "B1", "B001호" → "B1"(종헌 확정). 못 읽으면 null
export function floorFromRoom(room) {
  if (!room) return null;
  const text = String(room).replace(/호$/, "");
  let m = /^B(\d)-\d+/.exec(text);
  if (m) return `B${m[1]}`;
  m = /^B(\d)\d{2}(-\d+)?$/.exec(text); // 12/4: 교수학습개발원 "B005-1"(현장 005-1)
  if (m) return m[1] === "0" ? "B1" : `B${m[1]}`;
  m = /^(\d+)(\d{2})(-[\d~]+)?$/.exec(text);
  if (m) return `${Number(m[1])}F`;
  return null;
}
const empty = { use: null, offices: [], checkedAt: null, status: "open" };
// o(...)의 앞 7개 인자는 예전 그대로이고, 8번째 extra로 category · phone · hours · details · extraSrc · checkedAt을 받습니다.
const o = (ko, en, floor, room, doesKo, doesEn, src, extra = {}) => ({
  name: { ko, en },
  floor: floor ?? floorFromRoom(room),
  room,
  does: { ko: doesKo, en: doesEn },
  src,
  category: extra.category ?? null,
  phone: extra.phone ?? null,
  hours: extra.hours ?? null,
  details: extra.details ?? null,
  ...(extra.extraSrc ? { extraSrc: extra.extraSrc } : {}),
  ...(extra.checkedAt ? { checkedAt: extra.checkedAt } : {}),
  ...(extra.top ? { top: true } : {}),
  ...(extra.where ? { where: extra.where } : {}),
  ...(extra.children ? { children: extra.children } : {}),
});
const OFFICE = { category: "office" };
const AMENITY = { category: "amenity" };
const L = (ko, en) => ({ ko, en }); // hours · details 한/영 묶음
const ADDED = "2026-11-24"; // lifeguide2026 · team1124로 새로 넣거나 덧붙인 날
const ADDED_1130 = "2026-11-30"; // 랠리 4곳 시설 보강(길라잡이 · 시설대관 · S/W · 도서관 층별안내)으로 넣거나 고친 날
const ADDED_1201 = "2026-12-01"; // 자유열람실 기말고사 기간 비고 · 12/1 팀 확인(team1201)을 더한 날
const ADDED_1125 = "2026-11-25"; // #71 피드백(AED 삭제 · 88p 전화 · 동아리방 · 학과사무실 · 외부 참고)으로 넣거나 고친 날
const ADDED_1202 = "2026-12-02"; // 12/2 종헌 현장 확인 · 자치공간 도면(team1202)으로 넣거나 고친 날

// ── 12/2 국제학사 1층 안내판 · 문패, 2026-1 자치공간 현황 도면(team1202)으로 넣은 공간 ──
// space(이름, 호실 번호(없으면 null), 하는 일 ko, en, extra). extra: { en(안내판 · 문패 · 공식 페이지 영어 표기만), floor(호실이 없을 때),
//   src(하는 일 근거가 공식 페이지면 그 키, 기본 team1202), extraSrc, phone, hours, details, category(기본 office) }
// 하는 일은 공식 페이지 · 길라잡이에서 찾은 것만. 못 찾으면 공간 종류만(아래 KIND) 적습니다.
const space = (ko, room, doesKo, doesEn, extra = {}) =>
  o(ko, extra.en ?? null, extra.floor ?? null, room ? `${room}호` : null, doesKo, doesEn, extra.src ?? "team1202", {
    ...OFFICE,
    ...extra,
    checkedAt: ADDED_1202,
  });
const KIND = {
  kwa: ["학과(부) 학생 공간(과방)", "Department student room"],
  council: ["학생회 사무실", "Student council office"],
  kwaCouncil: ["학과(부) 학생 공간(과방) · 학생회 사무실", "Department student room and student council office"],
  seminar: ["세미나실", "Seminar room"],
  study: ["스터디룸", "Study room"],
  collegeClub: ["단과대학 동아리방", "College club room"],
  meeting: ["회의실", "Meeting room"],
  self: ["학생 자치공간", "Student self-governance space"],
  media: ["학내언론", "Campus media"],
  special: ["특별기구(학생자치기구)", "Special student body"],
  career: ["진로취업지원센터 공간", "Career Development Center room"],
};
const kwa = (dept, room) => space(`${dept} 과방`, room, ...KIND.kwa);
const councilRoom = (unit, room, extra) => space(`${unit} 학생회실`, room, ...KIND.council, extra);
// 층마다 묶음 한 줄(동아리방 묶음과 같은 방식, 하위 목록은 호실 오름차순)
const GROUP_1202 = {
  college: ["단과대학 · 학과 공간", "College and department rooms", "학생회실 · 과방 등", "student council, department and other rooms"],
  bodies: ["학생자치기구 · 단체", "Student bodies and groups", "학생자치기구 · 단체 공간", "student body and group rooms"],
};
// does: 묶음 설명을 바꿀 때 [ko, en](예: Minerva B2는 단과대학 동아리실만 있어 "단과대학 동아리실")
const group1202 = (kind, floor, items, does = null) => {
  const [ko, en, groupKo, groupEn] = GROUP_1202[kind];
  const [doesKo, doesEn] = does ?? [groupKo, groupEn];
  return o(ko, en, floor, null, `${doesKo} ${items.length}곳`, `${items.length} ${doesEn}`, "team1202", {
    ...OFFICE,
    children: items.sort(byRoom),
    checkedAt: ADDED_1202,
  });
};

// ── 동아리방(lifeguide2026 76~77p 서울캠퍼스 동아리 현황, 표 그대로) ──
// [동아리명, 위치(건물 표기 그대로), 호실, 활동내용, 분과]. 동아리연합회(국제학사 405호)는 union에 따로 둡니다.
// 12/2: 이름 · 호실이 2026-1 자치공간 현황 도면(team1202, 종헌 확인)과 다르면 도면 표기로 바꿨습니다(아래 CLUB_NAME_1202 · CLUB_ROOM_1202).
//   띄어쓰기 · 대소문자 · 문장부호만 다른 것(Humans of HUFS ↔ HUMANS OF HUFS, F.A. ↔ FA)은 길라잡이 표기 그대로. 대조표 docs/facility-sign-1202-check.md
const CLUBS = [
  ["CEREBRO", "국제학사", "313", "보드게임", "생활·문화"],
  ["그림촌", "국제학사", "312-1", "순수미술", "생활·문화"],
  ["앵글스", "국제학사", "316", "사진촬영", "생활·문화"],
  ["목요음악반", "국제학사", "440", "클래식 음악 감상", "생활·문화"],
  ["영화울림", "국제학사", "442", "영화 제작 및 감상", "생활·문화"],
  ["Humans of HUFS", "국제학사", "427", "평범한 사람들의 특별한 이야기(인터뷰)", "생활·문화"],
  ["해갈", "지하캠퍼스", "B1-04", "서브컬쳐", "생활·문화"],
  ["더모다", "국제학사", "231", "패션", "생활·문화"],
  ["기우회", "지하캠퍼스", "B1-08", "바둑", "생활·문화"],
  ["POSTRADE", "국제학사", "320", "증권 투자 연구", "응용·학술"],
  ["아이섹", "국제학사", "321", "국제리더십학생협회", "응용·학술"],
  ["TIME", "국제학사", "342", "TIME지를 통한 영어 및 국제 시사 공부", "응용·학술"],
  ["KUSEA", "국제학사", "343", "한국대학생경제학회", "응용·학술"],
  ["에스페란토", "국제학사", "447", "에스페란토어 연구", "응용·학술"],
  ["인액터스", "국제학사", "319", "사회적 책임감을 갖춘 실천형 비즈니스 창업 단체", "응용·학술"],
  ["마술피리", "국제학사", "431", "마케팅 학회", "응용·학술"],
  ["멋쟁이사자처럼", "국제학사", "435", "IT창업(코딩)", "응용·학술"],
  ["만리행", "국제학사", "318", "지역답사 자전거 여행", "응용·학술"],
  ["MAST", "국제학사", "434", "경영전략학회", "응용·학술"],
  ["얼소리", "국제학사", "404", "국악(관현악, 성악)", "공연"],
  ["취현", "국제학사", "436", "클래식 기타", "공연"],
  ["HUFSPhil", "국제학사", "438", "오케스트라", "공연"],
  ["외대연극회", "국제학사", "441", "연극 공연", "공연"],
  ["HUFS DOBY", "사회과학관", "B004", "힙합(랩/댄스)", "공연"],
  ["JANE", "사회과학관", "B005", "댄스", "공연"],
  ["라온", "지하캠퍼스", "B2-05", "뮤지컬 공연", "공연"],
  ["노래나래", "지하캠퍼스", "B2-09", "어쿠스틱, 인디, 팝송 커버 및 자작곡 공연", "공연"],
  ["외인부대", "지하캠퍼스", "B2-11", "락 밴드", "공연"],
  ["F.A.", "지하캠퍼스", "B2-13", "사운드 엔지니어링 밴드", "공연"],
  ["새물결", "지하캠퍼스", "B2-17", "다양한 장르의 밴드", "공연"],
  ["외대합창단", "지하캠퍼스", "B2-18", "합창", "공연"],
  ["아이기스", "국제학사", "428", "응원단", "공연"],
  ["태권도부", "교수학습개발원", "B1-04", "태권도", "체육 1"],
  ["산악부", "국제학사", "304-1", "등산, 등반", "체육 1"],
  ["검도부", "국제학사", "322", "검도", "체육 1"],
  ["수영부", "국제학사", "419", "수영", "체육 1"],
  ["스노우보드부", "국제학사", "423", "스노우보드", "체육 1"],
  ["러너스하이", "국제학사", "448", "런닝", "체육 1"],
  ["복싱부", "국제학사", "B105", "복싱", "체육 1"],
  ["조정부", "국제학사", "B103", "조정", "체육 1"],
  ["HUFS Riding", "지하캠퍼스", "B1-09", "자전거 나들이", "체육 1"],
  ["펜싱부", "국제학사", "317", "펜싱", "체육 1"],
  ["유도부 하랑", "국제학사", "B104", "유도", "체육 1"],
  ["볼링부", "국제학사", "420", "볼링", "체육 2"],
  ["미식축구부", "국제학사", "445", "미식축구", "체육 2"],
  ["탁구부", "국제학사", "B101", "탁구", "체육 2"],
  ["테니스부", "사회과학관", "B001", "테니스", "체육 2"],
  ["농구부", "사회과학관", "B002", "농구", "체육 2"],
  ["핸드볼부", "사회과학관", "B003", "핸드볼", "체육 2"],
  ["야구부", "사회과학관", "B006", "야구", "체육 2"],
  ["축구부", "사회과학관", "B007", "축구", "체육 2"],
  ["불교학생회", "국제학사", "421", "불교", "종교·봉사"],
  ["KR BUDDY", "국제학사", "422", "외국인과 투어 및 교류", "종교·봉사"],
  ["KUSA", "국제학사", "432", "교육 봉사", "종교·봉사"],
  ["로타렉트", "국제학사", "433", "봉사", "종교·봉사"],
  ["세인트", "국제학사", "449", "가톨릭", "종교·봉사"],
  ["칠하담", "국제학사", "344", "벽화봉사", "종교·봉사"],
  ["CCC", "국제학사", "424", "기독교 (전도)", "종교·봉사"],
  ["IVF", "국제학사", "425", "기독교 (복음 운동)", "종교·봉사"],
  ["해외문학회", "국제학사", "443", "해외 문학 연구", "인문·사회"],
  ["노곳떼", "국제학사", "444", "토론", "인문·사회"],
  ["국제관계연구회", "국제학사", "446", "국제 관계 연구", "인문·사회"],
  ["HDS", "국제학사", "426", "의회식 영어 토론 동아리", "인문·사회"],
  ["외대문학회", "국제학사", "430", "문학 연구", "인문·사회"],
  ["왼쪽날개", "국제학사", "429", "사회과학 연구", "인문·사회"],
  ["외대법학회", "지하캠퍼스", "B1-07", "법 연구", "인문·사회"],
];
export const CLUB_COUNT = CLUBS.length;
const CLUB_BUILDING = { 국제학사: "union", 사회과학관: "social", 지하캠퍼스: "minerva", 교수학습개발원: "tlc" };
const DIVISION_EN = {
  "생활·문화": "Life & Culture",
  "응용·학술": "Applied & Academic",
  공연: "Performance",
  "체육 1": "Sports 1",
  "체육 2": "Sports 2",
  "종교·봉사": "Religion & Service",
  "인문·사회": "Humanities & Social",
};

// 호실 정렬 키: [층(지하는 음수), 호실 번호, 붙은 번호]. "304-1" → [3, 4, 1], "B1-08" → [-1, 8, 0], "B101" → [-1, 1, 0]
export function roomSortKey(room) {
  const text = String(room ?? "").replace(/호$/, "");
  let m = /^B(\d)-(\d+)/.exec(text);
  if (m) return [-Number(m[1]), Number(m[2]), 0];
  m = /^B(\d)(\d{2})(?:-(\d+))?$/.exec(text);
  if (m) return [-(Number(m[1]) || 1), Number(m[2]), Number(m[3] ?? 0)];
  m = /^(\d+)(\d{2})(?:-(\d+))?/.exec(text);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  return [Infinity, 0, 0];
}
export const byRoom = (a, b) => {
  const [x, y] = [roomSortKey(a.room), roomSortKey(b.room)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

// 12/2 도면(team1202)으로 바꾼 동아리 이름(바꾸기 전 길라잡이 표기는 대조표에)과 호실
const CLUB_NAME_1202 = new Set(["CEREBRO", "더모다", "아이섹", "에스페란토", "HUFS DOBY", "JANE", "스노우보드부", "HUFS Riding", "볼링부", "미식축구부", "로타렉트", "왼쪽날개"]);
const CLUB_ROOM_1202 = new Set(["그림촌"]); // 그림촌 312호(길라잡이) → 312-1호(도면)
// 12/4 교수학습개발원 전수조사(team1204)로 바꾼 호실: 태권도부 B1-04호(길라잡이) → 004호(현장, 화면 표기 B004호)
const CLUB_ROOM_1204 = { 태권도부: "B004" };
const club = ([name, , listedRoom, does, division]) => {
  const room = CLUB_ROOM_1204[name] ?? listedRoom;
  const extraSrc = {
    ...(CLUB_NAME_1202.has(name) ? { name: "team1202" } : {}),
    ...(CLUB_ROOM_1202.has(name) ? { room: "team1202" } : {}),
    ...(CLUB_ROOM_1204[name] ? { room: "team1204" } : {}),
  };
  const changed = Object.keys(extraSrc).length > 0;
  return o(name, null, null, `${room}호`, does, null, "lifeguide2026", {
    ...OFFICE,
    details: L(["동아리 활동 지원 및 운영", `분과: ${division}`], ["Club activities and operations", `Division: ${DIVISION_EN[division]}`]),
    ...(changed ? { extraSrc } : {}),
    checkedAt: CLUB_ROOM_1204[name] ? "2026-12-04" : changed ? ADDED_1202 : ADDED_1125,
  });
};
// 그 건물의 동아리를 층마다 "동아리방" 묶음 하나로(하위 목록은 호실 오름차순)
function clubRooms(buildingId) {
  const byFloor = new Map();
  for (const row of CLUBS.filter((r) => CLUB_BUILDING[r[1]] === buildingId)) {
    const item = club(row);
    if (!byFloor.has(item.floor)) byFloor.set(item.floor, []);
    byFloor.get(item.floor).push(item);
  }
  return [...byFloor].map(([floor, items]) =>
    o("동아리방", "Club rooms", floor, null, `동아리방 ${items.length}곳`, `${items.length} club rooms`, "lifeguide2026", {
      ...OFFICE,
      children: items.sort(byRoom),
      checkedAt: ADDED_1125,
    })
  );
}

// ── 학과(부) 사무실(lifeguide2026 80p 서울캠퍼스 표, 국번 02-2173-) ──
// [단과대학, 학과, 위치(표기 그대로), 호실, 전화 4자리]. 대학본부 = 본관(main)
const DEPTS = [
  ["영어대학", "ELLT학과", "대학본부", "415", "2266"],
  // 12/2: 길라잡이 80p는 416호, 종헌 확인 415호(ELLT학과장실과 같은 415호, 안내판의 416 "영문학과장실"은 옛 표기) → 415호(DEPT_1202)
  ["영어대학", "영미문학·문화학과", "대학본부", "415", "2267"],
  ["영어대학", "영어통번역학과", "대학본부", "417", "2268"],
  ["서양어대학", "프랑스어학부", "대학본부", "325", "2282"],
  ["서양어대학", "독일어과", "대학본부", "323", "2283"],
  ["서양어대학", "노어과", "대학본부", "321", "2284"],
  ["서양어대학", "스페인어과", "대학본부", "334", "2285"],
  ["서양어대학", "이탈리아어과", "대학본부", "337", "2286"],
  ["서양어대학", "포르투갈어과", "대학본부", "336", "2287"],
  ["서양어대학", "네덜란드어과", "대학본부", "307", "2288"],
  ["서양어대학", "스칸디나비아어과", "대학본부", "332", "2289"],
  ["아시아언어문화대학", "말레이·인도네시아어과", "대학본부", "312", "2298"],
  ["아시아언어문화대학", "아랍어과", "대학본부", "308", "2304"],
  ["아시아언어문화대학", "태국어과", "대학본부", "314", "2299"],
  ["아시아언어문화대학", "베트남어과", "대학본부", "313", "2300"],
  ["아시아언어문화대학", "인도어과", "대학본부", "318", "2301"],
  ["아시아언어문화대학", "튀르키예·아제르바이잔학과", "대학본부", "319", "2302"],
  ["아시아언어문화대학", "페르시아어·이란학과", "대학본부", "320", "2303"],
  ["아시아언어문화대학", "몽골어과", "대학본부", "309", "2415"],
  ["중국학대학", "중국언어문화학부", "대학본부", "311", "2296"],
  ["중국학대학", "중국외교통상학부", "대학본부", "424", "2295"],
  ["일본학대학", "일본언어문화학부", "대학본부", "310", "2297"],
  ["일본학대학", "융합일본지역학부", "대학본부", "410", "2442"],
  ["사회과학대학", "정치외교학과", "사회과학관", "101-2", "2312"],
  ["사회과학대학", "행정학과", "사회과학관", "102", "2313"],
  ["사회과학대학", "미디어커뮤니케이션학부", "사회과학관", "103-2", "2314"],
  ["상경대학", "국제통상학과", "사회과학관", "109", "2332"],
  ["상경대학", "경제학부", "사회과학관", "108", "2333"],
  // 12/2: 길라잡이 80p · 경영대학 홈페이지(biz.hufs.ac.kr)는 503호, 사이버관 종합안내도는 513호 "경영대학 사무실"(503호는 외국인교수실) → 513호 "경영대학 사무실"로 확정(종헌 확인, DEPT_1202)
  ["경영대학", "경영학부", "사이버관", "513", "2334"],
  ["사범대학", "영어교육과", "대학본부", "406", "2342"],
  ["사범대학", "한국어교육과", "대학본부", "407", "2345"],
  ["사범대학", "외국어교육학부(프랑스어교육전공)", "대학본부", "409", "2343"],
  ["사범대학", "외국어교육학부(독일어교육전공)", "대학본부", "408", "2344"],
  ["사범대학", "외국어교육학부(중국어교육전공)", "대학본부", "421", "3236"],
  ["AI융합대학", "Language & AI융합학부", "대학본부", "422", "2278"],
  ["AI융합대학", "Social Science & AI융합학부", "대학본부", "423", "2769"],
  ["국제학부", "국제학전공", "사회과학관", "101-4", "3315"],
  ["Language & Diplomacy학부", "Language&Diplomacy전공", "사회과학관", "105-1", "2478"],
  ["Language & Trade학부", "Language&Trade전공", "사회과학관", "104-2", "3350"],
  // 본관 9층: 공식 3D 복셀 캠퍼스 본관 "지상 13층"으로 9층 확인(11/25 종헌 결정)
  ["KFL학부", "외국어로서의한국어교육전공", "대학본부", "902", "2477"],
  ["KFL학부", "외국어로서의한국어통번역전공", "대학본부", "902", "2477"],
  ["자유전공학부", "자유전공학부(서울)", "대학본부", "114-1", "3510"],
];
export const DEPT_COUNT = DEPTS.length;
const DEPT_BUILDING = { 대학본부: "main", 사회과학관: "social", 사이버관: "cyber" };
// 학과 영어 이름: 부스 문제에 쓰이는 곳만(11/30). 없으면 화면에 한국어 이름.
// 근거: 독일어과 deutschSite · 중국언어문화학부 chufs1Site · 중국외교통상학부 chufs2Site · 일본언어문화학부 hufsjp1Site.
// 스페인어과는 학과 홈페이지(첫 화면 · 학과소개)에서 영문 학과명을 찾지 못해 번역(공식 영문 미확인).
const DEPT_EN = {
  독일어과: "Department of German",
  스페인어과: "Department of Spanish",
  중국언어문화학부: "Division of Chinese Language, Literature and Culture",
  중국외교통상학부: "Division of Chinese Foreign Affairs and Commerce",
  일본언어문화학부: "Department of Japanese Language, Literature and Culture",
};
// 12/2 현장 자료로 호실 · 화면 이름을 바꾼 학과(부) 사무실과 그 근거(길라잡이 표기는 DEPTS 줄 주석과 대조표에)
// 경영학부: 사이버관 종합안내도 513호 "경영대학 사무실"(종헌 확인) — 줄 이름도 안내도 표기로
// 영미문학·문화학과: 본관 415호(종헌 확인) — 이름은 그대로, 호실만
const DEPT_1202 = { 경영학부: { name: "경영대학 사무실", src: "team1202cyber" }, "영미문학·문화학과": { src: "team1202main" } };
const dept = ([, name, , room, tel]) =>
  o(DEPT_1202[name]?.name ?? name, DEPT_EN[name] ?? null, null, `${room}호`, "학과(부) 사무실", "Department office", "lifeguide2026", {
    ...OFFICE,
    phone: [`02-2173-${tel}`],
    details: L(["해당 학과의 행정 업무 처리 및 학과 운영 지원"], ["Administrative work and support for the department"]),
    ...(DEPT_1202[name] ? { extraSrc: { room: DEPT_1202[name].src, ...(DEPT_1202[name].name ? { name: DEPT_1202[name].src } : {}) } } : {}),
    checkedAt: DEPT_1202[name] ? ADDED_1202 : ADDED_1125,
  });
// 그 건물의 학과 사무실을 층 → 단과대학 묶음으로. 같은 단과대학이 여러 층에 있으면 층마다 따로(그 층 학과만)
function deptOffices(buildingId) {
  const groups = new Map();
  for (const row of DEPTS.filter((r) => DEPT_BUILDING[r[2]] === buildingId)) {
    const item = dept(row);
    const key = `${item.floor}|${row[0]}`;
    if (!groups.has(key)) groups.set(key, { college: row[0], floor: item.floor, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()]
    .map(({ college, floor, items }) => {
      items.sort(byRoom);
      return o(college, null, floor, null, `학과(부) 사무실 ${items.length}곳`, `${items.length} department offices`, "lifeguide2026", {
        ...OFFICE,
        children: items,
        checkedAt: ADDED_1125,
      });
    })
    .sort((a, b) => byRoom(a.children[0], b.children[0]));
}

// ── 12/2 사이버관 종합안내도(종헌 촬영) · 종헌 현장 정정(team1202cyber)으로 넣은 공간 ──
// 호실 · 이름은 안내도(정정 우선). 하는 일은 공식 페이지(src · extraSrc)에서 찾은 것만, 못 찾으면 공간 종류만 적습니다.
// 학생이 찾아갈 일이 있는 부서 · 센터 · 강의실 묶음만. 새 사무실은 경영대학 · 경영대학원 소속만 넣습니다(종헌 결정).
// 사이버한국외국어대학교 시설(2층 203호, 6층 학부 · 부서, 617호 글로벌교육원 · 산학협력단)과 회의실 · 원장실 · 비서실 · 서버실 · 교수연구실 · 7~8층 · 지하층은 넣지 않음(대조표 7장).
// 영어 이름은 문패 표기가 있는 디지털도서관만(종합안내도에는 호실별 영어 표기가 없음).
const cyberSpace = (ko, room, doesKo, doesEn, extra = {}) => space(ko, room, doesKo, doesEn, { src: "team1202cyber", ...extra });
const CYBER_1202 = [
  // 1층(대강당은 1 · 2층에 걸쳐 있음)
  cyberSpace("사이버관 대강당", null, "대강당(시설대관 대상)", "Auditorium (available for rental)", {
    floor: "1F · 2F",
    src: "rental",
    details: L(["404석 · 유료 대관(총괄지원팀 접수)"], ["404 seats · paid rental (apply to the General Support Team)"]),
    extraSrc: { floor: "team1202cyber", details: "oisVenues" },
  }),
  cyberSpace("지식출판콘텐츠원", "101", "출판(편집 · 도서제작) · 카페 · 서점 운영 · 학교기념품", "Publishing, café and bookstore operations, and university souvenirs", {
    src: "phone",
    phone: ["02-2173-2492, 3984"],
    extraSrc: { room: "team1202cyber" },
  }),
  // [정정 · 추가] 하는 일: 기구표(orgChart)에 학생·인재개발처의 다른 이름으로 적혀 있음(12/2 정보 채우기)
  cyberSpace(
    "대학일자리플러스본부",
    "102-2",
    "학생·인재개발처의 다른 이름(진로취업 · 현장실습 · 장학 · 학생상담 등)",
    "Another name for the Office of Student and Talent Development (career services, internships, scholarships, student counseling and more)",
    { src: "orgChart", extraSrc: { room: "team1202cyber" } }
  ),
  // [정정 · 추가] 안내도에 호실 없음
  cyberSpace("창업멘토링실", null, "창업 멘토링 공간", "Startup mentoring room", { floor: "1F" }),
  // 2층 [정정]: 안내도의 "전자도서관"(호실 없음)의 정식 이름 = 문패(12/2 종헌 촬영). 하는 일을 적은 공식 페이지를 찾지 못해 공간 종류만
  cyberSpace("HUFS 경영대학 디지털도서관", null, "경영대학 도서관", "Business School library", { floor: "2F", en: "HUFS Business School Digital Library" }),
  // 3 · 4층은 강의실을 한 줄로 묶음(소강당 · 세르반테스 교실 · MBA라운지도 따로 줄을 만들지 않음, 종헌 지시)
  cyberSpace("강의실(301~311호)", null, "강의실(303호 사이버관 소강당 · 307호 세르반테스 교실 포함)", "Classrooms (incl. Room 303 small auditorium and Room 307 Cervantes classroom)", { floor: "3F", en: "Classrooms (301-311)" }),
  cyberSpace("강의실(401~413호)", null, "강의실(403호 사이버관 소강당 · 404호 MBA라운지 포함)", "Classrooms (incl. Room 403 small auditorium and Room 404 MBA lounge)", { floor: "4F", en: "Classrooms (401-413)" }),
  // 5층: 경영대학 사무실(513호)은 아래 deptOffices("cyber")
  cyberSpace("경영대학 컴퓨터실습실", "501", "컴퓨터실습실(IBM SPSS Statistics 41대 설치)", "Computer lab (IBM SPSS Statistics on 41 PCs)", {
    src: "software",
    extraSrc: { room: "team1202cyber" },
  }),
  // 경영대학원 홈페이지는 Full-time MBA · Global MBA 위치가 502호, 안내도는 512호 경영대학원 사무실(502호는 AACSB 자료실 · 세미나실) → 512호(종헌 확인)
  cyberSpace("경영대학원 사무실", "512", "경영대학원(MBA) 행정 사무실", "Graduate School of Business (MBA) office", {
    phone: ["02-2173-2399, 2408~9"],
    extraSrc: { does: "bizMba", phone: "bizMba" },
  }),
  cyberSpace("강의실(514~515호)", null, "강의실", "Classrooms", { floor: "5F", en: "Classrooms (514-515)" }),
];
// ── 12/2 본관 층별 안내판(종헌 촬영) · 종헌 현장 정정(team1202main)으로 넣은 공간 ──
// 학부생이 자주 찾을 곳으로 종헌이 고른 목록만(이 밖의 방은 넣지 않음). 하는 일은 공식 페이지에서 찾은 것만, 못 찾으면 공간 종류만.
const mainSpace = (ko, room, doesKo, doesEn, extra = {}) => space(ko, room, doesKo, doesEn, { src: "team1202main", ...extra });
// 학장실 전화는 전화안내(phone). 미네르바 교양대학은 전화안내 표기가 '학부장'(12/2 정보 채우기)
const DEAN = ["단과대학 학장실", "College dean's office"];
const MAIN_1202 = [
  // 1층. 재무회계팀은 1:1 문의 페이지(hufsQna)에 "재무회계팀 — 등록, 분할등록"이 있어 넣음(입학팀 102 · 교무행정팀 112는 학생 대상 업무 근거가 없어 넣지 않음, 대조표 8장)
  mainSpace("융합전공 공용사무실", "114-2", "융합전공 공용 사무실", "Shared office for interdisciplinary majors"),
  mainSpace("윤강로 LAI/SSAI LAB", "117", "실습 공간(LAB)", "Lab"),
  mainSpace("재무회계팀", "120", "등록 · 분할등록 문의", "Tuition payment and installment payment inquiries", { phone: ["02-2173-2184"], extraSrc: { does: "hufsQna", phone: "ebook2026" } }),
  mainSpace("강의실(115 · 118호)", null, "115호 윤덕병 강의실 · 118호 멀티미디어강의실", "Room 115 (named classroom) and Room 118 (multimedia classroom)", { floor: "1F", en: "Classrooms (115, 118)" }),
  // 2층
  mainSpace("일본학대학장실", "207", ...DEAN, { phone: ["02-2173-2413"], extraSrc: { phone: "phone" } }),
  mainSpace("중국학대학장실", "209", ...DEAN, { phone: ["02-2173-2412"], extraSrc: { phone: "phone" } }),
  mainSpace("강의실(211 · 225호)", null, "211호 양인모 강의실 · 225호 전성철 강의실", "Rooms 211 and 225 (named classrooms)", { floor: "2F", en: "Classrooms (211, 225)" }),
  // 3층. 교육혁신원 상담실: 교육혁신원(303호)의 상담 공간. 무엇을 상담하는지 306호와 이어 적은 공식 근거가 없어 공간 종류만
  mainSpace("교육혁신원 상담실", "306", "교육혁신원 상담 공간", "Counseling room of the Institute for Educational Innovation"),
  mainSpace("아시아언어문화대학장실", "317", ...DEAN, { phone: ["02-2173-2291"], extraSrc: { phone: "phone" } }),
  mainSpace("서양어대학장실", "327", ...DEAN, { phone: ["02-2173-2276"], extraSrc: { phone: "phone" } }),
  mainSpace(
    "강의실(328~330 · 333 · 338호)",
    null,
    "328호 장세헌 · 329호 조규철 · 330호 서범기 강의실, 333호 멀티미디어강의실, 338호 정은아 동문강의실",
    "Rooms 328-330 (named classrooms), Room 333 (multimedia classroom) and Room 338 (alumni classroom)",
    { floor: "3F", en: "Classrooms (328-330, 333, 338)" }
  ),
  // 4층
  mainSpace("영어대학장실", "401", ...DEAN, { phone: ["02-2173-2261"], extraSrc: { phone: "phone" } }),
  mainSpace("사범대학장실", "405", ...DEAN, { phone: ["02-2173-2336"], extraSrc: { phone: "phone" } }),
  mainSpace("AI융합대학 학장실", "412", ...DEAN, { phone: ["02-2173-2682"], extraSrc: { phone: "phone" } }),
  mainSpace("강의실(403 · 404 · 425 · 426호)", null, "403 · 425 · 426호 멀티미디어강의실, 404호 김종국 강의실", "Rooms 403, 425 and 426 (multimedia classrooms) and Room 404 (named classroom)", { floor: "4F", en: "Classrooms (403, 404, 425, 426)" }),
  // 6층
  mainSpace("멀티미디어 강의실", "605", "강의실", "Classroom"),
  // 7층: FLEX 센터 위치는 FLEX 센터 홈페이지 "FLEX CENTER (본관 709호)"(flexSite). 졸업 외국어인증과 FLEX를 잇는 공식 문장은 찾지 못해 적지 않음
  mainSpace("FLEX평가실", "704", "FLEX 평가 공간", "FLEX test room"),
  mainSpace("FLEX평가실", "706", "FLEX 평가 공간", "FLEX test room"),
  mainSpace("FLEX센터 운영팀", "709", "FLEX(Foreign Language EXamination) 외국어능력시험 운영", "Runs FLEX (Foreign Language EXamination)", {
    src: "flexSite",
    phone: ["02-2173-2537"],
    extraSrc: { room: ["flexSite", "team1202main"], phone: "flexSite" },
  }),
  // 8층. 학생상담센터 상담실: 센터(국제학사 345호, counseling)의 본관 상담 공간. 하는 일은 센터 줄과 어긋나지 않게 공간 종류만
  mainSpace("미네르바 교양대학 학장실", "807", ...DEAN, { phone: ["02-2173-3237"], extraSrc: { phone: "phone" } }),
  mainSpace("멀티미디어 강의실", "809", "강의실", "Classroom"),
  mainSpace("학생상담센터 상담실", "811", "학생상담센터 상담 공간(센터는 국제학사 345호)", "Student Counseling Center room (the center is in Room 345, International Dormitory)", {
    phone: ["02-2173-3572"],
    extraSrc: { does: "counseling", phone: "phone" },
  }),
];
// ── 12/4 대학원 · 교수회관 · 인문과학관 현장 전수조사(team1204)로 넣은 공간(대조표 docs/facility-sign-1202-check.md 11장) ──
// 호실 · 이름은 전수조사(오타는 개발팀이 정리). 하는 일은 이름으로 뻔한 곳은 공간 용도(아래 KIND_1204), 그 밖은 공식 페이지(extraSrc.does)에서
// 찾은 것만, 못 찾으면 "안내 없음". 영어 이름은 자료의 영어(BRICS Conference Hall)와 공식 페이지 영어 표기만, 없으면 null.
// 강의실은 층마다 한 줄(호실은 하는 일에), 같은 층 세미나실 · 학생자치기구 · 연구실이 여럿이면 묶음 줄(children).
const ADDED_1204 = "2026-12-04";
const space1204 = (ko, room, doesKo, doesEn, extra = {}) =>
  o(ko, extra.en ?? null, extra.floor ?? null, room ? `${room}호` : null, doesKo, doesEn, extra.src ?? "team1204", {
    ...OFFICE,
    ...extra,
    checkedAt: ADDED_1204,
  });
const KIND_1204 = {
  lecture: ["수업 진행", "Classes"],
  seminar: ["학과 회의 · 세미나 · 학술 연구 모임", "Department meetings, seminars and academic study groups"],
  research: ["대학원생 연구 공간", "Research space for graduate students"],
  reading: ["대학원생 자습 공간", "Self-study space for graduate students"],
  council: ["학생자치기구 사무실", "Student self-governance office"],
  dean: ["대학원장 집무실", "Graduate school dean's office"],
  deptOffice: ["학과 사무실", "Department office"],
  none: ["안내 없음", "No details available"],
};
// 강의실 한 줄: rooms는 화면에 보여 줄 호실 글("301~309"). 12/4 종헌 결정: 목록에서 바로 보이게 이름에 호실("강의실(301~309호)", 영어 "Classrooms (301-309)")
const roomsEn = (rooms) => rooms.replace(/~/g, "-").replace(/ · /g, ", ");
const lectures1204 = (floor, rooms) => space1204(`강의실(${rooms}호)`, null, ...KIND_1204.lecture, { floor, en: `Classrooms (${roomsEn(rooms)})` });
const seminar1204 = (ko, room) => space1204(ko, room, ...KIND_1204.seminar);
// 묶음 줄: [이름, 영어 묶음 설명], 하위 목록은 호실 오름차순(호실 없는 줄은 맨 뒤)
const group1204 = (ko, floor, [doesKo, doesEn], items, en = null) =>
  space1204(ko, null, `${doesKo} ${items.length}곳`, `${items.length} ${doesEn}`, { floor, en, children: items.sort(byRoom) });
const GRAD_1204 = [
  // 1층
  space1204("대학원교학처 사무1팀(일반대학원 · 국제지역대학원)", "102", "일반대학원 수업 · 학적 · 외국어시험 · 등록 · 장학 · 입시 · 논문 · 종합시험 업무", "General Graduate School classes, records, foreign language exams, registration, scholarships, admissions, theses and comprehensive exams", {
    phone: ["02-2173-2384~7"],
    extraSrc: { does: "gradWay", phone: "gradWay" },
  }),
  space1204("종합 · 외국어시험 채점실", "103", ...KIND_1204.none),
  space1204("대학원 교강사실", "104", ...KIND_1204.none),
  space1204("대학원교학처 사무2팀(KFL대학원)", "106-1", "KFL대학원 행정 사무실", "KFL Graduate School office", {
    phone: ["02-2173-3982~3"],
    extraSrc: { does: "gskflSite", phone: "gskflSite" },
  }),
  space1204("모의수업 촬영실 · 교직 상담실", "110", "모의수업 촬영 · 교직 상담 공간", "Mock-class recording and teaching-career counseling room"),
  space1204(
    "대학원교학처 사무2팀(글로벌공공리더십 · TESOL · 글로벌미디어커뮤니케이션 · 교육대학원)",
    "111",
    "글로벌공공리더십 · TESOL · 글로벌미디어커뮤니케이션 · 교육대학원 행정 사무실",
    "Office for the Graduate Schools of Global Public Leadership, TESOL, Global Media Communication and Education",
    { extraSrc: { room: "gspsSite" } } // 네 대학원은 현장 자료(12/4 종헌 결정). 공식 확인은 글로벌공공리더십대학원 111호뿐(대조표 11장)
  ),
  // 2층
  space1204("대학원장실", "201", ...KIND_1204.dean),
  space1204("TESOL대학원장실", "202", ...KIND_1204.dean),
  space1204("교육대학원장실", "203", ...KIND_1204.dean),
  space1204("글로벌공공리더십대학원장실", "204", ...KIND_1204.dean),
  space1204("KFL대학원장실", "205", ...KIND_1204.dean),
  space1204("대학원 교학처장실", "206", "대학원교학처장 집무실", "Office of the Dean of Graduate Academic Affairs"),
  lectures1204("2F", "207~209"),
  // 자료는 "1/2층 · 호실 없음", 정보처 강의실 현황(oisRooms)은 "BRICs 화상강의실 대학원 226호(행사시설 겸용)" → 12/4 종헌 결정: 226호(2층)
  space1204("BRICS · SW 화상강의실", "226", "화상(원격) 강의 · 행사시설 겸용", "Video (remote) lectures, also used for events", { extraSrc: { room: "oisRooms", does: "oisRooms" } }),
  group1204("2층 학생자치기구 사무실", "2F", ["학생자치기구 사무실", "student self-governance offices"], [
    space1204("교육대학원 총학생회", null, ...KIND_1204.council, { floor: "2F" }),
    space1204("경영대학원 총학생회", "221", ...KIND_1204.council),
    space1204("정치언론대학원 총학생회", "222", ...KIND_1204.council),
    space1204("KFL대학원 원우회실", "223", ...KIND_1204.council),
  ]),
  group1204("2층 세미나실", "2F", ["세미나실", "seminar rooms"], [
    space1204("일반대학원 국제경영학과(경영정보) 세미나실", "224", ...KIND_1204.seminar, { extraSrc: { name: "gradDepts" } }),
    seminar1204("특수대학원 세미나실(경영 주간)", "225"),
    seminar1204("TESOL대학원 세미나실", "228"),
    seminar1204("국제경영학과 세미나실", "229"),
    seminar1204("특수대학원 세미나실(경영)", "231"),
    seminar1204("글로벌미디어커뮤니케이션대학원 세미나실", "232"),
    seminar1204("임용고사 세미나실", "233"),
  ]),
  // 일반대학원 학과 소개(gradDepts): "KFLT(외국어로서의한국어번역전공) 대학원 230호"
  space1204("KFLT(외국어로서의한국어번역전공) 사무실", "230", ...KIND_1204.deptOffice, { phone: ["02-2173-3391"], extraSrc: { phone: "gradDepts", name: "gradDepts" } }),
  // 3층
  lectures1204("3F", "301~309"),
  group1204("3층 세미나실", "3F", ["세미나실", "seminar rooms"], [
    seminar1204("일반대학원 공용 세미나실", "310"),
    seminar1204("사학과 세미나실", "311"),
    seminar1204("언어인지과학과 세미나실", "312"),
    seminar1204("TESOL학과 세미나실", "321"),
    seminar1204("행정학과 세미나실", "323"),
  ]),
  group1204("3층 연구실", "3F", ["연구실", "research rooms"], ["313", "314", "315", "322"].map((room) => space1204("연구실", room, ...KIND_1204.research))),
  space1204("대학원 열람실", "316", ...KIND_1204.reading),
  space1204("대학원 총학생회", "317", ...KIND_1204.council),
  // 자료에 용도 표기 없음. 일반대학원 학과 소개(gradDepts)에 "글로벌문화콘텐츠학과 대학원 318호 02-2173-2936"(학과 위치)
  space1204("글로벌문화콘텐츠학과", "318", ...KIND_1204.deptOffice, { phone: ["02-2173-2936"], extraSrc: { does: "gradDepts", phone: "gradDepts" } }),
  space1204("철학과 사무실", "319", ...KIND_1204.deptOffice, { phone: ["02-2173-2935"], extraSrc: { phone: "gradDepts" } }),
  space1204("정보·기록학과 사무실", "320", ...KIND_1204.deptOffice, { extraSrc: { name: "gradDepts" } }),
  // 4층
  lectures1204("4F", "401~409"),
  space1204("글로벌미디어커뮤니케이션대학원장실", "410", ...KIND_1204.dean),
  // 정보처 강의실 현황(oisRooms): 특수강의실 "BRICs 국제포럼장 대학원 411호(행사시설 겸용)"
  space1204("BRICS 국제포럼장", "411", "특수강의실(행사시설 겸용)", "Special lecture hall (also used for events)", { en: "BRICS Conference Hall", extraSrc: { does: "oisRooms" } }),
  group1204("4층 학과 세미나실", "4F", ["학과 세미나실", "department seminar rooms"], [
    ["경영학과", "420"], ["불어불문학과", "421"], ["국제관계학과", "422"], ["일어일문학과", "423"], ["국어국문학과", "424"], ["법학과", "425"], ["영어학과", "427"],
    ["경제학과", "428"], ["정치외교학과", "429"], ["미디어커뮤니케이션학과", "430"], ["중어중문학과", "431"], ["국제통상학과", "432"], ["스페인어문학과", "433"],
  ].map(([dept, room]) => seminar1204(`${dept} 세미나실`, room))),
  // 5층. 520호 현장 메모 "이어이문학과"는 일반대학원 학과 소개(gradDepts)의 정식 학과명과 같아 그대로 씀(이름 근거 extraSrc.name)
  lectures1204("5F", "501~508"),
  group1204("5층 학과 세미나실", "5F", ["학과 세미나실", "department seminar rooms"], [
    space1204("이어이문학과 세미나실", "520", ...KIND_1204.seminar, { extraSrc: { name: "gradDepts" } }),
    ...[["독어독문학과", "521"], ["노어노문학과", "522"], ["철학과", "523"], ["비교문학과", "525"], ["한중문화학과", "526"]].map(([dept, room]) => seminar1204(`${dept} 세미나실`, room)),
    // 12/4 종헌 결정: 학과 이름은 공식 표기(일반대학원 학과 소개). 현장 표기는 대조표에만
    ...[["인도-아세안어문번역학과", "524"], ["KFLT(외국어로서의한국어번역전공)", "529"]].map(([dept, room]) => space1204(`${dept} 세미나실`, room, ...KIND_1204.seminar, { extraSrc: { name: "gradDepts" } })),
  ]),
  space1204("일반대학원 국제경영학과(경영정보) Lab실", "527", "실습 공간(LAB)", "Lab", { extraSrc: { name: "gradDepts" } }),
  // 6층
  space1204("연구실", "601", ...KIND_1204.research),
  group1204("6층 학과 세미나실", "6F", ["학과 세미나실", "department seminar rooms"], [
    seminar1204("글로벌스포츠학과 세미나실", "602-2"),
    seminar1204("영어번역학과 세미나실", "602-4"),
    // 공식 표기(현장: 중동언어문화학과 · 영문학과 · 터키 · 중앙아시아 · 몽골학과 · 동유럽어문학과)
    ...[["중동언어·문화학과", "602-1"], ["영미문학·문화학과", "602-3"], ["튀르키예·중앙아시아·몽골학과", "603-1"], ["동유럽언어·문화학과", "603-2"]].map(([dept, room]) =>
      space1204(`${dept} 세미나실`, room, ...KIND_1204.seminar, { extraSrc: { name: "gradDepts" } })
    ),
  ]),
  space1204("글로벌문화콘텐츠학과 실습실", "604-1", "학과 실습 공간", "Department practice room"),
  lectures1204("6F", "605 · 606"),
  space1204("교육대학원 열람실", "607", ...KIND_1204.reading),
];
const CLUB_1204 = [
  // HUFS Life Academy: 학교 공식 페이지에서 소개를 찾지 못함(언론 기사만) → 안내 없음
  space1204("강연실(HUFS Life Academy)", "203", ...KIND_1204.none),
  // 정보처 강의실 현황(oisRooms): "세미나실(회의실) … 교수회관 2실"
  space1204("세미나실", null, "세미나 · 회의 공간", "Seminar and meeting room", { floor: "2F", extraSrc: { does: "oisRooms" } }),
  space1204("터키문화원(유누스엠레 인스티튜트)", "208", "터키어 강의 · 터키어 공인인증시험(TYS) · 문화행사 · 학술행사", "Turkish courses, Turkish proficiency test (TYS), cultural and academic events", {
    en: "Yunus Emre Institute",
    phone: ["02-2173-2648"],
    extraSrc: { does: "yeeSite", phone: "yeeSite", name: "yeeSite" },
  }),
  space1204("교수연구실", null, "교수 연구실(3~6층)", "Faculty offices (3rd-6th floors)", { floor: "3F" }),
];
const HUMANITIES_1204 = [
  lectures1204("2F", "202~208 · 210 · 211"),
  space1204("교강사 휴게실", "209", "교강사 휴게 공간", "Instructors' lounge"),
  // 309호는 없음(전수조사)
  lectures1204("3F", "301~308 · 310"),
  lectures1204("4F", "401~409"),
  lectures1204("5F", "501~509"),
];
// 교수학습개발원(12/4 추가 전수조사). 지하 호실은 현장 "001"을 사회과학관 지하처럼 "B001호"로 적습니다(층 계산 B1).
// 공실(008 · 103 · 106 · 107)은 넣지 않음. 태권도부(004)는 기존 동아리방 줄(clubRooms)의 호실만 고침(CLUB_ROOM_1204).
// 과방 이름은 공식 학과명(길라잡이 80p 학과 사무실 표 = DEPTS, 12/4 종헌 결정). 현장 표기는 대조표 11장
const tlcName = { extraSrc: { name: "lifeguide2026" } };
const TLC_1204 = [
  // 지하 1층
  space1204("무용실", null, "무용 연습 공간", "Dance practice room", { floor: "B1" }),
  // 전화안내(phone) "체육실 3070"
  space1204("체육실", "B001", "체육 활동 공간", "Physical education room", { phone: ["02-2173-3070"], extraSrc: { phone: "phone" } }),
  group1204("단과대학 · 학과 공간", "B1", ["학생회실 · 과방 등", "student council, department and other rooms"], [
    space1204("한국어교육과 과방", "B002", ...KIND.kwa),
    space1204("영어교육과 과방", "B003", ...KIND.kwa),
    space1204("외국어교육학부(중국어교육전공) 과방", "B005", ...KIND.kwa, tlcName),
    space1204("외국어교육학부(프랑스어교육전공) 과방", "B005-1", ...KIND.kwa, tlcName),
    space1204("외국어교육학부(독일어교육전공) 과방", "B006", ...KIND.kwa, tlcName),
    space1204("사범대학 학생회실", "B011", ...KIND.council),
    space1204("외국어교육학부 과방", "B012", ...KIND.kwa, tlcName),
  ], "College and department rooms"),
  group1204("학생자치기구 · 단체", "B1", ["학생자치기구 · 단체 공간", "student body and group rooms"], [
    space1204("외국인학생회실", "B009", ...KIND_1204.council),
    // 이름은 전화안내(phone)의 "외대교육방송국", FBS는 장학 페이지의 학생언론 표기
    space1204("외대교육방송국(FBS)", "B010", "교내 교육방송국(학생 언론)", "Campus educational broadcasting station (student media)", {
      phone: ["02-2173-2489"],
      extraSrc: { name: "phone", phone: "phone" },
    }),
  ], "Student bodies and groups"),
  space1204("샤워장(여)", "B013-1", "샤워 시설", "Shower room (women)"),
  space1204("샤워장(남)", "B013-2", "샤워 시설", "Shower room (men)"),
  // 1층
  space1204("멀티미디어 제작실습실", "104", "멀티미디어 제작 실습(미디어커뮤니케이션학과 · 교육대학원 · 사범대학)", "Multimedia production lab (Media & Communication, Graduate School of Education, College of Education)", {
    details: L(["좌석 20석"], ["20 seats"]),
    extraSrc: { does: "oisStudy", details: "oisStudy" },
  }),
  space1204("멀티미디어 강의실", "105", ...KIND_1204.lecture),
  space1204("PC실습실", "108", "PC 실습 공간", "PC lab"),
  // 2층
  lectures1204("2F", "201~205 · 207~210"),
  space1204("교직부 교직상담실", "206", "교직 과정 상담 공간", "Teacher-training counseling room"),
  // 3층: 송출실 · 스튜디오는 교육방송국 · 미디어커뮤니케이션학부 공식 페이지에서 이 호실 설명을 찾지 못함
  lectures1204("3F", "301~311"),
  space1204("송출실", "312", ...KIND_1204.none),
  space1204("스튜디오", "313", ...KIND_1204.none),
  // 4층
  lectures1204("4F", "401~405 · 407~409"),
  space1204("매체실험실", "406", ...KIND_1204.none),
  // 5층
  space1204("사범대학 외국인 교수실", "501", "사범대학 외국인 교수 연구 공간", "Office for foreign faculty of the College of Education"),
  space1204("교육혁신원 원장실", "501-1", "교육혁신원장 집무실", "Office of the Director of the Institute for Educational Innovation"),
  lectures1204("5F", "502~509"),
  // 6층. 방송제작실습실: 미디어커뮤니케이션학부 관련시설(commuFacilities) "교수학습개발원 6층 … 02-2173-3241"
  lectures1204("6F", "601 · 602 · 604 · 605 · 608 · 609 · 614"),
  space1204("미디어커뮤니케이션학부 방송제작실습실", "612", "영상 콘텐츠 제작 실습(편집실 · 스튜디오 · 부조정실, 촬영 장비 대여)", "Video production lab (editing room, studio, control room; camera equipment rental)", {
    phone: ["02-2173-3241"],
    extraSrc: { does: "commuFacilities", phone: "commuFacilities" },
  }),
];
// 사회과학관 강의실(12/4 추가 전수조사). 기존 줄(복사실 · 학과 사무실 · 동아리방)은 그대로
const SOCIAL_1204 = [lectures1204("2F", "201~207"), lectures1204("3F", "301~308"), lectures1204("4F", "401~409"), lectures1204("5F", "501~509")];
// 도서관 6층 공공인재개발원 연구실(고시반) 한 줄. 전화 · 운영시간은 넣지 않습니다(11/30 규칙).
const lab = (ko, room, doesKo, doesEn, en = null) => o(ko, en, null, room, doesKo, doesEn, "lifeguide2026", { ...OFFICE, checkedAt: ADDED_1130 });
// 서울도서관 자료실(일반자료실 · 학술연구자료실 · 스마트플라자) 이용시간(lifeguide2026 26쪽)
// 12/1: 일요일이 빠져 있어 더함. 근거 libHoursFall2026 "자료실 · 스마트플라자(PC존, 노트북존) · 휴플레이스 | 9:00 - 21:00 | 9:00 - 17:00 | 휴실"(평일 · 토요일 · 일요일 열)
//   + "공휴일은 휴관입니다."(옮긴 표는 docs/booth-facilities-check.md 1장). 방학 중 시간은 기존 lifeguide2026 그대로.
const LIB_HOURS = L(
  "학기 중 평일 09:00~21:00 · 방학 중 평일 09:00~17:00 · 토요일 09:00~17:00 · 일요일 · 공휴일 휴관",
  "Semester weekdays 09:00-21:00 · Vacation weekdays 09:00-17:00 · Saturdays 09:00-17:00 · Closed on Sundays and holidays"
);
// 서울도서관 로비(라운지층 카페라운지 · 스터디라운지) 운영시간(libHoursFall2026 "2026년 2학기 도서관 운영시간 안내" 이미지의 로비 줄, 9/1~12/21, 11/30 확인)
// 12/1: 공휴일 휴관이 빠져 있어 더함. 근거 libHoursFall2026 "※ 공휴일은 휴관입니다.(자유열람실 정상운영)" + libExamNotice2026 로비 줄 "휴실, 일요일 09:00~17:00"(공휴일 열)
const LOBBY_HOURS = L("평일 09:00~21:00 · 토요일 · 일요일 09:00~17:00 · 공휴일 휴관", "Weekdays 09:00-21:00 · Saturdays and Sundays 09:00-17:00 · Closed on holidays");
// 맨 위 "서울캠퍼스 도서관 안내" 운영시간(12/1, #174): 자료실 시간(LIB_HOURS)만 적으면 도서관 전체가 일요일에 닫는 것처럼 보여,
// "자료실 기준"임을 밝히고 일요일에 여는 곳을 함께 적음. 근거 libHoursFall2026 로비 줄 "9:00 - 21:00 | 9:00 - 17:00 | 9:00 - 17:00"(일요일 열 09:00~17:00)
//   · 자유열람실 줄(일요일 열 "24시간 운영" · "6:00 - 23:00") · "※ 공휴일은 휴관입니다.(자유열람실 정상운영)". 옮긴 표는 docs/booth-facilities-check.md 1장.
const LIB_GUIDE_HOURS = L(
  `자료실 기준: ${LIB_HOURS.ko} (로비 일요일 09:00~17:00 · 자유열람실은 일요일 · 공휴일도 운영)`,
  `Collection rooms: ${LIB_HOURS.en} (Lobby: Sundays 09:00-17:00 · Reading rooms also open on Sundays and holidays)`
);

export const BUILDING_INFO = {
  main: {
    ...empty,
    name: "본관",
    nameEn: "Main Hall",
    use: {
      ko: "1층 안내실(101호) · 재무회계팀, 교육혁신원(303호), 정보지원팀(443호), 정보전략팀 · 정보시스템팀(446호), 7층 FLEX센터와 단과대학 학장실, 여러 학과(부) 사무실 · 강의실이 있어요.",
      en: "Home to the 1st-floor information desk (Room 101), the Finance and Accounting Team, the Institute for Educational Innovation (Room 303), the IT Support Team (Room 443), the Information Strategy Team and Information Systems Team (Room 446), the FLEX Center on the 7th floor, college deans' offices, and many department offices and classrooms.",
    },
    offices: [
      // 12/2: 호실 101호는 본관 층별 안내판(team1202main)
      o("안내실", "Information desk", "1F", "101호", "건물 안내", "Building information", "health", {
        ...OFFICE,
        phone: ["02-2173-2618"],
        extraSrc: { room: "team1202main", phone: "phone" },
        checkedAt: ADDED_1202,
      }),
      o("4층 안내실", "4th-floor information desk", "4F", null, "층 안내", "Floor information", "phone", { ...OFFICE, phone: ["02-2173-2633"], checkedAt: ADDED_1202 }),
      o("교육혁신원", "Institute for Educational Innovation", null, "303호", "교육과정 개선 · 원격교육 지원", "Curriculum improvement and remote-learning support", "iei", {
        ...OFFICE,
        phone: ["02-2173-2249"],
        details: L(
          [
            "IR센터: 대학 성과관리, 교육성과 분석 · 환류",
            "전공설계지원센터: 전공 탐색 지원 · 설계 상담",
            "교수학습개발센터: 교수법 · 학습법 연구, 컨설팅",
            "혁신지원팀: 교육정책 기획, 대학혁신지원사업 운영",
            "교육지원팀: 원격수업 개설 · 운영, 강의 촬영 지원",
          ],
          [
            "IR Center: performance management, analysis and feedback on educational outcomes",
            "Major Design Support Center: major exploration support and planning advice",
            "Teaching and learning center: research and consulting on teaching and learning methods",
            "Innovation Support Team: education policy planning, university innovation projects",
            "Education Support Team: online course setup and operation, lecture filming support",
          ]
        ),
        extraSrc: { details: "lifeguide2026", phone: "iei" },
        checkedAt: ADDED,
      }),
      // 정보처 세 팀(정보지원팀 · 정보전략팀 · 정보시스템팀): 정보처 사이트(ois)의 서울캠퍼스 줄만 옮김(11/30 종헌). 전화는 팀 "업무총괄" 줄의 대표 번호 하나만, 업무별 내선은 넣지 않음.
      // 11/30 종헌 확인: 정보처 사이트 · S/W 이용안내(11338) · 시설대관(11321)은 본관 443호. 2026 신입생 대학생활안내의 301호는 옛 정보로 판단(PM 결정)
      // 원문: "정보지원팀 서울캠퍼스 본관 443호" · "업무총괄/…/행사접수등록/…" · "CCTV, CATV, 멀티미디어강의실 관리, 기타행사시설 관리"
      //   · "행사시설관리 및 행사지원, 강의실관리 및 지원, 행사 접수 상담 및 등록, 장비대출실 운영"
      // 주요 기능 다섯째 줄(전산기기)은 기존 lifeguide2026 줄 가운데 정보처 원문(서울 줄)과 겹치지 않는 것만 남김. "디지털 기자재 대여" · "시설 사용신청"은 원문과 겹쳐 뺌
      o("정보지원팀", "IT Support Team", null, "443호", "강의실 기자재 · 행사시설 관리, 장비대출실 운영", "Classroom equipment and event facility management, equipment loan room", "ois", {
        ...OFFICE,
        phone: ["02-2173-2241"],
        details: L(
          ["강의실 · 멀티미디어강의실 관리", "행사시설 관리 · 행사 지원 · 행사 접수 상담", "장비대출실 운영", "CCTV · CATV 관리", "전산기기(컴퓨터 · 프린터 등) 관리"],
          ["Classroom and multimedia classroom management", "Event facility management, event support and booking advice", "Equipment loan room", "CCTV and CATV management", "Management of computers, printers and other IT equipment"]
        ),
        extraSrc: { details: ["ois", "lifeguide2026"] },
        checkedAt: ADDED_1130,
      }),
      // 원문: "정보전략팀 서울캠퍼스 본관 446호" · "정보 전략 및 기획, 개인정보보호, 서버관리, 서비스 운영 관리" · "정보보호,정보 인프라(서버,장비)/서비스 운영관리"
      //   · "홈페이지 제작 / 유지보수" · "전화번호안내, 연결, 교환"
      o("정보전략팀", "Information Strategy Team", null, "446호", "정보 전략 · 정보보호 · 서버 운영, 홈페이지 제작", "IT strategy, information security, server operations and website development", "ois", {
        ...OFFICE,
        phone: ["02-2173-2221"],
        details: L(
          ["정보 전략 · 기획, 서버 · 정보 인프라 운영", "정보보호 · 개인정보보호", "홈페이지 제작 · 유지보수", "전화번호 안내 · 교환", "무선인터넷 · 오피스365"],
          ["IT strategy and planning, server and IT infrastructure operations", "Information security and personal data protection", "Website development and maintenance", "Telephone directory and switchboard", "Wireless internet and Office 365"]
        ),
        // 다섯째 줄은 길라잡이 "정보처 > 팀별 주요업무": "정보전략팀: 무선인터넷, 오피스365, 홈페이지, 국제전화서비스"(정보처 사이트와 어긋나지 않음)
        extraSrc: { details: ["ois", "lifeguide2026"] },
        checkedAt: ADDED_1130,
      }),
      // 하는 일은 정보처 사이트 "업무별 연락처" 목록을 요약한 문장(11/25 종헌 확인), 주요 기능은 그 목록을 5줄로 묶은 것
      // 11/30: 원문의 "인사" · "입시, 회계" · "입시, 급여, 병무" · "메일, 통합메시징, 솔루션"을 더하면서 최대 5줄 규칙에 맞게 기존 줄을 합침(종헌 결정).
      // 첫째 줄은 길라잡이 "정보처 > 팀별 주요업무": "정보시스템팀: e-Class, 종합정보시스템, 전자출결, 모바일앱, HUFS메일, 수강신청, …"(정보처 사이트와 어긋나지 않음)
      o("정보시스템팀", "Information Systems Team", null, "446호", "학사·행정 정보시스템 운영", "Runs academic and administrative information systems", "ois", {
        ...OFFICE,
        phone: ["02-2173-2228"],
        details: L(
          ["수강신청 · HUFS메일 · 종합정보시스템", "수업 · 졸업 · 성적 · 계절학기 · 강의평가", "학적 · 등록 · 전공 · 교직 · 증명", "FLEX · 전자결재 · e-Class · 모바일 · 전자출결", "인사 · 입시 · 회계 · 급여 · 메일 · 통합메시징"],
          [
            "Course registration, HUFS Mail and the integrated information system",
            "Classes, graduation, grades, seasonal sessions and course evaluations",
            "Academic records, enrollment, majors, teacher training and certificates",
            "FLEX, e-approval, e-Class, mobile and e-attendance",
            "HR, admissions, accounting, payroll, mail and unified messaging",
          ]
        ),
        extraSrc: { details: ["ois", "lifeguide2026"] },
        checkedAt: ADDED_1130,
      }),
      // 시설대관 페이지 "장비대출실에서는 행사, 수업관련 아래 품목을 대여할 수 있습니다 … 서 울 : 본관 443호"
      o("장비대출실", "Equipment loan room", null, "443호", "행사 · 수업용 장비 대여(프리젠터 · 마이크 · 포터블 앰프 · 케이블 등)", "Equipment loans for events and classes (presenters, microphones, portable amps, cables)", "rental", {
        ...OFFICE,
        phone: ["02-2173-2247"],
        extraSrc: { phone: "phone" },
        checkedAt: ADDED_1130,
      }),
      // 길라잡이 75쪽(PDF 39쪽) FLEX센터 시험소개 셋째 칸 "iBT-영어, 중국어 시험 … 시험장소 : 서울캠퍼스 본관 116호"(11/30 종헌이 쪽 이미지로 확인)
      o("iBT FLEX(영어·중국어) 시험장", "iBT FLEX (English, Chinese) test room", null, "116호", "iBT-영어, 중국어 시험 시험장소(본교 재적생 대상)", "Test room for the iBT English and Chinese tests (for registered HUFS students)", "lifeguide2026", {
        ...OFFICE,
        checkedAt: ADDED_1130,
      }),
      ...MAIN_1202,
      ...deptOffices("main"),
    ],
    checkedAt: ADDED_1202,
  },
  humanities: {
    ...empty,
    name: "인문과학관",
    mapName: "인문\n과학관",
    nameEn: "Humanities Hall",
    use: {
      ko: "건물번호 1. 1층에 학생 식당 · 우편취급국 · 문구점 · 복사실, 2층에 대강당 · 복사실, 2~5층에 강의실이 있어요.",
      en: "Building No. 1. The 1st floor has the student cafeteria, post office, stationery store and copy room; the main auditorium and another copy room are on the 2nd floor, and classrooms on the 2nd-5th floors.",
    },
    // 건물 소개 글(use)의 근거: 건물번호는 학교시설 페이지 표의 "1 인문과학관"
    useSrc: ["koreanFacilities"],
    offices: [
      o("학생 식당", "Student cafeteria", "1F", null, "한식 · 양식 · 면 · 분식", "Korean, Western, noodles and snacks", "welfare", {
        ...AMENITY,
        phone: ["02-2173-2211"],
        hours: L(
          "아침 08:00~10:00 · 점심 11:00~14:30 · 저녁 16:40~18:40 · 면(점심) 11:00~14:00 · 스낵 08:20~18:30",
          "Breakfast 08:00-10:00 · Lunch 11:00-14:30 · Dinner 16:40-18:40 · Noodles (lunch) 11:00-14:00 · Snacks 08:20-18:30"
        ),
        // 셋째 줄(12/2): 학식 가격은 개발팀 현장 확인(team1202hum)
        details: L(
          ["학생 대상 한식 · 중식 · 양식 · 분식 · 스낵 판매", "스낵 메뉴: 라면 · 토스트 등", "학식 3,000원 · 4,000원(2026-2학기)"],
          ["Korean, Chinese, Western, light meals and snacks for students", "Snack menu: ramen, toast and more", "Student meals: 3,000 won and 4,000 won (Fall 2026)"]
        ),
        extraSrc: { phone: "welfare", hours: "lifeguide2026", details: ["lifeguide2026", "team1202hum"] },
        checkedAt: ADDED_1202,
      }),
      o("매점", "Snack shop", "1F", null, "간식 · 음료 판매", "Snacks and drinks", "welfare", {
        ...AMENITY,
        phone: ["02-2173-2210"],
        details: L(["음료 · 과자류 · 간이식품 · 생필품 판매"], ["Drinks, snacks, light food and daily necessities"]),
        extraSrc: { phone: "welfare", details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      o("우편취급국", "Post office", "1F", null, "우편 · 택배", "Mail and parcels", "welfare", {
        ...AMENITY,
        phone: ["02-960-1311", "02-2173-2661"],
        details: L(["우편 업무 · 각종 금융서비스"], ["Postal services and financial services"]),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("문구점", "Stationery store", "1F", null, "문구류 · 컴퓨터용품 · 잡화", "Stationery, computer supplies and goods", "welfare", {
        ...AMENITY,
        phone: ["02-2173-2733"],
        details: L(["문구류 · 팬시류 판매"], ["Stationery and fancy goods"]),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("복사실", "Copy room", "1F", null, "인쇄 · 복사 · 제본", "Printing, copying and binding", "welfare", AMENITY),
      // 12/4: 호실 201호는 현장 전수조사(team1204)
      o("복사실", "Copy room", "2F", "201호", "인쇄 · 복사 · 제본", "Printing, copying and binding", "welfare", {
        ...AMENITY,
        details: L(["복사 · 제본(책 · 롤스프링) · 출력(인터넷 검색)"], ["Copying, binding (book, spiral) and printing (internet search)"]),
        extraSrc: { details: "lifeguide2026", room: "team1204" },
        checkedAt: ADDED_1204,
      }),
      o("주차권 발급(동원안전시스템)", "Parking passes (Dongwon Safety System)", null, "104호", "주차권 신규 발급", "New parking passes", "parking", OFFICE),
      // 12/2 추가(개발팀 현장 확인 team1202hum). 2.5층은 층 칸에 넣을 수 없는 값이라 하는 일에 적음
      o("교수학습개발원 연결 통로", null, null, null, "인문관과 교수학습개발원 사이 통로(2.5층)", "Passage between the Humanities Building and the Center for Teaching and Learning (floor 2.5)", "team1202hum", {
        ...OFFICE,
        checkedAt: ADDED_1202,
      }),
      // 12/2 추가: 하는 일 · 전화는 교육혁신원 공지(bbNotice, 게시판 주소라 자동으로 열지 않음 — 개발팀이 옮김).
      // 위치와 대여 신청서 접수 부서는 개발팀 현장 확인(team1202hum, 2025.9 자료 — 공지의 옛 신청 장소보다 우선)
      o("Boo's Booth(BB)", "Boo's Booth (BB)", "1F", null, "방음 부스(콘텐츠 제작 소프트웨어 · 촬영 장비)", "Soundproof booth (content-creation software and filming equipment)", "bbNotice", {
        ...OFFICE,
        phone: ["02-2173-2617"],
        details: L(
          ["콘텐츠 제작 소프트웨어: Adobe · Studio One 5", "촬영 장비 이용", "위치: 1층 우편취급국 맞은편", "대여 신청서 접수: 교육지원팀(본관 303호)"],
          ["Content-creation software: Adobe, Studio One 5", "Filming equipment", "Location: 1st floor, across from the post office", "Rental applications: Education Support Team (Room 303, Main Building)"]
        ),
        extraSrc: { phone: "bbNotice", details: ["bbNotice", "team1202hum"], floor: "team1202hum" },
        checkedAt: ADDED_1202,
      }),
      // 주요시설 및 설비 > 강당 "인문과학관 2층에 위치한 대강당에는 무대 앞과 뒤쪽에 장애인 전용좌석을 확보"(11/30 나무위키 → 공식 페이지)
      o("대강당", "Auditorium", "2F", null, "강당(무대 앞 · 뒤쪽에 장애인 전용좌석)", "Auditorium (accessible seating at the front and back of the hall)", "access", {
        ...OFFICE,
        // 12/2 정보 채우기: 좌석 수 · 접수 방법은 정보처 행사용시설(oisVenues)
        details: L(["460석 · 학생 전용 인터넷 접수(행사일 90일 전부터)"], ["460 seats · student-only online booking (from 90 days before the event)"]),
        extraSrc: { details: "oisVenues" },
        checkedAt: ADDED_1202,
      }),
      ...HUMANITIES_1204,
    ],
    checkedAt: ADDED_1204,
  },
  tlc: {
    ...empty,
    name: "교수학습개발원",
    mapName: "교수학습\n개발원",
    nameEn: "Teaching Center",
    use: {
      ko: "지하 1층에 체육실 · 무용실 · 과방 · 학생회실 · 교육방송국 · 동아리방, 1층에 멀티미디어 제작실습실 · PC실습실, 2~6층에 강의실, 6층에 방송제작실습실이 있어요.",
      en: "B1 has the PE room, dance room, department and student council rooms, the broadcasting station and a club room; the 1st floor has the multimedia production lab and a PC lab; classrooms are on the 2nd-6th floors and the video production lab on the 6th floor.",
    },
    // 정보지원팀은 11/30에 본관(main) 443호로 옮겼습니다(정보처 사이트 기준, 301호는 옛 정보).
    offices: [...clubRooms("tlc"), ...TLC_1204],
    checkedAt: ADDED_1204,
  },
  social: {
    ...empty,
    name: "사회과학관",
    nameEn: "Social Sciences Hall",
    use: {
      ko: "1층에 복사실과 학과(부) 사무실, 2~5층에 강의실, 지하 1층에 동아리방이 있어요.",
      en: "The 1st floor has a copy room and department offices; classrooms are on the 2nd-5th floors and club rooms on B1.",
    },
    offices: [
      o("복사실", "Copy room", "1F", null, "인쇄 · 복사 · 제본", "Printing, copying and binding", "welfare", {
        ...AMENITY,
        phone: ["02-2173-3262"],
        details: L(["복사 · 제본(책 · 롤스프링) · 출력(인터넷 검색)"], ["Copying, binding (book, spiral) and printing (internet search)"]),
        extraSrc: { phone: "welfare", details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      ...deptOffices("social"),
      ...clubRooms("social"),
      ...SOCIAL_1204,
    ],
    checkedAt: ADDED_1204,
  },
  // 공식 페이지는 이 건물을 "국제학사(기숙사 및 학생회관)"로 부릅니다(장애학생지원 > 주요시설 및 설비). 이름은 11/19 이종헌 결정.
  // 이름을 바꾸면 "실제와 달라요" 구글 폼 1번 드롭다운 항목도 같은 이름으로 고쳐야 미리 채우기가 됩니다.
  union: {
    ...empty,
    name: "국제학사 및 학생회관",
    nameEn: "GlobeeDorm & Student Union",
    use: {
      ko: "1층에 원스톱서비스센터(증명서) · 학생지원팀 · 장학팀 · 진로취업지원센터가 있고, 2~4층에 학생회실 · 과방 · 학생자치기구 · 동아리방, 지하 1층에 동아리방이 있어요.",
      en: "The 1st floor has the One-Stop Service Center (certificates), Student Affairs, Scholarships and the Career Development Center; student council rooms, department rooms, student bodies and club rooms are on the 2nd-4th floors and B1.",
    },
    offices: [
      // 12/2: 114호 → 118호(종헌 1층 안내판 재확인 team1202, 원스톱 사이트 onestop과 같음). 영어는 안내판 "ONE-STOP Service Center"의 대소문자만 맞춤
      o("원스톱서비스센터", "One-Stop Service Center", "1F", "118호", "증명서 발급", "Certificates", "cert", {
        ...OFFICE,
        phone: ["02-2173-2152~4"],
        details: L(
          ["학부 · 대학원 증명서 발급", "국제학생증 발급", "학적부 기재사항 정정 신청 처리", "습득물 · 분실물 관리", "학생증 재발급(신분증 지참, 무료)"],
          [
            "Undergraduate and graduate certificates",
            "International student ID cards",
            "Corrections to academic records",
            "Lost and found",
            "Student ID card reissue (bring ID, free)",
          ]
        ),
        extraSrc: { phone: "lifeguide2026", details: "lifeguide2026", room: ["onestop", "team1202"] },
        checkedAt: ADDED_1202,
      }),
      o("무인 증명서 발급기", "Certificate kiosk", "1F", null, "원스톱서비스센터 앞, 08:00~20:00", "In front of the One-Stop Service Center, 08:00-20:00", "cert", {
        ...AMENITY,
        hours: L("08:00~20:00", "08:00-20:00"),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("CU 편의점", "CU convenience store", "1F", null, "간식 · 생필품, 택배", "Snacks, daily goods and parcels", "welfare", {
        ...AMENITY,
        phone: ["02-957-3263"],
        details: L(["음료 · 과자류 · 도시락류(간이식품) · 생필품 판매"], ["Drinks, snacks, lunch boxes and daily necessities"]),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("STN 커피", "STN Coffee", "1F", null, "커피 · 음료 · 베이커리", "Coffee, drinks and bakery", "welfare", {
        ...AMENITY,
        phone: ["02-957-2793"],
        extraSrc: { phone: "lifeguide2026" },
        checkedAt: ADDED_1125,
      }),
      o("기념품점", "Souvenir shop", "1F", null, "외대 · Boo 기념품, 문구류", "HUFS and Boo souvenirs, stationery", "welfare", {
        ...AMENITY,
        phone: ["02-2173-2212"],
        details: L(["기념품 · 가방 · 티셔츠 · 상패", "소량 · 단체 주문"], ["Souvenirs, bags, T-shirts and plaques", "Small and group orders"]),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("보건실", "Health room", "2F", "201호", "보건 진료", "Basic health care", "health", {
        ...OFFICE,
        phone: ["02-2173-2139"],
        details: L(
          ["응급처치 · 간단한 의약품 제공", "혈압 · 혈당 · 체성분 측정과 상담", "심폐소생술 교육(방학 포함 월 1회)", "행사용 구급함 대여(행사 전 신청)", "학생보험 관리 · 안정실 운영"],
          [
            "First aid and basic medicine",
            "Blood pressure, blood sugar and body composition checks with advice",
            "CPR training (monthly, including vacations)",
            "First-aid kit rental for events (apply in advance)",
            "Student insurance and a rest room",
          ]
        ),
        extraSrc: { phone: "lifeguide2026", details: "lifeguide2026", room: "ebook2026" },
        checkedAt: ADDED,
      }),
      // 영어: 1층 안내판 표기(12/2, team1202)
      o("장애학생지원센터", "Support Center for Disabled Students", null, "101호", "장애 학생 지원", "Support for students with disabilities", "disability", {
        ...OFFICE,
        phone: ["02-2173-2133"],
        details: L(
          ["수강신청 등록 지원 · 평가 및 시험 편의", "졸업 외국어인증제 면제", "기숙사 입주 우선선발 지원", "튜터링 · 학습컨설팅 · 도우미(보조인력) 지원", "보조기기 대여 · 상담 · 장학금 지원"],
          [
            "Course registration help, exam and assessment accommodations",
            "Exemption from the graduation foreign language requirement",
            "Priority dormitory selection",
            "Tutoring, learning consulting and student helpers",
            "Assistive device loans, counseling and scholarships",
          ]
        ),
        extraSrc: { phone: "phone", details: "lifeguide2026" },
        checkedAt: ADDED_1202,
      }),
      o("학생상담센터", "Student Counseling Center", null, "345호", "학생 상담", "Student counseling", "counseling", {
        ...OFFICE,
        phone: ["02-2173-3572"],
        details: L(
          ["개인상담(주 1회 50분) · 심리검사", "집단상담 · 열린 상담실", "생명존중 캠페인 · 자살예방 지킴이 교육", "또래상담 · 외국인 유학생 상담(영어 · 중국어)", "재학생 무료 · 비밀 보장, HUFSAbility로 신청"],
          [
            "Individual counseling (50 min weekly) and psychological tests",
            "Group counseling and an open counseling room",
            "Life-respect campaigns and suicide-prevention gatekeeper training",
            "Peer counseling, counseling for international students (English, Chinese)",
            "Free and confidential for enrolled students; apply via HUFSAbility",
          ]
        ),
        extraSrc: { phone: "phone", details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      o("학생지원팀", "Student Affairs Team", null, "101호", "학생자치기구 · 동아리 활동 지원, 행사 승인", "Support for student government and clubs, event approval", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2133, 2134"],
        details: L(
          [
            "총학생회 · 동아리연합회 등 학생자치기구 지원",
            "중앙동아리 등록 · 승인 · 교비 지원 · 안전교육",
            "학생자치기구 행사 승인(행사 1주 전까지 신청)",
            "방과 후 강의실 사용 신청",
            "비교과(글로벌 봉사단 · HUFS 사회봉사단 등)",
          ],
          [
            "Support for student government such as the student council and club union",
            "Central club registration, approval, funding and safety training",
            "Event approval for student bodies (apply one week ahead)",
            "After-class classroom use requests",
            "Extracurricular programs (global volunteer corps, HUFS volunteer corps, etc.)",
          ]
        ),
        extraSrc: { phone: "phone" },
        checkedAt: ADDED,
      }),
      o("장학팀", "Scholarship Support Team", null, "121호", "장학금 신청 · 상담, 학자금 대출 안내", "Scholarship applications and advice, student loan guidance", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2136~8"],
        details: L(
          ["교내 · 교외 장학금 신청 접수(정해진 기간)", "학기 중 상시 장학 상담", "외부 장학재단 장학금 학교 추천서 발급", "학자금 대출(한국장학재단) 안내"],
          [
            "On-campus and external scholarship applications (set periods)",
            "Scholarship advice throughout the semester",
            "University recommendation letters for external foundations",
            "Student loan guidance (Korea Student Aid Foundation)",
          ]
        ),
        checkedAt: ADDED,
      }),
      o("진로취업지원센터", "Career Development Center", "1F", "122호", "진로 · 취업 상담과 취업 지원 프로그램", "Career and job counseling, employment programs", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2142"],
        details: L(
          [
            "1:1 진로취업상담(1회 50분, 연간 최대 15회)",
            "상담 신청: HUFSAbility, 매주 금 16:30 다음 주 오픈",
            "진로취업 교과목 · 비교과 프로그램",
            "채용설명회 · 캠퍼스 리크루팅 · 추천채용",
            "AI면접실, 진로취업도서 · 면접정장 대여",
          ],
          [
            "1:1 career counseling (50 min per session, up to 15 a year)",
            "Apply on HUFSAbility; next week's slots open Fridays 16:30",
            "Career courses and extracurricular programs",
            "Recruiting sessions, campus recruiting and recommended hiring",
            "AI interview room; career books and interview suit rental",
          ]
        ),
        checkedAt: ADDED,
      }),
      o("현장실습지원센터", "Cooperative Education Center", "1F", "122호", "국내 · 해외 현장실습 운영", "Domestic and overseas internships", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2144, 2146"],
        extraSrc: { phone: "ebook2026" },
        details: L(
          ["학기 중 · 방학 중 국내 현장실습 운영", "선발 학생 실습지원금 · 학점인정", "해외 현장실습 운영", "KOTRA 해외무역관 현장실습"],
          [
            "Domestic internships during the semester and vacations",
            "Internship stipends and credit for selected students",
            "Overseas internships",
            "Internships at KOTRA overseas trade offices",
          ]
        ),
        checkedAt: ADDED,
      }),
      // 119호 문패 두 곳(12/2, team1202). 예전 "창업인재양성센터"(길라잡이 119호) 줄을 문패 이름으로 바꿈.
      // 창업인재양성센터와 같은 조직인지 우리 자료로 확인하지 못해 주요 기능(길라잡이 창업교과목 · 창업캠프 등)은 옮기지 않았습니다.
      space("서울캠퍼스타운 창업플랫폼", "119", "창업 공간(서울캠퍼스타운)", "Startup space (Seoul Campus Town)", {
        en: "Campustown Business Startup Platform",
        phone: ["02-2173-2396"],
        extraSrc: { phone: "phone" },
      }),
      space("글로벌창업지원단", "119", "창업 지원 조직", "Startup support organization", { en: "HUFS Startup Support Foundation" }),
      space("글로벌창업지원단장실", "114", "글로벌창업지원단장 사무실", "Office of the director of the HUFS Startup Support Foundation", { en: "Director of HUFS Startup Support Foundation" }),
      space("사회봉사센터", "101", "학생 · 인재개발처 소속 센터", "Center under the Office of Student and Talent Development", {
        en: "HUFS-Community Service Center",
        phone: ["02-2173-2134"],
        extraSrc: { phone: "phone", does: "phone" },
      }),
      space("특수외국어교육진흥원운영팀", "112", "특수외국어교육진흥원 운영 사무실", "Administrative office of the Center for Critical Foreign Languages Education", {
        en: "Management Team of Center for Critical Foreign Languages Education",
        phone: ["02-2173-2843, 2846, 2585"],
        extraSrc: { phone: "phone" },
      }),
      space("국제학사 사생자치회실", "117", "기숙사생 자치회 사무실", "Dormitory residents' council office"),
      // 123-1~5호(1층 안내판). AI면접실의 하는 일은 길라잡이 진로취업지원센터 서비스 글귀
      o("진로취업 공간(123-1~5호)", "Career rooms (123-1 to 123-5)", "1F", null, "취업Dream룸 · AI면접실 · Job Cafe · 채용상담실", "Career rooms, AI interview rooms, job cafe and recruiting room", "team1202", {
        ...OFFICE,
        checkedAt: ADDED_1202,
        children: [
          space("취업Dream룸", "123-1", ...KIND.career),
          space("AI면접실-2", "123-2", "모의면접 · 온라인면접 · 동영상 촬영(대실관리시스템)", "Mock and online interviews, video recording (book online)", { src: "lifeguide2026", extraSrc: { room: "team1202" } }),
          space("Job Cafe", "123-3", ...KIND.career),
          space("채용상담실", "123-4", "채용 상담 공간", "Recruiting consultation room", { phone: ["02-2173-2145"], extraSrc: { phone: "phone" } }),
          space("AI면접실-1", "123-5", "모의면접 · 온라인면접 · 동영상 촬영(대실관리시스템)", "Mock and online interviews, video recording (book online)", { src: "lifeguide2026", extraSrc: { room: "team1202" } }),
        ].sort(byRoom),
      }),
      o("인권센터", "HUFS Human Rights Center", null, "346호", "인권침해 상담 · 사건 처리, 폭력예방교육", "Human rights counseling, case handling and violence-prevention education", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-3526"],
        details: L(
          ["법정 폭력예방교육 · 인권침해예방교육", "인권침해 피해상담 · 사건 처리(비밀 보장)", "인권 서포터즈 운영", "인권침해 실태조사 · 인권의식 세미나", "상담 신청: 방문 · 전화 · 이메일 · 온라인"],
          [
            "Mandatory violence-prevention and human rights education",
            "Counseling and case handling for human rights violations (confidential)",
            "Human rights supporters program",
            "Surveys on human rights violations and awareness seminars",
            "Apply in person, by phone, by email or online",
          ]
        ),
        checkedAt: ADDED,
      }),
      o("동아리연합회", null, null, "405호", "학생자치기구(중앙동아리 연합)", "Student body for central clubs", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2831"],
        checkedAt: ADDED,
      }),
      // 12/2: 영어 이름 = 111호 문패, 운영시간 = 근무시간 안내판(team1202). 이름은 문패 "국제학사운영팀"과 띄어쓰기만 달라 그대로 둠
      o("국제학사 운영팀", "Management Team of Guk Je Hak Sa GlobeeDorm", null, "111호", "국제학사(GlobeeDorm) 입사 문의 · 증빙서류 접수", "GlobeeDorm admission inquiries and document submission", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2215~9"],
        hours: L(
          "주간 09:00~15:00(점심 12:00~13:00) · 야간 18:00~22:00 · 토 · 일요일 · 공휴일 근무 없음",
          "Day-time 09:00-15:00 (lunch 12:00-13:00) · Night-time 18:00-22:00 · Not on duty on weekends and holidays"
        ),
        extraSrc: { room: "team1125", hours: "team1202", details: "team1202" },
        details: L(
          ["신청대상: 서울캠퍼스 재학 학부생(여석 시 대학원생)", "신청: 학교 홈페이지 → 국제학사 GlobeeDorm(서울)", "근무시간 외 급한 용무는 관제실로 연락"],
          [
            "Eligible: enrolled Seoul Campus undergraduates (graduate students if rooms remain)",
            "Apply via the university website → GlobeeDorm (Seoul)",
            "For urgent matters outside office hours, contact the security center",
          ]
        ),
        checkedAt: ADDED_1202,
      }),
      // 길라잡이 33쪽(PDF 18쪽) "상담실 위치 : 국제학사 1층 122-1~6호"
      o("진로취업 상담실", "Career counseling rooms", null, "122-1~6호", "1:1 진로 · 취업 상담", "One-on-one career and job counseling", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2142"],
        extraSrc: { phone: "phone" },
        checkedAt: ADDED_1130,
      }),
      // 시설대관 페이지 "스터디룸, 말하기 연습부스 등의 대여는 대관사이트에서 … 서 울 : … 국제학사 시너지플레이스(3층)"
      o("시너지플레이스", "Synergy Place", "3F", null, "스터디룸 · 말하기 연습부스(대관사이트에서 대여)", "Study rooms and speaking practice booths (book on the facility booking site)", "rental", { ...OFFICE, checkedAt: ADDED_1130 }),
      // ── 2층(2026-1 자치공간 현황 도면, team1202) ──
      space("여학생 수면실", "211", "여학생 휴식 공간(수면실)", "Women's nap room", { category: "amenity" }),
      space("여학생 휴게실", "212", "여학생 휴게 공간", "Women's lounge", { category: "amenity" }),
      space("119학군단(ROTC)", null, "학생군사교육(ROTC): 재학생 중 선발해 2년간 군사훈련", "ROTC: two years of military training for selected students", {
        floor: "2F",
        en: "ROTC (Reserve Officers' Training Corps)",
        src: "rotc",
        phone: ["02-2173-2595"],
        extraSrc: { floor: "team1202", phone: "phone" },
      }),
      space("예비군연대", "243", "대학 직장예비군 편성 · 예비군 전입 신청 · 교육훈련 안내", "University reserve forces: registration and training guidance", {
        floor: "2F",
        src: "reserve",
        phone: ["02-2173-2513, 2514"],
        extraSrc: { floor: "team1202", room: "ebook2026" },
      }),
      space("학생처장실", null, "학생처장 사무실", "Office of the dean of student affairs", { floor: "2F" }),
      group1202("college", "2F", [
        kwa("국제통상학과", "213"),
        kwa("경제학부", "215"),
        councilRoom("경영대학", "216"),
        kwa("스페인어과", "218"),
        kwa("이탈리아어과", "219"),
        kwa("스칸디나비아어과", "220"),
        kwa("네덜란드어과", "221"),
        kwa("노어과", "222"),
        kwa("독일어과", "223"),
        kwa("프랑스어학부", "225"),
        kwa("포르투갈어과", "226"),
        councilRoom("서양어대학", "227", { phone: ["02-2173-2280"], extraSrc: { phone: "phone" } }),
        councilRoom("상경대학", "229", { phone: ["02-2173-2330"], extraSrc: { phone: "phone" } }),
        space("경영대학 동아리실", "230", ...KIND.collegeClub),
        kwa("국제학부", "232"),
        kwa("경영학부", "233"),
        kwa("영어통번역학과", "234"),
        kwa("영미문학·문화학과", "235"),
        kwa("ELLT학과", "236"),
        councilRoom("영어대학", "237", { phone: ["02-2173-2275"], extraSrc: { phone: "phone" } }),
        space("Language & Trade학부 과방 · 학생회실", "238", ...KIND.kwaCouncil),
        space("일본학대학 학생회실", "240", ...KIND.council) /* 12/2 PM 정정: 학회실 → 학생회실(409호와 이름이 같아도 그대로 둠) */,
        kwa("일본학대학", "241"),
      ]),
      group1202("bodies", "2F", [
        space("모의국제연합", "210", "모의유엔총회 개최", "Hosts a Model UN General Assembly every year", {
          src: "modelUN",
          phone: ["02-2173-2776"],
          extraSrc: { room: "team1202", phone: "phone" },
        }),
        // 공식 페이지(11173)는 "학생회관 3층", 도면은 242호 → 도면(team1202)을 따름
        space("영상사업단", "242", "특별기구, 학교 주요 행사 촬영 · 편집 · 생중계", "Special student body: filming, editing and live streaming of major events", {
          src: "hufsMedia",
          phone: ["02-2173-2781"],
          extraSrc: { room: "team1202", phone: "phone" },
        }),
      ]),
      // ── 3층 ──
      space("남학생 휴게실", "338", "남학생 휴게 공간", "Men's lounge", { category: "amenity" }),
      group1202("college", "3F", [
        councilRoom("AI융합대학", "303"),
        space("서양어대학 세미나실", "305", ...KIND.seminar),
        space("영어대학 세미나실", "307", ...KIND.seminar),
        space("상경대학 스터디룸", "308", ...KIND.study),
        space("경영대학 스터디룸", "309", ...KIND.study),
        space("경영대학 팀플룸", "309-1", "팀 프로젝트 공간(팀플룸)", "Team project room"),
        space("Language & Diplomacy학부 과방 · 학생회실", "311", ...KIND.kwaCouncil),
        kwa("인도어과", "323"),
        kwa("태국학과", "324"), // 도면 표기 그대로(길라잡이 · DEPTS는 "태국어과", 확인 필요)
        kwa("베트남어과", "325"),
        kwa("페르시아어·이란학과", "326"),
        kwa("튀르키예·아제르바이잔학과", "327"),
        kwa("중국외교통상학부", "328"),
        kwa("중국언어문화학부", "329"),
        councilRoom("아시아언어문화대학", "331"),
        councilRoom("아시아언어문화대학", "332"),
        kwa("아랍어과", "333"),
        kwa("말레이·인도네시아어과", "334"),
        kwa("몽골어과", "335"),
        councilRoom("중국학대학", "339"),
        kwa("Language & AI융합학부", "340"),
        kwa("Social Science & AI융합학부", "341"),
      ]),
      group1202("bodies", "3F", [
        space("총학생회 세미나실", "302", ...KIND.seminar),
        space("문예갈래협의회", "306", ...KIND.special),
        space("HUFSPORTS", "310", ...KIND.special),
        space("외대통역협회", "315", "통역 · 번역 업무", "Interpretation and translation", {
          src: "interpreters",
          phone: ["02-2173-2669"],
          extraSrc: { phone: "phone" },
        }),
        space("외대교지", "336", "학내언론(자치언론기구), 연 2회(여름 · 겨울) 정기호 발간", "Campus media (student-run magazine), two issues a year", {
          src: "hufsJournal",
          phone: ["02-2173-2775"],
          extraSrc: { room: "team1202", phone: "phone" },
        }),
        space("GSA", "337", ...KIND.self),
      ]),
      // ── 4층 ──
      group1202("college", "4F", [
        councilRoom("일본학대학", "409"),
        space("일본학대학 세미나실", "409-1", ...KIND.seminar),
        councilRoom("KFL학부", "410"),
        kwa("KFL학부", "410-1"),
        councilRoom("국제학부", "411"),
        councilRoom("사회과학대학", "412", { phone: ["02-2173-2310"], extraSrc: { phone: "phone" } }),
        kwa("미디어커뮤니케이션학부", "413"),
        kwa("정치외교학과", "414"),
        kwa("행정학과", "415"),
        space("자유전공학부 과방 · 학생회실", "416", ...KIND.kwaCouncil),
        space("사회과학대학 세미나실", "417", ...KIND.seminar),
      ]),
      group1202("bodies", "4F", [
        space("외대학보", "401", ...KIND.media),
        space("The Argus", "402", ...KIND.media),
        space("The Argus", "403", ...KIND.media),
        space("외대신문사 행정실", "407", "외대신문사 행정 사무실", "Administrative office of the HUFS press", {
          phone: ["02-2173-2502"],
          extraSrc: { phone: "phone" },
        }),
        space("새싹멘토링 봉사단", "408", "봉사단", "Volunteer group"),
        space("아거스 편집인겸 주간", "418", "The Argus 편집인 겸 주간 사무실", "Office of The Argus editor and director"),
        space("총학생회 대회의실 · 소회의실", "450", ...KIND.meeting),
        // 공식 페이지(11166)는 총학생회 "국제학사 450호", 도면은 451호 총학생회실 · 450호 회의실 → 도면(team1202)을 따름
        space("총학생회실", "451", "학부 과정 학생을 대표하는 학생자치기구(총학생회)", "Undergraduate student council", {
          src: "studentCouncil",
          phone: ["02-2173-2770, 2771"],
          extraSrc: { room: "team1202", phone: "phone" },
        }),
        space("동아리연합회 세미나실", "452", ...KIND.seminar),
      ]),
      // ── 지하 1층 ──
      // 하는 일: Hello HUFS 기숙사 안내(hellohufsDorm), 층은 도면
      space("체력단련실", null, "국제학사(기숙사) 입주생 전용 운동 공간", "Fitness room for International Dormitory residents only", {
        floor: "B1",
        category: "amenity",
        src: "hellohufsDorm",
        extraSrc: { floor: "team1202" },
      }),
      ...clubRooms("union"),
    ],
    checkedAt: ADDED_1202,
  },
  law: {
    ...empty,
    name: "법학관",
    nameEn: "Law Hall",
    use: { ko: "건물 안내실이 있어요.", en: "Has a building information desk." },
    offices: [
      o("안내실", "Information desk", null, null, "건물 안내", "Building information", "phone", OFFICE),
      o("법학도서관 자료실 · 인터넷정보검색실", null, "2F", null, "법학 자료(9만 3천여 권) 열람 · 대출, 인터넷정보검색", "Law collection (about 93,000 books) and internet search room", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2427"],
        // 12/1: 일요일이 빠져 있어 더함(#156에서 빠진 곳). 근거 libHoursFall2026 "개인스터디룸 · 법학도서관 자료실 | 9:00 - 17:00 | 휴실 | 휴실"(평일 · 토요일 · 일요일 열) + libExamBanner2026 같은 줄
        hours: L("평일 09:00~17:00 · 토요일 · 일요일 · 공휴일 폐실", "Weekdays 09:00-17:00 · Closed Saturdays, Sundays and holidays"),
        extraSrc: { hours: ["lifeguide2026", "libHoursFall2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      o("법학도서관 열람실", null, "3F", null, "170석 규모 열람실", "Reading room with 170 seats", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2427"],
        hours: L("24시간 개방(법전원 소속 이용 가능)", "Open 24 hours (Law School members may use it)"),
        checkedAt: ADDED,
      }),
    ],
    checkedAt: "2026-11-20",
  },
  grad: {
    ...empty,
    name: "대학원",
    nameEn: "Graduate School",
    // 12/4: 현장 전수조사(team1204)로 교학처 · 원장실 · 강의실 · 세미나실 등을 넣으며 용도 글도 새로 씀
    use: {
      ko: "1층에 카페 · 대학원교학처, 2층에 대학원장실, 2~6층에 강의실 · 세미나실, 3층과 6층에 열람실, 4층에 BRICS 국제포럼장이 있어요.",
      en: "The 1st floor has a café and the Graduate Academic Affairs offices; deans' offices are on the 2nd floor, classrooms and seminar rooms on the 2nd-6th floors, reading rooms on the 3rd and 6th floors, and the BRICS Conference Hall on the 4th floor.",
    },
    offices: [
      // 이름은 lifeguide2026 88p 표기(11/25 종헌 결정). 88p 번호는 010이라 넣지 않음
      // 운영시간 · 비고는 네이버 지도(외부 참고, 11/25 종헌 확인). 전화는 010이라 넣지 않음
      o("HUFS동문커피", "HUFS Alumni Coffee", "1F", null, "커피 · 음료", "Coffee and drinks", "lifeguide2026", {
        ...AMENITY,
        hours: L("월~목 08:30~20:30, 금 08:30~18:30, 토 08:30~14:00, 일 정보 없음", "Mon-Thu 08:30-20:30, Fri 08:30-18:30, Sat 08:30-14:00, Sun no info"),
        details: L(["행사·시험 기간에는 연장 영업"], ["Extended hours during events and exams"]),
        extraSrc: { hours: "naverHufsCoffee", details: "naverHufsCoffee" },
        checkedAt: ADDED_1125,
      }),
      ...GRAD_1204,
    ],
    checkedAt: ADDED_1204,
  },
  flc: {
    ...empty,
    name: "외국어연수평가원",
    mapName: "외국어\n연수평가원",
    nameEn: "Language Center",
    use: {
      ko: "외국어 교육 과정과 외국어 평가를 운영해요.",
      en: "Runs foreign language training programs and proficiency testing.",
    },
    offices: [
      o(
        "외국어연수평가원",
        "Foreign Language Training and Testing Center",
        null,
        null,
        "외국어 교육 과정(정규 · 야간 · 주말 · 대학원시험대체 등) 및 외국어 평가",
        "Foreign language courses (regular, evening, weekend, graduate exam replacement) and testing",
        "flttc",
        {
          ...OFFICE,
          phone: ["02-2173-2525, 2515, 2557"],
          details: L(
            [
              "영어 · 중국어 · 일본어 · 스페인어 · 프랑스어 · 베트남어 등",
              "정규 20주과정(연 2회, 2월 · 8월)",
              "야간회화과정 · 주말특별과정",
              "방학특별과정(6월 · 12월): 외국어인증 대체과정",
              "기업체 위탁과정(수시)",
            ],
            [
              "English, Chinese, Japanese, Spanish, French, Vietnamese and more",
              "Regular 20-week course (twice a year, February and August)",
              "Evening conversation and weekend courses",
              "Vacation courses (June, December): replace the foreign language requirement",
              "Contract courses for companies (any time)",
            ]
          ),
          extraSrc: "lifeguide2026",
          checkedAt: ADDED,
        }
      ),
      o("FLEX센터", "FLEX Center", null, null, "FLEX(외국어능력시험) 출제 · 시행", "Develops and runs the FLEX foreign language exam", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2532"],
        details: L(
          ["FLEX 7개 언어 시험 출제 · 시행", "iBT-영어 · 중국어 시험 시행 · 운영", "기관맞춤형 어학평가 · 특수외국어능력평가 시행"],
          [
            "Writes and runs FLEX exams in 7 languages",
            "Runs iBT English and Chinese exams",
            "Custom language tests for organizations and critical foreign language tests",
          ]
        ),
        checkedAt: ADDED,
      }),
    ],
    checkedAt: "2026-11-20",
  },
  intl: {
    ...empty,
    name: "국제관",
    nameEn: "International Hall",
    use: { ko: "2층에 카페가 있어요.", en: "There is a café on the 2nd floor." },
    offices: [
      // 운영시간은 네이버 지도(외부 참고, 11/25 종헌 확인). 전화는 010이라 넣지 않음
      o("나무라듸오", "Namu Radio café", "2F", null, "커피 · 음료 · 베이커리", "Coffee, drinks and bakery", "welfare", {
        ...AMENITY,
        hours: L(
          "월~금 08:30~16:30 (브레이크타임 11:20~11:50, 라스트오더 16:00), 토·일 정기휴무",
          "Mon-Fri 08:30-16:30 (break 11:20-11:50, last order 16:00), closed Sat-Sun"
        ),
        extraSrc: { hours: "naverNamuRadio" },
        checkedAt: ADDED_1125,
      }),
    ],
    checkedAt: CHECKED,
  },
  library: {
    ...empty,
    name: "도서관",
    nameEn: "Library",
    use: {
      ko: "2 · 3층 일반자료실, 4층 학술연구자료실이 있어요.",
      en: "General collection on 2F and 3F, research collection on 4F.",
    },
    offices: [
      o("서울캠퍼스 도서관 안내", null, null, null, "서울캠퍼스 도서관 이용 문의", "Seoul Campus Library inquiries", "lifeguide2026", {
        ...OFFICE,
        top: true,
        phone: ["02-2173-2472~4"],
        hours: LIB_GUIDE_HOURS,
        details: L(
          [
            "지상 6층, 60만 권 자료실 · 70만 권 보존서고",
            "자유열람실 5개 900석, 특수열람실 159석",
            "컨퍼런스룸 180석, 캐럴 59실, 그룹스터디룸 16실",
            "스마트플라자 PC존 92석 · 노트북존 114석, 세미나룸",
            "출입: 학생증 또는 모바일ID(QR · NFC)",
            // 12/1: 기말고사 기간(2026.12.7~12.20, 24시간 운영 기간) 안내 — libExamBanner2026 "※ 21시 이후에는 외부인 출입 제한을 위해 정면 출입구를 폐쇄하오니, 우측(사회과학관 방향) 출입구를 이용해 주시기 바랍니다."
            // 12/21 뒤에는 이 줄을 지웁니다(지울 때 tests/buildingInfo.test.js의 6줄 예외도 함께 지움).
            "기말고사 기간 21시 이후 정면 출입구 폐쇄, 우측(사회과학관 방향) 출입구 이용",
          ],
          [
            "Six floors above ground; stacks for 600,000 and storage for 700,000 volumes",
            "Five reading rooms with 900 seats, special reading rooms with 159 seats",
            "Conference room for 180, 59 carrels, 16 group study rooms",
            "Smart Plaza PC zone 92 seats, laptop zone 114 seats; seminar rooms",
            "Entry: student ID or mobile ID (QR or NFC)",
            "Finals after 21:00: front door closed; enter from the Social Sciences Hall side",
          ]
        ),
        // 좌석 수(PC존 · 노트북존)는 도서관 홈페이지 층별안내 1F 값(11/30 종헌 결정: 길라잡이 90 · 129석보다 최신)
        extraSrc: { hours: ["team1124", "libHoursFall2026"], details: ["lifeguide2026", "libFloor", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      // 6F (서울도서관 홈페이지 층별안내). 영어 이름은 examSite(공공인재개발원 홈페이지 첫 화면, 11/30)
      o("공공인재개발원", "Public Human Resources Development Institute", "6F", null, "국가고시 준비 연구실(고시반) · 공공인재열람실 · 세미나실 · 운영팀", "National exam study rooms, public service reading room, seminar room and office", "libFloor", {
        ...OFFICE,
        phone: ["02-2173-2235"],
        details: L(
          ["국립외교원시험 · 임용고시 · 행정고시(사민재) 연구실", "CPA시험(한림정) · 언론고시(데모스) 연구실", "HUFS Pre-Law School(의향재)", "연구실마다 선발, 개인 학습 공간 · 사물함 제공"],
          [
            "Study rooms for the diplomat, teacher and civil service (Saminjae) exams",
            "Study rooms for the CPA (Hallimjeong) and media (Demos) exams",
            "HUFS Pre-Law School (Uihyangjae)",
            "Members selected by each room; personal study space and lockers",
          ]
        ),
        extraSrc: { phone: "lifeguide2026", details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      // 연구실 6곳(길라잡이 66~69쪽 = PDF 35~36쪽 "서울 도서관 603호"~"608호"). 누르면 하위 목록이 열립니다.
      // 11/30 종헌 결정: 공공인재개발원 줄은 상세 화면(전화 · 주요 기능)을 그대로 두고, 연구실은 따로 묶음 줄로 둡니다.
      o("고시 연구실(603~608호)", "Exam study rooms (Rooms 603-608)", "6F", null, "국가고시 준비 연구실 6곳", "6 national exam study rooms", "lifeguide2026", {
        ...OFFICE,
        checkedAt: ADDED_1130,
        children: [
          lab("국립외교원시험 연구실", "603호", "외교관후보자 선발시험 준비", "Preparation for the diplomat candidate selection exam"),
          lab("임용고시 연구실", "604호", "중등교사 임용시험 준비", "Preparation for the secondary school teacher appointment exam"),
          lab("행정고시 연구실(사민재)", "605호", "행정고시 · 입법고시 등 고등고시 준비", "Preparation for the civil service and legislative exams"),
          lab("CPA시험 연구실(한림정)", "606호", "공인회계사 시험 준비", "Preparation for the CPA exam", "CPA exam study room (Hallimjeong)"),
          lab("HUFS Pre-Law School(의향재)", "607호", "로스쿨 진학 대비 고시반", "Study group preparing for law school admission"),
          lab("언론고시 연구실(데모스)", "608호", "언론사 공개채용 준비(기자 · PD · 아나운서)", "Preparation for media company recruitment (reporters, producers, announcers)"),
        ],
      }),
      o("캐럴", null, "6F", null, "캐럴 51실", "51 carrels", "libFloor", {
        ...OFFICE,
        hours: L("24시간 개방(평일 · 토요일 · 공휴일)", "Open 24 hours (weekdays, Saturdays, holidays)"),
        extraSrc: { hours: "libHours" },
        checkedAt: ADDED,
      }),
      // 5F
      // 자유열람실 운영 요일 · 노트북 사용 여부: 도서관 "2026년 2학기 도서관 운영시간 안내"(9/1~12/21, 11/30 종헌이 옮김)
      // "1, 5 자유열람실 | 24시간 운영(평일 · 토요일 · 일요일)" · "2, 3, 4 자유열람실 | 6:00 - 23:00(평일 · 토요일 · 일요일)" · "공휴일은 휴관입니다.(자유열람실 정상운영)"
      // "1 열람실: 노트북 사용 가능 · 5 열람실: 노트북 사용 금지 · 4 열람실: 노트북 사용 가능 · 2, 3 열람실: 노트북 사용 금지"
      // 12/1: 제2 · 제3 · 제4의 시험기간 비고(11/24 팀 확인, 중간고사에도 해당)는 글자 그대로 두고 바로 아래에 이번 기말고사 기간 줄(2026.12.1~12.21)을 더함 — 도서관 첫 화면 배너, 종헌 확인(team1201). 한 줄로 붙이면 주요 기능 45자 제한을 넘어 두 줄로 나눔(12/1 종헌 결정).
      // 평소 운영시간(hours)은 바꾸지 않습니다. 제1 · 제5는 원래 24시간이라 비고가 없습니다.
      // 12/1 추가 출처: 도서관 공지(libExamNotice2026)에 "제1, 4열람실: 노트북 사용 가능 / 제 2, 3, 5열람실: 노트북 사용 불가"가 글자로 있어 노트북 줄 출처에 더하고,
      // 제2 · 3 · 4의 기말고사 기간 줄 출처에 공지 · 첫 화면 배너(libExamBanner2026)를 더했습니다. 평소 운영시간의 출처는 그대로(공지는 이 기간의 시간만 보여 줌).
      o("제1자유열람실", "Reading Room 1", "5F", null, "칸막이형 · 오픈형 열람테이블, 480석 규모", "Partitioned and open tables, about 480 seats", "libFloor", {
        ...OFFICE,
        hours: L("24시간 개방(평일 · 토요일 · 일요일 · 공휴일)", "Open 24 hours (weekdays, Saturdays, Sundays, holidays)"),
        details: L(["노트북 사용 가능"], ["Laptops allowed"]),
        extraSrc: { hours: ["libHoursFall2026", "team1201"], details: ["libHoursFall2026", "team1201", "libExamNotice2026"] },
        checkedAt: ADDED_1201,
      }),
      o("제5자유열람실", "Reading Room 5", "5F", null, "칸막이형 · 오픈형 열람테이블, 100석 규모", "Partitioned and open tables, about 100 seats", "libFloor", {
        ...OFFICE,
        hours: L("24시간 개방(평일 · 토요일 · 일요일 · 공휴일)", "Open 24 hours (weekdays, Saturdays, Sundays, holidays)"),
        details: L(["노트북 사용 금지"], ["No laptops"]),
        extraSrc: { hours: ["libHoursFall2026", "team1201"], details: ["libHoursFall2026", "team1201", "libExamNotice2026"] },
        checkedAt: ADDED_1201,
      }),
      o("개인스터디룸(캐럴)", null, "5F", null, "1인 독실 스터디룸 8실, 컨퍼런스홀 입구 쪽 복도", "8 single-person study rooms in the hallway by the conference hall", "libStudyRoom", {
        ...OFFICE,
        hours: L("학기 중 평일 09:00~17:00 · 토요일 · 일요일 · 공휴일 휴실", "Semester weekdays 09:00-17:00 · Closed Saturdays, Sundays and holidays"),
        details: L(
          ["도서관 홈페이지 · 모바일 앱에서 예약 후 이용", "예약 시간에서 10분 지나도 이용하지 않으면 자동 취소"],
          ["Book on the library website or mobile app", "Bookings are cancelled if unused 10 minutes after the start time"]
        ),
        extraSrc: { hours: ["libHours", "libHoursFall2026"] },
        checkedAt: ADDED,
      }),
      o("컨퍼런스룸", null, "5F", null, "180석 규모", "About 180 seats", "libFloor", { ...OFFICE, checkedAt: ADDED }),
      // 4F
      o("제4자유열람실", "Reading Room 4", "4F", null, "칸막이형 · 오픈형 열람테이블, 100석 규모", "Partitioned and open tables, about 100 seats", "libFloor", {
        ...OFFICE,
        hours: L("06:00~23:00(평일 · 토요일 · 일요일 · 공휴일)", "06:00-23:00 (weekdays, Saturdays, Sundays, holidays)"),
        details: L(["비고: 학교 공식 시험기간에는 24시간 개방", "2026년 2학기 기말고사 기간: 2026.12.1~12.21", "노트북 사용 가능"], ["Note: open 24 hours during official exam periods", "Fall 2026 finals: Dec 1-21, 2026", "Laptops allowed"]),
        extraSrc: { hours: "libHoursFall2026", details: ["team1124", "libHoursFall2026", "team1201", "libExamNotice2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      // 3F
      o("제3자유열람실", "Reading Room 3", "3F", null, "칸막이형 · 오픈형 열람테이블, 100석 규모", "Partitioned and open tables, about 100 seats", "libFloor", {
        ...OFFICE,
        hours: L("06:00~23:00(평일 · 토요일 · 일요일 · 공휴일)", "06:00-23:00 (weekdays, Saturdays, Sundays, holidays)"),
        details: L(["비고: 학교 공식 시험기간에는 24시간 개방", "2026년 2학기 기말고사 기간: 2026.12.1~12.21", "노트북 사용 금지"], ["Note: open 24 hours during official exam periods", "Fall 2026 finals: Dec 1-21, 2026", "No laptops"]),
        extraSrc: { hours: "libHoursFall2026", details: ["team1124", "libHoursFall2026", "team1201", "libExamNotice2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      o("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "3F", null, "자료 대출 · 반납, 이용자 정보서비스", "Book loans and returns, user information services", "libFloor", {
        ...OFFICE,
        phone: ["02-2173-2471"],
        details: L(
          ["학부생 대출: 10권까지, 권당 14일", "권당 2회 연장(홈페이지 My Account)", "도서 예약: 2권까지", "연체료: 1책당 1일 200원(2026.9.1 이후 대출 도서)"],
          ["Undergraduate loans: up to 10 books, 14 days each", "Two renewals per book (My Account on the website)", "Holds: up to 2 books", "Overdue fee: 200 won per book per day (books borrowed from Sept 1, 2026)"]
        ),
        // 넷째 줄(12/2): 도서관 첫 화면 "대출도서 연체료 변경 안내"(libLoan)
        extraSrc: { phone: "libHours", details: ["lifeguide2026", "libLoan"] },
        checkedAt: ADDED_1202,
      }),
      // 2F
      o("제2자유열람실", "Reading Room 2", "2F", null, "칸막이형 · 오픈형 열람테이블, 80석 규모", "Partitioned and open tables, about 80 seats", "libFloor", {
        ...OFFICE,
        hours: L("06:00~23:00(평일 · 토요일 · 일요일 · 공휴일)", "06:00-23:00 (weekdays, Saturdays, Sundays, holidays)"),
        details: L(["비고: 학교 공식 시험기간에는 24시간 개방", "2026년 2학기 기말고사 기간: 2026.12.1~12.21", "노트북 사용 금지"], ["Note: open 24 hours during official exam periods", "Fall 2026 finals: Dec 1-21, 2026", "No laptops"]),
        extraSrc: { hours: "libHoursFall2026", details: ["team1124", "libHoursFall2026", "team1201", "libExamNotice2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      o("세미나룸", null, "2F", null, "35석", "35 seats", "libFloor", { ...OFFICE, checkedAt: ADDED }),
      // 1F · 라운지층(LF): 이 두 층의 시설은 스마트플라자와 여는 · 닫는 시간이 같습니다(이종헌 확인, team1124).
      o("안내실", null, "1F", null, "도서관 1층 안내", "Library 1st-floor information desk", "libFloor", {
        ...OFFICE,
        hours: LIB_HOURS,
        extraSrc: { hours: "team1124" },
        checkedAt: ADDED,
      }),
      o("그룹스터디룸", "Group study rooms", "1F", null, "16실(4 · 6 · 8 · 12인실), 예약 후 이용", "16 rooms for 4, 6, 8 or 12 people; booking required", "libFloor", {
        ...OFFICE,
        hours: L("학기 중 평일 09:00~20:30 · 토요일 · 일요일 · 공휴일 휴실", "Semester weekdays 09:00-20:30 · Closed Saturdays, Sundays and holidays"),
        extraSrc: { hours: ["libHours", "libHoursFall2026"] },
        checkedAt: ADDED,
      }),
      o("복사실", "Copy room", "1F", null, "복사", "Copying", "phone", {
        ...AMENITY,
        hours: LIB_HOURS,
        extraSrc: { hours: "team1124" },
        checkedAt: ADDED,
      }),
      o("스마트플라자", "Smart Plaza", "1F", null, "노트북 열람실 · 그룹스터디룸 · PC", "Laptop reading room, group study rooms and PCs", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2472"],
        hours: LIB_HOURS,
        details: L(
          // 첫 줄(12/1): 기말고사 기간 2(12/7~12/20) 24시간 — libExamNotice2026 · libExamBanner2026 "제1~5 자유열람실, 스마트플라자, 휴플레이스, 로비 : 24시간 운영" · "기간내 휴실 없음".
          // 평소 운영시간(hours)은 그대로. 12/21 뒤에는 이 줄을 지웁니다(지울 때 tests/buildingInfo.test.js의 6줄 예외도 함께 지움).
          ["기말고사 기간(2026.12.7~12.20): 24시간 개방, 휴실 없음", "노트북 열람실(모든 테이블 전원 · 충전)", "그룹스터디룸 16실(4~16인실, 도서관 앱 예약)", "그룹스터디룸마다 모니터 · 글라스보드", "PC 이용(인터넷 · 정보검색 · 문서 작업)", "Adobe 프로그램(Premiere Pro · Photoshop 등) 지정 좌석"],
          [
            "Finals (Dec 7-20, 2026): open 24 hours, no closed days",
            "Laptop reading room (power and charging at every table)",
            "16 group study rooms for 4-16 people (book in the library app)",
            "Monitor and glass board in every group study room",
            "PCs for internet, searching and document work",
            "Adobe apps (Premiere Pro, Photoshop, etc.) at designated seats",
          ]
        ),
        // 다섯째 줄(Adobe)은 S/W 페이지 "Premiere PRO, Photoshop … | 도서관 스마트플라자 | 지정 좌석에서 개인사용만 가능"
        extraSrc: { hours: ["lifeguide2026", "libHoursFall2026"], details: ["lifeguide2026", "software", "libExamNotice2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      o("휴플레이스", "Hyu Place (lounge)", "2F", null, "리클라인 소파 · 빈백 · 평상형 소파 휴게 공간", "Lounge with recliners, beanbags and floor sofas", "lifeguide2026", {
        ...AMENITY,
        phone: ["02-2173-2472"],
        hours: L("학기 중 평일 09:00~21:00 · 토요일 09:00~17:00 · 일요일 · 공휴일 휴실", "Semester weekdays 09:00-21:00 · Saturdays 09:00-17:00 · Closed on Sundays and holidays"),
        // 첫 줄(12/1): 기말고사 기간 2(12/7~12/20) 24시간 — 스마트플라자와 같은 근거. 12/21 뒤에는 이 줄을 지웁니다.
        details: L(["기말고사 기간(2026.12.7~12.20): 24시간 개방, 휴실 없음", "휴게 열람실: 세미나 테이블 · 휴게 시설"], ["Finals (Dec 7-20, 2026): open 24 hours, no closed days", "Rest and reading room with seminar tables and lounge furniture"]),
        extraSrc: { hours: ["libHours", "libHoursFall2026"], details: ["libFloor", "libExamNotice2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      // 라운지층(LF). 운영시간은 자료실(LIB_HOURS)이 아니라 로비 줄: "로비 | 평일 9:00 - 21:00 | 토요일 9:00 - 17:00 | 일요일 9:00 - 17:00"(2026년 2학기 도서관 운영시간 안내, 11/30)
      o("카페라운지(이문일공칠)", null, "LF", null, "라운지층 카페, 좌석 배정 없이 이용 · 음료 가능", "Lounge-floor café; no seat booking, drinks allowed", "libFloor", {
        ...AMENITY,
        hours: LOBBY_HOURS,
        phone: ["02-2173-3376"],
        details: L(["커피 · 음료 · 베이커리(이문일공칠 인더북)"], ["Coffee, drinks and bakery (Imun 107 In the Book)"]),
        // 12/1: 기말고사 기간 24시간 줄은 넣지 않습니다(종헌 결정: 로비는 24시간이지만 카페 영업시간은 원문에 없음). 공휴일 휴관만 더함(LOBBY_HOURS)
        extraSrc: { hours: ["libHoursFall2026", "libExamNotice2026"], details: "welfare", phone: "lifeguide2026" },
        checkedAt: ADDED_1201,
      }),
      o("스터디라운지", null, "LF", null, "개방형 열람실, 좌석 배정 없이 이용", "Open reading space; no seat booking", "libFloor", {
        ...AMENITY,
        hours: LOBBY_HOURS,
        // 첫 줄(12/1): 기말고사 기간 2(12/7~12/20) 로비 24시간 — libExamNotice2026 · libExamBanner2026. 12/21 뒤에는 이 줄을 지웁니다.
        details: L(["기말고사 기간(2026.12.7~12.20): 24시간 개방, 휴실 없음", "북토크 · 음악회 · 전시회 등 행사 공간"], ["Finals (Dec 7-20, 2026): open 24 hours, no closed days", "Used for book talks, concerts and exhibitions"]),
        extraSrc: { hours: ["libHoursFall2026", "libExamNotice2026"], details: ["libFloor", "libExamNotice2026", "libExamBanner2026"] },
        checkedAt: ADDED_1201,
      }),
      // 층: 도서관 층별안내 "2F 일반자료실(500-900) · 3F 일반자료실(000-400)", 길라잡이 50쪽(PDF 27쪽) "서울 | 도서관 2~3층"(11/30 종헌 결정: 3F → 2F · 3F)
      o("일반자료실", "General collection", "2F · 3F", null, "정보봉사파트 자료실", "Information services collection", "phone", {
        ...OFFICE,
        hours: LIB_HOURS,
        extraSrc: { hours: ["libHours", "libHoursFall2026"], floor: ["libFloor", "lifeguide2026"] },
        checkedAt: ADDED_1130,
      }),
      // 길라잡이 51쪽(PDF 27쪽) "무인반납기 위치 •서울 | 도서관 로비층 및 1층 부출입구"
      o("무인반납기", "Self-service return machine", "LF · 1F", null, "빌린 자료 직접 반납(로비층 · 1층 부출입구)", "Return borrowed items yourself (lobby floor and 1F side entrance)", "lifeguide2026", { ...OFFICE, checkedAt: ADDED_1130 }),
      o("복사실", "Copy room", "3F", null, "복사", "Copying", "phone", AMENITY),
      o("무인 복사실", "Self-service copy room", "1F · 2F · 3F", null, "복사 · 프린트", "Copying and printing", "welfare", AMENITY),
      o("학술연구자료실", "Research collection", "4F", null, "정보봉사파트 자료실", "Information services collection", "phone", {
        ...OFFICE,
        phone: ["02-2173-2480, 2481, 2485"],
        details: L(
          ["참고자료(백과사전 · 연감 · 통계 등), 관외 대출 불가", "학위논문(본교 석 · 박사, 원문 이용)", "정기간행물(학술지 · 신문 등)", "비도서자료(CD-ROM · DVD, 관내 이용)", "필요하면 무인복사기로 복사"],
          [
            "Reference materials (encyclopedias, yearbooks, statistics); no checkout",
            "Theses and dissertations (HUFS master's and doctoral, full text)",
            "Periodicals (journals, newspapers)",
            "Non-book materials (CD-ROM, DVD; in-library use)",
            "Self-service copiers available",
          ]
        ),
        hours: LIB_HOURS,
        extraSrc: { phone: "phone", hours: ["libHours", "libHoursFall2026"], details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      o("열람실 좌석 키오스크", null, "2F · 3F · 4F · 5F", null, "층마다 열람실 입구에 1대, 자유열람실 좌석 배정", "One per reading room entrance on each floor; seat assignment", "lifeguide2026", {
        ...OFFICE,
        phone: ["02-2173-2471"],
        details: L(
          ["키오스크 또는 모바일ID 앱으로 좌석 배정", "기본 4시간, 1일 3회까지 연장", "온라인 예약 좌석은 30분 안에 출입게이트 통과", "좌석 배정 1회 이용 시간: 4시간", "연장: 이용 종료 1시간 전부터"],
          [
            "Assign a seat at the kiosk or in the mobile ID app",
            "4 hours by default, up to 3 extensions a day",
            "Online bookings must pass the entry gate within 30 minutes",
            "One seat assignment: 4 hours",
            "Extension: from 1 hour before your time ends",
          ]
        ),
        // 넷째 · 다섯째 줄(12/2): 개발팀 확인(team1202lib)
        extraSrc: { details: ["lifeguide2026", "team1202lib"] },
        checkedAt: ADDED_1202,
      }),
      o("매점", "Snack shop", "6F", null, "간식 · 음료 판매", "Snacks and drinks", "phone", AMENITY),
      // 건물 밖(도서관 뒤): 88p 학내 복지시설(11/25 종헌 결정). 층이 없어 목록 맨 아래 "건물 밖" 묶음
      o("빵명장", null, "OUT", null, "커피, 기타 음료 및 빵 등 판매", "Coffee, other drinks and bread", "lifeguide2026", {
        ...AMENITY,
        where: L("도서관 뒤(건물 밖)", "Behind the library (outside)"),
        phone: ["02-969-9678"],
        hours: L("월~토 08:30~21:00, 일요일 정기휴무", "Mon-Sat 08:30-21:00, closed Sundays"),
        extraSrc: { hours: "naverBread" },
        checkedAt: ADDED_1125,
      }),
    ],
    checkedAt: ADDED_1130,
  },
  faculty: { ...empty, name: "교수연구동", nameEn: "Faculty Research" },
  club: {
    ...empty,
    name: "교수회관",
    nameEn: "Faculty Club",
    use: {
      ko: "1층에 우리은행(학생증 발급) · 무인 복사 · 문구점, 2층에 교직원 식당 · 강연실 · 세미나실 · 터키문화원, 3~6층에 교수연구실이 있어요.",
      en: "The 1st floor has Woori Bank (student ID cards), self-service copying and a stationery store; the faculty cafeteria, a lecture room, a seminar room and the Yunus Emre Institute are on the 2nd floor, and faculty offices on the 3rd-6th floors.",
    },
    offices: [
      o("우리은행", "Woori Bank", "1F", null, "은행 업무, 학생증 발급", "Banking and student ID cards", "welfare", {
        ...AMENITY,
        phone: ["02-969-0050"],
        details: L(["입출금 · 송금 · 카드발급 · 대출 · 외환 업무"], ["Deposits, transfers, cards, loans and foreign exchange"]),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("무인 복사 · 아이스크림", "Self-service copy & ice cream", "1F", null, "무인 복사, 아이스크림", "Self-service copying and ice cream", "welfare", {
        ...AMENITY,
        details: L(["복사 · 제본(책 · 롤스프링) · 출력(밤새출력)"], ["Copying, binding (book, spiral) and printing (overnight printing)"]),
        extraSrc: "lifeguide2026",
        checkedAt: ADDED,
      }),
      o("아트박스(문구)", null, "1F", null, "문구류 · 팬시류 판매", "Stationery and fancy goods", "lifeguide2026", { ...AMENITY, phone: ["0507-1400-0919"], checkedAt: ADDED_1125 }),
      o("교직원 식당", "Faculty cafeteria", "2F", null, "한식 · 양식", "Korean and Western meals", "welfare", {
        ...AMENITY,
        phone: ["02-2173-2664"],
        details: L(["일반식: 한식 · 양식 · 예약식", "연회: 한정식 · 양식 · 뷔페(스탠딩뷔페)"], ["Regular meals: Korean, Western, reserved meals", "Banquets: Korean course, Western and standing buffet"]),
        extraSrc: { phone: "welfare", details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      // 12/4: 전수조사의 "2층 교수회관 식당"은 위 교직원 식당과 같은 곳(줄을 새로 만들지 않음)
      ...CLUB_1204,
    ],
    checkedAt: ADDED_1204,
  },
  // 신관(12/2): 출판부 자리에 선 신축 건물. 시설 안내 없음. 영어 이름은 임시(공식 표기 미확인 — 종헌 확인 필요)
  newhall: { ...empty, name: "신관", nameEn: "New Building" },
  gatehouse: {
    ...empty,
    name: "정문안내실",
    mapName: "정문\n안내실",
    nameEn: "Gate Office",
    use: { ko: "정문 안내실이 있어요.", en: "Has the main gate information desk." },
    offices: [
      o("정문 안내실", "Main gate information desk", null, null, "정문 안내", "Main gate information", "phone", OFFICE),
    ],
    checkedAt: "2026-11-20",
  },
  // 이름: 12/1 종헌 결정 — "역사관" → "역사기념관"(네이버 지도 · 옛 캠퍼스맵 표기와 같음). 영어 이름도 종헌 결정(공식 영문명이 확인되면 그것으로 바꿈)
  history: { ...empty, name: "역사기념관", nameEn: "History Memorial Hall" },
  // 지상 건물이 아니라 역사기념관 건물 아래의 지하캠퍼스(길라잡이 캠퍼스맵 15 · 16번 구역). 위치 설명: 12/1 종헌 현장 확인(팀 확인) — "역사기념관 건물 아래, 지하 1 · 2층에 동아리방과 오바마홀"
  minerva: {
    ...empty,
    name: "Minerva Complex",
    nameEn: "Minerva Complex",
    use: {
      ko: "역사기념관 아래 지하캠퍼스예요. 지하 1·2층에 동아리방 · 학생단체 공간과 오바마홀이 있어요.",
      en: "An underground campus beneath the History Memorial Hall. Club rooms, student group rooms and Obama Hall are on B1 and B2.",
    },
    offices: [
      ...clubRooms("minerva"),
      // 2026-1 자치공간 현황 도면(team1202). B1-05(동아리연합회 공실) · 창고 · 안무실 · 애플라운지는 넣지 않음(대조표)
      group1202("bodies", "B1", [
        // 공식 페이지(11170) "서울 : 미네르바 콤플렉스 B01" = 도면 B1-01 ISO
        space("국제학생회(ISO)", "B1-01", "외국인 유학생의 한국 생활 · 학교생활 적응 지원", "Helps international students adjust to life in Korea and at school", {
          en: "International Student Organization (ISO)",
          src: "iso",
          extraSrc: { room: "team1202" },
        }),
        space("피스랩", "B1-06", ...KIND.self), // 시트에는 B1-05로 적혀 있음, 종헌 정정 B1-06
      ]),
      group1202("college", "B2", [
        space("상경대학 동아리실(까망)", "B2-01", ...KIND.collegeClub),
        space("상경대학 동아리실(맥박)", "B2-08", ...KIND.collegeClub),
        space("서양어대학 동아리실", "B2-10", ...KIND.collegeClub),
        space("영어대학 동아리실(크림슨레드)", "B2-12", ...KIND.collegeClub),
      ], ["단과대학 동아리실", "college club rooms"]),
      group1202("bodies", "B2", [
        space("동아리연합회 세미나실", "B2-02", ...KIND.seminar),
        space("동아리연합회 세미나실", "B2-04", ...KIND.seminar),
        space("문예갈래협의회 · 오디오필", "B2-14", ...KIND.self), // 도면 "문갈협 | 오디오필"
        // 공식 페이지(11174) "서울 : 지하캠퍼스 B2-15, B2-16 풍물패연습실"(한국외대풍물패연합회), 도면은 "특별기구 문예갈래협의회 풍물패 연습실"
        space("풍물패 연습실", "B2-15", "풍물패 연습 공간", "Pungmul (Korean percussion) practice room", { src: "pungmul" }),
        space("풍물패 연습실", "B2-16", "풍물패 연습 공간", "Pungmul (Korean percussion) practice room", { src: "pungmul" }),
      ]),
      // 존재 · 이름: 공식 3D 복셀 캠퍼스. 층(B1 · B2) · 용도(대강당): 11/25 종헌 확인
      o("오바마홀", "Obama Hall", "B1 · B2", null, "대강당", "Auditorium", "campus3d", {
        ...OFFICE,
        details: L(["1,700석 · 유료 대관(총괄지원팀 접수)"], ["1,700 seats · paid rental (apply to the General Support Team)"]),
        extraSrc: { floor: "team1125", does: "team1125", details: "oisVenues" },
        checkedAt: ADDED_1202,
      }),
      // B2-06: 도면 · 문패의 "PRESIDENT BARACK OBAMA MEETING ROOM"은 국제회의실과 같은 방(12/2 개발팀 결정). 오바마홀(대강당)과는 다른 공간.
      // 영어 이름은 문패 표기 그대로, 좌석 수 · 대관은 정보처 행사용시설(oisVenues)
      space("국제회의실", "B2-06", "행사용 회의실", "Meeting room for events", {
        en: "PRESIDENT BARACK OBAMA MEETING ROOM",
        details: L(["96석 · 유료 대관(총괄지원팀 접수)"], ["96 seats · paid rental (apply to the General Support Team)"]),
        extraSrc: { name: "team1202", details: "oisVenues" },
      }),
    ],
    checkedAt: ADDED_1202,
  },
  cyber: {
    ...empty,
    name: "사이버관",
    nameEn: "Cyber Hall",
    // 12/2: 사이버관 종합안내도(종헌 촬영) · 종헌 현장 정정(team1202cyber)으로 1~5층을 채움(사이버한국외국어대학교 시설은 넣지 않음). 넣지 않은 공간과 이유는 대조표 7장
    use: {
      ko: "1층에 학사종합지원센터(105호) · 지식출판콘텐츠원 · 사이버관 대강당과 올리브영 · 아티제, 2층에 경영대학 디지털도서관, 3~5층에 강의실, 5층에 경영대학 · 경영대학원 사무실이 있어요.",
      en: "The 1st floor has the Academic Support Center (Room 105), a publishing office, the Cyber Hall auditorium, Olive Young and Artisée café. The 2nd floor has the Business School Digital Library, floors 3-5 have classrooms, and the 5th floor has the Business School and MBA offices.",
    },
    offices: [
      ...CYBER_1202,
      o("학사종합지원센터", "Academic Support Center", null, "105호", "학사 · 학적 업무(수강 · 휴복학 · 졸업 등)", "Academic records, registration, leave and graduation", "academic", {
        ...OFFICE,
        phone: ["02-2173-2130", "02-2173-2189"], // 2189는 종합안내(ebook2026 2쪽)
        details: L(
          [
            "수강신청 · 강의개설 · 성적처리 · 계절학기",
            "휴복학 · 재입학 · 자퇴 · 전과 · 제적 · 학사경고",
            "졸업사무(조기졸업 · 학석사 연계과정 등)",
            "이중전공 · 부전공 배정, 국내대학 교류 · 학점인정",
            "외국어인증 제출 · 유고결석계 발급 · 교직과정",
          ],
          [
            "Course registration, course opening, grades and seasonal sessions",
            "Leave, return, readmission, withdrawal, major change, dismissal and academic warnings",
            "Graduation affairs (early graduation, combined BA-MA)",
            "Double major and minor assignment, domestic exchange and credit transfer",
            "Foreign language certificate submission, absence notes and teacher training",
          ]
        ),
        extraSrc: { phone: ["lifeguide2026", "ebook2026"], details: "lifeguide2026" },
        checkedAt: ADDED,
      }),
      o("올리브영", "Olive Young", "1F", null, "헬스 · 뷰티 제품", "Health and beauty", "welfare", {
        ...AMENITY,
        phone: ["02-3295-5290"],
        hours: L("월~토 09:30~22:30, 일 11:30~22:30", "Mon-Sat 09:30-22:30, Sun 11:30-22:30"),
        extraSrc: { phone: "lifeguide2026", hours: "oliveyoung" },
        checkedAt: ADDED_1125,
      }),
      o("아티제", "Artisée café", "1F", null, "커피 · 음료 · 베이커리", "Coffee, drinks and bakery", "welfare", {
        ...AMENITY,
        phone: ["02-959-2411"],
        hours: L("월~금 07:30~22:00, 토·일 09:00~22:00", "Mon-Fri 07:30-22:00, Sat-Sun 09:00-22:00"),
        extraSrc: { phone: "lifeguide2026", hours: "naverArtisee" },
        checkedAt: ADDED_1125,
      }),
      ...deptOffices("cyber"),
    ],
    checkedAt: ADDED_1202,
  },

  // 건물이 아닌 공간(광장·운동장·휴게공간)
  square: { ...empty, name: "Minerva Square", nameEn: "Minerva Square" },
  field: { ...empty, name: "대운동장", nameEn: "Main Field" },
  // 좌표가 없어 이번 맵(2026-11 배치)에서는 그리지 않습니다. 위치가 확인되면 onMap을 지우고 campus.js에 넣습니다.
  rest: { ...empty, name: "휴게공간 오디", nameEn: "Odi Lounge", onMap: false },
  // 이름은 HUFS MAP 서울캠퍼스 목록 표기(한국어 · English, 같은 위도 · 경도로 짝지음, 2026-11-22 확인)
  lawn: { ...empty, name: "잔디광장", nameEn: "Open Air Theater" },
  // 12/3 PM 결정(이종헌): 지도 이름표 이름을 "정문 & 진입광장" → "정문", 영어 "Main Gate"(예전엔 영어 없음 → 영어 화면에도 한국어가 보였음)
  gate: { ...empty, name: "정문", nameEn: "Main Gate" },
};

const UNKNOWN = { ...empty, name: "알 수 없는 건물", nameEn: "Unknown building" };

// 건물 ID로 정보를 찾습니다. 빠진 ID가 있으면 개발 중에 바로 알 수 있게 콘솔에 남깁니다.
export function buildingInfo(id) {
  const info = BUILDING_INFO[id];
  if (!info) {
    console.warn(`[buildingInfo] 정보가 없는 건물 ID: ${id}`);
    return { ...UNKNOWN };
  }
  return info;
}

// 신고 폼 주소를 만듭니다. 근처 장소를 알면 1번 문항에 그 건물 이름을 미리 채웁니다.
// 폼에 보내는 값은 건물 이름 하나뿐입니다(좌표·로그인 정보·이메일은 붙이지 않음).
// 장소를 모르거나 목록에 없는 ID면 미리 채우기 없이 폼 주소만 돌려줍니다. 폼 주소가 비어 있으면 "".
// 11/26 게임 안 신고로 교체: 화면에서 사용 안 함(되돌릴 때 씀).
export function reportFormUrl(placeId, { formUrl = REPORT_FORM_URL, entry = REPORT_FORM_PLACE_ENTRY } = {}) {
  if (!formUrl) return "";
  const url = new URL(formUrl);
  const name = placeId ? BUILDING_INFO[placeId]?.name : null;
  if (name && entry) {
    url.searchParams.set("usp", "pp_url");
    url.searchParams.set(entry, name);
  }
  return url.toString();
}

// 공식 페이지와 대조해 용도 · 사무실이 확인된 건물인지 알려 줍니다.
export const isChecked = (info) => Boolean(info.use && info.checkedAt && info.offices?.length && info.offices.every((x) => SOURCES[x.src]));

// 건물에 쓰인 근거 페이지 목록(중복 없이). 화면에 "출처"로 보여 줄 때 씁니다.
// 덧붙인 칸의 근거(extraSrc)도 포함합니다.
export const officeSourceKeys = (office) => {
  const extra = office.extraSrc;
  const extraKeys = !extra ? [] : typeof extra === "string" ? [extra] : Object.values(extra).flat();
  return [...new Set([office.src, ...extraKeys])];
};
// 하위 줄(children)까지 펼친 모든 줄
export const allOffices = (offices = []) => offices.flatMap((office) => [office, ...allOffices(office.children)]);
export const buildingSources = (info) => [...new Set([...allOffices(info.offices).flatMap(officeSourceKeys), ...(info.useSrc ?? [])])].map((key) => SOURCES[key]).filter(Boolean);
