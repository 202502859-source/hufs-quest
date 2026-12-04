import Phaser from "phaser";
import { applyProgress, getLang, isGuest, onLangChange, session, t } from "../state.js";
import { SHOW_OUT_OF_SCOPE } from "../data/features.js";
import { WORLD } from "../data/world.js";
import { MAP_VARIANT } from "../data/campusV2.js";
import { splitTwoLines } from "../data/buildingLabels.js";
import { overviewInfo, overviewTexture, placeName, trackedDestination } from "../ui/campusMap.js";
import { isTouchDevice, onTouchDetected } from "../device.js";
import { onDeadlinesChange, urgentCount } from "../data/deadlinesApi.js";
import { COLOR, addButton, addLabel, addLangButtons, drawPanel } from "../ui/widgets.js";
import { NOTICE_SHOW_MS, demoNoticeEnabled, mergeNotices, rewardNoticeText, startRewardNoticeWatch } from "../data/rewardNotices.js";
import { PROGRESS_MODE, getProgress } from "../data/progressApi.js";
import { addNoticeToast } from "../ui/noticeToast.js";
import { MAP_REPORT_REWARD_EXP, STAMP_RALLY_REWARD } from "../../shared/progressRules.js";
import { STAMP_RALLY_STOPS } from "../../shared/stampRally.js";
import { STAMP_TOTAL, dailyState, nextStop, refreshDailyIfNewDay, retryRallyComplete } from "../dailyQuests.js";
import { buildingInfo } from "../data/buildingInfo.js";
import { MIN_HIT_CSS, DAILY_BODY_ALPHA, DAILY_FONT, DAILY_TAB_ALPHA, DAILY_TEXT_ALPHA, DAILY_TEXT_STROKE, GUEST_LOGIN, GUEST_TEXT, HUD_BUTTON, MARGIN, STATUS_PANEL, STATUS_STUDENT, canGoToLogin, SIDE_BUTTON, attendButtonRect, helpButtonRect, guestLoginRect, guestLoginTouchRect, MINIMAP_BUTTON_FONT, MINIMAP_PAD, hudSideLayout, loadDailyCollapsed, saveDailyCollapsed } from "../ui/hudLayout.js";
import { PANEL, PIXEL_FONT, PIXEL_FONT_SMALL, TEXT } from "../ui/theme.js";
import { padLayout, touchSize, controlSwitchLayout } from "../ui/firstScreen.js";
import { CONTROL_MODE, JOYSTICK_STYLE, loadControlMode, saveControlMode, nextControlMode, joystickInput } from "../ui/mobileControls.js";
import { addConfetti, addStampMark, addStampSlot } from "../ui/stampMark.js";
import { STREAK_BURST_MS, addStreakBurst } from "../ui/streakBurst.js";
import { SMALL_TOAST_LABELS, stampRewardText } from "../rewardText.js";
import { BOOTH_DOT, DAILY_LEGEND, HERE_COLOR, QUIZ_DOT, QUIZ_DOT_RADIUS, boothLegendK, drawBoothDot, drawQuizDot } from "../ui/quizDot.js";

// 미니맵 · 일일 퀘스트 창 자리는 src/ui/hudLayout.js hudSideLayout(11/27: 오른쪽 위, 미니맵 PC 232px · 휴대폰 194px).
// 휴대폰 방향키 자리는 src/ui/firstScreen.js padLayout(왼쪽 위 상태창의 가로 정중앙 x에 맞춤).
// 미니맵 건물명: 스탬프 랠리 4곳과 시연 동선 건물을 먼저 놓고, 나머지는 넓은 건물 순. 다른 이름표와 겹치면 숨깁니다.
const MINIMAP_LABEL_FIRST = ["library", "union", "main", "humanities", "gatehouse", "cyber", "flc", "club"];
const DAILY_ANIM_MS = 200; // 일일 퀘스트 창 접기 · 펴기
const DAILY_CHECK_MS = 30_000; // 한국 시간 자정을 넘겼는지 확인하는 간격(1분 안에 도장 · 카운트가 0으로)
const BOOTH_BLINK_MS = 2500; // 다음 부스 위치 깜빡임
const DAILY_TOAST = { stamp: 14, complete: 16 }; // 스탬프 획득 · 완주 알림 글자(보상 알림 20px보다 작게)
const PAD_ALPHA = 0.55;
const REWARD_TOAST_MS = 2500;
const PLANNER_LINE_GAP = 4;
// 오른쪽 아래 아이콘 버튼 줄(마감 공지). PC는 아이콘 아래에 단축키를 쓰므로 바닥 여백이 더 큽니다.

// 게임 화면 위에 고정으로 그리는 정보 화면입니다. 카메라 확대의 영향을 받지 않습니다.
export class HudScene extends Phaser.Scene {
  constructor() {
    super("Hud");
  }

  create() {
    this.dirty = true;
    this.controlMode = loadControlMode();
    this.padPointerId = null;
    this.joystickKnob = null;
    this.padCenter = null;
    // 로그아웃하면 이 장면이 멈추므로, 언어 변경 알림도 함께 해제합니다.
    const offLang = onLangChange(() => {
      this.dirty = true;
    });
    this.events.once("shutdown", offLang);
    // 미니게임에서 돌아오면 바뀐 경험치와 완료 표시를 다시 그립니다.
    this.events.on("wake", () => {
      this.dirty = true;
    });
    onTouchDetected(() => {
      this.dirty = true;
    });
    // 마감 임박 공지가 새로 계산되면 아이콘의 배지와 깜빡임을 다시 그립니다.
    onDeadlinesChange(() => {
      this.dirty = true;
    });
    // 지도 신고 보상 알림(팀 확인 → 경험치): 재학생이면 캠퍼스에 들어오자마자 한 번(접속 안 했을 때 확인된 것),
    // 그 뒤에는 접속 중 주기적으로 확인합니다(src/data/rewardNotices.js). 로그아웃하면 멈춥니다.
    this.notice = null;
    if (session.mode === "student") {
      const stopNotices = startRewardNoticeWatch((notice) => this.queueRewardNotice(notice));
      this.events.once("shutdown", stopNotices);
    }
    // 화면 확인용 예시 알림(?demoNotice=map, 서버 안 부름)
    if (demoNoticeEnabled()) {
      this.time.delayedCall(1200, () => this.queueRewardNotice({ count: 1, exp: MAP_REPORT_REWARD_EXP }, { demo: true }));
    }
    // 화면이 회전하거나 크기가 바뀌면 터치 버튼 크기를 다시 계산합니다.
    this.scale.on("resize", () => {
      this.dirty = true;
    });
    // 일일 퀘스트 창: 접힘 상태를 기억합니다(첫 방문은 펼침).
    this.dailyCollapsed = loadDailyCollapsed();
    this.dailyOpening = false;
    this.dailySignature = "";
    this.stampAnim = null;
    this.boothBlinkUntil = 0;
    // 게임을 켜 둔 채 한국 시간 자정을 넘기면 도장 · 일일 퀴즈 카운트를 0으로(재학생은 진행 상태를 다시 불러옴).
    this.time.addEvent({
      delay: DAILY_CHECK_MS,
      loop: true,
      callback: () =>
        refreshDailyIfNewDay()
          // 스탬프 4곳을 다 모았는데 완주 저장이 실패했던 경우(네트워크 오류 등) 여기서 다시 요청합니다.
          .then((changed) => retryRallyComplete().then((retried) => changed || retried))
          .then((changed) => {
            if (changed) this.dirty = true;
          }),
    });
    const releasePad = () => this.setPadDirection(0, 0, null);
    const releasePointer = (pointer) => {
      if (pointer.id === this.padPointerId) releasePad();
    };
    this.input.on("pointerup", releasePointer);
    this.input.on("pointerupoutside", releasePointer);
    this.input.on("pointermove", (pointer) => {
      if (pointer.id !== this.padPointerId || !this.padCenter) return;
      if (!pointer.isDown || !this.canUseMovePad()) {
        releasePad();
        return;
      }
      this.updatePadFromPointer(pointer);
    });
    this.game.events.on("blur", releasePad);
    this.game.canvas.addEventListener("touchcancel", releasePad);
    this.game.canvas.addEventListener("pointercancel", releasePad);
    this.events.on("sleep", releasePad);
    this.events.on("pause", releasePad);
    this.events.once("shutdown", () => {
      releasePad();
      this.game.events.off("blur", releasePad);
      this.game.canvas.removeEventListener("touchcancel", releasePad);
      this.game.canvas.removeEventListener("pointercancel", releasePad);
      this.events.off("sleep", releasePad);
      this.events.off("pause", releasePad);
      this.input.off("pointerup", releasePointer);
      this.input.off("pointerupoutside", releasePointer);
      this.joystickKnob = null;
      this.padCenter = null;
    });
  }

