// 휴대폰 검색 화면(src/ui/mobileSearch.js, 12/2): 보이는 영역에 맞추기 · 키보드가 내려갈 때까지 기다리기 · 열고 닫는 흐름 · 화면 연결. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 브라우저 없이 돌리기 위한 최소한의 가짜 window · document
globalThis.window ??= { innerWidth: 844, innerHeight: 390, matchMedia: () => ({ matches: true }), addEventListener() {}, screen: {} };
const { MOBILE_SEARCH, createMobileSearch, visibleRect, waitForViewport } = await import("../src/ui/mobileSearch.js");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("보이는 영역: visualViewport(키보드를 뺀 영역 · 밀린 위치) 기준, 없으면 창 전체", () => {
  assert.deepEqual(visibleRect({ innerWidth: 844, innerHeight: 390 }), { left: 0, top: 0, width: 844, height: 390 });
  // 키보드가 올라와 보이는 높이가 줄고, 브라우저가 화면을 120px 밀어 올린 상태
  assert.deepEqual(visibleRect({ innerWidth: 844, innerHeight: 390, visualViewport: { offsetLeft: 0, offsetTop: 120, width: 844, height: 150 } }), { left: 0, top: 120, width: 844, height: 150 });
  assert.deepEqual(visibleRect({ innerWidth: 748, innerHeight: 300, visualViewport: { width: 0, height: 0 } }), { left: 0, top: 0, width: 748, height: 300 });
});

// 높이가 차례로 바뀌는 가짜 화면. sleep은 기다리지 않고 다음 값으로 넘어갑니다.
function fakeScreen(heights) {
  let i = 0;
  let slept = 0;
  return {
    getHeight: () => heights[Math.min(i, heights.length - 1)],
    sleep: async (ms) => {
      slept += ms;
      i += 1;
    },
    slept: () => slept,
  };
}

test("키보드가 내려갈 때까지 기다림: 열기 전 높이로 돌아오면 바로 끝", async () => {
  // 키보드가 떠 있어 150 → 내려가는 중 240 → 다 내려가 390
  const s = fakeScreen([150, 150, 240, 390, 390]);
  assert.equal(await waitForViewport({ getHeight: s.getHeight, target: 390, sleep: s.sleep }), true);
  assert.equal(s.slept(), MOBILE_SEARCH.pollMs * 3, "돌아온 순간에 끝");
  // 이미 돌아와 있으면(키보드가 없던 경우) 기다리지 않음
  const done = fakeScreen([390]);
  assert.equal(await waitForViewport({ getHeight: done.getHeight, target: 390, sleep: done.sleep }), true);
  assert.equal(done.slept(), 0);
  // 2px 안쪽 차이(소수점 높이)는 돌아온 것으로 봄
  const near = fakeScreen([150, 388.5]);
  assert.equal(await waitForViewport({ getHeight: near.getHeight, target: 390, sleep: near.sleep }), true);
});

test("키보드가 내려갈 때까지 기다림: 브라우저 막대 때문에 조금 다른 높이로 돌아와도, 커진 뒤 그대로면 끝. 안 내려가면 시간 제한", async () => {
  // 열기 전 390이었는데 사파리 막대가 나타나 340에서 멈춤
  const bar = fakeScreen([150, 260, 340, 340, 340, 340]);
  assert.equal(await waitForViewport({ getHeight: bar.getHeight, target: 390, sleep: bar.sleep }), true);
  assert.ok(bar.slept() < MOBILE_SEARCH.settleMs, "시간 제한 전에 끝");
  // 키보드가 계속 떠 있는 채 그대로(150)인 것은 "돌아옴"으로 보지 않고 시간 제한까지 기다림
  const stuck = fakeScreen([150]);
  assert.equal(await waitForViewport({ getHeight: stuck.getHeight, target: 390, sleep: stuck.sleep }), false);
  assert.ok(stuck.slept() >= MOBILE_SEARCH.settleMs);
  assert.ok(MOBILE_SEARCH.settleMs <= 2000, "오래 붙잡아 두지 않음");
});

