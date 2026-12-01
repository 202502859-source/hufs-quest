// 반복 평가 집계(scripts/lib/evalRepeat.mjs) 테스트. 가짜 회차 데이터만 씁니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  interleave, isCorrect, categoryOf, roundProblems, needsRerun, majority, isFlaky,
  summarizeTarget, regressions, median, mean, summaryMarkdown,
} from "./evalRepeat.mjs";

const row = (q, result, extra = {}) => ({ q, set: "base", result, status: 200, ms: 3000, mode: "ai", ...extra });
// 문항 4개: 학사 q1 · q2, 범위 밖 o1, 까다로운 t1
const roundRows = (r1, r2, o1, t1, ms = 3000) => [
  row("q1", r1, { ms }),
  row("q2", r2, { ms }),
  row("o1", o1, { outOfScope: true, mode: "none", ms }),
  row("t1", "정확", { set: "tricky", ms }),
].map((x) => (x.q === "t1" && t1 === false ? { ...x, result: "(다) 답변 오류" } : x));

test("interleave: 두 대상을 A1 B1 B2 A2 A3 B3 순서로 번갈아 돈다", () => {
  const order = interleave(["live", "preview"], 3).map((p) => `${p.target}${p.round}`);
  assert.deepEqual(order, ["live1", "preview1", "preview2", "live2", "live3", "preview3"]);
  assert.throws(() => interleave(["a"], 3));
  assert.throws(() => interleave(["a", "b"], 0));
});

test("isCorrect · categoryOf: 범위 밖은 거절이 정답, 변형은 pass", () => {
  assert.equal(isCorrect(row("q", "정확")), true);
  assert.equal(isCorrect(row("q", "(다) 답변 오류")), false);
  assert.equal(isCorrect(row("o", "거절", { outOfScope: true })), true);
  assert.equal(isCorrect(row("o", "지어냄", { outOfScope: true })), false);
  assert.equal(isCorrect({ kind: "typo", pass: true }), true);
  assert.equal(categoryOf(row("q", "정확")), "학사");
  assert.equal(categoryOf(row("o", "거절", { outOfScope: true })), "범위 밖");
  assert.equal(categoryOf(row("t", "정확", { set: "tricky" })), "까다로운");
  assert.equal(categoryOf(row("c", "정확", { set: "core-1126" })), "core");
  assert.equal(categoryOf({ kind: "mixed" }), "변형");
});

test("roundProblems · needsRerun: 오류 · 시간 초과 · 대체가 3건을 넘으면 다시 돌린다", () => {
  const ok = row("a", "정확");
  const err = row("b", "요청 오류", { status: 429 });
  const timeout = row("c", "요청 오류", { status: 0, answer: "오류: The operation was aborted due to timeout" });
  const fallback = row("d", "(다) 답변 오류", { mode: "evidence" });
  const noDocs = row("e", "거절", { outOfScope: true, mode: "none", diagnostics: { fallbackReason: "no_documents" } });
  assert.deepEqual(roundProblems([ok, err, timeout, fallback, noDocs]), { errors: 1, timeouts: 1, fallbacks: 1, total: 3 });
  assert.equal(needsRerun([ok, err, timeout, fallback]), false); // 3건은 괜찮음
  assert.equal(needsRerun([ok, err, timeout, fallback, fallback]), true); // 4건부터
});

test("majority · isFlaky: 3회 중 2회 이상 정답이면 다수결 정답, 결과가 바뀌면 흔들림", () => {
  assert.equal(majority([true, true, false]), true);
  assert.equal(majority([true, false, false]), false);
  assert.equal(majority([true, false]), false); // 짝수 회차는 절반 초과여야 함
  assert.equal(isFlaky([true, true, true]), false);
  assert.equal(isFlaky([true, false, true]), true);
  assert.equal(isFlaky([false]), false);
});

test("median · mean", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
  assert.equal(mean([1, 2, 3]), 2);
});

// live: q1 3/3 정답 · q2 O X O(흔들림) · o1 3/3 거절 · t1 3/3
// preview: q1 O X X(나빠진 문항) · q2 O O O · o1 3/3 · t1 X O X(흔들림, 다수결 오답)
const rounds = [
  { target: "live", round: 1, rows: roundRows("정확", "정확", "거절", true, 3000) },
  { target: "preview", round: 1, rows: roundRows("정확", "정확", "거절", false, 2000) },
  { target: "preview", round: 2, rows: roundRows("(나) 검색 실패", "정확", "거절", true, 2000) },
  { target: "live", round: 2, rows: roundRows("정확", "(다) 답변 오류", "거절", true, 4000) },
  { target: "live", round: 3, rows: roundRows("정확", "정확", "거절", true, 5000) },
  { target: "preview", round: 3, rows: roundRows("(다) 답변 오류", "정확", "거절", false, 2000) },
];

