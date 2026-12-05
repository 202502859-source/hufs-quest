# 12/5 바로 찾기(SEARCH_ROUTES) 되돌리기 절차

> 대상 작업: 브랜치 `fix/search-routes-1205` — 학과 개설 전공수업 · 건물 사무실 위치를 묻는 질문만 표에서 직접 찾아 HCX-005에 넘기는 "바로 찾기" 2종.
> 기준점: **12/5 22:00** 상태. 이 문서의 모든 단계는 이 상태로 돌아가는 방법입니다.
> 작성: 2026-12-05 임현규(Claude 작성), 실행 담당: 이종헌(PM)

## 0. 기준점 기록

| 항목 | 값 | 확인 방법 |
| --- | --- | --- |
| 코드 | `main` f35fd23 (#222 Merge) · 태그 `snapshot-1205-2200` (GitHub에 push 완료) | `git rev-parse snapshot-1205-2200^{commit}` → f35fd23 |
| Production 배포 | https://hufs-quest.vercel.app · Vercel 배포 `BhZGZiVrSL7e6J8QnkE4rRrzmgqm` (f35fd23, success) | Vercel → hufs-quest → Deployments에서 이 ID |
| 검색 DB 실서비스 | `chunks` 526행 | 아래 ③ dry-run |
| 검색 DB 시험 | `chunks_next` 526행 | 아래 ③ dry-run |
| DB 백업 | `.local/backup/chunks-1205-2200/` (chunks.json 11.6MB · chunks_next.json 11.7MB · manifest.json, 임베딩 포함, 행마다 text · 칸 · 임베딩 해시) | 임현규 PC 작업 폴더 `hufs-quest-routes1205`. 공개 저장소에 올리지 않음 |
| 답변 기준선 | `.local/baseline-1205-2200/answers.json · answers.md` (확인 질문 6개, 12/5 23:37 실서비스) | 아래 "확인 질문 6개" |

> 참고(투명성): 12/5 22:5x 시험 DB `chunks_next`에 강좌 조각 20행(`courses2026-1-001`~`020`)이 실수로 들어갔고(`ingest --target next --keep` 첫 묶음), 23:3x 종헌 허락 뒤 그 20행만 지워 526행으로 되돌린 뒤 백업했습니다. 기존 526행은 `--keep`이라 바뀌지 않았고, 백업 직후 dry-run 차이 0입니다.

## 확인 질문 6개 (모든 단계 뒤에 기준선과 비교)

`ellt 1학년 전공과목 알려줘` · `경영학과 2학년 전공필수 뭐야` · `정보지원팀 어디야` · `원스톱서비스센터 몇 호야` · `학생상담센터 위치` · `졸업 학점 몇 학점이야`

```powershell
# 작업 폴더에서 (실서비스)
node scripts/check-questions-1205.mjs --out .local/check-<단계이름> --compare .local/baseline-1205-2200
```

`compare.md` 표에서 mode · 출처 · 답이 기준선과 같으면 되돌리기 성공입니다. AI 답은 문장이 조금씩 달라질 수 있으니 **mode와 출처가 같고, 답의 사실(호실 · 학점 숫자)이 같으면** 같은 것으로 봅니다.

12/5 22:00 기준선 요약: 1 · 2번은 mode `guide`(학과 홈페이지 안내), 3 · 4 · 5 · 6번은 mode `ai`(정보지원팀 본관 443호 · 원스톱서비스센터 국제학사 1층 · 학생상담센터 국제학사 345호 · 졸업학점 134/126학점).

## ① 스위치 끄기 — 가장 먼저, 코드는 그대로 (약 2분)

**누가:** 이종헌 · **어디서:** Vercel 대시보드

1. Vercel → `hufs-quest` 프로젝트 → Settings → Environment Variables
2. **Production** 환경의 `SEARCH_ROUTES` 줄 → ⋯ → Delete (Preview 쪽은 그대로 둬도 됨)
3. Deployments → 가장 위 Production 배포 → ⋯ → **Redeploy** (Build Cache 사용 그대로)
4. 배포가 Ready가 되면(약 2분) 확인 질문 6개 비교

`SEARCH_ROUTES`가 없거나 비어 있으면 바로 찾기 2종이 모두 꺼지고 22:00과 같은 경로로 답합니다(테스트로 보장). 대부분은 여기서 끝납니다.

## ② 코드 되돌리기 — ①로 안 돌아올 때

**누가:** 이종헌(Merge) · 임현규 또는 Claude(revert PR) · **어디서:** 터미널 · GitHub

```powershell
cd "C:\Users\임현규\Documents\GitHub\hufs-quest-routes1205"
git fetch origin
git checkout -b revert/search-routes-1205 origin/main
git revert -m 1 <이 PR의 Merge 커밋 해시>
git push -u origin revert/search-routes-1205
gh pr create --base main --title "revert: 바로 찾기(SEARCH_ROUTES) 되돌리기" --body "docs/ROLLBACK-1205.md ②"
```

→ 종헌이 Merge → Production 자동 배포(약 2분) → 확인 질문 6개 비교.

**급할 때:** Vercel → Deployments → 배포 `BhZGZiVrSL7e6J8QnkE4rRrzmgqm`(f35fd23) → ⋯ → **Instant Rollback**. (이 경우 main 코드는 그대로이므로, 나중에 위 revert PR도 Merge해서 main과 배포를 맞춥니다.)

## ③ DB 되돌리기 — DB를 바꾼 경우만

이번 작업은 DB를 바꾸지 않습니다(collect · ingest 금지). 혹시 누가 바꿨을 때만 씁니다.

**누가:** 이종헌(실서비스) · 임현규(확인) · **어디서:** 임현규 PC 작업 폴더 터미널(백업 파일이 있는 곳)

```powershell
cd "C:\Users\임현규\Documents\GitHub\hufs-quest-routes1205"
# 1) 차이만 보기(읽기만) — 두 표 모두
node --env-file=.env scripts/restore-chunks.mjs
# 2) 시험 DB만 백업대로
node --env-file=.env scripts/restore-chunks.mjs --target next
# 3) 실서비스(종헌 확인 뒤) — 저장된 임베딩 그대로 다시 쓰고, 백업에 없는 id 삭제, 답변 캐시 버전 갱신, 행 수 확인
node --env-file=.env scripts/restore-chunks.mjs --target live --confirm-live
```

복원 뒤 스크립트가 다시 읽어 "차이 0 (백업과 같음)"을 출력해야 합니다. 그다음 확인 질문 6개 비교.

## 이번 작업에서 하지 않는 것

`npm run collect` · `npm run ingest`(실서비스 · 시험 모두) · `fill-hybrid-next` · Production 환경 변수 변경(Merge 후 종헌이 직접) · `buildingInfo.js` 수정 · Merge(종헌).
