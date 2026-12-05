import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";
import {
  curriculumGuide,
  deptHomepage,
  docMatchesUnit,
  filterCurriculumDocs,
  isCurriculumQuestion,
  targetUnit,
  unitKey,
  SHORT_NAMES,
  routeCourses,
  routeGuide,
  routeKey,
  resolveUnit,
  courseDepts,
  chunkGrade,
} from "../api/_lib/deptCurriculum.js";
import COURSES from "../shared/courses2026-seoul.json" with { type: "json" };

// 실제 조각 모양(data/chunks.json · shared/courses2026-seoul.json, 12/5)
const COURSE_TITLE = "2026학년도 서울캠퍼스 학부 전공 개설 강좌(강의시간표)";
const COURSE_URL = "https://wis.hufs.ac.kr/src08/jsp/lecture/LECTURE2020L.jsp";
const LAI_1 = {
  id: "course2026-015",
  title: COURSE_TITLE,
  page: COURSE_TITLE,
  section: "Language & AI융합전공 > 1학년",
  url: COURSE_URL,
  text: `[${COURSE_TITLE} > Language & AI융합전공 > 1학년]\n2026학년도 1학기 개설: Language&AI수학 (Introduction of AI math) 3학점 · 전공필수 / 컴퓨터프로그래밍기초 (Computer Programming Fundamentals) 3학점 · 전공필수\n2026학년도 2학기 개설: Language&AI개론 (Introduction to Language & AI) 3학점 · 전공필수`,
};
const AIMAJOR_CURRI = {
  id: "11262-07",
  title: "AI융합전공",
  page: "AI융합전공",
  section: "교과과정 및 전공교류 과목",
  url: "https://www.hufs.ac.kr/hufs/11262/subview.do",
  text: "[AI융합전공 > 교과과정 및 전공교류 과목]\nAI 융합 교과과정\n학년 | Language & AI 트랙 | Software & AI 트랙 | Business & AI 트랙\n1 | 컴퓨팅사고(교양), 컴퓨터프로그래밍(교양)",
};
const AIMAJOR_INTRO = {
  id: "11262-01",
  title: "AI융합전공",
  page: "AI융합전공",
  section: "개요 및 교육목표",
  url: "https://www.hufs.ac.kr/hufs/11262/subview.do",
  text: "[AI융합전공 > 개요 및 교육목표]\n2학년은 공통 과정을 이수하며, 3학년 진입 시에 다음 트랙 중 하나를 선택해야 한다.",
};
const BAI_CURRI = {
  id: "15032-03",
  title: "Business & AI 전공",
  page: "Business & AI 전공",
  section: "교과과정",
  url: "https://www.hufs.ac.kr/hufs/15032/subview.do",
  text: "[Business & AI 전공 > 교과과정]\n학년 | 교과목명\n2 | Business AI 개론, 비즈니스 애널리틱스 | 비즈니스인공지능수학",
};
const EU_COURSES = {
  id: "11256-04",
  title: "EU전공",
  page: "EU전공",
  section: "EU 융합전공 학점이수 관련 > 이수과목 안내",
  url: "https://www.hufs.ac.kr/hufs/11256/subview.do",
  text: "[EU전공 > EU 융합전공 학점이수 관련 > 이수과목 안내] 유럽 사회와 문화",
};
const PHONE_AIC = { id: "11159-33", title: "서울", page: "서울", section: "AI융합대학", url: "https://www.hufs.ac.kr/hufs/11159/subview.do", text: "[서울 > AI융합대학]\n구분 | 연락처\n학 장 | 2682" };
const GRAD_AIC = {
  id: "11373-t04",
  title: "졸업이수학점",
  page: "졸업이수학점",
  section: "서울캠퍼스 2015~2024학년도 입학생 졸업학점 배분표 > AI융합대학 (표 정리)",
  url: "https://www.hufs.ac.kr/hufs/11373/subview.do",
  text: "[졸업이수학점 > 서울캠퍼스 2015~2024학년도 입학생 졸업학점 배분표] AI융합대학에서 이중전공을 하는 학생의 졸업학점은 134학점이며, 전공 42학점, 이중전공 42학점, 교양 32학점을 이수해야 한다.",
};
const DOUBLE_APPLY = { id: "11384-01", title: "이중전공", page: "이중전공", section: "신청기간 및 방법", url: "https://www.hufs.ac.kr/hufs/11384/subview.do", text: "[이중전공 > 신청기간 및 방법]\n1학년 과정 종료전에 학교 홈페이지 종합정보시스템에서 신청" };

