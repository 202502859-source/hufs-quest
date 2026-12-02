// 새 그림체(?mapStyle=b) 전용 지형 변경(12/1 종헌 승인): 본관 앞 데크 계단 · 지하주차장 입구 · 역사관 밑 미네르바 입구.
// 이 파일은 주소에 ?mapStyle=b 가 있는 것처럼 꾸며 놓고 모듈을 불러옵니다(다른 테스트 파일은 기본 그림 기준 — 파일마다 따로 실행됨).
// 기준: docs/GRAPHICS.md 14-8. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location = { search: "?mapStyle=b" };
const v2 = await import("../src/data/campusV2.js");
const { DECK_STEPS_M, HISTORY_FOUNTAIN_M, MINERVA_ENTRANCE_M, PARKING_RAMP_M } = await import("../src/data/campusV2Data.js");
const { guideSpotOf } = await import("../src/data/guides.js");
const { placeBuildingLabel } = await import("../src/data/buildingLabels.js");
const { signSpotOf } = await import("../src/data/stampRallySpots.js");
const { CELL_PX, GRID_H, GRID_W, toWorld, toMetersM, walkGridOf } = v2;

// cyberBack(12차): 사이버관 뒤편 캔틸레버 아래 유리 로비 띠 23칸. 계단의 화단 상자 2개(16칸)는 14차부터 막지 않음(걸어서 통과)
// libOpen · libBlock(14차 → 15차): 도서관 ~ 교수연구동 사이 길 — 맵 바깥이던 칸과 빵명장 둘레의 찻길(15차)을 보도 · 데크로 엶, 찻길 옆 · 찻길 끝 가로수 화단 + 빵명장 둥근 화단을 막음.
//   16차(12/1 종헌): 옛 빵명장 자리 등 맵 바깥을 보도로 메우고(+154), 빵명장 남쪽 ~ 횡단보도 사이 찻길도 보도로(+116) → 314칸에서 584칸. 양옆 가로수 화단은 그대로라 막는 칸 72 유지
//   15차(12/1 종헌): 빵명장을 찻길 자리로 옮기고 둘레 찻길을 보도로 → 203 · 93칸에서 바뀜(건물 자리는 원래 찻길 · 맵 바깥이라 이미 막혀 있어 세지 않음)
// moveOpen · moveBlock(12/2 18차): 국제관 · 대학원을 운동장과 나란하게 돌리고 출판부 자리에 신관을 세움 — 재질 격자(건물 윤곽)가 그림체마다 달라진 칸.
//   옛 건물 자리 855칸이 열리고 새 건물 자리 946칸이 막힘. 범위는 캠퍼스 동쪽(운동장 오른쪽)의 세 건물 둘레뿐(아래 MOVED_18_PX)
const EXPECTED_CELLS = { opened: 407, glass: 9, walls: 19, planter: 7, fountain: 98, cyberBack: 23, libOpen: 584, libBlock: 72, moveOpen: 855, moveBlock: 946 };
const MOVED_18_PX = { x0: 1350, y0: 730, x1: 1580, y1: 1420 };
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

// 미네르바 입구(부채꼴)의 몇 군데 자리(미터)
const M = MINERVA_ENTRANCE_M, F = HISTORY_FOUNTAIN_M;
const fan = (r, deg) => [M.center[0] + r * Math.cos((deg * Math.PI) / 180), M.center[1] + r * Math.sin((deg * Math.PI) / 180)];

