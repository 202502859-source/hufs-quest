// 검색 경험치(12/2 경험치 개편 2/3): 서명 영수증(api/_lib/searchReceipt.js) · 지급 서버 함수(api/search-reward.js) · 화면 로직(src/searchReward.js). 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SEARCH_DAILY_CAP, SEARCH_DAILY_COUNT, SEARCH_REWARD_EXP, searchRewardOutcome } from "../shared/progressRules.js";
import { SEARCH_RECEIPT_TTL_MS, accountHashFor, issueSearchReceipt, questionHashFor, verifySearchReceipt } from "../api/_lib/searchReceipt.js";
import { ipHash } from "../api/_lib/usageLimit.js";
import { resetProgressRateLimit } from "../api/_lib/progressServer.js";
import { createSearchRewardHandler } from "../api/search-reward.js";
import { createProgressHandler } from "../api/progress.js";
import { createMockServer } from "../src/data/progressMock.js";
import { applyProgress, resetSession, session, setLang, t } from "../src/state.js";
import { claimSearchRewardFor, searchRewardText } from "../src/searchReward.js";
import { createFakeSupabase, createMockRes } from "./helpers/fakeProgressDb.js";

const env = { ASK_IP_SALT: "test-salt" };
const NOW = new Date("2026-12-02T03:00:00Z"); // 한국 시간 12/2 12:00
const DAY = "2026-12-02";
const USER = "u-hufs";
const OTHER = "u-other";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// api/ask.js가 하는 것과 같은 방법으로 영수증을 만듭니다(usageLimit.js의 계정 해시 = 소금 + 한국 날짜 + "user:<id>").
const issue = (question, { user = USER, mode = "ai", now = NOW, salt = env.ASK_IP_SALT, who = "student" } = {}) =>
  issueSearchReceipt({ who, accountHash: ipHash(`user:${user}`, salt, new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)), question, mode, env: { ASK_IP_SALT: salt }, now });

test("규칙: 검색 경험치 20, 하루 3번 · 60, 같은 질문 반복 0", () => {
  assert.deepEqual([SEARCH_REWARD_EXP, SEARCH_DAILY_COUNT, SEARCH_DAILY_CAP], [20, 3, 60]);
  assert.deepEqual(searchRewardOutcome({ todayCount: 0, todayExp: 0 }), { result: "ok", exp: 20, count: 1 });
  assert.deepEqual(searchRewardOutcome({ todayCount: 2, todayExp: 40 }), { result: "ok", exp: 20, count: 3 });
  assert.deepEqual(searchRewardOutcome({ todayCount: 3, todayExp: 60 }), { result: "cap", exp: 0, count: 3 });
  assert.deepEqual(searchRewardOutcome({ alreadyAsked: true, todayCount: 1, todayExp: 20 }), { result: "already", exp: 0, count: 1 });
});

test("영수증 발급: 로그인 학생의 ai · evidence 답에만. 게스트 · eval · none · clarify · 소금 없음은 null", () => {
  assert.equal(typeof issue("이중전공 신청 기간은?"), "string");
  assert.equal(typeof issue("이중전공 신청 기간은?", { mode: "evidence" }), "string");
  for (const mode of ["none", "clarify", "local", "busy", "limit", null]) assert.equal(issue("q", { mode }), null, String(mode));
  for (const who of ["guest", "eval", null]) assert.equal(issue("q", { who }), null, String(who));
  assert.equal(issueSearchReceipt({ who: "student", accountHash: accountHashFor(USER, "s", DAY), question: "q", mode: "ai", env: {}, now: NOW }), null, "소금이 없으면 발급하지 않음");
  assert.equal(issueSearchReceipt({ who: "student", accountHash: "203.0.113.7", question: "q", mode: "ai", env, now: NOW }), null, "계정 해시가 아니면 발급하지 않음");
});

