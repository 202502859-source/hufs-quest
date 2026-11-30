const RERANK_URL =
  "https://clovastudio.stream.ntruss.com/v1/api-tools/reranker";

export const RERANK_TIMEOUT_MS = 2000;
export const RERANK_CANDIDATES = 12;
export const RERANK_LIMIT = 6;

// 평가 토큰이 인증된 요청만 헤더로 설정을 바꿀 수 있다.
export function rerankerEnabled({
  env = process.env.RERANKER,
  evalMode = false,
  override
} = {}) {
  if (evalMode && override === "on") return true;
  if (evalMode && override === "off") return false;
  return env === "on";
}

function uniqueDocs(docs) {
  const seen = new Set();

  return docs.filter((doc) => {
    if (!doc || !doc.text) return false;

    const key = `${doc.url ?? ""}\n${doc.text}`;

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

// 기존 근거를 포함한 후보 목록을 만든다.
export function rerankCandidates(baseline, lists) {
  return uniqueDocs([
    ...baseline,
    ...lists.flat()
  ]).slice(0, RERANK_CANDIDATES);
}

// 모델이 반환한 본문은 신뢰하지 않고 ID만 사용한다.
export function selectRerankedDocs(candidates, citedDocuments) {
  if (!Array.isArray(citedDocuments)) return null;

  const byId = new Map(
    candidates.map((doc, i) => [`doc${i + 1}`, doc])
  );

  const selected = [];

  for (const item of citedDocuments) {
    const doc = byId.get(item?.id);

    if (!doc) return null;
    if (!selected.includes(doc)) selected.push(doc);
  }

  if (!selected.length) return null;

  return uniqueDocs([
    ...selected,
    ...candidates
  ]).slice(0, RERANK_LIMIT);
}

export async function rerankDocs(
  question,
  candidates,
  baseline,
  {
    apiKey = process.env.CLOVA_API_KEY,
    fetchImpl = globalThis.fetch,
    timeoutMs = RERANK_TIMEOUT_MS
  } = {}
) {
  const started = Date.now();

  const fallback = (reason, usage = null) => ({
    docs: baseline,
    status: reason,
    usage,
    ms: Date.now() - started
  });

  if (!apiKey) return fallback("missing_key");

  if (candidates.length < 2) {
    return fallback("insufficient_candidates");
  }

  const controller = new AbortController();

  let timer;

  try {
    const request = async () => {
      const response = await fetchImpl(RERANK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          query: question,
          documents: candidates.map((doc, i) => ({
            id: `doc${i + 1}`,
            doc: `${doc.title ?? ""}\n${doc.text}`
          })),
          maxTokens: 1024
        })
      });

      if (!response.ok) throw new Error("http_error");

      return response.json();
    };

    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("timeout"));
      }, timeoutMs);
    });

    const data = await Promise.race([
      request(),
      deadline
    ]);

    if (String(data?.status?.code) !== "20000") {
      return fallback("api_error");
    }

    const rawUsage = data?.result?.usage;

    const usage = rawUsage ? {
      promptTokens: rawUsage.promptTokens ?? null,
      completionTokens: rawUsage.completionTokens ?? null,
      totalTokens: rawUsage.totalTokens ?? null
    } : null;

    const docs = selectRerankedDocs(
      candidates,
      data?.result?.citedDocuments
    );

    if (!docs) {
      return fallback("invalid_selection", usage);
    }

    return {
      docs,
      status: "success",
      usage,
      ms: Date.now() - started
    };

  } catch {
    return fallback(
      controller.signal.aborted ? "timeout" : "request_error"
    );
  } finally {
    clearTimeout(timer);
  }
}
