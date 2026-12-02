import {
  attachNoticeEvidence
} from "./noticeEvidence.mjs";

import {
  validateNotice
} from "./noticeExtract.mjs";

import {
  extractApplicationPeriod,
  extractCourseRegistrationPeriod
} from "./noticeDate.mjs";

import {
  hasMultipleRounds,
  extractStandaloneDeadline,
  extractReviewableDeadline,
  validPublishedAt,
  hasInvalidExplicitWeekday,
  hasUnresolvedNoticePeriod
} from "./noticeHcx007Date.mjs";

import {
  requestNoticeHcx007,
  hasPrivateNoticeInfo,
  redactNoticeContacts
} from "./noticeHcx007.mjs";

import {
  resolveNoticeDept
} from "./noticeDept.mjs";

import {
  DEADLINES
} from "../../shared/deadlines.js";

import {
  parseArticleUrl
} from "./noticeDraft.mjs";

function reject(reason) {
  return {
    ok: false,
    reason,
    draft: null,
    evidence: null,
  };
}

// 사람이 원문과 대조해 둔(checked) 항목의 부서 이름만 기준으로 쓴다.
function checkedDeptNames() {
  return [...new Set(
    DEADLINES
      .filter(item => item?.checked?.on && item?.dept?.ko)
      .map(item => item.dept.ko)
  )];
}

// 날짜가 없는 "※ …" 덧붙임은 마감 줄을 셀 때 빼고 본다.
function withoutDatelessAside(line) {
  const index = line.indexOf("※");

  if (index === -1) return line;

  const aside = line.slice(index);

  if (
    /\d{1,2}\s*[./월-]\s*\d{1,2}|\d{1,2}:\d{2}|\d{1,2}\s*시/.test(aside)
  ) {
    return line;
  }

  return line.slice(0, index);
}

function findVerifiedPeriod(raw) {
  if (hasMultipleRounds(raw)) {
    return null;
  }

  const application = extractApplicationPeriod(raw);
  const course = extractCourseRegistrationPeriod(raw);
  const standalone = extractStandaloneDeadline(raw);

  const candidates = [
    application,
    course,
    standalone
  ].filter(period => period?.deadline);

  if (candidates.length === 0) {
    return null;
  }

  const first = candidates[0];

  const conflicts = candidates.some(period =>
    period.startsAt !== first.startsAt ||
    period.deadline !== first.deadline
  );

  if (conflicts) {
    return null;
  }

  return first;
}

// 이미지(OCR) 입력 전용(12/1): 포스터 제목은 여러 줄로 나뉘어 있어
// AI 제목이 OCR 줄 결과의 연속된 1~3줄을 순서대로 공백 하나로 이어 붙인 것과
// 정확히 같으면 그 줄들을 원문 그대로 근거로 쓴다.
// 공백 정규화(연속 공백 → 한 칸, 앞뒤 공백 제거) 말고는 한 글자도 달라선 안 된다.
// 줄 순서를 바꾸거나 사이 줄을 건너뛴 조합, 빈 줄을 사이에 둔 조합, 4줄 이상은 인정하지 않는다.
// 텍스트 입력(본문 복사) 경로는 이 함수를 쓰지 않는다(validateHcx007Draft의 ocrTitle 기본값 false).
export const OCR_TITLE_MAX_LINES = 3;

export function findOcrTitleEvidence(raw, title) {
  const normalize = text => text.replace(/\s+/g, " ").trim();

  if (typeof raw !== "string" || typeof title !== "string") return null;

  const target = normalize(title);

  if (!target) return null;

  const lines = raw.split("\n");

  for (let start = 0; start < lines.length; start++) {
    for (
      let count = 1;
      count <= OCR_TITLE_MAX_LINES && start + count <= lines.length;
      count++
    ) {
      const window = lines.slice(start, start + count);

      if (window.some(line => !line.trim())) break;

      if (normalize(window.join(" ")) === target) {
        return { value: target, evidence: window.join("\n") };
      }
    }
  }

  return null;
}

