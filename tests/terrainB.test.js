// 새 그림체(?mapStyle=b) 전용 지형 변경(12/1 종헌 승인): 본관 앞 데크 계단 · 지하주차장 입구 · 역사관 밑 미네르바 입구.
// 이 파일은 주소에 ?mapStyle=b 가 있는 것처럼 꾸며 놓고 모듈을 불러옵니다(다른 테스트 파일은 기본 그림 기준 — 파일마다 따로 실행됨).
// 기준: docs/GRAPHICS.md 14-8. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location = { search: "?mapStyle=b" };
const v2 = await import("../src/data/campusV2.js");
const { DECK_STEPS_M, MINERVA_ENTRANCE_M, PARKING_RAMP_M } = await import("../src/data/campusV2Data.js");
const { guideSpotOf } = await import("../src/data/guides.js");
const { placeBuildingLabel } = await import("../src/data/buildingLabels.js");
const { signSpotOf } = await import("../src/data/stampRallySpots.js");
const { CELL_PX, GRID_H, GRID_W, toWorld, toMetersM, walkGridOf } = v2;

const fnv = (a) => {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};
const inRect = (r, E, N) => E >= r.e0 && E < r.e1 && N >= r.n0 && N < r.n1;
const cellM = (k) => toMetersM((k % GRID_W) * CELL_PX + 2.5, Math.floor(k / GRID_W) * CELL_PX + 2.5);
const feetAt = (m) => { const [x, y] = toWorld(m); return [Math.round((x - 2) / 4) * 4 + 2, Math.round((y - 2) / 4) * 4 + 2]; };

test("새 그림체 변형: 주소에 ?mapStyle=b 가 있을 때만 켜지고, 기본 판정 격자는 main 그대로", () => {
  assert.equal(v2.MAP_VARIANT, "b");
  const base = walkGridOf("default");
  assert.equal(fnv(base), "67cdc6ba", "기본 판정 격자가 main과 다름");
  assert.equal(base.reduce((s, v) => s + v, 0), 61383);
  assert.equal(v2.walkGrid(), walkGridOf("b"));
});

test("걷기 판정이 바뀌는 칸 = 데크 계단(열림) + 미네르바 입구의 유리벽 줄 · 옆벽 · 화단(막힘)뿐", () => {
  const base = walkGridOf("default"), b = walkGridOf("b");
  const D = DECK_STEPS_M, M = MINERVA_ENTRANCE_M;
  let opened = 0, glass = 0, walls = 0, planter = 0;
  for (let k = 0; k < base.length; k++) {
    if (base[k] === b[k]) continue;
    const [E, N] = cellM(k);
    if (b[k]) {
      assert.ok(inRect(D, E, N), `데크 계단 밖의 칸이 열림 (${E.toFixed(1)}, ${N.toFixed(1)})`);
      assert.ok(N >= D.n0 + D.wallS && !inRect(D.block, E, N), "옆벽 · 콘크리트 블록은 열지 않음");
      opened += 1;
    } else if (inRect(M.planter, E, N)) planter += 1;
    else if (E >= M.e0 && E < M.e1 && N >= M.n0 && N < M.n1 && E < M.glassTo) glass += 1;
    else if (E >= M.e0 && E < M.e1 && ((N >= M.n0 - M.wall && N < M.n0) || (N >= M.n1 && N < M.n1 + M.wall && E >= M.northWallFrom))) walls += 1; // 남쪽 옆벽 · 계단 북쪽 옆벽
    else assert.fail(`승인되지 않은 칸이 막힘 (${E.toFixed(1)}, ${N.toFixed(1)})`);
  }
  // 칸 수를 고정해 두어, 범위가 바뀌면 테스트가 알려 줍니다(보고서의 "바뀐 걷기 칸 수")
  assert.deepEqual({ opened, glass, walls, planter }, { opened: 407, glass: 20, walls: 34, planter: 14 });
});