  // 버튼을 누르는 중에 지우지 않도록 언어 변경은 다음 프레임에 다시 그립니다.
  update() {
    if (session.trackedQuest !== this.renderedQuest || session.completed.size !== this.renderedDone) this.dirty = true;
    if (this.dailySignature !== this.dailySignatureNow()) this.dirty = true;
    if (this.dirty) this.render();
    this.moveMinimapMarker();
    this.updateBoothBlink();
    this.drawQuizDots();
    this.updateTalkControls();
    this.updateDestinationPointer();
    this.updatePlannerButton();
  }

  // 목적지가 화면 밖에 있으면 그쪽을 가리키는 화살표와 건물 이름을 보여 줍니다.
  renderDestinationPointer() {
    this.pointer = this.add.triangle(0, 0, 0, 0, 30, 15, 0, 30, 0xff5a5f).setStrokeStyle(3, 0x7a1216).setVisible(false);
    this.pointerLabel = addLabel(this, 0, 0, "", {
      size: 13,
      backgroundColor: "#7a1216",
      padding: { x: 4, y: 2 },
    }).setOrigin(0.5).setVisible(false);
  }

  updateDestinationPointer() {
    if (!this.pointer) return;
    const campus = this.scene.get("Campus");
    const destination = trackedDestination();
    const camera = campus.cameras?.main;
    const offscreen = destination && campus.player && !camera.worldView.contains(destination.worldX, destination.worldY);
    const showing = Boolean(offscreen && !campus.dialog?.isOpen);
    this.pointer.setVisible(showing);
    this.pointerLabel.setVisible(showing);
    if (!showing) return;
    const angle = Phaser.Math.Angle.Between(campus.player.x, campus.player.y, destination.worldX, destination.worldY);
    // 화면 가운데가 아니라 플레이어가 화면에 그려진 자리 기준(첫 화면 카메라 오프셋으로 플레이어가 가운데가 아닐 수 있음)
    const px = (campus.player.x - camera.worldView.x) * camera.zoom;
    const py = (campus.player.y - camera.worldView.y) * camera.zoom;
    const x = px + Math.cos(angle) * 120;
    const y = py + Math.sin(angle) * 95;
    this.pointer.setPosition(x, y).setRotation(angle);
    this.pointerLabel.setPosition(x, y + (Math.sin(angle) > 0 ? -30 : 30)).setText(placeName(destination.building));
  }

  // 게임 화면을 실제 화면에 줄여 보여 주는 배율(css 폭 / 게임 폭)
  displayScale() {
    return this.game.canvas.getBoundingClientRect().width / this.scale.width || 1;
  }

  // 게임 화면이 확대·축소되어도 실제 크기가 최소 터치 크기 이상이 되는 게임 안 크기를 구합니다(src/ui/firstScreen.js).
  touchSize(minimum) {
    return touchSize(minimum, this.displayScale());
  }

  // 터치 기기에서만 방향 패드를 보여 줍니다. (건물 NPC를 없애 대화하기 버튼과 안내 문구는 쓰지 않습니다.)
  renderTalkControls() {
    this.pad = null;
    this.padRect = null;
    this.padCenter = null;
    this.joystickKnob = null;
    this.controlSwitch = null;
    this.controlSwitchRect = null;
    if (!isTouchDevice()) return;
    if (this.controlMode === CONTROL_MODE.JOYSTICK) {
      this.renderJoystick();
    } else {
      this.renderPad();
    }
    this.renderControlSwitch();
  }

  renderControlSwitch() {
    const rect = controlSwitchLayout({
      W: this.scale.width,
      H: this.scale.height,
      touch: isTouchDevice(),
      displayScale: this.displayScale(),
    });
    if (!rect) return;

    const next = nextControlMode(this.controlMode);
    const label = t(
      next === CONTROL_MODE.JOYSTICK
        ? "switchToJoystick"
        : "switchToDpad"
    );

    const button = addButton(
      this,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      label,
      () => this.toggleControlMode(),
      { size: 13 }
    );

    button.g.setAlpha(0.75);
    this.controlSwitchRect = rect;
    this.controlSwitch = [button.g, button.text, button.zone];
  }

  toggleControlMode() {
    if (!this.canUseMovePad()) return;

    this.setPadDirection(0, 0, null);

    this.controlMode = nextControlMode(this.controlMode);
    saveControlMode(this.controlMode);

    this.dirty = true;
  }

  canUseMovePad() {
    const campus = this.scene.get("Campus");
    return Boolean(
      campus?.player &&
      campus?.dialog &&
      !campus.loggingOut &&
      !campus.scene.isPaused() &&
      !campus.anyOverlayOpen() &&
      this.input.enabled
    );
  }

  bindMovePad(zone) {
    zone.on("pointerdown", (pointer) => {
      if (!this.canUseMovePad()) return;
      if (this.padPointerId != null) return;
      this.padPointerId = pointer.id;
      this.updatePadFromPointer(pointer);
    });
  }

  renderJoystick() {
    const layout = padLayout({
      W: this.scale.width,
      H: this.scale.height,
      touch: true,
      displayScale: this.displayScale(),
    });
    const { x, y } = layout.center;
    const radius = layout.pad.w / 2;
    const style = JOYSTICK_STYLE;

    this.padRect = layout.pad;
    this.padCenter = { x, y, radius };

    const base = this.add.graphics();
    base.fillStyle(COLOR.fill, style.baseAlpha);
    base.fillCircle(x, y, radius);
    base.lineStyle(1.5, 0xffffff, style.borderAlpha);
    base.strokeCircle(x, y, radius - 1);
    base.lineStyle(1, 0xffffff, style.innerBorderAlpha);
    base.strokeCircle(x, y, radius * 0.68);

    const knob = this.add.circle(
      x, y,
      radius * style.knobRadiusRatio,
      COLOR.fill,
      style.knobAlpha
    );
    knob.setStrokeStyle(1.5, 0xffffff, 0.6);
    this.joystickKnob = knob;

    const zone = this.add.zone(
      layout.zone.x,
      layout.zone.y,
      layout.zone.w,
      layout.zone.h
    ).setOrigin(0).setInteractive();

    this.bindMovePad(zone);
    this.pad = [base, knob, zone];
  }

