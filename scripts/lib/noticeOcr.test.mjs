// 이미지 공지 OCR(scripts/lib/noticeOcr.mjs · scripts/notice-ocr.mjs · notice-draft/notice-next --image) 시험
// 픽스처 fixtures/ocr-poster-fake.json은 가짜 기관명 · 가짜 번호로 만든 OCR 응답입니다(실제 포스터 OCR 결과 아님).
// 이 파일의 어떤 시험도 CLOVA OCR · HCX-007을 실제로 부르지 않습니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_LINE_MODE,
  LINE_MODES,
  OCR_SOURCE_NOTE,
  OcrError,
  buildOcrRequest,
  detectImageFormat,
  linesByBreak,
  linesByPosition,
  loadOcrResponse,
  maskSecrets,
  ocrCacheKey,
  ocrToText,
  parseOcrResponse,
  parseOcrSummary,
  readOcrImage,
  requestClovaOcr,
} from "./noticeOcr.mjs";
import { draftPrBody, draftReviewDoc } from "./noticeDraft.mjs";
import { REDACTED_LINE, redactNoticeContacts } from "./noticeHcx007.mjs";
import { OCR_TITLE_MAX_LINES, extractHcx007Draft, findOcrTitleEvidence, validateHcx007Draft } from "./noticeHcx007Draft.mjs";
import { runNoticeHcx007 } from "../extract-notice-hcx007.mjs";
import { extractReviewableDeadline } from "./noticeHcx007Date.mjs";
import { COLUMN_GAP, MAX_HEIGHT_RATIO, isSymbolOnly, labelBareDateLines } from "./noticeOcr.mjs";

const FIXTURE = fileURLToPath(new URL("./fixtures/ocr-poster-fake.json", import.meta.url));
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const NOTICE_DRAFT = fileURLToPath(new URL("../notice-draft.mjs", import.meta.url));
const NOTICE_OCR = fileURLToPath(new URL("../notice-ocr.mjs", import.meta.url));
const fixture = () => JSON.parse(readFileSync(FIXTURE, "utf8"));
const FAKE_PHONE = "02-0000-0000";
// 가짜 키(실제 키 아님). 오류 메시지에 이 값이 나오면 안 됨
const FAKE_ENV = { CLOVA_OCR_URL: "https://ocr-fake.invalid/custom/v1/0000/fakehash/general", CLOVA_OCR_SECRET: "fake-ocr-secret-0000" };
// jpg 시작 바이트만 맞춘 가짜 이미지(실제 사진 아님)
const FAKE_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const URL_OK = "https://www.hufs.ac.kr/bbs/hufs/2182/999001/artclView.do";
// 출처 문구의 괄호 "(OCR)"를 정규식 안에서 글자 그대로 찾기 위해
const NOTE_RE = OCR_SOURCE_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });
const fakeFields = (items) => ({ images: [{ inferResult: "SUCCESS", fields: items }] });
const field = (inferText, y, x = 0, extra = {}) => ({
  inferText,
  inferConfidence: 0.99,
  lineBreak: false,
  boundingPoly: { vertices: [{ x, y }, { x: x + 40, y }, { x: x + 40, y: y + 20 }, { x, y: y + 20 }] },
  ...extra,
});

// ── 줄 묶기 ───────────────────────────────────────────────

test("(a) break: OCR 순서대로 잇고 lineBreak에서 줄을 나눔(항목 이름과 값이 떨어져 나옴)", () => {
  assert.deepEqual(linesByBreak(parseOcrResponse(fixture())), [
    "2027년 1학기",
    "가나다 예시재단 장학생 모집",
    "QR로 신청",
    "신청기간",
    "신청방법",
    "신청문의",
    "2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시",
    "예시재단 홈페이지에서 신청",
    `예시재단 대표전화(${FAKE_PHONE})`,
  ]);
});

test("(b) position: y가 겹치는 글자를 한 줄로 묶어 '신청기간 2026년 …'처럼 항목 이름과 값을 붙이고, 멀리 떨어진 칸은 나눔", () => {
  assert.deepEqual(linesByPosition(parseOcrResponse(fixture())), [
    "2027년 1학기 가나다 예시재단 장학생 모집",
    "QR로 신청", // 같은 높이라도 멀리 떨어진 오른쪽 칸(QR 안내)은 다른 줄(12/1 3차)
    "신청기간 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시",
    "신청방법 예시재단 홈페이지에서 신청",
    `신청문의 예시재단 대표전화(${FAKE_PHONE})`,
  ]);
});

test("(b) position: 큰 글자 줄이 높이가 다른 다음 줄을 삼키지 않고, 줄 안은 x 순서", () => {
  const fields = parseOcrResponse(
    fakeFields([
      // 큰 제목(높이 100) 바로 아래 작은 글자(높이 20, 겹침 8 · 6 = 작은 쪽 높이의 0.4 · 0.3)
      { ...field("큰제목", 0, 0), boundingPoly: { vertices: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 100 }, { x: 0, y: 100 }] } },
      field("오른쪽", 92, 60), // "왼쪽"(x 10~50) 바로 옆(간격 10)
      field("왼쪽", 94, 10),
    ]),
  );
  assert.deepEqual(linesByPosition(fields), ["큰제목", "왼쪽 오른쪽"]);
});

test("(b) position: 글자 위치가 없으면 지어내지 않고 break로 다시 하라고 안내", () => {
  const fields = parseOcrResponse(fakeFields([field("가", 0), { inferText: "나", inferConfidence: 0.99, lineBreak: true }]));
  assert.throws(() => linesByPosition(fields), (e) => e instanceof OcrError && /boundingPoly/.test(e.message) && /--ocr-lines break/.test(e.message));
});

test("ocrToText: 두 방식 모두 같은 응답에서 만들고, 기본 방식은 LINE_MODES 안에 있음", () => {
  assert.ok(LINE_MODES.includes(DEFAULT_LINE_MODE));
  const a = ocrToText(fixture(), "break");
  const b = ocrToText(fixture(), "position");
  assert.equal(a.fieldCount, 26);
  assert.equal(b.fieldCount, 26);
  assert.equal(a.lines.length, 9);
  assert.equal(b.lines.length, 5);
  assert.equal(b.text, b.lines.join("\n"));
  assert.deepEqual(a.notes, []);
  assert.throws(() => ocrToText(fixture(), "column"), OcrError);
});

// ── 오류 안내(지어내지 않고 멈춤) ─────────────────────────

test("빈 결과: 글자가 없으면 한국어 안내를 내고 멈춤", () => {
  for (const data of [fakeFields([]), fakeFields([{ inferText: "  ", lineBreak: true }])]) {
    assert.throws(() => ocrToText(data), (e) => e instanceof OcrError && /빈 결과/.test(e.message) && /지어내지 않고/.test(e.message));
  }
});

