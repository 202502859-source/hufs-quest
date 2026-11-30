// '실시간 행사' 기능 삭제(11/28 PM 결정: 이종헌)를 확인합니다. 실행: npm test
// 행사 버튼(V) · 행사 창 · 행사 제보 · /api/events · /api/event-report가 없고, 마감 공지(N) · 지도 신고 · 보상 알림은 남아 있어야 합니다.
// supabase/*.sql(008 행사 제보 · 009 보상 알림)은 기록으로 남기고 DB 표 · 데이터도 지우지 않습니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { HUD_BUTTON } from "../src/ui/hudLayout.js";
import * as progressRules from "../shared/progressRules.js";

const path = (p) => new URL(p, import.meta.url);
const read = (p) => readFileSync(path(p), "utf8");
// 주석 줄을 뺀 코드만(설명 주석에 남은 "행사" 기록은 허용)
const code = (p) =>
  read(p)
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");

const REMOVED = [
  "../api/events.js",
  "../api/event-report.js",
  "../shared/events.js",
  "../shared/eventCalc.js",
  "../shared/eventReport.js",
  "../src/data/eventsApi.js",
  "../src/data/eventReportApi.js",
  "../src/ui/eventOverlay.js",
  "../src/ui/eventView.js",
];

test("행사 파일이 없다(/api/events · /api/event-report 서버 함수 포함)", () => {
  for (const file of REMOVED) assert.equal(existsSync(path(file)), false, file);
});

test("행사 버튼이 없다: HUD 버튼 줄은 마감 공지 N 하나, V 키 · 행사 창 열기 코드 없음", () => {
  assert.deepEqual(HUD_BUTTON.keys, ["N"]);
  const hud = code("../src/scenes/HudScene.js");
  assert.doesNotMatch(hud, /key: "V"|event-icon|eventBadgeCount|openEvents/);
  assert.match(hud, /key: "N", icon: "alert-box"/);
  const campus = code("../src/scenes/CampusScene.js");
  assert.doesNotMatch(campus, /KeyCodes\.V|openEvents|eventOverlay|startEventRefresh/);
  assert.match(campus, /openDeadlines\(\)/);
  assert.doesNotMatch(code("../src/scenes/MapScene.js"), /drawHighlight|highlight/);
  assert.doesNotMatch(code("../src/gfx/textures.js"), /event-icon/);
});

test("남은 코드가 지운 파일을 불러오지 않는다", () => {
  const files = [
    "../src/scenes/HudScene.js",
    "../src/scenes/CampusScene.js",
    "../src/scenes/MapScene.js",
    "../src/ui/mapReportOverlay.js",
    "../src/data/mapReportApi.js",
    "../src/data/rewardNotices.js",
    "../shared/mapReport.js",
    "../api/map-report.js",
    "../api/reward-notices.js",
  ];
  for (const file of files) {
    assert.doesNotMatch(read(file), /from "[^"]*(events|eventCalc|eventReport|eventReportApi|eventsApi|eventOverlay|eventView|event-report)(\.js)?"/, file);
  }
});

test("행사 제보 보상 경험치 규칙은 빠지고, 지도 신고 보상은 그대로", () => {
  assert.equal("EVENT_REPORT_REWARD_EXP" in progressRules, false);
  assert.equal(progressRules.MAP_REPORT_REWARD_EXP, 20);
});

test("Supabase SQL 파일(008 · 009)은 기록으로 남김", () => {
  assert.ok(existsSync(path("../supabase/008_event_reports.sql")));
  assert.ok(existsSync(path("../supabase/009_event_report_rewards.sql")));
});
