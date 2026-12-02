// 보강 v2 후보 검색 비교(12/01). 답 생성 없이 검색만 봅니다.
// 1) queries: 공개 문항(--from의 eval 결과 rows, 정답 페이지 있는 것)과 변형 문항(data/eval-variants-1130.json)을
//    서버와 같은 방식으로 검색어 정리(HCX-DASH-002) → 임베딩해 .local/enrich-v2/queries.json에 한 번만 저장합니다.
//    후보마다 같은 벡터를 써서, 검색어 정리 · 임베딩의 흔들림 없이 DB 차이만 봅니다.
// 2) search --label <이름> [--rpc match_chunks|match_chunks_next]: 저장한 벡터로 RPC 검색(읽기만) → .local/enrich-v2/search-<이름>.json
//    지금 chunks_next에 들어 있는 후보를 이름으로 붙여 기록합니다.
// 3) table: 저장된 search-*.json을 표로 출력
// 실행: node --env-file=<.env> scripts/compare-enrich-v2.mjs queries --from data/eval/20261130-1216.json
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { parseQueries, fallbackQuery } from "../api/_lib/decompose.js";
import { withRetry } from "./lib/retry.mjs";
import { readAskSettings, applyGap, summarizeRetrieval } from "./lib/askSettings.mjs";

const ROOT = new URL("../", import.meta.url);
const OUT = new URL(".local/enrich-v2/", ROOT);
const CLOVA_BASE = "https://clovastudio.stream.ntruss.com";
// 11/30 나빠진 문항 40번의 정답 조각(페이지 기준 등수로는 같은 페이지 다른 조각에 가려져 따로 잼)
const WATCH = { q: "국가장학금 성적 기준이 뭐야?", id: "11394-01" };

const [cmd, ...args] = process.argv.slice(2);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
await mkdir(OUT, { recursive: true });
const { CLOVA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
const settings = readAskSettings(await readFile(new URL("api/ask.js", ROOT), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retry = (fn, what) => withRetry(fn, { onRetry: (e, n, ms) => console.warn(`  ${what} 실패(${e.message}) → ${ms / 1000}초 뒤 ${n}번째`) });
async function postJson(url, headers, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} ${res.status}`), { status: res.status });
  return res.json();
}
const clova = { Authorization: `Bearer ${CLOVA_API_KEY}` };
const QFILE = new URL("queries.json", OUT);

if (cmd === "queries") {
  const from = value("--from");
  if (!from) throw new Error("--from data/eval/<suite all 결과>.json");
  const data = JSON.parse(await readFile(new URL(from, ROOT), "utf8"));
  if (data.rows.some((r) => r.hidden)) throw new Error("숨긴 문항이 들어 있는 파일입니다.");
  const base = data.rows.map((row, i) => ({ n: i + 1, ...row })).filter((r) => r.pages?.length);
  const variants = JSON.parse(await readFile(new URL("data/eval-variants-1130.json", ROOT), "utf8"));
  const byN = new Map(base.map((r) => [r.n, r]));
  const cases = base.map((r) => ({ key: `p${r.n}`, kind: "public", n: r.n, set: r.set, q: r.q, pages: r.pages, evidenceIds: r.evidenceIds || [] }));
  for (const c of variants.cases) {
    const orig = byN.get(c.n);
    if (!orig) continue; // 범위 밖 문항의 변형은 정답 페이지가 없어 검색 비교에서 뺌
    for (const [kind, q] of Object.entries(c.variants || {})) {
      if (q) cases.push({ key: `v${c.n}-${kind}`, kind: `variant-${kind}`, n: c.n, set: orig.set, q, pages: orig.pages, evidenceIds: orig.evidenceIds || [] });
    }
  }
  const prev = existsSync(QFILE) ? JSON.parse(await readFile(QFILE, "utf8")) : { cases: {}, calls: { rewrite: 0, embedding: 0 } };
  const calls = prev.calls;
  console.log(`문항 ${cases.length}개(공개 ${cases.filter((c) => c.kind === "public").length} · 변형 ${cases.filter((c) => c.kind !== "public").length}) · 이미 있음 ${Object.keys(prev.cases).length}`);
  let k = 0;
  for (const c of cases) {
    if (prev.cases[c.key]) continue;
    const body = await retry(() => postJson(`${CLOVA_BASE}/v3/chat-completions/${settings.rewriteModel}`, clova, {
      messages: [{ role: "system", content: settings.rewriteSystem }, { role: "user", content: c.q }],
      maxTokens: settings.rewriteMaxTokens, temperature: 0, topP: 0.8,
    }), `${c.key} 검색어 정리`);
    calls.rewrite += 1;
    const content = body?.result?.message?.content;
    const text = typeof content === "string" ? content : "";
    const queries = parseQueries(text) || (fallbackQuery(text) ? [fallbackQuery(text)] : [c.q]);
    const vectors = [];
    for (const query of queries) {
      const e = await retry(() => postJson(`${CLOVA_BASE}/v1/api-tools/embedding/v2`, clova, { text: query }), `${c.key} 임베딩`);
      calls.embedding += 1;
      vectors.push(e.result.embedding);
      await sleep(300);
    }
    prev.cases[c.key] = { ...c, queries, vectors };
    if (++k % 25 === 0) {
      await writeFile(QFILE, JSON.stringify(prev));
      console.log(`  ${k}개 · 호출 ${JSON.stringify(calls)}`);
    }
    await sleep(400);
  }
  await writeFile(QFILE, JSON.stringify(prev));
  console.log(`끝: ${Object.keys(prev.cases).length}개 · 호출 ${JSON.stringify(calls)}`);
} else if (cmd === "search") {
  const label = value("--label");
  const rpc = value("--rpc") || "match_chunks_next";
  if (!label || !["match_chunks", "match_chunks_next"].includes(rpc)) throw new Error("--label <이름> [--rpc match_chunks|match_chunks_next]");
  const { cases } = JSON.parse(await readFile(QFILE, "utf8"));
  const rows = [];
  let rpcCalls = 0;
  for (const c of Object.values(cases)) {
    const lists = [];
    for (const v of c.vectors) {
      const res = await retry(() => postJson(`${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/rpc/${rpc}`, { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` }, {
        query_embedding: v, match_count: settings.matchCount, min_similarity: settings.minSimilarity,
      }), `${c.key} ${rpc}`);
      rpcCalls += 1;
      lists.push(applyGap(res, settings).map((r) => ({ id: r.id, url: r.url, similarity: Math.round((r.similarity || 0) * 1000) / 1000 })));
    }
    const s = summarizeRetrieval(lists, { evidenceIds: c.evidenceIds, pages: c.pages });
    const watch = c.q === WATCH.q || (c.kind !== "public" && cases[`p${c.n}`]?.q === WATCH.q)
      ? summarizeRetrieval(lists, { evidenceIds: [WATCH.id], pages: c.pages }).rank
      : undefined;
    rows.push({ key: c.key, kind: c.kind, n: c.n, set: c.set, rank: s.rank, count: s.count, offTarget: s.offTarget, ids: s.ids, ...(watch !== undefined ? { watchRank: watch } : {}) });
  }
  await writeFile(new URL(`search-${label}.json`, OUT), `${JSON.stringify({ label, rpc, at: new Date().toISOString(), rpcCalls, rows }, null, 1)}\n`);
  console.log(`${label}(${rpc}): ${rows.length}문항 · RPC ${rpcCalls}`);
  printTable([{ label, rows }]);
} else if (cmd === "table") {
  const files = readdirSync(OUT).filter((f) => /^search-.+\.json$/.test(f));
  const sets = [];
  for (const f of files) sets.push(JSON.parse(await readFile(new URL(f, OUT), "utf8")));
  printTable(sets);
} else {
  console.error("명령: queries --from <파일> | search --label <이름> [--rpc ...] | table");
  process.exit(1);
}

