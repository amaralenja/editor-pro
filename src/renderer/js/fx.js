/* velocidade, movimento, transições, cortar silêncios e música que abaixa quando tem voz.
   As contas de movimento/transição são as mesmas do main.js (motionFilter), para a prévia bater com o vídeo final. */
const SPEEDS = [[0.5, '0,5x'], [0.75, '0,75x'], [1, '1x'], [1.5, '1,5x'], [2, '2x'], [3, '3x']];
const MOVES = { nenhum: 'Parado', impacto: 'Zoom de impacto', aproximar: 'Aproximar devagar', afastar: 'Afastar devagar' };
const TRANSITIONS = { corte: 'Corte seco', flash: 'Flash', zoom: 'Zoom', chicote: 'Chicote', escuro: 'Do preto' };

const clipSpeed = (c) => (c && c.speed && media(c.mediaId)?.kind === 'video' ? c.speed : 1);

function clipFx(c, t, dur) {
  const ease = (d) => { const p = clamp(t / d, 0, 1); return 1 - (1 - p) ** 2; };
  let z = 1, dx = 0, flash = 0, dark = 0;
  if (c.move === 'aproximar') z *= 1 + 0.15 * Math.min(t / Math.max(0.1, dur), 1);
  else if (c.move === 'afastar') z *= 1.15 - 0.15 * Math.min(t / Math.max(0.1, dur), 1);
  else if (c.move === 'impacto') z *= 1.3 - 0.3 * ease(0.45);
  if (c.trans === 'zoom') z *= 1.45 - 0.45 * ease(0.32);
  if (c.trans === 'chicote') dx = 0.55 * (1 - Math.min(t / 0.26, 1)) ** 2;
  if (c.trans === 'flash') flash = clamp(1 - t / 0.3, 0, 1);
  if (c.trans === 'escuro') dark = clamp(1 - t / 0.35, 0, 1);
  return { z, dx, flash, dark, blur: c.trans === 'chicote' && t < 0.16 };
}

/* ---- onde tem voz ---- */
const Voice = (() => {
  const cache = {}, pending = {};
  let spansKey = null, spansVal = [];

  function levels(m) {
    if (cache[m.id]) return Promise.resolve(cache[m.id]);
    if (!pending[m.id]) {
      pending[m.id] = window.api.audioLevels(m.path).then((r) => {
        delete pending[m.id];
        if (!r.ok) throw new Error(r.error);
        cache[m.id] = r.data;
        spansKey = null;
        return r.data;
      });
    }
    return pending[m.id];
  }

  // trechos com fala dentro do arquivo (em segundos do arquivo)
  function speech(lv) {
    if (lv.__sp) return lv.__sp;
    const db = lv.db, st = lv.step, n = db.length;
    if (!n) return (lv.__sp = []);
    const sorted = [...db].sort((a, b) => a - b);
    const q = (p) => sorted[Math.min(n - 1, Math.floor(p * n))];
    const lo = q(0.15), hi = q(0.95);
    if (hi < -55) return (lv.__sp = []);                 // arquivo praticamente mudo
    if (hi - lo < 8) return (lv.__sp = [[0, n * st]]);    // som contínuo, sem pausas claras
    const th = Math.max(-55, lo + (hi - lo) * 0.35);
    let runs = [], s = -1;
    for (let i = 0; i <= n; i++) {
      const on = i < n && db[i] > th;
      if (on && s < 0) s = i;
      if (!on && s >= 0) { runs.push([s * st, i * st]); s = -1; }
    }
    // pausas curtas (respiro entre palavras) continuam sendo fala
    const merged = [];
    for (const r of runs) {
      const last = merged[merged.length - 1];
      if (last && r[0] - last[1] < 0.3) last[1] = r[1]; else merged.push([...r]);
    }
    return (lv.__sp = merged.filter((r) => r[1] - r[0] >= 0.12));
  }

  // fontes de voz: som dos clipes de vídeo e áudios que não são música
  function voiceSources() {
    const out = [];
    for (const r of videoLayout()) {
      const m = media(r.clip.mediaId);
      if (m && m.kind === 'video' && m.hasAudio && (r.clip.volume ?? 1) > 0) out.push({ m, in: r.clip.in, start: r.start, dur: r.dur, sp: clipSpeed(r.clip) });
    }
    for (const a of S.project.audio) {
      const m = media(a.mediaId);
      if (m && !a.duck && !a.sfx && (a.volume ?? 1) > 0) out.push({ m, in: a.in, start: a.start, dur: a.dur, sp: 1 });
    }
    return out;
  }
  async function ensure() {
    let bad = 0;
    for (const s of voiceSources()) { try { await levels(s.m); } catch { bad++; } }
    return bad;
  }
  // trechos com voz na linha do tempo
  function timelineSpans() {
    const key = Object.keys(cache).length + '|' + totalVideo();
    if (key === spansKey) return spansVal;
    const all = [];
    for (const s of voiceSources()) {
      const lv = cache[s.m.id];
      if (!lv) continue;
      const a = s.in, b = s.in + s.dur * s.sp;
      for (const [x, y] of speech(lv)) {
        if (y <= a || x >= b) continue;
        all.push([s.start + (Math.max(x, a) - a) / s.sp, s.start + (Math.min(y, b) - a) / s.sp]);
      }
    }
    all.sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const r of all) {
      const last = merged[merged.length - 1];
      if (last && r[0] - last[1] < 0.5) last[1] = Math.max(last[1], r[1]); else merged.push([...r]);
    }
    spansKey = key; spansVal = merged;
    return merged;
  }
  // trechos com voz relativos ao começo de uma música
  function spansFor(a) {
    return timelineSpans().map(([s, e]) => [s - a.start, e - a.start]).filter(([s, e]) => e > 0 && s < a.dur);
  }
  // mesma curva do main.js (duckExpr)
  function gainAt(a, t) {
    const u = t - a.start, lvl = a.duckLevel ?? 0.25;
    let m = 0;
    for (const [s, e] of spansFor(a)) {
      if (u < s - 0.15) break;
      m = Math.max(m, clamp(Math.min((u - (s - 0.15)) / 0.15, (e + 0.35 - u) / 0.35), 0, 1));
      if (m >= 1) break;
    }
    return 1 - (1 - lvl) * m;
  }
  on('change', () => { spansKey = null; });
  return { levels, speech, ensure, spansFor, gainAt, has: (id) => !!cache[id] };
})();

