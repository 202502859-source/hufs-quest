// 변형 질문 평가(11/30): 공개 eval 문항의 말투를 HCX-007로 바꿔, 정답률이 말투에 흔들리는지 잽니다.
// 문항과 채점 기준은 scripts/eval.mjs --suite all 결과 파일(data/eval/<날짜-시간>.json)의 rows에서 읽습니다
// (eval.mjs의 문항 목록은 export되어 있지 않고, 결과 파일에는 공개 문항만 채점 기준과 함께 들어 있음. 숨긴 문항은 없음).
// 채점은 scripts/lib/evalVariantGrade.mjs(eval.mjs grade()와 같은 논리, 일치 테스트 있음)로 원래 문항의 기준을 그대로 씁니다.
// scripts/eval.mjs는 고치지 않습니다.
//
// 1) 변형 만들기(HCX-007 호출, 실서비스 호출 없음)
//    node --env-file=<.env> scripts/eval-variants.mjs generate --from data/eval/<기준 결과>.json [--limit N] [--resume]
//    → data/eval-variants-1130.json
// 2) 변형 질문을 실서비스에 보내 채점
//    node --env-file=<.env> scripts/eval-variants.mjs run --from data/eval/<기준 결과>.json [--from <두 번째 기준 결과>] [--limit N]
//    → data/eval-variants-1130-result.json
// 요청 간격은 6.5초에서 시작하고 429가 나면 늘립니다. eval 토큰(ASK_EVAL_TOKEN)은 환경 변수에서만 읽고 출력하지 않습니다.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { withRetry } from "./lib/retry.mjs";
import { validateEvalTarget } from "./lib/evalTarget.mjs";
import { gradeAnswer, isPass } from "./lib/evalVariantGrade.mjs";
import { KINDS, buildVariantRequest, parseVariantResponse, checkVariants, summarize } from "./lib/evalVariants.mjs";

const ROOT = new URL("../", import.meta.url);
const CHAT_URL = "https://clovastudio.stream.ntruss.com/v3/chat-completions/HCX-007";
const PRODUCTION = "https://hufs-quest.vercel.app";
const VARIANTS_URL = new URL("data/eval-variants-1130.json", ROOT);

