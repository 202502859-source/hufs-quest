import { test } from "node:test";
import assert from "node:assert/strict";
import { normVector, embeddingHash, buildManifest, diffRows, restorePlan, chunk } from "./chunkSnapshot.mjs";

const row = (id, text, emb = "[0.1,0.2]", extra = {}) => ({ id, title: "t", url: "u", section: "s", text, embedding: emb, ...extra });

test("임베딩 문자열과 배열을 같은 값으로 봄(표기 차이 무시)", () => {
  assert.deepEqual(normVector("[0.1,0.2]"), [0.1, 0.2]);
  assert.equal(embeddingHash("[0.1000000001,0.2]"), embeddingHash([0.1, 0.2]));
  assert.equal(embeddingHash(null), null);
});

test("같은 데이터면 차이 0", () => {
  const a = [row("a", "x"), row("b", "y")];
  const d = diffRows(a, [row("b", "y"), row("a", "x")]);
  assert.equal(d.same, true);
});

test("추가 · 삭제 · 바뀐 id를 나눠 찾음", () => {
  const backup = [row("a", "x"), row("b", "y"), row("c", "z")];
  const now = [row("a", "x"), row("b", "y2"), row("d", "new")];
  const d = diffRows(backup, now);
  assert.deepEqual(d.added, ["d"]);
  assert.deepEqual(d.removed, ["c"]);
  assert.deepEqual(d.changed, ["b"]);
  assert.equal(d.same, false);
});

test("임베딩만 바뀌어도 changed", () => {
  const d = diffRows([row("a", "x", "[0.1,0.2]")], [row("a", "x", "[0.1,0.3]")]);
  assert.deepEqual(d.changed, ["a"]);
});

test("보강 임베딩(embedding_enriched)이 비었다 채워져도 changed", () => {
  const d = diffRows([row("a", "x", "[1]", { embedding_enriched: null })], [row("a", "x", "[1]", { embedding_enriched: "[2]" })]);
  assert.deepEqual(d.changed, ["a"]);
});

test("메타데이터 칸이 바뀌어도 changed", () => {
  const d = diffRows([row("a", "x", "[1]", { topic: "학사" })], [row("a", "x", "[1]", { topic: null })]);
  assert.deepEqual(d.changed, ["a"]);
});

test("복원 계획: 백업 행만 다시 쓰고 새로 생긴 id는 지움", () => {
  const backup = [row("a", "x"), row("b", "y"), row("c", "z")];
  const now = [row("a", "x"), row("b", "y2"), row("d", "new")];
  const p = restorePlan(backup, now);
  assert.deepEqual(p.upsertRows.map((r) => r.id).sort(), ["b", "c"]);
  assert.equal(p.upsertRows.find((r) => r.id === "b").text, "y");
  assert.deepEqual(p.deleteIds, ["d"]);
});

test("manifest: 행 수 · id 정렬 · 행마다 해시, 중복 id는 오류", () => {
  const m = buildManifest("chunks", [row("b", "y"), row("a", "x")]);
  assert.equal(m.count, 2);
  assert.deepEqual(m.ids, ["a", "b"]);
  assert.ok(m.rows[0].textHash && m.rows[0].embeddingHashes.embedding);
  assert.throws(() => buildManifest("chunks", [row("a", "x"), row("a", "y")]));
});

test("chunk: 묶음 나누기", () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