const GUIDE_KO = "공개된 학사 안내에서 찾지 못했어요. 학과별 교육과정은 학과 홈페이지에서 확인하세요.";

// ───── 판별 · 거르기 ─────

test("교육과정 질문 판별: 전공기초 · 전공필수 · 커리큘럼 · N학년 과목은 교육과정, 졸업학점 · 이중전공 신청은 아님", () => {
  for (const q of ["AI융합대학의 전공기초과목 알려줘", "Language & AI융합학부 1학년 전공필수 과목 뭐야?", "독일어과 커리큘럼", "AI융합전공 1학년 과목 알려줘", "Social Science & AI융합학부 1학년 때 듣는 전공 과목 알려줘", "Language & AI융합학부 자연어처리는 몇 학년 과목이야?", "행정학과 3학년 1학기 전공필수 과목 뭐 있어?"]) {
    assert.equal(isCurriculumQuestion(q), true, q);
  }
  for (const q of ["AI융합대학 졸업학점 몇 학점이야?", "이중전공 언제 신청해?", "1학년 수강신청 언제야?"]) {
    assert.equal(isCurriculumQuestion(q), false, q);
  }
});

test("지목한 단위 이름: 영어 여러 단어 · & 표기 포함, 이중전공 · 부전공 같은 제도 이름은 단위가 아님", () => {
  assert.equal(targetUnit("AI융합대학의 전공기초과목 알려줘"), "AI융합대학");
  assert.equal(targetUnit("경영대학의 전공기초과목 알려줘"), "경영대학");
  assert.equal(targetUnit("Language & AI융합학부 1학년 전공필수 과목 뭐야?"), "Language & AI융합학부");
  assert.equal(targetUnit("Social Science & AI융합학부 1학년 때 듣는 전공 과목 알려줘"), "Social Science & AI융합학부");
  assert.equal(targetUnit("Business & AI 전공 교육과정"), "Business & AI 전공");
  assert.equal(targetUnit("이중전공 교육과정 알려줘"), null);
  assert.equal(targetUnit("1학년 전공필수 과목 알려줘"), null);
});

test("같은 단위: 띄어쓰기 · & · 학부/학과/전공 접미사는 같고, '대학'은 다른 단위", () => {
  assert.equal(unitKey("Language & AI융합학부"), unitKey("Language & AI융합전공"));
  assert.equal(unitKey("Language & AI 융합학부"), unitKey("Language&AI융합전공"));
  assert.notEqual(unitKey("AI융합대학"), unitKey("AI융합전공"));
  assert.notEqual(unitKey("경영대학"), unitKey("Business & AI 전공"));
  assert.notEqual(unitKey("경영대학"), unitKey("경영학전공"));
  assert.notEqual(unitKey("AI융합전공"), unitKey("Language & AI융합전공"));
  assert.equal(docMatchesUnit(LAI_1, "Language & AI융합학부"), true);
  assert.equal(docMatchesUnit(AIMAJOR_CURRI, "AI융합대학"), false);
  assert.equal(docMatchesUnit(PHONE_AIC, "AI융합대학"), false, "교내전화 페이지는 이름이 맞아도 교육과정 근거 아님");
});

