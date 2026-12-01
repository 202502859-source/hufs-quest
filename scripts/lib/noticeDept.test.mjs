import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveNoticeDept,
  DEPT_MANUAL_NOTE,
  DEPT_AMBIGUOUS_NOTE,
} from "./noticeDept.mjs";

const KNOWN = [
  "국제학사 운영팀",
  "장학팀",
  "학사종합지원센터",
  "학사종합지원센터(서울)",
  "학사일정",
];

const dept = (value, evidence = value) => ({ value, evidence });

test("부서 ①: 기존 목록의 앞부분과 같으면 정식 이름을 제안하고 메모를 남김", () => {
  const raw = [
    "시험용 기숙사 모집",
    "작성자 국제학사 조회수 10 등록일 2026.11.30",
  ].join("\n");

  const result = resolveNoticeDept(
    raw,
    dept("국제학사", "작성자 국제학사 조회수 10 등록일 2026.11.30"),
    KNOWN
  );

  assert.equal(result.reject, false);
  assert.equal(result.value, "국제학사 운영팀");
  assert.equal(
    result.evidence,
    "작성자 국제학사 조회수 10 등록일 2026.11.30"
  );
  assert.deepEqual(result.notes, [
    "부서: AI 값 '국제학사' → 기존 표기 '국제학사 운영팀'으로 제안",
  ]);
});

test("부서 ①: '장학' → '장학팀'", () => {
  const raw = "시험용 근로 장학생 모집\n작성자 장학 조회수 1 등록일 2026.11.26";
  const result = resolveNoticeDept(raw, dept("장학"), KNOWN);

  assert.equal(result.value, "장학팀");
  assert.deepEqual(result.notes, [
    "부서: AI 값 '장학' → 기존 표기 '장학팀'으로 제안",
  ]);
});

test("부서 ①: 목록과 똑같으면 메모 없이 통과", () => {
  const raw = "시험용 안내\n7. 문의처: 장학팀";
  const result = resolveNoticeDept(raw, dept("장학팀"), KNOWN);

  assert.equal(result.value, "장학팀");
  assert.deepEqual(result.notes, []);
});

test("부서 ①: 후보가 여러 개면 고르지 않고 부서 칸을 비움", () => {
  const known = ["국제학사 운영팀", "국제교류팀", "장학팀"];
  const raw = "시험용 안내\n주관: 국제 담당";
  const result = resolveNoticeDept(raw, dept("국제"), known);

  assert.equal(result.reject, false);
  assert.equal(result.value, "");
  assert.equal(result.evidence, null);
  assert.deepEqual(result.notes, [DEPT_AMBIGUOUS_NOTE]);
  assert.equal(DEPT_AMBIGUOUS_NOTE, "부서 수동 입력 필요(후보 여러 개)");
});

test("부서 ①: 후보가 여러 개면 끝말 규칙으로도 넘기지 않음", () => {
  // "학사"는 끝말 규칙(②)에 맞지만 목록에 후보가 셋이다.
  const raw = "시험용 안내\n작성자 학사 조회수 1";
  const result = resolveNoticeDept(raw, dept("학사"), KNOWN);

  assert.equal(result.value, "");
  assert.deepEqual(result.notes, [DEPT_AMBIGUOUS_NOTE]);
});

test("부서 ①: 후보가 여러 개여도 목록과 똑같은 이름이면 그 이름", () => {
  const raw = "시험용 안내\n담당부서: 학사종합지원센터";
  const result = resolveNoticeDept(
    raw, dept("학사종합지원센터"), KNOWN
  );

  assert.equal(result.value, "학사종합지원센터");
  assert.deepEqual(result.notes, []);
});

const anywhere = [
  ["문의처 줄", "7. 문의처: 학생지원팀"],
  ["작성자 줄", "작성자 학생지원팀 조회수 3 등록일 2026.11.30"],
  ["담당부서 줄", "담당부서 : 학생지원팀"],
  ["주소 줄", "(02450) 서울특별시 동대문구 이문로 107 한국외국어대학교 학생지원팀 1층"],
  ["본문 문장", "자세한 사항은 학생지원팀으로 문의 바람."],
];

for (const [name, line] of anywhere) {
  test("부서 ②: 원문 어디에 있어도 통과 — " + name, () => {
    const raw = "시험용 안내\n" + line;

    // AI가 낸 근거가 원문과 달라도 값이 원문에 있으면 원문 줄을 근거로 쓴다.
    const result = resolveNoticeDept(
      raw, dept("학생지원팀", "AI가 만든 근거"), []
    );

    assert.equal(result.reject, false);
    assert.equal(result.value, "학생지원팀");
    assert.equal(result.evidence, line);
    assert.deepEqual(result.notes, []);
  });
}

for (const value of [
  "교무처", "학생과", "행정실", "교수학습개발원",
  "기획본부", "창업지원단", "국제학사", "등록금심의위원회", "통번역센터",
]) {
  test("부서 ②: 끝말 규칙 통과 — " + value, () => {
    const raw = "시험용 안내\n주관: " + value;
    const result = resolveNoticeDept(raw, dept(value), []);

    assert.equal(result.value, value);
  });
}

test("부서: 목록에도 없고 끝말도 아니면 부서 칸만 비움", () => {
  const raw = "시험용 안내\n주관: 한국외국어대학교 총학생회";
  const result = resolveNoticeDept(raw, dept("총학생회"), KNOWN);

  assert.equal(result.reject, false);
  assert.equal(result.value, "");
  assert.equal(result.evidence, null);
  assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
});

