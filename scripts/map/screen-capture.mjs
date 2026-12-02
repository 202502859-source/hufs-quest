// 개발 서버(npm run dev)의 실제 게임 화면을 PNG로 저장합니다. 새 패키지 없이, 설치된 Edge/Chrome을 창 없이 띄워 DevTools 프로토콜로 찍습니다.
// 사용: node scripts/map/screen-capture.mjs [저장 폴더] [기본 주소] [start]
//   예) node scripts/map/screen-capture.mjs .local/captures "http://localhost:5173/?mapStyle=b"
//   끝에 start를 붙이면 캐릭터를 옮기지 않고 첫 화면(시작 위치)을 PC 크기로 한 장만 찍습니다: map-b-zone-A-start.png
// 게스트로 들어가 캐릭터를 잔디광장(미터 좌표 SPOT_M)에 세우고 PC · 휴대폰 화면을 찍습니다. 개발 서버에서만 됩니다(window.__game).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = process.argv[2] ?? ".local/captures";
const base = process.argv[3] ?? "http://localhost:5173/?mapStyle=b";
const START_ONLY = process.argv[4] === "start";
const SPOT_M = [-8, -113]; // 잔디광장 안, 스탠드 · 판석 길 · 글자 조형물이 함께 보이는 자리
const SHOTS = START_ONLY ? [{ name: "map-b-zone-A-start.png", width: 1920, height: 1080, scale: 1, touch: false }] : [
  { name: "map-b-sample-pc.png", width: 1920, height: 1080, scale: 1, touch: false },
  // 휴대폰 세로(390×844): 터치 기기의 세로 화면은 "가로로 돌려 주세요" 안내만 뜨므로, 게임이 보이도록 터치 없이 같은 크기로 찍습니다.
  { name: "map-b-sample-phone.png", width: 390, height: 844, scale: 3, touch: false },
  // 같은 휴대폰을 가로로 돌린 실제 플레이 화면(터치 · 방향 패드)
  { name: "map-b-sample-phone-landscape.png", width: 844, height: 390, scale: 3, touch: true },
];
const PORT = 9337;
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((p) => p && existsSync(p));
if (!exe) throw new Error("Edge/Chrome을 찾지 못했습니다. BROWSER_PATH 환경 변수로 실행 파일을 알려 주세요.");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "hufs-capture-"));
const browser = spawn(exe, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--mute-audio", "about:blank"], { stdio: "ignore" });

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = pages.find((p) => p.type === "page");
      if (page) return new WebSocket(page.webSocketDebuggerUrl);
    } catch { /* 아직 안 뜸 */ }
    await sleep(200);
  }
  throw new Error("브라우저에 연결하지 못했습니다.");
}

try {
  const ws = await connect();
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expression, what) => {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression).catch(() => false)) return; await sleep(150); }
    throw new Error(`기다리다 멈춤: ${what}`);
  };
  await send("Page.enable");
  mkdirSync(dir, { recursive: true });
  for (const shot of SHOTS) {
    await send("Emulation.setDeviceMetricsOverride", { width: shot.width, height: shot.height, deviceScaleFactor: shot.scale, mobile: shot.touch });
    await send("Emulation.setTouchEmulationEnabled", { enabled: shot.touch, maxTouchPoints: 5 });
    await send("Page.navigate", { url: "about:blank" });
    await send("Page.navigate", { url: base });
    await until("Boolean(window.__game?.scene.getScene('Title')?.sys.isActive())", "타이틀 화면(개발 서버가 켜져 있나요?)");
    await evaluate("window.__game.scene.getScene('Title').begin('guest')");
    await until("window.__campusStats?.paintMs > 0 && window.__game.scene.getScene('Campus').sys.isActive()", "캠퍼스 장면");
    const info = await evaluate(`(async () => {
      const { toWorld } = await import('/src/data/campusV2.js');
      const scene = window.__game.scene.getScene('Campus');
      const [x, y] = ${START_ONLY} ? [scene.player.x, scene.player.y] : toWorld(${JSON.stringify(SPOT_M)}).map((v) => Math.floor(v / 4) * 4 + 2);
      if (!${START_ONLY}) { scene.player.setPosition(x, y); scene.player.body?.reset?.(x, y); }
      return { x, y, game: [window.__game.scale.width, window.__game.scale.height], style: window.__campusStats.mapStyle };
    })()`);
    await sleep(900);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(dir, shot.name), Buffer.from(data, "base64"));
    console.log(`저장: ${join(dir, shot.name)} — 화면 ${shot.width}×${shot.height}(배율 ${shot.scale}), 게임 ${info.game.join("×")}, 그림체 ${info.style}, 캐릭터 (${info.x}, ${info.y})`);
  }
  ws.close();
} finally {
  browser.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* 브라우저가 아직 파일을 잡고 있으면 임시 폴더는 남김 */ }
}
