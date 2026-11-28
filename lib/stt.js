// 발걸음 이야기 — 말 → 글 (OpenAI 받아쓰기)
// 자서전 앱의 stt.js를 바탕으로, 저장소를 KV로 바꾼 것. 녹음 원본은 따로 보관하고 여기서는 글만 돌려준다.

export const STT = {
  model: "gpt-transcribe",
  fallback: "whisper-1",
  usdPerMin: { "gpt-transcribe": 0.0045, "whisper-1": 0.006 },
  maxBytes: 15_000_000,
  maxSec: 600,
  defaultCapUsd: 20,
};

// pre: 사람별 앞머리 ("" = 진행자, "u:<uid>:" = 친구)
const monthKey = (pre = "") => pre + "usage:" + new Date().toISOString().slice(0, 7);
export async function spent(kv, pre = "") {
  return (await kv.get(monthKey(pre), "json")) || { usd: 0, calls: 0 };
}
export async function record(kv, usd, pre = "") {
  const s = await spent(kv, pre);
  await kv.put(monthKey(pre), JSON.stringify({ usd: s.usd + usd, calls: s.calls + 1 }));
}
export const cap = env => Number(env.AI_CAP_USD || STT.defaultCapUsd);

const EXT = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/m4a": "m4a", "audio/x-m4a": "m4a",
  "audio/aac": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "video/webm": "webm", "video/mp4": "mp4" };

function form(model, buf, type, lang = "ko") {
  const base = String(type || "audio/webm").split(";")[0];
  const f = new FormData();
  f.append("model", model);
  f.append("file", new Blob([buf], { type: base }), "walk." + (EXT[base] || "webm"));
  if (model === "whisper-1") { f.append("language", lang); f.append("temperature", "0"); }
  else f.append("languages[]", lang);
  return f;
}

const NOISE = [/^(시청해\s*주셔서\s*감사합니다|구독과\s*좋아요.*|구독\s*부탁.*|MBC\s*뉴스.*|.*자막\s*제공.*)$/, /^(thank you( so much)? for watching|thanks for watching|please subscribe.*|subtitles by.*)$/i];
export function clean(text) {
  return String(text || "").replace(/([?？.!。])\s+/g, "$1\n").split(/\n+/)
    .filter(x => x.trim() && !NOISE.some(re => re.test(x.trim().replace(/[.!?。…\s]+$/, ""))))
    .join(" ").replace(/\s+/g, " ").trim();
}

export async function transcribe(env, kv, buf, type, sec, pre = "", capUsd, lang = "ko") {
  lang = lang === "en" ? "en" : "ko";
  if (!env.OPENAI_API_KEY) throw Object.assign(new Error("받아쓰기 키가 아직 없습니다."), { status: 503 });
  const s = await spent(kv, pre), all = await spent(kv, "all:");
  if (all.usd >= Number(env.TOTAL_CAP_USD || 30)) throw Object.assign(new Error("이번 달 받아쓰기 전체 한도에 닿았습니다. 목소리는 잘 보관되어 있습니다."), { status: 429 });
  if (s.usd >= (capUsd ?? cap(env))) throw Object.assign(new Error("이번 달 받아쓰기 한도에 닿았습니다. 목소리는 잘 보관되어 있습니다."), { status: 429 });
  const base = env.OPENAI_BASE || "https://api.openai.com";
  const models = [env.STT_MODEL || STT.model, STT.fallback].filter((m, i, a) => a.indexOf(m) === i);
  let last = "";
  for (const model of models) {
    const r = await fetch(base + "/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: "Bearer " + env.OPENAI_API_KEY }, body: form(model, buf, type, lang),
    });
    const t = await r.text();
    if (r.ok) {
      let text = ""; try { text = JSON.parse(t).text || ""; } catch (e) { text = t; }
      const usd = Math.max(1, Math.min(STT.maxSec, sec || 0)) / 60 * (STT.usdPerMin[model] || 0.006);
      await record(kv, usd, pre); if (pre !== "all:") await record(kv, usd, "all:");
      return { text: clean(text), raw: String(text).trim(), model };
    }
    last = t.slice(0, 200);
    if (r.status === 401 || r.status === 429 || r.status === 413) break;
    if (!(r.status === 400 || r.status === 404) || !/model/i.test(t)) break;
  }
  throw Object.assign(new Error("받아쓰기에 실패했습니다. (" + last + ")"), { status: 502 });
}
