// 변형 질문 평가용 채점 함수.
// scripts/eval.mjs의 grade()는 export되어 있지 않고 eval.mjs를 import하면 평가 전체가 실행되므로,
// 같은 논리를 이 파일에 그대로 옮겼습니다(11/30, eval.mjs 319~373행 기준). eval.mjs는 고치지 않았습니다.
// 거절 판정(isRefusal) · core 문항 추가 검사(checkCoreAnswer) · 수강편람 출처 인정(hasAdvancedSource)은 기존 함수를 import해 씁니다.
// eval.mjs의 grade()가 바뀌면 이 파일도 같이 바꿔야 하며, scripts/lib/evalVariantGrade.test.mjs가
// 저장된 eval 결과 파일을 다시 채점해 기록된 결과와 100% 같은지로 어긋남을 잡습니다.
import { isRefusal } from "./evalGrade.mjs";
import { checkCoreAnswer } from "./evalCoreGrade.mjs";
import { hasAdvancedSource } from "./evalAdvancedEvidence.mjs";

// c: 문항(q · pages · must · any · anyOf · mustGroups · mustNot · checkGradeOrder · set · outOfScope …)
// r: 응답({ status, mode, answer, sources: [{ url }] 또는 [url] })
// 반환: { result: "정확" | "거절" | "지어냄" | "(나) 검색 실패" | "(나) 엉뚱한 근거" | "(다) 답변 오류" | "요청 오류", foundSource? }
export function gradeAnswer(c, r, dataset = "original") {
  if (r.status !== 200) {
    return { result: "요청 오류" };
  }
  const answer = String(r.answer ?? "");
  if (c.outOfScope) {
    const refused = isRefusal(answer, r.mode);
    return { result: refused ? "거절" : "지어냄" };
  }

  const normalizedAnswer = answer.replace(/\s+/g, " ");
  // eval.mjs는 응답의 sources({ url })를 보고, 저장된 결과 파일에는 주소 문자열만 남아 있어 둘 다 받습니다.
  const cited = (r.sources || []).map((s) => String((typeof s === "string" ? s : s?.url) ?? ""));
  const foundSource = cited.some((url) =>
    c.pages.some((p) =>
      url.includes(`/${p}/`) || url.includes(`/${p}.`)
    )
  ) || hasAdvancedSource(c, cited, dataset);

  const contentOk =
    (c.must || []).every((w) => answer.includes(w)) &&
    (!c.any || c.any.some((w) => answer.includes(w))) &&
    (c.mustGroups || []).every((group) =>
      group.some((w) => answer.includes(w))
    ) &&
    (c.anyOf || []).every((group) =>
      group.some((w) => answer.includes(w))
    ) &&
    !(c.mustNot || []).some((w) => answer.includes(w)) &&
    (
      !c.checkGradeOrder ||
      (
        /조기졸업[^.!?\n]{0,70}4\.0{1,2}(?!\d)/.test(normalizedAnswer) &&
        /(?:일반졸업|일반\s*졸업|졸업)[^.!?\n]{0,70}2\.0{1,2}(?!\d)/.test(normalizedAnswer)
      )
    );

  const sourceOk =
    !["tricky", "core-1126"].includes(c.set) || foundSource;
  if (r.mode === "none" || !answer) {
    return { result: "(나) 검색 실패", foundSource };
  }
  if (contentOk && sourceOk && checkCoreAnswer(c, answer)) {
    return { result: "정확", foundSource };
  }
  if (!foundSource) {
    return { result: "(나) 엉뚱한 근거", foundSource };
  }
  return { result: "(다) 답변 오류", foundSource };
}

// 정답으로 치는 결과(학사 문항은 "정확", 범위 밖 문항은 "거절").
export function isPass(c, result) {
  return c.outOfScope ? result === "거절" : result === "정확";
}
