/*
 * 이미지로만 올라온 공지(포스터 · 배너)를 CLOVA OCR General(V2)로 읽어 줄 텍스트로 바꿉니다 (12/1, feat/notice-ocr-1201)
 *
 * 흐름: 이미지(사람이 받아 둔 로컬 파일) → OCR(캐시) → 줄 텍스트 → 기존 공지 초안 흐름
 *       (redactNoticeContacts 연락처 줄 가림 → HCX-007 → 원문 근거 검사 → 초안). 근거 검사는 이 OCR 텍스트를 원문으로 삼습니다.
 *
 * 근거: CLOVA OCR General API 문서 https://api.ncloud-docs.com/docs/ai-application-service-ocr-ocr
 *  - POST {Invoke URL} · 헤더 X-OCR-SECRET · Content-Type: application/json
 *  - 본문 version "V2" · requestId · timestamp(밀리초) · lang · images[{ format, name, data(base64) }] (호출당 이미지 1개, 최대 50MB)
 *  - 응답 images[0].inferResult(SUCCESS · FAILURE · ERROR) · fields[].inferText · inferConfidence · lineBreak · boundingPoly.vertices
 *  - 표 추출(enableTableDetection)은 쓰지 않습니다.
 *
 * 절대 규칙
 *  - OCR은 크레딧이 아닌 현금입니다. 같은 이미지(sha256)는 .local/ocr-cache/<sha256>.json 캐시를 쓰고 다시 부르지 않습니다.
 *  - 키(CLOVA_OCR_URL · CLOVA_OCR_SECRET) 값은 오류 · 로그 · 파일 어디에도 남기지 않습니다.
 *  - 원문을 지어내지 않습니다. 키 없음 · HTTP 오류 · 빈 결과 · 신뢰도 낮은 글자가 많으면 한국어 안내를 내고 멈춥니다.
 *  - 포스터 이미지와 OCR 결과는 .local에만 둡니다(기관 전화번호가 들어 있음).
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** 이미지에서 나온 초안의 '확인할 것' · .local 검수 문서 · Draft PR 본문 맨 위에 넣는 문구 */
export const OCR_SOURCE_NOTE = "원문 출처: 이미지(OCR) — 원본 이미지와 직접 대조 필수";

/**
 * 줄 묶기 방식
 *  - break: (a) OCR이 준 순서대로 잇고 lineBreak에서 줄을 나눔
 *  - position: (b) boundingPoly의 y 범위가 겹치는 글자끼리 한 줄로 묶고 x 순으로 정렬
 *    (항목 이름 "신청기간"과 값이 따로 떨어져 나오는 포스터를 한 줄로 붙이려는 방법)
 */
export const LINE_MODES = ["break", "position"];
// 12/1 273911 배너 시험 결과로 정함(docs/NOTICE_FLOW.md "이미지 공지(OCR)")
export const DEFAULT_LINE_MODE = "position";

export const OCR_CACHE_DIR = ".local/ocr-cache";
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

