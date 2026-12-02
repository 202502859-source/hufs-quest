// 스탬프 랠리 문제 은행(shared/stampRally.js): 문제 · 정답 · 오답 보기가 모두 buildingInfo.js 시설 안내의 공식 출처 내용인지 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDING_INFO, SOURCES, allOffices, officeSourceKeys } from "../src/data/buildingInfo.js";
import { floorLabel, floorsOf } from "../src/ui/officeView.js";
import { BRAND_EXCEPTION, STAMP_RALLY_IDS, STAMP_RALLY_QUESTIONS, STAMP_RALLY_STOPS, boothQuestionFor, gradeBooth, isRallyStop, nextRallyStop, rallyComplete } from "../shared/stampRally.js";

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
// 예외(12/2 개발팀 결정): union-18(국제학사 1층 편의점) 하나만 오답 보기에 시설 안내에 없는 이름(GS25 · 세븐일레븐)을 쓰고 정답은 "CU 편의점"을 줄인 "CU".
// 시설 안내 글자 규칙을 보는 테스트는 이 문제를 빼고 돌고(ruleQuestions), 맨 아래 테스트가 이 문제 하나를 따로 고정합니다.
const BRAND_IDS = ["union-18"];
const ruleQuestions = allQuestions.filter(({ q }) => !BRAND_IDS.includes(q.id));
const isHard = (q) => q.level === "hard";
// 보기 글자(시설 이름 · 호실)가 가리키는 그 건물의 공식 출처 항목들(101호처럼 한 호실에 두 곳이면 둘 다)
const officesShown = (buildingId, text) => officialOffices(buildingId).filter((x) => x.name.ko === text || x.room === text);
// 문제 속 따옴표 글귀가 그 항목의 "하는 일" 또는 "주요 기능" 한 줄에 들어 있는지
const saysPhrase = (office, phrase) => office.does.ko.includes(phrase) || (office.details?.ko ?? []).some((line) => line.includes(phrase));
// 건물당 문제 수와 난이도 구성(12/2 PM 결정): 국제학사 14개 이상 · 본관 12개 이상 · 인문과학관 8개 이상, 어려움은 부스마다 1~2개.
// 도서관 12문제(3 · 3 · 6)는 문제 · 보기 그대로이고, 순서만 12/2 개발팀 결정으로 바꿈(12/3~12/9에는 학생 대부분에게 쓸모 있는 문제)
const EXPECTED = {
  library: { easy: 3, medium: 3, hard: 6 },
  union: { easy: 9, medium: 7, hard: 2 },
  main: { easy: 5, medium: 7, hard: 2 },
  humanities: { easy: 4, medium: 3, hard: 2 },
};
const MIN_COUNT = { union: 14, main: 12, humanities: 8 };
// 12/2 이전의 34문제 id는 없애거나 다시 쓰면 안 됩니다(이미 푼 기록과 연결). 내용을 바꿀 때는 새 id.
const BEFORE_1202 = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `library-${n}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `union-${n}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `main-${n}`),
  ...[1, 2, 3, 4, 5, 6].map((n) => `humanities-${n}`),
];
// 배열 순서 = 날짜별 출제 순서(12/2 개발팀 결정: 12/3~12/9에 서로 다른 문제, 학생 대부분에게 쓸모 있는 문제, 12/9는 보여 주기 좋은 문제). 도서관의 12/1 순서 고정도 이 결정으로 바뀜
const LIBRARY_ORDER = [10, 7, 9, 8, 1, 5, 4, 12, 2, 11, 3, 6].map((n) => `library-${n}`);
const ORDER = {
  library: LIBRARY_ORDER,
  union: [8, 9, 14, 1, 2, 18, 3, 5, 10, 13, 16, 11, 15, 7, 17, 4, 12, 6].map((n) => `union-${n}`),
  main: [2, 13, 10, 9, 4, 12, 5, 11, 1, 14, 3, 6, 7, 8].map((n) => `main-${n}`),
  humanities: [4, 7, 6, 9, 1, 2, 3, 5, 8].map((n) => `humanities-${n}`),
};
// 12/3(베타) ~ 12/9(발표일) 출제표(PR 본문 · docs/booth-facilities-check.md 표와 같은 값)
const WEEK = ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"];
const SCHEDULE = {
  library: ["library-4", "library-12", "library-2", "library-11", "library-3", "library-6", "library-10"],
  union: ["union-9", "union-14", "union-1", "union-2", "union-18", "union-3", "union-5"],
  main: ["main-10", "main-9", "main-4", "main-12", "main-5", "main-11", "main-1"],
  humanities: ["humanities-9", "humanities-1", "humanities-2", "humanities-3", "humanities-5", "humanities-8", "humanities-4"],
};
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

