// 일일 퀘스트 화면 로직(src/dailyQuests.js): 게스트는 서버를 부르지 않고 메모리로만, 재학생은 서버 응답으로, 자정이 지나면 0으로.
// 12/2 경험치 개편: 부스 오답 시 최근 스탬프 반납 + 잠금 + 보기 섞기(게스트도 같은 규칙), 일일 퀴즈 보너스 없음. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUIZ } from "../src/data/quiz.js";
import { createMockServer } from "../src/data/progressMock.js";
import { STAMP_RALLY_IDS, boothOptionId, boothQuestionsFor } from "../shared/stampRally.js";
import { applyProgress, resetSession, session } from "../src/state.js";
import {
  afterQuizAnswer,
  dailyState,
  hasStamp,
  isBoothLocked,
  nextStop,
  noteSignViewed,
  refreshDailyIfNewDay,
  resetGuestDaily,
  submitBoothAnswer,
  todayBoothOptions,
  todayBoothQuestions,
} from "../src/dailyQuests.js";
import { recordAnswer } from "../src/quizProgress.js";

// 호출을 세는 가짜 서버 통로(progressApi와 같은 모양). 시간은 주입합니다.
function fakeApi(iso) {
  let current = new Date(iso);
  const server = createMockServer({ now: () => current });
  const calls = [];
  const wrap = (name, fn) => async (...args) => {
    calls.push(name);
    return JSON.parse(JSON.stringify(fn(...args)));
  };
  return {
    calls,
    server,
    now: () => current,
    setTime: (next) => (current = new Date(next)),
    api: {
      answerBooth: wrap("answerBooth", (buildingId, choiceIds) => server.answerBooth({ buildingId, choiceIds })),
      viewSign: wrap("viewSign", (buildingId) => server.viewSign({ buildingId })),
      completeQuest: wrap("completeQuest", (questId) => server.completeQuest({ questId })),
      getProgress: wrap("getProgress", () => server.getProgress()),
    },
  };
}
const DAY = "2026-11-27";
// 하루 2문제(12/2): 두 문제의 보기 id를 문제 순서대로. right = 둘 다 정답, wrong = 첫 문제 정답 · 둘째 문제 오답
const right = (id, day = DAY) => boothQuestionsFor(id, day).map((q) => boothOptionId(q.answer));
const wrong = (id, day = DAY) => boothQuestionsFor(id, day).map((q, i) => boothOptionId(i === 1 ? (q.answer + 1) % 3 : q.answer));
const DAY1 = "2026-11-27T03:00:00Z"; // 한국 시간 11/27 12:00

function asGuest(iso = DAY1) {
  resetSession();
  resetGuestDaily();
  const now = new Date(iso);
  dailyState(now);
  return now;
}
function asStudent(env) {
  resetSession();
  session.mode = "student";
  applyProgress(env.server.getProgress().progress);
}

test("게스트: 서버 호출 없이 메모리로 스탬프 · 완주(경험치 없음)", async () => {
  const now = asGuest();
  const env = fakeApi(DAY1);
  const opts = { now, api: env.api };
  assert.deepEqual(todayBoothQuestions("library", now), boothQuestionsFor("library", DAY), "화면과 서버가 같은 함수로 같은 두 문제를 고름");
  assert.equal(todayBoothQuestions("library", now).length, 2);

  const ok = await submitBoothAnswer("library", right("library"), opts);
  assert.deepEqual([ok.result, ok.count, ok.completedNow, ok.stampExp], ["ok", 1, false, 0]);
  assert.equal((await submitBoothAnswer("library", right("library"), opts)).result, "already");
  assert.equal(nextStop(), "union");

  // 순서와 상관없이 받아도 됨: 인문 → 본관 → 학생회관
  for (const id of ["humanities", "main"]) assert.equal((await submitBoothAnswer(id, right(id), opts)).completedNow, false);
  assert.equal(nextStop(), "union");
  const last = await submitBoothAnswer("union", right("union"), opts);
  assert.deepEqual([last.result, last.count, last.completedNow, last.gained], ["ok", 4, true, { exp: 0, points: 0 }]);
  assert.deepEqual(session.daily.stamps, STAMP_RALLY_IDS);
  assert.equal(session.daily.rallyDone, true);
  assert.deepEqual([session.exp, session.level], [0, 1], "게스트는 경험치가 쌓이지 않음");
  assert.equal(nextStop(), null);
  assert.deepEqual(env.calls, [], "게스트는 서버를 한 번도 부르지 않음");
  assert.equal((await submitBoothAnswer("cyber", ["o0", "o0"], opts)).result, "error", "대상이 아닌 건물");
  assert.equal((await submitBoothAnswer("library", ["o0", "o7"], opts)).result, "error", "없는 보기 id");
});

