// 반복 평가: 대상 2개(예: 실서비스 · Preview)를 번갈아 여러 회차 돌려 다수결 · 흔들림 · 나빠진 문항을 집계합니다.
// scripts/eval.mjs(채점)를 그대로 자식 프로세스로 돌리고 결과 파일을 읽어 모읍니다. 채점 논리는 바꾸지 않습니다.
// 집계 함수: scripts/lib/evalRepeat.mjs (테스트 evalRepeat.test.mjs). 사용법 · 판정 규칙: docs/EVAL_REPEAT.md
//
// 실행(예):
//   node --env-file=<.env> scripts/eval-repeat.mjs \
//     --target live=https://hufs-quest.vercel.app --target preview=https://<Preview 주소> \
//     [--rounds 3] [--suite all] [--variant-rounds 1 --variants-script <eval-variants.mjs 경로> --variants-from <기준 결과>.json]
//     [--expect-rpc live=match_chunks --expect-rpc preview=match_chunks_next] [--only suite|variants] [--stop-at 09:00] [--round-timeout-min 30] [--dry-run]
// 결과: .local/eval-repeat/<시각>/ (원자료 · rounds.json · summary.md). 커밋하지 않습니다.
// eval은 한 번에 한 명만 돌립니다(실서비스 · Preview를 동시에 돌리지 않음). 이 스크립트도 회차를 하나씩 순서대로 돌립니다.
// eval 토큰(ASK_EVAL_TOKEN)은 환경 변수에서만 읽고 출력하지 않습니다. 숨긴 문항 옵션(--hidden-file)은 받지 않습니다.
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateEvalTarget } from "./lib/evalTarget.mjs";
import { interleave, needsRerun, roundProblems, isCorrect, questionKey, summaryMarkdown, summarizeTarget, regressions, validateRoundRows, comparisonReady, compact, canStartEvalRequest } from "./lib/evalRepeat.mjs";

const PRODUCTION = "https://hufs-quest.vercel.app";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const PROBE_Q = "계절학기는 최대 몇 학점까지 들을 수 있어?"; // 공개 문항(eval.mjs LEGACY_CASES) 하나로 대상 확인
const RERUN_LIMIT = 3;

const args = process.argv.slice(2);
const all = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const one = (name, fallback = null) => all(name)[0] ?? fallback;
if (args.includes("--hidden-file")) throw new Error("숨긴 문항은 반복 평가에서 쓰지 않습니다.");

const targets = all("--target").map((t) => {
  const m = String(t).match(/^([A-Za-z0-9_-]+)=(https:\/\/.+)$/);
  if (!m) throw new Error(`--target 이름=https://주소 형식이어야 합니다: ${t}`);
  return { name: m[1], base: m[2].replace(/\/$/, "") };
});
if (targets.length !== 2 || targets[0].name === targets[1].name) throw new Error("--target을 서로 다른 이름으로 정확히 2개 주세요.");
const expected = Object.fromEntries(all("--expect-rpc").map((s) => s.split("=")));
for (const t of targets) t.rpc = expected[t.name] || (t.base === PRODUCTION ? "match_chunks" : "match_chunks_next");
const rounds = Number(one("--rounds", 3));
const suite = one("--suite", "all");
const variantRounds = Number(one("--variant-rounds", 1));
const variantsScript = one("--variants-script");
const variantsFrom = all("--variants-from");
const only = one("--only");
const stopAt = one("--stop-at"); // "HH:MM"(한국 시각). 이 시각이 지나면 새 회차를 시작하지 않습니다.
const dryRun = args.includes("--dry-run");
// (12/01 추가) 회차 감시: eval.mjs가 이 시간(분)을 넘기면 강제 종료(16~17시 하이브리드 live-r3 45분 멈춤 대응).
const roundTimeoutMin = Number(one("--round-timeout-min", 30));
if (!(roundTimeoutMin > 0)) throw new Error("--round-timeout-min은 0보다 큰 숫자(분)");
if (!Number.isInteger(rounds) || rounds < 1) throw new Error("--rounds는 1 이상의 정수");
if (!Number.isInteger(variantRounds) || variantRounds < 0) throw new Error("--variant-rounds는 0 이상의 정수");
if (only && !["suite", "variants"].includes(only)) throw new Error("--only suite|variants");
const doSuite = only !== "variants";
const doVariants = only !== "suite" && variantRounds > 0 && !!variantsScript;
if (only === "variants" && !variantsScript) throw new Error("변형 평가에는 --variants-script와 --variants-from이 필요합니다.");
if (doVariants && !variantsFrom.length) throw new Error("--variants-from <기준 eval 결과 파일>이 필요합니다.");
for (const t of targets) validateEvalTarget(t.base, t.base === PRODUCTION ? "" : t.base);