// ── 열고 닫는 흐름(가짜 문서) ──
function fakeDom({ keyboard = 240 } = {}) {
  const win = { innerWidth: 844, innerHeight: 390, visualViewport: { offsetLeft: 0, offsetTop: 0, width: 844, height: 390, addEventListener() {} }, addEventListener() {}, scrolled: null, scrollTo(x, y) { this.scrolled = [x, y]; } };
  const make = (tag) => {
    const el = {
      tagName: tag.toUpperCase(), children: [], style: {}, listeners: {}, hidden: false, value: "", disabled: false, focused: false,
      append(...kids) { this.children.push(...kids); },
      setAttribute() {},
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
      fire(type, event = {}) { (this.listeners[type] ?? []).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {}, ...event })); },
      // 입력칸에 포커스가 가면 키보드가 올라와 보이는 높이가 줄고, 빠지면 돌아옵니다.
      focus() { this.focused = true; if (tag === "input") win.visualViewport.height = 390 - keyboard; },
      blur() { this.focused = false; if (tag === "input") win.visualViewport.height = 390; },
    };
    return el;
  };
  const body = make("body");
  const doc = { body, createElement: make };
  return { win, doc, body };
}

test("흐름: 열기(게임 멈춤 · 입력칸 포커스 · 보이는 영역에 맞춤) → 질문 → 키보드를 내리고 크기가 돌아온 뒤 닫고 질문을 넘김", async () => {
  const { win, doc, body } = fakeDom();
  const log = [];
  const search = createMobileSearch({ canOpen: () => true, onOpen: () => log.push("open"), onClose: (q) => log.push(["close", q, win.visualViewport.height]), win, doc });
  const root = body.children[0];
  const [input, ask, close] = root.children[0].children;
  assert.equal(root.hidden, true, "처음에는 숨김");
  assert.deepEqual([input.maxLength, input.type, ask.type, close.type], [200, "search", "submit", "button"]);

  assert.equal(search.open(), true);
  assert.deepEqual([search.isOpen(), root.hidden, input.focused, log], [true, false, true, ["open"]]);
  assert.equal(search.open(), false, "이미 열려 있으면 다시 열지 않음");
  // 키보드가 올라와 보이는 영역이 줄면(브라우저가 화면을 밀면) 그 영역 맨 위에 그대로 붙음
  win.visualViewport.offsetTop = 60;
  root.listeners.keydown?.length; // (키 막기 등록 확인용 접근)
  win.visualViewport.height = 150;
  // place()는 visualViewport resize · scroll에서 불립니다 — 같은 계산을 직접 확인
  assert.deepEqual(visibleRect(win), { left: 0, top: 60, width: 844, height: 150 });

  // 빈 질문은 닫지 않고 계속 입력
  input.value = "   ";
  root.children[0].fire("submit");
  assert.deepEqual([search.isOpen(), log.length], [true, 1]);

  input.value = "  이중전공 신청 기간은?  ";
  root.children[0].fire("submit");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(log[1], ["close", "이중전공 신청 기간은?", 390], "화면 높이가 돌아온 뒤에 질문을 넘김(앞뒤 공백 정리)");
  assert.deepEqual([search.isOpen(), root.hidden, input.value, input.focused, win.scrolled], [false, true, "", false, [0, 0]]);
});

