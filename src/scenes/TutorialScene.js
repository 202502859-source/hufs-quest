import Phaser from "phaser";
import { isTouchDevice } from "../device.js";
import { BOOTH_TEXTURE, signTexture } from "../gfx/rallyTextures.js";
import { isGuest, session, t } from "../state.js";
import { TUTORIAL_STEPS, createTutorialFlow, markTutorialSeen, paginateLines, tutorialText } from "../tutorial.js";
import { MARGIN } from "../ui/hudLayout.js";
import { CAMERA_ZOOM } from "../ui/firstScreen.js";
import { TUTORIAL_DIALOG, TUTORIAL_SKIP, tutorialCardRect, tutorialDialogRect, tutorialDimRects, tutorialTargetRect } from "../ui/tutorialLayout.js";
import { COLOR, FONT, addButton, addLabel, drawPanel } from "../ui/widgets.js";

/*
 * 첫 접속 튜토리얼(12/2 경험치 개편 3/3). 순서 · 글 · 진행은 src/tutorial.js, 자리 계산은 src/ui/tutorialLayout.js.
 * - 화면을 살짝 어둡게 하고 설명 중인 기능만 밝게 둡니다. 밝은 자리 둘레는 금색 테두리가 깜빡이고 별 조각이 반짝입니다.
 * - 아래쪽 대화창에서 안내 캐릭터(캠퍼스 길잡이)가 한 글자씩 말합니다. 다 나오면 ▼가 깜빡입니다.
 * - 넘기기: PC 스페이스바, 휴대폰 화면 탭. 글이 나오는 중에 누르면 한 번에 다 보여 주고, 한 번 더 누르면 다음.
 *   한 설명이 대화창에 다 안 들어가면 쪽을 나누고 오른쪽 아래에 [→ (다음)] 버튼이 생깁니다.
 * - 오른쪽 위 [건너뛰기]. 끝내거나 건너뛰면 본 기록을 남깁니다(localStorage).
 * - 이 장면이 떠 있는 동안 캠퍼스는 멈춰 있고(이동 · 다른 창 열기 없음) 검색창은 입력이 꺼져 있습니다(CampusScene.openTutorial).
 * 좌표는 HUD와 같은 게임 좌표입니다. 글자는 모두 Phaser 글자로만 넣습니다.
 */
const DIM = { color: 0x060a14, alpha: 0.66 };
const GOLD = 0xf2c94c;
const TYPE_DELAY_MS = 24;
const LINES_PER_PAGE = 3;
const TEXT = { size: 16, lineSpacing: 6 };
const PORTRAIT = { look: "npc-1", scale: 4 };
const STAR_COUNT = 9;

export class TutorialScene extends Phaser.Scene {
  constructor() {
    super("Tutorial");
  }

  // Phaser는 장면을 멈췄다(stop) 다시 띄워도(launch) 같은 객체를 쓰고 create()만 다시 부릅니다.
  // 그래서 이 장면이 쓰는 값은 모두 여기서 새로 만듭니다(앞에 열었을 때의 값이 남지 않게).
  // 닫힘 여부는 장면이 아니라 열 때마다 새로 만드는 진행 상태(this.flow, src/tutorial.js)에 둡니다.
  create({ onClose } = {}) {
    this.onClose = onClose;
    this.box = null;
    this.bodyText = null;
    this.fullText = "";
    this.shown = 0;
    this.guest = isGuest();
    this.touch = isTouchDevice();
    this.pages = new Map(); // 단계 번호 → 쪽 목록(대화창 폭으로 줄을 나눈 뒤 3줄씩)
    this.typing = null;
    this.stepObjects = [];
    this.pageObjects = [];
    this.flow = createTutorialFlow(TUTORIAL_STEPS.length, (index) => this.pagesFor(index).length);

    // 화면 어디를 눌러도 넘어갑니다(버튼은 이 위에 있어 따로 받음).
    this.add.zone(0, 0, this.scale.width, this.scale.height).setOrigin(0).setInteractive().on("pointerdown", () => this.press());
    this.input.keyboard.on("keydown-SPACE", (event) => {
      event.preventDefault?.();
      this.press();
    });
    this.input.keyboard.on("keydown-ENTER", () => this.press());

    this.drawStep();
    // 화면 크기가 바뀌면(휴대폰 회전 · 창 크기) 지금 단계를 새 자리에 다시 그립니다.
    const redraw = () => {
      this.pages.clear();
      this.flow.state.page = Math.min(this.flow.state.page, this.pagesFor(this.flow.state.step).length - 1);
      this.drawStep();
    };
    this.scale.on("resize", redraw);
    this.events.once("shutdown", () => this.scale.off("resize", redraw));
  }

