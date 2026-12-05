import Phaser from "phaser";
import { askQuestion } from "../data/askApi.js";
import { claimSearchRewardFor, searchRewardText } from "../searchReward.js";
import { getLang, isGuest, onLangChange, setLang, t } from "../state.js";
import { answerReportEntry, answerReportResultMessage, buildAnswerReportPayload, isReportableAnswer, sendAnswerReport } from "../data/answerReportApi.js";
import { COLOR, FONT, addButton, centerLayout, drawPanel } from "../ui/widgets.js";
import { bindLink } from "../ui/openLink.js";
import { searchBarBottom } from "../ui/searchBarLayout.js";
import { isTouchDevice } from "../device.js";

const BOX = { x: 24, y: 392, w: 912, h: 124 };
const NAME_TAB = { x: 48, y: 348, h: 40 };
const TYPE_DELAY_MS = 28;

// 상단 검색창 답변 패널의 배치입니다(960x540 기준).
const ANSWER_BOX = { x: 24, y: 168, w: 912, h: 348 };
const ANSWER_TAB = { x: 48, y: 124, h: 40 };
const PORTRAIT = { x: 72, y: 236, scale: 4 };
const TEXT_LEFT = 120;
const TEXT_WIDTH = ANSWER_BOX.x + ANSWER_BOX.w - 28 - TEXT_LEFT;
const NOTICE_Y = ANSWER_BOX.y + ANSWER_BOX.h - 34;
const CLOSE_BUTTON = { w: 110, h: 40 };
// 학사일정 바로 찾기(C03): 다른 학기 버튼은 이전/다음 쪽 버튼 줄의 오른쪽(닫기 버튼 왼쪽까지), 기준 학기 안내는 그 아래 작은 글씨
const ALT_BUTTON = { x: TEXT_LEFT + 312, y: ANSWER_BOX.y + ANSWER_BOX.h - 100, w: 178, h: 32, gap: 8 };
const TERM_NOTE = { y: ANSWER_BOX.y + ANSWER_BOX.h - 60, w: ANSWER_BOX.w - 28 - CLOSE_BUTTON.w - 20 - TEXT_LEFT + ANSWER_BOX.x };
// 틀린 내용 제보하기(12/4): 답변 창 오른쪽 위, 이름표("AI 학사 안내원")와 마주 보는 탭(창 바깥, 이름표와 같은 줄 · 같은 높이).
// 답변 글 · 출처 · 쪽 넘김 · 학기 버튼 · 닫기 버튼은 모두 창 안이라 겹치지 않고, 기존 배치는 그대로입니다.
const REPORT_TAB = { right: ANSWER_BOX.x + ANSWER_BOX.w - 24, y: ANSWER_TAB.y, h: ANSWER_TAB.h, pad: 6, gap: 6, buttonH: 28, yesW: 56, noW: 72 };
const MAX_SOURCES = 3;
const MAX_TITLE = 38;
const AI_LOOK = "npc-4";

// 게임 화면과 따로 그려서 카메라 확대의 영향을 받지 않는 대화창과 AI 답변 패널입니다.
// 대화창 · 답변 창은 어두운 막 없이 맵 위에 바로 떠서, 긴 글 뒤로 맵 이름표가 비치지 않게 다른 창(92%)보다 조금 더 짙게 칠합니다(12/3).
const READ_ALPHA = 0.97;

export class DialogScene extends Phaser.Scene {
  constructor() {
    super("Dialog");
  }

