# 반복 평가 도구 (`scripts/eval-repeat.mjs`)

eval 한 번의 결과는 답변 모델 · 검색어 정리의 흔들림 때문에 1~2문항씩 오르내린다. 실서비스와 Preview를 **번갈아 여러 회차** 돌려 다수결로 비교하고, 흔들리는 문항과 나빠진 문항을 따로 뽑기 위한 도구다.

- 채점은 `scripts/eval.mjs`를 그대로 자식 프로세스로 돌려서 쓴다. 채점 논리는 바꾸지 않았다.
- `scripts/eval.mjs`에 바꾼 것은 `--out <경로>` 옵션 하나다(결과 파일을 `data/eval/` 대신 지정한 곳에 저장). 옵션을 주지 않으면 예전과 같다.
- 집계 함수는 `scripts/lib/evalRepeat.mjs`, 테스트는 `scripts/lib/evalRepeat.test.mjs`(`npm test`).

## 반드시 지킬 것

- **eval은 한 번에 한 명만 돌린다.** 이 도구가 도는 동안 다른 사람 · 다른 창에서 `npm run eval`, 변형 평가, 보강 생성 · ingest처럼 CLOVA Studio를 부르는 작업을 하지 않는다. 같은 계정의 호출이 겹치면 429 · 응답 지연이 생겨 두 대상 비교가 틀어진다. 도구 자신도 회차를 하나씩 순서대로 돌린다.
- 숨긴 문항(`--hidden-file`)은 받지 않는다. 숨긴 문항 평가는 단계 PR의 최종 판단 때 사람이 `scripts/eval.mjs`로 따로 한다.
- 결과는 `.local/eval-repeat/<시각>/`에 저장되고 커밋하지 않는다. `summary.md`에는 공개 문항만 들어 있어 PR 본문 · 댓글에 붙여도 된다.
- eval 토큰(`ASK_EVAL_TOKEN`)은 환경 변수에서만 읽는다. `node --env-file=<.env 경로>`로 실행한다.

## 사용법

```powershell
node --env-file=C:\dev\hufs-quest\.env scripts/eval-repeat.mjs `
  --target live=https://hufs-quest.vercel.app `
  --target preview=https://<Preview 주소> `
  --rounds 3 --suite all `
  --variant-rounds 1 --variants-script <저장소>/scripts/eval-variants.mjs --variants-from data/eval/<기준 결과>.json `
  --stop-at 09:00
```

| 옵션 | 기본 | 뜻 |
| --- | --- | --- |
| `--target 이름=주소` | (2개 필수) | 비교할 두 대상. 첫 번째가 기준(A), 두 번째가 비교 대상(B) |
| `--rounds N` | 3 | suite 회차 수(대상마다) |
| `--suite` | all | `scripts/eval.mjs --suite` 값 |
| `--variant-rounds N` | 1 | 변형 문항 회차 수(대상마다). 0이면 안 돌림 |
| `--variants-script` · `--variants-from` | 없음 | 변형 평가 스크립트(`eval-variants.mjs run`)와 그 기준 결과 파일. 없으면 변형 평가를 건너뜀 |
| `--expect-rpc 이름=rpc` | 실서비스 주소는 `match_chunks`, 그 밖은 `match_chunks_next` | 대상이 봐야 하는 검색 RPC |
| `--only suite\|variants` | 둘 다 | 한쪽만 돌림 |
| `--stop-at HH:MM` | 없음 | 이 시각(한국 시각)이 지나면 진행 중인 회차까지만 끝내고 멈춤 |
| `--out-dir` | `.local/eval-repeat/<시각>` | 결과 폴더 |
| `--dry-run` | | 순서만 출력 |

Preview 주소는 `EVAL_TRUSTED_PREVIEW_ORIGIN`으로 자동 지정해 `scripts/eval.mjs`에 넘긴다(그 회차의 대상 주소만).

## 동작

1. **순서:** 시간대 효과를 줄이려고 `A1 B1 | B2 A2 | A3 B3 …`처럼 번갈아 돈다. 변형 평가도 같은 방식으로 suite 뒤에 돈다.
2. **대상 확인:** 시작 전과 **회차마다** 공개 문항 1개를 eval 요청으로 보내 `debug.rpc`가 예상과 같은지 본다. 다르거나 debug가 없으면(eval 토큰 문제) 즉시 멈춘다. 회차 안 문항의 rpc가 하나라도 다르면 그 회차 뒤에 멈춘다.
3. **다시 돌리기:** 한 회차에서 요청 오류 · 시간 초과 · 대체(AI 실패로 원문 표시, `mode: "evidence"` 또는 `generationStatus: "failed"`)가 **3건을 넘으면** 그 회차를 한 번 다시 돌리고 `rerun: true`로 표시한다. 집계에는 다시 돌린 결과만 쓴다(처음 결과도 `raw/`에 남김). 범위 밖 문항의 `no_documents`는 정상 동작이라 대체로 세지 않는다.
4. **기록(회차마다, `rounds.json`):** 문항별 정답 여부 · 응답 시간 · HTTP 상태 · mode · rpc · seed · fallbackReason · retrievalMethods · rewriteSuccess, 회차 시작 · 끝 시각, 다시 돌렸는지. `seed`는 서버 debug에 해당 필드가 있을 때만 채워지고, 지금(12/01) `api/ask.js` debug에는 없어 `null`로 남는다.

## 판정 규칙(집계)

| 항목 | 규칙 |
| --- | --- |
| 정답 | `eval.mjs` 결과가 "정확". 범위 밖 문항은 "거절"이 정답. 변형 문항은 `eval-variants.mjs`의 `pass` |
| 다수결 | 과반 정답(3회 중 2회 이상). 회차가 짝수면 절반 초과 |
| 분류 | 학사(base 중 범위 안) · 까다로운(tricky) · 범위 밖 · core(core-1126) |
| 흔들리는 문항 | 한 대상 안에서 회차마다 결과가 바뀐 문항 |
| 나빠진 문항 | A에서 전 회차 정답(3/3)인데 B에서 2회 이상 오답 |
| 좋아진 문항 | 위와 반대 방향(B 3/3, A 2회 이상 오답) |
| 응답 시간 | HTTP 200 응답의 평균 · 중앙값 |

## 결과 파일

```
.local/eval-repeat/<시각>/
  raw/<이름>-r<회차>[-rerun].json   eval.mjs 원래 결과(+ .log)
  raw/<이름>-v<회차>[-rerun].json   변형 평가 원래 결과(+ .log)
  rounds.json                       회차별 압축 기록
  summary.md / summary.json         요약(회차가 끝날 때마다 갱신)
```

## 시간

suite all(84문항, 문항 사이 6.5초)은 회차당 약 13분이다. 3회 × 2대상이면 약 80분, 변형 227문항 1회 × 2대상이면 약 90분 걸린다.
