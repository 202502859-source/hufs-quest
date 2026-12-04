// src/data/buildingInfo.js의 건물 정보 규칙(근거 없는 내용 금지)을 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDING_INFO, CLUB_COUNT, DEPT_COUNT, SOURCES, allOffices, buildingSources, floorFromRoom, isChecked, officeSourceKeys, roomSortKey } from "../src/data/buildingInfo.js";

const entries = Object.entries(BUILDING_INFO);
// 하위 줄(children: 동아리 · 학과)까지 모두. child: true면 하위 줄
const offices = entries.flatMap(([id, info]) => [
  ...info.offices.map((office) => ({ id, office, child: false, label: `${id} / ${office.name?.ko}` })),
  ...info.offices.flatMap((parent) => allOffices(parent.children).map((office) => ({ id, office, child: true, label: `${id} / ${parent.name.ko} / ${office.name?.ko}` }))),
]);

test("근거: 학교 공식 사이트(*.hufs.ac.kr), 현장 · 팀 확인(url null), 종헌이 준 외부 주소(kind external, 제목에 외부 참고)만", () => {
  for (const [key, source] of Object.entries(SOURCES)) {
    assert.ok(source.title, `${key}: title 없음`);
    assert.doesNotMatch(source.title, /종헌|중혁|현규/, `${key}: 화면에 나오는 출처 제목에 팀원 이름(12/2: "개발팀"으로 적음)`);
    if (source.url === null) {
      // 12/4: "개발팀 현장 전수조사(2026-12-04)"(team1204)도 같은 팀 현장 확인
      assert.match(source.title, /^개발팀 (현장 )?(확인|전수조사)\(\d{4}-\d{2}-\d{2}\)/, `${key}: 개발팀 (현장) 확인 표기`);
      continue;
    }
    if (source.kind === "external") {
      assert.match(source.title, /\(외부 참고\)/, `${key}: 외부 출처는 제목에 (외부 참고)`);
      continue;
    }
    assert.equal(source.kind, undefined, `${key}: kind는 external만`);
    assert.match(new URL(source.url).hostname, /(^|\.)hufs\.ac\.kr$/, `${key}: ${source.url}`);
  }
  // 외부 참고는 종헌이 준 주소 5개뿐(올리브영 · 네이버 지도 4곳), 추적 값 없음. 나무위키는 11/30에 공식 페이지(access)로 바꿔 지웠습니다.
  const external = Object.values(SOURCES).filter((source) => source.kind === "external");
  assert.equal(external.length, 5);
  assert.equal(SOURCES.namuwiki, undefined);
  for (const source of external.filter((x) => x.url.includes("map.naver.com"))) assert.match(source.url, /^https:\/\/map\.naver\.com\/p\/entry\/place\/\d+$/, source.url);
  for (const source of external) assert.doesNotMatch(source.url, /utm_|[?&]c=|entry=|from=/, source.url);
});

test("offices 줄마다 있는 src · 이름 · 하는 일(한국어 · 영어, 하위 동아리 줄은 영어 생략 가능)", () => {
  for (const { office, label, child } of offices) {
    assert.ok(SOURCES[office.src], `${label}: src '${office.src}'가 SOURCES에 없음`);
    // 영어 이름은 근거에 적힌 공식 표기만 씁니다. 없으면 null이고 화면은 한국어 이름으로 대신 보여 줍니다.
    assert.ok(office.name.ko, `${label}: 한국어 이름`);
    assert.ok(office.name.en === null || (typeof office.name.en === "string" && office.name.en), `${label}: 영어 이름은 문자열 또는 null`);
    // 하위 줄(동아리)은 영어 하는 일이 없을 수 있음(길라잡이에 영어 없음 → 화면은 한국어)
    assert.ok(office.does.ko && (office.does.en || child), `${label}: 하는 일`);
    // "1F" · "LF"(라운지층) · "B1"(지하) · "OUT"(건물 밖), 여러 층이면 " · "로 잇기
    assert.ok(office.floor === null || /^(\d+F|LF|B\d|OUT)( · (\d+F|LF|B\d))*$/.test(office.floor), `${label}: floor 형식 '${office.floor}'`);
    assert.ok(office.room === null || /^(B\d-\d+|B\d{3}(-\d+)?|\d+(-\d+(~\d+)?)?)호$/.test(office.room), `${label}: room 형식 '${office.room}'`);
  }
});

test("호수로 층 정하기(11/25 규칙): 마지막 두 자리를 뺀 앞자리, 붙은 번호 무시, 지하 B1-08 · B105 · B001", () => {
  const cases = [["321호", "3F"], ["114호", "1F"], ["446호", "4F"], ["1201호", "12F"], ["101-2호", "1F"], ["304-1호", "3F"], ["122-1~6호", "1F"], ["B1-08호", "B1"], ["B2-05호", "B2"], ["B105호", "B1"], ["B001호", "B1"], ["902호", "9F"]];
  for (const [room, floor] of cases) assert.equal(floorFromRoom(room), floor, room);
  assert.equal(floorFromRoom(null), null);
});

test("호실이 있는 줄은 모두 층이 있고, 적힌 층과 호실로 계산한 층이 다르지 않음(충돌 없음)", () => {
  for (const { office, label } of offices) {
    if (!office.room) continue;
    assert.equal(office.floor, floorFromRoom(office.room), `${label}: floor '${office.floor}' · room '${office.room}'`);
  }
});

test("AED(자동심장충격기)는 시설이 아니라 어느 건물에도 없음(11/25)", () => {
  const text = JSON.stringify(BUILDING_INFO);
  for (const word of ["AED", "자동심장충격기", "제세동기"]) assert.ok(!text.includes(word), word);
});

test("use · offices를 채운 건물은 checkedAt도 있고, 확인된 건물로 판정", () => {
  for (const [id, info] of entries) {
    const filled = Boolean(info.use) || info.offices.length > 0;
    if (!filled) {
      assert.equal(info.checkedAt, null, `${id}: 내용 없이 checkedAt만 있음`);
      assert.equal(isChecked(info), false, id);
      continue;
    }
    assert.match(info.checkedAt ?? "", /^\d{4}-\d{2}-\d{2}$/, `${id}: checkedAt`);
    assert.ok(info.use?.ko && info.use?.en, `${id}: use 한국어 · 영어`);
    assert.ok(info.offices.length > 0, `${id}: use만 있고 offices 없음`);
    assert.equal(isChecked(info), true, id);
    assert.ok(buildingSources(info).length > 0, `${id}: 출처 목록`);
  }
});

