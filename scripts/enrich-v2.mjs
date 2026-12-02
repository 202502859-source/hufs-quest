// 문서 조각 보강 v2(12/01) 실행 스크립트. 후보 설명은 scripts/lib/enrichV2.mjs 맨 위.
// 결과 파일은 모두 .local/enrich-v2/ (커밋하지 않음). v1 보강 글은 data/chunks-enriched.json을 그대로 재사용합니다.
//
//   mixed                         후보 C용 영어 섞인 질문 생성(HCX-007, 조각마다 1~2회). --resume으로 이어서
//   embed --candidate B|C         후보의 임베딩 입력을 만들어 임베딩 v2로 계산(DB 쓰기 없음)
//   write --candidate A|B|C --backup <chunks_next 백업 json> [--confirm-next]
//                                 chunks_next에 후보 임베딩을 씀. 백업 행의 다른 칸(text · url · title · 메타데이터)은 그대로 두고
//                                 embedding 칸만 바꿉니다. A는 백업(v1) 임베딩 그대로. --confirm-next가 없으면 dry-run.
//   check                         금지 줄임말 · 개인정보 검사 요약
// 대상 테이블은 chunks_next로 고정입니다(실서비스 chunks에는 쓰지 않음).
// 실행: node --env-file=<.env> scripts/enrich-v2.mjs <명령> ...
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { withRetry } from "./lib/retry.mjs";
import { embeddingInputA, embeddingInputB, embeddingInputC, mixedQuestionFor, requestMixedQuestion } from "./lib/enrichV2.mjs";

const TABLE = "chunks_next"; // 고정
const ROOT = new URL("../", import.meta.url);
const OUT = new URL(".local/enrich-v2/", ROOT);
const EMBED_URL = "https://clovastudio.stream.ntruss.com/v1/api-tools/embedding/v2";
const DIMENSIONS = 1024;

const [cmd, ...args] = process.argv.slice(2);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });
const chunks = JSON.parse(await readFile(new URL("data/chunks-enriched.json", ROOT), "utf8"));
const { CLOVA_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
const readJson = async (name) => JSON.parse(await readFile(new URL(name, OUT), "utf8"));
const saveJson = (name, data) => writeFile(new URL(name, OUT), `${JSON.stringify(data, null, 1)}\n`);
const stamp = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 19);