test("부서: 원문에 없는 값은 쓰지 않고 부서 칸만 비움", () => {
  const raw = "시험용 안내\n담당 부서: 학생지원팀";
  const result = resolveNoticeDept(raw, dept("교무처"), KNOWN);

  assert.equal(result.reject, false);
  assert.equal(result.value, "");
  assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
});

test("부서: 값이 비어 있으면 부서 칸만 비움", () => {
  for (const entry of [null, { value: null }, dept("  ")]) {
    const result = resolveNoticeDept("시험용 안내", entry, KNOWN);

    assert.equal(result.reject, false);
    assert.equal(result.value, "");
    assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
  }
});

// ── 완화하지 않는 검사 ──

test("부서: 사람 이름(목록 · 끝말 모두 아님)이 작성자 뒤에 있으면 초안을 버림", () => {
  const raw = "시험용 안내\n작성자 홍길동 조회수 5 등록일 2026.11.30";
  const result = resolveNoticeDept(raw, dept("홍길동"), KNOWN);

  assert.equal(result.reject, true);
  assert.equal(result.value, "");
});

test("부서: 끝 글자만 부서처럼 보이는 사람 이름도 막음", () => {
  const raw = "시험용 안내\n작성자 김지원 조회수 5 등록일 2026.11.30";
  const result = resolveNoticeDept(raw, dept("김지원"), KNOWN);

  assert.equal(result.reject, true);
  assert.equal(result.value, "");
});

test("부서: 사람 표시가 없는 곳의 이름 같은 값은 부서 칸만 비움", () => {
  const raw = "시험용 안내\n홍길동 선생님께 제출";
  const result = resolveNoticeDept(raw, dept("홍길동"), KNOWN);

  assert.equal(result.reject, false);
  assert.equal(result.value, "");
  assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
});

test("부서: 원문에 없는 숫자가 든 값은 초안을 버림", () => {
  const raw = "시험용 안내\n담당 부서: 학생지원팀";
  const result = resolveNoticeDept(raw, dept("학생지원팀 121호"), KNOWN);

  assert.equal(result.reject, true);
});

test("부서: 값에 연락처가 있으면 초안을 버림", () => {
  const phone = ["02", "0000", "0000"].join("-");
  const raw = "시험용 안내\n학생지원팀 " + phone;
  const result = resolveNoticeDept(
    raw, dept("학생지원팀 " + phone), KNOWN
  );

  assert.equal(result.reject, true);
});

test("부서: 다른 사람 이름이 붙은 줄은 근거로 쓰지 않음", () => {
  const raw = [
    "시험용 안내",
    "담당자 홍길동 (학생지원팀)",
    "제출처: 학생지원팀",
  ].join("\n");

  const result = resolveNoticeDept(
    raw, dept("학생지원팀", "담당자 홍길동 (학생지원팀)"), KNOWN
  );

  assert.equal(result.value, "학생지원팀");
  assert.equal(result.evidence, "제출처: 학생지원팀");
});

test("부서: 제한된 성씨 목록 밖의 사람 이름도 차단", () => {
  for (const name of ["남지원", "유지원"]) {
    const result = resolveNoticeDept(
      `작성자 ${name}`,
      { value: name, evidence: name },
      []
    );

    assert.equal(result.reject, true);
    assert.equal(result.value, "");
  }
});

test("부서: 원문에 없는 조합을 근거로 생성하지 않음", () => {
  const result = resolveNoticeDept(
    "학생지원\n팀",
    { value: "학생지원팀", evidence: "학생지원팀" },
    []
  );

  assert.equal(result.reject, false);
  assert.equal(result.value, "");
  assert.equal(result.evidence, null);
  assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
});

test("부서: 사람 표시가 있는 줄의 일부만 인용해도 승인하지 않음", () => {
  const result = resolveNoticeDept(
    "담당자 홍길동 (학생지원팀)",
    { value: "학생지원팀", evidence: "학생지원팀" },
    []
  );

  assert.equal(result.reject, false);
  assert.equal(result.value, "");
  assert.equal(result.evidence, null);
  assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
});

test("부서: 정상 근거 줄이 별도로 있으면 해당 줄 사용", () => {
  const result = resolveNoticeDept(
    "담당자 홍길동 (학생지원팀)\n제출처: 학생지원팀",
    {
      value: "학생지원팀",
      evidence: "담당자 홍길동 (학생지원팀)"
    },
    []
  );

  assert.equal(result.value, "학생지원팀");
  assert.equal(result.evidence, "제출처: 학생지원팀");
});

test("부서: 여러 줄 인용이 사람 이름을 잘라내도 승인하지 않음", () => {
  const raw =
    "담당자 홍길동 (학생지원팀\n안내 사항)";

  const result = resolveNoticeDept(
    raw,
    {
      value: "학생지원팀",
      evidence: "학생지원팀\n안내 사항"
    },
    []
  );

  assert.equal(result.value, "");
  assert.equal(result.evidence, null);
  assert.deepEqual(result.notes, [DEPT_MANUAL_NOTE]);
});

test("부서: 정상적인 여러 줄 원문 근거는 유지", () => {
  const raw = "문의처: 학생지원팀\n[연락처 가림]";

  const result = resolveNoticeDept(
    raw,
    {
      value: "학생지원팀",
      evidence: raw
    },
    []
  );

  assert.equal(result.value, "학생지원팀");
  assert.equal(result.evidence, raw);
});
