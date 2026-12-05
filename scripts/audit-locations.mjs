#!/usr/bin/env node
/*
 * 위치 · 호실 충돌 일괄 점검(12/5, PM 결정: 이종헌)
 *
 * 기준: src/data/buildingInfo.js의 부서 · 공간 이름과 확정 호실(건물 + 호).
 * 대상: 검색창 DB에 들어 있는 조각 전체 = data/chunks.json + data/manual/*.json(DB에 넣지 않은 파일 NOT_IN_DB 제외).
 * 찾는 것: 조각 본문에서 같은 이름 바로 뒤(WINDOW 글자 안)에 적힌 호실이 확정 호실과 다르거나, 다른 건물 이름이 적힌 줄.
 * buildingInfo.js 주석 중 호실이 바뀐 기록(→ · 옛 · 정정 · 시트에는 …)도 같이 보여 줍니다.
 * 고치지 않고 표만 만듭니다(사람이 보고 일괄 승인).
 *
 * 실행: node scripts/audit-locations.mjs [--chunks <chunks.json 경로>] [--out <md 경로>]
 *   --chunks: DB와 같은 판(예: git show HEAD:data/chunks.json으로 뽑은 파일). 없으면 data/chunks.json
 *   --out: 결과 표(Markdown). 없으면 화면에만
 */
import fs from "node:fs";
import path from "node:path";
import { BUILDING_INFO, allOffices } from "../src/data/buildingInfo.js";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
};
const ROOT = path.resolve(import.meta.dirname, "..");
const CHUNKS = arg("--chunks") ?? path.join(ROOT, "data/chunks.json");
const OUT = arg("--out");
// DB에 넣지 않은 수동 파일(data/manual/README.md 표기)
const NOT_IN_DB = new Set(["sugang2026-2-seoul-b.json", "courses2026-seoul.json"]);
const WINDOW = 30;
// 이름만으로는 어느 곳인지 알 수 없는 일반 이름
const GENERIC = /^(?:\d+층\s*)?(?:안내실|강의실|휴게실|휴게 공간|화장실|세미나실|회의실|열람실|매점|카페|학생회실|과방|학회실|동아리방|사무실|라운지)$/;

const squash = (s) => String(s ?? "").replace(/\s+/g, "");
const roomKey = (r) => squash(r).replace(/호$/, "").toUpperCase();
const ROOM_RE = /(B?\d{1,4}(?:-\d{1,2})?(?:~\d{1,4})?)\s*호/g;

// ── 기준 목록 ──
const buildings = Object.entries(BUILDING_INFO).map(([id, b]) => ({ id, name: b.name?.ko ?? b.name }));
const refs = [];
for (const { id, name: building } of buildings) {
  for (const o of allOffices(BUILDING_INFO[id].offices)) {
    const name = o.name?.ko;
    if (!name || !o.room || GENERIC.test(name) || squash(name).length < 3) continue;
    refs.push({ building, buildingId: id, name, room: o.room });
  }
}
// 같은 이름이 여러 호실에 있으면(건물마다 다른 '학생회실' 등) 비교하지 않고 따로 적습니다.
const byName = new Map();
for (const r of refs) byName.set(squash(r.name), [...(byName.get(squash(r.name)) ?? []), r]);
const ambiguous = [...byName.entries()].filter(([, rs]) => new Set(rs.map((r) => roomKey(r.room) + r.buildingId)).size > 1);
const unique = [...byName.entries()].filter(([, rs]) => new Set(rs.map((r) => roomKey(r.room) + r.buildingId)).size === 1).map(([k, rs]) => ({ key: k, ...rs[0] }));

// ── DB 조각 ──
const chunks = JSON.parse(fs.readFileSync(CHUNKS, "utf8"));
const manualDir = path.join(ROOT, "data/manual");
for (const f of fs.readdirSync(manualDir).filter((f) => f.endsWith(".json") && !NOT_IN_DB.has(f))) {
  const list = JSON.parse(fs.readFileSync(path.join(manualDir, f), "utf8"));
  if (Array.isArray(list)) chunks.push(...list.filter((c) => c?.id && c?.text));
}

// 건물 이름(다른 건물 적힘 확인용). 두 글자 이하 · 일반 이름은 뺌
const BUILDING_WORDS = buildings.map((b) => ({ id: b.id, word: squash(b.name) })).filter((b) => b.word.length >= 3);

