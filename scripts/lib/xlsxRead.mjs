// 아주 작은 .xlsx 읽기(패키지 없이): zip(중앙 디렉터리) + inflateRaw로 꺼내 시트 XML의 셀 값만 읽습니다.
// 지원: 공유 문자열(s) · 인라인 문자열(inlineStr) · 숫자 · 불리언 · 수식 결과 문자열(str). 서식 · 날짜 변환은 하지 않습니다.
// 쓰는 곳: scripts/courses-from-xlsx.mjs (개설 강좌 엑셀 → shared/courses2026-seoul.json). 테스트: scripts/lib/xlsxRead.test.mjs
import { inflateRawSync } from "node:zlib";

export function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("zip 끝 표시를 찾지 못했습니다(.xlsx가 아님?)");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("zip 중앙 디렉터리 형식 오류");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    files.set(name, () => (method === 0 ? raw : method === 8 ? inflateRawSync(raw) : (() => { throw new Error(`지원하지 않는 압축 방식 ${method}`); })()));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decode = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) =>
  e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? '"' : e === "apos" ? "'" : e === "amp" ? "&" : String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => decode(m[1] ?? "")).join("");
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

// 시트 이름 → 행 배열(각 행은 칸 배열, 빈 칸은 null)
export function readSheet(buf, sheetName) {
  const files = unzip(buf);
  const get = (path) => { const f = files.get(path); if (!f) throw new Error(`xlsx 안에 ${path}가 없습니다`); return f().toString("utf8"); };
  const wb = get("xl/workbook.xml");
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ name: decode(m[0].match(/name="([^"]*)"/)[1]), rid: m[0].match(/r:id="([^"]*)"/)[1] }));
  const sheet = sheets.find((s) => s.name === sheetName);
  if (!sheet) throw new Error(`시트 "${sheetName}"가 없습니다(있는 시트: ${sheets.map((s) => s.name).join(", ")})`);
  const rels = get("xl/_rels/workbook.xml.rels");
  const target = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${sheet.rid}"`)).match(/Target="([^"]*)"/)[1];
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const shared = files.has("xl/sharedStrings.xml") ? [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1])) : [];
  const rows = [];
  for (const rm of get(path).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], inner = cm[2] ?? "";
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="([^"]*)"/)?.[1];
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = null;
      if (type === "s") value = shared[Number(v)];
      else if (type === "inlineStr") value = texts(inner);
      else if (type === "str") value = v === undefined ? null : decode(v);
      else if (type === "b") value = v === "1";
      else if (v !== undefined) value = Number(v);
      row[ref ? colIndex(ref) : row.length] = value;
    }
    rows.push(Array.from(row, (x) => (x === undefined ? null : x)));
  }
  return rows;
}
