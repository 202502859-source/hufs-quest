// 전공필수 질문은 AI 없이 강좌 표에서 바로 답하기(api/_lib/deptCurriculum.js 4번 · api/ask.js) 테스트 — 12/6
// 버그: SEARCH_ROUTES=courses에서 AI가 "· 전공필수" 표시를 다른 과목에 붙여 답함(자동 문항 D001 · D031 · D095 · D150 · D181 · D215 · D227 · D260).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";
import { requiredAnswer, requiredCourses, courseDepts, chunkGrade, routeCourses } from "../api/_lib/deptCurriculum.js";
import COURSES from "../shared/courses2026-seoul.json" with { type: "json" };

const COURSE_URL = "https://wis.hufs.ac.kr/src08/jsp/lecture/LECTURE2020L.jsp";
const NOTE = "2026학년도 서울캠퍼스 강의시간표 기준";

// 표(shared/courses2026-seoul.json)에서 따로 읽은 기대 값: section이 맞는 조각의 "· 전공필수" 과목 이름(영문 꼬리 제외) / 그 밖의 과목 이름
function fromTable(section, grade) {
  const chunks = COURSES.filter((c) => c.section.split(" > ")[0] === section && (!grade || chunkGrade(c) === grade));
  assert.ok(chunks.length, `표에 ${section} ${grade ?? ""} 조각이 있어야 함`);
  const required = new Set();
  const others = new Set();
  for (const c of chunks) {
    for (const line of c.text.split("\n").slice(1)) {
      for (const item of line.split(" 개설: ")[1].split(" / ")) {
        const name = item.replace(/\s+[\d.]+학점.*$/, "").replace(/\s\([A-Za-z].*\)$/, "");
        (item.endsWith("· 전공필수") ? required : others).add(name);
      }
    }
  }
  for (const n of required) others.delete(n);
  return { required: [...required].sort(), others: [...others] };
}
// 답에 적힌 과목 이름: "- 이름 (1학기, 3학점)" 줄과 "N학년: 이름 (…), 이름 (…)" 줄
function namesInAnswer(answer) {
  const names = [];
  for (const line of answer.split("\n")) {
    const body = line.startsWith("- ") ? line.slice(2) : /^(?:\d학년|학년 표시 없음): /.test(line) ? line.replace(/^[^:]+: /, "") : null;
    if (!body || body === "전공필수 표시 과목 없음") continue;
    for (const m of body.matchAll(/(.+?) \((?:\d(?: · \d)?)학기, [\d.]+학점\)(?:, |$)/g)) names.push(m[1]);
  }
  return names.sort();
}

// ───── 오답 8개 ─────

const WRONG_8 = [
  // [문항, 질문, 표의 개설학과(section), 학년, 표에서 눈으로 옮긴 전공필수(있을 때)]
  ["D001", "Business & AI 전공 2학년 전공필수 과목 알려줘", "Business & AI 전공", 2, ["Business AI 개론"]],
  ["D031", "Language & Diplomacy전공 4학년 전공필수 과목 알려줘", "Language & Diplomacy전공", 4, []],
  ["D095", "말레이.인도네시아어과 3학년 전공필수 과목 알려줘", "말레이.인도네시아어과", 3, null],
  ["D150", "스페인어과 전공필수 과목 뭐야?", "스페인어과", null, ["스페인어회화I(1)", "스페인어회화I(2)", "스페인어회화II(1)", "스페인어회화II(2)"]],
  ["D181", "독일어교육학과 2학년 전공필수 과목은?", "외국어교육학부(독일어교육전공)", 2, null],
  ["D215", "이탈리아어학과 1학년 전공필수 과목은?", "이탈리아어과", 1, ["IFL이탈리아어A1", "IFL이탈리아어A2"]],
  ["D227", "일본언어문화전공 3학년 전공필수 과목 알려줘", "일본언어문화전공", 3, ["일본문예연구세미나", "일본언어연구세미나"]],
  ["D260", "튀르키예·아제르바이잔학과 2학년 전공필수 과목 알려줘", "튀르키예·아제르바이잔학과", 2, ["터키어문장연습(1)", "터키어문장연습(2)"]],
];