const kst = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().replace("T", " ").slice(0, 19);
const stamp = kst().slice(0, 16).replace(/[-: ]/g, (c) => (c === " " ? "-" : ""));
const OUT = path.resolve(one("--out-dir") || path.join(ROOT, ".local", "eval-repeat", stamp));
if (stopAt && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(stopAt)) {
  throw new Error("--stop-at은 HH:MM 형식이어야 합니다.");
}

const deadline = stopAt
  ? Date.parse(`${kst().slice(0, 10)}T${stopAt}:00+09:00`)
  : null;

const pastStop = () => !canStartEvalRequest(deadline);

const plan = [
  ...(doSuite ? interleave(targets.map((t) => t.name), rounds).map((p) => ({ ...p, kind: "suite" })) : []),
  ...(doVariants ? interleave(targets.map((t) => t.name), variantRounds).map((p) => ({ ...p, kind: "variants" })) : []),
];
console.log(`반복 평가 ${kst()} · 결과 ${OUT}`);
for (const t of targets) console.log(`  ${t.name}: ${t.base} (예상 rpc ${t.rpc})`);
console.log(`  회차 감시 ${roundTimeoutMin}분`);
console.log(`  순서: ${plan.map((p) => `${p.kind === "variants" ? "V" : ""}${p.target}${p.round}`).join(" ")}${stopAt ? ` · ${stopAt} 이후 새 회차 시작 안 함` : ""}`);
// 실제 공개 문항 목록을 네트워크 호출 없이 확보.
const manifestRun = spawnSync(
  process.execPath,
  [
    path.join(HERE, "eval.mjs"),
    "--suite", suite,
    "--dataset", "original",
    "--list"
  ],
  {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      EVAL_REPEAT_MANIFEST: "1"
    }
  }
);

if (manifestRun.status !== 0)
  throw new Error("공개 문항 목록 확보 실패");

const expectedKeys = JSON.parse(manifestRun.stdout);

if (
  !Array.isArray(expectedKeys) ||
  !expectedKeys.length ||
  new Set(expectedKeys).size !== expectedKeys.length
) throw new Error("공개 문항 key 목록 오류");

if (suite === "all" && expectedKeys.length !== 84)
  throw new Error("suite all 예정 문항 수 84개 불일치");

console.log(`  공개 문항 수: ${expectedKeys.length}`);

if (stopAt && doVariants) {
  throw new Error("마감 보호 평가에서는 --only suite를 사용하세요.");
}

if (dryRun) process.exit(0);

if (pastStop()) {
  console.error("마감 시간 보호: 실제 호출 없이 종료");
  process.exit(2);
}
await mkdir(path.join(OUT, "raw"), { recursive: true });

const headers = { "Content-Type": "application/json" };
if (process.env.ASK_EVAL_TOKEN) headers["x-ask-eval-token"] = process.env.ASK_EVAL_TOKEN;
if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

// 대상 확인: eval 요청 1개의 debug.rpc가 예상과 같아야 합니다. 다르면 즉시 멈춥니다.
async function probe(t) {
  if (pastStop()) {
    return { status: 0, rpc: null, seed: null, at: kst() };
  }

  const requestHeaders = { ...headers };

  if (t.base === PRODUCTION) {
    delete requestHeaders["x-vercel-protection-bypass"];
  }
  const res = await fetch(`${t.base}/api/ask`, { method: "POST", redirect: "error", headers: requestHeaders, body: JSON.stringify({ question: PROBE_Q, lang: "ko" }), signal: AbortSignal.timeout(30000) });
  const body = await res.json().catch(() => ({}));
  const rpc = body?.debug?.rpc ?? null;
  return { status: res.status, rpc, seed: body?.debug?.seed ?? null, at: kst() };
}
async function stopIncomplete(reason) {
  state.stoppedEarly = true;
  state.finishedAt = kst();
  state.stopReason = reason;

  console.error(`[멈춤] ${reason}`);

  await saveState();
  await writeSummary();

  process.exit(2);
}

async function checkTarget(t, when) {
  let p;

  try {
    p = await probe(t);
  } catch {
    await stopIncomplete(
      `${when}: ${t.name} 대상 확인 중 네트워크 오류`
    );
  }

  if (p.status !== 200 || p.rpc !== t.rpc) {
    await stopIncomplete(
      `${when}: ${t.name} 확인 실패 — HTTP ${p.status}, rpc ${p.rpc ?? "(debug 없음: eval 토큰 확인)"} (예상 ${t.rpc})`
    );
  }

  return p;
}

