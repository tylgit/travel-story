// 발걸음 이야기 — 진행자 주간 비용 메일 (자서전 shalom-mailer와 같은 방식)
// 매주 월요일 아침, 지난 일주일과 이번 달 AI 비용(받아쓰기·영어 옮기기)을 메일로 보냄
// 사이트는 사람마다 달별 합계만 KV에 적으므로(usage:YYYY-MM), 지난번 메일 때의 합계를 mail:week 에 적어 두고 그 차이로 '이번 주'를 셈
const usd = n => "$" + (Number(n) || 0).toFixed(2);
const pc = (a, b) => b ? Math.round(a / b * 100) : 0;
const monthOf = d => d.toISOString().slice(0, 7);

async function weekly(env, test = false) {
  const kv = env.WALK, now = new Date(), m = monthOf(now);
  const get = async (k, d) => { try { return (await kv.get(k, "json")) ?? d; } catch (e) { return d; } };
  const zero = { usd: 0, calls: 0 };
  const all = await get("all:usage:" + m, zero), owner = await get("usage:" + m, zero);

  // 지난 일주일: 지난번 메일 때의 합계와 비교 (달이 바뀌었으면 지난달 나머지 + 이번 달)
  const snap = await get("mail:week", null);
  let week = null;
  if (snap && snap.month) {
    if (snap.month === m) week = { usd: all.usd - snap.usd, calls: all.calls - snap.calls };
    else { const prev = await get("all:usage:" + snap.month, zero); week = { usd: prev.usd - snap.usd + all.usd, calls: prev.calls - snap.calls + all.calls }; }
  }
  if (!test) await kv.put("mail:week", JSON.stringify({ month: m, usd: all.usd, calls: all.calls, at: now.toISOString() }));

  // 친구들 (번호는 메일에 쓰지 않음)
  const friends = []; let cursor;
  do {
    const r = await kv.list({ prefix: "user:", cursor }); cursor = r.list_complete ? null : r.cursor;
    for (const k of r.keys) { const v = await get(k.name, null); if (v && v.uid) friends.push({ name: v.name, by: v.by, u: await get("u:" + v.uid + ":usage:" + m, zero) }); }
  } while (cursor);
  const used = friends.filter(f => f.u.usd > 0).sort((a, b) => b.u.usd - a.u.usd);

  // 진행자가 이번 주 남긴 이야기 수
  const idx = await get("index", []), weekAgo = now.getTime() - 7 * 864e5;
  const stories = Array.isArray(idx) ? idx.filter(e => (e.createdAt || 0) >= weekAgo).length : 0;

  const capO = Number(env.AI_CAP_USD || 20), capT = Number(env.TOTAL_CAP_USD || 30);
  const warn = [];
  if (pc(all.usd, capT) >= 50) warn.push(`⚠️ 이번 달 전체 사용이 한도의 ${pc(all.usd, capT)}%입니다.`);
  if (pc(owner.usd, capO) >= 80) warn.push(`⚠️ 태윤님 몫이 한도의 ${pc(owner.usd, capO)}%입니다. 한도에 닿으면 받아쓰기가 멈추고 목소리만 보관됩니다.`);
  const text = [
    "발걸음 이야기 — 이번 주 요약", "",
    ...(warn.length ? [...warn, ""] : []),
    `■ 지난 일주일 AI 비용 (받아쓰기·영어 옮기기)`,
    week ? `  · ${usd(week.usd)} · ${week.calls}번` : "  · 첫 메일이라 다음 주부터 일주일 비용이 나옵니다.", "",
    `■ 이번 달 (${m}) 합계`,
    `  · 전체: ${usd(all.usd)} / 한도 $${capT} (${pc(all.usd, capT)}%) · ${all.calls}번`,
    `  · 태윤님: ${usd(owner.usd)} / 한도 $${capO} (${pc(owner.usd, capO)}%) · ${owner.calls}번`,
    ...(used.length ? used.slice(0, 5).map(f => `  · ${f.name}: ${usd(f.u.usd)} · ${f.u.calls}번`) : []), "",
    `■ 이번 주 태윤님이 남긴 이야기: ${stories}개`,
    `■ 친구 ${friends.length}명 (이번 달 쓴 분 ${used.length}명)`, "",
    "사이트: https://walk.presencewalk.com",
    "OpenAI 실제 청구액: https://platform.openai.com/usage (자서전 앱과 같은 열쇠라 합쳐서 보입니다)",
  ].join("\n");
  await env.EMAIL.send({ to: env.TO, from: env.FROM, subject: `${test ? "[시험] " : ""}👣 발걸음 이야기 주간 비용 — 이번 주 ${week ? usd(week.usd) : "—"} · 이번 달 ${usd(all.usd)}${warn.length ? " ⚠️" : ""}`, text: text.slice(0, 8000) });
}

export default {
  async fetch() { return new Response("no", { status: 405 }); },
  async scheduled(event, env, ctx) { ctx.waitUntil(weekly(env, event.cron !== "0 13 * * 1")); },
};