  // HUD가 실제로 그린 자리(미니맵 · 일일 퀘스트 창 접힘 상태 · 방향키)와 캐릭터의 화면 자리
  layoutContext() {
    const hud = this.scene.get("Hud");
    const campus = this.scene.get("Campus");
    const W = this.scale.width;
    const H = this.scale.height;
    let player = null;
    const cam = campus.cameras?.main;
    if (campus.player && cam) {
      const x = (campus.player.x - cam.worldView.x) * cam.zoom;
      const y = (campus.player.y - cam.worldView.y) * cam.zoom;
      // 배율 3 · 그림 그대로일 때 60×76. 캐릭터 그림 배율(campus.view.sprite)과 카메라 배율에 맞춰 같은 비율로(12/3)
      const s = ((campus.view?.sprite ?? 1) * cam.zoom) / CAMERA_ZOOM;
      player = { x: x - 30 * s, y: y - 62 * s, w: 60 * s, h: 76 * s };
    }
    return { W, H, touch: this.touch, displayScale: hud.displayScale?.() ?? 1, guest: this.guest, side: hud.sideLayout(), pad: this.touch ? hud.padRect ?? null : null, player };
  }

  dialogRect(step) {
    const ctx = this.layoutContext();
    return tutorialDialogRect(ctx, tutorialTargetRect(step.target, ctx));
  }
  textWidth(rect) {
    return rect.w - 108 - 24;
  }