test("오답 8개: 답의 과목이 표의 '· 전공필수' 과목과 정확히 같고, 전공필수가 아닌 과목은 한 줄도 없음", () => {
  for (const [id, q, section, grade, byHand] of WRONG_8) {
    const table = fromTable(section, grade);
    if (byHand) assert.deepEqual(table.required, [...byHand].sort(), `${id} 표 읽기`);
    const r = requiredAnswer(q, "ko");
    assert.ok(r, `${id} 바로 답`);
    assert.equal(r.grade, grade, id);
    assert.equal(r.found, table.required.length > 0, id);
    assert.deepEqual(namesInAnswer(r.answer), table.required, `${id} ${q}`);
    assert.equal(r.count, table.required.length, id);
    assert.ok(r.answer.endsWith(NOTE), `${id} 기준 줄`);
    assert.equal(r.sources.at(-1).url, COURSE_URL, `${id} 출처 = 강의시간표`);
    const lines = r.answer.split("\n").filter((l) => l.startsWith("- ") || /^\d학년: /.test(l)).join("\n");
    for (const other of table.others) {
      if (table.required.some((n) => n.includes(other))) continue;
      assert.equal(lines.includes(other), false, `${id} 전공필수 아닌 과목 '${other}'`);
    }
  }
});

test("오답 8개 예시 문장: 학기 · 학점 표시", () => {
  assert.equal(
    requiredAnswer("Business & AI 전공 2학년 전공필수 과목 알려줘").answer,
    `Business & AI 전공 2학년 전공필수 과목은 1개예요.\n- Business AI 개론 (1학기, 3학점)\n${NOTE}`,
  );
  assert.equal(
    requiredAnswer("이탈리아어학과 1학년 전공필수 과목은?").answer,
    `이탈리아어과 1학년 전공필수 과목은 2개예요.\n- IFL이탈리아어A1 (1학기, 4학점)\n- IFL이탈리아어A2 (2학기, 4학점)\n${NOTE}`,
  );
});

test("모든 개설학과 × 학년 · 학년 없음: 답의 과목 = 표의 전공필수 과목", () => {
  let checked = 0;
  for (const u of courseDepts()) {
    const section = u.chunks[0].section.split(" > ")[0];
    const sections = new Set(u.chunks.map((c) => c.section.split(" > ")[0]));
    if (sections.size > 1) continue; // 한 열쇠에 표기가 둘인 학과는 아래 자동 채점(전공필수 오답 0)으로 확인
    for (const g of [...u.grades, null]) {
      const q = g ? `${u.name} ${g}학년 전공필수 과목 알려줘` : `${u.name} 전공필수 과목 뭐야?`;
      const r = requiredAnswer(q);
      assert.ok(r, q);
      // 학년 없는 질문은 같은 과목이 두 학년 표에 있으면 학년 줄마다 나오므로 이름 집합으로 비교합니다
      assert.deepEqual([...new Set(namesInAnswer(r.answer))], fromTable(section, g).required, q);
      checked++;
    }
  }
  assert.ok(checked > 150, `확인한 질문 ${checked}개`);
});

// ───── 전공필수 없는 학년 · 학년 없는 질문 · 합치기 · 영어 · 대상 아님 ─────

test("전공필수 표시가 없는 학년: '표시 과목이 없어요' + 학과 홈페이지 링크(맨 위) + 강의시간표", () => {
  const r = requiredAnswer("Language & Diplomacy전공 4학년 전공필수 과목 알려줘");
  assert.equal(r.found, false);
  assert.equal(r.answer, `2026학년도 강의시간표에 Language & Diplomacy전공 4학년 전공필수 표시 과목이 없어요. 학과 홈페이지에서 확인하세요.\n${NOTE}`);
  assert.deepEqual(r.sources, [
    { title: "Language & Diplomacy학부 홈페이지", url: "http://ld.hufs.ac.kr/", guide: true },
    { title: "2026학년도 서울캠퍼스 학부 전공 개설 강좌(강의시간표)", url: COURSE_URL },
  ]);
});

