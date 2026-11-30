// 캠퍼스 스탬프 랠리(일일 퀘스트)의 대상 건물과 부스 문제 은행입니다. 서버(api/quiz-answer.js)와 화면이 같이 씁니다.
// 이 파일에는 브라우저 전용 코드를 넣지 않습니다. 부스 · 팻말 좌표는 화면 쪽(src/data/stampRallySpots.js)에 있습니다.
//
// 문제 규칙(11/27 PM 결정: 이종헌) — tests/stampRally.test.js가 확인합니다.
// - 문제 · 정답 · 오답 보기는 모두 src/data/buildingInfo.js의 시설 안내 내용에서만 가져옵니다(지어내지 않음).
// - 정답은 그 건물 시설 안내 화면에 보이는 글자 그대로, 오답 보기는 "다른 건물"의 시설 안내에 실제로 있는 글자입니다.
//   예외 1: 층 문제(kind: "floor")는 보기 3개가 모두 그 건물 시설 안내에 실제로 나오는 층 값(floor)이고, 정답은 근거 항목의 floor 그대로입니다.
//   예외 2(11/30 결정: 이종헌): 어려움(level: "hard") 문제만 같은 건물의 헷갈리는 시설 · 호실을 오답으로 씁니다(예: 603호 · 604호 · 605호).
//     쉬움 · 보통 문제에 같은 건물 오답이 들어가면 테스트가 실패합니다.
// - 난이도(level): easy(한 가지 사실) · medium(용도와 시설 묶기) · hard(같은 건물의 헷갈리는 시설 구분).
//   건물당 쉬움 3 · 보통 3 · 어려움 2(8문제), 인문과학관만 2 · 2 · 2(6문제, 공식 출처 시설이 7곳뿐이라 같은 시설을 두 번 묻지 않음). 모두 30문제.
// - 기존 12문제(library-1~3 · union-1~3 · main-1~3 · humanities-1~3)의 id · 내용은 바꾸지 않습니다(이미 푼 기록과 연결).
// - 문제 속 따옴표 글귀는 근거 항목의 "하는 일"(does) 또는 "주요 기능"(details) 한 줄에 글자 그대로 있어야 합니다.
// - 잘 안 바뀌는 정보만(사무실 이름 · 하는 일 · 층 · 호실). 운영시간 · 전화번호 · 이메일은 쓰지 않습니다.
// - 출처가 외부 참고(SOURCES의 kind: "external")인 항목은 문제 · 정답 · 오답 보기에 쓰지 않습니다.
// - 각 문제의 basis: 정답이 적힌 곳(BUILDING_INFO[건물].offices의 이름 · 칸)과 그 줄의 출처 키(SOURCES).
//   출처 링크는 buildingInfo.js SOURCES[키].url 입니다.

// 표시 순서. label은 도장 안에 찍히는 약칭입니다.
export const STAMP_RALLY_STOPS = [
  { buildingId: "library", label: { ko: "도서관", en: "Library" } },
  { buildingId: "union", label: { ko: "학생회관", en: "Union" } },
  { buildingId: "main", label: { ko: "본관", en: "Main" } },
  { buildingId: "humanities", label: { ko: "인문", en: "Human." } },
];

export const STAMP_RALLY_IDS = STAMP_RALLY_STOPS.map((stop) => stop.buildingId);
export const isRallyStop = (buildingId) => STAMP_RALLY_IDS.includes(buildingId);

// 보기 한 줄: text(화면 글자, 영어 이름이 없는 곳은 시설 안내 화면처럼 한국어 이름), from(그 글자가 있는 건물 id)
const opt = (ko, en, from) => ({ text: { ko, en: en ?? ko }, from });

