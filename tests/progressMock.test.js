// 가짜 서버(src/data/progressMock.js)가 PROGRESS_API.md의 서버 규칙(12/2 경험치 개편)을 지키는지 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUIZ } from "../src/data/quiz.js";
import { ProgressApiError, createMockServer } from "../src/data/progressMock.js";
import { kstToday, levelFromTotalExp } from "../shared/progressRules.js";
import { STAMP_RALLY_IDS, boothOptionId, boothQuestionsFor } from "../shared/stampRally.js";

// 시계를 마음대로 옮길 수 있는 가짜 서버를 만듭니다. 시작: 한국 시간 2026-11-19 10:00
function setup(seed = null, start = "2026-11-19T01:00:00Z") {
  let time = new Date(start).getTime();
  const server = createMockServer({ now: () => new Date(time), seed });
  return { server, setTime: (iso) => (time = new Date(iso).getTime()) };
}

const right = (q) => q.answer;
const wrongChoice = (q) => !q.answer;
const boothRight = (id, day) => boothQuestionsFor(id, day).map((q) => boothOptionId(q.answer));
const boothWrong = (id, day) => boothQuestionsFor(id, day).map((q, i) => boothOptionId(i === 1 ? (q.answer + 1) % 3 : q.answer));

test("새 계정은 Lv.1 · 경험치 0, 응답 모양이 문서와 같다", () => {
  const { server } = setup();
  const { progress } = server.getProgress();
  assert.deepEqual(progress, {
    level: 1,
    exp: 0,
    expMax: 40, // 레벨 n → n+1에 40 + 20(n − 1)
    points: 0,
    completedQuests: [],
    quiz: { rewarded: [], answered: [], todayExp: 0, dailyCap: 120 },
    daily: { date: progress.daily.date, quizCorrect: 0, quizGoal: 5, quizStreak: 0, searchCount: 0, searchGoal: 3, checkIn: { done: false, day: 1, exp: 0 }, stamps: [], locked: [], boothTries: {}, rallyDone: false },
  });
});

test("정답이면 경험치 10, 같은 문제를 다시 맞히면 already", () => {
  const { server } = setup();
  const q = QUIZ[0];
  const first = server.answerQuiz({ questionId: q.id, choice: right(q) });
  assert.equal(first.result, "ok");
  assert.equal(first.correct, true);
  assert.deepEqual(first.gained, { exp: 10, points: 0 });
  assert.deepEqual(first.streak, { count: 1, bonus: 0 });
  assert.equal(first.leveledUp, false);
  assert.deepEqual([first.progress.level, first.progress.exp], [1, 10]);
  assert.deepEqual(first.progress.quiz.rewarded, [q.id]);
  assert.equal(first.progress.quiz.todayExp, 10);

  const again = server.answerQuiz({ questionId: q.id, choice: right(q) });
  assert.equal(again.result, "already");
  assert.deepEqual(again.gained, { exp: 0, points: 0 });
  assert.equal(again.leveledUp, false);
  assert.equal(again.progress.exp, 10);
});

test("연속 정답: 10 → 20 → 30 → 30, 틀리면 다시 10부터. 응답 streak로 연출을 정함", () => {
  const { server } = setup();
  const ok = (i) => server.answerQuiz({ questionId: QUIZ[i].id, choice: right(QUIZ[i]) });
  const results = [ok(0), ok(1), ok(2)];
  assert.deepEqual(results.map((r) => r.gained.exp), [10, 20, 30]);
  assert.deepEqual(results.map((r) => r.streak), [{ count: 1, bonus: 0 }, { count: 2, bonus: 10 }, { count: 3, bonus: 20 }]);
  assert.equal(results[2].progress.daily.quizStreak, 3);
  // 누적 60 → Lv.2(시작 50) 10/70: 세 번째 정답에서 레벨 업
  assert.deepEqual(results.map((r) => r.leveledUp), [false, false, true]);

  const miss = server.answerQuiz({ questionId: QUIZ[3].id, choice: wrongChoice(QUIZ[3]) });
  assert.deepEqual([miss.result, miss.streak, miss.progress.daily.quizStreak], ["wrong", { count: 0, bonus: 0 }, 0]);
  const after = ok(3);
  assert.deepEqual([after.gained.exp, after.streak.count], [10, 1]);
});

