// 스탬프 랠리 문제 은행(shared/stampRally.js): 문제 · 정답 · 오답 보기가 모두 buildingInfo.js 시설 안내의 공식 출처 내용인지 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDING_INFO, SOURCES, allOffices, officeSourceKeys } from "../src/data/buildingInfo.js";
import { floorLabel, floorsOf } from "../src/ui/officeView.js";
import {
  BOOTH_CYCLE_START,
  BOOTH_FIXED_START,
  BOOTH_FIXED_WEEK,
  BOOTH_QUESTION_COUNT,
  STAMP_RALLY_IDS,
  STAMP_RALLY_QUESTIONS,
  STAMP_RALLY_STOPS,
  boothCycleDays,
  boothOptionId,
  boothPlaceName,
  boothQuestionsFor,
  canPairBoothQuestions,
  gradeBoothChoices,
  isRallyStop,
  nextRallyStop,
  rallyComplete,
} from "../shared/stampRally.js";

const isExternal = (office) => officeSourceKeys(office).some((key) => SOURCES[key]?.kind === "external");
// 근거로 쓸 수 있는 항목: 학교 · 부서 공식 페이지와 개발팀 현장 확인(12/2 PM 결정으로 허용). 외부 참고 출처 항목만 뺌
const officialOffices = (buildingId) => allOffices(BUILDING_INFO[buildingId].offices).filter((office) => !isExternal(office));
// 시설 안내 화면에 보이는 짧은 글자(이름 · 호실)
const shownTexts = (offices) => new Set(offices.flatMap((office) => [office.name.ko, office.room].filter(Boolean)));
// 시설 안내 화면의 층 표시("9층" · "9F"). 층 문제(kind: "floor")의 보기는 이 값만 씁니다.
const floorTexts = (offices, lang = "ko") => new Set(offices.flatMap((office) => floorsOf(office).map((f) => floorLabel(f, lang))));
const isFloorQuestion = (q) => q.kind === "floor";
// 하는 일 문제(kind: "does", 12/2): 문제에 시설 이름을 적고 보기는 시설 안내의 "하는 일" 글자
const isDoesQuestion = (q) => q.kind === "does";
const doesTexts = (offices) => new Set(offices.map((office) => office.does.ko));
const allQuestions = STAMP_RALLY_IDS.flatMap((id) => STAMP_RALLY_QUESTIONS[id].map((q) => ({ buildingId: id, q })));
// 사실 문제(kind: "fact", 12/2 개발팀 결정): 정답은 시설 안내 근거 줄에 적힌 값이고 오답은 그 줄에 없는 값입니다(보기의 from은 null).
// 시설 이름 · 층 · 하는 일 글자 규칙을 보는 테스트는 이 문제들을 빼고 돌고(ruleQuestions), 맨 아래 테스트들이 사실 문제를 따로 확인합니다.
const isFactQuestion = (q) => q.kind === "fact";
const FACT_IDS = ["library-13", "library-14", "library-15", "union-18", "humanities-10", "humanities-11", "humanities-12", "humanities-14"];
const ruleQuestions = allQuestions.filter(({ q }) => !isFactQuestion(q));
const isHard = (q) => q.level === "hard";
// 보기 글자(시설 이름 · 호실)가 가리키는 그 건물의 공식 출처 항목들(101호처럼 한 호실에 두 곳이면 둘 다)
const officesShown = (buildingId, text) => officialOffices(buildingId).filter((x) => x.name.ko === text || x.room === text);
// 문제 속 따옴표 글귀가 그 항목의 "하는 일" 또는 "주요 기능" 한 줄에 들어 있는지
const saysPhrase = (office, phrase) => office.does.ko.includes(phrase) || (office.details?.ko ?? []).some((line) => line.includes(phrase));
// 건물당 문제 수와 난이도 구성(12/2 개발팀 결정: 하루 2문제라 도서관 15 · 국제학사 18 · 본관 14 · 인문과학관 14, 모두 61문제).
// 어려움은 부스마다 1~2개(도서관만 6개).
const EXPECTED = {
  library: { easy: 4, medium: 5, hard: 6 },
  union: { easy: 9, medium: 7, hard: 2 },
  main: { easy: 5, medium: 7, hard: 2 },
  humanities: { easy: 6, medium: 6, hard: 2 },
};
const MIN_COUNT = { union: 14, main: 12, humanities: 8 };
// 12/2 이전의 34문제 id는 없애거나 다시 쓰면 안 됩니다(이미 푼 기록과 연결). 내용을 바꿀 때는 새 id.
const BEFORE_1202 = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `library-${n}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `union-${n}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `main-${n}`),
  ...[1, 2, 3, 4, 5, 6].map((n) => `humanities-${n}`),
];
// 12/3(베타) ~ 12/9(발표일)은 고정표(12/2 개발팀 결정: 학생 대부분에게 쓸모 있는 문제), 12/10부터는 날짜 · 부스로 정해지는 섞기
const WEEK = ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"];
// 고정표(PR 본문 · docs/booth-facilities-check.md 2-4장 표와 같은 값). 앞이 1/2, 뒤가 2/2
const pairs = (id, list) => list.map(([a, b]) => [`${id}-${a}`, `${id}-${b}`]);
const SCHEDULE = {
  library: pairs("library", [[3, 12], [13, 7], [2, 15], [14, 11], [6, 1], [5, 8], [4, 10]]),
  union: pairs("union", [[9, 14], [1, 3], [2, 11], [6, 8], [10, 12], [4, 7], [5, 18]]),
  main: pairs("main", [[5, 11], [9, 12], [4, 3], [2, 13], [6, 8], [14, 7], [1, 10]]),
  humanities: pairs("humanities", [[7, 12], [1, 2], [9, 14], [4, 11], [8, 5], [6, 3], [13, 10]]),
};
// 이 주에 나오지 않는 문제(12/10 이후): 한 학과 · 기숙사생만 쓰는 내용 등
const NOT_THIS_WEEK = ["library-9", "union-13", "union-15", "union-16", "union-17"];
// 12/10(고정표 다음 날, 섞기 첫날)의 두 문제 — 섞기 규칙이나 문제 은행을 바꾸면 달라짐
const DAY_1210 = { library: ["library-10", "library-14"], union: ["union-11", "union-7"], main: ["main-9", "main-5"], humanities: ["humanities-12", "humanities-7"] };
const dateAfter = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const answerKo = (q) => q.options[q.answer].text.ko;
// 운영시간 예외(12/1 결정): 이 둘만 자유열람실의 '24시간 개방' 여부를 묻습니다(조건을 문제에 적음, 시각 숫자는 금지).
const HOURS_EXCEPTION = ["library-11", "library-12"];
// 과방 · 학과 사무실 · 동아리방 항목인지(이 항목들의 위치는 층 문제로만 묻습니다)
const isRoomOfDept = (office) => office.does.ko === "학과(부) 사무실" || /과방/.test(office.name.ko) || (office.details?.ko ?? []).some((line) => line.startsWith("분과:"));

