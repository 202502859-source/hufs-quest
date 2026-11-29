/*
 * 마감 임박 공지 "경로 B"의 사람 단계 줄이기(작업지시서 11/28~11/30, 11/29 2번) — notice:next가 쓰는 순수 함수.
 * 네트워크 · 파일 · gh · 클립보드는 scripts/notice-next.mjs가 하고, 이 파일은 계산만 합니다.
 *
 * 지키는 것: 공지 본문 주소(/bbs/…)를 요청하지 않습니다. 본문은 사람이 브라우저로 열어 복사합니다(학교 답신 11/25, robots.txt).
 */

// 목록 제목 끝의 "새글" 표시는 게시판이 붙인 것이라 비교할 때 뺍니다.
export const cleanTitle = (title) => String(title ?? "").replace(/\s*(새글|new)\s*$/i, "").trim();

// 비교용: 공백과 괄호류를 모두 지움("[서울]"과 "(서울)"처럼 게시판 · 본문 표기가 달라도 같게 봄)
const squash = (s) => String(s ?? "").normalize("NFKC").replace(/[\s[\](){}<>【】〔〕「」『』]/g, "");

const pad = (n) => String(n).padStart(2, "0");

/*
 * 제목 속 마감 표현 → { month, day } (없으면 null). 참고용 표시일 뿐이고 deadlines.js에는 넣지 않습니다.
 *   "~12/5" · "(~ 12/5)" · "12/5까지" · "12.5.(금)까지" · "12. 5.까지" · "12월 5일 마감" · "12월 5일까지"
 */
export function parseDeadlineHint(title) {
  const t = String(title ?? "");
  const patterns = [
    /~\s*(\d{1,2})\s*[/.]\s*(\d{1,2})/,
    /(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:\([^)]*\))?\s*까지/,
    /(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*(?:\([^)]*\))?\s*까지/,
    /(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*(?:\([^)]*\))?\s*(?:까지|마감)/,
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    if (!m) continue;
    const month = Number(m[1]);
    const day = Number(m[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { month, day };
  }
  return null;
}

export function deadlineHint(title) {
  const hint = parseDeadlineHint(title);
  return hint ? `마감 추정 ${hint.month}/${hint.day}` : null;
}

// 마감 추정 날짜(YYYY-MM-DD). 게시일보다 앞 달이면 다음 해로 봅니다(12월 글의 1월 마감).
export function hintDate(title, postDate) {
  const hint = parseDeadlineHint(title);
  if (!hint || !/^\d{4}-\d{2}-\d{2}$/.test(postDate ?? "")) return null;
  const year = Number(postDate.slice(0, 4));
  const postMonth = Number(postDate.slice(5, 7));
  const y = hint.month < postMonth ? year + 1 : year;
  return `${y}-${pad(hint.month)}-${pad(hint.day)}`;
}

/*
 * 처리 순서: 마감 후보 먼저 → 마감 추정이 가까운 순(추정 없는 것은 뒤) → 게시일 최신순
 */
export function sortCandidates(list) {
  const key = (c) => ({
    deadline: c.tags?.includes("마감 후보") ? 0 : 1,
    hint: hintDate(c.title, c.date) ?? "9999-99-99",
    date: c.date ?? "0000-00-00",
  });
  return [...list].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka.deadline - kb.deadline || ka.hint.localeCompare(kb.hint) || kb.date.localeCompare(ka.date);
  });
}

/*
 * 복사한 글 → 본문만: 제목이 처음 나오는 줄부터 "이전글" · "다음글" · "목록" 줄 앞까지.
 * 제목을 못 찾으면 원문 그대로 두고 found: false.
 */
export function trimCopiedBody(text, title) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  const want = squash(cleanTitle(title));
  const start = want ? lines.findIndex((l) => squash(l).includes(want)) : -1;
  if (start < 0) return { text: String(text ?? ""), found: false };
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s*(이전글|다음글|목록)(\s|$|[:：])/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return { text: lines.slice(start, end).join("\n").trim() + "\n", found: true };
}

// 같은 글을 복사했는지: 공백 · 괄호를 지운 제목 앞 12자가 본문에 있는지
export function looksLikeSamePost(text, title) {
  const head = squash(cleanTitle(title)).slice(0, 12);
  return head.length > 0 && squash(text).includes(head);
}

/*
 * 이슈 본문에서 그 글의 "- [ ]"만 "- [x]"로 바꾸고 줄 끝에 note를 붙입니다(예: " → Draft PR #130", " (해당 없음)").
 * 다른 줄과 숨은 표시(<!-- notice-seen: … -->)는 한 글자도 바꾸지 않습니다. 대상 줄이 없거나 이미 체크됐으면 그대로 돌려줍니다.
 */
export function tickCandidate(body, postId, note = "") {
  const source = String(body ?? "");
  const lines = source.split("\n");
  const target = ` · 글 ${postId} · `;
  let changed = false;
  const next = lines.map((line) => {
    if (changed || !line.startsWith("- [ ] ") || !line.includes(target)) return line;
    changed = true;
    const cr = line.endsWith("\r") ? "\r" : "";
    return `- [x] ${line.slice(6, cr ? -1 : undefined)}${note}${cr}`;
  });
  return changed ? next.join("\n") : source;
}
