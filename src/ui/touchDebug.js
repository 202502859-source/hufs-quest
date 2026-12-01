/*
 * 터치 진단 기록(12/2). 주소에 ?debug=touch가 있을 때만 화면 오른쪽 위 구석에 작은 글자로 보입니다(없으면 아무것도 하지 않음).
 * 아이폰(사파리 · 카톡 인앱)에서만 튜토리얼 탭이 안 넘어가는 문제를, 개발자 도구 없이 화면 캡처 한 장으로 좁히려고 만들었습니다.
 *
 * 무엇을 세나 — "터치가 어디까지 왔다가 끊기는지"를 단계별로 봅니다.
 *   W  window에서 본 touchstart · touchend · pointerdown 수(브라우저가 터치를 주기는 하는지)
 *   C  캔버스에서 본 같은 수(다른 HTML 요소가 캔버스를 덮고 있지 않은지). tgt = 마지막 터치가 닿은 요소
 *   PH 장면별 Phaser pointerdown 수(Phaser가 터치를 장면에 넘기는지). ptr = Phaser 터치 포인터가 "누르는 중"으로 남아 있는지(1이면 남음)
 *   TUT 튜토리얼의 누르는 칸(zone) 크기, zone이 받은 수, 넘기기(press) 수, 지금 단계 · 글이 나오는 중인지
 *   scale 게임 크기 · 화면에 맞춘 크기 · 캔버스 위치와 크기, win 창 크기 · 스크롤, vv 보이는 영역(visualViewport)
 *   last 마지막 터치의 화면 좌표(c)와 Phaser가 계산한 게임 좌표(g)
 *   err 마지막 오류(window.onerror · 처리 안 된 Promise 오류)
 * 개인정보: 좌표 · 개수 · 크기 · 오류 문구만 화면에 보여 줍니다. 서버로 보내거나 저장하지 않고, 입력한 글자 · 이메일 · 토큰은 다루지 않습니다.
 * 글자는 textContent로만 넣습니다.
 */
const state = {
  on: false,
  win: { ts: 0, te: 0, pd: 0 },
  canvas: { ts: 0, te: 0, pd: 0 },
  scenes: {},
  tutorial: { hit: 0, press: 0 },
  lastTarget: "-",
  lastClient: null,
  lastGame: null,
  error: "none",
};

// 주소의 ?debug=touch 확인(다른 값 · 없음이면 꺼짐)
export function touchDebugEnabled(search = globalThis.location?.search ?? "") {
  try {
    return new URLSearchParams(search).get("debug") === "touch";
  } catch {
    return false;
  }
}

// 튜토리얼 장면이 부릅니다(꺼져 있으면 아무 일도 하지 않음). kind: "hit"(zone이 pointerdown을 받음) · "press"(넘기기 실행)
export function noteTutorialTouch(kind) {
  if (state.on && kind in state.tutorial) state.tutorial[kind] += 1;
}

const describe = (el) => {
  if (!el || !el.tagName) return "-";
  const cls = typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "";
  return `${el.tagName}${el.id ? `#${el.id}` : ""}${cls}`.slice(0, 40);
};
const size = (w, h) => `${Math.round(w)}x${Math.round(h)}`;

// 화면에 보여 줄 줄들(순수 함수 — tests/touchDebug.test.js). snapshot은 아래 collect()가 만든 값입니다.
export function formatTouchDebug(s) {
  const count = (c) => `${c.ts}/${c.te}/${c.pd}`;
  const scenes = Object.entries(s.scenes).map(([key, n]) => `${key} ${n}`).join(" · ") || "-";
  const tut = s.tutorial.active
    ? `zone ${s.tutorial.zone ?? "-"} hit ${s.tutorial.hit} press ${s.tutorial.press} step ${s.tutorial.step} typing ${s.tutorial.typing ? "Y" : "N"}`
    : `(꺼짐) hit ${s.tutorial.hit} press ${s.tutorial.press}`;
  return [
    `dbg touch · W ts/te/pd ${count(s.win)} · C ${count(s.canvas)}`,
    `tgt ${s.lastTarget}`,
    `PH pd: ${scenes}`,
    `ptr ${s.pointers} · active [${s.active}]`,
    `TUT ${tut}`,
    `scale ${s.game} disp ${s.display} cv ${s.canvasRect}`,
    `win ${s.window} scr ${s.scroll} vv ${s.visual}`,
    `last c${s.lastClient ?? "-"} g${s.lastGame ?? "-"}`,
    `err ${s.error}`,
  ];
}

