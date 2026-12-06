#!/usr/bin/env node
/*
 * 자동 생성 문항(scripts/gen-eval-auto.mjs 결과: 학과 --dept · 위치 --place) 채점(12/6).
 * 기대 답은 표(개설 강좌 파일 · buildingInfo.js 확정 호실)에서 그대로 꺼낸 것이고 AI가 만들지 않습니다.
 *
 * 1) --route(네트워크 없음): 바로 찾기가 고른 근거만 검사합니다(SEARCH_ROUTES=courses,places일 때 AI에 넘길 조각).
 *    학과: 근거에 any 중 하나 이상 · mustNot(다른 학과에만 있는 과목) 없음 · 없는 학년은 no_grade 안내.
 *    위치: 근거에 must(확정 호실) · mustNot(옛 호실) 없음.
 * 2) --base <주소>: /api/ask에 보내 답을 채점합니다(scripts/eval.mjs와 같은 헤더: ASK_EVAL_TOKEN · VERCEL_AUTOMATION_BYPASS_SECRET,
 *    .env에서 이 두 이름만 읽고 출력하지 않음). 질문 사이 6.5초. 결과 → --out(기본 .local/eval-auto-<시각>.json).
 *    정답: must 모두 · any 하나 이상 · mustNot 없음. "섞임"(학과 mustNot) · "옛 호실"(위치 mustNot)은 따로 셉니다.
 *    전공필수 문항(requiredAsk, 12/6): mustNot 중 그 학과(학년)의 전공필수가 아닌 과목명(notRequired)이 답에 있으면 "전공필수 오답"으로 따로 세고
 *    (wrongRequired), "섞임"은 다른 학과 과목명(mixed)만 셉니다. 전공필수 오답 = 전공필수 문항 중 틀린 문항 수.
 *
 * 실행: node scripts/eval-auto.mjs --route --file .local/eval-auto-dept.json --file .local/eval-auto-place.json
 *       node scripts/eval-auto.mjs --base <Preview 주소> --file … [--limit N] [--out .local/…json]
 */
import fs from "node:fs";

const args = process.argv.slice(2);
const all = (n) => args.flatMap((a, i) => (a === n ? [args[i + 1]] : []));
const files = all("--file");
const BASE = all("--base")[0]?.replace(/\/$/, "");
const LIMIT = Number(all("--limit")[0] || 0);
if (!files.length || (!BASE && !args.includes("--route"))) {
  console.error("사용법: --route 또는 --base <주소>, 그리고 --file <자동 문항 json> 한 개 이상");
  process.exit(1);
}
const cases = files.flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")).cases).slice(0, LIMIT || undefined);
const has = (text, w) => String(text).replace(/\s+/g, "").includes(String(w).replace(/\s+/g, ""));

export function grade(c, text) {
  const mustOk = (c.must || []).every((w) => has(text, w));
  const anyOk = !c.any?.length || c.any.some((w) => has(text, w));
  const bad = (c.mustNot || []).filter((w) => has(text, w));
  const notRequired = new Set(c.notRequired || []);
  return { pass: mustOk && anyOk && !bad.length, mustOk, anyOk, bad, wrongRequired: bad.filter((w) => notRequired.has(w)), mixed: bad.filter((w) => !notRequired.has(w)) };
}
// 전공필수 문항 중 틀린 수(통과 기준 0)와 그중 전공필수가 아닌 과목이 답에 있는 수
const requiredLine = (rows) => {
  const asked = rows.filter((r) => r.requiredAsk);
  return `전공필수 오답 ${asked.filter((r) => !r.pass).length}/${asked.length}(전공필수 아닌 과목이 답에 있음 ${asked.filter((r) => r.wrongRequired?.length).length})`;
};

const summary = (rows) => {
  const by = {};
  for (const r of rows) {
    const k = `${r.cat} · ${r.type}`;
    by[k] ??= { n: 0, pass: 0, bad: 0 };
    by[k].n++;
    if (r.pass) by[k].pass++;
    if (r.mixed.length) by[k].bad++;
  }
  return by;
};

