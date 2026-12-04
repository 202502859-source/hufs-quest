// 검색 답변 "틀린 내용 제보하기"(12/4)를 확인합니다. 실행: npm test
// shared/answerReport.js(입력 검사) · api/answer-report.js(서버, Supabase는 가짜) · supabase/016_answer_reports.sql(규칙이 파일에 있는지)
// · src/data/answerReportApi.js(보낼 값 · 응답 문구 · 게스트) · src/state.js(문구 ko · en)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANSWER_REPORT_LIMITS, validateAnswerReport } from "../shared/answerReport.js";
import { resetProgressRateLimit } from "../api/_lib/progressServer.js";
import { ANSWER_REPORT_DAILY_LIMIT, ANSWER_REPORT_GLOBAL_DAILY_LIMIT, createAnswerReportHandler } from "../api/answer-report.js";
import {
  answerReportEntry,
  answerReportResultMessage,
  buildAnswerReportPayload,
  isReportableAnswer,
  sendAnswerReport,
} from "../src/data/answerReportApi.js";
import { setLang, t } from "../src/state.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const ok = (over = {}) => ({
  question: "휴학은 최대 몇 년이야?",
  answer: "일반휴학은 통산 3년까지 할 수 있습니다[1].",
  sources: ["https://www.hufs.ac.kr/hufs/11281/subview.do"],
  lang: "ko",
  flags: { mode: "ai" },
  ...over,
});

// ───────── 입력 검사 ─────────

test("입력 검사: 질문 1~200자 · 답변 1~3000자 · 언어 ko/en", () => {
  assert.deepEqual(ANSWER_REPORT_LIMITS, { question: 200, answer: 3000, sources: 5, url: 300 });
  const good = validateAnswerReport(ok({ question: "  휴학 기간 ", answer: " 3년 " }));
  assert.deepEqual(good, { ok: true, value: { question: "휴학 기간", answer: "3년", sources: ["https://www.hufs.ac.kr/hufs/11281/subview.do"], lang: "ko", flags: { mode: "ai" } } });
  const codes = (over) => validateAnswerReport(ok(over)).problems ?? [];
  assert.equal(validateAnswerReport(ok({ question: "가".repeat(200), answer: "나".repeat(3000) })).ok, true, "경계값은 통과");
  assert.deepEqual(codes({ question: "가".repeat(201) }), [{ field: "question", code: "too_long" }]);
  assert.deepEqual(codes({ answer: "나".repeat(3001) }), [{ field: "answer", code: "too_long" }]);
  assert.deepEqual(codes({ question: "   " }), [{ field: "question", code: "required" }]);
  assert.deepEqual(codes({ answer: undefined }), [{ field: "answer", code: "required" }]);
  assert.deepEqual(codes({ answer: 3 }), [{ field: "answer", code: "type" }]);
  assert.deepEqual(codes({ lang: "ja" }), [{ field: "lang", code: "unknown" }]);
  assert.deepEqual(codes({ lang: undefined }), [{ field: "lang", code: "required" }]);
  assert.deepEqual(validateAnswerReport(null).problems, [{ field: "body", code: "type" }]);
  assert.deepEqual(validateAnswerReport([]).problems, [{ field: "body", code: "type" }]);
});

test("입력 검사: 출처는 https 주소 최대 5개(같은 주소는 한 번), 없으면 빈 목록", () => {
  const codes = (sources) => validateAnswerReport(ok({ sources })).problems ?? [];
  const url = (i) => `https://www.hufs.ac.kr/page/${i}`;
  assert.equal(validateAnswerReport(ok({ sources: [1, 2, 3, 4, 5].map(url) })).ok, true);
  assert.deepEqual(codes([1, 2, 3, 4, 5, 6].map(url)), [{ field: "sources", code: "too_many" }]);
  assert.deepEqual(codes(["http://www.hufs.ac.kr/"]), [{ field: "sources", code: "https_only" }]);
  assert.deepEqual(codes(["javascript:alert(1)"]), [{ field: "sources", code: "https_only" }]);
  assert.deepEqual(codes(["주소 아님"]), [{ field: "sources", code: "format" }]);
  assert.deepEqual(codes(["https://user:pw@hufs.ac.kr/"]), [{ field: "sources", code: "format" }]);
  assert.deepEqual(codes([`https://www.hufs.ac.kr/${"a".repeat(300)}`]), [{ field: "sources", code: "too_long" }]);
  assert.deepEqual(codes([{ url: url(1) }]), [{ field: "sources", code: "type" }]);
  assert.deepEqual(codes("https://www.hufs.ac.kr/"), [{ field: "sources", code: "type" }]);
  assert.deepEqual(validateAnswerReport(ok({ sources: [url(1), url(1)] })).value.sources, [url(1)]);
  assert.deepEqual(validateAnswerReport(ok({ sources: undefined })).value.sources, []);
});