export function setupTouchDebug(game, { search } = {}) {
  if (!touchDebugEnabled(search) || state.on) return false;
  state.on = true;

  const box = document.createElement("pre");
  Object.assign(box.style, {
    position: "fixed",
    right: "2px",
    top: "14%",
    zIndex: "9999",
    margin: "0",
    padding: "3px 5px",
    maxWidth: "62vw",
    font: "10px/1.25 monospace",
    color: "#9df0ae",
    background: "rgba(6, 10, 20, 0.78)",
    border: "1px solid #4a5f88",
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
    pointerEvents: "none", // 이 기록이 터치를 가로채지 않게
  });
  document.body.append(box);

  // window(캡처 단계: 다른 코드가 막아도 먼저 셈)와 캔버스에서 각각 셉니다. passive라 기존 동작을 바꾸지 않습니다.
  const listen = (target, bucket, withTarget) => {
    const add = (type, key) =>
      target.addEventListener(
        type,
        (event) => {
          bucket[key] += 1;
          if (!withTarget) return;
          state.lastTarget = describe(event.target);
          const point = event.changedTouches?.[0] ?? event;
          if (Number.isFinite(point?.clientX)) state.lastClient = `(${Math.round(point.clientX)},${Math.round(point.clientY)})`;
        },
        { capture: true, passive: true },
      );
    add("touchstart", "ts");
    add("touchend", "te");
    add("pointerdown", "pd");
  };
  listen(window, state.win, true);
  listen(game.canvas, state.canvas, false);

  window.addEventListener("error", (event) => {
    state.error = `${String(event.message ?? "error").slice(0, 80)} @${String(event.filename ?? "").split("/").pop()}:${event.lineno ?? "?"}`;
  });
  window.addEventListener("unhandledrejection", (event) => {
    state.error = `promise: ${String(event.reason?.message ?? event.reason ?? "?").slice(0, 80)}`;
  });

  // 장면별 Phaser pointerdown: 장면이 다시 시작되면 듣는 함수가 지워지므로 0.5초마다 다시 붙입니다.
  const hooks = new Map();
  const hookScenes = () => {
    for (const scene of game.scene.scenes) {
      const key = scene.scene.key;
      const input = scene.sys.input;
      if (!input) continue;
      let hook = hooks.get(key);
      if (!hook) {
        state.scenes[key] ??= 0;
        hook = (pointer) => {
          state.scenes[key] += 1;
          state.lastGame = `(${Math.round(pointer.x)},${Math.round(pointer.y)})`;
        };
        hooks.set(key, hook);
      }
      if (!input.listeners("pointerdown").includes(hook)) input.on("pointerdown", hook);
    }
  };

  const collect = () => {
    const scale = game.scale;
    const rect = game.canvas.getBoundingClientRect();
    const vv = window.visualViewport;
    const tutorial = game.scene.getScene("Tutorial");
    const active = game.scene.isActive("Tutorial");
    const touchPointers = (game.input.pointers ?? []).slice(1);
    return {
      win: state.win,
      canvas: state.canvas,
      // 화면에 떠 있는 장면만(위에 그려지는 순서대로), 한 번도 안 뜬 장면은 뺌
      scenes: Object.fromEntries(game.scene.getScenes(true).map((s) => [s.scene.key, state.scenes[s.scene.key] ?? 0])),
      tutorial: {
        active,
        zone: active && tutorial.tapZone ? size(tutorial.tapZone.width, tutorial.tapZone.height) : null,
        hit: state.tutorial.hit,
        press: state.tutorial.press,
        step: active ? tutorial.flow?.state.step : "-",
        typing: active ? tutorial.flow?.state.typing : false,
      },
      lastTarget: state.lastTarget,
      pointers: touchPointers.map((p) => (p.active ? 1 : 0)).join(""),
      active: game.scene.getScenes(true).map((s) => `${s.scene.key}${s.sys.input?.enabled === false ? "(off)" : ""}`).join(","),
      game: size(scale.width, scale.height),
      display: size(scale.displaySize.width, scale.displaySize.height),
      canvasRect: `${Math.round(rect.left)},${Math.round(rect.top)} ${size(rect.width, rect.height)}`,
      window: size(window.innerWidth, window.innerHeight),
      scroll: `${Math.round(window.scrollX)},${Math.round(window.scrollY)}`,
      visual: vv ? `${Math.round(vv.offsetLeft)},${Math.round(vv.offsetTop)} ${size(vv.width, vv.height)} x${vv.scale.toFixed(2)}` : "-",
      lastClient: state.lastClient,
      lastGame: state.lastGame,
      error: state.error,
    };
  };

  const tick = () => {
    try {
      hookScenes();
      box.textContent = formatTouchDebug(collect()).join("\n");
    } catch (error) {
      box.textContent = `dbg touch 오류: ${String(error?.message ?? error).slice(0, 120)}`;
    }
  };
  tick();
  setInterval(tick, 500);
  return true;
}