// ── 점검 ──
const rows = [];
for (const chunk of chunks) {
  for (const line of String(chunk.text).split("\n")) {
    const flat = squash(line);
    for (const ref of unique) {
      // 글로벌캠퍼스 줄은 서울 기준과 비교하지 않습니다.
      if (/글로벌/.test(line) && !/서울/.test(line)) continue;
      let at = flat.indexOf(ref.key);
      while (at >= 0) {
        // 더 긴 이름의 일부(미식축구부 안의 축구부)는 건너뜀. "서울캠퍼스원스톱…"처럼 캠퍼스 이름이 앞에 붙은 것은 같은 곳
        const before = flat.slice(0, at);
        if (/[가-힣A-Za-z]$/.test(before) && !/캠퍼스$/.test(before)) {
          at = flat.indexOf(ref.key, at + 1);
          continue;
        }
        const tail = flat.slice(at + ref.key.length, at + ref.key.length + WINDOW);
        const rooms = [...tail.matchAll(ROOM_RE)].map((m) => m[1]);
        // 다른 건물: 호실 바로 앞에 다른 건물 이름이 붙은 경우만("어문학관408호", "교수학습개발원301호")
        const otherBuilding = BUILDING_WORDS.find((b) => b.id !== ref.buildingId && new RegExp(`${b.word}(?:\d층)?${rooms[0] ?? "\u0000"}호`).test(tail));
        const firstRoom = rooms[0];
        const roomDiff = firstRoom && roomKey(firstRoom) !== roomKey(ref.room);
        if (roomDiff || (otherBuilding && firstRoom)) {
          if (rows.some((r) => r.id === chunk.id && r.name === ref.name && r.line === line.trim().slice(0, 140))) break;
          rows.push({
            building: ref.building,
            name: ref.name,
            room: ref.room,
            id: chunk.id,
            found: `${otherBuilding ? `${buildings.find((b) => b.id === otherBuilding.id).name} ` : ""}${firstRoom}호`,
            line: line.trim().slice(0, 140),
          });
          break;
        }
        at = flat.indexOf(ref.key, at + 1);
      }
    }
  }
}

// ── buildingInfo.js 주석의 호실 변경 기록 ──
const src = fs.readFileSync(path.join(ROOT, "src/data/buildingInfo.js"), "utf8").split("\n");
const notes = [];
src.forEach((line, i) => {
  const comment = line.match(/(?:\/\/|\/\*|^\s*\*)\s?(.*)$/)?.[1] ?? "";
  if (/\d+\s*호|B\d-\d+/.test(comment) && /→|옛|정정|시트에는|다르|달라|대신|우선/.test(comment)) notes.push({ line: i + 1, text: comment.trim() });
});
const PENDING_NOTES = src.map((l, i) => ({ l, i })).filter(({ l }) => /^\s*"[^"]*(?:위치|호수)[^"]*"/.test(l) && /호/.test(l)).map(({ l, i }) => ({ line: i + 1, text: l.trim() }));
const notesFor = (name) => [...notes, ...PENDING_NOTES].filter((n) => squash(n.text).includes(squash(name))).map((n) => `L${n.line}`);

// ── 출력 ──
const esc = (s) => String(s).replace(/\|/g, "\\|");
const out = [];
out.push(`# 위치 · 호실 충돌 점검 (${new Date().toISOString().slice(0, 10)})`, "");
out.push(`- 기준: src/data/buildingInfo.js 호실 있는 이름 ${refs.length}개(같은 이름 다른 호실 ${ambiguous.length}개는 비교 제외)`);
out.push(`- 대상: DB 조각 ${chunks.length}개 (${path.basename(CHUNKS)} + data/manual, 제외 ${[...NOT_IN_DB].join(" · ")})`);
out.push(`- 찾은 줄: ${rows.length}개 · 이름 ${new Set(rows.map((r) => r.name)).size}개`, "");
out.push("## 충돌 표", "", "| 건물 | 이름 | 확정 호실 | 조각 | 조각에 적힌 곳 | buildingInfo 주석 | 줄 발췌 |", "| --- | --- | --- | --- | --- | --- | --- |");
for (const r of rows.sort((a, b) => a.building.localeCompare(b.building) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))) {
  out.push(`| ${esc(r.building)} | ${esc(r.name)} | ${esc(r.room)} | ${esc(r.id)} | ${esc(r.found)} | ${notesFor(r.name).join(" ") || "-"} | ${esc(r.line)} |`);
}
out.push("", "## buildingInfo.js 주석의 호실 변경 · 보류 기록", "");
for (const n of [...notes, ...PENDING_NOTES].sort((a, b) => a.line - b.line)) out.push(`- L${n.line}: ${n.text.slice(0, 220)}`);
out.push("", "## 같은 이름 · 다른 호실(비교 제외)", "");
for (const [, rs] of ambiguous) out.push(`- ${rs[0].name}: ${rs.map((r) => `${r.building} ${r.room}`).join(" / ")}`);
const text = out.join("\n") + "\n";
if (OUT) fs.writeFileSync(OUT, text);
console.log(text.split("\n").slice(0, 6).join("\n"));
