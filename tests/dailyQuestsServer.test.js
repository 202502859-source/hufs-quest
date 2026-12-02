// 일일 퀘스트 서버 규칙(api/quiz-answer.js 퀴즈 · 부스 · 팻말, api/quest-complete.js 완주, api/check-in.js 출석, progress.daily).
// 12/2 경험치 개편: 연속 보너스 · 하루 5개 · 120, 스탬프 경험치 10 · 오답 시 반납 + 잠금, 출석 연속 보너스, 포인트 0. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUIZ } from "../src/data/quiz.js";
import { QUIZ_DAILY_CAP, STAMP_EXP, STAMP_RALLY_REWARD } from "../shared/progressRules.js";
import { STAMP_RALLY_IDS, boothOptionId, boothQuestionsFor } from "../shared/stampRally.js";
import { resetProgressRateLimit } from "../api/_lib/progressServer.js";
import { createProgressHandler } from "../api/progress.js";
import { createQuizAnswerHandler } from "../api/quiz-answer.js";
import { createQuestCompleteHandler } from "../api/quest-complete.js";
import { createCheckInHandler } from "../api/check-in.js";
import { createFakeSupabase, createMockRes } from "./helpers/fakeProgressDb.js";

const headers = { authorization: "Bearer hufs-token" };

function setup(iso = "2026-11-27T03:00:00Z", options = {}) {
  resetProgressRateLimit();
  let current = new Date(iso);
  const now = () => current;
  const supabase = createFakeSupabase({ users: { "hufs-token": { id: "u-hufs", email: "student@hufs.ac.kr" } }, now, ...options });
  const call = (handler, method, body) => async (payload = body) => {
    const res = createMockRes();
    await handler({ method, headers, body: payload }, res);
    return res;
  };
  return {
    supabase,
    setTime: (next) => (current = new Date(next)),
    progress: call(createProgressHandler({ supabase, now }), "GET"),
    quiz: call(createQuizAnswerHandler({ supabase, now }), "POST"),
    quest: call(createQuestCompleteHandler({ supabase, now }), "POST"),
    checkIn: call(createCheckInHandler({ supabase, now }), "POST"),
  };
}
const DAY = "2026-11-27";
// 하루 2문제(12/2): 두 문제의 보기 id를 문제 순서대로. rightId = 둘 다 정답, wrongId = 첫 문제 정답 · 둘째 문제 오답
const rightId = (id, day = DAY) => boothQuestionsFor(id, day).map((q) => boothOptionId(q.answer));
const wrongId = (id, day = DAY) => boothQuestionsFor(id, day).map((q, i) => boothOptionId(i === 1 ? (q.answer + 1) % 3 : q.answer));
const booth = (buildingId, choiceIds) => ({ kind: "booth", buildingId, choiceIds });
const sign = (buildingId) => ({ kind: "sign", buildingId });
const answer = (q, correct = true) => ({ questionId: q.id, choice: correct ? q.answer : !q.answer });

test("부스 정답(두 문제 모두): 스탬프 + 경험치 20(날짜 · 부스당 1회), 다시 답하면 already", async () => {
  const s = setup();
  const ok = await s.quiz(booth("library", rightId("library")));
  assert.equal(ok.statusCode, 200);
  assert.deepEqual([ok.body.result, ok.body.correct, ok.body.gained, ok.body.returned], ["ok", true, { exp: STAMP_EXP, points: 0 }, null]);
  assert.deepEqual(ok.body.results, [true, true], "문제별 정답 여부");
  assert.deepEqual(ok.body.progress.daily.stamps, ["library"]);
  assert.equal(ok.body.progress.exp, 20);
  assert.deepEqual(s.supabase.rewardLog.map((r) => [r.source, r.ref_id, r.exp, r.points]), [["stamp", "2026-11-27:library", 20, 0]]);

  const again = await s.quiz(booth("library", rightId("library")));
  assert.deepEqual([again.body.result, again.body.gained], ["already", { exp: 0, points: 0 }]);
  assert.equal(s.supabase.rewardLog.length, 1, "같은 날 같은 부스는 한 번만 기록");
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 20);
});

