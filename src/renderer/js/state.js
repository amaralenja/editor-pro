/* estado do projeto, histórico (desfazer/refazer) e salvamento automático */
function newProject() {
  return { version: 2, name: 'Projeto sem nome', media: {}, video: [], audio: [], texts: [], overlays: [], tracks: { text: 2, overlay: 1, audio: 2 }, transcript: null, script: null, post: null, cover: null };
}

const S = {
  project: newProject(),
  projectPath: null,
  status: {},          // mediaId -> { state: 'loading'|'proxy'|'ready'|'error'|'missing', pct, msg }
  sel: null,           // { type: 'video'|'audio'|'text'|'overlay', id }
  playhead: 0,
  pps: 60,             // pixels por segundo
  snap: true,
};

/* ---- eventos ---- */
const BUS = {};
function on(ev, fn) { (BUS[ev] = BUS[ev] || []).push(fn); }
function emit(ev, data) { (BUS[ev] || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); }

/* ---- consultas ---- */
const media = (id) => S.project.media[id];
const clipDur = (c) => (c.out - c.in) / clipSpeed(c);
function videoLayout() {
  let t = 0;
  return S.project.video.map((c) => { const d = clipDur(c); const r = { clip: c, start: t, dur: d }; t += d; return r; });
}
function totalVideo() { return S.project.video.reduce((a, c) => a + clipDur(c), 0); }
function projectEnd() {
  let e = totalVideo();
  for (const a of S.project.audio) e = Math.max(e, a.start + a.dur);
  for (const t of S.project.texts) e = Math.max(e, t.start + t.dur);
  for (const o of S.project.overlays) e = Math.max(e, o.start + o.dur);
  return e;
}
function findItem(sel) {
  if (!sel) return null;
  return listOf(sel.type).find((x) => x.id === sel.id) || null;
}
function listOf(type) { return { video: S.project.video, audio: S.project.audio, overlay: S.project.overlays }[type] || S.project.texts; }
function isReady(id) { const s = S.status[id]; return !s || s.state === 'ready'; }
function mediaSrc(m) { return m.proxy || m.path; }

/* ---- seleção ---- */
function select(sel) {
  S.sel = sel;
  emit('select');
}

/* ---- histórico ---- */
const HIST = { stack: [], idx: -1 };
function snap() { const p = S.project; return JSON.stringify({ video: p.video, audio: p.audio, texts: p.texts, overlays: p.overlays, tracks: p.tracks }); }
function resetHistory() { HIST.stack = [snap()]; HIST.idx = 0; emit('history'); }
function commit() {
  const s = snap();
  if (HIST.stack[HIST.idx] === s) { emit('change'); return; }
  HIST.stack = HIST.stack.slice(0, HIST.idx + 1);
  HIST.stack.push(s);
  if (HIST.stack.length > 100) HIST.stack.shift();
  HIST.idx = HIST.stack.length - 1;
  emit('change');
  emit('history');
  autosave();
}
function restore(s) {
  const o = JSON.parse(s);
  S.project.video = o.video; S.project.audio = o.audio; S.project.texts = o.texts; S.project.overlays = o.overlays || []; S.project.tracks = o.tracks || S.project.tracks;
  if (S.sel && !findItem(S.sel)) S.sel = null;
  emit('change'); emit('select'); emit('history'); autosave();
}
function undo() { if (HIST.idx > 0) { HIST.idx--; restore(HIST.stack[HIST.idx]); } }
function redo() { if (HIST.idx < HIST.stack.length - 1) { HIST.idx++; restore(HIST.stack[HIST.idx]); } }
const canUndo = () => HIST.idx > 0;
const canRedo = () => HIST.idx < HIST.stack.length - 1;

/* ---- salvar ---- */
function serialize() {
  const p = JSON.parse(JSON.stringify(S.project));
  return JSON.stringify(p);
}
const autosave = debounce(() => {
  window.api.autosaveWrite(JSON.stringify({ project: JSON.parse(serialize()), projectPath: S.projectPath }));
}, 700);

