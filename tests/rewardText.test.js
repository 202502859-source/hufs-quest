// 경험치를 받을 때 "오늘 얼마나 더 받을 수 있는지"를 같이 보여 주는 문구(src/rewardText.js, 12/2). 표시만 바꾸고 규칙 · 서버는 그대로. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUIZ } from "../src/data/quiz.js";
import { createMockServer } from "../src/data/progressMock.js";
import { QUIZ_DAILY_REWARD_COUNT, SEARCH_DAILY_COUNT } from "../shared/progressRules.js";
import { STAMP_RALLY_IDS, boothOptionId, boothQuestionsFor } from "../shared/stampRally.js";
import { applyProgress, resetSession, session, setLang, t } from "../src/state.js";
import { SMALL_TOAST_LABELS, quizRewardText, searchRewardText, stampRewardText } from "../src/rewardText.js";
import { claimSearchRewardFor } from "../src/searchReward.js";
import { STAMP_TOTAL, noteSignViewed, submitBoothAnswer } from "../src/dailyQuests.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const NOW = new Date("2026-12-03T03:00:00Z");
const both = (text) => {
  setLang("ko");
  const ko = t(text.key, text.vars);
  setLang("en");
  const en = t(text.key, text.vars);
  setLang("ko");
  return [ko, en];
};
function student(server) {
  resetSession();
  session.mode = "student";
  applyProgress(server.getProgress().progress);
}
// src/quizProgress.js recordAnswer가 서버 응답에서 만드는 값과 같은 모양
const quizAnswer = (response) => ({
  result: response.result,
  exp: response.gained.exp,
  streak: response.streak.count,
  bonus: response.streak.bonus,
  count: response.progress.daily.quizCorrect,
  goal: response.progress.daily.quizGoal,
});

test("퀴즈: 1번째 '+10 EXP · 오늘 퀴즈 1/5문제' … 5번째 5/5, 6번째(한도)는 '다 받았어요 (5/5문제)' — 숫자는 서버 응답에서", () => {
  const server = createMockServer({ now: () => NOW });
  const texts = [];
  for (let i = 0; i < 6; i++) {
    const answer = quizAnswer(server.answerQuiz({ questionId: QUIZ[i].id, choice: QUIZ[i].answer }));
    assert.equal(answer.goal, QUIZ_DAILY_REWARD_COUNT);
    texts.push(quizRewardText(answer));
  }
  assert.deepEqual(both(texts[0]), ["+10 EXP · 오늘 퀴즈 1/5문제", "+10 EXP · quiz today 1/5"]);
  assert.deepEqual(both(texts[1]), ["+20 EXP (연속 ×2 보너스 +10) · 오늘 퀴즈 2/5문제", "+20 EXP (streak ×2, bonus +10) · quiz today 2/5"]);
  assert.deepEqual(both(texts[4]), ["+30 EXP (연속 ×5 보너스 +20) · 오늘 퀴즈 5/5문제", "+30 EXP (streak ×5, bonus +20) · quiz today 5/5"]);
  assert.deepEqual(both(texts[5]), ["오늘 퀴즈 경험치는 다 받았어요 (5/5문제)", "Today's quiz EXP is used up (5/5)"]);
  assert.deepEqual(texts.map((x) => [x.key, x.earned]), [["quizReward", true], ["quizStreakLine", true], ["quizStreakLine", true], ["quizStreakLine", true], ["quizStreakLine", true], ["quizCap", false]]);
});

test("퀴즈: 틀린 뒤 다시 맞히면 보너스 없이 '+10 EXP · 오늘 퀴즈 n/5문제', 오답 · 이미 받은 문제 · 게스트 · 저장 실패는 기존 문구 그대로", () => {
  const server = createMockServer({ now: () => NOW });
  server.answerQuiz({ questionId: QUIZ[0].id, choice: QUIZ[0].answer });
  const wrong = quizAnswer(server.answerQuiz({ questionId: QUIZ[1].id, choice: !QUIZ[1].answer }));
  assert.equal(quizRewardText(wrong), null, "오답");
  const again = quizAnswer(server.answerQuiz({ questionId: QUIZ[0].id, choice: QUIZ[0].answer }));
  assert.equal(quizRewardText(again), null, "이미 경험치를 받은 문제");
  const next = quizAnswer(server.answerQuiz({ questionId: QUIZ[1].id, choice: QUIZ[1].answer }));
  assert.deepEqual(both(quizRewardText(next)), ["+10 EXP · 오늘 퀴즈 2/5문제", "+10 EXP · quiz today 2/5"]);
  for (const result of ["guest", "error", "wrong", "already"]) assert.equal(quizRewardText({ result, exp: 0, streak: 0, bonus: 0, count: 0, goal: 0 }), null, result);
  assert.equal(quizRewardText(null), null);
});

