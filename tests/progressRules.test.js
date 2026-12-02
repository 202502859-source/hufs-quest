// 진행 규칙(shared/progressRules.js, 12/2 경험치 개편): 레벨 50 + 20 × (레벨 − 1), 퀴즈 연속 보너스 · 하루 상한, 출석 연속 보너스. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHECKIN_EXP,
  DAILY_QUIZ_GOAL,
  QUEST_REWARD,
  QUIZ_DAILY_CAP,
  QUIZ_DAILY_REWARD_COUNT,
  QUIZ_REWARD_EXP,
  STAMP_EXP,
  STAMP_RALLY_REWARD,
  checkInOutcome,
  expToNextLevel,
  kstDateMinus,
  levelFromTotalExp,
  quizAnswerOutcome,
  quizStreakBonus,
  totalExpForLevel,
} from "../shared/progressRules.js";
import { applyProgress, gainExp, resetSession, session } from "../src/state.js";

test("필요 경험치: Lv.1 50, Lv.2 70, Lv.3 90, Lv.4 110 …, Lv.L 시작 누적 = (L−1)(10L+30)", () => {
  assert.deepEqual([1, 2, 3, 4, 10].map(expToNextLevel), [50, 70, 90, 110, 230]);
  assert.deepEqual([1, 2, 3, 4, 5].map(totalExpForLevel), [0, 50, 120, 210, 320]);
  for (let level = 1; level <= 50; level++) assert.equal(totalExpForLevel(level), (level - 1) * (10 * level + 30));
});

test("경계: 49 → Lv.1 49/50, 50 → Lv.2 0/70, 119 → Lv.2 69/70, 120 → Lv.3 0/90", () => {
  assert.deepEqual(levelFromTotalExp(49), { level: 1, exp: 49, expMax: 50 });
  assert.deepEqual(levelFromTotalExp(50), { level: 2, exp: 0, expMax: 70 });
  assert.deepEqual(levelFromTotalExp(119), { level: 2, exp: 69, expMax: 70 });
  assert.deepEqual(levelFromTotalExp(120), { level: 3, exp: 0, expMax: 90 });
});

test("이월: Lv.1 EXP 45에서 +10 → Lv.2 EXP 5/70", () => {
  assert.deepEqual(levelFromTotalExp(45), { level: 1, exp: 45, expMax: 50 });
  assert.deepEqual(levelFromTotalExp(45 + 10), { level: 2, exp: 5, expMax: 70 });
});

test("한 번에 여러 레벨: 누적 0에서 +215 → Lv.4 5/110", () => {
  assert.deepEqual(levelFromTotalExp(215), { level: 4, exp: 5, expMax: 110 });
});

test("기존 사용자: total_exp는 그대로, 레벨만 다시 계산(예: 누적 120 = 이전 Lv.5 20/50 → 새 Lv.3 0/90)", () => {
  assert.deepEqual(levelFromTotalExp(120), { level: 3, exp: 0, expMax: 90 });
  assert.deepEqual(levelFromTotalExp(1020), { level: 9, exp: 60, expMax: 210 }); // Lv.9 시작 누적 960
});

test("큰 값 · 잘못된 값도 안전: 매 레벨 경계가 정확하고 음수 · 문자는 0으로", () => {
  for (let level = 1; level <= 300; level++) {
    const start = totalExpForLevel(level);
    assert.deepEqual(levelFromTotalExp(start), { level, exp: 0, expMax: 50 + 20 * (level - 1) });
    if (start > 0) assert.equal(levelFromTotalExp(start - 1).level, level - 1);
  }
  assert.deepEqual(levelFromTotalExp(-5), { level: 1, exp: 0, expMax: 50 });
  assert.deepEqual(levelFromTotalExp("abc"), { level: 1, exp: 0, expMax: 50 });
});

test("게스트(메모리)도 같은 규칙: 45 + 10 → Lv.2 5/70, +170 → Lv.4 15/110, 알림은 마지막 레벨 한 번", () => {
  resetSession();
  assert.equal(session.expMax, 50);
  gainExp(45);
  assert.equal(session.pendingLevelUp, null);
  assert.equal(gainExp(10), true);
  assert.deepEqual([session.level, session.exp, session.expMax], [2, 5, 70]);
  session.pendingLevelUp = null;
  assert.equal(gainExp(170), true); // 누적 55 + 170 = 225 → Lv.4(시작 210) 15/110
  assert.deepEqual([session.level, session.exp, session.expMax], [4, 15, 110]);
  assert.deepEqual(levelFromTotalExp(225), { level: 4, exp: 15, expMax: 110 }, "게스트 결과가 서버 계산과 같음");
  assert.equal(session.pendingLevelUp, 4, "Lv.3을 건너뛰어도 알림은 마지막 Lv.4 하나");
});

