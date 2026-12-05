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
 * 3. 학과 × 학년 바로 찾기(12/5 2차, "ellt 1학년 전공과목"에 여러 학과 1학년 과목을 섞어 답한 버그, PM 결정: 이종헌):
 *    - 학과 인식 기준 목록 = 개설 강좌 파일(shared/courses2026-seoul.json)의 개설학과 + DEPT_HOMEPAGES 이름 + 학생 줄임말(SHORT_NAMES).
 *      대소문자 무시, 접미사 없어도 인식(ellt, 경영학과 = 경영학전공 = 경영학부). 목록에 없으면 예전처럼 접미사 있는 이름(UNIT)으로.
 *    - 개설 강좌가 있는 학과면 벡터 검색 없이 그 학과 조각(학년을 물었으면 그 학년만)만 근거로 AI에 넘깁니다(routeCourses).
 *      개설 강좌 조각은 DB에 넣지 않습니다(12/5 DB에서 뺌, 여러 학과 과목이 섞여 검색되던 문제).
 *    - 그 학년 조각이 없으면 "강의시간표에 {학과} {N}학년 전공 과목이 없어요 …" 안내(mode guide, 이유는 말하지 않음).
 *    - 단과대학 · 표에 없는 전공 이름(AI융합전공 등)은 예전처럼 검색 + 1번 거르기.
 *    - 과목을 묻는 교육과정 질문인데 학과를 못 알아보면 개설 강좌 조각을 모두 빼고 "어느 학과(전공)인지 같이 알려 주세요 …" 안내.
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
  // 사학과 · 철학과는 '학과'를 떼면 한 글자만 남아 '과'만 뗍니다(사학 · 철학).
  const cut = s.replace(/(?:학부|학과|전공|과)$/, "");
  s = cut.length >= 2 ? cut : s.replace(/과$/, "");
  // 경제학부 · 경제학전공 · 경영학과가 같은 열쇠가 되도록 남은 끝 '학'도 지웁니다(세 글자 이상일 때만: 철학 · 사학은 그대로).
  return s.length >= 3 ? s.replace(/학$/, "") : s;
}

export function isCurriculumQuestion(question) {
  return CURRICULUM.test(String(question ?? ""));
}

// 질문이 지목한 학과 · 학부 · 대학 · 전공 이름(첫 번째). 없으면 null.
export function targetUnit(question) {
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


// ───── 학과 × 학년 바로 찾기(3번) ─────

// 개설 강좌 표(shared/courses2026-seoul.json)의 조각: section "{개설학과} > {n}학년"
// "외국어교육학부(독일어교육전공)"처럼 괄호가 있으면 괄호 안 전공 이름이 단위입니다.
const baseDeptName = (dept) => (String(dept).match(/\(([^)]+)\)\s*$/)?.[1] ?? String(dept)).trim();
const chunkDept = (chunk) => String(chunk.section ?? "").split(" > ")[0];
export const chunkGrade = (chunk) => Number(String(chunk.section ?? "").split(" > ")[1]?.match(/^(\d)\s*학년/)?.[1]) || null;

// 줄임말 → 학교 표기 이름. 학교 공식 표기(학과 이름 · 홈페이지 주소)에서 확실한 것만 넣습니다.
// 정외 · 미컴 · 행정 · 랭에이 같은 학생 줄임말은 학교 표기 근거가 없어 넣지 않았습니다(12/5 보고, PM 결정 대기).
// 영통은 PM 지시(12/5)로 넣었습니다.
export const SHORT_NAMES = [
  ["eicc", "영어통번역학과"], // 학과 홈페이지 eicc.hufs.ac.kr, 학교 표기 '영어통번역학과(EICC)'
  ["영통", "영어통번역학과"],
  ["ld", "Language & Diplomacy학부"], // ld.hufs.ac.kr
  ["lt", "Language & Trade학부"], // lt.hufs.ac.kr
  ["lai", "Language & AI융합학부"], // langai.hufs.ac.kr, PM 지시(12/5)
];