test("부스 오답: 스탬프가 없으면 반납 없이 잠금만, 잠긴 부스는 정답을 보내도 locked, 팻말을 열면 풀림", async () => {
  const s = setup();
  const wrong = await s.quiz(booth("library", wrongId("library")));
  assert.deepEqual([wrong.body.result, wrong.body.correct, wrong.body.returned, wrong.body.results], ["wrong", false, null, [true, false]], "하나만 틀려도 오답");
  assert.equal(s.supabase.rpcCalls.find((c) => c.fn === "answer_rally_booth").params.p_correct, false, "DB 함수에는 '둘 다 정답'만 true로");
  assert.deepEqual([wrong.body.progress.daily.stamps, wrong.body.progress.daily.locked, wrong.body.progress.daily.boothTries], [[], ["library"], { library: 1 }]);
  assert.equal(s.supabase.rewardLog.length, 0, "오답은 보상 기록 없음");

  const locked = await s.quiz(booth("library", rightId("library")));
  assert.deepEqual([locked.body.result, locked.body.gained], ["locked", { exp: 0, points: 0 }]);
  assert.deepEqual(locked.body.progress.daily.stamps, []);
  // 다른 건물 팻말로는 풀리지 않음
  assert.equal((await s.quiz(sign("main"))).body.result, "ok");
  assert.equal((await s.quiz(booth("library", rightId("library")))).body.result, "locked");

  const view = await s.quiz(sign("library"));
  assert.deepEqual([view.statusCode, view.body.result, view.body.progress.daily.locked], [200, "unlocked", []]);
  assert.equal((await s.quiz(sign("library"))).body.result, "ok", "이미 풀린 부스");
  const ok = await s.quiz(booth("library", rightId("library")));
  assert.deepEqual([ok.body.result, ok.body.gained.exp, ok.body.progress.daily.boothTries], ["ok", 20, { library: 1 }]);
});

test("부스 오답(12/2 23시: 반납 없음): 받은 스탬프 · 경험치는 그대로이고 그 부스만 잠김", async () => {
  const s = setup();
  for (const id of ["library", "union"]) assert.equal((await s.quiz(booth(id, rightId(id)))).body.result, "ok");
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 40);

  const wrong = await s.quiz(booth("main", wrongId("main")));
  assert.deepEqual([wrong.body.result, wrong.body.returned], ["wrong", null], "반납 없음(returned는 늘 null)");
  assert.deepEqual([wrong.body.progress.daily.stamps, wrong.body.progress.daily.locked], [["library", "union"], ["main"]]);
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 40, "이미 받은 경험치는 그대로");

  // 들고 있는 학생회관 부스는 already
  const again = await s.quiz(booth("union", rightId("union")));
  assert.deepEqual([again.body.result, again.body.gained, again.body.progress.daily.stamps], ["already", { exp: 0, points: 0 }, ["library", "union"]]);
  assert.equal(s.supabase.rewardLog.filter((r) => r.source === "stamp").length, 2);

  // 본관은 팻말을 열어야 다시 도전, 처음 받는 스탬프라 경험치 20
  assert.equal((await s.quiz(booth("main", rightId("main")))).body.result, "locked");
  await s.quiz(sign("main"));
  const main = await s.quiz(booth("main", rightId("main")));
  assert.deepEqual([main.body.result, main.body.gained.exp, main.body.progress.daily.stamps], ["ok", 20, ["library", "union", "main"]]);
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 60);
});