test("거르기: 교육과정 질문 + 단위 지목일 때만, 다른 질문은 근거 그대로", () => {
  const out = filterCurriculumDocs("AI융합대학의 전공기초과목 알려줘", [AIMAJOR_CURRI, AIMAJOR_INTRO, PHONE_AIC]);
  assert.deepEqual(out, { docs: [], unit: "AI융합대학", applied: true, removed: 3 });
  const grad = [GRAD_AIC, AIMAJOR_INTRO];
  assert.deepEqual(filterCurriculumDocs("AI융합대학 졸업학점 몇 학점이야?", grad), { docs: grad, unit: null, applied: false, removed: 0 });
  assert.deepEqual(filterCurriculumDocs("Language & AI융합학부 1학년 전공필수 과목 뭐야?", [AIMAJOR_CURRI, LAI_1]).docs, [LAI_1]);
});

test("학과 홈페이지: 학교 공식 대학 · 학과 안내 페이지 표, 모르는 학과는 대학 · 학과 안내 페이지", () => {
  assert.deepEqual(deptHomepage("Language & AI융합학부"), { title: "Language & AI융합학부 홈페이지", url: "https://langai.hufs.ac.kr/" });
  assert.deepEqual(deptHomepage("경영대학"), { title: "경영대학 홈페이지", url: "http://biz.hufs.ac.kr/" });
  assert.equal(deptHomepage("없는학과").url, "https://www.hufs.ac.kr/hufs/11222/subview.do");
  assert.equal(curriculumGuide("이중전공 언제 신청해?"), null);
  assert.equal(curriculumGuide("1학년 전공필수 과목 알려줘").sources[0].url, "https://www.hufs.ac.kr/hufs/11222/subview.do");
});

// ───── ask.js ─────

test("ask.js: AI융합대학 전공기초 → AI융합전공 조각을 빼서 못 찾음 + 학과 홈페이지 안내, AI 답변 호출 없음", async () => {
  const { body, calls } = await ask("AI융합대학의 전공기초과목 알려줘", { docs: [AIMAJOR_CURRI, AIMAJOR_INTRO], answer: "컴퓨팅사고입니다. [1]" });
  assert.equal(body.mode, "guide");
  assert.equal(body.answer, GUIDE_KO);
  assert.deepEqual(body.sources, [{ title: "AI융합대학 홈페이지", url: "https://www.hufs.ac.kr/hufs/11233/subview.do", guide: true }]);
  assert.equal(calls.chat, 0);
});

test("ask.js: 경영대학 전공기초 → Business & AI · EU전공 조각을 빼서 못 찾음 + 경영대학 홈페이지 안내", async () => {
  const { body, calls } = await ask("경영대학의 전공기초과목 알려줘", { docs: [BAI_CURRI, EU_COURSES], answer: "Business AI 개론입니다. [1]" });
  assert.equal(body.mode, "guide");
  assert.equal(body.answer, GUIDE_KO);
  assert.equal(body.sources[0].url, "http://biz.hufs.ac.kr/");
  assert.equal(calls.chat, 0);
});

test("ask.js: Language & AI융합학부 1학년 전공필수 → 개설 강좌 조각만 AI에 넘겨 답, 안내 없음", async () => {
  const answer = "1학년 전공필수 과목은 Language&AI수학, 컴퓨터프로그래밍기초, Language&AI개론입니다. [1]";
  const { body, calls } = await ask("Language & AI융합학부 1학년 전공필수 과목 뭐야?", { docs: [AIMAJOR_CURRI, LAI_1], answer });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, answer);
  assert.equal(body.sources.some((s) => s.guide), false);
  assert.equal(body.sources[0].url, COURSE_URL);
  assert.equal(calls.chat, 1);
  assert.equal(calls.chatBodies[0].includes("컴퓨팅사고"), false, "AI융합전공 조각은 AI에 넘기지 않음");
  assert.equal(calls.chatBodies[0].includes("Language&AI수학"), true);
});

