// 발걸음 이야기 — 한국어 이야기 → 영어 (영어 책·영상용). 사실을 더하지 않고 옮기기만 한다.
import { spent, record } from "./stt.js";

export const TR = { model: "gpt-5-mini", usdIn: 0.25, usdOut: 2.0 };   // 100만 토큰당 달러 (2026-11)

const SYS = "You translate a Korean traveler's spoken travel-journal notes into natural, warm, simple English for a family travel book. " +
  "Translate faithfully. Do not add facts, names, places or feelings that are not in the Korean. Keep proper names (people, places, churches, foods) as they are, romanized if needed. " +
  "If an item is already English, return it unchanged. Return JSON only: {\"t\": [\"...\", ...]} with exactly one string per input item, in the same order.";

export async function translate(env, kv, texts, pre = "", capUsd) {
  if (!env.OPENAI_API_KEY) throw Object.assign(new Error("받아쓰기 키가 아직 없습니다."), { status: 503 });
  const s = await spent(kv, pre), all = await spent(kv, "all:");
  if (all.usd >= Number(env.TOTAL_CAP_USD || 30) || s.usd >= capUsd) throw Object.assign(new Error("이번 달 AI 한도에 닿았습니다."), { status: 429 });
  const base = env.OPENAI_BASE || "https://api.openai.com";
  const models = [env.TR_MODEL || TR.model, "gpt-5.4-mini", "gpt-4.1-mini"].filter((m, i, a) => a.indexOf(m) === i);
  let last = "";
  for (const model of models) {
    const body = { model, response_format: { type: "json_object" },
      messages: [{ role: "system", content: SYS }, { role: "user", content: JSON.stringify({ items: texts }) }] };
    if (/^gpt-5/.test(model)) body.reasoning_effort = "minimal";
    const r = await fetch(base + "/v1/chat/completions", { method: "POST",
      headers: { Authorization: "Bearer " + env.OPENAI_API_KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
    const t = await r.text();
    if (r.ok) {
      let j = {}; try { j = JSON.parse(t); } catch (e) {}
      let out = []; try { out = JSON.parse(j.choices?.[0]?.message?.content || "{}").t || []; } catch (e) {}
      if (!Array.isArray(out) || out.length !== texts.length) { last = "개수가 맞지 않음"; continue; }
      const u = j.usage || {}, usd = ((u.prompt_tokens || 0) * TR.usdIn + (u.completion_tokens || 0) * TR.usdOut) / 1e6;
      await record(kv, usd, pre); if (pre !== "all:") await record(kv, usd, "all:");
      return out.map(x => String(x || "").trim());
    }
    last = t.slice(0, 200);
    if (r.status === 401 || r.status === 429) break;
  }
  throw Object.assign(new Error("번역하지 못했습니다. (" + last + ")"), { status: 502 });
}
