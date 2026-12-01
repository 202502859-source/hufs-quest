import Phaser from "phaser";
import { checkInCalendar } from "../checkIn.js";
import { getLang, isGuest, session, t } from "../state.js";
import { COLOR, FONT, addButton, addLabel, drawPanel } from "../ui/widgets.js";

/*
 * 출석 창(12/2). 상태창 아래 [출석] 버튼으로 열고, 그날 첫 로그인(출석 결과 ok)이면 캠퍼스에 들어오자마자 한 번 자동으로 뜹니다.
 * - 오늘부터 7일 칸(날짜 · 요일). 칸마다 "기본 +10 · 연속 +N"과 합계. 오늘이 연속 k일째면 오늘 칸은 k일째, 내일은 k+1일째 …
 *   7일째(+30) 다음 날은 1일째로 — 매일 이어서 출석하면 받는 값을 보여 줍니다. 계산은 src/checkIn.js(shared/progressRules.js checkInOutcome).
 * - 오늘 칸은 출석을 마쳤으면 "출석 완료 ✓"와 실제로 받은 값. 맨 위 "연속 k일째", 아래 "하루라도 빠지면 1일째부터 다시".
 * - 게스트: 같은 표를 보여 주되 "로그인하면 받아요", ✓ 없음.
 * - 닫기: [닫기] · Esc · 스페이스 · 화면 탭. 떠 있는 동안 캠퍼스는 멈춰 있고 검색창은 입력이 꺼져 있습니다(CampusScene.openCheckIn).
 * 좌표는 HUD와 같은 게임 좌표입니다. 글자는 모두 Phaser 글자로만 넣습니다.
 */
const PANEL = { maxW: 820, h: 316, side: 24, tabH: 34 };
const CELL = { gap: 8, h: 172, top: 64, pad: 20 };
const CLOSE = { w: 104, h: 34 };
const OPEN_GUARD_MS = 350; // 열자마자(튜토리얼을 끝낸 그 탭 · 스페이스로) 바로 닫히지 않게
const INK = { gold: "#f2c94c", mint: "#9df0ae", sky: "#9fd0ff", gray: "#a9b6cf", dim: "#7f8ca6", white: "#ffffff" };

export class CheckInScene extends Phaser.Scene {
  constructor() {
    super("CheckIn");
  }

  // Phaser는 장면을 멈췄다 다시 띄워도 같은 객체를 쓰고 create()만 다시 부릅니다. 이 장면이 쓰는 값은 모두 여기서 새로 정합니다.
  create({ onClose } = {}) {
    this.onClose = onClose;
    this.closing = false;
    // 장면 시계(this.time.now)는 장면을 다시 띄운 직후에는 앞에 열었을 때의 값이 남아 있어, 실제 시각으로 잽니다.
    this.openedAt = Date.now();

    // 화면 어디를 눌러도 닫힙니다([닫기] 버튼은 이 위에 있어 따로 받음).
    this.add.zone(0, 0, this.scale.width, this.scale.height).setOrigin(0).setInteractive().on("pointerdown", () => this.close());
    ["ESC", "SPACE", "ENTER"].forEach((key) => this.input.keyboard.on(`keydown-${key}`, () => this.close()));

    this.draw();
    // 화면 크기가 바뀌면(휴대폰 회전 · 창 크기) 새 자리에 다시 그립니다.
    const redraw = () => this.draw();
    this.scale.on("resize", redraw);
    this.events.once("shutdown", () => this.scale.off("resize", redraw));
  }

