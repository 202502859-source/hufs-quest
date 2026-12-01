// 스탬프 랠리 문제 은행(shared/stampRally.js): 문제 · 정답 · 오답 보기가 모두 buildingInfo.js 시설 안내의 공식 출처 내용인지 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDING_INFO, SOURCES, allOffices, officeSourceKeys } from "../src/data/buildingInfo.js";
import { floorLabel, floorsOf } from "../src/ui/officeView.js";
import { STAMP_RALLY_IDS, STAMP_RALLY_QUESTIONS, STAMP_RALLY_STOPS, boothQuestionFor, gradeBooth, isRallyStop, nextRallyStop, rallyComplete } from "../shared/stampRally.js";

const isExternal = (office) => officeSourceKeys(office).some((key) => SOURCES[key]?.kind === "external");
// 공식 출처(학교 · 부서 페이지, 팀 현장 확인) 항목만
const officialOffices = (buildingId) => allOffices(BUILDING_INFO[buildingId].offices).filter((office) => !isExternal(office));
// 시설 안내 화면에 보이는 짧은 글자(이름 · 호실)
const shownTexts = (offices) => new Set(offices.flatMap((office) => [office.name.ko, office.room].filter(Boolean)));
// 시설 안내 화면의 층 표시("9층" · "9F"). 층 문제(kind: "floor")의 보기는 이 값만 씁니다.
const floorTexts = (offices, lang = "ko") => new Set(offices.flatMap((office) => floorsOf(office).map((f) => floorLabel(f, lang))));
const isFloorQuestion = (q) => q.kind === "floor";
const allQuestions = STAMP_RALLY_IDS.flatMap((id) => STAMP_RALLY_QUESTIONS[id].map((q) => ({ buildingId: id, q })));
const isHard = (q) => q.level === "hard";
// 보기 글자(시설 이름 · 호실)가 가리키는 그 건물의 공식 출처 항목들(101호처럼 한 호실에 두 곳이면 둘 다)
const officesShown = (buildingId, text) => officialOffices(buildingId).filter((x) => x.name.ko === text || x.room === text);
// 문제 속 따옴표 글귀가 그 항목의 "하는 일" 또는 "주요 기능" 한 줄에 들어 있는지
const saysPhrase = (office, phrase) => office.does.ko.includes(phrase) || (office.details?.ko ?? []).some((line) => line.includes(phrase));
// 건물당 문제 수와 난이도 구성(11/30 결정: 이종헌). 인문과학관은 공식 출처 시설이 7곳뿐이라 6문제
// 12/1 오전: 도서관 library-7(노트북 열람실)은 근거를 확인하지 못해 뺐음(7문제)
// 12/1 오후(종헌 결정): 종헌이 원본 안내 이미지로 다시 확인(team1201)해 library-7을 되살리고 노트북 · 24시간 열람실 문제 4개(library-9~12)를 더함 → 어려움 6(12문제)
const EXPECTED = {
  library: { easy: 3, medium: 3, hard: 6 },
  union: { easy: 3, medium: 3, hard: 2 },
  main: { easy: 3, medium: 3, hard: 2 },
  humanities: { easy: 2, medium: 2, hard: 2 },
};
// 기존 12문제(11/27)의 id는 바꾸면 안 됩니다(이미 푼 기록 · 날짜별 출제 순서와 연결).
// 11/30 PM 결정(이종헌): 내용은 교육 목적에 맞게 바꿀 수 있어 문제 · 정답 글자는 더 이상 고정하지 않습니다.
// 도서관의 배열 순서(= 날짜별 출제 순서, 12/1 종헌 결정): 베타 · 발표 기간에 노트북 · 24시간 문제가 나오게 맞춘 순서라 id 번호 순서와 다릅니다.
const LIBRARY_ORDER = ["library-10", "library-1", "library-2", "library-3", "library-4", "library-5", "library-7", "library-9", "library-6", "library-8", "library-11", "library-12"];
// 운영시간 예외(12/1 종헌 결정): 이 둘만 자유열람실의 '24시간 개방' 여부를 묻습니다(조건을 문제에 적음, 시각 숫자는 금지).
const HOURS_EXCEPTION = ["library-11", "library-12"];
const ORIGINAL_12 = ["library-1", "library-2", "library-3", "union-1", "union-2", "union-3", "main-1", "main-2", "main-3", "humanities-1", "humanities-2", "humanities-3"];