test("학년 없는 질문: 학년별 줄, 전공필수 없는 학년은 '전공필수 표시 과목 없음'", () => {
  const r = requiredAnswer("스페인어과 전공필수 과목 뭐야?");
  assert.equal(r.grade, null);
  assert.deepEqual(r.answer.split("\n"), [
    "스페인어과 전공필수 과목을 학년별로 알려 드릴게요.",
    "1학년: 스페인어회화I(1) (1학기, 3학점), 스페인어회화I(2) (2학기, 3학점)",
    "2학년: 스페인어회화II(1) (1학기, 2학점), 스페인어회화II(2) (2학기, 2학점)",
    "3학년: 전공필수 표시 과목 없음",
    "4학년: 전공필수 표시 과목 없음",
    NOTE,
  ]);
});

test("같은 과목이 두 학기에 있으면 한 줄로 합침(학점이 다르면 따로), 전공필수 표시 없는 과목은 뺌", () => {
  const text = "[제목 > 가나학과 > 1학년]\n2026학년도 1학기 개설: 가나개론 (Intro to Gana) 3학점 · 전공필수 / 다라연습 2학점 / 마바실습(1) (Practice (1)) 1학점 · 전공필수\n2026학년도 2학기 개설: 가나개론 (Intro to Gana) 3학점 · 전공필수 / 가나개론 (Intro to Gana) 2학점 · 전공필수 / 다라연습 2학점";
  assert.deepEqual(requiredCourses([text]), [
    { name: "가나개론", en: "Intro to Gana", credits: "3", semesters: [1, 2] },
    { name: "마바실습(1)", en: "Practice (1)", credits: "1", semesters: [1] },
    { name: "가나개론", en: "Intro to Gana", credits: "2", semesters: [2] },
  ]);
});

test("영어 질문: 영어 문장 · 영문 과목명, 학년(year 2)도 읽음", () => {
  const r = requiredAnswer("What are the year 2 required courses in the ELLT curriculum?", "en");
  assert.equal(r.grade, 2);
  const lines = r.answer.split("\n");
  assert.equal(lines[0], `ELLT학과 year-2 required major courses (${r.count}):`);
  assert.equal(lines.at(-1), "Based on the 2026 Seoul Campus course timetable");
  assert.equal(/[가-힣]/.test(lines.slice(1).join("\n")), false, "과목 줄 · 기준 줄은 영어");
  assert.equal(r.count, fromTable("ELLT학과", 2).required.length);
  const none = requiredAnswer("Which courses are required in the Language & Diplomacy curriculum for year 4?", "en");
  assert.equal(none.found, false);
  assert.match(none.answer, /^The 2026 course timetable marks no required major courses for Language & Diplomacy전공 year 4\. Please check the department homepage\./);
  const all = requiredAnswer("Business & AI curriculum required courses", "en");
  assert.match(all.answer, /^Business & AI 전공 required major courses by year:\nYear 2: Introduction to Business AI \(semester 1, 3 credits\)\nYear 3: none marked as required/);
});

test("대상 아님(null → 기존 경로): 목록 질문 · 전공선택 · 학점 수 · 졸업 · 학과 모름 · 그 학년 조각 없음 · 단과대학", () => {
  for (const q of [
    "ellt 1학년 전공과목 뭐 있어?",
    "ELLT 2학년 전공선택 과목 알려줘",
    "ELLT 전공필수 말고 다른 과목 알려줘",
    "ELLT 전공필수 몇 학점 들어야 해",
    "ELLT 전공필수 졸업 요건 알려줘",
    "2학년 전공필수 과목 알려줘",
    "경영학과 1학년 전공필수 과목 알려줘", // 1학년 조각 없음 → 기존 no_grade 안내
    "AI융합대학 전공필수 과목 알려줘",
    "교양필수 과목 알려줘",
    "",
  ]) assert.equal(requiredAnswer(q), null, q);
  assert.equal(routeCourses("경영학과 1학년 전공필수 과목 알려줘").guide, "no_grade");
});

// ───── api/ask.js ─────

const Q = "Business & AI 전공 2학년 전공필수 과목 알려줘";
const OTHER_DOC = { id: "15032-03", title: "Business & AI 전공", page: "Business & AI 전공", url: "https://www.hufs.ac.kr/hufs/15032/subview.do", text: "[Business & AI 전공 > 교과과정]\n2학년 | 자료구조 | 전공필수" };

