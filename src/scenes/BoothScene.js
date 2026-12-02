import Phaser from "phaser";
import { STAMP_RALLY_STOPS } from "../../shared/stampRally.js";
import { STAMP_RALLY_REWARD, STAMP_TOTAL, hasStamp, isBoothLocked, stampCount, submitBoothAnswer, todayBoothOptions, todayBoothQuestions } from "../dailyQuests.js";
import { getLang, isGuest, t } from "../state.js";
import { COLOR, addButton, addLabel, addShade, centerLayout, drawPanel } from "../ui/widgets.js";
import { addConfetti, addStampDrop, addStampMark, addStampSlot } from "../ui/stampMark.js";
import { stampRewardText } from "../rewardText.js";

// 960x540 기준 배치. O/X 퀴즈 창(QuizScene)보다 작은 창이고, 글자는 HUD 글자(12~16px)에 맞춥니다.
// 12/2: 경고 한 줄("틀리면 최근 스탬프 1개 반납")이 들어가 창을 16px 키웠습니다.
const PANEL = { x: 200, y: 120, w: 560, h: 312 };
const TAB = { x: 220, y: 84, h: 34 };
const LEFT = PANEL.x + 24;
const WIDTH = PANEL.w - 48;
const OPTION = { h: 34, gap: 8, y: PANEL.y + 84 };
const CLOSE = { w: 112, h: 34 };
export const BOOTH_FONT = { title: 15, question: 15, option: 14, hint: 12, result: 15 };
const STAMP_BIG = 44; // 문제 창에 크게 보여 주는 도장 반지름
const WARN_COLOR = "#ffb86b";

// 스탬프 랠리 부스에서 Enter를 누르면 뜨는, 부스 사람이 문제를 내는 작은 창입니다.
// 12/2 개발팀 결정(하루 2문제): 오늘의 두 문제를 차례로 풀고(1/2 → 2/2) 한 번에 채점합니다. 둘 다 맞아야 스탬프를 받고,
// 결과 화면 맨 위에 문제별 정답 · 오답을 보여 줍니다. 그날은 재도전해도 같은 두 문제입니다(보기 순서만 섞임).
// 12/2 오답 규칙: 틀리면 오늘 가장 최근에 받은 스탬프 1개를 반납(도장이 떨어지는 연출)하고 이 부스가 잠깁니다.
// 잠긴 부스는 그 건물 팻말(시설 안내문)을 다시 열어 봐야 풀리고, 다시 열면 보기 순서가 섞여 있습니다(채점은 보기 id).
export class BoothScene extends Phaser.Scene {
  constructor() {
    super("Booth");
  }

