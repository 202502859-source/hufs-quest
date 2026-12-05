import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";
import {
  applyCampusNotice,
  campusNoticeText,
  evidenceHasGlobal,
  globalOnlyNotice,
  isGlobalOnlyQuestion,
  mentionsGlobalCampus,
  pickNoticePage,
  stripGlobalSentences,
} from "../api/_lib/campusNotice.js";

// 실제 조각 모양(data/chunks.json): [서울] 표시 조각 · 머리글에 서울캠퍼스가 있는 표 정리 조각 · 표시 없는 조각
const GRAD_URL = "https://www.hufs.ac.kr/hufs/11373/subview.do";
const GRAD_SEOUL = { id: "11373-01", title: "졸업이수학점", page: "졸업이수학점", url: GRAD_URL, text: "[서울] [졸업이수학점 > 서울캠퍼스 2025학년도 이후 입학생 졸업학점 배분표] 이중전공 | 42 | 42 | 126" };
const GRAD_TABLE = { id: "11373-t01", title: "졸업이수학점", page: "졸업이수학점", url: GRAD_URL, text: "[졸업이수학점 > 서울캠퍼스 2025학년도 이후 입학생 졸업학점 배분표] 이중전공을 하는 학생의 졸업학점은 126학점이며" };
const GRAD_REQ = { id: "11390-01", title: "졸업", page: "졸업", url: "https://www.hufs.ac.kr/hufs/11390/subview.do", text: "[졸업 > 졸업에 필요한 요건] 8회 이상 등록, 총 평점평균 2.00 이상" };
const GRAD_CONTACT = { id: "11390-05", title: "졸업", page: "졸업", url: "https://www.hufs.ac.kr/hufs/11390/subview.do", text: "[졸업 > 문의] 서울 학사종합지원센터 TEL : 02-2173-2130 글로벌 학사종합지원센터 TEL : 031-330-4027" };
const CERT_PLACE = { id: "11304-02", title: "증명서", page: "증명서", url: "https://www.hufs.ac.kr/hufs/11304/subview.do", text: "[증명서 > 증명서를 발급하는 곳] 서울캠퍼스 원스톱서비스센터: 국제학사 1층 114호 글로벌캠퍼스 원스톱서비스센터: 학생회관" };
const DORM = { id: "11314-01", title: "GLOBAL HALL(서울)", page: "GLOBAL HALL(서울)", url: "https://www.hufs.ac.kr/hufs/11314/subview.do", text: "[GLOBAL HALL(서울) > 입사] 글로벌홀 입사 신청은 학기 전에 합니다." };
const CALENDAR = { id: "calendar:2027-1:registration", title: "학사일정 바로 찾기", url: "https://www.hufs.ac.kr/hufs/11360/subview.do", text: "[학사일정 바로 찾기] 2027학년도 1학기 > 02.10 ~ 02.12: 수강신청", method: "calendar" };

// ───── 질문 판별 ─────

test("글로벌캠퍼스 판별: 글로벌 · 글캠 · Global Campus는 캠퍼스, 글로벌홀 · 교양 · 학과 이름은 아님", () => {
  for (const q of ["글로벌캠퍼스 졸업학점", "글로벌 캠퍼스 수강신청", "글캠 수강신청 언제야", "글로벌은 몇 학점이야", "graduation credits at Global Campus", "용인캠퍼스 셔틀"]) {
    assert.equal(mentionsGlobalCampus(q), true, q);
  }
  for (const q of ["졸업학점", "글로벌홀 입사 언제야", "GLOBAL HALL 기숙사비", "글로벌 의사소통 몇 학점이야", "글로벌스포츠산업학부 전공", "성적증명서 어디서 발급받아"]) {
    assert.equal(mentionsGlobalCampus(q), false, q);
  }
});