test("영수증 내용: 계정 해시 · 한국 날짜 · 질문 해시 · mode · 발급 시각만. 질문 내용 · user id · 이메일 없음", () => {
  const question = "계절학기 최대 학점은?";
  const receipt = issue(question, { mode: "evidence" });
  const [body, signature] = receipt.split(".");
  assert.match(signature, /^[0-9a-f]{64}$/);
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  assert.deepEqual(Object.keys(payload).sort(), ["a", "d", "m", "q", "t"]);
  assert.deepEqual([payload.a, payload.d, payload.m, payload.t], [accountHashFor(USER, "test-salt", DAY), DAY, "evidence", NOW.getTime()]);
  assert.match(payload.q, /^[0-9a-f]{64}$/);
  const raw = Buffer.from(body, "base64url").toString("utf8");
  assert.ok(!raw.includes(question) && !raw.includes("계절학기") && !raw.includes(USER) && !raw.includes("@"), "질문 · 계정 원문이 없음");
  assert.ok(receipt.length <= 600);
});

test("질문 해시: 공백 · 대소문자 · 끝의 물음표를 정리한 뒤 같으면 같은 해시, 다른 사람 · 다른 날이면 다른 해시", () => {
  const a = accountHashFor(USER, "test-salt", DAY);
  const h = (q, account = a) => questionHashFor(q, account, "test-salt");
  assert.equal(h("이중전공  신청 기간은?"), h(" 이중전공 신청 기간은 "));
  assert.equal(h("What is GPA?"), h("what is gpa"));
  assert.notEqual(h("이중전공 신청 기간은?"), h("부전공 신청 기간은?"));
  assert.notEqual(h("q"), h("q", accountHashFor(OTHER, "test-salt", DAY)), "다른 계정");
  assert.notEqual(h("q"), h("q", accountHashFor(USER, "test-salt", "2026-12-03")), "다른 날");
});

test("영수증 확인: 정상은 통과, 위조 · 다른 계정 · 어제 · 만료는 거절", () => {
  const receipt = issue("이중전공 신청 기간은?");
  const ok = verifySearchReceipt(receipt, { userId: USER, env, now: new Date(NOW.getTime() + 60_000) });
  assert.deepEqual([ok.ok, ok.mode], [true, "ai"]);
  assert.equal(ok.questionHash, questionHashFor("이중전공 신청 기간은?", accountHashFor(USER, "test-salt", DAY), "test-salt"));

  const reason = (r, opts = {}) => verifySearchReceipt(r, { userId: USER, env, now: NOW, ...opts }).reason;
  // 위조: 서명을 바꿈 · 내용을 고쳐 mode를 바꿈 · 다른 키(용도 접두어 없는 소금, 다른 소금)로 서명
  const [body, signature] = receipt.split(".");
  assert.equal(reason(`${body}.${"0".repeat(64)}`), "signature");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString("utf8")), q: "f".repeat(64) }), "utf8").toString("base64url");
  assert.equal(reason(`${forged}.${signature}`), "signature", "내용을 고치면 서명이 맞지 않음");
  assert.equal(reason(issue("이중전공 신청 기간은?", { salt: "other-salt" })), "signature");
  // 다른 계정이 받은 영수증
  assert.equal(reason(receipt, { userId: OTHER }), "account");
  assert.equal(reason(issue("q", { user: OTHER })), "account");
  // 어제 영수증(자정을 넘김), 10분 지난 영수증
  const lateNight = new Date("2026-12-02T14:58:00Z"); // 한국 시간 12/2 23:58
  assert.equal(reason(issue("q", { now: lateNight }), { now: new Date("2026-12-02T15:01:00Z") }), "date", "한국 날짜가 바뀌면 10분 안이어도 거절");
  assert.equal(reason(receipt, { now: new Date(NOW.getTime() + SEARCH_RECEIPT_TTL_MS + 1000) }), "expired");
  assert.equal(reason(receipt, { now: new Date(NOW.getTime() + SEARCH_RECEIPT_TTL_MS - 1000) }), undefined, "10분 안이면 통과");
  assert.equal(reason(issue("q", { now: new Date(NOW.getTime() + 5 * 60_000) })), "expired", "미래 시각");
  // 모양이 다른 값
  for (const bad of [undefined, null, 3, "", "abc", "a.b.c", `${body}.`, `${body}.xyz`, "x".repeat(700)]) assert.equal(reason(bad), "malformed", String(bad).slice(0, 20));
  assert.equal(verifySearchReceipt(receipt, { userId: USER, env: {}, now: NOW }).reason, "malformed", "서버에 소금이 없으면 모두 거절");
});