  create() {
    // 휴대폰(게임이 960x540보다 작을 때): 답변 창 제목 탭이 위쪽 검색창에 깔리지 않게 검색창 아래 8px부터(12/3 모바일 확대)
    centerLayout(
      this,
      { x0: ANSWER_BOX.x, y0: ANSWER_TAB.y, x1: ANSWER_BOX.x + ANSWER_BOX.w + 4, y1: ANSWER_BOX.y + ANSWER_BOX.h + 4 },
      { top: () => searchBarBottom({ touch: isTouchDevice(), displayScale: this.game.canvas.getBoundingClientRect().width / this.scale.width || 1 }) + 8 },
    );
    this.isOpen = false;
    this.requestId = 0;

    // 일반 대화창(대사를 한 줄씩 넘기는 창)입니다. 지금은 건물 NPC를 없애 쓰지 않지만, 이후 이벤트 대사용으로 남겨 둡니다.
    this.nameTabGraphics = this.add.graphics();
    this.boxGraphics = this.add.graphics();
    drawPanel(this.boxGraphics, BOX.x, BOX.y, BOX.w, BOX.h, { fillAlpha: READ_ALPHA });
    this.nameText = this.add.text(NAME_TAB.x + 16, NAME_TAB.y + 8, "", { fontFamily: FONT, fontSize: "20px", color: "#f2c94c" });
    this.bodyText = this.add.text(BOX.x + 28, BOX.y + 22, "", { fontFamily: FONT, fontSize: "24px", color: "#ffffff", lineSpacing: 10 });
    this.nextMark = this.add
      .triangle(BOX.x + BOX.w - 32, BOX.y + BOX.h - 24, 0, 0, 16, 0, 8, 10, COLOR.border)
      .setOrigin(0.5);
    this.tweens.add({ targets: this.nextMark, alpha: 0, duration: 350, yoyo: true, repeat: -1 });
    this.dialogObjects = [this.nameTabGraphics, this.boxGraphics, this.nameText, this.bodyText, this.nextMark];

    this.answerObjects = [];
    this.answerPages = [];
    this.currentAnswerPage = 0;
    this.setDialogVisible(false);

    this.input.on("pointerdown", () => {
      if (this.isOpen && this.mode === "dialog") this.advance();
    });
    this.input.keyboard.on("keydown-SPACE", () => {
      if (this.isOpen && this.mode === "dialog") this.advance();
    });
    this.input.keyboard.on("keydown-ESC", () => {
      if (this.isOpen) this.close();
    });

    // 언어를 바꾸면 열린 창을 닫습니다. 다시 물어보면 새 언어로 답합니다. 장면이 멈추면(로그아웃) 알림을 해제합니다.
    const offLang = onLangChange(() => {
      if (this.isOpen) this.close();
    });
    this.events.once("shutdown", offLang);
  }

  setDialogVisible(visible) {
    this.dialogObjects.forEach((o) => o.setVisible(visible));
    this.nextMark.setVisible(false);
  }

  // ───────────── 일반 대화창 ─────────────

  open(name, lines, onClose) {
    this.clearAnswer();
    this.mode = "dialog";
    this.lines = lines;
    this.lineIndex = 0;
    this.onClose = onClose;
    this.isOpen = true;
    this.setDialogVisible(true);
    this.nameText.setText(name).setY(NAME_TAB.y + 8);
    this.nameTabGraphics.clear();
    drawPanel(this.nameTabGraphics, NAME_TAB.x, NAME_TAB.y, this.nameText.width + 32, NAME_TAB.h);
    this.startLine();
  }

  startLine() {
    this.fullText = this.lines[this.lineIndex];
    this.shownChars = 0;
    this.bodyText.setText("");
    this.nextMark.setVisible(false);
    this.typing = this.time.addEvent({
      delay: TYPE_DELAY_MS,
      loop: true,
      callback: () => {
        this.shownChars++;
        this.bodyText.setText(this.fullText.slice(0, this.shownChars));
        if (this.shownChars >= this.fullText.length) this.finishLine();
      },
    });
  }

  finishLine() {
    if (this.typing) {
      this.typing.remove();
      this.typing = null;
    }
    this.bodyText.setText(this.fullText);
    this.nextMark.setVisible(true);
  }

  advance() {
    if (this.mode !== "dialog") return;
    if (this.typing) {
      this.finishLine();
    } else if (this.lineIndex + 1 < this.lines.length) {
      this.lineIndex++;
      this.startLine();
    } else {
      this.close();
    }
  }

  // ───────────── 상단 검색창 → AI 학사 안내원 답변 패널 ─────────────

