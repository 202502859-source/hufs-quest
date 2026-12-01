// 시험 DB(chunks_next) 하이브리드 데이터 채우기(supabase/011_chunks_next_hybrid.sql 실행 뒤). **기본은 dry-run**.
//   embedding          ← 실서비스 chunks의 원문 임베딩(같은 id, 읽기만)
//   embedding_enriched ← 후보 C 임베딩(.local/enrich-v2/emb-C.json)
// 시작 전에 chunks_next를 저장소 밖에 백업합니다(원래 14칸만 — 011 되돌리기로 칸을 지운 뒤에도 restore-chunks-next-1201.mjs로 복원 가능).
// 대상 테이블은 chunks_next로 고정. 실서비스 chunks에는 쓰지 않습니다(읽기만).
// 실행: node --env-file=<.env> scripts/fill-hybrid-next.mjs [--confirm-next]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const TABLE = "chunks_next"; // 고정
const LIVE = "chunks"; // 읽기만
const COLUMNS14 = ["id", "title", "url", "section", "text", "embedding", "collected_at", "parent_id", "topic", "subtopic", "campus", "cohort_min", "cohort_max", "split_label"];
const BACKUP_DIR = "C:/dev/backup-1201";
const confirm = process.argv.includes("--confirm-next");
const unknown = process.argv.slice(2).filter((a) => a !== "--confirm-next");
if (unknown.length) throw new Error(`알 수 없는 옵션: ${unknown.join(" ")}`);
const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error("SUPABASE_URL · SUPABASE_SERVICE_KEY가 필요합니다(node --env-file).");
const rest = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
const headers = { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json" };
const vec = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const same = (a, b) => { const x = vec(a), y = vec(b); return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((n, i) => Math.abs(n - y[i]) < 1e-5); };

async function readAll(table, select) {
  const rows = [];
  for (let from = 0; ; from += 100) {
    const res = await fetch(`${rest}/${table}?select=${select}&order=id.asc`, { headers: { ...headers, Range: `${from}-${from + 99}` } });
    if (!res.ok) throw Object.assign(new Error(`${table} 읽기 실패: HTTP ${res.status} ${await res.text()}`), { status: res.status });
    const page = await res.json();
    rows.push(...page);
    if (page.length < 100) break;
  }
  return rows;
}

console.log(`${"=".repeat(60)}\n  대상: ${TABLE}(시험용) embedding ← ${LIVE} 원문 · embedding_enriched ← 후보 C  ${confirm ? "[실제 쓰기]" : "[dry-run: DB는 읽기만]"}\n${"=".repeat(60)}`);

// 0) 칸이 있는지(011 실행 여부)
let hasColumn = true;
try {
  await readAll(TABLE, "id,embedding_enriched");
} catch (e) {
  hasColumn = false;
  console.log(`embedding_enriched 칸이 없음(HTTP ${e.status}) → supabase/011_chunks_next_hybrid.sql을 먼저 실행해야 함`);
}

// 1) 백업(원래 14칸)
const next = await readAll(TABLE, COLUMNS14.join(","));
const raw = JSON.stringify(next);
const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
await mkdir(BACKUP_DIR, { recursive: true });
const backupFile = `${BACKUP_DIR}/chunks_next-${next.length}-before-hybrid-${stamp}.json`;
await writeFile(backupFile, raw, { flag: "wx" });
console.log(`${TABLE} ${next.length}행 백업(14칸) → ${backupFile} (sha256 ${createHash("sha256").update(raw).digest("hex")})`);

// 2) 넣을 값과 검사
const live = await readAll(LIVE, "id,title,url,text,embedding");
const embC = JSON.parse(await readFile(new URL("../.local/enrich-v2/emb-C.json", import.meta.url), "utf8")).vectors;
const liveById = new Map(live.map((r) => [r.id, r]));
const problems = [];
const onlyNext = next.filter((r) => !liveById.has(r.id)).map((r) => r.id);
const onlyLive = live.filter((r) => !next.some((n) => n.id === r.id)).map((r) => r.id);
const textDiff = next.filter((r) => liveById.has(r.id) && ["title", "url", "text"].some((k) => liveById.get(r.id)[k] !== r[k])).map((r) => r.id);
const noC = next.filter((r) => !embC[r.id]).map((r) => r.id);
if (onlyNext.length || onlyLive.length) problems.push(`id 집합이 다름(${TABLE}에만 ${onlyNext.length} · ${LIVE}에만 ${onlyLive.length})`);
if (textDiff.length) problems.push(`원문이 다른 id ${textDiff.length}개: ${textDiff.slice(0, 5).join(", ")}`);
if (noC.length) problems.push(`후보 C 임베딩이 없는 id ${noC.length}개`);
const dims = [...new Set([...live.map((r) => vec(r.embedding).length), ...Object.values(embC).map((v) => v.embedding.length)])];
if (dims.length !== 1 || dims[0] !== 1024) problems.push(`차원이 1024가 아님: ${dims.join(",")}`);
console.log(`검사: ${TABLE} ${next.length}행 · ${LIVE} ${live.length}행 · 원문 다름 ${textDiff.length} · 후보 C 없음 ${noC.length} · 차원 ${dims.join(",")}`);
console.log(`바뀔 값: embedding이 원문과 다른 행 ${next.filter((r) => liveById.has(r.id) && !same(r.embedding, liveById.get(r.id).embedding)).length}(지금 ${TABLE}.embedding = 후보 C이므로 대부분)`);
if (problems.length) {
  console.error(`멈춤(아무것도 쓰지 않음):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
if (!confirm || !hasColumn) {
  console.log(`\ndry-run이라 여기서 끝냅니다.${hasColumn ? " 실제 쓰기는 --confirm-next." : " 011 SQL 실행 뒤 다시 실행하세요."}`);
  process.exit(0);
}

// 3) 쓰기: 백업 행(14칸 그대로) + embedding(원문) + embedding_enriched(C)
const rows = next.map((r) => ({ ...r, embedding: typeof liveById.get(r.id).embedding === "string" ? liveById.get(r.id).embedding : JSON.stringify(liveById.get(r.id).embedding), embedding_enriched: JSON.stringify(embC[r.id].embedding) }));
for (let i = 0; i < rows.length; i += 50) {
  const res = await fetch(`${rest}/${TABLE}?on_conflict=id`, { method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows.slice(i, i + 50)) });
  if (!res.ok) throw new Error(`저장 실패(${i + 1}~): HTTP ${res.status} ${await res.text()} — 되돌리기: restore-chunks-next-1201.mjs --file=${backupFile}`);
}

// 4) 검증: 행 수 · 두 칸 차원 · 값 · 다른 칸
const after = await readAll(TABLE, `${COLUMNS14.join(",")},embedding_enriched`);
const byId = new Map(after.map((r) => [r.id, r]));
const strip = ({ embedding, embedding_enriched, ...o }) => JSON.stringify(o);
const before = new Map(next.map((r) => [r.id, r]));
const report = {
  rows: after.length,
  embeddingDims: [...new Set(after.map((r) => vec(r.embedding)?.length ?? 0))],
  enrichedDims: [...new Set(after.map((r) => vec(r.embedding_enriched)?.length ?? 0))],
  embeddingIsLive: after.filter((r) => same(r.embedding, liveById.get(r.id)?.embedding)).length,
  enrichedIsC: after.filter((r) => same(r.embedding_enriched, embC[r.id]?.embedding)).length,
  otherColumnsUnchanged: after.filter((r) => strip(r) === strip(before.get(r.id) ?? {})).length,
};
console.log(`검증: ${JSON.stringify(report)}`);
const ok = report.rows === next.length && report.embeddingIsLive === next.length && report.enrichedIsC === next.length && report.otherColumnsUnchanged === next.length && report.embeddingDims.join() === "1024" && report.enrichedDims.join() === "1024";
if (!ok) {
  console.error(`검증 실패 — 되돌리기: restore-chunks-next-1201.mjs --file=${backupFile} --sha256=<위 값> --confirm-restore`);
  process.exit(1);
}
console.log("완료. 답변 캐시 버전은 올리지 않음(Preview 평가는 eval 요청이라 캐시를 안 씀. 올리면 실서비스 캐시까지 지워짐).");