  create({ buildingId, onClose }) {
    this.buildingId = buildingId;
    this.onClose = onClose;
    this.busy = false;
    this.outcome = null; // 닫을 때 CampusScene에 알릴 결과
    this.question = null;
    this.questions = [];
    this.step = 0;
    this.picked = []; // 문제 순서대로 고른 보기 id
    this.options = [];
    this.wrongLabel = null;
    this.openId = (this.openId ?? 0) + 1;
    const lang = getLang();
    this.stop = STAMP_RALLY_STOPS.find((s) => s.buildingId === buildingId);
    centerLayout(this);
    addShade(this, 0.55);

    const panel = this.add.graphics();
    drawPanel(panel, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    const tabText = addLabel(this, TAB.x + 14, TAB.y + 8, t("boothTitle"), { size: BOOTH_FONT.title, color: "#f2c94c" });
    this.tabText = tabText;
    const tab = this.add.graphics();
    drawPanel(tab, TAB.x, TAB.y, tabText.width + 28, TAB.h);
    this.tab = tab;
    this.children.bringToTop(tabText);

    addButton(this, PANEL.x + PANEL.w - 24 - CLOSE.w, PANEL.y + PANEL.h - 18 - CLOSE.h, CLOSE.w, CLOSE.h, t("quizClose"), () => this.closeBooth(), {
      size: 13,
      border: COLOR.line,
    });
    this.input.keyboard.on("keydown-ESC", () => this.closeBooth());

    this.body = [];
    const questions = todayBoothQuestions(buildingId);
    if (hasStamp(buildingId)) {
      // 오늘 이미 받은 부스: 문제 없이 도장과 안내만
      this.showStamp(false);
      this.showMessage(t("boothAlready"), "#a9b6cf");
      return;
    }
    if (!questions.length) {
      this.showMessage(t("boothPreparing"), "#a9b6cf", PANEL.y + 110);
      return;
    }
    if (isBoothLocked(buildingId)) {
      // 오답으로 잠긴 부스: 문제를 보여 주지 않고 팻말을 다시 보고 오라고 안내
      this.showLocked();
      return;
    }
    this.questions = questions;
    // 1 / 2 / 3 키는 지금 보이는 문제의 보기를 고릅니다.
    ["ONE", "TWO", "THREE"].forEach((key, i) => this.input.keyboard.on(`keydown-${key}`, (event) => !event?.repeat && this.options[i] && this.choose(this.options[i].id)));
    this.showQuestion(0);
  }

  // n번째(0부터) 문제를 그립니다. 앞 문제의 글자 · 버튼은 지웁니다.
  showQuestion(n) {
    const lang = getLang();
    const buildingId = this.buildingId;
    const question = this.questions[n];
    this.body.forEach((o) => o.destroy());
    this.body = [];
    this.step = n;
    this.question = question;
    // 창 머리에 "스탬프 랠리 부스 (1/2)"
    if (this.questions.length > 1) {
      this.tabText.setText(`${t("boothTitle")} ${t("boothStep", { n: n + 1, total: this.questions.length })}`);
      this.tab.clear();
      drawPanel(this.tab, TAB.x, TAB.y, this.tabText.width + 28, TAB.h);
    }
    // 앞 문제에서 누른 키 · 터치가 다음 문제의 보기까지 고르지 않게 잠깐 입력을 받지 않습니다.
    this.readyAt = this.time.now + 250;
    const q = addLabel(this, LEFT, PANEL.y + 22, question.question[lang], {
      size: BOOTH_FONT.question,
      lineSpacing: 5,
      wordWrap: { width: WIDTH, useAdvancedWrap: true },
    });
    this.body.push(q);
    const top = Math.max(OPTION.y, q.y + q.height + 14);
    // 보기 순서는 오늘 이 부스에서 틀린 횟수에 따라 섞입니다. 고르면 번호가 아니라 보기 id를 보냅니다.
    const options = todayBoothOptions(buildingId, question);
    this.options = options;
    options.forEach((option, i) => {
      const y = top + i * (OPTION.h + OPTION.gap);
      const button = addButton(this, LEFT, y, WIDTH, OPTION.h, `${i + 1}. ${option.text[lang]}`, () => this.choose(option.id), { size: BOOTH_FONT.option, border: COLOR.line });
      this.body.push(button.g, button.text, button.zone);
    });
    const hintY = top + options.length * (OPTION.h + OPTION.gap) + 2;
    const hintWidth = WIDTH - CLOSE.w - 16;
    const hint = addLabel(this, LEFT, hintY, `※ ${t("boothHint")}`, { size: BOOTH_FONT.hint, color: "#9fd0ff", wordWrap: { width: hintWidth, useAdvancedWrap: true } });
    // 미리 경고 한 줄: 틀리면 최근 스탬프 1개 반납
    const warn = addLabel(this, LEFT, hint.y + hint.height + 4, `※ ${t("boothWarn")}`, { size: BOOTH_FONT.hint, color: WARN_COLOR, wordWrap: { width: hintWidth, useAdvancedWrap: true } });
    this.body.push(hint, warn);
  }

  showMessage(text, color, y = PANEL.y + PANEL.h - 74) {
    return addLabel(this, PANEL.x + PANEL.w / 2, y, text, { size: BOOTH_FONT.result, color, align: "center", wordWrap: { width: WIDTH, useAdvancedWrap: true } }).setOrigin(0.5, 0);
  }

  // 왼쪽 아래(닫기 버튼 옆)에 작은 안내 한 줄(저장 실패 등)
  showNote(text, color) {
    this.wrongLabel?.destroy();
    this.wrongLabel = this.showMessage(text, color, PANEL.y + PANEL.h - 44).setOrigin(0, 0).setX(LEFT);
    this.wrongLabel.setFontSize(BOOTH_FONT.hint + 1);
  }

  // 도장을 크게 한 번 보여 줍니다(animate면 찍히는 연출).
  showStamp(animate, onDone) {
    const x = PANEL.x + PANEL.w / 2;
    const y = PANEL.y + 96;
    addStampSlot(this, x, y, STAMP_BIG);
    addStampMark(this, x, y, STAMP_BIG, this.stop.label[getLang()], { animate, seed: this.buildingId, onDone });
  }

  // 잠긴 부스 안내: 빈 도장 칸 + "옆 '시설 안내문'을 다시 보고 오면 재도전할 수 있어요"
  showLocked(y = PANEL.y + PANEL.h - 96) {
    addStampSlot(this, PANEL.x + PANEL.w / 2, PANEL.y + 96, STAMP_BIG);
    this.showMessage(t("boothLockedHint"), "#9fd0ff", y);
  }

  // 오답: 문제를 지우고, 반납된 스탬프가 있으면 그 도장이 떨어지는 연출 뒤 안내를 띄웁니다. 이 부스는 잠깁니다.
  showWrong(returned, openId, results = []) {
    this.body.forEach((o) => o.destroy());
    this.wrongLabel?.destroy();
    this.question = null;
    this.cameras.main.shake(120, 0.003);
    const marks = this.resultLine(results);
    this.showMessage(marks ? `${t("boothWrong")} ${marks}` : t("boothWrong"), "#ff9a9a", PANEL.y + 22);
    const x = PANEL.x + PANEL.w / 2;
    const y = PANEL.y + 96;
    addStampSlot(this, x, y, STAMP_BIG);
    const lockY = PANEL.y + PANEL.h - 96;
    const stop = returned ? STAMP_RALLY_STOPS.find((s) => s.buildingId === returned) : null;
    if (!stop) {
      this.showMessage(t("boothLockedHint"), "#9fd0ff", lockY);
      return;
    }
    const label = stop.label[getLang()];
    addStampDrop(this, x, y, STAMP_BIG, label, {
      seed: returned,
      onDone: () => {
        if (!this.scene.isActive() || openId !== this.openId) return;
        this.showMessage(t("boothReturned", { place: label }), WARN_COLOR, lockY - 26);
        this.showMessage(t("boothLockedHint"), "#9fd0ff", lockY);
      },
    });
  }

  // 문제별 정답 · 오답 한 줄: "1번 정답 · 2번 오답"
  resultLine(results = []) {
    return results.map((ok, i) => t("boothResultItem", { n: i + 1, mark: t(ok ? "boothMarkRight" : "boothMarkWrong") })).join(" · ");
  }

  async choose(choiceId) {
    if (this.busy || !this.question || this.outcome || this.time.now < (this.readyAt ?? 0)) return;
    // 첫 문제: 고른 보기를 기억하고 다음 문제로(채점은 두 문제를 다 고른 뒤 한 번에)
    this.picked[this.step] = choiceId;
    if (this.step + 1 < this.questions.length) {
      this.showQuestion(this.step + 1);
      return;
    }
    this.busy = true;
    const openId = this.openId;
    const result = await submitBoothAnswer(this.buildingId, this.picked.slice(0, this.questions.length));
    if (openId !== this.openId || !this.scene.isActive()) return;
    this.busy = false;

    if (result.result === "error") {
      this.showNote(t("saveFailed"), "#ff9a9a");
      return;
    }
    if (result.result === "wrong") {
      this.outcome = { stamped: false, buildingId: this.buildingId, count: result.count, returned: result.returned };
      this.showWrong(result.returned, openId, result.results);
      return;
    }

    // 정답(또는 이미 받음 · 잠김): 문제를 지웁니다.
    this.body.forEach((o) => o.destroy());
    this.wrongLabel?.destroy();
    this.question = null;
    this.outcome = {
      stamped: result.result === "ok",
      buildingId: this.buildingId,
      count: result.count,
      completedNow: result.completedNow,
      gained: result.gained,
      stampExp: result.stampExp,
    };
    if (result.result === "locked") {
      this.showLocked();
      return;
    }
    if (result.result === "already") {
      this.showStamp(false);
      this.showMessage(t("boothAlready"), "#a9b6cf");
      return;
    }
    // 문제별 결과 한 줄("1번 정답 · 2번 정답")을 맨 위에 보여 주고 도장을 크게 찍습니다.
    // 처음 받은 스탬프면 "+20 EXP", 반납됐다가 되찾은 스탬프면 경험치가 없다고 알립니다.
    const marks = this.resultLine(result.results);
    if (marks) this.showMessage(marks, "#9df0ae", PANEL.y + 18);
    this.showStamp(true, () => {
      if (!this.scene.isActive() || openId !== this.openId) return;
      // 경험치를 받았으면 "+20 EXP · 오늘 스탬프 2/4", 아니면(게스트 · 되찾은 스탬프) "스탬프 획득! (2/4)"
      const stamp = stampRewardText({ exp: result.stampExp, count: result.count, total: STAMP_TOTAL });
      this.showMessage(t(stamp.key, stamp.vars), "#9df0ae", PANEL.y + PANEL.h - 100);
      if (result.completedNow) {
        const text = isGuest() ? t("rallyCompleteGuest") : t("rallyComplete", { exp: result.gained.exp || STAMP_RALLY_REWARD.exp });
        this.showMessage(text, "#f2c94c", PANEL.y + PANEL.h - 76);
        addConfetti(this, PANEL.x + PANEL.w / 2, PANEL.y + 30, { spread: PANEL.w - 80 });
      } else if (!isGuest() && result.stampExp === 0) {
        this.showNote(t("stampRegained"), "#a9b6cf");
      }
    });
  }

  closeBooth() {
    const onClose = this.onClose;
    this.onClose = null;
    const outcome = this.outcome ?? { stamped: false, count: stampCount() };
    this.scene.stop();
    onClose?.(outcome);
  }
}
