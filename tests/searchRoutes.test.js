// 바로 찾기 스위치(SEARCH_ROUTES)와 위치 바로 찾기(api/_lib/placeRoute.js) 테스트 — 12/6, docs/ROLLBACK-1205.md
import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";
import { searchRoutes } from "../api/_lib/searchRoutes.js";
import { routePlace, placeNameStats, isLocationQuestion } from "../api/_lib/placeRoute.js";
import { BUILDING_INFO, allOffices } from "../src/data/buildingInfo.js";

const VEC_DOC = { id: "11338-01", title: "S/W", page: "S/W", url: "https://www.hufs.ac.kr/hufs/11338/subview.do", text: "[S/W > 이용안내] 정보지원팀은 서울캠퍼스 본관 443호에 있다." };
const SW_CURRI = { id: "15033-02", title: "융복합소프트웨어전공", page: "융복합소프트웨어전공", url: "https://www.hufs.ac.kr/hufs/15033/subview.do", text: "[융복합소프트웨어전공 > 교과과정]\n1 | 1,2 | 컴퓨팅사고(교양)" };

// ───── 스위치 ─────

test("스위치: 없거나 비면 둘 다 꺼짐, 쉼표 · 대소문자 · 공백 허용, 모르는 이름 무시", () => {
  for (const v of [undefined, "", " ", ",", "off", "course", "place"]) assert.deepEqual(searchRoutes(v), { courses: false, places: false }, String(v));
  assert.deepEqual(searchRoutes("courses"), { courses: true, places: false });
  assert.deepEqual(searchRoutes("places"), { courses: false, places: true });
  assert.deepEqual(searchRoutes(" Courses , PLACES "), { courses: true, places: true });
});

test("스위치 꺼짐(없음 · 빈 값): 학과 · 위치 질문 모두 22:00과 같은 경로(검색어 정리 + 벡터 검색 + 캐시)", async () => {
  for (const routes of [undefined, ""]) {
    const a = await ask("정보지원팀 어디야", { docs: [VEC_DOC], answer: "정보지원팀은 본관 443호에 있습니다. [1]", routes });
    assert.equal(a.body.mode, "ai");
    assert.equal(a.calls.rewrite, 1);
    assert.equal(a.calls.embed, 1);
    assert.equal(a.calls.cacheGet, 1, "캐시 조회");
    assert.equal(a.body.sources[0].url, VEC_DOC.url);
    assert.equal(a.calls.chatBodies[0].includes("서울캠퍼스 건물 안내"), false);
    const b = await ask("ellt 1학년 전공과목 알려줘", { docs: [SW_CURRI], answer: "x [1]", routes });
    assert.equal(b.body.mode, "guide"); // 12/5 22:00: 이름이 안 맞는 조각을 빼고 학과 홈페이지 안내
    assert.equal(b.calls.embed, 1);
    assert.equal(b.calls.chat, 0);
  }
});

test("courses만 켜면 위치 질문은 그대로 검색, places만 켜면 학과 질문은 그대로 검색", async () => {
  const a = await ask("정보지원팀 어디야", { docs: [VEC_DOC], answer: "본관 443호입니다. [1]", routes: "courses" });
  assert.equal(a.calls.embed, 1);
  const b = await ask("ellt 1학년 전공과목 알려줘", { docs: [SW_CURRI], answer: "x [1]", routes: "places" });
  assert.equal(b.calls.embed, 1);
  assert.equal(b.body.mode, "guide");
});

// ───── 위치 바로 찾기 ─────

test("위치 질문 판별: 어디 · 위치 · 몇 호 · 몇 층 · where · room", () => {
  for (const q of ["정보지원팀 어디야", "원스톱서비스센터 몇 호야", "학생상담센터 위치", "보건실 몇 층이야", "Where is the IT Support Team?", "IT Support Team room"]) assert.equal(isLocationQuestion(q), true, q);
  for (const q of ["정보지원팀 전화번호", "졸업 학점 몇 학점이야", "도서관 운영시간"]) assert.equal(isLocationQuestion(q), false, q);
});

test("위치 바로 찾기: buildingInfo.js 그 줄만(건물 · 층 · 호실), 전화번호 없음, 출처 링크", () => {
  const r = routePlace("정보지원팀 어디야");
  assert.deepEqual(r.names, ["정보지원팀"]);
  assert.equal(r.docs.length, 1);
  assert.match(r.docs[0].text, /정보지원팀: 본관 4층 443호/);
  assert.equal(/\d{2,3}-\d{3,4}-\d{4}/.test(r.docs.map((d) => d.text).join("\n")), false, "전화번호 없음");
  assert.ok(r.docs[0].url.startsWith("http"));
  assert.match(routePlace("원스톱서비스센터 몇 호야").docs[0].text, /118호/);
  assert.match(routePlace("학생상담센터 위치").docs[0].text, /국제학사 및 학생회관 3층 345호/);
  assert.match(routePlace("Where is the IT Support Team?", "en").docs[0].text, /443호/);
});

