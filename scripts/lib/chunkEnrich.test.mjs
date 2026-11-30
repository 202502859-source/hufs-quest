// 조각 보강 순수 함수 테스트. API를 부르지 않습니다(npm test).
import test from "node:test";
import assert from "node:assert/strict";
import {
  ENRICH_SCHEMA,
  buildEnrichRequest,
  parseEnrichResponse,
  numberTokens,
  unsupportedNumbers,
  unsupportedTimeWords,
  overlapWords,
  isUnrelated,
  privacyHits,
  checkEnrichment,
  embeddingInput,
  enrichChunk,
  enrichStats,
} from "./chunkEnrich.mjs";

const CHUNK = {
  id: "t-01",
  title: "이중전공",
  section: "신청기간 및 방법",
  text: "[이중전공 > 신청기간 및 방법]\n1학년 과정 종료전에 학교 홈페이지 종합정보시스템에서 신청. 배정 기준은 34학점이며 문의는 02-2173-2114.",
};
const GOOD = {
  questions: ["이중전공 언제 신청해?", "이중전공 신청 어디서 해?", "이중전공 배정 기준 학점이 몇이야?", "이중전공 신청 기간", "이중전공 배정 기준 학점"],
  keywords: ["이중전공", "이중", "복수전공", "신청기간", "종합정보시스템"],
  summary: "이중전공은 1학년 과정 종료 전에 종합정보시스템에서 신청한다.",
};
// 모델 응답 모양(구어체 3 · 검색어 2를 따로 받음)으로 바꿔 감쌉니다.
const response = ({ questions, ...rest }, extra = {}) => {
  const split = Array.isArray(questions)
    ? { spokenQuestions: questions.slice(0, 3), searchPhrases: questions.slice(3) }
    : { spokenQuestions: questions, searchPhrases: [] };
  return {
    status: { code: "20000" },
    result: { message: { content: JSON.stringify({ ...split, ...rest }) }, finishReason: "stop", usage: { promptTokens: 10, completionTokens: 5 }, ...extra },
  };
};

test("응답 읽기: 구어체 3 · 검색어 2를 questions 5개로 합치고, 개수가 틀리면 빈 목록(형식 탈락)", () => {
  const out = parseEnrichResponse(response(GOOD));
  assert.deepEqual(out.questions, GOOD.questions);
  const short = parseEnrichResponse(response({ ...GOOD, questions: GOOD.questions.slice(0, 4) }));
  assert.deepEqual(short.questions, []);
  assert.deepEqual(checkEnrichment(CHUNK, short).reasons.map((r) => r.kind), ["형식"]);
});

test("요청: HCX-007 Structured Outputs 형식 · 추론 끔 · 시스템 메시지 1개", () => {
  const req = buildEnrichRequest(CHUNK);
  assert.equal(req.responseFormat.type, "json");
  assert.equal(req.responseFormat.schema, ENRICH_SCHEMA);
  assert.deepEqual(req.thinking, { effort: "none" });
  assert.equal(req.messages.filter((m) => m.role === "system").length, 1);
  assert.ok(req.messages[1].content.includes(CHUNK.text));
  assert.ok(req.maxCompletionTokens > 0 && req.maxCompletionTokens <= 32768);
  assert.equal("maxTokens" in req, false);
});

test("요청: 재생성이면 탈락 이유를 덧붙이고 seed가 달라진다", () => {
  const first = buildEnrichRequest(CHUNK);
  const again = buildEnrichRequest(CHUNK, { retryReasons: ["원문에 없는 숫자: 99"] });
  assert.ok(again.messages[1].content.includes("원문에 없는 숫자: 99"));
  assert.notEqual(first.seed, again.seed);
});

test("요청: 빈 원문은 거절", () => {
  assert.throws(() => buildEnrichRequest({ text: " " }), /비어/);
});

test("응답 읽기: 정상 · 공백 정리", () => {
  const out = parseEnrichResponse(response({ ...GOOD, summary: "  두  줄\n요약 " }));
  assert.equal(out.summary, "두 줄 요약");
  assert.equal(out.questions.length, 5);
});