const [mode, ...args] = process.argv.slice(2);
const values = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
// 기본은 실서비스. run에서만 --base <Preview 주소> --out <결과 파일>로 Preview에 보낼 수 있습니다
// (scripts/eval.mjs와 같이 EVAL_TRUSTED_PREVIEW_ORIGIN에 적은 주소만 허용, 같은 변형 파일을 그대로 씀).
const BASE = (values("--base")[0] || PRODUCTION).replace(/\/$/, "");
const RESULT_URL = new URL(values("--out")[0] || "data/eval-variants-1130-result.json", ROOT);
if (BASE !== PRODUCTION && !values("--out")[0]) {
  console.error("Preview로 보낼 때는 --out으로 결과 파일을 따로 지정하세요(실서비스 결과를 덮어쓰지 않게).");
  process.exit(1);
}
const fromFiles = values("--from");
const limit = Number(values("--limit")[0] || 0);
const resume = args.includes("--resume");
if (!["generate", "run"].includes(mode) || !fromFiles.length) {
  console.error("사용법: eval-variants.mjs generate|run --from data/eval/<기준 결과>.json  (위 주석 참고)");
  process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 기준 결과 파일에서 공개 문항을 읽습니다. 번호 n은 --suite all 순서(1부터).
async function loadBase(file) {
  const data = JSON.parse(await readFile(new URL(file, ROOT), "utf8"));
  // 문항 목록은 실서비스 결과에서, "원래 정답" 기준은 보내는 곳과 같은 곳의 결과에서 읽습니다.
  if (data.base !== PRODUCTION && data.base !== BASE) throw new Error(`${file}: 실서비스나 평가 대상(${BASE})의 결과가 아닙니다(${data.base}).`);
  if (data.suite !== "all") throw new Error(`${file}: --suite all 결과가 아닙니다.`);
  if (data.rows.some((r) => r.hidden)) throw new Error(`${file}: 숨긴 문항이 들어 있습니다.`);
  return data.rows.map((row, i) => ({ n: i + 1, case: { ...row, set: row.set === "base" ? undefined : row.set }, recorded: row.result }));
}
const base = await loadBase(fromFiles[0]);
const cases = limit ? base.slice(0, limit) : base;

if (mode === "generate") {
  if (!process.env.CLOVA_API_KEY) throw new Error("CLOVA_API_KEY가 없습니다. node --env-file=<.env 경로>로 실행하세요.");
  const done = new Map();
  if (resume && existsSync(VARIANTS_URL)) {
    for (const c of JSON.parse(await readFile(VARIANTS_URL, "utf8")).cases) done.set(c.n, c);
  }
  let calls = 0;
  const tokens = { prompt: 0, completion: 0 };
  const call = async (question, retryReasons) => {
    const res = await fetch(CHAT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.CLOVA_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildVariantRequest(question, { retryReasons })),
      signal: AbortSignal.timeout(60000),
      redirect: "error",
    });
    if (!res.ok) throw new Error(`HCX-007 API 요청 실패: HTTP ${res.status}`);
    const data = await res.json();
    calls += 1;
    tokens.prompt += data.result?.usage?.promptTokens ?? 0;
    tokens.completion += data.result?.usage?.completionTokens ?? 0;
    return parseVariantResponse(data);
  };
  const out = [];
  for (const [i, item] of cases.entries()) {
    const q = item.case.q;
    if (done.has(item.n) && done.get(item.n).q === q) {
      out.push(done.get(item.n));
      continue;
    }
    // 검사에 걸리면 이유를 알려 1번 다시 만들고, 그래도 걸린 유형은 빼고(null) 기록합니다.
    let variants = await withRetry(() => call(q, []), { onRetry: (e, n, ms) => console.warn(`  ${item.n}번 호출 실패(${e.message}) → ${ms / 1000}초 뒤 ${n}번째 시도`) });
    let checked = checkVariants(q, variants);
    let regenerated = false;
    if (!checked.ok) {
      const reasons = KINDS.flatMap(({ key }) => checked.byKind[key].map((p) => `${key}: ${p}`));
      const again = await withRetry(() => call(q, reasons));
      const againChecked = checkVariants(q, again);
      regenerated = true;
      // 유형별로 통과한 쪽을 고릅니다(첫 결과가 통과한 유형은 그대로).
      for (const { key } of KINDS) {
        if (checked.byKind[key].length && !againChecked.byKind[key].length) variants[key] = again[key];
      }
      checked = checkVariants(q, variants);
    }
    const dropped = {};
    for (const { key } of KINDS) {
      if (checked.byKind[key].length) {
        dropped[key] = checked.byKind[key];
        variants[key] = null;
      }
    }
    out.push({ n: item.n, id: item.case.id ?? null, set: item.case.set ?? "base", type: item.case.type, q, variants, regenerated, dropped });
    if (Object.keys(dropped).length) console.log(`  ${item.n}번: 뺀 변형 ${JSON.stringify(dropped)}`);
    if ((i + 1) % 10 === 0 || i === cases.length - 1) {
      await writeFile(VARIANTS_URL, `${JSON.stringify({ source: fromFiles[0], model: "HCX-007", kinds: KINDS, cases: out }, null, 1)}\n`);
      console.log(`변형 ${i + 1}/${cases.length} (호출 ${calls})`);
    }
    await sleep(600);
  }
  await writeFile(VARIANTS_URL, `${JSON.stringify({ source: fromFiles[0], model: "HCX-007", kinds: KINDS, cases: out }, null, 1)}\n`);
  const made = out.flatMap((c) => KINDS.filter(({ key }) => c.variants[key])).length;
  console.log(`\n문항 ${out.length} · 만든 변형 ${made}/${out.length * KINDS.length} · 재생성 ${out.filter((c) => c.regenerated).length}문항 · HCX-007 호출 ${calls}번 · 입력 토큰 ${tokens.prompt} · 출력 토큰 ${tokens.completion}`);
  process.exit(0);
}

// ── run: 변형 질문을 실서비스에 보내 원래 문항의 기준으로 채점
validateEvalTarget(BASE, process.env.EVAL_TRUSTED_PREVIEW_ORIGIN || "");
const token = process.env.ASK_EVAL_TOKEN || "";
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET || ""; // Preview 배포 보호가 켜져 있을 때만 필요
const headers = {
  "Content-Type": "application/json",
  ...(token ? { "x-ask-eval-token": token } : {}),
  ...(bypass && BASE !== PRODUCTION ? { "x-vercel-protection-bypass": bypass } : {}),
};
console.log(`변형 질문 평가 (${BASE}) · eval 토큰 ${token ? "사용" : "없음(IP 하루 한도에 걸릴 수 있음)"}`);

const variantFile = JSON.parse(await readFile(VARIANTS_URL, "utf8"));
const variantByN = new Map(variantFile.cases.map((c) => [c.n, c]));
// 두 번째 기준 결과가 있으면 "두 번 모두 맞은 문항"도 같이 적습니다.
const base2 = fromFiles[1] ? await loadBase(fromFiles[1]) : null;