test("1번 대상: 글로벌만 있고 서울이 없는 질문만(서울 · 글로벌 둘 다면 아님)", () => {
  assert.equal(isGlobalOnlyQuestion("글로벌캠퍼스 졸업학점 몇 학점이야"), true);
  assert.equal(isGlobalOnlyQuestion("글캠 수강신청 언제야"), true);
  assert.equal(isGlobalOnlyQuestion("graduation credits at Global Campus"), true);
  assert.equal(isGlobalOnlyQuestion("서울이랑 글로벌 졸업학점 차이"), false);
  assert.equal(isGlobalOnlyQuestion("Seoul vs Global Campus graduation credits"), false);
  assert.equal(isGlobalOnlyQuestion("졸업학점"), false);
  assert.equal(isGlobalOnlyQuestion("성적증명서 어디서 발급받아"), false);
});

// ───── 1번: 글로벌만 물으면 안내만 ─────

test("1번: 글로벌캠퍼스만 물으면 안내 문장 + 안내 링크 한 줄만(서울 숫자 없음)", () => {
  const out = globalOnlyNotice("글로벌캠퍼스 졸업학점 몇 학점이야", [GRAD_REQ, GRAD_TABLE, GRAD_SEOUL], "ko");
  assert.equal(out.answer, "이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [졸업이수학점] 페이지에서 확인하세요.");
  assert.deepEqual(out.sources, [{ title: "졸업이수학점", url: GRAD_URL, campus: true }]);
  assert.doesNotMatch(out.answer, /126/);
});

test("1번: 영어 질문은 영어 안내", () => {
  const out = globalOnlyNotice("graduation credits at Global Campus", [GRAD_SEOUL], "en");
  assert.equal(out.answer, "This guide is based on the Seoul Campus. For the Global Campus, please check the [졸업이수학점] page on the university website.");
  assert.equal(out.sources[0].campus, true);
});

test("1번: 근거가 학사일정 바로 찾기면 링크 이름은 학교 페이지 이름 '학사일정'", () => {
  const out = globalOnlyNotice("글캠 수강신청 언제야", [CALENDAR, GRAD_REQ], "ko");
  assert.match(out.answer, /\[학사일정\] 페이지에서/);
  assert.deepEqual(out.sources, [{ title: "학사일정", url: CALENDAR.url, campus: true }]);
});

test("1번: 근거 글로벌 내용과 상관없이 질문만 보고 판단, 대상이 아니면 null", () => {
  assert.ok(globalOnlyNotice("글로벌캠퍼스 증명서 어디서 떼", [CERT_PLACE], "ko"));
  assert.equal(globalOnlyNotice("졸업학점", [GRAD_SEOUL], "ko"), null);
  assert.equal(globalOnlyNotice("서울 글로벌 졸업학점 비교", [GRAD_SEOUL], "ko"), null);
});

test("1번: 주소 있는 근거가 없으면 페이지 이름 없이 안내, 링크 없음", () => {
  const out = globalOnlyNotice("글캠 졸업학점", [{ title: "x", text: "y" }], "ko");
  assert.equal(out.answer, "이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지에서 확인하세요.");
  assert.deepEqual(out.sources, []);
  assert.equal(campusNoticeText("", "en"), "This guide is based on the Seoul Campus. For the Global Campus, please check the university website.");
});

// ───── 링크 고르기 ─────

test("링크 고르기: 쓴 근거 중 [서울] 표시 조각의 페이지가 먼저", () => {
  const docs = [GRAD_REQ, GRAD_SEOUL];
  assert.deepEqual(pickNoticePage(docs, "평점 2.00 이상 [1]. 126학점 [2]."), { title: "졸업이수학점", url: GRAD_URL });
});

test("링크 고르기: 머리글에 서울캠퍼스가 있는 표 정리 조각도 [서울] 조각으로 봄", () => {
  assert.deepEqual(pickNoticePage([GRAD_REQ, GRAD_TABLE], "[1] [2]"), { title: "졸업이수학점", url: GRAD_URL });
});

test("링크 고르기: 쓴 근거에 [서울] 조각이 없으면 쓴 근거 중 가장 앞(관련 높은) 페이지 — 안 쓴 [서울] 조각은 고르지 않음", () => {
  const docs = [GRAD_SEOUL, GRAD_REQ, CERT_PLACE];
  assert.deepEqual(pickNoticePage(docs, "요건입니다. [2] 장소입니다. [3]"), { title: "졸업", url: GRAD_REQ.url });
});

