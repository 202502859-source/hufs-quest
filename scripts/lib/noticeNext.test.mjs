// 경로 B(notice:next)를 확인합니다. 실행: npm test
// 예시 공지 글은 모두 지어낸 내용입니다(실제 공지 본문 · 사람 이름 · 전화번호 없음).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { BOARDS, buildIssue, findNewPosts, parseIssueCandidates, seenIdsFromText } from "./noticeWatch.mjs";
import {
  cleanTitle,
  deadlineHint,
  hintDate,
  looksLikeSamePost,
  sortCandidates,
  tickCandidate,
  trimCopiedBody,
} from "./noticeNext.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// 지어낸 새 글 3건(제목에 괄호 · 쉼표, 게시판 이름에 괄호) + 후보가 아닌 글 1건
function sampleIssue() {
  const posts = [
    { id: "hufs/2182/900001", site: "hufs", boardNo: "2182", postId: "900001", title: "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8) 새글", date: "2026-11-27" },
    { id: "student/2431/900002", site: "student", boardNo: "2431", postId: "900002", title: "[서울] 예시 기숙사 입사 신청 안내", date: "2026-11-28" },
    { id: "hufs/2180/900003", site: "hufs", boardNo: "2180", postId: "900003", title: "예시 진로 특강 안내", date: "2026-11-26" },
    { id: "hufs/2180/900004", site: "hufs", boardNo: "2180", postId: "900004", title: "예시 보안 업데이트 권고", date: "2026-11-26" },
  ];
  const fresh = findNewPosts(posts, []).map((p) =>
    p.site === "student" ? { ...p, boardName: "학생지원·장학팀 장학(공지)", listUrl: BOARDS[3].url } : { ...p, boardName: "장학", listUrl: BOARDS[2].url },
  );
  return buildIssue(fresh, "2026-11-28").body;
}

test("왕복: buildIssue가 만든 본문을 parseIssueCandidates가 그대로 읽음(제목 괄호 · 쉼표, 게시판 괄호, 접힌 줄)", () => {
  const list = parseIssueCandidates(sampleIssue());
  assert.equal(list.length, 4);
  const [a, b, c, d] = list;
  assert.equal(a.title, "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8) 새글");
  assert.equal(a.date, "2026-11-27");
  assert.equal(a.boardName, "장학");
  assert.deepEqual(a.tags, ["마감 후보"]);
  assert.equal(a.postId, "900001");
  assert.equal(a.listUrl, BOARDS[2].url);
  assert.equal(a.articleUrl, "https://www.hufs.ac.kr/bbs/hufs/2182/900001/artclView.do");
  assert.equal(b.boardName, "학생지원·장학팀 장학(공지)");
  assert.equal(b.articleUrl, "https://student.hufs.ac.kr/bbs/student/2431/900002/artclView.do");
  assert.deepEqual(c.tags, ["행사 후보"]);
  assert.ok(a.candidate && b.candidate && c.candidate);
  assert.equal(d.candidate, false); // 접힌 "그 밖의 새 글"
  assert.deepEqual(d.tags, []);
  assert.ok(list.every((x) => x.checked === false && x.raw.startsWith("- [ ] ")));
});

test("체크된 줄(뒤에 메모가 붙은 줄)도 읽고, 형식이 아닌 게시일은 null", () => {
  const ticked = tickCandidate(sampleIssue(), "900001", " → Draft PR #130");
  const a = parseIssueCandidates(ticked).find((x) => x.postId === "900001");
  assert.equal(a.checked, true);
  assert.equal(a.title, "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8) 새글");
  const bad = "- [ ] 예시 (2026-13-45, 장학, 마감 후보) — [목록에서 열기](https://www.hufs.ac.kr/hufs/11283/subview.do) · 글 1 · [원문 주소](https://www.hufs.ac.kr/bbs/hufs/2182/1/artclView.do)";
  assert.equal(parseIssueCandidates(bad)[0].date, null);
});

test("마감 추정(deadlineHint): 여러 표현 · 없는 경우", () => {
  assert.equal(deadlineHint("장학생 선발(~12/5)"), "마감 추정 12/5");
  assert.equal(deadlineHint("장학생 선발 (~ 1/5)"), "마감 추정 1/5");
  assert.equal(deadlineHint("신청 안내 12.5.(금)까지"), "마감 추정 12/5");
  assert.equal(deadlineHint("신청 안내 12. 10.까지"), "마감 추정 12/10");
  assert.equal(deadlineHint("서류 12월 5일 마감"), "마감 추정 12/5");
  assert.equal(deadlineHint("접수 12월 9일(화)까지"), "마감 추정 12/9");
  assert.equal(deadlineHint("접수 12/3까지"), "마감 추정 12/3");
  assert.equal(deadlineHint("2026학년도 2학기(동계방학) 국가근로 장학생 모집 안내"), null);
  assert.equal(deadlineHint("2027년 1학기 수강신청 안내"), null);
  assert.equal(hintDate("선발(~1/5)", "2026-12-20"), "2027-01-05"); // 12월 글의 1월 마감은 다음 해
  assert.equal(hintDate("선발(~12/8)", "2026-11-27"), "2026-12-08");
  assert.equal(hintDate("안내", "2026-11-27"), null);
});

