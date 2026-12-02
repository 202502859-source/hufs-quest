// 화면 맞춤 확인용 숫자 표시(12/2). 주소에 ?vp=1이 있을 때만 src/main.js가 불러옵니다. 평소에는 불리지 않습니다.
// 카카오톡 인앱 브라우저처럼 PC에서 볼 수 없는 화면에서, 주소창 · 아래 막대가 어떤 값으로 알려지는지 캡처로 받기 위한 것입니다.
// 글자는 textContent로만 넣고, 누를 수 없게(pointer-events: none) 둡니다.
import { safeArea, visibleSize } from "../viewport.js";

const r = (n) => Math.round(n * 10) / 10;

export function viewportDebugLines(game, win = window) {
  const vv = win.visualViewport;
  const safe = safeArea();
  const visible = visibleSize(win);
  const box = game?.canvas?.parentElement?.getBoundingClientRect?.();
  const canvas = game?.canvas?.getBoundingClientRect?.();
  const ua = win.navigator?.userAgent ?? "";
  return [
    `inner ${win.innerWidth}x${win.innerHeight} dpr ${r(win.devicePixelRatio || 1)}`,
    vv ? `vv ${r(vv.width)}x${r(vv.height)} top ${r(vv.offsetTop)} left ${r(vv.offsetLeft)} scale ${r(vv.scale)}` : "vv 없음",
    `visible ${r(visible.width)}x${r(visible.height)}`,
    `safe T${r(safe.top)} R${r(safe.right)} B${r(safe.bottom)} L${r(safe.left)}`,
    box ? `#game ${r(box.left)},${r(box.top)} ${r(box.width)}x${r(box.height)}` : "#game 없음",
    canvas ? `canvas ${r(canvas.left)},${r(canvas.top)} ${r(canvas.width)}x${r(canvas.height)}` : "canvas 없음",
    game ? `game ${game.scale.width}x${game.scale.height}` : "",
    `kakao ${/KAKAOTALK/i.test(ua) ? "Y" : "N"} · ${/iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android" : "기타"}`,
  ].filter(Boolean);
}

export function showViewportDebug(game) {
  const el = document.createElement("pre");
  el.setAttribute("aria-hidden", "true");
  // 위 · 아래 막대에 가리지 않게 화면 왼쪽 가운데 높이에 둡니다.
  el.style.cssText =
    "position:fixed;z-index:99;top:50%;left:calc(env(safe-area-inset-left,0px) + 4px);transform:translateY(-50%);margin:0;padding:3px 5px;font:10px/1.35 monospace;color:#9df0ae;background:rgba(6,10,20,0.85);border:1px solid #4a5f88;pointer-events:none;white-space:pre";
  document.body.appendChild(el);
  const update = () => {
    el.textContent = viewportDebugLines(game).join("\n");
  };
  update();
  window.addEventListener("resize", update);
  window.visualViewport?.addEventListener?.("resize", update);
  window.visualViewport?.addEventListener?.("scroll", update);
  // 주소창이 접히고 펴질 때 이벤트 없이 값만 바뀌는 브라우저가 있어 0.5초마다 다시 읽습니다.
  setInterval(update, 500);
}
