// 경로 A(학사일정 → 마감 공지 초안)를 확인합니다. 실행: npm test
// 학사일정 수집본(shared/academicCalendar.js)은 실제 파일을 쓰고, 기준일은 2026-11-28로 고정합니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACADEMIC_CALENDAR } from "../../shared/academicCalendar.js";
import { DEADLINES } from "../../shared/deadlines.js";
import { buildResponse } from "../../api/deadlines.js";
import {
  CALENDAR_DEPT,
  EXCLUDE_WORDS,
  STUDENT_ACTION_WORDS,
  calendarComparisonTable,
  calendarTitle,
  formatCalendarEntry,
  insertCalendarEntries,
  pickCandidates,
  reviewNotes,
  semesterLabel,
  toDeadlineEntry,
} from "./calendarDeadlines.mjs";

const ITEMS = ACADEMIC_CALENDAR.items;
const TODAY = "2026-11-28";
const byId = (id) => ITEMS.find((i) => i.id === id);
const pickedIds = (opts = {}) => pickCandidates(ITEMS, { today: TODAY, days: 90, ...opts }).map((i) => i.id);

test("후보(2026-11-28 · 90일): 성적 열람 및 정정 · 휴복학 · 사전수강 · 수강신청 2건이 있고, 성적입력 · 개강 · 종강 · 공휴일은 없음", () => {
  const ids = pickedIds();
  for (const id of ["11360-03-21", "11360-04-04", "11360-04-05", "11360-04-08", "11360-04-10"]) assert.ok(ids.includes(id), id);
  for (const id of ["11360-03-18", "11360-03-17", "11360-03-19", "11360-03-20", "11360-04-01", "11360-04-06"]) assert.ok(!ids.includes(id), id);
  assert.deepEqual(EXCLUDE_WORDS, ["성적입력"]);
  assert.deepEqual(STUDENT_ACTION_WORDS, ["신청", "등록", "접수", "변경", "취소", "정정", "포기", "제출"]);
  // 마감일 순
  const dates = pickCandidates(ITEMS, { today: TODAY, days: 90 }).map((i) => i.endDate || i.startDate);
  assert.deepEqual(dates, [...dates].sort());
});

test("기간 경계: 마감일(끝 날짜, 없으면 시작 날짜)이 today ~ today + days 안", () => {
  // 11360-03-21(12/28~1/4)은 끝 날짜 1/4 기준: 37일 뒤
  assert.ok(pickedIds({ days: 37 }).includes("11360-03-21"));
  assert.ok(!pickedIds({ days: 36 }).includes("11360-03-21"));
  assert.ok(!pickedIds({ today: "2027-01-05" }).includes("11360-03-21"));
  assert.throws(() => pickCandidates(ITEMS, { today: "11/28" }), /YYYY-MM-DD/);
});

test("항목 모양: id 접두사 cal- · 시각 +09:00 · startsAt < deadline · url이 hufs.ac.kr · checked 없음", () => {
  for (const item of pickCandidates(ITEMS, { today: TODAY, days: 90 })) {
    const e = toDeadlineEntry(item);
    assert.equal(e.id, `cal-${item.id}`);
    assert.match(e.deadline, /^\d{4}-\d{2}-\d{2}T23:59:00\+09:00$/);
    if (e.startsAt !== undefined) {
      assert.match(e.startsAt, /^\d{4}-\d{2}-\d{2}T00:00:00\+09:00$/);
      assert.ok(Date.parse(e.startsAt) < Date.parse(e.deadline), e.id);
    }
    assert.match(new URL(e.url).hostname, /(^|\.)hufs\.ac\.kr$/);
    assert.equal(e.checked, undefined);
    assert.deepEqual(e.dept, CALENDAR_DEPT);
    assert.equal(e.category, "academic");
    assert.equal(e.title.en, "");
  }
  const reg = toDeadlineEntry(byId("11360-04-08"));
  assert.equal(reg.deadline, "2027-02-12T23:59:00+09:00");
  assert.equal(reg.startsAt, "2027-02-10T00:00:00+09:00");
  assert.equal(toDeadlineEntry(byId("11360-04-05")).startsAt, undefined); // 하루짜리는 시작 없음
});