test("검색: 1번째 '+20 EXP · 오늘 검색 1/3번', 3번째 3/3번, 4번째(한도)는 '다 받았어요 (3/3번)'. HUD 알림도 같은 문구", async () => {
  const server = createMockServer({ now: () => NOW });
  student(server);
  const api = { claimSearchReward: async (receipt) => JSON.parse(JSON.stringify(server.claimSearchReward({ receipt }))) };
  const ask = (q) => claimSearchRewardFor({ mode: "ai", answer: "답", rewardReceipt: `mock:${q}` }, { api });
  const first = await ask("하나");
  assert.deepEqual(both(searchRewardText(first)), ["+20 EXP · 오늘 검색 1/3번", "+20 EXP · search today 1/3"]);
  assert.deepEqual([first.count, first.limit], [1, SEARCH_DAILY_COUNT]);
  // 답변 창을 닫으면 HUD가 띄우는 알림: 같은 키 + 서버가 준 횟수
  assert.deepEqual([session.pendingReward.label, session.pendingReward.vars, session.pendingReward.exp], ["searchReward", { n: 1, goal: 3 }, 20]);
  assert.equal(t(session.pendingReward.label, { ...session.pendingReward, ...session.pendingReward.vars }), "+20 EXP · 오늘 검색 1/3번");
  session.pendingReward = null;
  await ask("둘");
  const third = await ask("셋");
  assert.deepEqual(both(searchRewardText(third)), ["+20 EXP · 오늘 검색 3/3번", "+20 EXP · search today 3/3"]);
  session.pendingReward = null;
  const fourth = await ask("넷");
  assert.deepEqual(both(searchRewardText(fourth)), ["오늘 검색 경험치는 다 받았어요 (3/3번)", "Today's search EXP is used up (3/3)"]);
  assert.equal(searchRewardText(fourth).earned, false);
  assert.equal(session.pendingReward, null, "한도에 닿아 0이면 HUD 알림 없음");
  const same = await ask("하나");
  assert.deepEqual(both(searchRewardText(same)), ["오늘 이미 물어본 질문이에요 (오늘 검색 3/3번)", "Already asked today (search today 3/3)"]);
});

test("스탬프: 처음 받으면 '+20 EXP · 오늘 스탬프 1/4', 틀려도 개수는 그대로, 게스트는 기존 '스탬프 획득! (n/4)'", async () => {
  const server = createMockServer({ now: () => NOW });
  student(server);
  const api = {
    answerBooth: async (buildingId, choiceIds) => JSON.parse(JSON.stringify(server.answerBooth({ buildingId, choiceIds }))),
    completeQuest: async (questId) => JSON.parse(JSON.stringify(server.completeQuest({ questId }))),
    viewSign: async (buildingId) => JSON.parse(JSON.stringify(server.viewSign({ buildingId }))),
  };
  const day = session.daily.date;
  const right = (id) => boothQuestionsFor(id, day).map((q) => boothOptionId(q.answer));
  const wrong = (id) => boothQuestionsFor(id, day).map((q, i) => boothOptionId(i === 1 ? (q.answer + 1) % 3 : q.answer));
  const text = (r) => stampRewardText({ exp: r.stampExp, count: r.count, total: STAMP_TOTAL });
  const first = await submitBoothAnswer("library", right("library"), { now: NOW, api });
  assert.deepEqual(both(text(first)), ["+20 EXP · 오늘 스탬프 1/4", "+20 EXP · stamps today 1/4"]);
  const second = await submitBoothAnswer("union", right("union"), { now: NOW, api });
  assert.deepEqual(both(text(second)), ["+20 EXP · 오늘 스탬프 2/4", "+20 EXP · stamps today 2/4"]);
  assert.equal(STAMP_TOTAL, STAMP_RALLY_IDS.length);
  // 12/2 23시: 틀려도 받은 스탬프는 그대로라, 팻말을 보고 다시 맞히면 3/4
  const miss = await submitBoothAnswer("main", wrong("main"), { now: NOW, api });
  assert.deepEqual([miss.result, miss.count], ["wrong", 2]);
  await noteSignViewed("main", { now: NOW, api });
  const third = await submitBoothAnswer("main", right("main"), { now: NOW, api });
  assert.deepEqual(both(text(third)), ["+20 EXP · 오늘 스탬프 3/4", "+20 EXP · stamps today 3/4"]);
  // 게스트(경험치 없음)는 그대로
  assert.deepEqual(both(stampRewardText({ exp: 0, count: 1, total: 4 })), ["스탬프 획득! (1/4)", "Stamp collected! (1/4)"]);
});