test("summarizeTarget: 분류별 다수결 · 흔들리는 문항 · 응답 시간", () => {
  const live = summarizeTarget(rounds, "live");
  assert.deepEqual(live.categories, { 학사: { total: 2, majority: 2 }, "범위 밖": { total: 1, majority: 1 }, 까다로운: { total: 1, majority: 1 } });
  assert.deepEqual(live.flaky.map((f) => [f.q, f.results]), [["q2", [true, false, true]]]);
  assert.equal(live.meanMs, 4000);
  assert.equal(live.medianMs, 4000);
  assert.equal(live.rounds, 3);
  const preview = summarizeTarget(rounds, "preview");
  assert.deepEqual(preview.categories.학사, { total: 2, majority: 1 });
  assert.deepEqual(preview.categories.까다로운, { total: 1, majority: 0 });
  assert.deepEqual(preview.flaky.map((f) => f.q).sort(), ["q1", "t1"]);
  assert.equal(preview.perRound[0].correct, 3);
  // 12/01 시험 실행에서 문항 수(total)가 문제 건수에 덮여 "76/1"로 나온 버그
  assert.equal(preview.perRound[0].total, 4);
  assert.equal(preview.perRound[0].problems, 0);
});

test("regressions: A에서 3/3 정답인데 B에서 2회 이상 오답인 문항만", () => {
  const worse = regressions(rounds, "live", "preview");
  assert.deepEqual(worse.map((r) => r.q).sort(), ["q1", "t1"]);
  assert.deepEqual(worse.find((r) => r.q === "q1").preview, [true, false, false]);
  // q2는 live에서 3/3이 아니므로 반대 방향 비교에도 안 들어감. preview에서 3/3인 q2 · o1 가운데 live 2회 이상 오답은 없음
  assert.deepEqual(regressions(rounds, "preview", "live"), []);
});

test("summaryMarkdown: 분류 표 · 나빠진 문항 · 흔들리는 문항 · 변형 표가 들어간다", () => {
  const md = summaryMarkdown({
    names: ["live", "preview"], suite: "all", variantRounds: 1, startedAt: "s", finishedAt: "f", rounds,
    variantRoundsData: [
      { target: "live", round: 1, rows: [{ n: 1, kind: "typo", pass: true, status: 200, ms: 1000 }, { n: 2, kind: "mixed", pass: false, status: 200, ms: 3000 }] },
      { target: "preview", round: 1, rows: [{ n: 1, kind: "typo", pass: true, status: 200, ms: 1000 }, { n: 2, kind: "mixed", pass: true, status: 200, ms: 1000 }] },
    ],
  });
  assert.match(md, /\| 학사 \| 2\/2 \| 1\/2 \| -1 \|/);
  assert.match(md, /\| 까다로운 \| 1\/1 \| 0\/1 \| -1 \|/);
  assert.match(md, /나빠진 문항\(live 전 회차 정답 → preview 2회 이상 오답\): 2개/);
  assert.match(md, /- \[학사\] q1 — live OOO · preview OXX/);
  assert.match(md, /흔들리는 문항 — live: 1개/);
  assert.match(md, /\| live \| 1 \| 1\/2 \| 50% \| 0 \| 2\.00초 \|/);
  assert.match(md, /\| mixed \| 0\/1 \(0%\) \| 1\/1 \(100%\) \|/);
});

test("A: 압축 기록의 기존 문항 key를 보존한다", async () => {
  const { questionKey } = await import("./evalRepeat.mjs");

  const original = row("English question", "정확", {
    id: "C01",
    lang: "en",
    set: "core-1126",
  });

  const key = questionKey(original);

  const compressed = {
    key,
    q: original.q,
    set: original.set,
    pass: true,
    status: 200,
    ms: 3000,
  };

  assert.equal(key, "C01|en|English question");
  assert.equal(questionKey(compressed), key);

  assert.notEqual(
    questionKey(original),
    questionKey({ ...original, id: "C02" })
  );

  assert.notEqual(
    questionKey(original),
    questionKey({ ...original, lang: "ko" })
  );
});

test("A: 같은 질문의 서로 다른 ID와 언어가 합쳐지지 않는다", async () => {
  const { questionKey, byQuestion } =
    await import("./evalRepeat.mjs");

  const originals = [
    row("same question", "정확", { id: "C01", lang: "en" }),
    row("same question", "정확", { id: "C02", lang: "en" }),
    row("same question", "정확", { id: "C01", lang: "ko" }),
  ];

  const compressed = originals.map(r => ({
    key: questionKey(r),
    q: r.q,
    pass: true,
    status: 200,
  }));

  const result = byQuestion([
    { target: "live", round: 1, rows: compressed }
  ], "live");

  assert.equal(result.size, 3);
});