test("인식 실패(inferResult FAILURE · ERROR) · 이미지 결과 없음이면 멈춤", () => {
  assert.throws(() => ocrToText({ images: [{ inferResult: "FAILURE", fields: [] }] }), (e) => e instanceof OcrError && /FAILURE/.test(e.message));
  assert.throws(() => ocrToText({ images: [{ inferResult: "ERROR" }] }), /ERROR/);
  assert.throws(() => ocrToText({}), /이미지 결과가 없습니다/);
});

test("신뢰도 낮은 글자가 30%를 넘으면 멈추고, 그 이하면 '확인할 것' 메모만 남김", () => {
  const many = fakeFields([field("가", 0, 0, { inferConfidence: 0.3 }), field("나", 0, 50, { inferConfidence: 0.5 }), field("다", 0, 100)]);
  assert.throws(() => ocrToText(many), (e) => e instanceof OcrError && /신뢰도가 낮은 글자가 많습니다\(3개 중 2개/.test(e.message));

  const few = fixture();
  few.images[0].fields[0].inferConfidence = 0.4;
  const result = ocrToText(few, "break");
  assert.deepEqual(result.notes, ["OCR 신뢰도 낮은 글자 1개(전체 26개, 0.7 미만) — 원본 이미지와 특히 대조"]);
  assert.equal(result.lowConfidence, 1);
  assert.equal(result.lines[0], "2027년 1학기"); // 낮은 글자도 바꾸거나 지우지 않음
});

test("키 없음: OCR을 부르지 않고 한국어 안내", async () => {
  let called = 0;
  const fetchImpl = async () => (called++, okResponse(fixture()));
  for (const env of [{}, { CLOVA_OCR_URL: FAKE_ENV.CLOVA_OCR_URL }, { CLOVA_OCR_SECRET: FAKE_ENV.CLOVA_OCR_SECRET }]) {
    await assert.rejects(requestClovaOcr({ bytes: FAKE_JPG, format: "jpg" }, { env, fetchImpl }), (e) => e instanceof OcrError && /키가 없습니다/.test(e.message));
  }
  await assert.rejects(
    requestClovaOcr({ bytes: FAKE_JPG, format: "jpg" }, { env: { ...FAKE_ENV, CLOVA_OCR_URL: "http://ocr-fake.invalid/general" }, fetchImpl }),
    /https 주소가 아닙니다/,
  );
  assert.equal(called, 0);
});

test("HTTP 오류 · 연결 실패: 상태 · 코드만 안내하고 키 값 · 호출 주소는 메시지에 없음", async () => {
  const image = { bytes: FAKE_JPG, format: "jpg" };
  const cases = [
    [async () => ({ ok: false, status: 401, json: async () => ({ code: "0002", message: `bad ${FAKE_ENV.CLOVA_OCR_SECRET}` }) }), /HTTP 401 · 코드 0002\(X-OCR-SECRET 검증 실패/],
    [async () => ({ ok: false, status: 400, json: async () => ({ code: "0025" }) }), /HTTP 400 · 코드 0025\(호출 속도 제한 초과/],
    [async () => ({ ok: false, status: 502, json: async () => { throw new Error("not json"); } }), /HTTP 502\. 원문을 지어내지/],
    [async () => { throw new Error(`connect ECONNREFUSED ${FAKE_ENV.CLOVA_OCR_URL}`); }, /연결하지 못했습니다/],
    [async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("x"); } }), /JSON 아님/],
  ];
  for (const [fetchImpl, expected] of cases) {
    await assert.rejects(requestClovaOcr(image, { env: FAKE_ENV, fetchImpl }), (e) => {
      assert.ok(e instanceof OcrError);
      assert.match(e.message, expected);
      assert.ok(!e.message.includes(FAKE_ENV.CLOVA_OCR_SECRET), "비밀 값이 메시지에 들어감");
      assert.ok(!e.message.includes("ocr-fake.invalid"), "호출 주소가 메시지에 들어감");
      return true;
    });
  }
});

test("요청: POST · X-OCR-SECRET · V2 · lang ko · base64 이미지 1개, 표 추출 없음", async () => {
  let seen = null;
  const fetchImpl = async (url, init) => ((seen = { url, init }), okResponse(fixture()));
  const data = await requestClovaOcr({ bytes: FAKE_JPG, format: "jpg" }, { env: FAKE_ENV, fetchImpl });
  assert.equal(data.images[0].inferResult, "SUCCESS");
  assert.equal(seen.url, FAKE_ENV.CLOVA_OCR_URL);
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.redirect, "error");
  assert.deepEqual(seen.init.headers, { "X-OCR-SECRET": FAKE_ENV.CLOVA_OCR_SECRET, "Content-Type": "application/json" });
  const body = JSON.parse(seen.init.body);
  assert.equal(body.version, "V2");
  assert.equal(body.lang, "ko");
  assert.equal(typeof body.requestId, "string");
  assert.ok(Number.isInteger(body.timestamp));
  assert.equal(body.images.length, 1);
  assert.deepEqual(Object.keys(body.images[0]).sort(), ["data", "format", "name"]);
  assert.equal(body.images[0].format, "jpg");
  assert.equal(body.images[0].data, FAKE_JPG.toString("base64"));
  assert.equal("enableTableDetection" in body, false);
  assert.deepEqual(buildOcrRequest({ bytes: FAKE_JPG, format: "png" }, { requestId: "r", timestamp: 1 }).images[0].format, "png");
});

test("maskSecrets: 키 값이 섞인 메시지는 가림", () => {
  const masked = maskSecrets(`x ${FAKE_ENV.CLOVA_OCR_SECRET} y ${FAKE_ENV.CLOVA_OCR_URL}`, FAKE_ENV);
  assert.equal(masked, "x [가림] y [가림]");
});

// ── 이미지 · 캐시 ─────────────────────────────────────────

test("이미지 형식은 파일 내용으로 판단(jpg · png만), 비거나 다른 형식이면 안내", async () => {
  assert.equal(detectImageFormat(FAKE_JPG), "jpg");
  assert.equal(detectImageFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "png");
  assert.equal(detectImageFormat(Buffer.from("GIF89a....")), null);
  const read = (bytes) => async () => bytes;
  assert.equal((await readOcrImage("x.jpg", { read: read(FAKE_JPG) })).key, ocrCacheKey(FAKE_JPG));
  await assert.rejects(readOcrImage("x.gif", { read: read(Buffer.from("GIF89a....")) }), /jpg · png 이미지만/);
  await assert.rejects(readOcrImage("x.jpg", { read: read(Buffer.alloc(0)) }), /비어 있습니다/);
  await assert.rejects(readOcrImage("없는파일.jpg", { read: async () => { throw Object.assign(new Error("x"), { code: "ENOENT" }); } }), /찾지 못했습니다/);
});