test("걷기 판정이 바뀌는 칸 = 데크 계단(열림) + 동쪽 미네르바 입구의 유리벽 줄 · 옆벽 · 화단(막힘) + 남쪽 분수 수반(막힘)뿐", () => {
  const base = walkGridOf("default"), b = walkGridOf("b");
  const D = DECK_STEPS_M;
  let opened = 0, glass = 0, walls = 0, planter = 0, fountain = 0, cyberBack = 0, libOpen = 0, libBlock = 0, moveOpen = 0, moveBlock = 0;
  const matOld = v2.rasterOf("default").mat, matNew = v2.rasterOf("b").mat;
  for (let k = 0; k < base.length; k++) {
    if (base[k] === b[k]) continue;
    const [E, N] = cellM(k);
    const cx = (k % GRID_W) * CELL_PX + 2, cy = Math.floor(k / GRID_W) * CELL_PX + 2;
    // 18차: 건물 윤곽이 달라 막힘 여부가 바뀐 칸(세 건물 둘레 안에서만 허용)
    if (v2.isBlockedMat(matOld[cy * v2.WORLD_W + cx]) !== v2.isBlockedMat(matNew[cy * v2.WORLD_W + cx])) {
      assert.ok(cx >= MOVED_18_PX.x0 && cx < MOVED_18_PX.x1 && cy >= MOVED_18_PX.y0 && cy < MOVED_18_PX.y1, `18차 범위 밖에서 건물 윤곽이 바뀜 (${cx}, ${cy})`);
      if (b[k]) moveOpen += 1; else moveBlock += 1;
      continue;
    }
    const lib = v2.libBackChangePx(cx, cy);
    if (lib === "open" && b[k]) { libOpen += 1; continue; }
    if (lib === "block" && !b[k]) { libBlock += 1; continue; }
    if (b[k]) {
      assert.ok(inRect(D, E, N), `데크 계단 밖의 칸이 열림 (${E.toFixed(1)}, ${N.toFixed(1)})`);
      assert.ok(N >= D.n0 + D.wallS && !inRect(D.block, E, N), "옆벽 · 콘크리트 블록은 열지 않음");
      opened += 1;
    } else if (inRect(F, E, N)) fountain += 1;
    else if (inRect(M.planter, E, N)) planter += 1;
    else if (v2.minervaSideWallM(E, N)) walls += 1;
    else if (v2.minervaPitM(E, N) && E < M.wallE + M.glassDepth) glass += 1;
    else if (v2.cyberBackBlockPx((k % GRID_W) * CELL_PX + 2, Math.floor(k / GRID_W) * CELL_PX + 2)) cyberBack += 1;
    else assert.fail(`승인되지 않은 칸이 막힘 (${E.toFixed(1)}, ${N.toFixed(1)})`);
  }
  // 칸 수를 고정해 두어, 범위가 바뀌면 테스트가 알려 줍니다(보고서의 "바뀐 걷기 칸 수")
  assert.deepEqual({ opened, glass, walls, planter, fountain, cyberBack, libOpen, libBlock, moveOpen, moveBlock }, EXPECTED_CELLS);
});

test("지하주차장 경사로 · 분수 수반 · 미네르바 유리벽 줄은 걸을 수 없다. 5차에 남쪽 면에 만들었던 계단 자리는 수반을 빼고 원래대로", () => {
  const base = walkGridOf("default"), b = walkGridOf("b");
  const P = PARKING_RAMP_M;
  for (let k = 0; k < b.length; k++) {
    const [E, N] = cellM(k);
    if (E > P.e0 + 0.5 && E < P.e1 - 0.5 && N > P.n0 + 0.5 && N < P.n1 - 0.5) assert.equal(b[k], 0, `주차장 경사로 칸 (${E.toFixed(1)}, ${N.toFixed(1)})이 열려 있음`);
    if (inRect(F, E, N)) assert.equal(b[k], 0, "분수 수반 칸이 열려 있음");
    // 5차 자리(E -24 ~ 1, N -9.8 ~ 0.2) 가운데 수반이 아닌 곳은 기본 판정 그대로
    if (E >= -24 && E < 1 && N >= -9.8 && N < 0.2 && !inRect(F, E, N)) assert.equal(b[k], base[k], `예전 남쪽 계단 자리 (${E.toFixed(1)}, ${N.toFixed(1)})가 원래대로가 아님`);
  }
  // 유리문 바로 앞(마당 바닥)까지는 갈 수 있고, 그 안쪽으로는 못 들어감
  const door = [M.wallE + M.glassDepth + 1.4, M.center[1]];
  assert.ok(v2.fits(...feetAt(door)) && v2.isReachable(...feetAt(door)), "유리문 앞 마당에 갈 수 없음");
  assert.equal(v2.fits(...feetAt([M.wallE + 0.3, M.center[1]])), false, "유리벽 안으로 들어감");
  // 수반 테두리 바깥 보도는 그대로 걸을 수 있음
  assert.ok(v2.fits(...feetAt([F.e1 + 2.5, (F.n0 + F.n1) / 2])) && v2.fits(...feetAt([(F.e0 + F.e1) / 2, F.n0 - 2.5])), "수반 바깥 보도");
});