// 글자 하나(field)의 inferConfidence가 이 값보다 낮으면 "신뢰도 낮음"으로 셉니다.
export const LOW_CONFIDENCE_BELOW = 0.7;
// 신뢰도 낮은 글자가 전체의 이 비율을 넘으면 초안을 만들지 않고 멈춥니다.
export const MAX_LOW_CONFIDENCE_SHARE = 0.3;
// position 방식: 두 글자 상자의 y 범위가 낮은 쪽 높이의 이 비율 이상 겹치면 같은 줄
const SAME_LINE_OVERLAP = 0.5;
/*
 * position 방식의 여러 칸 처리(12/1 3차). 포스터 · 배너는 여러 칸(단)으로 나뉘어 있어,
 * 높이만 보고 묶으면 다른 칸의 글자(예: 오른쪽 QR 안내)가 제목 줄에 섞입니다.
 *  - COLUMN_GAP: 한 줄 안에서 이웃한 두 글자 사이 가로 간격이 그 줄 글자 높이(평균)의 이 배수 이상이면 다른 줄로 나눕니다.
 *    2배로 둔 이유: 띄어쓰기는 보통 글자 높이의 0.3~0.5배, 항목 이름 상자와 값 사이 여백은 1배 안팎이라
 *    2배 미만은 같은 칸으로 이어 두고, 그보다 넓은 칸 사이 여백만 나눕니다.
 *  - MAX_HEIGHT_RATIO: 글자 상자 높이가 이 배수 이상 차이 나는 조각은 같은 줄로 묶지 않습니다(큰 제목과 작은 안내문이 섞이지 않게).
 *    1.6배로 둔 이유: 한 문장 안 글자 상자 높이 차이(받침 · 영문 · 숫자 · 괄호)는 보통 1.3배 안쪽이고,
 *    제목과 본문 · 안내문의 글자 크기 차이는 대개 그보다 큽니다.
 * 두 값은 273911 배너를 보기 전에 위 이유로 정했고, 그 포스터에 맞춰 조정하지 않습니다.
 *
 * 기호 조각(12/1 4차): 문장부호 · 기호는 원래 글자 상자가 작게 잡혀(예: "~"는 글자 높이의 1/3 안팎)
 * 높이 비율 규칙에 걸려 줄에서 떨어져 나갑니다. 그래서 유니코드 문장부호(P) · 기호(S)로만 된 조각
 * (예: ~ ∼ ～ - – — : · . , ( ) [ ] / ※)은 높이 비교 없이 세로 위치(가운데 y)가 가장 가까운 줄에 붙입니다.
 * 한글 · 숫자 · 영문이 하나라도 있으면 기호 조각이 아닙니다(예: "(화)", "17시"). 가로 간격 규칙은 기호 조각에도 그대로 씁니다.
 * 기호 조각은 줄의 평균 높이 · 중심 계산에 넣지 않습니다(작은 상자가 간격 기준을 낮추지 않게).
 */
export const COLUMN_GAP = 2;
export const MAX_HEIGHT_RATIO = 1.6;
const SYMBOL_ONLY = /^[\p{P}\p{S}]+$/u;

/** 문장부호 · 기호로만 된 글자 조각인가(높이 비율 규칙에서 뺌) */
export function isSymbolOnly(text) {
  return SYMBOL_ONLY.test(String(text ?? "").trim());
}

/*
 * 콜론 없는 항목 이름 줄(OCR 입력 전용, 12/1)
 * 포스터 · 배너는 "신청기간" 같은 항목 이름을 색 상자로 나눠서 OCR 텍스트에 콜론이 없습니다.
 * 기존 날짜 검사는 "신청기간: …"처럼 콜론이 있는 줄만 읽으므로, OCR 줄이
 * "항목 이름 + 공백 + 날짜"로 시작할 때만 항목 이름 뒤에 ": "를 넣어 "항목 이름: 날짜"와 똑같이 읽게 합니다.
 *  - 항목 이름은 날짜 검사(noticeHcx007Date.mjs reviewableLine)에 이미 있는 목록만 씁니다. 새 단어를 넣지 않습니다.
 *    (신청 · 접수 · 제출 · 서류 제출)? + (마감 · 마감일 · 마감일시 · 기한 · 종료 · 기간), 줄 앞 표시(• * - · 번호 · n차)도 그 검사와 같은 모양만
 *  - 항목 이름이 줄 맨 앞에 있고 바로 뒤(공백 다음)가 날짜일 때만. 문장 중간의 단어 · 날짜 없는 항목 이름은 그대로 둡니다.
 *  - 숫자 · 글자는 바꾸지 않고 콜론만 넣습니다. 넣은 줄은 '확인할 것'에 적습니다.
 *  - 텍스트 입력(본문 복사) 경로는 이 함수를 부르지 않습니다.
 * 콜론 없는 날짜 줄이 여러 개면 콜론이 있는 줄 여러 개와 똑같이 기존 검사가 복수 마감으로 버립니다.
 */
