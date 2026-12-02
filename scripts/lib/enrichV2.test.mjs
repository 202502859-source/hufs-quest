// 보강 v2(scripts/lib/enrichV2.mjs) 테스트. 네트워크 없이 가짜 조각 · 가짜 생성 함수만 씁니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  searchPhrasesOf, embeddingInputA, embeddingInputB, embeddingInputC,
  mixQuestion, parseMixedResponse, checkMixedQuestion, mixedQuestionFor, buildMixedRequest,
} from "./enrichV2.mjs";

const chunk = {
  id: "t-01", title: "계절학기", section: "수강 안내",
  text: "계절학기는 최대 6학점까지 신청할 수 있다. 수강신청 인원이 30명 미만이면 폐강할 수 있다.",
  enrich: {
    questions: ["계절 몇 학점까지 들어?", "계절학기 폐강 기준이 뭐야?", "계절학기 신청 언제 해?", "계절학기 수강 학점", "계절학기 폐강 기준"],
    keywords: ["계절학기", "계절", "폐강", "최대 학점", "수강신청"],
    summary: "계절학기는 최대 6학점까지 들을 수 있고 30명 미만이면 폐강할 수 있다.",
  },
};
const raw = { ...chunk, enrich: null };

test("임베딩 입력: A는 예상 질문 5개, B는 검색어 꼴 2개만, C는 B + 영어 섞인 질문", () => {
  assert.deepEqual(searchPhrasesOf(chunk.enrich), ["계절학기 수강 학점", "계절학기 폐강 기준"]);
  const a = embeddingInputA(chunk);
  const b = embeddingInputB(chunk);
  assert.ok(a.includes("계절 몇 학점까지 들어?"));
  assert.ok(!b.includes("계절 몇 학점까지 들어?")); // 구어체 질문은 B에서 뺌
  assert.ok(b.startsWith(chunk.text) && b.includes("요약:") && b.includes("핵심어:") && b.includes("- 계절학기 폐강 기준"));
  assert.ok(b.length < a.length);
  assert.equal(embeddingInputC(chunk, null), b);
  assert.equal(embeddingInputC(chunk, "summer session 몇 학점까지 들어?"), `${b}\n- summer session 몇 학점까지 들어?`);
  // 보강이 없는(v1 검사 탈락) 조각: A · B는 원문만, C는 질문이 있으면 붙임
  assert.equal(embeddingInputA(raw), raw.text);
  assert.equal(embeddingInputB(raw), raw.text);
  assert.equal(embeddingInputC(raw, "x?"), `${raw.text}\n\n예상 질문:\n- x?`);
});

test("mixQuestion: koreanTerm을 englishTerm으로 바꾸고, 못 바꾸면 null", () => {
  assert.equal(mixQuestion({ koreanQuestion: "계절학기 폐강 기준이 뭐야?", koreanTerm: "계절학기", englishTerm: "summer session" }), "summer session 폐강 기준이 뭐야?");
  assert.equal(mixQuestion({ koreanQuestion: "계절학기 폐강 기준이 뭐야?", koreanTerm: "여름학기", englishTerm: "summer session" }), null);
  assert.equal(mixQuestion({ koreanQuestion: "계절학기 폐강 기준이 뭐야?", koreanTerm: "계절학기", englishTerm: "계절" }), null);
});

test("parseMixedResponse: 형식이 어긋나면 예외", () => {
  const ok = { status: { code: "20000" }, result: { finishReason: "stop", message: { content: JSON.stringify({ koreanQuestion: "계절학기 폐강 기준이 뭐야?", koreanTerm: "계절학기", englishTerm: "summer session" }) } } };
  assert.equal(parseMixedResponse(ok).question, "summer session 폐강 기준이 뭐야?");
  assert.throws(() => parseMixedResponse({ status: { code: "40000" } }));
  assert.throws(() => parseMixedResponse({ status: { code: "20000" }, result: { message: { content: "{}" } } }));
});

test("checkMixedQuestion: 모든 조각에 같은 규칙(영어 · 한국어 · 원문 겹침 · 숫자 · 금지 줄임말)", () => {
  assert.deepEqual(checkMixedQuestion(chunk, "summer session 폐강 기준이 뭐야?"), []);
  assert.ok(checkMixedQuestion(chunk, "계절학기 폐강 기준이 뭐야?").some((r) => r.includes("영어 단어가 없음")));
  assert.ok(checkMixedQuestion(chunk, "summer session 폐강 기준이 뭐야").some((r) => r.includes("물음표")));
  assert.ok(checkMixedQuestion(chunk, "summer session 9학점까지 폐강 안 돼?").some((r) => r.includes("원문에 없는 숫자")));
  assert.ok(checkMixedQuestion(chunk, "What is the summer session cancel rule for 폐강?").some((r) => r.includes("영어 비중")));
  assert.ok(checkMixedQuestion(chunk, "summer session 복전 기준이 뭐야?").some((r) => r.includes("금지 줄임말")));
  assert.ok(checkMixedQuestion(chunk, "summer session 이전 기준이 뭐야?").some((r) => r.includes("금지 줄임말")));
  assert.ok(checkMixedQuestion(chunk, "summer session 글로벌 기준이 뭐야?").some((r) => r.includes("글로벌")));
  assert.ok(checkMixedQuestion(chunk, "dormitory 식당 메뉴 뭐야?").some((r) => r.includes("겹치는")));
  assert.ok(checkMixedQuestion(chunk, null)[0].includes("koreanTerm"));
});

test("mixedQuestionFor: 탈락하면 이유를 알려 1번 다시, 그래도 탈락이면 null", async () => {
  const seen = [];
  const answers = [null, "summer session 폐강 기준이 뭐야?"];
  const r = await mixedQuestionFor(chunk, async (c, { retryReasons }) => { seen.push(retryReasons); return { question: answers.shift(), raw: {} }; });
  assert.equal(r.status, "ok-retry");
  assert.equal(r.calls, 2);
  assert.equal(seen[0].length, 0);
  assert.ok(seen[1][0].includes("koreanTerm"));
  const bad = await mixedQuestionFor(chunk, async () => ({ question: "계절학기 뭐야?", raw: { k: 1 } }));
  assert.equal(bad.status, "rejected");
  assert.equal(bad.question, null);
  assert.deepEqual(bad.raw, { k: 1 });
});

test("buildMixedRequest: 지시문에 eval 문항 문장이 없고 예시는 무관한 주제(학생증 · 등록금)만", () => {
  const req = buildMixedRequest(chunk);
  const system = req.messages[0].content;
  assert.ok(system.includes("학생증") && system.includes("등록금"));
  for (const word of ["double major", "이중전공", "summer session", "계절학기", "국가장학금", "졸업학점"]) assert.ok(!system.includes(word), word);
  assert.equal(req.thinking.effort, "none");
  assert.equal(req.seed, 1201);
  assert.equal(buildMixedRequest(chunk, { retryReasons: ["x"] }).seed, 1202);
});
