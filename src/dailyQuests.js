// 일일 퀘스트(캠퍼스 스탬프 랠리 · 일일 퀴즈)의 화면 쪽 로직입니다. 그림은 없고 상태만 다룹니다(테스트: tests/dailyQuests.test.js).
// 재학생: 부스 답 · 팻말 열어 봄 · 완주를 서버(progressApi)에 보내고, 응답(progress.daily)으로 session.daily를 덮어씁니다.
// 게스트: 서버를 부르지 않고 이번 접속 동안 메모리(session.daily)에만 기억합니다. 경험치는 없습니다.
//   규칙은 서버와 같은 함수(shared/stampRally.js rallyBoothAnswer · rallySignView)를 써서 반납 · 잠금 · 보기 섞기가 똑같이 동작합니다.
// 하루의 기준은 한국 시간 자정입니다(shared/progressRules.js kstToday).
import { DAILY_QUIZ_GOAL, STAMP_EXP, STAMP_RALLY_REWARD, kstToday } from "../shared/progressRules.js";
import {
  STAMP_RALLY_IDS,
  boothOptions,
  boothQuestionsFor,
  emptyRallyState,
  gradeBoothChoices,
  isRallyStop,
  nextRallyStop,
  rallyBoothAnswer,
  rallyComplete,
  rallyHeld,
  rallyLocked,
  rallySignView,
  rallyTries,
} from "../shared/stampRally.js";
import { answerBooth, completeQuest, getProgress, viewSign } from "./data/progressApi.js";
import { applyProgress, emptyDaily, isGuest, notifyReward, session } from "./state.js";

export { STAMP_RALLY_REWARD, STAMP_EXP, DAILY_QUIZ_GOAL };

// 서버 통로. 테스트에서는 가짜를 넣어 호출 여부를 확인합니다.
const realApi = { answerBooth, completeQuest, getProgress, viewSign };

// 게스트의 오늘 기록: 맞힌 문제(같은 문제는 한 번만 셈)와 스탬프 랠리 상태. 날짜가 바뀌면 비웁니다.
const guest = { date: null, correct: new Set(), rally: emptyRallyState() };

// 게스트 랠리 상태를 화면이 읽는 모양(session.daily)으로 옮깁니다.
function syncGuestRally(daily) {
  daily.stamps = rallyHeld(guest.rally);
  daily.locked = rallyLocked(guest.rally);
  daily.boothTries = rallyTries(guest.rally);
}

// 오늘의 상태. 게스트는 한국 날짜가 바뀌었으면 여기서 0으로 되돌립니다.
export function dailyState(now = new Date()) {
  const today = kstToday(now);
  if (isGuest() && session.daily.date !== today) {
    session.daily = emptyDaily(today);
    guest.date = today;
    guest.correct.clear();
    guest.rally = emptyRallyState();
  }
  return session.daily;
}

// 오늘 이 부스에서 낼 문제 2개(없으면 [] = 준비 중). 화면 날짜는 서버가 준 날짜(session.daily.date)를 따릅니다.
// 날짜 · 부스로 정해지므로 그날은 모두 같은 문제이고 재도전해도 같습니다(shared/stampRally.js boothQuestionsFor).
export const todayBoothQuestions = (buildingId, now = new Date()) => boothQuestionsFor(buildingId, dailyState(now).date);
// 화면에 보여 줄 보기 목록 [{ id, text }]. 오늘 이 부스에서 틀린 횟수만큼 순서가 섞입니다(채점은 id로).
export const todayBoothOptions = (buildingId, question) => boothOptions(question, session.daily.boothTries?.[buildingId] ?? 0);
export const hasStamp = (buildingId) => session.daily.stamps.includes(buildingId);
// 오답으로 잠긴 부스인지(그 건물 팻말을 다시 열면 풀림)
export const isBoothLocked = (buildingId) => (session.daily.locked ?? []).includes(buildingId);
export const nextStop = () => nextRallyStop(session.daily.stamps);
export const stampCount = () => session.daily.stamps.length;
export const STAMP_TOTAL = STAMP_RALLY_IDS.length;

/*
 * 부스에서 두 문제의 보기를 다 골랐을 때. choiceIds는 문제 순서대로 고른 보기 id 배열(todayBoothOptions의 id)입니다.
 * 결과: { result: "ok" | "already" | "locked" | "wrong" | "error", results, count, completedNow, gained, stampExp, returned }
 * - results: 문제별 정답 여부([true, false]). 결과 창에 문제별 정답 · 오답을 보여 줍니다.
 * - ok: 두 문제 모두 정답 → 스탬프를 받음. stampExp는 이번 스탬프로 받은 경험치(처음이면 20, 반납됐다가 되찾았으면 0, 게스트는 0).
 *   4번째면 바로 완주를 요청해 completedNow: true(재학생은 gained에 완주 보상).
 * - wrong: 하나라도 틀림 → 오늘 가장 최근에 받은 스탬프 1개를 반납(returned = 그 건물 id, 없으면 null)하고 이 부스가 잠깁니다.
 * - locked: 잠긴 부스(팻말을 다시 열어야 함).
 */