test("대상은 4곳(도서관 → 학생회관 → 본관 → 인문과학관), 모두 buildingInfo에 있고 사이버관 · 정문 · 외국어연수평가원은 아님", () => {
  assert.deepEqual(STAMP_RALLY_IDS, ["library", "union", "main", "humanities"]);
  assert.deepEqual(STAMP_RALLY_STOPS.map((s) => s.label.ko), ["도서관", "학생회관", "본관", "인문"]);
  for (const id of STAMP_RALLY_IDS) assert.ok(BUILDING_INFO[id]?.offices.length, id);
  for (const id of ["cyber", "gatehouse", "gate", "flc"]) {
    assert.equal(isRallyStop(id), false, id);
    assert.equal(STAMP_RALLY_QUESTIONS[id], undefined, id);
  }
});

test("문제 수: 도서관 15 · 국제학사 18(14 이상) · 본관 14(12 이상) · 인문과학관 14(8 이상) · 모두 61문제, 보기 3개, 문제 id 중복 없음, 한국어 · 영어 모두 있음", () => {
  for (const id of STAMP_RALLY_IDS) {
    const list = STAMP_RALLY_QUESTIONS[id];
    const want = EXPECTED[id];
    assert.equal(list.length, want.easy + want.medium + want.hard, `${id}: ${list.length}개`);
    if (MIN_COUNT[id]) assert.ok(list.length >= MIN_COUNT[id], `${id}: ${MIN_COUNT[id]}개 이상이어야 함`);
    for (const q of list) {
      assert.match(q.id, new RegExp(`^${id}-\\d+$`), q.id);
      assert.equal(q.options.length, 3, q.id);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 3, q.id);
      assert.equal(new Set(q.options.map((o) => o.text.ko)).size, 3, `${q.id}: 보기 중복`);
      assert.equal(new Set(q.options.map((o) => o.text.en)).size, 3, `${q.id}: 영어 보기 중복`);
      for (const text of [q.question.ko, q.question.en, ...q.options.flatMap((o) => [o.text.ko, o.text.en])]) assert.ok(typeof text === "string" && text.trim(), `${q.id}: 빈 글자`);
    }
  }
  assert.equal(allQuestions.length, 61);
  assert.deepEqual(STAMP_RALLY_IDS.map((id) => STAMP_RALLY_QUESTIONS[id].length), [15, 18, 14, 14]);
  const ids = allQuestions.map(({ q }) => q.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("난이도 구성: 대부분 쉬움 · 보통, 어려움은 부스마다 1~2개(도서관만 6개)", () => {
  for (const id of STAMP_RALLY_IDS) {
    const count = { easy: 0, medium: 0, hard: 0 };
    for (const q of STAMP_RALLY_QUESTIONS[id]) {
      assert.ok(["easy", "medium", "hard"].includes(q.level), `${q.id}: level '${q.level}'`);
      count[q.level] += 1;
    }
    assert.deepEqual(count, EXPECTED[id], id);
    if (id !== "library") assert.ok(count.hard >= 1 && count.hard <= 2, `${id}: 어려움 ${count.hard}개`);
    if (id !== "library") assert.ok(count.easy + count.medium >= count.hard * 3, `${id}: 대부분 쉬움 · 보통이어야 함`);
  }
});

test("id 유지: 12/2 이전 34문제의 id가 모두 남아 있고, 부스마다 번호가 1부터 빠짐없이 이어짐(새 문제는 새 번호)", () => {
  const ids = new Set(allQuestions.map(({ q }) => q.id));
  for (const id of BEFORE_1202) assert.ok(ids.has(id), `${id}: 없어짐`);
  for (const id of STAMP_RALLY_IDS) {
    const numbers = STAMP_RALLY_QUESTIONS[id].map((q) => Number(q.id.split("-")[1])).sort((a, b) => a - b);
    assert.deepEqual(numbers, numbers.map((_, i) => i + 1), `${id}: id 번호`);
  }
  // 12/1 오후: library-7은 원본 안내 이미지로 다시 확인해 같은 id로 되살림. 근거 줄의 출처에 그 확인(team1201)이 있어야 함
  const revived = STAMP_RALLY_QUESTIONS.library.find((q) => q.id === "library-7");
  assert.ok(revived, "library-7 없음");
  assert.ok(revived.basis.src.includes("team1201") && revived.basis.src.includes("libHoursFall2026"), "library-7: 근거 출처(안내 이미지 + 12/1 개발팀 확인)");
});

test("문제 유형(12/2 PM 결정): 시설 이름 문제는 근거에 하는 일 · 주요 기능, 층 문제는 floor, 하는 일 문제는 does. 호실 번호는 어디에도 묻지 않음", () => {
  for (const { buildingId, q } of ruleQuestions) {
    assert.ok([undefined, "floor", "does"].includes(q.kind), `${q.id}: kind '${q.kind}'`);
    const fields = q.basis.field.split(" · ");
    const office = officialOffices(buildingId).find((x) => x.name.ko === q.basis.office);
    assert.ok(office, `${q.id}: 근거 항목 "${q.basis.office}"`);
    const answer = q.options[q.answer].text.ko;
    // 호실 번호는 묻지 않음: 문제 · 보기 어디에도 "○○○호"가 없고, "몇 호"도 없음
    const texts = [q.question.ko, q.question.en, ...q.options.flatMap((o) => [o.text.ko, o.text.en])];
    for (const text of texts) assert.doesNotMatch(text, /\d+(-\d+)?호|Room B?\d{3}|몇 호/, `${q.id}: 호실 "${text}"`);
    // 과방 · 학과 사무실 · 동아리방은 층 문제로만(건물 · 층까지만)
    if (isRoomOfDept(office)) assert.equal(q.kind, "floor", `${q.id}: 과방 · 학과 사무실 · 동아리방은 층 문제로만`);
    if (isFloorQuestion(q)) {
      assert.deepEqual(fields, ["floor"], `${q.id}: 층 문제의 basis.field`);
      assert.match(answer, /^(지하 )?\d+층$/, `${q.id}: 층 문제의 정답은 층`);
      continue;
    }
    if (isDoesQuestion(q)) {
      assert.deepEqual(fields, ["does"], `${q.id}: 하는 일 문제의 basis.field`);
      assert.ok(q.question.ko.includes(office.name.ko), `${q.id}: 문제에 근거 항목 이름이 없음`);
      assert.equal(answer, office.does.ko, `${q.id}: 정답은 근거 항목의 하는 일 글자 그대로`);
      continue;
    }
    // 시설 이름 문제(11/30 PM 결정 그대로): 근거에 하는 일(does) 또는 주요 기능(details)
    // 운영시간 예외 두 문제(library-11 · 12)만 근거 칸에 hours를 쓸 수 있고, hours만으로도 통과합니다. 그 밖의 문제에 hours가 있으면 실패
    const hoursOk = HOURS_EXCEPTION.includes(q.id);
    assert.ok(fields.includes("does") || fields.includes("details") || (hoursOk && fields.includes("hours")), `${q.id}: basis.field '${q.basis.field}'에 does · details가 없음`);
    for (const field of fields) assert.ok(["name", "floor", "does", "details", ...(hoursOk ? ["hours"] : [])].includes(field), `${q.id}: basis.field 칸 '${field}'`);
    if (hoursOk) assert.ok(fields.includes("hours"), `${q.id}: 운영시간 예외 문제는 근거 칸에 hours`);
    assert.equal(answer, q.basis.office, `${q.id}: 정답 "${answer}"는 근거 시설의 이름이어야 함`);
    assert.doesNotMatch(q.question.ko, /(몇|어느) 층/, `${q.id}: 층은 층 문제(kind: "floor")로만 물음`);
    // 근거 칸에 적은 대로 따옴표 글귀가 실제로 그 칸에 있어야 함
    const quoted = [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const phrase of quoted) {
      const inDoes = office.does.ko.includes(phrase);
      const inDetails = (office.details?.ko ?? []).some((line) => line.includes(phrase));
      assert.ok((inDoes && fields.includes("does")) || (inDetails && fields.includes("details")), `${q.id}: '${phrase}'가 basis.field(${q.basis.field})에 적은 칸에 없음`);
    }
  }
});

test("12/2 PM 결정으로 허용한 것이 실제로 쓰임: 층 문제, 하는 일 문제, 과방 · 학과 사무실 · 동아리방 층 문제, 개발팀 현장 확인 출처", () => {
  const office = (buildingId, q) => officialOffices(buildingId).find((x) => x.name.ko === q.basis.office);
  assert.ok(allQuestions.filter(({ q }) => isFloorQuestion(q)).length >= 8, "층 문제");
  assert.ok(allQuestions.some(({ q }) => isDoesQuestion(q)), "하는 일 문제");
  for (const [label, test] of [["과방", (o) => /과방/.test(o.name.ko)], ["학과 사무실", (o) => o.does.ko === "학과(부) 사무실"], ["동아리방", (o) => (o.details?.ko ?? []).some((l) => l.startsWith("분과:"))]]) {
    assert.ok(ruleQuestions.some(({ buildingId, q }) => test(office(buildingId, q))), `${label} 문제 없음`);
  }
  for (const key of ["team1202", "team1202main"]) {
    assert.equal(SOURCES[key].url, null, key);
    assert.ok(allQuestions.some(({ q }) => q.basis.src.includes(key)), `${key}를 근거로 쓴 문제 없음`);
    assert.ok(allQuestions.some(({ q }) => q.basis.src.length === 1 && q.basis.src[0] === key), `${key}만 근거인 문제 없음`);
  }
  // 인문과학관은 층 보기를 3개 채울 수 없어(1 · 2층) 층 문제를 만들지 않았음. 12/4 전수조사로 강의실 2~5층이 생겨 층이 5개가 됐지만 문제는 그대로(층 문제 없음)
  assert.equal(floorTexts(officialOffices("humanities")).size, 5);
  assert.ok(!STAMP_RALLY_QUESTIONS.humanities.some(isFloorQuestion));
});

test("같은 시설을 다시 물을 때는 다른 내용으로(같은 유형이면 따옴표 글귀가 달라야 함)", () => {
  for (const id of STAMP_RALLY_IDS) {
    if (id === "library") continue; // 도서관 자유열람실 문제는 아래 12/1 테스트가 따로 확인
    const seen = new Map();
    for (const q of STAMP_RALLY_QUESTIONS[id]) {
      const key = `${q.basis.office}|${q.kind ?? "name"}`;
      const phrase = isFactQuestion(q) ? q.basis.quote : isFloorQuestion(q) || isDoesQuestion(q) ? "" : [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]).join("|");
      assert.ok(!(seen.get(key) ?? []).includes(phrase), `${q.id}: "${q.basis.office}"를 같은 내용으로 다시 물음`);
      seen.set(key, [...(seen.get(key) ?? []), phrase]);
    }
  }
});

test("정답은 그 건물 시설 안내(공식 출처 항목)에 글자 그대로 있고, 근거 항목 · 출처 키가 실제 데이터와 맞음", () => {
  for (const { buildingId, q } of ruleQuestions) {
    const offices = officialOffices(buildingId);
    const answer = q.options[q.answer];
    assert.equal(answer.from, buildingId, `${q.id}: 정답은 그 건물 것이어야 함`);
    const office = offices.find((x) => x.name.ko === q.basis.office);
    assert.ok(office, `${q.id}: 근거 항목 "${q.basis.office}"가 공식 출처 항목에 없음`);
    if (isFloorQuestion(q)) {
      // 층 문제: 근거 항목이 그 건물에서 한 층에만 나오고(같은 이름이 다른 층에 또 있으면 안 됨), 정답은 그 floor 그대로
      const sameName = offices.filter((x) => x.name.ko === office.name.ko);
      const floors = new Set(sameName.flatMap((x) => floorsOf(x).map((f) => floorLabel(f, "ko"))));
      assert.equal(floors.size, 1, `${q.id}: "${office.name.ko}"가 여러 층(${[...floors].join(", ")})에 나옴`);
      assert.equal(answer.text.ko, [...floors][0], `${q.id}: 정답이 근거 항목의 층이 아님`);
      assert.ok(q.question.ko.includes(office.name.ko), `${q.id}: 문제에 근거 항목 이름이 없음`);
      assert.equal(q.basis.field, "floor");
    } else if (isDoesQuestion(q)) {
      assert.equal(answer.text.ko, office.does.ko, `${q.id}: 정답이 근거 항목의 하는 일이 아님`);
    } else {
      assert.ok(shownTexts(offices).has(answer.text.ko), `${q.id}: 정답 "${answer.text.ko}"가 ${buildingId} 시설 안내에 없음`);
      assert.ok([office.name.ko, office.room].includes(answer.text.ko), `${q.id}: 정답이 근거 항목의 이름 · 호실이 아님`);
    }
    assert.deepEqual([...q.basis.src].sort(), [...officeSourceKeys(office)].sort(), `${q.id}: 출처 키`);
    for (const key of q.basis.src) assert.notEqual(SOURCES[key].kind, "external", `${q.id}: 외부 참고 출처 ${key}`);

    // 문제 속 따옴표 글귀는 근거 항목의 "하는 일" 또는 "주요 기능" 한 줄에 그대로, "N층"은 근거 항목의 층과 같아야 함
    const quoted = [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const phrase of quoted) assert.ok(saysPhrase(office, phrase), `${q.id}: '${phrase}'가 "${office.does.ko}" · 주요 기능에 없음`);
    const floor = /(\d+)층/.exec(q.question.ko);
    if (floor) assert.ok(floorsOf(office).some((f) => floorLabel(f, "ko") === floor[0]), `${q.id}: ${floor[0]}`);
    // 시설 이름 문제는 문제 문장에 정답(시설 이름)을 적지 않음. 층 · 하는 일 문제는 이름을 적어야 함(위에서 확인)
    if (!isFloorQuestion(q) && !isDoesQuestion(q)) assert.ok(!q.question.ko.includes(office.name.ko), `${q.id}: 문제에 정답 이름이 들어 있음`);
  }
});

test("쉬움 · 보통 문제의 오답은 다른 건물의 실제 시설 안내 글자이고 문제 건물에는 없는 글자(하는 일 문제는 하는 일 글자). 층 문제만 예외로 같은 건물의 실제 층 값", () => {
  for (const { buildingId, q } of ruleQuestions) {
    if (isHard(q)) continue;
    if (isFloorQuestion(q)) {
      // 층 문제: 보기 3개 모두 그 건물 시설 안내(공식 출처)에 실제로 있는 floor 값
      const floors = floorTexts(officialOffices(buildingId));
      q.options.forEach((option) => {
        assert.equal(option.from, buildingId, `${q.id}: 층 보기 "${option.text.ko}"`);
        assert.ok(floors.has(option.text.ko), `${q.id}: "${option.text.ko}"는 ${buildingId} 시설 안내에 없는 층`);
      });
      continue;
    }
    if (isDoesQuestion(q)) {
      // 하는 일 문제: 오답은 다른 랠리 건물 시설의 "하는 일" 글자 그대로이고, 문제 건물의 어떤 시설의 하는 일도 아님
      const ownDoes = doesTexts(allOffices(BUILDING_INFO[buildingId].offices));
      q.options.forEach((option, i) => {
        if (i === q.answer) return assert.equal(option.from, buildingId, q.id);
        assert.notEqual(option.from, buildingId, `${q.id}: ${q.level} 문제에 같은 건물 오답 "${option.text.ko}"`);
        assert.ok(STAMP_RALLY_IDS.includes(option.from), `${q.id}: 오답은 랠리 4곳의 시설만(${option.from})`);
        assert.ok(doesTexts(officialOffices(option.from)).has(option.text.ko), `${q.id}: 오답 "${option.text.ko}"가 ${option.from} 시설의 하는 일에 없음`);
        assert.ok(!ownDoes.has(option.text.ko), `${q.id}: 오답 "${option.text.ko}"가 ${buildingId}에도 있어 헷갈림`);
      });
      continue;
    }
    const own = shownTexts(allOffices(BUILDING_INFO[buildingId].offices));
    q.options.forEach((option, i) => {
      if (i === q.answer) return;
      // 11/30 결정: 어려움 문제가 아닌데 같은 건물 오답이 들어가면 실패
      assert.notEqual(option.from, buildingId, `${q.id}: ${q.level} 문제에 같은 건물 오답 "${option.text.ko}"`);
      assert.ok(BUILDING_INFO[option.from], `${q.id}: ${option.from}`);
      assert.ok(STAMP_RALLY_IDS.includes(option.from), `${q.id}: 오답은 랠리 4곳의 시설만(${option.from})`);
      assert.ok(shownTexts(officialOffices(option.from)).has(option.text.ko), `${q.id}: 오답 "${option.text.ko}"가 ${option.from} 공식 출처 항목에 없음`);
      assert.ok(!own.has(option.text.ko), `${q.id}: 오답 "${option.text.ko}"가 ${buildingId}에도 있어 헷갈림`);
    });
  }
});

test("어려움 문제(11/30 결정): 오답은 같은 건물의 실제 시설 · 호실이고, 정답이 둘이 되지 않음", () => {
  for (const { buildingId, q } of ruleQuestions) {
    if (!isHard(q)) continue;
    assert.notEqual(q.kind, "floor", `${q.id}: 어려움 문제는 층 문제 형식을 쓰지 않음`);
    const answerOffice = officialOffices(buildingId).find((x) => x.name.ko === q.basis.office);
    const quoted = [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const floor = /(\d+)층/.exec(q.question.ko);
    q.options.forEach((option, i) => {
      if (i === q.answer) return;
      assert.equal(option.from, buildingId, `${q.id}: 어려움 문제의 오답 "${option.text.ko}"는 같은 건물 것이어야 함`);
      const shown = officesShown(buildingId, option.text.ko);
      assert.ok(shown.length > 0, `${q.id}: 오답 "${option.text.ko}"가 ${buildingId} 공식 출처 항목에 없음(지어낸 이름 금지)`);
      for (const other of shown) {
        assert.notEqual(other, answerOffice, `${q.id}: 오답 "${option.text.ko}"가 정답 항목과 같음`);
        // 정답이 둘이 되지 않게: 오답 시설이 문제의 따옴표 글귀 · 층에 해당하면 안 됨
        for (const phrase of quoted) assert.ok(!saysPhrase(other, phrase), `${q.id}: 오답 "${other.name.ko}"도 '${phrase}'에 해당`);
        if (floor) assert.ok(!floorsOf(other).some((f) => floorLabel(f, "ko") === floor[0]), `${q.id}: 오답 "${other.name.ko}"도 ${floor[0]}에 있음`);
      }
      // 호실을 묻는 문제: 오답 호실은 정답 항목의 호실이 아님
      if (answerOffice.room === q.options[q.answer].text.ko) assert.notEqual(option.text.ko, answerOffice.room, q.id);
    });
  }
});

test("정답이 둘이 되지 않게(모든 문제): 오답 보기가 가리키는 시설은 문제의 따옴표 글귀를 하는 일 · 주요 기능에 갖고 있지 않음", () => {
  for (const { q } of ruleQuestions) {
    if (isFloorQuestion(q)) continue;
    const quoted = [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    q.options.forEach((option, i) => {
      if (i === q.answer) return;
      for (const other of officesShown(option.from, option.text.ko)) for (const phrase of quoted) assert.ok(!saysPhrase(other, phrase), `${q.id}: 오답 "${other.name.ko}"도 '${phrase}'에 해당`);
    });
  }
});

test("영어 보기는 시설 안내 화면과 같은 표기(영어 이름, 없으면 한국어 이름, 호실은 Room N, 층은 9F)", () => {
  for (const { q } of ruleQuestions) {
    if (isFloorQuestion(q)) {
      const ko = [...floorTexts(officialOffices(q.options[0].from), "ko")];
      const en = [...floorTexts(officialOffices(q.options[0].from), "en")];
      for (const option of q.options) assert.equal(option.text.en, en[ko.indexOf(option.text.ko)], `${q.id}: ${option.text.ko}`);
      continue;
    }
    if (isDoesQuestion(q)) {
      // 하는 일 문제: 영어 보기는 그 시설의 하는 일 영어 글자 그대로
      for (const option of q.options) {
        const byDoes = officialOffices(option.from).find((x) => x.does.ko === option.text.ko);
        assert.equal(option.text.en, byDoes?.does.en, `${q.id}: ${option.text.ko}`);
      }
      continue;
    }
    for (const option of q.options) {
      const offices = officialOffices(option.from);
      const byName = offices.find((x) => x.name.ko === option.text.ko);
      const expected = byName ? byName.name.en ?? byName.name.ko : `Room ${option.text.ko.replace(/호$/, "")}`;
      assert.equal(option.text.en, expected, `${q.id}: ${option.text.ko}`);
    }
  }
});

test("영어 문장 · 보기에 한글이 없음. 예외(12/2): 영어 이름이 없는 근거 시설을 문제에 적을 때만 팻말에서 찾을 수 있게 한국어 이름을 괄호로 붙임", () => {
  for (const { buildingId, q } of ruleQuestions) {
    const office = officialOffices(buildingId).find((x) => x.name.ko === q.basis.office);
    const tag = `(${office.name.ko})`;
    // 괄호 이름은 층 · 하는 일 문제에서, 영어 이름이 없는 시설일 때만
    if (q.question.en.includes(tag)) assert.ok((isFloorQuestion(q) || isDoesQuestion(q)) && !office.name.en, `${q.id}: 한국어 이름 괄호는 영어 이름이 없는 시설의 층 · 하는 일 문제만`);
    if ((isFloorQuestion(q) || isDoesQuestion(q)) && !office.name.en) assert.ok(q.question.en.includes(tag), `${q.id}: 영어 문장에 ${tag}가 없음`);
    assert.doesNotMatch(q.question.en.replace(tag, ""), /[가-힣]/, `${q.id}: 영어 문장 "${q.question.en}"`);
    q.options.forEach((option, i) => assert.doesNotMatch(option.text.en, /[가-힣]/, `${q.id}: 영어 보기 ${i + 1} "${option.text.en}"`));
  }
});

test("외부 참고 출처 항목 · 운영시간 · 전화번호 · 이메일은 문제에 쓰이지 않음", () => {
  const externalNames = Object.values(BUILDING_INFO).flatMap((info) => allOffices(info.offices).filter(isExternal).map((x) => x.name.ko));
  assert.ok(externalNames.includes("빵명장"), "도서관 빵명장(운영시간이 네이버 지도)은 외부 참고 항목");
  assert.ok(!externalNames.includes("대강당"), "인문과학관 대강당은 11/30부터 공식 출처");
  for (const { q } of allQuestions) {
    const text = [q.question.ko, q.question.en, ...q.options.flatMap((o) => [o.text.ko, o.text.en])].join(" | ");
    for (const name of externalNames) assert.ok(!text.includes(name), `${q.id}: 외부 참고 항목 "${name}"`);
    // 예외(12/1 결정): library-11 · 12만 "24시간" / "24 hours" 글자를 쓸 수 있습니다. 그 글자만 빼고 나머지는 똑같이 검사합니다
    // (시각 형식 06:00 · 전화 · 이메일 · "운영시간" 글자는 이 둘도 금지). 다른 문제에는 "24시간" / "24 hours"도 금지
    const allowed24 = HOURS_EXCEPTION.includes(q.id);
    if (!allowed24) assert.doesNotMatch(text, /24\s*시간|24[\s-]*hours?/i, `${q.id}: 24시간 표현은 library-11 · 12만`);
    // 사실 문제(12/2)의 이용 시간 값("4 hours" · "1 hour")은 운영시간이 아니라 그 글자만 빼고 검사합니다.
    const quantity = isFactQuestion(q) ? text.replace(/\b\d+ hours?\b/g, "") : text;
    const checked = allowed24 ? quantity.replace(/24시간|24 hours/g, "") : quantity;
    assert.doesNotMatch(checked, /\d{2,4}-\d{3,4}|@|\d{1,2}:\d{2}|운영시간|전화|이메일|hours|phone|e-?mail/i, q.id);
  }
  assert.deepEqual(allQuestions.filter(({ q }) => /24시간/.test(q.question.ko)).map(({ q }) => q.id).sort(), HOURS_EXCEPTION); // 출제 순서와 상관없이 비교
});

test("12/1 도서관 열람실 문제 5개(library-7 · 9 · 10 · 11 · 12): 정답 · 오답이 근거 줄(주요 기능 · 운영시간)과 맞고 정답이 하나뿐", () => {
  const room = (name) => officialOffices("library").find((x) => x.name.ko === name);
  const details = (o) => o.details?.ko ?? [];
  const laptopOk = (o) => details(o).includes("노트북 사용 가능") && !details(o).includes("노트북 사용 금지");
  const laptopNo = (o) => details(o).includes("노트북 사용 금지") && !details(o).includes("노트북 사용 가능");
  const always24 = (o) => (o.hours?.ko ?? "").includes("24시간");
  // 평소엔 24시간이 아니지만 기말고사 기간에는 24시간: 평소 운영시간은 24시간이 아니고, 주요 기능에 시험기간 24시간 비고 줄과 바로 아래 이번 기간 줄(2026.12.1~12.21)이 있음
  const finalsOnly24 = (o) => { const i = details(o).indexOf("비고: 학교 공식 시험기간에는 24시간 개방"); return !always24(o) && i >= 0 && details(o)[i + 1] === "2026년 2학기 기말고사 기간: 2026.12.1~12.21"; };
  const RULE = { "library-7": laptopOk, "library-9": laptopNo, "library-10": laptopOk, "library-11": always24, "library-12": finalsOnly24 };
  const ANSWER = { "library-7": "제4자유열람실", "library-9": "제5자유열람실", "library-10": "제1자유열람실", "library-11": "제5자유열람실", "library-12": "제2자유열람실" };
  for (const [id, rule] of Object.entries(RULE)) {
    const q = STAMP_RALLY_QUESTIONS.library.find((x) => x.id === id);
    assert.ok(q, `${id} 없음`);
    assert.equal(q.level, "hard", id);
    assert.equal(q.options[q.answer].text.ko, ANSWER[id], `${id}: 정답`);
    q.options.forEach((option, i) => {
      const o = room(option.text.ko);
      assert.ok(o && /^제[1-5]자유열람실$/.test(option.text.ko), `${id}: 보기 "${option.text.ko}"는 자유열람실이어야 함`);
      assert.equal(rule(o), i === q.answer, `${id}: 보기 "${option.text.ko}"가 근거 줄과 맞지 않음(정답만 해당해야 함)`);
    });
    for (const key of ["libHoursFall2026", "team1201"]) assert.ok(q.basis.src.includes(key), `${id}: 출처 ${key}`);
    // 시각 숫자(06:00 등)는 문제 · 보기에 없음
    assert.doesNotMatch([q.question.ko, q.question.en, ...q.options.flatMap((x) => [x.text.ko, x.text.en])].join(" "), /\d{1,2}:\d{2}/, id);
  }
  assert.ok(STAMP_RALLY_QUESTIONS.library.find((q) => q.id === "library-12").basis.src.includes("team1124"), "library-12: 시험기간 비고의 11/24 팀 확인");
  // 근거 줄 자체: 평소 24시간은 제1 · 제5뿐, 평소엔 아니고 시험기간(이번 기말고사 기간 포함)에 24시간인 곳은 제2 · 제3 · 제4, 노트북 가능은 제1 · 제4
  const names = [1, 2, 3, 4, 5].map((n) => `제${n}자유열람실`);
  assert.deepEqual(names.filter((n) => always24(room(n))), ["제1자유열람실", "제5자유열람실"]);
  assert.deepEqual(names.filter((n) => finalsOnly24(room(n))), ["제2자유열람실", "제3자유열람실", "제4자유열람실"]);
  assert.deepEqual(names.filter((n) => laptopOk(room(n))), ["제1자유열람실", "제4자유열람실"]);
  assert.deepEqual(names.filter((n) => laptopNo(room(n))), ["제2자유열람실", "제3자유열람실", "제5자유열람실"]);
});

// ── 하루 2문제(12/2 개발팀 결정): 날짜 · 부스로 정해지는 섞기. 날짜 고정 순서 테스트를 대신합니다.
test("하루 2문제: 부스마다 그날 두 문제, 한국 날짜와 부스로만 정해짐(다시 불러도 · 재도전해도 같은 문제)", () => {
  assert.equal(BOOTH_QUESTION_COUNT, 2);
  for (const id of STAMP_RALLY_IDS) {
    for (let n = 0; n < 60; n++) {
      const date = dateAfter("2026-11-20", n);
      const today = boothQuestionsFor(id, date);
      assert.equal(today.length, 2, `${id} ${date}`);
      assert.ok(today.every((q) => STAMP_RALLY_QUESTIONS[id].includes(q)), `${id} ${date}: 그 부스의 문제`);
      const again = boothQuestionsFor(id, date);
      assert.ok(again[0] === today[0] && again[1] === today[1], `${id} ${date}: 같은 날은 같은 두 문제(순서도)`);
    }
  }
  assert.deepEqual(boothQuestionsFor("cyber", "2026-12-03"), []);
  assert.deepEqual(boothQuestionsFor("library", "날짜아님"), []);
});

test("짝 조건: 같은 날 두 문제는 근거 시설 · 정답 글자가 서로 다르고 어려움은 많아야 1개", () => {
  for (const id of STAMP_RALLY_IDS) {
    for (let n = 0; n < 120; n++) {
      const date = dateAfter("2026-11-20", n);
      const [a, b] = boothQuestionsFor(id, date);
      assert.notEqual(a.id, b.id, `${id} ${date}`);
      assert.ok(canPairBoothQuestions(a, b), `${id} ${date}: ${a.id} + ${b.id}`);
      // 함수가 아니라 데이터로 한 번 더
      if (a.basis.office || b.basis.office) assert.notEqual(a.basis.office, b.basis.office, `${id} ${date}: 근거 시설이 같음`);
      assert.notEqual(answerKo(a), answerKo(b), `${id} ${date}: 정답 글자가 같음`);
      assert.ok([a, b].filter(isHard).length <= 1, `${id} ${date}: 어려움 2개`);
    }
  }
  // canPairBoothQuestions 자체: 같은 문제 · 같은 근거 시설 · 같은 정답 글자 · 어려움 둘은 안 됨
  const q = (id) => allQuestions.find((x) => x.q.id === id).q;
  assert.equal(canPairBoothQuestions(q("library-13"), q("library-13")), false);
  assert.equal(canPairBoothQuestions(q("library-13"), q("library-14")), false, "둘 다 열람실 좌석 키오스크 줄");
  assert.equal(canPairBoothQuestions(q("humanities-13"), q("humanities-14")), false, "둘 다 Boo's Booth 줄");
  assert.equal(canPairBoothQuestions(q("library-7"), q("library-9")), false, "어려움 둘");
  assert.equal(canPairBoothQuestions(q("library-13"), q("library-15")), true);
  for (const id of STAMP_RALLY_IDS) {
    const list = STAMP_RALLY_QUESTIONS[id];
    for (const a of list) for (const b of list) if (a !== b && answerKo(a) === answerKo(b)) assert.equal(canPairBoothQuestions(a, b), false, `${a.id} + ${b.id}: 정답 글자가 같음`);
  }
});

test("한 바퀴(문제 수 ÷ 2일: 도서관 7 · 국제학사 9 · 본관 7 · 인문과학관 7일) 안에서는 같은 문제가 다시 나오지 않고, 바퀴는 고정표 다음 날(12/10)부터 셈", () => {
  assert.equal(BOOTH_CYCLE_START, "2026-12-10");
  assert.deepEqual(STAMP_RALLY_IDS.map(boothCycleDays), [7, 9, 7, 7]);
  for (const id of STAMP_RALLY_IDS) {
    const days = boothCycleDays(id);
    const seen = [];
    for (let cycle = 0; cycle < 8; cycle++) {
      const ids = Array.from({ length: days }, (_, n) => boothQuestionsFor(id, dateAfter(BOOTH_CYCLE_START, cycle * days + n))).flatMap((today) => today.map((x) => x.id));
      assert.equal(new Set(ids).size, days * 2, `${id} ${cycle}번째 바퀴: 같은 문제가 다시 나옴`);
      seen.push(ids.join(","));
    }
    assert.ok(new Set(seen).size > 1, `${id}: 바퀴마다 짝이 달라짐`);
  }
});

test("12/3(베타) ~ 12/9(발표일) 고정표: 날짜 → 두 문제가 표 그대로, 모든 짝이 짝 조건 통과, 부스마다 이 주에 같은 문제 없음", () => {
  assert.equal(BOOTH_FIXED_START, WEEK[0]);
  assert.deepEqual(Object.keys(BOOTH_FIXED_WEEK), STAMP_RALLY_IDS);
  for (const id of STAMP_RALLY_IDS) {
    assert.equal(BOOTH_FIXED_WEEK[id].length, 7, `${id}: 일곱 날`);
    assert.deepEqual(pairs(id, BOOTH_FIXED_WEEK[id]), SCHEDULE[id], `${id}: 코드의 고정표`);
    const week = WEEK.map((date) => boothQuestionsFor(id, date));
    assert.deepEqual(week.map((today) => today.map((q) => q.id)), SCHEDULE[id], id);
    for (const [n, [a, b]] of week.entries()) {
      assert.ok(STAMP_RALLY_QUESTIONS[id].includes(a) && STAMP_RALLY_QUESTIONS[id].includes(b), `${id} ${WEEK[n]}`);
      assert.ok(canPairBoothQuestions(a, b), `${id} ${WEEK[n]}: ${a.id} + ${b.id}가 짝 조건에 안 맞음`);
    }
    assert.equal(new Set(week.flat().map((q) => q.id)).size, 14, `${id}: 일곱 날 14문제가 서로 달라야 함`);
  }
  const shown = new Set(STAMP_RALLY_IDS.flatMap((id) => SCHEDULE[id].flat()));
  for (const id of NOT_THIS_WEEK) assert.ok(!shown.has(id), `${id}: 이 주에는 나오지 않아야 함`);
  // 도서관은 문제 15개 중 14개가 나와 library-9만 빠지고, 12/9(발표일)의 2/2는 12/1 결정대로 노트북 열람실(library-10)
  assert.deepEqual(STAMP_RALLY_QUESTIONS.library.map((q) => q.id).filter((x) => !shown.has(x)), ["library-9"]);
  assert.equal(boothQuestionsFor("library", "2026-12-09")[1].id, "library-10");
});

test("고정표 앞뒤는 섞기: 12/2 · 12/10부터는 날짜 · 부스로 정해지는 두 문제(12/10이 첫 바퀴의 첫날), 빠졌던 문제도 12/10 이후 첫 바퀴에 나옴", () => {
  for (const id of STAMP_RALLY_IDS) {
    assert.deepEqual(boothQuestionsFor(id, "2026-12-10").map((q) => q.id), DAY_1210[id], `${id} 12/10`);
    for (const date of ["2026-12-02", "2026-12-10"]) {
      const [a, b] = boothQuestionsFor(id, date);
      assert.ok(canPairBoothQuestions(a, b), `${id} ${date}`);
    }
  }
  const firstCycle = (id) => Array.from({ length: boothCycleDays(id) }, (_, n) => boothQuestionsFor(id, dateAfter(BOOTH_CYCLE_START, n))).flat().map((q) => q.id);
  for (const id of ["union-13", "union-15", "union-16", "union-17"]) assert.ok(firstCycle("union").includes(id), `${id}: 12/10~12/18에 나와야 함`);
});

test("채점(gradeBoothChoices): 보기 id 2개를 한 번에. 둘 다 맞아야 correct, 문제별 결과는 results. 보기 1개짜리 답 · 없는 id · 대상 아닌 건물은 null", () => {
  for (const date of ["2026-11-27", ...WEEK]) {
    for (const id of STAMP_RALLY_IDS) {
      const questions = boothQuestionsFor(id, date);
      const right = questions.map((q) => boothOptionId(q.answer));
      const wrongAt = (i) => right.map((choice, n) => (n === i ? boothOptionId((questions[n].answer + 1) % 3) : choice));
      assert.deepEqual(gradeBoothChoices(id, date, right), { correct: true, results: [true, true] });
      assert.deepEqual(gradeBoothChoices(id, date, wrongAt(0)), { correct: false, results: [false, true] });
      assert.deepEqual(gradeBoothChoices(id, date, wrongAt(1)), { correct: false, results: [true, false] });
      assert.deepEqual(gradeBoothChoices(id, date, [wrongAt(0)[0], wrongAt(1)[1]]), { correct: false, results: [false, false] });
      for (const bad of [right[0], [right[0]], [...right, right[0]], [right[0], "o3"], [right[0], 1], [], null, undefined, 0]) assert.equal(gradeBoothChoices(id, date, bad), null, JSON.stringify(bad));
    }
  }
  assert.equal(gradeBoothChoices("cyber", "2026-12-03", ["o0", "o0"]), null);
  assert.equal(gradeBoothChoices("library", "날짜아님", ["o0", "o0"]), null);
});

test("다음 목적지는 표시 순서에서 아직 안 받은 첫 곳(받는 순서는 자유)", () => {
  assert.equal(nextRallyStop([]), "library");
  assert.equal(nextRallyStop(["main"]), "library");
  assert.equal(nextRallyStop(["library", "union"]), "main");
  assert.equal(nextRallyStop(["humanities", "library", "union", "main"]), null);
  assert.equal(rallyComplete(["library", "union", "main"]), false);
  assert.equal(rallyComplete(["humanities", "library", "union", "main"]), true);
});

test("사실 문제(kind: 'fact', 12/2 개발팀 결정) 8개: 정답 글자가 시설 안내 근거 줄에 그대로 있고, 오답은 그 줄에 없는 값", () => {
  assert.deepEqual(allQuestions.filter(({ q }) => isFactQuestion(q)).map(({ q }) => q.id), FACT_IDS);
  // 사실 문제가 아닌 문제의 보기는 모두 어느 건물의 것인지(from) 적혀 있음
  for (const { q } of ruleQuestions) for (const option of q.options) assert.ok(STAMP_RALLY_IDS.includes(option.from), `${q.id}: 보기 "${option.text.ko}"의 from`);
  for (const { buildingId, q } of allQuestions.filter(({ q }) => isFactQuestion(q))) {
    const info = BUILDING_INFO[buildingId];
    for (const option of q.options) assert.equal(option.from, null, `${q.id}: 사실 문제의 보기는 시설 이름이 아님`);
    assert.ok(typeof q.basis.quote === "string" && q.basis.quote.trim(), `${q.id}: basis.quote`);
    assert.notEqual(q.level, "hard", q.id);
    // 근거 줄: 건물 소개 글(use) 또는 그 건물 공식 출처 항목의 이름 · 하는 일 · 주요 기능 한 줄
    let line;
    if (q.basis.field === "use") {
      assert.equal(q.basis.office, undefined, q.id);
      line = info.use.ko;
      assert.deepEqual([...q.basis.src].sort(), [...info.useSrc].sort(), `${q.id}: 출처 키(건물 소개 글)`);
    } else {
      const office = officialOffices(buildingId).find((x) => x.name.ko === q.basis.office);
      assert.ok(office, `${q.id}: 근거 항목 "${q.basis.office}"`);
      assert.ok(["name", "does", "details"].includes(q.basis.field), `${q.id}: basis.field '${q.basis.field}'`);
      line = q.basis.field === "name" ? office.name.ko : q.basis.field === "does" ? office.does.ko : (office.details?.ko ?? []).find((x) => x.includes(q.basis.quote));
      assert.deepEqual([...q.basis.src].sort(), [...officeSourceKeys(office)].sort(), `${q.id}: 출처 키`);
    }
    assert.ok(line && line.includes(q.basis.quote), `${q.id}: 근거 글귀 "${q.basis.quote}"가 시설 안내 데이터에 없음`);
    for (const key of q.basis.src) {
      assert.ok(SOURCES[key], `${q.id}: 출처 ${key}`);
      assert.notEqual(SOURCES[key].kind, "external", `${q.id}: 외부 참고 출처 ${key}`);
    }
    q.options.forEach((option, i) => {
      const inQuote = q.basis.quote.includes(option.text.ko);
      // 보통 문제: 정답만 근거 글귀에 있음. "아닌 것" 문제(negative): 오답 둘이 근거 글귀에 있고 정답만 없음
      const expected = q.negative ? i !== q.answer : i === q.answer;
      assert.equal(inQuote, expected, `${q.id}: 보기 "${option.text.ko}"`);
      // 근거 줄 전체에도 없어야 함(건물 소개 글은 긴 문장이라 근거 글귀 "건물번호 1"만 봄)
      if (!expected && q.basis.field !== "use") assert.ok(!line.includes(option.text.ko), `${q.id}: "${option.text.ko}"가 근거 줄에 있음`);
      assert.doesNotMatch(option.text.en, /[가-힣]/, `${q.id}: 영어 보기 "${option.text.en}"`);
    });
    assert.doesNotMatch(q.question.en, /[가-힣]/, `${q.id}: 영어 문장`);
    if (q.negative) assert.match(q.question.ko, /아닌 것/, `${q.id}: '아닌 것' 문제`);
  }
  assert.deepEqual(allQuestions.filter(({ q }) => q.negative).map(({ q }) => q.id), ["humanities-10"]);
});

test("사실 문제의 정답 값(12/2): 4시간 · 1시간 · 200원 · CU · 5,000원(아닌 것) · 1 · 2.5층 · 교육지원팀", () => {
  const answers = Object.fromEntries(allQuestions.filter(({ q }) => isFactQuestion(q)).map(({ q }) => [q.id, answerKo(q)]));
  assert.deepEqual(answers, {
    "library-13": "4시간",
    "library-14": "1시간",
    "library-15": "200원",
    "union-18": "CU",
    "humanities-10": "5,000원",
    "humanities-11": "1",
    "humanities-12": "2.5층",
    "humanities-14": "교육지원팀",
  });
  // union-18(국제학사 1층 편의점): 오답은 시설 안내 어디에도 없는 이름 — 캠퍼스에 실제로 있는 다른 편의점이면 정답이 둘이 될 수 있어 막음
  const q = STAMP_RALLY_QUESTIONS.union.find((x) => x.id === "union-18");
  assert.equal(q.question.ko, "국제학사 1층에 있는 편의점은?");
  assert.deepEqual(q.options.map((o) => o.text.ko).sort(), ["CU", "GS25", "세븐일레븐"]);
  assert.deepEqual(q.options.map((o) => o.text.en).sort(), ["7-Eleven", "CU", "GS25"]);
  const office = officialOffices("union").find((x) => x.name.ko === q.basis.office);
  assert.ok(floorsOf(office).some((f) => floorLabel(f, "ko") === "1층"));
  const everyName = Object.values(BUILDING_INFO).flatMap((info) => allOffices(info.offices ?? []).map((x) => x.name.ko));
  q.options.forEach((option, i) => {
    if (i !== q.answer) assert.ok(!everyName.some((name) => name.includes(option.text.ko)), `오답 "${option.text.ko}"가 시설 안내에 있음`);
  });
  // humanities-13(시설 이름 문제)은 Boo's Booth 줄의 하는 일이 근거
  const bb = STAMP_RALLY_QUESTIONS.humanities.find((x) => x.id === "humanities-13");
  assert.equal(bb.kind, undefined);
  assert.equal(answerKo(bb), "Boo's Booth(BB)");
});

test("부스 이름(12/2 23시 PM 결정): 건물마다 다름 — 도서관 · 국제학사 · 본관 · 인문과학관, 영어는 건물 영어 이름(국제학사만 International Dormitory)", () => {
  assert.deepEqual(STAMP_RALLY_IDS.map((id) => boothPlaceName(id, "ko")), ["도서관", "국제학사", "본관", "인문과학관"]);
  assert.deepEqual(STAMP_RALLY_IDS.map((id) => boothPlaceName(id, "en")), ["Library", "International Dormitory", "Main Hall", "Humanities Hall"]);
  for (const id of STAMP_RALLY_IDS) {
    if (id === "union") continue;
    assert.equal(boothPlaceName(id, "ko"), BUILDING_INFO[id].name, id);
    assert.equal(boothPlaceName(id, "en"), BUILDING_INFO[id].nameEn, id);
  }
  assert.ok(BUILDING_INFO.union.name.startsWith(boothPlaceName("union", "ko")));
  assert.equal(new Set(STAMP_RALLY_IDS.map((id) => boothPlaceName(id, "ko"))).size, 4);
  assert.equal(boothPlaceName("cyber", "ko"), "");
});