test("ask.js: AI융합전공 1학년 과목 → 11262로 답, 안내 없음", async () => {
  const answer = "AI융합전공 1학년 과목은 컴퓨팅사고와 컴퓨터프로그래밍입니다. [1]";
  const { body, calls } = await ask("AI융합전공 1학년 과목 알려줘", { docs: [AIMAJOR_CURRI, LAI_1], answer });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, answer);
  assert.equal(body.sources[0].url, "https://www.hufs.ac.kr/hufs/11262/subview.do");
  assert.equal(body.sources.some((s) => s.guide), false);
  assert.equal(calls.chatBodies[0].includes("Language&AI수학"), false, "Language & AI융합전공 개설 강좌는 다른 단위");
});

test("ask.js: 교육과정 질문인데 AI가 못 찾았다고 하면(거절 문장) 학과 홈페이지 안내", async () => {
  const { body } = await ask("Language & AI융합학부 4학년 전공선택 과목 뭐야?", { docs: [LAI_1], answer: "공개된 학사 안내에서 찾지 못했어요. 담당 부서에 확인해 주세요." });
  assert.equal(body.mode, "guide");
  assert.deepEqual(body.sources, [{ title: "Language & AI융합학부 홈페이지", url: "https://langai.hufs.ac.kr/", guide: true }]);
});

test("ask.js: AI융합대학 졸업학점 → 11373로 답(교육과정 질문이 아니라 거르기 · 안내 없음)", async () => {
  const answer = "AI융합대학에서 이중전공을 하는 학생의 졸업학점은 134학점입니다. [1]";
  const { body, calls } = await ask("AI융합대학 졸업학점 몇 학점이야?", { docs: [GRAD_AIC, AIMAJOR_INTRO], answer });
  assert.equal(body.mode, "ai");
  assert.match(body.answer, /^AI융합대학에서 이중전공을 하는 학생의 졸업학점은 134학점입니다\. \[1\]/);
  assert.equal(body.sources.some((s) => s.guide), false);
  assert.equal(body.sources.find((s) => !s.campus).url, "https://www.hufs.ac.kr/hufs/11373/subview.do");
  assert.equal(calls.chatBodies[0].includes("2학년은 공통 과정"), true, "다른 질문은 근거를 거르지 않음");
});

test("ask.js: 이중전공 언제 신청해 → 영향 없음(답 · 출처 그대로, 거절이어도 안내 없이 찾지 못함)", async () => {
  const answer = "1학년 과정 종료 전에 종합정보시스템에서 신청합니다. [1]";
  const { body } = await ask("이중전공 언제 신청해?", { docs: [DOUBLE_APPLY], answer });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, answer);
  assert.equal(body.sources.some((s) => s.guide), false);
  const refused = await ask("이중전공 언제 신청해?", { docs: [DOUBLE_APPLY], answer: "공개된 학사 안내에서 찾지 못했어요. 담당 부서에 확인해 주세요." });
  assert.equal(refused.body.mode, "none");
  assert.deepEqual(refused.body.sources, []);
});

// ───── 학과 이름 목록 인식(12/5: "ellt 1학년 전공과목"에 융복합소프트웨어전공 과목으로 답한 버그) ─────

const SW_CURRI = {
  id: "15033-02",
  title: "융복합소프트웨어전공",
  page: "융복합소프트웨어전공",
  section: "교과과정",
  url: "https://www.hufs.ac.kr/hufs/15033/subview.do",
  text: "[융복합소프트웨어전공 > 교과과정]\n학년 | 학기 | 교과과정\n1 | 1,2 | 컴퓨팅사고(교양), 컴퓨터프로그래밍(교양)\n2 | 2 | 확률과통계, 자료구조, 컴퓨터구조",
};