  // 한 단계의 쪽 목록. 실제 글꼴로 줄을 나눠(대화창 폭) 3줄씩 묶습니다.
  pagesFor(index) {
    if (this.pages.has(index)) return this.pages.get(index);
    const step = TUTORIAL_STEPS[index];
    const probe = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: `${TEXT.size}px`, lineSpacing: TEXT.lineSpacing, wordWrap: { width: this.textWidth(this.dialogRect(step)), useAdvancedWrap: true } });
    const lines = probe.getWrappedText(tutorialText(step, { guest: this.guest, touch: this.touch }, t));
    probe.destroy();
    const pages = paginateLines(lines, LINES_PER_PAGE);
    this.pages.set(index, pages);
    return pages;
  }

  clear(list) {
    list.forEach((o) => {
      this.tweens.killTweensOf(o);
      o.destroy();
    });
    list.length = 0;
  }

  // 지금 단계를 처음부터 그립니다: 어둡게 덮기 → 밝은 자리 테두리 · 별 → 그림 카드 → 대화창 → 글
  drawStep() {
    this.clear(this.pageObjects);
    this.clear(this.stepObjects);
    const add = (o) => {
      this.stepObjects.push(o);
      return o;
    };
    const { step: index } = this.flow.state;
    const step = TUTORIAL_STEPS[index];
    const ctx = this.layoutContext();
    const { W, H } = ctx;
    const hole = tutorialTargetRect(step.target, ctx);

    // HTML 검색창은 게임 화면 위에 떠 있어 따로 밝기를 맞춥니다(설명 중일 때만 밝게, 입력은 계속 꺼 둠).
    this.scene.get("Campus").searchBar?.setTutorial(step.target === "search" ? "lit" : "dim");

    const dim = add(this.add.graphics());
    dim.fillStyle(DIM.color, DIM.alpha);
    tutorialDimRects({ W, H }, hole).forEach((r) => dim.fillRect(r.x, r.y, r.w, r.h));

    if (step.target === "card") this.drawCard(step.card, tutorialCardRect({ W }), add);
    if (hole) this.drawSpotlight(hole, add);

    // 오른쪽 위 [건너뛰기]
    const skip = addButton(this, W - MARGIN - TUTORIAL_SKIP.w, MARGIN, TUTORIAL_SKIP.w, TUTORIAL_SKIP.h, t("tutSkip"), () => this.finish(), { size: 13, border: COLOR.line, color: "#c9d4e8" });
    [skip.g, skip.text, skip.zone].forEach(add);

    // 대화창: 이름표(캠퍼스 길잡이 · 3/9) + 캐릭터 + 글
    const box = tutorialDialogRect(ctx, hole);
    this.box = box;
    const panel = add(this.add.graphics());
    drawPanel(panel, box.x, box.y, box.w, box.h);
    const name = add(addLabel(this, box.x + 24 + 14, box.y - TUTORIAL_DIALOG.tabH + 7, t("tutGuide"), { size: 15, color: "#f2c94c" }));
    const tab = add(this.add.graphics());
    drawPanel(tab, box.x + 24, box.y - TUTORIAL_DIALOG.tabH, name.width + 28, TUTORIAL_DIALOG.tabH);
    this.children.bringToTop(name);
    // 몇 번째 설명인지(3 / 9): 이름표 오른쪽, 대화창 위 — 글과 겹치지 않게
    add(addLabel(this, box.x + 24 + name.width + 28 + 12, box.y - TUTORIAL_DIALOG.tabH / 2, `${index + 1} / ${TUTORIAL_STEPS.length}`, { size: 13, color: "#ffffff", stroke: "#0a1020", strokeThickness: 4 }).setOrigin(0, 0.5));
    const portrait = add(this.add.image(box.x + 56, box.y + box.h / 2 + 4, PORTRAIT.look, 0).setScale(PORTRAIT.scale));
    this.tweens.add({ targets: portrait, y: portrait.y - 3, duration: 520, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    this.bodyText = add(
      this.add.text(box.x + 108, box.y + 20, "", { fontFamily: FONT, fontSize: `${TEXT.size}px`, color: "#ffffff", lineSpacing: TEXT.lineSpacing, wordWrap: { width: this.textWidth(box), useAdvancedWrap: true } }),
    );
    add(addLabel(this, box.x + 108, box.y + box.h - 28, t(this.touch ? "tutHintTouch" : "tutHintKey"), { size: 11, color: "#7f8ca6" }));
    this.startPage();
  }

  // 밝은 자리 둘레: 금색 테두리가 깜빡이고, 별 조각이 테두리 위 여기저기서 반짝입니다.
  drawSpotlight(hole, add) {
    const frame = add(this.add.graphics());
    frame.lineStyle(3, GOLD, 1).strokeRoundedRect(hole.x, hole.y, hole.w, hole.h, 6);
    frame.lineStyle(1, 0xffffff, 0.7).strokeRoundedRect(hole.x + 3, hole.y + 3, hole.w - 6, hole.h - 6, 4);
    this.tweens.add({ targets: frame, alpha: 0.35, duration: 520, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    const perimeter = () => {
      const p = Math.random() * 2 * (hole.w + hole.h);
      if (p < hole.w) return { x: hole.x + p, y: hole.y };
      if (p < hole.w + hole.h) return { x: hole.x + hole.w, y: hole.y + p - hole.w };
      if (p < hole.w * 2 + hole.h) return { x: hole.x + p - hole.w - hole.h, y: hole.y + hole.h };
      return { x: hole.x, y: hole.y + p - hole.w * 2 - hole.h };
    };
    for (let i = 0; i < STAR_COUNT; i++) {
      const size = i % 3 === 0 ? 3 : 2;
      const star = add(this.add.graphics());
      star.fillStyle(i % 2 ? 0xffffff : GOLD, 1);
      star.fillRect(-size / 2, -size * 1.5, size, size * 3).fillRect(-size * 1.5, -size / 2, size * 3, size);
      const place = () => {
        const at = perimeter();
        star.setPosition(at.x, at.y).setScale(0).setAngle(0);
      };
      place();
      this.tweens.add({ targets: star, scale: 1.2, angle: 45, duration: 320, delay: i * 130, yoyo: true, repeat: -1, repeatDelay: 260 + (i % 4) * 90, ease: "Sine.easeInOut", onRepeat: place });
    }
  }

  // 퀴즈 상자 · 팻말 · 부스는 지금 화면에 없을 수 있어, 가운데 카드에 실제 그림을 크게 보여 줍니다.
  drawCard(kind, rect, add) {
    const panel = add(this.add.graphics());
    drawPanel(panel, rect.x, rect.y, rect.w, rect.h, { border: COLOR.line });
    const fit = (image, maxW, maxH) => image.setScale(Math.max(1, Math.floor(Math.min(maxW / image.width, maxH / image.height))));
    const cy = rect.y + rect.h / 2;
    if (kind === "quiz") {
      const boxImage = add(fit(this.add.image(rect.x + rect.w / 2, cy, "quiz-box"), 96, 96));
      this.tweens.add({ targets: boxImage, y: cy - 5, duration: 480, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      return;
    }
    const sign = signTexture(this, t("signLabel"), { angled: false, mirror: false });
    // 왼쪽 팻말 · 오른쪽 부스(서로 겹치지 않게 카드 폭의 28% · 77% 자리)
    add(fit(this.add.image(rect.x + rect.w * 0.28, cy, sign.key), rect.w * 0.46, rect.h - 36));
    add(fit(this.add.image(rect.x + rect.w * 0.77, cy, BOOTH_TEXTURE), rect.w * 0.36, rect.h - 28));
  }

  // 지금 쪽을 한 글자씩 보여 주기 시작합니다.
  startPage() {
    this.clear(this.pageObjects);
    this.typing?.remove();
    const { step, page } = this.flow.state;
    this.fullText = this.pagesFor(step)[page] ?? "";
    this.shown = 0;
    this.bodyText.setText("");
    this.typing = this.time.addEvent({
      delay: TYPE_DELAY_MS,
      loop: true,
      callback: () => {
        this.shown += 1;
        this.bodyText.setText(this.fullText.slice(0, this.shown));
        if (this.shown >= this.fullText.length) this.reveal();
      },
    });
  }

  // 글을 다 보여 줍니다: ▼가 깜빡이고, 같은 설명에 다음 쪽이 있으면 [→ (다음)] 버튼이 생깁니다.
  reveal() {
    this.typing?.remove();
    this.typing = null;
    this.bodyText.setText(this.fullText);
    this.flow.revealed();
    if (this.pageObjects.length) return;
    const box = this.box;
    const more = this.flow.hasNextPage();
    const markX = box.x + box.w - 30 - (more ? 118 : 0);
    const mark = addLabel(this, markX, box.y + box.h - 34, "▼", { size: 16, color: "#f2c94c" });
    this.tweens.add({ targets: mark, alpha: 0.15, duration: 420, yoyo: true, repeat: -1 });
    this.pageObjects.push(mark);
    if (more) {
      const next = addButton(this, box.x + box.w - 20 - 104, box.y + box.h - 14 - 30, 104, 30, t("tutNext"), () => this.press(), { size: 13, primary: true });
      this.pageObjects.push(next.g, next.text, next.zone);
    }
  }

  // 스페이스 · 화면 탭 · [→ (다음)]
  press() {
    const result = this.flow.press();
    if (result === "reveal") this.reveal();
    else if (result === "page") this.startPage();
    else if (result === "step") this.drawStep();
    else if (result === "done") this.finish();
    // "closed": 이미 닫은 뒤에 늦게 온 입력 — 아무 일도 하지 않음
  }

  // 끝까지 봤거나 건너뛰었을 때: 본 기록을 남기고 닫습니다.
  finish() {
    if (!this.flow.close()) return; // 이미 닫았으면 한 번 더 닫지 않음
    markTutorialSeen(session.mode);
    const onClose = this.onClose;
    this.onClose = null;
    this.typing?.remove();
    this.scene.stop();
    onClose?.();
  }
}