  // 검색창에서 질문하면 부릅니다. 답을 기다리는 동안 다른 질문이 오면 마지막 질문의 답만 보여 줍니다.
  async openAnswer(question, onClose) {
    if (this.isOpen) this.close();
    const hasKorean = /[가-힣]/.test(question);
    const hasEnglish = /[a-zA-Z]/.test(question);

    if (hasKorean) {
      setLang("ko");
    } else if (hasEnglish) {
      setLang("en");
    }


    this.mode = "answer";
    this.onClose = onClose;
    this.isOpen = true;
    const lang = getLang();
    const id = ++this.requestId;

    this.drawAnswerPanel(question);
    this.showLoading(lang);
    const result = await askQuestion(question, lang);
    if (id !== this.requestId || !this.isOpen || this.mode !== "answer") return;
    this.showResult(question, result, lang);
    // 검색 경험치(12/2): 답을 먼저 보여 준 뒤 요청합니다. 실패해도 답변 표시는 그대로이고, 창을 닫은 뒤에 응답이 와도 경험치는 반영됩니다.
    const reward = await claimSearchRewardFor(result);
    if (!reward) return;
    this.scene.get("Hud").dirty = true;
    if (id !== this.requestId || !this.isOpen || this.mode !== "answer") return;
    this.showSearchReward(reward);
  }

  // 이름표("AI 학사 안내원") 오른쪽에 "+20 경험치 (오늘 2/3)"를 띄웁니다. 받았으면 연두색으로 톡 튀어나오고, 못 받았으면(같은 질문 · 상한) 회색 한 줄.
  showSearchReward(reward) {
    const text = searchRewardText(reward);
    if (!text) return;
    const label = this.add
      .text(this.answerTabRight + 14, ANSWER_TAB.y + ANSWER_TAB.h / 2, t(text.key, text.vars), { fontFamily: FONT, fontSize: text.earned ? "16px" : "13px", color: text.earned ? "#9df0ae" : "#a9b6cf", stroke: "#0a1020", strokeThickness: 4 })
      .setOrigin(0, 0.5);
    this.answerObjects.push(label);
    if (text.earned) {
      label.setScale(0.6).setAlpha(0);
      this.tweens.add({ targets: label, scale: 1, alpha: 1, duration: 260, ease: "Back.easeOut" });
    }
  }