test("지하주차장 경사로 전체와 미네르바 유리벽 줄은 걸을 수 없다", () => {
  const b = walkGridOf("b");
  const P = PARKING_RAMP_M, M = MINERVA_ENTRANCE_M;
  for (let k = 0; k < b.length; k++) {
    const [E, N] = cellM(k);
    if (E > P.e0 + 0.5 && E < P.e1 - 0.5 && N > P.n0 + 0.5 && N < P.n1 - 0.5) assert.equal(b[k], 0, `주차장 경사로 칸 (${E.toFixed(1)}, ${N.toFixed(1)})이 열려 있음`);
    if (E >= M.e0 && E < M.glassTo && N >= M.n0 && N < M.n1) assert.equal(b[k], 0, "유리벽 줄이 열려 있음");
  }
  // 유리문 바로 앞(마당 바닥)까지는 갈 수 있고, 그 안쪽으로는 못 들어감
  const door = [(M.glassTo + M.courtTo) / 2, (M.n0 + M.n1) / 2];
  assert.ok(v2.fits(...feetAt(door)) && v2.isReachable(...feetAt(door)), "유리문 앞 마당에 갈 수 없음");
  assert.equal(v2.fits(...feetAt([M.e0 + 0.6, door[1]])), false, "유리벽 안으로 들어감");
});

test("데크 계단 · 미네르바 입구 계단은 시작 위치에서 걸어서 닿는다. 문 자리 · 시작 위치는 그대로", () => {
  const D = DECK_STEPS_M, M = MINERVA_ENTRANCE_M;
  // 데크 계단 3곳 + 미네르바 계단 중간 · 마당 가운데 · 마당 안쪽 + (동쪽 면 앞에 있던 예전 자리는 원래대로 걸을 수 있는 잔디)
  for (const m of [[(D.e0 + D.e1) / 2, -40], [D.e0 + 1, -55], [D.e1 - 1, -36], [(M.courtTo + M.e1) / 2, (M.n0 + M.n1) / 2], [(M.glassTo + M.courtTo) / 2, (M.n0 + M.n1) / 2], [M.glassTo + 2, (M.n0 + M.n1) / 2], [-4, 18], [2, 18]]) {
    const [x, y] = feetAt(m);
    assert.ok(v2.fits(x, y) && v2.isReachable(x, y), `(${m}) 에 갈 수 없음`);
  }
  assert.deepEqual(v2.SPAWN, { x: 998, y: 1378 });
  const doors = v2.BUILDINGS.map((b) => [b.id, v2.doorOf(b)?.x, v2.doorOf(b)?.y].join(":")).join(" ");
  assert.equal(fnv(Buffer.from(doors)), fnv(Buffer.from("main:1046:532 humanities:1222:251 tlc:1386:342 flc:1483:562 history:1162:638 minerva:934:807 law:674:527 union:570:588 social:510:670 library:618:1002 intl:1465:846 grad:1380:1170 press:1406:1415 cyber:894:1379 club:614:1216 faculty:430:1198 gatehouse:1070:1408")), "문 자리가 바뀜: " + doors);
});

test("Minerva Complex 이름표 · 시설 안내문 팻말 · 미니맵 이름표가 역사관 밑 입구 앞 마당으로 옮겨졌다", () => {
  const M = MINERVA_ENTRANCE_M;
  const minerva = v2.BUILDINGS.find((b) => b.id === "minerva");
  const inCourt = ({ x, y }, slack = 0) => { const [E, N] = toMetersM(x, y - slack); return E >= M.glassTo - 0.5 && E < M.courtTo + 0.5 && N >= M.n0 && N < M.n1; };
  const label = placeBuildingLabel(minerva, () => ({ w: 60, h: 14 }));
  assert.equal(label.fit, "fixed");
  // 이름표는 계단 맨 위 바로 앞(큰길 쪽 3.5m 안, 계단 폭 안) — 마당을 덮지 않게
  const [lE, lN] = toMetersM(label.x, label.y);
  assert.ok(lE >= M.e1 && lE < M.e1 + 3.5 && lN > M.n0 && lN < M.n1, `이름표 자리 (${lE.toFixed(1)}, ${lN.toFixed(1)})`);
  const guide = guideSpotOf(minerva);
  assert.deepEqual(guide, minerva.guideAt);
  assert.ok(inCourt(guide) && v2.fits(guide.x, guide.y) && v2.isReachable(guide.x, guide.y), "안내 자리가 마당 안의 갈 수 있는 칸이 아님");
  const sign = signSpotOf(minerva);
  assert.deepEqual([sign.x, sign.y], [guide.x, guide.y]);
  // 팻말에 다가설 수 있는 칸이 있음(팻말 둘레 20px 안)
  let near = 0;
  for (let dy = -20; dy <= 20; dy += 4) for (let dx = -20; dx <= 20; dx += 4) if ((dx || dy) && v2.fits(guide.x + dx, guide.y + dy) && v2.isReachable(guide.x + dx, guide.y + dy)) near += 1;
  assert.ok(near >= 8, "팻말 둘레에 설 수 있는 칸: " + near);
  const [mx, my] = toMetersM(...minerva.mapLabel);
  assert.ok(Math.abs(mx - M.mapLabel[0]) < 0.1 && Math.abs(my - M.mapLabel[1]) < 0.1, "미니맵 이름표 자리");
});

