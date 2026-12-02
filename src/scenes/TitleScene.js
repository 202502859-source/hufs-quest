import Phaser from "phaser";
import { registerTextures } from "../gfx/textures.js";
import { PLAYER_ATLAS, playerOptions } from "../gfx/playerSprite.js";
import { bakedProps, preloadMapPropsB } from "../gfx/mapPropsB.js";
import { preloadCampusBake, prepaintCampusV2 } from "../gfx/campusV2Texture.js";
import { WORLD } from "../data/world.js";
import { AUTH_MODE, restoreSession, signOut } from "../data/auth.js";
import { checkIn, getProgress } from "../data/progressApi.js";
import { applyProgress, session } from "../state.js";
import { createLoginOverlay } from "../ui/loginOverlay.js";
import { createTitleOverlay } from "../ui/titleOverlay.js";

// 로그인 창은 게임 전체에서 하나만 만들어 다시 씁니다(로그아웃 후 타이틀로 돌아와도 같은 창).
let loginOverlay = null;
// 타이틀 화면(사진 배경 · 글자 · 버튼)도 HTML로 하나만 만들어 다시 씁니다(src/ui/titleOverlay.js). 이 장면은 그림을 그리지 않습니다.
let titleOverlay = null;

export class TitleScene extends Phaser.Scene {
  constructor() {
    super("Title");
  }

  // 주인공 시트(PNG + json)를 불러옵니다. ?char=v1 이거나 이미 있으면(타이틀로 돌아옴) 건너뜁니다.
  // 불러오기에 실패하면 registerTextures가 옛 코드 그림을 만듭니다.
  preload() {
    if (playerOptions.version === "v2" && !this.textures.exists(PLAYER_ATLAS.key)) {
      this.load.atlas(PLAYER_ATLAS.key, PLAYER_ATLAS.png, PLAYER_ATLAS.json);
    }
    preloadMapPropsB(this); // 새 그림체(?mapStyle=b)의 맵 물체 PNG — 그때만 불러옴
    if (WORLD.version === "v2") preloadCampusBake(this); // 새 그림체의 미리 구운 맵 그림(없으면 브라우저에서 그림)
  }

  // data.openLogin: 캠퍼스 지도 신고 창의 "로그인하고 제보하기"에서 왔으면 true → 로그인 창을 바로 엽니다.
  create(data = {}) {
    // 로그아웃하고 타이틀로 돌아오면 이미 만든 그림을 다시 만들지 않습니다.
    if (!this.textures.exists("tiles")) registerTextures(this);
    // 새 그림체(?mapStyle=b)의 맵: 미리 구운 그림을 못 불러왔을 때만, 타이틀 화면이 떠 있는 동안 조금씩 미리 그려 둡니다(기본 그림은 해당 없음)
    if (WORLD.version === "v2") prepaintCampusV2(this, () => bakedProps(this));
    this.starting = false;
    titleOverlay ??= createTitleOverlay(this.game, {
      onStudent: () => this.scene.get("Title").begin("student"),
      onGuest: () => this.scene.get("Title").begin("guest"),
    });
    this.setStatus(null);
    titleOverlay.show();
    this.events.once("shutdown", () => titleOverlay.hide());

    loginOverlay ??= createLoginOverlay(this.game, {
      onSuccess: () => this.scene.get("Title").startStudent(),
      onClose: () => {},
    });

    // 새로고침해도 로그인이 남아 있으면 로그인 창 없이 바로 진행 기록을 불러옵니다.
    // (create가 끝나기 전에 답이 올 수 있어 isActive 대신 이 장면이 아직 떠 있는지를 직접 기록해 확인합니다.)
    this.alive = true;
    this.events.once("shutdown", () => {
      this.alive = false;
    });
    this.starting = true;
    restoreSession().then((loggedIn) => {
      if (!this.alive) return;
      this.starting = false;
      if (loggedIn) this.startStudent();
      else if (data?.openLogin) this.begin("student");
    });
  }

  // 진행 기록을 불러오는 중이거나 실패했을 때 타이틀 화면 아래에 보여 줄 문구
  setStatus(key) {
    this.statusKey = key;
    titleOverlay.setStatus(key);
  }

  begin(mode) {
    if (this.starting || loginOverlay.isOpen()) return;
    if (mode === "guest") {
      session.mode = "guest";
      this.scene.start("Campus");
      return;
    }
    // 재학생: 학교 이메일 인증 코드 로그인 창을 엽니다. 로그인하면 startStudent로 이어집니다.
    this.setStatus(null);
    loginOverlay.show();
  }

  // 로그인된 재학생: 진행 기록 불러오기 → 출석 보상 → 캠퍼스 입장
  async startStudent() {
    if (this.starting) return;
    this.starting = true;
    this.setStatus("progressLoading");
    try {
      const { progress } = await getProgress();
      applyProgress(progress);
    } catch (error) {
      console.warn("[progress] 진행 기록을 불러오지 못했습니다", { status: error?.status ?? null });
      this.starting = false;
      // 로그인이 만료됐으면(401) 로그인을 지우고 로그인 창을 다시 엽니다.
      if (error?.status === 401) {
        await signOut();
        this.setStatus("loginSessionExpired");
        loginOverlay.show();
      } else {
        this.setStatus("progressLoadFailed");
      }
      return;
    }
    try {
      const response = await checkIn();
      applyProgress(response.progress);
      // 그날 첫 로그인(출석 결과 "ok")이면 캠퍼스에 들어가자마자 출석 창을 한 번 띄웁니다(CampusScene.showPendingCheckIn).
      // 12/2: 예전의 위쪽 알림("출석 n일째 +10")은 출석 창과 겹쳐 띄우지 않습니다.
      session.pendingCheckIn = response.result === "ok";
    } catch (error) {
      // 출석 저장에 실패해도 게임은 시작합니다. 다음 접속 때 다시 받습니다.
      console.warn("[progress] 출석 보상을 저장하지 못했습니다", { status: error?.status ?? null });
    }
    session.mode = "student";
    this.scene.start("Campus");
  }
}
