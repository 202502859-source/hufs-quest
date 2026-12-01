// 첫 접속 튜토리얼(12/2 경험치 개편 3/3)의 순서 · 글 · 진행 상태입니다. 그림은 없습니다(테스트: tests/tutorial.test.js).
// - 화면은 src/scenes/TutorialScene.js, 밝게 하는 자리 계산은 src/ui/tutorialLayout.js.
// - 처음 캠퍼스에 들어온 사람에게 한 번 보여 줍니다. 본 기록은 localStorage에만 두고 서버는 바꾸지 않습니다.
// - 글은 기능 설명뿐입니다(학사 정보는 넣지 않음). 괄호 안 경험치 숫자는 전부 shared/progressRules.js 상수에서 가져옵니다.
// - 12/2 PM 결정으로 다트 · 돌림판을 빼서 그 설명은 없습니다(9단계).
import {
  CHECKIN_CYCLE_DAYS,
  CHECKIN_EXP,
  CHECKIN_STREAK_STEP,
  EXP_STEP,
  QUIZ_DAILY_CAP,
  QUIZ_DAILY_REWARD_COUNT,
  QUIZ_REWARD_EXP,
  SEARCH_DAILY_COUNT,
  SEARCH_REWARD_EXP,
  STAMP_EXP,
  STAMP_RALLY_REWARD,
  quizStreakBonus,
} from "../shared/progressRules.js";
import { STAMP_RALLY_IDS } from "../shared/stampRally.js";

/*
 * 설명 순서. target: 밝게 할 자리(src/ui/tutorialLayout.js tutorialTargetRect)
 *   body: 설명 문구 키(src/state.js). bodyTouch: 휴대폰용(방향 버튼 · 단축키 없는 문구). bodyGuest: 게스트용(상태창)
 *   exp: 끝에 붙는 괄호(경험치 기준) 문구 키 — 게스트에게는 "로그인하면 받아요"로 바뀝니다
 *   closing: 끝인사(마지막 단계)
 */
export const TUTORIAL_STEPS = [
  { id: "move", target: "move", body: "tutMove", bodyTouch: "tutMoveTouch" },
  { id: "status", target: "status", body: "tutStatus", bodyGuest: "tutStatusGuest", exp: "tutStatusExp" },
  { id: "search", target: "search", body: "tutSearch", exp: "tutSearchExp" },
  { id: "quiz", target: "card", card: "quiz", body: "tutQuiz", exp: "tutQuizExp" },
  { id: "rally", target: "card", card: "rally", body: "tutRally", exp: "tutRallyExp" },
  { id: "daily", target: "daily", body: "tutDaily", exp: "tutDailyExp" },
  { id: "minimap", target: "minimap", body: "tutMap", bodyTouch: "tutMapTouch" },
  { id: "deadline", target: "deadline", body: "tutDeadline", bodyTouch: "tutDeadlineTouch" },
  { id: "checkin", target: "attend", body: "tutCheckIn", exp: "tutCheckInExp", closing: "tutBye" },
];

// 문구에 넣는 숫자(모두 규칙 상수에서)
export function tutorialVars() {
  return {
    levelStep: EXP_STEP,
    searchExp: SEARCH_REWARD_EXP,
    searchCount: SEARCH_DAILY_COUNT,
    quizBase: QUIZ_REWARD_EXP,
    quizSecond: QUIZ_REWARD_EXP + quizStreakBonus(2),
    quizMax: QUIZ_REWARD_EXP + quizStreakBonus(3),
    quizCount: QUIZ_DAILY_REWARD_COUNT,
    quizCap: QUIZ_DAILY_CAP,
    stampExp: STAMP_EXP,
    stops: STAMP_RALLY_IDS.length,
    rallyExp: STAMP_RALLY_REWARD.exp,
    checkInExp: CHECKIN_EXP,
    checkInMax: CHECKIN_STREAK_STEP * (CHECKIN_CYCLE_DAYS - 1),
  };
}

// 한 단계의 글 전체. t는 src/state.js의 t(문구 키, 값). 게스트는 경험치 괄호가 "로그인하면 받아요"로 바뀝니다.
export function tutorialText(step, { guest = false, touch = false } = {}, t) {
  const vars = tutorialVars();
  const bodyKey = (guest && step.bodyGuest) || (touch && step.bodyTouch) || step.body;
  let text = t(bodyKey, vars);
  if (step.exp) text += ` ${guest ? t("tutGuestExp") : t(step.exp, vars)}`;
  if (step.closing) text += `\n${t(step.closing)}`;
  return text;
}

