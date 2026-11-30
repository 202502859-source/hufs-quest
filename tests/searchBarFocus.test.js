// 빠른 검색창 포커스 판단(src/ui/searchBarFocus.js)을 확인합니다. 배경: 검색창을 쓴 뒤 포커스가 입력칸 · "질문" 버튼에 남아
// 방향키가 게임에 닿지 않던 버그(12/1). 브라우저 없이 가짜 요소로 돌립니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { escapeLeaves, focusInside, releaseAfterEmptySubmit, releaseFocus } from "../src/ui/searchBarFocus.js";

// 가짜 form: children 안의 요소만 "안에 있음"
const fakeEl = (name) => ({ name, blurred: 0, blur() { this.blurred += 1; } });
const fakeForm = (...children) => ({ ...fakeEl("form"), contains: (el) => children.includes(el) });

test("포커스가 검색창 안(입력칸 · 질문 버튼)에 있을 때만 '안'으로 봄", () => {
  const input = fakeEl("input"), button = fakeEl("button"), canvas = fakeEl("canvas"), body = fakeEl("body");
  const form = fakeForm(input, button);
  assert.equal(focusInside(form, input), true);
  assert.equal(focusInside(form, button), true);
  assert.equal(focusInside(form, form), true);
  assert.equal(focusInside(form, canvas), false);
  assert.equal(focusInside(form, body), false);
  assert.equal(focusInside(form, null), false);
  assert.equal(focusInside(null, input), false);
});

test("맵을 누르거나 질문을 보낸 뒤: 입력칸이든 질문 버튼이든 검색창 안의 포커스를 뺌", () => {
  for (const which of ["input", "button"]) {
    const input = fakeEl("input"), button = fakeEl("button");
    const form = fakeForm(input, button);
    const active = which === "input" ? input : button;
    assert.equal(releaseFocus(form, { activeElement: active }), true, which);
    assert.equal(active.blurred, 1, `${which} blur 한 번`);
    assert.equal((which === "input" ? button : input).blurred, 0, "포커스가 없던 쪽은 건드리지 않음");
  }
});

test("포커스가 검색창 밖(게임 · 다른 창의 닫기 버튼)이면 아무것도 하지 않음", () => {
  const input = fakeEl("input"), button = fakeEl("button"), other = fakeEl("close");
  const form = fakeForm(input, button);
  assert.equal(releaseFocus(form, { activeElement: other }), false);
  assert.equal(other.blurred, 0, "다른 창의 포커스를 빼앗지 않음");
  assert.equal(releaseFocus(form, { activeElement: null }), false);
  assert.equal(releaseFocus(form, undefined), false);
});

test("Esc는 검색창에서 빠져나오되, 한글 조합(IME) 중에는 건드리지 않음", () => {
  assert.equal(escapeLeaves({ key: "Escape", isComposing: false, keyCode: 27 }), true);
  assert.equal(escapeLeaves({ key: "Escape", isComposing: true, keyCode: 229 }), false, "조합 중 Esc는 조합 취소");
  assert.equal(escapeLeaves({ key: "Escape", isComposing: false, keyCode: 229 }), false, "일부 브라우저는 조합 중 keyCode 229만 줌");
  for (const key of ["ArrowUp", "ArrowLeft", " ", "m", "M", "Enter", "ㅎ", "Process"]) {
    assert.equal(escapeLeaves({ key, isComposing: false, keyCode: 0 }), false, `${key}는 빠져나오는 키가 아님`);
  }
});

test("빈 질문: 질문 버튼에 남은 포커스만 빼고, 입력칸에서 Enter를 친 경우는 그대로(계속 입력 중)", () => {
  const input = fakeEl("input"), button = fakeEl("button");
  assert.equal(releaseAfterEmptySubmit(button, { activeElement: button }), true);
  assert.equal(button.blurred, 1);
  assert.equal(releaseAfterEmptySubmit(button, { activeElement: input }), false);
  assert.equal(input.blurred, 0);
});

test("검색창 연결(searchBar.js): 키 막기는 그대로 두고, 맵 누르기 · 보내기 · 숨기기 · Esc에서 포커스를 뺌", () => {
  const src = readFileSync(new URL("../src/ui/searchBar.js", import.meta.url), "utf8");
  // 입력 중인 키가 게임으로 새지 않게 막는 줄은 그대로(한글 입력 중 방향키 · 스페이스 · M)
  assert.ok(src.includes(`["keydown", "keyup", "keypress"].forEach((type) => form.addEventListener(type, (event) => event.stopPropagation()));`));
  assert.ok(/game\.canvas\.addEventListener\(type, release/.test(src), "캔버스를 누르면 포커스를 뺌");
  assert.ok(src.includes(`"pointerdown"`) && src.includes(`"touchstart"`), "마우스 · 터치 모두");
  assert.ok(/release\(\);\s*\n\s*onSubmit\(question\);/.test(src), "질문을 보내기 전에 form 안 포커스를 모두 뺌");
  assert.ok(!src.includes("input.blur()"), "입력칸만 blur하던 코드가 남아 있지 않음(버튼 포커스가 남던 원인)");
  assert.ok(src.includes("escapeLeaves(event)") && src.includes("event.preventDefault()"), "Esc로 빠져나오되 글자 지우기는 막음");
});