// 전화번호는 phone 칸에만 둡니다. phone 칸을 뺀 나머지 글에 전화번호 모양이 있으면 실패합니다.
test("공개 저장소: phone 칸 밖에는 전화번호 · 이메일을 넣지 않음", () => {
  const withoutPhone = JSON.stringify(BUILDING_INFO, (key, value) => (key === "phone" ? undefined : value));
  assert.doesNotMatch(withoutPhone, /\d{2,4}-\d{3,4}-\d{4}/);
  assert.doesNotMatch(withoutPhone, /@[\w-]+\.[\w.]+/);
});

test("phone(11/25 규칙): 서울 02- 번호와 0507 업체 안심번호만, 010(개인) · 031(글로벌) · 이메일 없음", () => {
  for (const { office, label } of offices) {
    if (office.phone === null || office.phone === undefined) continue;
    assert.ok(Array.isArray(office.phone) && office.phone.length > 0, `${label}: phone은 배열 또는 null`);
    for (const number of office.phone) assert.match(number, /^(02-\d{3,4}-\d{4}|0507-\d{4}-\d{4})/, `${label}: phone '${number}'`);
  }
  const text = JSON.stringify(BUILDING_INFO);
  for (const banned of ["010-", "031-", "@"]) assert.ok(!text.includes(banned), `'${banned}'가 들어 있음`);
});

// 주요 기능 6줄 예외(12/1 종헌 결정): 아래 두 시설만. 이름은 테스트의 label("건물 / 시설") 형식
const SIX_LINE_EXCEPTION = ["library / 스마트플라자", "library / 서울캠퍼스 도서관 안내"];

test("category · hours · details 형식", () => {
  for (const { office, label } of offices) {
    assert.ok(["office", "amenity"].includes(office.category), `${label}: category '${office.category}'`);
    if (office.hours !== null) assert.ok(office.hours.ko && office.hours.en, `${label}: hours 한국어 · 영어`);
    if (office.details !== null) {
      const { ko, en } = office.details;
      assert.ok(Array.isArray(ko) && Array.isArray(en) && ko.length > 0, `${label}: details는 { ko: [], en: [] }`);
      // 예외(12/1 종헌 결정): 도서관 "스마트플라자" · "서울캠퍼스 도서관 안내" 두 줄만 최대 6줄 — 기말고사 기간(2026.12.7~12.20) 안내 한 줄이 더해져서입니다.
      // 12/21 뒤 buildingInfo.js에서 그 기간 줄을 지울 때 이 예외도 함께 지웁니다. 다른 시설의 5줄 한도는 그대로입니다.
      const maxLines = SIX_LINE_EXCEPTION.includes(label) ? 6 : 5;
      assert.ok(ko.length <= maxLines, `${label}: details 최대 ${maxLines}줄(지금 ${ko.length}줄)`);
      assert.equal(en.length, ko.length, `${label}: details 한국어 · 영어 줄 수`);
      for (const line of [...ko, ...en]) assert.ok(typeof line === "string" && line.trim(), `${label}: 빈 details 줄`);
      for (const line of ko) assert.ok(line.length <= 45, `${label}: details 줄이 김(${line.length}자) '${line}'`);
    }
  }
});

test("덧붙인 칸의 근거(extraSrc)도 SOURCES에 있고, 새로 넣거나 덧붙인 줄은 확인한 날이 있음", () => {
  for (const { office, label } of offices) {
    for (const key of officeSourceKeys(office)) assert.ok(SOURCES[key], `${label}: 근거 '${key}'가 SOURCES에 없음`);
    const extra = office.extraSrc;
    if (extra && typeof extra === "object") {
      for (const field of Object.keys(extra)) {
        // name: 12/2 자치공간 도면(team1202)으로 바꾼 동아리 이름
        assert.ok(["phone", "hours", "details", "room", "floor", "does", "name"].includes(field), `${label}: extraSrc 칸 '${field}'`);
        assert.ok(office[field] !== null, `${label}: extraSrc에 적은 '${field}' 칸이 비어 있음`);
      }
    }
    if (office.checkedAt !== undefined) assert.match(office.checkedAt, /^\d{4}-\d{2}-\d{2}$/, `${label}: checkedAt`);
    const usesNewSource = officeSourceKeys(office).some((key) => ["lifeguide2026", "team1124", "team1125", "team1201", "team1202", "team1202cyber", "team1202main", "team1204"].includes(key) || SOURCES[key]?.kind === "external");
    if (usesNewSource) assert.ok(office.checkedAt, `${label}: lifeguide2026 · 팀 확인 · 외부 참고 줄에 checkedAt 없음`);
  }
});

test("글로벌캠퍼스 전용 건물 이름이 들어가지 않음", () => {
  const text = JSON.stringify(BUILDING_INFO);
  const globalOnly = ["백년관", "어문학관", "교양관", "자연과학관", "인문경상관", "공학관", "왕산문화예술관", "명수당", "후생관", "창업보육센터", "국제사회교육원", "HUFS Dorm"];
  for (const name of globalOnly) assert.ok(!text.includes(name), `글로벌 전용 이름 '${name}'`);
});

test("도서관 자유열람실: 옛 시간 줄은 없고, 층별(홈페이지 층별안내 · 이용시간) 줄에 시험기간 비고가 있음", () => {
  const names = BUILDING_INFO.library.offices.map((office) => office.name.ko);
  for (const old of ["제1 · 제2자유열람실", "제3 · 제4자유열람실", "제1 · 5 자유열람실", "제2~4 자유열람실"]) assert.ok(!names.includes(old), `${old} 줄이 남아 있음`);
  const byName = Object.fromEntries(BUILDING_INFO.library.offices.map((office) => [office.name.ko, office]));
  for (const [name, floor] of [["제1자유열람실", "5F"], ["제5자유열람실", "5F"]]) {
    assert.equal(byName[name]?.floor, floor, name);
    assert.match(byName[name]?.hours?.ko ?? "", /^24시간 개방/, name);
  }
  for (const [name, floor] of [["제2자유열람실", "2F"], ["제3자유열람실", "3F"], ["제4자유열람실", "4F"]]) {
    assert.equal(byName[name]?.floor, floor, name);
    assert.match(byName[name]?.hours?.ko ?? "", /^06:00~23:00/, name);
    assert.ok(byName[name]?.details?.ko.some((line) => line.includes("시험기간에는 24시간 개방")), `${name}: 시험기간 비고`);
  }
  // 도서관은 층 안내 없는 줄을 두지 않음(맨 위 건물 안내 한 줄만 예외)
  const noFloor = BUILDING_INFO.library.offices.filter((office) => !office.floor && !office.top).map((office) => office.name.ko);
  assert.deepEqual(noFloor, []);
});

