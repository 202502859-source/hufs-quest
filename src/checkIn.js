// 출석 창(12/2)의 화면 쪽 계산입니다. 그림은 없습니다(테스트: tests/checkIn.test.js). 화면은 src/scenes/CheckInScene.js.
// 오늘부터 7일 칸을 만듭니다: 오늘이 연속 k일째면 오늘 칸은 k일째, 내일은 k+1일째 … 7일째(+30) 다음 날은 1일째.
// 값은 모두 shared/progressRules.js의 checkInOutcome(서버 DB 함수와 같은 규칙)에서 나옵니다. 숫자를 여기 적지 않습니다.
import { CHECKIN_CYCLE_DAYS, checkInWeek, kstDateMinus } from "../shared/progressRules.js";

export const CHECKIN_DAYS = CHECKIN_CYCLE_DAYS; // 보여 주는 칸 수(오늘부터 7일)

/*
 * today: 오늘 한국 날짜("YYYY-MM-DD", 서버가 준 session.daily.date)
 * status: 서버가 준 오늘의 출석 상태 { done, day, exp }(progress.daily.checkIn). 게스트는 서버 기록이 없어 1일째부터 보여 줍니다.
 * → { guest, day(오늘이 연속 며칠째), done, cells: [{ date, month, dayOfMonth, weekday(0 = 일요일), day, base, bonus, exp, today, done }] }
 *   오늘 칸의 exp는 출석을 마쳤으면 "실제로 받은 값"입니다(규칙이 바뀐 날 등으로 계산값과 다를 수 있어 서버 값을 그대로 씀).
 */
export function checkInCalendar(today, status, { guest = false } = {}) {
  const day = guest ? 1 : Math.min(CHECKIN_CYCLE_DAYS, Math.max(1, Math.floor(Number(status?.day) || 1)));
  const done = !guest && Boolean(status?.done);
  const cells = checkInWeek(day, CHECKIN_DAYS).map((outcome, i) => {
    const date = kstDateMinus(today, -i);
    const [, month, dayOfMonth] = date.split("-").map(Number);
    const isToday = i === 0;
    const received = isToday && done;
    return {
      date,
      month,
      dayOfMonth,
      weekday: new Date(`${date}T00:00:00Z`).getUTCDay(),
      day: outcome.day,
      base: outcome.base,
      bonus: outcome.bonus,
      exp: received ? Number(status.exp ?? outcome.exp) : outcome.exp,
      today: isToday,
      done: received,
    };
  });
  return { guest, day, done, cells };
}
