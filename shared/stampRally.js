// 캠퍼스 스탬프 랠리(일일 퀘스트)의 대상 건물과 부스 문제 은행입니다. 서버(api/quiz-answer.js)와 화면이 같이 씁니다.
// 이 파일에는 브라우저 전용 코드를 넣지 않습니다. 부스 · 팻말 좌표는 화면 쪽(src/data/stampRallySpots.js)에 있습니다.
//
// 문제 규칙(11/27 PM 결정, 12/2 PM 결정으로 고침) — tests/stampRally.test.js가 확인합니다.
// - 문제 · 정답 · 오답 보기는 모두 src/data/buildingInfo.js의 시설 안내 내용에서만 가져옵니다(지어내지 않음).
//   답은 그 건물 [시설 안내문] 팻말(부스 바로 옆)에서 찾을 수 있어야 합니다.
// - 교육 목적(11/30 PM 결정): "알고 있으면 학교생활에 실제로 도움이 되는 정보"만 묻습니다. 말장난 · 함정은 넣지 않습니다.
// - 문제 유형(kind) — 12/2 PM 결정으로 층 문제 · 하는 일 문제를 허용합니다.
//   · (kind 없음) 상황 · 하는 일 → 시설: 정답은 시설 이름. basis.field에 does(하는 일) 또는 details(주요 기능)가 있어야 합니다.
//   · kind "floor" 시설 → 층: 문제에 시설 이름을 적고, 보기 3개는 그 건물 시설 안내에 실제로 있는 층("2층" · "2F", "지하 1층" · "B1"). basis.field는 "floor".
//     근거 시설은 그 건물에서 한 층에만 나와야 합니다. 보기 층이 3개가 안 되는 건물(인문과학관: 1 · 2층뿐)은 층 문제를 내지 않습니다.
//   · kind "does" 시설 → 하는 일: 문제에 시설 이름을 적고, 보기 3개는 시설 안내의 "하는 일" 글자 그대로. basis.field는 "does".
// - 위치 문제(12/2 PM 결정으로 바뀜): 과방 · 학과 사무실 · 동아리방 · 사무실의 위치를 물을 수 있지만 건물 · 층까지만 묻습니다.
//   호실 번호는 묻지 않습니다(정답 · 보기 · 문제 문장에 "○○○호"를 쓰지 않음). 과방 · 학과 사무실 · 동아리방은 층 문제(kind "floor")로만 냅니다.
// - 근거 출처(12/2 PM 결정으로 바뀜): 학교 공식 페이지 항목과 개발팀 현장 확인 항목(team1202 · team1202main 등, 주소 없음)을 모두 근거로 씁니다.
//   외부 참고(SOURCES의 kind: "external") 항목은 문제 · 정답 · 오답 보기에 쓰지 않습니다.
// - 정답은 그 건물 시설 안내 화면에 보이는 글자 그대로, 오답 보기는 "다른 건물"의 시설 안내에 실제로 있는 글자입니다(층 문제는 같은 건물의 다른 층).
//   예외(11/30 결정): 어려움(level: "hard") 문제만 같은 건물의 헷갈리는 시설을 오답으로 씁니다(예: 정보지원팀 · 정보전략팀 · 정보시스템팀).
//     쉬움 · 보통 문제에 같은 건물 오답이 들어가면 테스트가 실패합니다.
//   예외(12/2 개발팀 결정) — 사실 문제(kind "fact"): 오답 보기가 시설 안내에 없는 값(다른 편의점 이름 · 다른 숫자)인 문제입니다.
//     정답 글자는 그 건물 시설 안내의 근거 줄에 데이터로 있어야 하고(basis.quote = 근거 줄에 글자 그대로 있는 글귀, 정답 글자를 포함),
//     오답 글자는 그 글귀에 없어야 합니다. "아닌 것"을 묻는 문제(negative: true)는 반대로 오답 둘이 글귀에 있고 정답이 없습니다.
//     근거가 건물 소개 글이면 basis.office 없이 basis.field "use". 보기의 from은 null입니다. union-18 · humanities-10~12 · 14, library-13~15.
// - 난이도(level): easy(한 가지 사실) · medium(용도와 시설 묶기, 여러 층 중 고르기) · hard(같은 건물의 헷갈리는 시설 구분). 어려움은 부스마다 1~2개(도서관만 6개).
//   국제학사 쉬움 9 · 보통 7 · 어려움 2(18문제), 본관 5 · 7 · 2(14문제), 인문과학관 6 · 6 · 2(14문제), 도서관 4 · 5 · 6(15문제). 모두 61문제.
// - id는 바꾸지 않고 다시 쓰지도 않습니다. 내용을 바꿀 때는 새 id를 씁니다. 문제를 빼도 남은 id는 당겨 쓰지 않습니다.
// - 출제(12/2 개발팀 결정: 하루 2문제): 부스마다 하루 2문제를 냅니다(boothQuestionsFor). 한국 날짜 · 부스로 정해지는 섞기라
//   그날은 모두 같은 2문제이고 재도전해도 같은 문제입니다. 두 문제는 근거 시설 · 정답 글자가 서로 다르고 어려움은 많아야 1개.
//   두 문제를 다 맞아야 스탬프를 받습니다(gradeBoothChoices). 날짜별 고정 순서(UNION_ORDER 등)는 없앴습니다.
// - 문제 속 따옴표 글귀는 근거 항목의 "하는 일"(does) 또는 "주요 기능"(details) 한 줄에 글자 그대로 있어야 합니다.
// - 운영시간 · 전화번호 · 이메일은 묻지 않습니다. (사실 문제의 이용 시간 길이 "4시간" · 가격은 운영시간이 아니라 허용)
//   예외(12/1 결정): 도서관 자유열람실의 '24시간 개방' 여부만, 조건(시험기간이 아닌 평소 / 기말고사 기간과 날짜)을 문제에 적어 묻습니다(library-11 · 12).
//     시각(06:00 같은 숫자)은 문제 · 보기에 넣지 않고, 정답은 그대로 시설 이름입니다.
// - 영어: 보기는 시설 안내 화면과 같은 표기(영어 이름, 없으면 한국어 이름). 영어 이름이 없는 시설을 문제 문장에 적을 때는 뜻을 풀어 쓰고
//   팻말에서 찾을 수 있게 한국어 이름을 괄호로 붙입니다(예: "the fitness room (체력단련실)"). 그 밖의 한글은 영어 문장에 쓰지 않습니다.
// - 각 문제의 basis: 정답이 적힌 곳(BUILDING_INFO[건물].offices의 이름 · 칸)과 그 줄의 출처 키(SOURCES).
//   출처 링크는 buildingInfo.js SOURCES[키].url 입니다.

// 표시 순서. label은 도장 안에 찍히는 약칭, booth는 부스 이름표 · 부스 창 머리에 붙는 건물 이름입니다
// (12/2 23시 PM 결정: "[도서관 스탬프 랠리 부스]"처럼 건물마다 다르게. 영어는 시설 안내의 건물 영어 이름, 국제학사만 International Dormitory).
export const STAMP_RALLY_STOPS = [
  { buildingId: "library", label: { ko: "도서관", en: "Library" }, booth: { ko: "도서관", en: "Library" } },
  { buildingId: "union", label: { ko: "학생회관", en: "Union" }, booth: { ko: "국제학사", en: "International Dormitory" } },
  { buildingId: "main", label: { ko: "본관", en: "Main" }, booth: { ko: "본관", en: "Main Hall" } },
  { buildingId: "humanities", label: { ko: "인문", en: "Human." }, booth: { ko: "인문과학관", en: "Humanities Hall" } },
];
// 부스 이름에 붙는 건물 이름(대상이 아니면 빈 글자)
export const boothPlaceName = (buildingId, lang = "ko") => STAMP_RALLY_STOPS.find((stop) => stop.buildingId === buildingId)?.booth[lang] ?? "";

export const STAMP_RALLY_IDS = STAMP_RALLY_STOPS.map((stop) => stop.buildingId);
export const isRallyStop = (buildingId) => STAMP_RALLY_IDS.includes(buildingId);

// 보기 한 줄: text(화면 글자, 영어 이름이 없는 곳은 시설 안내 화면처럼 한국어 이름), from(그 글자가 있는 건물 id)
const opt = (ko, en, from) => ({ text: { ko, en: en ?? ko }, from });
// 층 보기(kind "floor"): 시설 안내 화면의 층 표시 그대로("3층" · "3F", 지하는 "지하 1층" · "B1")
// 사실 문제(kind "fact")의 보기: 시설 안내의 근거 줄에 있는 값과 없는 값. 어느 건물의 시설 이름이 아니라 from은 null입니다.
const fact = (ko, en) => opt(ko, en, null);
const floorOpt = (n, from) => (n < 0 ? opt(`지하 ${-n}층`, `B${-n}`, from) : opt(`${n}층`, `${n}F`, from));

