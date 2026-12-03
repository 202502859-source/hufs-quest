// PROGRESS_API.md 기준, 서버도 이 파일을 가져다 씀.
// 보상 값이나 하루 상한을 바꾸려면 docs/PROGRESS_API.md를 먼저 PR로 고친 뒤 이 파일을 고칩니다.
// 서버(api/*)와 화면(src/*)이 같은 값을 쓰도록, 이 파일에는 브라우저 전용 코드를 넣지 않습니다.
// 2026-12-02 경험치 개편(PM 결정: 이종헌): 숫자는 전부 이 파일의 상수로 두고 화면 · 서버 · 가짜 진행 저장 · 안내 문구가 같이 씁니다.
//   DB 함수(supabase/013_exp_rework.sql)는 숫자를 갖고 있지 않고, 서버가 이 상수를 인자로 넘깁니다.

// 레벨 n에서 다음 레벨까지 필요한 경험치 = 40 + 20 × (n − 1) (Lv.1 40, Lv.2 60, Lv.3 80, Lv.4 100 …).
// 12/3 PM 결정: 시작 값 50 → 40(첫날에 레벨 5가 되도록). 12/2 변경(이전: 10 × n, 그 전: 레벨마다 100).
export const EXP_BASE = 40;
export const EXP_STEP = 20;
export const expToNextLevel = (level) => EXP_BASE + EXP_STEP * (level - 1);
// Lv.L에 처음 닿는 누적 경험치 = 40(L − 1) + 20 × (0 + 1 + … + (L − 2)) = (L − 1)(10L + 20) (Lv.2 40, Lv.3 100, Lv.4 180, Lv.5 280)
export const totalExpForLevel = (level) => (level - 1) * ((EXP_STEP / 2) * level + (EXP_BASE - EXP_STEP));

// 퀴즈: 처음 맞힌 문제마다 경험치 10. 같은 날 연속 정답이면 2번째 +10(합 20), 3번째부터 +20(합 30, 상한). 틀리면 연속 0.
// 경험치를 주는 정답은 한국 날짜 하루 5개, 하루 합계 120까지(10 + 20 + 30 + 30 + 30). 그 뒤로는 풀 수는 있지만 0.
export const QUIZ_REWARD_EXP = 10;
export const QUIZ_STREAK_STEP = 10;
export const QUIZ_STREAK_MAX_BONUS = 20;
export const QUIZ_DAILY_REWARD_COUNT = 5;
export const QUIZ_DAILY_CAP = 120;
// 연속 n번째 정답의 보너스(1번째 0, 2번째 10, 3번째부터 20)
export const quizStreakBonus = (streak) => Math.max(0, Math.min(QUIZ_STREAK_MAX_BONUS, QUIZ_STREAK_STEP * (streak - 1)));

// 일일 퀴즈(일일 퀘스트)의 진행 표시 "맞춘 정답 n/5". 12/2: 보너스 50(DAILY_QUIZ_BONUS_EXP)을 없애고 표시만 남겼습니다.
// 목표는 하루에 경험치를 주는 정답 수와 같습니다.
export const DAILY_QUIZ_GOAL = QUIZ_DAILY_REWARD_COUNT;

/*
 * 퀴즈 답 하나의 결과(서버 DB 함수 record_quiz_answer_v2와 같은 규칙 — 가짜 진행 저장 · 테스트용 가짜 DB가 이 함수를 씁니다).
 * 입력: correct(정답인지), alreadyRewarded(이 문제로 예전에 경험치를 받았는지), streak(지금 연속 정답 수),
 *       todayCount(오늘 경험치를 받은 정답 수), todayExp(오늘 퀴즈로 받은 경험치)
 * 결과: { result: "ok" | "wrong" | "already" | "cap", exp(받은 합계), bonus(그중 연속 보너스), streak(이 답 뒤의 연속 수) }
 * - 연속은 "경험치를 받은 정답"이 이어질 때만 오릅니다. 오답은 0으로, already · cap은 그대로 둡니다.
 */
export function quizAnswerOutcome({ correct, alreadyRewarded = false, streak = 0, todayCount = 0, todayExp = 0 }) {
  if (!correct) return { result: "wrong", exp: 0, bonus: 0, streak: 0 };
  if (alreadyRewarded) return { result: "already", exp: 0, bonus: 0, streak };
  if (todayCount >= QUIZ_DAILY_REWARD_COUNT || todayExp >= QUIZ_DAILY_CAP) return { result: "cap", exp: 0, bonus: 0, streak };
  const next = streak + 1;
  const exp = Math.min(QUIZ_REWARD_EXP + quizStreakBonus(next), QUIZ_DAILY_CAP - todayExp);
  return { result: "ok", exp, bonus: Math.max(0, exp - QUIZ_REWARD_EXP), streak: next };
}