test("입력 검사: 질문에 전화번호 · 이메일 · 카카오 링크가 있으면 거절(contactProblem), 답변 속 부서 번호는 그대로", () => {
  const codes = (question) => validateAnswerReport(ok({ question })).problems ?? [];
  assert.deepEqual(codes("제 번호 010-1234-5678로 알려 주세요"), [{ field: "question", code: "phone" }]);
  assert.deepEqual(codes("02 2173 2114 맞아?"), [{ field: "question", code: "phone" }]);
  assert.deepEqual(codes("abc@hufs.ac.kr 로 보내 줘"), [{ field: "question", code: "email" }]);
  assert.deepEqual(codes("open.kakao.com/o/x 휴학"), [{ field: "question", code: "kakao" }]);
  assert.equal(validateAnswerReport(ok({ answer: "학사종합지원센터 02-2173-2114로 문의하세요." })).ok, true);
  assert.equal(validateAnswerReport(ok({ question: "2025-1학기 휴학 신청 기간" })).ok, true, "날짜 · 학기는 연락처가 아님");
});

test("입력 검사: flags는 답변에 이미 있는 표시만(mode · evidence · pinned · cached · campus · term), 모르는 키는 거절", () => {
  const value = (flags) => validateAnswerReport(ok({ flags })).value?.flags;
  assert.deepEqual(value({ mode: "evidence", evidence: true, cached: true, pinned: false }), { mode: "evidence", evidence: true, cached: true });
  assert.deepEqual(value(undefined), {});
  const codes = (flags) => validateAnswerReport(ok({ flags })).problems ?? [];
  assert.deepEqual(codes({ mode: "none" }), [{ field: "flags", code: "unknown" }]);
  assert.deepEqual(codes({ email: "a@b.c" }), [{ field: "flags", code: "unknown" }]);
  assert.deepEqual(codes({ cached: "yes" }), [{ field: "flags", code: "unknown" }]);
  assert.deepEqual(codes([]), [{ field: "flags", code: "type" }]);
});

test("입력 검사: 질문에 학번 모양(20으로 시작하는 연속 9자리)이 있으면 student_id로 거절, 화면 문구는 실패 문구 그대로", () => {
  const codes = (question) => validateAnswerReport(ok({ question })).problems ?? [];
  for (const q of ["제 학번 202502859인데 휴학 돼?", "202312345", "학번:202100001로 조회", "２０２４１２３４５ 휴학"]) {
    assert.deepEqual(codes(q), [{ field: "question", code: "student_id" }], q);
  }
  for (const q of ["2025학년도 휴학", "2026-1학기 등록금", "1202502859 번호", "20250285 여덟 자리", "302502859", "2025 02 859"]) {
    assert.ok(!codes(q).some((p) => p.code === "student_id"), q);
  }
  assert.equal(validateAnswerReport(ok({ answer: "공지 번호 202512345" })).ok, true, "답변은 검사하지 않음");
  assert.deepEqual(answerReportResultMessage(400, { error: "invalid_report", problems: [{ field: "question", code: "student_id" }] }), { key: "answerReportFail", ok: false });
});

// ───────── POST /api/answer-report ─────────

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

// 016의 submit_answer_report를 흉내: 계정당 하루 p_user_limit, env 전체 p_global_limit
function fakeSupabase({ fail = false } = {}) {
  const reports = [];
  const usage = new Map();
  const calls = [];
  return {
    reports,
    calls,
    usage,
    auth: {
      async getUser(token) {
        const users = { a: { id: "user-uuid-a", email: "a@hufs.ac.kr" }, b: { id: "user-uuid-b", email: "b@hufs.ac.kr" }, gmail: { id: "u-g", email: "g@gmail.com" } };
        return users[token] ? { data: { user: users[token] }, error: null } : { data: { user: null }, error: { message: "bad" } };
      },
    },
    async rpc(fn, p) {
      calls.push({ fn, params: p });
      if (fail) return { data: null, error: { code: "42883" } };
      const key = `${p.p_env}:${p.p_user_id}`;
      const mine = usage.get(key) ?? 0;
      const all = [...usage.entries()].filter(([k]) => k.startsWith(`${p.p_env}:`)).reduce((s, [, v]) => s + v, 0);
      if (all >= p.p_global_limit) return { data: [{ result: "limited", reason: "global" }], error: null };
      if (mine >= p.p_user_limit) return { data: [{ result: "limited", reason: "day" }], error: null };
      usage.set(key, mine + 1);
      reports.push({ user_id: p.p_user_id, env: p.p_env, question: p.p_question, answer: p.p_answer, sources: p.p_sources, lang: p.p_lang, flags: p.p_flags, status: "open" });
      return { data: [{ result: "ok", reason: null }], error: null };
    },
  };
}

