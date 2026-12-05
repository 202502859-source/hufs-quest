#!/usr/bin/env node
/*
 * 개설 강좌 엑셀(종합정보시스템 강의시간표 조회 결과) → shared/courses2026-seoul.json (학과 × 학년 조각)
 * 12/5 바로 찾기(SEARCH_ROUTES=courses)가 이 파일을 표로 직접 읽습니다. 검색 DB에는 넣지 않습니다.
 *
 * 남기는 칸: 개설학과 · 학년 · 교과목명 · 영문 교과목명 · 학점 · 전공필수. 담당교수 · 강의시간 · 강의실 · 비고는 넣지 않습니다.
 * 이수구분 '교직'은 뺍니다. 같은 학기 · 같은 과목(이름 · 영문명 · 학점)의 분반은 하나로 합치고, 분반 중 하나라도 전공필수면 전공필수.
 * 학년이 비어 있는 줄은 section "{개설학과} > 학년 표시 없음"으로 둡니다(기존 파일과 같음, 바로 찾기는 학년을 물으면 쓰지 않음).
 * 형식(기존 파일과 같음): id course2026-NNN, section "{개설학과} > {n}학년", 본문 첫 줄 "[제목 > 학과 > n학년]",
 *   그다음 학기마다 한 줄 "2026학년도 1학기 개설: 과목 (영문) 3학점 · 전공필수 / …"(과목 이름순). 영문명이 한글명과 같으면 괄호 생략.
 *   본문이 800자를 넘으면 과목 단위로 다음 조각으로 넘깁니다(같은 section, 학기 머리말 다시 붙임).
 *   칸 앞뒤 공백 · 보이지 않는 글자(BOM)는 지웁니다.
 *
 * 실행: node scripts/courses-from-xlsx.mjs --sem1 <1학기.xlsx> --sem2 <2학기.xlsx> [--out shared/courses2026-seoul.json] [--compare <기존 파일>]
 *   원본 엑셀은 .local/에 두고 커밋하지 않습니다. 패키지 없이 읽습니다(scripts/lib/xlsxRead.mjs).
 */
import fs from "node:fs";
import { readSheet } from "./lib/xlsxRead.mjs";

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const SHEET = "전체 강좌";
const TITLE = "2026학년도 서울캠퍼스 학부 전공 개설 강좌(강의시간표)";
const URL = "https://wis.hufs.ac.kr/src08/jsp/lecture/LECTURE2020L.jsp";
const COLLECTED = "2026-12-05T00:00:00.000Z";
const NEED = ["개설학과", "이수구분", "학년", "교과목명", "영문 교과목명", "학점", "전공필수"];

export function readCourseRows(buf, semester) {
  const [head, ...rows] = readSheet(buf, SHEET);
  const col = Object.fromEntries(NEED.map((n) => [n, head.indexOf(n)]));
  const missing = NEED.filter((n) => col[n] < 0);
  if (missing.length) throw new Error(`${semester}학기 엑셀에 칸이 없습니다: ${missing.join(", ")}`);
  const s = (r, n) => String(r[col[n]] ?? "").replace(/[\u200b\ufeff]/g, "").replace(/\t/g, " ").trim();
  const out = { rows: [], skipped: { 교직: 0 }, noGrade: 0 };
  for (const r of rows) {
    if (!s(r, "개설학과")) continue;
    if (s(r, "이수구분") === "교직") { out.skipped.교직++; continue; }
    let grade = Number(s(r, "학년"));
    if (!(grade >= 1 && grade <= 4)) { grade = null; out.noGrade++; }
    out.rows.push({ semester, dept: s(r, "개설학과"), grade, name: s(r, "교과목명"), en: s(r, "영문 교과목명"), credits: s(r, "학점"), required: s(r, "전공필수") === "O" });
  }
  return out;
}

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const item = (c) => `${c.name}${c.en && c.en !== c.name ? ` (${c.en})` : ""} ${c.credits}학점${c.required ? " · 전공필수" : ""}`;

const MAX = 800;
const gradeLabel = (g) => (g ? `${g}학년` : "학년 표시 없음");
const gradeOrder = (g) => g ?? 9;