test("데크 계단 · 미네르바 부채꼴 계단 · 마당은 시작 위치에서 걸어서 닿는다. 문 자리 · 시작 위치는 그대로", () => {
  const D = DECK_STEPS_M;
  const mid = (M.courtR + M.outerR) / 2;
  for (const m of [[(D.e0 + D.e1) / 2, -40], [D.e0 + 1, -55], [D.e1 - 1, -36], fan(mid, 0), fan(mid, 20), fan(mid, -20), fan(M.outerR - 0.6, 0), fan(M.courtR - 1.2, 0)]) {
    const [x, y] = feetAt(m);
    assert.ok(v2.fits(x, y) && v2.isReachable(x, y), `(${m.map((v) => v.toFixed(1))}) 에 갈 수 없음`);
  }
  assert.deepEqual(v2.SPAWN, { x: 998, y: 1378 });
  const doors = v2.BUILDINGS.map((b) => [b.id, v2.doorOf(b)?.x, v2.doorOf(b)?.y].join(":")).join(" ");
  // 문 자리는 역사기념관만 바뀜(12/1 8차: 남쪽 면, 분수 수반 바로 옆 — 기본 그림에서는 1162:638 그대로)
  // 12/2 18차: 국제관(1465:846 → 1442:870) · 대학원(1380:1170 → 1379:1178)은 건물과 함께 돌았고, 출판부(1406:1415) 칸은 신관(1379:1346)이 됨. 예전 그림의 문 자리는 tests/mapClassic.test.js가 그대로 지킴
  assert.equal(doors, "main:1046:532 humanities:1222:251 tlc:1386:342 flc:1483:562 history:1120:614 minerva:934:807 law:674:527 union:570:588 social:510:670 library:618:1002 intl:1442:870 grad:1379:1178 newhall:1379:1346 cyber:894:1379 club:614:1216 faculty:430:1198 gatehouse:1070:1408");
  // 역사기념관 문 앞 칸은 부채꼴 계단 · 옆벽과 겹치지 않음
  const history = v2.BUILDINGS.find((b) => b.id === "history");
  const front = v2.doorFrontOf(history);
  assert.ok(v2.fits(front.x, front.y) && v2.isReachable(front.x, front.y), "역사관 문 앞");
  // 8차: 문이 수반과 맞닿는 자리라 문 앞 칸은 수반 둘레 1m 여유(inTerrainB, 퀴즈 상자 금지 범위) 안입니다. 대신 미네르바 입구 마당 · 계단 밖이고 수반 물 밖인지를 봅니다(아래)
  assert.equal(v2.minervaPitM(...toMetersM(front.x, front.y)), null, "역사기념관 문 앞이 미네르바 입구 안");
  // 새 문은 남쪽 면(N -0.8, 화면에서 건물 왼쪽의 좁은 면) 위, 분수 수반 동쪽 끝(E -19)에서 4m 안. 문 앞 칸은 수반 물 밖의 보도
  const [dE, dN] = toMetersM(v2.doorOf(history).x, v2.doorOf(history).y);
  assert.ok(Math.abs(dN - -0.8) < 1 && dE > F.e1 && dE < F.e1 + 4, `역사기념관 문 (${dE.toFixed(1)}, ${dN.toFixed(1)})`);
  assert.equal(v2.doorOf(history).face, "left");
  const [fE, fN] = toMetersM(front.x, front.y);
  assert.ok(fN < -0.8 && !(fE > F.e0 && fE < F.e1 && fN > F.n0 && fN < F.n1), "문 앞 칸이 건물 안이거나 수반 물 안");
  assert.ok(dN < M.center[1] - (M.wallE - M.center[0]) * Math.tan((M.half * Math.PI) / 180) - M.wall - 2, "문이 부채꼴 계단 · 옆벽과 겹치지 않음");
  // 부채꼴은 동쪽 면(N -0.8 ~ 28.4)의 남북 가운데
  assert.ok(Math.abs(M.center[1] - (-0.8 + 28.4) / 2) < 0.1, "부채꼴 중심 N");
});

