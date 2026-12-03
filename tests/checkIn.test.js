// 출석 창(12/2): 연속 일수 규칙(shared/progressRules.js) · 서버 응답(progress.daily.checkIn) · 7일 칸(src/checkIn.js) · 버튼 자리 · 화면 연결. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHECKIN_CYCLE_DAYS, CHECKIN_EXP, CHECKIN_STREAK_STEP, checkInOutcome, checkInStatus, checkInWeek, kstDateMinus } from "../shared/progressRules.js";
import { CHECKIN_DAYS, checkInCalendar } from "../src/checkIn.js";
import { createMockServer } from "../src/data/progressMock.js";
import { applyProgress, resetSession, session, setLang, t } from "../src/state.js";
import { resetProgressRateLimit } from "../api/_lib/progressServer.js";
import { createProgressHandler } from "../api/progress.js";
import { createCheckInHandler } from "../api/check-in.js";
import { MARGIN, PANEL_SHADOW, SIDE_BUTTON, attendButtonRect, helpButtonRect, guestLoginTouchRect, sideButtonSize, sideButtonsRect, statusRect, STATUS_STUDENT } from "../src/ui/hudLayout.js";
import { SEARCH_BAR } from "../src/ui/searchBarLayout.js";
import { campusView, cameraOffsetX, firstCamera, padLayout, signThings, toScreen } from "../src/ui/firstScreen.js";
import { createFakeSupabase, createMockRes } from "./helpers/fakeProgressDb.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const TODAY = "2026-12-03";
const rows = (...daysAgo) => daysAgo.map((n) => ({ date: kstDateMinus(TODAY, n), exp: 10 }));

test("연속 일수(checkInStatus): DB 함수와 같은 규칙 — 어제부터 이어진 날 수로 오늘이 며칠째인지", () => {
  assert.deepEqual(checkInStatus([], TODAY), { done: false, day: 1, exp: 0 }, "기록 없음: 지금 출석하면 1일째");
  assert.deepEqual(checkInStatus([{ date: TODAY, exp: 10 }], TODAY), { done: true, day: 1, exp: 10 });
  assert.deepEqual(checkInStatus(rows(1, 2), TODAY), { done: false, day: 3, exp: 0 }, "어제 · 그제 출석: 오늘 출석하면 3일째");
  assert.deepEqual(checkInStatus([...rows(1, 2), { date: TODAY, exp: 20 }], TODAY), { done: true, day: 3, exp: 20 });
  assert.deepEqual(checkInStatus(rows(2, 3), TODAY), { done: false, day: 1, exp: 0 }, "어제를 거르면 1일째부터");
  // 7일째 다음 날은 1일째로
  assert.equal(checkInStatus(rows(1, 2, 3, 4, 5, 6), TODAY).day, 7);
  assert.equal(checkInStatus(rows(1, 2, 3, 4, 5, 6, 7), TODAY).day, 1);
  assert.equal(checkInStatus(rows(...Array.from({ length: 40 }, (_, i) => i + 1)), TODAY).day, checkInOutcome(40).day, "긴 연속도 같은 주기");
  // 12/2 이전의 옛 출석 줄(경험치 0)도 연속에 세고, 오늘 받은 값은 기록 그대로
  assert.deepEqual(checkInStatus([{ date: kstDateMinus(TODAY, 1), exp: 0 }, { date: TODAY, exp: 15 }], TODAY), { done: true, day: 2, exp: 15 });
  assert.deepEqual(checkInStatus(null, TODAY), { done: false, day: 1, exp: 0 });
});

