// 시험 DB(chunks_next)에서 평가한 보강 임베딩을 실서비스 DB(chunks)로 옮깁니다. **기본은 dry-run**(DB는 읽기만).
//
// 하는 일
// 1) 실서비스 chunks 전체(임베딩 포함)를 저장소 밖에 백업합니다(dry-run에서도 백업 파일은 만듦. 읽기만 함).
// 2) chunks와 chunks_next를 id로 맞춰 검사합니다: id 집합이 같고, 같은 id의 text · url · title이 같아야 합니다.
//    하나라도 다르면 아무것도 쓰지 않고 멈춥니다(다른 원문에 보강 임베딩을 붙이지 않게).
// 3) --confirm-live가 있을 때만: 같은 id의 embedding 칸만 chunks_next 값으로 바꿉니다(다른 칸은 건드리지 않음).
//    쓴 뒤 다시 읽어 embedding이 chunks_next와 같은지, 다른 칸이 백업과 같은지 대조하고,
//    답변 캐시 버전을 올려(scripts/ingest.mjs와 같은 bump_answer_cache_version) 옛 답이 나오지 않게 합니다.
//
// 실행
//   node --env-file=<.env> scripts/apply-enrich-live.mjs                 dry-run(검사 · 백업만)
//   node --env-file=<.env> scripts/apply-enrich-live.mjs --confirm-live  실제 반영(이종헌 승인 뒤에만)
//
// ⚠ 주의: 지금 `npm run ingest`(scripts/ingest.mjs)는 원문만 임베딩해 chunks를 덮어씁니다.
//   이 스크립트로 반영한 뒤 ingest를 하면 보강 임베딩이 사라집니다. 반영 뒤 조각을 추가 · 수정하려면
//   보강 경로(enrich → chunks_next 평가 → 이 스크립트)를 다시 거쳐야 합니다. ingest 코드는 바꾸지 않았습니다.
// 되돌리기: 1)의 백업 파일로 embedding 칸을 되돌립니다(--restore <백업 파일> --confirm-live).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const LIVE = "chunks";
const NEXT = "chunks_next";
const BACKUP_DIR = "C:/dev/backup-live";
const args = process.argv.slice(2);
const confirm = args.includes("--confirm-live");
const restoreFile = args.includes("--restore") ? args[args.indexOf("--restore") + 1] : null;
const allowed = new Set(["--confirm-live", "--restore", restoreFile]);
const unknown = args.filter((a) => !allowed.has(a));
if (unknown.length) {
  console.error(`알 수 없는 옵션: ${unknown.join(" ")}`);
  process.exit(1);
}