test("문제 수: 도서관 12 · 국제학사 18(14 이상) · 본관 14(12 이상) · 인문과학관 9(8 이상) · 모두 53문제, 보기 3개, 문제 id 중복 없음, 한국어 · 영어 모두 있음", () => {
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
  assert.equal(allQuestions.length, 53);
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

test("id 유지: 12/2 이전 34문제의 id가 모두 남아 있고, 부스마다 번호가 1부터 빠짐없이 이어짐(새 문제는 새 번호). 배열 순서는 정해 둔 출제 순서", () => {
  const ids = new Set(allQuestions.map(({ q }) => q.id));
  for (const id of BEFORE_1202) assert.ok(ids.has(id), `${id}: 없어짐`);
  for (const id of STAMP_RALLY_IDS) {
    assert.deepEqual(STAMP_RALLY_QUESTIONS[id].map((q) => q.id), ORDER[id], `${id}: 출제 순서`);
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
    assert.ok(allQuestions.some(({ buildingId, q }) => test(office(buildingId, q))), `${label} 문제 없음`);
  }
  for (const key of ["team1202", "team1202main"]) {
    assert.equal(SOURCES[key].url, null, key);
    assert.ok(allQuestions.some(({ q }) => q.basis.src.includes(key)), `${key}를 근거로 쓴 문제 없음`);
    assert.ok(allQuestions.some(({ q }) => q.basis.src.length === 1 && q.basis.src[0] === key), `${key}만 근거인 문제 없음`);
  }
  // 층 보기를 3개 채울 수 없는 건물(인문과학관: 1 · 2층)에는 층 문제가 없음
  assert.equal(floorTexts(officialOffices("humanities")).size, 2);
  assert.ok(!STAMP_RALLY_QUESTIONS.humanities.some(isFloorQuestion));
});

test("같은 시설을 다시 물을 때는 다른 내용으로(같은 유형이면 따옴표 글귀가 달라야 함)", () => {
  for (const id of STAMP_RALLY_IDS) {
    if (id === "library") continue; // 도서관 자유열람실 문제는 아래 12/1 테스트가 따로 확인
    const seen = new Map();
    for (const q of STAMP_RALLY_QUESTIONS[id]) {
      const key = `${q.basis.office}|${q.kind ?? "name"}`;
      const phrase = isFloorQuestion(q) || isDoesQuestion(q) ? "" : [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]).join("|");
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
    const checked = allowed24 ? text.replace(/24시간|24 hours/g, "") : text;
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

// 12/2 개발팀 결정으로 12/1의 순서 고정을 바꿈(문제 · 보기는 그대로). 12/2 library-5 · 12/9(발표일) library-10은 그대로
test("도서관 출제 날짜 고정(12/2 개발팀 결정): 12/3 스마트플라자 · 12/4 기말고사 24시간 · 12/5 그룹스터디룸 · 12/6 평소 24시간 · 12/7 휴플레이스 · 12/8 무인반납기 · 12/9(발표일) 노트북(제1)", () => {
  const DATES = { "2026-12-02": "library-5", "2026-12-03": "library-4", "2026-12-04": "library-12", "2026-12-06": "library-11", "2026-12-09": "library-10", "2026-12-10": "library-7" };
  for (const [date, id] of Object.entries(DATES)) assert.equal(boothQuestionFor("library", date).id, id, date);
  // 12/2 ~ 12/14 전체(PR 본문 표와 같은 값)
  const run = Array.from({ length: 13 }, (_, n) => boothQuestionFor("library", new Date(Date.UTC(2026, 11, 2 + n)).toISOString().slice(0, 10)).id);
  assert.deepEqual(run, ["library-5", "library-4", "library-12", "library-2", "library-11", "library-3", "library-6", "library-10", "library-7", "library-9", "library-8", "library-1", "library-5"]);
});

test("12/3(베타) ~ 12/9(발표일) 출제표 고정: 부스마다 일곱 날 서로 다른 문제, 12/9는 쉬움 문제(도서관만 노트북 열람실 library-10)", () => {
  for (const id of STAMP_RALLY_IDS) {
    const week = WEEK.map((date) => boothQuestionFor(id, date));
    assert.deepEqual(week.map((q) => q.id), SCHEDULE[id], id);
    assert.equal(new Set(week.map((q) => q.id)).size, 7, `${id}: 일곱 날 서로 다른 문제`);
    if (id === "library") continue;
    const demo = week[6];
    assert.equal(demo.level, "easy", `${id}: 12/9 문제는 쉬움`);
    assert.equal(demo.kind, undefined, `${id}: 12/9 문제는 상황 · 하는 일 → 시설 유형`);
    // 그 주에 어려움은 많아야 1개
    assert.ok(week.filter(isHard).length <= 1, `${id}: 12/3~12/9 어려움 문제 수`);
  }
});

test("12/2 문제는 네 부스 모두 그대로, 12/10 문제(12/2 개발팀 결정)", () => {
  const on = (date) => STAMP_RALLY_IDS.map((id) => boothQuestionFor(id, date).id);
  assert.deepEqual(on("2026-12-02"), ["library-5", "union-8", "main-13", "humanities-6"]);
  assert.deepEqual(on("2026-12-10"), ["library-7", "union-10", "main-14", "humanities-7"]);
});

test("12/3~12/9 도서관 · 국제학사 · 본관은 정답 글자도 서로 다름(인문과학관만 우편취급국을 다른 내용으로 두 번 묻는 예외)", () => {
  for (const id of STAMP_RALLY_IDS) {
    const answers = WEEK.map((date) => boothQuestionFor(id, date)).map((q) => q.options[q.answer].text.ko);
    if (id !== "humanities") {
      assert.equal(new Set(answers).size, 7, `${id}: 12/3~12/9 정답 글자 중복(${answers.join(" · ")})`);
      continue;
    }
    // 인문과학관: 우편취급국만 두 번(12/4 '우편 · 택배' · 12/8 '각종 금융서비스'), 나머지는 한 번씩
    const count = new Map();
    for (const answer of answers) count.set(answer, (count.get(answer) ?? 0) + 1);
    assert.deepEqual([...count].filter(([, n]) => n > 1), [["우편취급국", 2]], answers.join(" · "));
    const post = WEEK.map((date) => boothQuestionFor(id, date)).filter((q) => q.options[q.answer].text.ko === "우편취급국");
    assert.deepEqual(post.map((q) => q.id), ["humanities-1", "humanities-8"]);
    assert.notEqual(post[0].question.ko, post[1].question.ko);
  }
});

test("오늘의 문제: 한국 날짜로만 정해지고(결정적), 날마다 다음 후보로 바뀌며 문제 수만큼의 날이면 한 바퀴(도서관 12 · 국제학사 18 · 본관 14 · 인문과학관 9일)", () => {
  const dayAfter = (n) => new Date(Date.UTC(2026, 10, 27 + n)).toISOString().slice(0, 10);
  assert.equal(dayAfter(0), "2026-11-27");
  for (const id of STAMP_RALLY_IDS) {
    const list = STAMP_RALLY_QUESTIONS[id];
    const days = Array.from({ length: list.length + 1 }, (_, n) => boothQuestionFor(id, dayAfter(n)));
    assert.equal(boothQuestionFor(id, "2026-11-27"), days[0], "같은 날은 같은 문제");
    assert.ok(days.every((q) => list.includes(q)));
    assert.equal(new Set(days.slice(0, list.length)).size, list.length, `${id}: ${list.length}일 동안 서로 다른 문제`);
    assert.equal(days[list.length], days[0], `${id}: ${list.length}일 뒤 처음 문제로`);
  }
  assert.equal(boothQuestionFor("cyber", "2026-11-27"), null);
  assert.equal(boothQuestionFor("library", "날짜아님"), null);
});

test("채점: 정답 번호만 true, 0~2가 아닌 값 · 대상 아닌 건물은 null", () => {
  const day = "2026-11-27";
  for (const id of STAMP_RALLY_IDS) {
    const q = boothQuestionFor(id, day);
    assert.equal(gradeBooth(id, day, q.answer), true);
    assert.equal(gradeBooth(id, day, (q.answer + 1) % 3), false);
    for (const bad of [-1, 3, 1.5, "1", null, undefined]) assert.equal(gradeBooth(id, day, bad), null);
  }
  assert.equal(gradeBooth("cyber", day, 0), null);
});

test("다음 목적지는 표시 순서에서 아직 안 받은 첫 곳(받는 순서는 자유)", () => {
  assert.equal(nextRallyStop([]), "library");
  assert.equal(nextRallyStop(["main"]), "library");
  assert.equal(nextRallyStop(["library", "union"]), "main");
  assert.equal(nextRallyStop(["humanities", "library", "union", "main"]), null);
  assert.equal(rallyComplete(["library", "union", "main"]), false);
  assert.equal(rallyComplete(["humanities", "library", "union", "main"]), true);
});

test("예외 문제(12/2 개발팀 결정): union-18 하나만 시설 안내에 없는 이름을 오답으로 쓰고, 그 밖의 문제에는 그런 보기가 없음", () => {
  assert.deepEqual(BRAND_EXCEPTION, BRAND_IDS);
  // 예외가 아닌 문제의 보기는 모두 어느 건물의 것인지(from) 적혀 있음
  for (const { q } of ruleQuestions) for (const option of q.options) assert.ok(STAMP_RALLY_IDS.includes(option.from), `${q.id}: 보기 "${option.text.ko}"의 from`);
  const q = STAMP_RALLY_QUESTIONS.union.find((x) => x.id === "union-18");
  assert.equal(q.level, "easy");
  assert.equal(q.kind, undefined);
  assert.equal(q.question.ko, "국제학사 1층에 있는 편의점은?");
  assert.doesNotMatch(q.question.en, /[가-힣]/);
  assert.deepEqual(q.options.map((o) => o.text.ko).sort(), ["CU", "GS25", "세븐일레븐"]);
  assert.deepEqual(q.options.map((o) => o.text.en).sort(), ["7-Eleven", "CU", "GS25"]);
  assert.deepEqual(q.basis, { office: "CU 편의점", field: "name", src: ["welfare", "lifeguide2026"] });
  // 정답: 시설 안내 "CU 편의점"(1층)의 이름을 줄인 "CU". 출처 키는 그 줄과 같음
  const office = officialOffices("union").find((x) => x.name.ko === q.basis.office);
  assert.ok(office, "CU 편의점 줄이 없음");
  const answer = q.options[q.answer];
  assert.equal(answer.text.ko, "CU");
  assert.equal(answer.from, "union");
  assert.ok(office.name.ko.startsWith(answer.text.ko));
  assert.ok(floorsOf(office).some((f) => floorLabel(f, "ko") === "1층"));
  assert.deepEqual([...q.basis.src].sort(), [...officeSourceKeys(office)].sort());
  // 오답: 시설 안내 어디에도 없는 이름(from 없음) — 캠퍼스에 실제로 있는 다른 편의점이면 정답이 둘이 될 수 있어 막음
  const everyName = Object.values(BUILDING_INFO).flatMap((info) => allOffices(info.offices ?? []).map((x) => x.name.ko));
  q.options.forEach((option, i) => {
    if (i === q.answer) return;
    assert.equal(option.from, null, option.text.ko);
    assert.ok(!everyName.some((name) => name.includes(option.text.ko)), `오답 "${option.text.ko}"가 시설 안내에 있음`);
  });
});
