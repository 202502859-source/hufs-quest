/*
 * 학과 교육과정 질문 근거 거르기 + 학과 홈페이지 안내(12/5, PM 결정: 이종헌)
 *
 * 버그: "AI융합대학의 전공기초과목 알려줘"에 AI융합전공(11262, 일반융합전공 — 다른 제도) 과목을,
 *       "경영대학의 전공기초과목 알려줘"에 Business & AI 전공(15032) · EU전공 과목을 그 대학 과목처럼 답함.
 * 지시문(api/ask.js)에도 "이름이 다른 제도의 규칙을 가져오지 마라"가 있지만 지시문만으로는 안 막혀서, 코드로 한 번 더 막습니다.
 *
 * 1. 교육과정 질문(교육과정 · 커리큘럼 · 전공기초 · 기초과목 · 전공필수 · 전공선택 · 학년별 과목 · 몇 학년 과목 · N학년 과목)이고
 *    질문이 학과 · 학부 · 대학 · 전공 이름을 지목하면, 근거 중 그 이름과 맞지 않는 조각은 AI에 넘기기 전에 뺍니다(filterCurriculumDocs).
 *    - 비교 대상: 조각의 title과 section 첫 부분(개설 강좌 조각은 section이 "{개설학과} > {n}학년").
 *    - 띄어쓰기 · '&' · '·' 표기와 학부/학과/전공/과 접미사 차이는 같은 단위로 봅니다(Language & AI융합학부 = Language & AI융합전공).
 *    - '대학'은 접미사로 지우지 않습니다: 'AI융합대학' ≠ 'AI융합전공', '경영대학' ≠ 'Business & AI 전공' · '경영학전공'.
 *    - 다른 질문(졸업학점의 'AI융합대학' 줄 등)은 거르지 않습니다.
 * 2. 그 교육과정 질문이 못 찾음(남은 근거 없음 · mode none · 거절 문장)이면 "학과별 교육과정은 학과 홈페이지에서 확인하세요" 안내와
 *    학과 홈페이지 링크를 돌려줍니다(curriculumGuide). 학과를 못 알아보면 학교 공식 대학 · 학과 안내 페이지 링크.
 *    링크는 출처 목록 맨 위 한 줄({ title, url, guide: true }), 화면은 src/scenes/DialogScene.js가 campus 링크처럼 그립니다.
 *
 * 3. 학과 × 학년 바로 찾기(12/5 2차 → 12/6 스위치, PM 결정: 이종헌). 환경 변수 SEARCH_ROUTES에 courses가 있을 때만 api/ask.js가 부릅니다.
 *    ("ellt 1학년 전공과목"에 여러 학과 1학년 과목을 섞어 답한 버그. 개설 강좌 조각은 검색 DB에 넣지 않습니다.)
 *    - 표: shared/courses2026-seoul.json(scripts/courses-from-xlsx.mjs로 강의시간표 엑셀에서 만듦, 학과 × 학년 조각).
 *    - 학과 인식: 표의 개설학과 + DEPT_HOMEPAGES 이름 + SHORT_NAMES. 열쇠는 routeKey(unitKey + 끝 '학' 정리, 경영학부 = 경영학전공 = 경영학과).
 *      접미사 없는 한글 이름은 세 글자 이상만(행정 · 노어 같은 두 글자는 1번 목록 규칙처럼 넣지 않음). 목록에 없으면 접미사 있는 이름(targetUnit)의 열쇠로 다시 찾음.
 *    - 개설 강좌가 있는 학과면 벡터 검색 없이 그 학과 조각(학년을 물었으면 그 학년만)만 근거로 AI에 넘깁니다(routeCourses).
 *    - 그 학년 조각이 없으면 "강의시간표에 {학과} {N}학년 전공 과목이 없어요 …" 안내(routeGuide, mode guide).
 *    - 단과대학 · 표에 없는 전공 이름(AI융합전공 등)은 바로 찾기 대상이 아니라 1번(검색 + 거르기) 그대로.
 *    - 과목을 묻는 교육과정 질문인데 학과를 못 알아보면 "어느 학과(전공)인지 같이 알려 주세요 …" 안내.
 *    스위치가 꺼져 있으면(SEARCH_ROUTES 없음 · 빈 값) 이 3번은 쓰이지 않고 1 · 2번만 12/5 22:00 main과 똑같이 동작합니다.
 *
 * 4. 전공필수 바로 답(12/6, PM 결정: 이종헌). 3번이 학과(학년) 조각을 찾았고 질문이 전공필수를 물으면 AI 없이 표의 "· 전공필수" 과목만 답합니다
 *    (requiredAnswer, 파일 맨 아래). 3번과 같은 스위치(courses)가 켜져 있을 때만 api/ask.js가 부릅니다.
 *
 * 학과 → 홈페이지 표(DEPT_HOMEPAGES) 출처: 학교 공식 대학 · 학과 안내 페이지(서울캠퍼스 학부만), 2026-12-05 확인.
 *   https://www.hufs.ac.kr/hufs/11224/subview.do (영어대학) · 11225 (서양어대학) · 11226 (아시아언어문화대학) · 11227 (중국학대학)
 *   · 11228 (일본학대학) · 11229 (사회과학대학) · 11230 (상경대학) · 11231 (경영대학) · 11232 (사범대학) · 11233 (AI융합대학)
 *   · 11234 (국제학부) · 11235 (Language & Diplomacy학부) · 11236 (Language & Trade학부) · 11237 (KFL학부) · 14110 (자유전공학부-서울)
 *   각 페이지의 "홈페이지 바로가기" 주소를 그대로 옮겼습니다. 학과 홈페이지가 따로 없는 대학은 그 대학 안내 페이지 주소입니다.
 *   글로벌캠퍼스 · 전화번호 · 이메일은 넣지 않습니다. 학과가 바뀌면 위 페이지를 다시 보고 고칩니다.
 */

