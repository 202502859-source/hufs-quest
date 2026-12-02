// 보강한 조각(data/chunks-enriched.json)을 시험 DB chunks_next에만 저장합니다.
//   임베딩 입력 = 원문 + 예상 질문 + 핵심어 + 요약 (scripts/lib/chunkEnrich.mjs embeddingInput)
//   저장하는 text = 원문 그대로 (답변 모델이 근거로 읽는 글에 AI가 만든 질문이 섞이지 않게)
// 대상 테이블은 코드에 chunks_next로 고정이고, --target 같은 옵션은 받지 않습니다(실서비스 chunks로는 실행할 수 없음).
// 재시도 · 진행 표시는 scripts/ingest.mjs와 같은 도우미(scripts/lib/retry.mjs)를 씁니다.
//
// 실행: node --env-file=<.env 경로> scripts/ingest-enriched.mjs --dry-run            행 수 · 검사만(임베딩 · 저장 없음)
//       node --env-file=<.env 경로> scripts/ingest-enriched.mjs --confirm-enriched   실제 저장(팀 확인 뒤에만)
// 실제 저장은 chunks_next의 기존 조각을 덮어쓰고, 이번 파일에 없는 id는 지웁니다. 먼저 백업하세요.
import { readFile } from "node:fs/promises";
import { withRetry, progressLine, stopMessage } from "./lib/retry.mjs";
import { embeddingInput, enrichStats } from "./lib/chunkEnrich.mjs";

const TABLE = "chunks_next"; // 고정. 실서비스 테이블 이름을 넣지 않습니다.
const ROOT = new URL("../", import.meta.url);
const EMBED_URL = "https://clovastudio.stream.ntruss.com/v1/api-tools/embedding/v2";
const EMBED_DELAY_MS = 1100;
const BATCH = 20;
const DIMENSIONS = 1024;
// 저장하는 칸. 보강 글(enrich …)은 DB에 넣지 않습니다. 시험 DB의 메타데이터 칸(007)은 이 데이터에 없으므로 비웁니다.
const COLUMNS = ["id", "title", "url", "section", "text", "collected_at"];
const EMPTY_METADATA = { parent_id: null, topic: null, subtopic: null, campus: null, cohort_min: null, cohort_max: null, split_label: null };

const args = process.argv.slice(2);
const allowed = new Set(["--dry-run", "--confirm-enriched"]);
const unknown = args.filter((a) => !allowed.has(a));
if (unknown.length) {
  console.error(`알 수 없는 옵션: ${unknown.join(" ")}. 이 스크립트는 ${TABLE}에만 저장하며 --dry-run · --confirm-enriched만 받습니다.`);
  process.exit(1);
}
const dryRun = args.includes("--dry-run");
const confirmed = args.includes("--confirm-enriched");
if (TABLE !== "chunks_next") throw new Error("대상 테이블은 chunks_next여야 합니다.");
if (!dryRun && !confirmed) {
  console.error("실제 저장은 팀 확인 뒤 --confirm-enriched가 필요합니다. 먼저 --dry-run으로 확인하세요.");
  process.exit(1);
}

console.log(`${"=".repeat(60)}\n  대상 테이블: ${TABLE}  (시험용)${dryRun ? "  [dry-run: 임베딩 · 저장 안 함]" : ""}\n${"=".repeat(60)}`);

const original = JSON.parse(await readFile(new URL("data/chunks.json", ROOT), "utf8"));
const chunks = JSON.parse(await readFile(new URL("data/chunks-enriched.json", ROOT), "utf8"));