  // 터치 기기에서 캐릭터를 움직이는 방향 패드입니다.
  // 자리는 src/ui/firstScreen.js padLayout: 정중앙 x = 왼쪽 위 상태창의 가로 정중앙 x(고정, 플레이어를 따라가지 않음),
  // 세로는 아래에서 MARGIN + PAD_LIFT 위. 누르는 범위도 패드 가운데 기준이고, 첫 화면의 안내원 · 정문 · HUD를 피해 잘라 냅니다.
  renderPad() {
    // 보이는 패드는 작고 반투명하게 그리되, 누르는 범위는 넓게 둡니다. 작아져도 손가락으로 조작하기 쉽게 하기 위해서입니다.
    const layout = padLayout({ W: this.scale.width, H: this.scale.height, touch: true, displayScale: this.displayScale() });
    const { cell } = layout;
    const left = layout.pad.x;
    const top = layout.pad.y;
    this.padRect = layout.pad;
    const graphics = this.add.graphics().setAlpha(PAD_ALPHA);
    // 동일한 삼각형을 회전시켜 네 방향 아이콘의 크기와 모양을 통일합니다.
    const arrowSize = cell * 0.4;
    const half = arrowSize / 2;

    const labels = [
      [0, 1, 0],
      [270, 0, 1],
      [90, 2, 1],
      [180, 1, 2],
    ].map(([angle, col, row]) => {
      drawPanel(graphics, left + col * cell, top + row * cell, cell, cell, { border: COLOR.line });

      const cx = left + (col + 0.5) * cell;
      const cy = top + (row + 0.5) * cell;

      return this.add.triangle(
        cx, cy,
        half, 0,
        0, arrowSize,
        arrowSize, arrowSize,
        0xffffff
      )
        .setOrigin(0.5)
        .setAngle(angle)
        .setAlpha(PAD_ALPHA);
    });

    this.padCenter = { x: layout.center.x, y: layout.center.y, deadZone: cell * 0.3 };
    const zone = this.add.zone(layout.zone.x, layout.zone.y, layout.zone.w, layout.zone.h).setOrigin(0).setInteractive();
    this.bindMovePad(zone);
    this.pad = [graphics, ...labels, zone];
  }

  // 패드 가운데를 기준으로 손가락이 있는 방향으로 움직입니다. 누른 채 밀어서 방향을 바꿀 수 있습니다.
  updatePadFromPointer(pointer) {
    const dx = pointer.x - this.padCenter.x;
    const dy = pointer.y - this.padCenter.y;
    if (this.controlMode === CONTROL_MODE.JOYSTICK) {
      const result = joystickInput(dx, dy, this.padCenter.radius);
      this.joystickKnob?.setPosition(
        this.padCenter.x + result.knobX,
        this.padCenter.y + result.knobY
      );
      this.joystickKnob?.setFillStyle(
        COLOR.fill,
        result.active
          ? JOYSTICK_STYLE.activeKnobAlpha
          : JOYSTICK_STYLE.knobAlpha
      );
      this.setPadDirection(result.x, result.y, pointer.id);
      return;
    }
    if (Math.hypot(dx, dy) < this.padCenter.deadZone) {
      this.setPadDirection(0, 0, pointer.id);
    } else if (Math.abs(dx) > Math.abs(dy)) {
      this.setPadDirection(Math.sign(dx), 0, pointer.id);
    } else {
      this.setPadDirection(0, Math.sign(dy), pointer.id);
    }
  }

  // 받은 보상(퀴즈·퀘스트·출석·미니게임)을 캠퍼스 화면에서 잠깐 알립니다.
  // 레벨이 올랐으면 그 아래에 "레벨 업! Lv.N"을 한 번만 띄웁니다(여러 레벨이 한 번에 올라도 마지막 레벨만).
  showRewardToast() {
    const reward = session.pendingReward;
    const levelUp = session.pendingLevelUp;
    session.pendingReward = null;
    session.pendingLevelUp = null;
    // 휴대폰은 위쪽 HTML 검색창이 커서 알림을 조금 아래에 띄웁니다(가려지지 않게).
    const y = isTouchDevice() ? 110 : 74;
    if (reward && (reward.exp || reward.points)) {
      // 퀴즈처럼 포인트 없이 경험치만 받은 경우에는 "+0 포인트"를 빼고 보여 줍니다.
      const parts = [reward.exp && `+${reward.exp} EXP`, reward.points && `+${reward.points} ${t("points")}`].filter(Boolean);
      // 일일 퀘스트 알림(랠리 완주)은 조금 작게 띄웁니다. 출석 알림은 vars({ day, base, bonus })로 문구를 채웁니다.
      // 12/2: 퀴즈 · 검색 알림은 "오늘 퀴즈 2/5문제"까지 적어 길어져 같이 작게 띄웁니다(src/rewardText.js SMALL_TOAST_LABELS).
      const daily = SMALL_TOAST_LABELS.includes(reward.label);
      this.showToast(reward.label ? t(reward.label, { ...reward, ...reward.vars }) : parts.join(", "), daily ? { y, size: DAILY_TOAST.complete } : { y });
    }
    if (levelUp) this.showToast(t("levelUp", { level: levelUp }), { y: y + 50, size: 24 });
    // 퀴즈 창을 응답보다 먼저 닫았을 때의 연속 정답 연출(평소에는 퀴즈 창 위에 뜸)
    if (session.pendingStreak) {
      this.streakBurst = { ...session.pendingStreak, until: this.time.now + STREAK_BURST_MS };
      session.pendingStreak = null;
      this.drawStreakBurst();
    }
  }

  // 화면 가운데의 연속 정답 연출. 누를 수 있는 것이 없어 조작을 막지 않습니다. render로 지워져도 다시 그리지는 않습니다(2초짜리 연출).
  drawStreakBurst() {
    const burst = this.streakBurst;
    if (!burst || burst.until <= this.time.now) return;
    addStreakBurst(this, this.scale.width / 2, this.scale.height / 2, { label: t("quizStreakLabel"), streak: burst.streak, exp: burst.exp });
    this.streakBurst = null;
  }

  // 화면 위쪽 가운데에 잠깐 문구를 띄웁니다. error면 빨간색입니다.
  // HUD를 다시 그리면(render) 화면 요소가 모두 지워지므로, 아직 보여 줄 시간이 남은 알림은 기억해 두었다가 다시 띄웁니다.
  showToast(text, { error = false, y = 74, size = 20 } = {}, until = this.time.now + REWARD_TOAST_MS) {
    this.toasts = (this.toasts ?? []).filter((x) => x.until > this.time.now);
    if (!this.toasts.some((x) => x.text === text && x.y === y)) this.toasts.push({ text, error, y, size, until });
    // 둥근 알약 모양 바탕(12/3) + 글자. 크기는 예전(글자 + 안쪽 여백 14 · 8)과 같습니다.
    const label = addLabel(this, 0, 0, text, { size, color: error ? "#ffffff" : TEXT.onAccent, fontStyle: "700" }).setOrigin(0.5);
    const tw = label.width + 28;
    const th = label.height + 16;
    const bg = this.add.graphics();
    bg.fillStyle(PANEL.shadow, 0.25).fillRoundedRect(-tw / 2, -th / 2 + 3, tw, th, th / 2);
    bg.fillStyle(error ? 0xb3261e : PANEL.accent, 1).fillRoundedRect(-tw / 2, -th / 2, tw, th, th / 2);
    const toast = this.add.container(this.scale.width / 2, y, [bg, label]);
    this.tweens.add({
      targets: toast,
      alpha: 0,
      delay: Math.max(0, until - this.time.now),
      duration: 400,
      onComplete: () => toast.destroy(),
    });
  }

  // 지도 신고 보상 알림을 받습니다. 이미 떠 있는 알림이 있으면 건수 · 경험치를 합쳐 다시 2초 띄웁니다.
  // 진짜 진행 저장이면 서버의 새 경험치를 받아 상태창을 고칩니다(레벨이 오르면 기존 "레벨 업!" 알림도 뜸).
  queueRewardNotice(notice, { demo = false } = {}) {
    const active = this.notice && this.notice.until > this.time.now ? this.notice : null;
    this.notice = { ...mergeNotices(active, notice), until: this.time.now + NOTICE_SHOW_MS };
    this.drawRewardNotice();
    if (!demo && session.mode === "student" && PROGRESS_MODE === "real") {
      getProgress()
        .then(({ progress }) => {
          applyProgress(progress);
          this.dirty = true;
        })
        .catch(() => {});
    }
  }