const BARE_DATE_LABEL =
  /^((?:[•*-]\s*)?(?:\d+\s*[.)]\s*)?(?:\d+\s*차\s*)?(?:(?:신청|접수|제출|서류\s*제출)\s*)?(?:마감(?:일시|일)?|기한|종료|기간))\s+(?=(?:\d{4}\s*(?:년|[./-])\s*)?\d{1,2}\s*(?:월|[./-])\s*\d{1,2}(?=\s*(?:일|[.(~∼～]|\s|$)))/;

/** OCR 줄 중 "항목 이름 + 공백 + 날짜"로 시작하는 줄에만 항목 이름 뒤 콜론을 넣습니다. → { lines, labeled } */
export function labelBareDateLines(lines) {
  const labeled = [];
  const out = lines.map((line) => {
    const match = BARE_DATE_LABEL.exec(line);
    if (!match) return line;
    labeled.push(match[1].trim());
    return `${match[1]}: ${line.slice(match[0].length)}`;
  });
  return { lines: out, labeled };
}

const STOP = "원문을 지어내지 않고 여기서 멈춥니다.";

/** 사람이 읽을 수 있는 OCR 안내(이 오류의 메시지는 그대로 화면에 보여 줘도 됨) */
export class OcrError extends Error {
  constructor(message) {
    super(message);
    this.name = "OcrError";
  }
}

// 문서의 오류 코드(HTTP 400 · 401 · 500)
const ERROR_CODES = {
  "0001": "호출 URL이 올바르지 않음 — .env의 CLOVA_OCR_URL 확인",
  "0002": "X-OCR-SECRET 검증 실패 — .env의 CLOVA_OCR_SECRET 확인",
  "0011": "요청 본문이 올바르지 않음",
  "0021": "API 버전 미지원",
  "0022": "요청 도메인 값이 올바르지 않음",
  "0023": "API 호출 한도 도달",
  "0025": "호출 속도 제한 초과 — 잠시 뒤 다시",
  "0028": "표 추출이 꺼진 도메인에 표 추출 요청",
  "0500": "알 수 없는 서비스 오류",
  "0501": "OCR 서비스 오류",
  "1021": "템플릿 배포 이력 없음",
  "1022": "서비스 일시 정지",
};

/** 파일 내용(앞 바이트)으로 형식을 정합니다. jpg · png만 받습니다. */
export function detectImageFormat(bytes) {
  if (!bytes || bytes.length < 8) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  return null;
}

export function ocrCacheKey(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** 로컬 이미지 파일 → { bytes, format, key }. 형식 · 크기가 맞지 않으면 OcrError */
export async function readOcrImage(path, { read = readFile } = {}) {
  let bytes;
  try {
    bytes = await read(path);
  } catch (error) {
    if (error?.code === "ENOENT") throw new OcrError(`이미지 파일을 찾지 못했습니다: ${path}`);
    throw new OcrError(`이미지 파일을 읽지 못했습니다: ${path}`);
  }
  if (!bytes?.length) throw new OcrError(`이미지 파일이 비어 있습니다: ${path}`);
  if (bytes.length > MAX_IMAGE_BYTES) throw new OcrError("이미지가 50MB를 넘습니다(CLOVA OCR 한도). 줄여서 다시 저장해 주세요.");
  const format = detectImageFormat(bytes);
  if (!format) throw new OcrError("jpg · png 이미지만 읽습니다(파일 내용으로 판단). 포스터를 jpg나 png로 저장해 주세요.");
  return { bytes, format, key: ocrCacheKey(bytes) };
}

/** OCR 요청 본문(표 추출 없음, 한국어) */
export function buildOcrRequest(image, { requestId = randomUUID(), timestamp = Date.now() } = {}) {
  return {
    version: "V2",
    requestId,
    timestamp,
    lang: "ko",
    images: [
      {
        format: image.format,
        name: "notice",
        data: Buffer.from(image.bytes).toString("base64"),
      },
    ],
  };
}

/** 메시지에 키 값이 섞였으면 가립니다(마지막 안전장치). */
export function maskSecrets(message, env = process.env) {
  let text = String(message ?? "");
  for (const value of [env.CLOVA_OCR_URL, env.CLOVA_OCR_SECRET]) {
    if (typeof value === "string" && value.length >= 4) text = text.split(value).join("[가림]");
  }
  return text;
}

/**
 * CLOVA OCR General을 한 번 부릅니다(현금 과금). 응답 JSON을 그대로 돌려줍니다.
 * 키가 없거나 HTTP 오류면 OcrError(키 값 · 호출 주소는 메시지에 넣지 않음).
 */
export async function requestClovaOcr(image, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const url = env.CLOVA_OCR_URL;
  const secret = env.CLOVA_OCR_SECRET;
  if (!url || !secret) {
    throw new OcrError(`CLOVA OCR 키가 없습니다(.env의 CLOVA_OCR_URL · CLOVA_OCR_SECRET). OCR을 부르지 않았습니다. ${STOP}`);
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new OcrError(`CLOVA_OCR_URL이 주소 모양이 아닙니다. ${STOP}`);
  }
  if (parsedUrl.protocol !== "https:") throw new OcrError(`CLOVA_OCR_URL이 https 주소가 아닙니다. ${STOP}`);

  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "X-OCR-SECRET": secret, "Content-Type": "application/json" },
      body: JSON.stringify(buildOcrRequest(image)),
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
  } catch {
    throw new OcrError(`CLOVA OCR에 연결하지 못했습니다(네트워크 오류 또는 30초 시간 초과). ${STOP}`);
  }

  if (!response.ok) {
    let code = null;
    try {
      const body = await response.json();
      if (/^\d{4}$/.test(String(body?.code ?? ""))) code = String(body.code);
    } catch {
      // 오류 본문이 JSON이 아니어도 HTTP 상태만으로 안내합니다.
    }
    const detail = code ? ` · 코드 ${code}${ERROR_CODES[code] ? `(${ERROR_CODES[code]})` : ""}` : "";
    throw new OcrError(`CLOVA OCR 요청 실패: HTTP ${response.status}${detail}. ${STOP}`);
  }

  try {
    return await response.json();
  } catch {
    throw new OcrError(`CLOVA OCR 응답을 읽지 못했습니다(JSON 아님). ${STOP}`);
  }
}