  drawAnswerPanel(question) {
    this.clearAnswer();
    const add = (o) => {
      this.answerObjects.push(o);
      return o;
    };
    const panel = add(this.add.graphics());
    drawPanel(panel, ANSWER_BOX.x, ANSWER_BOX.y, ANSWER_BOX.w, ANSWER_BOX.h, { fillAlpha: READ_ALPHA });
    const tabText = add(this.add.text(ANSWER_TAB.x + 16, ANSWER_TAB.y + 8, t("aiName"), { fontFamily: FONT, fontSize: "20px", color: "#f2c94c" }));
    const tab = add(this.add.graphics());
    drawPanel(tab, ANSWER_TAB.x, ANSWER_TAB.y, tabText.width + 32, ANSWER_TAB.h);
    this.answerTabRight = ANSWER_TAB.x + tabText.width + 32; // 검색 경험치 표시 자리(이름표 오른쪽)
    this.children.bringToTop(tabText);

    add(this.add.image(PORTRAIT.x, PORTRAIT.y, AI_LOOK, 0).setScale(PORTRAIT.scale));
    this.portraitBubble = add(this.add.image(PORTRAIT.x + 22, PORTRAIT.y - 34, "bubble").setScale(2));
    this.tweens.add({ targets: this.portraitBubble, y: PORTRAIT.y - 38, duration: 450, yoyo: true, repeat: -1 });

    add(this.add.text(TEXT_LEFT, ANSWER_BOX.y + 22, `Q. ${question}`, {
      fontFamily: FONT, fontSize: "15px", color: "#f2c94c", wordWrap: { width: TEXT_WIDTH, useAdvancedWrap: true }, maxLines: 2,
    }));
    this.answerText = add(this.add.text(TEXT_LEFT, ANSWER_BOX.y + 70, "", {
      fontFamily: FONT, fontSize: "16px", color: "#ffffff", lineSpacing: 6, wordWrap: { width: TEXT_WIDTH, useAdvancedWrap: true }, maxLines: 7,
    }));
    add(this.add.text(TEXT_LEFT, NOTICE_Y, t("aiNotice"), { fontFamily: FONT, fontSize: "12px", color: "#a9b6cf" }));
    const closeX = ANSWER_BOX.x + ANSWER_BOX.w - 28 - CLOSE_BUTTON.w;
    const closeY = ANSWER_BOX.y + ANSWER_BOX.h - 22 - CLOSE_BUTTON.h;
        const button = addButton(this, closeX, closeY, CLOSE_BUTTON.w, CLOSE_BUTTON.h, t("aiClose"), () => this.close(), { size: 16, border: COLOR.line });
    [button.g, button.text, button.zone].forEach(add);

    const pageY = ANSWER_BOX.y + ANSWER_BOX.h - 100;

    const prev = addButton(
      this, TEXT_LEFT, pageY, 92, 32, t("aiPrevPage"),
      () => {
        if (this.currentAnswerPage > 0) {
          this.currentAnswerPage--;
          this.showAnswerPage();
        }
      },
      { size: 13, border: COLOR.line }
    );

    const next = addButton(
      this, TEXT_LEFT + 210, pageY, 92, 32,t("aiNextPage"),
      () => {
        if (this.currentAnswerPage < this.answerPages.length - 1) {
          this.currentAnswerPage++;
          this.showAnswerPage();
        }
      },
      { size: 13, border: COLOR.line }
    );

    [prev.g, prev.text, prev.zone, next.g, next.text, next.zone].forEach(add);

    this.prevPageButton = prev;
    this.nextPageButton = next;

    this.pageIndicator = add(this.add.text(
      TEXT_LEFT + 116,
      pageY + 7,
      "",
      { fontFamily: FONT, fontSize: "13px", color: "#f2c94c" }
    ));

    this.setPageButtonVisible(prev, false);
    this.setPageButtonVisible(next, false);
  }
    splitAnswerPages(text) {
    const maxHeight = 158;
    const pages = [];
    const paragraphs = String(text).split("\n");
    let current = "";

    const fits = (value) => {
      const measure = this.add.text(0, 0, value, {
        fontFamily: FONT,
        fontSize: "16px",
        lineSpacing: 6,
        wordWrap: { width: TEXT_WIDTH, useAdvancedWrap: true },
      });

      const height = measure.height;
      measure.destroy();
      return height <= maxHeight;
    };

    for (const paragraph of paragraphs) {
      const words = paragraph.split(/(\s+)/).filter(Boolean);

      if (!words.length) {
        if (current && fits(current + "\n")) current += "\n";
        continue;
      }

      for (const word of words) {
        const candidate = current ? current + word : word.trimStart();

        if (fits(candidate)) {
          current = candidate;
        } else {
          if (current.trim()) pages.push(current.trim());
          current = word.trimStart();

          if (!fits(current)) {
            let part = "";

            for (const char of current) {
              if (part && !fits(part + char)) {
                pages.push(part);
                part = "";
              }
              part += char;
            }

            current = part;
          }
        }
      }

      if (current && fits(current + "\n")) current += "\n";
    }

    if (current.trim()) pages.push(current.trim());

    return pages.length ? pages : [""];
  }
    setPageButtonVisible(button, visible) {
    if (!button) return;
    button.g.setVisible(visible);
    button.text.setVisible(visible);
    button.zone.setVisible(visible);
  }
    showAnswerPage() {
    const page = this.answerPages[this.currentAnswerPage] || "";
    this.answerText.setText(page);

    if (this.pageIndicator) {
      this.pageIndicator.setText(
        `${this.currentAnswerPage + 1} / ${this.answerPages.length}`
      );
    }

    this.setPageButtonVisible(
      this.prevPageButton,
      this.currentAnswerPage > 0
    );

    this.setPageButtonVisible(
      this.nextPageButton,
      this.currentAnswerPage < this.answerPages.length - 1
    );

    const isLastPage =
      this.currentAnswerPage === this.answerPages.length - 1;

    if (this.sourceObjects) {
      this.sourceObjects.forEach((object) => {
        object.setVisible(isLastPage);
        // 출처 쪽이 새로 보인 직후(300ms)에는 링크 누름을 받지 않습니다.
        if (isLastPage) object.linkPress?.arm();
      });
    }
  }
  showLoading(lang) {
    let dots = 0;
    this.answerText.setText(t("aiThinking"));
    this.loading = this.time.addEvent({
      delay: 350,
      loop: true,
      callback: () => {
        dots = (dots + 1) % 4;
        this.answerText.setText(t("aiThinking") + ".".repeat(dots));
      },
    });
  }