test("학과 이름 목록: 접미사 없는 이름 · 대소문자 · 학교 표기 줄임말, 학생 줄임말은 인식 안 함", () => {
  assert.equal(targetUnit("ellt 1학년 전공과목 알려줘"), "ELLT학과");
  assert.equal(targetUnit("ELLT 전공필수 과목"), "ELLT학과");
  assert.equal(targetUnit("영통 1학년 전공필수"), "영어통번역학과");
  assert.equal(targetUnit("EICC 2학년 과목"), "영어통번역학과");
  assert.equal(targetUnit("LD 2학년 전공필수"), "Language & Diplomacy학부");
  assert.equal(targetUnit("lt 1학년 전공과목"), "Language & Trade학부");
  assert.equal(targetUnit("LAI 1학년 전공필수"), "Language & AI융합학부");
  assert.equal(targetUnit("kfl 1학년 과목"), "KFL학부");
  assert.equal(targetUnit("정치외교 2학년 과목"), "정치외교학과");
  // 학생 줄임말(정외 · 미컴 · 행정 · 랭에이)은 넣지 않음 → 학과 못 알아봄(기존 동작)
  for (const q of ["정외 2학년 전공필수", "미컴 1학년 과목", "행정 2학년 전공필수", "랭에이 1학년 과목"]) assert.equal(targetUnit(q), null, q);
  assert.deepEqual(SHORT_NAMES.map(([w]) => w), ["eicc", "영통", "ld", "lt", "lai"]);
  // 기존 이름은 그대로
  assert.equal(targetUnit("AI융합전공 1학년 과목 알려줘"), "AI융합전공");
  assert.equal(targetUnit("AI융합대학의 전공기초과목 알려줘"), "AI융합대학");
  assert.equal(targetUnit("경영대학의 전공기초과목 알려줘"), "경영대학");
  assert.equal(targetUnit("이중전공 교육과정 알려줘"), null);
  assert.equal(targetUnit("1학년 전공과목 알려줘"), null);
});

test("ask.js: ellt 1학년 전공과목 → 융복합소프트웨어 조각을 빼서 guide + ELLT학과 홈페이지, AI 답 없음", async () => {
  const { body, calls } = await ask("ellt 1학년 전공과목 알려줘", { docs: [SW_CURRI, AIMAJOR_CURRI], answer: "컴퓨터프로그래밍입니다. [1]" });
  assert.equal(body.mode, "guide");
  assert.equal(body.answer, GUIDE_KO);
  assert.deepEqual(body.sources, [{ title: "ELLT학과 홈페이지", url: "http://ellt.hufs.ac.kr/", guide: true }]);
  assert.equal(calls.chat, 0);
  assert.equal(JSON.stringify(body).includes("컴퓨터프로그래밍"), false);
});

test("ask.js: 영통 1학년 전공필수 → guide + 영어통번역학과 홈페이지", async () => {
  const { body } = await ask("영통 1학년 전공필수", { docs: [SW_CURRI], answer: "x [1]" });
  assert.equal(body.mode, "guide");
  assert.deepEqual(body.sources, [{ title: "영어통번역학과 홈페이지", url: "http://eicc.hufs.ac.kr/", guide: true }]);
});

test("ask.js: 학과를 못 알아보는 교육과정 질문은 기존 동작 그대로(거르기 없음)", async () => {
  const answer = "융복합소프트웨어전공 1학년 과목은 컴퓨팅사고입니다. [1]";
  const { body, calls } = await ask("1학년 전공과목 알려줘", { docs: [SW_CURRI], answer });
  assert.equal(body.mode, "ai");
  assert.equal(calls.chat, 1);
});

// ───── 학과 × 학년 바로 찾기(12/5 2차, 12/6부터 SEARCH_ROUTES=courses일 때만) ─────

const deptOf = (chunk) => chunk.section.split(" > ")[0];
const idsOf = (dept, grade) => COURSES.filter((c) => deptOf(c) === dept && (!grade || chunkGrade(c) === grade)).map((c) => c.id);

test("바로 찾기: 개설학과 69개 모두 자기 이름으로 인식되고, 학년마다 그 학과 · 그 학년 조각만", () => {
  const depts = [...new Set(COURSES.map(deptOf))];
  assert.equal(depts.length, 69);
  for (const dept of depts) {
    const unit = resolveUnit(`${dept} 전공필수 과목`);
    assert.ok(unit && unit.chunks.some((c) => deptOf(c) === dept), dept);
    for (const grade of [1, 2, 3, 4]) {
      const r = routeCourses(`${dept} ${grade}학년 전공필수 과목 알려줘`);
      const own = unit.chunks.filter((c) => chunkGrade(c) === grade).map((c) => c.id);
      if (own.length) assert.deepEqual(r.docs.map((d) => d.id), own, `${dept} ${grade}`);
      else assert.equal(r.guide, "no_grade", `${dept} ${grade}`);
    }
  }
  // 같은 단위(학부 1학년 + 전공 2~4학년)는 한 학과로 묶음
  assert.equal(courseDepts().find((d) => d.key === routeKey("경제학부")).grades.join(), "1,2,3,4");
});