test("재학생: 처음 불러올 때는 레벨 업 알림 없음, 그 뒤 여러 레벨이 올라도 마지막 레벨만", () => {
  resetSession();
  const progress = (total) => ({
    ...levelFromTotalExp(total),
    points: 0,
    completedQuests: [],
    quiz: { rewarded: [], answered: [], todayExp: 0, dailyCap: QUIZ_DAILY_CAP },
  });
  applyProgress(progress(120)); // 로그인 직후 Lv.3
  assert.equal(session.level, 3);
  assert.equal(session.pendingLevelUp, null, "기존 사용자가 새 규칙으로 레벨이 달라 보여도 알림은 없음");
  applyProgress(progress(125));
  assert.equal(session.pendingLevelUp, null);
  applyProgress(progress(330)); // Lv.3 → Lv.5(시작 320)
  assert.equal(session.pendingLevelUp, 5);
});

test("퀴즈 연속 보너스: 1번째 10, 2번째 20, 3번째부터 30(상한)", () => {
  assert.deepEqual([1, 2, 3, 4, 9].map((n) => QUIZ_REWARD_EXP + quizStreakBonus(n)), [10, 20, 30, 30, 30]);
  assert.equal(quizStreakBonus(0), 0);
});

// 하루치 답을 차례로 넣어 보는 도우미: "o" 새 문제 정답 · "x" 오답 · "a" 이미 받은 문제 정답
function play(sequence) {
  const state = { streak: 0, todayCount: 0, todayExp: 0 };
  return [...sequence].map((ch) => {
    const outcome = quizAnswerOutcome({ correct: ch !== "x", alreadyRewarded: ch === "a", ...state });
    state.streak = outcome.streak;
    if (outcome.result === "ok") {
      state.todayCount += 1;
      state.todayExp += outcome.exp;
    }
    return outcome;
  });
}

test("퀴즈 하루 상한: 연속 5개면 10 + 20 + 30 + 30 + 30 = 120, 6번째부터는 cap(0)", () => {
  assert.deepEqual([QUIZ_DAILY_REWARD_COUNT, QUIZ_DAILY_CAP, DAILY_QUIZ_GOAL], [5, 120, 5]);
  const results = play("oooooo");
  assert.deepEqual(results.map((r) => r.exp), [10, 20, 30, 30, 30, 0]);
  assert.deepEqual(results.map((r) => r.bonus), [0, 10, 20, 20, 20, 0]);
  assert.deepEqual(results.map((r) => r.streak), [1, 2, 3, 4, 5, 5]);
  assert.deepEqual(results.map((r) => r.result), ["ok", "ok", "ok", "ok", "ok", "cap"]);
  assert.equal(results.reduce((sum, r) => sum + r.exp, 0), QUIZ_DAILY_CAP);
});

test("퀴즈 연속: 틀리면 0으로 돌아가고, 틀려도 경험치를 주는 정답은 하루 5개까지", () => {
  const results = play("ooxoooox");
  assert.deepEqual(results.map((r) => r.result), ["ok", "ok", "wrong", "ok", "ok", "ok", "cap", "wrong"]);
  assert.deepEqual(results.map((r) => r.exp), [10, 20, 0, 10, 20, 30, 0, 0]);
  assert.deepEqual(results.map((r) => r.streak), [1, 2, 0, 1, 2, 3, 3, 0]);
});

test("퀴즈 연속: 이미 경험치를 받은 문제를 다시 맞히면 연속은 그대로(오르지도 끊기지도 않음), 틀리면 0", () => {
  const results = play("oaaoxa");
  assert.deepEqual(results.map((r) => r.result), ["ok", "already", "already", "ok", "wrong", "already"]);
  assert.deepEqual(results.map((r) => r.exp), [10, 0, 0, 20, 0, 0]);
  assert.deepEqual(results.map((r) => r.streak), [1, 1, 1, 2, 0, 0]);
});

test("출석: 경험치 10 + 연속 n일째 5 × (n − 1), 7일째 +30이 상한, 8일째는 1일째로", () => {
  assert.equal(CHECKIN_EXP, 10);
  const days = [0, 1, 2, 3, 4, 5, 6, 7, 8, 13, 14].map((run) => checkInOutcome(run));
  assert.deepEqual(days.map((d) => d.day), [1, 2, 3, 4, 5, 6, 7, 1, 2, 7, 1]);
  assert.deepEqual(days.map((d) => d.bonus), [0, 5, 10, 15, 20, 25, 30, 0, 5, 30, 0]);
  assert.deepEqual(days.map((d) => d.exp), [10, 15, 20, 25, 30, 35, 40, 10, 15, 40, 10]);
  assert.ok(days.every((d) => d.base === 10 && d.exp === d.base + d.bonus));
  assert.equal(kstDateMinus("2026-12-01", 1), "2026-11-30");
  assert.equal(kstDateMinus("2027-01-01", 2), "2026-12-30");
});

test("포인트 폐지 · 스탬프 경험치: 퀘스트 · 완주 보상의 포인트 0, 스탬프 20, 완주 80(12/2 하루 2문제)", () => {
  assert.deepEqual(QUEST_REWARD, { exp: 10, points: 0 });
  assert.deepEqual(STAMP_RALLY_REWARD, { exp: 80, points: 0 });
  assert.equal(STAMP_EXP, 20);
});
