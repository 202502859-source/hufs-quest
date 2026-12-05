#!/usr/bin/env node
/*
 * 자동 생성 평가 문항(12/5, PM 결정: 이종헌). 오류를 하나씩 찾지 않고 표에서 문항 수백 개를 만들어 종류별로 찾습니다.
 * 기대 답은 사람이 확인한 표(개설 강좌 파일 · buildingInfo.js 확정 호실)에서 그대로 꺼냅니다. AI가 답을 만들지 않습니다.
 *
 * 1. 학과 교육과정(--dept): shared/courses2026-seoul.json의 학과 × 있는 학년 × 표기 변형
 *    - 학년마다 변형 하나(정식 이름 / 줄임말 · 소문자 / "○○학과"식을 돌아가며), 학과마다 "학년 없이 전공필수" 하나,
 *      없는 학년이 있는 학과는 그 학년 문항 하나(must "없어요").
 *    - 정답: any = 그 학과(학년)의 전공필수 과목명(없으면 개설 과목명), mustNot = 다른 학과에만 있는 과목명 3개.
 * 2. 위치(--place): src/data/buildingInfo.js 서울 부서 · 공간 중 호실이 있고 이름이 하나뿐인 곳 × "어디야 / 몇 호야 / 위치 알려줘".
 *    - 정답: must = 확정 호실 번호, mustNot = 충돌 표(.local/audit-locations-*.md, scripts/audit-locations.mjs 결과)의 옛 호실.
 *    - 전화번호 문항은 만들지 않습니다.
 *
 * 실행: node scripts/gen-eval-auto.mjs --dept <출력.json> --place <출력.json> [--audit <audit md>] [--place-count 200]
 */
import fs from "node:fs";
import path from "node:path";
// 12/6: courseDepts의 열쇠는 routeKey(바로 찾기 열쇠)라 줄임말도 같은 열쇠로 맞춥니다.
import { courseDepts, SHORT_NAMES, routeKey as unitKey } from "../api/_lib/deptCurriculum.js";
import { BUILDING_INFO, allOffices } from "../src/data/buildingInfo.js";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
};
const ROOT = path.resolve(import.meta.dirname, "..");
const COURSE_PAGE = "LECTURE2020L";

// ───── 1. 학과 교육과정 ─────

// "과목 (English) 3학점 · 전공필수" → { name, required }
function parseCourses(text) {
  const out = [];
  for (const line of String(text).split("\n")) {
    const body = line.replace(/^.*?개설:\s*/, "");
    if (body === line) continue;
    for (const item of body.split(" / ")) {
      const required = /전공필수\s*$/.test(item);
      let name = item.replace(/\s+\d+학점.*$/, "").trim();
      // 한글 과목의 " (영문 이름)" 꼬리 · 끝 괄호 번호를 떼어 짧은 이름으로(답에서 찾기 쉽게)
      name = name.replace(/\s\([A-Za-z].*\)$/, "").replace(/\s*\((?:\d|[A-Za-z ]+\d)\)$/, "").replace(/\((?:General|Honors)\s*\d\)$/, "").trim();
      if (name.length >= 2) out.push({ name, required });
    }
  }
  return out;
}
const uniq = (xs) => [...new Set(xs)];
const answerNames = (courses) => {
  const req = uniq(courses.filter((c) => c.required).map((c) => c.name));
  return req.length ? req : uniq(courses.map((c) => c.name));
};
const deptOfChunk = (ch) => ch.section.split(" > ")[0].replace(/^.*\(([^)]+)\)$/, "$1");
const gradeOfChunk = (ch) => Number(ch.section.split(" > ")[1]?.match(/^(\d)/)?.[1]) || null;
// 접미사를 뗀 이름. 사학과 · 철학과처럼 한 글자만 남으면 '과'만 뗌(사학 · 철학)
const stem = (name) => {
  const s = name.replace(/\s*(?:학부|학과|전공|과)$/, "");
  return s.length >= 2 ? s : name.replace(/과$/, "");
};
const asDept = (name) => (/학과$/.test(name) ? name : /학$/.test(stem(name)) ? `${stem(name)}과` : `${stem(name)}학과`);
const aliasOf = new Map(SHORT_NAMES.map(([alias, name]) => [unitKey(name), alias]));

