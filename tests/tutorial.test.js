// 첫 접속 튜토리얼(12/2 경험치 개편 3/3): 순서 데이터 · 글 · 쪽 나누기 · 진행 · 본 기록 · 건너뛰기 · 밝게 하는 자리. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TUTORIAL_KEY, TUTORIAL_STEPS, createTutorialFlow, markTutorialSeen, paginateLines, shouldShowTutorial, tutorialText, tutorialVars } from "../src/tutorial.js";
import { TUTORIAL_DIALOG, TUTORIAL_PAD, tutorialCardRect, tutorialDialogRect, tutorialDimRects, tutorialRawRect, tutorialTargetRect } from "../src/ui/tutorialLayout.js";
import { HUD_BUTTON, MARGIN, STATUS_PANEL, attendButtonRect, helpButtonRect, hudButtonRowRect, hudSideLayout, statusRect, guestLoginTouchRect } from "../src/ui/hudLayout.js";
import { SEARCH_BAR, searchBarBottom } from "../src/ui/searchBarLayout.js";
import { padLayout } from "../src/ui/firstScreen.js";
import { WORLD_H, WORLD_W } from "../src/data/campusV2.js";
import { setLang, t } from "../src/state.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const both = (fn) => {
  setLang("ko");
  const ko = fn();
  setLang("en");
  const en = fn();
  setLang("ko");
  return { ko, en };
};

test("순서: 9단계(이동 → 상태창 → 검색창 → 퀴즈 상자 → 팻말 · 부스 → 일일 퀘스트 → 미니맵 → 마감 공지 → 출석 · 끝인사), 돌림판 설명 없음", () => {
  assert.deepEqual(TUTORIAL_STEPS.map((s) => s.id), ["move", "status", "search", "quiz", "rally", "daily", "minimap", "deadline", "checkin"]);
  assert.deepEqual(TUTORIAL_STEPS.map((s) => s.target), ["move", "status", "search", "card", "card", "daily", "minimap", "deadline", "attend"]);
  assert.equal(new Set(TUTORIAL_STEPS.map((s) => s.id)).size, TUTORIAL_STEPS.length);
  assert.equal(TUTORIAL_STEPS.at(-1).closing, "tutBye", "마지막 단계에 끝인사");
  const all = JSON.stringify(TUTORIAL_STEPS) + read("../src/tutorial.js").replace(/\/\/.*$/gm, "");
  assert.ok(!/roulette|dart/i.test(all), "다트 · 돌림판은 12/2 PM 결정으로 뺌");
});

test("글: 한국어 · 영어 둘 다 있고, 2~3문장 + 끝의 괄호(경험치 기준)", () => {
  for (const step of TUTORIAL_STEPS) {
    for (const touch of [false, true]) {
      const text = both(() => tutorialText(step, { guest: false, touch }, t));
      for (const lang of ["ko", "en"]) {
        const body = text[lang].split("\n")[0];
        assert.ok(body.length > 20, `${step.id} ${lang}`);
        assert.ok(!/\{\w+\}/.test(text[lang]), `${step.id} ${lang}: 채워지지 않은 {값}이 없음 — ${text[lang]}`);
        const sentences = body.replace(/\([^)]*\)\s*$/, "").split(/[.!?]\s+|[.!?]$/).filter((s) => s.trim());
        assert.ok(sentences.length >= 2 && sentences.length <= 4, `${step.id} ${lang}: 문장 ${sentences.length}개 — ${body}`);
        if (step.exp) assert.match(body, /\([^)]+\)$/, `${step.id} ${lang}: 끝에 괄호`);
      }
      assert.notEqual(text.ko, text.en, step.id);
    }
  }
  // 휴대폰용 문구: 조이스틱(12/4, 예전 방향 버튼), 단축키 없음
  setLang("ko");
  assert.match(tutorialText(TUTORIAL_STEPS[0], { touch: false }, t), /방향키/);
  assert.match(tutorialText(TUTORIAL_STEPS[0], { touch: true }, t), /조이스틱/);
  assert.doesNotMatch(tutorialText(TUTORIAL_STEPS[6], { touch: true }, t), /M 키/);
  assert.doesNotMatch(tutorialText(TUTORIAL_STEPS[7], { touch: true }, t), /N 키/);
});