test("링크 고르기: 인용 번호가 없으면 근거 전체에서, 주소 없는 근거는 건너뜀", () => {
  assert.deepEqual(pickNoticePage([{ title: "주소 없음", text: "[서울] x" }, GRAD_REQ, GRAD_SEOUL], ""), { title: "졸업이수학점", url: GRAD_URL });
  assert.deepEqual(pickNoticePage([GRAD_REQ], ""), { title: "졸업", url: GRAD_REQ.url });
  assert.equal(pickNoticePage([], ""), null);
});

// ───── 문장 지우기 ─────

test("문장 지우기: 따로 떨어진 글로벌캠퍼스 문장을 통째로 지움(인용 번호 포함)", () => {
  const { text, removed } = stripGlobalSentences("졸업에 필요한 학점은 126학점입니다. [1] 글로벌캠퍼스는 별도의 기준이 있으니 담당 부서에 확인해 주세요. [1]");
  assert.equal(text, "졸업에 필요한 학점은 126학점입니다. [1]");
  assert.equal(removed, 1);
});

test("문장 지우기: 쉼표로 이어진 글로벌 절만 지우고 앞 절(서울 답)은 문장으로 닫음", () => {
  assert.equal(stripGlobalSentences("서울캠퍼스 기준 졸업학점은 126학점이며, 글로벌캠퍼스는 별도로 확인해야 합니다 [1].").text, "서울캠퍼스 기준 졸업학점은 126학점입니다. [1]");
  assert.equal(stripGlobalSentences("졸업학점은 126학점이고 글로벌캠퍼스는 학과별로 다릅니다. [1][2]").text, "졸업학점은 126학점입니다. [1][2]");
  assert.equal(stripGlobalSentences("The Seoul Campus requires 126 credits and the Global Campus requires a different number. [1]").text, "The Seoul Campus requires 126 credits. [1]");
});

test("문장 지우기: 글로벌 절 뒤의 절은 서울을 말할 때만 남김('담당 부서에 문의'는 지움)", () => {
  assert.equal(stripGlobalSentences("글로벌캠퍼스의 경우, 담당 부서에 문의하세요.").text, "");
  assert.equal(stripGlobalSentences("Graduation requires 126 credits [1]. For the Global Campus, please check with the office.").text, "Graduation requires 126 credits [1].");
  assert.equal(stripGlobalSentences("글로벌캠퍼스는 학과별로 다르고, 서울캠퍼스는 126학점입니다. [1]").text, "서울캠퍼스는 126학점입니다. [1]");
});

test("문장 지우기: 소수점(2.00)에서 문장을 자르지 않고, 줄바꿈 · 글로벌홀은 그대로", () => {
  assert.equal(stripGlobalSentences("평점 2.00 이상이어야 합니다. [2] 글로벌캠퍼스는 다를 수 있어요.").text, "평점 2.00 이상이어야 합니다. [2]");
  assert.equal(stripGlobalSentences("첫째 답입니다. [1]\n\n글로벌캠퍼스는 찾지 못했어요.\n둘째 답입니다. [2]").text, "첫째 답입니다. [1]\n\n둘째 답입니다. [2]");
  assert.deepEqual(stripGlobalSentences("글로벌홀 입사 신청은 학기 전입니다. [1]"), { text: "글로벌홀 입사 신청은 학기 전입니다. [1]", removed: 0 });
});

// ───── 2번 · 3번 ─────

test("2번: 질문에 없고 근거에도 글로벌이 없는데 답에 글로벌 문장 → 지우고 끝에 안내 + 링크", () => {
  const out = applyCampusNotice({
    question: "졸업학점",
    answer: "이중전공을 하는 학생의 졸업학점은 126학점입니다. [1] 글로벌캠퍼스는 별도로 확인이 필요하니 담당 부서에 문의해 주세요.",
    docs: [GRAD_SEOUL, GRAD_REQ],
    lang: "ko",
  });
  assert.equal(out.answer, "이중전공을 하는 학생의 졸업학점은 126학점입니다. [1]\n이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [졸업이수학점] 페이지에서 확인하세요.");
  assert.deepEqual(out.links, [{ title: "졸업이수학점", url: GRAD_URL, campus: true }]);
  assert.equal(out.noticeOnly, false);
  assert.deepEqual(out.log, { campusNotice: "stripped", campusStripped: 1 });
});

