// 확인 질문 6개(12/5 바로 찾기 작업 · docs/ROLLBACK-1205.md)를 /api/ask에 보내 답 · mode · 출처를 저장하고, 기준선과 비교합니다.
// 실행: node scripts/check-questions-1205.mjs [--base https://hufs-quest.vercel.app] --out .local/baseline-1205-2200
//       node scripts/check-questions-1205.mjs --base <주소> --out .local/check-<이름> --compare .local/baseline-1205-2200
// 질문 사이 6.5초 간격(eval과 같음). .env에서는 ASK_EVAL_TOKEN · VERCEL_AUTOMATION_BYPASS_SECRET 두 이름만 읽고 출력하지 않습니다.
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";

export const QUESTIONS = [
  "ellt 1학년 전공과목 알려줘",
  "경영학과 2학년 전공필수 뭐야",
  "정보지원팀 어디야",
  "원스톱서비스센터 몇 호야",
  "학생상담센터 위치",
  "졸업 학점 몇 학점이야",
];

const args = process.argv.slice(2);
const opt = (n, f) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : f; };
const BASE = opt("--base", "https://hufs-quest.vercel.app").replace(/\/$/, "");
const OUT = opt("--out", null);
const CMP = opt("--compare", null);
if (!OUT) { console.error("--out <폴더> 가 필요합니다"); process.exit(1); }

const env = Object.fromEntries(["ASK_EVAL_TOKEN", "VERCEL_AUTOMATION_BYPASS_SECRET"].map((n) => [n, process.env[n] || ""]));
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && m[1] in env && !env[m[1]]) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
}
const headers = {
  "Content-Type": "application/json",
  ...(env.ASK_EVAL_TOKEN ? { "x-ask-eval-token": env.ASK_EVAL_TOKEN } : {}),
  ...(BASE !== "https://hufs-quest.vercel.app" && env.VERCEL_AUTOMATION_BYPASS_SECRET ? { "x-vercel-protection-bypass": env.VERCEL_AUTOMATION_BYPASS_SECRET } : {}),
};
const one = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

const results = [];
for (const [i, question] of QUESTIONS.entries()) {
  if (i) await new Promise((r) => setTimeout(r, 6500));
  const started = Date.now();
  let status = 0, body = {};
  try {
    const res = await fetch(`${BASE}/api/ask`, { method: "POST", redirect: "error", headers, body: JSON.stringify({ question, lang: "ko" }), signal: AbortSignal.timeout(30000) });
    status = res.status;
    body = await res.json().catch(() => ({}));
  } catch (e) { body = { error: e.message }; }
  const sources = (body.sources || []).map((s) => ({ title: s?.title ?? "", url: s?.url ?? "" }));
  results.push({ question, status, ms: Date.now() - started, mode: body.mode ?? null, answer: body.answer ?? body.error ?? "", sources });
  console.log(`${i + 1}. ${question} → HTTP ${status} · mode ${body.mode ?? "-"} · 출처 ${sources.length}개`);
}

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/answers.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2));
const lines = [`# 확인 질문 6개 — ${BASE} (${new Date().toISOString()})`, ""];
for (const r of results) lines.push(`## ${r.question}`, `- HTTP ${r.status} · mode ${r.mode} · ${r.ms}ms`, `- 답: ${one(r.answer)}`, `- 출처: ${r.sources.map((s) => `${s.title} <${s.url}>`).join(" / ") || "없음"}`, "");
await writeFile(`${OUT}/answers.md`, lines.join("\n"));
console.log(`저장: ${OUT}/answers.json · answers.md`);

if (CMP) {
  const before = JSON.parse(await readFile(`${CMP}/answers.json`, "utf8")).results;
  const rows = ["| 질문 | mode 전 → 후 | 출처 같음 | 답 같음 | 후 답(앞 60자) |", "| --- | --- | --- | --- | --- |"];
  for (const r of results) {
    const b = before.find((x) => x.question === r.question) || {};
    const srcSame = JSON.stringify((b.sources || []).map((s) => s.url).sort()) === JSON.stringify(r.sources.map((s) => s.url).sort());
    rows.push(`| ${r.question} | ${b.mode ?? "-"} → ${r.mode ?? "-"} | ${srcSame ? "예" : "아니오"} | ${one(b.answer) === one(r.answer) ? "예" : "아니오"} | ${one(r.answer).slice(0, 60)} |`);
  }
  await writeFile(`${OUT}/compare.md`, rows.join("\n"));
  console.log(rows.join("\n"));
}