// 캠퍼스 스탬프 랠리(일일 퀘스트): 스탬프 1개마다 경험치 20(같은 날 같은 부스는 1회, 반납됐다가 다시 받으면 0).
// 오늘 부스 4곳(shared/stampRally.js) 스탬프를 다 모으면 하루 한 번 완주 보상 80. 포인트는 12/2부터 없습니다.
// 12/2 개발팀 결정(부스 하루 2문제): 스탬프 10 → 20, 완주 50 → 80. 부스마다 두 문제를 다 맞아야 스탬프를 받습니다.
//   처음 하는 날 최대: 출석 10 + 퀴즈 120 + 검색 60 + 스탬프 80 + 완주 80 = 350(Lv.5 시작 누적 280을 넘음 — 12/3: 320 → 280)
export const STAMP_EXP = 20;
export const STAMP_RALLY_REWARD = { exp: 80, points: 0 };

// 퀘스트 완료: 퀘스트마다 한 번, 경험치 10(포인트는 12/2부터 0).
export const QUEST_REWARD = { exp: 10, points: 0 };

// 출석(하루 첫 접속): 한국 날짜 하루 한 번 경험치 10. 연속 n일째 추가 경험치 5 × (n − 1), 7일째 +30이 상한, 8일째는 1일째로 다시 셉니다.
// 12/2 변경(이전: 포인트 5).
export const CHECKIN_EXP = 10;
export const CHECKIN_STREAK_STEP = 5;
export const CHECKIN_CYCLE_DAYS = 7;
// 어제까지 거르지 않고 이어진 출석 일수(runBefore, 오늘 제외)로 오늘이 연속 며칠째(1~7)인지와 보상을 정합니다.
// DB 함수 daily_check_in_v2와 같은 규칙입니다.
export function checkInOutcome(runBefore = 0) {
  const day = (Math.max(0, Math.floor(runBefore)) % CHECKIN_CYCLE_DAYS) + 1;
  const bonus = CHECKIN_STREAK_STEP * (day - 1);
  return { day, base: CHECKIN_EXP, bonus, exp: CHECKIN_EXP + bonus };
}

/*
 * 오늘의 출석 상태(12/2 출석 창). rows = 이 사용자의 출석 기록 [{ date: "YYYY-MM-DD"(한국 날짜), exp }] — reward_log의 'check-in' 줄.
 * → { done: 오늘 출석했는지, day: 오늘이 연속 며칠째(1~7), exp: 오늘 받은 경험치(아직이면 0) }
 * 연속 일수는 DB 함수 daily_check_in_v2와 같은 방법으로 셉니다: 어제부터 거꾸로, 기록이 이어진 날 수 → checkInOutcome.
 * 오늘 아직 출석하지 않았으면 day는 "지금 출석하면 며칠째인지"입니다.
 */
export function checkInStatus(rows, today) {
  const byDate = new Map((rows ?? []).map((row) => [row.date, Number(row.exp ?? 0)]));
  let run = 0;
  while (run < 400 && byDate.has(kstDateMinus(today, run + 1))) run += 1;
  const done = byDate.has(today);
  return { done, day: checkInOutcome(run).day, exp: done ? byDate.get(today) : 0 };
}

// 오늘이 연속 day일째일 때, 오늘부터 매일 이어서 출석하면 받는 값 count일치: [{ day, base, bonus, exp }]
// 7일째 다음 날은 1일째로 돌아갑니다(checkInOutcome의 주기).
export function checkInWeek(day = 1, count = CHECKIN_CYCLE_DAYS) {
  const start = Math.max(1, Math.floor(Number(day) || 1)) - 1;
  return Array.from({ length: count }, (_, i) => checkInOutcome(start + i));
}

// 검색 경험치(12/2): 로그인 학생이 빠른 검색창에서 근거 있는 답(mode "ai" · "evidence")을 받으면 경험치 20, 한국 날짜 하루 3번 · 60까지.
// 못 찾음 · 되묻기 · 한도 · 로컬 · 같은 날 같은 질문 반복은 0. 판정은 서버가 서명 영수증으로 합니다(api/_lib/searchReceipt.js · api/search-reward.js).
export const SEARCH_REWARD_EXP = 20;
export const SEARCH_DAILY_COUNT = 3;
export const SEARCH_DAILY_CAP = 60;
export const SEARCH_REWARD_MODES = ["ai", "evidence"];
// 검색 경험치 요청 하나의 결과(DB 함수 grant_search_reward와 같은 규칙 — 가짜 진행 저장 · 테스트용 가짜 DB가 씁니다).
// alreadyAsked: 오늘 같은 질문으로 이미 받았는지, todayCount · todayExp: 오늘 검색으로 받은 횟수 · 경험치
export function searchRewardOutcome({ alreadyAsked = false, todayCount = 0, todayExp = 0 }) {
  if (alreadyAsked) return { result: "already", exp: 0, count: todayCount };
  if (todayCount >= SEARCH_DAILY_COUNT || todayExp + SEARCH_REWARD_EXP > SEARCH_DAILY_CAP) return { result: "cap", exp: 0, count: todayCount };
  return { result: "ok", exp: SEARCH_REWARD_EXP, count: todayCount + 1 };
}