test("2번: 질문에 서울 · 글로벌이 둘 다 있으면(근거에 글로벌 없음) 서울 답 + 안내", () => {
  const out = applyCampusNotice({ question: "서울캠퍼스랑 글로벌캠퍼스 졸업학점 차이", answer: "서울캠퍼스 졸업학점은 126학점입니다. [1]", docs: [GRAD_SEOUL], lang: "ko" });
  assert.equal(out.answer, "서울캠퍼스 졸업학점은 126학점입니다. [1]\n이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [졸업이수학점] 페이지에서 확인하세요.");
  assert.equal(out.links.length, 1);
  assert.deepEqual(out.log, { campusNotice: "appended" });
});

test("2번: 답 전체가 글로벌 문장이면 안내만 남고 noticeOnly", () => {
  const out = applyCampusNotice({ question: "졸업학점", answer: "글로벌캠퍼스는 담당 부서에 확인해 주세요.", docs: [GRAD_SEOUL], lang: "en" });
  assert.equal(out.noticeOnly, true);
  assert.equal(out.answer, campusNoticeText("졸업이수학점", "en"));
});

test("2번: 근거의 '글로벌'이 글로벌홀(서울 기숙사)뿐이면 글로벌 내용으로 보지 않음", () => {
  assert.equal(evidenceHasGlobal([DORM]), false);
  const out = applyCampusNotice({ question: "기숙사 입사", answer: "글로벌홀 입사는 학기 전입니다. [1] 글로벌캠퍼스 기숙사는 따로 확인하세요.", docs: [DORM], lang: "ko" });
  assert.match(out.answer, /^글로벌홀 입사는 학기 전입니다\. \[1\]\n이 안내는 서울캠퍼스 기준이에요/);
});

test("3번: 근거 조각에 글로벌 내용이 실제로 있으면 답 그대로(증명서 발급 장소 · 문의처)", () => {
  const answer = "서울캠퍼스는 국제학사 1층 114호, 글로벌캠퍼스는 학생회관 원스톱서비스센터에서 발급합니다. [1]";
  assert.deepEqual(applyCampusNotice({ question: "성적증명서 어디서 발급받아", answer, docs: [CERT_PLACE], lang: "ko" }), { answer, links: [], noticeOnly: false, log: {} });
  assert.equal(evidenceHasGlobal([GRAD_SEOUL, GRAD_CONTACT]), true);
  assert.equal(applyCampusNotice({ question: "서울 글로벌 졸업 문의", answer: "x [1]", docs: [GRAD_CONTACT] }).answer, "x [1]");
});

test("글로벌 문장이 없고 쓴 근거에 [서울] 표시 조각도 없으면 그대로(캠퍼스 구분이 없는 페이지)", () => {
  const answer = "졸업하려면 8회 이상 등록해야 합니다. [1]";
  assert.deepEqual(applyCampusNotice({ question: "졸업 요건", answer, docs: [GRAD_REQ] }), { answer, links: [], noticeOnly: false, log: {} });
});

// ───── 4번(12/3): 캠퍼스를 말하지 않은 질문 + 쓴 근거에 [서울] 표시 조각 → 안내 항상 ─────