// 줄 단위로 쪽을 나눕니다(대화창에 한 번에 들어가는 줄 수 = perPage). 빈 줄로 시작하는 쪽은 만들지 않습니다.
export function paginateLines(lines, perPage) {
  const size = Math.max(1, Math.floor(perPage));
  const clean = lines.map((line) => String(line));
  const pages = [];
  for (let i = 0; i < clean.length; i += size) {
    const page = clean.slice(i, i + size).join("\n").replace(/^\n+|\n+$/g, "");
    if (page.trim()) pages.push(page);
  }
  return pages.length ? pages : [""];
}

/*
 * 진행 상태. pagesOf(단계 번호) = 그 단계의 쪽 수.
 * press(): 스페이스 · 화면 탭 · [→ (다음)] 한 번.
 *   글이 나오는 중이면 한 번에 다 보여 주고("reveal"), 다 나온 뒤면 같은 단계의 다음 쪽("page") → 다음 단계("step") → 끝("done").
 * revealed(): 글이 다 나왔을 때 화면이 알려 줍니다(▼가 깜빡이기 시작).
 * close(): 끝까지 봤거나 건너뛰었을 때. 닫은 뒤의 press()는 "closed"(아무 일도 하지 않음).
 */
export function createTutorialFlow(stepCount, pagesOf) {
  // closed: 창을 닫았는지(끝까지 봄 · 건너뜀). 이 상태는 열 때마다 새로 만들어야 합니다 —
  // Phaser는 장면을 멈췄다 다시 띄워도 같은 장면 객체를 쓰므로, 닫힘 표시를 장면에 두고 되돌리지 않으면
  // 다시 연 튜토리얼에서 탭 · 스페이스 · [건너뛰기]가 모두 먹지 않습니다(12/2 버그). 그래서 닫힘 표시도 여기 둡니다.
  const state = { step: 0, page: 0, typing: true, done: false, closed: false };
  return {
    state,
    hasNextPage: () => state.page + 1 < pagesOf(state.step),
    revealed() {
      state.typing = false;
    },
    press() {
      if (state.closed) return "closed";
      if (state.done) return "done";
      if (state.typing) {
        state.typing = false;
        return "reveal";
      }
      if (state.page + 1 < pagesOf(state.step)) {
        state.page += 1;
        state.typing = true;
        return "page";
      }
      if (state.step + 1 < stepCount) {
        state.step += 1;
        state.page = 0;
        state.typing = true;
        return "step";
      }
      state.done = true;
      return "done";
    },
    skip() {
      state.done = true;
      return "done";
    },
    // 창을 닫습니다. 처음 부를 때만 true(본 기록 저장 · 닫기를 한 번만 하게), 그 뒤로는 false.
    close() {
      if (state.closed) return false;
      state.closed = true;
      state.done = true;
      return true;
    },
  };
}

// ── 본 기록(localStorage) ──
// 값: "guest"(게스트로 봄) · "student"(로그인해서 봄). 게스트로 본 사람이 처음 로그인하면 경험치 글귀가 달라 한 번 더 보여 줍니다.
// 건너뛰어도 본 것으로 칩니다. 저장소를 못 쓰는 환경(사생활 보호 모드 등)이면 매번 보일 수 있지만 오류는 나지 않습니다.
export const TUTORIAL_KEY = "hufs-quest-tutorial-seen";

function readSeen(storage) {
  try {
    return storage?.getItem(TUTORIAL_KEY) ?? null;
  } catch {
    return null;
  }
}
export function shouldShowTutorial(mode, storage = globalThis.localStorage) {
  const seen = readSeen(storage);
  if (seen === "student") return false;
  return mode === "student" ? true : seen !== "guest";
}
export function markTutorialSeen(mode, storage = globalThis.localStorage) {
  try {
    // 로그인해서 본 기록은 게스트 기록으로 덮어쓰지 않습니다.
    if (mode !== "student" && readSeen(storage) === "student") return;
    storage?.setItem(TUTORIAL_KEY, mode === "student" ? "student" : "guest");
  } catch {
    // 저장하지 못해도 이번 접속 동안은 그대로 동작합니다.
  }
}