test("ask.js(courses 켬): 검색어 정리 · 임베딩 · AI 호출 · 캐시 없이 표의 답, mode ai, 로그 retrieval course-required", async () => {
  const { body, calls } = await ask(Q, { docs: [OTHER_DOC], answer: "자료구조가 전공필수입니다. [1]", routes: "courses,places" });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, requiredAnswer(Q).answer);
  assert.equal(body.answer.includes("자료구조"), false);
  assert.deepEqual(body.sources, [{ title: "2026학년도 서울캠퍼스 학부 전공 개설 강좌(강의시간표)", url: COURSE_URL }]);
  assert.equal(calls.rewrite + calls.embed + calls.chat + calls.cacheGet + calls.cacheSet.length, 0);
  assert.equal(calls.limitHit, 1, "사용량 제한(ask_hit)은 그대로 확인");
  const log = JSON.parse(calls.logs.at(-1));
  assert.equal(log.retrieval, "course-required");
  assert.equal(log.mode, "ai");
  assert.equal(JSON.stringify(log).includes("Business"), false, "질문 · 답 내용은 로그에 없음");
  assert.equal("debug" in body, false);
});

test("ask.js(courses 켬): 전공필수 표시 없는 학년 → mode guide + 학과 홈페이지 링크, AI 없음. eval 요청에는 debug.retrievalMethod", async () => {
  const { body, calls } = await ask("Language & Diplomacy전공 4학년 전공필수 과목 알려줘", { docs: [OTHER_DOC], answer: "x [1]", routes: "courses", evalToken: "eval-token-for-test" });
  assert.equal(body.mode, "guide");
  assert.match(body.answer, /전공필수 표시 과목이 없어요/);
  assert.equal(body.sources[0].guide, true);
  assert.equal(body.sources[0].url, "http://ld.hufs.ac.kr/");
  assert.equal(calls.rewrite + calls.embed + calls.chat, 0);
  assert.equal(body.debug.retrievalMethod, "course-required");
  assert.equal(body.debug.generationStatus, "skipped");
  const found = await ask(Q, { docs: [OTHER_DOC], answer: "x [1]", routes: "courses", evalToken: "eval-token-for-test" });
  assert.equal(found.body.debug.retrievalMethod, "course-required");
  assert.deepEqual(found.body.debug.retrieved.map((d) => d.method), ["course"]);
});

test("ask.js(courses 켬): 목록 질문은 지금처럼 AI가 답함(바로 답 아님)", async () => {
  const { body, calls } = await ask("Business & AI 전공 2학년 전공과목 뭐 있어?", { docs: [OTHER_DOC], answer: "Business AI 개론 등이 있습니다. [1]", routes: "courses" });
  assert.equal(body.mode, "ai");
  assert.equal(calls.chat, 1);
  assert.equal(calls.logs.some((l) => String(l).includes("course-required")), false);
});

test("ask.js 영어 질문(courses 켬): 영어 문장으로 바로 답", async () => {
  const { body, calls } = await ask("What are the year 2 required courses in the ELLT curriculum?", { docs: [OTHER_DOC], answer: "x [1]", routes: "courses", lang: "en" });
  assert.equal(body.mode, "ai");
  assert.match(body.answer, /^ELLT학과 year-2 required major courses/);
  assert.equal(calls.chat, 0);
});

test("스위치 꺼짐(없음 · 빈 값 · places만): 전공필수 질문도 지금과 완전히 같은 경로(검색어 정리 + 벡터 검색 + AI), course-required 없음", async () => {
  for (const routes of [undefined, "", "places"]) {
    const { body, calls } = await ask(Q, { docs: [OTHER_DOC], answer: "자료구조가 전공필수입니다. [1]", routes });
    assert.equal(body.mode, "ai", String(routes));
    assert.equal(body.answer.startsWith("자료구조가 전공필수입니다."), true, "AI 답 그대로");
    assert.equal(body.sources[0].url, OTHER_DOC.url);
    assert.equal(calls.rewrite, 1);
    assert.equal(calls.embed, 1);
    assert.equal(calls.chat, 1);
    assert.equal(calls.cacheGet, 1);
    assert.equal(calls.logs.some((l) => String(l).includes("course-required")), false);
  }
});

// ───── 자동 평가 채점(scripts/gen-eval-auto.mjs · eval-auto.mjs) ─────

