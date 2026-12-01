/*
 * 이미지 공지(포스터 · 배너) OCR: 로컬 이미지 → CLOVA OCR General → 줄 텍스트 파일 (12/1, 사용법 docs/NOTICE_FLOW.md "이미지 공지(OCR)")
 *
 *   npm.cmd run notice:ocr -- <이미지 파일> [--lines break|position] [--out FILE]
 *
 * 옵션
 *   --lines break|position  줄 묶기 (a) lineBreak 순서 · (b) 글자 위치. 기본은 scripts/lib/noticeOcr.mjs의 DEFAULT_LINE_MODE
 *   --out FILE              줄 텍스트를 저장할 파일(기본 .local/ocr/<이미지 이름>-<방식>.txt)
 *   --response FILE         OCR을 부르지 않고 저장해 둔 OCR 응답 JSON을 씀(시험용)
 *
 * - .env의 CLOVA_OCR_URL · CLOVA_OCR_SECRET은 node가 읽기만 합니다(이 파일은 값을 출력하지 않음).
 * - OCR은 현금 과금이라 같은 이미지(sha256)는 .local/ocr-cache/ 캐시를 씁니다. 실제로 불렀는지 화면에 적습니다.
 * - 줄 텍스트에는 기관 전화번호 등이 있을 수 있어 화면에 내용을 찍지 않고 .local 파일에만 저장합니다.
 * - scripts/notice-draft.mjs --image가 이 파일을 실행합니다. 마지막 "=== OCR 요약 ===" 구획(본문 글자 없음)을 그쪽이 읽습니다.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_LINE_MODE,
  LINE_MODES,
  OcrError,
  loadOcrResponse,
  maskSecrets,
  ocrToText,
  readOcrImage,
} from "./lib/noticeOcr.mjs";

const USAGE = "사용법: npm.cmd run notice:ocr -- <이미지 파일> [--lines break|position] [--out FILE] [--response FILE]";

export async function runNoticeOcr(argv, deps = {}) {
  const valueOf = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
  const takesValue = ["--lines", "--out", "--response"];
  const positional = argv.filter((a, i) => !a.startsWith("--") && !takesValue.includes(argv[i - 1]));
  if (positional.length !== 1 || takesValue.some((name) => argv.includes(name) && !valueOf(name))) throw new OcrError(USAGE);

  const [imageFile] = positional;
  const mode = valueOf("--lines") ?? DEFAULT_LINE_MODE;
  if (!LINE_MODES.includes(mode)) throw new OcrError(`--lines는 ${LINE_MODES.join(" · ")} 중 하나입니다.`);
  const outFile = valueOf("--out") ?? join(".local", "ocr", `${basename(imageFile, extname(imageFile))}-${mode}.txt`);

  const image = await readOcrImage(imageFile);
  const loaded = await loadOcrResponse(image, { responseFile: valueOf("--response"), ...deps });
  const result = ocrToText(loaded.response, mode);

  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, `${result.text}\n`);

  const callLine = loaded.called
    ? `CLOVA OCR 호출 1회(현금 과금) · 캐시 저장: ${loaded.cacheFile}`
    : loaded.cached
      ? `캐시 사용(OCR 호출 없음): ${loaded.cacheFile}`
      : "저장해 둔 OCR 응답 사용(OCR 호출 없음)";

  return [
    callLine,
    `줄 묶기: ${mode} · 글자 ${result.fieldCount}개 → ${result.lines.length}줄 → ${outFile}`,
    ...result.notes.map((note) => `- ${note}`),
    "",
    "=== OCR 요약 ===",
    JSON.stringify(
      {
        mode,
        called: loaded.called,
        cached: loaded.cached,
        textFile: outFile,
        lineCount: result.lines.length,
        fieldCount: result.fieldCount,
        lowConfidence: result.lowConfidence,
        notes: result.notes,
      },
      null,
      2,
    ),
  ].join("\n");
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  runNoticeOcr(process.argv.slice(2))
    .then((output) => console.log(output))
    .catch((error) => {
      // OcrError는 사람이 읽는 안내. 그 밖의 오류도 키 값이 섞이지 않게 가려서 보여 줍니다.
      const message = error instanceof OcrError ? error.message : `이미지 OCR 실패: ${error?.message ?? error}`;
      console.error(maskSecrets(message));
      process.exitCode = 1;
    });
}
