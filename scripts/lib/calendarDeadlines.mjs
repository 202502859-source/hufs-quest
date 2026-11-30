/*
 * 마감 임박 공지 "경로 A"(작업지시서 11/28~11/30, 11/29 1번) — 학사일정에서 마감 공지 초안을 만드는 순수 함수 모음.
 * 네트워크 · 파일 · git은 scripts/calendar-deadlines.mjs와 scripts/notice-watch.mjs가 하고, 이 파일은 계산만 합니다.
 *
 * 재료: shared/academicCalendar.js(학사일정 페이지 /hufs/11360/subview.do 수집본, 자동 생성 파일 · 직접 고치지 않음)
 * 원칙
 *  - 학사일정에는 부서와 시각이 없습니다. 부서는 "학사일정"으로 두고, 시각은 23:59로 두되 확인할 것에 남깁니다(지어내지 않음).
 *  - checked는 넣지 않습니다. 사람이 학사일정 페이지와 대조한 뒤에만 채웁니다(tests/deadlines.test.js · api/deadlines.js 안전장치).
 */

// 학생이 기간 안에 해야 하는 일을 나타내는 낱말. 이름에 하나라도 있으면 후보.
export const STUDENT_ACTION_WORDS = ["신청", "등록", "접수", "변경", "취소", "정정", "포기", "제출"];
// 학생이 하는 일이 아닌 행(교원 업무 등). 이름에 하나라도 있으면 뺌.
export const EXCLUDE_WORDS = ["성적입력"];