import COURSES from "../../shared/courses2026-seoul.json" with { type: "json" };

const CURRICULUM = /교육\s*과정|커리큘럼|curriculum|전공\s*기초|기초\s*과목|전공\s*필수|전공\s*선택|학년별\s*과목|몇\s*학년\s*(?:때\s*)?(?:과목|듣)|\d\s*학년\s*(?:\d\s*학기\s*)?(?:때\s*)?(?:(?:듣는|들어야\s*하는|전공)\s*)?(?:과목|전공\s*과목)/i;

// 단위 이름: "Language & AI융합학부", "AI융합대학", "경영대학", "독일어과", "Business & AI 전공", "외국어교육학부(독일어교육전공)"
const UNIT = /((?:[A-Za-z]+(?:\s+[A-Za-z]+)*\s*&\s*)?[A-Za-z0-9가-힣·.]*[A-Za-z0-9가-힣]\s?(?:대학|학부|학과|전공|어과))(?=$|[\s?,.!()]|의|은|는|이|가|에서|에|을|를|도|랑|와)/g;
// 단위 이름처럼 보이지만 제도 · 영역 이름인 것(이 말만으로는 학과를 지목하지 않음)
const NOT_UNIT = /^(?:이중|부|제1|제2|단일|복수|후기\s*이중|융합|본|타|다른|해당|소속|우리|이|그|같은|각)\s?(?:전공|학과|학부|대학)$/;

const GUIDE_TEXT = {
  ko: "공개된 학사 안내에서 찾지 못했어요. 학과별 교육과정은 학과 홈페이지에서 확인하세요.",
  en: "I couldn't find this in the public academic guides. Please check each department's curriculum on its homepage.",
};

// 학과를 못 알아볼 때: 학교 공식 대학 · 학과 안내(서울캠퍼스 대학 메뉴 첫 페이지)
const DEPT_LIST_PAGE = { title: "서울캠퍼스 대학 · 학과 안내", url: "https://www.hufs.ac.kr/hufs/11222/subview.do" };