test("이름표 2개는 역사기념관 지붕 위(역사기념관 위쪽 · Minerva Complex 아래쪽 입구 위), 시설 안내문 팻말은 마당 바닥 유리문 앞, 미니맵 이름표는 입구 자리", () => {
  const minerva = v2.BUILDINGS.find((b) => b.id === "minerva"), history = v2.BUILDINGS.find((b) => b.id === "history");
  // 이름 길이에 따른 이름표 크기 어림(글자 크기 10px 기준: 한글 한 글자 약 10px, 영문 약 5px + 여백 8px)
  const sized = (text) => (scale) => ({ w: Math.round(([...text].reduce((s, ch) => s + (/[가-힣]/.test(ch) ? 10 : 5), 0) + 8) * scale), h: Math.round(16 * scale) });
  const label = placeBuildingLabel(minerva, sized("Minerva Complex"));
  assert.equal(label.fit, "fixed");
  // 지붕 그림 = 바닥 모양 ∩ 벽 높이(32px)만큼 위로 올린 바닥 모양. 이름표 네 귀퉁이가 모두 그 안에 있어야 함
  const inFoot = (x, y) => { const [E, N] = toMetersM(x, y); return E > -33.1 && E < -6.2 && N > -0.8 && N < 28.4; };
  const onRoof = (l, size) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sx, sy]) => { const x = l.x + (sx * size.w) / 2, y = l.y + (sy * size.h) / 2; return inFoot(x, y) && inFoot(x, y + 32); });
  assert.ok(onRoof(label, sized("Minerva Complex")(label.scale)), "Minerva Complex 이름표가 지붕 그림 밖으로 나감");
  let hLabel = null;
  for (const name of ["역사기념관", "History Memorial Hall"]) {
    hLabel = placeBuildingLabel(history, sized(name));
    assert.equal(hLabel.fit, "fixed");
    assert.ok(onRoof(hLabel, sized(name)(hLabel.scale)), name + " 이름표가 지붕 그림 밖으로 나감(scale " + hLabel.scale + ")");
    assert.ok(hLabel.y + 8 * hLabel.scale + 4 <= label.y - 7, "두 이름표가 겹침");
  }
  assert.ok(label.scale < 1, "Minerva 이름표는 조금 작게");
  assert.ok(label.y > hLabel.y, "역사기념관이 위, Minerva가 아래");
  const guide = guideSpotOf(minerva);
  assert.deepEqual(guide, minerva.guideAt);
  const g = v2.minervaPitM(...toMetersM(guide.x, guide.y));
  assert.ok(g && g.step === 0, "안내 자리가 마당 바닥이 아님");
  assert.ok(v2.fits(guide.x, guide.y) && v2.isReachable(guide.x, guide.y), "안내 자리에 갈 수 없음");
  const sign = signSpotOf(minerva);
  assert.deepEqual([sign.x, sign.y], [guide.x, guide.y]);
  let near = 0;
  for (let dy = -20; dy <= 20; dy += 4) for (let dx = -20; dx <= 20; dx += 4) if ((dx || dy) && v2.fits(guide.x + dx, guide.y + dy) && v2.isReachable(guide.x + dx, guide.y + dy)) near += 1;
  assert.ok(near >= 8, "팻말 둘레에 설 수 있는 칸: " + near);
  const [mx, my] = toMetersM(...minerva.mapLabel);
  assert.ok(Math.abs(mx - M.mapLabel[0]) < 0.1 && Math.abs(my - M.mapLabel[1]) < 0.1, "미니맵 이름표 자리");
});