test("오답이면 wrong, 경험치는 그대로이고 푼 문제(answered)에는 들어간다", () => {
  const { server } = setup();
  const q = QUIZ[1];
  const res = server.answerQuiz({ questionId: q.id, choice: wrongChoice(q) });
  assert.equal(res.result, "wrong");
  assert.equal(res.correct, false);
  assert.deepEqual(res.gained, { exp: 0, points: 0 });
  assert.equal(res.progress.exp, 0);
  assert.equal(res.progress.level, 1);
  assert.deepEqual(res.progress.quiz.answered, [q.id]);
  assert.deepEqual(res.progress.quiz.rewarded, []);
});

test("정답 여부는 화면 값이 아니라 quiz.js의 answer로 판단한다", () => {
  const { server } = setup();
  const oQuestion = QUIZ.find((q) => q.answer === true);
  const xQuestion = QUIZ.find((q) => q.answer === false);
  assert.equal(server.answerQuiz({ questionId: oQuestion.id, choice: true }).result, "ok");
  assert.equal(server.answerQuiz({ questionId: xQuestion.id, choice: true }).result, "wrong");
  assert.equal(server.answerQuiz({ questionId: xQuestion.id, choice: false }).result, "ok");
  // 화면이 "correct: true" 같은 값을 덧붙여 보내도 무시합니다.
  const other = QUIZ.find((q) => q.answer === true && q.id !== oQuestion.id);
  assert.equal(server.answerQuiz({ questionId: other.id, choice: false, correct: true }).result, "wrong");
});

test("없는 문제 ID나 O/X가 아닌 답은 400", () => {
  const { server } = setup();
  assert.throws(() => server.answerQuiz({ questionId: "no-such-question", choice: true }), (e) => e instanceof ProgressApiError && e.status === 400);
  assert.throws(() => server.answerQuiz({ questionId: QUIZ[0].id, choice: "O" }), (e) => e.status === 400);
});

test("하루 정답 5개(120)를 넘기면 cap, 한국 시간 날짜가 바뀌면 다시 받는다", () => {
  const { server, setTime } = setup(null, "2026-11-19T14:00:00Z"); // 한국 시간 23:00
  QUIZ.slice(0, 5).forEach((q) => assert.equal(server.answerQuiz({ questionId: q.id, choice: right(q) }).result, "ok"));

  const sixth = QUIZ[5];
  const capped = server.answerQuiz({ questionId: sixth.id, choice: right(sixth) });
  assert.equal(capped.result, "cap");
  assert.deepEqual(capped.gained, { exp: 0, points: 0 });
  assert.equal(capped.progress.quiz.todayExp, 120);
  assert.equal(capped.progress.daily.quizCorrect, 5);
  assert.deepEqual([capped.progress.level, capped.progress.exp], [3, 20]); // 누적 120 = Lv.3 20/80

  setTime("2026-11-19T14:59:59Z"); // 한국 시간 23:59:59 — 아직 같은 날
  assert.equal(server.answerQuiz({ questionId: sixth.id, choice: right(sixth) }).result, "cap");

  setTime("2026-11-19T15:00:00Z"); // 한국 시간 11/20 00:00 — UTC로는 아직 11/19
  const nextDay = server.answerQuiz({ questionId: sixth.id, choice: right(sixth) });
  assert.equal(nextDay.result, "ok");
  assert.deepEqual([nextDay.gained.exp, nextDay.streak.count], [10, 1], "날짜가 바뀌면 연속 정답도 1부터");
  assert.equal(nextDay.progress.quiz.todayExp, 10);
  assert.equal(nextDay.progress.daily.quizCorrect, 1, "날짜가 바뀌면 일일 퀴즈 정답 수도 새로 셈");
  assert.deepEqual([nextDay.progress.level, nextDay.progress.exp], [3, 30]); // 누적 130 → Lv.3 30/80
});

test("출석은 하루 한 번 ok(경험치 10 + 연속 보너스), 두 번째는 already, 다음 날 2일째 +5", () => {
  const { server, setTime } = setup();
  const first = server.checkIn();
  assert.equal(first.result, "ok");
  assert.deepEqual(first.gained, { exp: 10, points: 0 });
  assert.deepEqual(first.streak, { day: 1, base: 10, bonus: 0 });
  assert.deepEqual([first.progress.exp, first.progress.points], [10, 0]);

  const second = server.checkIn();
  assert.equal(second.result, "already");
  assert.deepEqual(second.gained, { exp: 0, points: 0 });
  assert.equal("streak" in second, false);

  setTime("2026-11-19T15:00:00Z");
  const next = server.checkIn();
  assert.deepEqual([next.result, next.gained.exp, next.streak], ["ok", 15, { day: 2, base: 10, bonus: 5 }]);
  assert.equal(server.getProgress().progress.exp, 25);
  // 하루를 거르면 1일째부터
  setTime("2026-11-21T15:00:00Z");
  assert.deepEqual(server.checkIn().streak, { day: 1, base: 10, bonus: 0 });
});

