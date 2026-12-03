import Phaser from "phaser";
import { QUIZ_CATEGORIES } from "../data/quiz.js";
import { recordAnswer } from "../quizProgress.js";
import { getLang, isGuest, session, t } from "../state.js";
import { COLOR, FONT, addButton, addLabel, addShade, centerLayout, drawPanel } from "../ui/widgets.js";
import { addStreakBurst } from "../ui/streakBurst.js";
import { quizRewardText } from "../rewardText.js";
import { bindLink } from "../ui/openLink.js";

// 960x540 기준 배치입니다. AI 답변 패널과 같은 이름표+패널 모양을 씁니다.
const PANEL = { x: 150, y: 92, w: 660, h: 404 };
const TAB = { x: 174, y: 48, h: 40 };
const LEFT = PANEL.x + 28;
const WIDTH = PANEL.w - 56;
const CHOICE = { w: 132, h: 96, gap: 32, y: PANEL.y + 178 };
const CLOSE = { w: 130, h: 40 };

// 퀴즈 상자를 열면 뜨는 O/X 문제 창입니다.
export class QuizScene extends Phaser.Scene {
  constructor() {
    super("Quiz");
  }

  create({ question, onClose }) {
    this.question = question;
    this.onClose = onClose;
    this.answered = false;
    // 같은 Quiz 장면이 다른 상자로 다시 열려도, 앞 창의 늦은 저장 응답이 새 창에 그려지지 않게 창마다 번호를 붙입니다.
    this.openId = (this.openId ?? 0) + 1;
    const lang = getLang();
    centerLayout(this, { x0: PANEL.x, y0: TAB.y, x1: PANEL.x + PANEL.w + 4, y1: PANEL.y + PANEL.h + 4 });
    addShade(this, 0.6);

    const panel = this.add.graphics();
    drawPanel(panel, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    const tabText = addLabel(this, TAB.x + 16, TAB.y + 8, t("quizTitle"), { size: 20, color: "#f2c94c" });
    const tab = this.add.graphics();
    drawPanel(tab, TAB.x, TAB.y, tabText.width + 32, TAB.h);
    this.children.bringToTop(tabText);

    const category = QUIZ_CATEGORIES[question.category]?.[lang] ?? question.category;
    addLabel(this, LEFT, PANEL.y + 22, `#${category}`, {
      size: 13,
      color: "#231a00",
      backgroundColor: "#f2c94c",
      padding: { x: 6, y: 3 },
    });
    addLabel(this, LEFT, PANEL.y + 58, question.question[lang], {
      size: 19,
      lineSpacing: 7,
      wordWrap: { width: WIDTH, useAdvancedWrap: true },
    });

    const center = PANEL.x + PANEL.w / 2;
    this.choiceObjects = [];
    [
      ["O", true, center - CHOICE.w - CHOICE.gap / 2],
      ["X", false, center + CHOICE.gap / 2],
    ].forEach(([label, value, x]) => {
      const button = addButton(this, x, CHOICE.y, CHOICE.w, CHOICE.h, label, () => this.choose(value), { size: 44, color: "#f2c94c" });
      this.choiceObjects.push(button.g, button.text, button.zone);
    });
    this.choiceObjects.push(
      addLabel(this, center, CHOICE.y + CHOICE.h + 18, t("quizKeys"), { size: 12, color: "#a9b6cf" }).setOrigin(0.5, 0),
    );

    addButton(this, PANEL.x + PANEL.w - 28 - CLOSE.w, PANEL.y + PANEL.h - 22 - CLOSE.h, CLOSE.w, CLOSE.h, t("quizClose"), () => this.closeQuiz(), {
      size: 16,
      border: COLOR.line,
    });

    this.input.keyboard.on("keydown-O", () => this.choose(true));
    this.input.keyboard.on("keydown-X", () => this.choose(false));
    this.input.keyboard.on("keydown-ESC", () => this.closeQuiz());
  }

  // 답을 고르면 O/X 버튼을 바로 지워 다시 누를 수 없게 하고, 정답·해설은 곧바로 보여 줍니다.
  // 경험치 줄은 서버 저장 응답이 온 뒤에 채웁니다.
  async choose(value) {
    if (this.answered) return;
    this.answered = true;
    const openId = this.openId;
    const lang = getLang();
    const question = this.question;
    const correct = value === question.answer;
    const pending = recordAnswer(question, value);
    this.choiceObjects.forEach((o) => o.destroy());

    let y = CHOICE.y - 4;
    const verdict = correct ? t("quizCorrect") : `${t("quizWrong")} ${t("quizAnswerIs")}${question.answer ? "O" : "X"}`;
    addLabel(this, LEFT, y, verdict, { size: 20, color: correct ? "#9df0ae" : "#ff9a9a" });
    y += 34;
    const explain = addLabel(this, LEFT, y, question.explain[lang], {
      size: 15,
      lineSpacing: 6,
      wordWrap: { width: WIDTH, useAdvancedWrap: true },
    });
    y += explain.height + 12;

    // 출처를 누르면 원문을 새 탭으로 엽니다.
    const link = addLabel(this, LEFT, y, `${t("quizSource")}: ${question.source.name[lang]} ↗`, {
      size: 14,
      color: "#9fd0ff",
      wordWrap: { width: WIDTH - CLOSE.w - 12, useAdvancedWrap: true },
    }).setInteractive({ useHandCursor: true });
    link.on("pointerover", () => link.setColor("#ffffff"));
    link.on("pointerout", () => link.setColor("#9fd0ff"));
    // O/X 버튼을 누른 자리에 이 링크가 생기므로, 링크 위에서 새로 누르고 뗐을 때만 엽니다(12/3, src/ui/openLink.js).
    bindLink(link, question.source.url);
    y += link.height + 12;

    const rewardLabel = addLabel(this, LEFT, y, isGuest() ? "" : t("quizSaving"), { size: 14, color: "#a9b6cf" });
    const answer = await pending;
    const { result, exp, streak, bonus } = answer;
    const burst = result === "ok" && bonus > 0 ? { streak, exp } : null;
    // 응답을 기다리는 사이 창을 닫았으면 그리지 않고, 받은 경험치만 HUD에 바로 반영합니다(연속 정답 연출도 HUD가 띄움).
    if (openId !== this.openId || !this.scene.isActive()) {
      if (burst) session.pendingStreak = burst;
      this.scene.get("Hud").dirty = true;
      return;
    }

    // 경험치를 받았을 때 · 오늘 한도에 닿았을 때는 "오늘 퀴즈 2/5문제"를 같이 보여 줍니다(src/rewardText.js, 숫자는 서버 응답).
    // 예: "+10 EXP · 오늘 퀴즈 1/5문제", "+20 EXP (연속 ×2 보너스 +10) · 오늘 퀴즈 2/5문제", "오늘 퀴즈 경험치는 다 받았어요 (5/5문제)"
    const hint = quizRewardText(answer);
    const rewardText = hint
      ? { text: t(hint.key, hint.vars), color: hint.earned ? "#f2c94c" : "#a9b6cf" }
      : {
          guest: { text: t("quizGuest"), color: "#a9b6cf" },
          already: { text: t("quizAlready"), color: "#a9b6cf" },
          error: { text: t("saveFailed"), color: "#ff9a9a" },
        }[result];
    rewardLabel.setText(rewardText?.text ?? "").setColor(rewardText?.color ?? "#a9b6cf");
    rewardLabel.setWordWrapWidth(WIDTH - CLOSE.w - 12, true);
    // 연속 보너스: 화면 가운데에 "연속 정답 ×2  +20 EXP"가 커지며 나타나 반짝이고 2초 뒤 사라집니다(조작은 막지 않음).
    if (burst) addStreakBurst(this, 480, 270, { label: t("quizStreakLabel"), ...burst });
  }

  closeQuiz() {
    const onClose = this.onClose;
    this.onClose = null;
    const answered = this.answered;
    this.scene.stop();
    onClose?.(answered);
  }
}