test("부스 요청 검증: 대상 아닌 건물 · 없는 보기 id · 보기 id가 2개가 아닌 요청은 400, 응답에 이메일 · user_id 없음", async () => {
  const s = setup();
  const two = ["o0", "o0"];
  const bad = [
    booth("cyber", two),
    booth("gatehouse", two),
    booth("library", ["o0", "o3"]),
    booth("library", ["o0"]),
    booth("library", ["o0", "o0", "o0"]),
    booth("library", [0, 1]),
    booth("library", "o0"),
    booth("library", []),
    booth("library", null),
    booth(undefined, two),
    { kind: "booth" },
    { kind: "booth", buildingId: "library" },
    sign("cyber"),
    sign(undefined),
    { kind: "sign" },
  ];
  for (const body of bad) {
    const res = await s.quiz(body);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(s.supabase.rewardLog.length, 0);
  assert.equal(s.supabase.rpcCalls.length, 0, "잘못된 요청은 DB 함수를 부르지 않음");
  const ok = await s.quiz(booth("union", rightId("union")));
  assert.equal(ok.body.result, "ok");
  assert.doesNotMatch(JSON.stringify(ok.body), /u-hufs|student@|hufs\.ac\.kr/);
});

test("옛 화면의 보기 1개짜리 요청(choiceId · choiceIndex): 스탬프를 건드리지 않고 409 새로고침 안내", async () => {
  const s = setup();
  assert.equal((await s.quiz(booth("library", rightId("library")))).body.result, "ok");
  const calls = s.supabase.rpcCalls.length;
  const legacy = [
    { kind: "booth", buildingId: "union", choiceId: "o0" },
    { kind: "booth", buildingId: "union", choiceId: "o1" },
    { kind: "booth", buildingId: "union", choiceIndex: 0 },
    { kind: "booth", buildingId: "union", choiceIndex: "0" },
  ];
  for (const body of legacy) {
    const res = await s.quiz(body);
    assert.equal(res.statusCode, 409, JSON.stringify(body));
    assert.equal(res.body.error, "booth_refresh_required");
    assert.match(res.body.message, /새로고침/);
  }
  assert.equal(s.supabase.rpcCalls.length, calls, "DB 함수를 부르지 않음 — 맞든 틀리든 스탬프 · 잠금이 그대로");
  const after = (await s.progress()).body.progress.daily;
  assert.deepEqual([after.stamps, after.locked, after.boothTries], [["library"], [], {}]);
});

test("서버가 DB 함수에 넘기는 숫자는 모두 shared/progressRules.js 상수", async () => {
  const s = setup();
  await s.quiz(answer(QUIZ[0]));
  await s.quiz(booth("library", rightId("library")));
  await s.checkIn();
  const call = (fn) => s.supabase.rpcCalls.find((c) => c.fn === fn)?.params;
  const quiz = call("record_quiz_answer_v2");
  assert.deepEqual([quiz.p_reward_exp, quiz.p_streak_step, quiz.p_streak_max_bonus, quiz.p_daily_count, quiz.p_daily_cap], [10, 10, 20, 5, 120]);
  assert.equal(call("answer_rally_booth").p_stamp_exp, 20);
  assert.equal(call("answer_rally_booth").p_correct, true);
  const checkIn = call("daily_check_in_v2");
  assert.deepEqual([checkIn.p_base_exp, checkIn.p_streak_step, checkIn.p_cycle_days], [10, 5, 7]);
  assert.ok(!s.supabase.rpcCalls.some((c) => ["record_quiz_answer", "daily_check_in"].includes(c.fn)), "옛 DB 함수는 부르지 않음");
});

test("O/X 퀴즈: 연속 정답 10 → 20 → 30, 틀리면 0으로, 이미 받은 문제는 already, 없는 문제 400", async () => {
  const s = setup();
  const first = await s.quiz(answer(QUIZ[0]));
  assert.deepEqual([first.body.result, first.body.gained, first.body.streak], ["ok", { exp: 10, points: 0 }, { count: 1, bonus: 0 }]);
  const second = await s.quiz(answer(QUIZ[1]));
  assert.deepEqual([second.body.result, second.body.gained.exp, second.body.streak], ["ok", 20, { count: 2, bonus: 10 }]);
  assert.deepEqual([second.body.progress.daily.quizCorrect, second.body.progress.daily.quizStreak, second.body.progress.quiz.todayExp], [2, 2, 30]);

  const again = await s.quiz(answer(QUIZ[0]));
  assert.deepEqual([again.body.result, again.body.streak.count], ["already", 2], "이미 받은 문제는 연속을 바꾸지 않음");
  const wrong = await s.quiz(answer(QUIZ[2], false));
  assert.deepEqual([wrong.body.result, wrong.body.streak, wrong.body.progress.daily.quizStreak], ["wrong", { count: 0, bonus: 0 }, 0]);
  const afterWrong = await s.quiz(answer(QUIZ[2]));
  assert.deepEqual([afterWrong.body.result, afterWrong.body.gained.exp, afterWrong.body.streak], ["ok", 10, { count: 1, bonus: 0 }]);

  assert.equal((await s.quiz({ questionId: "no-such", choice: true })).statusCode, 400);
  assert.equal((await s.quiz({ questionId: QUIZ[0].id, choice: "O" })).statusCode, 400);
});

test("일일 퀴즈 상한: 연속 5개 10 + 20 + 30 + 30 + 30 = 120, 6번째는 cap(0). 보너스(dailyQuiz)는 없어져 400", async () => {
  const s = setup();
  const gained = [];
  for (let i = 0; i < 5; i++) {
    const res = await s.quiz(answer(QUIZ[i]));
    assert.equal(res.body.result, "ok");
    gained.push(res.body.gained.exp);
  }
  assert.deepEqual(gained, [10, 20, 30, 30, 30]);
  const sixth = await s.quiz(answer(QUIZ[5]));
  assert.deepEqual([sixth.body.result, sixth.body.gained.exp], ["cap", 0]);
  assert.deepEqual([sixth.body.progress.daily.quizCorrect, sixth.body.progress.daily.quizGoal, sixth.body.progress.quiz.todayExp, sixth.body.progress.quiz.dailyCap], [5, 5, 120, QUIZ_DAILY_CAP]);
  assert.equal("quizBonusDone" in sixth.body.progress.daily, false);
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 120);

  const bonus = await s.quest({ questId: "dailyQuiz" });
  assert.equal(bonus.statusCode, 400, "일일 퀴즈 보너스는 12/2에 없앰");
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 120);

  // 다음 날: 어제 cap이던 문제로 다시 받고, 연속도 1부터
  s.setTime("2026-11-27T15:00:00Z");
  const next = await s.quiz(answer(QUIZ[5]));
  assert.deepEqual([next.body.result, next.body.gained.exp, next.body.streak.count, next.body.progress.daily.quizCorrect], ["ok", 10, 1, 1]);
});