test("글자 길이: 기존 알림 자리(퀴즈 창 경험치 줄 · 답변 창 이름표 옆 · HUD 알림 · 부스 창)에 들어감 — PC 960×540 · 휴대폰 가로, 한/영", () => {
  // 화면에 그려지는 폭 어림(한글 = 글자 크기, 그 밖 = 0.65배 — tests/hudLayout.test.js와 같은 방법)
  const width = (text, size) => [...text].reduce((sum, ch) => sum + (/[가-힣]/.test(ch) ? size : size * 0.65), 0);
  const longest = (key, vars) => Math.max(...["ko", "en"].map((lang) => (setLang(lang), t(key, vars).length && width(t(key, vars), 1))));
  const worstQuiz = { exp: 30, n: 5, goal: 5, streak: 5, bonus: 20 };
  const worstSearch = { exp: 20, n: 3, goal: 3 };
  // 퀴즈 창 경험치 줄: 14px, 줄 바꿈 폭 = 창 안쪽 604 − 닫기 버튼 130 − 12 = 462px → 한 줄에 들어감
  for (const key of ["quizReward", "quizStreakLine", "quizCap"]) assert.ok(longest(key, worstQuiz) * 14 <= 462, `${key}: ${Math.round(longest(key, worstQuiz) * 14)}px`);
  // 답변 창 이름표("AI 학사 안내원" 20px + 여백) 오른쪽 ~ 창 오른쪽 끝(936): 받았을 때 16px, 못 받았을 때 13px
  const tabRight = 48 + Math.max(width("AI 학사 안내원", 20), width("AI Academic Guide", 20)) + 32 + 14;
  assert.ok(tabRight + longest("searchReward", worstSearch) * 16 <= 936, "searchReward");
  for (const key of ["searchRewardAlready", "searchRewardCap"]) assert.ok(tabRight + longest(key, worstSearch) * 13 <= 936, key);
  // HUD 위쪽 알림: 16px + 좌우 여백 14px씩. 휴대폰 가로에서 왼쪽 상태창(~224)과 오른쪽 미니맵(휴대폰 196px + 여백) 사이
  for (const [W, mapW] of [[960, 232], [1169, 196]]) {
    const room = W - 224 - (mapW + 12) - 16;
    for (const [key, vars] of [["quizReward", worstQuiz], ["searchReward", worstSearch]]) {
      assert.ok(longest(key, vars) * 16 + 28 <= room, `${key} @${W}: ${Math.round(longest(key, vars) * 16 + 28)}px / ${room}px`);
    }
  }
  assert.deepEqual(SMALL_TOAST_LABELS, ["rallyComplete", "quizReward", "searchReward"]);
  // 부스 창(안쪽 512px, 15px) · HUD 스탬프 알림(14px)
  assert.ok(longest("stampCollectedExp", { exp: 10, n: 4, total: 4 }) * 15 <= 512);
  setLang("ko");
});

test("표시만 바꿈: 화면은 서버 응답 값을 그대로 쓰고(따로 세지 않음), 서버 · 규칙 · SQL · ask.js는 그대로", () => {
  const quiz = read("../src/quizProgress.js");
  assert.ok(quiz.includes("response.progress?.daily?.quizCorrect") && quiz.includes("response.progress?.daily?.quizGoal"), "퀴즈 숫자는 서버 응답 daily에서");
  assert.ok(quiz.includes('notifyReward(response.gained, "quizReward", { n: count, goal })'));
  const search = read("../src/searchReward.js");
  assert.ok(search.includes("response.today?.count") && search.includes("response.today?.limit"), "검색 숫자는 서버 응답 today에서");
  const hint = read("../src/rewardText.js").replace(/\/\/.*$/gm, "");
  assert.ok(!/\d/.test(hint.replace(/exp = 0|> 0/g, "")), "문구 고르는 코드에 숫자를 직접 적지 않음");
  for (const file of ["../src/scenes/QuizScene.js", "../src/scenes/BoothScene.js", "../src/scenes/HudScene.js"]) assert.ok(read(file).includes('from "../rewardText.js"'), file);
  // 출석 · 지도 신고 보상 문구는 그대로
  setLang("ko");
  assert.equal(t("checkInStreak", { day: 3 }), "연속 3일째");
  assert.equal(t("mapRewardNotice"), "신고한 지도 정보가 고쳐져서 경험치가 올랐어요");
  assert.equal(t("quizGuest"), "게스트 모드에서는 경험치가 쌓이지 않아요.");
});