/* ---- cortar silêncios ---- */
const SilenceCut = (() => {
  // pedaços com fala entre a e b (com uma folga para não comer o começo/fim das palavras)
  function keep(spans, a, b) {
    const out = [];
    for (const [x, y] of spans) {
      const s = Math.max(a, x - 0.08), e = Math.min(b, y + 0.15);
      if (e - s < 0.15) continue;
      const last = out[out.length - 1];
      if (last && s <= last[1] + 0.05) last[1] = Math.max(last[1], e); else out.push([s, e]);
    }
    return out;
  }
  async function cutVideo(clips) {
    let saved = 0, n = 0, noVoice = 0;
    for (const c of clips) {
      const m = media(c.mediaId);
      if (!m || m.kind !== 'video' || !m.hasAudio || !isReady(c.mediaId)) continue;
      const lv = await Voice.levels(m);
      const segs = keep(Voice.speech(lv), c.in, c.out);
      if (!segs.length) { noVoice++; continue; }
      const kept = segs.reduce((s, [a, b]) => s + b - a, 0);
      if (c.out - c.in - kept < 0.2) continue;
      const sp = clipSpeed(c);
      saved += (c.out - c.in - kept) / sp;
      n++;
      const parts = segs.map(([a, b], i) => ({ ...c, id: i ? uid() : c.id, in: a, out: b,
        trans: i ? 'corte' : c.trans, move: i && c.move === 'impacto' ? 'nenhum' : c.move }));
      S.project.video.splice(S.project.video.indexOf(c), 1, ...parts);
    }
    return { saved, n, noVoice };
  }
  async function cutAudio(a) {
    const m = media(a.mediaId);
    const lv = await Voice.levels(m);
    const segs = keep(Voice.speech(lv), a.in, a.in + a.dur);
    if (!segs.length) return { saved: 0, n: 0, noVoice: 1 };
    const kept = segs.reduce((s, [x, y]) => s + y - x, 0);
    if (a.dur - kept < 0.2) return { saved: 0, n: 0, noVoice: 0 };
    let at = a.start;
    const parts = segs.map(([x, y], i) => {
      const p = { ...a, id: i ? uid() : a.id, start: at, in: x, dur: y - x, fadeIn: i ? 0 : a.fadeIn, fadeOut: i === segs.length - 1 ? a.fadeOut : 0 };
      at += y - x;
      return p;
    });
    S.project.audio.splice(S.project.audio.indexOf(a), 1, ...parts);
    return { saved: a.dur - kept, n: 1, noVoice: 0 };
  }
  async function run(fn, btn) {
    const lbl = btn && btn.lastChild;
    const old = lbl && lbl.textContent;
    if (btn) { btn.disabled = true; lbl.textContent = 'Ouvindo o áudio…'; }
    try {
      const r = await fn();
      if (r.n) {
        commit(); Preview.refresh();
        const hasCaps = S.project.texts.some((t) => t.auto);
        toast(`Pronto: ${r.saved.toFixed(1)}s de silêncio cortados${hasCaps ? '. Gere as legendas de novo para acompanhar' : ''}`, 'ok');
      } else if (r.noVoice) toast('Não achei fala neste trecho (está mudo?)', 'err');
      else toast('Não tem silêncio para cortar aqui', 'ok');
    } catch (e) { toast(e.message || String(e), 'err'); }
    finally { if (btn) { btn.disabled = false; lbl.textContent = old; } }
  }
  return {
    clip: (c, btn) => run(() => cutVideo([c]), btn),
    all: (btn) => run(() => cutVideo([...S.project.video]), btn),
    audio: (a, btn) => run(() => cutAudio(a), btn),
    raw: (a) => cutAudio(a),
  };
})();
