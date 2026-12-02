/*
 * 연속 정답 보너스를 받을 때 화면 가운데에 잠깐 띄우는 연출입니다(12/2 PM 결정: 이종헌).
 * "연속 정답 ×2  +20 EXP"가 작게 시작해 커지며 나타나고(튕기듯), 둘레에서 작은 별이 반짝이다가 2초 뒤 위로 떠오르며 사라집니다.
 * - 누를 수 있는 것이 하나도 없어 조작을 막지 않습니다(퀴즈 창의 닫기 · 캠퍼스 이동 그대로).
 * - 모양: 어두운 남색 띠 + 금색 테두리(HUD 패널 색), 금색 "×N", 연두색 "+EXP". 별은 도트풍 십자 모양입니다.
 * (x, y)는 연출의 가운데입니다. 퀴즈 창(QuizScene)이 열려 있으면 그 위에, 닫혔으면 HUD(HudScene)에 그립니다.
 */
import { FONT } from "./widgets.js";

export const STREAK_BURST_MS = 2000; // 나타나서 사라질 때까지
const IN_MS = 320;
const OUT_MS = 380;
const COLOR = { band: 0x10182a, gold: 0xf2c94c, white: 0xffffff, mint: 0x9df0ae };
const TEXT = { label: "#ffffff", times: "#f2c94c", exp: "#9df0ae", stroke: "#0a1020" };

// 도트풍 반짝이(십자 모양 별) 하나
function addSparkle(scene, x, y, size, color) {
  const g = scene.add.graphics();
  g.fillStyle(color, 1);
  g.fillRect(-size / 2, -size * 1.5, size, size * 3);
  g.fillRect(-size * 1.5, -size / 2, size * 3, size);
  g.setPosition(x, y).setScale(0).setAlpha(0);
  return g;
}

// label: "연속 정답"(언어별 문구), streak: 연속 수, exp: 이번에 받은 경험치 합계
export function addStreakBurst(scene, x, y, { label, streak, exp, depth = 1000 }) {
  const text = (value, size, color) =>
    scene.add.text(0, 0, value, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: TEXT.stroke, strokeThickness: 6 }).setOrigin(0, 0.5);
  const parts = [text(label, 26, TEXT.label), text(`×${streak}`, 44, TEXT.times), text(`+${exp} EXP`, 30, TEXT.exp)];
  const gaps = [10, 26];
  const total = parts.reduce((sum, p) => sum + p.width, 0) + gaps[0] + gaps[1];
  let cursor = -total / 2;
  parts.forEach((p, i) => {
    p.setPosition(cursor, i === 1 ? -2 : 0);
    cursor += p.width + (gaps[i] ?? 0);
  });

  const w = total + 56;
  const h = 76;
  const band = scene.add.graphics();
  band.fillStyle(0x060a14, 0.45).fillRoundedRect(-w / 2 + 4, -h / 2 + 5, w, h, 10);
  band.fillStyle(COLOR.band, 0.9).fillRoundedRect(-w / 2, -h / 2, w, h, 10);
  band.lineStyle(3, COLOR.gold, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
  band.lineStyle(1, COLOR.gold, 0.45).strokeRoundedRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 7);
  // 나타날 때 한 번 번쩍이는 흰 띠
  const flash = scene.add.graphics();
  flash.fillStyle(COLOR.white, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 10);
  flash.setAlpha(0.6);

  const container = scene.add.container(x, y, [band, ...parts, flash]).setDepth(depth).setScale(0.3).setAlpha(0);

  // 둘레의 반짝이: 띠 가장자리 바깥에 고르게 놓고 번갈아 깜빡입니다.
  const sparkles = [];
  const count = 10;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.3;
    const sx = Math.cos(angle) * (w / 2 + 14 + (i % 3) * 8);
    const sy = Math.sin(angle) * (h / 2 + 12 + ((i + 1) % 3) * 7);
    const star = addSparkle(scene, sx, sy, i % 2 ? 2 : 3, i % 3 === 0 ? COLOR.white : COLOR.gold);
    container.add(star);
    sparkles.push(star);
    scene.tweens.add({ targets: star, scale: 1, alpha: 1, angle: 45, delay: IN_MS - 80 + i * 70, duration: 260, yoyo: true, repeat: 2, repeatDelay: 120, ease: "Sine.easeInOut" });
  }

  scene.tweens.add({ targets: container, scale: 1, alpha: 1, duration: IN_MS, ease: "Back.easeOut" });
  scene.tweens.add({ targets: flash, alpha: 0, delay: IN_MS - 60, duration: 260 });
  // "×N"만 한 번 더 통통 튑니다.
  scene.tweens.add({ targets: parts[1], scale: 1.18, delay: IN_MS + 40, duration: 150, yoyo: true, repeat: 1, ease: "Quad.easeOut" });
  scene.tweens.add({
    targets: container,
    alpha: 0,
    y: y - 22,
    delay: STREAK_BURST_MS - OUT_MS,
    duration: OUT_MS,
    ease: "Quad.easeIn",
    onComplete: () => container.destroy(),
  });
  return container;
}