  draw() {
    (this.objects ?? []).forEach((o) => o.destroy());
    this.objects = [];
    const add = (o) => {
      this.objects.push(o);
      return o;
    };
    const W = this.scale.width;
    const H = this.scale.height;
    const lang = getLang();
    const guest = isGuest();
    const calendar = checkInCalendar(session.daily.date, session.daily.checkIn, { guest });

    add(this.add.rectangle(0, 0, W, H, 0x060a14, 0.62).setOrigin(0));
    const w = Math.min(PANEL.maxW, W - PANEL.side * 2);
    const x = Math.round((W - w) / 2);
    const y = Math.round((H - PANEL.h) / 2) + 10;
    const panel = add(this.add.graphics());
    drawPanel(panel, x, y, w, PANEL.h);
    const title = add(addLabel(this, x + 24 + 14, y - PANEL.tabH + 7, t("checkInTitle"), { size: 16, color: INK.gold }));
    const tab = add(this.add.graphics());
    drawPanel(tab, x + 24, y - PANEL.tabH, title.width + 28, PANEL.tabH);
    this.children.bringToTop(title);

    // 맨 위: "연속 k일째"(게스트는 "로그인하면 받아요")
    add(addLabel(this, x + CELL.pad, y + 20, guest ? t("checkInGuest") : t("checkInStreak", { day: calendar.day }), { size: guest ? 18 : 22, color: guest ? INK.sky : INK.gold }));

    // 오늘부터 7일 칸
    const cellW = Math.floor((w - CELL.pad * 2 - CELL.gap * (calendar.cells.length - 1)) / calendar.cells.length);
    const g = add(this.add.graphics());
    const weekdays = t("checkInWeekdays").split(",");
    calendar.cells.forEach((cell, i) => {
      const cx = x + CELL.pad + i * (cellW + CELL.gap);
      const cy = y + CELL.top;
      const mid = cx + cellW / 2;
      // 오늘 칸은 금색 테두리 + 조금 밝은 바탕
      g.fillStyle(cell.today ? COLOR.gold : COLOR.line, 1).fillRect(cx, cy, cellW, CELL.h);
      g.fillStyle(cell.today ? 0x22304d : 0x0e1626, 1).fillRect(cx + (cell.today ? 3 : 2), cy + (cell.today ? 3 : 2), cellW - (cell.today ? 6 : 4), CELL.h - (cell.today ? 6 : 4));
      const text = (dy, value, style) => add(addLabel(this, mid, cy + dy, value, style).setOrigin(0.5, 0));
      text(10, `${cell.month}/${cell.dayOfMonth}`, { size: 16, color: INK.white });
      text(32, cell.today ? `${t("checkInToday")} (${weekdays[cell.weekday]})` : `(${weekdays[cell.weekday]})`, { size: 12, color: cell.today ? INK.gold : INK.gray });
      text(56, t("checkInDay", { day: cell.day }), { size: 13, color: INK.sky });
      text(80, t("checkInBase", { base: cell.base }), { size: 12, color: "#c9d4e8" });
      text(98, t("checkInBonus", { bonus: cell.bonus }), { size: 12, color: cell.bonus > 0 ? INK.mint : INK.dim });
      text(120, `+${cell.exp}`, { size: 20, color: INK.gold });
      if (cell.done) text(148, t("checkInDone"), { size: 12, color: INK.mint });
    });

    // 아래: 안내 한 줄과 [닫기]
    add(addLabel(this, x + CELL.pad, y + PANEL.h - 44, t("checkInNote"), { size: 13, color: INK.gray, wordWrap: { width: w - CELL.pad * 2 - CLOSE.w - 16, useAdvancedWrap: true } }));
    const close = addButton(this, x + w - CELL.pad - CLOSE.w, y + PANEL.h - 20 - CLOSE.h, CLOSE.w, CLOSE.h, t("checkInClose"), () => this.close(), { size: 14, border: COLOR.line });
    [close.g, close.text, close.zone].forEach(add);
    void lang;
  }

  close() {
    if (this.closing || Date.now() - this.openedAt < OPEN_GUARD_MS) return;
    this.closing = true;
    const onClose = this.onClose;
    this.onClose = null;
    this.scene.stop();
    onClose?.();
  }
}