/*
 * 건물마다 3지선다 후보(도서관 15 · 국제학사 18 · 본관 14 · 인문과학관 14개). 목록 순서는 id 순서일 뿐 출제 순서가 아닙니다(출제는 boothQuestionsFor). answer는 options에서 정답의 번호(0부터)입니다.
 * 문제별 근거 원문은 docs/booth-facilities-check.md에 표로 있습니다.
 * 출처 링크(SOURCES): libFloor https://lib.hufs.ac.kr/service/facility/floor · phone https://www.hufs.ac.kr/hufs/11159/subview.do
 *   lifeguide2026 https://www.hufs.ac.kr/hufs/11415/subview.do · cert https://www.hufs.ac.kr/hufs/11304/subview.do
 *   counseling https://sccs.hufs.ac.kr/ · iei https://iei.hufs.ac.kr/ · ois https://ois.hufs.ac.kr/ois/index.do
 *   welfare https://www.hufs.ac.kr/hufs/11316/subview.do · software https://www.hufs.ac.kr/hufs/11338/subview.do
 *   rental https://www.hufs.ac.kr/hufs/11321/subview.do · access https://www.hufs.ac.kr/hufs/11308/subview.do
 *   libHours https://lib.hufs.ac.kr/service/facility/hours · team1124 개발팀 확인(주소 없음)
 *   onestop https://dep.hufs.ac.kr/onestop/13394/subview.do · team1202 개발팀 현장 확인(12/2, 국제학사 1층 안내판 · 자치공간 도면, 주소 없음)
 *   libExamNotice2026 도서관 공지 "2026-2학기 기말시험기간 도서관 운영시간 확대 안내"(게시판 주소라 자동으로 열지 않음) · libExamBanner2026 도서관 첫 화면 배너 이미지(12/1 종헌 확인)
 *     — 12/1: 시설 줄의 출처가 늘어 문제의 출처 키(basis.src)만 맞춤. 문제 문구 · 정답 · 순서는 그대로
 *   libHoursFall2026 같은 이용시간 페이지의 2026년 2학기 운영시간 안내 이미지(9/1~12/21) · team1201 개발팀 확인(12/1, 주소 없음)
 *   12/2 추가: health https://www.hufs.ac.kr/hufs/11317/subview.do(보건실, 주소는 SOURCES.health가 기준) · disability http://support.hufs.ac.kr/
 *   studentCouncil https://www.hufs.ac.kr/hufs/11166/subview.do · flexSite https://flex.hufs.ac.kr/ · hufsQna https://www.hufs.ac.kr/hufs/11287/subview.do
 *   team1202main 개발팀 현장 확인(12/2, 본관 층별 안내판, 주소 없음)
 */
