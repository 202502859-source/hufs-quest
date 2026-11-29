/*
 * 마감 임박 공지 "경로 A": 학사일정에서 마감 공지 초안 만들기 (작업지시서 11/28~11/30, 11/29 1번)
 *
 *   npm.cmd run notice:calendar -- --dry-run        후보 표만 출력(파일 안 고침)
 *   npm.cmd run notice:calendar -- --no-git         shared/deadlines.js만 고침
 *   npm.cmd run notice:calendar                     브랜치 · 커밋 · push · Draft PR까지
 * 옵션: --days N(기본 90) · --today YYYY-MM-DD(시험용, 기본 오늘 한국 날짜)
 *
 * 하는 일
 *  1. 학사일정 수집본(shared/academicCalendar.js)이 원문 조각(data/chunks.json)과 같은지 `npm run calendar -- --check`와 같은 검증을 합니다.
 *     이 검증은 저장소 안 파일만 읽고 어떤 주소도 열지 않습니다(scripts/generate-calendar.mjs --check를 그대로 실행).
 *  2. scripts/lib/calendarDeadlines.mjs로 앞으로 N일 안 "학생이 하는 일" 후보를 고르고, 항목(checked 없음)을 만듭니다.
 *  3. 후보마다 "학사일정 원문 줄 ↔ 입력값" 비교표와 확인할 것을 화면과 .local/calendar-deadlines-<오늘>.md에 남깁니다.
 *  4. git을 쓰면: 작업 폴더가 깨끗한지 확인 → origin/main에서 data/calendar-deadlines-<YYYYMMDD> 브랜치
 *     → shared/deadlines.js 끝에 후보를 모두 추가 → 그 파일만 add · 커밋 · push → gh가 있으면 Draft PR 1개, 없으면 PR 만들기 주소.
 *
 * 네트워크: 학교 사이트를 열지 않습니다. AI · NCP 키도 쓰지 않습니다. git push · gh만 GitHub에 접속합니다.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { ACADEMIC_CALENDAR } from "../shared/academicCalendar.js";
import { DEADLINES } from "../shared/deadlines.js";
import {
  DEFAULT_DAYS,
  calendarComparisonTable,
  insertCalendarEntries,
  pickCandidates,
  reviewNotes,
  toDeadlineEntry,
} from "./lib/calendarDeadlines.mjs";

const DEADLINES_FILE = "shared/deadlines.js";

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const dryRun = flag("--dry-run");
const useGit = !flag("--no-git") && !dryRun;

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const hasGh = () => spawnSync("gh", ["--version"], { encoding: "utf8" }).status === 0;

function checkCalendarSource() {
  // npm run calendar -- --check 와 같은 검증(로컬 파일만 비교, 네트워크 없음)
  const r = spawnSync(process.execPath, ["scripts/generate-calendar.mjs", "--check"], { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error("학사일정이 바뀜. 먼저 npm.cmd run calendar -- --update\n" + (r.stderr || r.stdout).trim().split("\n").slice(-3).join("\n"));
  }
}

async function main() {
  const today = option("--today") ?? kstToday();
  const days = option("--days") === null ? DEFAULT_DAYS : Number(option("--days"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error("--today는 YYYY-MM-DD 형식으로 입력하세요.");
  if (!Number.isInteger(days) || days < 0) throw new Error("--days는 0 이상의 정수로 입력하세요.");

  checkCalendarSource();
  console.log("학사일정 수집본 검증: 원문 조각과 일치(로컬 파일만 비교)");

  const items = pickCandidates(ACADEMIC_CALENDAR.items, { today, days, existing: DEADLINES });
  if (!items.length) return console.log("새 후보 없음");

  const sections = [];
  const entries = [];
  for (const item of items) {
    const entry = toDeadlineEntry(item);
    const notes = reviewNotes(item, DEADLINES);
    entries.push(entry);
    sections.push(
      [`### ${entry.id} · ${entry.title.ko}`, "", calendarComparisonTable(item, entry), "", "확인할 것", ...notes.map((n) => `- [ ] ${n}`)].join("\n"),
    );
  }

  const report = [`# 학사일정 마감 초안 (${today} 기준 ${days}일 안, ${entries.length}건)`, "", ...sections].join("\n\n");
  console.log(`\n${report}\n`);
  await mkdir(".local", { recursive: true });
  const reportFile = `.local/calendar-deadlines-${today}.md`;
  await writeFile(reportFile, report + "\n");
  console.log(`비교표 저장: ${reportFile}`);

  if (dryRun) return console.log("\n(--dry-run) 파일을 고치지 않았습니다.");

  const stamp = today.replaceAll("-", "");
  const branch = `data/calendar-deadlines-${stamp}`;
  if (useGit) {
    if (git("status", "--porcelain", "--untracked-files=no")) {
      throw new Error("커밋하지 않은 변경이 있어 브랜치를 바꿀 수 없습니다. 먼저 커밋하거나 정리해 주세요.");
    }
    git("fetch", "origin", "main");
    git("checkout", "-b", branch, "origin/main");
  }
  const source = await readFile(DEADLINES_FILE, "utf8");
  await writeFile(DEADLINES_FILE, insertCalendarEntries(source, entries));
  console.log(`\n${DEADLINES_FILE}에 ${entries.length}건 추가(checked 없음): ${entries.map((e) => e.id).join(", ")}`);
  if (!useGit) return;

  git("add", DEADLINES_FILE);
  git("commit", "-m", `data(deadlines): 학사일정 마감 초안 ${entries.length}건 (checked 없음, 대조 전)`);
  git("push", "-u", "origin", branch);

  const prBody = [
    "## 무엇을 했나요",
    `학사일정 수집본(\`shared/academicCalendar.js\`)에서 ${today} 기준 ${days}일 안 "학생이 하는 일" ${entries.length}건을 \`notice:calendar\`(경로 A)로 넣었습니다. **checked가 비어 있어 테스트가 실패하는 것이 정상**이고, 학사일정 페이지와 대조 뒤 채웁니다.`,
    "",
    ...sections,
    "",
    "## 작업 기록",
    "- 작업한 사람: 임현규 (학사일정 초안: notice:calendar)",
    "",
    "## 체크",
    "- [ ] 학사일정 페이지(https://www.hufs.ac.kr/hufs/11360/subview.do)와 1건씩 대조, 학생이 하는 일이 아니면 삭제",
    "- [ ] 같은 일정의 공지가 있으면 그 마감 시각으로 고치고, 공지 항목과 겹치면 학사일정 항목을 삭제",
    "- [ ] 영문 제목 채우고 checked { on, by } 채움",
    "- [ ] 신중혁 교차 검수",
  ].join("\n");

  if (hasGh()) {
    const url = execFileSync(
      "gh",
      ["pr", "create", "--draft", "--base", "main", "--head", branch, "--title", `data(deadlines): 학사일정 마감 초안 ${entries.length}건 (대조 전)`, "--body", prBody],
      { encoding: "utf8" },
    ).trim();
    console.log(`\nDraft PR: ${url}`);
  } else {
    const remote = git("remote", "get-url", "origin").replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/");
    await writeFile(`.local/calendar-deadlines-${today}-pr.md`, prBody + "\n");
    console.log(`\ngh가 없어 PR을 직접 만들어 주세요(본문은 .local/calendar-deadlines-${today}-pr.md):\n${remote}/compare/main...${branch}?expand=1`);
  }
}

main().catch((error) => {
  console.error("학사일정 초안 실패:", error.message);
  process.exitCode = 1;
});