function sanitizeProject(p) {
  const base = newProject();
  if (!p || typeof p !== 'object') return base;
  base.name = typeof p.name === 'string' ? p.name : base.name;
  base.media = p.media && typeof p.media === 'object' ? p.media : {};
  const num = (v, d) => (Number.isFinite(+v) ? +v : d);
  base.video = (Array.isArray(p.video) ? p.video : []).filter((c) => base.media[c.mediaId]).map((c) => ({
    id: c.id || uid(), mediaId: c.mediaId, in: num(c.in, 0), out: num(c.out, 3), fit: c.fit === 'cover' ? 'cover' : 'blur',
    zoom: num(c.zoom, 1), posX: num(c.posX, 0), posY: num(c.posY, 0), volume: num(c.volume, 1),
    speed: clamp(num(c.speed, 1), 0.25, 4), move: MOVES[c.move] ? c.move : 'nenhum', trans: TRANSITIONS[c.trans] ? c.trans : 'corte',
    filter: FILTERS[c.filter] ? c.filter : 'nenhum',
    adj: { b: clamp(num(c.adj?.b, 0), -0.5, 0.5), c: clamp(num(c.adj?.c, 0), -0.7, 1), s: clamp(num(c.adj?.s, 0), -1, 1.5), w: clamp(num(c.adj?.w, 0), -1, 1), v: clamp(num(c.adj?.v, 0), 0, 1) },
  })).filter((c) => c.out - c.in > 0.05);
  const tr = p.tracks || {};
  base.tracks = { text: clamp(Math.round(num(tr.text, 2)), 1, 12), overlay: clamp(Math.round(num(tr.overlay, 1)), 1, 8), audio: clamp(Math.round(num(tr.audio, 2)), 1, 8) };
  const lane = (v, kind) => clamp(Math.round(num(v, 0)), 0, 11);
  base.audio = (Array.isArray(p.audio) ? p.audio : []).filter((c) => base.media[c.mediaId]).map((c) => ({
    id: c.id || uid(), mediaId: c.mediaId, lane: lane(c.lane), start: Math.max(0, num(c.start, 0)), in: num(c.in, 0),
    dur: num(c.dur, 1), volume: num(c.volume, 1), fadeIn: num(c.fadeIn, 0), fadeOut: num(c.fadeOut, 0),
    sfx: !!c.sfx, duck: !!c.duck, duckLevel: clamp(num(c.duckLevel, 0.25), 0.05, 0.9),
  })).filter((c) => c.dur > 0.05);
  base.texts = (Array.isArray(p.texts) ? p.texts : []).map((t) => ({
    id: t.id || uid(), lane: lane(t.lane), start: Math.max(0, num(t.start, 0)), dur: Math.max(0.1, num(t.dur, 3)),
    text: String(t.text ?? 'TEXTO'), style: TEXT_STYLES[t.style] ? t.style : 'titulo', size: num(t.size, 96), color: t.color || '',
    x: num(t.x, 0.5), y: num(t.y, 0.2), auto: !!t.auto,
    anim: TEXT_ANIMS[t.anim] ? t.anim : 'nenhum', hl: typeof t.hl === 'string' ? t.hl : '',
    words: Array.isArray(t.words) ? t.words.filter((w) => w && Number.isFinite(+w.t0)).map((w) => ({ t0: +w.t0, t1: num(w.t1, +w.t0) })) : undefined,
  }));
  base.overlays = (Array.isArray(p.overlays) ? p.overlays : []).filter((c) => base.media[c.mediaId]).map((c) => ({
    id: c.id || uid(), mediaId: c.mediaId, lane: lane(c.lane), start: Math.max(0, num(c.start, 0)), in: Math.max(0, num(c.in, 0)),
    dur: num(c.dur, 3), x: num(c.x, 0.5), y: num(c.y, 0.5), scale: clamp(num(c.scale, 0.5), 0.05, 3), volume: num(c.volume, 1),
  })).filter((c) => c.dur > 0.05);
  // garante trilhas suficientes para o que já existe
  for (const [k, list] of [['text', base.texts], ['overlay', base.overlays], ['audio', base.audio]])
    for (const it of list) base.tracks[k] = Math.max(base.tracks[k], it.lane + 1);
  base.transcript = Array.isArray(p.transcript) ? p.transcript : null;
  base.script = p.script && typeof p.script === 'object' ? p.script : null;
  base.post = p.post && typeof p.post === 'object' ? p.post : null;
  base.cover = p.cover && typeof p.cover === 'object' && base.media[p.cover.png] ? p.cover : null;
  return base;
}