// 검사: 원본과 조각 수 · id · 원문이 완전히 같아야 합니다(text 칸에 원문 말고 다른 글이 들어가지 않게).
const problems = [];
const byId = new Map(original.map((c) => [c.id, c]));
if (chunks.length !== original.length) problems.push(`조각 수가 다름(보강 ${chunks.length} · 원본 ${original.length})`);
if (new Set(chunks.map((c) => c.id)).size !== chunks.length) problems.push("id 중복");
for (const c of chunks) {
  const o = byId.get(c.id);
  if (!o) problems.push(`원본에 없는 id ${c.id}`);
  else if (COLUMNS.some((k) => (o[k] ?? null) !== (c[k] ?? null))) problems.push(`원본과 다른 칸이 있는 id ${c.id}`);
  if (!["ok", "ok-retry", "rejected"].includes(c.enrichStatus)) problems.push(`보강 상태가 없는 id ${c.id}`);
  if (c.enrichStatus === "rejected" && c.enrich) problems.push(`탈락인데 보강 글이 남은 id ${c.id}`);
  if (problems.length > 10) break;
}
if (problems.length) {
  console.error(`검사 실패:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
const stats = enrichStats(chunks);
const inputs = chunks.map(embeddingInput);
const lengths = inputs.map((t) => t.length);
console.log(`조각 ${chunks.length}개 (원본과 id · 원문 일치) · 보강 ${JSON.stringify(stats.status)}`);
console.log(`임베딩 입력 글자 수: 평균 ${Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)} · 최대 ${Math.max(...lengths)} (원문 최대 ${Math.max(...chunks.map((c) => c.text.length))})`);

const { CLOVA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
const missing = Object.entries({ CLOVA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY }).filter(([, v]) => !v).map(([k]) => k);
const rest = SUPABASE_URL ? `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1` : null;
const supabaseHeaders = { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json" };

async function count(filter = "") {
  const res = await fetch(`${rest}/${TABLE}?select=id${filter}`, { headers: { ...supabaseHeaders, Prefer: "count=exact", Range: "0-0" } });
  return res.headers.get("content-range")?.split("/")[1] ?? "?";
}

if (dryRun) {
  if (missing.length) console.log(`(환경 변수 ${missing.join(", ")} 없음 → 지금 행 수는 조회하지 않음)`);
  else console.log(`지금 ${TABLE}: ${await count()}행 → 실행하면 ${chunks.length}행으로 덮어씁니다(이번 파일에 없는 id는 삭제).`);
  process.exit(0);
}
if (missing.length) {
  console.error(`환경 변수 ${missing.join(", ")} 값이 없습니다. node --env-file=<.env 경로>로 실행하세요.`);
  process.exit(1);
}
console.log(`저장 전 ${TABLE}: ${await count()}행`);

const rows = [];
let savedCount = 0;
const retryLog = (what) => (err, next, wait) => console.warn(`  ${what} 실패(${err.message}) → ${wait / 1000}초 뒤 ${next}번째 시도`);
const stop = (info) => {
  console.error(stopMessage({ ...info, total: chunks.length, savedCount }));
  process.exit(1);
};
for (const [i, chunk] of chunks.entries()) {
  let embedding;
  try {
    embedding = await withRetry(() => embed(inputs[i]), { onRetry: retryLog(`${i + 1}번째 조각(id ${chunk.id}) 임베딩`) });
  } catch (error) {
    stop({ step: "임베딩", index: i, id: chunk.id, error });
  }
  // text에는 원문만. 보강 글은 임베딩 계산에만 쓰였습니다.
  rows.push({ ...Object.fromEntries(COLUMNS.map((k) => [k, chunk[k] ?? null])), ...EMPTY_METADATA, embedding });
  const line = progressLine(i + 1, chunks.length);
  if (line) console.log(line);
  if (rows.length === BATCH || i === chunks.length - 1) {
    const batch = rows.splice(0);
    const first = i + 1 - batch.length;
    try {
      await withRetry(() => upsert(batch), { onRetry: retryLog(`${first + 1}~${i + 1}번째 조각 저장`) });
    } catch (error) {
      stop({ step: `DB 저장(${first + 1}~${i + 1}번째 묶음)`, index: first, id: batch[0].id, error });
    }
    savedCount = i + 1;
  }
  await sleep(EMBED_DELAY_MS);
}
console.log("저장 완료");

const ids = chunks.map((c) => `"${c.id}"`).join(",");
const del = await fetch(`${rest}/${TABLE}?id=not.in.(${encodeURIComponent(ids)})`, {
  method: "DELETE",
  headers: { ...supabaseHeaders, Prefer: "return=representation" },
});
if (!del.ok) throw new Error(`옛 조각 삭제 실패: HTTP ${del.status} ${await del.text()}`);
console.log(`이번 파일에 없는 옛 조각 ${(await del.json()).length}개 삭제`);
console.log(`Supabase ${TABLE} 테이블: ${await count()}행 · 임베딩이 빈 행 ${await count("&embedding=is.null")}개`);

async function embed(text, attempt = 1) {
  const res = await fetch(EMBED_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${CLOVA_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 429 && attempt <= 5) {
    await sleep(5000 * attempt);
    return embed(text, attempt + 1);
  }
  const body = await res.json().catch(() => null);
  const vector = body?.result?.embedding;
  if (!res.ok || !Array.isArray(vector)) throw new Error(`임베딩 실패: HTTP ${res.status} ${body?.status?.message ?? ""}`);
  if (vector.length !== DIMENSIONS) throw new Error(`임베딩 차원이 ${vector.length}입니다 (기대값 ${DIMENSIONS})`);
  return vector;
}

async function upsert(batch) {
  const res = await fetch(`${rest}/${TABLE}?on_conflict=id`, {
    method: "POST",
    headers: { ...supabaseHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(batch),
  });
  if (!res.ok) throw new Error(`Supabase 저장 실패: HTTP ${res.status} ${await res.text()}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
