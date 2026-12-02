// 서버 없이 쓰는 "가짜 서버"입니다. docs/PROGRESS_API.md 4장의 서버 규칙을 메모리에서 똑같이 흉내 냅니다.
// 정답 확인 · 중복 지급 방지 · 연속 보너스 · 하루 상한 · 한국 시간 자정 기준 · 출석 연속 · 스탬프 반납 · 부스 잠금을 모두 여기서 판단합니다.
// 규칙 계산은 서버(DB 함수)와 같은 shared/progressRules.js · shared/stampRally.js 함수를 씁니다(12/2 경험치 개편).
// 화면 코드는 이 파일을 직접 부르지 않고 progressApi.js를 통해서만 씁니다. (테스트: tests/progressMock.test.js)
import { QUIZ } from "./quiz.js";
import {
  DAILY_QUESTS,
  DAILY_QUIZ_GOAL,
  QUEST_REWARD,
  QUIZ_DAILY_CAP,
  REWARD_QUESTS,
  SEARCH_DAILY_COUNT,
  STAMP_EXP,
  checkInOutcome,
  checkInStatus,
  dailyQuestKey,
  dailyQuestReward,
  isDailyQuestRecord,
  kstDateMinus,
  kstToday,
  levelFromTotalExp,
  quizAnswerOutcome,
  searchRewardOutcome,
} from "../../shared/progressRules.js";
import {
  STAMP_RALLY_IDS,
  emptyRallyState,
  gradeBoothChoices,
  isRallyStop,
  rallyBoothAnswer,
  rallyComplete,
  rallyHeld,
  rallyLocked,
  rallySignView,
  rallyTries,
} from "../../shared/stampRally.js";

// 서버가 HTTP 오류(400, 401, 500 …)로 답한 것과 같은 뜻의 오류입니다. status 0은 네트워크 오류입니다.
export class ProgressApiError extends Error {
  constructor(status, message = `progress api error ${status}`) {
    super(message);
    this.name = "ProgressApiError";
    this.status = status;
  }
}

/*
 * seed: 강제로 재현할 상황 (주소의 ?mock=값)
 *   없음      새 계정 Lv.1 · 경험치 0
 *   "cap"     오늘 이미 퀴즈 5문제를 연속으로 맞혀 하루 상한(120)에 도달한 계정 → 정답을 골라도 cap
 *   "daily"   오늘 스탬프 2곳(도서관 · 학생회관) + 퀴즈 연속 정답 3개(화면 확인용)
 *   "rally3"  오늘 스탬프 3곳(인문과학관만 남음) · "quiz9" 오늘 퀴즈 정답 목표 - 1개(DAILY_QUIZ_GOAL - 1, 이름은 목표 10일 때 그대로)
 *   "streak"  오늘 퀴즈 연속 정답 1개(다음 정답이 "연속 정답 ×2 +20") · "checkin6" 어제까지 6일 연속 출석(오늘이 7일째 +10 · 보너스 +30)
 *   "already" 100문제 모두 예전에 보상을 받았고, 퀘스트 2개 완료, 오늘 출석도 받은 계정 → already
 * 꾸민 응답이 아니라 "그런 상태의 계정"으로 시작하므로 응답끼리 숫자가 항상 맞습니다.
 */