test("퀴즈 상자는 데크 계단 · 미네르바 입구 · 분수 수반에 생기지 않고, 부채꼴 계단을 내려갈수록 캐릭터 그림을 더 내려 그린다", () => {
  const spots = v2.quizSpots();
  assert.ok(spots.length > 300);
  for (const s of spots) assert.equal(v2.inTerrainB(s.x, s.y), false, `퀴즈 상자 자리 (${s.x}, ${s.y})`);
  assert.equal(v2.groundDropB(...toWorld(fan(M.courtR - 1, 0))), M.depthPx);
  assert.equal(v2.groundDropB(...toWorld(fan(M.outerR + 1, 0))), 0);
  assert.equal(v2.groundDropB(...toWorld(fan(M.outerR - 1, M.half + 12))), 0);
  for (const deg of [-25, 0, 25]) {
    let prev = 0;
    for (let r = M.outerR - 0.2; r > M.courtR; r -= 0.4) { const d = v2.groundDropB(...toWorld(fan(r, deg))); assert.ok(d >= prev && d <= M.depthPx, "계단을 내려갈수록 깊어짐"); prev = d; }
  }
  // 부채꼴: 바깥 호(큰길 쪽)의 단이 가장 넓고 안쪽으로 갈수록 좁아짐
  const widthAt = (r) => 2 * r * Math.sin((M.half * Math.PI) / 180);
  assert.ok(widthAt(M.outerR) > widthAt(M.courtR) * 1.4);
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

// 전체 지도(M, src/scenes/MapScene.js): 새 그림체에서 "Minerva Complex" 지도 이름표 자리가 역사기념관 앞 입구라 "역사기념관" 글자를 가렸음(12/2).
// 게임 화면과 같은 관계(역사기념관 위, Minerva Complex 바로 아래)로 쌓습니다. 이름표 크기는 개발 서버에서 잰 값(10px 글꼴, 한 · 영).
test("전체 지도: 역사기념관 · Minerva Complex 이름표가 위 · 아래로 나란히, 서로 · 스탬프 랠리 부스 점과 겹치지 않음(한 · 영)", async () => {
  const { stackMapLabels } = await import("../src/data/buildingLabels.js");
  const { WORLD } = await import("../src/data/world.js");
  const { readFileSync } = await import("node:fs");
  const MAP = { x: 92, y: 60 }, perWorld = 0.25; // MapScene: 지도 그림 410×383을 1배로, 월드 1640px → 410px
  const toMap = (wx, wy) => ({ x: MAP.x + wx * perWorld, y: MAP.y + wy * perWorld });
  const history = WORLD.buildings.find((b) => b.id === "history");
  const anchor = toMap(history.mapLabel[0], history.mapLabel[1]);
  const rect = (c, s) => ({ x: c.x - s.w / 2, y: c.y - s.h / 2, w: s.w, h: s.h });
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const booths = WORLD.buildings.filter((b) => b.booth).map((b) => { const p = toMap(b.booth.x, b.booth.y); return { id: b.id, x: p.x - 3, y: p.y - 3, w: 6, h: 6 }; });
  assert.equal(booths.length, 4);
  // [역사기념관 이름표, Minerva Complex 이름표] 크기: 한국어("역사기념관" 한 줄 · "Minerva/Complex" 두 줄), 영어("History/Memorial/Hall" 세 줄 · 두 줄)
  for (const [lang, up, down] of [["ko", { w: 54, h: 14 }, { w: 45, h: 26 }], ["en", { w: 46, h: 38 }, { w: 45, h: 26 }]]) {
    const s = stackMapLabels(anchor, up, down);
    const a = rect(s.upper, up), b = rect(s.lower, down);
    assert.ok(!hit(a, b), `${lang}: 두 이름표가 겹침`);
    assert.ok(a.y + a.h <= b.y, `${lang}: 역사기념관이 위, Minerva Complex가 아래`);
    assert.ok(b.y - (a.y + a.h) <= 2, `${lang}: 나란히(사이 2px 안)`);
    assert.equal(s.upper.x, s.lower.x, `${lang}: 가로 가운데 맞춤`);
    for (const dot of booths) assert.ok(!hit(a, dot) && !hit(b, dot), `${lang}: 부스 점(${dot.id})과 겹침`);
    // 지도 그림 안
    for (const r of [a, b]) assert.ok(r.x >= MAP.x && r.y >= MAP.y && r.x + r.w <= MAP.x + 410 && r.y + r.h <= MAP.y + 383, `${lang}: 지도 밖`);
  }
  // 새 그림체에서만 쌓음(예전 그림 전체 지도는 그대로)
  const src = readFileSync("src/scenes/MapScene.js", "utf8");
  assert.match(src, /if \(MAP_VARIANT === "b" && WORLD\.version === "v2"\) \{\s+const history = places\.findIndex/);
  assert.equal(src.match(/stackMapLabels\(/g).length, 1);
});

// 12차(12/1 20:05 종헌 확인): 사이버관 뒤편 — 잔디 띠에 낸 보도, 보도 옆 계단, 계단 위 높은 마당. 새 그림체에서만.
test("사이버관 뒤편: 보도 · 계단 · 높은 마당은 시작 위치에서 걸어서 닿고, 유리 로비 띠 · 화단 상자는 막힘. 퀴즈 상자는 계단 · 마당에 생기지 않음", async () => {
  const { CYBER_BACK_PX: CB } = await import("../src/data/campusV2Data.js");
  const feet = (x, y) => [Math.round((x - 2) / 4) * 4 + 2, Math.round((y - 2) / 4) * 4 + 2];
  const mid = (r) => feet((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2);
  // 보도 양 끝과 가운데, 계단 위아래, 마당 가운데
  for (const [x, y] of [feet(CB.path.x0 + 6, CB.path.y0 + 8), mid(CB.path), feet(CB.path.x1 - 6, CB.path.y0 + 8), feet(CB.stairs.x1 - 10, CB.stairs.y0 + 2), feet(CB.stairs.x1 - 10, CB.stairs.y1 - 2), feet((CB.yard.x0 + CB.yard.x1) / 2, CB.yard.y0)]) {
    assert.ok(v2.fits(x, y) && v2.isReachable(x, y), `(${x}, ${y}) 에 갈 수 없음`);
  }
  // 보도 → 계단 → 마당이 한 줄로 이어짐(화단 상자가 없는 열)
  const b = walkGridOf("b"), col = Math.floor((CB.stairs.x1 - 10) / CELL_PX);
  for (let y = CB.path.y0 + 2; y < CB.lobby.y0; y += CELL_PX) assert.equal(b[Math.floor(y / CELL_PX) * GRID_W + col], 1, `y ${y} 에서 끊김`);
  // 막힌 자리: 로비 띠 전체. 화단 상자 2개는 14차(12/1 종헌)부터 그림만 — 걸어서 통과
  for (let x = CB.lobby.x0 + 2; x < CB.lobby.x1; x += CELL_PX) for (let y = CB.lobby.y0 + 2; y < CB.lobby.y1; y += CELL_PX) assert.equal(b[Math.floor(y / CELL_PX) * GRID_W + Math.floor(x / CELL_PX)], 0, `로비 (${x}, ${y}) 열림`);
  assert.equal(CB.planters.length, 2);
  for (const p of CB.planters) for (let x = p.x0 + 2; x < p.x1; x += CELL_PX) for (let y = p.y0 + 2; y < p.y1; y += CELL_PX) assert.equal(b[Math.floor(y / CELL_PX) * GRID_W + Math.floor(x / CELL_PX)], 1, `화단 (${x}, ${y}) 막힘`);
  for (const p of CB.planters) { const [fx, fy] = feet((p.x0 + p.x1) / 2, p.y0); assert.ok(v2.fits(fx, fy) && v2.isReachable(fx, fy), "화단 자리를 걸어서 지나갈 수 없음"); }
  // 사각형은 4px 판정 칸에 맞춰져 있음(그림과 판정이 어긋나지 않게)
  for (const r of [CB.lobby, ...CB.planters, CB.stairs, CB.yard, CB.path]) for (const v of [r.x0, r.x1, r.y0, r.y1]) assert.equal(v % 2, 0);
  for (const r of [CB.lobby, ...CB.planters]) for (const v of [r.x0, r.x1, r.y0, r.y1]) assert.equal(v % CELL_PX, 0, "막는 사각형은 4px 칸 경계");
  // 낮은 상자 · 위쪽 좁은 계단은 그림만: 원래 사이버관 건물 자리(막힘 그대로)
  const cyber = v2.BUILDINGS.find((x) => x.id === "cyber");
  for (const r of [CB.box, CB.upperStair]) assert.equal(v2.matAt(Math.floor((r.x0 + r.x1) / 2), Math.floor((r.y0 + r.y1) / 2)), v2.BUILDING_BASE + cyber.index);
  // 퀴즈 상자 후보: 계단 · 마당 · 로비 · 상자 앞 띠에는 없음, 보도에는 있음
  const spots = v2.quizSpots();
  assert.equal(spots.filter((p) => v2.inCyberBackPx(p.x, p.y)).length, 0);
  // 예전 그림의 판정은 그대로
  const base = walkGridOf("default");
  assert.equal(fnv(base), "67cdc6ba");
});

// 12차 3 · 4단계(그림만): 본관 앞 판석 보도 · 잔디 · 코르텐 화단, Minerva 채광창 · 화분 · 대나무. 걷기 판정은 바뀌지 않습니다(바뀐 칸은 위 "걷기 판정이 바뀌는 칸" 테스트가 셉니다).
test("본관 앞 · Minerva 보완 데이터: 화단 상자 · 벤치 · 자갈은 잔디 범위 안, 채광창은 데크 계단 북쪽 · 분수 수반 남쪽, 그 자리의 걷기 판정은 예전 그대로", async () => {
  const { MAIN_FRONT_M: MF, MINERVA_EXTRAS_M: ME } = await import("../src/data/campusV2Data.js");
  const L = MF.lawn;
  for (const [e, n] of MF.planters) assert.ok(e - MF.planter.e / 2 > L.e0 && e + MF.planter.e / 2 < L.e1 && n - MF.planter.n / 2 > L.n0 && n + MF.planter.n / 2 < L.n1, `화단 (${e}, ${n})`);
  for (const b of MF.benches) assert.ok(b.e0 >= L.e0 && b.e1 <= L.e1 && b.n0 >= L.n0 && b.n1 <= L.n1);
  for (const g of MF.gravel) assert.ok(g.e1 <= L.e1 + 1e-9 && g.e0 >= L.e0 - 1e-9 && g.n1 <= L.n1 + 1e-9, "자갈 띠는 잔디 가장자리");
  // 13차: 잔디는 종헌이 표시한 점선(N -31.3) 남쪽까지만. 스탬프 랠리 부스 · 분수 수반은 잔디 밖(예전 포장 그대로)
  assert.equal(L.n1, -31.3);
  const booth = (await import("../src/data/world.js")).WORLD.buildings.find((x) => x.id === "main").booth;
  assert.ok(toMetersM(booth.x, booth.y)[1] > L.n1 + 3, "본관 부스는 잔디 밖");
  assert.ok(F.n0 > L.n1, "분수 수반은 잔디 밖");
  assert.ok(MF.walk.e1 <= MF.grate.e0 + 1e-9 && MF.grate.e1 <= L.e0 + 1e-9, "보도 → 그레이팅 → 잔디 순서(서 → 동)");
  assert.ok(ME.lightwell.n0 > DECK_STEPS_M.n1 && ME.lightwell.n1 < HISTORY_FOUNTAIN_M.n0, "채광창은 데크 계단과 분수 수반 사이");
  // 이 자리들의 판정은 예전 그림과 같음(그림만 바꿈)
  const base = walkGridOf("default"), b = walkGridOf("b");
  for (let k = 0; k < base.length; k++) {
    const [E, N] = cellM(k);
    const here = (E >= MF.walk.e0 && E < L.e1 && N >= MF.walk.n0 && N < MF.walk.n1 && !inRect(DECK_STEPS_M, E, N)) || (N >= ME.lightwell.n0 && N < ME.lightwell.n1 && E > -8 && E < -3.5);
    if (here && !inRect(F, E, N) && !v2.minervaPitM(E, N) && !v2.minervaSideWallM(E, N) && !inRect(M.planter, E, N)) assert.equal(b[k], base[k], `(${E.toFixed(1)}, ${N.toFixed(1)})`);
  }
});

// 14차(12/1 21:36 종헌): 도서관 ~ 교수연구동 ~ 교수회관 사이 길 넓히기 + 찻길 옆 가로수 화단(막음) + 빵명장. 새 그림체에서만.
test("도서관 뒤편 길: 넓힌 보도는 이어지고 횡단보도 · 건물 · 남은 찻길은 그대로, 가로수 화단 · 빵명장 건물 · 화단은 막힘, 빵명장 정문 앞 · 둘레 보도 · 옛 자리 타일은 걸어서 닿음", async () => {
  const { LIB_BACK_PX: LB } = await import("../src/data/campusV2Data.js");
  const { WORLD } = await import("../src/data/world.js");
  const base = walkGridOf("default"), b = walkGridOf("b"), A = LB.area, M2 = v2.MAT;
  const feet = (x, y) => [Math.round((x - 2) / 4) * 4 + 2, Math.round((y - 2) / 4) * 4 + 2];
  const count = { walk: 0, bed: 0 };
  let roadPx = 0;
  for (let y = A.y0; y < A.y1; y++) for (let x = A.x0; x < A.x1; x++) {
    const k = v2.libBackKindPx(x, y), m = v2.matAt(x, y);
    if (!k) continue;
    count[k] += 1;
    // 규칙은 잔디 · "맵 바깥 틈" · 빵명장 둘레의 찻길 구간(15차, plaza)에만 적용: 횡단보도 · 건물 · 기존 보도는 건드리지 않음
    assert.ok(m === M2.lawn || m === M2.outside || m === M2.outerRoad, `(${x}, ${y}) 재질 ${m}에 적용됨`);
    if (m === M2.outerRoad) roadPx += 1;
  }
  assert.ok(count.walk > 5000 && count.bed > 800, JSON.stringify(count));
  // 보도로 바뀐 찻길은 plaza + lane 구간(찻길 북쪽 끝 ~ 횡단보도, 축 길이 약 200px · 폭 2 × half + 1)보다 넓을 수 없음. 횡단보도 남쪽 찻길은 그대로
  assert.ok(roadPx > 1000 && roadPx <= (200 - LB.plaza.s0) * (LB.plaza.half * 2 + 2), String(roadPx));
  for (let y = 1200; y < A.y1; y++) for (let x = A.x0; x < A.x1; x++) if (v2.matAt(x, y) === M2.outerRoad) assert.equal(v2.libBackKindPx(x, y), null, `횡단보도 남쪽 찻길 (${x}, ${y})`);
  // 횡단보도 · 건물 · 남은 찻길 칸의 판정은 예전과 같음(15차: 보도 · 화단으로 바뀐 찻길 칸은 제외)
  for (let j = Math.floor(A.y0 / CELL_PX); j < Math.floor(A.y1 / CELL_PX); j++) for (let i = Math.floor(A.x0 / CELL_PX); i < Math.floor(A.x1 / CELL_PX); i++) {
    const m = v2.matAt(i * CELL_PX + 2, j * CELL_PX + 2);
    if ((m === M2.outerRoad && !v2.libBackFinalPx(i * CELL_PX + 2, j * CELL_PX + 2)) || m === M2.crosswalk || m >= v2.BUILDING_BASE) assert.equal(b[j * GRID_W + i], base[j * GRID_W + i], `(${i}, ${j})`);
  }
  // 보도는 끊기지 않음: 도서관 쪽 보도(북 · 남), 교수연구동 쪽 보도(북 · 남), 빵명장 정문 앞 · 건물 동쪽 · 북쪽(15차 새 자리), 옛 자리의 골목 · 앞 보도 타일
  const spots = { 도서관쪽북: [452, 1060], 도서관쪽남: [520, 1240], 교수연구동쪽북: [438, 1150], 교수연구동쪽남: [450, 1212], 정문앞: v2.breadSitePt(66, -4), 건물동쪽: v2.breadSitePt(40, 26), 건물북쪽: v2.breadSitePt(4, 4), 옛골목: v2.breadPt(-0.07, -20), 옛앞보도: v2.breadPt(-0.25, 20), 옛건물자리: [384, 1100], 찻길자리: v2.breadSitePt(130, 0), 횡단보도앞: v2.breadSitePt(160, 0) };
  // 데크는 폭 9px(2칸)이라 발 전체가 데크 안에만 서지는 못하고 앞 보도에 걸쳐 섭니다 → 데크 칸이 열려 있는지를 봅니다
  { const [dx, dy] = v2.breadSitePt(40, -20).map(Math.round); assert.equal(v2.breadKindPx(dx, dy), "deck"); assert.equal(b[Math.floor(dy / CELL_PX) * GRID_W + Math.floor(dx / CELL_PX)], 1, "데크 칸이 막힘"); }
  for (const [name, p] of Object.entries(spots)) { const [x, y] = feet(...p); assert.ok(v2.fits(x, y) && v2.isReachable(x, y), `${name} (${x}, ${y}) 에 갈 수 없음`); }
  // 빵명장 건물 자리는 막혀 있음(15차: 찻길 자리), 둥근 화단도 막힘
  const SR = LB.bread.site.rect, [bx, by] = v2.breadSitePt((SR.s0 + SR.s1) / 2, (SR.d0 + SR.d1) / 2).map(Math.round);
  { const [qx, qy] = v2.breadSitePt(LB.bread.site.planter.s, LB.bread.site.planter.d).map(Math.round); assert.equal(v2.breadKindPx(qx, qy), "planter"); assert.equal(b[Math.floor(qy / CELL_PX) * GRID_W + Math.floor(qx / CELL_PX)], 0, "둥근 화단이 열림"); }
  assert.equal(v2.breadKindPx(bx, by), "building");
  assert.equal(b[Math.floor(by / CELL_PX) * GRID_W + Math.floor(bx / CELL_PX)], 0);
  // 팻말 · 부스는 화단 · 빵명장과 겹치지 않고, 퀴즈 상자 후보는 화단 위에 없음
  for (const w of WORLD.buildings) for (const p of [w.sign, w.booth].filter(Boolean)) { assert.notEqual(v2.libBackKindPx(Math.round(p.x), Math.round(p.y)), "bed", w.id); assert.ok(!["building", "planter", "deck"].includes(v2.breadKindPx(Math.round(p.x), Math.round(p.y))), w.id); }
  assert.equal(v2.quizSpots().filter((p) => v2.libBackKindPx(p.x, p.y + 4) === "bed" || v2.breadKindPx(p.x, p.y + 4) === "planter").length, 0);
  // 교수연구동 문은 예전 자리 그대로(자동 계산이 보도 때문에 달라지지 않게 고정)
  const fac = v2.BUILDINGS.find((x) => x.id === "faculty");
  assert.deepEqual([v2.doorOf(fac).x, v2.doorOf(fac).y], [430, 1198]);
});
