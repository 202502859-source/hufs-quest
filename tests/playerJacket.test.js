// 주인공 상의(학잠) 시트 확인: 원본 시트 + 스크립트 = 지금 시트이고, 상의 말고는 한 픽셀도 바뀌지 않았는지 봅니다 (12/2).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE_PATH, BODY_BOTTOM, BODY_BOTTOM_IDLE, FRAME, JACKET, ROWS, SHEET_PATH, decodePng, jacketMask, paintSheet } from "../scripts/sprites/hufs-jacket.mjs";

const base = decodePng(readFileSync(BASE_PATH));
const sheet = decodePng(readFileSync(SHEET_PATH));
const frameOf = (img, fx, fy) => (x, y) => { const i = ((fy * FRAME + y) * img.w + fx * FRAME + x) * 4; return [img.rgba[i], img.rgba[i + 1], img.rgba[i + 2], img.rgba[i + 3]]; };
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

test("시트 크기 · 칸 수는 그대로(7칸 × 4줄, 32×32) — player.json을 바꾸지 않아도 됨", () => {
  assert.deepEqual([base.w, base.h, sheet.w, sheet.h], [224, 128, 224, 128]);
  const atlas = JSON.parse(readFileSync(new URL("../public/sprites/player/player.json", import.meta.url), "utf8"));
  assert.equal(Object.keys(atlas.frames).length, 28);
  assert.deepEqual(ROWS.map((dir, fy) => atlas.frames[`${dir}-walk-0`].frame.y), [0, 32, 64, 96]);
});

test("지금 시트 = 원본 시트에 스크립트를 돌린 결과(손으로 고친 픽셀 없음, 다시 돌려도 같음)", () => {
  const again = paintSheet(base.rgba, base.w, base.h);
  assert.equal(Buffer.compare(Buffer.from(again), Buffer.from(sheet.rgba)), 0);
});

test("투명 영역 · 외곽 모양은 그대로이고, 바뀐 픽셀은 상의(얼굴 아래 ~ 밑단)의 파랑 · 크림 · 소매 그늘뿐", () => {
  let changed = 0;
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 7; fx++) {
    const before = frameOf(base, fx, fy), after = frameOf(sheet, fx, fy), limit = fx === 0 ? BODY_BOTTOM_IDLE : BODY_BOTTOM, { kind } = jacketMask(before, limit);
    for (let y = 0; y < FRAME; y++) for (let x = 0; x < FRAME; x++) {
      const b = before(x, y), a = after(x, y);
      assert.equal(a[3], b[3], `${ROWS[fy]} ${fx}칸 (${x}, ${y}) 투명도가 바뀜`);
      if (same(a, b)) continue;
      changed += 1;
      assert.ok(kind[y * FRAME + x] > 0, `${ROWS[fy]} ${fx}칸 (${x}, ${y}) 상의가 아닌 픽셀이 바뀜`);
      // 머리 · 얼굴(11줄 위)과 바지 · 신발(걷기 프레임 23줄부터, 서 있는 원본은 2px 커서 25줄부터)은 그대로
      assert.ok(y >= 11 && y <= limit, `${ROWS[fy]} ${fx}칸 (${x}, ${y}) 상의 높이 밖이 바뀜`);
    }
  }
  assert.ok(changed > 1200 && changed < 2200, `바뀐 픽셀 ${changed}개`);
});

test("방향마다 학잠 표시: 몸통은 남색 · 소매는 아이보리, 뒤 = 금색 띠, 왼쪽 = 학번 자리 금색 점, 오른쪽 = 소매의 남색 패치", () => {
  const has = (fx, fy, c, y0 = 0, y1 = FRAME) => { let n = 0; const get = frameOf(sheet, fx, fy); for (let y = y0; y < y1; y++) for (let x = 0; x < FRAME; x++) { const p = get(x, y); if (p[3] > 0 && p[0] === c[0] && p[1] === c[1] && p[2] === c[2]) n += 1; } return n; };
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 7; fx++) {
    const navy = JACKET.navy.reduce((s, c) => s + has(fx, fy, c), 0), ivory = JACKET.ivory.reduce((s, c) => s + has(fx, fy, c), 0);
    assert.ok(navy >= 15, `${ROWS[fy]} ${fx}칸 남색 ${navy}`);
    assert.ok(ivory >= 4, `${ROWS[fy]} ${fx}칸 아이보리 ${ivory}`);
    const gold = has(fx, fy, JACKET.gold);
    if (ROWS[fy] === "up") assert.ok(gold >= 3, `뒤 ${fx}칸 금색 띠 ${gold}`);
    if (ROWS[fy] === "left") assert.ok(gold >= 1 && gold <= 2, `왼쪽 ${fx}칸 금색 점 ${gold}`);
    if (ROWS[fy] === "right") assert.equal(gold, 0, `오른쪽 ${fx}칸에 금색`);
  }
});