test("괄호 숫자는 progressRules.js 상수에서: 20씩 · +20 하루 3번 · 10/20/30 하루 5개 120 · +20 · 4곳 +80 · +10 최대 +30", () => {
  assert.deepEqual(tutorialVars(), { levelStep: 20, searchExp: 20, searchCount: 3, quizBase: 10, quizSecond: 20, quizMax: 30, quizCount: 5, quizCap: 120, stampExp: 20, stops: 4, rallyExp: 80, checkInExp: 10, checkInMax: 30 });
  setLang("ko");
  const text = Object.fromEntries(TUTORIAL_STEPS.map((s) => [s.id, tutorialText(s, {}, t)]));
  assert.ok(text.status.endsWith("(레벨마다 필요한 경험치가 20씩 늘어요)"));
  assert.ok(text.search.endsWith("(답을 받으면 +20, 하루 3번)"));
  assert.ok(text.quiz.endsWith("(정답 10, 연속이면 20 · 30, 하루 5개 · 120까지)"));
  assert.ok(text.rally.endsWith("(스탬프마다 +20, 틀리면 팻말을 다시 봐야 재도전)"));
  assert.ok(text.daily.endsWith("(4곳 완주 +80)"));
  assert.ok(text.checkin.includes("(매일 +10, 연속이면 최대 +30)"));
  assert.ok(text.checkin.split("\n")[1].includes("[도움말]"), "끝인사는 다시 보는 방법을 알려 줌");
  assert.ok(text.checkin.includes("[출석]"), "출석 설명은 [출석] 버튼을 알려 줌");
  // 문구에는 숫자를 직접 적지 않음(상수가 바뀌면 같이 바뀜)
  const strings = read("../src/state.js").split("\n").filter((line) => /^\s*tut\w+Exp:/.test(line) && !line.includes("tutGuestExp"));
  assert.equal(strings.length, 6);
  for (const line of strings) assert.ok(!/\d/.test(line.replace(/tut\w+:/, "")), `숫자를 직접 적지 않음: ${line.trim().slice(0, 40)}`);
});

test("게스트: 같은 순서로 보여 주되 경험치 괄호는 '로그인하면 받아요', 상태창 설명은 로그인 안내", () => {
  setLang("ko");
  for (const step of TUTORIAL_STEPS) {
    const guest = tutorialText(step, { guest: true }, t);
    const student = tutorialText(step, { guest: false }, t);
    if (step.exp) {
      assert.ok(guest.includes("(경험치는 로그인하면 받아요)"), step.id);
      assert.ok(!/\+\d|\d+씩/.test(guest.split("\n")[0]), `${step.id}: 게스트 글에는 경험치 숫자가 없음`);
      assert.notEqual(guest, student);
    } else {
      assert.equal(guest, student, `${step.id}: 경험치와 상관없는 설명은 같음`);
    }
  }
  assert.match(tutorialText(TUTORIAL_STEPS[1], { guest: true }, t), /\[로그인하기\]/);
  setLang("en");
  assert.ok(tutorialText(TUTORIAL_STEPS[2], { guest: true }, t).endsWith("(Log in to earn EXP)"));
  setLang("ko");
});

test("쪽 나누기: 대화창에 들어가는 줄 수(3)씩 묶고, 한 쪽에 다 들어가면 1쪽", () => {
  assert.deepEqual(paginateLines(["가", "나"], 3), ["가\n나"]);
  assert.deepEqual(paginateLines(["가", "나", "다"], 3), ["가\n나\n다"]);
  assert.deepEqual(paginateLines(["가", "나", "다", "라"], 3), ["가\n나\n다", "라"]);
  assert.deepEqual(paginateLines(["1", "2", "3", "4", "5", "6", "7"], 3), ["1\n2\n3", "4\n5\n6", "7"]);
  assert.deepEqual(paginateLines(["가", "나", "다", "", "라"], 3), ["가\n나\n다", "라"], "빈 줄로 시작하는 쪽은 만들지 않음");
  assert.deepEqual(paginateLines([], 3), [""]);
  assert.deepEqual(paginateLines(["가", "나"], 0), ["가", "나"], "줄 수가 잘못돼도 한 줄씩");
  // 모든 글이 빠짐없이 들어감
  const lines = Array.from({ length: 11 }, (_, i) => `줄 ${i + 1}`);
  assert.equal(paginateLines(lines, 3).join("\n"), lines.join("\n"));
});