async function post(handler, token, body, method = "POST") {
  const res = createMockRes();
  await handler({ method, headers: token ? { authorization: `Bearer ${token}` } : {}, body }, res);
  return res;
}

const quietly = async (fn) => {
  const lines = [];
  const orig = { log: console.log, error: console.error };
  console.log = (...a) => lines.push(a.join(" "));
  console.error = (...a) => lines.push(a.join(" "));
  try {
    await fn();
  } finally {
    Object.assign(console, orig);
  }
  return lines;
};

test("제보 API: 로그인 필수(401) · 학교 메일만(403) · POST만(405), 입력 거절은 400(칸 · 코드만, 저장 안 함 · 로그에 내용 없음)", async () => {
  resetProgressRateLimit();
  const supabase = fakeSupabase();
  const handler = createAnswerReportHandler({ supabase });
  assert.equal((await post(handler, null, ok())).statusCode, 401);
  assert.equal((await post(handler, "nobody", ok())).statusCode, 401);
  assert.equal((await post(handler, "gmail", ok())).statusCode, 403);
  assert.equal((await post(handler, "a", ok(), "GET")).statusCode, 405);
  let res;
  const logs = await quietly(async () => {
    res = await post(handler, "a", ok({ question: "제 번호 010-9876-5432" }));
  });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: "invalid_report", problems: [{ field: "question", code: "phone" }] });
  await quietly(async () => {
    res = await post(handler, "a", ok({ answer: "" }));
  });
  assert.equal(res.statusCode, 400);
  assert.equal(supabase.calls.length, 0);
  assert.ok(logs.every((l) => !l.includes("9876")));
});

test("제보 API: 접수 200 { result: 'received' }, 계정당 하루 10건(11번째 429), 다른 계정은 따로, 응답 · 로그에 user_id · 내용 없음", async () => {
  resetProgressRateLimit();
  const supabase = fakeSupabase();
  const handler = createAnswerReportHandler({ supabase, vercelEnv: "production" });
  const results = [];
  const logs = await quietly(async () => {
    for (let i = 0; i < ANSWER_REPORT_DAILY_LIMIT + 1; i++) results.push(await post(handler, "a", ok({ question: `휴학 질문 ${i}` })));
    results.push(await post(handler, "b", ok()));
  });
  assert.equal(ANSWER_REPORT_DAILY_LIMIT, 10);
  assert.equal(ANSWER_REPORT_GLOBAL_DAILY_LIMIT, 300);
  assert.deepEqual(results.slice(0, 10).map((r) => [r.statusCode, r.body.result]), Array(10).fill([200, "received"]));
  assert.equal(results[10].statusCode, 429);
  assert.deepEqual(results[10].body, { error: "report_limited", reason: "day", limit: 10 });
  assert.equal(results[11].statusCode, 200, "다른 계정은 따로 셈");
  assert.equal(supabase.reports.length, 11);
  assert.deepEqual(supabase.reports[0], {
    user_id: "user-uuid-a",
    env: "production",
    question: "휴학 질문 0",
    answer: "일반휴학은 통산 3년까지 할 수 있습니다[1].",
    sources: ["https://www.hufs.ac.kr/hufs/11281/subview.do"],
    lang: "ko",
    flags: { mode: "ai" },
    status: "open",
  });
  assert.equal(supabase.calls[0].fn, "submit_answer_report");
  assert.equal(supabase.calls[0].params.p_user_limit, 10);
  assert.equal(supabase.calls[0].params.p_global_limit, 300);
  assert.ok(!("p_email" in supabase.calls[0].params), "이메일은 보내지 않음");
  for (const r of results) assert.ok(!JSON.stringify(r.body).includes("user-uuid"));
  const parsed = logs.map((l) => JSON.parse(l));
  assert.ok(parsed.every((l) => Object.keys(l).sort().join() === "api,ms,result" && l.api === "answer-report"), "로그는 api · result · ms만");
  assert.ok(logs.every((l) => !l.includes("휴학") && !l.includes("user-uuid")));
});

