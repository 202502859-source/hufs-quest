// 진행 저장 서버 함수 테스트용 가짜 Supabase(메모리). tests/progressApiServer.test.js · tests/dailyQuestsServer.test.js가 같이 씁니다.
// DB 함수는 supabase/001_progress_schema.sql(complete_quest)과 supabase/013_exp_rework.sql
// (record_quiz_answer_v2 · daily_check_in_v2 · answer_rally_booth · record_sign_view)의 규칙을 흉내 냅니다.
// 규칙 계산은 SQL과 같은 뜻의 shared 함수(quizAnswerOutcome · checkInOutcome · rallyBoothAnswer · rallySignView)를 씁니다.
// ※ 이 가짜 DB는 서버 함수(api/*)의 연결만 확인합니다. SQL 자체는 Supabase에서 실행한 뒤 Preview로 확인합니다.
import { checkInOutcome, kstDateMinus, kstToday, quizAnswerOutcome, searchRewardOutcome } from "../../shared/progressRules.js";
import { emptyRallyState, rallyBoothAnswer, rallySignView } from "../../shared/stampRally.js";

export function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

// missingNewTables: true면 12/2 새 표 · 새 함수가 아직 없는 DB(013 실행 전)를 흉내 냅니다.
export function createFakeSupabase({ users = {}, now = () => new Date(), missingNewTables = false } = {}) {
  const profiles = new Map();
  const quizLog = [];
  const questLog = [];
  const rewardLog = [];
  const dailyState = []; // { user_id, kst_date, quiz_streak }
  const rally = new Map(); // "user_id|kst_date" → shared/stampRally.js 상태
  const rpcCalls = [];

  function ensure(userId, email) {
    if (!profiles.has(userId)) {
      profiles.set(userId, { user_id: userId, email, total_exp: 0, points: 0 });
    }
  }
  const rallyOf = (uid, day) => {
    const key = `${uid}|${day}`;
    if (!rally.has(key)) rally.set(key, emptyRallyState());
    return rally.get(key);
  };
  // rally_booth_state 표의 줄 모양으로 바꿉니다.
  const rallyRows = (uid, day) =>
    Object.entries(rally.get(`${uid}|${day}`)?.booths ?? {}).map(([building_id, b]) => ({ building_id, held: b.held, locked: b.locked, wrong_count: b.wrong }));
  const missing = { data: null, error: { code: "PGRST205", message: "table not found" } };

  return {
    rewardLog,
    questLog,
    profiles,
    dailyState,
    rpcCalls,
    auth: {
      async getUser(token) {
        const user = users[token];
        if (!user) return { data: { user: null }, error: { message: "invalid token" } };
        return { data: { user }, error: null };
      },
    },
    from(table) {
      const filters = {};
      return {
        // profiles: 없으면 만듦. reward_log: UNIQUE(user_id, source, ref_id)가 겹치면 무시하고, select()는 새로 들어간 줄만 돌려줌
        upsert(row) {
          if (table === "profiles") {
            ensure(row.user_id, row.email);
            return Promise.resolve({ error: null });
          }
          if (table === "reward_log") {
            const dup = rewardLog.some((r) => r.user_id === row.user_id && r.source === row.source && r.ref_id === row.ref_id);
            const inserted = dup ? [] : [{ id: rewardLog.length + 1 }];
            if (!dup) rewardLog.push({ ...row, day: kstToday(now()) });
            return { select: () => Promise.resolve({ data: inserted, error: null }) };
          }
          return Promise.resolve({ error: null });
        },
        in(col, values) {
          filters[`${col}:in`] = values;
          return this;
        },
        select() {
          return this;
        },
        eq(col, val) {
          filters[col] = val;
          return this;
        },
        gte() {
          return this;
        },
        lte() {
          return this;
        },
        order() {
          if (table === "quiz_log") {
            return Promise.resolve({ data: quizLog.filter((r) => r.user_id === filters.user_id), error: null });
          }
          if (table === "quest_log") {
            return Promise.resolve({ data: questLog.filter((r) => r.user_id === filters.user_id), error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        maybeSingle() {
          if (table === "daily_state") {
            if (missingNewTables) return Promise.resolve(missing);
            const row = dailyState.find((r) => r.user_id === filters.user_id && r.kst_date === filters.kst_date) || null;
            return Promise.resolve({ data: row, error: null });
          }
          const p = profiles.get(filters.user_id) || null;
          return Promise.resolve({ data: p, error: null });
        },
        single() {
          const p = profiles.get(filters.user_id);
          return Promise.resolve({ data: p, error: p ? null : { message: "not found" } });
        },
        then(resolve) {
          // 출석 연속 일수용 조회(.eq("source", "check-in")): 오늘 것만이 아니라 최근 출석 줄 전체
          if (table === "reward_log" && filters.source === "check-in") {
            return Promise.resolve({ data: rewardLog.filter((r) => r.user_id === filters.user_id && r.source === "check-in"), error: null }).then(resolve);
          }
          if (table === "reward_log") {
            const today = kstToday(now());
            const rows = rewardLog.filter(
              (r) =>
                r.user_id === filters.user_id &&
                (filters["source:in"] ? filters["source:in"].includes(r.source) : r.source === filters.source) &&
                r.day === today,
            );
            return Promise.resolve({ data: rows, error: null }).then(resolve);
          }
          if (table === "rally_booth_state") {
            if (missingNewTables) return Promise.resolve(missing).then(resolve);
            return Promise.resolve({ data: rallyRows(filters.user_id, filters.kst_date), error: null }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
    },
    async rpc(fn, params) {
      rpcCalls.push({ fn, params });
      const uid = params.p_user_id;
      ensure(uid, params.p_email);
      const prof = profiles.get(uid);
      const today = kstToday(now());
      const isNew = ["record_quiz_answer_v2", "daily_check_in_v2", "answer_rally_booth", "record_sign_view"].includes(fn);
      if (isNew && missingNewTables) return { data: null, error: { code: "PGRST202", message: "function not found" } };

      if (fn === "record_quiz_answer_v2") {
        let existing = quizLog.find((r) => r.user_id === uid && r.question_id === params.p_question_id);
        if (!existing) {
          existing = { user_id: uid, question_id: params.p_question_id, correct: params.p_correct, rewarded: false };
          quizLog.push(existing);
        } else if (params.p_correct) {
          existing.correct = true;
        }
        let state = dailyState.find((r) => r.user_id === uid && r.kst_date === today);
        if (!state) dailyState.push((state = { user_id: uid, kst_date: today, quiz_streak: 0 }));
        const todayRows = rewardLog.filter((r) => r.user_id === uid && r.source === "quiz" && r.day === today);
        const outcome = quizAnswerOutcome({
          correct: params.p_correct,
          alreadyRewarded: existing.rewarded,
          streak: state.quiz_streak,
          todayCount: todayRows.filter((r) => r.exp > 0).length,
          todayExp: todayRows.reduce((s, r) => s + r.exp, 0),
        });
        state.quiz_streak = outcome.streak;
        if (outcome.result === "ok") {
          existing.rewarded = true;
          prof.total_exp += outcome.exp;
          rewardLog.push({ user_id: uid, source: "quiz", ref_id: params.p_question_id, exp: outcome.exp, points: 0, day: today });
        }
        return { data: [{ result: outcome.result, gained_exp: outcome.exp, bonus_exp: outcome.bonus, streak_count: outcome.streak }], error: null };
      }

      if (fn === "complete_quest") {
        if (questLog.some((r) => r.user_id === uid && r.quest_id === params.p_quest_id)) {
          return { data: [{ result: "already", gained_exp: 0, gained_points: 0 }], error: null };
        }
        questLog.push({ user_id: uid, quest_id: params.p_quest_id });
        prof.total_exp += params.p_reward_exp;
        prof.points += params.p_reward_points;
        return { data: [{ result: "ok", gained_exp: params.p_reward_exp, gained_points: params.p_reward_points }], error: null };
      }

      if (fn === "daily_check_in_v2") {
        const has = (day) => rewardLog.some((r) => r.user_id === uid && r.source === "check-in" && r.ref_id === day);
        if (has(today)) return { data: [{ result: "already", gained_exp: 0, bonus_exp: 0, streak_day: 0 }], error: null };
        let run = 0;
        while (run < 400 && has(kstDateMinus(today, run + 1))) run += 1;
        const outcome = checkInOutcome(run);
        rewardLog.push({ user_id: uid, source: "check-in", ref_id: today, exp: outcome.exp, points: 0, day: today });
        prof.total_exp += outcome.exp;
        return { data: [{ result: "ok", gained_exp: outcome.exp, bonus_exp: outcome.bonus, streak_day: outcome.day }], error: null };
      }

      if (fn === "answer_rally_booth") {
        const state = rallyOf(uid, today);
        // 옛 코드로 오늘 받은 스탬프(reward_log에만 있음)를 먼저 옮깁니다(SQL과 같음).
        rewardLog
          .filter((r) => r.user_id === uid && r.source === "stamp" && r.ref_id.startsWith(`${today}:`))
          .forEach((r) => {
            const id = r.ref_id.slice(today.length + 1);
            if (!state.booths[id]) state.booths[id] = { held: true, earnedSeq: (state.seq += 1), locked: false, wrong: 0, paid: true };
          });
        const outcome = rallyBoothAnswer(state, params.p_building_id, params.p_correct);
        let gained = 0;
        if (outcome.result === "ok") {
          const ref = `${today}:${params.p_building_id}`;
          if (!rewardLog.some((r) => r.user_id === uid && r.source === "stamp" && r.ref_id === ref)) {
            gained = params.p_stamp_exp;
            rewardLog.push({ user_id: uid, source: "stamp", ref_id: ref, exp: gained, points: 0, day: today });
            prof.total_exp += gained;
          }
        }
        return { data: [{ result: outcome.result, gained_exp: gained, returned_building: outcome.returned }], error: null };
      }

      if (fn === "grant_search_reward") {
        if (missingNewTables) return { data: null, error: { code: "PGRST202", message: "function not found" } };
        const ref = `${today}:${params.p_question_hash}`;
        const rows = rewardLog.filter((r) => r.user_id === uid && r.source === "search" && r.day === today);
        const outcome = searchRewardOutcome({ alreadyAsked: rows.some((r) => r.ref_id === ref), todayCount: rows.length, todayExp: rows.reduce((s, r) => s + r.exp, 0) });
        if (outcome.result === "ok") {
          rewardLog.push({ user_id: uid, source: "search", ref_id: ref, exp: params.p_reward_exp, points: 0, day: today });
          prof.total_exp += params.p_reward_exp;
        }
        return { data: [{ result: outcome.result, gained_exp: outcome.result === "ok" ? params.p_reward_exp : 0, today_count: outcome.count }], error: null };
      }

      if (fn === "record_sign_view") {
        return { data: [{ result: rallySignView(rallyOf(uid, today), params.p_building_id) }], error: null };
      }

      return { data: null, error: { message: "unknown rpc" } };
    },
  };
}