test("?mock=checkin6 계정: 어제까지 6일 연속 → 오늘 7일째 +10 · 보너스 +30, 내일은 1일째로", () => {
  const { server, setTime } = setup("checkin6");
  const today = server.checkIn();
  assert.deepEqual([today.gained.exp, today.streak], [40, { day: 7, base: 10, bonus: 30 }]);
  setTime("2026-11-20T01:00:00Z");
  assert.deepEqual(server.checkIn().streak, { day: 1, base: 10, bonus: 0 });
});

test("퀘스트 완료는 경험치 10 · 포인트 0, 두 번째는 already, 목록 밖(mockReg · dailyQuiz)은 400", () => {
  const { server } = setup();
  const done = server.completeQuest({ questId: "doubleMajor" });
  assert.equal(done.result, "ok");
  assert.deepEqual(done.gained, { exp: 10, points: 0 });
  assert.deepEqual(done.progress.completedQuests, ["doubleMajor"]);
  assert.equal(done.progress.points, 0);

  const again = server.completeQuest({ questId: "doubleMajor" });
  assert.equal(again.result, "already");

  assert.throws(() => server.completeQuest({ questId: "mockReg" }), (e) => e.status === 400);
  assert.throws(() => server.completeQuest({ questId: "dailyQuiz" }), (e) => e.status === 400, "일일 퀴즈 보너스는 12/2에 없앰");
});

test("부스(하루 2문제): 둘 다 정답이면 스탬프 +20, 하나라도 틀리면 잠금(받은 스탬프는 그대로), 팻말을 열면 풀림", () => {
  const { server } = setup();
  const day = "2026-11-19";
  const ok = (id) => server.answerBooth({ buildingId: id, choiceIds: boothRight(id, day) });
  assert.deepEqual([ok("library").gained.exp, ok("union").gained.exp], [20, 20]);

  const wrong = server.answerBooth({ buildingId: "main", choiceIds: boothWrong("main", day) });
  assert.deepEqual([wrong.result, wrong.returned, wrong.gained.exp, wrong.results], ["wrong", null, 0, [true, false]]);
  assert.deepEqual([wrong.progress.daily.stamps, wrong.progress.daily.locked, wrong.progress.daily.boothTries], [["library", "union"], ["main"], { main: 1 }]);
  assert.deepEqual([wrong.progress.level, wrong.progress.exp], [2, 0], "받은 경험치는 깎지 않음(누적 40 → Lv.2 0/60)");

  assert.equal(ok("main").result, "locked");
  assert.deepEqual(server.viewSign({ buildingId: "main" }).result, "unlocked");
  assert.equal(server.viewSign({ buildingId: "main" }).result, "ok");
  assert.deepEqual([ok("main").gained.exp, ok("union").result], [20, "already"], "본관은 처음이라 20, 학생회관은 계속 들고 있어 already");
  assert.equal(server.getProgress().progress.exp, 20, "누적 60 → Lv.2 20/60");
  assert.throws(() => server.answerBooth({ buildingId: "library", choiceIds: ["o0", "o9"] }), (e) => e.status === 400);
  assert.throws(() => server.viewSign({ buildingId: "cyber" }), (e) => e.status === 400);
  // 옛 화면의 보기 1개짜리 요청(choiceId · choiceIndex)은 스탬프를 건드리지 않고 409
  const heldBefore = server.getProgress().progress.daily.stamps.length;
  assert.throws(() => server.answerBooth({ buildingId: "humanities", choiceIndex: 0 }), (e) => e.status === 409);
  assert.throws(() => server.answerBooth({ buildingId: "humanities", choiceId: "o0" }), (e) => e.status === 409);
  assert.equal(server.getProgress().progress.daily.stamps.length, heldBefore);
  // 보기 id가 1개뿐인 배열도 400
  assert.throws(() => server.answerBooth({ buildingId: "humanities", choiceIds: ["o0"] }), (e) => e.status === 400);
  assert.equal(server.answerBooth({ buildingId: "humanities", choiceIds: boothRight("humanities", day) }).result, "ok");
});

