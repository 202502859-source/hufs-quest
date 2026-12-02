// 반복 평가(scripts/eval-repeat.mjs)의 순서 · 판정 · 집계. 네트워크를 부르지 않는 순수 함수입니다.
// 테스트: scripts/lib/evalRepeat.test.mjs (npm test)

// 시간대 효과를 줄이려고 두 대상을 번갈아 돕니다: A1 B1 | B2 A2 | A3 B3 | B4 A4 …
export function interleave(names, rounds) {
  if (names.length !== 2) throw new Error("대상은 정확히 2개여야 합니다.");
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error("회차 수는 1 이상의 정수여야 합니다.");
  const [a, b] = names;
  const out = [];
  for (let i = 1; i <= rounds; i++) {
    const pair = i % 2 === 1 ? [a, b] : [b, a];
    for (const target of pair) out.push({ target, round: i });
  }
  return out;
}

// 문항 하나의 정답 여부. eval.mjs 결과 행(result) · 변형 평가 행(pass) 모두 받습니다.
// 범위 밖 문항은 "거절"이 정답입니다(eval.mjs 요약과 같음).
export function isCorrect(row) {
  if (typeof row?.pass === "boolean") return row.pass;
  if (row?.outOfScope) return row.result === "거절";
  return row?.result === "정확";
}

// 분류: 학사(base 중 범위 안) · 범위 밖 · 까다로운(tricky) · core(core-1126). 변형은 variant.
export function categoryOf(row) {
  if (row?.kind) return "변형";
  if (row?.set === "tricky") return "까다로운";
  if (row?.set === "core-1126") return "core";
  if (row?.outOfScope) return "범위 밖";
  return "학사";
}

// 문항 키: 같은 문항을 회차 · 대상 사이에서 맞추는 데 씁니다.
export function questionKey(row) {
  if (typeof row?.key === "string" && row.key) {
    return row.key;
  }
  if (row?.kind) return `v${row.n}-${row.kind}`;
  return `${row?.id ?? ""}|${row?.lang ?? "ko"}|${row?.q}`;
}

const isTimeout = (row) => row?.status === 0 && /timeout|abort/i.test(String(row?.answer ?? ""));
// 대체(fallback): AI 답 생성이 실패해 원문으로 대신한 응답. 범위 밖의 "근거 없음"(no_documents)은 정상 동작이라 넣지 않습니다.
const isFallback = (row) => row?.status === 200 && (row?.mode === "evidence" || row?.diagnostics?.generationStatus === "failed");

// 회차 하나의 문제 건수: 요청 오류(200 아님) · 시간 초과 · 대체.
export function roundProblems(rows) {
  const errors = rows.filter((r) => r.status !== 200 && !isTimeout(r)).length;
  const timeouts = rows.filter(isTimeout).length;
  const fallbacks = rows.filter(isFallback).length;
  return { errors, timeouts, fallbacks, total: errors + timeouts + fallbacks };
}

// 문제 건수가 limit을 넘으면 그 회차를 한 번 다시 돌립니다.
export function needsRerun(rows, limit = 3) {
  return roundProblems(rows).total > limit;
}

// 예정된 공개 문항과 실제 회차의 문항 집합 비교.
export function validateRoundRows(rows, expectedKeys) {
  if (!Array.isArray(rows)) {
    return { valid: false, reasons: ["missing_rows"] };
  }

  const reasons = [];
  const keys = rows.map(questionKey);
  const actual = new Set(keys);
  const expected = new Set(expectedKeys);

  if (
    !expected.size ||
    expected.size !== expectedKeys.length
  ) reasons.push("invalid_manifest");

  if (rows.length !== expectedKeys.length)
    reasons.push("wrong_count");

  if (actual.size !== keys.length)
    reasons.push("duplicate_key");

  if (expectedKeys.some(k => !actual.has(k)))
    reasons.push("missing_key");

  if (keys.some(k => !expected.has(k)))
    reasons.push("unexpected_key");

  return { valid: reasons.length === 0, reasons };
}

// 모든 대상에 예정된 회차가 있어야 최종 비교 가능.
export function comparisonReady(records, names, plannedRounds) {
  if (records.length !== names.length * plannedRounds)
    return false;

  if (records.some(r =>
    r.valid !== true ||
    !names.includes(r.target)
  )) return false;

  return names.every(name => {
    const mine = records.filter(r => r.target === name);
    const ids = new Set(mine.map(r => r.round));

    return mine.length === plannedRounds &&
      ids.size === plannedRounds &&
      Array.from(
        { length: plannedRounds },
        (_, i) => i + 1
      ).every(i => ids.has(i));
  });
}

