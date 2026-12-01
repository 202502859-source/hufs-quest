// 실서비스 chunks 하이브리드 데이터 채우기(supabase/012_chunks_hybrid_live_DRAFT.sql "적용" 실행 뒤에만). **기본은 dry-run**(DB는 읽기만).
//   chunks.embedding_enriched ← chunks_next.embedding_enriched(시험 DB에서 반복 평가한 그 값, 같은 id)
//   chunks.embedding(원문 임베딩) · text 등 다른 칸은 건드리지 않습니다.
// 1) 실서비스 chunks 전체를 저장소 밖에 백업(dry-run에서도 백업 파일은 만듦, 읽기만)
// 2) 검사: id 집합 · text/url/title · 원문 임베딩(chunks.embedding = chunks_next.embedding)이 모두 같아야 함. 다르면 멈춤
// 3) --confirm-live일 때만: embedding_enriched 칸만 PATCH → 다시 읽어 대조 → 답변 캐시 버전 갱신
//    (캐시 키에 데이터 버전이 없어, 올리지 않으면 같은 커밋인 동안 옛 답이 나감. 한 행이라도 쓴 뒤에는 실패해도 올림)
// 되돌리기: --clear --confirm-live(embedding_enriched를 모두 null로 → 하이브리드 함수가 원문 점수만 씀) 또는 012의 되돌리기 SQL.
// ⚠ npm run ingest는 chunks를 다시 넣어 embedding_enriched가 null이 됨(원문만으로 검색하는 지금 동작으로 돌아감).
// 실행: node --env-file=<.env> scripts/fill-hybrid-live.mjs [--confirm-live] [--clear]
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const LIVE = "chunks";
const NEXT = "chunks_next"; // 읽기만
const BACKUP_DIR = "C:/dev/backup-live";
const args = process.argv.slice(2);
const confirm = args.includes("--confirm-live");
const clear = args.includes("--clear");
const unknown = args.filter((a) => !["--confirm-live", "--clear"].includes(a));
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
    if (!res.ok) throw Object.assign(new Error(`${table} 읽기 실패: HTTP ${res.status}`), { status: res.status });
    const page = await res.json();
    rows.push(...page);
    if (page.length < 100) break;
  }
  return rows;
}

console.log(`${"=".repeat(60)}\n  대상: 실서비스 ${LIVE}.embedding_enriched ← ${clear ? "null(비우기)" : `${NEXT}.embedding_enriched`}  ${confirm ? "[실제 쓰기]" : "[dry-run: DB는 읽기만]"}\n${"=".repeat(60)}`);

// 0) 실서비스에 칸이 있는지(012 실행 여부)
let hasColumn = true;
try {
  await readAll(LIVE, "id,embedding_enriched");
} catch (e) {
  hasColumn = false;
  console.log(`실서비스 ${LIVE}에 embedding_enriched 칸이 없음(HTTP ${e.status}) → 012 "적용"을 승인 뒤 먼저 실행해야 함`);
}

// 1) 백업
const live = await readAll(LIVE, "*");
const raw = JSON.stringify(live);
const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
await mkdir(BACKUP_DIR, { recursive: true });
const backupFile = `${BACKUP_DIR}/chunks-live-${live.length}-before-hybrid-${stamp}.json`;
await writeFile(backupFile, raw, { flag: "wx" });
console.log(`실서비스 ${LIVE} ${live.length}행 백업 → ${backupFile} (sha256 ${createHash("sha256").update(raw).digest("hex")})`);

