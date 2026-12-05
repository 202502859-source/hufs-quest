// 백업 · 복원 스크립트가 같이 쓰는 Supabase REST 도우미. 키는 환경 변수(node --env-file=.env)로만 받고 출력하지 않습니다.
export function restClient() {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.error("SUPABASE_URL · SUPABASE_SERVICE_KEY가 없습니다. node --env-file=.env 로 실행하세요.");
    process.exit(1);
  }
  const rest = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  const headers = { apikey: SUPABASE_SERVICE_KEY, "Content-Type": "application/json" };

  async function count(table) {
    const res = await fetch(`${rest}/${table}?select=id`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" } });
    if (!res.ok) throw new Error(`${table} 행 수 읽기 실패: HTTP ${res.status}`);
    return Number(res.headers.get("content-range")?.split("/")[1]);
  }

  async function readAll(table, select = "*", page = 100) {
    const rows = [];
    for (let from = 0; ; from += page) {
      const res = await fetch(`${rest}/${table}?select=${select}&order=id.asc`, { headers: { ...headers, Range: `${from}-${from + page - 1}` } });
      if (!res.ok) throw new Error(`${table} 읽기 실패: HTTP ${res.status} ${await res.text()}`);
      const got = await res.json();
      rows.push(...got);
      if (got.length < page) break;
    }
    return rows;
  }

  async function upsert(table, batch) {
    const res = await fetch(`${rest}/${table}?on_conflict=id`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(batch),
    });
    if (!res.ok) throw new Error(`${table} 저장 실패: HTTP ${res.status} ${await res.text()}`);
  }

  async function remove(table, ids) {
    const list = ids.map((id) => `"${id}"`).join(",");
    const res = await fetch(`${rest}/${table}?id=in.(${encodeURIComponent(list)})`, {
      method: "DELETE",
      headers: { ...headers, Prefer: "return=representation" },
    });
    if (!res.ok) throw new Error(`${table} 삭제 실패: HTTP ${res.status} ${await res.text()}`);
    return (await res.json()).length;
  }

  async function bumpCache() {
    const res = await fetch(`${rest}/rpc/bump_answer_cache_version`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_new_version: new Date().toISOString() }),
    });
    return res.ok ? "답변 캐시 버전 갱신 완료" : `주의: 답변 캐시 버전 갱신 실패 (HTTP ${res.status})`;
  }

  return { count, readAll, upsert, remove, bumpCache };
}