test("게스트도 같은 오답 규칙(12/2 23시: 반납 없음): 받은 스탬프는 그대로 → 부스 잠금 → 팻말을 열어야 재도전 → 보기 순서가 섞임", async () => {
  const now = asGuest();
  const env = fakeApi(DAY1);
  const opts = { now, api: env.api };
  await submitBoothAnswer("library", right("library"), opts);
  await submitBoothAnswer("union", right("union"), opts);
  const before = todayBoothOptions("main", todayBoothQuestions("main", now)[0]).map((o) => o.id);
  assert.deepEqual(before, ["o0", "o1", "o2"], "틀리기 전에는 문제 은행에 적힌 순서");

  const miss = await submitBoothAnswer("main", wrong("main"), opts);
  assert.deepEqual([miss.result, miss.returned, miss.count], ["wrong", null, 2], "틀려도 받은 스탬프 2개는 그대로");
  assert.deepEqual([hasStamp("library"), hasStamp("union"), isBoothLocked("main")], [true, true, true]);
  assert.equal((await submitBoothAnswer("main", right("main"), opts)).result, "locked", "잠긴 부스는 정답을 골라도 locked");
  assert.deepEqual(session.daily.stamps, ["library", "union"], "잠긴 부스에서도 스탬프는 그대로");

  assert.equal(await noteSignViewed("library", opts), false, "다른 건물 팻말로는 풀리지 않음");
  assert.equal(await noteSignViewed("cyber", opts), false, "랠리 대상이 아닌 건물");
  assert.equal(await noteSignViewed("main", opts), true);
  assert.equal(isBoothLocked("main"), false);
  const after = todayBoothOptions("main", todayBoothQuestions("main", now)[0]).map((o) => o.id);
  assert.notDeepEqual(after, before, "다시 열면 보기 순서가 섞여 있음");
  assert.deepEqual([...after].sort(), before, "보기는 같은 3개");
  // 섞인 뒤에도 id로 채점하므로 같은 id가 정답
  assert.equal((await submitBoothAnswer("main", right("main"), opts)).result, "ok");
  assert.deepEqual(env.calls, [], "게스트는 서버를 한 번도 부르지 않음");
});

test("게스트 일일 퀴즈: 처음 맞힌 문제만 세고 5개(DAILY_QUIZ_GOAL)까지, 서버 호출 없음", async () => {
  const now = asGuest();
  const env = fakeApi(DAY1);
  const opts = { now };
  afterQuizAnswer(QUIZ[0].id, "wrong", opts);
  assert.equal(session.daily.quizCorrect, 0);
  afterQuizAnswer(QUIZ[0].id, "guest", opts);
  afterQuizAnswer(QUIZ[0].id, "guest", opts);
  assert.equal(session.daily.quizCorrect, 1, "같은 문제는 한 번만");
  for (let i = 1; i < 4; i++) afterQuizAnswer(QUIZ[i].id, "guest", opts);
  assert.equal(session.daily.quizCorrect, 4);
  for (let i = 4; i < 12; i++) afterQuizAnswer(QUIZ[i].id, "guest", opts);
  assert.equal(session.daily.quizCorrect, 5, "목표(5)에서 멈춤");
  assert.deepEqual([session.exp, session.level], [0, 1]);
  assert.deepEqual(env.calls, []);
  // 게스트의 recordAnswer: 경험치 · 연속 보너스 없음
  assert.deepEqual(await recordAnswer(QUIZ[20], QUIZ[20].answer), { result: "guest", exp: 0, streak: 0, bonus: 0, count: 0, goal: 0 });
  assert.deepEqual(await recordAnswer(QUIZ[21], !QUIZ[21].answer), { result: "wrong", exp: 0, streak: 0, bonus: 0, count: 0, goal: 0 });
});

