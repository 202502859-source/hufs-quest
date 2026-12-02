// 보강 전 · 후 검색 비교(A-4, 11/30): 같은 검색어를 원래 DB(match_chunks)와 보강 시험 DB(match_chunks_next)에 넣어
// 질문마다 ① 원문 기준 근거 개수 ② 보강본 기준 근거 개수 ③ 정답 조각 등수(원문 → 보강본) ④ 기준을 넘은 엉뚱한 조각 수를 적습니다.
// 두 DB 모두 읽기만 합니다(RPC 호출). 유사도 기준 · 가져오는 조각 수 · 검색어 정리 지시문은 api/ask.js에서 읽어 그대로 씁니다
// (scripts/lib/askSettings.mjs). 숫자를 이 파일에 따로 적지 않습니다.
// 서버와 같은 순서: HCX-DASH-002가 질문을 검색어 1~2개로 정리 → 검색어마다 임베딩 1번 → 두 RPC에 같은 벡터로 검색 → 유사도 차이 거르기.
// (서버의 다음 단계인 하위 질문 합치기 · 근거 4~6개 상한은 여기서 적용하지 않습니다. "기준을 넘은 조각"을 그대로 세기 위함)
//
// 실행: node --env-file=<.env> scripts/compare-enrich-retrieval.mjs --from data/eval/<실서비스 --suite all 결과>.json [--only "이중전공"] [--limit N]
// 출력: data/enrich-retrieval-compare-1130.json
import { readFile, writeFile } from "node:fs/promises";
import { parseQueries, fallbackQuery } from "../api/_lib/decompose.js";
import { withRetry } from "./lib/retry.mjs";
import { readAskSettings, applyGap, summarizeRetrieval } from "./lib/askSettings.mjs";

const ROOT = new URL("../", import.meta.url);
const CLOVA_BASE = "https://clovastudio.stream.ntruss.com";
const RPCS = { original: "match_chunks", enriched: "match_chunks_next" };

const args = process.argv.slice(2);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const from = value("--from");
const only = value("--only");
const limit = Number(value("--limit") || 0);
const outFile = value("--out") || "data/enrich-retrieval-compare-1130.json";
if (!from) {
  console.error("사용법: compare-enrich-retrieval.mjs --from data/eval/<실서비스 --suite all 결과>.json");
  process.exit(1);
}
const { CLOVA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
if (!CLOVA_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error("CLOVA_API_KEY · SUPABASE_URL · SUPABASE_SERVICE_KEY가 필요합니다(node --env-file).");

const settings = readAskSettings(await readFile(new URL("api/ask.js", ROOT), "utf8"));
console.log(`api/ask.js에서 읽은 설정: 조각 수 ${settings.matchCount} · 최소 유사도 ${settings.minSimilarity} · 유사도 차이 ${settings.similarityGap} · 검색어 정리 ${settings.rewriteModel}`);

const data = JSON.parse(await readFile(new URL(from, ROOT), "utf8"));
if (data.rows.some((r) => r.hidden)) throw new Error("숨긴 문항이 들어 있는 파일입니다.");
let cases = data.rows.map((row, i) => ({ n: i + 1, ...row }));
if (only) cases = cases.filter((c) => c.q.includes(only));
if (limit) cases = cases.slice(0, limit);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function postJson(url, headers, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} ${res.status}`), { status: res.status });
  return res.json();
}
const clova = { Authorization: `Bearer ${CLOVA_API_KEY}` };
const calls = { rewrite: 0, embedding: 0, rpc: 0 };

// api/ask.js rewriteQuery와 같은 요청 · 같은 읽기(parseQueries → fallbackQuery → 원래 질문).
async function rewrite(question) {
  const body = await postJson(`${CLOVA_BASE}/v3/chat-completions/${settings.rewriteModel}`, clova, {
    messages: [{ role: "system", content: settings.rewriteSystem }, { role: "user", content: question }],
    maxTokens: settings.rewriteMaxTokens,
    temperature: 0,
    topP: 0.8,
  });
  calls.rewrite += 1;
  const content = body?.result?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => p?.text || "").join("") : "";
  const queries = parseQueries(text);
  if (queries) return queries;
  const line = fallbackQuery(text);
  return line ? [line] : [question];
}

async function search(rpc, embedding) {
  const rows = await postJson(`${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/rpc/${rpc}`, { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` }, {
    query_embedding: embedding,
    match_count: settings.matchCount,
    min_similarity: settings.minSimilarity,
  });
  calls.rpc += 1;
  return applyGap(rows, settings).map((r) => ({ id: r.id, url: r.url, similarity: Math.round((r.similarity || 0) * 1000) / 1000 }));
}