export function median(values) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export function mean(values) {
  const v = values.filter(Number.isFinite);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// rounds: [{ target, round, rerun, rows }] (회차를 다시 돌렸으면 마지막 것만 넣음)
// 대상별 문항 결과: Map(key → { row(대표), results: [true/false …] })
export function byQuestion(rounds, target) {
  const map = new Map();
  for (const r of rounds.filter((x) => x.target === target).sort((a, b) => a.round - b.round)) {
    for (const row of r.rows) {
      const key = questionKey(row);
      if (!map.has(key)) map.set(key, { row, results: [] });
      map.get(key).results.push(isCorrect(row));
    }
  }
  return map;
}

// 다수결: 과반 정답(3회 중 2회 이상). 회차가 짝수면 절반 초과여야 정답.
export const majority = (results) => results.filter(Boolean).length * 2 > results.length;
// 흔들림: 회차마다 결과가 바뀐 문항.
export const isFlaky = (results) => results.length > 1 && new Set(results).size > 1;

export function summarizeTarget(rounds, target) {
  const map = byQuestion(rounds, target);
  const categories = {};
  const flaky = [];
  for (const [key, { row, results }] of map) {
    const cat = categoryOf(row);
    categories[cat] ??= { total: 0, majority: 0 };
    categories[cat].total += 1;
    if (majority(results)) categories[cat].majority += 1;
    if (isFlaky(results)) flaky.push({ key, q: row.q, category: cat, results });
  }
  const mine = rounds.filter((x) => x.target === target);
  const ms = mine.flatMap((r) => r.rows.filter((x) => x.status === 200).map((x) => x.ms));
  return {
    target,
    rounds: mine.length,
    reruns: mine.filter((r) => r.rerun).length,
    categories,
    flaky,
    perRound: mine.map((r) => {
      const p = roundProblems(r.rows);
      return { round: r.round, rerun: !!r.rerun, correct: r.rows.filter(isCorrect).length, total: r.rows.length, errors: p.errors, timeouts: p.timeouts, fallbacks: p.fallbacks, problems: p.total };
    }),
    meanMs: mean(ms),
    medianMs: median(ms),
  };
}

// 나빠진 문항: A에서 모든 회차 정답(3/3)인데 B에서 2회 이상 오답인 문항.
// minWrong은 기본 2(3회 기준). 회차 수가 다르면 호출하는 쪽에서 정합니다.
export function regressions(rounds, a, b, { minWrong = 2 } = {}) {
  const ma = byQuestion(rounds, a);
  const mb = byQuestion(rounds, b);
  const out = [];
  for (const [key, { row, results }] of ma) {
    const other = mb.get(key);
    if (!other || !results.length || !results.every(Boolean)) continue;
    const wrong = other.results.filter((x) => !x).length;
    if (wrong >= minWrong) out.push({ key, q: row.q, category: categoryOf(row), [a]: results, [b]: other.results });
  }
  return out;
}

const pct = (x, n) => (n ? `${Math.round((x / n) * 1000) / 10}%` : "-");
const sec = (ms) => (ms === null ? "-" : `${(ms / 1000).toFixed(2)}초`);
const mark = (results) => results.map((x) => (x ? "O" : "X")).join("");

// 요약 마크다운. 공개 문항만 들어 있는 결과에서만 부릅니다(숨긴 문항은 eval-repeat이 받지 않음).
export function summaryMarkdown({ names, suite, variantRounds, startedAt, finishedAt, rounds, variantRoundsData = [] }) {
  const [a, b] = names;
  const sa = summarizeTarget(rounds, a);
  const sb = summarizeTarget(rounds, b);
  const cats = ["학사", "까다로운", "범위 밖", "core"].filter((c) => sa.categories[c] || sb.categories[c]);
  const lines = [];
  lines.push(`# 반복 평가 요약`, "");
  lines.push(`- 대상: ${a} · ${b}`, `- suite: ${suite} · 회차: ${sa.rounds} / ${sb.rounds}(다시 돌린 회차 ${sa.reruns} / ${sb.reruns}) · 변형 회차: ${variantRoundsData.length ? `${variantRoundsData.length}(대상마다 ${variantRounds})` : "없음"}`);
  lines.push(`- 시작 ${startedAt} · 끝 ${finishedAt}`, "");
  lines.push(`## 분류별 다수결(과반 정답)`, "", `| 분류 | ${a} | ${b} | 차이 |`, "| --- | --- | --- | --- |");
  for (const c of cats) {
    const x = sa.categories[c] ?? { majority: 0, total: 0 };
    const y = sb.categories[c] ?? { majority: 0, total: 0 };
    lines.push(`| ${c} | ${x.majority}/${x.total} | ${y.majority}/${y.total} | ${y.majority - x.majority >= 0 ? "+" : ""}${y.majority - x.majority} |`);
  }
  lines.push(`| 평균 응답 | ${sec(sa.meanMs)} | ${sec(sb.meanMs)} | |`, `| 중앙 응답 | ${sec(sa.medianMs)} | ${sec(sb.medianMs)} | |`, "");
  lines.push(`## 회차별`, "", "| 대상 | 회차 | 다시 돌림 | 정답 | 요청 오류 | 시간 초과 | 대체 |", "| --- | --- | --- | --- | --- | --- | --- |");
  for (const s of [sa, sb]) for (const r of s.perRound) lines.push(`| ${s.target} | ${r.round} | ${r.rerun ? "예" : ""} | ${r.correct}/${r.total} | ${r.errors} | ${r.timeouts} | ${r.fallbacks} |`);
  lines.push("");
  const reg = regressions(rounds, a, b);
  const regBack = regressions(rounds, b, a);
  lines.push(`## 나빠진 문항(${a} 전 회차 정답 → ${b} 2회 이상 오답): ${reg.length}개`, "");
  for (const r of reg) lines.push(`- [${r.category}] ${r.q} — ${a} ${mark(r[a])} · ${b} ${mark(r[b])}`);
  lines.push("", `## 좋아진 문항(${b} 전 회차 정답 → ${a} 2회 이상 오답): ${regBack.length}개`, "");
  for (const r of regBack) lines.push(`- [${r.category}] ${r.q} — ${b} ${mark(r[b])} · ${a} ${mark(r[a])}`);
  for (const s of [sa, sb]) {
    lines.push("", `## 흔들리는 문항 — ${s.target}: ${s.flaky.length}개`, "");
    for (const f of s.flaky) lines.push(`- [${f.category}] ${f.q} — ${mark(f.results)}`);
  }
  if (variantRoundsData.length) {
    lines.push("", `## 변형 문항`, "", "| 대상 | 회차 | 정답 | 정답률 | 요청 오류 | 평균 응답 |", "| --- | --- | --- | --- | --- | --- |");
    for (const v of variantRoundsData) {
      const ok = v.rows.filter(isCorrect).length;
      const ms = mean(v.rows.filter((x) => x.status === 200).map((x) => x.ms));
      lines.push(`| ${v.target} | ${v.round} | ${ok}/${v.rows.length} | ${pct(ok, v.rows.length)} | ${v.rows.filter((x) => x.status !== 200).length} | ${sec(ms)} |`);
    }
    const byKind = {};
    for (const v of variantRoundsData) for (const row of v.rows) {
      const k = `${v.target}|${row.kind}`;
      byKind[k] ??= { ok: 0, n: 0 };
      byKind[k].n += 1;
      if (isCorrect(row)) byKind[k].ok += 1;
    }
    lines.push("", "| 변형 유형 | " + names.join(" | ") + " |", "| --- | --- | --- |");
    for (const kind of [...new Set(variantRoundsData.flatMap((v) => v.rows.map((r) => r.kind)))]) {
      lines.push(`| ${kind} | ${names.map((n) => { const x = byKind[`${n}|${kind}`]; return x ? `${x.ok}/${x.n} (${pct(x.ok, x.n)})` : "-"; }).join(" | ")} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}


// 반복 평가에서 사용하는 실제 압축 함수.
export const compact = (rows) => rows.map((r) => ({
  key: questionKey(r), id: r.id ?? null, lang: r.lang ?? "ko", n: r.n ?? null, q: r.q, set: r.set ?? null, outOfScope: !!r.outOfScope, kind: r.kind ?? null, correct: isCorrect(r), result: r.result ?? null,
  status: r.status, ms: r.ms, mode: r.mode ?? null,
  answer: r.answer ?? null,
  diagnostics: {
    generationStatus: r.diagnostics?.generationStatus ?? null,
  },
  rpc: r.diagnostics?.rpc ?? null, seed: r.diagnostics?.seed ?? null, fallbackReason: r.diagnostics?.fallbackReason ?? null,
  retrievalMethods: r.diagnostics?.retrievalMethods ?? null, rewriteSuccess: r.diagnostics?.rewriteSuccess ?? null,
}));


// 마감 30초 전부터 신규 API 요청을 차단합니다.
export function canStartEvalRequest(deadline, now = Date.now()) {
  return deadline == null || now + 30000 < deadline;
}