test("응답 읽기: 상태 오류 · 잘림 · JSON 아님 · 형식 오류는 예외", () => {
  assert.throws(() => parseEnrichResponse({ status: { code: "40000" } }), /상태 오류/);
  assert.throws(() => parseEnrichResponse(response(GOOD, { finishReason: "length" })), /잘렸/);
  assert.throws(() => parseEnrichResponse({ status: { code: "20000" }, result: { message: { content: "{" } } }), /파싱/);
  assert.throws(() => parseEnrichResponse(response({ ...GOOD, questions: "하나" })), /questions/);
  assert.throws(() => parseEnrichResponse(response({ ...GOOD, keywords: [1] })), /keywords/);
});

test("숫자 토큰: 날짜 · 소수 · 전화번호를 덩어리로, 앞의 0은 뗌", () => {
  assert.deepEqual(numberTokens("2026.03.02"), ["2026", "3", "2"]);
  assert.deepEqual(numberTokens("1.75 미만"), ["1", "75"]);
  assert.deepEqual(numberTokens("02-2173-2114"), ["02-2173-2114"]);
  assert.deepEqual(numberTokens("내선 2173-2114, 3층"), ["2173-2114", "3"]);
  assert.deepEqual(numberTokens("숫자 없음"), []);
});

test("원문에 없는 숫자: 부분 문자열은 인정하지 않는다", () => {
  assert.deepEqual(unsupportedNumbers("3학점", "34학점"), ["3"]);
  assert.deepEqual(unsupportedNumbers("34학점", "34학점"), []);
  assert.deepEqual(unsupportedNumbers("3월 2일 개강", "2027.03.02 개강"), []);
  assert.deepEqual(unsupportedNumbers("25학번", "2025학번"), ["25"]);
  // 전화번호 속 숫자는 다른 숫자의 근거가 되지 않고, 전화번호는 통째로 같아야 한다
  assert.deepEqual(unsupportedNumbers("2학년", "문의 02-2173-2114"), ["2"]);
  assert.deepEqual(unsupportedNumbers("02-2173-2115", "문의 02-2173-2114"), ["02-2173-2115"]);
  assert.deepEqual(unsupportedNumbers("02-2173-2114", "문의 02-2173-2114"), []);
});

test("원문에 없는 시기 표현", () => {
  assert.deepEqual(unsupportedTimeWords("12월 초순에 신청", "12월초 ~ 12월말"), ["초순"]);
  assert.deepEqual(unsupportedTimeWords("12월말까지", "12월초 ~ 12월말"), []);
});

test("겹침: 조사 · 어미가 달라도 앞 2글자로 겹침을 센다", () => {
  assert.deepEqual(overlapWords("이중전공은 언제 신청해?", CHUNK.text), { words: 2, hit: 2 });
  assert.equal(isUnrelated("이중전공 언제 신청해?", CHUNK.text), false);
  assert.equal(isUnrelated("기숙사 식당 메뉴 뭐야?", CHUNK.text), true);
  assert.equal(isUnrelated("언제 해?", CHUNK.text), true); // 뜻 있는 낱말이 없음
  // 바꿔 말한 정상 질문(낱말 1개만 겹침)은 무관이 아니다
  assert.equal(isUnrelated("이중전공 지원 시기 알려줘", CHUNK.text), false);
  // 영문 · 기호 1글자 등급도 낱말로 센다
  assert.equal(isUnrelated("A+는 몇 점이야?", "성적은 A+(4.5), A0(4.0)"), false);
});

test("개인정보: 휴대전화 · 이메일 · 이름 의심 표현", () => {
  assert.deepEqual(privacyHits("문의 010-1234-5678"), ["휴대전화 번호"]);
  assert.deepEqual(privacyHits("메일 abc@hufs.ac.kr"), ["이메일 주소"]);
  assert.deepEqual(privacyHits("담당자: 홍길동"), ["사람 이름 의심 표현"]);
  assert.deepEqual(privacyHits("홍길동 교수님께 문의"), ["사람 이름 의심 표현"]);
  assert.deepEqual(privacyHits("지도교수 상담은 어디서 해?"), []);
  assert.deepEqual(privacyHits("대표 전화 02-2173-2114"), []);
});

test("검사: 정상 보강은 통과", () => {
  assert.deepEqual(checkEnrichment(CHUNK, GOOD), { ok: true, reasons: [] });
});