const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error("SUPABASE_URL · SUPABASE_SERVICE_KEY가 필요합니다(node --env-file).");
const rest = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
const headers = { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json" };

async function readAll(table) {
  const rows = [];
  for (let from = 0; ; from += 100) {
    const res = await fetch(`${rest}/${table}?select=*&order=id.asc`, { headers: { ...headers, Range: `${from}-${from + 99}` } });
    if (!res.ok) throw new Error(`${table} 읽기 실패: HTTP ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 100) break;
  }
  return rows;
}
const vec = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const sameVec = (a, b) => {
  const x = vec(a);
  const y = vec(b);
  return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((n, i) => Math.abs(n - y[i]) < 1e-5);
};
const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");

console.log(`${"=".repeat(60)}\n  대상: 실서비스 ${LIVE} ← ${restoreFile ? `백업 파일 ${restoreFile}` : NEXT} (embedding 칸만)  ${confirm ? "[실제 반영]" : "[dry-run: DB는 읽기만]"}\n${"=".repeat(60)}`);

// 1) 실서비스 백업
const live = await readAll(LIVE);
await mkdir(BACKUP_DIR, { recursive: true });
const backupFile = `${BACKUP_DIR}/chunks-live-${live.length}-${stamp}.json`;
const raw = JSON.stringify(live);
await writeFile(backupFile, raw, { flag: "wx" });
const sha = createHash("sha256").update(raw).digest("hex");
console.log(`실서비스 ${LIVE} ${live.length}행 백업 → ${backupFile} (sha256 ${sha})`);

// 2) 옮길 임베딩과 검사
const source = restoreFile ? JSON.parse(await readFile(restoreFile, "utf8")) : await readAll(NEXT);
const liveById = new Map(live.map((r) => [r.id, r]));
const srcById = new Map(source.map((r) => [r.id, r]));
const onlyLive = live.filter((r) => !srcById.has(r.id)).map((r) => r.id);
const onlySrc = source.filter((r) => !liveById.has(r.id)).map((r) => r.id);
const textDiff = source.filter((r) => liveById.has(r.id) && ["text", "url", "title"].some((k) => (liveById.get(r.id)[k] ?? null) !== (r[k] ?? null))).map((r) => r.id);
const dims = [...new Set(source.map((r) => vec(r.embedding)?.length ?? 0))];
const changed = source.filter((r) => liveById.has(r.id) && !sameVec(liveById.get(r.id).embedding, r.embedding)).length;
console.log(`검사: ${LIVE} ${live.length}행 · 옮길 쪽 ${source.length}행 · ${LIVE}에만 ${onlyLive.length} · 옮길 쪽에만 ${onlySrc.length} · text/url/title 다름 ${textDiff.length} · 차원 ${dims.join(",")} · embedding이 바뀔 행 ${changed}`);
const problems = [];
if (onlyLive.length || onlySrc.length) problems.push(`id 집합이 다름(${LIVE}에만: ${onlyLive.slice(0, 5).join(", ")} / 옮길 쪽에만: ${onlySrc.slice(0, 5).join(", ")})`);
if (textDiff.length) problems.push(`원문이 다른 id: ${textDiff.slice(0, 5).join(", ")}`);
if (dims.length !== 1 || dims[0] !== 1024) problems.push(`임베딩 차원이 1024가 아님: ${dims.join(",")}`);
if (problems.length) {
  console.error(`멈춤(아무것도 쓰지 않음):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
// 답변 캐시: 캐시 키(api/_lib/answerCache.js buildCacheKey)는 배포 환경 · 커밋 SHA · 언어 · 질문뿐이고 데이터 버전이 없다.
// 대신 get_answer_cache(supabase/006_answer_cache.sql)가 저장된 data_version을 answer_cache_meta의 현재 값과 비교해 거른다.
// 그래서 DB만 바꾸고 버전을 올리지 않으면, 같은 커밋인 동안 일반 사용자에게 옛 답이 나간다(eval 요청은 캐시를 안 씀).
const meta = await fetch(`${rest}/answer_cache_meta?select=data_version,updated_at&id=eq.1`, { headers }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
console.log(`답변 캐시 현재 data_version: ${meta?.[0]?.data_version ?? "(읽지 못함)"} (갱신 ${meta?.[0]?.updated_at ?? "-"})`);
if (!confirm) {
  console.log("\ndry-run이라 여기서 끝냅니다. 실제 반영은 이종헌 승인 뒤 --confirm-live로 실행하세요.");
  console.log("⚠ 답변 캐시 키에는 데이터 버전이 없습니다. --confirm-live는 쓴 뒤(중간에 실패해도) bump_answer_cache_version으로 data_version을 올려 옛 답을 지웁니다.");
  console.log("  이 스크립트를 쓰지 않고 DB를 직접 바꿨다면 반드시 수동으로 올리세요: SELECT public.bump_answer_cache_version(to_char(now(), 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'));");
  console.log("⚠ 반영 뒤 `npm run ingest`를 하면 보강 임베딩이 원문 임베딩으로 덮어써집니다(위 주석 참고).");
  process.exit(0);
}

// 답변 캐시 버전 갱신: 한 행이라도 쓴 뒤에는 성공 · 실패와 관계없이 반드시 부릅니다.
async function bumpCache() {
  const res = await fetch(`${rest}/rpc/bump_answer_cache_version`, { method: "POST", headers, body: JSON.stringify({ p_new_version: new Date().toISOString() }) });
  console.log(res.ok ? "답변 캐시 버전 갱신 및 기존 캐시 비우기 완료" : `주의: 답변 캐시 버전 갱신 실패 (HTTP ${res.status}) — 위 SQL로 수동 갱신 필요`);
}

// 3) 실제 반영: embedding 칸만 PATCH
let n = 0;
for (const r of source) {
  const res = await fetch(`${rest}/${LIVE}?id=eq.${encodeURIComponent(r.id)}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({ embedding: typeof r.embedding === "string" ? r.embedding : JSON.stringify(r.embedding) }),
  });
  if (!res.ok) {
    if (n > 0) await bumpCache();
    throw new Error(`${r.id} 반영 실패: HTTP ${res.status} (${n}행 반영된 상태. 되돌리기: --restore ${backupFile} --confirm-live)`);
  }
  if (++n % 100 === 0) console.log(`  ${n}/${source.length}`);
}
const after = await readAll(LIVE);
const afterById = new Map(after.map((r) => [r.id, r]));
const strip = ({ embedding, ...other }) => JSON.stringify(other);
const embOk = source.filter((r) => sameVec(afterById.get(r.id)?.embedding, r.embedding)).length;
const otherOk = live.filter((r) => afterById.has(r.id) && strip(afterById.get(r.id)) === strip(r)).length;
console.log(`반영 뒤 ${LIVE}: ${after.length}행 · embedding 일치 ${embOk}/${source.length} · 다른 칸이 백업과 같은 행 ${otherOk}/${live.length}`);
await bumpCache();
if (embOk !== source.length || otherOk !== live.length) {
  console.error(`대조 실패. 되돌리기: node --env-file=<.env> scripts/apply-enrich-live.mjs --restore ${backupFile} --confirm-live`);
  process.exit(1);
}
console.log(`완료. 되돌리기: node --env-file=<.env> scripts/apply-enrich-live.mjs --restore ${backupFile} --confirm-live`);
