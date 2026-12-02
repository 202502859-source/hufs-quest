// 퀘스트 목록(11/27): 일일 퀘스트(캠퍼스 스탬프 랠리 · 일일 퀴즈)만 화면에 있고, 이중전공 · 모의 수강신청은 숨김. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { DAILY_QUEST_LIST, QUEST_LIST, activeQuests, applyProgress, session, t, setLang } from "../src/state.js";
import { DAILY_QUESTS, DAILY_QUIZ_GOAL, REWARD_QUESTS, isDailyQuestRecord } from "../shared/progressRules.js";

const progress = (completedQuests, daily) => ({
  level: 1,
  exp: 0,
  expMax: 50,
  points: 0,
  completedQuests,
  quiz: { rewarded: [], answered: [], todayExp: 0, dailyCap: 120 },
  ...(daily ? { daily } : {}),
});

test("화면 퀘스트 목록: 일일 퀘스트 2개(스탬프 랠리 · 일일 퀴즈)만, 이중전공 · 모의 수강신청은 숨김", () => {
  assert.deepEqual(QUEST_LIST.map((q) => q.id), ["stampRally", "dailyQuiz"]);
  assert.deepEqual(DAILY_QUEST_LIST.map((q) => q.id), ["stampRally", "dailyQuiz"], "화면 목록에는 일일 퀴즈(진행 표시 n/5)가 그대로 있음");
  assert.deepEqual(DAILY_QUEST_LIST.map((q) => q.name.ko), ["캠퍼스 스탬프 랠리", "일일 퀴즈"]);
  assert.deepEqual(DAILY_QUEST_LIST.map((q) => q.name.en), ["Campus Stamp Rally", "Daily Quiz"]);
  assert.equal(activeQuests().length, 0, "일반(영구) 퀘스트는 0개 → 예전 HUD 퀘스트 버튼 없음");
});

test("서버 보상 목록: 영구 퀘스트는 doubleMajor, 완료를 요청하는 일일 퀘스트는 stampRally뿐(12/2 일일 퀴즈 보너스 폐지)", () => {
  assert.deepEqual(REWARD_QUESTS, ["doubleMajor"]);
  assert.deepEqual(DAILY_QUESTS, ["stampRally"]);
  // 옛 완료 기록은 계속 일일 기록으로 걸러 냄(completedQuests에 싣지 않음)
  assert.deepEqual(["stampRally", "stampRally:2026-11-27", "dailyQuiz:2026-11-27", "doubleMajor"].map(isDailyQuestRecord), [true, true, true, false]);
});

test("서버가 보낸 완료 기록에 화면 목록에 없는 퀘스트 id가 있어도 오류 없이 무시", () => {
  assert.doesNotThrow(() => applyProgress(progress(["doubleMajor", "unknownQuest"])));
  assert.equal(activeQuests().length, 0);
  session.trackedQuest = "doubleMajor";
  applyProgress(progress(["doubleMajor"]));
  assert.equal(session.trackedQuest, null, "완료된(목록에 없는) 퀘스트 안내는 꺼짐");
});

test("daily가 없는 옛 응답은 0으로, 있으면 그대로 session.daily에 들어감", () => {
  applyProgress(progress([]));
  assert.deepEqual([session.daily.quizCorrect, session.daily.stamps, session.daily.rallyDone], [0, [], false]);
  const daily = { date: "2026-11-27", quizCorrect: 3, quizGoal: 5, quizStreak: 3, searchCount: 2, searchGoal: 3, checkIn: { done: true, day: 3, exp: 20 }, stamps: ["library", "union"], locked: ["main"], boothTries: { main: 1 }, rallyDone: false };
  applyProgress(progress([], daily));
  assert.deepEqual(session.daily, daily);
  // 12/2 이전 모양(locked · boothTries · quizStreak 없음)의 응답도 오류 없이 빈 값으로
  applyProgress(progress([], { date: "2026-11-27", quizCorrect: 1, quizGoal: 5, stamps: ["library"], rallyDone: false }));
  assert.deepEqual([session.daily.locked, session.daily.boothTries, session.daily.quizStreak, session.daily.checkIn], [[], {}, 0, { done: false, day: 1, exp: 0 }]);
});

test("문구(한/영): 일일 퀘스트 창 · 부스 · 팻말", () => {
  const both = (key, vars) => {
    setLang("ko");
    const ko = t(key, vars);
    setLang("en");
    const en = t(key, vars);
    setLang("ko");
    return [ko, en];
  };
  assert.deepEqual(both("dailyTitle"), ["일일 퀘스트", "Daily Quests"]);
  assert.deepEqual(both("dailyQuizCount", { n: 0, goal: DAILY_QUIZ_GOAL }), ["맞춘 정답: 0/5개", "Correct today: 0/5"]);
  assert.deepEqual(both("dailyQuizDone", { goal: 5 }), ["오늘 5개 완료!", "5 done today!"]);
  assert.equal(both("dailyRallyNext", { place: "본관" })[0], "다음: 본관");
  assert.equal(both("dailyRallyDone", { exp: 50 })[0], "완주! +50 EXP");
  assert.equal(both("dailyGuestNote")[0], "게스트는 경험치가 저장되지 않아요");
  assert.deepEqual(both("boothPrompt"), ["스탬프 랠리", "Stamp Rally"]);
  // 부스 이름은 건물마다 다름(12/2 23시)
  assert.deepEqual(both("boothLabel", { place: "도서관" }), ["[도서관 스탬프 랠리 부스]", "[도서관 Stamp Rally Booth]"]);
  assert.deepEqual(both("boothLabelTwoLines", { place: "A" }), ["[A\n스탬프 랠리 부스]", "[A\nStamp Rally Booth]"]);
  assert.deepEqual(both("boothTitle", { place: "Library" })[1], "Library Stamp Rally Booth");
  assert.equal(both("signLabel")[0], "[시설 안내문]");
  assert.deepEqual(both("boothHint"), ["답은 옆 '시설 안내문'에 있어요", "The answer is on the 'Facility Guide' sign next to the entrance"]);
  // 부스 오답 규칙(12/2 23시: 반납 없음): 미리 경고 한 줄 · 잠금
  assert.deepEqual(both("boothWarn"), ["하나라도 틀리면 팻말을 다시 봐야 재도전할 수 있어요", "Miss either question and you must read the sign again to retry"]);
  assert.equal(both("boothLockedHint")[0], "옆 '시설 안내문'을 다시 보고 오면 재도전할 수 있어요");
  assert.deepEqual(both("stampCollectedExp", { n: 2, total: 4, exp: 10 }), ["+10 EXP · 오늘 스탬프 2/4", "+10 EXP · stamps today 2/4"]);
  // 12/2 연속 정답 알림(출석 알림은 출석 창으로 바뀜 — tests/checkIn.test.js)
  assert.deepEqual(both("quizStreakLabel"), ["연속 정답", "Streak"]);
  assert.deepEqual(both("quizCap", { n: 5, goal: 5 }), ["오늘 퀴즈 경험치는 다 받았어요 (5/5문제)", "Today's quiz EXP is used up (5/5)"]);
  assert.deepEqual(both("boothAlready"), ["오늘 이 부스 스탬프는 이미 받았어요", "You already got today's stamp here"]);
  assert.deepEqual(both("stampCollected", { n: 2, total: 4 }), ["스탬프 획득! (2/4)", "Stamp collected! (2/4)"]);
  assert.equal(both("rallyComplete", { exp: 50 })[0], "랠리 완주! +50 EXP");
});