test("검사: 원문에 없는 숫자가 질문 · 핵심어 · 요약 어디에 있어도 탈락", () => {
  for (const bad of [
    { ...GOOD, questions: [...GOOD.questions.slice(0, 4), "이중전공 배정 기준 42학점"] },
    { ...GOOD, keywords: [...GOOD.keywords.slice(0, 4), "36학점"] },
    { ...GOOD, summary: "이중전공은 2학년 과정 종료 전에 신청한다." },
  ]) {
    const out = checkEnrichment(CHUNK, bad);
    assert.equal(out.ok, false);
    assert.ok(out.reasons.some((r) => r.kind === "원문에 없는 숫자"));
  }
});

test("검사: 개수 · 중복 · 무관한 질문 · 개인정보 탈락", () => {
  const kinds = (e) => checkEnrichment(CHUNK, e).reasons.map((r) => r.kind);
  assert.ok(kinds({ ...GOOD, questions: GOOD.questions.slice(0, 4) }).includes("형식"));
  assert.ok(kinds({ ...GOOD, keywords: ["이중전공"] }).includes("형식"));
  assert.ok(kinds({ ...GOOD, questions: [GOOD.questions[0], GOOD.questions[0] + " ", ...GOOD.questions.slice(2)] }).includes("형식"));
  assert.ok(kinds({ ...GOOD, questions: [...GOOD.questions.slice(0, 4), "기숙사 식당 메뉴 뭐야?"] }).includes("원문과 무관한 질문"));
  assert.ok(kinds({ ...GOOD, summary: "문의는 010-1234-5678" }).includes("개인정보"));
  assert.ok(kinds({ ...GOOD, summary: "" }).includes("형식"));
  // 4~5번째(검색어 꼴)에 물음표가 있으면 탈락
  assert.deepEqual(kinds({ ...GOOD, questions: [...GOOD.questions.slice(0, 4), "이중전공 배정 기준 학점은?"] }), ["형식"]);
});

test("임베딩 입력: 원문이 맨 앞, 보강이 뒤. 보강이 없으면 원문만", () => {
  const withEnrich = embeddingInput({ ...CHUNK, enrich: GOOD });
  assert.ok(withEnrich.startsWith(CHUNK.text));
  assert.ok(withEnrich.includes("- 이중전공 언제 신청해?"));
  assert.ok(withEnrich.includes("핵심어: 이중전공, 이중, 복수전공"));
  assert.ok(withEnrich.includes(`요약: ${GOOD.summary}`));
  assert.equal(embeddingInput({ ...CHUNK, enrich: null }), CHUNK.text);
});

test("흐름: 첫 결과가 통과하면 1번만 부른다", async () => {
  let n = 0;
  const out = await enrichChunk(CHUNK, async () => ({ enrichment: GOOD, usage: { promptTokens: 1, completionTokens: 1 }, n: ++n }));
  assert.equal(out.calls, 1);
  assert.equal(out.chunk.enrichStatus, "ok");
  assert.equal(out.chunk.text, CHUNK.text);
  assert.deepEqual(out.chunk.enrich, GOOD);
});

test("흐름: 탈락하면 이유를 넘겨 1번 다시 만들고, 통과하면 ok-retry", async () => {
  const seen = [];
  const bad = { ...GOOD, summary: "이중전공은 99학점이 필요하다." };
  const out = await enrichChunk(CHUNK, async (_c, { retryReasons }) => {
    seen.push(retryReasons);
    return { enrichment: seen.length === 1 ? bad : GOOD, usage: null };
  });
  assert.equal(out.calls, 2);
  assert.equal(out.chunk.enrichStatus, "ok-retry");
  assert.deepEqual(seen[0], []);
  assert.ok(seen[1][0].includes("99"));
});

test("흐름: 두 번 다 탈락하면 보강 없이 원문만(이유 기록), 3번째는 부르지 않는다", async () => {
  let n = 0;
  const bad = { ...GOOD, summary: "이중전공은 99학점이 필요하다." };
  const out = await enrichChunk(CHUNK, async () => ({ enrichment: (n++, bad), usage: null }));
  assert.equal(n, 2);
  assert.equal(out.chunk.enrich, null);
  assert.equal(out.chunk.enrichStatus, "rejected");
  assert.deepEqual(out.chunk.enrichReasons, ["원문에 없는 숫자"]);
  assert.equal(embeddingInput(out.chunk), CHUNK.text);
});