function run(cmd, cmdArgs, { cwd, env, log }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, cmdArgs, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    const watchdog = setTimeout(() => {
      chunks.push(Buffer.from(`
[감시] ${roundTimeoutMin}분 초과로 강제 종료
`));
      child.kill();
    }, roundTimeoutMin * 60e3);
    child.stdout.on("data", (d) => chunks.push(d));
    child.stderr.on("data", (d) => chunks.push(d));
    child.on("close", async (code) => {
      clearTimeout(watchdog);
      await writeFile(log, Buffer.concat(chunks));
      resolve(code);
    });
  });
}

const state = { startedAt: kst(), finishedAt: null, targets, suite, rounds: [], variants: [], stoppedEarly: false, plan: plan.length };
async function saveState() {
  await writeFile(path.join(OUT, "rounds.json"), `${JSON.stringify(state, null, 1)}\n`);
}

// 회차 하나의 압축 기록(문항별 정답 · 응답 시간 · 진단).


async function suiteRound(t, round, tag = "") {
  const file = path.join(OUT, "raw", `${t.name}-r${round}${tag}.json`);
  const env = { ...process.env, ...(t.base === PRODUCTION ? {} : { EVAL_TRUSTED_PREVIEW_ORIGIN: t.base }) };
  if (deadline !== null) {
    env.EVAL_REPEAT_DEADLINE = String(deadline);
  }

  const code = await run(process.execPath, [path.join(HERE, "eval.mjs"), "--suite", suite, "--dataset", "original", t.base, "--out", file], { cwd: ROOT, env, log: file.replace(/\.json$/, ".log") });
  if (code !== 0 || !existsSync(file)) return { code, rows: null };
  const data = JSON.parse(await readFile(file, "utf8"));
  return { code, rows: data.rows, file };
}

async function variantsRound(t, round, tag = "") {
  const scriptRoot = path.resolve(path.dirname(variantsScript), "..");
  const rel = path.join(".local", "eval-repeat-tmp", `${stamp}-${t.name}-v${round}${tag}.json`);
  await mkdir(path.join(scriptRoot, ".local", "eval-repeat-tmp"), { recursive: true });
  const file = path.join(OUT, "raw", `${t.name}-v${round}${tag}.json`);
  const env = { ...process.env, ...(t.base === PRODUCTION ? {} : { EVAL_TRUSTED_PREVIEW_ORIGIN: t.base }) };
  const vargs = [variantsScript, "run", ...variantsFrom.flatMap((f) => ["--from", f]), "--base", t.base, "--out", rel];
  const code = await run(process.execPath, vargs, { cwd: scriptRoot, env, log: file.replace(/\.json$/, ".log") });
  const produced = path.join(scriptRoot, rel);
  if (code !== 0 || !existsSync(produced)) return { code, rows: null };
  await copyFile(produced, file);
  const data = JSON.parse(await readFile(file, "utf8"));
  return { code, rows: data.rows, file };
}

for (const t of targets) {
  const p = await checkTarget(t, "시작 전 확인");
  console.log(`  확인 ${t.name}: rpc ${p.rpc} · seed ${p.seed ?? "(debug에 없음)"}`);
}