const GRAD_NOTICE = "이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [졸업이수학점] 페이지에서 확인하세요.";
const DOUBLE_MAJOR = { id: "11371-02", title: "이중전공", page: "이중전공", url: "https://www.hufs.ac.kr/hufs/11371/subview.do", text: "[이중전공 > 신청자격] 1학년 과정을 마친 학생은 이중전공을 신청할 수 있습니다." };
const DORM_SEOUL = { id: "11314-03", title: "GLOBAL HALL(서울)", page: "GLOBAL HALL(서울)", url: "https://www.hufs.ac.kr/hufs/11314/subview.do", text: "[서울] [GLOBAL HALL(서울) > 입사 신청방법] 학교 홈페이지 → 대학생활 → 민원센터 → 기숙사(서울캠퍼스)" };
const PHONE_SEOUL = { id: "11159-02", title: "서울", page: "서울", url: "https://www.hufs.ac.kr/hufs/11159/subview.do", text: "[서울] [서울 > 캠퍼스 생활전화 안내 서울캠퍼스(02-2173- )] PC A/S | 2240" };
const PARKING_SEOUL = { id: "11323-03", title: "주차시설", page: "주차시설", url: "https://www.hufs.ac.kr/hufs/11323/subview.do", text: "[서울] [주차시설 > 서울캠퍼스 주차장 정기주차 안내 및 유의사항 > 주차 안내사항(공통)] 신규발급은 동원안전시스템에서" };

test("4번: AI가 서울만 말해도 쓴 근거에 [서울] 조각이 있으면 답 끝에 안내 + 링크(졸업이수학점 알려줘)", () => {
  const answer = "2025학년도 이후 입학생이 이중전공을 하면 졸업학점은 126학점입니다. [1]";
  const out = applyCampusNotice({ question: "졸업이수학점 알려줘", answer, docs: [GRAD_SEOUL, GRAD_REQ], lang: "ko" });
  assert.equal(out.answer, `${answer}\n${GRAD_NOTICE}`);
  assert.deepEqual(out.links, [{ title: "졸업이수학점", url: GRAD_URL, campus: true }]);
  assert.equal(out.noticeOnly, false);
  assert.deepEqual(out.log, { campusNotice: "seoul_basis" });
});

test("4번: 머리글에 서울캠퍼스가 있는 표 정리 조각도 [서울] 조각, 영어 질문은 영어 안내", () => {
  const out = applyCampusNotice({ question: "graduation credits", answer: "You need 126 credits [2].", docs: [GRAD_REQ, GRAD_TABLE], lang: "en" });
  assert.equal(out.answer, `You need 126 credits [2].\n${campusNoticeText("졸업이수학점", "en")}`);
  assert.equal(out.links[0].title, "졸업이수학점");
});

test("4번: 쓴 근거가 [서울] 표시 없는 조각뿐이면 그대로 — 안 쓴 [서울] 조각은 보지 않음(이중전공 신청 조건)", () => {
  const answer = "1학년 과정을 마친 학생은 이중전공을 신청할 수 있습니다. [2]";
  const out = applyCampusNotice({ question: "이중전공 신청 조건", answer, docs: [GRAD_SEOUL, DOUBLE_MAJOR], lang: "ko" });
  assert.deepEqual(out, { answer, links: [], noticeOnly: false, log: {} });
});

test("4번: 인용 번호가 없으면 근거 전체에서 [서울] 조각을 찾음(citedSources와 같은 기준)", () => {
  const out = applyCampusNotice({ question: "졸업학점", answer: "졸업학점은 126학점입니다.", docs: [GRAD_REQ, GRAD_SEOUL] });
  assert.equal(out.links[0].title, "졸업이수학점");
  assert.equal(applyCampusNotice({ question: "졸업 요건", answer: "8회 이상 등록입니다.", docs: [GRAD_REQ, DOUBLE_MAJOR] }).links.length, 0);
});

test("4번: 질문에 서울만 있으면 그대로(서울을 물었으니 안내 불필요)", () => {
  const answer = "서울캠퍼스 졸업학점은 126학점입니다. [1]";
  assert.deepEqual(applyCampusNotice({ question: "서울캠퍼스 졸업학점", answer, docs: [GRAD_SEOUL] }), { answer, links: [], noticeOnly: false, log: {} });
});