// [이름(학교 페이지 표기), 홈페이지 주소]. 2026-12-05 확인(출처는 맨 위 주석).
const DEPT_HOMEPAGES = [
  ["영어대학", "https://www.hufs.ac.kr/hufs/11224/subview.do"],
  ["ELLT학과", "http://ellt.hufs.ac.kr/"],
  ["영미문학·문화학과", "https://elc.hufs.ac.kr/"],
  ["영어통번역학과", "http://eicc.hufs.ac.kr/"],
  ["서양어대학", "https://www.hufs.ac.kr/hufs/11225/subview.do"],
  ["프랑스어학부", "http://hufsfr.hufs.ac.kr/"],
  ["독일어과", "https://deutsch.hufs.ac.kr/"],
  ["노어과", "http://hufsrussia.hufs.ac.kr/"],
  ["스페인어과", "http://hufspain.hufs.ac.kr/"],
  ["이탈리아어과", "https://italiano.hufs.ac.kr"],
  ["포르투갈어과", "https://portuguese.hufs.ac.kr/"],
  ["네덜란드어과", "http://neds.hufs.ac.kr/"],
  ["스칸디나비아어과", "https://scan.hufs.ac.kr"],
  ["아시아언어문화대학", "https://www.hufs.ac.kr/hufs/11226/subview.do"],
  ["말레이·인도네시아어과", "http://hufsmain.hufs.ac.kr/"],
  ["아랍어과", "http://arab.hufs.ac.kr/"],
  ["태국학과", "http://thai.hufs.ac.kr/"],
  ["베트남어과", "https://vietnamese.hufs.ac.kr/"],
  ["인도어과", "https://india.hufs.ac.kr"],
  ["튀르키예·아제르바이잔학과", "http://turkazeri.hufs.ac.kr/"],
  ["페르시아어·이란학과", "https://iran.hufs.ac.kr/"],
  ["몽골어과", "http://mongolian.hufs.ac.kr/"],
  ["중국학대학", "https://www.hufs.ac.kr/hufs/11227/subview.do"],
  ["중국언어문화학부", "http://chufs1.hufs.ac.kr/"],
  ["중국외교통상학부", "http://chufs2.hufs.ac.kr/"],
  ["일본학대학", "https://www.hufs.ac.kr/hufs/11228/subview.do"],
  ["일본언어문화학부", "http://hufsjp1.hufs.ac.kr/"],
  ["융합일본지역학부", "https://hufsjp.hufs.ac.kr/"],
  ["사회과학대학", "https://www.hufs.ac.kr/hufs/11229/subview.do"],
  ["정치외교학과", "http://hufspol.hufs.ac.kr/"],
  ["행정학과", "http://hufspa.hufs.ac.kr/"],
  ["미디어커뮤니케이션학부", "http://commu.hufs.ac.kr/"],
  ["상경대학", "https://www.hufs.ac.kr/hufs/11230/subview.do"],
  ["국제통상학과", "http://iel.hufs.ac.kr/"],
  ["경제학부", "http://econ.hufs.ac.kr/"],
  ["경영대학", "http://biz.hufs.ac.kr/"],
  ["경영학부", "http://biz.hufs.ac.kr/"],
  ["사범대학", "http://eduhufs.hufs.ac.kr/"],
  ["영어교육과", "http://hufsee.hufs.ac.kr/"],
  ["한국어교육과", "https://hufskle.hufs.ac.kr/"],
  ["프랑스어교육전공", "http://fe.hufs.ac.kr/"],
  ["독일어교육전공", "http://germanedu.hufs.ac.kr/"],
  ["중국어교육전공", "http://cle.hufs.ac.kr/"],
  ["교육학전공", "http://eduhufs.hufs.ac.kr/"],
  ["체육학전공", "http://eduhufs.hufs.ac.kr/"],
  ["AI융합대학", "https://www.hufs.ac.kr/hufs/11233/subview.do"],
  ["Language & AI융합학부", "https://langai.hufs.ac.kr/"],
  ["Social Science & AI융합학부", "https://ssai.hufs.ac.kr/ssai/index.do"],
  ["국제학부", "http://hufsdis.hufs.ac.kr/"],
  ["Language & Diplomacy학부", "http://ld.hufs.ac.kr/"],
  ["Language & Trade학부", "https://lt.hufs.ac.kr/"],
  ["KFL학부", "https://hufskfl.hufs.ac.kr/"],
  ["자유전공학부", "https://somd.hufs.ac.kr"],
];

// 같은 단위 비교용 열쇠: 소문자, 띄어쓰기 · & · · · . 지우고, 끝의 학부/학과/전공/과를 지움('대학'은 남김).
// 학교 표기의 줄임말(EICC = 영어통번역, LD = Language & Diplomacy, LT = Language & Trade)도 같은 열쇠로.
const ALIASES = [
  [/^영어통번역\(?eicc\)?/, "영어통번역"],
  [/^ld(?=학부|전공|$)/, "language&diplomacy"],
  [/^lt(?=학부|전공|$)/, "language&trade"],
];
export function unitKey(name) {
  let s = String(name ?? "").toLowerCase().replace(/\s+/g, "");
  for (const [re, to] of ALIASES) s = s.replace(re, to);
  s = s.replace(/[&·.]/g, "").replace(/and/g, "");
  if (/대학$/.test(s)) return s;
  return s.replace(/(?:학부|학과|전공|과)$/, "");
}

export function isCurriculumQuestion(question) {
  return CURRICULUM.test(String(question ?? ""));
}

// 질문이 지목한 학과 · 학부 · 대학 · 전공 이름: 목록에 있으면 학교 표기 이름(knownUnit), 없으면 접미사로 찾은 첫 번째 이름. 없으면 null.
// ── 학과 이름 목록 인식(12/5, PM 결정: 이종헌) ──
// "ellt 1학년 전공과목"처럼 학과 · 전공 접미사가 없는 이름은 아래 UNIT 정규식이 못 잡아 거르기가 안 됐습니다(다른 전공 과목으로 답함).
// 목록 = DEPT_HOMEPAGES 이름 + 학교 공식 표기에서 확인한 줄임말(SHORT_NAMES). 대소문자 무시, 접미사 없이도 인식합니다.
// 정외 · 미컴 · 행정 · 랭에이 같은 학생 줄임말은 학교 표기 근거가 없어 넣지 않습니다(12/5 PM 승인).
export const SHORT_NAMES = [
  ["eicc", "영어통번역학과"], // 학과 홈페이지 eicc.hufs.ac.kr, 학교 표기 '영어통번역학과(EICC)'
  ["영통", "영어통번역학과"], // PM 지시(12/5)
  ["ld", "Language & Diplomacy학부"], // ld.hufs.ac.kr
  ["lt", "Language & Trade학부"], // lt.hufs.ac.kr
  ["lai", "Language & AI융합학부"], // langai.hufs.ac.kr, PM 지시(12/5)
];
// 비교용: 소문자, 띄어쓰기 · & · · · . 지움
const compact = (s) => String(s ?? "").toLowerCase().replace(/[\s&·.]/g, "");
const LETTER = /[a-z]/;
const HANGUL = /[가-힣]/;
// [찾을 말, 학교 표기 이름]. 찾을 말 = 학교 표기 그대로 + 접미사(학부/학과/전공/과)를 뗀 이름 + 줄임말.
// 접미사를 뗀 한글 이름은 세 글자 이상만 씁니다(행정 · 노어처럼 두 글자는 줄임말과 같아져서 넣지 않음).
const KNOWN_WORDS = [
  ...DEPT_HOMEPAGES.flatMap(([name]) => {
    const full = compact(name);
    const key = unitKey(name);
    const words = [full];
    if (key !== full && (LETTER.test(key[0]) ? key.length >= 2 : key.length >= 3)) words.push(key);
    return words.map((w) => [w, name]);
  }),
  ...SHORT_NAMES,
];