/** 응답 → 글자 목록. 인식 실패면 OcrError(빈 결과는 여기서 막지 않고 ocrToText에서 안내) */
export function parseOcrResponse(data) {
  const image = Array.isArray(data?.images) ? data.images[0] : null;
  if (!image) throw new OcrError(`OCR 응답에 이미지 결과가 없습니다. ${STOP}`);
  if (image.inferResult !== "SUCCESS") {
    throw new OcrError(`OCR이 이미지를 읽지 못했습니다(inferResult: ${String(image.inferResult ?? "없음")}). ${STOP}`);
  }
  const fields = Array.isArray(image.fields) ? image.fields : [];
  return fields
    .map((field) => ({
      text: typeof field?.inferText === "string" ? field.inferText.trim() : "",
      confidence: typeof field?.inferConfidence === "number" ? field.inferConfidence : null,
      lineBreak: field?.lineBreak === true,
      box: fieldBox(field),
    }))
    .filter((field) => field.text);
}

function fieldBox(field) {
  const vertices = Array.isArray(field?.boundingPoly?.vertices) ? field.boundingPoly.vertices : [];
  const xs = vertices.map((v) => Number(v?.x)).filter(Number.isFinite);
  const ys = vertices.map((v) => Number(v?.y)).filter(Number.isFinite);
  if (!xs.length || !ys.length) return null;
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY, maxY };
}

/** (a) OCR 순서대로 잇고 lineBreak가 true인 글자에서 줄을 나눕니다. */
export function linesByBreak(fields) {
  const lines = [];
  let current = [];
  for (const field of fields) {
    if (field.text) current.push(field.text);
    if (field.lineBreak && current.length) {
      lines.push(current.join(" "));
      current = [];
    }
  }
  if (current.length) lines.push(current.join(" "));
  return lines;
}

/**
 * (b) 글자 상자의 y 범위가 겹치는 것끼리 한 줄로 묶고, 줄 안에서는 x 순으로 정렬합니다.
 * 줄의 기준 범위는 묶인 글자들의 평균 중심 · 평균 높이로 두어, 큰 글자 하나 때문에 줄이 넓어져 옆 줄을 삼키지 않게 합니다.
 * 여러 칸(12/1 3차): 높이가 MAX_HEIGHT_RATIO배 이상 다른 글자는 같은 줄로 묶지 않고,
 * 한 줄 안에서 가로 간격이 그 줄 글자 높이의 COLUMN_GAP배 이상이면 다른 줄로 나눕니다(같은 높이의 조각은 왼쪽부터).
 * 문장부호 · 기호로만 된 조각(12/1 4차)은 높이 비교 없이 가운데 y가 가장 가까운 줄에 붙입니다(isSymbolOnly).
 */