test("위치 바로 찾기: 긴 이름이 이김, 같은 이름 여러 곳은 모두, 일반 이름 · 위치 말 없음 · 모르는 이름은 null", () => {
  const counsel = routePlace("학생상담센터 상담실 어디야");
  assert.deepEqual(counsel.names, ["학생상담센터 상담실"]);
  const copy = routePlace("복사실 어디야");
  const copyRows = Object.values(BUILDING_INFO).flatMap((b) => allOffices(b.offices)).filter((o) => o.name?.ko === "복사실" && (o.room || o.floor));
  assert.equal(copy.docs.length, Math.min(6, copyRows.length));
  for (const q of ["매점 어디야", "안내실 어디야", "정보지원팀 전화번호", "졸업 학점 몇 학점이야", "없는부서 어디야", "본관 어디야"]) assert.equal(routePlace(q), null, q);
});

test("인식하는 이름 수 · 뺀 일반 이름(보고용)", () => {
  const s = placeNameStats();
  assert.ok(s.names > 300, `이름 ${s.names}개`);
  assert.ok(s.generic.includes("매점") && s.generic.includes("안내실"));
});

test("ask.js 위치 바로 찾기(places): 검색어 정리 · 임베딩 · 캐시 없이 그 줄만 AI에, 출처는 buildingInfo 근거 주소", async () => {
  const { body, calls } = await ask("정보지원팀 어디야", { docs: [VEC_DOC], answer: "정보지원팀은 본관 4층 443호에 있습니다. [1]", routes: "courses,places" });
  assert.equal(body.mode, "ai");
  assert.equal(calls.rewrite + calls.embed + calls.cacheGet + calls.cacheSet.length, 0);
  assert.equal(calls.chat, 1);
  assert.ok(calls.chatBodies[0].includes("정보지원팀: 본관 4층 443호"));
  assert.equal(calls.chatBodies[0].includes("S/W"), false, "벡터 검색 조각 없음");
  assert.equal(body.sources.length, 1);
  assert.notEqual(body.sources[0].url, VEC_DOC.url);
});

test("ask.js 위치 바로 찾기: 표에 없는 위치 질문은 지금처럼 검색", async () => {
  const { calls } = await ask("셔틀버스 타는 곳 어디야", { docs: [VEC_DOC], answer: "x [1]", routes: "courses,places" });
  assert.equal(calls.embed, 1);
});

test("ask.js 학과 바로 찾기(courses): 'LAI 1학년 수업에 컴퓨터프로그래밍기초 있어?'도 그 학과 · 학년 표만", async () => {
  const { body, calls } = await ask("Language & AI융합학부 1학년 수업에 컴퓨터프로그래밍기초 있어?", { docs: [SW_CURRI], answer: "네, 1학년 1학기에 컴퓨터프로그래밍기초(3학점, 전공필수)가 있습니다. [1]", routes: "courses,places" });
  assert.equal(body.mode, "ai");
  assert.equal(calls.embed + calls.rewrite, 0);
  assert.ok(calls.chatBodies[0].includes("Language & AI융합전공 > 1학년"));
  assert.equal(calls.chatBodies[0].includes("융복합소프트웨어"), false);
});

// ───── ask.js 호출 도우미(tests/deptCurriculum.test.js와 같은 방식) ─────

const ENV = {
  ASK_IP_SALT: "test-salt",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CLOVA_API_KEY: "test-clova-key",
  CHUNKS_RPC: "match_chunks",
};

async function ask(question, { docs, answer, lang = "ko", routes }) {
  const saved = Object.fromEntries([...Object.keys(ENV), "SEARCH_ROUTES"].map((k) => [k, process.env[k]]));
  const savedEval = process.env.ASK_EVAL_TOKEN;
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;
  const calls = { chat: 0, chatBodies: [], cacheSet: [], cacheGet: 0, logs: [], embed: 0, rewrite: 0 };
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
    if (u.endsWith("/rpc/get_answer_cache")) { calls.cacheGet += 1; return json([]); }
    if (u.endsWith("/rpc/set_answer_cache")) {
      calls.cacheSet.push(JSON.parse(init.body));
      return json(null);
    }
    if (u.endsWith("/rpc/ask_hit")) return json([{ allowed: true, reason: null, retry_after: 0 }]);
    if (u.includes("HCX-DASH-002")) { calls.rewrite += 1; return json({ result: { message: { content: JSON.stringify({ queries: [question] }) } } }); }
    if (u.includes("/embedding/v2")) { calls.embed += 1; return json({ result: { embedding: [0.1, 0.2] } }); }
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
    await handler({ method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.79" }, body: { question, lang } }, res);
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
