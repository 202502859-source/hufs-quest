// 바깥 링크(출처 원문 · 공지 · 공식 지도)를 여는 곳은 이 파일 하나입니다(12/3).
// 1) 카카오톡 안 브라우저에서는 새 탭이 같은 창에 겹쳐 열려, 뒤로 가기를 누르면 카톡 창이 닫히고 게임이 사라집니다.
//    그래서 카톡이면 kakaotalk://web/openExternal 로 휴대폰 기본 브라우저에서 열고, 게임은 카톡 안에 그대로 둡니다.
// 2) 게임 화면(Phaser) 링크는 "링크 위에서 누르고 → 같은 링크 위에서 뗐을 때"만 엽니다.
//    떼는 순간(pointerup)만 보면, 버튼을 누른 사이 그 자리에 링크가 생겼을 때 손을 떼는 것만으로 원문이 열립니다.

export const LINK_ARM_DELAY_MS = 300; // 링크가 새로 그려진 뒤 이 시간 동안은 누름을 받지 않습니다.
export const LINK_PRESS_SLOP_PX = 16; // 누른 자리에서 이만큼까지 움직인 것은 손 떨림으로 봅니다.

export const isKakaoInApp = (userAgent) => /KAKAOTALK/i.test(String(userAgent ?? ""));

// 주소를 어떻게 열지 정합니다. https가 아니면 null(열지 않음).
export function linkTarget(url, userAgent) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (isKakaoInApp(userAgent)) return { kind: "kakao", href: `kakaotalk://web/openExternal?url=${encodeURIComponent(parsed.href)}` };
  return { kind: "tab", href: parsed.href };
}

// 링크를 엽니다. 열었으면 true.
export function openLink(url, env = globalThis.window) {
  const target = linkTarget(url, env?.navigator?.userAgent);
  if (!target) return false;
  if (target.kind === "kakao") env.location.href = target.href;
  else env.open(target.href, "_blank", "noopener,noreferrer");
  return true;
}

// a 태그: 평소에는 브라우저가 새 탭으로 열고(target=_blank), 카톡일 때만 클릭을 가로채 openLink로 엽니다.
export function routeAnchor(anchor, env = globalThis.window) {
  anchor.addEventListener("click", (event) => {
    if (!isKakaoInApp(env?.navigator?.userAgent)) return;
    event.preventDefault();
    openLink(anchor.href, env);
  });
  return anchor;
}

// 누름 판정(순수 함수 묶음). arm(지금) → down(손가락 번호, x, y, 지금) → up(…)이 true면 연다.
export function createLinkPress({ armDelayMs = LINK_ARM_DELAY_MS, slopPx = LINK_PRESS_SLOP_PX } = {}) {
  let armedAt = Infinity;
  let press = null;
  return {
    arm(now) {
      armedAt = now + armDelayMs;
      press = null;
    },
    down(id, x, y, now) {
      press = now >= armedAt ? { id, x, y } : null;
    },
    cancel() {
      press = null;
    },
    up(id, x, y) {
      const started = press;
      press = null;
      if (!started || started.id !== id) return false;
      return Math.hypot(x - started.x, y - started.y) <= slopPx;
    },
  };
}

// Phaser 글자 · 영역을 링크로 만듭니다. 돌려준 arm()은 링크를 다시 보이게 할 때(쪽 넘김) 부릅니다.
export function bindLink(gameObject, url, { now = () => performance.now(), open = openLink } = {}) {
  const press = createLinkPress();
  press.arm(now());
  gameObject.on("pointerdown", (pointer) => press.down(pointer.id, pointer.x, pointer.y, now()));
  gameObject.on("pointerout", () => press.cancel());
  gameObject.on("pointerup", (pointer) => {
    if (press.up(pointer.id, pointer.x, pointer.y)) open(url);
  });
  return { arm: () => press.arm(now()) };
}