/*
 * 건물마다 3지선다 후보 8개(인문과학관 6개). answer는 options에서 정답의 번호(0부터)입니다.
 * 새 문제의 근거 원문 · 쪽수는 docs/booth-facilities-check.md에 표로 있습니다.
 * 출처 링크(SOURCES): libFloor https://lib.hufs.ac.kr/service/facility/floor · phone https://www.hufs.ac.kr/hufs/11159/subview.do
 *   lifeguide2026 https://www.hufs.ac.kr/hufs/11415/subview.do · cert https://www.hufs.ac.kr/hufs/11304/subview.do
 *   counseling https://sccs.hufs.ac.kr/ · iei https://iei.hufs.ac.kr/ · ois https://ois.hufs.ac.kr/ois/index.do
 *   welfare https://www.hufs.ac.kr/hufs/11316/subview.do · parking https://www.hufs.ac.kr/hufs/11323/subview.do
 *   rental https://www.hufs.ac.kr/hufs/11321/subview.do · access https://www.hufs.ac.kr/hufs/11308/subview.do
 *   libHours https://lib.hufs.ac.kr/service/facility/hours
 */
export const STAMP_RALLY_QUESTIONS = {
  library: [
    {
      // 근거: library.offices "학술정보팀 정보봉사파트"(3F) does "자료 대출 · 반납, 이용자 정보서비스" — 출처 libFloor · libHours · lifeguide2026
      id: "library-1",
      level: "medium",
      question: { ko: "도서관에서 '자료 대출 · 반납, 이용자 정보서비스'를 맡는 곳은?", en: "Which Library office handles 'Book loans and returns, user information services'?" },
      options: [opt("원스톱서비스센터", "One-Stop Service Center", "union"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 1,
      basis: { office: "학술정보팀 정보봉사파트", field: "name · does", src: ["libFloor", "libHours", "lifeguide2026"] },
    },
    {
      // 근거: library.offices "그룹스터디룸"(1F) does "16실(4 · 6 · 8 · 12인실), 예약 후 이용" — 출처 libFloor · libHours
      id: "library-2",
      level: "medium",
      question: { ko: "도서관 1층에서 '예약 후 이용'하는 시설은?", en: "Which facility on the Library's 1st floor has 'booking required'?" },
      options: [opt("그룹스터디룸", "Group study rooms", "library"), opt("보건실", "Health room", "union"), opt("우편취급국", "Post office", "humanities")],
      answer: 0,
      basis: { office: "그룹스터디룸", field: "name · floor · does", src: ["libFloor", "libHours"] },
    },
    {
      // 근거: library.offices "학술연구자료실"(4F) — 출처 phone · libHours · lifeguide2026
      id: "library-3",
      level: "easy",
      question: { ko: "도서관 4층에 있는 자료실은?", en: "Which collection is on the Library's 4th floor?" },
      options: [opt("장학팀", "Scholarship Support Team", "union"), opt("정보시스템팀", "Information Systems Team", "main"), opt("학술연구자료실", "Research collection", "library")],
      answer: 2,
      basis: { office: "학술연구자료실", field: "name · floor", src: ["phone", "libHours", "lifeguide2026"] },
    },
    {
      // 근거: library.offices "휴플레이스" floor "2F"(2층에만 나옴) — 출처 lifeguide2026 · libHours · libFloor
      // 층 문제(kind: "floor"): 보기는 도서관 시설 안내에 실제로 나오는 층 값
      id: "library-4",
      level: "easy",
      kind: "floor",
      question: { ko: "휴플레이스는 도서관 몇 층에 있나요?", en: "Which floor of the Library is Hyu Place (lounge) on?" },
      options: [opt("2층", "2F", "library"), opt("4층", "4F", "library"), opt("6층", "6F", "library")],
      answer: 0,
      basis: { office: "휴플레이스", field: "floor", src: ["lifeguide2026", "libHours", "libFloor"] },
    },
    {
      // 근거: library.offices "고시 연구실(603~608호)" 하위 "CPA시험 연구실(한림정)" room "606호" — 출처 lifeguide2026
      id: "library-5",
      level: "easy",
      question: { ko: "CPA시험 연구실(한림정)은 몇 호에 있나요?", en: "Which room is the CPA exam study room (Hallimjeong) in?" },
      options: [opt("606호", "Room 606", "library"), opt("114호", "Room 114", "union"), opt("303호", "Room 303", "main")],
      answer: 0,
      basis: { office: "CPA시험 연구실(한림정)", field: "room", src: ["lifeguide2026"] },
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
      // 근거: library.offices "고시 연구실(603~608호)" 하위 "국립외교원시험 연구실" room "603호", does "외교관후보자 선발시험 준비" — 출처 lifeguide2026
      // 어려움: 오답은 같은 건물의 옆 연구실(604호 임용고시 · 605호 행정고시)
      id: "library-7",
      level: "hard",
      question: { ko: "'외교관후보자 선발시험 준비'를 하는 연구실은 몇 호인가요?", en: "Which room is the study room for 'preparation for the diplomat candidate selection exam'?" },
      options: [opt("604호", "Room 604", "library"), opt("605호", "Room 605", "library"), opt("603호", "Room 603", "library")],
      answer: 2,
      basis: { office: "국립외교원시험 연구실", field: "room · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: library.offices "제1자유열람실" floor "5F" — 출처 libFloor · libHours
      // 어려움: 오답은 같은 건물의 다른 층 열람실(제2 = 2층, 제4 = 4층)
      id: "library-8",
      level: "hard",
      question: { ko: "도서관 5층에 있는 열람실은?", en: "Which reading room is on the Library's 5th floor?" },
      options: [opt("제2자유열람실", "Reading Room 2", "library"), opt("제1자유열람실", "Reading Room 1", "library"), opt("제4자유열람실", "Reading Room 4", "library")],
      answer: 1,
      basis: { office: "제1자유열람실", field: "name · floor", src: ["libFloor", "libHours"] },
    },
  ],
  union: [
    {
      // 근거: union.offices "원스톱서비스센터"(114호) does "증명서 발급" — 출처 cert · lifeguide2026
      id: "union-1",
      level: "medium",
      question: { ko: "국제학사 및 학생회관에서 '증명서 발급'을 맡는 곳은?", en: "Which office in GlobeeDorm & Student Union handles 'Certificates'?" },
      options: [opt("교육혁신원", "Institute for Educational Innovation", "main"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library"), opt("원스톱서비스센터", "One-Stop Service Center", "union")],
      answer: 2,
      basis: { office: "원스톱서비스센터", field: "name · does", src: ["cert", "lifeguide2026"] },
    },
    {
      // 근거: union.offices "학생상담센터" room "345호" — 출처 counseling · phone · lifeguide2026
      id: "union-2",
      level: "easy",
      question: { ko: "학생상담센터는 몇 호에 있나요?", en: "Which room is the Student Counseling Center in?" },
      options: [opt("345호", "Room 345", "union"), opt("303호", "Room 303", "main"), opt("104호", "Room 104", "humanities")],
      answer: 0,
      basis: { office: "학생상담센터", field: "room", src: ["counseling", "phone", "lifeguide2026"] },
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
      // 근거: union.offices "시너지플레이스" floor "3F"(3층에만 나옴) — 출처 rental
      // 층 문제(kind: "floor"): 보기는 국제학사 및 학생회관 시설 안내에 실제로 나오는 층 값
      id: "union-4",
      level: "easy",
      kind: "floor",
      question: { ko: "시너지플레이스는 국제학사 및 학생회관 몇 층에 있나요?", en: "Which floor of GlobeeDorm & Student Union is Synergy Place on?" },
      options: [opt("1층", "1F", "union"), opt("3층", "3F", "union"), opt("4층", "4F", "union")],
      answer: 1,
      basis: { office: "시너지플레이스", field: "floor", src: ["rental"] },
    },
    {
      // 근거: union.offices "창업인재양성센터" room "119호" — 출처 lifeguide2026
      id: "union-5",
      level: "easy",
      question: { ko: "창업인재양성센터는 몇 호에 있나요?", en: "Which room is the Entrepreneurship Education Center in?" },
      options: [opt("303호", "Room 303", "main"), opt("104호", "Room 104", "humanities"), opt("119호", "Room 119", "union")],
      answer: 2,
      basis: { office: "창업인재양성센터", field: "room", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "진로취업 상담실"(122-1~6호) does "1:1 진로 · 취업 상담" — 출처 lifeguide2026
      id: "union-6",
      level: "medium",
      question: { ko: "국제학사 및 학생회관에서 '1:1 진로 · 취업 상담'을 하는 곳은?", en: "Where in GlobeeDorm & Student Union can you get 'one-on-one career and job counseling'?" },
      options: [opt("진로취업 상담실", "Career counseling rooms", "union"), opt("그룹스터디룸", "Group study rooms", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 0,
      basis: { office: "진로취업 상담실", field: "name · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "인권센터" room "346호", does "인권침해 상담 · 사건 처리, 폭력예방교육" — 출처 lifeguide2026
      // 어려움: 오답은 같은 건물의 다른 호실(345호 학생상담센터 · 101호 학생지원팀 · 장애학생지원센터)
      id: "union-7",
      level: "hard",
      question: { ko: "'인권침해 상담 · 사건 처리'를 맡는 곳은 몇 호인가요?", en: "Which room handles 'human rights counseling and case handling'?" },
      options: [opt("345호", "Room 345", "union"), opt("346호", "Room 346", "union"), opt("101호", "Room 101", "union")],
      answer: 1,
      basis: { office: "인권센터", field: "room · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: union.offices "학생지원팀"(101호) does "학생자치기구 · 동아리 활동 지원, 행사 승인" — 출처 lifeguide2026 · phone
      // 어려움: 오답은 같은 건물의 다른 팀(국제학사 운영팀 = 기숙사 입사, 장학팀 = 장학금 · 학자금 대출). 11/30 종헌: 동아리연합회는 정답처럼 읽혀 뺌
      id: "union-8",
      level: "hard",
      question: { ko: "국제학사 및 학생회관에서 학생자치기구의 '행사 승인'을 맡는 곳은?", en: "Which office in GlobeeDorm & Student Union handles 'event approval' for student bodies?" },
      options: [opt("국제학사 운영팀", "GlobeeDorm Office", "union"), opt("장학팀", "Scholarship Support Team", "union"), opt("학생지원팀", "Student Affairs Team", "union")],
      answer: 2,
      basis: { office: "학생지원팀", field: "name · does", src: ["lifeguide2026", "phone"] },
    },
  ],
  main: [
    {
      // 근거: main.offices "교육혁신원" room "303호" — 출처 iei · lifeguide2026
      // 근거: main.offices "KFL학부" floor "9F"(학과(부) 사무실 2곳, 9층에만 나옴) — 출처 lifeguide2026
      // 층 문제(kind: "floor"): 보기는 본관 시설 안내에 실제로 나오는 층 값(1F · 4F · 9F), 오답도 같은 건물의 실제 층
      id: "main-1",
      level: "easy",
      kind: "floor",
      question: { ko: "KFL학부 사무실은 본관 몇 층에 있나요?", en: "Which floor of the Main Building is the KFL Division office on?" },
      options: [opt("1층", "1F", "main"), opt("9층", "9F", "main"), opt("4층", "4F", "main")],
      answer: 1,
      basis: { office: "KFL학부", field: "floor", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices "정보시스템팀"(446호) does "학사·행정 정보시스템 운영" — 출처 ois
      id: "main-2",
      level: "medium",
      question: { ko: "본관에서 '학사·행정 정보시스템 운영'을 맡는 곳은?", en: "Which office in the Main Building 'runs academic and administrative information systems'?" },
      options: [opt("정보시스템팀", "Information Systems Team", "main"), opt("장학팀", "Scholarship Support Team", "union"), opt("학술정보팀 정보봉사파트", "Academic Info Team (Information Services)", "library")],
      answer: 0,
      basis: { office: "정보시스템팀", field: "name · does", src: ["ois", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "교육혁신원"(303호) does "교육과정 개선 · 원격교육 지원" — 출처 iei · lifeguide2026
      id: "main-3",
      level: "medium",
      question: { ko: "본관에서 '교육과정 개선 · 원격교육 지원'을 맡는 곳은?", en: "Which office in the Main Building handles 'Curriculum improvement and remote-learning support'?" },
      options: [opt("진로취업지원센터", "Career Development Center", "union"), opt("공공인재개발원", "Public Human Resources Development Institute", "library"), opt("교육혁신원", "Institute for Educational Innovation", "main")],
      answer: 2,
      basis: { office: "교육혁신원", field: "name · does", src: ["iei", "lifeguide2026"] },
    },
    {
      // 근거: main.offices "장비대출실" room "443호" — 출처 rental
      id: "main-4",
      level: "easy",
      question: { ko: "장비대출실은 몇 호에 있나요?", en: "Which room is the Equipment loan room in?" },
      options: [opt("345호", "Room 345", "union"), opt("443호", "Room 443", "main"), opt("104호", "Room 104", "humanities")],
      answer: 1,
      basis: { office: "장비대출실", field: "room", src: ["rental"] },
    },
    {
      // 근거: main.offices 서양어대학(3F) 하위 "스페인어과" room "334호" — 출처 lifeguide2026
      id: "main-5",
      level: "easy",
      question: { ko: "스페인어과 사무실은 몇 호에 있나요?", en: "Which room is the Department of Spanish office in?" },
      options: [opt("334호", "Room 334", "main"), opt("346호", "Room 346", "union"), opt("104호", "Room 104", "humanities")],
      answer: 0,
      basis: { office: "스페인어과", field: "room", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices "iBT FLEX(영어·중국어) 시험장" room "116호", does "iBT-영어, 중국어 시험 시험장소(본교 재적생 대상)" — 출처 lifeguide2026
      id: "main-6",
      level: "medium",
      question: { ko: "본관에서 'iBT-영어, 중국어 시험'을 치르는 시험장은 몇 호인가요?", en: "Which room in the Main Building is the test room for the 'iBT English and Chinese tests'?" },
      options: [opt("121호", "Room 121", "union"), opt("104호", "Room 104", "humanities"), opt("116호", "Room 116", "main")],
      answer: 2,
      basis: { office: "iBT FLEX(영어·중국어) 시험장", field: "room · does", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices 중국학대학(4F) 하위 "중국외교통상학부" room "424호"(4층) — 출처 lifeguide2026
      // 어려움: 오답은 같은 건물 3층의 학과 사무실(중국언어문화학부 311호 · 일본언어문화학부 310호)
      id: "main-7",
      level: "hard",
      question: { ko: "다음 중 본관 4층에 사무실이 있는 학과는?", en: "Which of these departments has its office on the 4th floor of the Main Building?" },
      options: [opt("중국언어문화학부", "Division of Chinese Language, Literature and Culture", "main"), opt("중국외교통상학부", "Division of Chinese Foreign Affairs and Commerce", "main"), opt("일본언어문화학부", "Department of Japanese Language, Literature and Culture", "main")],
      answer: 1,
      basis: { office: "중국외교통상학부", field: "name · floor", src: ["lifeguide2026"] },
    },
    {
      // 근거: main.offices 서양어대학(3F) 하위 "독일어과" room "323호" — 출처 lifeguide2026
      // 어려움: 오답은 같은 건물의 옆 학과 사무실(321호 노어과 · 325호 프랑스어학부)
      id: "main-8",
      level: "hard",
      question: { ko: "독일어과 사무실은 몇 호인가요?", en: "Which room is the Department of German office in?" },
      options: [opt("321호", "Room 321", "main"), opt("323호", "Room 323", "main"), opt("325호", "Room 325", "main")],
      answer: 1,
      basis: { office: "독일어과", field: "room", src: ["lifeguide2026"] },
    },
  ],
  // 인문과학관: 공식 출처 시설이 7곳(학생 식당 · 매점 · 우편취급국 · 문구점 · 복사실 · 주차권 발급 · 대강당)뿐이라 6문제입니다.
  // 2층 대강당은 11/30에 출처를 공식 페이지(access)로 바꿔 문제에 씁니다.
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
      // 근거: humanities.offices "주차권 발급(동원안전시스템)" room "104호", does "주차권 신규 발급" — 출처 parking
      id: "humanities-2",
      level: "easy",
      question: { ko: "인문과학관에서 '주차권 신규 발급'을 하는 곳은 몇 호인가요?", en: "Which room in the Humanities Building issues 'New parking passes'?" },
      options: [opt("104호", "Room 104", "humanities"), opt("114호", "Room 114", "union"), opt("303호", "Room 303", "main")],
      answer: 0,
      basis: { office: "주차권 발급(동원안전시스템)", field: "room · does", src: ["parking"] },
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
      // 근거: humanities.offices "학생 식당"(1F) — 출처 welfare · lifeguide2026
      // 인문과학관은 층이 1 · 2층뿐이라 층 문제(보기 3개)를 만들 수 없어 "어느 건물의 시설인가"로 묻습니다.
      id: "humanities-4",
      level: "easy",
      question: { ko: "다음 중 인문과학관에 있는 시설은?", en: "Which of these is in the Humanities Building?" },
      options: [opt("보건실", "Health room", "union"), opt("학생 식당", "Student cafeteria", "humanities"), opt("스마트플라자", "Smart Plaza", "library")],
      answer: 1,
      basis: { office: "학생 식당", field: "name", src: ["welfare", "lifeguide2026"] },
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
      // 근거: humanities.offices "대강당" floor "2F" — 출처 access(11/30 공식 페이지로 교체)
      // 어려움: 오답은 같은 건물 1층의 시설(우편취급국 · 학생 식당)
      id: "humanities-6",
      level: "hard",
      question: { ko: "인문과학관 2층에 있는 시설은?", en: "Which facility is on the 2nd floor of the Humanities Building?" },
      options: [opt("우편취급국", "Post office", "humanities"), opt("대강당", "Auditorium", "humanities"), opt("학생 식당", "Student cafeteria", "humanities")],
      answer: 1,
      basis: { office: "대강당", field: "name · floor", src: ["access"] },
    },
  ],
};

// "YYYY-MM-DD"(한국 날짜, progressRules.js kstToday) → 1970-01-01부터의 날 수
const dayNumber = (kstDate) => Math.floor(Date.parse(`${kstDate}T00:00:00Z`) / 86_400_000);

// 오늘의 부스 문제. 한국 날짜로만 정해지므로 서버와 화면이 같은 문제를 고릅니다. 날마다 다음 후보로 바뀝니다(8문제면 8일, 6문제면 6일에 한 바퀴).
// 후보가 0개면 null("준비 중"), 1개면 매일 그 문제.
export function boothQuestionFor(buildingId, kstDate) {
  const list = STAMP_RALLY_QUESTIONS[buildingId];
  const stopIndex = STAMP_RALLY_IDS.indexOf(buildingId);
  if (stopIndex < 0 || !list?.length) return null;
  const day = dayNumber(kstDate);
  if (!Number.isFinite(day)) return null;
  return list[(((day + stopIndex) % list.length) + list.length) % list.length];
}

// 채점. choiceIndex가 0 · 1 · 2가 아니거나 문제가 없으면 null.
export function gradeBooth(buildingId, kstDate, choiceIndex) {
  const question = boothQuestionFor(buildingId, kstDate);
  if (!question || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.options.length) return null;
  return choiceIndex === question.answer;
}

// 받은 스탬프 목록에서 표시 순서상 아직 안 받은 첫 건물 id(모두 받았으면 null)
export const nextRallyStop = (stamps = []) => STAMP_RALLY_IDS.find((id) => !stamps.includes(id)) ?? null;
export const rallyComplete = (stamps = []) => STAMP_RALLY_IDS.every((id) => stamps.includes(id));