  stopLoading() {
    if (this.loading) {
      this.loading.remove();
      this.loading = null;
    }
  }

  // 학사일정 바로 찾기(C03): 어느 학기 기준으로 답했는지(작은 글씨)와 다른 학기 버튼(최대 2개).
  // 버튼을 누르면 그 학기를 붙인 질문(서버가 만든 alternatives[].question)으로 다시 묻습니다. 글자는 Phaser 텍스트로만 넣습니다.
  addTermControls(result, lang) {
    const alternatives = Array.isArray(result.alternatives) ? result.alternatives.slice(0, 2) : [];
    if (result.termBasis?.label && result.mode !== "clarify") {
      const label = lang === "en" ? result.termBasis.labelEn || result.termBasis.label : result.termBasis.label;
      this.answerObjects.push(this.add.text(TEXT_LEFT, TERM_NOTE.y, t("aiTermBasis", { label }), {
        fontFamily: FONT, fontSize: "12px", color: "#9fd0ff", wordWrap: { width: TERM_NOTE.w, useAdvancedWrap: true }, maxLines: 1,
      }));
    }
    alternatives.forEach((alt, i) => {
      if (!alt?.question) return;
      const label = lang === "en" ? String(alt.labelEn || alt.label).replace(/\s*\((?:1st|2nd) semester\)$/, "") : alt.label;
      const x = ALT_BUTTON.x + i * (ALT_BUTTON.w + ALT_BUTTON.gap);
      const button = addButton(this, x, ALT_BUTTON.y, ALT_BUTTON.w, ALT_BUTTON.h, t("aiAltTerm", { label }), () => this.openAnswer(alt.question, this.onClose), { size: 12, border: COLOR.line });
      // 버튼 폭을 넘으면 글자를 줄이고, 그래도 넘으면 학기 이름만 씁니다(휴대폰 가로 화면에서도 넘치지 않게).
      if (button.text.width > ALT_BUTTON.w - 10) button.text.setFontSize(11);
      if (button.text.width > ALT_BUTTON.w - 10) button.text.setText(label);
      [button.g, button.text, button.zone].forEach((o) => this.answerObjects.push(o));
    });
  }

  showResult(question, result, lang) {
    this.stopLoading();
    const messages = {
      none: t("aiNotFound"),
      busy: t("aiBusy"),
      limit: t("aiDailyLimit"),
      // 학사일정 바로 찾기가 어느 학기인지 정하지 못하면 답 없이 학기 버튼만 옵니다(서버 mode "clarify").
      clarify: t("aiWhichSemester"),
    };
    let text = messages[result.mode] || result.answer || t("aiNotFound");
    if (result.mode === "evidence" || result.mode === "local") text = `${t("aiEvidenceOnly")}\n${text}`;
    this.answerPages = this.splitAnswerPages(text);
    this.currentAnswerPage = 0;
    this.showAnswerPage();


    // 글로벌캠퍼스 안내 링크(api/_lib/campusNotice.js, 12/2)는 출처 목록 맨 위 한 줄로 따로 그립니다.
    // 같은 페이지가 일반 출처에 또 있어도 두 줄 다 보여 주고, 일반 출처 3줄(MAX_SOURCES) 몫을 차지하지 않습니다.
    // 학과 교육과정 안내 링크(api/_lib/deptCurriculum.js, 12/5, mode "guide")도 같은 자리에 그립니다.
    const campusLink = (result.sources || []).find((s) => (s?.campus || s?.guide) && s.url && s.title);
    const sources = dedupe((result.sources || []).filter((s) => !s?.campus && !s?.guide)).slice(0, MAX_SOURCES);
    const rows = campusLink ? [campusLink, ...sources] : sources;

    this.sourceObjects = [];

    if (rows.length) {
      this.answerPages.push("");

      const sourceTitle = this.add.text(
        TEXT_LEFT,
        this.answerText.y,
        t("aiSources"),
        {
          fontFamily: FONT,
          fontSize: "15px",
          color: "#f2c94c"
        }
      );

      this.answerObjects.push(sourceTitle);
      this.sourceObjects.push(sourceTitle);

      rows.forEach((source, i) => {
        const link = this.addSourceLink(
          source,
          campusLink ? i - 1 : i,
          this.answerText.y + 36 + i * 30
        );

        this.sourceObjects.push(link);
      });
    }

    this.addTermControls(result, lang);
    if (isReportableAnswer(result)) {
      this.reportTarget = { question, result, lang, requestId: this.requestId };
      this.reportState = "idle";
      this.drawReportControls();
    }

    this.showAnswerPage();
    // 11/24: 이중전공 질문으로 이중전공 퀘스트를 완료하던 기능은 퀘스트 삭제와 함께 뺐습니다.
  }