// 질문에서 목록의 학과 · 대학 이름을 찾습니다. 여러 개면 가장 긴 말, 같으면 앞쪽. 없으면 null.
// 영문으로 시작 · 끝나는 말은 앞 · 뒤가 영문이 아니어야 하고(ellt 안의 lt 제외), 세 글자 이하 한글 말은 앞 글자가 한글이 아니어야 합니다.
function knownUnit(question) {
  const c = compact(question);
  let best = null;
  for (const [word, name] of KNOWN_WORDS) {
    for (let at = c.indexOf(word); at >= 0; at = c.indexOf(word, at + 1)) {
      const before = c[at - 1] ?? "";
      const after = c[at + word.length] ?? "";
      if (LETTER.test(word[0]) && LETTER.test(before)) continue;
      if (LETTER.test(word.at(-1)) && LETTER.test(after)) continue;
      if (HANGUL.test(word[0]) && word.length <= 3 && HANGUL.test(before)) continue;
      if (!best || word.length > best.len || (word.length === best.len && at < best.at)) best = { name, len: word.length, at };
      break;
    }
  }
  return best?.name ?? null;
}

export function targetUnit(question) {
  const known = knownUnit(question);
  if (known) return known;
  for (const m of String(question ?? "").matchAll(UNIT)) {
    const name = m[1].trim();
    if (NOT_UNIT.test(name)) continue;
    // "1학년 전공", "전공기초"처럼 앞말이 학년 · 숫자뿐이면 단위 이름이 아님
    if (/^\d+\s*학년/.test(name)) continue;
    return name;
  }
  return null;
}

// 조각이 말하는 단위 이름들: title, section 첫 부분(" > " 앞), 괄호 안 이름.
// 검색 결과(api/ask.js vectorSearch)에는 section 칸이 없어서, 본문 첫 줄 머리글 "[title > section > …]"의 section 첫 부분도 봅니다.
function headerSection(text) {
  const head = String(text ?? "").match(/^\s*\[([^\]\n]+)\]/);
  return head ? head[1].split(" > ")[1] ?? "" : "";
}

function docUnitNames(doc) {
  const names = [doc?.title, doc?.page, String(doc?.section ?? "").split(" > ")[0], headerSection(doc?.text)].filter(Boolean).map(String);
  return names.flatMap((n) => [n, ...n.split(/[()]/).map((x) => x.trim()).filter(Boolean)]);
}

// 교내전화 페이지(11159, 제목 '서울', section이 대학 이름)는 이름이 맞아도 교육과정 근거가 아니라 남기지 않습니다(내선번호만 있음).
const PHONE_PAGE = /^서울$/;

export function docMatchesUnit(doc, unit) {
  const key = unitKey(unit);
  if (!key || PHONE_PAGE.test(String(doc?.title ?? "").trim())) return false;
  return docUnitNames(doc).some((n) => unitKey(n) === key);
}

// 1번: 교육과정 질문 + 단위 지목이면 이름이 맞는 근거만 남깁니다. 아니면 그대로.
// 돌려주는 값: { docs, unit(지목한 이름 또는 null), applied(거르기 했는지), removed(뺀 조각 수) }
export function filterCurriculumDocs(question, docs = []) {
  if (!isCurriculumQuestion(question)) return { docs, unit: null, applied: false, removed: 0 };
  const unit = targetUnit(question);
  if (!unit) return { docs, unit: null, applied: false, removed: 0 };
  const kept = docs.filter((d) => docMatchesUnit(d, unit));
  return { docs: kept, unit, applied: true, removed: docs.length - kept.length };
}

// 학과 홈페이지 찾기. 못 찾으면 공식 대학 · 학과 안내 페이지.
export function deptHomepage(unit) {
  const key = unitKey(unit);
  const hit = key && DEPT_HOMEPAGES.find(([name]) => unitKey(name) === key);
  return hit ? { title: `${hit[0]} 홈페이지`, url: hit[1] } : DEPT_LIST_PAGE;
}