test("학기 표시: 학기 · 학년도가 없는 이름에만 붙임", () => {
  assert.equal(semesterLabel("2027-1"), "2027학년도 제1학기");
  assert.equal(semesterLabel("2026-2"), "2026학년도 제2학기");
  assert.equal(semesterLabel("2026-winter"), null);
  assert.equal(semesterLabel(null), null);
  assert.equal(calendarTitle(byId("11360-04-08")), "2027학년도 제1학기 수강신청(2~4학년)");
  assert.equal(calendarTitle(byId("11360-04-10")), "2027학년도 제1학기 수강신청(1학년, 전체)");
  assert.equal(calendarTitle(byId("11360-04-04")), byId("11360-04-04").name); // 이미 "2027학년도 제1학기 …"
  assert.equal(calendarTitle(byId("11360-03-21")), "제2학기 성적 열람 및 정정"); // "학기"가 있으면 그대로
  assert.equal(calendarTitle({ name: "수강신청", targetSemester: null }), "수강신청");
});

test("이미 있는 cal- id는 건너뜀, 비슷한 공지가 ±3일이면 중복 의심 메모", () => {
  const existing = [{ id: "cal-11360-04-08" }];
  assert.ok(!pickedIds({ existing }).includes("11360-04-08"));
  assert.ok(pickedIds({ existing }).includes("11360-04-10"));

  const item = byId("11360-04-08");
  const similar = { id: "notice-1", title: { ko: "[서울] 2027학년도 1학기 수강신청 일정 안내" }, deadline: "2027-02-13T16:00:00+09:00" };
  const far = { ...similar, id: "notice-2", deadline: "2027-02-20T16:00:00+09:00" };
  const other = { id: "notice-3", title: { ko: "국가장학금 신청" }, deadline: "2027-02-12T18:00:00+09:00" };
  const notes = reviewNotes(item, [similar, far, other]);
  assert.ok(notes.includes("중복 의심: notice-1"));
  assert.ok(!notes.some((n) => n.includes("notice-2") || n.includes("notice-3")));
  assert.ok(notes.some((n) => n.startsWith("시각 없음 → 23:59")));
  assert.ok(notes.some((n) => n.startsWith("부서 없음 → '학사일정'")));
  assert.ok(notes.some((n) => n.startsWith("학생이 하는 일이 맞는지")));
});

test("checked가 없어 deadlines.js에 넣어도 api/deadlines.js 응답에 나오지 않음, 넣기는 id로 중복을 막음", () => {
  const entries = pickCandidates(ITEMS, { today: TODAY, days: 90 }).map(toDeadlineEntry);
  const now = Date.parse("2027-02-05T12:00:00+09:00");
  // main에 checked된 학사일정 항목이 있어도(11/30 #139) 여기서는 새로 만든 checked 없는 초안만 본다
  const base = DEADLINES.filter((d) => !d.id.startsWith("cal-"));
  const body = buildResponse([...base, ...entries], now);
  assert.ok(!body.items.some((i) => i.id.startsWith("cal-")));

  const source = readFileSync(new URL("../../shared/deadlines.js", import.meta.url), "utf8")
    .replace(/\r?\n  \{\r?\n    id: "cal-[\s\S]*?\r?\n  \},/g, ""); // 기존 학사일정 항목은 빼고 넣기 시험
  const next = insertCalendarEntries(source, entries);
  for (const e of entries) assert.ok(next.includes(`id: "${e.id}"`), e.id);
  assert.ok(next.trimEnd().endsWith("];"));
  assert.throws(() => insertCalendarEntries(next, entries.slice(0, 1)), /id가 겹칩니다/);
  assert.equal(insertCalendarEntries(source, []), source);
  assert.doesNotMatch(formatCalendarEntry(entries[0]), /checked: \{ on: "\d/); // checked는 주석으로만
});

test("비교표: 학사일정 원문 줄(이름 · 시작 · 끝 · 출처)과 입력값", () => {
  const item = byId("11360-04-08");
  const table = calendarComparisonTable(item, toDeadlineEntry(item));
  assert.match(table, /\| 제목 \| 2027학년도 제1학기 수강신청\(2~4학년\) \| 이름: 수강신청\(2~4학년\) \(대상 학기 2027-1\) \| \[ \] \|/);
  assert.match(table, /\| 마감 \| 2027-02-12T23:59:00\+09:00 \| 끝: 2027-02-12 \(시각 없음\) \| \[ \] \|/);
  assert.match(table, /학사일정 행 11360-04-08/);
});