  // 화면 아래 가운데에 작은 알림("+20 EXP" 칩 + 문구, 시설 소개 말풍선과 같은 모양)을 그립니다. render 뒤에도 남은 시간만큼 다시 그립니다.
  drawRewardNotice() {
    this.noticeToast?.destroy();
    this.noticeToast = null;
    if (!this.notice || this.notice.until <= this.time.now) return;
    const { key, vars, chip } = rewardNoticeText(this.notice);
    const toast = addNoticeToast(this, this.scale.width / 2, this.scale.height - 16, chip, t(key, vars)).setDepth(50);
    // 왼쪽 아래 방향키(휴대폰) · 오른쪽 아래 버튼 줄과 겹치지 않게, 너무 길면 가운데 폭 안으로 줄입니다.
    const W = this.scale.width;
    const leftLimit = Math.max(
      this.pad && this.padRect ? this.padRect.x + this.padRect.w + MARGIN : MARGIN,
      this.controlSwitchRect
        ? this.controlSwitchRect.x + this.controlSwitchRect.w + MARGIN
        : MARGIN
    );
    const rightLimit = (this.hudButtonsLeft ?? W) - MARGIN;
    const maxWidth = 2 * Math.min(W / 2 - leftLimit, rightLimit - W / 2);
    if (maxWidth > 0 && toast.width > maxWidth) {
      toast.setScale(maxWidth / toast.width);
    }
    this.noticeToast = toast;
    this.tweens.add({
      targets: toast,
      alpha: 0,
      delay: Math.max(0, this.notice.until - this.time.now),
      duration: 400,
      onComplete: () => {
        toast.destroy();
        if (this.noticeToast === toast) this.noticeToast = null;
      },
    });
  }

  // render 뒤에 아직 남은 알림을 다시 띄웁니다.
  restoreToasts() {
    const now = this.time.now;
    (this.toasts ?? []).filter((x) => x.until > now).forEach(({ text, error, y, size, until }) => this.showToast(text, { error, y, size }, until));
  }

  setPadDirection(dx, dy, pointerId) {
    this.padPointerId = pointerId;
    const campus = this.scene.get("Campus");
    if (campus) campus.touchMove = { x: dx, y: dy };
    if (pointerId == null && this.joystickKnob?.scene && this.padCenter) {
      this.joystickKnob.setPosition(this.padCenter.x, this.padCenter.y);
      this.joystickKnob.setFillStyle(COLOR.fill, JOYSTICK_STYLE.knobAlpha);
    }
  }

  updateTalkControls() {
    const campus = this.scene.get("Campus");
    if (!campus.dialog || !campus.player) return;
    const dialogOpen = Boolean(campus.dialog.isOpen);
    this.pad?.forEach((o) => o.setVisible(!dialogOpen));
    this.controlSwitch?.forEach((o) => o.setVisible(!dialogOpen));
    // 패드를 누른 채 답변 창이 열리면 창이 닫힌 뒤 저절로 걷지 않게 합니다.
    if (this.padPointerId != null && !this.canUseMovePad()) this.setPadDirection(0, 0, null);
  }

  // 오른쪽 위(미니맵 + 일일 퀘스트 창) 자리 계산(src/ui/hudLayout.js hudSideLayout). 접힌 탭 너비는 제목 글자 너비로 정합니다.
  sideLayout() {
    const info = overviewInfo();
    const probe = addLabel(this, 0, 0, `◀ ${t("dailyTitle")}`, { size: DAILY_FONT.title, fontFamily: PIXEL_FONT });
    const tabWidth = Math.ceil(probe.width) + 20;
    probe.destroy();
    return hudSideLayout({
      W: this.scale.width,
      H: this.scale.height,
      touch: isTouchDevice(),
      guest: isGuest(),
      collapsed: this.dailyCollapsed,
      displayScale: this.displayScale(),
      mapAspect: info.height / info.width,
      tabWidth,
    });
  }

  dailySignatureNow() {
    const d = session.daily;
    return `${d.date}|${d.stamps.join(",")}|${d.quizCorrect}|${d.rallyDone}|${(d.locked ?? []).join(",")}|${session.mode}`;
  }