export async function submitBoothAnswer(buildingId, choiceIds, { now = new Date(), api = realApi } = {}) {
  const none = { exp: 0, points: 0 };
  const base = { completedNow: false, gained: none, stampExp: 0, returned: null, results: [] };
  if (isGuest()) {
    const daily = dailyState(now);
    const graded = gradeBoothChoices(buildingId, daily.date, choiceIds);
    if (graded === null) return { ...base, result: "error", count: daily.stamps.length };
    const outcome = rallyBoothAnswer(guest.rally, buildingId, graded.correct);
    syncGuestRally(daily);
    const completedNow = outcome.result === "ok" && rallyComplete(daily.stamps) && !daily.rallyDone;
    if (completedNow) daily.rallyDone = true;
    return { ...base, result: outcome.result, results: graded.results, count: daily.stamps.length, completedNow, returned: outcome.returned };
  }
  try {
    const response = await api.answerBooth(buildingId, choiceIds);
    applyProgress(response.progress);
    let completedNow = false;
    let gained = none;
    // 4번째 스탬프 직후 자동으로 완주를 요청합니다. 조건은 서버가 다시 확인합니다.
    if (response.result === "ok" && rallyComplete(session.daily.stamps) && !session.daily.rallyDone) {
      try {
        const done = await api.completeQuest("stampRally");
        applyProgress(done.progress);
        completedNow = done.result === "ok";
        if (completedNow) gained = done.gained;
      } catch (error) {
        console.warn("[daily] 랠리 완주를 저장하지 못했습니다", error);
      }
    }
    return {
      result: response.result,
      results: response.results ?? [],
      count: session.daily.stamps.length,
      completedNow,
      gained,
      stampExp: response.gained?.exp ?? 0,
      returned: response.returned ?? null,
    };
  } catch (error) {
    console.warn("[daily] 부스 답을 저장하지 못했습니다", error);
    return { ...base, result: "error", count: session.daily.stamps.length };
  }
}

/*
 * 건물 팻말(시설 안내문)을 열었을 때 부릅니다(CampusScene.openOffice).
 * 오답으로 잠긴 부스의 건물이면 "열어 봤다"를 기록해 잠금을 풉니다. 풀렸으면 true.
 * - 재학생: 잠겨 있을 때만 서버에 보냅니다(기록이 서버에 생겨야 다시 도전할 수 있음). 저장에 실패하면 잠긴 채로 둡니다.
 * - 게스트: 메모리에서 풉니다.
 */
export async function noteSignViewed(buildingId, { now = new Date(), api = realApi } = {}) {
  if (!isRallyStop(buildingId)) return false;
  if (isGuest()) {
    const daily = dailyState(now);
    const unlocked = rallySignView(guest.rally, buildingId) === "unlocked";
    syncGuestRally(daily);
    return unlocked;
  }
  if (!isBoothLocked(buildingId)) return false;
  try {
    const response = await api.viewSign(buildingId);
    applyProgress(response.progress);
    return response.result === "unlocked";
  } catch (error) {
    console.warn("[daily] 팻말 열어 본 기록을 저장하지 못했습니다", error);
    return false;
  }
}

// 스탬프를 다 모았는데 완주 기록이 없으면(완주 요청이 실패했던 경우) 다시 요청합니다. 재학생만.
export async function retryRallyComplete({ api = realApi } = {}) {
  if (isGuest() || !rallyComplete(session.daily.stamps) || session.daily.rallyDone) return false;
  try {
    const done = await api.completeQuest("stampRally");
    applyProgress(done.progress);
    if (done.result === "ok") notifyReward(done.gained, "rallyComplete");
    return done.result === "ok";
  } catch {
    return false;
  }
}

/*
 * O/X 퀴즈 답을 기록한 직후(src/quizProgress.js)에 부릅니다. result는 recordAnswer의 결과입니다.
 * - 게스트: 처음 맞힌 문제면 오늘 정답 수를 1 올립니다(메모리, 목표 5개까지).
 * - 재학생: 정답 수 · 연속 정답은 서버 응답으로 이미 반영돼 있어 할 일이 없습니다.
 * 12/2: 일일 퀴즈 보너스(+50)를 없애 서버에 따로 요청하지 않습니다. 진행 표시(n/5)만 남습니다.
 */
export function afterQuizAnswer(questionId, result, { now = new Date() } = {}) {
  if (!isGuest()) return;
  const daily = dailyState(now);
  if (result === "guest" && !guest.correct.has(questionId)) {
    guest.correct.add(questionId);
    daily.quizCorrect = Math.min(guest.correct.size, daily.quizGoal);
  }
}

/*
 * 게임을 켜 둔 채 한국 시간 자정을 넘겼는지 확인합니다(HUD가 30초마다 부름 → 1분 안에 0으로 바뀜).
 * 날짜가 바뀌었으면 게스트는 메모리를 비우고, 재학생은 진행 상태를 다시 불러옵니다. 바뀌었으면 true.
 */
export async function refreshDailyIfNewDay({ now = new Date(), api = realApi } = {}) {
  const today = kstToday(now);
  if (session.daily.date === today) return false;
  if (isGuest()) {
    dailyState(now);
    return true;
  }
  try {
    const { progress } = await api.getProgress();
    applyProgress(progress);
    return true;
  } catch {
    return false; // 다음 확인 때 다시 시도합니다.
  }
}

// 테스트용: 게스트 메모리를 비웁니다.
export function resetGuestDaily() {
  guest.date = null;
  guest.correct.clear();
  guest.rally = emptyRallyState();
}