// 2번: 교육과정 질문이 못 찾음일 때 돌려줄 { answer, sources: [안내 링크] }. 교육과정 질문이 아니면 null.
export function curriculumGuide(question, lang = "ko") {
  if (!isCurriculumQuestion(question)) return null;
  const unit = targetUnit(question);
  const page = unit ? deptHomepage(unit) : DEPT_LIST_PAGE;
  return {
    answer: lang === "en" ? GUIDE_TEXT.en : GUIDE_TEXT.ko,
    sources: [{ title: page.title, url: page.url, guide: true }],
  };
}


// ───── 3번: 학과 × 학년 바로 찾기(SEARCH_ROUTES=courses일 때만, api/ask.js) ─────

// 개설 강좌 조각: section "{개설학과} > {n}학년"(학년이 없으면 "학년 표시 없음"). "외국어교육학부(독일어교육전공)"는 괄호 안 전공이 단위입니다.
const baseDeptName = (dept) => (String(dept).match(/\(([^)]+)\)\s*$/)?.[1] ?? String(dept)).trim();
const chunkDept = (chunk) => String(chunk.section ?? "").split(" > ")[0];
export const chunkGrade = (chunk) => Number(String(chunk.section ?? "").split(" > ")[1]?.match(/^(\d)\s*학년/)?.[1]) || null;
const gradeList = (chunks) => [...new Set(chunks.map(chunkGrade).filter(Boolean))].sort((a, b) => a - b);

// 바로 찾기 열쇠: unitKey를 조금 더 맞춘 것(1 · 2번 unitKey는 바꾸지 않음 → 스위치가 꺼지면 22:00과 같음).
// unitKey는 '경영학부'→'경영' · '경영학전공'→'경영학'처럼 학부/전공 표기에 따라 열쇠가 달라져, 남은 끝 '학'도 지웁니다(세 글자 이상만).
// '사학과' · '철학과'는 unitKey가 한 글자('사')만 남겨 '과'만 뗍니다(사학 · 철학).
export function routeKey(name) {
  let s = String(name ?? "").toLowerCase().replace(/\s+/g, "");
  for (const [re, to] of ALIASES) s = s.replace(re, to);
  s = s.replace(/[&·.]/g, "").replace(/and/g, "");
  if (/대학$/.test(s)) return s;
  const cut = s.replace(/(?:학부|학과|전공|과)$/, "");
  s = cut.length >= 2 ? cut : s.replace(/과$/, "");
  return s.length >= 3 ? s.replace(/학$/, "") : s;
}

// 열쇠(routeKey) → { key, name(안내에 쓸 이름 = 처음 본 학교 표기), chunks(파일 순서), names(질문에서 찾을 말) }
const ROUTE_UNITS = new Map();
function routeUnit(name) {
  const key = routeKey(name);
  if (!ROUTE_UNITS.has(key)) ROUTE_UNITS.set(key, { key, name, chunks: [], names: new Set() });
  const entry = ROUTE_UNITS.get(key);
  const full = compact(name);
  if (full.length >= 2) entry.names.add(full);
  // 접미사를 뗀 이름(routeKey · 1번 unitKey 둘 다, 경영학부 → 경영 · 경영학): 영문은 두 글자 이상, 한글은 세 글자 이상만
  // (1번 KNOWN_WORDS와 같은 규칙: 행정 · 노어 · 경제처럼 두 글자는 학생 줄임말과 같아져서 넣지 않음)
  for (const stem of new Set([key, unitKey(name)])) {
    if (stem && stem !== full && (LETTER.test(stem[0]) ? stem.length >= 2 : stem.length >= 3)) entry.names.add(stem);
  }
  return entry;
}
for (const chunk of COURSES) routeUnit(baseDeptName(chunkDept(chunk))).chunks.push(chunk);
for (const [name] of DEPT_HOMEPAGES) routeUnit(name);
for (const [alias, name] of SHORT_NAMES) routeUnit(name).names.add(alias);

// 개설 강좌가 있는 학과(테스트 · 자동 문항 생성용): [{ key, name, grades, chunks, names }]
export function courseDepts() {
  return [...ROUTE_UNITS.values()].filter((e) => e.chunks.length).map((e) => ({ key: e.key, name: e.name, grades: gradeList(e.chunks), chunks: e.chunks, names: [...e.names] }));
}

