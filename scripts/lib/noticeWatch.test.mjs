import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BOARDS,
  isAllowedListUrl,
  parseNoticeList,
  isGlobalOnly,
  findNewPosts,
  buildIssue,
  seenIdsFromText,
  markerFor,
} from "./noticeWatch.mjs";

// 11/26 저장한 목록 페이지의 표 부분(본문 아님)
const hufsList = readFileSync(new URL("./fixtures/notice-list-hufs-11282.html", import.meta.url), "utf8");
const studentList = readFileSync(new URL("./fixtures/notice-list-student-12767.html", import.meta.url), "utf8");

test("고정 목록 4곳만 허용: /bbs/ · ?enc= · 목록 밖 주소 · http는 거부", () => {
  for (const b of BOARDS) assert.ok(isAllowedListUrl(b.url), b.url);
  assert.equal(BOARDS.length, 4);
  assert.equal(isAllowedListUrl("https://www.hufs.ac.kr/bbs/hufs/2181/272350/artclView.do"), false);
  assert.equal(isAllowedListUrl("https://www.hufs.ac.kr/hufs/11282/subview.do?enc=abc"), false);
  assert.equal(isAllowedListUrl("https://www.hufs.ac.kr/hufs/11284/subview.do"), false); // 채용: 목록에 없음
  assert.equal(isAllowedListUrl("http://www.hufs.ac.kr/hufs/11282/subview.do"), false);
  assert.equal(isAllowedListUrl("https://evil.example/hufs/11282/subview.do"), false);
});

