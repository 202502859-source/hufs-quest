/*
 * 공지 초안 만들기: 붙여 넣은 공지 본문 → AI 초안 → shared/deadlines.js 항목(checked 없이) → Draft PR
 * (작업지시서 11/26 작업 1, 사용법 docs/NOTICE_FLOW.md)
 *
 *   npm.cmd run notice:draft -- .local/notices/272350.txt https://www.hufs.ac.kr/bbs/hufs/2181/272350/artclView.do
 *
 * 옵션
 *   --no-git            파일만 고치고 브랜치 · 커밋 · push · PR은 하지 않음
 *   --dry-run           파일도 고치지 않고 초안 · 비교표만 출력
 *   --from-output FILE  AI를 부르지 않고, 저장해 둔 도우미 출력(FILE)을 씀(시험용)
 *
 * 이미지 공지(포스터 · 배너, 12/1): 본문 파일 대신 --image로 사람이 받아 둔 로컬 이미지를 넣습니다.
 *   npm.cmd run notice:draft -- --image .local/images/273911.jpg https://www.hufs.ac.kr/bbs/hufs/2182/273911/artclView.do --published-at 2026-11-30
 *   --ocr-lines break|position  OCR 줄 묶기 (a) lineBreak 순서 · (b) 글자 위치(기본은 scripts/lib/noticeOcr.mjs의 DEFAULT_LINE_MODE)
 *   --ocr-response FILE         OCR을 부르지 않고 저장해 둔 OCR 응답 JSON을 씀(시험용)
 *   OCR(scripts/notice-ocr.mjs, 캐시 .local/ocr-cache/) → .local/notices/<글번호>-ocr-<방식>.txt → 아래 1~4와 같음.
 *   근거 검사는 OCR 텍스트를 원문으로 삼고, '확인할 것' · 검수 문서 · Draft PR 맨 위에 원문 출처 문구를 넣습니다.
 *
 * 하는 일
 *  1. 공지 추출 도우미(scripts/extract-notice-hcx007.mjs)를 실행합니다. .env의 CLOVA_API_KEY는 node가 읽기만 합니다(이 파일은 키를 다루지 않음).
 *     도우미는 원문 근거 검사(noticeEvidence)를 거친 값만 초안에 남깁니다. 중혁 님 HCX-007 도우미로 바뀌면 EXTRACTOR만 바꿉니다.
 *  2. 새 브랜치 data/notice-<글번호>(origin/main 기준)에서 shared/deadlines.js 끝에 항목을 넣습니다. checked는 비워 둡니다.
 *  3. 커밋 · push 후 gh로 Draft PR을 만듭니다(gh가 없으면 PR 만들기 주소를 출력).
 *  4. "원문 근거 문장 ↔ 입력값" 비교표를 출력하고 .local/notice-draft-<글번호>.md에도 저장합니다.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  parseExtractOutput,
  parseArticleUrl,
  buildDeadlineEntry,
  insertDeadline,
  comparisonTable,
  draftReviewDoc,
  draftPrBody,
} from "./lib/noticeDraft.mjs";
import { DEFAULT_LINE_MODE, LINE_MODES, OCR_SOURCE_NOTE, parseOcrSummary } from "./lib/noticeOcr.mjs";

import { validPublishedAt } from "./lib/noticeHcx007Date.mjs";

const EXTRACTOR = "scripts/extract-notice-hcx007.mjs"; // HCX-007 도우미 (PR #116, 11/30 전환)
const DEADLINES_FILE = "shared/deadlines.js";
const OCR_CLI = fileURLToPath(new URL("./notice-ocr.mjs", import.meta.url));

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const fromOutput = option("--from-output");
const publishedAt = option("--published-at");
const imageFile = option("--image");
const ocrLines = option("--ocr-lines") ?? DEFAULT_LINE_MODE;
const ocrResponse = option("--ocr-response");
const VALUE_OPTIONS = ["--from-output", "--published-at", "--image", "--ocr-lines", "--ocr-response"];
const positional = argv.filter((a, i) =>
  !a.startsWith("--") &&
  !VALUE_OPTIONS.includes(argv[i - 1])
);
// --image면 본문 파일 없이 원문 주소만 받습니다(본문은 OCR 텍스트 파일).
let noticeFile = imageFile ? null : positional[0];
const articleUrl = imageFile ? positional[0] : positional[1];
const dryRun = flag("--dry-run");
const useGit = !flag("--no-git") && !dryRun;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

function runExtractor() {
  // 기존 HCX-005 운영 경로는 현규가 직접 전환한다.
  if (publishedAt && EXTRACTOR === "scripts/extract-notice.mjs") {
    throw new Error("게시일 옵션은 HCX-007 연동 이후 사용할 수 있습니다.");
  }

  const extractorArgs = [
    // 키가 이미 환경에 있으면(node --env-file=…로 실행한 경우) 그대로 물려받고, 없을 때만 .env를 읽게 합니다.
    // node는 환경 값을 .env 값보다 우선하므로 결과는 같습니다.
    ...(process.env.CLOVA_API_KEY ? [] : ["--env-file=.env"]),
    EXTRACTOR,
    noticeFile,
    articleUrl,
    ...(publishedAt ? ["--published-at", publishedAt] : []),
    // 이미지(OCR) 입력일 때만: 연속된 1~3줄을 이어 붙인 포스터 제목도 근거로 인정
    ...(imageFile ? ["--ocr"] : []),
  ];

  const r = spawnSync(
    process.execPath,
    extractorArgs,
    { encoding: "utf8" }
  );
  if (r.status !== 0) throw new Error(`공지 추출 도우미 실패:\n${r.stderr || r.stdout}`);
  return r.stdout;
}

// 이미지 → OCR 텍스트 파일. OCR 키와 호출은 scripts/notice-ocr.mjs 안에서만 다룹니다(값을 출력하지 않음).
function runOcr(outFile) {
  const hasKeys = process.env.CLOVA_OCR_URL && process.env.CLOVA_OCR_SECRET;
  const envArgs = ocrResponse || hasKeys || !existsSync(".env") ? [] : ["--env-file=.env"];
  const r = spawnSync(
    process.execPath,
    [...envArgs, OCR_CLI, imageFile, "--lines", ocrLines, "--out", outFile, ...(ocrResponse ? ["--response", ocrResponse] : [])],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`이미지 OCR 실패:\n${(r.stderr || r.stdout).trim()}`);
  const summary = parseOcrSummary(r.stdout);
  // 호출 여부 · 줄 수 · 메모만 보여 줍니다(OCR 글자는 .local 파일에만 있음).
  console.log(r.stdout.slice(0, r.stdout.indexOf("=== OCR 요약 ===")).trim());
  return summary;
}

function hasGh() {
  return spawnSync("gh", ["--version"], { encoding: "utf8" }).status === 0;
}

async function main() {
  if (
    argv.filter(a => a === "--published-at").length > 1 ||
    (flag("--published-at") && !validPublishedAt(publishedAt))
  ) {
    throw new Error("게시일은 YYYY-MM-DD 형식의 실제 날짜로 입력하세요.");
  }

  if (imageFile) {
    if (positional.length !== 1) {
      throw new Error("이미지 공지 사용법: npm.cmd run notice:draft -- --image <이미지 파일> <원문 주소> --published-at YYYY-MM-DD");
    }
    if (!LINE_MODES.includes(ocrLines)) throw new Error(`--ocr-lines는 ${LINE_MODES.join(" · ")} 중 하나입니다.`);
  } else if (!noticeFile || !articleUrl) {
    throw new Error("사용법: npm.cmd run notice:draft -- <본문 파일> <원문 주소>");
  }
  const { postId } = parseArticleUrl(articleUrl);
  const branch = `data/notice-${postId}`;

  // 0. 이미지 공지면 OCR 텍스트를 본문 파일로 씁니다(.local에만 저장).
  let ocr = null;
  if (imageFile) {
    ocr = runOcr(`.local/notices/${postId}-ocr-${ocrLines}.txt`);
    noticeFile = ocr.textFile;
  }

  // 1. AI 초안
  const output = fromOutput ? await readFile(fromOutput, "utf8") : runExtractor();
  const { draft, evidence, reviewNotes, extraNotes, redactedLines } = parseExtractOutput(output);
  const { entry, problems } = buildDeadlineEntry(draft, articleUrl);

  // 기존 확인 목록과 함께 로컬 검수 문서 및 Draft PR에 전달한다.
  problems.push(
    ...reviewNotes.map(note => "마감 검수: " + note),
    // 부서 제안 · "부서 수동 입력 필요" · 마감 줄의 ※ 문구
    ...extraNotes
  );
  // 이미지 공지: 원문 출처 문구와 OCR 메모를 '확인할 것' 맨 위에 둡니다.
  if (ocr) problems.unshift(OCR_SOURCE_NOTE, ...ocr.notes);

  // 가린 내용은 보여 주지 않고 줄 수만 알립니다.
  if (redactedLines > 0) {
    console.log(`\n전화번호 · 이메일이 있는 ${redactedLines}줄을 "[연락처 가림]"으로 바꿔 AI에 보냈습니다.`);
  }
  const table = comparisonTable(entry, evidence);

  console.log("\n=== 원문 근거 문장 ↔ 입력값 비교표 ===");
  console.log(table);
  console.log("\n=== 확인할 것 ===");
  for (const p of problems) console.log(`- ${p}`);

  await mkdir(".local", { recursive: true });
  const note = draftReviewDoc({ postId, url: entry.url, table, problems, ocr });
  await writeFile(`.local/notice-draft-${postId}.md`, note);

  if (dryRun) return console.log("\n(--dry-run) 파일을 고치지 않았습니다.");

  // 2. 새 브랜치에서 deadlines.js에 항목 추가
  if (useGit) {
    if (git("status", "--porcelain", "--untracked-files=no")) {
      throw new Error("커밋하지 않은 변경이 있어 브랜치를 바꿀 수 없습니다. 먼저 커밋하거나 정리해 주세요.");
    }
    git("fetch", "origin", "main");
    git("checkout", "-b", branch, "origin/main");
  }
  const source = await readFile(DEADLINES_FILE, "utf8");
  await writeFile(DEADLINES_FILE, insertDeadline(source, entry));
  console.log(`\n${DEADLINES_FILE}에 ${entry.id} 추가(checked 없음).`);
  if (!useGit) return;

  // 3. 커밋 · push · Draft PR
  const via = ocr ? "이미지 OCR · " : "";
  git("add", DEADLINES_FILE);
  git("commit", "-m", `data(deadlines): 공지 ${postId} AI 초안 추가 (checked 없음, ${via}원문 대조 전)`);
  git("push", "-u", "origin", branch);

  const prBody = draftPrBody({ postId, table, problems, ocr });

  if (hasGh()) {
    const url = execFileSync(
      "gh",
      ["pr", "create", "--draft", "--base", "main", "--head", branch, "--title", `data(deadlines): 공지 ${postId} 초안 (${via}원문 대조 전)`, "--body", prBody],
      { encoding: "utf8" },
    ).trim();
    console.log(`\nDraft PR: ${url}`);
  } else {
    const remote = git("remote", "get-url", "origin").replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/");
    await writeFile(`.local/notice-draft-${postId}-pr.md`, prBody + "\n");
    console.log(`\ngh가 없어 PR을 직접 만들어 주세요(본문은 .local/notice-draft-${postId}-pr.md):\n${remote}/compare/main...${branch}?expand=1`);
  }
  console.log(`\n다음: 원문과 대조해 ${DEADLINES_FILE}의 ${entry.id}에 영문 칸과 checked를 채우고 커밋 · push.`);
}

main().catch((error) => {
  console.error("공지 초안 실패:", error.message);
  process.exitCode = 1;
});
