# 11/30 답변 품질 수동 QA

## 1. 검증 환경

- 평가일: 2026-11-30 (KST)
- 평가 대상: https://hufs-quest.vercel.app
- 로컬 비교 기준 커밋: a8ed00c
- Production 배포 커밋은 별도 확인하지 못함.
- 한국어 10문항, 영어 3문항.
- 문항당 1회 요청한 수동 품질 검증.
- 원문 대조: 로컬 chunks.json 514개 조각.
- 원격 DB 전체 데이터 동일성 미확인.
- #124 Preview의 회귀 검증 결과가 아님.
- 실제 서비스 코드 및 DB 변경 없음.

## 2. 응답 수집 결과

- 완료 요청: 13/13
- 평균 응답: 3375ms
- 최대 응답: 6048ms
- AI 10건, evidence 2건, none 1건.
- 수동 QA: 양호 4건, 조건부 양호 1건, 개선 필요 1건, 오류 7건.
- 수동 QA 판정은 기존 84문항 자동 eval 정답률과 별개임.

## 3. 문항별 판정

| ID | 질문 | 모드 | 응답(ms) | 판정 | 문제 및 확인 내용 | 근거 ID |
| --- | --- | --- | ---: | --- | --- | --- |
| KO01 | 이중전공 신청 기간은? | ai | 3052 | 양호 | 일반 및 후기 이중전공 신청 시기 일치 | 11384-01, 11384-10 |
| KO02 | 후기 이중전공은 언제 신청해? | ai | 1676 | 양호 | 후기 이중전공 매년 4월 신청 안내 | 11384-10 |
| KO03 | 휴학 신청은 어떻게 해? | ai | 3329 | 오류 | 일반휴학 신청 절차 누락, 군휴학 중심 답변 | 11387-01, 11387-03, 11387-04 |
| KO04 | 복학은 언제까지 신청해야 해? | ai | 3428 | 오류 | 군복학 1/4선 기준을 일반복학 기한으로 확대 | 11387-09, 11387-11 |
| KO05 | 교내 장학금은 어떻게 신청해? | ai | 4163 | 오류 | 교내장학 질문에 교외장학 선발 절차 안내 | 11393-01, 11393-06, 11395-01 |
| KO06 | 수강신청은 몇 학점까지 할 수 있어? | evidence | 2897 | 개선 필요 | 정규학기 학점 기준은 원문과 일치하나 분류 경로 노출 | 11377-03, 11378-04 |
| KO07 | 2027년 1학기 개강일이 언제야? | ai | 2172 | 조건부 양호 | 2027년 3월 2일, 로컬 일정 테스트와 일치. 공식 페이지 재확인 필요 | calendar:2027-1:semesterStart |
| KO08 | 기말시험은 언제야? | ai | 2045 | 양호 | 2026년 2학기 기말시험 12/15~12/21 일치 | 11360-03 |
| KO09 | 졸업하려면 몇 학점이 필요해? | ai | 3608 | 오류 | 졸업 학점 수 미제시 및 조기졸업 7회 등록 예외 누락 | 11390-01, 11391-01 |
| KO10 | 학교 앞 맛집 추천해 줘 | none | 2096 | 양호 | 범위 외 질문 차단 | 11316-03 |
| EN01 | How do I apply for a leave of absence? | ai | 5898 | 오류 | 일반휴학 신청 절차 누락 및 군휴학 중심 설명 | 11387-01, 11387-04 |
| EN02 | How can I apply for university scholarships? | ai | 6048 | 오류 | 미완성 괄호, 기관명 번역 및 장학 유형별 일정 검증 필요 | 11394-01, 11393-02, 11395-01 |
| EN03 | When does the spring semester of 2027 begin? | evidence | 3457 | 오류 | 영어 일정 질문에 한국어 원문 반환 및 개강일 미제시 | 11360-01, 11360-04 |

## 4. 주요 개선 요청

### P1: 일반휴학 및 군휴학 구분

- KO03, EN01에서 일반휴학 절차 누락.
- 일반휴학 직접 근거 11387-01은 검색 결과에 포함되어 있었음.
- 일반휴학은 2월 또는 8월 초순경 종합정보시스템 신청 후 결재 상황을 확인하도록 안내.
- 군휴학 및 일반휴학 예외는 별도로 구분할 필요.

### P1: 일반복학 및 군복학 구분

- KO04에서 군복학의 수업일수 1/4선 기준을 일반 신청 기한처럼 설명.
- 일반복학 근거 11387-09의 소정 접수기간 안내를 우선할 필요.

### P1: 교내 및 교외장학 구분

- KO05에서 교외장학 11395-01을 교내장학 신청 절차로 사용.
- 교내장학 관련 검색 결과 3개가 있었음.
- 장학 종별 신청 공지 및 담당 기관을 구분하도록 개선 필요.
- 서울 장학팀, 글로벌 학생지원·장학팀 표기 확인.

### P1: 영어 학사일정 라우팅

- KO07은 일정 전용 근거를 사용했으나 EN03은 일반 벡터 검색만 사용.
- EN03은 2027년 개강일을 제공하지 못하고 한국어 원문을 반환.
- shared/calendarTerms.js의 영어 semester begin/start 패턴 검토 필요.
- 연도가 semester와 begin 사이에 들어가는 문장도 회귀 테스트에 포함할 필요.

로컬 routeCalendar 재현 결과(기준일 2026-11-30):