test("랠리: 스탬프 3개면 400, 4개면 완주 보상(80 EXP · 포인트 0), 같은 날 두 번째는 already, 다음 날 다시 지급", async () => {
  const s = setup("2026-11-27T03:00:00Z");
  for (const id of STAMP_RALLY_IDS.slice(0, 3)) assert.equal((await s.quiz(booth(id, rightId(id)))).body.result, "ok");
  assert.equal((await s.quest({ questId: "stampRally" })).statusCode, 400);

  // 받는 순서는 자유: 마지막 한 곳을 받으면 완주 가능
  const last = await s.quiz(booth("humanities", rightId("humanities")));
  assert.deepEqual(last.body.progress.daily.stamps, STAMP_RALLY_IDS);
  assert.equal(last.body.progress.daily.rallyDone, false);
  const done = await s.quest({ questId: "stampRally" });
  assert.deepEqual([done.body.result, done.body.gained], ["ok", STAMP_RALLY_REWARD]);
  assert.deepEqual(STAMP_RALLY_REWARD, { exp: 80, points: 0 });
  assert.equal(done.body.progress.daily.rallyDone, true);
  assert.equal((await s.quest({ questId: "stampRally" })).body.result, "already");
  assert.deepEqual([s.supabase.profiles.get("u-hufs").total_exp, s.supabase.profiles.get("u-hufs").points], [160, 0], "스탬프 4 × 20 + 완주 80");

  // 한국 시간 자정이 지나면 스탬프 · 완주 · 잠금이 0으로, 다시 모으면 또 받음
  s.setTime("2026-11-27T15:00:00Z"); // 한국 시간 11/28 00:00
  const next = await s.progress();
  const d = next.body.progress.daily;
  assert.deepEqual([d.date, d.stamps, d.locked, d.boothTries, d.rallyDone, d.quizCorrect, d.quizStreak], ["2026-11-28", [], [], {}, false, 0, 0]);
  assert.equal((await s.quest({ questId: "stampRally" })).statusCode, 400, "새 날에는 스탬프가 없어 완주 불가");
  for (const id of STAMP_RALLY_IDS) assert.equal((await s.quiz(booth(id, rightId(id, "2026-11-28")))).body.gained.exp, 20);
  assert.equal((await s.quest({ questId: "stampRally" })).body.result, "ok");
  assert.deepEqual(s.supabase.questLog.map((r) => r.quest_id), ["stampRally:2026-11-27", "stampRally:2026-11-28"]);
  assert.deepEqual([s.supabase.profiles.get("u-hufs").total_exp, s.supabase.profiles.get("u-hufs").points], [320, 0]);
});

