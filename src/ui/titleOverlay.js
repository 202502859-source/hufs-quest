import "./titleOverlay.css";
import { AUTH_MODE } from "../data/auth.js";
import { getLang, onLangChange, setLang, t } from "../state.js";

const BASE = { width: 960, height: 540 };

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/*
 * 타이틀 화면(12/3 개편). 사진 배경 · Pretendard 글자 · 둥근 버튼을 또렷하게 보여 주려고 로그인 창처럼 HTML로 게임 위에 띄웁니다
 * (게임 캔버스는 pixelArt 설정이라 도트가 아닌 글자 · 사진을 그리면 거칠게 보임).
 * 배경 사진은 창 전체를 덮고, 글자 · 버튼은 게임 화면(캔버스) 자리에 960×540 기준 배율(--u)로 놓습니다.
 * 글자는 모두 textContent로만 넣습니다.
 */
export function createTitleOverlay(game, { onStudent, onGuest }) {
  const root = el("div", "title-screen");
  root.hidden = true;
  const stage = el("div", "title-stage");

  const name = el("h1", "title-name");
  const sub = el("p", "title-sub");
  const subText = el("span");
  sub.append(subText);
  const tag = el("p", "title-tag");
  const student = el("button", "title-btn primary");
  student.type = "button";
  const guest = el("button", "title-btn ghost");
  guest.type = "button";
  const note = el("p", "title-note");
  const dot = el("span", "title-dot");
  dot.setAttribute("aria-hidden", "true");
  const noteText = el("span");
  note.append(dot, noteText);
  const status = el("p", "title-status");
  status.setAttribute("role", "status");

  const credit = el("p", "title-credit"); // 배경 사진 출처(오른쪽 아래)
  const langBox = el("div", "title-lang");
  const langButtons = [["ko", "KO"], ["en", "EN"]].map(([code, label]) => {
    const button = el("button", "", label);
    button.type = "button";
    button.addEventListener("click", () => setLang(code));
    langBox.append(button);
    return [code, button];
  });

  stage.append(name, sub, tag, student, guest, note, status, langBox, credit);
  root.append(el("div", "title-bg"), el("div", "title-shade"), stage);
  document.body.append(root);

  let statusKey = null;

  const applyText = () => {
    root.lang = getLang();
    // 서비스 이름의 첫 낱말(HUFS)만 노랑, 나머지는 흰색
    const [first, ...rest] = t("title").split(" ");
    name.replaceChildren(el("span", "hufs", first), document.createTextNode(rest.length ? ` ${rest.join(" ")}` : ""));
    subText.textContent = t("titleTagline");
    tag.textContent = t("subtitle");
    student.textContent = t("studentLogin");
    guest.textContent = t("guestBrowse");
    noteText.textContent = AUTH_MODE === "mock" ? `${t("liveNote")} · ${t("demoNoteMockLogin")}` : t("liveNote");
    credit.textContent = t("photoCredit");
    status.textContent = statusKey ? t(statusKey) : "";
    status.classList.toggle("failed", Boolean(statusKey) && statusKey !== "progressLoading");
    langButtons.forEach(([code, button]) => button.setAttribute("aria-pressed", String(getLang() === code)));
  };

  // 글자 · 버튼 영역을 게임 화면(캔버스) 자리에 맞춥니다. 창이 커지면 글자도 같이 커집니다(시안 1920×1080 = 2배).
  function place() {
    if (root.hidden) return;
    const rect = game.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const unit = Math.min(rect.width / BASE.width, rect.height / BASE.height);
    root.style.setProperty("--u", `${unit}px`);
    Object.assign(stage.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  }

  student.addEventListener("click", () => onStudent());
  guest.addEventListener("click", () => onGuest());
  onLangChange(() => !root.hidden && applyText());
  game.scale.on("resize", place);
  window.addEventListener("resize", place);
  window.visualViewport?.addEventListener?.("resize", place);

  return {
    show() {
      root.hidden = false;
      applyText();
      place();
      // 화면 맞춤(src/viewport.js)이 캔버스 크기를 바꾼 직후일 수 있어 다음 프레임에 한 번 더 맞춥니다.
      requestAnimationFrame(place);
    },
    hide() {
      root.hidden = true;
    },
    // 진행 기록을 불러오는 중이거나 실패했을 때 보여 줄 문구(state.js의 키). null이면 지웁니다.
    setStatus(key) {
      statusKey = key;
      applyText();
    },
  };
}