  /*
   * 일일 퀘스트 창(미니맵 바로 아래, 오른쪽 선을 미니맵과 맞춤). 제목 줄을 누르면 접히거나 펴집니다.
   * 접힘: 오른쪽 끝에 붙은 탭 "◀ 일일 퀘스트". 펼침: 오른쪽 선은 그대로, 왼쪽으로 열림(0.2초), 제목 "▶ 일일 퀘스트"(누르면 오른쪽으로 접힘).
   * 내용: (1) 스탬프 랠리 — 도장 4칸 + "다음: 본관"(완주하면 "완주! +50 EXP") (2) 일일 퀴즈 — "맞춘 정답: 0/5개"(목표 DAILY_QUIZ_GOAL개면 "완료! 보너스 +50 EXP")
   * 줄을 누르면 상세 창(4곳 체크 목록)이 열리고, 닫으면 미니맵에서 다음 부스가 깜빡입니다.
   */
  renderDailyPanel(layout) {
    const { x, y, w, h, tabH, rows, right } = layout;
    const lang = getLang();
    const daily = dailyState();
    this.dailySignature = this.dailySignatureNow();
    const collapsed = this.dailyCollapsed;

    if (collapsed) {
      // 접힘: 미니맵 아래 오른쪽 끝에 붙은 제목 탭만
      const tab = this.add.graphics();
      const title = addLabel(this, right - 10, y + tabH / 2, `◀ ${t("dailyTitle")}`, { size: DAILY_FONT.title, color: "#f2c94c", fontFamily: PIXEL_FONT }).setOrigin(1, 0.5);
      const tabW = Math.ceil(title.width) + 20;
      drawPanel(tab, right - tabW, y, tabW, tabH, { border: COLOR.line });
      this.children.bringToTop(title);
      // 12/3 베타 피드백: 터치 기기는 누르는 칸을 아래로 넓혀 실제 화면 44px 이상(아래쪽엔 누르는 것이 없음, 보이는 탭은 그대로)
      const tabHit = isTouchDevice() ? Math.max(tabH, Math.ceil(MIN_HIT_CSS / this.displayScale())) : tabH;
      const tabZone = this.add.zone(right - tabW, y, tabW, tabHit).setOrigin(0).setInteractive({ useHandCursor: true });
      tabZone.on("pointerdown", () => this.toggleDailyPanel());
      this.dailyBody = null;
      return;
    }

    // 펼친 창: 오른쪽 선을 기준점으로 왼쪽으로 열리도록, 컨테이너를 오른쪽 끝에 두고 안쪽 그림을 왼쪽(−w)에 그립니다(scaleX).
    // 제목 탭은 불투명, 그 아래 본문 바탕만 반투명(DAILY_BODY_ALPHA) — 뒤의 맵이 비쳐 보입니다. 글자 · 도장은 불투명 그대로.
    const body = this.add.container(right, y);
    const g = this.add.graphics();
    const bodyH = h - tabH;
    // 본문 바탕: 반투명 남색 + 둥근 모서리 + 얇은 테두리(12/3, 예전: 4px 계단 테두리 · 그림자)
    // (예전에는 테두리 색 위에 바탕을 겹쳐 칠해 더 짙었으므로, 같은 짙기가 되게 어두운 바탕을 한 겹 먼저 깝니다.)
    g.fillStyle(0x10182a, DAILY_BODY_ALPHA).fillRoundedRect(-w, tabH + 2, w, bodyH - 2, 8);
    g.fillStyle(COLOR.fill, DAILY_BODY_ALPHA).fillRoundedRect(-w, tabH + 2, w, bodyH - 2, 8);
    g.lineStyle(1.5, COLOR.line, 0.5).strokeRoundedRect(-w + 0.75, tabH + 2.75, w - 1.5, bodyH - 3.5, 7);
    drawPanel(g, -w, 0, w, tabH, { border: COLOR.line, alpha: DAILY_TAB_ALPHA });
    body.add(g);
    // 맵 위에서도 읽히게 본문 글자에 1px 어두운 테두리(Phaser strokeThickness는 안팎 합이라 2배)
    const stroke = { stroke: DAILY_TEXT_STROKE.color, strokeThickness: DAILY_TEXT_STROKE.px * 2 };
    const put = (px, py, text, style) => {
      const label = addLabel(this, px - w, py, text, { fontFamily: PIXEL_FONT, ...stroke, ...style }).setAlpha(DAILY_TEXT_ALPHA);
      body.add(label);
      return label;
    };
    put(10, tabH / 2, `▶ ${t("dailyTitle")}`, { size: DAILY_FONT.title, color: "#f2c94c", strokeThickness: 0 }).setOrigin(0, 0.5);
    const tabZone = this.add.zone(x, y, w, tabH).setOrigin(0).setInteractive({ useHandCursor: true });
    tabZone.on("pointerdown", () => this.toggleDailyPanel());
    const guest = isGuest();
    const done = daily.rallyDone || daily.stamps.length >= STAMP_TOTAL;

    // 범례(12/2 19차): 줄 이름 옆에 지도(미니맵)와 같은 표식을 하나씩 — 스탬프 랠리 = 부스 점(빨간 원), 일일 퀴즈 = 노란 원. 미니맵과 같은 함수.
    // 부스 점은 미니맵 것의 1.5배(12/2 23시), 줄 글자 높이를 넘지 않게.
    const legend = this.add.graphics().setAlpha(DAILY_TEXT_ALPHA);
    body.add(legend);
    const dotK = this.minimap?.dot ?? layout.dot ?? 1;
    const legendAt = (label, half) => ({ x: Math.round(label.x + label.width + DAILY_LEGEND.gap + half), y: Math.round(label.y + label.height / 2) });
    const rallyLabel = put(rows.rallyLabel.x, rows.rallyLabel.y, t("dailyRally"), { size: DAILY_FONT.row, color: "#ffffff" });
    const boothK = boothLegendK(dotK, rallyLabel.height);
    const rallyMark = legendAt(rallyLabel, BOOTH_DOT.radius * boothK);
    drawBoothDot(legend, rallyMark.x, rallyMark.y, boothK);
    const next = nextStop();
    const nextInfo = next ? buildingInfo(next) : null;
    const nextText = done
      ? guest
        ? t("dailyRallyDoneGuest")
        : t("dailyRallyDone", { exp: STAMP_RALLY_REWARD.exp })
      : t("dailyRallyNext", { place: rows.shortNext ? STAMP_RALLY_STOPS.find((s) => s.buildingId === next).label[lang] : (lang === "en" ? nextInfo.nameEn : null) ?? nextInfo.name });
    put(rows.next.x, rows.next.y, nextText, { size: DAILY_FONT.small, color: done ? "#9df0ae" : "#a9b6cf" });

    // 도장 4칸: 빈 칸은 점선 원, 받은 곳은 빨간 도장(방금 받은 곳은 찍히는 연출)
    const { radius, gap } = rows.stamps;
    STAMP_RALLY_STOPS.forEach((stop, i) => {
      const cx = rows.stamps.x + i * (radius * 2 + gap);
      const cy = rows.stamps.y;
      body.add(addStampSlot(this, cx - w, cy, radius));
      if (!daily.stamps.includes(stop.buildingId)) return;
      const animate = this.stampAnim?.id === stop.buildingId && this.stampAnim.until > this.time.now;
      body.add(addStampMark(this, cx - w, cy, radius, stop.label[lang], { animate, seed: stop.buildingId }));
    });
    this.stampAnim = null;

    const quizLabel = put(rows.quizLabel.x, rows.quizLabel.y, t("dailyQuiz"), { size: DAILY_FONT.row, color: "#ffffff" });
    const quizMark = legendAt(quizLabel, QUIZ_DOT_RADIUS * dotK + QUIZ_DOT.edgePx);
    drawQuizDot(legend, quizMark.x, quizMark.y, dotK);
    this.dailyLegend = { rally: rallyMark, quiz: quizMark, k: dotK, boothK };
    // 12/2: 보너스(+50)를 없애 진행 표시(n/5)만 남깁니다. 다 채우면 "오늘 5개 완료!"
    const quizDone = daily.quizCorrect >= daily.quizGoal;
    const quizText = quizDone ? t("dailyQuizDone", { goal: daily.quizGoal }) : t("dailyQuizCount", { n: daily.quizCorrect, goal: daily.quizGoal });
    const count = put(rows.quizCount.x, rows.quizCount.y, quizText, { size: DAILY_FONT.small, color: quizDone ? "#9df0ae" : "#a9b6cf" });
    if (rows.quizCount.alignRight) count.setOrigin(1, 0);
    if (rows.note) put(rows.note.x, rows.note.y, t("dailyGuestNote"), { size: DAILY_FONT.note, color: "#7f8ca6" });

    // 줄을 누르면 상세 창(스탬프 랠리 4곳 체크 목록 · 일일 퀴즈)
    // 12/3 베타 피드백: 두 줄은 같은 상세 창을 열므로, 터치 기기에서는 탭 아래 본문 전체를 한 칸으로(실제 화면 44px 이상)
    const bodyZone = { y: tabH, h: h - tabH };
    (isTouchDevice() ? [bodyZone] : [rows.rallyZone, rows.quizZone]).forEach((zoneRow) => {
      const zone = this.add.zone(x, y + zoneRow.y, w, zoneRow.h).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => {
        this.blinkNextBooth();
        this.scene.get("Campus").openQuests();
      });
    });

