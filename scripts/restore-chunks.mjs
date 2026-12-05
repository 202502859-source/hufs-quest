// 검색 DB를 백업(scripts/snapshot-chunks.mjs)대로 되돌립니다. 다시 임베딩하지 않고 백업에 저장된 임베딩을 그대로 씁니다.
// 실행: node --env-file=.env scripts/restore-chunks.mjs [옵션]
//   (옵션 없음)                       dry-run: 두 표 모두 백업과 지금 DB의 추가 · 삭제 · 바뀐 id만 보여 줌(DB 읽기만)
//   --target next [--dry-run]         시험 chunks_next를 백업대로 복원(백업에 없는 id 삭제). --dry-run이면 차이만
//   --target live --confirm-live      실서비스 chunks 복원 → 답변 캐시 버전 갱신 → 행 수 확인. 둘 다 있어야만 씀
//   --dir <폴더>                      백업 폴더(기본 .local/backup/chunks-1205-2200)
// 쓰고 나면 다시 읽어 백업과 차이가 0인지 확인합니다. 절차는 docs/ROLLBACK-1205.md ③.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { diffRows, restorePlan, chunk } from "./lib/chunkSnapshot.mjs";
import { restClient } from "./lib/supabaseRest.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const DIR = opt("--dir", ".local/backup/chunks-1205-2200");
const target = opt("--target", null);
const TABLES = { live: "chunks", next: "chunks_next" };
const known = ["--dir", "--target", "--dry-run", "--confirm-live"];
const unknown = args.filter((a, i) => a.startsWith("--") && !known.includes(a));
if (unknown.length) { console.error(`알 수 없는 옵션: ${unknown.join(" ")}`); process.exit(1); }
if (target && !TABLES[target]) { console.error("--target 은 next 또는 live만 됩니다."); process.exit(1); }
let write = Boolean(target) && !args.includes("--dry-run");
if (target === "live" && write && !args.includes("--confirm-live")) {
  console.error("실서비스(live)는 --target live --confirm-live 둘 다 있어야 씁니다. 지금은 차이만 보여 줍니다.");
  write = false;
}

const db = restClient();
const manifest = JSON.parse(await readFile(`${DIR}/manifest.json`, "utf8"));
const tables = target ? [TABLES[target]] : Object.values(TABLES);
console.log(`${"=".repeat(60)}\n  백업: ${DIR} (${manifest.createdAt})  대상: ${tables.join(", ")}  ${write ? "[실제 쓰기]" : "[dry-run: DB 읽기만]"}\n${"=".repeat(60)}`);

let bad = false;
for (const table of tables) {
  const m = manifest.tables[table];
  const raw = await readFile(`${DIR}/${m.file}`, "utf8");
  const sum = createHash("sha256").update(raw).digest("hex");
  if (sum !== m.sha256) { console.error(`${table}: 백업 파일 sha256이 manifest와 다릅니다. 멈춥니다.`); process.exit(1); }
  const backup = JSON.parse(raw);
  const current = await db.readAll(table);
  const plan = restorePlan(backup, current);
  const show = (ids) => (ids.length ? ` (${ids.slice(0, 8).join(", ")}${ids.length > 8 ? " …" : ""})` : "");
  console.log(`${table}: 백업 ${backup.length}행 · 지금 ${current.length}행 | 지금에만 있음 ${plan.added.length}${show(plan.added)} · 백업에만 있음 ${plan.removed.length}${show(plan.removed)} · 바뀜 ${plan.changed.length}${show(plan.changed)}`);
  if (!write) { if (!plan.same) bad = true; continue; }
  if (plan.same) { console.log(`${table}: 차이 없음, 쓰지 않음`); continue; }

  for (const batch of chunk(plan.upsertRows, 20)) await db.upsert(table, batch);
  let deleted = 0;
  for (const ids of chunk(plan.deleteIds, 50)) deleted += await db.remove(table, ids);
  console.log(`${table}: 다시 씀 ${plan.upsertRows.length}행 · 삭제 ${deleted}행`);
  const after = diffRows(backup, await db.readAll(table));
  console.log(`${table}: 복원 뒤 확인 → 차이 ${after.same ? "0 (백업과 같음)" : `있음! 추가 ${after.added.length} · 삭제 ${after.removed.length} · 바뀜 ${after.changed.length}`}`);
  if (!after.same) bad = true;
  if (table === "chunks") {
    console.log(await db.bumpCache());
    console.log(`chunks 행 수: ${await db.count("chunks")}`);
  }
}
if (!write) console.log(bad ? "결과: 백업과 다른 곳이 있습니다." : "결과: 백업과 지금 DB가 같습니다(차이 0).");
process.exit(bad && write ? 1 : 0);
