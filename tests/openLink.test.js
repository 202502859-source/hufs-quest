import assert from "node:assert/strict";
import { test } from "node:test";
import { LINK_ARM_DELAY_MS, LINK_PRESS_SLOP_PX, bindLink, createLinkPress, isKakaoInApp, linkTarget, openLink, routeAnchor } from "../src/ui/openLink.js";

const KAKAO_UA = "Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 KAKAOTALK 10.4.5";
const CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";
const URL_KO = "https://www.hufs.ac.kr/hufs/11281/subview.do?a=1&b=학사";

const fakeWindow = (userAgent) => {
  const env = { navigator: { userAgent }, opened: [], location: { href: "https://hufs-quest.vercel.app/" } };
  env.open = (...args) => env.opened.push(args);
  return env;
};

test("카카오톡 안 브라우저를 사용자 에이전트로 알아본다", () => {
  assert.equal(isKakaoInApp(KAKAO_UA), true);
  assert.equal(isKakaoInApp(CHROME_UA), false);
  assert.equal(isKakaoInApp(undefined), false);
});

test("일반 브라우저: 새 탭(noopener · noreferrer)으로 연다", () => {
  const env = fakeWindow(CHROME_UA);
  assert.equal(openLink("https://www.hufs.ac.kr/a", env), true);
  assert.deepEqual(env.opened, [["https://www.hufs.ac.kr/a", "_blank", "noopener,noreferrer"]]);
  assert.equal(env.location.href, "https://hufs-quest.vercel.app/");
});

test("카카오톡: 주소를 인코딩해 기본 브라우저로 넘기고 새 탭은 열지 않는다", () => {
  const env = fakeWindow(KAKAO_UA);
  assert.equal(openLink(URL_KO, env), true);
  assert.deepEqual(env.opened, []);
  const prefix = "kakaotalk://web/openExternal?url=";
  assert.ok(env.location.href.startsWith(prefix));
  const encoded = env.location.href.slice(prefix.length);
  assert.ok(!/[&?=:/]/.test(encoded), "주소 안의 & ? = 가 그대로 남으면 안 된다");
  assert.equal(decodeURIComponent(encoded), new URL(URL_KO).href);
});

test("https가 아닌 주소는 카톡이든 아니든 열지 않는다", () => {
  for (const ua of [CHROME_UA, KAKAO_UA]) {
    for (const bad of ["http://www.hufs.ac.kr/a", "javascript:alert(1)", "kakaotalk://web/openExternal?url=x", "data:text/html,x", "", "/relative", null, undefined]) {
      const env = fakeWindow(ua);
      assert.equal(openLink(bad, env), false, String(bad));
      assert.deepEqual(env.opened, []);
      assert.equal(env.location.href, "https://hufs-quest.vercel.app/");
      assert.equal(linkTarget(bad, ua), null);
    }
  }
});

test("a 태그: 카톡일 때만 클릭을 가로챈다", () => {
  const click = (ua) => {
    const env = fakeWindow(ua);
    let handler;
    const anchor = { href: "https://www.hufs.ac.kr/a", addEventListener: (type, fn) => type === "click" && (handler = fn) };
    routeAnchor(anchor, env);
    let prevented = false;
    handler({ preventDefault: () => (prevented = true) });
    return { env, prevented };
  };
  const normal = click(CHROME_UA);
  assert.equal(normal.prevented, false);
  assert.deepEqual(normal.env.opened, []);
  const kakao = click(KAKAO_UA);
  assert.equal(kakao.prevented, true);
  assert.ok(kakao.env.location.href.startsWith("kakaotalk://web/openExternal?url="));
});

test("누름 판정: 링크 위에서 누르고 같은 자리에서 떼야 열린다", () => {
  const press = createLinkPress();
  press.arm(0);
  press.down(1, 100, 100, LINK_ARM_DELAY_MS);
  assert.equal(press.up(1, 100, 100), true);
});

test("누름 판정: 누름 없이 떼기만 하면 열리지 않는다(버튼을 누른 자리에 링크가 생긴 경우)", () => {
  const press = createLinkPress();
  press.arm(0);
  assert.equal(press.up(1, 100, 100), false);
});

test("누름 판정: 새로 그려진 직후 300ms 안의 누름은 무시한다", () => {
  const press = createLinkPress();
  press.arm(1000);
  press.down(1, 100, 100, 1000 + LINK_ARM_DELAY_MS - 1);
  assert.equal(press.up(1, 100, 100), false);
  press.down(1, 100, 100, 1000 + LINK_ARM_DELAY_MS);
  assert.equal(press.up(1, 100, 100), true);
});

test("누름 판정: 다시 arm하면(쪽 넘김) 진행 중이던 누름은 버린다", () => {
  const press = createLinkPress();
  press.arm(0);
  press.down(1, 100, 100, 500);
  press.arm(600);
  assert.equal(press.up(1, 100, 100), false);
});

test("누름 판정: 손 떨림만큼의 이동은 허용하고, 더 움직이면 열지 않는다", () => {
  const press = createLinkPress();
  press.arm(0);
  press.down(1, 100, 100, 500);
  assert.equal(press.up(1, 100 + LINK_PRESS_SLOP_PX, 100), true);
  press.down(1, 100, 100, 500);
  assert.equal(press.up(1, 100 + LINK_PRESS_SLOP_PX + 1, 100), false);
});

test("누름 판정: 링크 밖으로 나갔다 오거나 다른 손가락으로 떼면 열지 않고, 한 번 누름은 한 번만 연다", () => {
  const press = createLinkPress();
  press.arm(0);
  press.down(1, 100, 100, 500);
  press.cancel();
  assert.equal(press.up(1, 100, 100), false);
  press.down(1, 100, 100, 500);
  assert.equal(press.up(2, 100, 100), false);
  press.down(1, 100, 100, 500);
  assert.equal(press.up(1, 100, 100), true);
  assert.equal(press.up(1, 100, 100), false);
});

test("bindLink: Phaser 이벤트를 누름 판정에 이어 준다", () => {
  const handlers = {};
  const object = { on: (type, fn) => (handlers[type] = fn) };
  let clock = 0;
  const opened = [];
  const link = bindLink(object, "https://www.hufs.ac.kr/a", { now: () => clock, open: (url) => opened.push(url) });
  const pointer = { id: 1, x: 10, y: 10 };
  handlers.pointerup(pointer); // 떼기만
  clock = 100;
  handlers.pointerdown(pointer); // 너무 이름
  handlers.pointerup(pointer);
  assert.deepEqual(opened, []);
  clock = 400;
  handlers.pointerdown(pointer);
  handlers.pointerup(pointer);
  assert.deepEqual(opened, ["https://www.hufs.ac.kr/a"]);
  link.arm(); // 쪽을 넘겨 다시 보임
  clock = 500;
  handlers.pointerdown(pointer);
  handlers.pointerup(pointer);
  assert.equal(opened.length, 1);
  clock = 400 + LINK_ARM_DELAY_MS;
  handlers.pointerdown(pointer);
  handlers.pointerout();
  handlers.pointerup(pointer);
  assert.equal(opened.length, 1);
});
