/*
 * 사무실 · 공간 위치 바로 찾기(12/6, PM 결정: 이종헌). 환경 변수 SEARCH_ROUTES에 places가 있을 때만 api/ask.js가 부릅니다.
 *
 * 12/5 오후 건물 안내 37조각을 검색 DB에 넣었다가 웹 조각의 옛 호실과 충돌해 오답이 나서 뺐습니다(docs/ARCHITECTURE.md 12/5).
 * 그래서 DB에 넣지 않고, 위치를 묻는 질문일 때만 게임 시설 안내문(src/data/buildingInfo.js)을 그대로 읽어 그 줄만 AI(HCX-005)에 넘깁니다.
 * 복사본 파일을 만들지 않으므로 시설 안내문과 늘 같습니다. buildingInfo.js는 이 파일에서 고치지 않습니다.
 *
 * 1. 질문에 위치 말(어디 · 위치 · 몇 호 · 몇 층 · 호실 · 어느 건물 · where · room · floor · location)이 있고
 * 2. 서울 건물의 부서 · 공간 이름(allOffices의 name.ko, 영어 공식 표기 name.en)이 질문에 있으면
 *    벡터 검색 없이 그 줄(건물 · 층 · 호실 · 하는 일 · 운영시간 · 출처 링크)로 만든 근거만 넘깁니다.
 *    - 일반 이름(안내실 · 강의실 · 매점 · 동아리방 …, scripts/audit-locations.mjs GENERIC + 연구실)과 두 글자 이하 이름은 쓰지 않습니다.
 *    - 같은 이름이 여러 곳이면 모두 넘깁니다. 더 긴 이름에 들어 있는 짧은 이름(학생상담센터 상담실 ⊃ 학생상담센터)은 긴 쪽만.
 *    - 호실 · 층 · 위치 글이 하나도 없는 줄은 쓰지 않습니다. 전화번호는 넣지 않습니다.
 * 3. 못 찾으면 null → 지금처럼 검색합니다.
 */
import { BUILDING_INFO, SOURCES, allOffices } from "../../src/data/buildingInfo.js";

export const PLACE_TITLE = "서울캠퍼스 건물 안내";
const LOCATION = /어디|위치|몇\s*호|몇\s*층|호실|어느\s*건물|where|room|floor|location/i;
// scripts/audit-locations.mjs의 GENERIC + 연구실(scripts/gen-eval-auto.mjs와 같음)
export const GENERIC = /^(?:\d+층\s*)?(?:안내실|강의실|휴게실|휴게 공간|화장실|세미나실|회의실|열람실|매점|카페|학생회실|과방|학회실|동아리방|사무실|라운지|연구실)$/;

// 영어 이름은 띄어쓰기를 살려 낱말 경계로 찾습니다("the IT Support Team"의 the 때문에 붙여 쓰면 경계를 못 봄).
const spaced = (s) => ` ${String(s ?? "").toLowerCase().replace(/[^a-z0-9가-힣]+/g, " ").trim()} `;
const squash = (s) => String(s ?? "").toLowerCase().replace(/[\s·]/g, "");
const HANGUL = /[가-힣]/;
const LETTER = /[a-z]/;

function floorLabel(floor) {
  if (!floor) return "";
  return String(floor)
    .split(/\s*·\s*/)
    .map((f) => (f === "LF" ? "라운지층" : f === "OUT" ? "건물 밖" : /^B(\d)$/.test(f) ? `지하 ${f.slice(1)}층` : /^(\d+)F$/.test(f) ? `${f.slice(0, -1)}층` : f))
    .join(" · ");
}

// 출처: 호실의 근거(extraSrc.room) → 줄 근거(src) → 층 근거 순으로 주소가 있는 첫 번째. 팀 현장 확인처럼 주소가 없으면 null(링크 없음).
function sourceOf(o) {
  const keys = [o.extraSrc?.room, o.src, o.extraSrc?.floor].flat().filter(Boolean);
  for (const k of keys) if (SOURCES[k]?.url && SOURCES[k].kind !== "external") return SOURCES[k];
  return null;
}