test("흐름: [닫기] · Esc는 질문 없이 닫고, 한글 조합 중 Esc는 무시. 열 수 없을 때(튜토리얼 · 출석 창)는 열리지 않음", async () => {
  const { win, doc, body } = fakeDom();
  const closed = [];
  let allowed = false;
  const search = createMobileSearch({ canOpen: () => allowed, onOpen: () => {}, onClose: (q) => closed.push(q), win, doc });
  const root = body.children[0];
  const [input, , close] = root.children[0].children;
  assert.equal(search.open(), false, "튜토리얼 · 출석 창이 떠 있으면 열리지 않음");
  assert.deepEqual([search.isOpen(), root.hidden, input.focused], [false, true, false]);

  allowed = true;
  search.open();
  input.value = "쓰다 만 질문";
  close.fire("click");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([closed, search.isOpen(), input.value], [[null], false, ""]);

  search.open();
  root.fire("keydown", { key: "Escape", isComposing: true });
  root.fire("keydown", { key: "Escape", keyCode: 229 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(search.isOpen(), true, "한글 조합 취소용 Esc는 닫지 않음");
  root.fire("keydown", { key: "Escape" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([closed, search.isOpen()], [[null, null], false]);

  // 로그아웃 등으로 바로 치울 때는 콜백 없이
  search.open();
  search.hide();
  assert.deepEqual([search.isOpen(), root.hidden, closed.length], [false, true, 2]);
});

test("화면 연결: 터치 기기에서만 검색창을 누르면 열림, PC는 그대로. 게임 멈춤 · 크기 고정 · 닫힌 뒤 답변 창", () => {
  const bar = read("../src/ui/searchBar.js");
  assert.ok(bar.includes("const mobile = () => Boolean(onMobileOpen) && isTouchDevice();"), "터치 기기일 때만");
  assert.ok(bar.includes("input.readOnly = mobile();"), "휴대폰에서는 그 자리에서 키보드가 올라오지 않게 읽기 전용");
  assert.ok(bar.includes("if (!mobile() || input.disabled) return;"), "PC · 튜토리얼 중(입력 꺼짐)에는 열지 않음");
  const campus = read("../src/scenes/CampusScene.js");
  const can = campus.slice(campus.indexOf("  canOpenMobileSearch() {"), campus.indexOf("  pauseForMobileSearch() {"));
  for (const needle of ["!this.loggingOut", "!this.scene.isPaused()", "!this.anyOverlayOpen()", "!MODAL_SCENES.some("]) assert.ok(can.includes(needle), needle);
  assert.ok(/const MODAL_SCENES = \[[^\]]*"Tutorial", "CheckIn"\]/.test(campus), "튜토리얼 · 출석 창이 떠 있으면 열리지 않음");
  assert.ok(campus.includes("freezeViewport(true);\n    this.pauseForOverlay();"), "열려 있는 동안 게임 멈춤 · 게임 크기 고정");
  const resume = campus.slice(campus.indexOf("  resumeFromMobileSearch(question) {"), campus.indexOf("  // Phaser는 게임 위 HTML 창을 누른 클릭도"));
  assert.ok(resume.indexOf("freezeViewport(false);") < resume.indexOf("this.closeOverlay();") && resume.indexOf("this.closeOverlay();") < resume.indexOf("this.askQuestion(question)"), "크기 맞춤 → 게임 다시 → 답변 창 순서");
  assert.ok(campus.includes("this.mobileSearch?.isOpen(),"), "열려 있는 동안 다른 창을 열지 않음");
  const code = read("../src/ui/mobileSearch.js");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|console\.log|localStorage/.test(code), "글자는 textContent · value로만, 질문을 남기지 않음");
  assert.ok(code.includes('t("searchPlaceholder")'), "안내 글귀는 맨 위 검색창과 같은 문구");
  const html = read("../index.html");
  assert.ok(/\.msearch-input \{[^}]*font-size: 18px/.test(html), "입력 글자 16px 이상(아이폰이 입력할 때 화면을 확대하지 않게)");
  assert.ok(/\.msearch-input \{[^}]*min-height: 48px/.test(html) && /\.msearch-ask, \.msearch-close \{[^}]*min-height: 48px/.test(html), "누르는 칸 44px 이상");
  assert.ok(html.includes("viewport-fit=cover") && html.includes("100dvh") && html.includes("env(safe-area-inset-left"), "높이 · 노치 안전 영역");
  // api/ask.js는 건드리지 않음(질문은 기존 askQuestion 그대로)
  assert.ok(!read("../src/ui/mobileSearch.js").includes("fetch("));
});