test("통계: 상태별 · 탈락 이유별 개수", () => {
  const stats = enrichStats([
    { enrichStatus: "ok" },
    { enrichStatus: "ok-retry", enrichReasons: ["형식"] },
    { enrichStatus: "rejected", enrichReasons: ["원문에 없는 숫자", "원문에 없는 숫자", "개인정보"] },
  ]);
  assert.deepEqual(stats, { total: 3, status: { ok: 1, "ok-retry": 1, rejected: 1 }, rejectReasons: { "원문에 없는 숫자": 1, 개인정보: 1 } });
});

// ── 11/30 확인 2 뒤 추가: 줄임말 · 검색어 꼴의 제도 이름 · 캠퍼스
import { abbreviationProblems, nameCandidates, hasName, chunkAbbreviations, withAbbreviationKeywords } from "./chunkEnrich.mjs";

const GOOD2 = { ...GOOD, keywords: ["이중전공", "이중", "신청기간", "종합정보시스템", "배정 기준"] };

test("줄임말: 제목 · 소제목이 그 제도면 코드가 핵심어에 줄임말을 붙인다(모델에 맡기지 않음)", () => {
  assert.deepEqual(chunkAbbreviations(CHUNK).map((a) => a.short), ["이중"]);
  assert.deepEqual(chunkAbbreviations({ title: "조기졸업", section: "신청자격" }), []);
  // 이미 있으면 그대로
  assert.deepEqual(withAbbreviationKeywords(CHUNK, GOOD2), { enrichment: GOOD2, added: [] });
  // 없으면 뒤에 붙임
  const five = { ...GOOD2, keywords: ["이중전공", "신청기간", "종합정보시스템", "배정", "학점"] };
  assert.deepEqual(withAbbreviationKeywords(CHUNK, five).enrichment.keywords, [...five.keywords, "이중"]);
  // 8개가 찼으면 마지막 것을 바꿔 8개를 넘지 않음
  const eight = { ...GOOD2, keywords: ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"] };
  const out = withAbbreviationKeywords(CHUNK, eight);
  assert.deepEqual(out.enrichment.keywords, ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "이중"]);
  assert.deepEqual(out.added, ["이중"]);
  // 관련 없는 조각에는 붙이지 않음
  assert.deepEqual(withAbbreviationKeywords({ title: "조기졸업", section: "" }, five).added, []);
});

test("요청: 줄임말 제도 조각이면 조각별 줄임말 안내가 붙는다", () => {
  assert.ok(buildEnrichRequest(CHUNK).messages[1].content.includes('줄임말 "이중"'));
  assert.equal(buildEnrichRequest({ title: "조기졸업", section: "신청자격", text: "조기졸업 신청자격" }).messages[1].content.includes("줄임말 안내"), false);
});

test("흐름: 모델이 줄임말 핵심어를 빠뜨려도 코드가 붙여 통과한다", async () => {
  const noAbbr = { ...GOOD2, keywords: ["이중전공", "신청기간", "종합정보시스템", "배정", "학점"] };
  const out = await enrichChunk(CHUNK, async () => ({ enrichment: noAbbr, usage: null }));
  assert.equal(out.chunk.enrichStatus, "ok");
  assert.ok(out.chunk.enrich.keywords.includes("이중"));
});

test("줄임말: 금지 목록과 조각과 관련 없는 줄임말은 탈락", () => {
  assert.ok(abbreviationProblems(CHUNK, { ...GOOD2, questions: ["복전 언제 신청해?", ...GOOD2.questions.slice(1)] })[0].includes("금지"));
  assert.ok(abbreviationProblems(CHUNK, { ...GOOD2, questions: ["이전 신청 언제 해?", ...GOOD2.questions.slice(1)] })[0].includes("금지"));
  assert.deepEqual(abbreviationProblems(CHUNK, { ...GOOD2, questions: ["학고 받으면 이중전공 못 해?", ...GOOD2.questions.slice(1)] }), ['조각과 관련 없는 줄임말 "학고"을 씀']);
  // 평범한 낱말로 쓴 "이전" · "수신"은 금지가 아니다
  assert.deepEqual(abbreviationProblems(CHUNK, { ...GOOD2, summary: "이중전공은 1학년 과정 종료 이전에 신청한다." }), []);
  // 줄임말을 질문에 써도 원문에 정식 이름이 있으면 통과
  assert.deepEqual(abbreviationProblems(CHUNK, { ...GOOD2, questions: ["이중 언제 신청해?", ...GOOD2.questions.slice(1)] }), []);
});