test("자동 문항: 전공필수 문항은 그 학과(학년)의 전공필수 아닌 과목명이 mustNot, 근거 검사에서 전공필수 오답 0", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eval-auto-"));
  try {
    const file = path.join(dir, "dept.json");
    const gen = spawnSync(process.execPath, ["scripts/gen-eval-auto.mjs", "--dept", file], { encoding: "utf8" });
    assert.equal(gen.status, 0, gen.stderr);
    const { cases } = JSON.parse(fs.readFileSync(file, "utf8"));
    const d001 = cases.find((c) => c.q === Q);
    assert.equal(d001.requiredAsk, true);
    assert.deepEqual(d001.any, ["Business AI 개론"]);
    for (const n of ["고급파이썬프로그래밍", "비지니스인공지능수학", "컴퓨터수학", "자료구조", "확률과통계"]) assert.ok(d001.mustNot.includes(n) && d001.notRequired.includes(n), n);
    const none = cases.find((c) => c.q === "Language & Diplomacy전공 4학년 전공필수 과목 알려줘");
    assert.deepEqual(none.must, ["없어요"]);
    assert.equal("any" in none, false);
    const asked = cases.filter((c) => c.requiredAsk);
    assert.ok(asked.length > 150 && asked.every((c) => /전공필수/.test(c.q)));
    assert.ok(cases.filter((c) => !c.requiredAsk).every((c) => !c.notRequired), "목록 문항은 그대로");
    const run = spawnSync(process.execPath, ["scripts/eval-auto.mjs", "--route", "--file", file], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, new RegExp(`전공필수 오답 0/${asked.length}\\(전공필수 아닌 과목이 답에 있음 0\\) · 전공필수 바로 답 ${asked.length}`));
    assert.match(run.stdout, /금지어 섞임 0/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ───── ask.js 호출 도우미(tests/searchRoutes.test.js와 같은 방식) ─────

const ENV = {
  ASK_IP_SALT: "test-salt",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CLOVA_API_KEY: "test-clova-key",
  CHUNKS_RPC: "match_chunks",
};

async function ask(question, { docs, answer, lang = "ko", routes, evalToken }) {
  const saved = Object.fromEntries([...Object.keys(ENV), "SEARCH_ROUTES", "ASK_EVAL_TOKEN"].map((k) => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;
  const calls = { chat: 0, cacheSet: [], cacheGet: 0, logs: [], embed: 0, rewrite: 0, limitHit: 0 };
  Object.assign(process.env, ENV);
  if (routes === undefined) delete process.env.SEARCH_ROUTES;
  else process.env.SEARCH_ROUTES = routes;
  if (evalToken) process.env.ASK_EVAL_TOKEN = evalToken;
  else delete process.env.ASK_EVAL_TOKEN;
  resetMemoryLimit();
  console.log = (line) => calls.logs.push(line);
  console.error = () => {};
  const json = (body) => ({ ok: true, status: 200, json: async () => body });
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/rpc/get_answer_cache")) { calls.cacheGet += 1; return json([]); }
    if (u.endsWith("/rpc/set_answer_cache")) { calls.cacheSet.push(JSON.parse(init.body)); return json(null); }
    if (u.endsWith("/rpc/ask_hit")) { calls.limitHit += 1; return json([{ allowed: true, reason: null, retry_after: 0 }]); }
    if (u.includes("HCX-DASH-002")) { calls.rewrite += 1; return json({ result: { message: { content: JSON.stringify({ queries: [question] }) } } }); }
    if (u.includes("/embedding/v2")) { calls.embed += 1; return json({ result: { embedding: [0.1, 0.2] } }); }
    if (u.endsWith("/rpc/match_chunks")) return json(docs.map((d, i) => ({ ...d, similarity: 0.9 - i * 0.01 })));
    if (new URL(u).pathname === "/rest/v1/chunks") return json([]);
    if (u.includes("HCX-005")) { calls.chat += 1; return json({ result: { message: { content: answer }, finishReason: "stop" } }); }
    throw new Error(`unexpected fetch ${u}`);
  };
  try {
    const res = {
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    const headers = { "content-type": "application/json", "x-forwarded-for": "203.0.113.80", ...(evalToken ? { "x-ask-eval-token": evalToken } : {}) };
    await handler({ method: "POST", headers, body: { question, lang } }, res);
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
    resetMemoryLimit();
  }
}