export function createMockServer({ now = () => new Date(), seed = null, questions = QUIZ } = {}) {
  const answers = new Map(questions.map((q) => [q.id, q.answer]));
  const db = {
    totalExp: 0,
    points: 0, // 12/2부터 새로 주지 않습니다(응답 칸만 남김)
    completedQuests: [],
    answered: [], // 처음 푼 순서
    rewarded: new Map(), // 문제 ID → { day: 보상 받은 날(한국 시간), exp }
    quizStreak: { day: null, count: 0 }, // 오늘의 연속 정답 수(날짜가 바뀌면 0)
    checkIns: new Map(), // 출석한 한국 날짜 → 그날 받은 경험치
    searches: new Map(), // "YYYY-MM-DD:<질문>" → 받은 경험치 (reward_log source 'search'와 같은 모양, 진짜 서버는 질문 대신 해시)
    rally: { day: null, state: emptyRallyState() }, // 오늘의 스탬프 랠리 상태(날짜가 바뀌면 비움)
  };

  const today = () => kstToday(now());
  const todayRewards = () => [...db.rewarded.values()].filter((r) => r.day === today());
  const todayExp = () => todayRewards().reduce((sum, r) => sum + r.exp, 0);
  const todayCount = () => todayRewards().filter((r) => r.exp > 0).length;
  const todaySearches = () => [...db.searches.entries()].filter(([key]) => key.startsWith(`${today()}:`)).map(([, exp]) => exp);
  const streak = () => (db.quizStreak.day === today() ? db.quizStreak.count : 0);
  const setStreak = (count) => (db.quizStreak = { day: today(), count });
  const rally = () => {
    if (db.rally.day !== today()) db.rally = { day: today(), state: emptyRallyState() };
    return db.rally.state;
  };

  // 경험치를 주고 레벨이 올랐는지 돌려줍니다.
  function grant(exp) {
    const before = levelFromTotalExp(db.totalExp).level;
    db.totalExp += exp;
    return levelFromTotalExp(db.totalExp).level > before;
  }

  // 퀴즈 답 하나를 서버 규칙으로 처리합니다(seed도 이 함수로 채워 숫자가 맞게 함).
  function scoreQuiz(questionId, correct) {
    if (!db.answered.includes(questionId)) db.answered.push(questionId);
    const outcome = quizAnswerOutcome({ correct, alreadyRewarded: db.rewarded.has(questionId), streak: streak(), todayCount: todayCount(), todayExp: todayExp() });
    setStreak(outcome.streak);
    let leveledUp = false;
    if (outcome.result === "ok") {
      db.rewarded.set(questionId, { day: today(), exp: outcome.exp });
      leveledUp = grant(outcome.exp);
    }
    return { outcome, leveledUp };
  }
  function scoreBooth(buildingId, correct) {
    const outcome = rallyBoothAnswer(rally(), buildingId, correct);
    const exp = outcome.pay ? STAMP_EXP : 0;
    return { outcome, exp, leveledUp: exp ? grant(exp) : false };
  }

  if (seed === "cap") {
    questions.slice(0, DAILY_QUIZ_GOAL).forEach((q) => scoreQuiz(q.id, true));
  } else if (seed === "daily" || seed === "rally3" || seed === "quiz9" || seed === "streak") {
    const stops = seed === "daily" ? 2 : seed === "rally3" ? 3 : 0;
    STAMP_RALLY_IDS.slice(0, stops).forEach((id) => scoreBooth(id, true));
    questions.slice(0, seed === "daily" ? 3 : seed === "quiz9" ? DAILY_QUIZ_GOAL - 1 : seed === "streak" ? 1 : 0).forEach((q) => scoreQuiz(q.id, true));
  } else if (seed === "checkin6") {
    for (let i = 1; i <= 6; i++) db.checkIns.set(kstDateMinus(today(), i), checkInOutcome(6 - i).exp);
  } else if (seed === "already") {
    const pastDay = kstDateMinus(today(), 1);
    questions.forEach((q) => {
      db.answered.push(q.id);
      db.rewarded.set(q.id, { day: pastDay, exp: 10 });
      db.totalExp += 10;
    });
    // "stampRally"(날짜 없음)는 11/24 이전에 저장된 옛 영구 완료 기록을 흉내 냅니다(지금은 일일 퀘스트라 화면에는 영향 없음).
    [...REWARD_QUESTS, "stampRally"].forEach((id) => {
      db.completedQuests.push(id);
      db.totalExp += QUEST_REWARD.exp;
    });
    db.checkIns.set(today(), checkInOutcome(0).exp);
    db.totalExp += checkInOutcome(0).exp;
  }

  // 공통 응답: 진행 상태 (PROGRESS_API.md 4장 progress)
  function progress() {
    const { level, exp, expMax } = levelFromTotalExp(db.totalExp);
    const state = rally();
    return {
      level,
      exp,
      expMax,
      points: db.points,
      // 일일 퀘스트 완료 기록은 completedQuests에 싣지 않고 daily로만 알립니다(서버 buildProgress와 같음).
      completedQuests: db.completedQuests.filter((id) => !isDailyQuestRecord(id)),
      quiz: {
        rewarded: [...db.rewarded.keys()],
        answered: [...db.answered],
        todayExp: todayExp(),
        dailyCap: QUIZ_DAILY_CAP,
      },
      daily: {
        date: today(),
        quizCorrect: todayCount(),
        quizGoal: DAILY_QUIZ_GOAL,
        quizStreak: streak(),
        searchCount: todaySearches().length,
        searchGoal: SEARCH_DAILY_COUNT,
        checkIn: checkInStatus([...db.checkIns].map(([date, exp]) => ({ date, exp })), today()),
        stamps: rallyHeld(state),
        locked: rallyLocked(state),
        boothTries: rallyTries(state),
        rallyDone: db.completedQuests.includes(dailyQuestKey("stampRally", today())),
      },
    };
  }

  const noGain = () => ({ exp: 0, points: 0 });

  return {
    // ① GET /api/progress
    getProgress() {
      return { progress: progress() };
    },

    // ② POST /api/quiz-answer  { questionId, choice }
    answerQuiz({ questionId, choice } = {}) {
      if (!answers.has(questionId) || typeof choice !== "boolean") throw new ProgressApiError(400, "unknown question or bad choice");
      // 정답 여부는 화면이 보낸 값을 믿지 않고 quiz.js의 answer와 비교합니다.
      const correct = choice === answers.get(questionId);
      const { outcome, leveledUp } = scoreQuiz(questionId, correct);
      return {
        result: outcome.result,
        correct,
        gained: { exp: outcome.exp, points: 0 },
        streak: { count: outcome.streak, bonus: outcome.bonus },
        leveledUp,
        progress: progress(),
      };
    },

    // ②-2 POST /api/quiz-answer  { kind: "booth", buildingId, choiceIds: [id, id] } — 스탬프 랠리 부스(하루 2문제)
    // 두 문제 모두 정답이면 스탬프(경험치는 날짜 · 부스당 1회), 하나라도 틀리면 최근 스탬프 반납 + 부스 잠금.
    // 옛 화면의 보기 1개짜리 요청은 스탬프를 건드리지 않고 409(새로고침 안내).
    answerBooth({ buildingId, choiceIds, choiceId, choiceIndex } = {}) {
      if (!isRallyStop(buildingId)) throw new ProgressApiError(400, "not a rally stop");
      if (choiceIds === undefined && (choiceId !== undefined || choiceIndex !== undefined)) throw new ProgressApiError(409, "booth_refresh_required");
      const graded = gradeBoothChoices(buildingId, today(), choiceIds);
      if (graded === null) throw new ProgressApiError(400, "bad choice");
      const { outcome, exp, leveledUp } = scoreBooth(buildingId, graded.correct);
      return { result: outcome.result, correct: graded.correct, results: graded.results, gained: { exp, points: 0 }, returned: outcome.returned, leveledUp, progress: progress() };
    },

    // ②-3 POST /api/quiz-answer  { kind: "sign", buildingId } — 팻말(시설 안내문)을 열어 봄 → 잠긴 부스가 풀림
    viewSign({ buildingId } = {}) {
      if (!isRallyStop(buildingId)) throw new ProgressApiError(400, "not a rally stop");
      return { result: rallySignView(rally(), buildingId), progress: progress() };
    },

    // ③ POST /api/quest-complete  { questId }
    // 일일 퀘스트(stampRally)는 오늘 조건을 확인하고 날짜를 붙인 id로 기록합니다(하루 한 번, 다음 날 다시).
    completeQuest({ questId } = {}) {
      const daily = DAILY_QUESTS.includes(questId);
      if (!daily && !REWARD_QUESTS.includes(questId)) throw new ProgressApiError(400, "unknown quest");
      let recordId = questId;
      let reward = { ...QUEST_REWARD };
      if (daily) {
        if (!rallyComplete(rallyHeld(rally()))) throw new ProgressApiError(400, "quest not ready");
        recordId = dailyQuestKey(questId, today());
        reward = dailyQuestReward(questId);
      }
      if (db.completedQuests.includes(recordId)) return { result: "already", gained: noGain(), leveledUp: false, progress: progress() };
      db.completedQuests.push(recordId);
      const leveledUp = grant(reward.exp);
      return { result: "ok", gained: reward, leveledUp, progress: progress() };
    },

    // ⑤ POST /api/search-reward  { receipt } — 검색 경험치 20, 하루 3번 · 60, 같은 날 같은 질문은 0
    // 진짜 서버는 api/ask.js가 서명한 영수증을 확인합니다. 가짜 서버에는 서명이 없어 "mock:<질문>" 모양만 받고 나머지는 400입니다.
    claimSearchReward({ receipt } = {}) {
      if (typeof receipt !== "string" || !receipt.startsWith("mock:") || receipt.length <= 5) throw new ProgressApiError(400, "invalid receipt");
      const key = `${today()}:${receipt.slice(5).trim().replace(/s+/g, " ").toLowerCase()}`;
      const outcome = searchRewardOutcome({ alreadyAsked: db.searches.has(key), todayCount: todaySearches().length, todayExp: todaySearches().reduce((a, b) => a + b, 0) });
      let leveledUp = false;
      if (outcome.result === "ok") {
        db.searches.set(key, outcome.exp);
        leveledUp = grant(outcome.exp);
      }
      return { result: outcome.result, gained: { exp: outcome.exp, points: 0 }, today: { count: outcome.count, limit: SEARCH_DAILY_COUNT }, leveledUp, progress: progress() };
    },

    // ④ POST /api/check-in  (본문 없음) — 경험치 10 + 연속 보너스(7일 주기)
    checkIn() {
      if (db.checkIns.has(today())) return { result: "already", gained: noGain(), leveledUp: false, progress: progress() };
      let run = 0;
      while (run < 400 && db.checkIns.has(kstDateMinus(today(), run + 1))) run += 1;
      const { day, base, bonus, exp } = checkInOutcome(run);
      db.checkIns.set(today(), exp);
      const leveledUp = grant(exp);
      return { result: "ok", gained: { exp, points: 0 }, streak: { day, base, bonus }, leveledUp, progress: progress() };
    },
  };
}
