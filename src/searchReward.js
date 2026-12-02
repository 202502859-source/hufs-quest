// 검색 경험치(12/2 경험치 개편 2/3)의 화면 쪽 로직입니다. 그림은 없습니다(테스트: tests/searchReward.test.js).
// 빠른 검색창 답(api/ask.js 응답)에 서명 영수증(rewardReceipt)이 붙어 있으면 재학생만 서버에 경험치를 요청합니다.
// - 근거 있는 답(mode "ai" · "evidence")일 때만 요청합니다. 못 찾음 · 되묻기 · 한도 · 로컬에는 영수증이 없어 요청하지 않습니다.
// - 판정(서명 · 계정 · 날짜 · 10분 · 같은 질문 반복 · 하루 3번)은 모두 서버가 합니다. 화면은 받은 결과만 보여 줍니다.
// - 요청이 실패해도 답변 표시는 그대로여야 하므로, 오류는 삼키고 null을 돌려줍니다(경험치를 화면에서 임시로 주지 않음).
// - 게스트는 서버를 부르지 않습니다.
import { SEARCH_REWARD_MODES } from "../shared/progressRules.js";
import { claimSearchReward } from "./data/progressApi.js";
import { applyProgress, isGuest, notifyReward } from "./state.js";

const realApi = { claimSearchReward };

// 결과: null(요청하지 않음 · 실패) 또는 { result: "ok" | "already" | "cap", exp, count, limit }
export async function claimSearchRewardFor(answer, { api = realApi } = {}) {
  if (isGuest() || !answer || typeof answer.rewardReceipt !== "string" || !SEARCH_REWARD_MODES.includes(answer.mode)) return null;
  try {
    const response = await api.claimSearchReward(answer.rewardReceipt);
    applyProgress(response.progress);
    if (response.result === "ok") notifyReward(response.gained); // 답변 창을 닫으면 HUD가 "+20 EXP"를 알립니다.
    return { result: response.result, exp: response.gained?.exp ?? 0, count: response.today?.count ?? 0, limit: response.today?.limit ?? 0 };
  } catch (error) {
    console.warn("[search] 검색 경험치를 저장하지 못했습니다", { status: error?.status ?? null });
    return null;
  }
}

// 답변 창에 보여 줄 문구 키와 값. 예: "+20 경험치 (오늘 2/3)"
export function searchRewardText(reward) {
  if (!reward) return null;
  const vars = { exp: reward.exp, n: reward.count, goal: reward.limit };
  if (reward.result === "ok") return { key: "searchReward", vars, earned: true };
  if (reward.result === "already") return { key: "searchRewardAlready", vars, earned: false };
  if (reward.result === "cap") return { key: "searchRewardCap", vars, earned: false };
  return null;
}