// #174(12/1): 도서관 전체가 일요일에 닫는 것처럼 보이지 않게. 근거 libHoursFall2026(일요일 휴실은 자료실 · 스마트플라자 · 휴플레이스 · 스터디룸뿐, 로비 일요일 9:00 - 17:00, 자유열람실 매일)
test("도서관 일요일 표시: 건물 안내는 '자료실 기준' + 로비 · 자유열람실 일요일 운영, 1층 안내실 · 일요일 휴실 공간은 그대로", () => {
  const byName = Object.fromEntries(BUILDING_INFO.library.offices.map((office) => [office.name.ko, office]));
  const guide = byName["서울캠퍼스 도서관 안내"];
  assert.match(guide.hours.ko, /^자료실 기준: /);
  for (const part of ["로비 일요일 09:00~17:00", "자유열람실은 일요일 · 공휴일도 운영"]) assert.ok(guide.hours.ko.includes(part), `도서관 안내: '${part}'`);
  assert.match(guide.hours.en, /^Collection rooms: /);
  for (const part of ["Lobby: Sundays 09:00-17:00", "Reading rooms also open on Sundays and holidays"]) assert.ok(guide.hours.en.includes(part), `도서관 안내(영어): '${part}'`);
  assert.ok(officeSourceKeys(guide).includes("libHoursFall2026"), "도서관 안내 운영시간 출처에 libHoursFall2026");

  // 1층 안내실은 1층 시설(스마트플라자)과 같은 시간 · 출처 그대로(12/2 종헌 확인, team1124)
  const desk = byName["안내실"];
  assert.deepEqual(desk.hours, byName["스마트플라자"].hours);
  assert.deepEqual(desk.extraSrc, { hours: "team1124" });

  for (const name of ["일반자료실", "학술연구자료실", "스마트플라자"]) assert.match(byName[name].hours.ko, /일요일 · 공휴일 휴관$/, name);
  for (const name of ["휴플레이스", "그룹스터디룸", "개인스터디룸(캐럴)"]) assert.match(byName[name].hours.ko, /일요일 · 공휴일 휴실$/, name);
});

test("도서관: 지하층 줄 없음, 건물 밖(OUT)은 빵명장 하나뿐이고 OUT은 도서관에만", () => {
  const library = allOffices(BUILDING_INFO.library.offices);
  assert.deepEqual(library.filter((office) => /B\d/.test(office.floor ?? "")).map((office) => office.name.ko), []);
  assert.deepEqual(library.filter((office) => office.floor === "OUT").map((office) => office.name.ko), ["빵명장"]);
  const bread = library.find((office) => office.name.ko === "빵명장");
  assert.equal(bread.category, "amenity");
  assert.equal(bread.where.ko, "도서관 뒤(건물 밖)");
  for (const { id, office } of offices) if (office.floor === "OUT") assert.equal(id, "library");
});

test("동아리방(76~77p): 66개 모두, 층마다 동아리방 하나, 하위 목록은 호실 오름차순", () => {
  const rooms = offices.filter(({ office }) => office.name.ko === "동아리방");
  const count = Object.fromEntries(rooms.map(({ id, office }) => [`${id} ${office.floor}`, office.children.length]));
  assert.deepEqual(count, { "tlc B1": 1, "social B1": 7, "union B1": 4, "union 2F": 1, "union 3F": 13, "union 4F": 30, "minerva B1": 4, "minerva B2": 6 });
  assert.equal(rooms.reduce((n, { office }) => n + office.children.length, 0), CLUB_COUNT);
  assert.equal(CLUB_COUNT, 66);
  for (const { office, label } of rooms) {
    const sorted = [...office.children].sort((a, b) => {
      const [x, y] = [roomSortKey(a.room), roomSortKey(b.room)];
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    });
    assert.deepEqual(office.children, sorted, `${label}: 호실 오름차순`);
    for (const c of office.children) {
      assert.equal(c.phone, null, `${label}/${c.name.ko}: 동아리는 전화 없음`);
      assert.equal(c.details.ko[0], "동아리 활동 지원 및 운영");
      assert.equal(c.src, "lifeguide2026");
    }
  }
  const union3 = rooms.find(({ id, office }) => id === "union" && office.floor === "3F").office.children;
  assert.deepEqual(union3.slice(0, 3).map((c) => `${c.name.ko}(${c.room})`), ["산악부(304-1호)", "그림촌(312-1호)", "CEREBRO(313호)"]);
  assert.equal(union3.find((c) => c.name.ko === "그림촌").does.ko, "순수미술");
});

test("학과(부) 사무실(80p): 42줄, 층 → 단과대학 → 학과, 같은 단과대학이 여러 층이면 층마다 그 층 학과만", () => {
  // 학과 사무실 묶음 = 하위 줄이 모두 "학과(부) 사무실"인 묶음(12/2: 동아리방 · 고시 연구실 · 진로취업 공간 · 단과대학 · 학과 공간 등 다른 묶음 제외)
  const colleges = offices.filter(({ office, child }) => !child && office.children?.length && office.children.every((c) => c.does.ko === "학과(부) 사무실"));
  const depts = colleges.flatMap(({ office }) => office.children);
  assert.equal(depts.length, DEPT_COUNT);
  assert.equal(DEPT_COUNT, 42);
  for (const d of depts) {
    assert.match(d.phone[0], /^02-2173-\d{4}$/, d.name.ko);
    assert.equal(d.does.ko, "학과(부) 사무실");
    assert.deepEqual(d.details.ko, ["해당 학과의 행정 업무 처리 및 학과 운영 지원"]);
  }
  const at = (id, college, floor) => colleges.find((c) => c.id === id && c.office.name.ko === college && c.office.floor === floor)?.office.children.map((x) => x.name.ko);
  assert.deepEqual(at("main", "일본학대학", "3F"), ["일본언어문화학부"]);
  assert.deepEqual(at("main", "일본학대학", "4F"), ["융합일본지역학부"]);
  assert.deepEqual(at("main", "중국학대학", "3F"), ["중국언어문화학부"]);
  assert.deepEqual(at("main", "중국학대학", "4F"), ["중국외교통상학부"]);
  assert.deepEqual(at("main", "서양어대학", "3F"), ["네덜란드어과", "노어과", "독일어과", "프랑스어학부", "스칸디나비아어과", "스페인어과", "포르투갈어과", "이탈리아어과"]);
  assert.deepEqual(at("main", "KFL학부", "9F"), ["외국어로서의한국어교육전공", "외국어로서의한국어통번역전공"]);
  assert.deepEqual(at("cyber", "경영대학", "5F"), ["경영대학 사무실"]);
  assert.deepEqual(at("social", "사회과학대학", "1F"), ["정치외교학과", "행정학과", "미디어커뮤니케이션학부"]);
});