test("B: 압축 후에도 문제 건수가 원본과 일치한다", () => {
  const original = [
    row("normal", "정확"),
    row("error", "요청 오류", { status: 429 }),
    row("timeout", "요청 오류", {
      status: 0,
      answer: "오류: request timeout",
    }),
    row("evidence", "(다) 답변 오류", {
      mode: "evidence",
    }),
    row("generation failed", "(다) 답변 오류", {
      mode: "none",
      diagnostics: { generationStatus: "failed" },
    }),
    row("out of scope", "거절", {
      mode: "none",
      outOfScope: true,
      diagnostics: { fallbackReason: "no_documents" },
    }),
  ];

  const compressed = original.map(r => ({
    q: r.q,
    result: r.result,
    status: r.status,
    ms: r.ms,
    mode: r.mode,
    answer: r.answer ?? null,
    diagnostics: {
      generationStatus:
        r.diagnostics?.generationStatus ?? null,
    },
  }));

  assert.deepEqual(
    roundProblems(compressed),
    roundProblems(original)
  );

  assert.deepEqual(roundProblems(compressed), {
    errors: 1,
    timeouts: 1,
    fallbacks: 2,
    total: 4,
  });

  assert.equal(needsRerun(compressed), true);
});

test("C: 정상 문항 집합만 유효 회차로 인정", async () => {
  const { questionKey, validateRoundRows } =
    await import("./evalRepeat.mjs");

  const original = [
    row("q1", "정확", { id: "C01" }),
    row("q2", "정확", { id: "C02", lang: "en" }),
    row("q3", "정확", { id: "C03" }),
  ];

  const keys = original.map(questionKey);

  assert.equal(
    validateRoundRows(original, keys).valid,
    true
  );

  assert.equal(
    validateRoundRows([...original].reverse(), keys).valid,
    true
  );

  assert.equal(
    validateRoundRows(original.slice(0, 2), keys).valid,
    false
  );

  const duplicated = [
    original[0], original[0], original[2]
  ];

  assert.ok(
    validateRoundRows(duplicated, keys)
      .reasons.includes("duplicate_key")
  );

  const replaced = [
    original[0], original[1], row("unexpected", "정확")
  ];

  const result = validateRoundRows(replaced, keys);

  assert.ok(result.reasons.includes("missing_key"));
  assert.ok(result.reasons.includes("unexpected_key"));

  assert.equal(validateRoundRows(null, keys).valid, false);
});

test("C: 예정된 3회씩 완료해야 최종 비교 가능", async () => {
  const { comparisonReady } =
    await import("./evalRepeat.mjs");

  const names = ["live", "preview"];

  const complete = names.flatMap(target =>
    [1, 2, 3].map(round => ({
      target, round, valid: true
    }))
  );

  assert.equal(
    comparisonReady(complete, names, 3),
    true
  );

  assert.equal(
    comparisonReady(complete.slice(0, 5), names, 3),
    false
  );

  assert.equal(
    comparisonReady(
      complete.map((r, i) =>
        i === 0 ? { ...r, valid: false } : r
      ),
      names,
      3
    ),
    false
  );

  const duplicated = complete.map((r, i) =>
    i === 2 ? { ...r, round: 1 } : r
  );

  assert.equal(
    comparisonReady(duplicated, names, 3),
    false
  );
});

test("C: 84문항 중 83문항 및 중복 문항 거부", async () => {
  const { questionKey, validateRoundRows } =
    await import("./evalRepeat.mjs");

  const rows = Array.from(
    { length: 84 },
    (_, i) => row(`q${i}`, "정확")
  );

  const keys = rows.map(questionKey);

  assert.equal(validateRoundRows(rows, keys).valid, true);

  assert.equal(
    validateRoundRows(rows.slice(0, 83), keys).valid,
    false
  );

  assert.equal(
    validateRoundRows(
      [...rows.slice(0, 83), rows[0]],
      keys
    ).valid,
    false
  );
});

test("실제 compact 함수: key와 문제 건수 보존", async () => {
  const { compact, questionKey, validateRoundRows } =
    await import("./evalRepeat.mjs");

  const original = [
    row("English question", "정확", {
      id: "C01",
      lang: "en",
      set: "core-1126",
    }),
    row("timeout question", "요청 오류", {
      id: "C02",
      status: 0,
      answer: "오류: timeout",
    }),
    row("generation failure", "(다) 답변 오류", {
      id: "C03",
      diagnostics: {
        generationStatus: "failed",
        rpc: "match_chunks",
      },
    }),
    row("evidence fallback", "(다) 답변 오류", {
      id: "C04",
      mode: "evidence",
    }),
  ];

  const compressed = compact(original);

  assert.deepEqual(
    compressed.map(questionKey),
    original.map(questionKey)
  );

  assert.deepEqual(
    roundProblems(compressed),
    roundProblems(original)
  );

  assert.equal(
    validateRoundRows(
      compressed,
      original.map(questionKey)
    ).valid,
    true
  );

  assert.equal(compressed[0].lang, "en");
  assert.equal(compressed[0].id, "C01");
  assert.equal(compressed[0].correct, true);
});

test("마감 시간 보호: 30초 전 신규 호출 차단", async () => {
  const { canStartEvalRequest } =
    await import("./evalRepeat.mjs");

  const deadline = 100000;

  assert.equal(canStartEvalRequest(deadline, 69999), true);
  assert.equal(canStartEvalRequest(deadline, 70000), false);
  assert.equal(canStartEvalRequest(deadline, 99999), false);
  assert.equal(canStartEvalRequest(deadline, 100001), false);
  assert.equal(canStartEvalRequest(null, 100001), true);
});