for (const step of plan) {
  if (pastStop()) {
    state.stoppedEarly = true;
    console.log(`${kst()} ${stopAt}이 지나 새 회차를 시작하지 않습니다.`);
    break;
  }
  const t = targets.find((x) => x.name === step.target);
  const p = await checkTarget(t, `${step.kind} ${t.name}${step.round} 전 확인`);
  const exec = step.kind === "suite" ? suiteRound : variantsRound;
  const started = kst();
  console.log(`${started} ${step.kind === "variants" ? "변형 " : ""}${t.name} ${step.round}회차 시작`);
  let out = await exec(t, step.round);
  let rerun = false;

  const inspect = (result) => {
    const reasons = [];

    if (result.code !== 0)
      reasons.push("execution_failed");

    if (!Array.isArray(result.rows)) {
      reasons.push("missing_rows");
      return { valid: false, reasons };
    }

    if (step.kind === "suite") {
      reasons.push(
        ...validateRoundRows(
          result.rows, expectedKeys
        ).reasons
      );
    } else if (!result.rows.length) {
      reasons.push("empty_rows");
    }

    if (needsRerun(result.rows, RERUN_LIMIT))
      reasons.push("too_many_problems");

    if (result.rows.some(r =>
      r.diagnostics?.rpc &&
      r.diagnostics.rpc !== t.rpc
    )) reasons.push("rpc_mismatch");

    return { valid: reasons.length === 0, reasons };
  };

  let integrity = inspect(out);

  if (
    !integrity.valid &&
    !integrity.reasons.includes("rpc_mismatch") &&
    !pastStop()
  ) {
    console.log(`  문제 ${out.rows ? JSON.stringify(roundProblems(out.rows)) : `실행 실패(코드 ${out.code})`} → 한 번 다시 돌립니다.`);
    out = await exec(t, step.round, "-rerun");
    rerun = true;
    integrity = inspect(out);
  }
  const record = {
    valid: integrity.valid,
    invalidReasons: integrity.reasons,
    target: t.name, round: step.round, rerun, startedAt: started, finishedAt: kst(), probeRpc: p.rpc, probeSeed: p.seed,
    file: out.file ? path.relative(OUT, out.file) : null, exitCode: out.code,
    problems: out.rows ? roundProblems(out.rows) : null,
    rpcMismatch: out.rows ? out.rows.filter((r) => r.diagnostics && r.diagnostics.rpc && r.diagnostics.rpc !== t.rpc).length : null,
    rows: out.rows ? compact(out.rows) : [],
  };
  (step.kind === "suite" ? state.rounds : state.variants).push(record);
  await saveState();
  const ok = record.rows.filter((r) => r.correct).length;
  console.log(`${record.finishedAt} ${t.name} ${step.round}회차 끝: ${ok}/${record.rows.length}${rerun ? " (다시 돌림)" : ""} · 문제 ${JSON.stringify(record.problems)}${record.rpcMismatch ? ` · rpc 다른 문항 ${record.rpcMismatch}` : ""}`);
  if (record.rpcMismatch) {
    state.stoppedEarly = true;
    console.error("[멈춤] 회차 안에 예상과 다른 rpc가 있습니다.");
    break;
  }
  if (!record.valid) {
    state.stoppedEarly = true;
    console.error(
      "[멈춤] 유효하지 않은 회차:",
      record.invalidReasons.join(", ")
    );
    await writeSummary();
    break;
  }
  await writeSummary();
}
state.finishedAt = kst();
await saveState();
await writeSummary();
console.log(`끝 ${state.finishedAt} · 요약 ${path.join(OUT, "summary.md")}`);

if (
  state.stoppedEarly ||
  (doSuite && !comparisonReady(
    state.rounds,
    targets.map(t => t.name),
    rounds
  ))
) process.exitCode = 2;

async function writeSummary() {
  const names = targets.map((t) => t.name);
  const usable = (list) => list.filter(
    r => r.valid === true && r.rows.length
  ).map(r => ({
    target: r.target,
    round: r.round,
    rerun: r.rerun,
    rows: r.rows.map(x => ({ ...x, pass: x.correct }))
  }));

  const ready = !doSuite || (
    !state.stoppedEarly &&
    comparisonReady(state.rounds, names, rounds)
  );

  if (!ready) {
    const partial = {
      complete: false,
      verdict: "incomplete",
      expectedRoundsPerTarget: rounds,
      expectedQuestionsPerRound: expectedKeys.length,
      completedValidRounds: names.map(name => ({
        target: name,
        count: state.rounds.filter(
          r => r.target === name && r.valid === true
        ).length
      })),
      invalidRounds: state.rounds
        .filter(r => r.valid !== true)
        .map(r => ({
          target: r.target,
          round: r.round,
          reasons: r.invalidReasons
        })),
      categories: null,
      regressions: null,
      improvements: null,
      stoppedEarly: state.stoppedEarly,
      stopReason: state.stopReason ?? null
    };

    await writeFile(
      path.join(OUT, "summary.md"),
      "# 반복 평가 미완료\n\n" +
      "예정된 유효 회차가 모두 완료되지 않아 " +
      "다수결 및 채택 판정을 보류합니다.\n\n" +
      JSON.stringify(partial, null, 2) + "\n"
    );

    await writeFile(
      path.join(OUT, "summary.json"),
      JSON.stringify(partial, null, 2) + "\n"
    );

    return;
  }
  const suiteRounds = usable(state.rounds);
  const md = summaryMarkdown({ names, suite, variantRounds, startedAt: state.startedAt, finishedAt: state.finishedAt ?? "(진행 중)", rounds: suiteRounds, variantRoundsData: usable(state.variants) });
  await writeFile(path.join(OUT, "summary.md"), md);
  const json = {
    complete: true,
    expectedRoundsPerTarget: rounds,
    expectedQuestionsPerRound: expectedKeys.length,
    targets: names.map((n) => summarizeTarget(suiteRounds, n)),
    regressions: regressions(suiteRounds, names[0], names[1]),
    improvements: regressions(suiteRounds, names[1], names[0]),
    stoppedEarly: state.stoppedEarly,
  };
  await writeFile(path.join(OUT, "summary.json"), `${JSON.stringify(json, null, 1)}\n`);
}