function buildPlaces() {
  const places = [];
  const generic = new Set();
  for (const [buildingId, b] of Object.entries(BUILDING_INFO)) {
    allOffices(b.offices).forEach((o, i) => {
      const ko = o.name?.ko;
      if (!ko) return;
      if (GENERIC.test(ko) || squash(ko).length < 3) { generic.add(ko); return; }
      if (!o.room && !o.floor && !o.where) return;
      const en = o.name?.en && squash(o.name.en).length >= 6 ? o.name.en : null;
      places.push({ id: `place-${buildingId}-${String(i + 1).padStart(3, "0")}`, buildingId, building: b.name, buildingEn: b.nameEn, office: o, ko, en, key: squash(ko), enKey: en ? spaced(en) : null });
    });
  }
  return { places, generic: [...generic].sort() };
}
const { places: PLACES, generic: GENERIC_NAMES } = buildPlaces();

// 보고 · 자동 문항용: 인식하는 이름 수, 뺀 일반 이름
export function placeNameStats() {
  return { names: new Set(PLACES.map((p) => p.ko)).size, rows: PLACES.length, generic: GENERIC_NAMES };
}

export function isLocationQuestion(question) {
  return LOCATION.test(String(question ?? ""));
}

function placeText(p, lang) {
  const o = p.office;
  const where = [p.building, floorLabel(o.floor), o.room].filter(Boolean).join(" ");
  // 머리글에 '서울캠퍼스'를 넣지 않습니다: 넣으면 campusNotice.js 4번이 [서울] 표시 조각으로 보고 "글로벌캠퍼스 기준" 안내를 붙임
  // (이 자료는 서울 건물만이라 글로벌 기준이 따로 없음). 서울 기준이라는 것은 제목(PLACE_TITLE)으로 AI에 넘깁니다.
  const lines = [`[건물 안내 > ${p.building} > ${p.ko}]`, `${p.ko}${lang === "en" && p.en ? ` (${p.en})` : ""}: ${where}`];
  if (o.where?.ko ?? o.where) lines.push(`위치 설명: ${o.where?.ko ?? o.where}`);
  if (o.does?.ko) lines.push(`하는 일: ${o.does.ko}`);
  if (o.hours?.ko) lines.push(`운영시간: ${o.hours.ko}`);
  return lines.join("\n");
}

// 위치 바로 찾기. null이면 대상 아님(기존 검색). 아니면 { names, docs }
export function routePlace(question, lang = "ko") {
  const q = String(question ?? "");
  if (!isLocationQuestion(q)) return null;
  const c = squash(q);
  const w = spaced(q);
  const hits = [];
  for (const p of PLACES) {
    const key = p.key;
    for (let at = c.indexOf(key); at >= 0; at = c.indexOf(key, at + 1)) {
      const before = c[at - 1] ?? "", after = c[at + key.length] ?? "";
      if (LETTER.test(key[0]) && LETTER.test(before)) continue;
      if (LETTER.test(key.at(-1)) && LETTER.test(after)) continue;
      if (HANGUL.test(key[0]) && key.length <= 3 && HANGUL.test(before)) continue;
      hits.push({ p, start: at, end: at + key.length });
      break;
    }
    // 영어 이름: 위치를 한글 기준과 섞지 않도록 "영어 칸"(1e6 뒤)에 적어 긴 이름 비교만 합니다.
    if (p.enKey) {
      const at = w.indexOf(p.enKey);
      if (at >= 0) hits.push({ p, start: 1e6 + at, end: 1e6 + at + p.enKey.length });
    }
  }
  if (!hits.length) return null;
  // 더 긴 이름 안에 들어 있는 짧은 이름은 뺍니다.
  const kept = hits.filter((h) => !hits.some((o) => o !== h && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start));
  const seen = new Set();
  const docs = [];
  for (const { p } of kept) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const src = sourceOf(p.office);
    docs.push({ id: p.id, title: PLACE_TITLE, page: src?.title ?? PLACE_TITLE, url: src?.url ?? null, text: placeText(p, lang), similarity: 1, method: "place" });
  }
  return { names: [...new Set(kept.map((h) => h.p.ko))], docs: docs.slice(0, 6) };
}
