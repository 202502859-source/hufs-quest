/*
 * 공지 초안의 부서 칸 판정 (12/1, fix/notice-extract-1201)
 *
 * AI가 낸 부서 값을 그대로 믿지 않고, 아래 순서로 판정합니다.
 *  - 값에 연락처가 있거나, 원문에 없는 숫자가 들어 있으면 초안 전체를 버립니다(reject).
 *  - 값이 원문 어디에도 없으면 부서 칸만 비웁니다("부서 수동 입력 필요").
 *  - 사람 이름처럼 보이는 값이 "작성자 ○○○"처럼 사람 표시 뒤에 있으면 초안 전체를 버립니다(reject).
 *  - ① shared/deadlines.js에 이미 있는 부서 이름과 같거나 그 앞부분이면 그 정식 이름을 제안합니다.
 *      앞부분이 여러 이름과 맞으면 고르지 않고 부서 칸만 비웁니다("부서 수동 입력 필요(후보 여러 개)").
 *  - ② 팀 · 센터 · 처 · 과 · 실 · 원 · 본부 · 단 · 학사 · 위원회로 끝나면 그대로 씁니다.
 *  - 둘 다 아니면 부서 칸만 비웁니다("부서 수동 입력 필요").
 *
 * 원문 위치는 가리지 않습니다(작성자 · 문의처 · 담당부서 · 주소 줄 어디든).
 * 이 파일은 AI를 부르지 않는 순수 함수만 둡니다.
 */

export const DEPT_MANUAL_NOTE = "부서 수동 입력 필요";
export const DEPT_AMBIGUOUS_NOTE = "부서 수동 입력 필요(후보 여러 개)";

const DEPT_SUFFIX =
  /(?:팀|센터|처|과|실|원|본부|단|학사|위원회)$/;

// 한 글자 끝말은 사람 이름의 끝 글자와 겹칠 수 있다(예: ○지원, ○○단).
const SINGLE_CHAR_SUFFIX = /(?:처|과|실|원|단)$/;

const PERSON_LABEL =
  "(?:담당자|작성자|문의자|담당교수|성명|이름)";

const CONTACT =
  /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:01[016789])[-.\s]?\d{3,4}[-.\s]?\d{4}|\d{2,4}[-.)\s]\s*\d{3,4}[-.\s]\d{4})/i;

const squeeze = text => text.replace(/\s+/g, "");

const escapeRegExp = text =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// 받침에 따라 "으로" / "로"를 고른다.
function towardParticle(word) {
  const code = word.charCodeAt(word.length - 1);

  if (code < 0xac00 || code > 0xd7a3) return "(으)로";

  const final = (code - 0xac00) % 28;

  return final === 0 || final === 8 ? "로" : "으로";
}

// 목록에서 같은 이름 또는 그 값으로 시작하는 이름을 찾는다.
// 앞부분이 여러 이름과 맞으면 고르지 않는다.
function findKnownDept(value, knownDepts) {
  const target = squeeze(value);

  if (target.length < 2) return null;

  const names = [...new Set(
    knownDepts.filter(name =>
      typeof name === "string" && name.trim()
    )
  )];

  const exact = names.find(name => squeeze(name) === target);

  if (exact) return { name: exact, exact: true };

  const prefixed = names.filter(name =>
    squeeze(name).startsWith(target)
  );

  if (prefixed.length === 0) return null;

  // 후보가 여러 개면 고르지 않고 사람이 정하게 한다.
  if (prefixed.length > 1) return { ambiguous: true };

  return { name: prefixed[0], exact: false };
}

function looksLikePersonName(value, known) {
  if (known) return false;
  if (!/^[가-힣]{2,4}$/.test(value)) return false;
  if (!DEPT_SUFFIX.test(value)) return true;

  return (
    value.length <= 3 &&
    SINGLE_CHAR_SUFFIX.test(value)
  );
}

function afterPersonLabel(raw, value) {
  return new RegExp(
    PERSON_LABEL + "\\s*[:：]?\\s*" + escapeRegExp(value)
  ).test(raw);
}

