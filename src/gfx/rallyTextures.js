import { UI_FONT } from "../ui/theme.js";
// 스탬프 랠리 부스와 "시설 안내문" 팻말 그림입니다. textures.js처럼 외부 이미지 없이 코드로 직접 그립니다.

export const BOOTH_TEXTURE = "rally-booth";
/*
 * 부스 그림 크기와 바닥 기준점(부스 자리 = 테이블 · 다리가 놓인 바닥 가운데).
 * 12/2 19차: 주인공(32×32 시트를 2/3 배율로 놓음)과 화소 크기가 같도록 50×50으로 다시 그렸습니다.
 *   화면에는 BOOTH_SCALE × scale 배율로 놓습니다 — BOOTH_SCALE 0.72일 때 정확히 2/3(주인공과 같은 화소 크기)이 되는 값이 scale = 25/27.
 *   보이는 그림은 지붕 폭 48화소 = 32px(예전 44 × 0.8 = 35.2px의 약 91%), 높이 48화소 = 32px(예전 36px의 약 89%).
 */
export const BOOTH_SIZE = { w: 50, h: 50, originX: 25, originY: 42, scale: 25 / 27 };

const hexRgb = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
// 부스 색. 디자인(파랑 · 하양 캐노피, 남색 테이블 천, 은색 다리)은 예전 그대로이고 면마다 밝음 · 중간 · 어두움 3단계로 나눴습니다.
export const BOOTH_COLORS = {
  outline: "#0d1222",
  blueLight: "#5a94ea", blue: "#2f6fd0", blueDark: "#2459b0", blueFold: "#1f4f9c",
  whiteLight: "#ffffff", white: "#f0f4fa", whiteDark: "#d3dcea", whiteFold: "#b4c1d6",
  poleLight: "#f4f7fb", pole: "#c9d1dc", poleDark: "#8f99a8", poleBack: "#6f7a8a", foot: "#4a5566",
  tableEdge: "#5a70b5", tableTop: "#34467c", tableTopShade: "#2a3966", clothLight: "#2a3a6b", cloth: "#1e2a50", clothDark: "#141c36", hem: "#0f1730",
  paper: "#f4f7fb", paperShade: "#cfd9e8", stampWood: "#8a5c3c", stampWoodDark: "#6b4428", stampRed: "#d93f3f", stampRedDark: "#a82c2c",
  // 부스 안 사람(주인공과 같은 그림체: 검은 윤곽선, 큰 머리, 눈 2×2 + 흰자, 볼 홍조). 갈색 단발 + 노란 조끼 + 빨간 목걸이 명찰
  hair: "#6b4428", hairLight: "#946238", hairDark: "#452a18", skin: "#fac49a", skinShade: "#e8a57e", eye: "#301e30", eyeWhite: "#fcfefd", blush: "#ee8269", mouth: "#d56952",
  vest: "#f2c94c", vestDark: "#c99a2e", collar: "#f4f7fb", lanyard: "#d93f3f",
};
// 사람(16화소 폭, 머리 ~ 어깨 · 팔. 그 아래는 테이블에 가려짐). 글자 = 색: K 윤곽 · h/H/d 머리 · s/S 피부 · w 흰자 · e 눈 · b 홍조 · m 입 · v/V 조끼 · c 옷깃 · l 명찰 줄
const BOOTH_PERSON = [
  "....KKKKKKKK....",
  "...KhhHHhhhhK...",
  "..KhhHHhhhhhhK..",
  ".KhhhhhhhhhhhhK.",
  ".KhdhhhhhhhhdhK.",
  ".KhdssdhhdssdhK.",
  ".KdssssssssssdK.",
  ".KdswessssewsdK.",
  ".KdswessssewsdK.",
  "..KsbssssssbsK..",
  "...KsssmmsssK...",
  "....KKSssSKK....",
  "...KKvcSScvKK...",
  "..KvvvcllcvvvK..",
  ".KvvVvvllvvVvvK.",
  ".KvvKvvvvvvKvvK.",
  ".KsSKvvvvvvKSsK.",
];
const PERSON_KEY = { K: "outline", h: "hair", H: "hairLight", d: "hairDark", s: "skin", S: "skinShade", w: "eyeWhite", e: "eye", b: "blush", m: "mouth", v: "vest", V: "vestDark", c: "collar", l: "lanyard" };

