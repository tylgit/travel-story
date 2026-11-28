// 발걸음 이야기 — 휴대폰 안에서 영상 만들기 (3판)
// 그날의 이야기(목소리·글·붙인 사진) + 갤러리에서 고른 사진·동영상을 시각 순서로 이어
// 캔버스에 그리고, 목소리를 섞어 그대로 녹화한다. 서버나 컴퓨터가 필요 없다.
// 원칙: 하신 말(받아쓴 글·고친 글)만 자막으로. 말하지 않은 내용은 넣지 않는다.

const VID = { picks: [], orient: "v", busy: false, url: null, blob: null };

function vidMime() {
  // 카카오톡·갤러리에서 잘 열리는 MP4(H.264)를 먼저. 안 되면 WebM. (아이폰 사파리는 MP4)
  const c = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  return c.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}

async function openVideo() {
  $("viewVideo").classList.remove("hidden"); $("viewVideo").scrollTop = 0;
  const T = await loadTrips(), vid = bookId(viewId(T)), vt = T.find(x => x.id === vid);
  const all = (await allE()).filter(e => !e.hidden && inBook(e, T, vid));
  const trip = [...new Set(all.filter(e => e.kind !== "opening" && e.kind !== "closing").map(e => e.localDay))].sort();
  $("vidBook").textContent = `「${tripName(vid, T)}」 책의 영상`;
  $("vidDay").innerHTML = trip.map(d => { const di = vt ? daysBetween(vt.start, d) : -1; return `<option value="${d}">${di >= 0 ? ordDay(di) + " · " : ""}${dayLabel(d)}</option>`; }).join("")
    + (trip.length > 1 ? `<option value="all">${vt ? "여행 전체" : "모두"} (이야기마다 짧게)</option>` : "");
  if (trip.length) $("vidDay").value = trip[trip.length - 1];
  vidOrient(VID.orient); vidPicksInfo(); vidReset();
}
function vidOrient(o) {
  VID.orient = o;
  $("vidV").classList.toggle("on", o === "v"); $("vidH").classList.toggle("on", o === "h");
}
function vidPicksInfo() {
  const n = VID.picks.length, nv = VID.picks.filter(f => f.type.startsWith("video")).length;
  $("vidPicks").textContent = n ? `고른 것: 사진 ${n - nv}장 · 동영상 ${nv}개` : "아직 고른 것이 없습니다 (이야기에 붙인 사진·동영상은 저절로 들어갑니다)";
}
function vidReset() {
  $("vidOut").classList.add("hidden"); $("vidMsg").textContent = "";
  if (VID.url) { URL.revokeObjectURL(VID.url); VID.url = null; VID.blob = null; }
}

