import Phaser from "phaser";
import "galmuri/dist/galmuri.css";
import "./ui/pretendard.css";
import { TitleScene } from "./scenes/TitleScene.js";
import { CampusScene } from "./scenes/CampusScene.js";
import { HudScene } from "./scenes/HudScene.js";
import { DialogScene } from "./scenes/DialogScene.js";
import { MockRegScene } from "./scenes/MockRegScene.js";
import { MapScene } from "./scenes/MapScene.js";
import { QuestInfoScene } from "./scenes/QuestInfoScene.js";
import { QuizScene } from "./scenes/QuizScene.js";
import { BoothScene } from "./scenes/BoothScene.js";
import { TutorialScene } from "./scenes/TutorialScene.js";
import { CheckInScene } from "./scenes/CheckInScene.js";
import { setupViewport, viewportSize } from "./viewport.js";

// 글자가 기본 글꼴로 그려지지 않도록 도트 글꼴과 타이틀 화면 글꼴(Pretendard, 굵기 4가지)을 먼저 불러옵니다. 실패해도 게임은 시작합니다.
// Pretendard가 2초 안에 못 오면 타이틀 화면은 sans-serif로 먼저 보이고, 도착하면 브라우저가 바꿔 그립니다(HTML 글자, font-display: swap).
await Promise.race([
  Promise.all([
    document.fonts.load('10px "Galmuri9"', "본관"),
    document.fonts.load('24px "Galmuri11"', "안내원"),
    document.fonts.load('900 24px "Pretendard"', "HUFS"),
    document.fonts.load('700 24px "Pretendard"', "재학생 로그인"),
    document.fonts.load('600 24px "Pretendard"', "캠퍼스"),
    document.fonts.load('400 24px "Pretendard"', "학사 정보"),
  ]).catch(() => {}),
  new Promise((resolve) => setTimeout(resolve, 2000)),
]);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  ...viewportSize(),
  backgroundColor: "#10182a",
  pixelArt: true,
  // 방향 패드를 누른 채 대화하기 버튼도 누를 수 있게 터치 두 개 이상을 받습니다.
  input: { activePointers: 3 },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: "arcade",
    arcade: { gravity: { x: 0, y: 0 } },
  },
  scene: [TitleScene, CampusScene, HudScene, DialogScene, MockRegScene, MapScene, QuestInfoScene, QuizScene, BoothScene, TutorialScene, CheckInScene],
});

game.events.once(Phaser.Core.Events.READY, () => setupViewport(game));

// 주소에 ?vp=1이 있을 때만: 화면 크기 · 안전 영역 숫자를 화면에 띄웁니다(카카오톡 인앱 브라우저 확인용, src/ui/vpDebug.js).
if (new URLSearchParams(window.location.search).get("vp") === "1") import("./ui/vpDebug.js").then((m) => m.showViewportDebug(game));

// 개발 서버에서만 콘솔로 게임 상태를 볼 수 있게 합니다.
if (import.meta.env.DEV) window.__game = game;