export function buildChunks(rows) {
  const units = new Map(); // "학과\t학년" → { dept, grade, sem: {1: Map, 2: Map} }
  for (const r of rows) {
    const key = `${r.dept}\t${r.grade}`;
    if (!units.has(key)) units.set(key, { dept: r.dept, grade: r.grade, sem: { 1: new Map(), 2: new Map() } });
    const list = units.get(key).sem[r.semester];
    const id = `${r.name}\t${r.en}\t${r.credits}`;
    const prev = list.get(id);
    list.set(id, { ...r, required: Boolean(prev?.required || r.required) });
  }
  const sorted = [...units.values()].sort((a, b) => (a.dept < b.dept ? -1 : a.dept > b.dept ? 1 : gradeOrder(a.grade) - gradeOrder(b.grade)));
  const chunks = [];
  for (const u of sorted) {
    const section = `${u.dept} > ${gradeLabel(u.grade)}`;
    const head = `[${TITLE} > ${section}]`;
    let lines = [];
    const flush = () => { if (lines.length) chunks.push({ section, text: [head, ...lines].join("\n") }); lines = []; };
    for (const sem of [1, 2]) {
      const items = [...u.sem[sem].values()].sort(byName).map(item);
      if (!items.length) continue;
      const prefix = `2026학년도 ${sem}학기 개설: `;
      let cur = null;
      for (const it of items) {
        const size = (extra) => [head, ...lines, extra].join("\n").length;
        if (cur === null) {
          if (lines.length && size(prefix + it) > MAX) flush();
          cur = prefix + it;
        } else if (size(`${cur} / ${it}`) > MAX) {
          lines.push(cur); flush(); cur = prefix + it;
        } else cur = `${cur} / ${it}`;
      }
      lines.push(cur);
    }
    flush();
  }
  return chunks.map((c, i) => ({ id: `course2026-${String(i + 1).padStart(3, "0")}`, title: TITLE, url: URL, section: c.section, text: c.text, collected_at: COLLECTED }));
}

// 기존 파일과 차이: 학과 × 학년 단위로 더해진 · 빠진 조각, 본문이 바뀐 조각(과목 단위로 더해짐 · 빠짐)
export function compareChunks(oldList, newList) {
  // 같은 section이 여러 조각(800자 나눔)이면 합쳐서 과목 단위로 비교합니다.
  const group = (list) => {
    const m = new Map();
    for (const c of list) {
      const set = m.get(c.section) ?? new Set();
      for (const l of c.text.split("\n").slice(1)) { const [sem, body] = l.split(" 개설: "); for (const x of body.split(" / ")) set.add(`${sem.replace("2026학년도 ", "")} ${x}`); }
      m.set(c.section, set);
    }
    return m;
  };
  const O = group(oldList), N = group(newList);
  const added = [...N.keys()].filter((k) => !O.has(k)), removed = [...O.keys()].filter((k) => !N.has(k));
  const changed = [];
  for (const [k, b] of N) {
    const a = O.get(k);
    if (!a) continue;
    const plus = [...b].filter((x) => !a.has(x)), minus = [...a].filter((x) => !b.has(x));
    if (plus.length || minus.length) changed.push({ section: k, plus, minus });
  }
  const depts = (l) => new Set(l.map((c) => c.section.split(" > ")[0]));
  return { oldCount: oldList.length, newCount: newList.length, oldDepts: depts(oldList).size, newDepts: depts(newList).size, added, removed, changed, sameIds: oldList.every((c, i) => newList[i]?.id === c.id && newList[i]?.section === c.section) };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/").replace(/^(?=[A-Za-z]:)/, "/")}` || process.argv[1]?.endsWith("courses-from-xlsx.mjs")) {
  const sem1 = arg("--sem1"), sem2 = arg("--sem2");
  if (!sem1 || !sem2) { console.error("--sem1 <1학기.xlsx> --sem2 <2학기.xlsx> 가 필요합니다"); process.exit(1); }
  const a = readCourseRows(fs.readFileSync(sem1), 1), b = readCourseRows(fs.readFileSync(sem2), 2);
  const chunks = buildChunks([...a.rows, ...b.rows]);
  const out = arg("--out") ?? "shared/courses2026-seoul.json";
  console.log(`1학기 ${a.rows.length}줄(교직 ${a.skipped.교직} 뺌, 학년 표시 없음 ${a.noGrade}) · 2학기 ${b.rows.length}줄(교직 ${b.skipped.교직} 뺌, 학년 표시 없음 ${b.noGrade}) → ${chunks.length}조각 · 학과 ${new Set(chunks.map((c) => c.section.split(" > ")[0])).size}개 · 최대 ${Math.max(...chunks.map((c) => c.text.length))}자`);
  const cmpFile = arg("--compare");
  if (cmpFile) {
    const d = compareChunks(JSON.parse(fs.readFileSync(cmpFile, "utf8")), chunks);
    console.log(`기존 ${d.oldCount}조각(학과 ${d.oldDepts}) → 새 ${d.newCount}조각(학과 ${d.newDepts}) · id 순서 같음 ${d.sameIds}`);
    console.log(`학과×학년 더해짐 ${d.added.length}: ${d.added.join(", ") || "-"}`);
    console.log(`학과×학년 빠짐 ${d.removed.length}: ${d.removed.join(", ") || "-"}`);
    console.log(`본문 바뀜 ${d.changed.length}`);
    for (const c of d.changed) console.log(`  ${c.section}: +${c.plus.length} ${c.plus.slice(0, 3).join(" | ")} / -${c.minus.length} ${c.minus.slice(0, 3).join(" | ")}`);
  }
  fs.writeFileSync(out, `${JSON.stringify(chunks, null, 2)}\n`);
  console.log(`저장: ${out}`);
}
