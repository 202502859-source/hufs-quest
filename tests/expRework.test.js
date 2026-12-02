// 12/2 경험치 개편의 스탬프 랠리 규칙(shared/stampRally.js 보기 id · 섞기 · 잠금, 12/2 23시부터 반납 없음)과 화면 연결 확인. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STAMP_RALLY_IDS,
  STAMP_RALLY_QUESTIONS,
  boothOptionId,
  boothOptionOrder,
  boothOptions,
  boothQuestionsFor,
  emptyRallyState,
  gradeBoothChoices,
  rallyBoothAnswer,
  rallyHeld,
  rallyLocked,
  rallySignView,
  rallyTries,
} from "../shared/stampRally.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("보기 id: 문제 은행 순서의 번호(o0 · o1 · o2), 틀리기 전에는 은행 순서 그대로", () => {
  for (const id of STAMP_RALLY_IDS) {
    for (const question of STAMP_RALLY_QUESTIONS[id]) {
      const options = boothOptions(question, 0);
      assert.deepEqual(options.map((o) => o.id), ["o0", "o1", "o2"]);
      assert.deepEqual(options.map((o) => o.text), question.options.map((o) => o.text));
    }
  }
});

test("보기 섞기: 틀릴 때마다 앞과 다른 순서, 은행 순서와도 다르고, 보기는 늘 같은 3개(같은 횟수면 같은 순서)", () => {
  let previous = boothOptionOrder(3, 0);
  assert.deepEqual(previous, [0, 1, 2]);
  for (let tries = 1; tries <= 30; tries++) {
    const order = boothOptionOrder(3, tries);
    assert.deepEqual([...order].sort(), [0, 1, 2], `${tries}번: 보기 3개가 모두 있음`);
    assert.notDeepEqual(order, [0, 1, 2], `${tries}번: 은행 순서와 다름`);
    assert.notDeepEqual(order, previous, `${tries}번: 바로 앞 순서와 다름`);
    assert.deepEqual(boothOptionOrder(3, tries), order, "같은 횟수면 같은 순서(화면을 다시 그려도 그대로)");
    previous = order;
  }
  for (const count of [2, 4, 5]) {
    for (let tries = 1; tries <= 8; tries++) {
      const order = boothOptionOrder(count, tries);
      assert.deepEqual([...order].sort(), Array.from({ length: count }, (_, i) => i));
      assert.notDeepEqual(order, Array.from({ length: count }, (_, i) => i));
    }
  }
  assert.deepEqual(boothOptionOrder(3, -2), [0, 1, 2]);
  assert.deepEqual(boothOptions(null, 1), []);
});

test("채점은 번호가 아니라 보기 id: 순서를 섞어도 같은 id가 정답, 두 문제를 한 번에 채점(하나라도 틀리면 오답)", () => {
  const day = "2026-12-02";
  for (const id of STAMP_RALLY_IDS) {
    const questions = boothQuestionsFor(id, day);
    assert.equal(questions.length, 2, id);
    const rightIds = questions.map((q) => boothOptionId(q.answer));
    for (let tries = 0; tries <= 6; tries++) {
      // 화면에 보이는 순서(섞인 순서)에서 정답 글자의 보기를 골라 보내면 정답
      const picked = questions.map((question) => boothOptions(question, tries).find((o) => o.text === question.options[question.answer].text).id);
      assert.deepEqual(picked, rightIds, `${id} ${tries}번`);
      assert.deepEqual(gradeBoothChoices(id, day, picked), { correct: true, results: [true, true] });
    }
    const miss = (i) => rightIds.map((choice, n) => (n === i ? boothOptionId((questions[n].answer + 1) % 3) : choice));
    assert.deepEqual(gradeBoothChoices(id, day, miss(0)), { correct: false, results: [false, true] });
    assert.deepEqual(gradeBoothChoices(id, day, miss(1)), { correct: false, results: [true, false] });
    // 형식이 틀린 답은 채점하지 않음(null): 보기 1개 · 3개, 없는 id, 번호, 배열이 아닌 값
    for (const bad of [[rightIds[0]], [...rightIds, "o0"], ["o0", "o3"], ["", "o0"], [0, 1], "o0", 0, null, undefined]) assert.equal(gradeBoothChoices(id, day, bad), null, JSON.stringify(bad));
  }
  assert.equal(gradeBoothChoices("cyber", day, ["o0", "o0"]), null);
});

