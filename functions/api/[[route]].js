// 발걸음 이야기 — 서버 (Cloudflare Pages Functions) · 6판: 사람마다 번호와 책장 따로
// 저장: KV 「WALK」
//   진행자(ACCESS_CODE)의 기록은 예전 자리 그대로:  index · a:<id> · ph:<id>:<pid> · usage:YYYY-MM
//   친구(user:<번호> → {uid,name}) 의 기록은        u:<uid>:index · u:<uid>:a:<id> · u:<uid>:ph:… · u:<uid>:usage:YYYY-MM
//   user:<번호>      : 친구 {uid,name,created,disabled} — 진행자 화면 「친구 번호 관리」에서 만듦
//   invite           : 초대 열쇠 {key,on,made} — 아는 사람만 스스로 가입 (signup:<날짜> = 그날 가입 수)
//   fb:<시각>:<uid>  : 「고칠 점 알리기」 (진행자만 모아 봄), fba:<시각>:<uid> : 그 목소리
//   trips / u:<uid>:trips : 여행 목록(책장의 각 권)
//   fail:<ip>        : 번호 틀린 횟수 (1시간)
// 원칙: 받아쓴 원래 글(text)과 원래 목소리는 덮어쓰지 않는다. 고친 글은 fix에 따로. 사람끼리 기록이 섞이지 않는다.
import { transcribe, spent, STT } from "../../lib/stt.js";
import { translate } from "../../lib/tr.js";

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (m, s = 400) => J({ ok: false, error: m }, s);
const KINDS = ["moment", "dayend", "opening", "closing", "note"];

