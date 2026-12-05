/*
 * 글로벌캠퍼스 안내(12/2, PM 결정: 이종헌)
 *
 * 검색 DB에는 글로벌캠퍼스 전용 조각이 없습니다(collect가 [글로벌] 조각을 뺌, 11/20). 그래서 "졸업학점" 질문에
 * AI가 "글로벌캠퍼스는 별도 확인, 담당 부서 문의" 같은 근거 없는 문장을 붙였습니다. 글로벌 자료는 넣지 않고(PM 결정),
 * 정해진 안내 문장 + 학교 페이지 링크로 처리합니다. api/ask.js는 아래 두 함수만 부릅니다.
 *
 * 1. 질문에 글로벌캠퍼스가 있고 서울은 없으면: AI 답 대신 안내만(globalOnlyNotice → ask.js mode "campus").
 *    서울 숫자를 글로벌 답처럼 보여 주지 않습니다. AI 답변 호출을 하지 않으므로 캐시 · 검색 경험치 대상도 아닙니다.
 * 2. 근거 조각 어디에도 글로벌캠퍼스 내용이 없는데 AI 답에 글로벌캠퍼스 문장이 있으면: 그 문장(쉼표로 이어진 부분이면
 *    그 부분)을 지우고 답 끝에 안내. 질문에 서울 · 글로벌이 둘 다 있으면 서울 답 + 안내(applyCampusNotice).
 * 3. 근거 조각에 글로벌캠퍼스 내용이 실제로 있으면(예: 증명서 발급 장소) 지금 그대로.
 * 4. (12/3) 질문에 캠퍼스가 없고 쓴 근거에 [서울] 표시 조각이 있으면(그 페이지에 캠퍼스별 기준이 따로 있음) AI가 서울만
 *    말했어도 답 끝에 안내 + 링크를 항상 붙입니다("졸업이수학점 알려줘"). 이미 붙어 있으면 중복 없이. 서울 전용 이름의
 *    페이지(GLOBAL HALL(서울) 등)와 [서울] 표시가 없는 근거에는 붙이지 않습니다(applyCampusNotice).
 *    (12/5) 제목에 '서울캠퍼스'가 들어간 서울 전용 문서(수강편람 · 서울캠퍼스 건물 안내 등)도 같은 문서에 글로벌 기준이 없어 붙이지 않습니다.
 *
 * 안내 링크 페이지: 쓴 근거 중 [서울] 표시 조각의 페이지(같은 페이지에 글로벌 내용이 있음), 없으면 가장 관련 높은 근거 페이지.
 * 링크는 출처 목록 맨 위 한 줄({ title, url, campus: true })로 돌려주고, 화면(src/scenes/DialogScene.js)이
 * "↗ 글로벌캠퍼스 기준: {페이지 이름}"으로 그립니다. 안내 문장은 답 본문 끝에 붙으므로 답변 캐시에도 그대로 저장됩니다.
 * 검색 · 지시문 · 캐시 규칙 · 원문 보여 주기는 바꾸지 않습니다(근거 검사는 AI 원래 답으로 먼저 끝낸 뒤 이 파일이 다듬음).
 */

// '글로벌'이 들어가도 캠퍼스가 아닌 이름은 판별 전에 지웁니다: 서울캠퍼스 기숙사 글로벌홀(GLOBAL HALL),
// 교양 '글로벌 의사소통' · '글로벌 이해', 학과 · 연구소 · 과목 이름(글로벌스포츠…, 글로벌경영…, 글로벌문화…, 국제기구와글로벌거버넌스 등).
const NOT_CAMPUS = /글로벌\s*(?:홀|의사소통|이해|스포츠|경영|문화|창업|거버넌스|비즈니스|정치|법률|취업)[가-힣A-Za-z&]*|global\s*hall/gi;
const GLOBAL = /글로벌|글캠|global\s*campus|용인\s*캠/i;
const SEOUL = /서울|seoul/i;
// [서울] 표시 조각(scripts/lib/hufsPage.mjs campusTag) 또는 머리글에 '서울캠퍼스'가 있는 표 정리 조각(11373-t01 등)
const SEOUL_MARK = /^\s*\[서울\]|^\s*\[[^\]\n]*서울캠퍼스/;
// 학사일정 바로 찾기(shared/calendarRoute.js) 근거의 제목은 기능 이름이라, 링크에는 학교 페이지 이름을 씁니다.
const CALENDAR_PAGE_NAME = "학사일정";

// 문장 끝: answerFormat.js trimTruncated와 같은 기준(숫자 바로 뒤 마침표 "2.00" · "2026."은 문장 끝이 아님, 뒤 인용 [n] 포함).
const SENTENCE_END = /(?:(?<!\d)\.|[!?。])(?:[ \t]*\[\d+\])*(?=\s|$)/g;
const CITATIONS = /\[\d+\]/g;

const NOTICE = {
  ko: (page) => `이 안내는 서울캠퍼스 기준이에요. 글로벌캠퍼스 기준은 학교 홈페이지${page ? ` [${page}] 페이지` : ""}에서 확인하세요.`,
  en: (page) => `This guide is based on the Seoul Campus. For the Global Campus, please check ${page ? `the [${page}] page on` : ""} the university website.`.replace(/\s{2,}/g, " "),
};

