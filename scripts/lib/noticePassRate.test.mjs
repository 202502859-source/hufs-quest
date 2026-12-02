/*
 * 공지 AI 초안 통과율 개선(12/1, fix/notice-extract-1201) 테스트
 *  A. 연락처 가림  C. 학교 날짜 표기 · ※ 문구 · AI 날짜 형식  D. 완화하지 않은 검사
 * (B 부서 판정은 noticeDept.test.mjs)
 *
 * 전화번호는 실제 번호가 저장소에 남지 않도록 0으로만 조립합니다.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  buildNoticeRequest,
  hasPrivateNoticeInfo,
  normalizeAiDate,
  parseNoticeResponse,
  redactNoticeContacts,
  REDACTED_LINE,
} from "./noticeHcx007.mjs";

import {
  extractReviewableDeadline,
} from "./noticeHcx007Date.mjs";

import {
  extractHcx007Draft,
  validateHcx007Draft,
} from "./noticeHcx007Draft.mjs";

import {
  parseExtractOutput,
} from "./noticeDraft.mjs";

import {
  formatHcx007Output,
} from "../extract-notice-hcx007.mjs";

const URL_OK =
  "https://www.hufs.ac.kr/bbs/hufs/2182/999001/artclView.do";

const number = (...parts) => parts.join("-");

const LANDLINE = number("02", "0000", "0000");
const MOBILE = number("010", "0000", "0000");
const EMAIL = ["sample", "example.invalid"].join("@");

const HEADER = [
  "시험용 장학금 신청 안내",
  "담당 부서: 학생지원팀",
  "분류: 장학금",
];

const DEADLINE_LINE = "신청 마감: 2026. 11. 30.(월) 17:00까지";
const DEADLINE = "2026-11-30T17:00:00+09:00";

const extractedFor = overrides => ({
  title: { value: HEADER[0], evidence: HEADER[0] },
  dept: { value: "학생지원팀", evidence: HEADER[1] },
  category: { value: "scholarship", evidence: HEADER[2] },
  startsAt: { value: null, evidence: null },
  deadline: { value: DEADLINE, evidence: DEADLINE_LINE },
  ...overrides,
});

function mockFetch(extracted, sent) {
  const fields = Object.fromEntries(
    Object.entries(extracted).map(([key, field]) => [
      key,
      { value: field.value ?? "", evidence: field.evidence ?? "" },
    ])
  );

  return async (url, init) => {
    sent.push(JSON.parse(init.body));

    return {
      ok: true,
      json: async () => ({
        status: { code: "20000" },
        result: {
          message: { content: JSON.stringify(fields) },
          finishReason: "stop",
        },
      }),
    };
  };
}

async function withFakeKey(run) {
  const before = process.env.CLOVA_API_KEY;
  process.env.CLOVA_API_KEY = "test-only";

  try {
    return await run();
  } finally {
    if (before === undefined) delete process.env.CLOVA_API_KEY;
    else process.env.CLOVA_API_KEY = before;
  }
}

// ───────────── A. 연락처 가림 ─────────────

const contactLines = [
  ["지역번호 전화", "서울캠퍼스: " + LANDLINE + "(장학팀)"],
  ["내선 범위", "문의 바람. " + LANDLINE + "~9"],
  ["휴대전화", "문의 " + MOBILE],
  ["점으로 구분", "문의 " + ["031", "000", "0000"].join(".")],
  ["괄호 지역번호", "문의 (02) " + number("0000", "0000")],
  ["닫는 괄호만", "문의 031)" + number("000", "0000")],
  ["국제 표기", "Tel. +82-2-" + number("0000", "0000")],
  ["지역번호 없음", "내선 " + number("0000", "0000")],
  ["대표번호", "고객센터 " + number("1588", "0000")],
  ["0502 번호", "팩스 " + number("0502", "000", "0000")],
  ["이메일", "- 이메일: " + EMAIL],
];

for (const [name, line] of contactLines) {
  test("연락처 가림: " + name + " 줄을 통째로 가림", () => {
    const raw = ["제목 줄", line, "끝 줄"].join("\n");
    const { text, redactedLines } = redactNoticeContacts(raw);

    assert.equal(text, ["제목 줄", REDACTED_LINE, "끝 줄"].join("\n"));
    assert.equal(redactedLines, 1);
    assert.equal(hasPrivateNoticeInfo(text), false);
  });
}

test("연락처 가림: 날짜 · 금액 · 우편번호 · 연도 범위 줄은 건드리지 않음", () => {
  const raw = [
    "2. 신청기간 : 2026. 12. 14.(월) 10:00 ∼ 2026. 12. 27.(일) 23:59까지",
    "3. 신청기간: 2026. 11. 27(금) ~ 2026. 12. 2(수) 15:00 ※ 선발 완료시 마감",
    "작성자 학생지원팀 조회수 159 등록일 2026.11.30",
    "(02450) 서울특별시 동대문구 이문로 107 한국외국어대학교 1층 111호",
    "2027. 3. 2.(화)~2027. 6. 21.(월)\t1,191,000\t30,000\t10,000",
    "가. 입사일 : 2027. 2. 28.(일)~3. 1.(월) 10:00~16:00",
    "2026-2027 동계방학 프로그램",
    "신청 마감: 2026-12-02 15:00",
  ].join("\r\n");

  const { text, redactedLines } = redactNoticeContacts(raw);

  assert.equal(text, raw);
  assert.equal(redactedLines, 0);
});

test("연락처 가림: 여러 줄을 세고, 가린 내용은 결과에 남지 않음", () => {
  const raw = [
    "제목 줄",
    "- 이메일: " + EMAIL,
    "본문 줄",
    "서울캠퍼스: " + LANDLINE,
    "글로벌캠퍼스: " + number("031", "000", "0000") + "(학생지원.장학팀)",
  ].join("\n");

  const result = redactNoticeContacts(raw);

  assert.equal(result.redactedLines, 3);
  assert.deepEqual(Object.keys(result).sort(), ["redactedLines", "text"]);
  assert.equal(result.text.includes(EMAIL), false);
  assert.equal(/\d{3,4}-\d{4}/.test(result.text), false);
  assert.equal(result.text.includes("본문 줄"), true);
});

test("연락처 가림: 사람 이름 표시는 가리지 않고 지금처럼 멈춤", () => {
  const raw = [
    ...HEADER,
    DEADLINE_LINE,
    "담당자: 홍길동",
    "문의 " + LANDLINE,
  ].join("\n");

  const { text, redactedLines } = redactNoticeContacts(raw);

  assert.equal(redactedLines, 1);
  assert.equal(hasPrivateNoticeInfo(text), true);
  assert.throws(() => buildNoticeRequest(text), /개인정보 의심 표현/);
});

test("연락처 가림: 가리지 않은 원문은 여전히 외부로 보내지 않음", () => {
  const raw = [...HEADER, DEADLINE_LINE, "문의 " + LANDLINE].join("\n");

  assert.throws(() => buildNoticeRequest(raw), /개인정보 의심 표현/);

  const result = validateHcx007Draft(raw, extractedFor(), URL_OK);

  assert.equal(result.ok, false);
  assert.match(result.reason, /개인정보/);
});

test("연락처 가림: AI에 보낸 원문과 근거 검사 원문이 같은 가린 텍스트", async () => {
  const raw = [
    ...HEADER.filter(line => !line.startsWith("담당 부서")),
    DEADLINE_LINE,
    "7. 문의처: 학생지원팀",
    "서울캠퍼스: " + LANDLINE,
    "- 이메일: " + EMAIL,
  ].join("\n");

  // AI는 가린 원문을 받았으므로 근거 문장에 "[연락처 가림]"이 들어갈 수 있다.
  const deptEvidence = "7. 문의처: 학생지원팀\n" + REDACTED_LINE;
  const extracted = extractedFor({
    dept: { value: "학생지원팀", evidence: deptEvidence },
  });

  const sent = [];

  const result = await withFakeKey(() =>
    extractHcx007Draft(raw, URL_OK, {
      fetchImpl: mockFetch(extracted, sent),
      knownDepts: [],
    })
  );

  const masked = redactNoticeContacts(raw).text;

  assert.equal(sent.length, 1);
  assert.equal(sent[0].messages[1].content, masked);
  assert.equal(JSON.stringify(sent[0]).includes(LANDLINE), false);
  assert.equal(JSON.stringify(sent[0]).includes(EMAIL), false);

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.redactedLines, 2);
  assert.equal(result.draft.dept.ko, "학생지원팀");
  assert.equal(result.evidence.dept, deptEvidence);
  assert.ok(masked.includes(result.evidence.dept));
  assert.equal(result.draft.deadline, DEADLINE);
  assert.equal(JSON.stringify(result).includes(LANDLINE), false);
  assert.equal(JSON.stringify(result).includes(EMAIL), false);

  // 같은 AI 응답을 가리지 않은 원문으로 검사하면 통과하지 못한다.
  assert.equal(
    validateHcx007Draft(raw, extracted, URL_OK).ok,
    false
  );
});

test("연락처 가림: 도우미 출력은 줄 수만 알리고 notice:draft가 읽음", async () => {
  const raw = [...HEADER, DEADLINE_LINE, "문의 " + LANDLINE].join("\n");
  const sent = [];

  const result = await withFakeKey(() =>
    extractHcx007Draft(raw, URL_OK, {
      fetchImpl: mockFetch(extractedFor(), sent),
      knownDepts: [],
    })
  );

  const output = formatHcx007Output(result);

  assert.match(output, /1줄을 "\[연락처 가림\]"으로 바꿔 보냈습니다/);
  assert.equal(output.includes(LANDLINE), false);
  assert.equal(parseExtractOutput(output).redactedLines, 1);
  assert.equal(Object.hasOwn(parseExtractOutput(output).draft, "checked"), false);
});

// ───────────── C. 학교 날짜 표기 ─────────────

const WORK_STUDY_LINE =
  "3. 신청기간: 2026. 11. 27(금) ~ 2026. 12. 2(수) 15:00 ※ 선발 완료시 마감";

test("날짜: 줄 앞 번호와 ※ 문구가 있는 신청기간 줄을 그대로 읽음", () => {
  const result = extractReviewableDeadline(WORK_STUDY_LINE, "2026-11-26");

  assert.ok(result);
  assert.equal(result.deadline, "2026-12-02T15:00:00+09:00");
  assert.equal(result.startsAt, null);
  assert.equal(result.evidence, WORK_STUDY_LINE);
  assert.deepEqual(result.reviewNotes, [
    "시작 시각 없음 → startsAt 비워 둠",
  ]);
  assert.deepEqual(result.asides, ["※ 선발 완료시 마감"]);
});

test("날짜: 연도가 양쪽에 있는 '2026. 11. 26(목) ~ 2026. 12. 2(수) 15:00'", () => {
  const result = extractReviewableDeadline(
    "신청기간: 2026. 11. 26(목) ~ 2026. 12. 2(수) 15:00"
  );

  assert.equal(result.deadline, "2026-12-02T15:00:00+09:00");
  assert.equal(result.startsAt, null);
  assert.deepEqual(result.asides, []);
});

test("날짜: 연도 없는 '11. 27(금) ~ 12. 2(수) 15:00'은 게시일 기준 + 연도 추정 표시", () => {
  const line = "2. 신청기간: 11. 27(금) ~ 12. 2(수) 15:00";
  const result = extractReviewableDeadline(line, "2026-11-26");

  assert.equal(result.deadline, "2026-12-02T15:00:00+09:00");
  assert.equal(result.startsAt, null);
  assert.ok(
    result.reviewNotes.includes(
      "시작일: 연도 추정: 게시일 2026-11-26 기준 2026년"
    )
  );
  assert.ok(
    result.reviewNotes.includes("연도 추정: 앞선 날짜 기준 2026년")
  );

  // 게시일을 모르면 연도를 지어내지 않는다.
  assert.equal(extractReviewableDeadline(line), null);
});

test("날짜: '12. 14.(월) 10:00 ~ 12. 27.(일)'은 시작 시각을 살리고 마감은 23:59 표시", () => {
  const result = extractReviewableDeadline(
    "2) 신청기간 : 12. 14.(월) 10:00 ~ 12. 27.(일)",
    "2026-11-30"
  );

  assert.equal(result.startsAt, "2026-12-14T10:00:00+09:00");
  assert.equal(result.deadline, "2026-12-27T23:59:00+09:00");
  assert.ok(result.reviewNotes.includes("시각 없음 → 23:59로 둠"));
  assert.ok(
    result.reviewNotes.some(note => note.includes("연도 추정"))
  );
});

test("날짜: ※ 문구에 날짜나 시각이 있으면 그 줄을 마감으로 읽지 않음", () => {
  for (const aside of [
    "※ 2차 접수 12. 9(수)까지",
    "※ 마지막 날은 12:00 마감",
    "※ 12월 9일 추가 모집",
  ]) {
    assert.equal(
      extractReviewableDeadline(
        "3. 신청기간: 2026. 11. 27(금) ~ 2026. 12. 2(수) 15:00 " + aside,
        "2026-11-26"
      ),
      null,
      aside
    );
  }
});

test("날짜: 번호 붙은 마감 줄이 해석되지 않으면 다른 줄로 대신 확정하지 않음", () => {
  const raw = [
    "2. 신청기간: 2026. 11. 26(목) ~ 2026. 12. 2(수) 15:00",
    "3. 제출 마감: 추후 공지",
  ].join("\n");

  assert.equal(extractReviewableDeadline(raw, "2026-11-26"), null);
});

test("날짜: 근로장학 공지 모양 전체가 초안으로 살아남고 ※ 문구를 그대로 옮김", () => {
  const raw = [
    "[서울] 시험용 국가근로 장학생 모집 안내",
    "작성자 장학팀 조회수 177 등록일 2026.11.26",
    "",
    "2. 신청방법: 첨부된 지원서 작성후 이메일 혹은 방문 제출",
    REDACTED_LINE,
    "- 방문제출: 국제학사 121호 장학팀",
    WORK_STUDY_LINE,
    "7. 문의처",
    REDACTED_LINE,
  ].join("\n");

  const extracted = {
    title: { value: raw.split("\n")[0], evidence: raw.split("\n")[0] },
    dept: { value: "장학팀", evidence: "작성자 장학팀 조회수 177 등록일 2026.11.26" },
    category: { value: "scholarship", evidence: raw.split("\n")[0] },
    // 11/30에 실제로 본 깨진 형식. 시작 시각 00:00은 원문에 없다.
    startsAt: { value: "2026. 11. 26T00:00:00+09:00", evidence: WORK_STUDY_LINE },
    deadline: { value: "2026. 12. 2T15:00:00+09:00", evidence: WORK_STUDY_LINE },
  };

  const result = validateHcx007Draft(raw, extracted, URL_OK, {
    publishedAt: "2026-11-26",
    knownDepts: ["장학팀"],
  });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.draft.deadline, "2026-12-02T15:00:00+09:00");
  // AI가 지어낸 시작 시각은 쓰지 않는다.
  assert.equal(result.draft.startsAt, null);
  assert.equal(result.draft.dept.ko, "장학팀");
  assert.equal(result.evidence.deadline, WORK_STUDY_LINE);
  assert.ok(
    result.reviewNotes.includes("시작 시각 없음 → startsAt 비워 둠")
  );
  assert.deepEqual(result.extraNotes, [
    "마감 줄의 ※ 문구(원문 그대로): ※ 선발 완료시 마감",
  ]);
  assert.equal(Object.hasOwn(result.draft, "checked"), false);
});

test("날짜: 날짜 없는 ※ 문구는 '복수 마감 문장'으로 세지 않음", () => {
  const raw = [
    ...HEADER,
    DEADLINE_LINE,
    "접수처 운영: 09:00~17:00 ※ 선발 완료시 마감",
  ].join("\n");

  const result = validateHcx007Draft(
    raw, extractedFor(), URL_OK, { knownDepts: [] }
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.draft.deadline, DEADLINE);
});

test("날짜: 날짜가 있는 ※ 마감 문구는 지금처럼 '복수 마감 문장'으로 버림", () => {
  const raw = [
    ...HEADER,
    DEADLINE_LINE,
    "접수처 운영: 09:00~17:00 ※ 2차 마감 12. 9(수) 17:00",
  ].join("\n");

  const result = validateHcx007Draft(
    raw, extractedFor(), URL_OK, { knownDepts: [] }
  );

  assert.equal(result.ok, false);
  assert.equal(result.reason, "복수 마감 문장: 원문 확인 필요");
});

test("AI 날짜 형식: 구분자와 자릿수만 고치고 숫자는 그대로", () => {
  assert.equal(
    normalizeAiDate("2026. 12. 2T15:00:00+09:00"),
    "2026-12-02T15:00:00+09:00"
  );
  assert.equal(
    normalizeAiDate("2026.11.26T9:00+09:00"),
    "2026-11-26T09:00:00+09:00"
  );
  assert.equal(
    normalizeAiDate("2026-12-02T15:00:00+09:00"),
    "2026-12-02T15:00:00+09:00"
  );

  // 모양이 다르면 손대지 않는다(뒤 검사에서 걸러짐).
  for (const value of ["12월 2일 15시", "2026-12-02", "", null]) {
    assert.equal(normalizeAiDate(value), value);
  }
});

test("AI 날짜 형식: 응답을 읽을 때 날짜 칸에만 적용", () => {
  const content = {
    title: { value: "2026. 12. 2T15:00:00+09:00", evidence: "a" },
    dept: { value: "학생지원팀", evidence: "b" },
    category: { value: "scholarship", evidence: "c" },
    startsAt: { value: "", evidence: "" },
    deadline: { value: "2026. 12. 2T15:00:00+09:00", evidence: "d" },
  };

  const parsed = parseNoticeResponse({
    status: { code: "20000" },
    result: {
      message: { content: JSON.stringify(content) },
      finishReason: "stop",
    },
  });

  assert.equal(parsed.deadline.value, "2026-12-02T15:00:00+09:00");
  assert.equal(parsed.title.value, "2026. 12. 2T15:00:00+09:00");
  assert.equal(parsed.startsAt.value, null);
});

// ───────────── D. 완화하지 않은 검사 ─────────────

test("유지: 형식만 다른 AI 날짜라도 원문과 다르면 버림", () => {
  const raw = [...HEADER, DEADLINE_LINE].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor({
      deadline: {
        value: normalizeAiDate("2026. 12. 1T17:00:00+09:00"),
        evidence: DEADLINE_LINE,
      },
    }),
    URL_OK,
    { knownDepts: [] }
  );

  assert.equal(result.ok, false);
  assert.equal(result.reason, "AI 마감 일시와 원문 마감 일시 불일치");
});

test("유지: 원문에 없는 제목은 버림", () => {
  const raw = [...HEADER, DEADLINE_LINE].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor({
      title: { value: "원문에 없는 제목", evidence: HEADER[0] },
    }),
    URL_OK,
    { knownDepts: [] }
  );

  assert.equal(result.ok, false);
  assert.equal(result.draft, null);
});

test("유지: 부서가 비어도 초안에 checked는 없음", () => {
  const raw = [...HEADER, DEADLINE_LINE].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor({ dept: { value: "교무처", evidence: "교무처" } }),
    URL_OK,
    { knownDepts: [] }
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.draft.dept.ko, "");
  assert.equal(Object.hasOwn(result.draft, "checked"), false);
  assert.deepEqual(result.extraNotes, ["부서 수동 입력 필요"]);
});

test("개인정보: 콜론 없는 사람 이름 표시도 사전에 차단", () => {
  for (const raw of [
    "담당자 홍길동",
    "작성자 홍길동 조회수 10",
    "문의자 홍길동",
    "담당교수 홍길동",
    "작성자 남지원",
    "작성자 유지원",
    "성명 홍길동",
    "이름 홍길동",
  ]) {
    assert.equal(hasPrivateNoticeInfo(raw), true, raw);

    assert.throws(
      () => buildNoticeRequest(raw),
      /개인정보 의심 표현/
    );
  }
});

test("개인정보: 정상 게시판 작성자 부서명 유지", () => {
  for (const raw of [
    "작성자 장학팀 조회수 10",
    "작성자 국제학사 조회수 10",
    "작성자 학생지원팀 조회수 10",
    "담당부서: 학생지원팀",
    "문의처: 교무처",
  ]) {
    assert.equal(hasPrivateNoticeInfo(raw), false, raw);
    assert.doesNotThrow(() => buildNoticeRequest(raw));
  }
});

test("날짜: 해석되지 않은 명시 기간이 있으면 다른 마감으로 확정하지 않음", () => {
  for (const extraLine of [
    "2. 신청기간: 추후 공지",
    "2. 접수기간: 추후 공지",
    "2. 제출기간: 추후 공지",
    "2. 신청기간: 미정",
    "2. 신청기간: 2026. 11. 31.",
    "2. 신청기간: 2026. 11. 30. ※ 12월 2일 추가 접수",
  ]) {
    const raw = [
      ...HEADER,
      DEADLINE_LINE,
      extraLine
    ].join("\n");

    assert.equal(
      extractReviewableDeadline(raw, "2026-11-26"),
      null,
      extraLine
    );

    const result = validateHcx007Draft(
      raw,
      extractedFor(),
      URL_OK,
      {
        publishedAt: "2026-11-26",
        knownDepts: []
      }
    );

    assert.equal(result.ok, false, extraLine);
    assert.equal(result.draft, null, extraLine);
  }
});

test("날짜: 단독 마감과 신청기간의 날짜가 충돌하면 폐기", () => {
  const raw = [
    ...HEADER,
    DEADLINE_LINE,
    "2. 신청기간: 2026. 12. 2.(수) 15:00"
  ].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor(),
    URL_OK,
    {
      publishedAt: "2026-11-26",
      knownDepts: []
    }
  );

  assert.equal(result.ok, false);
  assert.equal(result.draft, null);
});

test("날짜: 일반 운영시간은 별도 신청 마감으로 취급하지 않음", () => {
  const raw = [
    ...HEADER,
    DEADLINE_LINE,
    "접수처 운영시간: 09:00~17:00"
  ].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor(),
    URL_OK,
    {
      publishedAt: "2026-11-26",
      knownDepts: []
    }
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.draft.deadline, DEADLINE);
  assert.equal(Object.hasOwn(result.draft, "checked"), false);
});

test("날짜: 정상 단독 마감은 기존과 동일하게 허용", () => {
  const raw = [...HEADER, DEADLINE_LINE].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor(),
    URL_OK,
    { knownDepts: [] }
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.draft.deadline, DEADLINE);
  assert.equal(result.evidence.deadline, DEADLINE_LINE);
  assert.equal(Object.hasOwn(result.draft, "checked"), false);
});

test("개인정보: 정상 작성자 부서명의 콜론 표기 유지", () => {
  for (const name of [
    "장학팀", "교무처", "학생과", "행정실"
  ]) {
    for (const separator of [" ", ": ", "： "]) {
      const raw = `작성자${separator}${name}`;

      assert.equal(
        hasPrivateNoticeInfo(raw),
        false,
        raw
      );
    }
  }
});

test("개인정보: 줄바꿈 및 콜론이 있는 이름 표시 차단", () => {
  for (const raw of [
    "담당자\n홍길동",
    "작성자\n남지원",
    "작성자: 남지원",
    "담당자:\n홍길동",
    "문의자\t홍길동"
  ]) {
    assert.equal(
      hasPrivateNoticeInfo(raw),
      true,
      raw
    );

    assert.throws(
      () => buildNoticeRequest(raw),
      /개인정보 의심 표현/
    );
  }
});

test("날짜: 한글 목록 번호 및 콜론 없는 미정 기간 차단", () => {
  for (const extraLine of [
    "가. 신청기간: 추후 공지",
    "나) 접수기간: 미정",
    "신청기간 추후 공지",
    "신청 기간 미정",
    "접수기간 별도 공지",
    "제출기간 추후 안내"
  ]) {
    const raw = [
      ...HEADER,
      DEADLINE_LINE,
      extraLine
    ].join("\n");

    assert.equal(
      extractReviewableDeadline(raw, "2026-11-26"),
      null,
      extraLine
    );

    const result = validateHcx007Draft(
      raw,
      extractedFor(),
      URL_OK,
      {
        publishedAt: "2026-11-26",
        knownDepts: []
      }
    );

    assert.equal(result.ok, false, extraLine);
    assert.equal(result.draft, null);
  }
});

test("날짜: 동일 마감 중복의 기존 보수적 처리 유지", () => {
  const raw = [
    ...HEADER,
    DEADLINE_LINE,
    "신청기간: 2026. 11. 30.(월) 17:00"
  ].join("\n");

  const result = validateHcx007Draft(
    raw,
    extractedFor(),
    URL_OK,
    { knownDepts: [] }
  );

  assert.equal(result.ok, false);
});