const retry = (fn, what) => withRetry(fn, { onRetry: (e, n, ms) => console.warn(`  ${what} 실패(${e.message}) → ${ms / 1000}초 뒤 ${n}번째 시도`) });
const rows = [];
for (const [i, c] of cases.entries()) {
  const queries = await retry(() => rewrite(c.q), `${c.n}번 검색어 정리`);
  const lists = { original: [], enriched: [] };
  for (const query of queries) {
    const embedded = await retry(() => postJson(`${CLOVA_BASE}/v1/api-tools/embedding/v2`, clova, { text: query }), `${c.n}번 임베딩`);
    calls.embedding += 1;
    const embedding = embedded?.result?.embedding;
    if (!Array.isArray(embedding)) throw new Error("임베딩이 없습니다.");
    // 같은 벡터로 두 DB를 검색합니다(검색어 · 임베딩 차이 없이 DB만 다르게).
    for (const [key, rpc] of Object.entries(RPCS)) lists[key].push(await retry(() => search(rpc, embedding), `${c.n}번 ${rpc}`));
    await sleep(400);
  }
  const target = { evidenceIds: c.evidenceIds || [], pages: c.pages || [] };
  const row = {
    n: c.n, id: c.id ?? null, set: c.set, type: c.type, q: c.q, queries,
    evidenceIds: target.evidenceIds, pages: target.pages,
    original: summarizeRetrieval(lists.original, target),
    enriched: summarizeRetrieval(lists.enriched, target),
    detail: { original: lists.original, enriched: lists.enriched },
  };
  rows.push(row);
  const r = (x) => (x === null ? "없음" : `${x}등`);
  console.log(`${String(c.n).padStart(2)}. ${c.q.slice(0, 34).padEnd(34)} 근거 ${row.original.count}→${row.enriched.count} · 정답 ${r(row.original.rank)}→${r(row.enriched.rank)} · 엉뚱 ${row.original.offTarget ?? "-"}→${row.enriched.offTarget ?? "-"}`);
  if ((i + 1) % 20 === 0) await save();
  await sleep(700);
}
await save();

async function save() {
  await writeFile(new URL(outFile, ROOT), `${JSON.stringify({ at: new Date().toISOString(), from, settings: { ...settings, rewriteSystem: undefined }, rpcs: RPCS, calls, rows }, null, 1)}\n`);
}

// 요약: 정답이 있는 문항(범위 밖 제외)만.
const scoped = rows.filter((r) => r.pages.length);
const better = scoped.filter((r) => r.enriched.rank !== null && (r.original.rank === null || r.enriched.rank < r.original.rank));
const worse = scoped.filter((r) => r.original.rank !== null && (r.enriched.rank === null || r.enriched.rank > r.original.rank));
const sum = (key, field) => scoped.reduce((a, r) => a + (r[key][field] ?? 0), 0);
console.log("\n──────── 검색 비교 요약(정답 페이지가 있는 문항) ────────");
console.log(`문항 ${scoped.length}개 · 정답 등수가 좋아진 문항 ${better.length} (${better.map((r) => r.n).join(", ") || "-"}) · 나빠진 문항 ${worse.length} (${worse.map((r) => r.n).join(", ") || "-"})`);
console.log(`정답을 못 찾은 문항: 원문 ${scoped.filter((r) => r.original.rank === null).length} → 보강본 ${scoped.filter((r) => r.enriched.rank === null).length}`);
console.log(`기준을 넘은 조각 합계: 원문 ${sum("original", "count")} → 보강본 ${sum("enriched", "count")} · 엉뚱한 조각 합계: 원문 ${sum("original", "offTarget")} → 보강본 ${sum("enriched", "offTarget")}`);
console.log(`호출: 검색어 정리 ${calls.rewrite} · 임베딩 ${calls.embedding} · RPC ${calls.rpc}\n결과 저장 → ${outFile}`);