test("바로 찾기: 줄임말 · 소문자 · '○○학과'식 표기, 다른 학과 조각 없음", () => {
  assert.deepEqual(routeCourses("ellt 1학년 전공과목 알려줘").docs.map((d) => d.id), idsOf("ELLT학과", 1));
  assert.deepEqual(routeCourses("ELLT 전공필수 과목 알려줘").docs.map((d) => d.id), idsOf("ELLT학과"));
  assert.deepEqual(routeCourses("경영학과 2학년 전공필수").docs.map((d) => d.id), idsOf("경영학전공", 2));
  assert.deepEqual(routeCourses("정치외교학과 2학년 전공필수").docs.map((d) => d.id), idsOf("정치외교학과", 2));
  assert.deepEqual(routeCourses("영통 1학년 전공필수").docs.map((d) => d.id), idsOf("영어통번역학과", 1));
  assert.deepEqual(routeCourses("eicc 1학년 전공필수").docs.map((d) => d.id), idsOf("영어통번역학과", 1));
  assert.deepEqual(routeCourses("LD 2학년 전공필수").docs.map((d) => d.id), idsOf("Language & Diplomacy전공", 2));
  assert.deepEqual(routeCourses("lt 1학년 전공필수").docs.map((d) => d.id), idsOf("Language & Trade학부", 1));
  assert.deepEqual(routeCourses("LAI 1학년 전공필수").docs.map((d) => d.id), idsOf("Language & AI융합전공", 1));
  assert.deepEqual(routeCourses("kfl 1학년 전공필수").docs.map((d) => d.id), idsOf("KFL학부", 1));
  // 긴 이름이 이김: 외국어로서의한국어교육 ⊃ 한국어교육
  assert.deepEqual(routeCourses("외국어로서의한국어교육전공 2학년 과목").docs.map((d) => d.id), idsOf("외국어로서의한국어교육전공", 2));
});

test("바로 찾기: 그 학년이 없으면 no_grade, 학과를 모르면 no_dept, 단과대학 · 표에 없는 전공 · 다른 질문은 대상 아님", () => {
  assert.equal(routeCourses("경영학과 1학년 전공과목").guide, "no_grade");
  assert.equal(
    routeGuide("경영학과 1학년 전공과목", "ko", "no_grade").answer,
    "2026학년도 강의시간표에는 경영학전공 1학년 전공 과목이 없어요. 2학년 · 3학년 · 4학년 전공 과목은 있어요. 학과 교육과정 전체는 학과 홈페이지에서 확인하세요.",
  );
  assert.equal(routeGuide("경영학과 1학년 전공과목", "ko", "no_grade").sources[0].url, "http://biz.hufs.ac.kr/");
  assert.equal(routeCourses("1학년 전공과목 알려줘").guide, "no_dept");
  assert.equal(routeCourses("xyz 1학년 전공필수 과목").guide, "no_dept");
  assert.equal(routeGuide("1학년 전공과목 알려줘", "ko", "no_dept").answer, "어느 학과(전공)인지 같이 알려 주세요. 학과별 교육과정은 학과 홈페이지에서 확인하세요.");
  assert.equal(routeGuide("1학년 전공과목 알려줘", "ko", "no_dept").sources[0].url, "https://www.hufs.ac.kr/hufs/11222/subview.do");
  for (const q of ["AI융합대학의 전공기초과목 알려줘", "경영대학의 전공기초과목 알려줘", "AI융합전공 1학년 과목 알려줘", "AI융합대학 졸업학점 몇 학점이야?", "이중전공 언제 신청해?", "이중전공 교육과정 알려줘"]) {
    assert.equal(routeCourses(q), null, q);
  }
});