test("랠리: 마지막 부스에서 틀려도 받은 3개는 그대로, 팻말을 열고 다시 맞히면 바로 완주", async () => {
  const s = setup();
  for (const id of ["library", "union", "main"]) await s.quiz(booth(id, rightId(id)));
  const wrong = await s.quiz(booth("humanities", wrongId("humanities")));
  assert.deepEqual([wrong.body.returned, wrong.body.progress.daily.stamps, wrong.body.progress.daily.locked], [null, ["library", "union", "main"], ["humanities"]]);
  assert.equal((await s.quest({ questId: "stampRally" })).statusCode, 400, "아직 3곳");
  await s.quiz(sign("humanities"));
  await s.quiz(booth("humanities", rightId("humanities")));
  const done = await s.quest({ questId: "stampRally" });
  assert.deepEqual([done.body.result, done.body.gained.exp], ["ok", 80]);
  assert.equal(s.supabase.profiles.get("u-hufs").total_exp, 160, "스탬프 4 × 20 + 완주 80");
});

test("출석: 경험치 10 + 연속 보너스, 하루 한 번, 하루를 거르면 1일째부터, 8일째는 1일째로", async () => {
  const s = setup("2026-11-20T03:00:00Z");
  const days = [];
  for (let i = 0; i < 9; i++) {
    s.setTime(new Date(Date.parse("2026-11-20T03:00:00Z") + i * 86_400_000).toISOString());
    const res = await s.checkIn();
    assert.equal(res.body.result, "ok");
    assert.equal(res.body.gained.points, 0);
    days.push([res.body.streak.day, res.body.streak.base, res.body.streak.bonus, res.body.gained.exp]);
  }
  assert.deepEqual(days, [
    [1, 10, 0, 10],
    [2, 10, 5, 15],
    [3, 10, 10, 20],
    [4, 10, 15, 25],
    [5, 10, 20, 30],
    [6, 10, 25, 35],
    [7, 10, 30, 40],
    [1, 10, 0, 10],
    [2, 10, 5, 15],
  ]);
  const twice = await s.checkIn();
  assert.deepEqual([twice.body.result, twice.body.gained, "streak" in twice.body], ["already", { exp: 0, points: 0 }, false]);
  assert.deepEqual([s.supabase.profiles.get("u-hufs").total_exp, s.supabase.profiles.get("u-hufs").points], [200, 0]);
  assert.ok(s.supabase.rewardLog.every((r) => r.source === "check-in" && r.points === 0));

  // 하루를 거르면 1일째부터
  s.setTime("2026-11-30T03:00:00Z"); // 11/29를 거름
  const after = await s.checkIn();
  assert.deepEqual(after.body.streak, { day: 1, base: 10, bonus: 0 });
});

