/*
 * 글자 단축키(N 마감 공지 · M 전체 지도)를 키보드의 한/영 상태와 상관없이 알아보는 규칙(12/3).
 * 한글 상태에서는 같은 자리를 눌러도 글자가 'ㅜ' · 'ㅡ'로 들어오고 keyCode가 229로 올 수 있어,
 * 글자가 아니라 키 자리(event.code: "KeyN" · "KeyM")로 봅니다. code가 없는 브라우저만 글자 · keyCode로 봅니다.
 */
export const isLetterKey = (event, letter) => {
  if (event?.code) return event.code === `Key${letter}`;
  return String(event?.key ?? "").toUpperCase() === letter || event?.keyCode === letter.charCodeAt(0);
};

// 단축키로 칠 눌림인지: 꾹 눌러 반복되는 입력과 Ctrl · Alt · Cmd 조합(브라우저 단축키)은 뺍니다.
export const isPlainPress = (event) => !event?.repeat && !event?.ctrlKey && !event?.altKey && !event?.metaKey;

// 글자를 치는 칸(입력칸 · 긴 글 칸 · 고르는 칸)에서 온 키인지 — 거기서는 단축키로 치지 않습니다.
export const fromTypingField = (event) => {
  const target = event?.target;
  const tag = String(target?.tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
};