test("목록 파싱: 제목 · 게시일 · 글 번호만, 중복 없이", () => {
  const posts = parseNoticeList(hufsList);
  assert.ok(posts.length >= 10, `학사 목록 ${posts.length}건`);
  const first = posts[0];
  assert.equal(first.id, "hufs/2181/272350");
  assert.equal(first.postId, "272350");
  assert.match(first.title, /학생예비군/);
  assert.equal(first.date, "2026-11-23");
  assert.equal(new Set(posts.map((p) => p.id)).size, posts.length);
  for (const p of posts) {
    assert.match(p.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(p.title.length > 0);
    assert.equal(p.dept, undefined); // 작성자 칸은 읽지 않음
  }
  const student = parseNoticeList(studentList);
  assert.ok(student.length >= 10);
  assert.ok(student.every((p) => p.site === "student" && p.boardNo === "2431"));
});

test("글로벌캠퍼스 전용 제목은 뺌", () => {
  assert.equal(isGlobalOnly("[글로벌] 2026학년도 2학기 면학장학금 신청 안내"), true);
  assert.equal(isGlobalOnly("학과 신청 공고-글로벌자유전공(글로벌)/글로벌스"), true);
  assert.equal(isGlobalOnly("글로벌홀 기숙사 입사 안내"), false);
  assert.equal(isGlobalOnly("2026학년도 동계방학 HUFS Dorm 사생 모집"), false);
});

test("새 글 비교 · 마감/행사 후보 표시", () => {
  const posts = parseNoticeList(studentList);
  const seen = posts.slice(1).map((p) => p.id);
  const fresh = findNewPosts(posts, seen);
  assert.ok(fresh.every((p) => !seen.includes(p.id)));
  assert.ok(fresh.every((p) => !isGlobalOnly(p.title)));
  assert.deepEqual(findNewPosts(posts, posts.map((p) => p.id)), []);

  const tagged = findNewPosts(
    [
      { id: "hufs/2182/1", title: "2027학년도 장학생 선발 신청 안내", date: "2026-11-26" },
      { id: "hufs/2180/2", title: "진로 특강 안내", date: "2026-11-26" },
      { id: "hufs/2180/3", title: "보안 업데이트 권고", date: "2026-11-26" },
    ],
    [],
  );
  assert.deepEqual(tagged.map((p) => [p.deadlineCandidate, p.eventCandidate]), [[true, false], [false, true], [false, false]]);
});

test("이슈: 새 글 없으면 null, 있으면 후보 체크리스트 + 모든 새 글의 '이미 본 글' 표시", () => {
  assert.equal(buildIssue([], "2026-11-26"), null);
  const fresh = findNewPosts(
    [
      { id: "hufs/2182/1", site: "hufs", boardNo: "2182", postId: "1", title: "장학생 모집", date: "2026-11-26" },
      { id: "hufs/2180/2", site: "hufs", boardNo: "2180", postId: "2", title: "보안 업데이트 권고", date: "2026-11-26" },
    ],
    [],
  ).map((p) => ({ ...p, boardName: "장학", listUrl: BOARDS[2].url }));
  const issue = buildIssue(fresh, "2026-11-26");
  assert.match(issue.title, /^\[공지 알림\] 2026-11-26 새 공지 2건 \(후보 1건\)$/);
  assert.match(issue.body, /- \[ \] 장학생 모집 \(2026-11-26, 장학, 마감 후보\)/);
  assert.match(issue.body, /<details>/);
  assert.deepEqual(seenIdsFromText(issue.body).sort(), ["hufs/2180/2", "hufs/2182/1"]);
  assert.equal(seenIdsFromText(markerFor("student/2431/5")).at(0), "student/2431/5");
  assert.doesNotMatch(issue.body, /\d{2,4}-\d{3,4}-\d{4}/); // 전화번호 없음
});

// ───────── 경로 A(11/29): 학사일정 마감 후보 구획 ─────────
import {
  calendarMarkerFor,
  calendarSeenIdsFromText,
  findNewCalendarCandidates,
} from "./noticeWatch.mjs";
import { pickCandidates } from "./calendarDeadlines.mjs";
import { ACADEMIC_CALENDAR } from "../../shared/academicCalendar.js";

const calendar30 = pickCandidates(ACADEMIC_CALENDAR.items, { today: "2026-12-05", days: 30 });

test("학사일정 후보: 새 공지가 없어도 이슈를 만들고, 구획 · calendar-seen 표시를 남김", () => {
  assert.ok(calendar30.length >= 1);
  const issue = buildIssue([], "2026-12-05", { calendarCandidates: calendar30 });
  assert.match(issue.title, /^\[공지 알림\] 2026-12-05 새 공지 0건 \(후보 0건\) · 학사일정 후보 \d+건$/);
  assert.match(issue.body, /### 학사일정 마감 후보/);
  assert.match(issue.body, /- \[ \] 제2학기 성적 열람 및 정정 \(2026-12-28~2027-01-04\) — PC에서 npm\.cmd run notice:calendar/);
  assert.deepEqual(calendarSeenIdsFromText(issue.body).sort(), calendar30.map((c) => c.id).sort());
  assert.deepEqual(seenIdsFromText(issue.body), []); // notice-seen과 섞이지 않음
  assert.equal(calendarSeenIdsFromText(calendarMarkerFor("11360-04-04")).at(0), "11360-04-04");
  assert.equal(buildIssue([], "2026-12-05", { calendarCandidates: [] }), null);
  assert.equal(buildIssue([], "2026-12-05"), null);
});

test("학사일정 후보: 두 번째 실행에서는 이미 알린 후보가 빠지고, 기존 notice-seen 동작은 그대로", () => {
  const first = buildIssue([], "2026-12-05", { calendarCandidates: calendar30 });
  const again = findNewCalendarCandidates(calendar30, calendarSeenIdsFromText(first.body));
  assert.deepEqual(again, []);
  assert.equal(buildIssue([], "2026-12-06", { calendarCandidates: again }), null);

  const posts = [{ id: "hufs/2182/9", site: "hufs", boardNo: "2182", postId: "9", title: "장학생 모집", date: "2026-12-05" }];
  const fresh = findNewPosts(posts, []).map((p) => ({ ...p, boardName: "장학", listUrl: BOARDS[2].url }));
  const both = buildIssue(fresh, "2026-12-05", { calendarCandidates: calendar30 });
  assert.deepEqual(seenIdsFromText(both.body), ["hufs/2182/9"]);
  assert.equal(calendarSeenIdsFromText(both.body).length, calendar30.length);
  const plain = buildIssue(fresh, "2026-12-05");
  assert.doesNotMatch(plain.body, /학사일정|calendar-seen/); // 후보를 안 넘기면 예전과 같은 본문
  assert.match(plain.title, /^\[공지 알림\] 2026-12-05 새 공지 1건 \(후보 1건\)$/);
});