test("출석: 12/2 이전의 출석 기록(포인트 5, 경험치 0)도 연속 일수에 셈", async () => {
  const s = setup("2026-12-02T03:00:00Z");
  for (const day of ["2026-11-30", "2026-12-01"]) s.supabase.rewardLog.push({ user_id: "u-hufs", source: "check-in", ref_id: day, exp: 0, points: 5, day });
  const res = await s.checkIn();
  assert.deepEqual([res.body.result, res.body.streak, res.body.gained.exp], ["ok", { day: 3, base: 10, bonus: 10 }, 20]);
});

test("013 SQL 실행 전(새 표 없음): 진행 불러오기는 옛 방식으로 동작, 새 저장은 500(저장하지 못했어요)", async () => {
  const s = setup("2026-11-27T03:00:00Z", { missingNewTables: true });
  // 옛 코드가 오늘 남긴 스탬프 줄(reward_log에만 있음)
  s.supabase.rewardLog.push({ user_id: "u-hufs", source: "stamp", ref_id: "2026-11-27:library", exp: 0, points: 0, day: "2026-11-27" });
  const res = await s.progress();
  assert.equal(res.statusCode, 200);
  assert.deepEqual([res.body.progress.daily.stamps, res.body.progress.daily.locked, res.body.progress.daily.quizStreak], [["library"], [], 0]);
  assert.equal((await s.quiz(answer(QUIZ[0]))).statusCode, 500);
  assert.equal((await s.quiz(booth("union", rightId("union")))).statusCode, 500);
  assert.equal((await s.checkIn()).statusCode, 500);
});

test("배포한 날 옛 코드로 받은 스탬프(reward_log에만 있음)도 이어서 씀: 화면에 보이고, 다른 부스에서 틀려도 그대로", async () => {
  const s = setup();
  s.supabase.rewardLog.push({ user_id: "u-hufs", source: "stamp", ref_id: "2026-11-27:library", exp: 0, points: 0, day: "2026-11-27" });
  assert.deepEqual((await s.progress()).body.progress.daily.stamps, ["library"]);
  const wrong = await s.quiz(booth("union", wrongId("union")));
  assert.deepEqual([wrong.body.returned, wrong.body.progress.daily.stamps], [null, ["library"]]);
  const again = await s.quiz(booth("library", rightId("library")));
  assert.deepEqual([again.body.result, again.body.gained.exp], ["already", 0]);
});

test("11/24 이전의 영구 stampRally · 12/2 이전의 dailyQuiz 완료 기록은 completedQuests에서 빠지고, 일일 랠리는 새로 진행", async () => {
  const s = setup();
  s.supabase.questLog.push({ user_id: "u-hufs", quest_id: "stampRally" }, { user_id: "u-hufs", quest_id: "doubleMajor" }, { user_id: "u-hufs", quest_id: "dailyQuiz:2026-11-27" });
  const before = await s.progress();
  assert.deepEqual(before.body.progress.completedQuests, ["doubleMajor"]);
  assert.equal(before.body.progress.daily.rallyDone, false);
  for (const id of STAMP_RALLY_IDS) await s.quiz(booth(id, rightId(id)));
  assert.equal((await s.quest({ questId: "stampRally" })).body.result, "ok");
});

test("퀘스트 완료 검증: 범위 밖 · 날짜를 직접 붙인 id · dailyQuiz는 400, 영구 퀘스트 doubleMajor는 경험치 10 · 포인트 0", async () => {
  const s = setup();
  for (const questId of ["mockReg", "stampRally:2026-11-27", "dailyQuiz:2026-11-27", "dailyQuiz", "", 3]) {
    assert.equal((await s.quest({ questId })).statusCode, 400, String(questId));
  }
  const dm = await s.quest({ questId: "doubleMajor" });
  assert.deepEqual([dm.body.result, dm.body.gained], ["ok", { exp: 10, points: 0 }]);
});