// 지도 신고("실제와 달라요")가 반영(accepted)되면 신고마다 1번(서로 다른 신고는 제한 없음).
// 지급은 DB 트리거(supabase/010_map_reports.sql)가 하므로 값을 바꾸면 그 파일의 v_exp도 같이 바꿉니다(tests/mapReport.test.js가 확인).
export const MAP_REPORT_REWARD_EXP = 20;

// 한 번만 완료하는(영구) 보상 퀘스트. mockReg(모의 수강신청)는 범위 밖이라 넣지 않습니다.
// 11/27: stampRally는 일일 퀘스트(DAILY_QUESTS)로 옮겼습니다. 11/24 이전에 저장된 날짜 없는 "stampRally" 완료 기록은
// DB에 그대로 두고, 서버 응답 completedQuests에서는 뺍니다(api/_lib/progressServer.js).
export const REWARD_QUESTS = ["doubleMajor"];

// 일일 퀘스트: 완료 기록 id에 한국 날짜를 붙여(예: "stampRally:2026-11-27") 하루 한 번, 다음 날 다시 받습니다.
// 조건(스탬프 4곳)은 서버가 직접 확인합니다(api/quest-complete.js).
// 12/2: 일일 퀴즈 보너스를 없애 "dailyQuiz"는 완료를 요청할 수 없습니다(서버 400). 옛 완료 기록만 아래에서 걸러 냅니다.
export const DAILY_QUESTS = ["stampRally"];
const DAILY_RECORD_IDS = ["stampRally", "dailyQuiz"];
export const dailyQuestKey = (questId, kstDate) => `${questId}:${kstDate}`;
// 일일 퀘스트의 완료 기록인지(날짜가 붙은 것 + 11/24 이전의 날짜 없는 옛 기록 + 12/2 이전의 dailyQuiz 기록)
export const isDailyQuestRecord = (recordId) => DAILY_RECORD_IDS.includes(String(recordId).split(":")[0]);
export const dailyQuestReward = (questId) => (questId === "stampRally" ? { ...STAMP_RALLY_REWARD } : null);

// 누적 경험치(total_exp)로 레벨을 계산합니다. 필요량에 "도달하면" 레벨업하고 남은 경험치는 이월합니다.
// level = (L − 1)(10L + 20) ≤ total인 가장 큰 L, exp = total − 그 값, expMax = 40 + 20(L − 1)
// 서버(api/*) · 가짜 진행 저장 · 게스트 모두 이 함수를 씁니다. DB에는 total_exp만 있어 규칙을 바꿔도 저장 데이터는 그대로입니다.
export function levelFromTotalExp(totalExp) {
  const total = Math.max(0, Math.floor(Number(totalExp) || 0));
  // 근의 공식으로 어림한 뒤 정수 계산으로 경계(예: 정확히 50, 120, 210)를 바로잡습니다.
  // (EXP_STEP/2)·L² + (EXP_BASE − 1.5·EXP_STEP)·L − (EXP_BASE − EXP_STEP) = total
  const a = EXP_STEP / 2;
  const b = EXP_BASE - 1.5 * EXP_STEP;
  const c = -(EXP_BASE - EXP_STEP) - total;
  let level = Math.max(1, Math.floor((-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a)));
  while (totalExpForLevel(level + 1) <= total) level += 1;
  while (level > 1 && totalExpForLevel(level) > total) level -= 1;
  return { level, exp: total - totalExpForLevel(level), expMax: expToNextLevel(level) };
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // 한국은 서머타임이 없어 항상 UTC+9입니다.

// 한국 시간(Asia/Seoul) 기준 날짜를 "YYYY-MM-DD"로 돌려줍니다. 하루의 기준은 한국 시간 자정입니다.
export function kstToday(now = new Date()) {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

// "YYYY-MM-DD"에서 days일 전 날짜(출석 연속 일수를 셀 때 씁니다)
export function kstDateMinus(kstDate, days) {
  return new Date(Date.parse(`${kstDate}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}