test("제보 API: env 전체 한도(global) 429, Preview는 env preview, DB 오류면 500", async () => {
  resetProgressRateLimit();
  const supabase = fakeSupabase();
  supabase.usage.set("preview:someone", ANSWER_REPORT_GLOBAL_DAILY_LIMIT);
  let res;
  await quietly(async () => {
    res = await post(createAnswerReportHandler({ supabase, vercelEnv: "preview" }), "a", ok());
  });
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.reason, "global");
  assert.equal(supabase.calls[0].params.p_env, "preview");
  resetProgressRateLimit();
  await quietly(async () => {
    res = await post(createAnswerReportHandler({ supabase: fakeSupabase({ fail: true }) }), "a", ok());
  });
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: "report_save_failed" });
});

// ───────── SQL 016 ─────────

test("SQL 016: 표 · 상태(open/fixed/rejected) · 하루 한도 · RLS(정책 없음) · service_role만, 이메일 · 이름 칼럼 없음, 주석에 달러 기호 두 개 없음", () => {
  const raw = read("../supabase/016_answer_reports.sql");
  const comments = raw.split("\n").filter((l) => l.trim().startsWith("--")).join("\n");
  assert.ok(!comments.includes("$$"), "주석 안 달러 기호 두 개는 SQL 편집기가 함수 시작으로 읽음(015 때 실패)");
  for (const line of raw.split("\n")) {
    const i = line.indexOf("--");
    if (i > 0) assert.ok(!line.slice(i).includes("$$"), `줄 끝 주석: ${line}`);
  }
  const code = raw.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(code, /CREATE TABLE IF NOT EXISTS public\.answer_reports/);
  assert.match(code, /status text NOT NULL DEFAULT 'open' CHECK \(status IN \('open', 'fixed', 'rejected'\)\)/);
  assert.match(code, /char_length\(question\) BETWEEN 1 AND 200/);
  assert.match(code, /char_length\(answer\) BETWEEN 1 AND 3000/);
  assert.match(code, /jsonb_array_length\(sources\) <= 5/);
  assert.match(code, /lang text NOT NULL CHECK \(lang IN \('ko', 'en'\)\)/);
  assert.match(code, /flags jsonb NOT NULL/);
  assert.match(code, /decided_at timestamptz/);
  assert.doesNotMatch(code, /email|\bname text/i, "이메일 · 이름 칼럼 없음");
  assert.match(code, /user_id uuid NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/, "12/31 사용자 삭제 때 같이 지워짐");
  for (const tbl of ["answer_reports", "answer_report_usage"]) {
    assert.match(code, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`));
    assert.match(code, new RegExp(`REVOKE ALL ON TABLE public\\.${tbl} FROM anon, authenticated`));
  }
  assert.doesNotMatch(code, /CREATE POLICY/i, "정책 없음(service_role만)");
  const sig = "public.submit_answer_report(uuid, text, text, text, jsonb, text, jsonb, integer, integer)";
  assert.ok(code.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated`));
  assert.ok(code.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role`));
  assert.match(code, /SECURITY DEFINER\s+SET search_path = ''/);
  assert.match(code, /pg_advisory_xact_lock\(hashtext\('answer_report_hit:' \|\| p_env\)\)/);
  assert.match(code, /IF v_global >= p_global_limit THEN[\s\S]*'global'[\s\S]*IF v_user >= p_user_limit THEN[\s\S]*'day'/);
  assert.doesNotMatch(code, /reward_log|total_exp/, "경험치 보상 없음");
});

// ───────── 화면 쪽(src/data/answerReportApi.js) ─────────

test("화면: 답 글이 있는 답(ai · evidence · local · campus)만 버튼, 게스트는 로그인 안내", () => {
  assert.equal(isReportableAnswer({ mode: "ai", answer: "3년" }), true);
  assert.equal(isReportableAnswer({ mode: "evidence", answer: "원문" }), true);
  assert.equal(isReportableAnswer({ mode: "campus", answer: "서울캠퍼스 기준" }), true);
  for (const mode of ["none", "busy", "limit", "clarify"]) assert.equal(isReportableAnswer({ mode, answer: null }), false, mode);
  assert.equal(isReportableAnswer({ mode: "ai", answer: "  " }), false);
  assert.equal(isReportableAnswer(null), false);
  assert.equal(answerReportEntry({ guest: true }), "guest");
  assert.equal(answerReportEntry({ guest: false }), "confirm");
});

test("화면: 보낼 제보 — 질문 200자 · 답 3000자로 자르고, https 출처 5개까지, flags는 답에 있던 표시만", () => {
  const sources = [
    { title: "a", url: "https://www.hufs.ac.kr/1" },
    { title: "a2", url: "https://www.hufs.ac.kr/1" },
    { title: "b", url: "http://insecure.example/2" },
    ...[3, 4, 5, 6, 7].map((i) => ({ title: `p${i}`, url: `https://www.hufs.ac.kr/${i}` })),
    { title: "g", url: "https://www.hufs.ac.kr/global", campus: true },
  ];
  const payload = buildAnswerReportPayload("가".repeat(250), { mode: "evidence", answer: "나".repeat(3100), sources, termBasis: { label: "2026-1학기" } }, "en");
  assert.equal([...payload.question].length, 200);
  assert.equal([...payload.answer].length, 3000);
  assert.deepEqual(payload.sources, [1, 3, 4, 5, 6].map((i) => `https://www.hufs.ac.kr/${i}`));
  assert.deepEqual(payload.flags, { mode: "evidence", evidence: true, campus: true, term: true });
  assert.equal(payload.lang, "en");
  assert.equal(validateAnswerReport(payload).ok, true, "만든 값은 서버 검사를 통과");
  const plain = buildAnswerReportPayload("휴학?", { mode: "ai", answer: "3년", sources: [] }, "ko");
  assert.deepEqual(plain, { question: "휴학?", answer: "3년", sources: [], lang: "ko", flags: { mode: "ai" } });
});