// 질문에서 아는 학과 · 대학을 찾습니다. 여러 개면 가장 긴 말(한국어교육 < 외국어로서의한국어교육), 같으면 앞쪽.
// 경계 규칙은 1번 knownUnit과 같습니다(ellt 안의 lt 제외, 세 글자 이하 한글 말은 앞 글자가 한글이 아니어야 함).
// 12/6: 영어 문장("the ELLT curriculum")은 띄어쓰기를 지우면 앞 · 뒤가 영문으로 붙어 못 찾았습니다. 원래 띄어쓰기가 있던 자리는 경계로 봅니다.
function findRouteUnit(question) {
  const c = compact(question);
  // gap[i]: 띄어쓰기를 지운 문자열의 i번째 글자 앞에 원래 공백이 있었는지
  const gap = [];
  let spaced = false;
  for (const ch of String(question ?? "").toLowerCase()) {
    if (/\s/.test(ch)) spaced = true;
    else if (!/[&·.]/.test(ch)) { gap.push(spaced); spaced = false; }
  }
  let best = null;
  for (const entry of ROUTE_UNITS.values()) {
    for (const word of entry.names) {
      for (let at = c.indexOf(word); at >= 0; at = c.indexOf(word, at + 1)) {
        const before = gap[at] ? "" : c[at - 1] ?? "";
        const after = gap[at + word.length] ? "" : c[at + word.length] ?? "";
        if (LETTER.test(word[0]) && LETTER.test(before)) continue;
        if (LETTER.test(word.at(-1)) && LETTER.test(after)) continue;
        if (HANGUL.test(word[0]) && word.length <= 3 && HANGUL.test(before)) continue;
        if (!best || word.length > best.len || (word.length === best.len && at < best.at)) best = { entry, len: word.length, at };
        break;
      }
    }
  }
  return best?.entry ?? null;
}

// 질문이 지목한 단위: 아는 학과 · 대학이면 { key, name, chunks }, 모르는 이름이면 chunks: [], 없으면 null.
export function resolveUnit(question) {
  const hit = findRouteUnit(question);
  if (hit) return { key: hit.key, name: hit.name, chunks: hit.chunks };
  const name = targetUnit(question);
  if (!name) return null;
  const byKey = ROUTE_UNITS.get(routeKey(name));
  return byKey ? { key: byKey.key, name: byKey.name, chunks: byKey.chunks } : { key: routeKey(name), name, chunks: [] };
}

// 질문의 학년(1~4). "몇 학년"이나 학년이 없으면 null.
export function questionGrade(question) {
  const m = String(question ?? "").match(/([1-4])\s*학년/);
  return m ? Number(m[1]) : null;
}

// 과목 목록을 묻는 질문(학과를 몰라 되묻는 대상). 다른 제도(이중전공 · 교직 · 교양 …)나 학점 · 졸업 · 재수강 질문은 빼서 기존 답을 그대로 둡니다.
const COURSE_LIST = /과목|커리큘럼|교육\s*과정|curriculum/i;
const OTHER_TOPIC = /(?:이중|부|복수|연계|융합|마이크로|후기\s*이중)\s*전공|교직|교양|학점|졸업|재수강|계절\s*학기|수강\s*신청/;

/**
 * 교육과정 바로 찾기(벡터 검색 안 씀). api/ask.js가 SEARCH_ROUTES=courses일 때 검색 전에 부릅니다.
 *  - null: 대상 아님(교육과정 질문이 아니거나, 단과대학 · 표에 없는 이름 → 기존 검색 + filterCurriculumDocs)
 *  - { unit, grade, docs }: 그 학과(학년) 표 조각만 근거로
 *  - { unit, grade, guide: "no_grade" }: 학과는 있는데 그 학년 개설 강좌 없음
 *  - { unit: null, grade, guide: "no_dept" }: 과목을 묻는데 학과를 모름
 */
// 교육과정 질문 말(CURRICULUM)이 없어도 "LAI 1학년 수업에 컴퓨터프로그래밍기초 있어?"처럼 표에 있는 학과 + 수업 · 과목을 물으면 대상으로 봅니다.
// 위치 질문("ELLT 강의실 어디야")과 다른 제도 · 학점 질문은 빼서 기존 답을 그대로 둡니다.
const COURSE_ASK = /수업|강의(?!\s*실)|과목|전필|개설/;
const PLACE_ASK = /어디|위치|몇\s*호|몇\s*층|강의\s*실|사무실|where|room/i;
const isCourseAsk = (question) =>
  COURSE_ASK.test(question) && !PLACE_ASK.test(question) && !OTHER_TOPIC.test(question) && Boolean(findRouteUnit(question)?.chunks.length);

export function routeCourses(question) {
  question = String(question ?? "");
  if (!isCurriculumQuestion(question) && !isCourseAsk(question)) return null;
  const unit = resolveUnit(question);
  const grade = questionGrade(question);
  if (!unit) return COURSE_LIST.test(question) && !OTHER_TOPIC.test(question) ? { unit: null, grade, guide: "no_dept" } : null;
  if (!unit.chunks.length) return null;
  const picked = grade ? unit.chunks.filter((ch) => chunkGrade(ch) === grade) : unit.chunks;
  if (!picked.length) return { unit: unit.name, grade, guide: "no_grade" };
  return {
    unit: unit.name,
    grade,
    docs: picked.map((ch) => ({ id: ch.id, title: ch.title, page: ch.title, url: ch.url, text: ch.text, similarity: 1, method: "course" })),
  };
}