test("제도 · 부서 이름 후보: 제목 · 소제목 낱말, 약한 말은 제외", () => {
  assert.deepEqual(nameCandidates(CHUNK), ["이중전공", "신청기간", "이중"]);
  assert.deepEqual(nameCandidates({ title: "학군단(ROTC)", section: "자기계발" }), ["학군단", "자기계발"]);
  assert.deepEqual(nameCandidates({ title: "서울", section: "예비군연대" }), ["예비군연대"]);
  // 5글자 이상 낱말은 앞 4글자가 맞으면 인정("교양필수이수학점" → "교양필수 학점")
  const lib = { title: "교양필수이수학점", section: "사범대학" };
  assert.equal(hasName("교양필수 학점 기준", lib), true);
  assert.equal(hasName("사범대학 이수 기준", lib), true);
  assert.equal(hasName("전체 학점 기준", lib), false);
});

test("제도 · 부서 이름 후보: 본문에 나온 부서 이름(…센터 · …학부)도 인정", () => {
  const contact = { title: "융복합소프트웨어전공", section: "문의처", text: "[융복합소프트웨어전공 > 문의처]\n학사종합지원센터: 02-2173-2109" };
  assert.equal(hasName("학사종합지원센터 연락처", contact), true);
  const dir = { title: "서울", section: "일본학대학", text: "[서울 > 일본학대학]\n학 과 | 일본언어문화학부 2293" };
  assert.equal(hasName("일본언어문화학부 전화번호", dir), true);
  assert.equal(hasName("교수실 전화번호", dir), false);
});

test("검색어 꼴에 제도 · 부서 이름이 없으면 탈락, 있으면 통과", () => {
  const rotc = { id: "r", title: "학군단(ROTC)", section: "자기계발", text: "[학군단(ROTC) > 자기계발]\nUN 평화유지군 파병, 대학원 진학 기회 제공" };
  assert.equal(hasName("UN 평화유지군", rotc), false);
  assert.equal(hasName("학군단 UN 평화유지군 지원", rotc), true);
  const e = {
    questions: ["학군단에서 UN 평화유지군 갈 수 있어?", "학군단 대학원 진학 돼?", "학군단 파병 기회 있어?", "UN 평화유지군", "학군단 대학원 진학 기회"],
    keywords: ["학군단", "ROTC", "평화유지군", "대학원", "파병"],
    summary: "학군단은 UN 평화유지군 파병과 대학원 진학 기회를 제공한다.",
  };
  const out = checkEnrichment(rotc, e);
  assert.deepEqual(out.reasons.map((r) => r.kind), ["형식"]);
  assert.ok(out.reasons[0].detail.includes("학군단"));
  assert.equal(checkEnrichment(rotc, { ...e, questions: [...e.questions.slice(0, 3), "학군단 UN 평화유지군 지원", e.questions[4]] }).ok, true);
});

test("캠퍼스: 질문에 '글로벌'이 있으면 탈락", () => {
  const out = checkEnrichment(CHUNK, { ...GOOD2, questions: ["글로벌캠퍼스 이중전공 언제 신청해?", ...GOOD2.questions.slice(1)] });
  assert.deepEqual(out.reasons.map((r) => r.kind), ["캠퍼스"]);
});

test("제도 혼동: 후기 이중전공 조각의 이중전공 질문에는 '후기'가 있어야 한다", () => {
  const late = { id: "l", title: "이중전공", section: "후기 이중전공 > 신청시기", text: "[이중전공 > 후기 이중전공 > 신청시기]\n매년 4월 중 (연1회)" };
  const ok = {
    questions: ["후기 이중전공 신청은 매년 언제 해?", "후기 이중전공 신청은 연 몇 회야?", "후기 이중 신청 시기 알려줘", "후기 이중전공 신청 시기", "후기 이중전공 신청 횟수"],
    keywords: ["후기 이중전공", "신청 시기", "4월", "연1회", "이중"],
    summary: "후기 이중전공은 매년 4월 중 연1회 신청한다.",
  };
  assert.equal(checkEnrichment(late, ok).ok, true);
  const bad = { ...ok, questions: [ok.questions[0], ok.questions[1], "이중 언제 신청해?", ...ok.questions.slice(3)] };
  assert.deepEqual(checkEnrichment(late, bad).reasons.map((r) => r.kind), ["제도 혼동"]);
  // 일반 이중전공 조각에는 적용하지 않는다
  assert.equal(checkEnrichment(CHUNK, GOOD2).ok, true);
});
