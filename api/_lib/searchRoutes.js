// 바로 찾기 스위치(12/6, PM 결정: 이종헌). Vercel 환경 변수 SEARCH_ROUTES="courses,places"처럼 켤 경로를 쉼표로 적습니다.
//   courses: 학과 개설 전공수업(api/_lib/deptCurriculum.js 3번) · places: 사무실 · 공간 위치(api/_lib/placeRoute.js)
// 없거나 비어 있으면 둘 다 꺼짐 = 12/5 22:00 main과 같은 경로(tests/searchRoutes.test.js). 모르는 이름은 무시합니다.
// 요청마다 읽으므로 환경 변수를 지우고 Redeploy하면 코드 그대로 꺼집니다(docs/ROLLBACK-1205.md ①).
export function searchRoutes(value = process.env.SEARCH_ROUTES) {
  const on = new Set(String(value ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  return { courses: on.has("courses"), places: on.has("places") };
}
