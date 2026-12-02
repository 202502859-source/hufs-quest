// 문서 조각 보강: data/chunks.json(읽기만) → data/chunks-enriched.json
// HCX-007(Structured Outputs)이 조각마다 예상 질문 5개 · 핵심어 5~8개 · 한 줄 요약을 만들고, 코드가 원문과 대조해 검사합니다.
// 검사에 걸리면 1번 다시 만들고, 또 걸리면 그 조각은 보강 없이 원문만 씁니다(scripts/lib/chunkEnrich.mjs).
// DB에는 아무것도 쓰지 않습니다. 시험 DB 저장은 scripts/ingest-enriched.mjs가 따로 합니다.
//
// 실행: node --env-file=<.env 경로> scripts/enrich-chunks.mjs [옵션]
//   --dry-run     API를 부르지 않고 대상 조각 수와 첫 요청 모양만 확인
//   --limit N     N개만 처리(--spread와 함께 쓰면 전체에서 고르게 N개)
//   --spread      --limit 대상을 앞에서부터가 아니라 전체에서 고른 간격으로 뽑음(표본용)
//   --ids a,b,c   지정한 id의 조각만 처리
//   --resume      이미 출력 파일에 있는 조각(같은 id · 같은 원문)은 건너뜀
//   --out 경로    출력 파일(기본 data/chunks-enriched.json)
//   --delay ms    호출 사이 간격(기본 700)
// 실패한 호출은 2 · 5 · 10초 뒤 다시 시도합니다(scripts/lib/retry.mjs). 10조각마다 중간 저장합니다.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { withRetry } from "./lib/retry.mjs";
import { buildEnrichRequest, enrichChunk, enrichStats, requestEnrich } from "./lib/chunkEnrich.mjs";

const ROOT = new URL("../", import.meta.url);
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);

const dryRun = flag("--dry-run");
const resume = flag("--resume");
const spread = flag("--spread");
const limit = Number(value("--limit", 0)) || 0;
const delayMs = Number(value("--delay", 700));
const outUrl = new URL(value("--out", "data/chunks-enriched.json"), ROOT);
const SAVE_EVERY = 10;

const source = JSON.parse(await readFile(new URL("data/chunks.json", ROOT), "utf8"));
let targets = source;
// --ids a,b,c: 지정한 조각만(표본에서 특정 제도 조각을 보려고 씀)
const ids = value("--ids", "").split(",").filter(Boolean);
if (ids.length) {
  targets = source.filter((c) => ids.includes(c.id));
} else if (limit && limit < source.length) {
  targets = spread
    ? Array.from({ length: limit }, (_, i) => source[Math.floor((i * source.length) / limit)])
    : source.slice(0, limit);
}

// 이어하기: 출력 파일에 같은 id · 같은 원문으로 끝난 조각이 있으면 그대로 씁니다.
const done = new Map();
if (resume && existsSync(outUrl)) {
  for (const c of JSON.parse(await readFile(outUrl, "utf8"))) {
    if (c.enrichStatus) done.set(c.id, c);
  }
}
const reusable = (c) => done.has(c.id) && done.get(c.id).text === c.text;
const todo = targets.filter((c) => !reusable(c));

console.log(`원본 ${source.length}조각 · 대상 ${targets.length}조각 · 이미 끝난 것 ${targets.length - todo.length} · 이번에 부를 것 ${todo.length}`);
console.log(`출력: ${decodeURIComponent(outUrl.pathname.split("/").slice(-2).join("/"))}${dryRun ? "  [dry-run: API 호출 · 저장 없음]" : ""}`);

if (dryRun) {
  if (todo.length) {
    const req = buildEnrichRequest(todo[0]);
    console.log(`첫 요청(id ${todo[0].id}) 사용자 메시지 ${req.messages[1].content.length}자 · maxCompletionTokens ${req.maxCompletionTokens} · thinking ${req.thinking.effort}`);
  }
  process.exit(0);
}
if (!process.env.CLOVA_API_KEY) {
  console.error("CLOVA_API_KEY가 없습니다. node --env-file=<.env 경로>로 실행하세요.");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const started = Date.now();
let calls = 0;
let retries = 0;
let wait = delayMs;
const tokens = { prompt: 0, completion: 0 };
const results = new Map([...done].filter(([id]) => targets.some((t) => t.id === id && reusable(t))));

// 호출 1번 + 실패 시 2 · 5 · 10초 재시도. 429면 호출 간격도 늘립니다.
const generate = (chunk, opts) =>
  withRetry(() => requestEnrich(chunk, opts), {
    onRetry: (err, next, ms) => {
      retries += 1;
      if (err.status === 429) wait = Math.min(wait * 2, 8000);
      console.warn(`  id ${chunk.id} 호출 실패(${err.message}) → ${ms / 1000}초 뒤 ${next}번째 시도${err.status === 429 ? ` · 간격 ${wait}ms로 늘림` : ""}`);
    },
  });

const save = async () => {
  const ordered = targets.filter((t) => results.has(t.id)).map((t) => results.get(t.id));
  await writeFile(outUrl, `${JSON.stringify(ordered, null, 1)}\n`);
};

for (const [i, chunk] of todo.entries()) {
  try {
    const out = await enrichChunk(chunk, generate);
    calls += out.calls;
    for (const u of out.usages) {
      tokens.prompt += u.promptTokens ?? 0;
      tokens.completion += u.completionTokens ?? 0;
    }
    results.set(chunk.id, out.chunk);
    if (out.chunk.enrichStatus !== "ok") console.log(`  id ${chunk.id}: ${out.chunk.enrichStatus} (${out.chunk.enrichReasons.join(", ")})`);
  } catch (error) {
    await save();
    console.error(`중단: ${i + 1}번째(id ${chunk.id})에서 다시 시도까지 모두 실패했습니다. 오류: ${error.message}`);
    console.error(`  끝난 ${results.size}조각은 저장했습니다. 같은 명령에 --resume을 붙여 이어서 실행하세요.`);
    process.exit(1);
  }
  if ((i + 1) % SAVE_EVERY === 0 || i === todo.length - 1) {
    await save();
    console.log(`보강 ${i + 1}/${todo.length}  (호출 ${calls} · 재시도 ${retries} · ${Math.round((Date.now() - started) / 1000)}초)`);
  }
  if (i < todo.length - 1) await sleep(wait);
}

const stats = enrichStats(targets.map((t) => results.get(t.id)));
console.log("\n──────── 통계 ────────");
console.log(`조각 ${stats.total} · 상태 ${JSON.stringify(stats.status)}`);
console.log(`검사 탈락 이유(조각 수, 한 조각에 여러 이유 가능): ${JSON.stringify(stats.rejectReasons)}`);
console.log(`이번 실행 HCX-007 호출 ${calls}번(재시도 ${retries}번 별도) · 입력 토큰 ${tokens.prompt} · 출력 토큰 ${tokens.completion} · ${Math.round((Date.now() - started) / 1000)}초`);