function setup(iso = NOW.toISOString(), options = {}) {
  resetProgressRateLimit();
  let current = new Date(iso);
  const now = () => current;
  const users = { "hufs-token": { id: USER, email: "student@hufs.ac.kr" }, "other-token": { id: OTHER, email: "other@hufs.ac.kr" }, "gmail-token": { id: "u-gmail", email: "x@gmail.com" } };
  const supabase = createFakeSupabase({ users, now, ...options });
  const handler = createSearchRewardHandler({ supabase, now, env });
  const post = async (receipt, token = "hufs-token", method = "POST") => {
    const res = createMockRes();
    await handler({ method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: { receipt } }, res);
    return res;
  };
  return { supabase, post, now, setTime: (next) => (current = new Date(next)), progress: createProgressHandler({ supabase, now }) };
}

test("서버: 근거 있는 답 영수증이면 +20, 하루 3번 · 60까지, 4번째는 0(cap)", async () => {
  const s = setup();
  const results = [];
  for (const q of ["질문 하나", "질문 둘", "질문 셋", "질문 넷"]) results.push((await s.post(issue(q, { mode: q === "질문 둘" ? "evidence" : "ai" }))).body);
  assert.deepEqual(results.map((r) => r.result), ["ok", "ok", "ok", "cap"]);
  assert.deepEqual(results.map((r) => r.gained), [20, 20, 20, 0].map((exp) => ({ exp, points: 0 })));
  assert.deepEqual(results.map((r) => r.today), [1, 2, 3, 3].map((count) => ({ count, limit: 3 })));
  assert.deepEqual(results.map((r) => r.progress.daily.searchCount), [1, 2, 3, 3]);
  assert.equal(results[3].progress.daily.searchGoal, 3);
  assert.deepEqual([s.supabase.profiles.get(USER).total_exp, s.supabase.profiles.get(USER).points], [60, 0]);
  assert.deepEqual(results.map((r) => r.leveledUp), [false, true, false, false], "누적 40에서 Lv.2(12/3: 40 + 20(n − 1))");
  const rows = s.supabase.rewardLog.filter((r) => r.source === "search");
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => /^2026-12-02:[0-9a-f]{64}$/.test(r.ref_id) && r.exp === 20), "ref_id는 날짜:질문 해시(질문 내용 없음)");
  // DB 함수에 넘기는 숫자는 상수
  const call = s.supabase.rpcCalls.find((c) => c.fn === "grant_search_reward").params;
  assert.deepEqual([call.p_reward_exp, call.p_daily_count, call.p_daily_cap], [20, 3, 60]);

  // 다음 날에는 다시 받음
  s.setTime("2026-12-02T15:10:00Z");
  const next = await s.post(issue("질문 하나", { now: s.now() }));
  assert.deepEqual([next.body.result, next.body.today.count], ["ok", 1]);
});

test("서버: 같은 날 같은 질문 반복은 0(already) — 공백 · 대소문자만 다른 질문, 같은 영수증 다시 보내기 포함", async () => {
  const s = setup();
  const first = issue("이중전공 신청 기간은?");
  assert.equal((await s.post(first)).body.result, "ok");
  const replay = await s.post(first);
  assert.deepEqual([replay.body.result, replay.body.gained.exp, replay.body.today.count], ["already", 0, 1], "같은 영수증을 다시 보내도 0");
  const again = await s.post(issue("  이중전공  신청 기간은 ", { mode: "evidence" }));
  assert.deepEqual([again.body.result, again.body.gained.exp], ["already", 0]);
  assert.equal(s.supabase.profiles.get(USER).total_exp, 20);
  // 다른 계정은 같은 질문으로 따로 받음
  const other = await s.post(issue("이중전공 신청 기간은?", { user: OTHER }), "other-token");
  assert.deepEqual([other.body.result, other.body.today.count], ["ok", 1]);
});

