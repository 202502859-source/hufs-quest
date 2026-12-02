/*
 * 진행 저장 API(api/progress.js, quiz-answer.js, quest-complete.js, check-in.js) 공통 서버 모듈
 * - Authorization: Bearer <Supabase JWT> 토큰 검증 → @hufs.ac.kr 도메인 확인(아니면 403)
 * - 쓰기는 Supabase security definer RPC 함수(service_role 전용)로 원자적 처리
 * - 개인정보: 이메일·토큰·user_id를 로그나 오류 메시지에 남기지 않습니다.
 */
import { createClient } from "@supabase/supabase-js";
import { DAILY_QUIZ_GOAL, QUIZ_DAILY_CAP, SEARCH_DAILY_COUNT, checkInStatus, dailyQuestKey, kstDateMinus, isDailyQuestRecord, kstToday, levelFromTotalExp } from "../../shared/progressRules.js";
import { STAMP_RALLY_IDS } from "../../shared/stampRally.js";

const ALLOWED_DOMAIN = "@hufs.ac.kr";
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;
const rateBuckets = new Map();

let cachedAdminClient = null;
let cachedEnvKey = "";

export function getServiceSupabase(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_KEY;
  if (!url || !serviceKey) return null;
  const key = `${url}::${serviceKey}`;
  if (!cachedAdminClient || cachedEnvKey !== key) {
    cachedAdminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedEnvKey = key;
  }
  return cachedAdminClient;
}

// 서버 오류를 Vercel 로그에 남깁니다(매일 5분 점검용). 개인정보 규칙에 따라 이메일 · 토큰 · user_id · 오류 메시지 본문은 남기지 않고
// 어느 API에서 어떤 종류의 오류가 났는지(Postgres/PostgREST 오류 코드, HTTP 상태)만 남깁니다.
export function logServerError(api, error) {
  console.error(
    JSON.stringify({
      mode: "error",
      api,
      code: typeof error?.code === "string" ? error.code : null,
      status: Number.isInteger(error?.status) ? error.status : null,
      name: typeof error?.name === "string" ? error.name : null,
    }),
  );
}

export function setNoStore(res) {
  res.setHeader("Cache-Control", "no-store");
}

function checkRateLimit(key, nowMs = Date.now()) {
  const hits = (rateBuckets.get(key) || []).filter((t) => nowMs - t < RATE_WINDOW_MS);
  hits.push(nowMs);
  if (rateBuckets.size > 5000 && !rateBuckets.has(key)) rateBuckets.clear();
  rateBuckets.set(key, hits);
  if (hits.length <= RATE_MAX_REQUESTS) return 0;
  return Math.max(1, Math.ceil((hits[hits.length - 1 - RATE_MAX_REQUESTS] + RATE_WINDOW_MS - nowMs) / 1000));
}

export function resetProgressRateLimit() {
  rateBuckets.clear();
}

function extractBearerToken(req) {
  const header = req?.headers?.authorization || req?.headers?.Authorization;
  if (typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

export async function readJsonBody(req) {
  if (req?.body && typeof req.body === "object") return req.body;
  if (typeof req?.body === "string") {
    try {
      return req.body.trim() ? JSON.parse(req.body) : {};
    } catch {
      return null;
    }
  }
  if (!req || typeof req[Symbol.asyncIterator] !== "function") return {};
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/*
 * 요청 토큰 검증 후 { supabase, userId, email } 반환.
 * 실패 시 응답(401 / 403 / 429 / 500)을 보내고 null 반환.
 */
export async function authenticateStudent(req, res, { supabase = getServiceSupabase(), now = () => new Date() } = {}) {
  setNoStore(res);
  if (!supabase) {
    logServerError("auth", { code: "server_not_configured" });
    res.status(500).json({ error: "server_not_configured" });
    return null;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "unauthorized" });
    return null;
  }

  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      res.status(401).json({ error: "unauthorized" });
      return null;
    }
    user = data.user;
  } catch {
    res.status(401).json({ error: "unauthorized" });
    return null;
  }

  const email = String(user.email ?? "").trim().toLowerCase();
  if (!email.endsWith(ALLOWED_DOMAIN)) {
    res.status(403).json({ error: "forbidden" });
    return null;
  }

  const retryAfter = checkRateLimit(user.id, now().getTime());
  if (retryAfter > 0) {
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({ error: "rate_limited", retryAfter });
    return null;
  }

  return { supabase, userId: user.id, email };
}

export async function ensureProfile(supabase, userId, email) {
  const { error } = await supabase
    .from("profiles")
    .upsert({ user_id: userId, email }, { onConflict: "user_id", ignoreDuplicates: true });
  if (error) throw error;
}

export async function getCurrentTotalExp(supabase, userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("total_exp")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return Number(data?.total_exp ?? 0);
}

// 12/2 새 표(daily_state · rally_booth_state)가 아직 없을 때(supabase/013_exp_rework.sql 실행 전)의 오류인지.
// 그때는 진행 불러오기가 깨지지 않게 "기록 없음"으로 보고 옛 방식(reward_log의 스탬프)으로만 답합니다.
const MISSING_TABLE_CODES = new Set(["42P01", "PGRST205"]);
function rowsOrEmptyIfMissing(res) {
  if (!res.error) return res.data ?? null;
  if (MISSING_TABLE_CODES.has(res.error.code)) return null;
  throw res.error;
}

