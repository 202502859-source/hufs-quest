// 경험치를 받을 때 "그 행동으로 오늘 얼마나 더 받을 수 있는지"를 같이 보여 주는 문구를 고릅니다(12/2). 그림은 없습니다(테스트: tests/rewardText.test.js).
// - 표시만 다룹니다. 경험치 규칙 · 지급은 서버가 정하고, 여기 숫자는 모두 서버 응답에서 온 값입니다(화면에서 따로 세지 않음).
//   퀴즈: 응답 progress.daily.quizCorrect / quizGoal(오늘 경험치를 받은 정답 수 / 하루 한도 — 연속 보너스로 문제당 경험치가 달라 문제 수로)
//   검색: 응답 today.count / today.limit(오늘 검색 경험치를 받은 횟수 / 하루 한도)
//   스탬프: 응답 progress.daily.stamps의 개수 / 부스 수
// - 문구는 src/state.js의 키(한/영). 출석 · 지도 신고 보상 · 게스트 문구는 그대로입니다.

// 퀴즈 창의 경험치 줄. answer = src/quizProgress.js recordAnswer의 결과 { result, exp, streak, bonus, count, goal }
// → { key, vars, earned } 또는 null(이 함수가 다루지 않는 결과: 오답 · 게스트 · 저장 실패 등은 기존 문구 그대로)
export function quizRewardText(answer) {
  if (!answer) return null;
  const vars = { exp: answer.exp, n: answer.count, goal: answer.goal };
  if (answer.result === "ok") {
    // 연속 보너스를 받았으면 "+20 EXP (연속 ×2 보너스 +10) · 오늘 퀴즈 2/5문제"
    if (answer.bonus > 0) return { key: "quizStreakLine", vars: { ...vars, streak: answer.streak, bonus: answer.bonus }, earned: true };
    return { key: "quizReward", vars, earned: true };
  }
  if (answer.result === "cap") return { key: "quizCap", vars, earned: false };
  return null;
}

// 검색 답변 창의 경험치 줄. reward = src/searchReward.js claimSearchRewardFor의 결과 { result, exp, count, limit }
export function searchRewardText(reward) {
  if (!reward) return null;
  const vars = { exp: reward.exp, n: reward.count, goal: reward.limit };
  if (reward.result === "ok") return { key: "searchReward", vars, earned: true };
  if (reward.result === "already") return { key: "searchRewardAlready", vars, earned: false };
  if (reward.result === "cap") return { key: "searchRewardCap", vars, earned: false };
  return null;
}

// 스탬프를 받았을 때의 줄. exp가 있으면 "+10 EXP · 오늘 스탬프 2/4", 없으면(게스트 · 되찾은 스탬프) 기존 "스탬프 획득! (2/4)"
export function stampRewardText({ exp = 0, count, total }) {
  const vars = { exp, n: count, total };
  return exp > 0 ? { key: "stampCollectedExp", vars, earned: true } : { key: "stampCollected", vars, earned: false };
}

// HUD 위쪽 알림을 조금 작게 띄울 문구(오늘 한도까지 같이 적어 길어진 것 + 랠리 완주)
export const SMALL_TOAST_LABELS = ["rallyComplete", "quizReward", "searchReward"];