test("서버: 위조 · 다른 계정 · 어제 · 만료 영수증은 400, 로그인 없으면 401, 학교 메일 아니면 403. 지급 없음", async () => {
  const s = setup();
  const good = issue("질문");
  const [body] = good.split(".");
  const cases = [
    [`${body}.${"a".repeat(64)}`, "hufs-token", "signature"],
    [issue("질문", { salt: "wrong" }), "hufs-token", "signature"],
    [good, "other-token", "account"],
    [issue("질문", { now: new Date("2026-12-01T03:00:00Z") }), "hufs-token", "date"],
    [issue("질문", { now: new Date(NOW.getTime() - SEARCH_RECEIPT_TTL_MS - 5000) }), "hufs-token", "expired"],
    ["mock:질문", "hufs-token", "malformed"],
    [undefined, "hufs-token", "malformed"],
  ];
  for (const [receipt, token, reason] of cases) {
    const res = await s.post(receipt, token);
    assert.deepEqual([res.statusCode, res.body.error, res.body.reason], [400, "invalid_receipt", reason], reason);
  }
  assert.equal((await s.post(good, null)).statusCode, 401);
  assert.equal((await s.post(good, "nope")).statusCode, 401);
  assert.equal((await s.post(good, "gmail-token")).statusCode, 403);
  assert.equal((await s.post(good, "hufs-token", "GET")).statusCode, 405);
  assert.equal(s.supabase.rpcCalls.length, 0, "거절된 요청은 DB 함수를 부르지 않음");
  assert.equal(s.supabase.rewardLog.length, 0);
  const ok = await s.post(good);
  assert.equal(ok.body.result, "ok");
  assert.doesNotMatch(JSON.stringify(ok.body), /u-hufs|student@|hufs\.ac\.kr|test-salt/);
});

test("서버: 014 SQL 실행 전이면 500(지급 없음), 진행 불러오기는 그대로", async () => {
  const s = setup(NOW.toISOString(), { missingNewTables: true });
  assert.equal((await s.post(issue("질문"))).statusCode, 500);
  const res = createMockRes();
  await s.progress({ method: "GET", headers: { authorization: "Bearer hufs-token" } }, res);
  assert.deepEqual([res.statusCode, res.body.progress.daily.searchCount], [200, 0]);
});

// ── 화면 로직 ──
function student(server) {
  resetSession();
  session.mode = "student";
  applyProgress(server.getProgress().progress);
}
const mockApi = (server, calls = []) => ({
  calls,
  claimSearchReward: async (receipt) => {
    calls.push(receipt);
    return JSON.parse(JSON.stringify(server.claimSearchReward({ receipt })));
  },
});

test("화면: 재학생이 영수증 붙은 ai · evidence 답을 받았을 때만 요청. none · clarify · busy · limit · local · 영수증 없음 · 게스트는 요청 없음", async () => {
  const server = createMockServer({ now: () => NOW });
  student(server);
  const api = mockApi(server);
  for (const answer of [
    { mode: "none", answer: null },
    { mode: "clarify", rewardReceipt: "mock:q" },
    { mode: "busy" },
    { mode: "limit" },
    { mode: "local", answer: "원문", rewardReceipt: "mock:q" },
    { mode: "ai", answer: "답" },
    { mode: "ai", answer: "답", rewardReceipt: 3 },
    null,
  ]) {
    assert.equal(await claimSearchRewardFor(answer, { api }), null, JSON.stringify(answer));
  }
  assert.deepEqual(api.calls, []);

  const reward = await claimSearchRewardFor({ mode: "ai", answer: "답", rewardReceipt: "mock:이중전공 신청 기간은?" }, { api });
  assert.deepEqual(reward, { result: "ok", exp: 20, count: 1, limit: 3 });
  assert.deepEqual([session.exp, session.daily.searchCount, session.pendingReward.exp], [20, 1, 20]);

  resetSession(); // 게스트
  assert.equal(await claimSearchRewardFor({ mode: "ai", answer: "답", rewardReceipt: "mock:q" }, { api }), null);
  assert.equal(api.calls.length, 1, "게스트는 서버를 부르지 않음");
});