test("자정 넘김(시간 주입): 게스트는 스탬프 · 잠금 · 일일 퀴즈 카운트가 0으로", async () => {
  const now = asGuest("2026-11-27T14:59:00Z"); // 한국 시간 23:59
  const env = fakeApi(DAY1);
  await submitBoothAnswer("library", right("library"), { now, api: env.api });
  await submitBoothAnswer("union", wrong("union"), { now, api: env.api });
  afterQuizAnswer(QUIZ[0].id, "guest", { now });
  assert.deepEqual([session.daily.stamps, session.daily.locked, session.daily.quizCorrect], [["library"], ["union"], 1], "오답이어도 도서관 스탬프는 그대로이고 학생회관만 잠김");

  assert.equal(await refreshDailyIfNewDay({ now: new Date("2026-11-27T14:59:59Z"), api: env.api }), false, "아직 같은 날");
  const after = new Date("2026-11-27T15:00:30Z"); // 한국 시간 11/28 00:00:30
  assert.equal(await refreshDailyIfNewDay({ now: after, api: env.api }), true);
  assert.deepEqual(session.daily, { date: "2026-11-28", quizCorrect: 0, quizGoal: 5, quizStreak: 0, searchCount: 0, searchGoal: 3, checkIn: { done: false, day: 1, exp: 0 }, stamps: [], locked: [], boothTries: {}, rallyDone: false });
  afterQuizAnswer(QUIZ[0].id, "guest", { now: after });
  assert.equal(session.daily.quizCorrect, 1, "새 날에는 같은 문제도 다시 셈");
  assert.equal((await submitBoothAnswer("union", right("union", "2026-11-28"), { now: after, api: env.api })).result, "ok", "새 날에는 잠금도 풀려 있음");
  assert.deepEqual(env.calls, []);
});

test("재학생: 부스 답(보기 id)은 서버로, 스탬프마다 +20, 4번째 스탬프 직후 자동으로 완주를 요청해 보상(80 EXP)을 받음", async () => {
  const env = fakeApi(DAY1);
  asStudent(env);
  const opts = { now: env.now(), api: env.api };
  for (const id of STAMP_RALLY_IDS.slice(0, 3)) {
    const r = await submitBoothAnswer(id, right(id), opts);
    assert.deepEqual([r.result, r.completedNow, r.stampExp, r.results], ["ok", false, 20, [true, true]]);
  }
  assert.ok(!env.calls.includes("completeQuest"), "3곳까지는 완주 요청 없음");
  const last = await submitBoothAnswer("humanities", right("humanities"), opts);
  assert.deepEqual([last.result, last.count, last.completedNow, last.gained, last.stampExp], ["ok", 4, true, { exp: 80, points: 0 }, 20]);
  assert.equal(env.calls.filter((c) => c === "completeQuest").length, 1);
  assert.deepEqual([session.daily.rallyDone, session.points], [true, 0]);
  assert.deepEqual([session.level, session.exp], [3, 60], "스탬프 80 + 완주 80 = 누적 160 → Lv.3 60/80");
  const again = await submitBoothAnswer("humanities", right("humanities"), opts);
  assert.deepEqual([again.result, again.completedNow], ["already", false]);
  assert.equal(env.calls.filter((c) => c === "completeQuest").length, 1, "이미 완주했으면 다시 요청하지 않음");
});