if (cmd === "mixed") {
  const file = "mixed.json";
  const prev = args.includes("--resume") && existsSync(new URL(file, OUT)) ? await readJson(file) : { results: {} };
  const results = prev.results;
  const stats = prev.stats || { calls: 0, retries429: 0, inputTokens: 0, outputTokens: 0 };
  const todo = chunks.filter((c) => !results[c.id]);
  console.log(`${stamp()} 영어 섞인 질문 생성: 남은 조각 ${todo.length}/${chunks.length}`);
  const generate = async (chunk, opts) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const out = await requestMixedQuestion(chunk, opts);
        stats.calls += 1;
        stats.inputTokens += out.usage?.promptTokens ?? 0;
        stats.outputTokens += out.usage?.completionTokens ?? 0;
        return out;
      } catch (err) {
        stats.calls += 1;
        if (err.status === 429) stats.retries429 += 1;
        if (attempt >= 4) throw err;
        await sleep(err.status === 429 ? 10000 * attempt : 3000 * attempt);
      }
    }
  };
  let done = 0;
  let failures = 0;
  const CONCURRENCY = 3;
  const queue = [...todo];
  async function worker() {
    while (queue.length) {
      const chunk = queue.shift();
      try {
        const r = await mixedQuestionFor(chunk, generate);
        results[chunk.id] = { question: r.question, raw: r.raw ?? null, status: r.status, reasons: r.reasons };
      } catch (err) {
        failures += 1;
        console.warn(`  ${chunk.id} 실패: ${err.message}`);
        if (failures >= 15) throw new Error("실패가 15건을 넘어 멈춥니다(--resume으로 이어서).");
      }
      done += 1;
      if (done % 25 === 0) {
        console.log(`${stamp()} ${done}/${todo.length} · 호출 ${stats.calls} · 429 ${stats.retries429}`);
        await saveJson(file, { results, stats });
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await saveJson(file, { results, stats });
  const by = {};
  for (const r of Object.values(results)) by[r.status] = (by[r.status] || 0) + 1;
  console.log(`${stamp()} 끝: ${JSON.stringify(by)} · 호출 ${stats.calls} · 입력 ${stats.inputTokens} · 출력 ${stats.outputTokens} 토큰 · 429 ${stats.retries429}`);
} else if (cmd === "embed") {
  const cand = value("--candidate");
  if (!["B", "C"].includes(cand)) throw new Error("--candidate B|C");
  const mixed = cand === "C" ? (await readJson("mixed.json")).results : {};
  const inputs = chunks.map((c) => (cand === "B" ? embeddingInputB(c) : embeddingInputC(c, mixed[c.id]?.question ?? null)));
  const file = `emb-${cand}.json`;
  const prev = existsSync(new URL(file, OUT)) ? await readJson(file) : { vectors: {} };
  const vectors = prev.vectors;
  const stats = prev.stats || { calls: 0 };
  const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
  const todo = chunks.map((c, i) => ({ c, input: inputs[i] })).filter(({ c, input }) => vectors[c.id]?.inputHash !== hash(input));
  console.log(`${stamp()} 후보 ${cand} 임베딩: 남은 조각 ${todo.length}/${chunks.length} · 입력 평균 ${Math.round(inputs.reduce((a, s) => a + s.length, 0) / inputs.length)}자`);
  const embed = async (text, attempt = 1) => {
    const res = await fetch(EMBED_URL, { method: "POST", headers: { Authorization: `Bearer ${CLOVA_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(20000) });
    stats.calls += 1;
    // 임베딩 429는 1.1초 간격 ingest에서도 나므로 길게 기다려 다시(최대 8번). 그 밖의 오류는 withRetry.
    if (res.status === 429 && attempt <= 8) {
      stats.retries429 = (stats.retries429 || 0) + 1;
      await sleep(5000 * attempt);
      return embed(text, attempt + 1);
    }
    const body = await res.json().catch(() => null);
    const v = body?.result?.embedding;
    if (!res.ok || !Array.isArray(v)) throw Object.assign(new Error(`임베딩 실패: HTTP ${res.status}`), { status: res.status });
    if (v.length !== DIMENSIONS) throw new Error(`차원 ${v.length}`);
    return v;
  };
  let n = 0;
  for (const { c, input } of todo) {
    const v = await withRetry(() => embed(input), { onRetry: (e, k, ms) => console.warn(`  ${c.id} ${e.message} → ${ms / 1000}초 뒤 ${k}번째`) });
    vectors[c.id] = { inputHash: hash(input), embedding: v };
    n += 1;
    if (n % 50 === 0) {
      console.log(`${stamp()} ${n}/${todo.length}`);
      await saveJson(file, { candidate: cand, vectors, stats });
    }
    await sleep(1100);
  }
  await saveJson(file, { candidate: cand, vectors, stats });
  console.log(`${stamp()} 끝: ${Object.keys(vectors).length}조각 · 이번 호출 ${n} · 누적 ${stats.calls}`);
} else if (cmd === "write") {
  const cand = value("--candidate");
  const backupPath = value("--backup");
  const confirm = args.includes("--confirm-next");
  if (!["A", "B", "C"].includes(cand) || !backupPath) throw new Error("--candidate A|B|C --backup <파일>");
  if (TABLE !== "chunks_next") throw new Error("대상은 chunks_next 고정");
  const backup = JSON.parse(await readFile(backupPath, "utf8"));
  const vectors = cand === "A" ? null : (await readJson(`emb-${cand}.json`)).vectors;
  const missing = cand === "A" ? [] : backup.filter((r) => !vectors[r.id]).map((r) => r.id);
  if (missing.length) throw new Error(`임베딩이 없는 id ${missing.length}개: ${missing.slice(0, 5).join(", ")}`);
  const rows = backup.map((r) => (cand === "A" ? r : { ...r, embedding: JSON.stringify(vectors[r.id].embedding) }));
  console.log(`대상 ${TABLE} · 후보 ${cand} · ${rows.length}행 · 바꾸는 칸: embedding만${confirm ? "" : "  [dry-run]"}`);
  if (!confirm) process.exit(0);
  const rest = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  const headers = { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json" };
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    await withRetry(async () => {
      const res = await fetch(`${rest}/${TABLE}?on_conflict=id`, { method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(batch) });
      if (!res.ok) throw new Error(`저장 실패 HTTP ${res.status}`);
    });
  }
  // 대조: embedding 외 칸이 백업과 같은지, embedding이 후보와 같은지
  const after = [];
  for (let from = 0; ; from += 100) {
    const res = await fetch(`${rest}/${TABLE}?select=*&order=id.asc`, { headers: { ...headers, Range: `${from}-${from + 99}` } });
    const page = await res.json();
    after.push(...page);
    if (page.length < 100) break;
  }
  const byId = new Map(after.map((r) => [r.id, r]));
  const strip = ({ embedding, ...rest }) => JSON.stringify(rest);
  const sameOther = backup.filter((r) => byId.has(r.id) && strip(byId.get(r.id)) === strip(r)).length;
  const sameEmb = rows.filter((r) => {
    const a = JSON.parse(byId.get(r.id)?.embedding ?? "[]");
    const b = JSON.parse(r.embedding);
    return a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) < 1e-5);
  }).length;
  console.log(`쓰기 후 ${TABLE}: ${after.length}행 · embedding 외 칸이 백업과 같은 행 ${sameOther} · embedding이 후보와 같은 행 ${sameEmb}`);
  if (after.length !== backup.length || sameOther !== backup.length || sameEmb !== rows.length) {
    console.error("대조 실패");
    process.exit(1);
  }
} else if (cmd === "check") {
  const mixed = existsSync(new URL("mixed.json", OUT)) ? (await readJson("mixed.json")).results : {};
  const texts = chunks.map((c) => embeddingInputC(c, mixed[c.id]?.question ?? null).slice(c.text.length));
  const generatedOnly = texts.join("\n");
  const count = (re) => (generatedOnly.match(re) || []).length;
  console.log(JSON.stringify({
    banned: { 복전: count(/복전/g), 근장: count(/근장/g), 졸요: count(/졸요/g), 이전_줄임말꼴: count(/(?:^|\s|-\s)(?:이전|수신)\s?(?:신청|배정|변경|정정|취소|기간|학점|언제|몇)/g), 수신_전체: count(/수신/g), 이전_전체: count(/이전/g) },
    mobile: count(/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g),
    email: count(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi),
    mixedQuestions: Object.values(mixed).filter((r) => r.question).length,
  }, null, 1));
} else {
  console.error("명령: mixed | embed --candidate B|C | write --candidate A|B|C --backup <파일> [--confirm-next] | check");
  process.exit(1);
}