const NO_DEPT_TEXT = {
  ko: "어느 학과(전공)인지 같이 알려 주세요. 학과별 교육과정은 학과 홈페이지에서 확인하세요.",
  en: "Please tell me which department (major) you mean. Each department's curriculum is on its homepage.",
};

// 바로 찾기 안내(routeCourses의 guide "no_grade" · "no_dept"): { answer, sources: [안내 링크] }
export function routeGuide(question, lang = "ko", reason) {
  const en = lang === "en";
  const unit = reason === "no_dept" ? null : resolveUnit(question);
  if (!unit) return { answer: NO_DEPT_TEXT[en ? "en" : "ko"], sources: [{ ...DEPT_LIST_PAGE, guide: true }] };
  const home = DEPT_HOMEPAGES.find(([name]) => routeKey(name) === unit.key);
  const page = home ? { title: `${home[0]} 홈페이지`, url: home[1] } : deptHomepage(unit.name);
  const grade = questionGrade(question);
  const have = gradeList(unit.chunks);
  const answer = en
    ? `The 2026 course timetable has no ${unit.name} year-${grade} major courses. It lists year ${have.join(", ")} major courses. Check the full curriculum on the department homepage.`
    : `2026학년도 강의시간표에는 ${unit.name} ${grade}학년 전공 과목이 없어요. ${have.map((g) => `${g}학년`).join(" · ")} 전공 과목은 있어요. 학과 교육과정 전체는 학과 홈페이지에서 확인하세요.`;
  return { answer, sources: [{ title: page.title, url: page.url, guide: true }] };
}


// ───── 4번: 전공필수 질문은 AI 없이 표에서 바로 답하기(12/6, PM 결정: 이종헌) ─────
// 버그: SEARCH_ROUTES=courses를 Production에서 켰더니 "○○ N학년 전공필수" 질문에서 AI가 "· 전공필수" 표시를 다른 과목에 붙여 답함
//       (자동 문항 D001 · D031 · D095 · D150 · D181 · D215 · D227 · D260). 근거는 맞는데 표시를 옮겨 적다가 틀린 것이라 코드로 만듭니다.
// routeCourses가 학과(학년) 조각을 찾았고 질문이 전공필수를 물으면, 그 조각에서 "· 전공필수"가 붙은 과목만 뽑아 답 문장을 만듭니다.
// 목록 질문("전공과목 뭐 있어")이나 전공선택 · 졸업학점처럼 다른 것을 묻는 질문은 null → 지금처럼 AI가 답합니다.

const REQUIRED_ASK = /전공\s*필수|필수|전필|required|mandatory|compulsory/i;
// 전공필수 말이 있어도 과목 목록이 아닌 것을 묻는 질문(전공선택 · 제외 · 학점 수 · 졸업 · 다른 제도)
const REQUIRED_OTHER = /전공\s*선택|선택\s*과목|말고|제외|아닌|교직|교양|졸업|재수강|계절\s*학기|수강\s*신청|몇\s*학점|이수\s*학점|이중\s*전공|복수\s*전공|elective|credits?\s+(?:do|are|needed|required)/i;
const TIMETABLE_NOTE = { ko: "2026학년도 서울캠퍼스 강의시간표 기준", en: "Based on the 2026 Seoul Campus course timetable" };

// 조각 본문 머리글 "[제목 > 학과 > N학년]"의 학년(없으면 null)
const docGrade = (doc) => Number(String(doc.text ?? "").match(/^\s*\[[^\]\n]* > (\d)\s*학년\]/)?.[1]) || null;
// 영어 질문의 학년("year 2", "2nd year", "second-year", "sophomore")
const EN_GRADES = [[/year\s*1|1st[\s-]*year|first[\s-]*year|freshm[ae]n/i, 1], [/year\s*2|2nd[\s-]*year|second[\s-]*year|sophomore/i, 2], [/year\s*3|3rd[\s-]*year|third[\s-]*year|junior/i, 3], [/year\s*4|4th[\s-]*year|fourth[\s-]*year|senior/i, 4]];
const englishGrade = (question) => EN_GRADES.find(([re]) => re.test(question))?.[1] ?? null;

