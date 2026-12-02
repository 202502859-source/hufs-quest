import test from "node:test";
import assert from "node:assert/strict";
import { fromTypingField, isLetterKey, isPlainPress } from "../src/ui/hotkeys.js";

test("글자 단축키는 한/영 상태와 상관없이 키 자리로 알아봄", () => {
  assert.equal(isLetterKey({ code: "KeyN", key: "n", keyCode: 78 }, "N"), true);
  assert.equal(isLetterKey({ code: "KeyN", key: "ㅜ", keyCode: 229 }, "N"), true, "한글 상태의 N 자리");
  assert.equal(isLetterKey({ code: "KeyM", key: "ㅡ", keyCode: 229 }, "M"), true, "한글 상태의 M 자리");
  assert.equal(isLetterKey({ code: "KeyM", key: "m", keyCode: 77 }, "N"), false);
  assert.equal(isLetterKey({ key: "N", keyCode: 78 }, "N"), true, "code가 없으면 글자로");
  assert.equal(isLetterKey({ keyCode: 77 }, "M"), true, "code · key가 없으면 keyCode로");
  assert.equal(isLetterKey({ key: "ㅜ", keyCode: 229 }, "N"), false);
});

test("꾹 누른 반복 입력과 Ctrl · Alt · Cmd 조합은 단축키로 치지 않음", () => {
  assert.equal(isPlainPress({ code: "KeyN" }), true);
  assert.equal(isPlainPress({ code: "KeyN", repeat: true }), false);
  assert.equal(isPlainPress({ code: "KeyN", ctrlKey: true }), false);
  assert.equal(isPlainPress({ code: "KeyN", altKey: true }), false);
  assert.equal(isPlainPress({ code: "KeyN", metaKey: true }), false);
});

test("글자를 치는 칸에서 온 키는 단축키로 치지 않음", () => {
  assert.equal(fromTypingField({ target: { tagName: "INPUT" } }), true);
  assert.equal(fromTypingField({ target: { tagName: "textarea" } }), true);
  assert.equal(fromTypingField({ target: { tagName: "DIV", isContentEditable: true } }), true);
  assert.equal(fromTypingField({ target: { tagName: "BUTTON" } }), false);
  assert.equal(fromTypingField({}), false);
});