test("재학생 오답(12/2 23시: 반납 없음): 받은 스탬프는 그대로 + 잠금. 팻말 열어 본 기록은 잠겨 있을 때만 서버로", async () => {
  const env = fakeApi(DAY1);
  asStudent(env);
  const opts = { now: env.now(), api: env.api };
  await submitBoothAnswer("library", right("library"), opts);
  assert.equal(await noteSignViewed("main", opts), false);
  assert.ok(!env.calls.includes("viewSign"), "잠기지 않은 부스의 팻말은 서버에 보내지 않음");

  const miss = await submitBoothAnswer("main", wrong("main"), opts);
  assert.deepEqual([miss.result, miss.returned, miss.count, miss.stampExp, miss.results], ["wrong", null, 1, 0, [true, false]], "둘 중 하나만 틀려도 오답, 받은 스탬프는 그대로");
  assert.deepEqual([session.daily.stamps, session.daily.locked, session.daily.boothTries], [["library"], ["main"], { main: 1 }]);
  assert.deepEqual([session.level, session.exp], [1, 20], "이미 받은 경험치(20)는 깎지 않음");
  assert.equal((await submitBoothAnswer("main", right("main"), opts)).result, "locked");

  assert.equal(await noteSignViewed("main", opts), true, "팻말을 열어 본 기록이 서버에 생기면 풀림");
  assert.equal(env.calls.filter((c) => c === "viewSign").length, 1);
  assert.equal(isBoothLocked("main"), false);
  assert.notDeepEqual(todayBoothOptions("main", todayBoothQuestions("main")[0]).map((o) => o.id), ["o0", "o1", "o2"], "다시 열면 보기 순서가 섞임");
  const main = await submitBoothAnswer("main", right("main"), opts);
  assert.deepEqual([main.result, main.stampExp], ["ok", 20]);
  const again = await submitBoothAnswer("library", right("library"), opts);
  assert.deepEqual([again.result, again.stampExp, session.daily.stamps], ["already", 0, ["library", "main"]], "도서관 스탬프는 계속 들고 있음");
  assert.deepEqual([session.level, session.exp], [2, 0], "누적 40 → Lv.2 0/60");
});

test("재학생 퀴즈: 연속 정답 결과(exp · streak · bonus)는 서버 응답 그대로, 보너스 요청(dailyQuiz)은 보내지 않음", async () => {
  const env = fakeApi(DAY1);
  asStudent(env);
  const gained = [];
  for (let i = 0; i < 6; i++) {
    const response = env.server.answerQuiz({ questionId: QUIZ[i].id, choice: QUIZ[i].answer });
    applyProgress(response.progress);
    gained.push(response.gained.exp);
    assert.equal(afterQuizAnswer(QUIZ[i].id, response.result), undefined, "재학생은 화면에서 따로 할 일이 없음");
  }
  assert.deepEqual(gained, [10, 20, 30, 30, 30, 0]);
  assert.deepEqual(env.calls, [], "일일 퀴즈 보너스를 요청하지 않음");
  assert.deepEqual([session.daily.quizCorrect, session.daily.quizStreak, "quizBonusDone" in session.daily], [5, 5, false]);
});

test("자정 넘김(시간 주입): 재학생은 진행 상태를 다시 불러와 도장 · 일일 퀴즈 카운트가 0으로", async () => {
  const env = fakeApi("2026-11-27T14:00:00Z");
  asStudent(env);
  await submitBoothAnswer("library", right("library"), { now: env.now(), api: env.api });
  applyProgress(env.server.answerQuiz({ questionId: QUIZ[0].id, choice: QUIZ[0].answer }).progress);
  assert.deepEqual([session.daily.stamps, session.daily.quizCorrect], [["library"], 1]);
  env.calls.length = 0;

  assert.equal(await refreshDailyIfNewDay({ now: env.now(), api: env.api }), false);
  assert.deepEqual(env.calls, [], "같은 날에는 서버를 부르지 않음");
  env.setTime("2026-11-27T15:00:40Z"); // 한국 시간 11/28 00:00:40 — 30초마다 확인하면 1분 안에 바뀜
  assert.equal(await refreshDailyIfNewDay({ now: env.now(), api: env.api }), true);
  assert.deepEqual(env.calls, ["getProgress"]);
  assert.deepEqual([session.daily.date, session.daily.stamps, session.daily.quizCorrect, session.daily.quizStreak, session.daily.rallyDone], ["2026-11-28", [], 0, 0, false]);
  assert.deepEqual([session.level, session.exp], [1, 30], "경험치(스탬프 20 + 퀴즈 10)는 그대로");
});