// 근거 줄에 다른 사람 이름이 붙어 있으면 그 줄은 쓰지 않는다.
// "작성자 <부서 값>"만 예외로 둔다(게시판의 작성자 칸).
function lineHasOtherPerson(line, value) {
  const rest = line.replace(
    new RegExp("작성자\\s*[:：]?\\s*" + escapeRegExp(value)),
    ""
  );

  return new RegExp(
    PERSON_LABEL + "\\s*[:：]?\\s*[가-힣]{2,4}"
  ).test(rest);
}

// 인용문이 원문의 중간에서 시작하거나 끝나더라도
// 해당 인용문에 걸친 실제 원문 줄 전체를 확인한다.
function hasSafeEvidenceContext(raw, evidence, value) {
  let offset = raw.indexOf(evidence);

  while (offset !== -1) {
    const start = offset === 0
      ? 0
      : raw.lastIndexOf("\n", offset - 1) + 1;

    const next = raw.indexOf(
      "\n", offset + evidence.length
    );

    const end = next === -1 ? raw.length : next;

    const lines = raw.slice(start, end)
      .split(/\r?\n/);

    if (
      lines.every(line =>
        !lineHasOtherPerson(line, value)
      )
    ) {
      return true;
    }

    offset = raw.indexOf(evidence, offset + 1);
  }

  return false;
}

function pickEvidence(raw, value, aiEvidence) {
  const usable = line =>
    squeeze(line).includes(squeeze(value)) &&
    !lineHasOtherPerson(line, value);

  if (
    typeof aiEvidence === "string" &&
    aiEvidence.trim() &&
    raw.includes(aiEvidence) &&
    usable(aiEvidence) &&
    hasSafeEvidenceContext(raw, aiEvidence, value)
  ) {
    return aiEvidence;
  }

  const line = raw
    .split(/\r?\n/)
    .map(text => text.trim())
    .find(text => text && usable(text));

  return line ?? null;
}

const blank = () => ({
  reject: false,
  value: "",
  evidence: null,
  notes: [DEPT_MANUAL_NOTE],
});

/**
 * @param raw        근거 검사에 쓰는 원문(연락처를 가린 버전)
 * @param entry      AI 값 { value, evidence }
 * @param knownDepts shared/deadlines.js의 dept.ko 목록
 * @returns {{ reject: boolean, value: string, evidence: string|null, notes: string[] }}
 */
export function resolveNoticeDept(raw, entry, knownDepts = []) {
  const value =
    typeof entry?.value === "string" ? entry.value.trim() : "";

  if (!value) return blank();

  if (CONTACT.test(value)) {
    return { reject: true, value: "", evidence: null, notes: [] };
  }

  // 원문에 없는 값은 쓰지 않는다. 숫자까지 지어냈으면 초안을 버린다.
  if (!squeeze(raw).includes(squeeze(value))) {
    if (/\d/.test(value)) {
      return { reject: true, value: "", evidence: null, notes: [] };
    }

    return blank();
  }

  const found = findKnownDept(value, knownDepts);
  const known = found?.ambiguous ? null : found;
  const personLabel = afterPersonLabel(raw, value);

  const nameLike =
    looksLikePersonName(value, known) &&
    (
      !DEPT_SUFFIX.test(value) ||
      personLabel
    );

  if (nameLike && personLabel) {
    return { reject: true, value: "", evidence: null, notes: [] };
  }

  // 예: "국제" → "국제학사 운영팀" · "국제교류팀". 끝말 규칙으로도 넘기지 않는다.
  if (found?.ambiguous) {
    return { ...blank(), notes: [DEPT_AMBIGUOUS_NOTE] };
  }

  const evidence = pickEvidence(raw, value, entry?.evidence);

  if (!evidence || !raw.includes(evidence)) {
    return blank();
  }

  if (known) {
    return {
      reject: false,
      value: known.name,
      evidence,
      notes: known.exact || known.name === value
        ? []
        : [
            `부서: AI 값 '${value}' → 기존 표기 '${known.name}'` +
            `${towardParticle(known.name)} 제안`,
          ],
    };
  }

  if (DEPT_SUFFIX.test(value) && !nameLike) {
    return { reject: false, value, evidence, notes: [] };
  }

  return blank();
}