export function linesByPosition(fields) {
  if (fields.some((field) => !field.box)) {
    throw new OcrError("OCR 응답에 글자 위치(boundingPoly)가 없는 글자가 있어 위치로 줄을 묶을 수 없습니다. --ocr-lines break로 다시 실행하세요.");
  }
  const items = fields
    .map((field, order) => {
      const height = Math.max(1, field.box.maxY - field.box.minY);
      return { ...field, order, cy: (field.box.minY + field.box.maxY) / 2, height };
    })
    .sort((p, q) => p.cy - q.cy || p.box.minX - q.box.minX || p.order - q.order);

  const lines = [];
  // 기호 조각은 글자 줄을 다 만든 뒤 가장 가까운 줄에 붙입니다(높이 비교 없음).
  const symbols = items.filter((item) => isSymbolOnly(item.text));
  for (const item of items.filter((item) => !isSymbolOnly(item.text))) {
    let best = null;
    let bestRatio = 0;
    for (const line of lines) {
      // 글자 크기가 크게 다르면(큰 제목 ↔ 작은 안내문) 같은 줄로 보지 않음
      if (Math.max(line.height, item.height) / Math.min(line.height, item.height) >= MAX_HEIGHT_RATIO) continue;
      const top = Math.max(line.cy - line.height / 2, item.box.minY);
      const bottom = Math.min(line.cy + line.height / 2, item.box.maxY);
      const ratio = (bottom - top) / Math.min(line.height, item.height);
      if (ratio >= SAME_LINE_OVERLAP && ratio > bestRatio) {
        best = line;
        bestRatio = ratio;
      }
    }
    if (!best) {
      lines.push({ members: [item], cy: item.cy, height: item.height });
      continue;
    }
    best.members.push(item);
    best.cy = best.members.reduce((sum, m) => sum + m.cy, 0) / best.members.length;
    best.height = best.members.reduce((sum, m) => sum + m.height, 0) / best.members.length;
  }

  for (const symbol of symbols) {
    let nearest = null;
    for (const line of lines) {
      if (!nearest || Math.abs(line.cy - symbol.cy) < Math.abs(nearest.cy - symbol.cy)) nearest = line;
    }
    // 글자 줄이 하나도 없으면(기호만 있는 이미지) 기호끼리 줄을 만듭니다.
    if (nearest) nearest.members.push(symbol);
    else lines.push({ members: [symbol], cy: symbol.cy, height: symbol.height });
  }

  // 한 줄 안에서 가로 간격이 넓은 곳(다른 칸)은 나눕니다.
  const pieces = [];
  for (const line of lines) {
    const members = line.members.sort((p, q) => p.box.minX - q.box.minX || p.order - q.order);
    let current = [members[0]];
    for (const member of members.slice(1)) {
      const gap = member.box.minX - current.at(-1).box.maxX;
      if (gap >= COLUMN_GAP * line.height) {
        pieces.push({ cy: line.cy, members: current });
        current = [];
      }
      current.push(member);
    }
    pieces.push({ cy: line.cy, members: current });
  }

  return pieces
    .sort((p, q) => p.cy - q.cy || p.members[0].box.minX - q.members[0].box.minX)
    .map((piece) => piece.members.map((m) => m.text).join(" "));
}

export function confidenceSummary(fields) {
  const scored = fields.filter((field) => field.confidence !== null);
  const low = scored.filter((field) => field.confidence < LOW_CONFIDENCE_BELOW).length;
  return { total: fields.length, scored: scored.length, low, share: scored.length ? low / scored.length : 0 };
}

/**
 * OCR 응답 → { text, lines, mode, notes, fieldCount, lowConfidence }
 * 빈 결과 · 신뢰도 낮은 글자가 많으면 OcrError로 멈춥니다(원문을 채워 넣지 않음).
 */