test("11/25 결정: 여행사 없음, 대학원 카페 HUFS동문커피, 오바마홀 B1 · B2, 인문과학관 2층 대강당(외부 참고)", () => {
  const all = offices.map(({ office }) => office.name.ko);
  for (const name of ["하나투어", "플러스엠엔씨"]) assert.ok(!all.includes(name), name);
  assert.equal(BUILDING_INFO.grad.offices[0].name.ko, "HUFS동문커피");
  assert.equal(BUILDING_INFO.grad.offices[0].name.en, "HUFS Alumni Coffee");
  // 운영시간 · 비고(네이버 지도 외부 참고), 전화 없음(010)
  assert.match(BUILDING_INFO.grad.offices[0].hours.ko, /^월~목 08:30~20:30/);
  assert.deepEqual(BUILDING_INFO.grad.offices[0].details.ko, ["행사·시험 기간에는 연장 영업"]);
  assert.equal(BUILDING_INFO.grad.offices[0].phone, null);
  const namu = BUILDING_INFO.intl.offices.find((office) => office.name.ko === "나무라듸오");
  assert.match(namu.hours.ko, /토·일 정기휴무$/);
  assert.equal(namu.phone, null);
  assert.equal(SOURCES[namu.extraSrc.hours].kind, "external");
  const obama = BUILDING_INFO.minerva.offices.find((office) => office.name.ko === "오바마홀");
  assert.equal(obama.floor, "B1 · B2");
  assert.deepEqual(officeSourceKeys(obama).sort(), ["campus3d", "oisVenues", "team1125"]); // 12/2: 좌석 수 · 대관(oisVenues)
  const hall = BUILDING_INFO.humanities.offices.find((office) => office.name.ko === "대강당");
  assert.equal(hall.floor, "2F");
  // 11/30: 나무위키(외부 참고) → 공식 페이지(장애학생지원 > 주요시설 및 설비)
  assert.equal(hall.src, "access");
  assert.equal(SOURCES[hall.src].kind, undefined);
  assert.equal(BUILDING_INFO.union.offices.find((office) => office.name.ko === "국제학사 운영팀").room, "111호");
});

// 11/30 랠리 4곳 시설 보강(종헌 승인): 새로 넣은 줄은 학교 공식 페이지 근거만, 전화 · 운영시간 · 이메일 없음
const PHONE_1202 = { "진로취업 상담실": ["02-2173-2142"], 장비대출실: ["02-2173-2247"] };
const NEW_1130 = {
  library: ["고시 연구실(603~608호)", "국립외교원시험 연구실", "임용고시 연구실", "행정고시 연구실(사민재)", "CPA시험 연구실(한림정)", "HUFS Pre-Law School(의향재)", "언론고시 연구실(데모스)", "무인반납기"],
  union: ["진로취업 상담실", "시너지플레이스"],
  main: ["장비대출실", "iBT FLEX(영어·중국어) 시험장"],
};

test("11/30 새 시설 줄: 출처는 hufs.ac.kr 하위 도메인, 전화 · 운영시간 · 이메일 · 시각 없음, 확인일 2026-11-30, 한국어 · 영어 하는 일", () => {
  for (const [id, names] of Object.entries(NEW_1130)) {
    const all = allOffices(BUILDING_INFO[id].offices);
    for (const name of names) {
      const office = all.find((x) => x.name.ko === name);
      assert.ok(office, `${id}: "${name}" 줄이 없음`);
      for (const key of officeSourceKeys(office)) {
        assert.equal(SOURCES[key].kind, undefined, `${name}: 외부 참고 출처 ${key}`);
        assert.ok(SOURCES[key].url, `${name}: 출처 ${key}에 주소 없음(팀 확인은 새 줄의 근거로 쓰지 않음)`);
        assert.match(new URL(SOURCES[key].url).hostname, /(^|\.)hufs\.ac\.kr$/, `${name}: ${SOURCES[key].url}`);
      }
      // 12/2 정보 채우기: 이 두 줄만 전화안내(phone)의 번호를 덧붙임
      if (PHONE_1202[name]) {
        assert.deepEqual(office.phone, PHONE_1202[name], name);
        assert.equal(office.extraSrc.phone, "phone", name);
      } else assert.equal(office.phone, null, `${name}: 새 줄에는 전화번호를 넣지 않음`);
      assert.equal(office.hours, null, `${name}: 새 줄에는 운영시간을 넣지 않음`);
      assert.equal(office.checkedAt, "2026-11-30", `${name}: 확인일`);
      assert.ok(office.does.ko && office.does.en, `${name}: 하는 일 한국어 · 영어`);
      const text = JSON.stringify({ ...office, children: undefined, ...(PHONE_1202[name] ? { phone: undefined } : {}) });
      assert.doesNotMatch(text, /\d{3,4}-\d{4}|@|\d{1,2}:\d{2}|담당자|원$/, `${name}: 전화 · 이메일 · 시각 · 담당자`);
    }
  }
});

test("11/30 결정: 공공인재개발원은 상세 줄 그대로, 연구실 6곳은 '고시 연구실(603~608호)' 묶음(호실 오름차순), 일반자료실 2F · 3F, 여행사 · 학사종합지원센터는 본관 · 국제학사에 없음", () => {
  const library = BUILDING_INFO.library.offices;
  const center = library.find((x) => x.name.ko === "공공인재개발원");
  assert.equal(center.children, undefined, "공공인재개발원은 묶음이 아니라 상세 화면이 열리는 줄");
  assert.ok(center.phone?.length && center.details?.ko.length, "공공인재개발원의 전화 · 주요 기능은 그대로");
  const labs = library.find((x) => x.name.ko === "고시 연구실(603~608호)");
  assert.equal(labs.floor, "6F");
  assert.deepEqual(labs.children.map((x) => x.room), ["603호", "604호", "605호", "606호", "607호", "608호"]);
  for (const lab of labs.children) assert.equal(lab.floor, "6F", lab.name.ko);
  const general = library.find((x) => x.name.ko === "일반자료실");
  assert.equal(general.floor, "2F · 3F");
  assert.deepEqual([...general.extraSrc.floor].sort(), ["libFloor", "lifeguide2026"]);
  assert.equal(library.find((x) => x.name.ko === "무인반납기").floor, "LF · 1F");
  // 좌석 수는 도서관 층별안내 값(PC존 92 · 노트북존 114). 길라잡이의 옛 값(90 · 129)은 남기지 않음
  const top = JSON.stringify(library.find((x) => x.top));
  assert.ok(top.includes("PC존 92석") && top.includes("노트북존 114석"));
  assert.ok(!top.includes("90석") && !top.includes("129석"));
  const names = (id) => allOffices(BUILDING_INFO[id].offices).map((x) => x.name.ko);
  assert.ok(!names("main").includes("학사종합지원센터"), "학사종합지원센터는 사이버관 105호(기존 확정)");
  for (const id of ["union", "main"]) assert.ok(!names(id).some((n) => n.includes("여행사")), `${id}: 여행사`);
  assert.equal(allOffices(BUILDING_INFO.main.offices).find((x) => x.name.ko === "iBT FLEX(영어·중국어) 시험장").room, "116호");
});