test("넘기기: 글이 나오는 중에 누르면 한 번에 다 보여 주고, 한 번 더 누르면 다음 쪽 → 다음 설명 → 끝", () => {
  const pages = [1, 2, 1]; // 둘째 설명만 두 쪽
  const flow = createTutorialFlow(pages.length, (i) => pages[i]);
  assert.deepEqual(flow.state, { step: 0, page: 0, typing: true, done: false, closed: false });
  assert.equal(flow.press(), "reveal", "나오는 중 → 다 보여 줌");
  assert.equal(flow.hasNextPage(), false);
  assert.equal(flow.press(), "step");
  assert.deepEqual([flow.state.step, flow.state.page, flow.state.typing], [1, 0, true]);
  flow.revealed(); // 글이 끝까지 나옴(▼ 깜빡임)
  assert.equal(flow.hasNextPage(), true, "[→ (다음)] 버튼이 보임");
  assert.equal(flow.press(), "page");
  assert.deepEqual([flow.state.step, flow.state.page, flow.state.typing], [1, 1, true]);
  assert.equal(flow.press(), "reveal");
  assert.equal(flow.hasNextPage(), false);
  assert.equal(flow.press(), "step");
  assert.equal(flow.press(), "reveal");
  assert.equal(flow.press(), "done");
  assert.equal(flow.state.done, true);
  assert.equal(flow.press(), "done", "끝난 뒤에는 더 넘어가지 않음");
});