  // ───── 틀린 내용 제보하기(12/4) ─────
  // 상태: idle(버튼) → confirm(질문 + 네 · 아니요) → sending → done(문구만, 다시 못 누름) · error(문구 + 버튼) · limit(문구만) / 게스트는 guest(문구만)
  // 글자는 Phaser 텍스트로만 넣습니다. 오른쪽 끝을 REPORT_ROW.right에 맞춰 오른쪽부터 채웁니다.
  drawReportControls() {
    const old = this.reportObjects || [];
    old.forEach((o) => o.destroy());
    this.answerObjects = this.answerObjects.filter((o) => !old.includes(o));
    this.reportObjects = [];
    const state = this.reportState;
    if (!state || !this.isOpen || this.mode !== "answer") return;
    const keep = (o) => {
      this.reportObjects.push(o);
      this.answerObjects.push(o);
      return o;
    };
    // 탭 배경을 먼저 만들어 버튼 · 글자 뒤에 깔고, 내용을 오른쪽부터 채운 뒤 그 폭만큼 칠합니다(맵 · 미니맵 위에서도 읽히게).
    const tab = keep(this.add.graphics());
    const buttonY = REPORT_TAB.y + (REPORT_TAB.h - REPORT_TAB.buttonH) / 2;
    let right = REPORT_TAB.right - REPORT_TAB.pad;
    const button = (label, onClick, { w, color } = {}) => {
      const probe = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: "13px" });
      const width = w ?? Math.ceil(probe.width) + 24;
      probe.destroy();
      const b = addButton(this, right - width, buttonY, width, REPORT_TAB.buttonH, label, onClick, { size: 13, color: color ?? "#ffffff" });
      [b.g, b.text, b.zone].forEach(keep);
      right -= width + REPORT_TAB.gap;
      return b;
    };
    const note = (key, color) => {
      const text = keep(
        this.add.text(right - 4, REPORT_TAB.y + REPORT_TAB.h / 2, t(key), { fontFamily: FONT, fontSize: "13px", color }).setOrigin(1, 0.5),
      );
      right -= text.width + 4 + REPORT_TAB.gap;
    };
    if (state === "idle" || state === "error") {
      button(t("answerReport"), () => this.pressReport(), { color: "#ffb4b6" });
      if (state === "error") note("answerReportFail", "#ff8f92");
    } else if (state === "confirm") {
      button(t("answerReportNo"), () => this.setReportState("idle"), { w: REPORT_TAB.noW });
      button(t("answerReportYes"), () => this.submitReport(), { w: REPORT_TAB.yesW });
      note("answerReportConfirm", "#ffffff");
    } else if (state === "sending") note("answerReportSending", "#a9b6cf");
    else if (state === "done") note("answerReportDone", "#9df0ae");
    else if (state === "limit") note("answerReportLimit", "#ff8f92");
    else if (state === "guest") note("answerReportGuest", "#f2c94c");
    const left = right + REPORT_TAB.gap - REPORT_TAB.pad - 4;
    drawPanel(tab, left, REPORT_TAB.y, REPORT_TAB.right - left, REPORT_TAB.h, { border: COLOR.line, fillAlpha: READ_ALPHA });
  }

  setReportState(state) {
    this.reportState = state;
    this.drawReportControls();
  }

  pressReport() {
    this.setReportState(answerReportEntry({ guest: isGuest() }));
  }

  async submitReport() {
    const target = this.reportTarget;
    if (!target || this.reportState !== "confirm") return;
    this.setReportState("sending");
    const { status, body } = await sendAnswerReport(buildAnswerReportPayload(target.question, target.result, target.lang));
    // 기다리는 동안 창을 닫았거나 다른 질문을 했으면 그 답의 제보 결과는 그리지 않습니다.
    if (this.reportTarget !== target || target.requestId !== this.requestId || !this.isOpen) return;
    const message = answerReportResultMessage(status, body);
    const next = { answerReportDone: "done", answerReportLimit: "limit", answerReportGuest: "guest" }[message.key] ?? "error";
    this.setReportState(next);
  }

  // 출처를 누르면 학교 홈페이지 원문을 엽니다(여는 방법은 src/ui/openLink.js).
  addSourceLink(source, index, y) {
    const title = source.title.length > MAX_TITLE ? `${source.title.slice(0, MAX_TITLE)}…` : source.title;
    const collected = formatCollectedAt(source.collectedAt, getLang());
    const suffix = collected ? ` · ${collected}` : "";
    // 글로벌캠퍼스 안내 줄은 인용 번호 · 수집일 없이 "글로벌캠퍼스 기준: 페이지 이름"(같은 글씨 · 색 · 새 탭)
    // 학과 홈페이지 안내 줄은 인용 번호 · 수집일 없이 페이지 이름만("Language & AI융합학부 홈페이지")
    const label = source.campus
      ? t("aiCampusLink", { title })
      : source.guide
        ? title
        : `${(source.refs || [index + 1]).map((n) => `[${n}]`).join("")} ${title}${suffix}`;
    const link = this.add
      .text(TEXT_LEFT, y, `↗ ${label}`, { fontFamily: FONT, fontSize: "14px", color: "#9fd0ff" })
      .setInteractive({ useHandCursor: true });
    link.on("pointerover", () => link.setColor("#ffffff"));
    link.on("pointerout", () => link.setColor("#9fd0ff"));
    // 링크 위에서 누르고 같은 링크 위에서 떼야 열립니다(뗌만으로 열리던 문제, 12/3). 쪽을 넘겨 다시 보일 때는 showAnswerPage가 arm을 부릅니다.
    link.linkPress = bindLink(link, source.url);
    this.answerObjects.push(link);
    return link;
  }

  clearAnswer() {
    this.stopLoading();
    this.answerObjects.forEach((o) => o.destroy());
    this.answerObjects = [];
    this.sourceObjects = [];
    this.reportObjects = [];
    this.reportTarget = null;
    this.reportState = null;
    this.answerPages = [];
    this.currentAnswerPage = 0;
  }

  close() {
    if (this.typing) {
      this.typing.remove();
      this.typing = null;
    }
    this.requestId++;
    this.clearAnswer();
    this.setDialogVisible(false);
    this.isOpen = false;
    this.mode = null;
    const onClose = this.onClose;
    this.onClose = null;
    if (onClose) onClose();
  }
}

// 서버가 반환한 한국 시간 기준 수집일을 화면 언어에 맞게 표시합니다.
function formatCollectedAt(value, lang) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";

  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return "";
  if (date.toISOString().slice(0, 10) !== value) return "";

  const formatted = new Intl.DateTimeFormat(
    lang === "en" ? "en-US" : "ko-KR",
    {
      month: lang === "en" ? "short" : "numeric",
      day: "numeric",
      timeZone: "UTC",
    }
  ).format(date);

  const label = lang === "en"
    ? formatted
    : `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;

  return t("aiCollectedAt").replace("{date}", label);
}

function dedupe(sources) {
  const seen = new Set();
  return sources.filter((s) => s && s.url && !seen.has(s.url) && seen.add(s.url));
}