test("4번: 페이지 이름이 서울 전용(GLOBAL HALL(서울) · 교내전화 '서울')이면 [서울] 표시가 있어도 붙이지 않음, 같은 답에 다른 [서울] 페이지가 있으면 그 페이지", () => {
  const dorm = "입사 신청은 민원센터 기숙사 메뉴에서 합니다. [1]";
  assert.deepEqual(applyCampusNotice({ question: "기숙사 신청 방법", answer: dorm, docs: [DORM_SEOUL] }).links, []);
  assert.deepEqual(applyCampusNotice({ question: "PC 수리 전화", answer: "2240입니다. [1]", docs: [PHONE_SEOUL] }).links, []);
  const out = applyCampusNotice({ question: "기숙사 주차", answer: "기숙사 안내 [1], 주차 안내 [2].", docs: [DORM_SEOUL, PARKING_SEOUL] });
  assert.deepEqual(out.links, [{ title: "주차시설", url: PARKING_SEOUL.url, campus: true }]);
});

// 12/5: 제목에 '서울캠퍼스'가 들어간 서울 전용 문서(data/manual 수강편람 · 건물 안내)는 머리글에 서울캠퍼스가 있어 [서울] 조각으로
// 잡히지만, 같은 문서에 글로벌 기준이 없으므로 안내를 붙이지 않습니다("글로벌캠퍼스 기준은 … [… 서울캠퍼스 수강편람] 페이지" 방지).
const SUGANG_TITLE = "2026학년도 제2학기 서울캠퍼스 수강편람";
const SUGANG_URL = "https://e-book.hufs.ac.kr/src/viewer/main.php?host=main&site=20260727_sugang_h1";
const SUGANG = { id: "sugang2026-2-16", title: SUGANG_TITLE, page: SUGANG_TITLE, url: SUGANG_URL, text: `[${SUGANG_TITLE} > 학점포기 (91p)]\n학점포기는 재학 중 최대 12학점까지 할 수 있다.` };
const BLDG = { id: "bldg-cyber-01", title: "서울캠퍼스 건물 안내", page: "서울캠퍼스 건물 안내", url: "https://www.hufs.ac.kr/hufs/11301/subview.do", text: "[서울캠퍼스 건물 안내 > 사이버관] 사이버관 대강당이 있습니다." };

test("4번(12/5): 제목에 '서울캠퍼스'가 있는 서울 전용 문서(수강편람 · 건물 안내)만 근거면 안내 · 링크를 붙이지 않음", () => {
  const answer = "학점포기는 재학 중 최대 12학점까지 할 수 있습니다. [1]";
  assert.deepEqual(applyCampusNotice({ question: "학점포기 몇 학점까지 돼?", answer, docs: [SUGANG] }), { answer, links: [], noticeOnly: false, log: {} });
  const bldg = "사이버관에 대강당이 있습니다. [1]";
  assert.deepEqual(applyCampusNotice({ question: "사이버관 대강당 있어?", answer: bldg, docs: [BLDG] }), { answer: bldg, links: [], noticeOnly: false, log: {} });
});

test("4번(12/5): 수강편람과 [서울] 표시 웹 페이지를 같이 쓰면 지금처럼 웹 페이지로 안내 + 링크", () => {
  const answer = "학점포기는 12학점까지 [1], 졸업학점은 126학점입니다. [2]";
  const out = applyCampusNotice({ question: "학점포기랑 졸업학점", answer, docs: [SUGANG, GRAD_SEOUL] });
  assert.equal(out.answer, `${answer}\n${GRAD_NOTICE}`);
  assert.deepEqual(out.links, [{ title: "졸업이수학점", url: GRAD_URL, campus: true }]);
  assert.deepEqual(out.log, { campusNotice: "seoul_basis" });
});

test("ask.js 4번(12/5): 수강편람 근거만 쓴 답은 안내 없이 그대로, 출처에 안내 링크 없음", async () => {
  const answer = "학점포기는 재학 중 최대 12학점까지 할 수 있습니다. [1]";
  const { body } = await ask("학점포기 몇 학점까지 돼?", { docs: [SUGANG], answer });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, answer);
  assert.equal(body.sources.some((s) => s.campus), false);
});