// 비교용: 소문자, 띄어쓰기 · & · · · . 지움(단위 열쇠와 같은 방식)
const compact = (s) => String(s ?? "").toLowerCase().replace(/[\s&·.]/g, "");
const LETTER = /[a-z]/;
const HANGUL = /[가-힣]/;

// 열쇠(unitKey) → { key, name(안내에 쓸 이름), chunks(개설 강좌 조각, 파일 순서), names(질문에서 찾을 말) }
const KNOWN = new Map();
function known(name) {
  const key = unitKey(name);
  if (!KNOWN.has(key)) KNOWN.set(key, { key, name, chunks: [], names: new Set() });
  const entry = KNOWN.get(key);
  // 찾을 말: 열쇠(접미사 없는 이름)와 학교 표기 그대로. 한 글자는 다른 말에 섞이기 쉬워 쓰지 않습니다.
  for (const word of [key, compact(name)]) if (word.length >= 2) entry.names.add(word);
  return entry;
}
for (const chunk of COURSES) known(baseDeptName(chunkDept(chunk))).chunks.push(chunk);
for (const [name] of DEPT_HOMEPAGES) known(name);
for (const [alias, name] of SHORT_NAMES) known(name).names.add(alias);

// 개설 강좌가 있는 학과(테스트 · 자동 문항 생성용): [{ key, name, grades, chunks }]
export function courseDepts() {
  return [...KNOWN.values()].filter((e) => e.chunks.length).map((e) => ({ key: e.key, name: e.name, grades: gradeList(e.chunks), chunks: e.chunks, names: [...e.names] }));
}