test("7일 표(checkInWeek): 오늘이 k일째면 k, k+1 … 7일째(+30) 다음은 1일째. 숫자는 상수에서", () => {
  assert.deepEqual([CHECKIN_EXP, CHECKIN_STREAK_STEP, CHECKIN_CYCLE_DAYS, CHECKIN_DAYS], [10, 5, 7, 7]);
  const from1 = checkInWeek(1);
  assert.deepEqual(from1.map((d) => d.day), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(from1.map((d) => d.bonus), [0, 5, 10, 15, 20, 25, 30]);
  assert.deepEqual(from1.map((d) => d.exp), [10, 15, 20, 25, 30, 35, 40]);
  const from5 = checkInWeek(5);
  assert.deepEqual(from5.map((d) => d.day), [5, 6, 7, 1, 2, 3, 4], "7일째 다음 날은 1일째로");
  assert.deepEqual(from5.map((d) => d.exp), [30, 35, 40, 10, 15, 20, 25]);
  assert.deepEqual(checkInWeek(7).map((d) => d.day), [7, 1, 2, 3, 4, 5, 6]);
  for (const d of [...from1, ...from5]) assert.deepEqual(d, checkInOutcome(d.day - 1), "칸의 값은 checkInOutcome 그대로");
  assert.deepEqual(checkInWeek(0).map((d) => d.day), from1.map((d) => d.day), "잘못된 값은 1일째부터");
});

test("출석 창 칸(checkInCalendar): 오늘부터 7일의 날짜 · 요일, 오늘 칸은 출석 완료와 실제로 받은 값", () => {
  // 2026-12-03은 목요일. 오늘이 연속 3일째(+20 받음)
  const c = checkInCalendar(TODAY, { done: true, day: 3, exp: 20 });
  assert.deepEqual([c.guest, c.day, c.done, c.cells.length], [false, 3, true, 7]);
  assert.deepEqual(c.cells.map((x) => `${x.month}/${x.dayOfMonth}`), ["12/3", "12/4", "12/5", "12/6", "12/7", "12/8", "12/9"]);
  assert.deepEqual(c.cells.map((x) => x.weekday), [4, 5, 6, 0, 1, 2, 3], "목 금 토 일 월 화 수");
  assert.deepEqual(c.cells.map((x) => x.day), [3, 4, 5, 6, 7, 1, 2]);
  assert.deepEqual(c.cells.map((x) => x.exp), [20, 25, 30, 35, 40, 10, 15]);
  assert.deepEqual(c.cells.map((x) => [x.today, x.done]), [[true, true], ...Array(6).fill([false, false])]);
  assert.ok(c.cells.every((x) => x.base === CHECKIN_EXP && x.exp === x.base + x.bonus));
  // 달 · 해가 넘어가는 날짜
  assert.deepEqual(checkInCalendar("2026-12-29", { done: false, day: 1, exp: 0 }).cells.map((x) => `${x.month}/${x.dayOfMonth}`), ["12/29", "12/30", "12/31", "1/1", "1/2", "1/3", "1/4"]);
  // 오늘 실제로 받은 값이 계산값과 달라도(규칙을 바꾼 날의 옛 출석 줄 등) 받은 값을 그대로
  assert.equal(checkInCalendar(TODAY, { done: true, day: 2, exp: 0 }).cells[0].exp, 0);
  // 아직 출석 전(저장 실패 등): 완료 표시 없이 받을 값
  const pending = checkInCalendar(TODAY, { done: false, day: 4, exp: 0 });
  assert.deepEqual([pending.done, pending.cells[0].done, pending.cells[0].exp], [false, false, 25]);
});

test("게스트: 같은 표를 1일째부터 보여 주되 출석 완료(✓) 없음", () => {
  const c = checkInCalendar(TODAY, { done: true, day: 5, exp: 30 }, { guest: true });
  assert.deepEqual([c.guest, c.day, c.done], [true, 1, false]);
  assert.deepEqual(c.cells.map((x) => x.day), [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(c.cells.every((x) => !x.done));
  assert.deepEqual(checkInCalendar(TODAY, undefined, { guest: true }).cells.map((x) => x.exp), [10, 15, 20, 25, 30, 35, 40]);
});

test("서버 응답(progress.daily.checkIn): 출석 전 · 후, 연속 일째, 옛 출석 줄 — check-in 응답의 streak와 같은 값", async () => {
  resetProgressRateLimit();
  let current = new Date("2026-12-03T03:00:00Z");
  const now = () => current;
  const supabase = createFakeSupabase({ users: { tok: { id: "u1", email: "s@hufs.ac.kr" } }, now });
  const headers = { authorization: "Bearer tok" };
  const get = async () => {
    const res = createMockRes();
    await createProgressHandler({ supabase, now })({ method: "GET", headers }, res);
    return res.body.progress.daily.checkIn;
  };
  const post = async () => {
    const res = createMockRes();
    await createCheckInHandler({ supabase, now })({ method: "POST", headers }, res);
    return res.body;
  };
  assert.deepEqual(await get(), { done: false, day: 1, exp: 0 });
  // 12/2 이전 코드가 남긴 어제 · 그제 출석 줄(포인트 5, 경험치 0)
  for (const date of ["2026-12-01", "2026-12-02"]) supabase.rewardLog.push({ user_id: "u1", source: "check-in", ref_id: date, exp: 0, points: 5, day: date });
  assert.deepEqual(await get(), { done: false, day: 3, exp: 0 }, "출석 전: 지금 출석하면 3일째");
  const first = await post();
  assert.deepEqual([first.result, first.streak, first.gained.exp], ["ok", { day: 3, base: 10, bonus: 10 }, 20]);
  assert.deepEqual(first.progress.daily.checkIn, { done: true, day: 3, exp: 20 }, "출석 응답의 progress에도 바로 반영");
  assert.deepEqual(await get(), { done: true, day: first.streak.day, exp: first.gained.exp });
  // 다음 날: 아직 출석 전이면 4일째(받을 값), 하루 거르면 1일째
  current = new Date("2026-12-04T03:00:00Z");
  assert.deepEqual(await get(), { done: false, day: 4, exp: 0 });
  current = new Date("2026-12-06T03:00:00Z");
  assert.deepEqual(await get(), { done: false, day: 1, exp: 0 });
  // 다른 계정의 출석은 섞이지 않음
  supabase.rewardLog.push({ user_id: "u2", source: "check-in", ref_id: "2026-12-05", exp: 10, points: 0, day: "2026-12-05" });
  assert.deepEqual(await get(), { done: false, day: 1, exp: 0 });
  assert.ok(!supabase.rpcCalls.some((c) => !["daily_check_in_v2"].includes(c.fn)), "새 DB 함수 · 새 SQL 없음(기존 출석 함수만 부름)");
});

test("가짜 모드: 출석 → progress.daily.checkIn, ?mock=checkin6은 오늘 7일째(+40)", () => {
  let time = new Date("2026-12-03T03:00:00Z").getTime();
  const server = createMockServer({ now: () => new Date(time) });
  assert.deepEqual(server.getProgress().progress.daily.checkIn, { done: false, day: 1, exp: 0 });
  assert.deepEqual(server.checkIn().progress.daily.checkIn, { done: true, day: 1, exp: 10 });
  time += 86_400_000;
  assert.deepEqual(server.getProgress().progress.daily.checkIn, { done: false, day: 2, exp: 0 });
  assert.deepEqual(server.checkIn().progress.daily.checkIn, { done: true, day: 2, exp: 15 });

  const six = createMockServer({ now: () => new Date("2026-12-03T03:00:00Z"), seed: "checkin6" });
  assert.deepEqual(six.getProgress().progress.daily.checkIn, { done: false, day: 7, exp: 0 });
  assert.deepEqual(six.checkIn().progress.daily.checkIn, { done: true, day: 7, exp: 40 });
  // 화면 상태에 그대로 들어감
  resetSession();
  session.mode = "student";
  applyProgress(six.getProgress().progress);
  assert.deepEqual(session.daily.checkIn, { done: true, day: 7, exp: 40 });
  assert.deepEqual(checkInCalendar(session.daily.date, session.daily.checkIn).cells.map((x) => x.day), [7, 1, 2, 3, 4, 5, 6]);
  resetSession();
  assert.deepEqual([session.daily.checkIn, session.pendingCheckIn], [{ done: false, day: 1, exp: 0 }, false]);
});

test("문구(한/영)와 숫자: 칸 글자는 상수 값을 넣어 만듦(문구에 숫자를 직접 적지 않음)", () => {
  const both = (key, vars) => {
    setLang("ko");
    const ko = t(key, vars);
    setLang("en");
    const en = t(key, vars);
    setLang("ko");
    return [ko, en];
  };
  assert.deepEqual(both("helpButton"), ["도움말", "Help"]);
  assert.deepEqual(both("attendButton"), ["출석", "Daily"]);
  assert.deepEqual(both("checkInStreak", { day: 3 }), ["연속 3일째", "Day 3 streak"]);
  assert.deepEqual(both("checkInBase", { base: 10 }), ["기본 +10", "Base +10"]);
  assert.deepEqual(both("checkInBonus", { bonus: 30 }), ["연속 +30", "Streak +30"]);
  assert.deepEqual(both("checkInDone"), ["출석 완료 ✓", "Checked in ✓"]);
  assert.deepEqual(both("checkInNote"), ["하루라도 빠지면 1일째부터 다시", "Miss a day and it starts again from day 1"]);
  assert.deepEqual(both("checkInGuest"), ["로그인하면 받아요", "Log in to earn these"]);
  for (const list of both("checkInWeekdays")) assert.equal(list.split(",").length, 7);
  const strings = read("../src/state.js").split("\n").filter((line) => /^\s*checkIn(Streak|Day|Base|Bonus):/.test(line));
  assert.equal(strings.length, 4);
  for (const line of strings) assert.ok(!/\d/.test(line.replace(/checkIn\w+:/, "")), line.trim().slice(0, 40));
  const scene = read("../src/scenes/CheckInScene.js");
  assert.ok(!/["'`][^"'`\n]*\+\d/.test(scene.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "출석 창 코드의 글자에 보상 숫자(+10 등)를 직접 적지 않음");
  assert.ok(scene.includes("checkInCalendar(session.daily.date, session.daily.checkIn, { guest })"), "칸의 값은 src/checkIn.js(규칙 상수)에서");
});

// ── 버튼 자리 ──
const SCREENS = [
  { name: "PC 960×540", W: 960, H: 540, touch: false, displayScale: 1 },
  { name: "휴대폰 가로 844×390(12/3 게임 ×0.9)", W: 1052, H: 486, touch: true, displayScale: 844 / 1052 },
  { name: "휴대폰 가로 740×342(12/3 게임 ×0.9)", W: 1051, H: 486, touch: true, displayScale: 740 / 1051 },
  { name: "휴대폰 가로 667×375(12/3 게임 ×0.9)", W: 864, H: 486, touch: true, displayScale: 667 / 864 },
];
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const textWidth = (text, size) => [...text].reduce((sum, ch) => sum + (/[가-힣]/.test(ch) ? size : size * 0.65), 0);

test("[도움말] · [출석] 버튼: 상태창 바로 아래에 세로로, 같은 크기. [?](28×24 · 글자 14)보다 살짝 큼", () => {
  assert.deepEqual(SIDE_BUTTON, { w: 66, h: 28, gap: 6, font: 15, minTouchPx: 44 });
  const pc = SCREENS[0];
  const help = helpButtonRect(pc);
  const attend = attendButtonRect(pc);
  assert.deepEqual(help, { x: MARGIN, y: MARGIN + 58 + 4 + 6, w: 66, h: 28 }, "[도움말]: 상태창(그림자 포함) 바로 아래 6px");
  assert.deepEqual(attend, { x: MARGIN, y: help.y + 28 + 4 + 6, w: 66, h: 28 }, "[출석]: [도움말](그림자 포함) 바로 아래 6px, 같은 크기");
  assert.deepEqual(helpButtonRect(), help, "값을 안 주면 PC 크기");
  // 글자가 버튼 안에 들어감(양쪽 5px 여유)
  for (const label of ["도움말", "출석", "Help", "Daily"]) assert.ok(textWidth(label, SIDE_BUTTON.font) <= SIDE_BUTTON.w - 10, label);
  assert.ok(textWidth("도움말", SIDE_BUTTON.font) >= SIDE_BUTTON.w - 24, "폭은 '도움말' 글자에 맞춤(남는 폭이 크지 않음)");
});

test("버튼이 상태창 · 검색창 · 방향키 · 첫 화면 팻말과 겹치지 않고, 휴대폰에서는 누르는 칸이 44px 이상", () => {
  for (const sc of SCREENS) {
    const help = helpButtonRect(sc);
    const attend = attendButtonRect(sc);
    const both = sideButtonsRect(sc);
    assert.ok(!overlap(help, attend) && attend.y >= help.y + help.h + PANEL_SHADOW, `${sc.name}: 두 버튼이 서로 안 겹침`);
    assert.deepEqual([attend.w, attend.h], [help.w, help.h], `${sc.name}: 같은 크기`);
    for (const guest of [true, false]) assert.ok(!overlap(both, statusRect(guest)), `${sc.name}: 상태창(그림자 포함)과 안 겹침`);
    assert.ok(!overlap(both, guestLoginTouchRect()) && !overlap(both, STATUS_STUDENT.logout), `${sc.name}: [로그인하기] · 로그아웃과 안 겹침`);
    assert.ok(both.x + both.w < SEARCH_BAR.left, `${sc.name}: 검색창 왼쪽`);
    assert.ok(both.y + both.h < sc.H / 2, `${sc.name}: 화면 위쪽 절반 안(아래 끝 ${both.y + both.h})`);
    // 첫 화면의 사이버관 "시설 안내문" 팻말(그림)을 가리지 않음
    const cam = firstCamera({ W: sc.W, H: sc.H, touch: sc.touch, offset: cameraOffsetX(sc) });
    const sign = toScreen(signThings(campusView(sc.W, sc.H, { touch: sc.touch }).k).art, cam); // 팻말은 그 화면의 글자 보정 비율로 키운 크기(12/3)
    assert.ok(!overlap(both, sign), `${sc.name}: 첫 화면 팻말 (${Math.round(sign.x)},${Math.round(sign.y)} ${Math.round(sign.w)}×${Math.round(sign.h)})과 안 겹침`);
    if (!sc.touch) continue;
    // 휴대폰: 실제 화면(css px)에서 가로 · 세로 44px 이상, 방향키(그림 · 누르는 범위)와 안 겹침
    for (const r of [help, attend]) {
      assert.ok(r.w * sc.displayScale >= 44 - 0.01 && r.h * sc.displayScale >= 44 - 0.01, `${sc.name}: 누르는 칸 ${(r.w * sc.displayScale).toFixed(1)}×${(r.h * sc.displayScale).toFixed(1)}px`);
    }
    assert.deepEqual(sideButtonSize(sc), { w: help.w, h: help.h });
    const pad = padLayout(sc);
    assert.ok(!overlap(both, pad.pad) && !overlap(both, pad.zone), `${sc.name}: 방향키와 안 겹침`);
    assert.ok(pad.zone.h * sc.displayScale >= 44 && pad.zone.w * sc.displayScale >= 44, `${sc.name}: 방향키 누르는 범위가 버튼 때문에 너무 줄지 않음`);
  }
});

test("화면 연결: [출석] 버튼 · 그날 첫 로그인이면 자동(튜토리얼 뒤에) · 예전 출석 알림 없음 · 닫기 · 입력 막기", () => {
  const hud = read("../src/scenes/HudScene.js");
  assert.ok(hud.includes('t("attendButton")') && hud.includes("campus().openCheckIn()") && hud.includes('t("helpButton")'));
  const title = read("../src/scenes/TitleScene.js");
  assert.ok(title.includes('session.pendingCheckIn = response.result === "ok";'), "출석 결과가 ok일 때만 자동으로 띄움");
  assert.ok(!title.includes("notifyReward"), "예전 위쪽 알림(출석 n일째)은 띄우지 않음(겹침 방지)");
  assert.ok(!read("../src/state.js").includes("checkInRewardStreak"));
  const campus = read("../src/scenes/CampusScene.js");
  assert.ok(campus.includes('return this.openHudModal("Tutorial", () => this.time.delayedCall(80, () => this.showPendingCheckIn()));'), "튜토리얼이 끝난 뒤에 출석 창");
  assert.ok(campus.includes("if (!firstVisit || !this.openTutorial()) this.showPendingCheckIn();"), "튜토리얼이 없는 날은 바로");
  assert.ok(campus.includes("if (opened) session.pendingCheckIn = false;"), "한 번만");
  assert.ok(/const MODAL_SCENES = \[[^\]]*"Tutorial", "CheckIn"\]/.test(campus), "튜토리얼 · 출석 창이 겹쳐 뜨지 않음");
  const scene = read("../src/scenes/CheckInScene.js");
  assert.ok(scene.includes('["ESC", "SPACE", "ENTER"].forEach') && scene.includes('.on("pointerdown", () => this.close())') && scene.includes('t("checkInClose")'), "[닫기] · Esc · 스페이스 · 화면 탭");
  assert.ok(scene.includes("this.closing = false;") && scene.includes("OPEN_GUARD_MS"), "다시 열어도 닫히고, 열자마자 같은 탭으로 닫히지 않음");
  assert.ok(scene.includes('guest ? t("checkInGuest")') && scene.includes("if (cell.done) text("), "게스트 문구 · 출석 완료는 받은 날만");
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(scene));
  assert.ok(!/progressApi|fetch\(/.test(scene + read("../src/checkIn.js")), "출석 창은 서버를 따로 부르지 않음(진행 응답 값만 씀)");
});