export function summarize(rows) {
  const part = (list) => {
    const found = list.filter((r) => r.rank !== null);
    return {
      n: list.length,
      top1: list.filter((r) => r.rank === 1).length,
      notFound: list.length - found.length,
      meanRank: found.length ? +(found.reduce((a, r) => a + r.rank, 0) / found.length).toFixed(2) : null,
      offTarget: list.length ? +(list.reduce((a, r) => a + (r.offTarget ?? 0), 0) / list.length).toFixed(2) : null,
    };
  };
  const pub = rows.filter((r) => r.kind === "public");
  const vars = rows.filter((r) => r.kind !== "public");
  const watch = rows.filter((r) => r.watchRank !== undefined).map((r) => `${r.key}:${r.watchRank ?? "없음"}`).join(" ");
  return { public: part(pub), variants: part(vars), byKind: Object.fromEntries(["variant-spoken", "variant-typo", "variant-mixed"].map((k) => [k, part(vars.filter((r) => r.kind === k))])), watch };
}

function printTable(sets) {
  console.log("| 후보 | 공개 1등 | 공개 못 찾음 | 공개 평균 순위 | 공개 엉뚱 | 변형 1등 | 변형 못 찾음 | 변형 평균 순위 | 구어체 1등 | 오타 1등 | 영어 섞임 1등 | 40번 11394-01 순위 |");
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const { label, rows } of sets) {
    const s = summarize(rows);
    const k = s.byKind;
    console.log(`| ${label} | ${s.public.top1}/${s.public.n} | ${s.public.notFound} | ${s.public.meanRank} | ${s.public.offTarget} | ${s.variants.top1}/${s.variants.n} | ${s.variants.notFound} | ${s.variants.meanRank} | ${k["variant-spoken"].top1}/${k["variant-spoken"].n} | ${k["variant-typo"].top1}/${k["variant-typo"].n} | ${k["variant-mixed"].top1}/${k["variant-mixed"].n} | ${s.watch} |`);
  }
}