if (args.includes("--route")) {
  const { routeCourses, routeGuide, requiredAnswer } = await import("../api/_lib/deptCurriculum.js");
  const { routePlace } = await import("../api/_lib/placeRoute.js");
  const rows = cases.map((c) => {
    if (c.cat === "위치") {
      const r = routePlace(c.q);
      const text = r ? r.docs.map((d) => d.text).join("\n") : "";
      return { ...c, routed: Boolean(r), ...grade(c, text) };
    }
    const r = routeCourses(c.q);
    // 전공필수 질문은 AI 없이 코드가 만든 답(requiredAnswer)을 그대로 채점합니다. 나머지는 AI에 넘길 근거.
    const direct = r?.docs ? requiredAnswer(c.q, "ko") : null;
    const text = !r ? "" : r.guide ? routeGuide(c.q, "ko", r.guide).answer : direct ? direct.answer : r.docs.map((d) => d.text).join("\n");
    return { ...c, routed: Boolean(r), direct: Boolean(direct), ...grade(c, text) };
  });
  const fail = rows.filter((r) => !r.pass);
  console.log(`바로 찾기 근거 검사: ${rows.length - fail.length}/${rows.length} 통과 · 바로 찾기 안 됨 ${rows.filter((r) => !r.routed).length} · 금지어 섞임 ${rows.filter((r) => r.mixed.length).length} · ${requiredLine(rows)} · 전공필수 바로 답 ${rows.filter((r) => r.direct).length}`);
  for (const [k, v] of Object.entries(summary(rows))) console.log(`  ${k}: ${v.pass}/${v.n}${v.bad ? ` · 섞임 ${v.bad}` : ""}`);
  for (const r of fail.slice(0, 20)) console.log(`  ✗ ${r.id} ${r.q} | 바로 찾기 ${r.routed ? "됨" : "안 됨"} | must ${r.mustOk} any ${r.anyOk} | 금지어 ${r.bad.join(", ") || "-"}`);
  process.exit(0);
}

// ── 답 채점(--base) ──
const env = Object.fromEntries(["ASK_EVAL_TOKEN", "VERCEL_AUTOMATION_BYPASS_SECRET"].map((n) => [n, process.env[n] || ""]));
if (fs.existsSync(".env")) for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && m[1] in env && !env[m[1]]) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
}
const headers = {
  "Content-Type": "application/json",
  ...(env.ASK_EVAL_TOKEN ? { "x-ask-eval-token": env.ASK_EVAL_TOKEN } : {}),
  ...(BASE !== "https://hufs-quest.vercel.app" && env.VERCEL_AUTOMATION_BYPASS_SECRET ? { "x-vercel-protection-bypass": env.VERCEL_AUTOMATION_BYPASS_SECRET } : {}),
};
console.log(`대상 ${BASE} · 문항 ${cases.length}개 · eval 토큰 ${env.ASK_EVAL_TOKEN ? "사용" : "없음(IP 하루 한도 50에 걸릴 수 있음)"} · 배포 보호 우회 ${headers["x-vercel-protection-bypass"] ? "사용" : "없음"}`);
const rows = [];
for (const [i, c] of cases.entries()) {
  if (i) await new Promise((r) => setTimeout(r, 6500));
  let status = 0, body = {};
  const started = Date.now();
  try {
    const res = await fetch(`${BASE}/api/ask`, { method: "POST", redirect: "error", headers, body: JSON.stringify({ question: c.q, lang: "ko" }), signal: AbortSignal.timeout(30000) });
    status = res.status;
    body = await res.json().catch(() => ({}));
  } catch (e) { body = { error: e.message }; }
  const answer = String(body.answer ?? "");
  const g = status === 200 ? grade(c, answer) : { pass: false, mustOk: false, anyOk: false, bad: [], wrongRequired: [], mixed: [] };
  rows.push({ id: c.id, cat: c.cat, type: c.type, q: c.q, ...(c.requiredAsk ? { requiredAsk: true } : {}), status, mode: body.mode ?? null, ms: Date.now() - started, answer, sources: (body.sources || []).map((s) => s?.url), ...g });
  if ((i + 1) % 10 === 0 || i === cases.length - 1) console.log(`${i + 1}/${cases.length} · 정답 ${rows.filter((r) => r.pass).length}`);
}
const out = all("--out")[0] || `.local/eval-auto-${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, "")}.json`;
fs.writeFileSync(out, JSON.stringify({ base: BASE, at: new Date().toISOString(), files, requiredWrong: rows.filter((r) => r.requiredAsk && !r.pass).map((r) => r.id), summary: summary(rows), rows }, null, 2));
console.log(`정답 ${rows.filter((r) => r.pass).length}/${rows.length} · ${requiredLine(rows)} · 학과 섞임 ${rows.filter((r) => r.cat !== "위치" && r.mixed.length).length} · 옛 호실 ${rows.filter((r) => r.cat === "위치" && r.bad.length).length} · 요청 오류 ${rows.filter((r) => r.status !== 200).length}`);
for (const [k, v] of Object.entries(summary(rows))) console.log(`  ${k}: ${v.pass}/${v.n}${v.bad ? ` · 금지어 ${v.bad}` : ""}`);
console.log(`저장: ${out}`);