// 12/2 국제학사 1층 안내판 · 문패 · 근무시간 안내판, 2026-1 자치공간 현황 도면(team1202, 종헌 확인). 대조표 docs/facility-sign-1202-check.md
test("12/2 현장 확인: 원스톱 118호, 119호 문패 두 곳(창업인재양성센터 줄 없음), 122호 두 곳, B2-06은 오바마홀과 별개, 국제학사 운영팀 근무시간", () => {
  const union = allOffices(BUILDING_INFO.union.offices);
  const named = (name) => union.filter((x) => x.name.ko === name);
  assert.equal(named("원스톱서비스센터")[0].room, "118호");
  assert.ok(officeSourceKeys(named("원스톱서비스센터")[0]).includes("team1202"));
  assert.deepEqual(union.filter((x) => x.room === "119호").map((x) => x.name.ko).sort(), ["글로벌창업지원단", "서울캠퍼스타운 창업플랫폼"]);
  assert.equal(named("창업인재양성센터").length, 0);
  assert.equal(named("서울캠퍼스타운 창업플랫폼")[0].name.en, "Campustown Business Startup Platform");
  assert.deepEqual(union.filter((x) => x.room === "122호").map((x) => x.name.ko).sort(), ["진로취업지원센터", "현장실습지원센터"]);
  assert.equal(union.filter((x) => x.room === "120호").length, 0, "120호 창업플랫폼은 확인 전이라 넣지 않음");
  const dorm = named("국제학사 운영팀")[0];
  assert.match(dorm.hours.ko, /^주간 09:00~15:00\(점심 12:00~13:00\) · 야간 18:00~22:00 · 토 · 일요일 · 공휴일 근무 없음$/);
  assert.equal(dorm.extraSrc.hours, "team1202");
  const minerva = allOffices(BUILDING_INFO.minerva.offices);
  // 12/2 정보 채우기(개발팀 결정): B2-06은 국제회의실과 같은 방. 영어 이름은 문패 표기 그대로, 학생자치기구 묶음 밖(오바마홀 옆 줄)
  const meeting = minerva.find((x) => x.room === "B2-06호");
  assert.deepEqual(meeting.name, { ko: "국제회의실", en: "PRESIDENT BARACK OBAMA MEETING ROOM" });
  assert.equal(meeting.does.ko, "행사용 회의실");
  assert.ok(BUILDING_INFO.minerva.offices.includes(meeting), "국제회의실은 묶음 안이 아니라 건물 줄");
  assert.equal(minerva.find((x) => x.name.ko === "오바마홀").floor, "B1 · B2");
  assert.equal(minerva.find((x) => x.room === "B1-06호").name.ko, "피스랩");
  assert.equal(minerva.some((x) => x.room === "B1-05호"), false, "B1-05 동아리연합회 공실은 넣지 않음");
});

test("12/2 자치공간 도면: 단순 시설(계단 · 화장실 · 창고 · 샤워실 · 주차장 · 엘리베이터)은 넣지 않고, 새 줄은 확인일 2026-12-02 · team1202 근거", () => {
  for (const id of ["union", "minerva", "social"]) {
    const all = allOffices(BUILDING_INFO[id].offices);
    for (const word of ["계단", "화장실", "창고", "샤워실", "주차장", "엘리베이터", "공실", "안무실"]) {
      assert.deepEqual(all.filter((x) => x.name.ko.includes(word)).map((x) => x.name.ko), [], `${id}: ${word}`);
    }
    for (const x of all.filter((office) => officeSourceKeys(office).includes("team1202"))) assert.equal(x.checkedAt, "2026-12-02", `${id}/${x.name.ko}`);
  }
  // 약칭은 정식 이름으로(정외 → 정치외교학과, 자전 → 자유전공학부 등)
  const names = allOffices(BUILDING_INFO.union.offices).map((x) => x.name.ko);
  for (const short of ["정외 ", "자전 ", "미컴 ", "이어 ", "스칸 ", "네어 ", "포어 ", "영통 ", "영미문 ", "마인어과", "LAI ", "SSAI "]) {
    assert.ok(!names.some((n) => n.startsWith(short)), `약칭 '${short.trim()}'`);
  }
  for (const full of ["정치외교학과 과방", "자유전공학부 과방 · 학생회실", "이탈리아어과 과방", "말레이·인도네시아어과 과방", "Language & AI융합학부 과방"]) assert.ok(names.includes(full), full);
});

// 12/2 사이버관 종합안내도(종헌 촬영) · 종헌 현장 정정(team1202cyber). 대조표 docs/facility-sign-1202-check.md 7장
test("12/2 사이버관: [정정] 반영(102-2 · 디지털도서관, 202 없음), 경영대학 사무실 513호 · 경영대학원 512호, 강의실은 층마다 한 줄, 넣지 않을 공간 없음", () => {
  const cyber = allOffices(BUILDING_INFO.cyber.offices);
  const named = (name) => cyber.filter((x) => x.name.ko === name);
  // 기존 줄은 그대로
  for (const name of ["학사종합지원센터", "올리브영", "아티제"]) assert.equal(named(name).length, 1, name);
  assert.equal(named("학사종합지원센터")[0].room, "105호");
  // [정정 · 추가]
  assert.equal(named("대학일자리플러스본부")[0].room, "102-2호");
  assert.equal(named("창업멘토링실")[0].floor, "1F");
  const library = named("HUFS 경영대학 디지털도서관")[0];
  assert.deepEqual([library.floor, library.room, library.name.en], ["2F", null, "HUFS Business School Digital Library"]);
  assert.equal(cyber.some((x) => x.name.ko === "전자도서관"), false, "전자도서관 → HUFS 경영대학 디지털도서관");
  assert.equal(cyber.some((x) => x.room === "202호" || x.name.ko.includes("Peer Learning")), false, "202 Peer Learning Room은 실제로 없음");
  // 안내도 513호 경영대학 사무실(503호는 외국인교수실, 종헌 확인) · 512호 경영대학원 사무실
  const office = named("경영대학 사무실");
  assert.equal(office.length, 1);
  assert.equal(office[0].room, "513호");
  assert.deepEqual(office[0].phone, ["02-2173-2334"]);
  assert.deepEqual(office[0].extraSrc, { room: "team1202cyber", name: "team1202cyber" });
  assert.equal(named("경영학부").length, 0, "513호 줄 이름은 경영대학 사무실");
  assert.equal(named("경영대학원 사무실")[0].room, "512호");
  // 강의실은 층마다 한 줄(소강당 · 세르반테스 교실 · MBA라운지는 따로 줄 없음)
  assert.deepEqual(cyber.filter((x) => x.name.ko.startsWith("강의실")).map((x) => `${x.floor} ${x.name.ko}`), ["3F 강의실(301~311호)", "4F 강의실(401~413호)", "5F 강의실(514~515호)"]);
  for (const word of ["소강당", "세르반테스", "MBA라운지"]) assert.deepEqual(cyber.filter((x) => x.name.ko.includes(word)).map((x) => x.name.ko), [], word);
  // 넣지 않는 공간: 회의실 · 원장 · 학장 · 처장 · 총장실 · 비서실 · 서버실 · 통제실 · 교수연구실 · 스튜디오 · 휴게실 · 6~8층 · 지하층
  for (const word of ["회의실", "원장실", "학장실", "처장실", "총장실", "비서실", "서버실", "통제실", "MDF", "교수연구실", "교수실", "STUDIO", "휴게실", "창고", "주차장", "전기실", "기계실", "서고"]) {
    assert.deepEqual(cyber.filter((x) => x.name.ko.includes(word)).map((x) => x.name.ko), [], word);
  }
  assert.deepEqual(cyber.filter((x) => /^(6F|7F|8F|B\d)/.test(x.floor ?? "")).map((x) => x.name.ko), []);
  // 새 줄은 확인일 2026-12-02
  for (const x of cyber.filter((row) => officeSourceKeys(row).includes("team1202cyber"))) assert.equal(x.checkedAt, "2026-12-02", x.name.ko);
});