// 질문에서 아는 학과 · 대학을 찾습니다. 여러 개면 가장 긴 말(한국어교육 < 외국어로서의한국어교육), 같으면 앞쪽.
// 영문으로 시작 · 끝나는 말은 앞 · 뒤가 영문이 아니어야 하고(ellt 안의 lt 제외), 세 글자 이하 한글 말은 앞 글자가 한글이 아니어야 합니다.
function findKnownUnit(question) {
  const c = compact(question);
  let best = null;
  for (const entry of KNOWN.values()) {
    for (const word of entry.names) {
      for (let at = c.indexOf(word); at >= 0; at = c.indexOf(word, at + 1)) {
        const before = c[at - 1] ?? "";
        const after = c[at + word.length] ?? "";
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

// 질문이 지목한 단위: 아는 학과 · 대학이면 { key, name, chunks }, 모르는 이름(접미사로 찾음)이면 chunks: [], 없으면 null.
export function resolveUnit(question) {
  const hit = findKnownUnit(question);
  if (hit) return { key: hit.key, name: hit.name, chunks: hit.chunks };
  const name = targetUnit(question);
  return name ? { key: unitKey(name), name, chunks: [] } : null;
}

// 질문의 학년(1~4). "몇 학년"이나 학년이 없으면 null.
export function questionGrade(question) {
  const m = String(question ?? "").match(/([1-4])\s*학년/);
  return m ? Number(m[1]) : null;
}

const gradeList = (chunks) => [...new Set(chunks.map(chunkGrade).filter(Boolean))].sort((a, b) => a - b);

// 과목 목록을 묻는 질문(학과를 몰라 되묻는 대상). 다른 제도(이중전공 · 교직 · 교양 …)나 학점 · 졸업 · 재수강 질문은 빼서 기존 답을 그대로 둡니다.
const COURSE_LIST = /과목|커리큘럼|교육\s*과정|curriculum/i;
const OTHER_TOPIC = /(?:이중|부|복수|연계|융합|마이크로|후기\s*이중)\s*전공|교직|교양|학점|졸업|재수강|계절\s*학기|수강\s*신청/;

/**
 * 교육과정 바로 찾기(벡터 검색 안 씀). api/ask.js가 검색 전에 부릅니다.
 * 돌려주는 값:
 *  - null: 바로 찾기 대상 아님(교육과정 질문이 아니거나, 단과대학 · 표에 없는 이름 → 기존 검색 + filterCurriculumDocs)
 *  - { unit, grade, docs }: 그 학과(학년) 표 조각만 근거로
 *  - { unit, grade, guide: "no_grade" }: 학과는 있는데 그 학년 개설 강좌 없음
 *  - { unit: null, grade, guide: "no_dept" }: 과목을 묻는데 학과를 모름
 */
export function routeCourses(question) {
  if (!isCurriculumQuestion(question)) return null;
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

// 조각 이름이 단위와 같은지(교내전화 페이지는 제외)
const matchesKey = (doc, key) => Boolean(key) && !PHONE_PAGE.test(String(doc?.title ?? "").trim()) && docUnitNames(doc).some((n) => unitKey(n) === key);

export function docMatchesUnit(doc, unit) {
  return matchesKey(doc, unitKey(unit));
}

// 1번: 바로 찾기 대상이 아닌 교육과정 질문(단과대학 · 표에 없는 전공 이름)이 단위를 지목하면 이름이 맞는 근거만 남깁니다. 아니면 그대로.
// 돌려주는 값: { docs, unit(지목한 이름 또는 null), applied(거르기 했는지), removed(뺀 조각 수) }
export function filterCurriculumDocs(question, docs = []) {
  if (!isCurriculumQuestion(question)) return { docs, unit: null, applied: false, removed: 0 };
  const unit = resolveUnit(question);
  if (!unit) return { docs, unit: null, applied: false, removed: 0 };
  const kept = docs.filter((d) => matchesKey(d, unit.key));
  return { docs: kept, unit: unit.name, applied: true, removed: docs.length - kept.length };
}

// 학과 홈페이지 찾기. 못 찾으면 공식 대학 · 학과 안내 페이지.
export function deptHomepage(unit) {
  const key = unitKey(unit);
  const hit = key && DEPT_HOMEPAGES.find(([name]) => unitKey(name) === key);
  return hit ? { title: `${hit[0]} 홈페이지`, url: hit[1] } : DEPT_LIST_PAGE;
}

const NO_DEPT_TEXT = {
  ko: "어느 학과(전공)인지 같이 알려 주세요. 학과별 교육과정은 학과 홈페이지에서 확인하세요.",
  en: "Please tell me which department (major) you mean. Each department's curriculum is on its homepage.",
};

// 2번 · 3번 안내: { answer, sources: [안내 링크] }. 교육과정 질문이 아니면 null.
// reason: "no_grade" · "no_dept"(routeCourses의 guide), 그 밖(근거 없음 · 거절)은 기본 안내
export function curriculumGuide(question, lang = "ko", reason = null) {
  if (!isCurriculumQuestion(question)) return null;
  const en = lang === "en";
  const unit = resolveUnit(question);
  if (reason === "no_dept" || !unit) {
    const text = reason === "no_dept" ? NO_DEPT_TEXT[en ? "en" : "ko"] : GUIDE_TEXT[en ? "en" : "ko"];
    return { answer: text, sources: [{ ...DEPT_LIST_PAGE, guide: true }] };
  }
  const page = deptHomepage(unit.name);
  const link = { title: page.title, url: page.url, guide: true };
  if (reason === "no_grade") {
    const grade = questionGrade(question);
    const have = gradeList(unit.chunks);
    const answer = en
      ? `The 2026 course timetable has no ${unit.name} year-${grade} major courses. It lists year ${have.join(", ")} major courses. Check the full curriculum on the department homepage.`
      : `2026학년도 강의시간표에는 ${unit.name} ${grade}학년 전공 과목이 없어요. ${have.map((g) => `${g}학년`).join(" · ")} 전공 과목은 있어요. 학과 교육과정 전체는 학과 홈페이지에서 확인하세요.`;
    return { answer, sources: [link] };
  }
  return { answer: GUIDE_TEXT[en ? "en" : "ko"], sources: [link] };
}
