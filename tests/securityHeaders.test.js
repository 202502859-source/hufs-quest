// 응답 보안 헤더(vercel.json, 12/3): 모든 경로에 기본 헤더 4개. CSP는 이번에 넣지 않습니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

test("vercel.json: 지역 설정은 그대로(icn1)", () => {
  assert.deepEqual(config.regions, ["icn1"]);
});

test("vercel.json: 모든 경로에 기본 보안 헤더 4개", () => {
  const rule = (config.headers || []).find((h) => h.source === "/(.*)");
  assert.ok(rule, "모든 경로 규칙이 있어야 함");
  const headers = Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));
  assert.deepEqual(headers, {
    // 플래너 창(src/ui/plannerOverlay.js)이 같은 사이트 /planner/를 iframe으로 열므로 DENY가 아니라 SAMEORIGIN
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  });
});

test("vercel.json: CSP는 아직 넣지 않음", () => {
  const keys = (config.headers || []).flatMap((h) => h.headers.map((x) => x.key.toLowerCase()));
  assert.ok(!keys.some((k) => k.startsWith("content-security-policy")));
});