test("정렬: 마감 후보 먼저 → 마감 추정이 가까운 순 → 게시일 최신순", () => {
  const list = [
    { title: "행사 안내", date: "2026-11-29", tags: ["행사 후보"] },
    { title: "신청 안내", date: "2026-11-26", tags: ["마감 후보"] },
    { title: "신청 안내 최신", date: "2026-11-28", tags: ["마감 후보"] },
    { title: "선발(~12/20)", date: "2026-11-20", tags: ["마감 후보"] },
    { title: "선발(~12/8)", date: "2026-11-21", tags: ["마감 후보"] },
  ];
  assert.deepEqual(sortCandidates(list).map((c) => c.title), ["선발(~12/8)", "선발(~12/20)", "신청 안내 최신", "신청 안내", "행사 안내"]);
});

test("본문만 남기기: 메뉴 · 바닥글이 섞인 복사본에서 제목 줄 ~ 이전글 앞, 제목이 없으면 found: false", () => {
  const copied = [
    "본문 바로가기메뉴 바로가기",
    "대학 생활 공지 학사 장학",
    "(공통)(교외) 가나다재단 (예시, 지어냄) 장학생 선발(~12/8)",
    "작성자 장학팀 조회수 10 등록일 2026.11.27",
    "1. 신청기간: 2026. 11. 27.(금) ~ 12. 8.(화) 17:00",
    "2. 대상: 예시 대상(지어낸 내용)",
    "이전글\t예시 이전 글",
    "다음글\t예시 다음 글",
    "서울캠퍼스 (02450) 예시 주소 Tel. 00-0000-0000",
  ].join("\r\n");
  const title = "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8) 새글";
  const { text, found } = trimCopiedBody(copied, title);
  assert.equal(found, true);
  assert.match(text, /^\(공통\)\(교외\) 가나다재단/);
  assert.match(text, /2\. 대상: 예시 대상/);
  assert.doesNotMatch(text, /이전글|다음글|Tel\.|본문 바로가기/);
  const miss = trimCopiedBody("관련 없는 글\n이전글 x", title);
  assert.equal(miss.found, false);
  assert.equal(miss.text, "관련 없는 글\n이전글 x");
  assert.equal(looksLikeSamePost(copied, title), true);
  assert.equal(looksLikeSamePost("전혀 다른 공지 제목입니다", title), false);
  assert.equal(cleanTitle("예시 안내 새글"), "예시 안내");
});

test("이슈 체크: 대상 줄만 바뀌고 숨은 표시의 개수 · 내용은 그대로", () => {
  const body = sampleIssue();
  const next = tickCandidate(body, "900002", " (해당 없음)");
  const before = body.split("\n");
  const after = next.split("\n");
  assert.equal(after.length, before.length);
  const changed = before.map((l, i) => (l === after[i] ? null : i)).filter((i) => i !== null);
  assert.equal(changed.length, 1);
  assert.match(after[changed[0]], /^- \[x\] \[서울\] 예시 기숙사 입사 신청 안내 .* · 글 900002 · .*\(해당 없음\)$/);
  assert.deepEqual(seenIdsFromText(next), seenIdsFromText(body));
  assert.equal((next.match(/<!-- notice-seen: /g) ?? []).length, 4);
  assert.equal(tickCandidate(next, "900002", " again"), next); // 이미 체크됐으면 그대로
  assert.equal(tickCandidate(body, "777777", " x"), body); // 없는 글이면 그대로
});