test("건너뛰기: 어느 단계에서든 바로 끝", () => {
  const flow = createTutorialFlow(9, () => 1);
  flow.press();
  flow.press();
  assert.equal(flow.state.step, 1);
  assert.equal(flow.skip(), "done");
  assert.deepEqual([flow.state.done, flow.press()], [true, "done"]);
});

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test("본 기록(localStorage): 처음 한 번만. 게스트로 본 사람은 처음 로그인하면 한 번 더, 로그인해서 봤으면 다시 안 보임", () => {
  const storage = fakeStorage();
  assert.equal(shouldShowTutorial("guest", storage), true, "첫 접속 게스트");
  assert.equal(shouldShowTutorial("student", storage), true, "첫 로그인");
  markTutorialSeen("guest", storage);
  assert.equal(storage.getItem(TUTORIAL_KEY), "guest");
  assert.equal(shouldShowTutorial("guest", storage), false);
  assert.equal(shouldShowTutorial("student", storage), true, "게스트로만 본 사람이 처음 로그인하면 경험치 글귀가 달라 한 번 더");
  markTutorialSeen("student", storage);
  assert.equal(storage.getItem(TUTORIAL_KEY), "student");
  assert.deepEqual([shouldShowTutorial("student", storage), shouldShowTutorial("guest", storage)], [false, false]);
  markTutorialSeen("guest", storage); // [?]로 게스트일 때 다시 봄
  assert.equal(storage.getItem(TUTORIAL_KEY), "student", "로그인해서 본 기록은 덮어쓰지 않음");
  // 저장소가 없거나 고장 나도 오류 없이 동작(매번 보일 수는 있음)
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.doesNotThrow(() => markTutorialSeen("student", broken));
  assert.equal(shouldShowTutorial("guest", broken), true);
  assert.equal(shouldShowTutorial("guest", null), true);
  // 서버 변경 없음: 튜토리얼 코드는 진행 저장 통로를 부르지 않음
  for (const file of ["../src/tutorial.js", "../src/scenes/TutorialScene.js", "../src/ui/tutorialLayout.js"]) assert.ok(!/progressApi|fetch\(/.test(read(file)), file);
});

// ── 밝게 하는 자리 ──
const SCREENS = [
  { name: "PC 960×540", W: 960, H: 540, touch: false, displayScale: 1 },
  { name: "휴대폰 가로 844×390(12/3 게임 ×0.9)", W: 1052, H: 486, touch: true, displayScale: 844 / 1052 },
  { name: "휴대폰 가로 740×342(12/3 게임 ×0.9)", W: 1051, H: 486, touch: true, displayScale: 740 / 1051 },
];
const contexts = () =>
  SCREENS.flatMap((sc) =>
    [true, false].flatMap((guest) =>
      [false, true].map((collapsed) => {
        const side = hudSideLayout({ ...sc, guest, collapsed, mapAspect: WORLD_H / WORLD_W, tabWidth: 110 });
        const pad = sc.touch ? padLayout(sc).pad : null;
        return { ...sc, guest, collapsed, side, pad, player: null, label: `${sc.name} ${guest ? "게스트" : "재학생"} ${collapsed ? "접힘" : "펼침"}` };
      }),
    ),
  );
const inside = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("밝게 하는 자리가 실제 HUD 자리와 맞음: PC · 휴대폰 가로, 게스트 · 재학생, 일일 퀘스트 창을 접었을 때도", () => {
  for (const ctx of contexts()) {
    const raw = (target) => tutorialRawRect(target, ctx);
    assert.deepEqual(raw("status"), { x: MARGIN, y: MARGIN, w: STATUS_PANEL.w + 4, h: 58 + 4 }, ctx.label);
    assert.ok(inside(raw("status"), statusRect(ctx.guest)), `${ctx.label}: 상태창`);
    assert.deepEqual(raw("search"), { x: SEARCH_BAR.left, y: SEARCH_BAR.top, w: ctx.W - SEARCH_BAR.left - SEARCH_BAR.rightGap, h: searchBarBottom(ctx) - SEARCH_BAR.top }, `${ctx.label}: 검색창`);
    assert.deepEqual(raw("minimap"), { x: ctx.side.minimap.x, y: ctx.side.minimap.y, w: ctx.side.minimap.panelW + 4, h: ctx.side.minimap.panelH + 4 }, `${ctx.label}: 미니맵`);
    // 일일 퀘스트 창: 접으면 제목 탭만 밝게(작아짐), 펼치면 창 전체
    assert.deepEqual(raw("daily"), { x: ctx.side.daily.x, y: ctx.side.daily.y, w: ctx.side.daily.w + 4, h: ctx.side.daily.h + 4 }, `${ctx.label}: 일일 퀘스트`);
    assert.equal(raw("daily").h < 40, ctx.collapsed, `${ctx.label}: 접힘 상태가 반영됨`);
    // 마감 임박 공지 버튼: 버튼 줄(오른쪽 아래) 안의 64px 버튼을 다 덮음
    const row = hudButtonRowRect(ctx);
    const button = { x: ctx.W - HUD_BUTTON.inset - HUD_BUTTON.size, y: ctx.H - (ctx.touch ? HUD_BUTTON.inset : HUD_BUTTON.insetWithKey) - HUD_BUTTON.size, w: HUD_BUTTON.size, h: HUD_BUTTON.size };
    assert.ok(inside(button, raw("deadline")) && raw("deadline").y >= row.y, `${ctx.label}: 마감 공지 버튼`);
    assert.deepEqual(raw("help"), helpButtonRect(ctx), `${ctx.label}: [도움말] 버튼`);
    assert.deepEqual(raw("attend"), attendButtonRect(ctx), `${ctx.label}: [출석] 버튼(출석 설명에서 밝게 하는 자리)`);
    if (ctx.touch) assert.deepEqual(raw("move"), ctx.pad, `${ctx.label}: 휴대폰은 방향 버튼`);
    else assert.ok(overlap(raw("move"), { x: ctx.W / 2 - 1, y: ctx.H / 2 - 1, w: 2, h: 2 }), `${ctx.label}: PC는 캐릭터(화면 가운데)`);
    assert.deepEqual(raw("card"), tutorialCardRect(ctx));
    assert.equal(tutorialTargetRect("nope", ctx), null);

    for (const step of TUTORIAL_STEPS) {
      const hole = tutorialTargetRect(step.target, ctx);
      const r = raw(step.target);
      assert.ok(hole.x >= 0 && hole.y >= 0 && hole.x + hole.w <= ctx.W && hole.y + hole.h <= ctx.H, `${ctx.label} ${step.id}: 화면 안`);
      assert.ok(hole.x <= r.x && hole.y <= r.y && hole.x + hole.w >= Math.min(ctx.W, r.x + r.w) && hole.y + hole.h >= Math.min(ctx.H, r.y + r.h), `${ctx.label} ${step.id}: 실제 자리를 다 덮음`);
      assert.ok(hole.w <= r.w + TUTORIAL_PAD * 2 + 0.01 && hole.h <= r.h + TUTORIAL_PAD * 2 + 0.01, `${ctx.label} ${step.id}: 여유는 ${TUTORIAL_PAD}px까지만`);
      // 대화창(이름표 포함)이 밝은 자리를 가리지 않음
      const box = tutorialDialogRect(ctx, hole);
      const withTab = { x: box.x, y: box.y - TUTORIAL_DIALOG.tabH, w: box.w, h: box.h + TUTORIAL_DIALOG.tabH };
      assert.ok(!overlap(withTab, hole), `${ctx.label} ${step.id}: 대화창이 밝은 자리를 가리지 않음`);
      assert.ok(withTab.y >= 0 && box.y + box.h <= ctx.H, `${ctx.label} ${step.id}: 대화창이 화면 안`);
      // 어둡게 덮는 조각은 밝은 자리와 겹치지 않고, 나머지 화면을 빈틈없이 덮음
      const dims = tutorialDimRects(ctx, hole);
      assert.ok(dims.every((d) => !overlap(d, hole)), `${ctx.label} ${step.id}`);
      assert.equal(Math.round(dims.reduce((sum, d) => sum + d.w * d.h, 0) + hole.w * hole.h), ctx.W * ctx.H, `${ctx.label} ${step.id}: 빈틈 없음`);
    }
  }
  assert.deepEqual(tutorialDimRects({ W: 960, H: 540 }, null), [{ x: 0, y: 0, w: 960, h: 540 }]);
});

test("대화창 자리: 기본은 아래, 아래쪽 버튼(마감 공지 · 휴대폰 방향 버튼)을 설명할 때만 위로", () => {
  for (const ctx of contexts()) {
    const top = Object.fromEntries(TUTORIAL_STEPS.map((s) => [s.id, tutorialDialogRect(ctx, tutorialTargetRect(s.target, ctx)).top]));
    assert.equal(top.deadline, true, `${ctx.label}: 마감 공지`);
    assert.equal(top.move, ctx.touch, `${ctx.label}: 이동`);
    for (const id of ["status", "search", "quiz", "rally", "minimap", "checkin"]) assert.equal(top[id], false, `${ctx.label}: ${id}`);
  }
  assert.equal(tutorialDialogRect({ W: 960, H: 540 }, null).top, false);
});

test("다시 열기(12/2 버그): 끝까지 본 뒤 [도움말]로 다시 열어도 넘기기 · 건너뛰기가 됨 — 닫힘 표시는 열 때마다 새로", () => {
  // Phaser는 장면을 stop → launch해도 같은 장면 객체를 쓰고 create()만 다시 부릅니다. 장면 객체를 흉내 내 같은 일을 해 봅니다.
  const scene = { closes: 0 };
  const create = () => (scene.flow = createTutorialFlow(TUTORIAL_STEPS.length, () => 1)); // TutorialScene.create()가 하는 일
  const press = () => {
    const result = scene.flow.press();
    if (result === "done") finish();
    return result;
  };
  const finish = () => {
    if (!scene.flow.close()) return false; // TutorialScene.finish()
    scene.closes += 1;
    return true;
  };

  // 열기 → 9단계를 끝까지
  create();
  for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
    assert.equal(press(), "reveal", `${i + 1}단계 글 다 보여 주기`);
    assert.equal(press(), i + 1 < TUTORIAL_STEPS.length ? "step" : "done", `${i + 1}단계 넘기기`);
  }
  assert.deepEqual([scene.closes, scene.flow.state.closed], [1, true]);
  assert.equal(press(), "closed", "닫은 뒤에 늦게 온 탭은 무시");
  assert.equal(finish(), false, "닫은 뒤의 [건너뛰기]도 한 번 더 닫지 않음");
  assert.equal(scene.closes, 1);

  // 다시 열기 → 넘어감
  create();
  assert.deepEqual(scene.flow.state, { step: 0, page: 0, typing: true, done: false, closed: false }, "다시 열면 처음 상태");
  assert.equal(press(), "reveal");
  assert.equal(press(), "step");
  assert.equal(scene.flow.state.step, 1, "다시 연 뒤에도 탭 · 스페이스로 넘어감");
  // 다시 연 튜토리얼에서 [건너뛰기]
  assert.equal(finish(), true, "다시 연 뒤에도 [건너뛰기]가 됨");
  assert.equal(scene.closes, 2);

  // 세 번째(게스트로 본 뒤 로그인해서 자동으로 다시 뜨는 경우도 같은 길)
  create();
  assert.equal(press(), "reveal");
  assert.equal(finish(), true);

  // 장면 코드: 닫힘 표시를 장면 객체에 두지 않고, create()가 진행 상태를 새로 만듦
  for (const file of ["../src/scenes/TutorialScene.js", "../src/scenes/CheckInScene.js"]) {
    const code = read(file);
    const body = code.slice(code.indexOf("  create({ onClose } = {}) {"));
    assert.ok(code.includes("  create({ onClose } = {}) {"), file);
    if (file.includes("Tutorial")) {
      assert.ok(!/this\.closed\b/.test(code), "TutorialScene: 닫힘 표시를 장면에 두지 않음");
      assert.ok(body.includes("this.flow = createTutorialFlow(") && code.includes("if (!this.flow.close()) return;"));
    } else {
      assert.ok(body.indexOf("this.closing = false;") > 0 && body.indexOf("this.closing = false;") < body.indexOf("this.add.zone("), "CheckInScene: create() 앞부분에서 닫힘 표시를 되돌림");
    }
  }
  assert.ok(!read("../src/main.js").includes("touchDebug"), "?debug=touch 진단 기록은 지움");
});