test("ask.js 바로 찾기: ellt 1학년 → 검색 없이 ELLT학과 1학년 표 조각만 AI에", async () => {
  const answer = "ELLT학과 1학년 전공필수 과목은 다음과 같습니다. [1]";
  const { body, calls } = await ask("ellt 1학년 전공과목 알려줘", { docs: [LAI_1, AIMAJOR_CURRI], answer, routes: "courses" });
  assert.equal(body.mode, "ai");
  assert.equal(calls.embed, 0);
  assert.equal(calls.rewrite, 0);
  const ellt1 = COURSES.find((c) => c.id === idsOf("ELLT학과", 1)[0]);
  assert.ok(calls.chatBodies[0].includes(ellt1.text.split("\n")[1].slice(0, 30)));
  assert.equal(calls.chatBodies[0].includes("Language&AI수학"), false);
  assert.equal(body.sources[0].url, COURSE_URL);
});

test("ask.js 바로 찾기: 경영학과 1학년 → 3번 안내(검색 · AI 없음), 1학년 전공과목 → 4번 안내", async () => {
  const a = await ask("경영학과 1학년 전공과목", { docs: [BAI_CURRI], answer: "x", routes: "courses" });
  assert.equal(a.body.mode, "guide");
  assert.match(a.body.answer, /^2026학년도 강의시간표에는 경영학전공 1학년 전공 과목이 없어요\./);
  assert.deepEqual(a.body.sources, [{ title: "경영학부 홈페이지", url: "http://biz.hufs.ac.kr/", guide: true }]);
  assert.equal(a.calls.chat + a.calls.embed + a.calls.rewrite, 0);
  const b = await ask("1학년 전공과목 알려줘", { docs: [LAI_1, BAI_CURRI], answer: "x", routes: "courses" });
  assert.equal(b.body.mode, "guide");
  assert.match(b.body.answer, /^어느 학과\(전공\)인지 같이 알려 주세요\./);
  assert.equal(b.calls.chat + b.calls.embed, 0);
});

// ───── ask.js 호출 도우미(tests/campusNotice.test.js와 같은 방식) ─────

const ENV = {
  ASK_IP_SALT: "test-salt",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CLOVA_API_KEY: "test-clova-key",
  CHUNKS_RPC: "match_chunks",
};

// routes: SEARCH_ROUTES 값(없으면 지움 = 스위치 꺼짐, 12/5 22:00과 같은 경로)
async function ask(question, { docs, answer, lang = "ko", routes }) {
  const saved = Object.fromEntries([...Object.keys(ENV), "SEARCH_ROUTES"].map((k) => [k, process.env[k]]));
  const savedEval = process.env.ASK_EVAL_TOKEN;
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;
  const calls = { chat: 0, chatBodies: [], cacheSet: [], logs: [], embed: 0, rewrite: 0 };
  Object.assign(process.env, ENV);
  if (routes === undefined) delete process.env.SEARCH_ROUTES;
  else process.env.SEARCH_ROUTES = routes;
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
    if (u.includes("HCX-DASH-002")) calls.rewrite += 1;
    if (u.includes("/embedding/v2")) calls.embed += 1;
    if (u.includes("HCX-DASH-002")) return json({ result: { message: { content: JSON.stringify({ queries: [question] }) } } });
    if (u.includes("/embedding/v2")) return json({ result: { embedding: [0.1, 0.2] } });
    if (u.endsWith("/rpc/match_chunks")) return json(docs.map((d, i) => ({ ...d, similarity: 0.9 - i * 0.01 })));
    if (new URL(u).pathname === "/rest/v1/chunks") return json([]);
    if (u.includes("HCX-005")) {
      calls.chat += 1;
      calls.chatBodies.push(String(init?.body ?? ""));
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
    await handler({ method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.78" }, body: { question, lang } }, res);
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