test("정적 검사: notice:next 코드에 본문 주소 요청(fetch · http.request · https.request)이 없고, 브라우저로 여는 주소는 isAllowedListUrl을 거침", () => {
  for (const file of ["../notice-next.mjs", "./noticeNext.mjs"]) {
    const code = read(file);
    assert.doesNotMatch(code, /fetch\(|https?\.request|https?\.get\(/, file);
  }
  const code = read("../notice-next.mjs");
  const open = code.slice(code.indexOf("function openListPage"), code.indexOf("async function readClipboard"));
  assert.match(open, /if \(!isAllowedListUrl\(url\)\) throw/);
  assert.doesNotMatch(code, /console\.log\([^)]*copied\.text\)|console\.log\(raw\)|console\.log\(text\)/); // 본문 통째로 출력하지 않음
});

test("처음부터 끝까지(파일로 시험): --issue-file · --clipboard-file · --pick 1 · --dry-run · --from-output → 비교표, 파일 안 고침, AI · gh 없음", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "notice-next-"));
  const issueFile = path.join(dir, "issue.md");
  const clipFile = path.join(dir, "clip.txt");
  const outFile = path.join(dir, "output.txt");
  writeFileSync(issueFile, sampleIssue());
  writeFileSync(
    clipFile,
    [
      "메뉴 바로가기",
      "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8)",
      "작성자 예시 등록일 2026.11.27",
      "1. 신청기간: 2026. 11. 27.(금) ~ 12. 8.(화) 17:00",
      "2. 신청대상: 예시 재단이 정한 기준을 충족하는 학부 재학생(이 글은 시험용으로 지어낸 내용입니다)",
      "3. 선발인원: 예시 0명, 장학금은 예시 금액으로 지급하며 세부 내용은 지어낸 것입니다.",
      "4. 제출서류: 예시 신청서 1부, 예시 추천서 1부(시험용 문장으로 실제 공지와 무관합니다)",
      "이전글\t예시",
    ].join("\n"),
  );
  const extracted = {
    title: "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8)",
    dept: "장학팀",
    category: "scholarship",
    startsAt: null,
    deadline: "2026-12-08T17:00:00+09:00",
    evidence: { title: "[공통][교외] 가나다재단 (예시, 지어냄) 장학생 선발(~12/8)", deadline: "1. 신청기간: 2026. 11. 27.(금) ~ 12. 8.(화) 17:00" },
    reviewNotes: [],
  };
  const draft = { id: "notice-900001", title: { ko: extracted.title, en: "" }, dept: { ko: "장학팀", en: "" }, category: "scholarship", deadline: extracted.deadline, url: "https://www.hufs.ac.kr/bbs/hufs/2182/900001/artclView.do" };
  writeFileSync(outFile, `=== 공지 추출 JSON 초안 ===\n${JSON.stringify(extracted, null, 2)}\n\n=== shared/deadlines.js 입력용 초안 ===\n${JSON.stringify(draft, null, 2)}\n`);

  const root = new URL("../../", import.meta.url);
  const deadlinesBefore = readFileSync(new URL("shared/deadlines.js", root), "utf8");
  const saved = new URL(".local/notices/900001.txt", root);
  const report = new URL(".local/notice-draft-900001.md", root);
  try {
    const r = spawnSync(
      process.execPath,
      ["scripts/notice-next.mjs", "--issue-file", issueFile, "--clipboard-file", clipFile, "--pick", "1", "--dry-run", "--from-output", outFile],
      { cwd: root, encoding: "utf8", input: "" },
    );
    const out = `${r.stdout}${r.stderr}`;
    assert.equal(r.status, 0, out);
    assert.match(out, /1\. \[공통\]\[교외\] 가나다재단 \(예시, 지어냄\) 장학생 선발\(~12\/8\) · 2026-11-27 · 장학 · 마감 추정 12\/8/);
    assert.match(out, /\(시험\) 목록 페이지: https:\/\/www\.hufs\.ac\.kr\/hufs\/11283\/subview\.do/);
    assert.match(out, /저장: \.local\/notices\/900001\.txt \(\d+자\) · 첫 줄: \[공통\]\[교외\] 가나다재단/);
    assert.match(out, /=== 원문 근거 문장 ↔ 입력값 비교표 ===/);
    assert.match(out, /\(--dry-run\) 파일을 고치지 않았습니다/);
    assert.match(out, /\(시험\) 이슈 #0의 글 900001 줄을 체크했을 것입니다/);
    assert.doesNotMatch(out, /4\. 제출서류/); // 본문을 통째로 출력하지 않음
    const savedText = readFileSync(saved, "utf8");
    assert.match(savedText, /^\[공통\]\[교외\] 가나다재단/);
    assert.doesNotMatch(savedText, /메뉴 바로가기|이전글/);
    assert.equal(readFileSync(new URL("shared/deadlines.js", root), "utf8"), deadlinesBefore);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    // 시험용 글 번호(900001~900004)로 생긴 로컬 파일은 모두 지움
    for (const id of ["900001", "900002", "900003", "900004"]) {
      for (const f of [`.local/notices/${id}.txt`, `.local/notice-draft-${id}.md`]) {
        const file = new URL(f, root);
        if (existsSync(file)) rmSync(file);
      }
    }
  }
});