    this.dailyBody = body;
    if (this.dailyOpening) {
      // 오른쪽 기준점(컨테이너 자리 = 오른쪽 선)에서 왼쪽으로 펼쳐집니다.
      this.dailyOpening = false;
      body.setScale(0.12, 1).setAlpha(0.3);
      this.tweens.add({ targets: body, scaleX: 1, alpha: 1, duration: DAILY_ANIM_MS, ease: "Quad.easeOut" });
    }
  }

  // 제목 줄을 누르면 접거나 폅니다. 접을 때는 0.2초 동안 오른쪽으로 닫힌 뒤 탭만 남깁니다.
  toggleDailyPanel() {
    if (this.dailyToggling) return;
    if (this.dailyCollapsed) {
      this.dailyCollapsed = false;
      this.dailyOpening = true;
      saveDailyCollapsed(false);
      this.dirty = true;
      return;
    }
    this.dailyToggling = true;
    saveDailyCollapsed(true);
    const finish = () => {
      this.dailyToggling = false;
      this.dailyCollapsed = true;
      this.dirty = true;
    };
    if (!this.dailyBody) return finish();
    this.tweens.add({ targets: this.dailyBody, scaleX: 0.12, alpha: 0.3, duration: DAILY_ANIM_MS, ease: "Quad.easeIn", onComplete: finish });
    // 접히는 중에 HUD가 다시 그려져 트윈이 사라져도 접힘은 끝나게 합니다.
    this.time.delayedCall(DAILY_ANIM_MS + 60, () => this.dailyToggling && finish());
  }

  // 팻말(시설 안내문)을 다시 열어 잠긴 부스가 풀렸을 때(CampusScene.openOffice)
  onBoothUnlocked() {
    this.dirty = true;
    this.showToast(t("boothUnlocked"), { y: isTouchDevice() ? 110 : 74, size: DAILY_TOAST.stamp });
  }

  // 부스 문제 창이 닫혔을 때(CampusScene.openBooth): 스탬프 획득 알림 · 도장 찍히는 연출 · 완주 알림
  onBoothClosed(outcome) {
    this.dirty = true;
    if (!outcome?.stamped) return;
    this.stampAnim = { id: outcome.buildingId, until: this.time.now + 1500 };
    const y = isTouchDevice() ? 110 : 74;
    // 처음 받은 스탬프면 "+10 EXP"를 같이 알립니다(게스트는 경험치 없음).
    const stamp = stampRewardText({ exp: outcome.stampExp, count: outcome.count, total: STAMP_TOTAL });
    this.showToast(t(stamp.key, stamp.vars), { y, size: DAILY_TOAST.stamp });
    if (outcome.completedNow) {
      const text = isGuest() ? t("rallyCompleteGuest") : t("rallyComplete", { exp: outcome.gained?.exp || STAMP_RALLY_REWARD.exp });
      this.showToast(text, { y: y + 42, size: DAILY_TOAST.complete });
      this.pendingConfetti = true;
    }
  }

  // 미니맵에서 다음 부스 위치를 2.5초 깜빡입니다(일일 퀘스트 창의 줄을 누르거나 상세 창을 닫았을 때).
  blinkNextBooth() {
    this.boothBlinkUntil = this.time.now + BOOTH_BLINK_MS;
  }

  nextBoothSpot() {
    const next = nextStop();
    return next ? WORLD.buildings.find((b) => b.id === next)?.booth ?? null : null;
  }

  updateBoothBlink() {
    if (!this.boothBlink) return;
    const spot = this.time.now < this.boothBlinkUntil ? this.nextBoothSpot() : null;
    const on = Boolean(spot) && Math.floor(this.time.now / 220) % 2 === 0;
    this.boothBlink.setVisible(on);
    if (on) {
      const { x, y } = this.toMini(spot.x, spot.y);
      this.boothBlink.setPosition(x, y);
    }
  }

  // 미니맵입니다. PC · 휴대폰 모두 오른쪽 위(검색창 · KO/EN 버튼 아래). 클릭하면 전체 지도가 열립니다.
  renderMinimap(layout) {
    const size = { width: layout.mapW, dot: layout.dot };
    const info = overviewInfo();
    const scale = size.width / info.width;
    const mapW = layout.mapW;
    const mapH = layout.mapH;
    const panelH = layout.panelH;
    const x = layout.x;
    const y = layout.y;
    const g = this.add.graphics();
    drawPanel(g, x, y, layout.panelW, panelH, { border: COLOR.line });
    this.minimap = { x: x + MINIMAP_PAD, y: y + MINIMAP_PAD, w: mapW, h: mapH, dot: size.dot, label: layout.label };
    // 월드 px → 미니맵 안 px
    this.toMini = (wx, wy) => ({ x: this.minimap.x + wx * info.perWorld * scale, y: this.minimap.y + wy * info.perWorld * scale });
    this.add.image(this.minimap.x, this.minimap.y, overviewTexture(this)).setOrigin(0).setScale(scale);
    this.renderMinimapLabels();
    addLabel(this, x + MINIMAP_PAD + mapW / 2, y + mapH + 13, t("mapButton"), { size: MINIMAP_BUTTON_FONT, color: "#f2c94c" }).setOrigin(0.5, 0);

    const k = size.dot;
    const destination = trackedDestination();
    if (destination) {
      const { x: dx, y: dy } = this.toMini(destination.worldX, destination.worldY);
      this.add.rectangle(dx, dy, 10 * k, 10 * k, 0xffffff);
      const dot = this.add.rectangle(dx, dy, 6 * k, 6 * k, 0xe5484d);
      this.tweens.add({ targets: dot, alpha: 0.25, duration: 400, yoyo: true, repeat: -1 });
      this.minimapDestination = { x: dx, y: dy };
    } else {
      this.minimapDestination = null;
    }

    // 스탬프 랠리 부스 위치(빨간 원, 오늘 아직 안 받은 곳만)와 다음 부스 깜빡임 표시(원을 둘러싼 노란 고리)
    const boothDots = this.add.graphics();
    WORLD.buildings
      .filter((b) => b.booth && !session.daily.stamps.includes(b.id))
      .forEach((b) => {
        const p = this.toMini(b.booth.x, b.booth.y);
        drawBoothDot(boothDots, p.x, p.y, k); // 흰 테두리 빨간 원(src/ui/quizDot.js, 일일 퀘스트 창 범례와 같은 함수)
      });
    this.boothBlink = this.add.circle(0, 0, BOOTH_DOT.radius * k + BOOTH_DOT.blinkGap).setStrokeStyle(2, 0xffe14d).setVisible(false);

    // 퀴즈 상자 위치(샛노란 작은 원, 깜빡이지 않음). 상자가 풀리고 다시 생길 때마다 매 프레임 다시 그립니다.
    this.quizDots = this.add.graphics();
    this.drawQuizDots();

    this.markerShadow = this.add.rectangle(0, 0, 8 * k, 8 * k, 0x10182a);
    this.marker = this.add.rectangle(0, 0, 4 * k, 4 * k, HERE_COLOR);
    this.tweens.add({ targets: this.marker, alpha: 0.25, duration: 400, yoyo: true, repeat: -1 });
    this.moveMinimapMarker();

    const zone = this.add.zone(x, y, layout.panelW, panelH).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on("pointerdown", () => this.scene.get("Campus").openMap());
  }

  // 미니맵 건물명(한 줄: buildingInfo.js의 name, 영어는 nameEn → 없으면 한국어). 미니맵 끝에 걸리면 안쪽으로 당기고,
  // 그래도 이미 놓인 이름표와 겹치면 덜 중요한 것을 숨깁니다.
  renderMinimapLabels() {
    const lang = getLang();
    // 새 그림체(?mapStyle=b)에서는 "Minerva Complex" 이름표가 역사기념관 앞 입구 자리로 옮겨져 둘이 같은 자리를 다툽니다.
    // 역사기념관을 먼저 놓고(우선 목록 바로 다음) Minerva Complex가 그 아래로 비키게 합니다. 기본 그림의 순서는 그대로입니다.
    const first = MAP_VARIANT === "b" && WORLD.version === "v2" ? [...MINIMAP_LABEL_FIRST, "history"] : MINIMAP_LABEL_FIRST;
    const rank = (b) => {
      const i = first.indexOf(b.id);
      return i >= 0 ? i : first.length;
    };
    const areaOf = (b) => (b.box ? (b.box.x1 - b.box.x0) * (b.box.y1 - b.box.y0) : b.w * b.h);
    const order = [...WORLD.buildings].sort((a, b) => rank(a) - rank(b) || areaOf(b) - areaOf(a));
    const placed = [];
    const m = this.minimap;
    // 스탬프 랠리 부스의 파란 점 자리(이름표보다 위에 그려짐). 새 그림체에서 자리를 다투는 두 이름표는 이 점도 피해 놓습니다(글자가 점에 가려 "Miner"처럼 잘려 보이지 않게)
    const boothRects = WORLD.buildings.filter((b) => b.booth).map((b) => { const p = this.toMini(b.booth.x, b.booth.y); return { x: p.x - 3 * m.dot, y: p.y - 3 * m.dot, w: 6 * m.dot, h: 6 * m.dot }; });
    order.forEach((b) => {
      const name = (lang === "en" ? b.nameEn : null) ?? b.name;
      const { x, y } = this.toMini(b.mapLabel[0], b.mapLabel[1]);
      const label = addLabel(this, x, y, name, {
        size: m.label,
        fontFamily: PIXEL_FONT_SMALL, // 6~8px 글자라 도트 글꼴 유지(12/3)
        backgroundColor: "rgba(16, 24, 42, 0.78)",
        padding: { x: 2, y: 1 },
      }).setOrigin(0.5);
      // 미니맵 가장자리 건물(외국어연수평가원 등)은 지우지 않고 안쪽으로 당깁니다.
      // 이미 놓인 이름표와 겹치면 위 · 아래 · 옆으로 한 칸씩 비켜 보고, 그래도 겹치면 숨깁니다.
      const { width: w, height: h } = label;
      const clampX = (v) => Phaser.Math.Clamp(v, m.x + w / 2 + 1, m.x + m.w - w / 2 - 1);
      const clampY = (v) => Phaser.Math.Clamp(v, m.y + h / 2 + 1, m.y + m.h - h / 2 - 1);
      // 새 그림체에서 자리를 다투는 두 이름표(역사기념관 · Minerva Complex)는 비켜 볼 자리를 더 주고(아래 두 칸 · 대각선), 파란 부스 점도 피합니다
      const crowded = MAP_VARIANT === "b" && WORLD.version === "v2" && (b.id === "history" || b.id === "minerva");
      const hits = (r, o) => r.x < o.x + o.w + 1 && o.x < r.x + r.w + 1 && r.y < o.y + o.h + 1 && o.y < r.y + r.h + 1;
      const overlaps = (r) => placed.some((o) => hits(r, o)) || (crowded && boothRects.some((o) => hits(r, o)));
      const tries = crowded ? [[0, 0], [0, -h - 1], [0, h + 1], [-w / 2, 0], [w / 2, 0], [0, 2 * h + 2], [-w / 2, h + 1], [w / 2, h + 1], [-w / 2, 2 * h + 2], [w / 2, 2 * h + 2], [0, 3 * h + 3], [-w, h + 1], [w, h + 1], [-w, 0], [w, 0], [0, -2 * h - 2]] : [[0, 0], [0, -h - 1], [0, h + 1], [-w / 2, 0], [w / 2, 0]];
      let spot = tries
        .map(([dx, dy]) => ({ x: clampX(x + dx) - w / 2, y: clampY(y + dy) - h / 2, w, h }))
        .find((r) => !overlaps(r));
      if (!spot && crowded) {
        // 새 그림체(?mapStyle=b)에서만: 그래도 자리가 없으면 이 두 이름표만 조금 작은 글자로 바꿔 가까운 자리부터 다시 찾습니다.
        // 먼저 한 줄, 안 되면 두 줄(빈칸에서만 나눔 — "Minerva" / "Complex"). 이름은 바꾸지 않습니다. 기본 그림의 미니맵은 그대로입니다.
        let best = null;
        for (const text of [name, splitTwoLines(name)]) {
          label.setText(text).setFontSize(Math.max(6, Math.round(m.label * 0.85))).setAlign("center");
          const w2 = label.width, h2 = label.height;
          const cx2 = (v) => Phaser.Math.Clamp(v, m.x + w2 / 2 + 1, m.x + m.w - w2 / 2 - 1);
          const cy2 = (v) => Phaser.Math.Clamp(v, m.y + h2 / 2 + 1, m.y + m.h - h2 / 2 - 1);
          for (let dy = -3 * h2; dy <= 3 * h2; dy += h2 / 4) for (let dx = -w2; dx <= w2; dx += w2 / 8) {
            const r = { x: cx2(x + dx) - w2 / 2, y: cy2(y + dy) - h2 / 2, w: w2, h: h2 };
            const far = Math.hypot(r.x + w2 / 2 - x, r.y + h2 / 2 - y);
            if ((!best || far < best.far - 0.01) && !overlaps(r)) best = { r, far, text };
          }
        }
        if (best) { label.setText(best.text); spot = best.r; } // 한 줄 · 두 줄 가운데 원래 자리에 더 가까운 쪽
      }
      if (!spot) {
        label.destroy();
        return;
      }
      label.setPosition(spot.x + spot.w / 2, spot.y + spot.h / 2);
      placed.push(spot);
    });
  }

  drawQuizDots() {
    const boxes = this.scene.get("Campus").quizBoxes?.boxes;
    if (!this.quizDots || !boxes) return;
    const k = this.minimap.dot;
    this.quizDots.clear();
    boxes.forEach((box) => {
      const { x, y } = this.toMini(box.x, box.y);
      drawQuizDot(this.quizDots, x, y, k); // 작은 샛노란 원(정지 표시, src/ui/quizDot.js)
    });
  }

  moveMinimapMarker() {
    const player = this.scene.get("Campus").player;
    if (!this.marker || !player) return;
    const { x, y } = this.toMini(player.x, player.y);
    this.marker.setPosition(x, y);
    this.markerShadow.setPosition(x, y);
  }

  render() {
    this.dirty = false;
    this.renderedQuest = session.trackedQuest;
    this.renderedDone = session.completed.size;
    this.tweens.killAll();
    this.setPadDirection(0, 0, null);
    this.joystickKnob = null;
    this.children.removeAll(true);
    this.renderStatus();
    this.renderHelpButton();
    const side = this.sideLayout();
    this.renderMinimap(side.minimap);
    this.renderDailyPanel(side.daily);
    addLangButtons(this, this.scale.width - MARGIN, MARGIN);
    this.renderDestinationPointer();
    this.renderTalkControls();
    this.renderHudButtons();
    this.renderPlannerButton();
    this.restoreToasts();
    this.showRewardToast();
    this.drawRewardNotice();
    if (this.pendingConfetti) {
      // 랠리 완주 축하: 화면 위쪽 가운데에서 작은 색종이
      this.pendingConfetti = false;
      addConfetti(this, this.scale.width / 2, isTouchDevice() ? 130 : 96, { spread: 260 });
    }
  }

  // 오른쪽 아래 아이콘 버튼 줄: [마감 공지 N]. 배지: D-3 이하 수. 11/28: 행사 버튼(V)은 행사 기능 삭제로 뺐습니다.
  // 11/27: 퀘스트 버튼은 일일 퀘스트 창(오른쪽 위 미니맵 아래)으로 대체했습니다. Q 키는 일일 퀘스트 상세 창을 엽니다.
  hudButtons() {
    const campus = this.scene.get("Campus");
    return [
      { key: "N", icon: "alert-box", tip: "deadlineTooltip", badge: urgentCount(), blink: true, open: () => campus.openDeadlines() },
    ].filter(Boolean);
  }

  renderHudButtons() {
    const { size, gap } = HUD_BUTTON;
    const showKeys = !isTouchDevice(); // 단축키 글자는 PC에서만
    const y = this.scale.height - (showKeys ? HUD_BUTTON.insetWithKey : HUD_BUTTON.inset) - size;
    const buttons = this.hudButtons();
    let x = this.scale.width - HUD_BUTTON.inset - size;
    // 오른쪽부터 채우므로 거꾸로 놓습니다(마감 공지가 맨 오른쪽).
    [...buttons].reverse().forEach((b) => {
      this.renderHudButton(b, x, y, size, showKeys);
      x -= size + gap;
    });
    this.hudButtonsLeft = x + size + gap;
  }

  renderHudButton(b, x, y, size, showKeys) {
    const icon = this.add.image(x, y, b.icon).setOrigin(0).setScale(size / 16);
    if (b.badge > 0) {
      // 마감 공지는 지금처럼 D-3 이하가 있으면 천천히 깜빡입니다.
      if (b.blink) this.tweens.add({ targets: icon, alpha: 0.45, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      const badge = this.add.graphics();
      const bx = x + size - 10;
      const by = y - 10;
      badge.fillStyle(0x10182a, 1).fillRoundedRect(bx - 2, by - 2, 24, 24, 12);
      badge.fillStyle(0xffffff, 1).fillRoundedRect(bx, by, 20, 20, 10);
      addLabel(this, bx + 10, by + 10, String(b.badge), { size: 13, color: "#d93f3f" }).setOrigin(0.5);
    }
    if (showKeys) addLabel(this, x + size / 2, y + size + 3, b.key, { size: 12, color: "#c9d4e8" }).setOrigin(0.5, 0);

    // 마우스를 올리면 짧은 안내를 아이콘 위에 보여 줍니다.
    const tip = addLabel(this, x + size, y - 18, showKeys ? `${t(b.tip)} (${b.key})` : t(b.tip), {
      size: 13,
      color: "#ffffff",
      backgroundColor: "#10182a",
      padding: { x: 6, y: 3 },
    })
      .setOrigin(1, 1)
      .setVisible(false);
    const zone = this.add.zone(x, y, size, size).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on("pointerover", () => tip.setVisible(true));
    zone.on("pointerout", () => tip.setVisible(false));
    zone.on("pointerdown", () => {
      tip.setVisible(false);
      b.open();
    });
  }

  renderPlannerButton() {
    // 본선 범위 밖이라 숨깁니다(src/data/features.js). 버튼을 만들지 않으면 updatePlannerButton도 아무것도 하지 않습니다.
    if (!SHOW_OUT_OF_SCOPE) {
      this.plannerButton = null;
      return;
    }
    // 화면에서 너무 작아지지 않게 글자 크기를 정하고, 두 줄 글자 높이에 맞춰 버튼 높이를 정합니다.
    const size = Math.max(14, Math.round(this.touchSize(40) * 0.36));
    const probe = addLabel(this, 0, 0, t("plannerButton"), { size, lineSpacing: PLANNER_LINE_GAP, align: "center" });
    const w = Math.ceil(probe.width) + 32;
    const h = Math.max(this.touchSize(44), Math.ceil(probe.height) + 20);
    probe.destroy();
    const button = addButton(
      this,
      // 오른쪽 아래는 아이콘 버튼 줄 자리라, 그 왼쪽에 바닥을 맞춰 둡니다.
      this.hudButtonsLeft - HUD_BUTTON.gap - w,
      this.scale.height - HUD_BUTTON.inset - h,
      w,
      h,
      t("plannerButton"),
      () => this.scene.get("Campus").openPlanner(),
      { size, color: "#f2c94c" },
    );
    button.text.setAlign("center").setLineSpacing(PLANNER_LINE_GAP);
    this.plannerButton = [button.g, button.text, button.zone];
    this.updatePlannerButton();
  }

  updatePlannerButton() {
    const campus = this.scene.get("Campus");
    if (!this.plannerButton || !campus.player) return;
    const show = !campus.dialog?.isOpen && campus.isNearMainHall();
    this.plannerButton.forEach((o) => o.setVisible(show));
  }

  // 상태창 바로 아래의 작은 버튼 둘(게스트 · 재학생 같은 자리, src/ui/hudLayout.js): [도움말] 튜토리얼 다시 보기 · [출석] 출석 창.
  // 휴대폰은 버튼 자체가 44px(css) 이상으로 커집니다.
  renderHelpButton() {
    const campus = () => this.scene.get("Campus");
    const screen = { touch: isTouchDevice(), displayScale: this.displayScale() };
    const style = { size: SIDE_BUTTON.font, border: COLOR.line, color: "#f2c94c" };
    const help = helpButtonRect(screen);
    addButton(this, help.x, help.y, help.w, help.h, t("helpButton"), () => campus().openTutorial(), style);
    const attend = attendButtonRect(screen);
    addButton(this, attend.x, attend.y, attend.w, attend.h, t("attendButton"), () => campus().openCheckIn(), style);
  }

  renderStatus() {
    const g = this.add.graphics();
    if (isGuest()) {
      drawPanel(g, MARGIN, MARGIN, STATUS_PANEL.w, STATUS_PANEL.guest, { border: COLOR.line });
      addLabel(this, GUEST_TEXT.x, GUEST_TEXT.badgeY, t("guestBadge"), { size: GUEST_TEXT.badgeSize, color: "#f2c94c" });
      addLabel(this, GUEST_TEXT.x, GUEST_TEXT.noteY, t("guestNote"), { size: GUEST_TEXT.noteSize, color: "#a9b6cf" });
      // 창 안 오른쪽의 [로그인하기](12/1). 지도 신고 창의 "로그인하고 제보하기"와 같은 흐름(CampusScene.goToLogin → 타이틀의 재학생 로그인 창).
      // 창(답변 · 지도 · 퀴즈 등)이 열려 있으면 아무 일도 하지 않습니다. 자리 · 크기는 src/ui/hudLayout.js.
      const goToLogin = () => {
        const campus = this.scene.get("Campus");
        const activeScenes = this.scene.manager.getScenes(true).map((scene) => scene.scene.key);
        if (canGoToLogin({ guest: isGuest(), overlayOpen: campus.anyOverlayOpen(), activeScenes })) campus.goToLogin();
      };
      const login = guestLoginRect();
      addButton(this, login.x, login.y, login.w, login.h, t("guestLogin"), goToLogin, { size: GUEST_LOGIN.font, border: COLOR.line, color: TEXT.sub });
      if (isTouchDevice()) {
        // 휴대폰: 보이는 버튼보다 넓은 누르는 칸(상태창 안에서 가능한 최대)
        const touch = guestLoginTouchRect();
        this.add.zone(touch.x, touch.y, touch.w, touch.h).setOrigin(0).setInteractive().on("pointerdown", goToLogin);
      }
      return;
    }
    const { level, exp, expMax } = session;
    // 12/2: 포인트 줄을 빼고 창을 줄였습니다(208×58, 12/3부터 178×58). 윗줄 Lv · 로그아웃, 아랫줄 경험치 막대(숫자는 막대 안). 자리는 src/ui/hudLayout.js STATUS_STUDENT.
    const { level: lv, logout, bar } = STATUS_STUDENT;
    drawPanel(g, MARGIN, MARGIN, STATUS_PANEL.w, STATUS_PANEL.student);
    addLabel(this, lv.x, lv.y, `Lv.${level}`, { size: lv.size, color: "#f2c94c" });

    const barR = Math.min(6, bar.h / 2);
    g.fillStyle(COLOR.shadow, 1).fillRoundedRect(bar.x, bar.y, bar.w, bar.h, barR);
    const expW = Math.round((bar.w - 4) * Math.min(1, exp / expMax));
    if (expW > 0) g.fillStyle(0x58ad66, 1).fillRoundedRect(bar.x + 2, bar.y + 2, Math.max(expW, 4), bar.h - 4, Math.min(barR - 1, Math.max(expW, 4) / 2));
    addLabel(this, bar.x + bar.w / 2, bar.y + bar.h / 2, `EXP ${exp}/${expMax}`, { size: bar.font, color: "#ffffff", stroke: "#0a1020", strokeThickness: 3 }).setOrigin(0.5);

    // 상태창 오른쪽 위의 로그아웃 버튼. 누르면 타이틀로 돌아갑니다.
    addButton(this, logout.x, logout.y, logout.w, logout.h, t("logout"), () => this.scene.get("Campus").logout(), {
      size: logout.font,
      border: COLOR.line,
      color: "#c9d4e8",
    });
  }
}