export const STAMP_RALLY_QUESTIONS = {
  library: [
    {
      // 근거: library.offices "제1자유열람실"(5F) 주요 기능 "노트북 사용 가능" — 출처 libFloor · libHoursFall2026 · team1201
      // 어려움: 오답은 같은 건물의 제2 · 제5자유열람실(주요 기능 "노트북 사용 금지")
      id: "library-10",
      level: "hard",
      question: { ko: "노트북으로 과제하려면 어느 자유열람실로 가야 할까?", en: "Which reading room should you go to if you want to work on your laptop?" },
      options: [opt("제2자유열람실", "Reading Room 2", "library"), opt("제5자유열람실", "Reading Room 5", "library"), opt("제1자유열람실", "Reading Room 1", "library")],
      answer: 2,
      basis: { office: "제1자유열람실", field: "name · details", src: ["libFloor", "libHoursFall2026", "team1201", "libExamNotice2026"] },
    },
    {
      // 근거: library.offices "학술정보팀 정보봉사파트"(3F) does "자료 대출 · 반납, 이용자 정보서비스" — 출처 libFloor · libHours · lifeguide2026
      id: "library-1",
      level: "medium",
      question: { ko: "도서관에서 '자료 대출 · 반납, 이용자 정보서비스'를 맡는 곳은?", en: "Which Library office handles 'Book loans and returns, user information services'?" },
      options: [opt("원스톱서비스센터", "One-Stop Service Center", "union"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 1,
      basis: { office: "학술정보팀 정보봉사파트", field: "name · does", src: ["libFloor", "libHours", "lifeguide2026", "libLoan"] },
    },
    {
      // 근거: library.offices "그룹스터디룸"(1F) does "16실(4 · 6 · 8 · 12인실), 예약 후 이용" — 출처 libFloor · libHours
      id: "library-2",
      level: "medium",
      question: { ko: "도서관 1층에서 '예약 후 이용'하는 시설은?", en: "Which facility on the Library's 1st floor has 'booking required'?" },
      options: [opt("그룹스터디룸", "Group study rooms", "library"), opt("보건실", "Health room", "union"), opt("우편취급국", "Post office", "humanities")],
      answer: 0,
      basis: { office: "그룹스터디룸", field: "name · floor · does", src: ["libFloor", "libHours", "libHoursFall2026"] },
    },
    {
      // 근거: library.offices "휴플레이스"(2F) does "리클라인 소파 · 빈백 · 평상형 소파 휴게 공간" — 출처 lifeguide2026 · libHours · libFloor
      id: "library-3",
      level: "easy",
      question: { ko: "도서관에서 '리클라인 소파 · 빈백'이 있는 휴게 공간은?", en: "Which Library lounge has 'recliners and beanbags'?" },
      options: [opt("휴플레이스", "Hyu Place (lounge)", "library"), opt("보건실", "Health room", "union"), opt("학생 식당", "Student cafeteria", "humanities")],
      answer: 0,
      basis: { office: "휴플레이스", field: "name · does", src: ["lifeguide2026", "libHours", "libHoursFall2026", "libFloor", "libExamNotice2026", "libExamBanner2026"] },
    },
    {
      // 근거: library.offices "스마트플라자"(1F) 주요 기능 "Adobe 프로그램(Premiere Pro · Photoshop 등) 지정 좌석" — 출처 lifeguide2026 · software
      id: "library-4",
      level: "easy",
      question: { ko: "도서관에서 'Adobe 프로그램(Premiere Pro · Photoshop 등)'을 쓸 수 있는 좌석이 있는 곳은?", en: "Where in the Library are there seats with 'Adobe apps (Premiere Pro, Photoshop, etc.)'?" },
      options: [opt("원스톱서비스센터", "One-Stop Service Center", "union"), opt("스마트플라자", "Smart Plaza", "library"), opt("문구점", "Stationery store", "humanities")],
      answer: 1,
      basis: { office: "스마트플라자", field: "name · details", src: ["lifeguide2026", "libHoursFall2026", "software", "libExamNotice2026", "libExamBanner2026"] },
    },
    {
      // 근거: library.offices "공공인재개발원"(6F) does "국가고시 준비 연구실(고시반) · 공공인재열람실 · 세미나실 · 운영팀" — 출처 libFloor · lifeguide2026
      id: "library-5",
      level: "easy",
      question: { ko: "도서관에서 '국가고시 준비 연구실(고시반)'을 운영하는 곳은?", en: "Which place in the Library runs the 'national exam study rooms'?" },
      options: [opt("공공인재개발원", "Public Human Resources Development Institute", "library"), opt("글로벌창업지원단", "HUFS Startup Support Foundation", "union"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 0,
      basis: { office: "공공인재개발원", field: "name · does", src: ["libFloor", "lifeguide2026"] },
    },
    {
      // 근거: library.offices "제4자유열람실"(4F) 주요 기능 "노트북 사용 가능" — 출처 libFloor · libHoursFall2026 · team1124 · team1201
      // 12/1 되살림(같은 id): 12/1 오전에는 근거를 확인하지 못해 뺐고, 같은 날 종헌이 원본 안내 이미지로 다시 확인(team1201)해 되살렸습니다.
      // 어려움: 오답은 같은 건물의 제2 · 제3자유열람실(주요 기능 "노트북 사용 금지")
      id: "library-7",
      level: "hard",
      question: { ko: "노트북을 쓸 수 있는 자유열람실은?", en: "Which reading room allows laptops?" },
      options: [opt("제2자유열람실", "Reading Room 2", "library"), opt("제4자유열람실", "Reading Room 4", "library"), opt("제3자유열람실", "Reading Room 3", "library")],
      answer: 1,
      basis: { office: "제4자유열람실", field: "name · details", src: ["libFloor", "libHoursFall2026", "team1124", "team1201", "libExamNotice2026", "libExamBanner2026"] },
    },
    {
      // 근거: library.offices "제5자유열람실"(5F) 주요 기능 "노트북 사용 금지" — 출처 libFloor · libHoursFall2026 · team1201
      // 어려움: 오답은 같은 건물의 제1 · 제4자유열람실(주요 기능 "노트북 사용 가능")
      id: "library-9",
      level: "hard",
      question: { ko: "노트북 사용이 금지된 자유열람실은?", en: "Which reading room does not allow laptops?" },
      options: [opt("제5자유열람실", "Reading Room 5", "library"), opt("제1자유열람실", "Reading Room 1", "library"), opt("제4자유열람실", "Reading Room 4", "library")],
      answer: 0,
      basis: { office: "제5자유열람실", field: "name · details", src: ["libFloor", "libHoursFall2026", "team1201", "libExamNotice2026"] },
    },
    {
      // 근거: library.offices "무인반납기"(라운지층 · 1층) does "빌린 자료 직접 반납(로비층 · 1층 부출입구)" — 출처 lifeguide2026
      id: "library-6",
      level: "medium",
      question: { ko: "도서관에서 '빌린 자료 직접 반납'을 할 수 있는 시설은?", en: "Which Library facility lets you 'return borrowed items yourself'?" },
      options: [opt("무인 증명서 발급기", "Certificate kiosk", "union"), opt("무인반납기", "Self-service return machine", "library"), opt("장비대출실", "Equipment loan room", "main")],
      answer: 1,
      basis: { office: "무인반납기", field: "name · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: library.offices "학술연구자료실"(4F) 주요 기능 "참고자료(백과사전 · 연감 · 통계 등), 관외 대출 불가" — 출처 phone · libHours · lifeguide2026
      // 어려움: 오답은 같은 건물의 다른 시설(일반자료실 · 스마트플라자)
      id: "library-8",
      level: "hard",
      question: { ko: "도서관에서 참고자료가 '관외 대출 불가'인 곳은?", en: "Where in the Library are reference materials 'not for checkout'?" },
      options: [opt("일반자료실", "General collection", "library"), opt("학술연구자료실", "Research collection", "library"), opt("스마트플라자", "Smart Plaza", "library")],
      answer: 1,
      basis: { office: "학술연구자료실", field: "name · details", src: ["phone", "libHours", "libHoursFall2026", "lifeguide2026"] },
    },
    {
      // 근거: library.offices "제5자유열람실"(5F) 운영시간 "24시간 개방(평일 · 토요일 · 일요일 · 공휴일)" — 출처 libFloor · libHoursFall2026 · team1201
      // 운영시간 예외 문제(12/1 결정, 맨 위 규칙): '24시간 개방' 여부만 묻고 시각 숫자는 넣지 않습니다. 따옴표 글귀 없음.
      // 어려움: 오답은 같은 건물의 제3 · 제4자유열람실(평소 운영시간이 24시간이 아님 — 시험기간에만 24시간)
      id: "library-11",
      level: "hard",
      question: { ko: "시험기간이 아닌 평소에도 24시간 여는 자유열람실은?", en: "Which reading room is open 24 hours even outside exam periods?" },
      options: [opt("제3자유열람실", "Reading Room 3", "library"), opt("제5자유열람실", "Reading Room 5", "library"), opt("제4자유열람실", "Reading Room 4", "library")],
      answer: 1,
      basis: { office: "제5자유열람실", field: "name · hours", src: ["libFloor", "libHoursFall2026", "team1201", "libExamNotice2026"] },
    },
    {
      // 근거: library.offices "제2자유열람실"(2F) 주요 기능 "비고: 학교 공식 시험기간에는 24시간 개방" · "2026년 2학기 기말고사 기간: 2026.12.1~12.21" + 평소 운영시간은 24시간이 아님
      //   — 출처 libFloor · libHoursFall2026 · team1124 · team1201
      // 운영시간 예외 문제(12/1 결정, 맨 위 규칙). 어려움: 오답은 같은 건물의 제1 · 제5자유열람실(평소에도 24시간이라 '평소엔 24시간이 아닌' 곳이 아님)
      // 12/1 문구 수정(종헌): 처음 문구 "…에만 24시간으로 늘어나는"의 '에만'이 시설 안내 비고(학교 공식 시험기간 = 중간고사도 포함)와 어긋나 고침
      id: "library-12",
      level: "hard",
      question: { ko: "평소엔 24시간이 아니지만 기말고사 기간(2026.12.1~12.21)에는 24시간 여는 자유열람실은?", en: "Which reading room isn't normally open 24 hours, but is during finals (Dec 1-21, 2026)?" },
      options: [opt("제1자유열람실", "Reading Room 1", "library"), opt("제5자유열람실", "Reading Room 5", "library"), opt("제2자유열람실", "Reading Room 2", "library")],
      answer: 2,
      basis: { office: "제2자유열람실", field: "name · hours · details", src: ["libFloor", "libHoursFall2026", "team1124", "team1201", "libExamNotice2026", "libExamBanner2026"] },
    },
    // ── 12/2 추가(library-13 ~ 15, 개발팀 결정): 사실 문제. 근거 줄에 정답 값을 데이터로 넣었습니다.
    {
      // 근거: library.offices "열람실 좌석 키오스크" 주요 기능 "좌석 배정 1회 이용 시간: 4시간" — team1202lib(개발팀 확인)
      id: "library-13",
      kind: "fact",
      level: "easy",
      question: { ko: "도서관 열람실 좌석 배정의 1회 이용 시간은?", en: "How long is one seat assignment in the Library reading rooms?" },
      options: [fact("3시간", "3 hours"), fact("4시간", "4 hours"), fact("5시간", "5 hours")],
      answer: 1,
      basis: { office: "열람실 좌석 키오스크", field: "details", quote: "좌석 배정 1회 이용 시간: 4시간", src: ["lifeguide2026", "team1202lib"] },
    },
    {
      // 근거: 같은 줄 주요 기능 "연장: 이용 종료 1시간 전부터" — team1202lib. library-13과 근거 시설이 같아 같은 날 함께 나오지 않습니다.
      id: "library-14",
      kind: "fact",
      level: "medium",
      question: { ko: "배정받은 열람실 좌석은 이용 종료 몇 시간 전부터 연장할 수 있을까?", en: "From how long before your time ends can you extend a reading room seat?" },
      options: [fact("30분", "30 minutes"), fact("1시간", "1 hour"), fact("1시간 30분", "1 hour 30 minutes")],
      answer: 1,
      basis: { office: "열람실 좌석 키오스크", field: "details", quote: "연장: 이용 종료 1시간 전부터", src: ["lifeguide2026", "team1202lib"] },
    },
    {
      // 근거: library.offices "학술정보팀 정보봉사파트" 주요 기능 "연체료: 1책당 1일 200원(2026.9.1 이후 대출 도서)" — libLoan(도서관 첫 화면 안내)
      id: "library-15",
      kind: "fact",
      level: "medium",
      question: { ko: "대출 도서 연체료는 하루에 얼마일까? (2026.9.1부터)", en: "How much is the overdue fee per day for a borrowed book? (from Sept 1, 2026)" },
      options: [fact("200원", "200 won"), fact("300원", "300 won"), fact("500원", "500 won")],
      answer: 0,
      basis: { office: "학술정보팀 정보봉사파트", field: "details", quote: "연체료: 1책당 1일 200원", src: ["libFloor", "libHours", "lifeguide2026", "libLoan"] },
    },
  ],
  union: [
    {
      // 근거: union.offices "원스톱서비스센터"(118호, 12/2 현장 재확인) does "증명서 발급" — 출처 cert · lifeguide2026 (호실 onestop · team1202)
      id: "union-1",
      level: "medium",
      question: { ko: "국제학사 및 학생회관에서 '증명서 발급'을 맡는 곳은?", en: "Which office in GlobeeDorm & Student Union handles 'Certificates'?" },
      options: [opt("교육혁신원", "Institute for Educational Innovation", "main"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library"), opt("원스톱서비스센터", "One-Stop Service Center", "union")],
      answer: 2,
      basis: { office: "원스톱서비스센터", field: "name · does", src: ["cert", "lifeguide2026", "onestop", "team1202"] },
    },
    {
      // 근거: union.offices "학생상담센터"(345호) 주요 기능 "재학생 무료 · 비밀 보장, HUFSAbility로 신청" · "개인상담(주 1회 50분) · 심리검사" — 출처 counseling · phone · lifeguide2026
      id: "union-2",
      level: "easy",
      question: { ko: "'재학생 무료 · 비밀 보장'으로 개인상담 · 심리검사를 받을 수 있는 곳은?", en: "Where can you get individual counseling and psychological tests, 'free and confidential for enrolled students'?" },
      options: [opt("학생상담센터", "Student Counseling Center", "union"), opt("교육혁신원", "Institute for Educational Innovation", "main"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library")],
      answer: 0,
      basis: { office: "학생상담센터", field: "name · details", src: ["counseling", "phone", "lifeguide2026"] },
    },
    {
      // 근거: union.offices "장학팀"(121호) does "장학금 신청 · 상담, 학자금 대출 안내" — 출처 lifeguide2026
      id: "union-3",
      level: "medium",
      question: { ko: "'장학금 신청 · 상담, 학자금 대출 안내'를 맡는 곳은?", en: "Which office handles 'Scholarship applications and advice, student loan guidance'?" },
      options: [opt("정보시스템팀", "Information Systems Team", "main"), opt("장학팀", "Scholarship Support Team", "union"), opt("공공인재개발원", "Public Human Resources Development Institute", "library")],
      answer: 1,
      basis: { office: "장학팀", field: "name · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "시너지플레이스"(3F) does "스터디룸 · 말하기 연습부스(대관사이트에서 대여)" — 출처 rental
      id: "union-4",
      level: "easy",
      question: { ko: "'스터디룸 · 말하기 연습부스'를 빌려 쓸 수 있는 곳은?", en: "Where can you book 'study rooms and speaking practice booths'?" },
      options: [opt("휴플레이스", "Hyu Place (lounge)", "library"), opt("시너지플레이스", "Synergy Place", "union"), opt("장비대출실", "Equipment loan room", "main")],
      answer: 1,
      basis: { office: "시너지플레이스", field: "name · does", src: ["rental"] },
    },
    {
      // 근거: union.offices "진로취업지원센터"(122호) 주요 기능 "AI면접실, 진로취업도서 · 면접정장 대여" — 출처 lifeguide2026
      id: "union-5",
      level: "easy",
      question: { ko: "'진로취업도서 · 면접정장 대여'를 해 주는 곳은?", en: "Which place offers 'career books and interview suit rental'?" },
      options: [opt("장비대출실", "Equipment loan room", "main"), opt("무인반납기", "Self-service return machine", "library"), opt("진로취업지원센터", "Career Development Center", "union")],
      answer: 2,
      basis: { office: "진로취업지원센터", field: "name · details", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "진로취업 상담실"(122-1~6호) does "1:1 진로 · 취업 상담" — 출처 lifeguide2026
      id: "union-6",
      level: "medium",
      question: { ko: "국제학사 및 학생회관에서 '1:1 진로 · 취업 상담'을 하는 곳은?", en: "Where in GlobeeDorm & Student Union can you get 'one-on-one career and job counseling'?" },
      options: [opt("진로취업 상담실", "Career counseling rooms", "union"), opt("그룹스터디룸", "Group study rooms", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 0,
      basis: { office: "진로취업 상담실", field: "name · does", src: ["lifeguide2026", "phone"] },
    },
    {
      // 근거: union.offices "인권센터"(346호) 주요 기능 "인권침해 피해상담 · 사건 처리(비밀 보장)" — 출처 lifeguide2026
      // 어려움: 오답은 같은 건물의 다른 상담 · 지원 기관(학생상담센터 · 장애학생지원센터)
      id: "union-7",
      level: "hard",
      question: { ko: "'인권침해 피해상담 · 사건 처리(비밀 보장)'를 맡는 곳은?", en: "Which place handles 'counseling and case handling for human rights violations (confidential)'?" },
      options: [opt("학생상담센터", "Student Counseling Center", "union"), opt("인권센터", "HUFS Human Rights Center", "union"), opt("장애학생지원센터", "Support Center for Disabled Students", "union")],
      answer: 1,
      basis: { office: "인권센터", field: "name · details", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "학생지원팀"(101호) does "학생자치기구 · 동아리 활동 지원, 행사 승인" — 출처 lifeguide2026 · phone
      // 어려움: 오답은 같은 건물의 다른 팀(국제학사 운영팀 = 기숙사 입사, 장학팀 = 장학금 · 학자금 대출). 11/30 종헌: 동아리연합회는 정답처럼 읽혀 뺌
      id: "union-8",
      level: "hard",
      question: { ko: "국제학사 및 학생회관에서 학생자치기구의 '행사 승인'을 맡는 곳은?", en: "Which office in GlobeeDorm & Student Union handles 'event approval' for student bodies?" },
      options: [opt("국제학사 운영팀", "Management Team of Guk Je Hak Sa GlobeeDorm", "union"), opt("장학팀", "Scholarship Support Team", "union"), opt("학생지원팀", "Student Affairs Team", "union")],
      answer: 2,
      basis: { office: "학생지원팀", field: "name · does", src: ["lifeguide2026", "phone"] },
    },
    // ── 12/2 추가(union-9 ~ 17): 오늘 갱신한 시설 안내문 바탕. 층 문제(kind "floor")는 건물 · 층까지만 묻습니다.
    {
      // 근거: union.offices "보건실"(2F) 주요 기능 "응급처치 · 간단한 의약품 제공" — 출처 health · lifeguide2026
      id: "union-9",
      level: "easy",
      question: { ko: "몸이 안 좋을 때 '응급처치 · 간단한 의약품 제공'을 받을 수 있는 곳은?", en: "Where can you get 'first aid and basic medicine' when you feel unwell?" },
      options: [opt("복사실", "Copy room", "humanities"), opt("보건실", "Health room", "union"), opt("장비대출실", "Equipment loan room", "main")],
      answer: 1,
      basis: { office: "보건실", field: "name · details", src: ["health", "lifeguide2026", "ebook2026"] },
    },
    {
      // 근거: union.offices "원스톱서비스센터"(1F) 주요 기능 "습득물 · 분실물 관리" — 출처 cert · lifeguide2026 · onestop · team1202
      id: "union-10",
      level: "easy",
      question: { ko: "학교에서 물건을 잃어버렸을 때 찾아갈, '습득물 · 분실물 관리'를 하는 곳은?", en: "If you lose something on campus, which office handles 'lost and found'?" },
      options: [opt("원스톱서비스센터", "One-Stop Service Center", "union"), opt("우편취급국", "Post office", "humanities"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library")],
      answer: 0,
      basis: { office: "원스톱서비스센터", field: "name · details", src: ["cert", "lifeguide2026", "onestop", "team1202"] },
    },
    {
      // 근거: union.offices "현장실습지원센터"(1F) does "국내 · 해외 현장실습 운영" — 출처 lifeguide2026
      id: "union-11",
      level: "medium",
      question: { ko: "'국내 · 해외 현장실습 운영'을 맡는 곳은?", en: "Which office runs 'internships in Korea and abroad'?" },
      options: [opt("공공인재개발원", "Public Human Resources Development Institute", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main"), opt("현장실습지원센터", "Cooperative Education Center", "union")],
      answer: 2,
      basis: { office: "현장실습지원센터", field: "name · does", src: ["lifeguide2026", "ebook2026"] },
    },
    {
      // 근거: union.offices "장애학생지원센터"(1F) 주요 기능 "수강신청 등록 지원 · 평가 및 시험 편의" · "보조기기 대여 · 상담 · 장학금 지원" — 출처 disability · phone · lifeguide2026
      id: "union-12",
      level: "medium",
      question: { ko: "'평가 및 시험 편의'와 '보조기기 대여'를 지원하는 곳은?", en: "Which office provides 'exam accommodations' and 'assistive device loans'?" },
      options: [opt("정보지원팀", "IT Support Team", "main"), opt("장애학생지원센터", "Support Center for Disabled Students", "union"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library")],
      answer: 1,
      basis: { office: "장애학생지원센터", field: "name · details", src: ["disability", "phone", "lifeguide2026"] },
    },
    {
      // 근거: union.offices "체력단련실"(지하 1층) — 층 출처 team1202(개발팀 현장 확인 · 자치공간 도면), 하는 일 출처 hellohufsDorm(12/2 정보 채우기)
      id: "union-13",
      kind: "floor",
      level: "easy",
      question: { ko: "국제학사 및 학생회관에서 체력단련실은 어느 층에 있을까?", en: "Which floor of GlobeeDorm & Student Union is the fitness room (체력단련실) on?" },
      options: [floorOpt(-1, "union"), floorOpt(2, "union"), floorOpt(4, "union")],
      answer: 0,
      basis: { office: "체력단련실", field: "floor", src: ["team1202", "hellohufsDorm"] },
    },
    {
      // 근거: union.offices "총학생회실"(4F) — 출처 studentCouncil · team1202 · phone
      id: "union-14",
      kind: "floor",
      level: "easy",
      question: { ko: "국제학사 및 학생회관에서 총학생회실은 어느 층에 있을까?", en: "Which floor of GlobeeDorm & Student Union is the General Student Council office (총학생회실) on?" },
      // 보기 정정(12/2 개발팀 결정, 출제 전이라 id 그대로): 3층에 "총학생회 세미나실"이 있어 함정이 되므로 3층 → 2층
      options: [floorOpt(1, "union"), floorOpt(2, "union"), floorOpt(4, "union")],
      answer: 2,
      basis: { office: "총학생회실", field: "floor", src: ["studentCouncil", "team1202", "phone"] },
    },
    {
      // 근거: union.offices "여학생 휴게실"(2F) — 출처 team1202
      id: "union-15",
      kind: "floor",
      level: "easy",
      question: { ko: "국제학사 및 학생회관에서 여학생 휴게실은 어느 층에 있을까?", en: "Which floor of GlobeeDorm & Student Union is the women's lounge (여학생 휴게실) on?" },
      options: [floorOpt(1, "union"), floorOpt(2, "union"), floorOpt(4, "union")],
      answer: 1,
      basis: { office: "여학생 휴게실", field: "floor", src: ["team1202"] },
    },
    {
      // 근거: union.offices "단과대학 · 학과 공간" 묶음의 "경영학부 과방"(2F) — 출처 team1202. 과방 위치는 층까지만(12/2 PM 결정)
      id: "union-16",
      kind: "floor",
      level: "medium",
      question: { ko: "국제학사 및 학생회관에서 경영학부 과방은 어느 층에 있을까?", en: "Which floor of GlobeeDorm & Student Union is the Business Administration student room (경영학부 과방) on?" },
      // 보기 정정(12/2 개발팀 결정, 출제 전이라 id 그대로): 3층에 "경영대학 스터디룸 · 팀플룸"이 있어 함정이 되므로 3층 → 지하 1층
      options: [floorOpt(-1, "union"), floorOpt(2, "union"), floorOpt(4, "union")],
      answer: 1,
      basis: { office: "경영학부 과방", field: "floor", src: ["team1202"] },
    },
    {
      // 근거: union.offices "동아리방" 묶음의 "앵글스"(3F, 하는 일 "사진촬영") — 출처 lifeguide2026. 동아리방 위치는 층까지만(12/2 PM 결정)
      id: "union-17",
      kind: "floor",
      level: "medium",
      question: { ko: "사진 동아리 앵글스의 동아리방은 국제학사 및 학생회관 어느 층에 있을까?", en: "Which floor of GlobeeDorm & Student Union is the photography club's room (앵글스) on?" },
      options: [floorOpt(-1, "union"), floorOpt(3, "union"), floorOpt(4, "union")],
      answer: 1,
      basis: { office: "앵글스", field: "floor", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "CU 편의점"(1F) 이름 — 출처 welfare · lifeguide2026
      // 사실 문제(12/2 개발팀 결정): 정답은 이름을 줄인 "CU", 오답 GS25 · 세븐일레븐은 시설 안내에 없는 이름
      id: "union-18",
      kind: "fact",
      level: "easy",
      question: { ko: "국제학사 1층에 있는 편의점은?", en: "Which convenience store is on the 1st floor of GlobeeDorm & Student Union?" },
      options: [fact("GS25", "GS25"), fact("CU", "CU"), fact("세븐일레븐", "7-Eleven")],
      answer: 1,
      basis: { office: "CU 편의점", field: "name", quote: "CU 편의점", src: ["welfare", "lifeguide2026"] },
    },
  ],
  // 본관: 정보지원팀 · 정보시스템팀은 서로 다른 업무로 두 번 묻습니다. 12/2에 본관 층별 안내판(team1202main)으로 넣은 줄에서 층 문제 · 하는 일 문제를 더했습니다.
  main: [
    {
      // 근거: main.offices "장비대출실"(443호) does "행사 · 수업용 장비 대여(프리젠터 · 마이크 · 포터블 앰프 · 케이블 등)" — 출처 rental
      id: "main-1",
      level: "easy",
      question: { ko: "행사 · 수업에 쓸 '프리젠터 · 마이크 · 포터블 앰프'를 빌릴 수 있는 곳은?", en: "Where can you borrow 'presenters, mics and portable amps' for events and classes?" },
      options: [opt("무인반납기", "Self-service return machine", "library"), opt("장비대출실", "Equipment loan room", "main"), opt("기념품점", "Souvenir shop", "union")],
      answer: 1,
      basis: { office: "장비대출실", field: "name · does", src: ["rental", "phone"] },
    },
    {
      // 근거: main.offices "정보시스템팀"(446호) 주요 기능 "수강신청 · HUFS메일 · 종합정보시스템" — 출처 ois · lifeguide2026(이 줄의 근거는 lifeguide2026)
      id: "main-2",
      level: "medium",
      question: { ko: "'수강신청 · HUFS메일' 시스템을 맡는 곳은?", en: "Which office runs the 'course registration and HUFS Mail' systems?" },
      options: [opt("정보시스템팀", "Information Systems Team", "main"), opt("장학팀", "Scholarship Support Team", "union"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library")],
      answer: 0,
      basis: { office: "정보시스템팀", field: "name · details", src: ["ois", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "교육혁신원"(303호) 주요 기능 "전공설계지원센터: 전공 탐색 지원 · 설계 상담" — 출처 iei · lifeguide2026
      id: "main-3",
      level: "medium",
      question: { ko: "'전공 탐색 지원 · 설계 상담'을 받을 수 있는 곳은?", en: "Where can you get 'major exploration support and planning advice'?" },
      options: [opt("진로취업지원센터", "Career Development Center", "union"), opt("공공인재개발원", "Public Human Resources Development Institute", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 2,
      basis: { office: "교육혁신원", field: "name · details", src: ["iei", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "정보지원팀"(443호) 주요 기능 "강의실 · 멀티미디어강의실 관리" — 출처 ois · lifeguide2026(이 줄의 근거는 ois)
      id: "main-4",
      level: "easy",
      question: { ko: "'강의실 · 멀티미디어강의실 관리'를 맡는 곳은?", en: "Which office handles 'classroom and multimedia classroom management'?" },
      options: [opt("학생지원팀", "Student Affairs Team", "union"), opt("정보지원팀", "IT Support Team", "main"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library")],
      answer: 1,
      basis: { office: "정보지원팀", field: "name · details", src: ["ois", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "정보시스템팀"(446호) 주요 기능 "FLEX · 전자결재 · e-Class · 모바일 · 전자출결" — 출처 ois · lifeguide2026(이 줄의 근거는 ois)
      id: "main-5",
      level: "easy",
      question: { ko: "본관에서 'e-Class · 모바일 · 전자출결' 시스템을 맡는 곳은?", en: "Which office in the Main Building runs the 'e-Class, mobile and e-attendance' systems?" },
      options: [opt("정보시스템팀", "Information Systems Team", "main"), opt("원스톱서비스센터", "One-Stop Service Center", "union"), opt("그룹스터디룸", "Group study rooms", "library")],
      answer: 0,
      basis: { office: "정보시스템팀", field: "name · details", src: ["ois", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "iBT FLEX(영어·중국어) 시험장"(116호) does "iBT-영어, 중국어 시험 시험장소(본교 재적생 대상)" — 출처 lifeguide2026
      id: "main-6",
      level: "medium",
      question: { ko: "'본교 재적생 대상'으로 iBT-영어, 중국어 시험을 치르는 곳은?", en: "Where are the iBT English and Chinese tests held 'for registered HUFS students'?" },
      options: [opt("진로취업 상담실", "Career counseling rooms", "union"), opt("그룹스터디룸", "Group study rooms", "library"), opt("iBT FLEX(영어·중국어) 시험장", "iBT FLEX (English, Chinese) test room", "main")],
      answer: 2,
      basis: { office: "iBT FLEX(영어·중국어) 시험장", field: "name · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices "정보지원팀"(443호) 주요 기능 "행사시설 관리 · 행사 지원 · 행사 접수 상담" — 출처 ois · lifeguide2026(이 줄의 근거는 ois)
      // 어려움: 오답은 같은 건물의 다른 정보처 팀(정보전략팀 · 정보시스템팀)
      id: "main-7",
      level: "hard",
      question: { ko: "본관에서 '행사시설 관리 · 행사 지원 · 행사 접수 상담'을 맡는 곳은?", en: "Which office in the Main Building handles 'event facility management, event support and booking advice'?" },
      options: [opt("정보전략팀", "Information Strategy Team", "main"), opt("정보지원팀", "IT Support Team", "main"), opt("정보시스템팀", "Information Systems Team", "main")],
      answer: 1,
      basis: { office: "정보지원팀", field: "name · details", src: ["ois", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "정보전략팀"(446호) 주요 기능 "무선인터넷 · 오피스365" — 출처 ois · lifeguide2026(이 줄의 근거는 lifeguide2026)
      // 어려움: 오답은 같은 건물의 다른 정보처 팀(정보지원팀 · 정보시스템팀)
      id: "main-8",
      level: "hard",
      question: { ko: "교내 '무선인터넷 · 오피스365'를 맡는 곳은?", en: "Which office handles campus 'wireless internet and Office 365'?" },
      options: [opt("정보지원팀", "IT Support Team", "main"), opt("정보시스템팀", "Information Systems Team", "main"), opt("정보전략팀", "Information Strategy Team", "main")],
      answer: 2,
      basis: { office: "정보전략팀", field: "name · details", src: ["ois", "lifeguide2026"] },
    },
    // ── 12/2 추가(main-9 ~ 14): 본관 층별 안내판(team1202main)으로 넣은 줄 바탕. 학과 사무실 · 사무실 위치는 층까지만 묻습니다.
    {
      // 근거: main.offices "재무회계팀"(1F) does "등록 · 분할등록 문의" — 출처 team1202main · hufsQna(1:1 문의 부서별 업무)
      // 하는 일 문제(kind "does"): 오답은 다른 건물 시설의 하는 일(장학팀 · 학술정보팀 정보봉사파트)
      id: "main-9",
      kind: "does",
      level: "medium",
      question: { ko: "본관 재무회계팀에 문의할 수 있는 것은?", en: "What can you ask the Finance and Accounting Team (재무회계팀) in the Main Building about?" },
      options: [
        opt("장학금 신청 · 상담, 학자금 대출 안내", "Scholarship applications and advice, student loan guidance", "union"),
        opt("등록 · 분할등록 문의", "Tuition payment and installment payment inquiries", "main"),
        opt("자료 대출 · 반납, 이용자 정보서비스", "Book loans and returns, user information services", "library"),
      ],
      answer: 1,
      basis: { office: "재무회계팀", field: "does", src: ["team1202main", "hufsQna", "ebook2026"] },
    },
    {
      // 근거: main.offices "FLEX센터 운영팀"(7F) — 출처 flexSite · team1202main
      id: "main-10",
      kind: "floor",
      level: "easy",
      question: { ko: "본관에서 FLEX센터 운영팀은 어느 층에 있을까?", en: "Which floor of the Main Building is the FLEX Center office (FLEX센터 운영팀) on?" },
      // 보기 정정(12/2 개발팀 결정, 출제 전이라 id 그대로): 1층에 "iBT FLEX(영어·중국어) 시험장"이 있어 함정이 되므로 1층 → 3층
      options: [floorOpt(3, "main"), floorOpt(4, "main"), floorOpt(7, "main")],
      answer: 2,
      basis: { office: "FLEX센터 운영팀", field: "floor", src: ["flexSite", "team1202main"] },
    },
    {
      // 근거: main.offices "학생상담센터 상담실"(8F, 하는 일 "학생상담센터 상담 공간(센터는 국제학사 345호)") — 출처 team1202main · counseling
      id: "main-11",
      kind: "floor",
      level: "medium",
      question: { ko: "본관에도 학생상담센터 상담실이 있다. 어느 층일까?", en: "The Main Building also has Student Counseling Center counseling rooms (학생상담센터 상담실). Which floor are they on?" },
      options: [floorOpt(2, "main"), floorOpt(6, "main"), floorOpt(8, "main")],
      answer: 2,
      basis: { office: "학생상담센터 상담실", field: "floor", src: ["team1202main", "counseling", "phone"] },
    },
    {
      // 근거: main.offices "서양어대학" 묶음(3F: 네덜란드어과 · 노어과 · 독일어과 · 프랑스어학부 · 스칸디나비아어과 · 스페인어과 · 포르투갈어과 · 이탈리아어과) — 출처 lifeguide2026
      // 학과 사무실 위치는 층까지만(12/2 PM 결정). 근거 항목은 문제에 적은 스페인어과
      id: "main-12",
      kind: "floor",
      level: "medium",
      question: { ko: "본관에서 스페인어과 · 독일어과 등 서양어대학 학과 사무실이 모여 있는 층은?", en: "Which floor of the Main Building has the Western-language department offices, such as the Department of Spanish and the Department of German?" },
      options: [floorOpt(2, "main"), floorOpt(3, "main"), floorOpt(4, "main")],
      answer: 1,
      basis: { office: "스페인어과", field: "floor", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices "사범대학" 묶음(4F: 영어교육과 · 한국어교육과 · 외국어교육학부 세 전공) — 출처 lifeguide2026
      // 학과 사무실 위치는 층까지만(12/2 PM 결정). 근거 항목은 문제에 적은 영어교육과
      id: "main-13",
      kind: "floor",
      level: "medium",
      question: { ko: "본관에서 영어교육과 · 한국어교육과 등 사범대학 학과 사무실이 모여 있는 층은?", en: "Which floor of the Main Building has the College of Education department offices, such as English Education (영어교육과)?" },
      options: [floorOpt(1, "main"), floorOpt(3, "main"), floorOpt(4, "main")],
      answer: 2,
      basis: { office: "영어교육과", field: "floor", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices "융합전공 공용사무실"(1F) — 출처 team1202main
      id: "main-14",
      kind: "floor",
      level: "easy",
      question: { ko: "본관에서 융합전공 공용사무실은 어느 층에 있을까?", en: "Which floor of the Main Building is the shared office for interdisciplinary majors (융합전공 공용사무실) on?" },
      options: [floorOpt(1, "main"), floorOpt(6, "main"), floorOpt(9, "main")],
      answer: 0,
      basis: { office: "융합전공 공용사무실", field: "floor", src: ["team1202main"] },
    },
  ],
  // 인문과학관: 시설이 7곳(학생 식당 · 매점 · 우편취급국 · 문구점 · 복사실 · 주차권 발급 · 대강당)뿐이라 학생 식당 · 우편취급국 · 대강당은 서로 다른 글귀로 두 번 묻습니다(9문제).
  // 층이 1 · 2층뿐이라(보기 3개를 못 채움) 층 문제는 내지 않습니다.
  // 주차권 발급은 정답이 될 이름("주차권 발급(동원안전시스템)")에 답이 그대로 들어 있어 문제로 쓰지 않습니다(11/30).
  humanities: [
    {
      // 근거: humanities.offices "우편취급국"(1F) does "우편 · 택배" — 출처 welfare · lifeguide2026
      id: "humanities-1",
      level: "medium",
      question: { ko: "인문과학관 1층에서 '우편 · 택배'를 맡는 곳은?", en: "Which place on the 1st floor of the Humanities Building handles 'Mail and parcels'?" },
      options: [opt("기념품점", "Souvenir shop", "union"), opt("우편취급국", "Post office", "humanities"), opt("스마트플라자", "Smart Plaza", "library")],
      answer: 1,
      basis: { office: "우편취급국", field: "name · floor · does", src: ["welfare", "lifeguide2026"] },
    },
    {
      // 근거: humanities.offices "복사실"(1F) does "인쇄 · 복사 · 제본" — 출처 welfare
      id: "humanities-2",
      level: "easy",
      question: { ko: "인문과학관에서 '인쇄 · 복사 · 제본'을 할 수 있는 곳은?", en: "Where in the Humanities Building can you do 'printing, copying and binding'?" },
      options: [opt("복사실", "Copy room", "humanities"), opt("무인반납기", "Self-service return machine", "library"), opt("기념품점", "Souvenir shop", "union")],
      answer: 0,
      basis: { office: "복사실", field: "name · does", src: ["welfare"] },
    },
    {
      // 근거: humanities.offices "문구점"(1F) does "문구류 · 컴퓨터용품 · 잡화" — 출처 welfare · lifeguide2026
      id: "humanities-3",
      level: "medium",
      question: { ko: "인문과학관 1층에서 '문구류 · 컴퓨터용품 · 잡화'를 파는 곳은?", en: "Which place on the 1st floor of the Humanities Building sells 'Stationery, computer supplies and goods'?" },
      options: [opt("STN 커피", "STN Coffee", "union"), opt("휴플레이스", "Hyu Place (lounge)", "library"), opt("문구점", "Stationery store", "humanities")],
      answer: 2,
      basis: { office: "문구점", field: "name · floor · does", src: ["welfare", "lifeguide2026"] },
    },
    {
      // 근거: humanities.offices "학생 식당"(1F) does "한식 · 양식 · 면 · 분식" — 출처 welfare · lifeguide2026
      id: "humanities-4",
      level: "easy",
      question: { ko: "인문과학관에서 '한식 · 양식 · 면 · 분식'을 먹을 수 있는 곳은?", en: "Where in the Humanities Building can you eat 'Korean, Western, noodles and snacks'?" },
      options: [opt("CU 편의점", "CU convenience store", "union"), opt("학생 식당", "Student cafeteria", "humanities"), opt("휴플레이스", "Hyu Place (lounge)", "library")],
      answer: 1,
      basis: { office: "학생 식당", field: "name · does", src: ["welfare", "lifeguide2026", "team1202hum"] },
    },
    {
      // 근거: humanities.offices "매점"(1F) 주요 기능 "음료 · 과자류 · 간이식품 · 생필품 판매" — 출처 welfare · lifeguide2026
      // 어려움: 오답은 같은 건물 1층의 다른 가게(학생 식당 = 한식 · 양식 · 면 · 분식, 문구점 = 문구류 · 컴퓨터용품 · 잡화)
      id: "humanities-5",
      level: "hard",
      question: { ko: "인문과학관에서 '음료 · 과자류 · 간이식품 · 생필품 판매'를 하는 곳은?", en: "Which place in the Humanities Building sells 'drinks, snacks, light food and daily necessities'?" },
      options: [opt("학생 식당", "Student cafeteria", "humanities"), opt("문구점", "Stationery store", "humanities"), opt("매점", "Snack shop", "humanities")],
      answer: 2,
      basis: { office: "매점", field: "name · details", src: ["welfare", "lifeguide2026"] },
    },
    {
      // 근거: humanities.offices "대강당"(2F) does "강당(무대 앞 · 뒤쪽에 장애인 전용좌석)" — 출처 access
      // 어려움: 오답은 같은 건물의 다른 시설(학생 식당 · 복사실)
      id: "humanities-6",
      level: "hard",
      question: { ko: "인문과학관에서 '무대 앞 · 뒤쪽에 장애인 전용좌석'이 있는 곳은?", en: "Which place in the Humanities Building has 'accessible seating at the front and back of the hall'?" },
      options: [opt("학생 식당", "Student cafeteria", "humanities"), opt("대강당", "Auditorium", "humanities"), opt("복사실", "Copy room", "humanities")],
      answer: 1,
      basis: { office: "대강당", field: "name · does", src: ["access", "oisVenues"] },
    },
    // ── 12/2 추가(humanities-7 · 8): 이미 물은 시설을 다른 글귀(주요 기능)로 한 번 더 묻습니다.
    {
      // 근거: humanities.offices "학생 식당"(1F) 주요 기능 "스낵 메뉴: 라면 · 토스트 등" — 출처 welfare · lifeguide2026
      id: "humanities-7",
      level: "easy",
      question: { ko: "인문과학관에서 '라면 · 토스트' 같은 스낵 메뉴를 먹을 수 있는 곳은?", en: "Where in the Humanities Building can you get snack items like 'ramen and toast'?" },
      options: [opt("기념품점", "Souvenir shop", "union"), opt("휴플레이스", "Hyu Place (lounge)", "library"), opt("학생 식당", "Student cafeteria", "humanities")],
      answer: 2,
      basis: { office: "학생 식당", field: "name · details", src: ["welfare", "lifeguide2026", "team1202hum"] },
    },
    {
      // 근거: humanities.offices "우편취급국"(1F) 주요 기능 "우편 업무 · 각종 금융서비스" — 출처 welfare · lifeguide2026
      id: "humanities-8",
      level: "medium",
      question: { ko: "인문과학관에서 '각종 금융서비스'도 이용할 수 있는 곳은?", en: "Which place in the Humanities Building also offers 'various financial services'?" },
      options: [opt("우편취급국", "Post office", "humanities"), opt("원스톱서비스센터", "One-Stop Service Center", "union"), opt("스마트플라자", "Smart Plaza", "library")],
      answer: 0,
      basis: { office: "우편취급국", field: "name · details", src: ["welfare", "lifeguide2026"] },
    },
    {
      // 12/2 추가(개발팀 결정). 근거: humanities.offices "대강당"(2F) 주요 기능 "460석 · 학생 전용 인터넷 접수(행사일 90일 전부터)" — 출처 access · oisVenues
      // humanities-6(장애인 전용좌석)과 같은 시설을 다른 글귀로 묻습니다.
      id: "humanities-9",
      level: "easy",
      question: {
        ko: "동아리 · 학생회 행사 때 '학생 전용 인터넷 접수'로 빌릴 수 있는 인문과학관 시설은?",
        en: "Which Humanities Building facility can be booked through 'student-only online booking' for club and student council events?",
      },
      options: [opt("휴플레이스", "Hyu Place (lounge)", "library"), opt("대강당", "Auditorium", "humanities"), opt("기념품점", "Souvenir shop", "union")],
      answer: 1,
      basis: { office: "대강당", field: "name · details", src: ["access", "oisVenues"] },
    },
    // ── 12/2 추가(humanities-10 ~ 14, 개발팀 결정). 근거는 개발팀 현장 확인(team1202hum) · 교육혁신원 공지(bbNotice) · 학교시설 페이지(koreanFacilities)
    {
      // 사실 문제("아닌 것"): 근거 humanities.offices "학생 식당" 주요 기능 "학식 3,000원 · 4,000원(2026-2학기)" — team1202hum
      id: "humanities-10",
      kind: "fact",
      negative: true,
      level: "medium",
      question: { ko: "인문과학관 학생 식당의 학식 가격대가 아닌 것은?", en: "Which is NOT a student meal price at the Humanities Building cafeteria?" },
      options: [fact("3,000원", "3,000 won"), fact("4,000원", "4,000 won"), fact("5,000원", "5,000 won")],
      answer: 2,
      basis: { office: "학생 식당", field: "details", quote: "학식 3,000원 · 4,000원", src: ["welfare", "lifeguide2026", "team1202hum"] },
    },
    {
      // 사실 문제: 근거는 건물 소개 글(use) "건물번호 1" — koreanFacilities(학교시설 페이지 표 "1 인문과학관")
      id: "humanities-11",
      kind: "fact",
      level: "easy",
      question: { ko: "인문과학관의 건물번호는?", en: "What is the building number of the Humanities Building?" },
      options: [fact("1", "1"), fact("2", "2"), fact("3", "3")],
      answer: 0,
      basis: { field: "use", quote: "건물번호 1", src: ["koreanFacilities"] },
    },
    {
      // 사실 문제: 근거 humanities.offices "교수학습개발원 연결 통로" does "인문관과 교수학습개발원 사이 통로(2.5층)" — team1202hum
      id: "humanities-12",
      kind: "fact",
      level: "medium",
      question: { ko: "인문관과 교수학습개발원 사이 통로가 있는 층은?", en: "On which floor is the passage between the Humanities Building and the Center for Teaching and Learning?" },
      options: [fact("2층", "2F"), fact("2.5층", "2.5F"), fact("3.5층", "3.5F")],
      answer: 1,
      basis: { office: "교수학습개발원 연결 통로", field: "does", quote: "통로(2.5층)", src: ["team1202hum"] },
    },
    {
      // 근거: humanities.offices "Boo's Booth(BB)"(1F) does "방음 부스(콘텐츠 제작 소프트웨어 · 촬영 장비)" — bbNotice · team1202hum
      id: "humanities-13",
      level: "easy",
      question: { ko: "1층에서 '콘텐츠 제작 소프트웨어 · 촬영 장비'를 갖춘 방음 부스는?", en: "Which soundproof booth on the 1st floor of the Humanities Building has 'content-creation software and filming equipment'?" },
      options: [opt("그룹스터디룸", "Group study rooms", "library"), opt("Boo's Booth(BB)", "Boo's Booth (BB)", "humanities"), opt("기념품점", "Souvenir shop", "union")],
      answer: 1,
      basis: { office: "Boo's Booth(BB)", field: "name · does", src: ["bbNotice", "team1202hum"] },
    },
    {
      // 사실 문제: 근거 같은 줄 주요 기능 "대여 신청서 접수: 교육지원팀(본관 303호)" — team1202hum(2025.9 자료). 정답 부서는 인문과학관의 시설 줄이 아니라 사실 문제로 둠
      // humanities-13과 근거 시설이 같아 같은 날 함께 나오지 않습니다.
      id: "humanities-14",
      kind: "fact",
      level: "medium",
      question: { ko: "Boo's Booth 대여 신청서를 접수하는 부서는?", en: "Which office accepts Boo's Booth rental applications?" },
      options: [fact("원스톱서비스센터", "One-Stop Service Center"), fact("교육지원팀", "Education Support Team"), fact("정보시스템팀", "Information Systems Team")],
      answer: 1,
      basis: { office: "Boo's Booth(BB)", field: "details", quote: "대여 신청서 접수: 교육지원팀", src: ["bbNotice", "team1202hum"] },
    },
  ],
};

// "YYYY-MM-DD"(한국 날짜, progressRules.js kstToday) → 1970-01-01부터의 날 수
const dayNumber = (kstDate) => Math.floor(Date.parse(`${kstDate}T00:00:00Z`) / 86_400_000);

/*
 * 오늘의 부스 문제 2개(12/2 개발팀 결정: 하루 2문제). 한국 날짜와 부스로만 정해지는 섞기라 서버 · 화면 · 게스트가 같은 문제를 고르고,
 * 그날은 누구에게나 같은 2문제이며 재도전해도 같습니다(무작위가 아님).
 * 고르는 방법
 * - 부스의 문제를 "한 바퀴"(문제 수 ÷ 2일, 도서관 7 · 국제학사 9 · 본관 7 · 인문과학관 7일) 단위로 섞어 둘씩 짝짓습니다.
 *   씨앗은 건물 id + 몇 번째 바퀴인지라서, 한 바퀴 안에서는 같은 문제가 두 번 나오지 않고 바퀴마다 짝이 달라집니다.
 * - 짝 조건(canPairBoothQuestions): 근거 시설 · 정답 글자가 다르고 어려움은 많아야 1개.
 * - 12/3(베타) ~ 12/9(발표일) 일곱 날은 섞지 않고 고정표(BOOTH_FIXED_WEEK, 12/2 개발팀 결정)를 씁니다:
 *   학생 대부분에게 쓸모 있는 문제만 나오게 사람이 정한 표이고, 부스마다 같은 문제가 다시 나오지 않습니다.
 * - 바퀴는 고정표가 끝난 다음 날(12/10)부터 셉니다. 그 전 날짜(12/2 등)도 같은 섞기로 정해집니다.
 * 후보가 없으면 [] ("준비 중"), 1개뿐이면 그 문제만 돌려줍니다.
 */
export const BOOTH_QUESTION_COUNT = 2;
export const BOOTH_CYCLE_START = "2026-12-10";
// 12/3 ~ 12/9 고정표: 날짜 순서대로 [1/2 문제 번호, 2/2 문제 번호]. 이 주에 안 나오는 문제(library-9, union-13 · 15 · 16 · 17)는 12/10 이후에 나옵니다.
export const BOOTH_FIXED_START = "2026-12-03";
export const BOOTH_FIXED_WEEK = {
  library: [[3, 12], [13, 7], [2, 15], [14, 11], [6, 1], [5, 8], [4, 10]],
  union: [[9, 14], [1, 3], [2, 11], [6, 8], [10, 12], [4, 7], [5, 18]],
  main: [[5, 11], [9, 12], [4, 3], [2, 13], [6, 8], [14, 7], [1, 10]],
  humanities: [[7, 12], [1, 2], [9, 14], [4, 11], [8, 5], [6, 3], [13, 10]],
};
const seedOf = (text) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
// 씨앗으로 정해지는 난수(mulberry32) — 같은 씨앗이면 어디서나 같은 순서
const seededRandom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
const answerText = (q) => q.options[q.answer].text.ko;
// 근거 시설(건물 소개 글이 근거인 문제는 그 문제만의 값)
const basisKey = (q) => q.basis.office ?? `use:${q.id}`;
// 두 문제가 같은 날 함께 나올 수 있는지: 근거 시설 · 정답 글자가 다르고 어려움은 많아야 1개
export const canPairBoothQuestions = (a, b) => a.id !== b.id && basisKey(a) !== basisKey(b) && answerText(a) !== answerText(b) && !(a.level === "hard" && b.level === "hard");
// 한 바퀴의 날 수(문제 수 ÷ 2, 나머지 한 문제는 그 바퀴에 쉬어 감)
export const boothCycleDays = (buildingId) => Math.floor((STAMP_RALLY_QUESTIONS[buildingId]?.length ?? 0) / BOOTH_QUESTION_COUNT);

// 씨앗으로 섞은 뒤 앞에서부터 조건에 맞는 문제끼리 짝짓습니다.
function pairUp(list, seedText) {
  const random = seededRandom(seedOf(seedText));
  const rest = [...list];
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const pairs = [];
  while (rest.length >= BOOTH_QUESTION_COUNT) {
    const first = rest.shift();
    const at = rest.findIndex((q) => canPairBoothQuestions(first, q));
    if (at >= 0) pairs.push([first, rest.splice(at, 1)[0]]);
  }
  return pairs;
}
const cycleCache = new Map();
// 그 바퀴의 짝 목록. 섞은 결과로 날 수만큼 짝이 안 나오면(조건 때문에 남는 문제가 생기면) 씨앗의 시도 번호를 올려 다시 섞습니다(결정적).
function boothCycle(buildingId, cycle) {
  const key = `${buildingId}|${cycle}`;
  if (cycleCache.has(key)) return cycleCache.get(key);
  const list = STAMP_RALLY_QUESTIONS[buildingId];
  const want = boothCycleDays(buildingId);
  let best = [];
  for (let attempt = 0; attempt < 200 && best.length < want; attempt += 1) {
    const pairs = pairUp(list, `${key}|${attempt}`);
    if (pairs.length > best.length) best = pairs;
  }
  cycleCache.set(key, best);
  return best;
}

export function boothQuestionsFor(buildingId, kstDate) {
  const list = STAMP_RALLY_QUESTIONS[buildingId];
  if (!STAMP_RALLY_IDS.includes(buildingId) || !list?.length) return [];
  const day = dayNumber(kstDate);
  if (!Number.isFinite(day)) return [];
  if (list.length < BOOTH_QUESTION_COUNT) return [list[0]];
  // 고정표 기간이면 표의 두 문제(번호가 문제 은행에 없으면 섞기로 넘어감)
  const fixed = BOOTH_FIXED_WEEK[buildingId]?.[day - dayNumber(BOOTH_FIXED_START)];
  if (fixed) {
    const pair = fixed.map((n) => list.find((q) => q.id === `${buildingId}-${n}`));
    if (pair.every(Boolean)) return pair;
  }
  const offset = day - dayNumber(BOOTH_CYCLE_START);
  const days = boothCycleDays(buildingId);
  const pairs = boothCycle(buildingId, Math.floor(offset / days));
  if (!pairs.length) return [list[0]];
  return pairs[(((offset % days) + days) % days) % pairs.length];
}

/*
 * 보기 id와 섞기(12/2 PM 결정: 이종헌) — 부스에서 틀린 뒤 다시 열면 보기 순서를 섞습니다.
 * - 보기 id는 문제 은행에 적힌 순서의 번호로 만든 "o0" · "o1" · "o2"입니다. 화면에서 순서가 바뀌어도 id는 그대로라
 *   서버는 번호가 아니라 id로 채점합니다(gradeBoothChoices).
 * - 순서는 오늘 그 부스에서 틀린 횟수(tries)로 정해집니다. 0번이면 은행에 적힌 순서, 그 뒤로는 틀릴 때마다 앞과 다른 순서.
 *   무작위가 아니라서 화면을 다시 그려도(HUD 갱신 · 새로고침) 같은 순서가 나옵니다.
 * - 오늘의 문제(boothQuestionsFor)는 바꾸지 않습니다. 섞는 것은 보기뿐이고, 두 문제에 같은 틀린 횟수를 씁니다.
 */
export const boothOptionId = (index) => `o${index}`;
const boothOptionIndex = (question, choiceId) => question.options.findIndex((_, i) => boothOptionId(i) === choiceId);
// 보기 3개일 때 틀린 횟수별 순서(은행 순서 [0, 1, 2]를 뺀 5가지를 돌려 씀 → 연달아 같은 순서가 나오지 않음)
const SHUFFLED_ORDERS = [
  [1, 2, 0],
  [2, 0, 1],
  [0, 2, 1],
  [2, 1, 0],
  [1, 0, 2],
];
export function boothOptionOrder(count, tries = 0) {
  const identity = Array.from({ length: count }, (_, i) => i);
  const n = Math.max(0, Math.floor(Number(tries) || 0));
  if (n === 0 || count < 2) return identity;
  if (count === 3) return [...SHUFFLED_ORDERS[(n - 1) % SHUFFLED_ORDERS.length]];
  // 보기 수가 3이 아닌 문제가 생기면 한 칸씩 돌립니다(은행 순서와 같아지는 바퀴는 건너뜀).
  const shift = ((n - 1) % (count - 1)) + 1;
  return identity.map((_, i) => (i + shift) % count);
}
// 화면에 보여 줄 보기 목록: [{ id, text: { ko, en } }] (tries = 오늘 이 부스에서 틀린 횟수)
export function boothOptions(question, tries = 0) {
  if (!question) return [];
  return boothOptionOrder(question.options.length, tries).map((i) => ({ id: boothOptionId(i), text: question.options[i].text }));
}
/*
 * 채점(12/2 개발팀 결정: 두 문제를 한 번에). choiceIds는 문제 순서대로 고른 보기 id 배열(["o1", "o0"])입니다.
 * 개수가 오늘 문제 수와 다르거나 없는 id가 있으면 null(옛 화면의 보기 1개짜리 요청도 여기서 null → 스탬프를 건드리지 않음).
 * 결과: { correct(모두 정답이어야 true), results(문제별 정답 여부) }
 */
export function gradeBoothChoices(buildingId, kstDate, choiceIds) {
  const questions = boothQuestionsFor(buildingId, kstDate);
  if (!questions.length || !Array.isArray(choiceIds) || choiceIds.length !== questions.length) return null;
  const results = [];
  for (let i = 0; i < questions.length; i += 1) {
    if (typeof choiceIds[i] !== "string") return null;
    const index = boothOptionIndex(questions[i], choiceIds[i]);
    if (index < 0) return null;
    results.push(index === questions[i].answer);
  }
  return { correct: results.every(Boolean), results };
}

/*
 * 부스 오답 규칙(12/2 PM 결정: 이종헌) — 하루치 상태를 다루는 순수 함수입니다.
 * 서버 DB 함수(supabase/013_exp_rework.sql answer_rally_booth · record_sign_view)와 같은 규칙이고,
 * 가짜 진행 저장(src/data/progressMock.js) · 게스트 화면(src/dailyQuests.js) · 테스트용 가짜 DB가 이 함수를 씁니다.
 *
 * 상태: { seq, booths: { [건물 id]: { held, earnedSeq, locked, wrong, paid } } }
 *   held 지금 스탬프를 들고 있는지 · earnedSeq 받은 순서(클수록 최근) · locked 오답으로 잠겼는지
 *   wrong 오늘 틀린 횟수(보기 섞기에 씀) · paid 오늘 이 부스로 경험치를 이미 받았는지
 * 규칙
 * - 정답: 스탬프를 받습니다. 경험치(STAMP_EXP)는 그 날짜 · 그 부스에서 처음일 때만(pay: true), 반납됐다가 다시 받으면 0.
 * - 오답: ① 오늘 가장 최근에 받은 스탬프 1개를 반납(없으면 반납 없음) ② 그 부스를 잠급니다(팻말을 다시 열어야 풀림).
 *   이미 받은 경험치는 깎지 않습니다.
 * - 들고 있는 부스는 already, 잠긴 부스는 locked(채점하지 않음 · 반납 없음).
 */
export const emptyRallyState = () => ({ seq: 0, booths: {} });
const boothState = (state, buildingId) => (state.booths[buildingId] ??= { held: false, earnedSeq: 0, locked: false, wrong: 0, paid: false });

// 결과: { result: "ok" | "already" | "locked" | "wrong", pay(경험치를 줄지), returned }
// 12/2 23시 PM 결정: 오답이어도 이미 받은 스탬프는 반납하지 않습니다(그 부스만 잠김). returned는 응답 모양을 지키려고 남긴 칸이고 늘 null입니다.
export function rallyBoothAnswer(state, buildingId, correct) {
  const booth = boothState(state, buildingId);
  if (booth.held) return { result: "already", pay: false, returned: null };
  if (booth.locked) return { result: "locked", pay: false, returned: null };
  if (!correct) {
    booth.locked = true;
    booth.wrong += 1;
    return { result: "wrong", pay: false, returned: null };
  }
  state.seq += 1;
  booth.held = true;
  booth.earnedSeq = state.seq;
  const pay = !booth.paid;
  booth.paid = true;
  return { result: "ok", pay, returned: null };
}

// 팻말(시설 안내문)을 열어 봄: 잠겨 있었으면 풀고 "unlocked", 아니면 "ok"
export function rallySignView(state, buildingId) {
  const booth = boothState(state, buildingId);
  if (!booth.locked) return "ok";
  booth.locked = false;
  return "unlocked";
}

// 응답(progress.daily)에 싣는 모양: 들고 있는 스탬프(표시 순서) · 잠긴 부스 · 부스별 틀린 횟수
export const rallyHeld = (state) => STAMP_RALLY_IDS.filter((id) => state.booths[id]?.held);
export const rallyLocked = (state) => STAMP_RALLY_IDS.filter((id) => state.booths[id]?.locked);
export const rallyTries = (state) => Object.fromEntries(STAMP_RALLY_IDS.filter((id) => state.booths[id]?.wrong > 0).map((id) => [id, state.booths[id].wrong]));

// 받은 스탬프 목록에서 표시 순서상 아직 안 받은 첫 건물 id(모두 받았으면 null)
export const nextRallyStop = (stamps = []) => STAMP_RALLY_IDS.find((id) => !stamps.includes(id)) ?? null;
export const rallyComplete = (stamps = []) => STAMP_RALLY_IDS.every((id) => stamps.includes(id));