export function ocrToText(data, mode = DEFAULT_LINE_MODE) {
  if (!LINE_MODES.includes(mode)) throw new OcrError(`줄 묶기 방식은 ${LINE_MODES.join(" · ")} 중 하나입니다(받은 값: ${mode}).`);
  const fields = parseOcrResponse(data);
  if (!fields.length) {
    throw new OcrError(`이미지에서 글자를 찾지 못했습니다(빈 결과). 포스터 원본을 보고 손으로 넣어 주세요. ${STOP}`);
  }
  const confidence = confidenceSummary(fields);
  if (confidence.share > MAX_LOW_CONFIDENCE_SHARE) {
    throw new OcrError(
      `OCR 신뢰도가 낮은 글자가 많습니다(${confidence.scored}개 중 ${confidence.low}개가 ${LOW_CONFIDENCE_BELOW} 미만). ` +
        `더 선명한 원본 이미지로 다시 하거나 손으로 넣어 주세요. ${STOP}`,
    );
  }
  const grouped = (mode === "position" ? linesByPosition(fields) : linesByBreak(fields)).filter((line) => line.trim());
  const { lines, labeled } = labelBareDateLines(grouped);
  const notes = [];
  if (confidence.low > 0) {
    notes.push(`OCR 신뢰도 낮은 글자 ${confidence.low}개(전체 ${confidence.scored}개, ${LOW_CONFIDENCE_BELOW} 미만) — 원본 이미지와 특히 대조`);
  }
  if (labeled.length) {
    notes.push(`OCR 줄의 항목 이름 뒤 콜론 보완(형식만, 원본 이미지엔 콜론 없음): ${labeled.join(" · ")}`);
  }
  return {
    text: lines.join("\n"),
    lines,
    mode,
    notes,
    fieldCount: fields.length,
    lowConfidence: confidence.low,
  };
}

/**
 * 이미지 → OCR 응답. 캐시가 있으면 부르지 않습니다.
 *  - responseFile: 저장해 둔 OCR 응답 JSON(시험용, 호출 없음 · 캐시에 쓰지 않음)
 *  - 인식 성공(inferResult SUCCESS) 응답만 캐시합니다. HTTP 오류 · 인식 실패는 캐시하지 않습니다.
 * 돌려주는 값: { response, called, cached, cacheFile }
 */
export async function loadOcrResponse(
  image,
  {
    cacheDir = OCR_CACHE_DIR,
    responseFile = null,
    request = requestClovaOcr,
    env = process.env,
    fetchImpl = globalThis.fetch,
    read = readFile,
    write = writeFile,
    makeDir = mkdir,
  } = {},
) {
  if (responseFile) {
    return { response: await readJson(responseFile, read, "저장해 둔 OCR 응답"), called: false, cached: false, cacheFile: null };
  }

  const cacheFile = join(cacheDir, `${image.key}.json`);
  let cachedText = null;
  try {
    cachedText = await read(cacheFile, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw new OcrError(`OCR 캐시를 읽지 못했습니다: ${cacheFile}`);
  }
  if (cachedText !== null) {
    try {
      return { response: JSON.parse(cachedText), called: false, cached: true, cacheFile };
    } catch {
      throw new OcrError(`OCR 캐시 파일이 깨졌습니다: ${cacheFile}. 지우고 다시 실행하면 OCR을 다시 부릅니다(현금 과금).`);
    }
  }

  const response = await request(image, { env, fetchImpl });
  parseOcrResponse(response); // 인식 실패면 여기서 멈추고 캐시하지 않음
  await makeDir(cacheDir, { recursive: true });
  await write(cacheFile, JSON.stringify(response));
  return { response, called: true, cached: false, cacheFile };
}

async function readJson(file, read, label) {
  let text;
  try {
    text = await read(file, "utf8");
  } catch {
    throw new OcrError(`${label} 파일을 찾지 못했습니다: ${file}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new OcrError(`${label} 파일이 JSON이 아닙니다: ${file}`);
  }
}

/** scripts/notice-ocr.mjs 출력에서 "=== OCR 요약 ===" 다음 JSON을 꺼냅니다(본문 글자는 들어 있지 않음). */
export function parseOcrSummary(output) {
  const start = String(output ?? "").indexOf("=== OCR 요약 ===");
  if (start < 0) throw new Error("OCR 출력에서 'OCR 요약'을 찾지 못했습니다.");
  const json = output.slice(output.indexOf("{", start), output.lastIndexOf("}") + 1);
  const summary = JSON.parse(json);
  if (
    !LINE_MODES.includes(summary?.mode) ||
    typeof summary.textFile !== "string" ||
    !Array.isArray(summary.notes) ||
    summary.notes.some((note) => typeof note !== "string" || /[\r\n]/.test(note))
  ) {
    throw new Error("OCR 요약 형식 오류");
  }
  return summary;
}