test("대상은 4곳(도서관 → 학생회관 → 본관 → 인문과학관), 모두 buildingInfo에 있고 사이버관 · 정문 · 외국어연수평가원은 아님", () => {
  assert.deepEqual(STAMP_RALLY_IDS, ["library", "union", "main", "humanities"]);
  assert.deepEqual(STAMP_RALLY_STOPS.map((s) => s.label.ko), ["도서관", "학생회관", "본관", "인문"]);
  for (const id of STAMP_RALLY_IDS) assert.ok(BUILDING_INFO[id]?.offices.length, id);
  for (const id of ["cyber", "gatehouse", "gate", "flc"]) {
    assert.equal(isRallyStop(id), false, id);
    assert.equal(STAMP_RALLY_QUESTIONS[id], undefined, id);
  }
});

test("건물당 8문제(도서관 12문제 · 인문과학관 6문제) · 모두 34문제, 보기 3개, 문제 id 중복 없음, 한국어 · 영어 모두 있음", () => {
  for (const id of STAMP_RALLY_IDS) {
    const list = STAMP_RALLY_QUESTIONS[id];
    const want = EXPECTED[id];
    assert.equal(list.length, want.easy + want.medium + want.hard, `${id}: ${list.length}개`);
    for (const q of list) {
      assert.match(q.id, new RegExp(`^${id}-\\d+$`), q.id);
      assert.equal(q.options.length, 3, q.id);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 3, q.id);
      assert.equal(new Set(q.options.map((o) => o.text.ko)).size, 3, `${q.id}: 보기 중복`);
      assert.equal(new Set(q.options.map((o) => o.text.en)).size, 3, `${q.id}: 영어 보기 중복`);
      for (const text of [q.question.ko, q.question.en, ...q.options.flatMap((o) => [o.text.ko, o.text.en])]) assert.ok(typeof text === "string" && text.trim(), `${q.id}: 빈 글자`);
    }
  }
  assert.equal(allQuestions.length, 34);
  const ids = allQuestions.map(({ q }) => q.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("난이도 구성: 국제학사 · 본관 쉬움 3 · 보통 3 · 어려움 2, 도서관 3 · 3 · 6, 인문과학관 2 · 2 · 2", () => {
  for (const id of STAMP_RALLY_IDS) {
    const count = { easy: 0, medium: 0, hard: 0 };
    for (const q of STAMP_RALLY_QUESTIONS[id]) {
      assert.ok(["easy", "medium", "hard"].includes(q.level), `${q.id}: level '${q.level}'`);
      count[q.level] += 1;
    }
    assert.deepEqual(count, EXPECTED[id], id);
  }
});

test("기존 12문제의 id는 11/27 그대로이고, 건물마다 id 번호가 오름차순(뺀 문제의 번호는 당겨 쓰지 않음). 도서관만 12/1에 정한 출제 순서", () => {
  const ids = new Set(allQuestions.map(({ q }) => q.id));
  for (const id of ORIGINAL_12) assert.ok(ids.has(id), `${id}: 없어짐`);
  for (const id of STAMP_RALLY_IDS) {
    if (id === "library") {
      // 12/1 종헌 결정: 도서관은 날짜에 맞춘 순서(배열 순서가 곧 출제 순서라, 이 순서가 바뀌면 아래 "날짜 → 문제" 테스트도 깨집니다)
      assert.deepEqual(STAMP_RALLY_QUESTIONS.library.map((q) => q.id), LIBRARY_ORDER);
      continue;
    }
    const numbers = STAMP_RALLY_QUESTIONS[id].map((q) => Number(q.id.split("-")[1]));
    assert.deepEqual(numbers.slice(0, 3), [1, 2, 3], `${id}: 앞의 3문제는 기존 문제`);
    numbers.forEach((n, i) => assert.ok(i === 0 || n > numbers[i - 1], `${id}: id 번호가 오름차순이 아님(${numbers.join(", ")})`));
  }
  // 12/1 오후: library-7은 종헌이 원본 안내 이미지로 다시 확인해 같은 id로 되살림. 근거 줄의 출처에 그 확인(team1201)이 있어야 함
  const revived = STAMP_RALLY_QUESTIONS.library.find((q) => q.id === "library-7");
  assert.ok(revived, "library-7 없음");
  assert.ok(revived.basis.src.includes("team1201") && revived.basis.src.includes("libHoursFall2026"), "library-7: 근거 출처(안내 이미지 + 12/1 팀 확인)");
});

test("교육 목적(11/30 PM 결정): 모든 문제의 근거에 하는 일(does) 또는 주요 기능(details)이 있고, 정답은 호실 · 층이 아니라 시설 이름", () => {
  for (const { buildingId, q } of allQuestions) {
    const fields = q.basis.field.split(" · ");
    // 운영시간 예외 두 문제(library-11 · 12)만 근거 칸에 hours를 쓸 수 있고, hours만으로도 통과합니다. 그 밖의 문제에 hours가 있으면 실패
    const hoursOk = HOURS_EXCEPTION.includes(q.id);
    assert.ok(fields.includes("does") || fields.includes("details") || (hoursOk && fields.includes("hours")), `${q.id}: basis.field '${q.basis.field}'에 does · details가 없음(호실 · 층만 묻는 문제 금지)`);
    for (const field of fields) assert.ok(["name", "floor", "does", "details", ...(hoursOk ? ["hours"] : [])].includes(field), `${q.id}: basis.field 칸 '${field}'`);
    if (hoursOk) assert.ok(fields.includes("hours"), `${q.id}: 운영시간 예외 문제는 근거 칸에 hours`);
    assert.notEqual(q.kind, "floor", `${q.id}: 층 문제(kind: "floor")는 쓰지 않음`);
    const answer = q.options[q.answer].text.ko;
    assert.equal(answer, q.basis.office, `${q.id}: 정답 "${answer}"는 근거 시설의 이름이어야 함`);
    assert.doesNotMatch(answer, /^(B?\d[\d-~]*호|\d+층)$/, `${q.id}: 정답이 호실 · 층`);
    assert.doesNotMatch(q.question.ko, /몇 (호|층)/, `${q.id}: 호실 · 층을 묻는 문장`);
    // 학과(부) 사무실 위치 문제 금지: 근거 항목이 학과 사무실 줄이면 실패
    const office = officialOffices(buildingId).find((x) => x.name.ko === q.basis.office);
    assert.notEqual(office?.does.ko, "학과(부) 사무실", `${q.id}: 학과 사무실 문제`);
    // 근거 칸에 적은 대로 따옴표 글귀가 실제로 그 칸에 있어야 함
    const quoted = [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const phrase of quoted) {
      const inDoes = office.does.ko.includes(phrase);
      const inDetails = (office.details?.ko ?? []).some((line) => line.includes(phrase));
      assert.ok((inDoes && fields.includes("does")) || (inDetails && fields.includes("details")), `${q.id}: '${phrase}'가 basis.field(${q.basis.field})에 적은 칸에 없음`);
    }
  }
});

test("인문과학관: 같은 시설을 두 번 묻지 않음(문제마다 근거 항목이 다름)", () => {
  const asked = STAMP_RALLY_QUESTIONS.humanities.map((q) => q.basis.office);
  assert.equal(new Set(asked).size, asked.length, asked.join(", "));
});

test("정답은 그 건물 시설 안내(공식 출처 항목)에 글자 그대로 있고, 근거 항목 · 출처 키가 실제 데이터와 맞음", () => {
  for (const { buildingId, q } of allQuestions) {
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
    if (q.question.ko.includes(office.name.ko) && office.room && answer.text.ko !== office.room) assert.fail(`${q.id}: 문제에 이름이 있으면 정답은 호실`);
  }
});

test("쉬움 · 보통 문제의 오답은 다른 건물의 실제 시설 안내(공식 출처) 글자이고 문제 건물에는 없는 글자. 층 문제만 예외로 같은 건물의 실제 층 값", () => {
  for (const { buildingId, q } of allQuestions) {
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
  for (const { buildingId, q } of allQuestions) {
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
  for (const { q } of allQuestions) {
    if (isFloorQuestion(q)) continue;
    const quoted = [...q.question.ko.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    q.options.forEach((option, i) => {
      if (i === q.answer) return;
      for (const other of officesShown(option.from, option.text.ko)) for (const phrase of quoted) assert.ok(!saysPhrase(other, phrase), `${q.id}: 오답 "${other.name.ko}"도 '${phrase}'에 해당`);
    });
  }
});

test("영어 보기는 시설 안내 화면과 같은 표기(영어 이름, 없으면 한국어 이름, 호실은 Room N, 층은 9F)", () => {
  for (const { q } of allQuestions) {
    if (isFloorQuestion(q)) {
      const ko = [...floorTexts(officialOffices(q.options[0].from), "ko")];
      const en = [...floorTexts(officialOffices(q.options[0].from), "en")];
      for (const option of q.options) assert.equal(option.text.en, en[ko.indexOf(option.text.ko)], `${q.id}: ${option.text.ko}`);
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

test("영어 문장 · 보기에 한글이 없음(11/30: 영어 이름이 비어 있던 시설은 buildingInfo.js에 영어 이름을 같이 넣음)", () => {
  for (const { q } of allQuestions) {
    assert.doesNotMatch(q.question.en, /[가-힣]/, `${q.id}: 영어 문장 "${q.question.en}"`);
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
    // 예외(12/1 종헌 결정): library-11 · 12만 "24시간" / "24 hours" 글자를 쓸 수 있습니다. 그 글자만 빼고 나머지는 똑같이 검사합니다
    // (시각 형식 06:00 · 전화 · 이메일 · "운영시간" 글자는 이 둘도 금지). 다른 문제에는 "24시간" / "24 hours"도 금지
    const allowed24 = HOURS_EXCEPTION.includes(q.id);
    if (!allowed24) assert.doesNotMatch(text, /24\s*시간|24[\s-]*hours?/i, `${q.id}: 24시간 표현은 library-11 · 12만`);
    const checked = allowed24 ? text.replace(/24시간|24 hours/g, "") : text;
    assert.doesNotMatch(checked, /\d{2,4}-\d{3,4}|@|\d{1,2}:\d{2}|운영시간|전화|이메일|hours|phone|e-?mail/i, q.id);
  }
  assert.deepEqual(allQuestions.filter(({ q }) => /24시간/.test(q.question.ko)).map(({ q }) => q.id), HOURS_EXCEPTION);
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

test("도서관 출제 날짜 고정(12/1 종헌 결정): 12/3 노트북(제4) · 12/4 노트북 금지(제5) · 12/7 평소 24시간 · 12/8 기말고사 24시간 · 12/9(발표일) 노트북(제1)", () => {
  const DATES = { "2026-12-03": "library-7", "2026-12-04": "library-9", "2026-12-07": "library-11", "2026-12-08": "library-12", "2026-12-09": "library-10" };
  for (const [date, id] of Object.entries(DATES)) assert.equal(boothQuestionFor("library", date).id, id, date);
  // 12/2 ~ 12/14 전체(PR 본문 표와 같은 값)
  const run = Array.from({ length: 13 }, (_, n) => boothQuestionFor("library", new Date(Date.UTC(2026, 11, 2 + n)).toISOString().slice(0, 10)).id);
  assert.deepEqual(run, ["library-5", "library-7", "library-9", "library-6", "library-8", "library-11", "library-12", "library-10", "library-1", "library-2", "library-3", "library-4", "library-5"]);
});

test("오늘의 문제: 한국 날짜로만 정해지고(결정적), 날마다 다음 후보로 바뀌며 문제 수만큼의 날이면 한 바퀴(8문제 8일 · 도서관 12문제 12일 · 6문제 6일)", () => {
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