let delay = 6500;
async function ask(question, lang) {
  for (let attempt = 1; ; attempt += 1) {
    const started = Date.now();
    let res;
    let body = {};
    try {
      res = await fetch(`${BASE}/api/ask`, { method: "POST", redirect: "error", headers, body: JSON.stringify({ question, lang }), signal: AbortSignal.timeout(30000) });
      body = await res.json().catch(() => ({}));
    } catch (err) {
      if (attempt <= 2) {
        await sleep(5000);
        continue;
      }
      return { status: 0, ms: 0, answer: `오류: ${err.message}` };
    }
    if (res.status === 429 && attempt <= 3) {
      // 429면 서버가 알려 준 시간(없으면 30초)만큼 쉬고, 다음 질문부터 간격도 늘립니다.
      const wait = Math.min(Number(res.headers.get("retry-after")) || 30, 120) * 1000;
      delay = Math.min(delay + 3000, 20000);
      console.warn(`  429(${body.reason ?? "?"}) → ${wait / 1000}초 쉬고 다시 시도 · 간격 ${delay}ms`);
      await sleep(wait);
      continue;
    }
    return { status: res.status, ms: Date.now() - started, ...body };
  }
}

const rows = [];
const startedAt = new Date();
const jobs = cases.flatMap((item) => {
  const v = variantByN.get(item.n);
  if (!v || v.q !== item.case.q) throw new Error(`${item.n}번 문항의 변형이 없거나 원래 질문이 다릅니다. generate를 다시 실행하세요.`);
  return KINDS.filter(({ key }) => v.variants[key]).map(({ key }) => ({ item, kind: key, q: v.variants[key] }));
});
console.log(`보낼 변형 질문 ${jobs.length}개 (문항 ${cases.length}개)\n`);
for (const [i, job] of jobs.entries()) {
  const c = job.item.case;
  const r = await ask(job.q, c.lang || "ko");
  const g = gradeAnswer(c, r, "original");
  const pass = isPass(c, g.result);
  const originalPass = isPass(c, job.item.recorded);
  rows.push({
    n: job.item.n, id: c.id ?? null, set: c.set ?? "base", type: c.type, kind: job.kind, original: c.q, q: job.q,
    status: r.status, mode: r.mode ?? null, ms: r.ms, answer: r.answer ?? null, sources: (r.sources || []).map((s) => s?.url),
    retrieved: Array.isArray(r.debug?.retrieved) ? r.debug.retrieved : null,
    // 12/01: 대체(원문 표시) 이유를 남기려고 scripts/eval.mjs와 같은 진단 칸을 저장(채점에는 쓰지 않음)
    diagnostics: r.debug ? {
      rewriteSuccess: r.debug.rewriteSuccess ?? null,
      retrievalMethods: r.debug.retrievalMethods ?? null,
      rpc: r.debug.rpc ?? null,
      generationStatus: r.debug.generationStatus ?? null,
      fallbackReason: r.debug.fallbackReason ?? null,
      finishReason: r.debug.finishReason ?? null,
      fallbackIds: r.debug.fallbackIds ?? null,
    } : null,
    result: g.result, pass, originalPass, originalResult: job.item.recorded,
    ...(base2 ? { originalPass2: isPass(c, base2[job.item.n - 1].recorded) } : {}),
  });
  console.log(`${String(i + 1).padStart(3)}. ${pass ? "✓" : "✗"} [${job.item.n}번 · ${job.kind}] ${job.q}  (${g.result}, ${(r.ms / 1000).toFixed(1)}초${originalPass ? "" : ", 원래도 오답"})`);
  if ((i + 1) % 20 === 0) await save();
  if (i < jobs.length - 1) await sleep(delay);
}
await save();

async function save() {
  const summary = summarize(rows);
  await writeFile(RESULT_URL, `${JSON.stringify({ base: BASE, at: startedAt.toISOString(), baseline: fromFiles, kinds: KINDS, summary, rows }, null, 1)}\n`);
  return summary;
}

const s = summarize(rows);
console.log("\n──────── 변형 질문 평가 ────────");
console.log(`원래 문항 정답률 : ${s.original.pass}/${s.original.total} (${s.original.pct}%)  기준 ${fromFiles[0]}`);
console.log(`변형 질문 정답률 : ${s.variants.pass}/${s.variants.total} (${s.variants.pct}%)`);
for (const { key, label } of KINDS) {
  const k = s.byKind[key];
  console.log(`  ${label}: ${k.pass}/${k.total} (${k.pct}%) · 원래 맞은 문항 중 유지 ${k.keptOfOriginalPass}% · 요청 오류 ${k.requestErrors}`);
}
console.log(`변형에서만 틀린 것: ${s.onlyVariantFails.map((x) => `${x.n}번(${x.kind})`).join(", ") || "없음"}`);
console.log(`변형에서만 맞은 것: ${s.onlyVariantPasses.map((x) => `${x.n}번(${x.kind})`).join(", ") || "없음"}`);
console.log("\n결과 저장 → data/eval-variants-1130-result.json");