// 2) 검사
const next = await readAll(NEXT, "id,title,url,text,embedding,embedding_enriched");
const nextById = new Map(next.map((r) => [r.id, r]));
const liveIds = new Set(live.map((r) => r.id));
const problems = [];
const onlyLive = live.filter((r) => !nextById.has(r.id)).map((r) => r.id);
const onlyNext = next.filter((r) => !liveIds.has(r.id)).map((r) => r.id);
const textDiff = live.filter((r) => nextById.has(r.id) && ["title", "url", "text"].some((k) => r[k] !== nextById.get(r.id)[k])).map((r) => r.id);
const embDiff = live.filter((r) => nextById.has(r.id) && !same(r.embedding, nextById.get(r.id).embedding)).map((r) => r.id);
const noEnriched = next.filter((r) => !vec(r.embedding_enriched)).map((r) => r.id);
const dims = [...new Set(next.map((r) => vec(r.embedding_enriched)?.length ?? 0))];
if (onlyLive.length || onlyNext.length) problems.push(`id 집합이 다름(${LIVE}에만 ${onlyLive.length} · ${NEXT}에만 ${onlyNext.length})`);
if (textDiff.length) problems.push(`원문이 다른 id ${textDiff.length}개: ${textDiff.slice(0, 5).join(", ")}`);
if (embDiff.length) problems.push(`원문 임베딩이 다른 id ${embDiff.length}개(chunks_next가 하이브리드 상태가 아님?): ${embDiff.slice(0, 5).join(", ")}`);
if (!clear && noEnriched.length) problems.push(`${NEXT}.embedding_enriched가 빈 id ${noEnriched.length}개`);
if (!clear && (dims.length !== 1 || dims[0] !== 1024)) problems.push(`보강 임베딩 차원이 1024가 아님: ${dims.join(",")}`);
console.log(`검사: ${LIVE} ${live.length}행 · ${NEXT} ${next.length}행 · 원문 다름 ${textDiff.length} · 원문 임베딩 다름 ${embDiff.length} · 보강 빈 칸 ${noEnriched.length} · 보강 차원 ${dims.join(",")}`);
const meta = await fetch(`${rest}/answer_cache_meta?select=data_version,updated_at&id=eq.1`, { headers }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
console.log(`답변 캐시 현재 data_version: ${meta?.[0]?.data_version ?? "(읽지 못함)"}`);
if (problems.length) {
  console.error(`멈춤(아무것도 쓰지 않음):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
if (!confirm || !hasColumn) {
  console.log(`\ndry-run이라 여기서 끝냅니다.${hasColumn ? " 실제 쓰기는 이종헌 승인 뒤 --confirm-live." : ""}`);
  console.log("⚠ 쓰고 나면 답변 캐시 버전을 올립니다(캐시 키에 데이터 버전이 없음). ⚠ 반영 뒤 npm run ingest를 하면 embedding_enriched가 비워집니다.");
  process.exit(0);
}

async function bumpCache() {
  const res = await fetch(`${rest}/rpc/bump_answer_cache_version`, { method: "POST", headers, body: JSON.stringify({ p_new_version: new Date().toISOString() }) });
  console.log(res.ok ? "답변 캐시 버전 갱신 및 기존 캐시 비우기 완료" : `주의: 답변 캐시 버전 갱신 실패 (HTTP ${res.status}) — SELECT public.bump_answer_cache_version(to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')); 로 수동 갱신`);
}

// 3) 쓰기: embedding_enriched 칸만
let n = 0;
for (const r of live) {
  const value = clear ? null : (typeof nextById.get(r.id).embedding_enriched === "string" ? nextById.get(r.id).embedding_enriched : JSON.stringify(nextById.get(r.id).embedding_enriched));
  const res = await fetch(`${rest}/${LIVE}?id=eq.${encodeURIComponent(r.id)}`, { method: "PATCH", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify({ embedding_enriched: value }) });
  if (!res.ok) {
    if (n > 0) await bumpCache();
    throw new Error(`${r.id} 쓰기 실패: HTTP ${res.status} (${n}행 쓴 상태. 되돌리기: --clear --confirm-live)`);
  }
  if (++n % 100 === 0) console.log(`  ${n}/${live.length}`);
}
const after = await readAll(LIVE, "*");
const afterById = new Map(after.map((r) => [r.id, r]));
const strip = ({ embedding_enriched, ...o }) => JSON.stringify(o);
const enrOk = live.filter((r) => (clear ? !afterById.get(r.id)?.embedding_enriched : same(afterById.get(r.id)?.embedding_enriched, nextById.get(r.id).embedding_enriched))).length;
const otherOk = live.filter((r) => afterById.has(r.id) && strip(afterById.get(r.id)) === strip(r)).length;
console.log(`쓰기 뒤 ${LIVE}: ${after.length}행 · embedding_enriched 일치 ${enrOk}/${live.length} · 다른 칸이 백업과 같은 행 ${otherOk}/${live.length}`);
await bumpCache();
if (enrOk !== live.length || otherOk !== live.length) {
  console.error("대조 실패. 되돌리기: node --env-file=<.env> scripts/fill-hybrid-live.mjs --clear --confirm-live");
  process.exit(1);
}
console.log("완료. 되돌리기: --clear --confirm-live 또는 012 되돌리기 SQL(그 뒤 캐시 버전 다시 갱신)");