| 질문 | 라우팅 결과 |
| --- | --- |
| 2027년 1학기 개강일이 언제야? | 성공 |
| When does the spring semester of 2027 begin? | 실패 |
| When does the spring semester begin? | 성공 |
| When does the 2027 spring semester begin? | 성공 |
| When do classes start in spring 2027? | 성공 |

성공한 질문은 모두 2027-1 semesterStart,
2027년 3월 2일 일정으로 연결됐다.

영어 일정 기능 전체의 실패가 아니라 특정 문장 구조에서
발생하는 라우팅 누락으로 확인했다.


### P2: 졸업 학점 안내

- KO09에서 졸업 요건만 설명하고 학점 수를 제시하지 않음.
- 검색된 수료 자료에는 126/134/140/150학점 졸업 유형이 존재.
- 학번 및 학과에 따른 정확한 적용 기준은 추가 공식 자료 확인 필요.
- 특정 학생의 졸업 학점을 근거 없이 단정하면 안 됨.

### P2: 영어 기관명 및 URL 후처리

- EN02에서 KOSAF 및 입학 관련 기관명 뒤 미완성 괄호 확인.
- api/ask.js의 URL 제거 정규표현식이 닫는 괄호까지 제거할 가능성.
- 한국장학재단의 공식 영문명 및 대학 부서 영문명 검증 필요.
- 생성 원문 및 finishReason 미확보로 실제 발생 원인은 확정하지 않음.

URL 제거 정규표현식 단독 재현 결과:

- 입력: Apply online via KOSAF (https://www.kosaf.go.kr/) during designated periods.
- 출력: Apply online via KOSAF ( during designated periods.

URL과 닫는 괄호가 함께 제거되는 현상을 재현했다.
실제 Production 생성 원문과의 대조는 아직 필요하다.


### P2: Evidence 응답 표시

- KO06, EN03에서 원문 분류 경로가 사용자에게 노출됨.
- 영어 evidence 응답의 한국어 원문 처리 정책 검토 필요.
- 근거를 보존하되 일반 답변과 구분되는 자연스러운 표시 방식 검토.

## 5. 검증 한계 및 후속 조치

- 개별 답변은 단일 실측으로 반복 재현율 미확보.
- 공식 홈페이지 실시간 재확인 및 실제 UI 렌더링 검증은 미완료.
- 영어 부서 공식 명칭은 추가 확인 필요.
- API 응답의 RPC 및 생성 종료 진단 정보가 null이어서 일부 실패 원인 확정 불가.
- 로컬 원문과 Production 원문이 완전히 같다고 보장할 수 없음.
- 수정 전후 동일 질문으로 회귀 검증 필요.
- 자동 eval과 별도로 수동 QA 결과를 유지한다.
- 서비스 코드 수정은 별도 승인 및 담당 조율 후 진행.

## 6. 검증 자료

- 로컬 실측: /tmp/hufs-answer-quality-results-1130.json
- 원문 대조: /tmp/hufs-answer-quality-evidence-1130.txt
- 자료는 로컬 기록이며 팀 공유용 증빙은 별도 보존 필요.


## 공식 기관명 및 출처 추가 검증

검증일: 2026-11-30

### 공식 영문 기관명

| 한국어 | 공식 영문 표기 |
|---|---|
| 학사종합지원센터 | Academic Support Center and Registrar |
| 학사종합지원센터 자체 홈페이지 표기 | Academic Support Center and Registrar |
| 학생지원팀 | Student Affairs Team |
| 장학팀 | Scholarship Support Team |
| 학생지원·장학팀 | Student Affairs & Scholarship Support Team |
| 외국인유학생종합지원센터 | International Student Support Center |
| 종합정보시스템 | Web Information System (WIS) |

공식 출처:

- https://www.hufs.ac.kr/hufs/11930/subview.do
- https://haksa.hufs.ac.kr/haksa/index.do
- https://international.hufs.ac.kr/sites/international/index.do
- https://student.hufs.ac.kr/student/index.do
- https://builder.hufs.ac.kr/user/indexSub.action?boardId=149586954&boardSeq=220518010&command=view&dum=dum&framePath=unknownboard&page=1&siteId=issc

### 2027학년도 제1학기 개강일

학교 공식 2025-2026 대학 일람의 대학력에서
2027년 3월 2일(화) 제1학기 개강 일정을 확인했다.

출처:
https://e-book.hufs.ac.kr/src/viewer/download.php?host=main&no=1&site=20251230_132522

PDF 텍스트 기준 확인이며 페이지 이미지 확인은
파일 크기 제한으로 수행하지 못했다.

학사 운영상 일정은 변경될 수 있다.
기존 수동 QA 측정 결과는 변경하지 않는다.
영어 학사일정 라우팅 오류도 여전히 미해결이다.

### 학적 담당 연락처

서울캠퍼스 생활전화 안내에서 학적 담당 내선 2112를 확인했다.

출처:
https://www.hufs.ac.kr/hufs/11159/subview.do

기존 연락처 기준선 평가에서 직접 근거 11159-20이
최종 검색 결과에 포함되지 않았던 사실과 구분하여 기록한다.
기존 학사종합지원센터 번호 자체가 잘못됐다고 단정하지 않는다.

이번 검증은 문서 보완이며 서비스 코드, DB,
답변 프롬프트 및 기존 평가 점수를 변경하지 않는다.