test("12/2 사이버관(종헌 결정): 사이버한국외국어대학교 시설은 넣지 않음(203호 · 6층 학부 · 부서 · 617호), cufs 출처 없음", () => {
  const cyber = allOffices(BUILDING_INFO.cyber.offices);
  assert.ok(!JSON.stringify(BUILDING_INFO).includes("사이버한국외국어대학교"));
  for (const room of ["203호", "604-1호", "604-2호", "604-4호", "605-1호", "605-2호", "610호", "613호", "615호", "615-1호", "617호"]) {
    assert.deepEqual(cyber.filter((x) => x.room === room).map((x) => x.name.ko), [], room);
  }
  for (const name of ["입학팀 · 대학원 · 글로벌협력팀", "글로벌교육원", "산학협력단", "종합안내센터", "평생교육원"]) assert.equal(cyber.some((x) => x.name.ko.includes(name)), false, name);
  for (const source of Object.values(SOURCES)) if (source.url) assert.doesNotMatch(source.url, /cufs\.ac\.kr/);
});

// 12/2 본관 층별 안내판(종헌 촬영) · 종헌 현장 정정(team1202main). 대조표 docs/facility-sign-1202-check.md 8장
test("12/2 본관: 종헌이 고른 새 줄 · 학장실 8곳 · 층마다 강의실 한 줄, 조건부 3곳(재무회계팀만), 안내실 101호, 영미문학·문화학과 415호", () => {
  const main = allOffices(BUILDING_INFO.main.offices);
  const at = (name) => main.filter((x) => x.name.ko === name).map((x) => x.room ?? x.floor);
  assert.deepEqual(at("안내실"), ["101호"]);
  for (const [name, room] of [["융합전공 공용사무실", "114-2호"], ["윤강로 LAI/SSAI LAB", "117호"], ["재무회계팀", "120호"], ["교육혁신원 상담실", "306호"], ["FLEX센터 운영팀", "709호"], ["학생상담센터 상담실", "811호"]]) {
    assert.deepEqual(at(name), [room], name);
  }
  assert.deepEqual(at("FLEX평가실"), ["704호", "706호"]);
  assert.deepEqual(at("멀티미디어 강의실"), ["605호", "809호"]);
  // 조건부: 학생 대상 업무 근거가 있는 재무회계팀만(1:1 문의 "등록, 분할등록"), 입학팀 · 교무행정팀은 넣지 않음
  assert.ok(officeSourceKeys(main.find((x) => x.name.ko === "재무회계팀")).includes("hufsQna"));
  for (const name of ["입학팀", "교무행정팀"]) assert.equal(main.some((x) => x.name.ko === name), false, name);
  // 학장실 8곳(공간 종류만)
  const deans = main.filter((x) => x.name.ko.endsWith("학장실"));
  assert.deepEqual(deans.map((x) => x.room).sort(), ["207호", "209호", "317호", "327호", "401호", "405호", "412호", "807호"]);
  for (const x of deans) assert.equal(x.does.ko, "단과대학 학장실", x.name.ko);
  // 강의실은 층마다 한 줄(호실은 이름 · 하는 일에)
  assert.deepEqual(main.filter((x) => x.name.ko.startsWith("강의실(")).map((x) => x.floor), ["1F", "2F", "3F", "4F"]);
  // 영미문학·문화학과 사무실 416 → 415호(ELLT학과와 같은 호실, 종헌 확인), 전화 그대로
  const ellt = main.filter((x) => x.room === "415호" && x.does.ko === "학과(부) 사무실").map((x) => x.name.ko).sort();
  assert.deepEqual(ellt, ["ELLT학과", "영미문학·문화학과"]);
  assert.deepEqual(main.find((x) => x.name.ko === "영미문학·문화학과").phone, ["02-2173-2267"]);
  // 학생상담센터 상담실은 센터(국제학사 345호) 줄과 어긋나지 않게 공간 종류만
  assert.equal(BUILDING_INFO.union.offices.find((x) => x.name.ko === "학생상담센터").room, "345호");
  // 새 줄은 확인일 2026-12-02, 영어 이름은 null
  for (const x of main.filter((row) => officeSourceKeys(row).includes("team1202main"))) {
    assert.equal(x.checkedAt, "2026-12-02", x.name.ko);
    // 12/4 종헌 결정: 강의실 묶음 줄은 영어 이름 "Classrooms (호실)"
    if (x.name.ko.startsWith("강의실(")) assert.match(x.name.en, /^Classrooms \(.+\)$/, x.name.ko);
    else if (x.does.ko !== "학과(부) 사무실" && x.name.ko !== "안내실") assert.equal(x.name.en, null, `${x.name.ko}: 영어 이름`);
  }
});