test("4번: 안내가 이미 붙어 있으면 링크만 두고 문장은 한 번만", () => {
  const answer = `졸업학점은 126학점입니다. [1]\n${GRAD_NOTICE}`;
  const out = applyCampusNotice({ question: "졸업학점", answer, docs: [GRAD_SEOUL] });
  assert.equal(out.answer, answer);
  assert.equal(out.answer.match(/이 안내는 서울캠퍼스 기준이에요/g).length, 1);
  assert.equal(out.links.length, 1);
  const stripped = applyCampusNotice({ question: "졸업학점", answer: `${answer} 글로벌캠퍼스는 담당 부서에 문의하세요.`, docs: [GRAD_SEOUL] });
  assert.equal(stripped.answer.match(/이 안내는 서울캠퍼스 기준이에요/g).length, 1);
  assert.match(stripped.answer, /^졸업학점은 126학점입니다\. \[1\]\n이 안내는 서울캠퍼스 기준이에요\. 글로벌캠퍼스 기준은/);
  const en = `You need 126 credits [1].\n${campusNoticeText("졸업이수학점", "en")}`;
  assert.equal(applyCampusNotice({ question: "graduation credits", answer: en, docs: [GRAD_SEOUL], lang: "en" }).answer, en);
});

test("4번: 근거에 글로벌 내용이 있으면(3번) 여전히 그대로", () => {
  const answer = "서울은 02-2173-2130입니다. [2]";
  assert.deepEqual(applyCampusNotice({ question: "졸업 문의", answer, docs: [GRAD_SEOUL, GRAD_CONTACT] }), { answer, links: [], noticeOnly: false, log: {} });
});

// ───── api/ask.js 전체 흐름(가짜 fetch) ─────

const ENV = {
  ASK_IP_SALT: "test-salt",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CLOVA_API_KEY: "test-clova-key",
  CHUNKS_RPC: "match_chunks",
};

async function ask(question, { docs, answer, lang = "ko" }) {
  const saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  const savedEval = process.env.ASK_EVAL_TOKEN;
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;
  const calls = { chat: 0, cacheSet: [], logs: [] };
  Object.assign(process.env, ENV);
  delete process.env.ASK_EVAL_TOKEN;
  resetMemoryLimit();
  console.log = (line) => calls.logs.push(line);
  console.error = () => {};
  const json = (body) => ({ ok: true, status: 200, json: async () => body });
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/rpc/get_answer_cache")) return json([]);
    if (u.endsWith("/rpc/set_answer_cache")) {
      calls.cacheSet.push(JSON.parse(init.body));
      return json(null);
    }
    if (u.endsWith("/rpc/ask_hit")) return json([{ allowed: true, reason: null, retry_after: 0 }]);
    if (u.includes("HCX-DASH-002")) return json({ result: { message: { content: JSON.stringify({ queries: [question] }) } } });
    if (u.includes("/embedding/v2")) return json({ result: { embedding: [0.1, 0.2] } });
    if (u.endsWith("/rpc/match_chunks")) return json(docs.map((d, i) => ({ ...d, similarity: 0.9 - i * 0.01 })));
    if (new URL(u).pathname === "/rest/v1/chunks") return json([]);
    if (u.includes("HCX-005")) {
      calls.chat += 1;
      return json({ result: { message: { content: answer }, finishReason: "stop" } });
    }
    throw new Error(`unexpected fetch ${u}`);
  };
  try {
    const res = {
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await handler({ method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.77" }, body: { question, lang } }, res);
    assert.equal(res.code, 200);
    return { body: res.body, calls };
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
    console.error = originalError;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (savedEval !== undefined) process.env.ASK_EVAL_TOKEN = savedEval;
    resetMemoryLimit();
  }
}

test("ask.js 1번: 글로벌캠퍼스만 물으면 mode campus, 답변 AI(HCX-005)를 부르지 않고 캐시에도 저장하지 않음", async () => {
  const { body, calls } = await ask("글로벌캠퍼스 졸업학점 몇 학점이야", { docs: [GRAD_TABLE, GRAD_REQ], answer: "졸업학점은 126학점입니다. [1]" });
  assert.equal(body.mode, "campus");
  assert.equal(body.answer, "이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [졸업이수학점] 페이지에서 확인하세요.");
  assert.deepEqual(body.sources, [{ title: "졸업이수학점", url: GRAD_URL, campus: true }]);
  assert.equal(body.rewardReceipt, undefined);
  assert.equal(calls.chat, 0);
  assert.deepEqual(calls.cacheSet, []);
  const log = JSON.parse(calls.logs.at(-1));
  assert.equal(log.mode, "campus");
  assert.equal(log.reason, "global_only");
  assert.equal(JSON.stringify(log).includes("글로벌"), false); // 질문 내용은 로그에 남기지 않음
});

test("ask.js 2번: 근거 없는 글로벌 문장을 지우고 안내를 붙이며, 출처 맨 위 안내 링크 + 인용 출처, 캐시에는 고친 답 그대로", async () => {
  const { body, calls } = await ask("졸업학점", {
    docs: [GRAD_SEOUL, GRAD_REQ],
    answer: "이중전공을 하는 학생의 졸업학점은 126학점입니다. [1] 글로벌캠퍼스는 별도로 확인이 필요하니 담당 부서에 문의해 주세요. [2]",
  });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, "이중전공을 하는 학생의 졸업학점은 126학점입니다. [1]\n이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지 [졸업이수학점] 페이지에서 확인하세요.");
  assert.deepEqual(body.sources.map((s) => [s.title, Boolean(s.campus), s.refs ?? null]), [["졸업이수학점", true, null], ["졸업이수학점", false, [1]]]);
  assert.equal(calls.cacheSet.length, 1);
  assert.equal(calls.cacheSet[0].p_answer, body.answer);
  assert.deepEqual(calls.cacheSet[0].p_sources, body.sources);
  assert.equal(JSON.parse(calls.logs.at(-1)).campusNotice, "stripped");
});

test("ask.js 3번: 근거에 글로벌 내용이 있으면 답 · 출처 그대로(안내 없음)", async () => {
  const answer = "서울캠퍼스는 국제학사 1층 114호, 글로벌캠퍼스는 학생회관 원스톱서비스센터에서 발급합니다. [1]";
  const { body } = await ask("성적증명서 어디서 발급받아", { docs: [CERT_PLACE], answer });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, answer);
  assert.equal(body.sources.some((s) => s.campus), false);
});