test("퀴즈 상자는 데크 계단 · 미네르바 입구에 생기지 않고, 마당에서는 캐릭터 그림을 바닥 깊이만큼 내려 그린다", () => {
  const spots = v2.quizSpots();
  assert.ok(spots.length > 300);
  for (const s of spots) assert.equal(v2.inTerrainB(s.x, s.y), false, `퀴즈 상자 자리 (${s.x}, ${s.y})`);
  const M = MINERVA_ENTRANCE_M;
  const mid = (M.n0 + M.n1) / 2;
  assert.equal(v2.groundDropB(...toWorld([M.courtTo - 1, mid])), M.depthPx);
  assert.equal(v2.groundDropB(...toWorld([M.e1 + 1, mid])), 0);
  assert.equal(v2.groundDropB(...toWorld([0, M.n0 - 3])), 0);
  let prev = 0;
  for (let E = M.e1 - 0.2; E > M.courtTo; E -= 0.5) { const d = v2.groundDropB(...toWorld([E, mid])); assert.ok(d >= prev && d <= M.depthPx, "계단을 내려갈수록 깊어짐"); prev = d; }
});

test("본관: 시설 안내문 팻말은 열주를 가리지 않게 정문에서 2.5~3칸 옆, 다가가서 열 수 있다. 탑 그림은 바닥과 따로 올린다", async () => {
  const { signTalkPoint } = await import("../src/data/stampRallySpots.js");
  const { overlayPlacementsB } = await import("../src/gfx/campusV2PaintB.js");
  const { MAIN } = await import("../src/gfx/campusV2BuildingsB.js");
  const main = v2.BUILDINGS.find((b) => b.id === "main");
  const sign = signSpotOf(main), front = v2.doorFrontOf(main);
  assert.ok(sign.attached && sign.along >= 40 && sign.along <= 52, "정문에서 팻말까지 " + sign.along + "px");
  assert.ok(Math.abs(sign.x - front.x) > MAIN.half + 4, "팻말이 열주(반폭 " + MAIN.half + "px) 밖");
  const talk = signTalkPoint(sign);
  let near = 0;
  for (let dy = -12; dy <= 24; dy += 4) for (let dx = -16; dx <= 16; dx += 4) { const x = Math.round((talk.x + dx - 2) / 4) * 4 + 2, y = Math.round((talk.y + dy - 2) / 4) * 4 + 2; if (v2.fits(x, y) && v2.isReachable(x, y)) near += 1; }
  assert.ok(near >= 6, "팻말 앞에 설 수 있는 칸: " + near);
  assert.deepEqual([v2.doorOf(main).x, v2.doorOf(main).y], [1046, 532]);
  // 탑: 열주 폭의 1.2~1.4배, 보이는 벽 높이 84px(몸통 10층 + 크라운 2층), 밑변이 정문보다 화면 위쪽(건물 안쪽) — 정문 앞 캐릭터는 탑보다 앞
  const [tower] = overlayPlacementsB();
  assert.equal(tower.key, "tower");
  const porticoW = MAIN.half * 2;
  assert.ok(tower.w >= porticoW * 1.2 && tower.w <= porticoW * 1.6, `탑 그림 폭 ${tower.w}px, 열주 ${porticoW}px`);
  assert.equal(MAIN.towerTop - MAIN.blockH, 84);
  assert.ok(tower.baseY < front.y, "탑 밑변 y " + tower.baseY);
});