// ---------- 재료 모으기 ----------
async function audioOf(e) {
  if (e.blob) return e.blob;
  if (!e.hasAudio) return null;
  const r = await fetch("/api/audio/" + e.id, { headers: { "x-code": code() } });
  return r.ok ? await r.blob() : null;
}
async function photoBlob(p) {
  if (p.blob) return p.blob;
  const r = await fetch(`/api/photo/${p.entryId}/${p.pid}`, { headers: { "x-code": code() } });
  return r.ok ? await r.blob() : null;
}
function subChunks(text, maxLen) {   // 자막: 문장 → 너무 길면 쉼표·띄어쓰기에서 나눔
  const out = [];
  for (let s of String(text || "").replace(/([.!?。…])\s+/g, "$1\n").split("\n")) {   // (옛 아이폰 사파리를 위해 뒤보기 정규식 쓰지 않음)
    s = s.trim(); if (!s) continue;
    while (s.length > maxLen) {
      let cut = s.lastIndexOf(" ", maxLen); if (cut < maxLen * 0.5) cut = maxLen;
      out.push(s.slice(0, cut).trim()); s = s.slice(cut).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

async function buildPlan(dayVal, ac) {
  // 영상 글자도 「책 언어」로 (17판)
  const be = bookEN(), S = k => be ? trEn(k) : k;
  const dayLabel = d => dayLabelX(d, be), ampm = t => ampmX(t, be), ordDay = n => ordDayX(n, be), words = e => be ? enOf(e) : (e.fix || e.text || e.typed || "");
  const T = await loadTrips(), vid = bookId(viewId(T)), vt = T.find(x => x.id === vid);
  const all = (await allE()).filter(e => !e.hidden && inBook(e, T, vid)).sort((a, b) => a.createdAt - b.createdAt);
  if (be) await ensureEn(all, vt);
  VID.en = be;
  const tripDays = [...new Set(all.filter(e => e.kind !== "opening" && e.kind !== "closing").map(e => e.localDay))].sort();
  const whole = dayVal === "all";
  const useDays = whole ? tripDays : [dayVal];
  let es = all.filter(e => useDays.includes(e.localDay) && e.kind !== "opening" && e.kind !== "closing");
  if (whole) es = [...all.filter(e => e.kind === "opening"), ...es, ...all.filter(e => e.kind === "closing")];
  if (!es.length) throw new Error("이 날에는 이야기가 없습니다.");
  const media = (await allP()).filter(p => !p.removed);
  const photos = media.filter(p => p.kind !== "video");
  // 고른 사진·동영상 → 가장 가까운 시각의 이야기에 붙임
  const att = {}; for (const e of es) att[e.id] = [];
  const moments = es.filter(e => e.kind !== "dayend");
  for (const f of VID.picks) {
    const t = f.lastModified || 0; let best = moments[0] || es[0], bd = Infinity;
    for (const e of moments) { const d = Math.abs(e.createdAt - t); if (d < bd) { bd = d; best = e; } }
    att[best.id].push(f);
  }
  const segs = [];
  const placeList = [...new Set(es.map(e => e.place?.short).filter(Boolean))];
  const cities = [...new Set(es.map(e => e.place?.city).filter(Boolean))];
  const dayIdx = whole || !vt ? -1 : daysBetween(vt.start, dayVal);
  segs.push({ type: "title", dur: 3.2,
    title: whole ? (vt ? tripNameB(vt, be) : S("발걸음 이야기")) : (dayIdx >= 0 ? ordDay(dayIdx) : dayLabel(dayVal)),
    sub: whole ? (vt ? `${dayLabel(tripDays[0])} ~ ${dayLabel(tripDays[tripDays.length - 1])}` : (cities.slice(0, 3).join(" · ") || S("일상"))) : `${dayLabel(dayVal)}${cities.length ? " · " + cities.slice(0, 2).join(", ") : ""}` });
  const cap = whole ? 15 : 120;   // 전체 영상은 이야기마다 15초까지
  for (const e of es) {
    const label = `${e.kind === "opening" ? S("여는 말") : e.kind === "closing" ? S("맺는 말") : e.kind === "dayend" ? S("오늘의 한 줄") : ampm(e.localTime)}${e.place?.short ? " · " + e.place.short : ""}`;
    const imgs = [];
    VID.stage = "photos " + e.id; for (const p of photos.filter(p => p.entryId === e.id)) { const b = await photoBlob(p); if (b) try { imgs.push(await createImageBitmap(b)); } catch (x) {} }
    const vids = media.filter(p => p.kind === "video" && p.entryId === e.id && p.blob).map(p => p.blob);
    VID.stage = "picks " + e.id; for (const f of att[e.id] || []) {
      if (f.type.startsWith("video")) vids.push(f);
      else try { imgs.push(await createImageBitmap(f)); } catch (x) {}
    }
    let buf = null; VID.stage = "audio " + e.id; const ab = await audioOf(e);
    if (ab) try { buf = await ac.decodeAudioData(await ab.arrayBuffer()); } catch (x) { buf = null; }
    const text = words(e);
    let dur = buf ? Math.min(cap, buf.duration + 0.5) : Math.min(8, Math.max(4, text.length * 0.16));
    segs.push({ type: e.kind === "dayend" ? "dayend" : "story", dur, label, text, imgs, buf, cut: buf && buf.duration > cap ? cap : null });
    for (const f of vids) {
      const v = document.createElement("video"); v.src = URL.createObjectURL(f); v.playsInline = true; v.preload = "auto";
      await new Promise(ok => { v.onloadedmetadata = ok; v.onerror = ok; setTimeout(ok, 6000); });
      if (v.duration > 0) segs.push({ type: "clip", dur: Math.min(6, v.duration), label, video: v, file: f });
    }
  }
  segs.push({ type: "end", dur: 2.6, title: S("발걸음 이야기"), sub: whole ? `${dayLabel(tripDays[0])} ~ ${dayLabel(tripDays[tripDays.length - 1])}` : dayLabel(dayVal) });
  let t = 0; for (const s of segs) { s.start = t; t += s.dur; }
  for (const s of segs) if (s.text) {
    const cs = subChunks(s.text, VID.orient === "v" ? 34 : 44); const tot = cs.reduce((a, c) => a + c.length, 0) || 1;
    let u = s.start + 0.2; s.subs = cs.map(c => { const d = (s.dur - 0.4) * c.length / tot; const o = { t0: u, t1: u + d, c }; u += d; return o; });
  }
  return { segs, total: t, places: placeList };
}

// ---------- 그리기 ----------
function cover(g, img, W, H, z, pan) {
  const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height; if (!iw) return;
  const s = Math.max(W / iw, H / ih) * z, w = iw * s, h = ih * s;
  g.drawImage(img, (W - w) / 2 + pan * (w - W) * 0.5, (H - h) / 2, w, h);
}
function wrap(g, text, maxW) {
  const lines = []; let line = "";
  for (const ch of text.split(/(\s+)/)) {
    const test = line + ch;
    if (g.measureText(test).width > maxW && line.trim()) { lines.push(line.trim()); line = ch.trimStart(); } else line = test;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}
const FEET = new Image(); FEET.src = "icons/3d/feet.png";
const PIN = new Image(); PIN.src = "icons/3d/pin.png";
function drawFrame(g, W, H, plan, t) {
  const s = plan.segs.find(x => t >= x.start && t < x.start + x.dur) || plan.segs[plan.segs.length - 1];
  const k = Math.min(1, (t - s.start) / s.dur), V = W < H, F = V ? 1 : 0.85;
  g.fillStyle = "#F4F3F1"; g.fillRect(0, 0, W, H);
  if (s.type === "title" || s.type === "end") {
    const a = Math.min(1, (t - s.start) / 0.6); g.globalAlpha = a;
    const iz = V ? 260 : 220; if (FEET.complete) g.drawImage(FEET, (W - iz) / 2, H / 2 - iz - 30, iz, iz);
    g.fillStyle = "#16171C"; g.textAlign = "center";
    g.font = `700 ${Math.round(76 * F)}px "Noto Sans KR"`; g.fillText(s.title, W / 2, H / 2 + 80);
    g.font = `500 ${Math.round(38 * F)}px "Noto Sans KR"`; g.fillStyle = "#4A4C55"; g.fillText(s.sub, W / 2, H / 2 + 150);
    g.globalAlpha = 1; return;
  }
  if (s.type === "clip") {
    cover(g, s.video, W, H, 1, 0);
  } else if (s.imgs && s.imgs.length) {
    const n = s.imgs.length, per = s.dur / n, i = Math.min(n - 1, Math.floor((t - s.start) / per));
    const kk = ((t - s.start) - i * per) / per;
    g.fillStyle = "#16171C"; g.fillRect(0, 0, W, H);
    cover(g, s.imgs[i], W, H, 1.0 + 0.08 * kk, (i % 2 ? -1 : 1) * 0.15 * (kk - 0.5));
    if (kk < 0.12 && i > 0) { g.globalAlpha = 1 - kk / 0.12; cover(g, s.imgs[i - 1], W, H, 1.08, 0); g.globalAlpha = 1; }
  } else {
    // 사진이 없는 이야기: 장소 카드
    if (PIN.complete) g.drawImage(PIN, W / 2 - 70, H * 0.22, 140, 140);
    g.fillStyle = "#16171C"; g.textAlign = "center"; g.font = `700 ${Math.round(48 * F)}px "Noto Sans KR"`;
    const lines = wrap(g, s.type === "dayend" ? (VID.en ? trEn("오늘의 한 줄") : "오늘의 한 줄") : (s.label.split(" · ").slice(1).join(" · ") || s.label), W - 120);
    lines.slice(0, 2).forEach((l, i) => g.fillText(l, W / 2, H * 0.22 + 210 + i * 64));
  }
  // 위쪽 작은 이름표
  g.font = `700 ${Math.round(30 * F)}px "Noto Sans KR"`; g.textAlign = "left";
  const lab = s.label.length > 34 ? s.label.slice(0, 33) + "…" : s.label;
  const lw = g.measureText(lab).width + 36;
  g.fillStyle = "rgba(255,255,255,.92)"; roundRect(g, 28, 40, lw, 58, 18); g.fill();
  g.fillStyle = "#16171C"; g.fillText(lab, 46, 80);
  // 자막
  const sub = s.subs?.find(x => t >= x.t0 && t < x.t1);
  if (sub) {
    const fs = Math.round((V ? 44 : 40)); g.font = `700 ${fs}px "Noto Sans KR"`; g.textAlign = "center";
    const lines = wrap(g, sub.c, W - 120).slice(0, 3), lh = fs * 1.35, bh = lines.length * lh + 34;
    const y0 = H - (V ? 210 : 70) - bh;
    g.fillStyle = "rgba(22,23,28,.66)"; roundRect(g, 40, y0, W - 80, bh, 22); g.fill();
    g.fillStyle = "#fff"; g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 6; g.shadowOffsetY = 2;
    lines.forEach((l, i) => g.fillText(l, W / 2, y0 + 17 + fs + i * lh));
    g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
  }
  // 아래 진행 막대
  g.fillStyle = "rgba(173,79,53,.9)"; g.fillRect(0, H - 8, W * (t / plan.total), 8);
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ---------- 만들기 ----------
// 1순위: WebCodecs로 한 장씩 그려 보통 MP4(H.264+AAC) 한 덩어리로 → 카카오톡·갤러리에서 길이가 제대로 나옴, 녹화보다 빠름
// 2순위(옛 휴대폰): MediaRecorder로 실시간 녹화
async function wcSupport(W, H) {
  if (!window.VideoEncoder || !window.AudioEncoder || !window.Mp4Muxer || !window.OfflineAudioContext) return null;
  let vc = null;
  for (const codec of ["avc1.42001f", "avc1.4d001f", "avc1.640028", "avc1.42002a"]) {
    try { const r = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate: 4_000_000, framerate: 30 }); if (r.supported) { vc = codec; break; } } catch (x) {}
  }
  if (!vc) return null;
  let ac = null;
  for (const [codec, mux] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
    try { const r = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }); if (r.supported) { ac = { codec, mux }; break; } } catch (x) {}
  }
  if (!ac) return null;
  return { vc, ac };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function seekTo(v, t) {
  if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) return;
  await new Promise(ok => { const done = () => { v.removeEventListener("seeked", done); ok(); }; v.addEventListener("seeked", done); v.currentTime = t; setTimeout(done, 800); });
}
async function mixAudio(plan, ac) {
  const SR = 48000, len = Math.ceil((plan.total + 0.5) * SR);
  const oc = new OfflineAudioContext(2, len, SR);
  for (const s of plan.segs) {
    if (s.buf) { const src = oc.createBufferSource(); src.buffer = s.buf; src.connect(oc.destination); src.start(s.start + 0.2, 0, s.cut || undefined); }
    if (s.file) {
      try {
        const b = await ac.decodeAudioData(await s.file.arrayBuffer());
        const src = oc.createBufferSource(), gn = oc.createGain(); gn.gain.value = 0.7;
        src.buffer = b; src.connect(gn).connect(oc.destination); src.start(s.start, 0, s.dur);
      } catch (x) { /* 소리 없는 동영상 */ }
    }
  }
  return await oc.startRendering();
}
async function makeWC(plan, W, H, g, sup, ac) {
  const fps = 30, nF = Math.ceil(plan.total * fps);
  const target = new Mp4Muxer.ArrayBufferTarget();
  const muxer = new Mp4Muxer.Muxer({ target, fastStart: "in-memory", firstTimestampBehavior: "offset",
    video: { codec: "avc", width: W, height: H, frameRate: fps },
    audio: { codec: sup.ac.mux, numberOfChannels: 2, sampleRate: 48000 } });
  let fail = null;
  const ve = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => fail = e });
  ve.configure({ codec: sup.vc, width: W, height: H, bitrate: 4_000_000, framerate: fps, avc: { format: "avc" } });
  const ae = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => fail = e });
  ae.configure({ codec: sup.ac.codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
  // 소리 먼저 섞기
  $("vidMsg").textContent = "소리를 섞는 중…";
  const mix = await mixAudio(plan, ac);
  const L = mix.getChannelData(0), R = mix.numberOfChannels > 1 ? mix.getChannelData(1) : L, step = 4800;
  for (let i = 0; i < mix.length; i += step) {
    const n = Math.min(step, mix.length - i), data = new Float32Array(n * 2);
    data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / 48000), data });
    ae.encode(ad); ad.close();
    if (fail) throw fail;
  }
  // 그림 한 장씩
  const cv = g.canvas;
  for (let i = 0; i < nF; i++) {
    const t = i / fps;
    const s = plan.segs.find(x => t >= x.start && t < x.start + x.dur);
    if (s?.video) await seekTo(s.video, Math.min(s.video.duration - 0.05, t - s.start));
    drawFrame(g, W, H, plan, t);
    const fr = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
    ve.encode(fr, { keyFrame: i % (fps * 2) === 0 }); fr.close();
    if (fail) throw fail;
    while (ve.encodeQueueSize > 6) await sleep(5);
    if (i % 15 === 0) {
      const pc = Math.round(100 * i / nF);
      $("vidProg").style.width = pc + "%"; $("vidMsg").textContent = `만드는 중… ${pc}% (화면을 켜 두세요)`;
      await sleep(0);
    }
  }
  await ve.flush(); await ae.flush(); if (fail) throw fail;
  muxer.finalize();
  return new Blob([target.buffer], { type: "video/mp4" });
}
async function makeRT(plan, W, H, g, ac, mime) {
  const cv = g.canvas, dest = ac.createMediaStreamDestination();
  const stream = cv.captureStream(30); dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 128_000 });
  const parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
  await ac.resume();
  const t0 = ac.currentTime + 0.3;
  for (const s of plan.segs) {
    if (s.buf) { const src = ac.createBufferSource(); src.buffer = s.buf; src.connect(dest); src.start(t0 + s.start + 0.2, 0, s.cut || undefined); }
    if (s.video) { const node = ac.createMediaElementSource(s.video), gn = ac.createGain(); gn.gain.value = 0.7; node.connect(gn).connect(dest); }
  }
  drawFrame(g, W, H, plan, 0);
  rec.start(1000);
  $("vidMsg").textContent = `만드는 중… (영상 길이 ${Math.round(plan.total)}초만큼 걸려요. 화면을 켜 두세요)`;
  await new Promise(done => {
    const tick = () => {
      const t = ac.currentTime - t0;
      for (const s of plan.segs) if (s.video) {
        const on = t >= s.start && t < s.start + s.dur;
        if (on && s.video.paused) { s.video.currentTime = Math.max(0, t - s.start); s.video.play().catch(() => {}); }
        if (!on && !s.video.paused) s.video.pause();
      }
      drawFrame(g, W, H, plan, Math.max(0, t));
      $("vidProg").style.width = Math.min(100, 100 * t / plan.total) + "%";
      if (t >= plan.total + 0.3) return done();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await new Promise(ok => { rec.onstop = ok; rec.stop(); });
  return new Blob(parts, { type: mime.split(";")[0] });
}
async function makeVideo() {
  if (VID.busy) return; vidReset();
  VID.busy = true; $("btnVidMake").disabled = true; $("vidMsg").textContent = "재료를 모으는 중…";
  // 아이폰은 누른 그 순간에 소리를 깨워야 함 (기다린 뒤에는 막힘)
  const ac = new (window.AudioContext || window.webkitAudioContext)(); try { ac.resume(); } catch (x) {}
  let wake; try { wake = await navigator.wakeLock?.request("screen"); } catch (x) {}
  try {
    // 글꼴: 인터넷 없이 열었을 때 한 조각이 실패해도 영상은 계속 (휴대폰 기본 글꼴로)
    for (const f of ['700 40px "Noto Sans KR"', '500 40px "Noto Sans KR"']) { try { await document.fonts.load(f, "가나다발걸음"); } catch (x) {} }
    VID.stage = "plan"; const plan = await buildPlan($("vidDay").value, ac); VID.stage = "make";
    const V = VID.orient === "v", W = V ? 720 : 1280, H = V ? 1280 : 720;
    const cv = $("vidCanvas"); cv.width = W; cv.height = H; cv.classList.remove("hidden");
    const g = cv.getContext("2d");
    const sup = await wcSupport(W, H);
    let blob = null; VID.how = "";
    if (sup) { try { blob = await makeWC(plan, W, H, g, sup, ac); VID.how = "mp4-" + sup.ac.mux; } catch (x) { console.error("vid wc", x); blob = null; } }
    if (!blob) {
      const mime = vidMime();
      if (!mime || !HTMLCanvasElement.prototype.captureStream) throw new Error("이 휴대폰 브라우저에서는 영상 만들기가 아직 안 됩니다.");
      // 실시간 녹화에서는 동영상 조각을 처음부터 다시
      for (const s of plan.segs) if (s.video) { s.video.currentTime = 0; s.video.pause(); }
      blob = await makeRT(plan, W, H, g, ac, mime); VID.how = "rec-" + mime.split(";")[0];
    }
    VID.blob = blob; VID.url = URL.createObjectURL(blob);
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const name = `발걸음이야기_${$("vidDay").value === "all" ? "여행전체" : $("vidDay").value}_${V ? "세로" : "가로"}.${ext}`;
    $("vidPlayer").src = VID.url; $("vidSave").href = VID.url; $("vidSave").download = name; VID.name = name;
    $("vidOut").classList.remove("hidden"); cv.classList.add("hidden");
    $("vidProg").style.width = "100%";
    $("vidMsg").textContent = `다 만들었어요 ✔ (${Math.round(plan.total)}초 · ${VID.how})`;
    $("vidOut").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (x) {
    console.error("vid", VID.stage, x && x.stack || x); $("vidMsg").textContent = "만들지 못했어요: " + (x.message || x);
  } finally {
    VID.busy = false; $("btnVidMake").disabled = false; try { wake?.release(); } catch (x) {} ac.close().catch(() => {});
  }
}
async function shareVideo() {
  if (!VID.blob) return;
  const f = new File([VID.blob], VID.name, { type: VID.blob.type });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: "발걸음 이야기" }); } catch (x) {} }
  else alert("이 휴대폰에서는 바로 보내기가 안 됩니다. 「휴대폰에 저장」 뒤 카카오톡에서 보내 주세요.");
}
// 아이폰: 「휴대폰에 저장」도 공유 창 → 「동영상 저장」(사진 앱에 들어감)
if (IOS) {
  $("vidSave").textContent = "사진 앱에 저장 (공유 → 동영상 저장)";
  $("vidSave").addEventListener("click", ev => { ev.preventDefault(); shareVideo(); });
}

$("btnVideo").onclick = e => { wig(e.currentTarget); setTimeout(openVideo, 250); };
$("btnVidBack").onclick = () => { if (VID.busy && !confirm("영상을 만드는 중입니다. 그만둘까요?")) return; $("viewVideo").classList.add("hidden"); };
$("vidV").onclick = () => { vidOrient("v"); vidReset(); };
$("vidH").onclick = () => { vidOrient("h"); vidReset(); };
$("btnVidPick").onclick = () => { $("vidIn").value = ""; $("vidIn").click(); };
$("vidIn").onchange = () => { VID.picks = [...$("vidIn").files]; vidPicksInfo(); vidReset(); };
$("vidDay").onchange = vidReset;
$("btnVidMake").onclick = makeVideo;
$("btnVidShare").onclick = shareVideo;