test("ask.js 4번: 졸업이수학점 알려줘 → AI가 서울만 말해도 안내 + 출처 맨 위 링크, 캐시에도 안내가 붙은 답", async () => {
  const { body, calls } = await ask("졸업이수학점 알려줘", { docs: [GRAD_SEOUL, GRAD_REQ], answer: "이중전공을 하는 학생의 졸업학점은 126학점입니다. [1]" });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, `이중전공을 하는 학생의 졸업학점은 126학점입니다. [1]\n${GRAD_NOTICE}`);
  assert.deepEqual(body.sources.map((s) => [s.title, Boolean(s.campus), s.refs ?? null]), [["졸업이수학점", true, null], ["졸업이수학점", false, [1]]]);
  assert.equal(calls.cacheSet.length, 1);
  assert.equal(calls.cacheSet[0].p_answer, body.answer);
  assert.equal(JSON.parse(calls.logs.at(-1)).campusNotice, "seoul_basis");
});

test("ask.js 4번: [서울] 표시 없는 근거(이중전공)는 답 · 출처 그대로", async () => {
  const answer = "1학년 과정을 마친 학생은 이중전공을 신청할 수 있습니다. [1]";
  const { body } = await ask("이중전공 신청 조건", { docs: [DOUBLE_MAJOR], answer });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, answer);
  assert.equal(body.sources.some((s) => s.campus), false);
});

test("ask.js 영어: graduation credits at Global Campus → 영어 안내만", async () => {
  const { body, calls } = await ask("graduation credits at Global Campus", { docs: [GRAD_SEOUL], answer: "126 credits [1]." });
  assert.equal(body.mode, "campus");
  assert.match(body.answer, /^This guide is based on the Seoul Campus\./);
  assert.equal(calls.chat, 0);
});
