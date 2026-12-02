// api/ask.js(읽기만)의 검색 설정을 소스에서 읽어 옵니다.
// 비교 스크립트가 유사도 기준 · 가져오는 조각 수 · 검색어 정리 지시문을 따로 적어 두지 않고 서버 코드의 값을 그대로 쓰게 하려는 것입니다.
// api/ask.js가 이 이름들을 export하지 않아 소스 글자를 읽습니다. 이름이나 모양이 바뀌어 못 읽으면 예외를 던집니다(조용히 옛 값을 쓰지 않음).
// 테스트: scripts/lib/askSettings.test.mjs

function numberConst(source, name) {
  const m = source.match(new RegExp(`^const ${name} = ([0-9][0-9_.]*);`, "m"));
  if (!m) throw new Error(`api/ask.js에서 ${name} 값을 읽지 못했습니다.`);
  return Number(m[1].replace(/_/g, ""));
}

export function readAskSettings(source) {
  const sys = source.match(/^const REWRITE_SYSTEM = \[\n([\s\S]*?)\n\]\.join\(" "\);/m);
  if (!sys) throw new Error("api/ask.js에서 REWRITE_SYSTEM을 읽지 못했습니다.");
  // 배열 안은 문자열 리터럴뿐이어야 합니다(다른 코드가 섞여 있으면 실행하지 않고 멈춤).
  const literals = sys[1].split("\n").map((line) => line.trim()).filter(Boolean);
  if (!literals.every((line) => /^(["'])(?:\\.|(?!\1).)*\1,?$/.test(line))) throw new Error("REWRITE_SYSTEM에 문자열이 아닌 줄이 있습니다.");
  const rewriteSystem = Function(`"use strict"; return [${literals.join("\n")}];`)().join(" ");
  const model = source.match(/^const REWRITE_URL = `\$\{CLOVA_BASE\}\/v3\/chat-completions\/([A-Za-z0-9-]+)`;/m);
  if (!model) throw new Error("api/ask.js에서 검색어 정리 모델을 읽지 못했습니다.");
  return {
    matchCount: numberConst(source, "MATCH_COUNT"),
    minSimilarity: numberConst(source, "MIN_SIMILARITY"),
    similarityGap: numberConst(source, "SIMILARITY_GAP"),
    rewriteMaxTokens: numberConst(source, "REWRITE_MAX_TOKENS"),
    rewriteModel: model[1],
    rewriteSystem,
  };
}

// api/ask.js vectorSearch와 같은 거르기: 1등과 유사도 차이가 gap보다 큰 조각을 빼고 matchCount개까지.
export function applyGap(rows, { similarityGap, matchCount }) {
  const list = Array.isArray(rows) ? rows : [];
  const best = Math.max(0, ...list.map((row) => row.similarity || 0));
  return list.filter((row) => (row.similarity || 0) >= best - similarityGap).slice(0, matchCount);
}

// 조각 id가 문항의 정답 페이지(pages)에 속하는가. id는 "<페이지>-<번호>" 꼴이고, pages는 URL의 페이지 번호나 파일 이름 일부입니다.
export function onPage(doc, pages = []) {
  const url = String(doc?.url ?? "");
  const id = String(doc?.id ?? "");
  return pages.some((p) => url.includes(`/${p}/`) || url.includes(`/${p}.`) || id.startsWith(`${p}-`));
}

// 한 문항 · 한 DB의 검색 요약. lists: 하위 질문별로 기준을 넘은 조각 목록(유사도 순).
// evidenceIds가 있으면(core 문항) 그 조각의 등수, 없으면 정답 페이지 조각 가운데 가장 높은 등수를 씁니다. 못 찾으면 null.
export function summarizeRetrieval(lists, { evidenceIds = [], pages = [] } = {}) {
  const all = lists.flat();
  const unique = [...new Map(all.map((d) => [d.id, d])).values()];
  const rankOf = (match) => {
    const ranks = lists.map((list) => list.findIndex(match)).filter((i) => i >= 0).map((i) => i + 1);
    return ranks.length ? Math.min(...ranks) : null;
  };
  const byId = evidenceIds.length > 0;
  const rank = byId ? rankOf((d) => evidenceIds.includes(d.id)) : rankOf((d) => onPage(d, pages));
  return {
    count: unique.length,
    rank,
    rankBasis: byId ? "조각" : "페이지",
    offTarget: pages.length ? unique.filter((d) => !onPage(d, pages)).length : null,
    ids: lists.map((list) => list.map((d) => d.id)),
  };
}