export function validateHcx007Draft(
  raw,
  extracted,
  sourceUrl,
  {
    publishedAt = null,
    knownDepts = checkedDeptNames(),
    // 이미지(OCR) 입력일 때만 true(notice-draft --image → 추출 도우미 --ocr)
    ocrTitle = false,
  } = {}
) {
  if (typeof raw !== "string" || !raw.trim()) {
    return reject("공지 원문이 비어 있음");
  }

  if (hasPrivateNoticeInfo(raw)) {
    return reject("개인정보 의심 표현: 원문 정리 후 다시 실행");
  }

  if (publishedAt !== null && !validPublishedAt(publishedAt)) {
    return reject("게시일 형식 또는 날짜 오류");
  }

  let article;

  try {
    article = parseArticleUrl(sourceUrl);

    const url = new URL(sourceUrl);

    if (url.username || url.password || url.port) {
      return reject("허용되지 않은 원문 주소");
    }
  } catch {
    return reject("유효한 학교 공지 원문 주소가 필요함");
  }

  // 기존 날짜 파서로 우회하기 전에
  // 명시된 연도와 요일의 일치 여부를 확인한다.
  if (hasInvalidExplicitWeekday(raw)) {
    return reject("명시 날짜와 요일 불일치");
  }

  if (hasUnresolvedNoticePeriod(raw)) {
    return reject("신청 기간 미확정: 원문 확인 필요");
  }

  const reviewable = extractReviewableDeadline(
    raw, publishedAt
  );

  const strictPeriod = findVerifiedPeriod(raw);

  // 종헌 요청: 시각·연도 보완과 복수 차수는
  // 원문 기반 검수용 초안으로 처리한다.
  const reviewMode = Boolean(
    reviewable &&
    (
      reviewable.reviewNotes.length > 0 ||
      !strictPeriod
    )
  );

  if (hasMultipleRounds(raw) && !reviewMode) {
    return reject("복수 차수 마감: 적용 대상 확인 필요");
  }

  // 날짜 파서가 일부 마감만 인식하더라도
  // 서로 다른 마감 문장이 여럿이면 보류한다.
  // 날짜가 없는 "※ 선발 완료시 마감" 같은 덧붙임은 세지 않는다.
  const deadlineLines = raw.split(/\r?\n/)
    .map(withoutDatelessAside)
    .filter(line =>
      /(?:마감|기한|종료)/.test(line) &&
      /(?:\d{1,2}\s*[./월-]\s*\d{1,2}|\d{1,2}:\d{2})/.test(line)
    );

  if (deadlineLines.length > 1 && !reviewMode) {
    return reject("복수 마감 문장: 원문 확인 필요");
  }

  const period = reviewMode
    ? reviewable
    : strictPeriod;

  // 신규 날짜 함수가 해석할 수 없는 별도 마감이
  // 존재하면 기존 단독 마감 파서로 우회하지 않는다.
  const explicitDeadlineLines = raw.split(/\r?\n/).filter(line =>
    /^(?:[•*-]\s*)?(?:(?:\d+|[가-하])\s*[.)]\s*)?(?:\d+\s*차\s*)?(?:(?:신청|접수|제출|서류\s*제출)\s*)?(?:마감(?:일시|일)?|기한|종료|기간)\s*[:：]/.test(line.trim())
  );

  if (explicitDeadlineLines.length > 1 && !reviewable) {
    return reject("복수 마감 문장: 원문 확인 필요");
  }

  if (!period) {
    return reject("마감 날짜 또는 시각을 확정할 수 없음");
  }

  // 별도 시작 일시가 있지만 날짜 파서가
  // 시작 일시를 인식하지 못한 경우 보류한다.
  if (
    period.startsAt == null &&
    raw.split(/\r?\n/).some(line =>
      /(?:신청|접수)\s*(?:시작|개시)|시작일/.test(line) &&
      /\d{1,2}:\d{2}|\d{1,2}\s*시|\d{1,2}\s*[./월-]\s*\d{1,2}/.test(line)
    )
  ) {
    return reject("시작 일시가 별도로 명시됨: 원문 확인 필요");
  }

  if (!reviewMode && extracted?.deadline?.value !== period.deadline) {
    return reject("AI 마감 일시와 원문 마감 일시 불일치");
  }

  if (
    !reviewMode &&
    (extracted?.startsAt?.value ?? null) !==
    (period.startsAt ?? null)
  ) {
    return reject("AI 시작 일시와 원문 시작 일시 불일치");
  }

  if (
    period.startsAt &&
    period.startsAt >= period.deadline
  ) {
    return reject("시작 일시가 마감 일시보다 빠르지 않음");
  }

  const attached = attachNoticeEvidence(
    raw,
    extracted
  );

  // 보완 날짜는 AI의 추정값을 사용하지 않는다.
  // 독립적인 원문 파서 결과로만 확정한다.
  if (reviewMode) {
    if (
      !period.evidence ||
      !raw.includes(period.evidence)
    ) {
      return reject("마감 일시 원문 근거 확인 실패");
    }

    attached.deadline = {
      value: period.deadline,
      evidence: period.evidence,
    };

    attached.startsAt = {
      value: period.startsAt ?? null,
      evidence: period.startsAt
        ? period.evidence
        : null,
    };
  }

  // 단독 마감은 신규 날짜 검증 함수의
  // 정확한 원문 근거를 사용한다.
  const standalone = extractStandaloneDeadline(raw);

  if (
    !reviewMode &&
    standalone &&
    standalone.deadline === period.deadline &&
    period.startsAt === null
  ) {
    attached.deadline.evidence = standalone.evidence;
  }

  // 부서는 원문 위치를 가리지 않고 따로 판정한다(noticeDept.mjs).
  // 근거를 못 찾으면 초안을 버리지 않고 부서 칸만 비운다.
  const dept = resolveNoticeDept(
    raw,
    extracted?.dept,
    knownDepts
  );

  if (dept.reject) {
    return reject("dept: 원문 근거 확인 실패");
  }

  // 이미지(OCR) 입력일 때만: 연속된 1~3줄을 이어 붙인 제목이면 그 줄들을 근거로 쓴다.
  // 개인정보 · 원문 포함 검사는 아래 validateNotice가 그대로 한다.
  const ocrTitleMatch = ocrTitle
    ? findOcrTitleEvidence(raw, extracted?.title?.value)
    : null;

  if (ocrTitleMatch) {
    attached.title = {
      value: ocrTitleMatch.value,
      evidence: ocrTitleMatch.evidence,
    };
  }

  const result = validateNotice(raw, attached);

  // 제목은 값 자체도 원문 근거에 포함되어 있어야 한다.
  // (OCR 여러 줄 제목은 근거 줄들을 공백 하나로 이은 것이 값과 같으면 된다.)
  for (const field of ["title"]) {
    const ocrTitleSupported =
      ocrTitleMatch !== null &&
      result[field] === ocrTitleMatch.value &&
      result.evidence[field] === ocrTitleMatch.evidence;

    if (
      typeof result[field] !== "string" ||
      result[field] === "확인 필요" ||
      (
        !ocrTitleSupported &&
        !result.evidence[field]?.includes(result[field])
      )
    ) {
      return reject(`${field}: 원문 근거 확인 실패`);
    }
  }

  const categories = [
    "academic",
    "scholarship",
    "campus",
    "external",
  ];

  if (!categories.includes(result.category)) {
    return reject("공지 분류 확인 실패");
  }

  if (period.startsAt !== null && !reviewMode) {
    if (result.startsAt !== period.startsAt) {
      return reject("시작 일시 원문 검증 실패");
    }
  }

  const deadlineEvidence = attached.deadline?.evidence;

  if (
    typeof deadlineEvidence !== "string" ||
    !deadlineEvidence.trim() ||
    !raw.includes(deadlineEvidence)
  ) {
    return reject("마감 일시 원문 근거 확인 실패");
  }

  // 기존 검증기는 단독 날짜를 시작일로
  // 해석할 수 있어 신규 검증으로 보완한다.
  const standaloneVerified =
    standalone?.deadline === period.deadline &&
    standalone?.evidence === deadlineEvidence &&
    result.issues.every(issue =>
      // 부서는 resolveNoticeDept가 따로 판정하므로 여기서 세지 않는다.
      issue.startsWith("dept:") ||
      issue ===
      "deadline: 날짜 형식 또는 원문 근거 확인 필요"
    );

  if (
    result.deadline !== period.deadline &&
    !standaloneVerified &&
    !reviewMode
  ) {
    return reject("마감 일시 최종 검증 실패");
  }

  const issues = result.issues.filter(issue => {
    // 부서는 위 resolveNoticeDept의 판정만 쓴다.
    if (issue.startsWith("dept:")) return false;

    if (
      (standaloneVerified || reviewMode) &&
      issue ===
      "deadline: 날짜 형식 또는 원문 근거 확인 필요"
    ) {
      return false;
    }

    if (
      reviewMode &&
      period.startsAt &&
      issue ===
      "startsAt: 날짜 형식 또는 원문 근거 확인 필요"
    ) {
      return false;
    }

    return true;
  });

  if (issues.length > 0) {
    return reject(issues.join(" / "));
  }

  if (
    period.startsAt &&
    (
      !result.evidence.startsAt ||
      !raw.includes(result.evidence.startsAt)
    )
  ) {
    return reject("시작 일시 원문 근거 확인 실패");
  }

  const draft = {
    id: `notice-${article.postId}`,
    title: {
      ko: result.title,
      en: "",
    },
    dept: {
      ko: dept.value,
      en: "",
    },
    category: result.category,
    startsAt: period.startsAt ?? null,
    deadline: period.deadline,
    url: article.url,
  };

  const evidence = {
    id: article.postId,
    title: result.evidence.title,
    dept: dept.evidence,
    category: result.evidence.category,
    startsAt: period.startsAt
      ? result.evidence.startsAt
      : null,
    deadline: deadlineEvidence,
    url: article.url,
  };

  return {
    ok: true,
    reason: null,
    draft,
    evidence,
    reviewNotes: reviewMode
      ? [...period.reviewNotes]
      : [],
    // 날짜 보완과 상관없는 확인 메모(부서, 마감 줄의 ※ 문구)
    extraNotes: [
      ...dept.notes,
      ...(reviewable?.asides ?? []).map(
        aside => "마감 줄의 ※ 문구(원문 그대로): " + aside
      ),
    ],
  };
}

export async function extractHcx007Draft(
  raw,
  sourceUrl,
  options = {}
) {
  // 연락처가 있는 줄을 가린 원문 하나를
  // AI 전송과 원문 근거 검사에 똑같이 쓴다.
  const { text, redactedLines } = redactNoticeContacts(raw);

  const response = await requestNoticeHcx007(
    text,
    options
  );

  const verified = validateHcx007Draft(
    text,
    response.extracted,
    sourceUrl,
    {
      publishedAt: options.publishedAt ?? null,
      ...(options.knownDepts
        ? { knownDepts: options.knownDepts }
        : {}),
      // 이미지(OCR) 입력일 때만 여러 줄 제목 규칙을 켠다.
      ...(options.ocr === true ? { ocrTitle: true } : {}),
    }
  );

  return {
    ...verified,
    redactedLines,
    elapsedMs: response.elapsedMs,
    usage: response.usage,
  };
}
