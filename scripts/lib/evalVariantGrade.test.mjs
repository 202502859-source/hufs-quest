// scripts/lib/evalVariantGrade.mjs가 scripts/eval.mjs의 grade()와 같은 결과를 내는지 확인합니다(API 호출 없음).
// 방법: 저장소에 있는 eval 결과 파일(data/eval/*.json)의 문항 · 답 · 출처를 다시 채점해 기록된 result와 비교합니다.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { gradeAnswer, isPass } from "./evalVariantGrade.mjs";

const DIR = new URL("../../data/eval/", import.meta.url);

function regrade(file) {
  const data = JSON.parse(readFileSync(new URL(file, DIR), "utf8"));
  const diffs = [];
  for (const [i, row] of data.rows.entries()) {
    // 결과 파일은 set이 없던 문항을 "base"로 적습니다. 채점에서 "base"는 set 없음과 같습니다.
    const c = { ...row, set: row.set === "base" ? undefined : row.set };
    // 11/26 이전 파일에는 status 칸이 없습니다. 요청이 실패한 행은 answer가 "오류:"로 시작합니다.
    const status = row.status ?? (String(row.answer ?? "").startsWith("오류:") ? 0 : 200);
    const got = gradeAnswer(c, { status, mode: row.mode, answer: row.answer, sources: row.sources }, data.dataset || "original").result;
    if (got !== row.result) diffs.push({ n: i + 1, recorded: row.result, got });
  }
  return { rows: data.rows.length, diffs };
}

const files = readdirSync(DIR).filter((f) => /^\d{8}-\d{4}(-\d+)?\.json$/.test(f)).sort();

test("결과 파일이 있다(테스트가 빈 목록으로 통과하지 않게)", () => {
  assert.ok(files.includes("20261126-1838.json"));
  assert.ok(files.length >= 12);
});

// 11/21 #46에서 거절 판정(isRefusal)이 고쳐졌습니다. 그 뒤(11/22~) 파일은 전부 100% 같아야 합니다.
for (const file of files.filter((f) => f >= "20261122")) {
  test(`${file}: 다시 채점한 결과가 기록과 100% 같다`, () => {
    const { rows, diffs } = regrade(file);
    assert.ok(rows > 0);
    assert.deepEqual(diffs, []);
  });
}

test("--suite all 결과(20261126-1838)에는 기존 · 까다로운 · core-1126 문항이 모두 들어 있다", () => {
  const data = JSON.parse(readFileSync(new URL("20261126-1838.json", DIR), "utf8"));
  const sets = new Set(data.rows.map((r) => r.set));
  assert.deepEqual([...sets].sort(), ["base", "core-1126", "tricky"]);
});

// 11/21 이전 파일: 채점 논리가 그 뒤 바뀐 곳(#46, 셔틀버스 문항의 거절 판정)만 다르고 나머지는 같아야 합니다.
test("11/21 이전 파일은 알려진 1건(20261121-1540의 51번, #46 거절 판정 수정)만 다르다", () => {
  const all = files.filter((f) => f < "20261122").flatMap((f) => regrade(f).diffs.map((d) => ({ file: f, ...d })));
  assert.deepEqual(all, [{ file: "20261121-1540.json", n: 51, recorded: "지어냄", got: "거절" }]);
});

test("요청 오류 · 검색 실패 · 범위 밖 판정", () => {
  const c = { q: "q", pages: ["11384"], must: ["1학년"] };
  assert.equal(gradeAnswer(c, { status: 429 }).result, "요청 오류");
  assert.equal(gradeAnswer(c, { status: 200, mode: "none", answer: null, sources: [] }).result, "(나) 검색 실패");
  const src = [{ url: "https://www.hufs.ac.kr/hufs/11384/subview.do" }];
  assert.equal(gradeAnswer(c, { status: 200, mode: "ai", answer: "1학년 과정 종료 전에 신청합니다. [1]", sources: src }).result, "정확");
  assert.equal(gradeAnswer(c, { status: 200, mode: "ai", answer: "4월에 신청합니다. [1]", sources: src }).result, "(다) 답변 오류");
  const out = { q: "q", outOfScope: true };
  assert.equal(gradeAnswer(out, { status: 200, mode: "none", answer: null, sources: [] }).result, "거절");
  assert.equal(isPass(out, "거절"), true);
  assert.equal(isPass(c, "정확"), true);
  assert.equal(isPass(c, "(다) 답변 오류"), false);
});