export function mentionsGlobalCampus(text) {
  return GLOBAL.test(String(text ?? "").replace(NOT_CAMPUS, " "));
}

export function mentionsSeoulCampus(text) {
  return SEOUL.test(String(text ?? ""));
}

// 1번: 질문에 글로벌캠퍼스가 있고 서울은 없음
export function isGlobalOnlyQuestion(question) {
  return mentionsGlobalCampus(question) && !mentionsSeoulCampus(question);
}

// 3번 판정: 근거 조각(제목 · 본문)에 캠퍼스 뜻의 '글로벌'이 하나라도 있으면 true
export function evidenceHasGlobal(docs = []) {
  return docs.some((d) => mentionsGlobalCampus(`${d?.title ?? ""} ${d?.page ?? ""} ${d?.text ?? ""}`));
}

export function campusNoticeText(page, lang = "ko") {
  return (lang === "en" ? NOTICE.en : NOTICE.ko)(page || "");
}

function pageName(doc) {
  if (doc.method === "calendar") return CALENDAR_PAGE_NAME;
  return String(doc.page || doc.title || "").trim() || doc.url;
}

// 안내 링크 페이지 고르기. answer에 인용 번호가 있으면 인용된 근거(쓴 근거)만, 없으면 근거 전체에서 고릅니다.
// 그중 [서울] 표시 조각이 있으면 그 페이지, 없으면 맨 앞(가장 관련 높은) 근거의 페이지. 주소가 있는 근거만 봅니다.
export function pickNoticePage(docs = [], answer = "") {
  const cited = new Set([...String(answer).matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]) - 1));
  const used = docs.filter((d, i) => d?.url && (!cited.size || cited.has(i)));
  const pick = used.find((d) => SEOUL_MARK.test(String(d.text ?? ""))) || used[0];
  return pick ? { title: pageName(pick), url: pick.url } : null;
}

function linkOf(page) {
  return page ? [{ title: page.title, url: page.url, campus: true }] : [];
}

// 1번: 글로벌캠퍼스만 묻는 질문이면 { answer: 안내, sources: [안내 링크] }, 아니면 null
export function globalOnlyNotice(question, docs = [], lang = "ko") {
  if (!isGlobalOnlyQuestion(question)) return null;
  const page = pickNoticePage(docs);
  return { answer: campusNoticeText(page?.title, lang), sources: linkOf(page) };
}

// 연결 어미로 끝난 앞 절만 남을 때 문장으로 닫습니다("126학점이며," → "126학점입니다").
const ENDINGS = [
  [/(?:있으며|있고|있지만)$/, "있습니다"],
  [/(?:없으며|없고|없지만)$/, "없습니다"],
  [/(?:이며|이고|이지만|인데)$/, "입니다"],
  [/(?:하며|하고|하지만|한데)$/, "합니다"],
  [/(?:되며|되고|되지만|되는데)$/, "됩니다"],
];

function closeClause(text) {
  const body = text.replace(/[\s,;]+$/, "");
  for (const [pattern, ending] of ENDINGS) if (pattern.test(body)) return body.replace(pattern, ending);
  return body;
}

// 문장 하나에서 글로벌캠퍼스를 말하는 부분을 지웁니다. 쉼표 · 세미콜론으로 이어진 절 단위로 봅니다.
// 글로벌 절보다 앞의 절(서울 답)은 남기고, 뒤의 절은 '서울'을 말할 때만 남깁니다("글로벌캠퍼스의 경우, 담당 부서에 문의하세요"의
// 뒤 절은 글로벌 이야기라 지움). 남은 절은 문장으로 닫고 원래 문장의 인용 번호를 붙입니다. 다 지워지면 "".
function stripSentence(sentence) {
  if (!mentionsGlobalCampus(sentence)) return sentence;
  const lead = sentence.match(/^\s*/)[0];
  const cites = [...new Set(sentence.match(CITATIONS) || [])];
  const body = sentence.replace(CITATIONS, " ").replace(/[\s.!?。]+$/, "").trim();
  // 절 나누기: 쉼표 · 세미콜론 뒤, 또는 쉼표 없이 연결 어미 · 접속사 바로 뒤에 글로벌 절이 올 때
  // ("126학점이고 글로벌캠퍼스는 …", "126 credits and the Global Campus …")
  const clauses = body.split(/(?<=[,;])\s+|(?<=(?:며|고|지만|는데))\s+(?=(?:글로벌|글캠))|\s+(?=(?:and|while|but|whereas)\s+(?:the\s+)?global\s*campus)/i);
  const first = clauses.findIndex((c) => mentionsGlobalCampus(c));
  const kept = clauses.filter((c, i) => !mentionsGlobalCampus(c) && (i < first || mentionsSeoulCampus(c)));
  if (!kept.length || kept.join("").replace(/[\s,;]/g, "").length < 4) return "";
  return `${lead}${closeClause(kept.join(" "))}.${cites.length ? ` ${cites.join("")}` : ""}`;
}