// 12/2 정보 채우기: 공식 자료로 확인한 전화 · 호실 · 좌석 수 · 하는 일만 덧붙임(대조표 docs/facility-sign-1202-check.md 9장)
test("12/2 정보 채우기: 전화는 phone 칸 + extraSrc.phone 근거, 호실 2곳, 행사용 시설 좌석 수, 체력단련실 · 대학일자리플러스본부 하는 일", () => {
  for (const key of ["ebook2026", "oisVenues", "hellohufsDorm", "orgChart"]) assert.match(new URL(SOURCES[key].url).hostname, /(^|\.)hufs\.ac\.kr$/, key);
  const find = (id, name) => allOffices(BUILDING_INFO[id].offices).find((x) => x.name.ko === name);
  // [건물, 이름, 전화, 전화 근거(extraSrc.phone이 없으면 그 줄의 src)]
  const PHONES = [
    ["union", "현장실습지원센터", "02-2173-2144, 2146", "ebook2026"],
    ["union", "진로취업 상담실", "02-2173-2142", "phone"],
    ["union", "채용상담실", "02-2173-2145", "phone"],
    ["union", "서울캠퍼스타운 창업플랫폼", "02-2173-2396", "phone"],
    ["union", "특수외국어교육진흥원운영팀", "02-2173-2843, 2846, 2585", "phone"],
    ["union", "119학군단(ROTC)", "02-2173-2595", "phone"],
    ["union", "외대교지", "02-2173-2775", "phone"],
    ["cyber", "지식출판콘텐츠원", "02-2173-2492, 3984", "phone"],
    ["cyber", "경영대학원 사무실", "02-2173-2399, 2408~9", "bizMba"],
    ["main", "안내실", "02-2173-2618", "phone"],
    ["main", "4층 안내실", "02-2173-2633", "phone"],
    ["main", "장비대출실", "02-2173-2247", "phone"],
    ["main", "학생상담센터 상담실", "02-2173-3572", "phone"],
    ["main", "교육혁신원", "02-2173-2249", "iei"],
    ["main", "재무회계팀", "02-2173-2184", "ebook2026"],
    ["main", "FLEX센터 운영팀", "02-2173-2537", "flexSite"],
    ["main", "영어대학장실", "02-2173-2261", "phone"],
    ["main", "서양어대학장실", "02-2173-2276", "phone"],
    ["main", "아시아언어문화대학장실", "02-2173-2291", "phone"],
    ["main", "중국학대학장실", "02-2173-2412", "phone"],
    ["main", "일본학대학장실", "02-2173-2413", "phone"],
    ["main", "사범대학장실", "02-2173-2336", "phone"],
    ["main", "AI융합대학 학장실", "02-2173-2682", "phone"],
    ["main", "미네르바 교양대학 학장실", "02-2173-3237", "phone"],
  ];
  for (const [id, name, phone, src] of PHONES) {
    const office = find(id, name);
    assert.deepEqual(office.phone, [phone], name);
    assert.equal(office.extraSrc?.phone ?? office.src, src, `${name}: 전화 근거`);
  }
  const academic = find("cyber", "학사종합지원센터");
  assert.deepEqual(academic.phone, ["02-2173-2130", "02-2173-2189"]);
  assert.ok(academic.extraSrc.phone.includes("ebook2026"));
  // 호실(층은 그대로 2층)
  for (const [name, room] of [["예비군연대", "243호"], ["보건실", "201호"]]) {
    const office = find("union", name);
    assert.equal(office.room, room, name);
    assert.equal(office.floor, "2F", name);
    assert.equal(office.extraSrc.room, "ebook2026", name);
  }
  // 행사용 시설 좌석 수 · 대관(oisVenues)
  for (const [id, name, seats] of [["minerva", "국제회의실", "96석"], ["minerva", "오바마홀", "1,700석"], ["cyber", "사이버관 대강당", "404석"]]) {
    const office = find(id, name);
    assert.deepEqual(office.details.ko, [`${seats} · 유료 대관(총괄지원팀 접수)`], name);
    assert.equal(office.extraSrc.details, "oisVenues", name);
  }
  const gym = find("union", "체력단련실");
  assert.equal(gym.does.ko, "국제학사(기숙사) 입주생 전용 운동 공간");
  assert.equal(gym.src, "hellohufsDorm");
  assert.equal(gym.floor, "B1");
  const jobs = find("cyber", "대학일자리플러스본부");
  assert.equal(jobs.does.ko, "학생·인재개발처의 다른 이름(진로취업 · 현장실습 · 장학 · 학생상담 등)");
  assert.equal(jobs.src, "orgChart");
  assert.equal(jobs.room, "102-2호");
});