test("레벨 계산: 레벨 n → n+1에 40 + 20(n − 1), 도달하면 레벨업 · 이월", () => {
  assert.deepEqual(levelFromTotalExp(0), { level: 1, exp: 0, expMax: 40 });
  assert.deepEqual(levelFromTotalExp(39), { level: 1, exp: 39, expMax: 40 });
  assert.deepEqual(levelFromTotalExp(40), { level: 2, exp: 0, expMax: 60 });
  assert.deepEqual(levelFromTotalExp(250), { level: 4, exp: 70, expMax: 100 }); // Lv.4 시작 누적 180

  // 이틀에 걸쳐 연속 정답 10문제(하루 120씩, 누적 240): 누적 60에서 Lv.2, 120에서 Lv.3, 180에서 Lv.4
  const { server, setTime } = setup();
  const results = QUIZ.slice(0, 10).map((q, i) => {
    if (i === 5) setTime("2026-11-20T01:00:00Z");
    return server.answerQuiz({ questionId: q.id, choice: right(q) });
  });
  assert.deepEqual(results.map((r) => r.gained.exp), [10, 20, 30, 30, 30, 10, 20, 30, 30, 30]);
  assert.deepEqual(results.map((r) => r.leveledUp), [false, false, true, false, true, false, false, true, false, false]);
  assert.deepEqual([results[9].progress.level, results[9].progress.exp], [4, 60]);
});

test("?mock=cap 계정: 오늘 이미 정답 5개(120)를 받아 새 문제를 맞혀도 cap", () => {
  const { server } = setup("cap");
  const { progress } = server.getProgress();
  assert.deepEqual([progress.quiz.todayExp, progress.daily.quizCorrect, progress.daily.quizStreak], [120, 5, 5]);
  assert.deepEqual([progress.level, progress.exp], [3, 20]); // 누적 120 → Lv.3 20/80
  const fresh = QUIZ[12];
  assert.equal(server.answerQuiz({ questionId: fresh.id, choice: right(fresh) }).result, "cap");
});

test("?mock=daily · rally3 · quiz9 · streak 계정: 숫자가 서로 맞음", () => {
  const daily = setup("daily").server.getProgress().progress;
  assert.deepEqual([daily.daily.stamps, daily.daily.quizCorrect, daily.daily.quizStreak, daily.quiz.todayExp], [["library", "union"], 3, 3, 60]);
  assert.deepEqual([daily.level, daily.exp], [3, 0], "스탬프 40 + 퀴즈 60 = 누적 100 → Lv.3 0/80");
  assert.deepEqual(setup("rally3").server.getProgress().progress.daily.stamps, STAMP_RALLY_IDS.slice(0, 3));
  const quiz9 = setup("quiz9").server.getProgress().progress;
  assert.deepEqual([quiz9.daily.quizCorrect, quiz9.quiz.todayExp], [4, 90]);
  const streak = setup("streak");
  assert.equal(streak.server.getProgress().progress.daily.quizStreak, 1);
  const next = streak.server.answerQuiz({ questionId: QUIZ[1].id, choice: right(QUIZ[1]) });
  assert.deepEqual([next.gained.exp, next.streak], [20, { count: 2, bonus: 10 }], "다음 정답이 연속 정답 ×2 +20");
});

test("?mock=already 계정: 퀴즈·퀘스트·출석 모두 already, 숫자가 서로 맞음", () => {
  const { server } = setup("already");
  const { progress } = server.getProgress();
  assert.equal(progress.quiz.rewarded.length, QUIZ.length);
  assert.equal(progress.quiz.todayExp, 0);
  // 100문제 1000 + 퀘스트 2개 20 + 출석 10 = 1030 → Lv.9(시작 누적 880) 150/200
  assert.deepEqual([progress.level, progress.exp, progress.expMax], [9, 150, 200]);
  assert.equal(progress.points, 0);
  const q = QUIZ[0];
  assert.equal(server.answerQuiz({ questionId: q.id, choice: right(q) }).result, "already");
  assert.equal(server.completeQuest({ questId: "doubleMajor" }).result, "already");
  assert.equal(server.checkIn().result, "already");
  // 11/24 이전의 날짜 없는 "stampRally" 완료 기록이 있는 계정: 응답 completedQuests에는 싣지 않고, 오늘 일일 랠리는 새로 시작
  assert.deepEqual(progress.completedQuests, ["doubleMajor"]);
  assert.equal(progress.daily.rallyDone, false);
});

test("kstToday는 한국 시간 자정을 기준으로 날짜를 바꾼다", () => {
  assert.equal(kstToday(new Date("2026-11-19T14:59:59Z")), "2026-11-19");
  assert.equal(kstToday(new Date("2026-11-19T15:00:00Z")), "2026-11-20");
  assert.equal(kstToday(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
});