// 답을 문장(줄바꿈 포함)으로 나눠 글로벌캠퍼스 문장을 지웁니다. removed: 지운(또는 줄인) 문장 수.
export function stripGlobalSentences(answer) {
  const source = String(answer ?? "");
  const parts = [];
  for (const piece of source.split(/(\n+)/)) {
    if (/^\n+$/.test(piece)) {
      parts.push(piece);
      continue;
    }
    let last = 0;
    for (const match of piece.matchAll(SENTENCE_END)) {
      const end = match.index + match[0].length;
      parts.push(piece.slice(last, end));
      last = end;
    }
    if (last < piece.length) parts.push(piece.slice(last));
  }
  let removed = 0;
  const kept = parts.map((part) => {
    if (/^\n+$/.test(part)) return part;
    const next = stripSentence(part);
    if (next !== part) removed += 1;
    return next;
  });
  const text = kept
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return { text, removed };
}

// 페이지 이름 자체가 서울 전용인 페이지(GLOBAL HALL(서울) · 국제학사 GlobeeDorm(서울) · 교내전화 '서울'),
// 제목에 '서울캠퍼스'가 들어간 서울 전용 문서('2026학년도 제2학기 서울캠퍼스 수강편람' · '서울캠퍼스 건물 안내', 12/5)는
// [서울] 표시가 있어도 같은 페이지에 글로벌캠퍼스 기준이 없으므로 4번 안내 링크로 쓰지 않습니다.
const SEOUL_ONLY_PAGE = /\(서울\)\s*$|^서울$|서울캠퍼스/;
// 이미 붙은 안내(한/영, campusNoticeText 모양). 안내 문장에도 '글로벌캠퍼스'가 있어 문장 지우기에 걸리므로,
// 다듬기 전에 빼고 본문만 본 뒤 붙일 때 한 번만 다시 붙입니다(중복 없음).
const NOTICE_SENTENCES =
  /[ \t]*\n?[ \t]*(?:이 안내는 서울캠퍼스 기준이에요\. 글로벌캠퍼스 기준은 학교 홈페이지(?: \[[^\]\n]*\] 페이지)?에서 확인하세요\.|This guide is based on the Seoul Campus\. For the Global Campus, please check (?:the \[[^\]\n]*\] page on )?the university website\.)/g;

function withoutNotice(text) {
  return String(text ?? "").replace(NOTICE_SENTENCES, "").trim();
}

// 4번: 쓴 근거(인용 번호가 없으면 근거 전체) 중 [서울] 표시 조각 = 그 페이지에 캠퍼스별 기준이 따로 있음.
// 그 페이지를 돌려주고, 없으면 null. 서울 전용 이름의 페이지는 빼고 봅니다.
export function seoulBasisPage(docs = [], answer = "") {
  const cited = new Set([...String(answer).matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]) - 1));
  const pick = docs.find(
    (d, i) =>
      d?.url &&
      (!cited.size || cited.has(i)) &&
      SEOUL_MARK.test(String(d.text ?? "")) &&
      !SEOUL_ONLY_PAGE.test(String(d.page || d.title || "").trim()),
  );
  return pick ? { title: pageName(pick), url: pick.url } : null;
}

// 2 · 3 · 4번: AI 답(근거 검사를 통과한 원래 답)을 다듬습니다.
// 돌려주는 값: { answer, links(출처 목록 맨 위에 넣을 안내 링크, 없으면 []), noticeOnly(본문이 다 지워져 안내만 남음), log }
export function applyCampusNotice({ question = "", answer = "", docs = [], lang = "ko" } = {}) {
  const unchanged = { answer, links: [], noticeOnly: false, log: {} };
  if (evidenceHasGlobal(docs)) return unchanged; // 3번
  const body = withoutNotice(answer);
  const both = mentionsGlobalCampus(question) && mentionsSeoulCampus(question);
  const { text, removed } = stripGlobalSentences(body);
  if (removed || both) {
    const page = pickNoticePage(docs, text || body);
    const notice = campusNoticeText(page?.title, lang);
    return {
      answer: text ? `${text}\n${notice}` : notice,
      links: linkOf(page),
      noticeOnly: !text,
      log: { campusNotice: removed ? "stripped" : "appended", ...(removed ? { campusStripped: removed } : {}) },
    };
  }
  // 4번(12/3): 질문에 캠퍼스가 없고 쓴 근거에 [서울] 표시 조각이 있으면, AI가 서울만 말했어도 안내 + 링크를 항상 붙입니다.
  // [서울] 표시가 없는 근거(캠퍼스 구분이 없는 페이지)와 서울만 물은 질문은 그대로.
  if (!body || mentionsGlobalCampus(question) || mentionsSeoulCampus(question)) return unchanged;
  const page = seoulBasisPage(docs, body);
  if (!page) return unchanged;
  return {
    answer: `${body}\n${campusNoticeText(page.title, lang)}`,
    links: linkOf(page),
    noticeOnly: false,
    log: { campusNotice: "seoul_basis" },
  };
}