function same(a, b) {
  a = String(a || ""); b = String(b || "");
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// 번호 → 누구인지. 진행자는 uid "" (예전 자리), 친구는 user:<번호>에 적힌 uid
async function gate(req, env) {
  const kv = env.WALK, ip = req.headers.get("cf-connecting-ip") || "local";
  const fk = "fail:" + ip, fails = Number(await kv.get(fk) || 0);
  if (fails >= 10) return { res: err("잠시 잠겼습니다. 한 시간 뒤에 다시 해 주세요.", 429) };
  const code = String(req.headers.get("x-code") || "").trim();
  if (env.ACCESS_CODE && same(code, env.ACCESS_CODE)) return { ctx: { uid: "", name: env.OWNER_NAME || "", owner: true } };
  if (/^\d{8}$/.test(code)) {
    const u = await kv.get("user:" + code, "json");
    if (u && u.uid && !u.disabled) return { ctx: { uid: u.uid, name: u.name || "", owner: false, self: u.by === "open" } };
  }
  await kv.put(fk, String(fails + 1), { expirationTtl: 3600 });
  return { res: err("번호가 맞지 않습니다.", 401) };
}
const K = (ctx, k) => ctx.uid ? `u:${ctx.uid}:${k}` : k;
const capOf = (env, ctx) => Number(ctx.owner ? (env.AI_CAP_USD || 20) : ctx.self ? (env.OPEN_CAP_USD || 2) : (env.FRIEND_CAP_USD || 8));

async function getIndex(kv, ctx) { return (await kv.get(K(ctx, "index"), "json")) || []; }
async function putIndex(kv, ctx, list) { list.sort((a, b) => a.createdAt - b.createdAt); await kv.put(K(ctx, "index"), JSON.stringify(list)); }

// 위치 → 장소 이름 (오픈스트리트맵 Nominatim, 출처 표시 필요). 실패해도 기록은 그대로 저장.
async function placeName(lat, lon) {
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  try {
    const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=ko,en&lat=${lat}&lon=${lon}`;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(u, { headers: { "User-Agent": "balgeoum-story/1 (personal travel journal; walk.presencewalk.com)" }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const d = await r.json(), a = d.address || {};
    const spot = d.name || a.tourism || a.attraction || a.amenity || a.building || a.road || "";
    const area = a.neighbourhood || a.suburb || a.quarter || a.village || "";
    const city = a.city || a.town || a.municipality || a.county || "";
    const short = [spot, city].filter(Boolean).filter((x, i, arr) => arr.indexOf(x) === i).join(", ");
    return { short: short || d.display_name?.split(",").slice(0, 2).join(",") || "", area, city, country: a.country || "", full: d.display_name || "" };
  } catch (e) { return null; }
}

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const META = ["id", "kind", "createdAt", "tz", "localDay", "localTime", "lat", "lon", "acc", "mime", "sec", "typed", "tripId"];

async function addEntry(req, env, ctx) {
  const kv = env.WALK;
  const fd = await req.formData();
  let m; try { m = JSON.parse(fd.get("meta")); } catch (e) { return err("기록 정보가 없습니다."); }
  if (!/^[a-z0-9-]{8,40}$/i.test(m.id || "")) return err("기록 번호가 이상합니다.");
  if (!KINDS.includes(m.kind)) m.kind = "moment";
  const list = await getIndex(kv, ctx);
  let e = list.find(x => x.id === m.id);
  const audio = fd.get("audio");
  if (!e) {
    e = pick(m, META);
    e.typed = String(m.typed || "").slice(0, 5000);
    e.receivedAt = Date.now();
    if (audio && audio.size) {
      if (audio.size > STT.maxBytes) return err("녹음이 너무 깁니다.", 413);
      const buf = await audio.arrayBuffer();
      await kv.put(K(ctx, "a:" + e.id), buf, { metadata: { mime: e.mime || audio.type } });
      e.hasAudio = true;
      // 쓰기 횟수 아끼기: 받아쓰기를 먼저 하고 목록은 한 번만 저장
      e.lang = ctx.lang;
      try { const r = await transcribe(env, kv, buf, e.mime || audio.type, e.sec, K(ctx, ""), capOf(env, ctx), e.lang); e.text = r.text; e.rawText = r.raw; e.sttModel = r.model; }
      catch (x) { e.sttError = x.message; }
    }
    e.place = await placeName(e.lat, e.lon);
    list.push(e); await putIndex(kv, ctx, list);
    return J({ ok: true, entry: e });
  } else if (!e.hasAudio && audio && audio.size) {
    await kv.put(K(ctx, "a:" + e.id), await audio.arrayBuffer(), { metadata: { mime: e.mime || audio.type } });
    e.hasAudio = true; await putIndex(kv, ctx, list);
  }
  if (e.hasAudio && !e.text && !e.sttError) await doStt(env, ctx, e.id);
  const fresh = (await getIndex(kv, ctx)).find(x => x.id === e.id);
  return J({ ok: true, entry: fresh });
}

async function doStt(env, ctx, id) {
  const kv = env.WALK;
  const { value, metadata } = await kv.getWithMetadata(K(ctx, "a:" + id), "arrayBuffer");
  if (!value) return { ok: false, error: "목소리 파일이 없습니다." };
  let res, sttError = null;
  const it = (await getIndex(kv, ctx)).find(x => x.id === id);
  try { res = await transcribe(env, kv, value, metadata?.mime, it?.sec, K(ctx, ""), capOf(env, ctx), it?.lang || ctx.lang); }
  catch (e) { sttError = e.message; }
  const list = await getIndex(kv, ctx), e = list.find(x => x.id === id);
  if (!e) return { ok: false };
  if (res) { e.text = res.text; e.rawText = res.raw; e.sttModel = res.model; delete e.sttError; }
  else e.sttError = sttError;
  await putIndex(kv, ctx, list);
  return { ok: !!res, error: sttError };
}

async function patch(env, ctx, id, body) {
  const kv = env.WALK, list = await getIndex(kv, ctx), e = list.find(x => x.id === id);
  if (!e) return err("기록이 없습니다.", 404);
  if ("fix" in body) { e.fix = String(body.fix || "").slice(0, 5000); e.fixedAt = Date.now(); }
  if ("hidden" in body) e.hidden = !!body.hidden;
  if ("tripId" in body) e.tripId = String(body.tripId || "").slice(0, 40);
  await putIndex(kv, ctx, list);
  return J({ ok: true, entry: e });
}

// 사진: 이야기(기록)마다 최대 6장. 휴대폰에서 1600px로 줄여 보냄
const PHOTO_MAX = 2_500_000, PHOTO_PER = 6;
async function addPhoto(req, env, ctx, id, pid) {
  const kv = env.WALK;
  if (!/^[a-z0-9-]{4,40}$/i.test(pid || "")) return err("사진 번호가 이상합니다.");
  const list = await getIndex(kv, ctx), e = list.find(x => x.id === id);
  if (!e) return err("기록이 아직 올라가지 않았습니다.", 409);
  e.photos ||= [];
  if (e.photos.some(p => p.pid === pid)) return J({ ok: true, entry: e });
  if (e.photos.filter(p => !p.removed).length >= PHOTO_PER) return err("사진은 이야기마다 " + PHOTO_PER + "장까지입니다.");
  const fd = await req.formData(), f = fd.get("photo");
  if (!f || !f.size) return err("사진이 없습니다.");
  if (f.size > PHOTO_MAX) return err("사진이 너무 큽니다.", 413);
  let meta = {}; try { meta = JSON.parse(fd.get("meta") || "{}"); } catch (x) {}
  await kv.put(K(ctx, `ph:${id}:${pid}`), await f.arrayBuffer(), { metadata: { mime: f.type || "image/jpeg" } });
  e.photos.push({ pid, w: meta.w | 0, h: meta.h | 0, takenAt: Number(meta.takenAt) || null, addedAt: Date.now() });
  await putIndex(kv, ctx, list);
  return J({ ok: true, entry: e });
}
async function markPhoto(env, ctx, id, pid, removed) {
  const kv = env.WALK, list = await getIndex(kv, ctx), e = list.find(x => x.id === id);
  const p = e?.photos?.find(x => x.pid === pid);
  if (!p) return err("사진이 없습니다.", 404);
  p.removed = !!removed; await putIndex(kv, ctx, list);   // 지우지 않고 「책에서 빼기」만
  return J({ ok: true, entry: e });
}

// 여행(책장의 한 권): [{id,name,start,end,created,removed}] — 사람마다 한 덩어리
async function getTrips(kv, ctx) { return (await kv.get(K(ctx, "trips"), "json")) || []; }
async function putTrip(env, ctx, t) {
  if (!/^[a-z0-9-]{4,40}$/i.test(t.id || "")) return err("여행 번호가 이상합니다.");
  const list = await getTrips(env.WALK, ctx), day = /^\d{4}-\d{2}-\d{2}$/;
  const clean = { id: t.id, name: String(t.name || "").trim().slice(0, 40) || "여행",
    start: day.test(t.start || "") ? t.start : new Date().toISOString().slice(0, 10),
    end: day.test(t.end || "") ? t.end : "", created: Number(t.created) || Date.now(), removed: !!t.removed, closed: !!t.closed, en: String(t.en || "").slice(0, 80), enSrc: String(t.enSrc || "").slice(0, 40), updated: Date.now() };
  const i = list.findIndex(x => x.id === clean.id);
  if (i >= 0) list[i] = { ...list[i], ...clean }; else list.push(clean);
  list.sort((a, b) => a.start.localeCompare(b.start));
  await env.WALK.put(K(ctx, "trips"), JSON.stringify(list));
  return J({ ok: true, trips: list });
}

// 고칠 점 알리기 — 글 또는 목소리. 누구나 보내고, 진행자만 모아 봄 (목소리는 받아써서 글도 함께)
async function addFeedback(req, env, ctx) {
  let b = {}, audio = null;
  if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
    const fd = await req.formData(); try { b = JSON.parse(fd.get("meta") || "{}"); } catch (x) {}
    audio = fd.get("audio"); if (audio && !audio.size) audio = null;
  } else { try { b = await req.json(); } catch (x) {} }
  const typed = String(b.text || "").trim().slice(0, 2000);
  if (!typed && !audio) return err("내용이 없습니다.");
  const at = Number(b.at) || Date.now();
  const key = `fb:${String(at).padStart(14, "0")}:${ctx.uid || "owner"}`;
  if (await env.WALK.get(key)) return J({ ok: true, dup: true });   // 같은 것을 두 번 보내지 않음
  const item = { at, name: ctx.name || (ctx.owner ? "진행자" : ""), uid: ctx.uid, text: typed,
    ver: String(b.ver || "").slice(0, 40), device: String(b.device || "").slice(0, 300), screen: String(b.screen || "").slice(0, 40), page: String(b.page || "").slice(0, 40) };
  if (audio) {
    if (audio.size > STT.maxBytes) return err("녹음이 너무 깁니다.", 413);
    const buf = await audio.arrayBuffer(), mime = String(b.mime || audio.type || "audio/webm");
    item.audioKey = "fba:" + key.slice(3);
    await env.WALK.put(item.audioKey, buf, { metadata: { mime } });
    item.sec = Number(b.sec) || 0;
    try { const r = await transcribe(env, env.WALK, buf, mime, item.sec, K(ctx, ""), capOf(env, ctx), ctx.lang); item.voiceText = r.text; }
    catch (x) { item.voiceText = ""; item.sttError = x.message; }
  }
  await env.WALK.put(key, JSON.stringify(item));
  return J({ ok: true, voiceText: item.voiceText || "" });
}
async function listFeedback(env) {
  const out = []; let cursor;
  do {
    const r = await env.WALK.list({ prefix: "fb:", cursor }); cursor = r.list_complete ? null : r.cursor;
    for (const k of r.keys) { const v = await env.WALK.get(k.name, "json"); if (v) out.push({ key: k.name, ...v }); }
  } while (cursor && out.length < 300);
  return out.sort((a, b) => b.at - a.at);
}


// 친구 번호 관리 — 진행자만. 번호는 진행자 휴대폰 화면에만 나옴
async function listUsers(env) {
  const out = []; let cursor;
  do {
    const r = await env.WALK.list({ prefix: "user:", cursor }); cursor = r.list_complete ? null : r.cursor;
    for (const k of r.keys) { const v = await env.WALK.get(k.name, "json"); if (v) out.push({ code: k.name.slice(5), name: v.name, created: v.created, disabled: !!v.disabled, by: v.by || "owner" }); }
  } while (cursor);
  return out.sort((a, b) => String(a.created).localeCompare(String(b.created)));
}
async function addUser(env, name, by = "owner") {
  name = String(name || "").trim().slice(0, 30);
  if (!name) return err("이름을 넣어 주세요.");
  let code;
  for (let i = 0; i < 20; i++) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 90000000 + 10000000;
    code = String(n);
    if (code !== env.ACCESS_CODE && !(await env.WALK.get("user:" + code))) break;
    code = null;
  }
  if (!code) return err("번호를 만들지 못했습니다. 다시 해 주세요.", 500);
  const uid = "f" + [...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, "0")).join("");
  const created = new Date().toISOString().slice(0, 10);
  await env.WALK.put("user:" + code, JSON.stringify({ uid, name, created, by }));
  return J({ ok: true, user: { code, name, created, disabled: false } });
}
// 초대 열쇠: 진행자가 만든 6자리 숫자를 아는 사람만 스스로 가입. 끄기·바꾸기 가능, 하루 가입 한도
const SIGNUP_PER_DAY = 15;
async function getInvite(env) { const v = (await env.WALK.get("invite", "json")) || { key: "", on: false }; if (v.open === undefined) v.open = true; return v; }
async function setInvite(env, action) {
  const inv = await getInvite(env);
  if (action === "new") { inv.key = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000); inv.on = true; inv.made = new Date().toISOString().slice(0, 10); }
  else if (action === "off") inv.on = false;
  else if (action === "on" && inv.key) inv.on = true;
  else if (action === "open") inv.open = true;
  else if (action === "close") inv.open = false;
  await env.WALK.put("invite", JSON.stringify(inv));
  return J({ ok: true, invite: inv, today: await signupsToday(env) });
}
const dayKey = () => "signup:" + new Date().toISOString().slice(0, 10);
async function signupsToday(env) { return Number(await env.WALK.get(dayKey()) || 0); }
async function signup(req, env) {
  const kv = env.WALK, ip = req.headers.get("cf-connecting-ip") || "local", fk = "fail:" + ip;
  const fails = Number(await kv.get(fk) || 0);
  if (fails >= 10) return err("잠시 잠겼습니다. 한 시간 뒤에 다시 해 주세요.", 429);
  let b = {}; try { b = await req.json(); } catch (x) {}
  const inv = await getInvite(env), key = String(b.invite || "").trim();
  if (b.hp) return err("가입하지 못했습니다.", 400);   // 사람 눈에 안 보이는 칸이 채워짐 = 자동 프로그램
  const viaKey = inv.on && inv.key && key && same(key, inv.key);
  if (!viaKey && key && inv.key) { await kv.put(fk, String(fails + 1), { expirationTtl: 3600 }); return err("초대 열쇠가 맞지 않습니다.", 401); }
  if (!viaKey && !inv.open) return err("지금은 새로 가입할 수 없습니다. 진행자에게 번호를 받아 주세요.", 403);
  if (!b.agree) return err("안내를 읽고 동의해 주세요.");
  const ik = "sip:" + ip + ":" + new Date().toISOString().slice(0, 10), ipn = Number(await kv.get(ik) || 0);
  if (ipn >= Number(env.SIGNUP_PER_IP || 3)) return err("이 인터넷에서는 오늘 더 가입할 수 없습니다. 내일 다시 해 주세요.", 429);
  const n = await signupsToday(env);
  if (n >= Number(env.SIGNUP_PER_DAY || SIGNUP_PER_DAY)) return err("오늘은 가입이 많아 잠시 닫혔습니다. 내일 다시 해 주세요.", 429);
  const r = await addUser(env, b.name, viaKey ? "invite" : "open");
  if (r.status === 200) { await kv.put(dayKey(), String(n + 1), { expirationTtl: 172800 }); await kv.put(ik, String(ipn + 1), { expirationTtl: 172800 }); }
  return r;
}
async function setUser(env, code, disabled) {
  const u = await env.WALK.get("user:" + code, "json");
  if (!u) return err("그런 번호가 없습니다.", 404);
  u.disabled = !!disabled; await env.WALK.put("user:" + code, JSON.stringify(u));   // 기록은 지우지 않음
  return J({ ok: true });
}

export async function onRequest({ request: req, env, params }) {
  const parts = [].concat(params.route || []);
  const path = parts.join("/"), method = req.method;
  if (!env.WALK) return err("저장소(KV)가 연결되지 않았습니다.", 503);
  if (path === "ping") return J({ ok: true, ver: 17 });
  if (path === "signup" && method === "POST") return await signup(req, env);
  if (path === "signup" && method === "GET") { const v = await getInvite(env); return J({ ok: true, open: !!v.open }); }   // 번호 없이 (초대 열쇠로)
  const g = await gate(req, env); if (g.res) return g.res;
  g.ctx.lang = req.headers.get("x-lang") === "en" ? "en" : "ko";   // 받아쓰기 말 (화면 언어)
  const ctx = g.ctx;
  try {
    if (path === "check") return J({ ok: true, sttReady: !!env.OPENAI_API_KEY, name: ctx.name, owner: ctx.owner, uid: ctx.uid });
    if (path === "entries" && method === "GET") return J({ ok: true, entries: await getIndex(env.WALK, ctx) });
    if (path === "entry" && method === "POST") return await addEntry(req, env, ctx);
    if (parts[0] === "entry" && parts[1] && parts[2] === "stt" && method === "POST") return J(await doStt(env, ctx, parts[1]));
    if (parts[0] === "entry" && parts[1] && method === "POST") return await patch(env, ctx, parts[1], await req.json());
    if (parts[0] === "photo" && parts[1] && parts[2] && method === "POST" && parts[3] === "remove") return await markPhoto(env, ctx, parts[1], parts[2], (await req.json()).removed);
    if (parts[0] === "photo" && parts[1] && parts[2] && method === "POST") return await addPhoto(req, env, ctx, parts[1], parts[2]);
    if (parts[0] === "photo" && parts[1] && parts[2]) {
      const { value, metadata } = await env.WALK.getWithMetadata(K(ctx, `ph:${parts[1]}:${parts[2]}`), "arrayBuffer");
      if (!value) return err("사진이 없습니다.", 404);
      return new Response(value, { headers: { "content-type": metadata?.mime || "image/jpeg", "cache-control": "private, max-age=604800" } });
    }
    if (parts[0] === "audio" && parts[1]) {
      const { value, metadata } = await env.WALK.getWithMetadata(K(ctx, "a:" + parts[1]), "arrayBuffer");
      if (!value) return err("목소리 파일이 없습니다.", 404);
      return new Response(value, { headers: { "content-type": String(metadata?.mime || "audio/webm").split(";")[0], "cache-control": "private, max-age=86400" } });
    }
    if (path === "translate" && method === "POST") {   // 이야기 → 영어 (영어 책). 고친 글이 있으면 고친 글을 옮김
      const b = await req.json().catch(() => ({})), items = (Array.isArray(b.items) ? b.items : []).slice(0, 30)
        .map(x => ({ id: String(x.id || ""), text: String(x.text || "").slice(0, 3000) })).filter(x => x.id && x.text.trim());
      if (!items.length) return J({ ok: true, items: [] });
      let out; try { out = await translate(env, env.WALK, items.map(x => x.text), K(ctx, ""), capOf(env, ctx)); }
      catch (x) { return err(x.message, x.status || 502); }
      const res = items.map((x, i) => ({ id: x.id, src: x.text, en: out[i] }));
      const list = await getIndex(env.WALK, ctx); let ch = false;
      for (const r of res) { const e = list.find(y => y.id === r.id); if (e) { e.en = r.en; e.enSrc = r.src; ch = true; } }
      if (ch) await putIndex(env.WALK, ctx, list);
      return J({ ok: true, items: res });
    }
    if (path === "dictate" && method === "POST") {   // 칸에 넣을 말 → 글 (보관하지 않음)
      const buf = await req.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > 3_000_000) return err("녹음이 너무 길거나 비었습니다.", 413);
      const sec = Math.min(60, Math.max(1, Number(req.headers.get("x-sec")) || 10));
      try { const r = await transcribe(env, env.WALK, buf, req.headers.get("content-type") || "audio/webm", sec, K(ctx, ""), capOf(env, ctx), ctx.lang); return J({ ok: true, text: r.text }); }
      catch (x) { return err(x.message, x.status || 502); }
    }
    if (path === "usage") { const s = await spent(env.WALK, K(ctx, "")); return J({ ok: true, usd: Math.round(s.usd * 100) / 100, calls: s.calls, cap: capOf(env, ctx) }); }
    if (path === "trips" && method === "GET") return J({ ok: true, trips: await getTrips(env.WALK, ctx) });
    if (path === "trips" && method === "POST") return await putTrip(env, ctx, await req.json());
    if (path === "feedback" && method === "POST") return await addFeedback(req, env, ctx);
    if (path === "invite") {
      if (!ctx.owner) return err("진행자만 할 수 있습니다.", 403);
      if (method === "GET") return J({ ok: true, invite: await getInvite(env), today: await signupsToday(env) });
      if (method === "POST") return await setInvite(env, (await req.json()).action);
    }
    if (parts[0] === "users") {
      if (!ctx.owner) return err("진행자만 할 수 있습니다.", 403);
      if (!parts[1] && method === "GET") return J({ ok: true, users: await listUsers(env) });
      if (!parts[1] && method === "POST") return await addUser(env, (await req.json()).name);
      if (/^\d{8}$/.test(parts[1] || "") && method === "POST") return await setUser(env, parts[1], (await req.json()).disabled);
    }
    if (parts[0] === "feedback" && parts[1] === "audio" && method === "GET") {
      if (!ctx.owner) return err("진행자만 들을 수 있습니다.", 403);
      const k = new URL(req.url).searchParams.get("k") || "";
      if (!/^fba:\d{14}:[a-z0-9]+$/.test(k)) return err("이상한 주소입니다.");
      const { value, metadata } = await env.WALK.getWithMetadata(k, "arrayBuffer");
      if (!value) return err("목소리가 없습니다.", 404);
      return new Response(value, { headers: { "content-type": String(metadata?.mime || "audio/webm").split(";")[0], "cache-control": "private, max-age=86400" } });
    }
    if (path === "feedback" && method === "GET") return ctx.owner ? J({ ok: true, items: await listFeedback(env) }) : err("진행자만 볼 수 있습니다.", 403);
    return err("없는 주소입니다.", 404);
  } catch (e) {
    return err("서버 오류: " + e.message, 500);
  }
}
