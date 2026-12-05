// 검색 DB(chunks · chunks_next) 백업 · 복원에 쓰는 순수 함수(네트워크 없음). 테스트: scripts/lib/chunkSnapshot.test.mjs
// 12/5 22:00 되돌릴 기준점(docs/ROLLBACK-1205.md)용. 행 비교는 "임베딩 칸"과 "나머지 칸"을 나눠 해시로 합니다.
import { createHash } from "node:crypto";

// 임베딩 칸: 이름이 embedding으로 시작하는 칸(embedding, embedding_enriched).
export const isEmbeddingKey = (key) => key.startsWith("embedding");

const sha = (s) => createHash("sha256").update(s).digest("hex");

// PostgREST는 vector를 "[0.1,0.2,...]" 문자열로 줍니다. 배열로 바꾸고 소수 6자리로 맞춰 비교합니다(문자열 표기 차이 무시).
export function normVector(v) {
  if (v === null || v === undefined) return null;
  const arr = typeof v === "string" ? JSON.parse(v) : v;
  if (!Array.isArray(arr)) throw new Error("임베딩 형식이 배열 · 문자열이 아닙니다");
  return arr.map((n) => Math.round(Number(n) * 1e6) / 1e6);
}

export function embeddingHash(v) {
  const n = normVector(v);
  return n === null ? null : sha(JSON.stringify(n));
}

// 임베딩이 아닌 칸 전체(id 포함)를 키 이름 순서로 묶어 해시합니다.
export function fieldsHash(row) {
  const keys = Object.keys(row).filter((k) => !isEmbeddingKey(k)).sort();
  return sha(JSON.stringify(keys.map((k) => [k, row[k] ?? null])));
}

export function rowDigest(row) {
  const emb = {};
  for (const k of Object.keys(row).filter(isEmbeddingKey).sort()) emb[k] = embeddingHash(row[k]);
  return { id: row.id, textHash: sha(String(row.text ?? "")), fieldsHash: fieldsHash(row), embeddingHashes: emb };
}

export function buildManifest(table, rows, meta = {}) {
  const sorted = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = sorted.map((r) => r.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${table}: 중복 id가 있습니다`);
  return { table, count: sorted.length, ids, rows: sorted.map(rowDigest), ...meta };
}

const sameDigest = (a, b) =>
  a.fieldsHash === b.fieldsHash &&
  JSON.stringify(Object.entries(a.embeddingHashes).sort()) === JSON.stringify(Object.entries(b.embeddingHashes).sort());

// 백업(기준)과 지금 DB를 비교. added = 지금 DB에만 있음(복원 때 삭제), removed = 백업에만 있음(복원 때 다시 넣음),
// changed = 둘 다 있지만 칸이나 임베딩이 다름(복원 때 백업 값으로 덮음).
export function diffRows(backupRows, currentRows) {
  const b = new Map(backupRows.map((r) => [r.id, rowDigest(r)]));
  const c = new Map(currentRows.map((r) => [r.id, rowDigest(r)]));
  const added = [...c.keys()].filter((id) => !b.has(id)).sort();
  const removed = [...b.keys()].filter((id) => !c.has(id)).sort();
  const changed = [...b.keys()].filter((id) => c.has(id) && !sameDigest(b.get(id), c.get(id))).sort();
  return { added, removed, changed, same: added.length + removed.length + changed.length === 0 };
}

// 복원 계획: 백업에서 다시 쓸 행(removed + changed)과 지울 id(added).
export function restorePlan(backupRows, currentRows) {
  const d = diffRows(backupRows, currentRows);
  const need = new Set([...d.removed, ...d.changed]);
  return { ...d, upsertRows: backupRows.filter((r) => need.has(r.id)), deleteIds: d.added };
}

export function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