// 12/4 대학원 · 교수회관 · 인문과학관 현장 전수조사(team1204). 대조표 docs/facility-sign-1202-check.md 11장
test("12/4 전수조사: 세 건물 새 줄은 team1204 · 확인일 2026-12-04, 기존 줄 유지, 강의실 층마다 한 줄, 묶음 줄, 안내 없음 3곳, 영어 이름 2곳만", () => {
  const rows = (id) => allOffices(BUILDING_INFO[id].offices);
  const named = (id, name) => rows(id).filter((x) => x.name.ko === name);
  // 기존 줄은 그대로(대학원 첫 줄 카페, 교수회관 식당은 새 줄을 만들지 않음)
  for (const [id, name] of [["grad", "HUFS동문커피"], ["club", "우리은행"], ["club", "교직원 식당"], ["humanities", "학생 식당"], ["humanities", "대강당"], ["humanities", "Boo's Booth(BB)"]]) {
    assert.equal(named(id, name).length, 1, `${id}/${name}`);
  }
  assert.equal(named("club", "교수회관 식당").length, 0);
  // 새 줄: 근거 team1204, 확인일 2026-12-04
  for (const id of ["grad", "club", "humanities"]) {
    for (const x of rows(id).filter((row) => officeSourceKeys(row).includes("team1204"))) assert.equal(x.checkedAt, "2026-12-04", `${id}/${x.name.ko}`);
  }
  // 강의실은 층마다 한 줄. 12/4 종헌 결정: 이름에 호실("강의실(301~308 · 310호)", 영어 "Classrooms (301-308, 310)"), 하는 일 "수업 진행"
  const lectures = (id) => BUILDING_INFO[id].offices.filter((x) => x.name.ko.startsWith("강의실("));
  const lectureFloors = (id) => lectures(id).map((x) => x.floor);
  assert.deepEqual(lectureFloors("grad"), ["2F", "3F", "4F", "5F", "6F"]);
  assert.deepEqual(lectureFloors("humanities"), ["2F", "3F", "4F", "5F"]);
  assert.deepEqual(lectureFloors("tlc"), ["2F", "3F", "4F", "5F", "6F"]);
  const hum3 = lectures("humanities").find((x) => x.floor === "3F");
  assert.deepEqual([hum3.name.ko, hum3.name.en, hum3.does.ko], ["강의실(301~308 · 310호)", "Classrooms (301-308, 310)", "수업 진행"]);
  assert.equal(BUILDING_INFO.humanities.offices.some((x) => x.name.ko === "강의실"), false, "호실 없는 '강의실' 이름 없음");
  // 사회과학관(추가): 강의실 2~5층, 기존 복사실 · 학과 사무실 · 동아리방 그대로
  assert.deepEqual(lectures("social").map((x) => x.name.ko), ["강의실(201~207호)", "강의실(301~308호)", "강의실(401~409호)", "강의실(501~509호)"]);
  assert.equal(BUILDING_INFO.social.offices.filter((x) => !x.name.ko.startsWith("강의실(")).length, 7);
  // 다른 건물의 강의실 묶음 줄도 같은 모양(이름 "강의실(…호)", 영어 "Classrooms (…)")
  for (const id of ["main", "cyber", "grad", "humanities", "social", "tlc"]) {
    for (const x of lectures(id)) {
      assert.match(x.name.ko, /^강의실\([\d~ ·]+호\)$/, `${id}/${x.name.ko}`);
      assert.match(x.name.en, /^Classrooms \([\d\-, ]+\)$/, `${id}/${x.name.en}`);
    }
  }
  // 묶음 줄 하위 개수
  const group = (name) => BUILDING_INFO.grad.offices.find((x) => x.name.ko === name).children.length;
  assert.deepEqual(
    ["2층 학생자치기구 사무실", "2층 세미나실", "3층 세미나실", "3층 연구실", "4층 학과 세미나실", "5층 학과 세미나실", "6층 학과 세미나실"].map(group),
    [4, 7, 5, 4, 13, 8, 6]
  );
  // 층: 화상강의실 226호(2층, 12/4 종헌 결정 — 정보처 강의실 현황), 교육대학원 총학생회 2층 · 호실 없음, 교수연구실 3층
  const video = named("grad", "BRICS · SW 화상강의실")[0];
  assert.deepEqual([video.floor, video.room, video.does.ko, video.extraSrc.room], ["2F", "226호", "화상(원격) 강의 · 행사시설 겸용", "oisRooms"]);
  assert.deepEqual([named("grad", "교육대학원 총학생회")[0].floor, named("grad", "교육대학원 총학생회")[0].room], ["2F", null]);
  assert.equal(named("club", "교수연구실")[0].floor, "3F");
  assert.equal(named("club", "교수연구실")[0].does.ko, "교수 연구실(3~6층)");
  // 학과 이름은 공식 표기(12/4 종헌 결정, 일반대학원 학과 소개 · 길라잡이 학과 표). 520호는 공식 목록이 "이어이문학과"
  const nameAt = (id, room) => rows(id).find((x) => x.room === room).name.ko;
  for (const [room, name] of [["520호", "이어이문학과 세미나실"], ["524호", "인도-아세안어문번역학과 세미나실"], ["603-1호", "튀르키예·중앙아시아·몽골학과 세미나실"], ["602-1호", "중동언어·문화학과 세미나실"], ["603-2호", "동유럽언어·문화학과 세미나실"], ["602-3호", "영미문학·문화학과 세미나실"], ["320호", "정보·기록학과 사무실"], ["230호", "KFLT(외국어로서의한국어번역전공) 사무실"]]) {
    assert.equal(nameAt("grad", room), name, room);
  }
  for (const old of ["터키", "인도-아세안언어", "영문학과", "동유럽어문", "정보기록", "중동언어문화"]) assert.ok(!rows("grad").some((x) => x.name.ko.includes(old)), old);
  // 공식 근거를 못 찾은 곳은 "안내 없음"
  const none = ["grad", "club"].flatMap((id) => rows(id).filter((x) => x.does.ko === "안내 없음").map((x) => x.name.ko)).sort();
  assert.deepEqual(none, ["강연실(HUFS Life Academy)", "대학원 교강사실", "종합 · 외국어시험 채점실"]);
  assert.deepEqual(rows("tlc").filter((x) => x.does.ko === "안내 없음").map((x) => x.name.ko), ["송출실", "스튜디오", "매체실험실"]);
  for (const x of rows("grad").filter((row) => row.does.ko === "안내 없음")) assert.equal(x.does.en, "No details available");
  // 영어 이름: BRICS Conference Hall(자료), Yunus Emre Institute(공식 페이지)만
  const en = ["grad", "club", "humanities", "tlc"].flatMap((id) => rows(id).filter((x) => officeSourceKeys(x).includes("team1204") && x.name.en && !x.name.en.startsWith("Classrooms (")).map((x) => x.name.en));
  assert.deepEqual(en.sort(), ["BRICS Conference Hall", "College and department rooms", "Copy room", "Student bodies and groups", "Yunus Emre Institute"]);
  // 인문과학관 2층 복사실 201호(기존 줄에 호실만)
  const copy = rows("humanities").filter((x) => x.name.ko === "복사실");
  assert.deepEqual(copy.map((x) => x.room), [null, "201호"]);
  assert.equal(copy[1].extraSrc.room, "team1204");
});

test("12/4 교수학습개발원: 지하 B001 표기 · 묶음 줄, 태권도부는 기존 동아리방 줄 호실만 B004호, 공실 없음, 과방은 공식 학과명", () => {
  const tlc = allOffices(BUILDING_INFO.tlc.offices);
  const taekwondo = tlc.filter((x) => x.name.ko === "태권도부");
  assert.equal(taekwondo.length, 1, "태권도부 줄은 하나(기존 동아리방 줄)");
  assert.deepEqual([taekwondo[0].room, taekwondo[0].floor, taekwondo[0].src, taekwondo[0].extraSrc.room], ["B004호", "B1", "lifeguide2026", "team1204"]);
  assert.deepEqual([floorFromRoom("B005-1호"), roomSortKey("B005-1호")], ["B1", [-1, 5, 1]]);
  const group = (name) => BUILDING_INFO.tlc.offices.find((x) => x.name.ko === name).children.map((x) => x.room);
  assert.deepEqual(group("단과대학 · 학과 공간"), ["B002호", "B003호", "B005호", "B005-1호", "B006호", "B011호", "B012호"]);
  assert.deepEqual(group("학생자치기구 · 단체"), ["B009호", "B010호"]);
  for (const room of ["B008호", "103호", "106호", "107호"]) assert.ok(!tlc.some((x) => x.room === room), `공실 ${room}`);
  for (const old of ["중국어교육과", "프랑스어교육과", "독일어교육과", "외국어교육과 과방"]) assert.ok(!tlc.some((x) => x.name.ko.startsWith(old)), old);
  assert.deepEqual(tlc.filter((x) => x.name.ko.startsWith("샤워장")).map((x) => x.room), ["B013-1호", "B013-2호"]);
  assert.deepEqual(tlc.find((x) => x.room === "612호").phone, ["02-2173-3241"]);
});