function genDept() {
  const units = courseDepts();
  const textOf = (u) => u.chunks.map((c) => c.text).join("\n");
  const cases = [];
  let n = 0;
  const push = (c) => cases.push({ id: `D${String(++n).padStart(3, "0")}`, cat: "학과교육과정", pages: [COURSE_PAGE], ...c });
  units.forEach((u, ui) => {
    // 다른 학과에만 있는 과목명(이 학과 표에 글자가 없는 것) 3개
    const own = textOf(u);
    const mustNotFor = (grade) => {
      for (let k = 1; k < units.length; k++) {
        const other = units[(ui + k) % units.length];
        const pool = other.chunks.filter((ch) => !grade || gradeOfChunk(ch) === grade);
        const names = answerNames(pool.flatMap((ch) => parseCourses(ch.text))).filter((x) => x.length >= 4 && !own.includes(x));
        if (names.length >= 2) return names.slice(0, 3);
      }
      return [];
    };
    const short = aliasOf.get(u.key) ?? (/[A-Za-z]/.test(u.name) ? stem(u.name).toLowerCase() : stem(u.name));
    u.grades.forEach((g, gi) => {
      const chunks = u.chunks.filter((ch) => gradeOfChunk(ch) === g);
      const formal = deptOfChunk(chunks[0]);
      const variant = (ui + gi) % 3;
      const q = [
        `${formal} ${g}학년 전공필수 과목 알려줘`,
        `${short} ${g}학년 전공과목 뭐 있어?`,
        `${asDept(formal)} ${g}학년 전공필수 과목은?`,
      ][variant];
      push({ type: ["정식", "줄임말", "학과식"][variant], q, unit: u.name, grade: g, any: answerNames(chunks.flatMap((ch) => parseCourses(ch.text))), mustNot: mustNotFor(g) });
    });
    push({ type: "학년없음", q: `${u.name} 전공필수 과목 뭐야?`, unit: u.name, grade: null, any: answerNames(u.chunks.flatMap((ch) => parseCourses(ch.text))), mustNot: mustNotFor(null) });
    const missing = [1, 2, 3, 4].find((g) => !u.grades.includes(g));
    if (missing) push({ type: "없는학년", q: `${u.name} ${missing}학년 전공과목 알려줘`, unit: u.name, grade: missing, must: ["없어요"], mustNot: mustNotFor(null) });
  });
  return {
    name: "auto-dept-1205",
    note: "scripts/gen-eval-auto.mjs가 shared/courses2026-seoul.json에서 만든 자동 문항. any = 그 학과(학년) 전공필수 과목명(없으면 개설 과목명), mustNot = 다른 학과에만 있는 과목명. 과목명 띄어쓰기 · 표기를 AI가 바꾸면 틀림으로 나올 수 있음(기타로 분류).",
    cases,
  };
}

// ───── 2. 위치 ─────

const GENERIC = /^(?:\d+층\s*)?(?:안내실|강의실|휴게실|휴게 공간|화장실|세미나실|회의실|열람실|매점|카페|학생회실|과방|학회실|동아리방|사무실|라운지|연구실)$/;
const squash = (s) => String(s ?? "").replace(/\s+/g, "");

// 충돌 표(audit md)에서 이름 → 옛 호실들
function oldRooms(auditFile) {
  const map = new Map();
  if (!auditFile || !fs.existsSync(auditFile)) return map;
  for (const line of fs.readFileSync(auditFile, "utf8").split("\n")) {
    const cells = line.split(/(?<!\\)\|/).map((s) => s.trim());
    if (cells.length < 8 || cells[1] === "건물" || cells[1].startsWith("---")) continue;
    const [, , name, , , found] = cells;
    const room = found.match(/(B?\d[\d-]*)호$/)?.[1];
    if (room) map.set(squash(name), uniq([...(map.get(squash(name)) ?? []), `${room}호`]));
  }
  return map;
}

function genPlace(count, auditFile) {
  const old = oldRooms(auditFile);
  const byBuilding = [];
  const seen = new Map();
  for (const [id, b] of Object.entries(BUILDING_INFO)) {
    const list = [];
    for (const o of allOffices(b.offices)) {
      const name = o.name?.ko;
      if (!name || !o.room || GENERIC.test(name) || squash(name).length < 3) continue;
      const key = squash(name);
      seen.set(key, (seen.get(key) ?? 0) + 1);
      list.push({ building: b.name?.ko ?? b.name, name, room: o.room, category: o.category });
    }
    byBuilding.push(list);
  }
  // 같은 이름이 여러 곳이면 문항으로 쓰지 않음. 충돌 기록이 있는 곳 → 부서(office) → 나머지 순으로, 건물마다 돌아가며 고름
  const rank = (x) => (old.has(squash(x.name)) ? 0 : x.category === "office" ? 1 : 2);
  const pools = byBuilding.map((list) => list.filter((x) => seen.get(squash(x.name)) === 1).sort((a, b) => rank(a) - rank(b)));
  const picked = [];
  while (picked.length < count && pools.some((p) => p.length)) for (const p of pools) if (p.length && picked.length < count) picked.push(p.shift());
  const forms = [(n) => `${n} 어디야?`, (n) => `${n} 몇 호야?`, (n) => `${n} 위치 알려줘`];
  const cases = picked.map((x, i) => {
    const room = x.room.replace(/호$/, "");
    const olds = (old.get(squash(x.name)) ?? []).filter((r) => r.replace(/호$/, "") !== room);
    return { id: `P${String(i + 1).padStart(3, "0")}`, cat: "위치", type: ["어디", "몇호", "위치"][i % 3], q: forms[i % 3](x.name), building: x.building, pages: [], must: [room], ...(olds.length ? { mustNot: olds } : {}) };
  });
  return {
    name: "auto-place-1205",
    note: "scripts/gen-eval-auto.mjs가 src/data/buildingInfo.js 확정 호실에서 만든 자동 문항. must = 확정 호실 번호, mustNot = 충돌 표의 옛 호실. 전화번호 문항 없음.",
    cases,
  };
}

const deptOut = arg("--dept");
const placeOut = arg("--place");
if (deptOut) {
  const d = genDept();
  fs.writeFileSync(deptOut, JSON.stringify(d, null, 2) + "\n");
  console.log(`학과 문항 ${d.cases.length}개 → ${deptOut}`);
}
if (placeOut) {
  const p = genPlace(Number(arg("--place-count") ?? 200), arg("--audit"));
  fs.writeFileSync(placeOut, JSON.stringify(p, null, 2) + "\n");
  console.log(`위치 문항 ${p.cases.length}개(옛 호실 mustNot ${p.cases.filter((c) => c.mustNot).length}개) → ${placeOut}`);
}
if (!deptOut && !placeOut) console.log("사용법: node scripts/gen-eval-auto.mjs --dept <json> --place <json> [--audit <md>]");