export async function buildProgress(supabase, userId, email, now = new Date()) {
  await ensureProfile(supabase, userId, email);

  const today = kstToday(now);
  const kstStart = `${today}T00:00:00+09:00`;
  const kstEnd = `${today}T23:59:59.999+09:00`;

  // 출석 연속 일수용: 출석 줄(12/2 출석 창). DB 함수 daily_check_in_v2가 세는 범위(400일)와 같게 읽어 같은 답이 나오게 합니다.
  // (하루 한 줄이라 많아야 400줄. 범위를 더 좁히면 긴 연속에서 7일 주기가 어긋납니다.)
  const checkInSince = `${kstDateMinus(today, 400)}T00:00:00+09:00`;

  const [profileRes, quizRes, questRes, rewardRes, streakRes, boothRes, checkInRes] = await Promise.all([
    supabase.from("profiles").select("total_exp, points").eq("user_id", userId).single(),
    supabase
      .from("quiz_log")
      .select("question_id, rewarded")
      .eq("user_id", userId)
      .order("answered_at", { ascending: true }),
    supabase
      .from("quest_log")
      .select("quest_id")
      .eq("user_id", userId)
      .order("completed_at", { ascending: true }),
    supabase
      .from("reward_log")
      .select("source, ref_id, exp")
      .eq("user_id", userId)
      .in("source", ["quiz", "stamp", "search"])
      .gte("created_at", kstStart)
      .lte("created_at", kstEnd),
    supabase.from("daily_state").select("quiz_streak").eq("user_id", userId).eq("kst_date", today).maybeSingle(),
    supabase.from("rally_booth_state").select("building_id, held, locked, wrong_count").eq("user_id", userId).eq("kst_date", today),
    supabase.from("reward_log").select("ref_id, exp").eq("user_id", userId).eq("source", "check-in").gte("created_at", checkInSince),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (quizRes.error) throw quizRes.error;
  if (questRes.error) throw questRes.error;
  if (rewardRes.error) throw rewardRes.error;
  if (checkInRes.error) throw checkInRes.error;

  const totalExp = Number(profileRes.data?.total_exp ?? 0);
  const points = Number(profileRes.data?.points ?? 0);
  const { level, exp, expMax } = levelFromTotalExp(totalExp);

  const quizRows = quizRes.data ?? [];
  const answered = quizRows.map((row) => row.question_id);
  const rewarded = quizRows.filter((row) => row.rewarded).map((row) => row.question_id);
  const todayRows = rewardRes.data ?? [];
  const todayQuizRows = todayRows.filter((row) => row.source === "quiz");
  const todayExp = todayQuizRows.reduce((sum, row) => sum + Number(row.exp ?? 0), 0);
  // 일일 퀴즈 "맞춘 정답 n/DAILY_QUIZ_GOAL"(5)의 n = 오늘(한국 날짜) 퀴즈로 경험치를 받은 개수
  const quizCorrect = todayQuizRows.filter((row) => Number(row.exp ?? 0) > 0).length;
  // 오늘 검색 경험치를 받은 횟수(12/2 2/3, 화면 "+20 경험치 (오늘 2/3)")
  const searchCount = todayRows.filter((row) => row.source === "search" && Number(row.exp ?? 0) > 0).length;
  // 오늘 출석 여부 · 연속 며칠째 · 오늘 받은 경험치. daily_check_in_v2와 같은 규칙(shared/progressRules.js checkInStatus), 새 SQL 없음.
  const checkIn = checkInStatus((checkInRes.data ?? []).map((row) => ({ date: String(row.ref_id), exp: row.exp })), today);
  const quizStreak = Number(rowsOrEmptyIfMissing(streakRes)?.quiz_streak ?? 0);
  // 스탬프(12/2): 들고 있는지 · 잠금 · 틀린 횟수는 rally_booth_state가 정합니다(반납된 스탬프는 held = false).
  // 그 표에 줄이 없는 부스는 옛 방식대로 reward_log의 오늘 스탬프 줄(ref_id "YYYY-MM-DD:<buildingId>")이 있으면 받은 것으로 봅니다
  // (새 SQL 실행 전이거나, 배포한 날 옛 코드로 받은 스탬프).
  const boothRows = rowsOrEmptyIfMissing(boothRes) ?? [];
  const boothById = new Map(boothRows.map((row) => [row.building_id, row]));
  const legacyStamped = new Set(
    todayRows
      .filter((row) => row.source === "stamp" && String(row.ref_id).startsWith(`${today}:`))
      .map((row) => String(row.ref_id).slice(today.length + 1)),
  );
  const stamps = STAMP_RALLY_IDS.filter((id) => (boothById.has(id) ? boothById.get(id).held : legacyStamped.has(id)));
  const locked = STAMP_RALLY_IDS.filter((id) => boothById.get(id)?.locked);
  const boothTries = Object.fromEntries(
    STAMP_RALLY_IDS.filter((id) => Number(boothById.get(id)?.wrong_count ?? 0) > 0).map((id) => [id, Number(boothById.get(id).wrong_count)]),
  );
  // 일일 퀘스트 완료 기록("stampRally:날짜" · 12/2 이전의 "dailyQuiz:날짜", 11/24 이전의 날짜 없는 "stampRally" 포함)은
  // completedQuests에 싣지 않고 daily로만 알립니다(옛 영구 기록이 새 일일 퀘스트를 "완료"로 보이게 하지 않도록).
  const questIds = (questRes.data ?? []).map((row) => row.quest_id);
  const completedQuests = questIds.filter((id) => !isDailyQuestRecord(id));

  return {
    level,
    exp,
    expMax,
    points,
    completedQuests,
    quiz: {
      rewarded,
      answered,
      todayExp,
      dailyCap: QUIZ_DAILY_CAP,
    },
    daily: {
      date: today,
      quizCorrect,
      quizGoal: DAILY_QUIZ_GOAL,
      quizStreak,
      searchCount,
      searchGoal: SEARCH_DAILY_COUNT,
      checkIn,
      stamps,
      locked,
      boothTries,
      rallyDone: questIds.includes(dailyQuestKey("stampRally", today)),
    },
  };
}