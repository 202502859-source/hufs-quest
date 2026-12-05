// 검색 DB 기준점 백업(읽기만): 실서비스 chunks · 시험 chunks_next 전체 행(임베딩 포함)을 저장합니다. DB는 바꾸지 않습니다.
// 실행: node --env-file=.env scripts/snapshot-chunks.mjs [--dir .local/backup/chunks-1205-2200] [--expect 526]
//   저장: <dir>/chunks.json · chunks_next.json · manifest.json(행 수 · id 목록 · 행마다 text/칸/임베딩 해시 · 파일 sha256)
//   두 표 행 수가 --expect(기본 526)와 다르면 아무것도 저장하지 않고 멈춥니다. 이미 있는 파일은 덮어쓰지 않습니다.
// 복원: scripts/restore-chunks.mjs (docs/ROLLBACK-1205.md ③)
import { mkdir, writeFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { buildManifest } from "./lib/chunkSnapshot.mjs";
import { restClient } from "./lib/supabaseRest.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const DIR = opt("--dir", ".local/backup/chunks-1205-2200");
const EXPECT = Number(opt("--expect", "526"));
const TABLES = ["chunks", "chunks_next"];

if (existsSync(`${DIR}/manifest.json`) || existsSync(`${DIR}/chunks.json`)) {
  console.error(`${DIR}에 이미 백업이 있습니다. 덮어쓰지 않고 멈춥니다(다른 폴더는 --dir).`);
  process.exit(1);
}

const db = restClient();
console.log(`${"=".repeat(60)}\n  검색 DB 백업(읽기만) → ${DIR}\n${"=".repeat(60)}`);

const counts = {};
for (const t of TABLES) counts[t] = await db.count(t);
console.log(`행 수: chunks ${counts.chunks} · chunks_next ${counts.chunks_next} (기대 ${EXPECT} · ${EXPECT})`);
if (TABLES.some((t) => counts[t] !== EXPECT)) {
  console.error("행 수가 기대값과 달라 멈춥니다. 아무것도 저장하지 않았습니다. 종헌 형에게 보고하세요.");
  process.exit(1);
}

await mkdir(DIR, { recursive: true });
const manifest = { createdAt: new Date().toISOString(), basis: "12/5 22:00 기준점(main f35fd23)", tables: {} };
for (const t of TABLES) {
  const rows = await db.readAll(t);
  if (rows.length !== counts[t]) throw new Error(`${t}: 읽은 행(${rows.length})이 행 수(${counts[t]})와 다릅니다`);
  const raw = JSON.stringify(rows);
  const file = `${DIR}/${t}.json`;
  await writeFile(file, raw, { flag: "wx" });
  const size = (await stat(file)).size;
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))].sort();
  manifest.tables[t] = buildManifest(t, rows, { file: `${t}.json`, bytes: size, sha256: createHash("sha256").update(raw).digest("hex"), columns });
  console.log(`${t}: ${rows.length}행 저장 · ${(size / 1024 / 1024).toFixed(1)}MB · 칸 ${columns.join(", ")}`);
}
await writeFile(`${DIR}/manifest.json`, JSON.stringify(manifest, null, 2), { flag: "wx" });
console.log(`manifest.json 저장. 확인: node --env-file=.env scripts/restore-chunks.mjs (dry-run, 차이 0이어야 함)`);