export const CALENDAR_ID_PREFIX = "cal-";
export const CALENDAR_DEPT = Object.freeze({ ko: "학사일정", en: "Academic Calendar" });
export const DEFAULT_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
const addDays = (date, days) => new Date((dayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);

// 마감일 = 끝 날짜가 있으면 끝 날짜, 없으면 시작 날짜
export const deadlineDateOf = (item) => item?.endDate || item?.startDate || null;
export const calendarEntryId = (item) => `${CALENDAR_ID_PREFIX}${item.id}`;

// "2027-1" → "2027학년도 제1학기", "2026-2" → "2026학년도 제2학기". 그 밖(계절학기 등 · null)은 null.
export function semesterLabel(targetSemester) {
  const m = /^(\d{4})-([12])$/.exec(targetSemester ?? "");
  return m ? `${m[1]}학년도 제${m[2]}학기` : null;
}

// 제목: 이름 원문 그대로. 이름에 "학기"도 "학년도"도 없으면 앞에 학기 표시를 붙입니다.
export function calendarTitle(item) {
  const name = String(item.name ?? "").trim();
  const label = semesterLabel(item.targetSemester);
  if (!label || /학기|학년도/.test(name)) return name;
  return `${label} ${name}`;
}

/**
 * 학사일정 행 → 마감 공지 후보
 *   today: "YYYY-MM-DD"(한국 날짜), days: 앞으로 며칠 안(마감일 기준, today 포함)
 *   existing: 이미 들어 있는 DEADLINES(같은 cal- id가 있으면 뺌)
 */
export function pickCandidates(items, { today, days = DEFAULT_DAYS, existing = [] } = {}) {
  if (!DATE.test(today ?? "")) throw new Error("today는 YYYY-MM-DD 형식이어야 합니다.");
  if (!Number.isInteger(days) || days < 0) throw new Error("days는 0 이상의 정수여야 합니다.");
  const last = addDays(today, days);
  const taken = new Set(existing.map((d) => d.id));
  return (items ?? [])
    .filter((item) => {
      const date = deadlineDateOf(item);
      if (!DATE.test(date ?? "") || date < today || date > last) return false;
      const name = String(item.name ?? "");
      if (EXCLUDE_WORDS.some((w) => name.includes(w))) return false;
      if (!STUDENT_ACTION_WORDS.some((w) => name.includes(w))) return false;
      return !taken.has(calendarEntryId(item));
    })
    .sort((a, b) => deadlineDateOf(a).localeCompare(deadlineDateOf(b)) || a.id.localeCompare(b.id));
}

// 학사일정 행 → shared/deadlines.js 항목(checked 없음)
export function toDeadlineEntry(item) {
  const deadline = `${deadlineDateOf(item)}T23:59:00+09:00`;
  return {
    id: calendarEntryId(item),
    title: { ko: calendarTitle(item), en: "" },
    dept: { ...CALENDAR_DEPT },
    category: "academic",
    ...(item.endDate ? { startsAt: `${item.startDate}T00:00:00+09:00` } : {}),
    deadline,
    url: item.sourceUrl,
  };
}

// 중복 의심 비교용 핵심 낱말: 학년도 · 학기 · 숫자만인 낱말과 한 글자 낱말은 빼고,
// "2027학년도 (제)1학기"는 학기 표시 하나("2027-1")로 바꿔 넣습니다(표기가 달라도 같은 학기로 봄).
export function keyWords(title) {
  const text = String(title ?? "");
  const words = new Set(
    text
      .replace(/[[\](){}<>·,.~!?'"“”‘’:;/\\|※*-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !/^\d{4}(학년도|년)$/.test(w) && !/^제?\d학기$/.test(w) && !/^\d+학년$/.test(w)),
  );
  const semester = /(\d{4})\s*학년도\s*제?\s*([12])\s*학기/.exec(text);
  if (semester) words.add(`${semester[1]}-${semester[2]}`);
  return words;
}

/**
 * 사람이 확인할 것(검수 메모)
 *   기존 DEADLINES에 제목 핵심 낱말이 2개 이상 겹치고 마감이 ±3일인 항목이 있으면 "중복 의심: <id>"
 */
export function reviewNotes(item, existingDeadlines = []) {
  const notes = [
    "시각 없음 → 23:59로 둠. 실제 마감 시각은 관련 공지에서 확인",
    "부서 없음 → '학사일정'으로 둠. 담당 부서가 확인되면 고치기",
    "학생이 하는 일이 맞는지 확인(아니면 이 항목 삭제)",
  ];
  const mine = keyWords(calendarTitle(item));
  const myDay = dayNumber(deadlineDateOf(item));
  for (const d of existingDeadlines) {
    if (!d?.deadline || d.id === calendarEntryId(item)) continue;
    const theirDay = dayNumber(d.deadline.slice(0, 10));
    if (Math.abs(theirDay - myDay) > 3) continue;
    const theirs = keyWords(d.title?.ko);
    const shared = [...mine].filter((w) => theirs.has(w));
    if (shared.length >= 2) notes.push(`중복 의심: ${d.id}`);
  }
  return notes;
}

const q = (s) => JSON.stringify(s);

// 항목 → deadlines.js 모양의 코드 조각(checked 자리는 주석)
export function formatCalendarEntry(entry) {
  return [
    "  {",
    `    id: ${q(entry.id)},`,
    "    title: {",
    `      ko: ${q(entry.title.ko)},`,
    `      en: ${q(entry.title.en)},`,
    "    },",
    `    dept: { ko: ${q(entry.dept.ko)}, en: ${q(entry.dept.en)} },`,
    `    category: ${q(entry.category)},`,
    ...(entry.startsAt ? [`    startsAt: ${q(entry.startsAt)},`] : []),
    `    deadline: ${q(entry.deadline)},`,
    `    url: ${q(entry.url)},`,
    '    // 학사일정 초안(notice:calendar). 학사일정 페이지와 대조 뒤 아래 줄을 채우세요: checked: { on: "YYYY-MM-DD", by: "임현규" },',
    "  },",
  ].join("\n");
}

/**
 * deadlines.js 원본의 DEADLINES 배열 끝에 항목들을 넣은 새 원본.
 * 학사일정 항목은 모두 같은 학사일정 페이지 주소를 쓰므로 주소가 아니라 id로 중복을 막습니다.
 */
export function insertCalendarEntries(source, entries) {
  for (const entry of entries) {
    if (source.includes(`id: ${q(entry.id)}`)) throw new Error(`id가 겹칩니다: ${entry.id}`);
  }
  const start = source.indexOf("export const DEADLINES = [");
  if (start < 0) throw new Error("shared/deadlines.js에서 DEADLINES 배열을 찾지 못했습니다.");
  const end = source.indexOf("\n];", start);
  if (end < 0) throw new Error("DEADLINES 배열 끝을 찾지 못했습니다.");
  if (!entries.length) return source;
  return `${source.slice(0, end)}\n${entries.map(formatCalendarEntry).join("\n")}${source.slice(end)}`;
}

/** 학사일정 원문 줄(이름 · 시작 · 끝 · 출처) ↔ 입력값 비교표(마크다운) */
export function calendarComparisonTable(item, entry) {
  const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim() || "(없음)";
  const rows = [
    ["제목", entry.title.ko, `이름: ${item.name} (대상 학기 ${item.targetSemester ?? "없음"})`],
    ["부서", entry.dept.ko, "(학사일정에 부서 없음)"],
    ["분류", entry.category, "학사일정"],
    ["시작", entry.startsAt ?? "", item.endDate ? `시작: ${item.startDate}` : ""],
    ["마감", entry.deadline, `${item.endDate ? "끝" : "날짜"}: ${deadlineDateOf(item)} (시각 없음)`],
    ["원문 주소", entry.url, `학사일정 행 ${item.id}`],
  ];
  return [
    "| 칸 | 입력값(학사일정 초안) | 학사일정 원문 줄 | 대조 |",
    "| --- | --- | --- | --- |",
    ...rows.map(([k, v, e]) => `| ${k} | ${cell(v)} | ${cell(e)} | [ ] |`),
  ].join("\n");
}
