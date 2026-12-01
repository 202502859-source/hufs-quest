/*
 * 빠른 검색창의 포커스 판단(브라우저 API를 직접 쓰지 않아 테스트에서 그대로 돌립니다). 화면 연결은 src/ui/searchBar.js.
 *
 * 배경(12/1): 검색창 form은 입력 중인 키(방향키 · 스페이스 · M 등)가 게임으로 새지 않게 keydown을 막습니다.
 * 그런데 Phaser가 캔버스 mousedown의 기본 동작을 막아서, 맵을 눌러도 입력칸 포커스가 빠지지 않았고
 * "질문" 버튼을 마우스로 누르면 버튼에 포커스가 남았습니다. 그 상태에서는 방향키 · Esc가 계속 form에 막혀 캐릭터가 움직이지 않았습니다.
 */

// 지금 포커스가 검색창(form) 안에 있는지
export const focusInside = (form, active) => Boolean(form && active && (active === form || form.contains(active)));

// 검색창 안에 포커스가 있으면 뺍니다(입력칸 · "질문" 버튼 모두). 뺐으면 true. 입력한 글자는 건드리지 않습니다.
export function releaseFocus(form, doc) {
  const active = doc?.activeElement;
  if (!focusInside(form, active)) return false;
  active.blur?.();
  return true;
}

// Esc로 검색창에서 빠져나올지. 한글 조합(IME) 중의 Esc는 조합 취소에 쓰이므로 건드리지 않습니다.
export const escapeLeaves = (event) => event.key === "Escape" && !event.isComposing && event.keyCode !== 229;

// 빈 질문으로 보내기를 눌렀을 때: "질문" 버튼에 남은 포커스만 뺍니다(입력칸에서 Enter를 친 경우는 계속 입력 중이므로 그대로).
export function releaseAfterEmptySubmit(button, doc) {
  if (doc?.activeElement !== button) return false;
  button.blur?.();
  return true;
}