// 조각 본문 → 전공필수 표시 과목 [{ name, en, credits, semesters: [1, 2] }]. 같은 과목(이름 · 학점)이 두 학기에 있으면 한 줄로 합칩니다.
// 표 형식(scripts/courses-from-xlsx.mjs): "2026학년도 1학기 개설: 과목 (영문) 3학점 · 전공필수 / …"
export function requiredCourses(texts) {
  const byKey = new Map();
  for (const text of texts) {
    for (const line of String(text ?? "").split("\n")) {
      const head = line.match(/^\d{4}학년도\s*(\d)학기\s*개설:\s*(.*)$/);
      if (!head) continue;
      for (const item of head[2].split(" / ")) {
        const m = item.match(/^(.*?)\s+(\d+(?:\.\d+)?)학점\s*·\s*전공필수\s*$/);
        if (!m) continue;
        const both = m[1].match(/^(.*?)\s\(([A-Za-z].*)\)$/);
        const name = (both ? both[1] : m[1]).trim();
        const key = `${name}|${m[2]}`;
        if (!byKey.has(key)) byKey.set(key, { name, en: both ? both[2].trim() : name, credits: m[2], semesters: new Set() });
        byKey.get(key).semesters.add(Number(head[1]));
      }
    }
  }
  return [...byKey.values()].map((c) => ({ ...c, semesters: [...c.semesters].sort() }));
}

const courseLabel = (c, en) =>
  en
    ? `${c.en} (semester ${c.semesters.join(" & ")}, ${c.credits} credit${c.credits === "1" ? "" : "s"})`
    : `${c.name} (${c.semesters.join(" · ")}학기, ${c.credits}학점)`;

// 학과 홈페이지(바로 찾기 열쇠로). 없으면 공식 대학 · 학과 안내 페이지.
function routeHomepage(unitName) {
  const home = DEPT_HOMEPAGES.find(([name]) => routeKey(name) === routeKey(unitName));
  return home ? { title: `${home[0]} 홈페이지`, url: home[1] } : deptHomepage(unitName);
}

/**
 * 전공필수 바로 답하기. api/ask.js가 SEARCH_ROUTES=courses이고 routeCourses가 조각을 찾았을 때 부릅니다.
 *  - null: 대상 아님(전공필수를 묻지 않음 · 다른 것을 물음 · 학과(학년) 조각 없음) → 기존 경로 그대로
 *  - { answer, sources, found, unit, grade, count }: found가 false면 "전공필수 표시 과목이 없어요" 안내(sources 맨 위가 학과 홈페이지 링크)
 * 답에는 표의 "· 전공필수" 표시 과목만 들어갑니다(과목명 · 학기 · 학점은 표 그대로, 지어내는 값 없음).
 */
export function requiredAnswer(question, lang = "ko") {
  question = String(question ?? "");
  if (!REQUIRED_ASK.test(question) || REQUIRED_OTHER.test(question)) return null;
  const route = routeCourses(question);
  if (!route?.docs?.length) return null;
  const en = lang === "en";
  const grade = route.grade ?? englishGrade(question);
  const docs = grade && !route.grade ? route.docs.filter((d) => docGrade(d) === grade) : route.docs;
  if (!docs.length) return null; // 영어 질문의 학년에 조각이 없으면 기존 경로(AI)가 답합니다
  const timetable = { title: docs[0].title, url: docs[0].url };
  const note = TIMETABLE_NOTE[en ? "en" : "ko"];
  const base = { unit: route.unit, grade };

  // 학년 → 전공필수 과목(파일 순서: 학년 오름차순, 학년 표시 없음은 맨 뒤)
  const groups = new Map();
  for (const d of docs) {
    const g = docGrade(d) ?? 0;
    groups.set(g, [...(groups.get(g) ?? []), d.text]);
  }
  const rows = [...groups.entries()].sort((a, b) => (a[0] || 9) - (b[0] || 9)).map(([g, texts]) => ({ g, courses: requiredCourses(texts) }));
  const count = rows.reduce((n, r) => n + r.courses.length, 0);

  if (!count) {
    const page = routeHomepage(route.unit);
    const answer = en
      ? `The 2026 course timetable marks no required major courses for ${route.unit}${grade ? ` year ${grade}` : ""}. Please check the department homepage.\n${note}`
      : `2026학년도 강의시간표에 ${route.unit}${grade ? ` ${grade}학년` : ""} 전공필수 표시 과목이 없어요. 학과 홈페이지에서 확인하세요.\n${note}`;
    return { ...base, found: false, count, answer, sources: [{ title: page.title, url: page.url, guide: true }, timetable] };
  }

  const lines = [];
  if (grade) {
    lines.push(en ? `${route.unit} year-${grade} required major courses (${count}):` : `${route.unit} ${grade}학년 전공필수 과목은 ${count}개예요.`);
    for (const c of rows[0].courses) lines.push(`- ${courseLabel(c, en)}`);
  } else {
    lines.push(en ? `${route.unit} required major courses by year:` : `${route.unit} 전공필수 과목을 학년별로 알려 드릴게요.`);
    for (const { g, courses } of rows) {
      const label = en ? (g ? `Year ${g}` : "No year listed") : g ? `${g}학년` : "학년 표시 없음";
      const body = courses.length ? courses.map((c) => courseLabel(c, en)).join(", ") : en ? "none marked as required" : "전공필수 표시 과목 없음";
      lines.push(`${label}: ${body}`);
    }
  }
  lines.push(note);
  return { ...base, found: true, count, answer: lines.join("\n"), sources: [timetable] };
}