/*
 * 행사용 접이식 캐노피 텐트(약간 위에서 내려다본 3/4 시점)의 화소(RGBA). 브라우저 API를 쓰지 않아 테스트 · 비교 그림에서도 그릴 수 있습니다.
 * - 지붕: 파란색 · 흰색이 번갈아 나뉜 사각 캐노피(6줄), 가장자리에 짧은 파란 천 테두리 + 아래 물결, 가운데 솟은 꼭대기
 * - 다리 4개: 앞다리 2개는 길게 바닥 끝까지, 뒷다리 2개는 짧고 안쪽으로(원근)
 * - 안쪽: 짙은 남색 천을 덮은 긴 테이블(종이 · 인주 도장), 테이블 뒤에 사람 1명, 바닥 그림자
 * 12/2 19차(그림만 다듬음): 바깥 1px 어두운 윤곽선, 줄마다 밝은 선 · 접힌 선, 지붕 위아래 명암, 다리 금속 하이라이트, 테이블 천 주름 · 윗면 그늘.
 */
export function boothPixels() {
  const { w, h } = BOOTH_SIZE;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const C = Object.fromEntries(Object.entries(BOOTH_COLORS).map(([k, v]) => [k, hexRgb(v)]));
  const dot = (name, x, y, alpha = 255) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4, c = C[name]; rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = alpha; };
  const px = (name, x, y, pw = 1, ph = 1) => { for (let yy = y; yy < y + ph; yy++) for (let xx = x; xx < x + pw; xx++) dot(name, xx, yy); };
  const filled = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] === 255;

  // 뒷다리(짧고 안쪽, 그늘진 쪽)
  [12, 36].forEach((x) => { px("poleDark", x, 20, 1, 18); px("poleBack", x + 1, 20, 1, 18); px("foot", x, 38, 2, 1); });

  // 사람(테이블 뒤, 아래를 봄)
  BOOTH_PERSON.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ".") dot(PERSON_KEY[ch], 17 + i, 15 + j); }));

  // 테이블: 밝은 앞 모서리 → 윗면(뒤쪽은 캐노피 그늘) → 앞으로 늘어진 짙은 남색 천(주름: 밝은 줄 · 어두운 줄) → 밑단
  px("tableTopShade", 8, 31, 34, 1);
  px("tableTop", 8, 32, 34, 2);
  px("tableEdge", 8, 34, 34, 1);
  px("clothDark", 8, 35, 34, 1); // 윗면 모서리 바로 아래 그늘
  px("cloth", 8, 36, 34, 8);
  for (let x = 8; x < 42; x++) { const m = (x - 8) % 7; if (m === 2) px("clothLight", x, 36, 1, 7); if (m === 5) px("clothDark", x, 36, 1, 8); }
  px("clothLight", 8, 36, 1, 8);
  px("clothDark", 41, 36, 1, 8);
  px("hem", 8, 44, 34, 1);
  // 테이블 위: 도장 찍을 종이와 인주 도장
  px("paper", 12, 32, 6, 2); px("paperShade", 12, 33, 6, 1); px("paperShade", 17, 32, 1, 1);
  px("stampWood", 33, 29, 2, 3); px("stampWoodDark", 34, 29, 1, 3);
  px("stampRed", 32, 32, 5, 2); px("stampRedDark", 32, 33, 5, 1);

  // 앞다리(길게, 바닥까지): 왼쪽 밝은 선 · 오른쪽 그늘, 가운데 접이 마디, 발
  [3, 45].forEach((x) => {
    px("poleLight", x, 20, 1, 27); px("poleDark", x + 1, 20, 1, 27);
    px("pole", x, 32, 2, 2); px("poleDark", x, 34, 2, 1);
    px("foot", x, 47, 2, 1);
  });

  // 지붕: 위쪽이 좁은 사다리꼴(위에서 내려다본 사각 캐노피의 앞면), 파랑 · 하양 6줄. 줄 왼쪽 끝 = 밝은 선, 오른쪽 끝 = 접힌 선, 위 2줄 밝게 · 아래 2줄 어둡게
  const top = { y: 4, x0: 11, x1: 39 }, bottom = { y: 16, x0: 1, x1: 49 };
  for (let y = top.y; y < bottom.y; y++) {
    const k = (y - top.y) / (bottom.y - 1 - top.y);
    const x0 = Math.round(top.x0 + (bottom.x0 - top.x0) * k), x1 = Math.round(top.x1 + (bottom.x1 - top.x1) * k);
    const edge = (i) => Math.round(x0 + ((x1 - x0) * i) / 6); // i번째 줄의 왼쪽 끝
    for (let x = x0; x < x1; x++) {
      let stripe = 0;
      while (stripe < 5 && x >= edge(stripe + 1)) stripe++;
      const tone = stripe % 2 === 0 ? "blue" : "white";
      const first = x === edge(stripe), last = x === edge(stripe + 1) - 1;
      const shade = last ? "Fold" : y - top.y < 2 || first ? "Light" : bottom.y - y <= 2 ? "Dark" : "";
      dot(tone + shade, x, y);
    }
  }
  // 꼭대기(가운데 솟은 부분)
  px("blueDark", 23, 1, 4, 1); px("whiteLight", 23, 2, 4, 2); px("whiteDark", 26, 2, 1, 2);
  // 가장자리 천 테두리: 흰 가는 띠 → 파란 띠(밝음 · 중간 · 어두움, 8화소마다 이음선) → 아래 물결
  px("whiteDark", 1, 16, 48, 1);
  px("blueLight", 1, 17, 48, 1); px("blue", 1, 18, 48, 1); px("blueDark", 1, 19, 48, 1);
  for (let x = 8; x < 48; x += 8) px("blueFold", x, 17, 1, 3);
  for (let x = 1; x < 49; x += 4) { px("blue", x, 20, 3, 1); dot("blueDark", x + 2, 20); }

  // 바깥 1px 어두운 윤곽선(주인공 시트와 같은 방식): 칠해진 화소와 맞닿은 빈 화소
  const edgeCells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) edgeCells.push([x, y]);
  edgeCells.forEach(([x, y]) => dot("outline", x, y));

  // 바닥 그림자(살짝, 빈 화소에만)
  const shadow = (x, y, pw, ph) => { for (let yy = y; yy < y + ph; yy++) for (let xx = x; xx < x + pw; xx++) if (xx >= 0 && yy >= 0 && xx < w && yy < h && rgba[(yy * w + xx) * 4 + 3] === 0) { const i = (yy * w + xx) * 4; rgba[i] = 16; rgba[i + 1] = 24; rgba[i + 2] = 42; rgba[i + 3] = 56; } };
  shadow(7, 39, 36, 2); shadow(3, 41, 44, 7); shadow(7, 48, 36, 2);
  return { w, h, rgba };
}

