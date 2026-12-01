/*
 * 마감 임박 공지 "경로 B": 알림 이슈 → 본문 복사 → 초안까지 한 번에 (작업지시서 11/28~11/30, 11/29 2번)
 *
 *   npm.cmd run notice:next                 열린 [공지 알림] 이슈의 후보를 골라 처리
 *   npm.cmd run notice:next -- --dry-run    초안 비교표만(파일 · git · 이슈를 고치지 않음)
 * 시험용: --issue-file FILE(gh 없이 저장한 이슈 본문) · --clipboard-file FILE(클립보드 대신 파일) · --pick N(번호를 묻지 않음)
 *         --no-git · --from-output FILE 은 notice-draft에 그대로 넘깁니다.
 *
 * 사람이 하는 일: 번호 고르기 → 열린 목록 페이지에서 글 클릭 → 제목부터 본문 끝까지 드래그 복사 → 이 창에서 Enter
 *
 * 절대 규칙
 *  - 이 명령은 공지 본문 주소(/bbs/…, artclView.do, subview.do?enc=)를 요청하지 않습니다. 본문은 사람이 브라우저로 엽니다.
 *  - 브라우저로 여는 주소는 이슈에 적힌 "목록에서 열기" 주소뿐이고, isAllowedListUrl을 통과해야 합니다.
 *  - 복사한 본문은 .local/notices/ 에만 저장하고, 화면에는 글자 수와 첫 줄만 보여 줍니다(직원 이름 · 연락처가 있을 수 있음).
 *  - 키를 다루지 않습니다. AI 호출은 scripts/notice-draft.mjs를 실행해서 재사용합니다.
 *  - 이슈의 숨은 표시(<!-- notice-seen: … -->)는 바꾸지 않습니다(tickCandidate는 대상 줄만 고침).
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { isAllowedListUrl, parseIssueCandidates } from "./lib/noticeWatch.mjs";
import { cleanTitle, deadlineHint, looksLikeSamePost, sortCandidates, tickCandidate, trimCopiedBody } from "./lib/noticeNext.mjs";

const ISSUE_PREFIX = "[공지 알림]";
const MIN_CHARS = 200;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const issueFile = option("--issue-file");
const clipboardFile = option("--clipboard-file");
const pickOption = option("--pick");
const fromOutput = option("--from-output");
const dryRun = flag("--dry-run");
const noGit = flag("--no-git");
// 이슈를 고치는 것은 실제 실행일 때만(파일로 시험하거나 --dry-run이면 gh를 부르지 않음)
const touchIssues = !issueFile && !dryRun;

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q) => (await rl.question(q)).trim();

const hasGh = () => spawnSync("gh", ["--version"], { encoding: "utf8" }).status === 0;
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });

// 이슈 목록: [{ number, body }]
async function loadIssues() {
  if (issueFile) return [{ number: 0, body: await readFile(issueFile, "utf8") }];
  if (!hasGh()) {
    console.log("gh가 없습니다. PowerShell에서 winget install --id GitHub.cli -e 로 설치하고 gh auth login 뒤 다시 실행하세요.");
    process.exit(1);
  }
  const list = JSON.parse(gh("issue", "list", "--state", "open", "--search", `${ISSUE_PREFIX} in:title`, "--json", "number,title,body", "--limit", "50"));
  return list.filter((i) => i.title.startsWith(ISSUE_PREFIX)).map((i) => ({ number: i.number, body: i.body }));
}

// 목록 페이지만 기본 브라우저로 엽니다(본문 주소는 열지 않음).
function openListPage(url) {
  if (!isAllowedListUrl(url)) throw new Error(`허용 목록 밖 주소라 열지 않습니다: ${url}`);
  if (clipboardFile) return console.log(`(시험) 목록 페이지: ${url}`);
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
}

// 저장한 본문 파일을 메모장으로 엽니다(닫을 때까지 기다림). 파일은 .local/notices/ 안에만 있습니다.
function openInEditor(file) {
  if (process.platform !== "win32") return console.log(`편집기로 ${file}을 고친 뒤 Enter를 누르세요.`);
  console.log(`메모장에서 ${file}을 고치고 저장(Ctrl+S)한 뒤 메모장을 닫으세요.`);
  spawnSync("notepad", [file], { stdio: "ignore" });
}

async function readClipboard() {
  if (clipboardFile) return readFile(clipboardFile, "utf8");
  if (process.platform !== "win32") throw new Error("클립보드 읽기는 Windows PowerShell에서만 합니다(시험은 --clipboard-file).");
  return execFileSync("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw"], {
    encoding: "utf8",
  });
}

// 이슈 본문에서 그 글 줄을 체크하고 저장(gh issue edit --body-file). 숨은 표시는 그대로.
async function tickIssue(issue, postId, note) {
  const next = tickCandidate(issue.body, postId, note);
  if (next === issue.body) return console.log("(이슈에서 그 줄을 찾지 못해 체크하지 않았습니다)");
  if (!touchIssues) return console.log(`(시험) 이슈 #${issue.number}의 글 ${postId} 줄을 체크했을 것입니다:${note}`);
  await mkdir(".local", { recursive: true });
  const file = `.local/issue-${issue.number}-next.md`;
  await writeFile(file, next);
  gh("issue", "edit", String(issue.number), "--body-file", file);
  issue.body = next;
  console.log(`이슈 #${issue.number}: 글 ${postId} 체크${note}`);
}

function runDraft(file, candidate, publishedAt) {
  const args = ["scripts/notice-draft.mjs", file, candidate.articleUrl, "--published-at", publishedAt];
  if (dryRun) args.push("--dry-run");
  if (noGit) args.push("--no-git");
  if (fromOutput) args.push("--from-output", fromOutput);
  const r = spawnSync(process.execPath, args, { encoding: "utf8" });
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  console.log(output.trim());
  return { status: r.status, output };
}

async function copyBody(candidate) {
  for (;;) {
    if (!clipboardFile) {
      const key = (await ask("\n복사했으면 Enter만 누르세요(이 창에 붙여 넣지 마세요. 클립보드를 직접 읽어요) · 건너뛰기 s · 해당 없음 n · 끝내기 q: ")).toLowerCase();
      if (["s", "n", "q"].includes(key)) return { action: key };
    }
    const raw = await readClipboard();
    if ([...raw.trim()].length < MIN_CHARS) {
      console.log(`복사한 글이 ${[...raw.trim()].length}자예요(${MIN_CHARS}자 미만). 제목부터 본문 끝까지 다시 복사해 주세요.`);
      if (clipboardFile) return { action: "q" };
      continue;
    }
    if (!looksLikeSamePost(raw, candidate.title)) {
      console.log("다른 글일 수 있음: 복사한 내용에 이 글의 제목이 보이지 않아요.");
      const key = clipboardFile ? "y" : (await ask("다시 복사 r · 그대로 진행 y: ")).toLowerCase();
      if (key !== "y") continue;
    }
    const { text, found } = trimCopiedBody(raw, candidate.title);
    if (!found) console.log("(제목 줄을 찾지 못해 복사한 글을 그대로 저장합니다)");
    return { action: "ok", text };
  }
}

async function handle(candidate, issue) {
  console.log(`\n▶ ${cleanTitle(candidate.title)} (${candidate.date ?? "게시일 모름"}, ${candidate.boardName})`);
  openListPage(candidate.listUrl);
  console.log(`목록에서 '${cleanTitle(candidate.title)}' 글을 클릭 → 제목부터 본문 끝까지 드래그해 복사(Ctrl+C) → 이 창에서 Enter만(붙여 넣기 X).`);
  console.log("본문이 포스터 이미지뿐인 글은 복사할 글자가 없어요 → s로 건너뛰고 손으로 넣어 주세요.");
  console.log("건너뛰기 s · 해당 없음 n · 끝내기 q");

  for (;;) {
    const copied = await copyBody(candidate);
    if (copied.action === "q") return "quit";
    if (copied.action === "s") return "skip";
    if (copied.action === "n") {
      await tickIssue(issue, candidate.postId, " (해당 없음)");
      return "done";
    }

    await mkdir(".local/notices", { recursive: true });
    const file = `.local/notices/${candidate.postId}.txt`;
    await writeFile(file, copied.text);
    const firstLine = copied.text.split("\n")[0].trim();
    console.log(`저장: ${file} (${[...copied.text].length}자) · 첫 줄: ${firstLine}`);

    let publishedAt = candidate.date;
    while (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt ?? "")) publishedAt = await ask("게시일(YYYY-MM-DD)을 입력하세요: ");

    let { status, output } = runDraft(file, candidate, publishedAt);
    // 전화번호 · 이메일 줄은 자동으로 가려집니다(12/1). 그래도 개인정보 의심으로 버려지면 담당자 이름 · 학번이 남은 것:
    // 메모장에서 그 줄을 사람이 지운 뒤 같은 파일로 다시 실행(지시서 11/30-1의 5번)
    while (status !== 0 && !clipboardFile && /개인정보 의심/.test(output)) {
      const key = (await ask("\n개인정보 의심 표현이 있어요(전화번호 · 이메일은 자동으로 가렸어요). 메모장에서 담당자 이름 · 학번 줄을 지우고 다시 실행 e · 그만 Enter: ")).toLowerCase();
      if (key !== "e") break;
      openInEditor(file);
      ({ status, output } = runDraft(file, candidate, publishedAt));
    }
    // 그 밖의 이유로 버려져도 같은 파일을 메모장에서 고쳐 다시 실행할 수 있게 합니다(고친 내용은 PR에 적기).
    while (status !== 0 && !clipboardFile) {
      const key = (await ask("\n초안이 버려졌어요. 메모장에서 고쳐 다시 실행 e · 다시 복사 r · 해당 없음으로 체크 n · 그냥 두기 Enter: ")).toLowerCase();
      if (key === "e") {
        openInEditor(file);
        ({ status, output } = runDraft(file, candidate, publishedAt));
        continue;
      }
      if (key === "r") break;
      if (key === "n") await tickIssue(issue, candidate.postId, " (해당 없음)");
      return "done";
    }
    if (status === 0) {
      const pr = /Draft PR: (\S+)/.exec(output)?.[1];
      if (pr && touchIssues) gh("issue", "comment", String(issue.number), "--body", `글 ${candidate.postId} → ${pr}`);
      const prNo = pr ? /\/pull\/(\d+)/.exec(pr)?.[1] : null;
      await tickIssue(issue, candidate.postId, prNo ? ` → Draft PR #${prNo}` : dryRun ? " → (dry-run)" : " → 초안 만듦");
      return "done";
    }
    if (clipboardFile) return "fail";
    // 위에서 r(다시 복사)을 고른 경우: 처음부터 다시 복사
  }
}

async function main() {
  const issues = await loadIssues();
  const all = issues.flatMap((issue) => parseIssueCandidates(issue.body).map((c) => ({ ...c, issue })));
  let left = sortCandidates(all.filter((c) => c.candidate && !c.checked));
  if (!left.length) return console.log("남은 후보 없음");

  for (;;) {
    console.log("\n=== 처리할 후보 ===");
    left.forEach((c, i) => {
      const hint = deadlineHint(c.title);
      console.log(`${i + 1}. ${cleanTitle(c.title)} · ${c.date ?? "?"} · ${c.boardName}${hint ? ` · ${hint}` : ""}`);
    });
    const answer = pickOption ?? (await ask("\n번호를 고르세요(Enter = 1, 끝내기 q): "));
    if (answer.toLowerCase() === "q") break;
    const index = answer === "" ? 0 : Number(answer) - 1;
    const chosen = left[index];
    if (!chosen) {
      console.log("없는 번호예요.");
      if (pickOption) break;
      continue;
    }
    const result = await handle(chosen, chosen.issue);
    if (result === "quit" || pickOption) break;
    if (result === "done") left = left.filter((c) => c !== chosen);
    if (!left.length) {
      console.log("\n남은 후보 없음");
      break;
    }
    if (!dryRun && !noGit) {
      const dirty = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).stdout.trim();
      if (dirty) {
        console.log("\n작업 폴더에 커밋하지 않은 변경이 있어 여기서 멈춥니다. 정리한 뒤 다시 실행하세요.");
        break;
      }
    }
    if ((await ask("\n다음 후보로 갈까요? (Enter = 예, q = 끝내기): ")).toLowerCase() === "q") break;
  }
}

main()
  .catch((error) => {
    console.error("notice:next 실패:", error.message);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
