// 개설 강좌 엑셀 → 표 변환(scripts/courses-from-xlsx.mjs) · 지금 표 파일 모양 검사(12/6)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildChunks, compareChunks } from "../scripts/courses-from-xlsx.mjs";
import COURSES from "../shared/courses2026-seoul.json" with { type: "json" };

const row = (over) => ({ semester: 1, dept: "가학과", grade: 1, name: "나과목", en: "Course B", credits: "3", required: false, ...over });

test("분반 합침 · 전공필수는 하나라도 O면 · 과목 이름순 · 영문명이 같으면 괄호 생략 · 학년 없으면 '학년 표시 없음'", () => {
  const chunks = buildChunks([
    row({}), row({ required: true }), row({ name: "가과목", en: "Course A" }), row({ name: "Same", en: "Same", semester: 2 }), row({ grade: null, name: "다과목" }),
  ]);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].section, "가학과 > 1학년");
  assert.equal(chunks[0].text.split("\n")[1], "2026학년도 1학기 개설: 가과목 (Course A) 3학점 / 나과목 (Course B) 3학점 · 전공필수");
  assert.equal(chunks[0].text.split("\n")[2], "2026학년도 2학기 개설: Same 3학점");
  assert.equal(chunks[1].section, "가학과 > 학년 표시 없음");
  assert.equal(chunks[0].id, "course2026-001");
});

test("800자를 넘으면 과목 단위로 다음 조각(같은 section, 학기 머리말 다시)", () => {
  const many = Array.from({ length: 40 }, (_, i) => row({ name: `과목${String(i).padStart(2, "0")}`, en: `A fairly long English course title ${i}` }));
  const chunks = buildChunks(many);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.text.length <= 800, `${c.text.length}`);
    assert.equal(c.section, "가학과 > 1학년");
    assert.match(c.text.split("\n")[1], /^2026학년도 1학기 개설: /);
  }
  const total = chunks.flatMap((c) => c.text.split("\n")[1].replace(/^.*?개설: /, "").split(" / "));
  assert.equal(total.length, 40);
});

test("비교: 더해짐 · 빠짐 · 과목 단위 바뀜", () => {
  const a = buildChunks([row({}), row({ dept: "다학과" })]);
  const b = buildChunks([row({ en: "Course B2" }), row({ dept: "라학과" })]);
  const d = compareChunks(a, b);
  assert.deepEqual(d.added, ["라학과 > 1학년"]);
  assert.deepEqual(d.removed, ["다학과 > 1학년"]);
  assert.equal(d.changed.length, 1);
});

test("지금 표 파일: 236조각 · 학과 69개 · 800자 이하 · 시간 · 강의실 없음", () => {
  assert.equal(COURSES.length, 236);
  assert.equal(new Set(COURSES.map((c) => c.section.split(" > ")[0])).size, 69);
  for (const c of COURSES) {
    assert.ok(c.text.length <= 800, c.id);
    assert.equal(/[월화수목금](?:\s\d{1,2})+\s\(/.test(c.text), false, c.id); // "월 7 8 9 (2508)" 같은 시간 · 강의실 없음
  }
});