function createBoothCanvas() {
  const { w, h, rgba } = boothPixels();
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").putImageData(new ImageData(rgba, w, h), 0, 0);
  return canvas;
}

export function registerRallyTextures(scene) {
  if (!scene.textures.exists(BOOTH_TEXTURE)) scene.textures.addCanvas(BOOTH_TEXTURE, createBoothCanvas());
}

/*
 * 나무 팻말(기둥 + 판, 판에 글자). 글자가 또렷하도록 3배 해상도로 그리고 화면에는 1/3로 줄여 놓습니다.
 * - angled: 문이 옆(왼쪽 · 오른쪽)을 보는 건물용. 판을 비스듬히(3/4 각도) 돌려 글자가 읽히게 합니다.
 *   mirror가 true면 반대쪽(왼쪽)을 보는 모양.
 * 반환: { key, scale, originX, originY } — 기준점은 기둥 밑동(팻말 자리의 발밑).
 */
export const SIGN_RES = 3; // 그림 해상도 배율(크기 배율 SIGN_SCALE은 src/data/stampRallySpots.js)
export const SIGN_FONT_PX = 6; // 판 글자 크기(월드 px). 안내원 발밑 이름표(6px)와 같게
export function signTexture(scene, text, { angled = false, mirror = false } = {}) {
  const key = `rally-sign:${angled ? (mirror ? "L" : "R") : "F"}:${text}`;
  const S = SIGN_RES;
  const font = `600 ${SIGN_FONT_PX * S}px ${UI_FONT}`; // 12/3: 팻말 글자도 화면 글꼴(Pretendard)로
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = font;
  const textW = Math.ceil(probe.measureText(text).width / S);
  const boardW = textW + 6;
  const boardH = 11;
  const postH = 13;
  const skew = angled ? 0.24 : 0; // 판 오른쪽이 이만큼 올라감(1px당)
  const squeeze = angled ? 0.84 : 1; // 비스듬히 본 판은 가로가 조금 짧아 보임
  const drawnW = Math.ceil(boardW * squeeze);
  const rise = Math.ceil(drawnW * skew);
  const W = drawnW + 2;
  const H = boardH + rise + postH;
  const info = { key, scale: 1 / S, originX: 0.5, originY: 1, width: W, height: H };
  if (scene.textures.exists(key)) return info;

  const canvas = document.createElement("canvas");
  canvas.width = W * S;
  canvas.height = H * S;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const px = (color, x, y, pw = 1, ph = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x * S), Math.round(y * S), Math.round(pw * S), Math.round(ph * S));
  };
  // 기둥(판 뒤 가운데 아래)
  const postX = Math.floor(W / 2) - 1;
  const boardBottom = rise / 2 + boardH;
  px("#6b4a2f", postX, boardBottom - 2, 3, H - boardBottom + 2);
  px("#8a5c3c", postX, boardBottom - 2, 1, H - boardBottom + 2);
  px("#4a321f", postX, H - 1, 3, 1);

  // 판 + 글자를 따로 그린 뒤, 비스듬한 팻말이면 기울여 붙입니다.
  const board = document.createElement("canvas");
  board.width = boardW * S;
  board.height = boardH * S;
  const b = board.getContext("2d");
  const bpx = (color, x, y, pw, ph) => {
    b.fillStyle = color;
    b.fillRect(x * S, y * S, pw * S, ph * S);
  };
  bpx("#5b3a26", 0, 0, boardW, boardH);
  bpx("#c9a36b", 1, 1, boardW - 2, boardH - 2);
  bpx("#dcb980", 1, 1, boardW - 2, 1);
  bpx("#b8925a", 1, boardH - 3, boardW - 2, 1);
  b.font = font;
  b.textBaseline = "middle";
  b.textAlign = "center";
  b.fillStyle = "#2a1a0c";
  b.fillText(text, (boardW * S) / 2, (boardH * S) / 2 + S * 0.5);

  ctx.save();
  if (mirror) {
    ctx.translate(W * S, 0);
    ctx.scale(-1, 1);
  }
  // x가 늘수록 y가 줄어드는 기울임(오른쪽이 위로). 거울 모양이면 글자가 뒤집히지 않게 판만 다시 뒤집습니다.
  ctx.transform(squeeze, -skew * squeeze, 0, 1, S, rise * S);
  if (mirror) {
    ctx.translate(boardW * S, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(board, 0, 0);
  ctx.restore();
  if (angled) {
    // 판 옆면(두께): 가까운 쪽 끝에 어두운 세로 줄
    const edgeX = mirror ? 0 : W - 1;
    const edgeY = mirror ? rise : 0;
    px("#4a321f", edgeX, edgeY, 1, boardH);
  }
  scene.textures.addCanvas(key, canvas);
  return info;
}