test("화면: 응답 → 문구(200 완료 · 429 한도 · 401/403 로그인 · 그 밖 실패), 토큰 없으면 보내지 않음", async () => {
  assert.deepEqual(answerReportResultMessage(200, { result: "received" }), { key: "answerReportDone", ok: true });
  assert.deepEqual(answerReportResultMessage(429, {}), { key: "answerReportLimit", ok: false });
  assert.deepEqual(answerReportResultMessage(401, null), { key: "answerReportGuest", ok: false });
  assert.deepEqual(answerReportResultMessage(400, {}), { key: "answerReportFail", ok: false });
  assert.deepEqual(answerReportResultMessage(0, null), { key: "answerReportFail", ok: false });
  let called = false;
  const fetchImpl = async () => {
    called = true;
  };
  assert.deepEqual(await sendAnswerReport({}, { fetchImpl, token: null, authMode: "real" }), { status: 401, body: null });
  assert.equal(called, false);
  const sent = [];
  const res = await sendAnswerReport({ question: "q" }, {
    authMode: "real",
    token: "tok",
    fetchImpl: async (url, init) => {
      sent.push({ url, init });
      return { status: 200, headers: { get: () => "application/json" }, json: async () => ({ result: "received" }) };
    },
  });
  assert.deepEqual(res, { status: 200, body: { result: "received" } });
  assert.equal(sent[0].url, "/api/answer-report");
  assert.equal(sent[0].init.headers.Authorization, "Bearer tok");
  assert.equal(sent[0].init.headers["Content-Type"], "application/json");
  assert.deepEqual(await sendAnswerReport({}, { authMode: "real", token: "tok", fetchImpl: async () => Promise.reject(new Error("net")) }), { status: 0, body: null });
});

test("문구: 제보 키가 ko · en 모두 있고, 로그인 개인정보 안내에 답변 제보 줄", () => {
  const keys = ["answerReport", "answerReportConfirm", "answerReportYes", "answerReportNo", "answerReportSending", "answerReportDone", "answerReportGuest", "answerReportLimit", "answerReportFail", "loginPrivacyAnswerReport"];
  for (const lang of ["ko", "en"]) {
    setLang(lang);
    for (const key of keys) {
      const text = t(key);
      assert.ok(text && text !== key, `${lang} ${key}`);
    }
  }
  setLang("ko");
  assert.equal(t("answerReport"), "틀린 내용 제보하기");
  assert.equal(t("answerReportConfirm"), "이 질문과 답변을 개발팀에 제보할까요?");
  assert.equal(t("answerReportDone"), "제보했어요. 개발팀이 확인할게요.");
  assert.equal(t("answerReportGuest"), "재학생 로그인 후 제보할 수 있어요");
  setLang("en");
  assert.equal(t("answerReport"), "Report wrong answer");
  assert.equal(t("answerReportConfirm"), "Send this question and answer to the dev team?");
  assert.equal(t("answerReportDone"), "Thanks! The dev team will review it.");
  assert.equal(t("answerReportGuest"), "Log in as a student to report");
  setLang("ko");
  assert.match(read("../src/ui/loginOverlay.js"), /"loginPrivacyReport", "loginPrivacyAnswerReport", "loginPrivacyPurpose"/);
  assert.equal(t("loginPrivacyNoQuestions"), "검색창 질문은 저장하지 않아요(직접 제보한 질문은 예외).");
  setLang("en");
  assert.equal(t("loginPrivacyNoQuestions"), "Search questions are not stored (except ones you report).");
  setLang("ko");
});