test("화면 연결: 처음 들어오면 자동, [도움말]로 다시 보기, 건너뛰기 · 넘기기 · 입력 막기", () => {
  const campus = read("../src/scenes/CampusScene.js");
  assert.ok(campus.includes("const firstVisit = shouldShowTutorial(session.mode);") && campus.includes("if (!firstVisit || !this.openTutorial()) this.showPendingCheckIn();"), "처음 캠퍼스에 들어오면 자동으로");
  const open = campus.slice(campus.indexOf("  openHudModal(key, afterClose) {"), campus.indexOf("  // Phaser는 게임 위 HTML 창을 누른 클릭도"));
  for (const needle of ["this.stopPlayer();", "this.input.keyboard.enabled = false;", "this.setHudInput(false);", 'this.searchBar.setTutorial("dim");', "this.scene.pause();", "this.scene.launch(key, {"]) {
    assert.ok(open.includes(needle), `튜토리얼 동안 막기: ${needle}`);
  }
  assert.ok(open.includes("this.anyOverlayOpen()"), "다른 창이 열려 있으면 열지 않음");
  const bar = read("../src/ui/searchBar.js");
  assert.ok(bar.includes("input.disabled = on;") && bar.includes("if (on) release();"), "검색창 입력을 끄고 포커스를 뺌(스페이스가 들어가지 않게)");
  const hud = read("../src/scenes/HudScene.js");
  assert.ok(hud.includes("campus().openTutorial()") && hud.includes('t("helpButton")'), "[도움말] 버튼");
  const scene = read("../src/scenes/TutorialScene.js");
  assert.ok(scene.includes('"keydown-SPACE"') && scene.includes('.on("pointerdown", () => this.press())'), "스페이스 · 화면 탭으로 넘기기");
  assert.ok(scene.includes('t("tutSkip")') && scene.includes('t("tutNext")') && scene.includes('"▼"'), "건너뛰기 · [→ (다음)] · ▼");
  assert.ok(scene.includes("markTutorialSeen(session.mode);"), "끝내거나 건너뛰면 본 기록 저장");
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(scene));
  assert.ok(read("../src/main.js").includes("BoothScene, TutorialScene, CheckInScene],"), "가장 위에 그려지도록 장면 목록 맨 끝");
});