test("캐시: 같은 이미지는 OCR을 한 번만 부르고, 인식 실패 응답은 캐시하지 않음", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ocr-cache-"));
  try {
    const image = { bytes: FAKE_JPG, format: "jpg", key: ocrCacheKey(FAKE_JPG) };
    let calls = 0;
    const request = async () => (calls++, fixture());
    const first = await loadOcrResponse(image, { cacheDir: dir, request });
    const second = await loadOcrResponse(image, { cacheDir: dir, request });
    assert.equal(calls, 1);
    assert.deepEqual([first.called, first.cached, second.called, second.cached], [true, false, false, true]);
    assert.equal(second.cacheFile, join(dir, `${image.key}.json`));
    assert.deepEqual(second.response, fixture());

    const other = { bytes: Buffer.concat([FAKE_JPG, Buffer.from([1])]), format: "jpg" };
    other.key = ocrCacheKey(other.bytes);
    const failing = async () => (calls++, { images: [{ inferResult: "FAILURE" }] });
    await assert.rejects(loadOcrResponse(other, { cacheDir: dir, request: failing }), /FAILURE/);
    assert.equal(existsSync(join(dir, `${other.key}.json`)), false);

    writeFileSync(join(dir, `${other.key}.json`), "{깨짐");
    await assert.rejects(loadOcrResponse(other, { cacheDir: dir, request }), /캐시 파일이 깨졌습니다/);
    assert.equal(calls, 2); // 깨진 캐시를 보고 몰래 다시 부르지 않음
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("parseOcrSummary: 요약 JSON을 읽고, 줄바꿈 든 메모는 거부", () => {
  const ok = `x\n\n=== OCR 요약 ===\n${JSON.stringify({ mode: "break", textFile: "a.txt", notes: ["n"] })}`;
  assert.equal(parseOcrSummary(ok).mode, "break");
  assert.throws(() => parseOcrSummary(ok.replace('"n"', '"a\\nb"')), /형식 오류/);
  assert.throws(() => parseOcrSummary("요약 없음"), /찾지 못했습니다/);
});

// ── 연락처 줄 가림 유지 ───────────────────────────────────

test("연락처 줄 가림: OCR 텍스트의 전화번호 줄은 HCX-007에 보내기 전에 줄 전체가 가려짐", async () => {
  for (const mode of LINE_MODES) {
    const { text } = ocrToText(fixture(), mode);
    assert.ok(text.includes(FAKE_PHONE));
    const redacted = redactNoticeContacts(text);
    assert.equal(redacted.redactedLines, 1);
    assert.ok(!redacted.text.includes(FAKE_PHONE));
    assert.ok(redacted.text.split("\n").includes(REDACTED_LINE));
  }

  // 실제 흐름(extractHcx007Draft)에서 AI로 나가는 본문을 가로채 확인(가짜 키 · 가짜 응답, 네트워크 없음)
  const saved = process.env.CLOVA_API_KEY;
  process.env.CLOVA_API_KEY = "fake-hcx-key-for-test";
  let sent = null;
  const fetchImpl = async (url, init) => {
    sent = JSON.parse(init.body);
    const empty = { value: "", evidence: "" };
    const content = JSON.stringify({ title: empty, dept: empty, category: empty, startsAt: empty, deadline: empty });
    return okResponse({ status: { code: "20000" }, result: { message: { content }, finishReason: "stop", usage: null } });
  };
  try {
    const result = await extractHcx007Draft(ocrToText(fixture(), "position").text, URL_OK, { publishedAt: "2026-11-26", fetchImpl });
    assert.equal(result.redactedLines, 1);
    const userText = sent.messages.find((m) => m.role === "user").content;
    assert.ok(!userText.includes(FAKE_PHONE), "전화번호가 AI로 나감");
    assert.ok(userText.includes(REDACTED_LINE));
    assert.ok(userText.includes("신청기간: 2026년 12월 1일"));
  } finally {
    if (saved === undefined) delete process.env.CLOVA_API_KEY;
    else process.env.CLOVA_API_KEY = saved;
  }
});

// ── 출처 문구 · 텍스트 입력 경로 불변 ─────────────────────

// 12/1 이전 notice-draft.mjs 안에 있던 글자 그대로(텍스트 경로가 바뀌지 않았는지 비교하는 기준)
const oldReviewDoc = (postId, url, table, problems) =>
  `# 공지 초안 ${postId}\n\n원문: ${url}\n\n${table}\n\n## 확인할 것\n${problems.map((p) => `- ${p}`).join("\n")}\n`;
const oldPrBody = (postId, table, problems) =>
  [
    "## 무엇을 했나요",
    `공지 ${postId} 마감 초안을 notice:draft(공지 추출 도우미 + 원문 근거 검사)로 넣었습니다. **checked가 비어 있어 테스트가 실패하는 것이 정상**이고, 원문 대조 뒤 채웁니다.`,
    "",
    "## 원문 근거 문장 ↔ 입력값",
    table,
    "",
    "## 확인할 것",
    ...problems.map((p) => `- [ ] ${p}`),
    "",
    "## 작업 기록",
    "- 작업한 사람: 임현규 (AI 초안: 공지 추출 도우미)",
    "- 주 담당이 다른 파일: 없음",
    "",
    "## 체크",
    "- [ ] 원문과 1건씩 대조하고 checked { on, by } 채움",
    "- [ ] 신중혁 교차 검수",
    "- [ ] `.env`나 API 키가 포함되지 않았다",
  ].join("\n");

test("텍스트 입력 경로 불변: 검수 문서 · PR 본문이 예전 글자와 똑같고 출처 문구가 없음", () => {
  const table = "| 칸 | 입력값 |\n| --- | --- |";
  const problems = ["부서(ko) 없음", "checked 비어 있음 — 원문 대조 뒤 { on, by } 채우기"];
  assert.equal(draftReviewDoc({ postId: "999001", url: URL_OK, table, problems }), oldReviewDoc("999001", URL_OK, table, problems));
  assert.equal(draftPrBody({ postId: "999001", table, problems }), oldPrBody("999001", table, problems));
  assert.ok(!draftPrBody({ postId: "999001", table, problems }).includes("OCR"));
});

test("출처 문구: 이미지 공지면 검수 문서 · Draft PR 본문 맨 위에 들어감", () => {
  const ocr = { textFile: ".local/notices/999001-ocr-position.txt", mode: "position" };
  const problems = [OCR_SOURCE_NOTE, "부서(ko) 없음"];
  const doc = draftReviewDoc({ postId: "999001", url: URL_OK, table: "|표|", problems, ocr });
  assert.ok(doc.startsWith(`# 공지 초안 999001\n\n> ${OCR_SOURCE_NOTE}\n\nOCR 텍스트: ${ocr.textFile} (줄 묶기: position)\n\n원문: ${URL_OK}`));
  assert.match(doc, new RegExp(`## 확인할 것\\n- ${NOTE_RE}\\n`));
  const body = draftPrBody({ postId: "999001", table: "|표|", problems, ocr });
  assert.equal(body.split("\n")[0], `> ${OCR_SOURCE_NOTE}`);
  assert.match(body, new RegExp(`## 확인할 것\\n- \\[ \\] ${NOTE_RE}\\n`));
  assert.match(body, /- \[ \] 원본 이미지와 직접 대조/);
  assert.equal(OCR_SOURCE_NOTE, "원문 출처: 이미지(OCR) — 원본 이미지와 직접 대조 필수");
});

// ── 명령 연결(notice-ocr · notice-draft --image · notice-next --image) ──

// 저장해 둔 도우미 출력 모양(가짜 공지, 실제 AI 출력 아님)
function fakeExtractorOutput(postId) {
  const url = `https://www.hufs.ac.kr/bbs/hufs/2182/${postId}/artclView.do`;
  const extracted = {
    title: "가나다 예시재단 장학생 모집",
    dept: "",
    category: "scholarship",
    startsAt: null,
    deadline: "2027-01-05T17:00:00+09:00",
    evidence: { title: "가나다 예시재단 장학생 모집", deadline: "신청기간 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시" },
    reviewNotes: [],
    extraNotes: ["부서 수동 입력 필요"],
    redactedLines: 1,
  };
  const draft = { id: `notice-${postId}`, title: { ko: extracted.title, en: "" }, dept: { ko: "", en: "" }, category: "scholarship", startsAt: null, deadline: extracted.deadline, url };
  return `=== 공지 추출 JSON 초안 ===\n${JSON.stringify(extracted, null, 2)}\n\n=== shared/deadlines.js 입력용 초안 ===\n${JSON.stringify(draft, null, 2)}\n`;
}

// 자식 프로세스에 OCR · HCX 키가 새지 않게 지운 환경
function envWithoutKeys() {
  const env = { ...process.env };
  for (const key of ["CLOVA_OCR_URL", "CLOVA_OCR_SECRET", "CLOVA_API_KEY"]) delete env[key];
  return env;
}

test("notice:ocr 명령: 저장해 둔 응답으로 (a)·(b) 텍스트 파일을 만들고 화면에는 글자를 찍지 않음", () => {
  const dir = mkdtempSync(join(tmpdir(), "notice-ocr-"));
  try {
    writeFileSync(join(dir, "poster.jpg"), FAKE_JPG);
    for (const mode of LINE_MODES) {
      const r = spawnSync(process.execPath, [NOTICE_OCR, "poster.jpg", "--lines", mode, "--response", FIXTURE], { cwd: dir, encoding: "utf8", env: envWithoutKeys() });
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /저장해 둔 OCR 응답 사용\(OCR 호출 없음\)/);
      assert.ok(!r.stdout.includes(FAKE_PHONE), "OCR 글자를 화면에 찍음");
      const summary = parseOcrSummary(r.stdout);
      assert.equal(summary.mode, mode);
      assert.equal(summary.called, false);
      const text = readFileSync(join(dir, summary.textFile), "utf8");
      assert.equal(text, `${ocrToText(fixture(), mode).text}\n`);
    }
    // 키 없이 실제 호출을 하려 하면 안내하고 실패
    const noKey = spawnSync(process.execPath, [NOTICE_OCR, "poster.jpg"], { cwd: dir, encoding: "utf8", env: envWithoutKeys() });
    assert.equal(noKey.status, 1);
    assert.match(noKey.stderr, /CLOVA OCR 키가 없습니다/);
    assert.equal(existsSync(join(dir, ".local", "ocr-cache")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("notice:draft --image: OCR 텍스트를 원문으로 쓰고 '확인할 것' · 검수 문서 맨 위에 출처 문구", () => {
  const dir = mkdtempSync(join(tmpdir(), "notice-draft-image-"));
  try {
    writeFileSync(join(dir, "poster.jpg"), FAKE_JPG);
    writeFileSync(join(dir, "output.txt"), fakeExtractorOutput("999001"));
    const r = spawnSync(
      process.execPath,
      [NOTICE_DRAFT, "--image", "poster.jpg", URL_OK, "--published-at", "2026-11-26", "--ocr-response", FIXTURE, "--from-output", "output.txt", "--dry-run"],
      { cwd: dir, encoding: "utf8", env: envWithoutKeys() },
    );
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /줄 묶기: position · 글자 26개 → 5줄 → \.local\/notices\/999001-ocr-position\.txt/);
    assert.match(r.stdout, new RegExp(`=== 확인할 것 ===\\n- ${NOTE_RE}\\n`));
    assert.ok(!r.stdout.includes(FAKE_PHONE), "OCR 글자(연락처)를 화면에 찍음");
    assert.match(r.stdout, /\(--dry-run\) 파일을 고치지 않았습니다/);

    const ocrText = readFileSync(join(dir, ".local", "notices", "999001-ocr-position.txt"), "utf8");
    assert.match(ocrText, /^신청기간: 2026년 12월 1일 \(화\) ~ 2027년 1월 5일 \(화\) 17시$/m);
    assert.match(r.stdout, /- OCR 줄의 항목 이름 뒤 콜론 보완\(형식만, 원본 이미지엔 콜론 없음\): 신청기간/);
    const doc = readFileSync(join(dir, ".local", "notice-draft-999001.md"), "utf8");
    assert.ok(doc.startsWith(`# 공지 초안 999001\n\n> ${OCR_SOURCE_NOTE}\n`));
    assert.match(doc, new RegExp(`## 확인할 것\\n- ${NOTE_RE}\\n`));

    // (a) 방식도 고를 수 있음
    const a = spawnSync(
      process.execPath,
      [NOTICE_DRAFT, "--image", "poster.jpg", URL_OK, "--ocr-lines", "break", "--ocr-response", FIXTURE, "--from-output", "output.txt", "--dry-run"],
      { cwd: dir, encoding: "utf8", env: envWithoutKeys() },
    );
    assert.equal(a.status, 0, a.stderr);
    assert.ok(existsSync(join(dir, ".local", "notices", "999001-ocr-break.txt")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("notice:draft --image: 키 없음 · 빈 OCR 결과 · 잘못된 사용법이면 초안 없이 안내", () => {
  const dir = mkdtempSync(join(tmpdir(), "notice-draft-image-err-"));
  try {
    writeFileSync(join(dir, "poster.jpg"), FAKE_JPG);
    writeFileSync(join(dir, "empty.json"), JSON.stringify(fakeFields([])));
    const run = (...args) => spawnSync(process.execPath, [NOTICE_DRAFT, ...args], { cwd: dir, encoding: "utf8", env: envWithoutKeys() });

    const noKey = run("--image", "poster.jpg", URL_OK, "--dry-run");
    assert.equal(noKey.status, 1);
    assert.match(noKey.stderr, /이미지 OCR 실패:\nCLOVA OCR 키가 없습니다/);

    const empty = run("--image", "poster.jpg", URL_OK, "--ocr-response", "empty.json", "--dry-run");
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /빈 결과/);

    const both = run("--image", "poster.jpg", "body.txt", URL_OK, "--dry-run");
    assert.equal(both.status, 1);
    assert.match(both.stderr, /이미지 공지 사용법/);

    const badMode = run("--image", "poster.jpg", URL_OK, "--ocr-lines", "column", "--dry-run");
    assert.equal(badMode.status, 1);
    assert.match(badMode.stderr, /--ocr-lines는 break · position 중 하나/);

    assert.equal(existsSync(join(dir, ".local", "notice-draft-999001.md")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("텍스트 입력 경로 불변: notice:draft 본문 파일 dry-run 검수 문서가 예전 글자 그대로이고 OCR을 부르지 않음", () => {
  const dir = mkdtempSync(join(tmpdir(), "notice-draft-text-"));
  try {
    writeFileSync(join(dir, "output.txt"), fakeExtractorOutput("999001"));
    const r = spawnSync(
      process.execPath,
      [NOTICE_DRAFT, "body.txt", URL_OK, "--published-at", "2026-11-26", "--from-output", "output.txt", "--dry-run"],
      { cwd: dir, encoding: "utf8", env: envWithoutKeys() },
    );
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!r.stdout.includes("OCR"));
    assert.ok(!r.stdout.includes(OCR_SOURCE_NOTE));
    assert.equal(existsSync(join(dir, ".local", "notices")), false);
    const doc = readFileSync(join(dir, ".local", "notice-draft-999001.md"), "utf8");
    const table = r.stdout.split("=== 원문 근거 문장 ↔ 입력값 비교표 ===\n")[1].split("\n\n=== 확인할 것 ===")[0];
    const problems = r.stdout.split("=== 확인할 것 ===\n")[1].split("\n\n(--dry-run)")[0].split("\n").map((line) => line.replace(/^- /, ""));
    assert.equal(doc, oldReviewDoc("999001", URL_OK, table, problems));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("notice:next --image: 목록 페이지 · 클립보드 없이 이미지 OCR로 초안을 만들고 한 건 뒤 끝남", () => {
  const dir = mkdtempSync(join(tmpdir(), "notice-next-image-"));
  const postId = "900005";
  const issueFile = join(dir, "issue.md");
  writeFileSync(join(dir, "poster.jpg"), FAKE_JPG);
  writeFileSync(join(dir, "output.txt"), fakeExtractorOutput(postId));
  writeFileSync(
    issueFile,
    [
      "## 새 공지",
      `- [ ] 가나다 예시재단 장학생 모집(~1/5) 새글 (2026-11-26, 장학, 마감 후보) — [목록에서 열기](https://www.hufs.ac.kr/hufs/11283/subview.do) · 글 ${postId} · [원문 주소](https://www.hufs.ac.kr/bbs/hufs/2182/${postId}/artclView.do)`,
      "",
      `<!-- notice-seen: hufs/2182/${postId} -->`,
    ].join("\n"),
  );
  const deadlinesBefore = readFileSync(join(ROOT, "shared", "deadlines.js"), "utf8");
  try {
    const r = spawnSync(
      process.execPath,
      [
        "scripts/notice-next.mjs",
        "--issue-file", issueFile,
        "--image", join(dir, "poster.jpg"),
        "--ocr-response", FIXTURE,
        "--from-output", join(dir, "output.txt"),
        "--pick", "1",
        "--dry-run",
      ],
      { cwd: ROOT, encoding: "utf8", input: "", env: envWithoutKeys() },
    );
    const out = `${r.stdout}${r.stderr}`;
    assert.equal(r.status, 0, out);
    assert.match(out, new RegExp(`글 ${postId}의 원문으로 OCR합니다`));
    assert.doesNotMatch(out, /목록 페이지/); // 목록 페이지 · 클립보드는 쓰지 않음
    assert.match(out, new RegExp(`=== 확인할 것 ===\\n- ${NOTE_RE}`));
    assert.match(out, new RegExp(`\\(시험\\) 이슈 #0의 글 ${postId} 줄을 체크했을 것입니다: → \\(dry-run\\)`));
    assert.ok(!out.includes(FAKE_PHONE));
    assert.equal(readFileSync(join(ROOT, "shared", "deadlines.js"), "utf8"), deadlinesBefore);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    for (const f of [`.local/notices/${postId}-ocr-position.txt`, `.local/notice-draft-${postId}.md`]) {
      const file = join(ROOT, f);
      if (existsSync(file)) rmSync(file);
    }
  }
});

// ── 콜론 없는 항목 이름 줄(OCR 입력 전용, 12/1) ──────────────
// 포스터 · 배너는 항목 이름을 색 상자로 나눠 OCR 텍스트에 콜론이 없음 → OCR 줄에만 "항목 이름: 날짜"로 보완

const POSTED = "2026-11-26";
const SCHEDULE_LINE = "신청기간 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시";

// 가짜 AI 추출값(실제 AI 출력 아님): 제목은 원문 한 줄 전체, 부서는 빈 값, 날짜는 AI가 낸 마감만
function fakeAi(text) {
  const title = text.split("\n")[0];
  return {
    title: { value: title, evidence: title },
    dept: { value: "", evidence: "" },
    category: { value: "scholarship", evidence: "가나다 예시재단 장학생 모집" },
    startsAt: { value: null, evidence: null },
    deadline: { value: "2027-01-05T17:00:00+09:00", evidence: "2027년 1월 5일 (화) 17시" },
  };
}

// 실제 흐름(extractHcx007Draft)처럼 연락처 줄을 가린 뒤 원문 근거 검사
const check = (text, ai) =>
  validateHcx007Draft(redactNoticeContacts(text).text, ai, URL_OK, { publishedAt: POSTED, knownDepts: [] });

// 줄 목록 → 줄마다 글자 하나인 가짜 OCR 응답(위에서 아래로)
function ocrOfLines(lines) {
  return fakeFields(lines.map((text, i) => field(text, i * 60, 0, { lineBreak: true })));
}

test("콜론 보완: OCR 입력의 '신청기간 + 날짜' 줄은 날짜로 인정(17시 · (화) 그대로 읽힘, 시작 비움 · 부서 수동 입력)", () => {
  const result = ocrToText(fixture(), "position");
  assert.ok(result.lines.includes("신청기간: 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시"));
  assert.ok(result.notes.includes("OCR 줄의 항목 이름 뒤 콜론 보완(형식만, 원본 이미지엔 콜론 없음): 신청기간"));
  // 다른 줄(신청방법 · 신청문의)은 날짜가 아니라 그대로
  assert.ok(result.lines.includes("신청방법 예시재단 홈페이지에서 신청"));

  const period = extractReviewableDeadline(result.text, POSTED);
  assert.equal(period.deadline, "2027-01-05T17:00:00+09:00"); // "17시" → 17:00, "(화)" 요일 확인
  assert.equal(period.startsAt, null); // 시작 날짜에 시각이 없으면 비움(기존 규칙)

  const verified = check(result.text, fakeAi(result.text));
  assert.equal(verified.ok, true, verified.reason);
  assert.equal(verified.draft.deadline, "2027-01-05T17:00:00+09:00");
  assert.equal(verified.draft.startsAt, null);
  assert.equal(verified.draft.category, "scholarship");
  assert.equal(verified.draft.dept.ko, "");
  assert.ok(verified.extraNotes.includes("부서 수동 입력 필요"));
  assert.equal("checked" in verified.draft, false);
  assert.equal(verified.evidence.deadline, "신청기간: 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시");
});

test("콜론 보완: 날짜 검사에 이미 있는 항목 이름만, 콜론을 직접 쓴 줄과 똑같이 읽힘", () => {
  const known = ["마감", "마감일", "마감일시", "기한", "종료", "기간", "신청기간", "신청 기간", "접수기간", "제출기한", "신청마감", "서류 제출 마감", "1차 마감", "2. 신청기간", "- 접수기간", "• 마감"];
  for (const label of known) {
    const bare = `${label} 2026년 12월 9일 (수) 17:00`;
    const { lines, labeled } = labelBareDateLines([bare]);
    assert.equal(lines[0], `${label}: 2026년 12월 9일 (수) 17:00`, label);
    assert.deepEqual(labeled, [label]);
    const typed = extractReviewableDeadline(`${label}: 2026년 12월 9일 (수) 17:00`, POSTED);
    assert.equal(typed?.deadline, "2026-12-09T17:00:00+09:00", `기존 검사가 '${label}:'을 읽지 않음`);
    assert.deepEqual(extractReviewableDeadline(lines[0], POSTED), typed, label);
  }
  // 목록에 없는 단어는 넣지 않음
  for (const word of ["모집기간", "행사기간", "신청일", "일시", "신청방법", "접수처", "운영기간", "발표"]) {
    const line = `${word} 2026년 12월 9일 (수) 17:00`;
    assert.deepEqual(labelBareDateLines([line]), { lines: [line], labeled: [] }, word);
  }
});

test("콜론 보완 안 함: 텍스트 입력의 같은 줄은 지금처럼 날짜로 읽지 않음(경로 불변)", () => {
  // 사람이 복사한 본문(텍스트 경로)에 같은 줄이 있어도 보완하지 않으므로 예전과 같은 이유로 버림
  const pasted = linesByPosition(parseOcrResponse(fixture())).join("\n");
  assert.ok(pasted.includes(SCHEDULE_LINE));
  assert.equal(extractReviewableDeadline(pasted, POSTED), null);
  const verified = check(pasted, fakeAi(pasted));
  assert.equal(verified.ok, false);
  assert.equal(verified.reason, "마감 날짜 또는 시각을 확정할 수 없음");

  // 텍스트 경로 파일은 OCR 보완 함수를 쓰지 않음
  for (const file of ["../extract-notice-hcx007.mjs", "./noticeHcx007.mjs", "./noticeHcx007Draft.mjs", "./noticeHcx007Date.mjs", "./noticeDate.mjs", "./noticeEvidence.mjs", "./noticeExtract.mjs", "./noticeDept.mjs"]) {
    const code = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
    assert.doesNotMatch(code, /labelBareDateLines|noticeOcr/, file);
  }
  const draftCli = readFileSync(NOTICE_DRAFT, "utf8");
  assert.doesNotMatch(draftCli, /labelBareDateLines/);
});

test("콜론 보완 안 함: 문장 중간의 항목 단어 · 날짜 없는 항목 이름", () => {
  const untouched = [
    "이번 신청기간 2026년 12월 1일 ~ 2027년 1월 5일 17시", // 문장 중간
    "서류 마감 2026년 12월 9일 17:00", // "서류 마감"은 목록에 없음("서류 제출 마감"만)
    "올해 마감 12/9(수) 17:00",
    "신청기간", // 날짜 없는 항목 이름(break 방식에서 이름만 따로 나온 줄)
    "신청기간 추후 공지",
    "마감 선착순",
    "기간 1.5배 연장",
    "신청기간: 2026년 12월 1일 17:00", // 이미 콜론 있음
  ];
  assert.deepEqual(labelBareDateLines(untouched), { lines: untouched, labeled: [] });

  // break 방식: 항목 이름과 값이 다른 줄이라 보완하지 않고 지금처럼 버림
  const broken = ocrToText(fixture(), "break");
  assert.ok(broken.lines.includes("신청기간"));
  assert.ok(!broken.notes.some((note) => note.includes("콜론")));
  const verified = check(broken.text, fakeAi(broken.text));
  assert.equal(verified.reason, "마감 날짜 또는 시각을 확정할 수 없음");

  // 문장 중간 줄로만 된 OCR도 지금처럼 버림
  const middle = ocrToText(ocrOfLines(["가나다 예시재단 장학생 모집", "이번 신청기간 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시"]), "break");
  const rejected = check(middle.text, fakeAi(middle.text));
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, "마감 날짜 또는 시각을 확정할 수 없음");
});

test("콜론 보완 뒤에도 콜론 없는 마감 줄 2개는 지금처럼 복수 마감으로 버림", () => {
  const lines = ["가나다 예시재단 장학생 모집", "신청마감 2026년 12월 5일 (토) 17:00", "제출마감 2026년 12월 9일 (수) 17:00"];
  const result = ocrToText(ocrOfLines(lines), "break");
  assert.deepEqual(result.lines.slice(1), ["신청마감: 2026년 12월 5일 (토) 17:00", "제출마감: 2026년 12월 9일 (수) 17:00"]);
  const ai = { ...fakeAi(result.text), deadline: { value: "2026-12-09T17:00:00+09:00", evidence: "2026년 12월 9일 (수) 17:00" } };
  const verified = check(result.text, ai);
  assert.equal(verified.ok, false);
  assert.equal(verified.reason, "복수 마감 문장: 원문 확인 필요");
  // 사람이 콜론을 직접 쓴 본문과 같은 결과
  const typed = check(result.lines.join("\n"), ai);
  assert.equal(typed.reason, verified.reason);
});

// ── (b) 여러 칸 처리(12/1 3차): 가로 간격 · 글자 크기 ──────────────
// 기준: 가로 간격이 그 줄 글자 높이의 COLUMN_GAP(2)배 이상이면 나눔, 높이가 MAX_HEIGHT_RATIO(1.6)배 이상 다르면 묶지 않음

// 가짜 글자 상자: x 시작 · 너비 · y 위 · 높이
const boxField = (inferText, x, width, y, height) => ({
  inferText,
  inferConfidence: 0.99,
  lineBreak: false,
  boundingPoly: { vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }] },
});
const positionLines = (items) => linesByPosition(parseOcrResponse(fakeFields(items)));

test("여러 칸: 같은 높이라도 멀리 떨어진 두 칸은 다른 줄, 가까우면 한 줄", () => {
  assert.equal(COLUMN_GAP, 2);
  // 글자 높이 20 · 간격 200(10배) → 두 줄(왼쪽 칸 먼저)
  assert.deepEqual(positionLines([boxField("오른쪽칸", 400, 80, 0, 20), boxField("왼쪽칸", 0, 200, 0, 20)]), ["왼쪽칸", "오른쪽칸"]);
  // 간격 40(정확히 2배)부터 나눔
  assert.deepEqual(positionLines([boxField("가", 0, 100, 0, 20), boxField("나", 140, 40, 0, 20)]), ["가", "나"]);
  // 간격 39(2배 미만) · 10(띄어쓰기)은 한 줄
  assert.deepEqual(positionLines([boxField("가", 0, 100, 0, 20), boxField("나", 139, 40, 0, 20)]), ["가 나"]);
  assert.deepEqual(positionLines([boxField("신청", 0, 40, 0, 20), boxField("안내", 50, 40, 0, 20)]), ["신청 안내"]);
  // 한 줄 안에 세 칸이면 세 줄
  assert.deepEqual(
    positionLines([boxField("A칸", 0, 60, 0, 20), boxField("B칸", 300, 60, 0, 20), boxField("C칸", 600, 60, 0, 20)]),
    ["A칸", "B칸", "C칸"],
  );
});

test("여러 칸: 글자 크기가 크게 다른 조각은 y가 겹치고 가까워도 다른 줄", () => {
  assert.equal(MAX_HEIGHT_RATIO, 1.6);
  // 큰 제목(높이 60) 옆 작은 안내문(높이 20, y 범위가 제목 안에 들어감, 간격 10) → 두 줄
  assert.deepEqual(positionLines([boxField("큰 제목", 0, 300, 0, 60), boxField("작은 안내", 310, 60, 20, 20)]), ["큰 제목", "작은 안내"]);
  // 1.6배(높이 32 ↔ 20)부터 묶지 않음
  assert.deepEqual(positionLines([boxField("가", 0, 40, 0, 32), boxField("나", 50, 40, 6, 20)]), ["가", "나"]);
  // 1.3배(높이 26 ↔ 20)는 한 줄(받침 · 괄호 · 영문 등 높이 차이)
  assert.deepEqual(positionLines([boxField("가", 0, 40, 0, 26), boxField("(나)", 50, 40, 3, 20)]), ["가 (나)"]);
});

test("여러 칸 규칙 뒤에도 '항목 이름 + 날짜' 한 줄 붙이기와 콜론 보완은 그대로", () => {
  const lines = linesByPosition(parseOcrResponse(fixture()));
  assert.ok(lines.includes(SCHEDULE_LINE));
  assert.ok(lines.includes("신청방법 예시재단 홈페이지에서 신청"));
  // 항목 이름 상자와 값 사이가 글자 높이 정도(1배) 떨어져 있어도 한 줄
  assert.deepEqual(
    positionLines([boxField("신청기간", 0, 90, 0, 30), boxField("2026년 12월 1일 ~ 2027년 1월 5일 17시", 120, 400, 2, 26)]),
    ["신청기간 2026년 12월 1일 ~ 2027년 1월 5일 17시"],
  );
  const result = ocrToText(fixture(), "position");
  assert.ok(result.lines.includes("신청기간: 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시"));
});

// ── 기호 조각(12/1 4차): 문장부호 · 기호만 된 조각은 높이 비교 없이 가장 가까운 줄에 ──────────────

test("기호 조각 판정: 문장부호 · 기호로만 된 조각만(한글 · 숫자 · 영문이 섞이면 아님)", () => {
  for (const text of ["~", "∼", "～", "-", "–", "—", ":", "·", ".", ",", "(", ")", "[", "]", "/", "※", "~~", "()"]) {
    assert.equal(isSymbolOnly(text), true, text);
  }
  for (const text of ["(화)", "17시", "1.", "A", "가", "~5일", "", "  "]) {
    assert.equal(isSymbolOnly(text), false, text);
  }
});

test("기호 조각: 날짜 사이의 작은 '~'는 높이가 달라도 같은 줄에 붙음", () => {
  // 실제 OCR처럼 "~" 상자 높이 9 · 날짜 조각 높이 30(3.3배 차이)
  assert.deepEqual(
    positionLines([boxField("2026년 12월 1일", 0, 200, 0, 30), boxField("~", 205, 10, 11, 9), boxField("2027년 1월 5일 17시", 220, 200, 0, 30)]),
    ["2026년 12월 1일 ~ 2027년 1월 5일 17시"],
  );
  // 가짜 포스터 픽스처의 "~"도 낮은 상자(높이 9)인데 날짜 줄이 한 줄로 남고 콜론 보완 · 날짜 해석까지 됨
  const tilde = parseOcrResponse(fixture()).find((f) => f.text === "~");
  assert.equal(tilde.box.maxY - tilde.box.minY, 9);
  const result = ocrToText(fixture(), "position");
  assert.ok(result.lines.includes("신청기간: 2026년 12월 1일 (화) ~ 2027년 1월 5일 (화) 17시"));
  assert.equal(extractReviewableDeadline(result.text, POSTED).deadline, "2027-01-05T17:00:00+09:00");
});

test("기호 조각: 높이 비교는 빼도 큰 제목과 작은 한글 안내문은 여전히 다른 줄", () => {
  assert.deepEqual(
    positionLines([boxField("큰 제목", 0, 300, 0, 60), boxField("작은 안내", 310, 60, 20, 20), boxField("·", 302, 6, 28, 4)]),
    ["큰 제목 ·", "작은 안내"],
  );
  // "(화)"처럼 글자가 섞인 괄호 조각은 기호 조각이 아니라 높이 규칙을 그대로 받음
  assert.deepEqual(positionLines([boxField("큰 제목", 0, 300, 0, 60), boxField("(화)", 310, 40, 20, 20)]), ["큰 제목", "(화)"]);
});

test("기호 조각: 가운데 y가 가장 가까운 줄에 붙고, 가로 간격 규칙은 그대로 받음", () => {
  // 윗줄 가운데 15 ·아랫줄 가운데 115, "·" 가운데 82 → 아랫줄
  assert.deepEqual(
    positionLines([boxField("윗줄", 0, 100, 0, 30), boxField("앞", 0, 100, 100, 30), boxField("·", 105, 7, 80, 4), boxField("뒤", 120, 100, 100, 30)]),
    ["윗줄", "앞 · 뒤"],
  );
  // 멀리 떨어진 "~"(간격 200 ≥ 글자 높이 30의 2배)는 다른 칸으로 나뉨
  assert.deepEqual(positionLines([boxField("가나다", 0, 90, 0, 30), boxField("~", 290, 10, 11, 9)]), ["가나다", "~"]);
  // 기호만 있는 이미지도 줄을 만듦
  assert.deepEqual(positionLines([boxField("~", 0, 10, 0, 9)]), ["~"]);
});

test("기호 조각: 작은 기호 상자가 줄 평균 높이를 낮춰 가로 간격 기준을 바꾸지 않음", () => {
  // 글자 높이 30 → 간격 기준 60. "." 두 개(높이 3)를 평균에 넣으면 기준이 33으로 내려가 간격 45에서 잘못 나뉨
  assert.deepEqual(
    positionLines([boxField("가", 0, 30, 0, 30), boxField(".", 32, 3, 26, 3), boxField(".", 37, 3, 26, 3), boxField("나", 85, 30, 0, 30)]),
    ["가 . . 나"],
  );
});

// ── OCR 여러 줄 제목(12/1 5차): 연속된 1~3줄을 공백 하나로 이은 제목만 ──────────────

const TITLE_LINES = ["2027년 1학기", "가나다 예시재단", "장학생 모집", "지금 신청하세요", "QR로 신청", SCHEDULE_LINE];
const titleOcr = () => ocrToText(ocrOfLines(TITLE_LINES), "break");
// 가짜 AI 추출값(실제 AI 출력 아님): 제목만 바꿔 가며 시험
const aiTitled = (title) => ({
  title: { value: title, evidence: title },
  dept: { value: "", evidence: "" },
  category: { value: "scholarship", evidence: "가나다 예시재단" },
  startsAt: { value: null, evidence: null },
  deadline: { value: "2027-01-05T17:00:00+09:00", evidence: "2027년 1월 5일 (화) 17시" },
});
const checkTitle = (text, title, ocrTitle) =>
  validateHcx007Draft(redactNoticeContacts(text).text, aiTitled(title), URL_OK, { publishedAt: POSTED, knownDepts: [], ocrTitle });

test("OCR 제목: 연속 2 · 3줄을 순서대로 이은 제목은 통과하고, 근거는 그 원문 줄들 그대로", () => {
  assert.equal(OCR_TITLE_MAX_LINES, 3);
  const { text } = titleOcr();
  const two = checkTitle(text, "가나다 예시재단 장학생 모집", true);
  assert.equal(two.ok, true, two.reason);
  assert.equal(two.draft.title.ko, "가나다 예시재단 장학생 모집");
  assert.equal(two.evidence.title, "가나다 예시재단\n장학생 모집");
  assert.equal(two.draft.deadline, "2027-01-05T17:00:00+09:00");

  const three = checkTitle(text, "2027년 1학기 가나다 예시재단 장학생 모집", true);
  assert.equal(three.ok, true, three.reason);
  assert.equal(three.evidence.title, "2027년 1학기\n가나다 예시재단\n장학생 모집");

  // 공백 정규화(연속 공백 · 앞뒤 공백)만 허용
  const spaced = checkTitle(text, "  가나다  예시재단 장학생   모집 ", true);
  assert.equal(spaced.ok, true, spaced.reason);
  assert.equal(spaced.draft.title.ko, "가나다 예시재단 장학생 모집");

  // 한 줄 제목은 예전처럼 통과
  assert.equal(checkTitle(text, "지금 신청하세요", true).ok, true);
});

test("OCR 제목: 순서 바뀜 · 사이 줄 건너뜀 · 4줄 이상 · 한 글자 다름 · 일부만 · 덧붙임은 버림", () => {
  const { text } = titleOcr();
  const rejected = {
    "순서 바뀜": "장학생 모집 가나다 예시재단",
    "사이 줄 건너뜀": "가나다 예시재단 지금 신청하세요",
    "4줄": "2027년 1학기 가나다 예시재단 장학생 모집 지금 신청하세요",
    "5줄": "2027년 1학기 가나다 예시재단 장학생 모집 지금 신청하세요 QR로 신청",
    "한 글자 다름": "가나다 예시재단 장학금 모집",
    "줄 일부만": "예시재단 장학생",
    "말 덧붙임": "가나다 예시재단 장학생 모집 안내",
  };
  for (const [name, title] of Object.entries(rejected)) {
    const result = checkTitle(text, title, true);
    assert.equal(result.ok, false, name);
    assert.equal(result.reason, "title: 원문 근거 확인 실패", name);
  }
  // 빈 줄을 사이에 둔 두 줄도 연속이 아님
  assert.equal(findOcrTitleEvidence("가나다 예시재단\n\n장학생 모집", "가나다 예시재단 장학생 모집"), null);
  assert.deepEqual(findOcrTitleEvidence("가나다 예시재단\n장학생 모집", "가나다 예시재단 장학생 모집"), { value: "가나다 예시재단 장학생 모집", evidence: "가나다 예시재단\n장학생 모집" });
});

test("OCR 제목: 텍스트 입력 경로는 같은 여러 줄 제목을 지금처럼 버림", () => {
  const { text } = titleOcr();
  for (const ocrTitle of [undefined, false]) {
    const result = checkTitle(text, "가나다 예시재단 장학생 모집", ocrTitle);
    assert.equal(result.ok, false);
    assert.equal(result.reason, "title: 원문 근거 확인 실패");
  }
});

test("OCR 제목: --ocr는 이미지 경로에서만 추출 도우미 → 검증까지 전달되고, 없으면 예전 인자 그대로", async () => {
  // 추출 도우미 CLI 인자
  const read = async () => "가짜 본문";
  let seen = null;
  const extract = async (...args) => {
    seen = args;
    throw new Error("시험 멈춤");
  };
  await assert.rejects(runNoticeHcx007(["n.txt", URL_OK, "--published-at", POSTED, "--ocr"], { extract, read }), /시험 멈춤/);
  assert.deepEqual(seen[2], { publishedAt: POSTED, ocr: true });
  await assert.rejects(runNoticeHcx007(["n.txt", URL_OK, "--published-at", POSTED], { extract, read }), /시험 멈춤/);
  assert.deepEqual(seen[2], { publishedAt: POSTED });
  await assert.rejects(runNoticeHcx007(["n.txt", URL_OK, "--ocr", "--published-at", POSTED], { extract, read }), /사용법/);

  // notice-draft는 --image일 때만 --ocr를 붙임
  assert.match(readFileSync(NOTICE_DRAFT, "utf8"), /\.\.\.\(imageFile \? \["--ocr"\] : \[\]\)/);

  // extractHcx007Draft: ocr 옵션이 검증까지 가는지(가짜 키 · 가짜 AI 응답, 네트워크 없음)
  const saved = process.env.CLOVA_API_KEY;
  process.env.CLOVA_API_KEY = "fake-hcx-key-for-test";
  const content = JSON.stringify({
    title: { value: "가나다 예시재단 장학생 모집", evidence: "가나다 예시재단 장학생 모집" },
    dept: { value: "", evidence: "" },
    category: { value: "scholarship", evidence: "가나다 예시재단" },
    startsAt: { value: "", evidence: "" },
    deadline: { value: "2027-01-05T17:00:00+09:00", evidence: "2027년 1월 5일 (화) 17시" },
  });
  const fetchImpl = async () => okResponse({ status: { code: "20000" }, result: { message: { content }, finishReason: "stop", usage: null } });
  try {
    const { text } = titleOcr();
    const withOcr = await extractHcx007Draft(text, URL_OK, { publishedAt: POSTED, knownDepts: [], fetchImpl, ocr: true });
    assert.equal(withOcr.ok, true, withOcr.reason);
    assert.equal(withOcr.draft.title.ko, "가나다 예시재단 장학생 모집");
    const without = await extractHcx007Draft(text, URL_OK, { publishedAt: POSTED, knownDepts: [], fetchImpl });
    assert.equal(without.reason, "title: 원문 근거 확인 실패");
  } finally {
    if (saved === undefined) delete process.env.CLOVA_API_KEY;
    else process.env.CLOVA_API_KEY = saved;
  }
});