test("화면: 같은 질문 0 · 4번째 0, 표시 문구 '+20 EXP · 오늘 검색 2/3번'. 요청이 실패해도 오류 없이 null", async () => {
  const server = createMockServer({ now: () => NOW });
  student(server);
  const api = mockApi(server);
  const ask = (q, mode = "ai") => claimSearchRewardFor({ mode, answer: "답", rewardReceipt: `mock:${q}` }, { api });
  await ask("하나");
  const second = await ask("둘", "evidence");
  setLang("ko");
  const text = searchRewardText(second);
  assert.deepEqual([text.key, text.earned, t(text.key, text.vars)], ["searchReward", true, "+20 EXP · 오늘 검색 2/3번"]);
  setLang("en");
  assert.equal(t(text.key, text.vars), "+20 EXP · search today 2/3");
  setLang("ko");
  const same = await ask(" 하나 ");
  assert.deepEqual([same.result, same.exp, searchRewardText(same).earned], ["already", 0, false]);
  assert.equal(t(searchRewardText(same).key, searchRewardText(same).vars), "오늘 이미 물어본 질문이에요 (오늘 검색 2/3번)");
  await ask("셋");
  const fourth = await ask("넷");
  assert.deepEqual([fourth.result, fourth.exp, fourth.count], ["cap", 0, 3]);
  assert.equal(t(searchRewardText(fourth).key, searchRewardText(fourth).vars), "오늘 검색 경험치는 다 받았어요 (3/3번)");
  assert.equal(session.exp, 20, "누적 60 → Lv.2 20/60");
  assert.equal(searchRewardText(null), null);

  const before = { exp: session.exp, count: session.daily.searchCount };
  const failing = { claimSearchReward: async () => Promise.reject(Object.assign(new Error("500"), { status: 500 })) };
  assert.equal(await claimSearchRewardFor({ mode: "ai", answer: "답", rewardReceipt: "mock:다섯" }, { api: failing }), null);
  assert.deepEqual({ exp: session.exp, count: session.daily.searchCount }, before, "실패하면 화면에서 임시로 주지 않음");
});

test("api/ask.js: 영수증 한 칸만 덧붙임 — 캐시에서 바로 주는 답 · ai · evidence 세 곳, 지시문 · 검색 설정 · 캐시 저장은 그대로", () => {
  const ask = read("../api/ask.js");
  assert.equal(ask.split('...rewardReceipt("ai")').length - 1, 2, "캐시 적중 답과 새 ai 답");
  assert.equal(ask.split('...rewardReceipt("evidence")').length - 1, 1);
  assert.ok(ask.includes('answer: cached.answer, sources: cached.sources, ...rewardReceipt("ai")'), "캐시에서 바로 돌려주는 답에도 붙음");
  assert.ok(ask.includes("await setAnswerCache({ cacheKey, lang, answer, sources });"), "캐시에는 영수증을 저장하지 않음");
  for (const mode of ["none", "clarify"]) assert.ok(!new RegExp(`mode: "${mode}"[^\\n]*rewardReceipt`).test(ask), `${mode} 답에는 없음`);
  const dialog = read("../src/scenes/DialogScene.js");
  assert.ok(dialog.indexOf("this.showResult(question, result, lang);") < dialog.indexOf("await claimSearchRewardFor(result)"), "답을 먼저 보여 준 뒤 경험치를 요청");
  const sql = read("../supabase/014_search_reward.sql").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.grant_search_reward\([^)]*\) FROM PUBLIC, anon, authenticated;/);
  assert.ok(!/CREATE TABLE|ALTER TABLE|DROP /.test(sql), "새 표 · 기존 표 변경 없음");
  assert.ok(!/p_\w+:\s*\d/.test(read("../api/search-reward.js").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "DB 함수 인자에 숫자를 직접 넣지 않음");
});