test("오답 규칙(12/2 23시 PM 결정: 반납 없음): 그 부스만 잠기고 받은 스탬프는 그대로, returned는 늘 null", () => {
  const s = emptyRallyState();
  assert.deepEqual(rallyBoothAnswer(s, "library", false), { result: "wrong", pay: false, returned: null });
  assert.deepEqual([rallyLocked(s), rallyTries(s)], [["library"], { library: 1 }]);
  assert.deepEqual(rallyBoothAnswer(s, "library", true), { result: "locked", pay: false, returned: null });
  assert.equal(rallySignView(s, "library"), "unlocked");
  assert.equal(rallySignView(s, "library"), "ok");

  for (const id of ["library", "main", "union"]) assert.deepEqual(rallyBoothAnswer(s, id, true), { result: "ok", pay: true, returned: null });
  assert.deepEqual(rallyHeld(s), ["library", "union", "main"], "표시 순서");
  assert.deepEqual(rallyBoothAnswer(s, "main", false), { result: "already", pay: false, returned: null }, "들고 있는 부스는 채점하지 않음");

  // 마지막 부스에서 몇 번을 틀려도 받은 3개는 그대로
  assert.deepEqual(rallyBoothAnswer(s, "humanities", false), { result: "wrong", pay: false, returned: null });
  assert.deepEqual(rallyBoothAnswer(s, "humanities", false), { result: "locked", pay: false, returned: null });
  rallySignView(s, "humanities");
  assert.deepEqual(rallyBoothAnswer(s, "humanities", false), { result: "wrong", pay: false, returned: null });
  assert.deepEqual([rallyHeld(s), rallyLocked(s), rallyTries(s)], [["library", "union", "main"], ["humanities"], { library: 1, humanities: 2 }]);
  rallySignView(s, "humanities");
  assert.deepEqual(rallyBoothAnswer(s, "humanities", true), { result: "ok", pay: true, returned: null }, "틀렸던 부스도 처음 받는 스탬프라 경험치 있음");
  assert.deepEqual(rallyHeld(s), ["library", "union", "main", "humanities"]);
});

test("경험치는 부스당 한 번(pay): 이미 받은 적 있는 부스는 다시 받아도 pay false(옛 규칙으로 반납된 줄이 남아 있는 날 대비)", () => {
  const s = emptyRallyState();
  assert.equal(rallyBoothAnswer(s, "library", true).pay, true);
  // 옛 규칙(12/2 낮)으로 반납된 상태를 흉내: held만 내려가고 paid는 남음
  s.booths.library.held = false;
  assert.deepEqual(rallyBoothAnswer(s, "library", true), { result: "ok", pay: false, returned: null });
});

test("화면 연결: 포인트 줄 삭제, 부스 경고 한 줄(반납 연출은 없앰), 연속 정답 연출, 팻말 열어 봄 기록", () => {
  const hud = read("../src/scenes/HudScene.js");
  assert.ok(!hud.includes("points } = session") && !hud.includes("★ ${points}"), "상태창에 포인트 줄이 없음");
  assert.ok(!hud.includes("DAILY_QUIZ_BONUS_EXP") && !hud.includes("quizBonusDone"));
  const booth = read("../src/scenes/BoothScene.js");
  assert.ok(booth.includes('t("boothWarn")'), "부스 창에 미리 경고 한 줄");
  // 12/2 23시: 반납이 없어져 도장 떨어지는 연출 · 반납 문구를 쓰지 않음
  assert.ok(!booth.includes("addStampDrop") && !booth.includes("boothReturned"), "반납 연출 · 문구가 남아 있음");
  assert.ok(!read("../src/ui/stampMark.js").includes("addStampDrop"), "안 쓰는 도장 떨어짐 함수가 남아 있음");
  assert.ok(!/boothReturned|반납/.test(read("../src/state.js")), "화면 문구에 '반납'이 남아 있음");
  assert.ok(booth.includes("todayBoothOptions(") && booth.includes("this.choose(option.id)"), "보기 id로 답을 보냄");
  assert.ok(booth.includes("todayBoothQuestions(") && booth.includes("this.showQuestion(this.step + 1)"), "두 문제를 차례로(1/2 → 2/2)");
  assert.ok(booth.includes("submitBoothAnswer(this.buildingId, this.picked.slice(0, this.questions.length))"), "두 문제를 다 고른 뒤 한 번에 채점");
  assert.ok(booth.includes('t("boothStep"') && booth.includes("this.resultLine(result.results)"), "창 머리의 (1/2), 결과 화면의 문제별 정답 · 오답");
  const quiz = read("../src/scenes/QuizScene.js");
  assert.ok(quiz.includes("addStreakBurst("), "연속 보너스를 받으면 가운데 연출");
  const burst = read("../src/ui/streakBurst.js");
  assert.ok(!burst.includes("setInteractive"), "연출은 누를 수 있는 것이 없어 조작을 막지 않음");
  assert.match(burst, /STREAK_BURST_MS = 2000/, "2초 뒤 사라짐");
  assert.ok(read("../src/scenes/CampusScene.js").includes("noteSignViewed(placeId)"), "팻말을 열면 기록");
});

test("숫자는 shared/progressRules.js 상수로만: 서버 함수 · SQL에 보상 숫자를 직접 적지 않음", () => {
  const sql = read("../supabase/013_exp_rework.sql")
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  for (const name of ["record_quiz_answer_v2", "daily_check_in_v2", "answer_rally_booth", "record_sign_view"]) {
    assert.ok(sql.includes(`CREATE OR REPLACE FUNCTION public.${name}(`), name);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon, authenticated;`), `${name}: 브라우저 권한 회수`);
  }
  for (const table of ["daily_state", "rally_booth_state"]) assert.ok(sql.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`), `${table}: RLS`);
  assert.ok(!/DROP (TABLE|FUNCTION)|ALTER TABLE public\.(profiles|reward_log|quiz_log|quest_log)/.test(sql), "기존 표 · 함수를 지우거나 바꾸지 않음");
  assert.ok(!/CREATE OR REPLACE FUNCTION public\.(record_quiz_answer|daily_check_in|complete_quest)\(/.test(sql), "기존 함수는 그대로");
  for (const file of ["../api/quiz-answer.js", "../api/check-in.js", "../api/quest-complete.js"]) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.ok(!/p_\w+:\s*\d/.test(code), `${file}: DB 함수 인자에 숫자를 직접 넣지 않음`);
  }
});
