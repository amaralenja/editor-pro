/* estado do projeto, histórico (desfazer/refazer) e salvamento automático */
function newProject() {
  return { version: 1, name: 'Projeto sem nome', media: {}, video: [], audio: [], texts: [] };
}

const S = {
  project: newProject(),
  projectPath: null,
  status: {},          // mediaId -> { state: 'loading'|'proxy'|'ready'|'error'|'missing', pct, msg }
  sel: null,           // { type: 'video'|'audio'|'text', id }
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
const clipDur = (c) => c.out - c.in;
function videoLayout() {
  let t = 0;
  return S.project.video.map((c) => { const d = clipDur(c); const r = { clip: c, start: t, dur: d }; t += d; return r; });
}
function totalVideo() { return S.project.video.reduce((a, c) => a + clipDur(c), 0); }
function projectEnd() {
  let e = totalVideo();
  for (const a of S.project.audio) e = Math.max(e, a.start + a.dur);
  for (const t of S.project.texts) e = Math.max(e, t.start + t.dur);
  return e;
}
function findItem(sel) {
  if (!sel) return null;
  const list = sel.type === 'video' ? S.project.video : sel.type === 'audio' ? S.project.audio : S.project.texts;
  return list.find((x) => x.id === sel.id) || null;
}
function listOf(type) { return type === 'video' ? S.project.video : type === 'audio' ? S.project.audio : S.project.texts; }
function isReady(id) { const s = S.status[id]; return !s || s.state === 'ready'; }
function mediaSrc(m) { return m.proxy || m.path; }

/* ---- seleção ---- */
function select(sel) {
  S.sel = sel;
  emit('select');
}

/* ---- histórico ---- */
const HIST = { stack: [], idx: -1 };
function snap() { return JSON.stringify({ video: S.project.video, audio: S.project.audio, texts: S.project.texts }); }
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
  S.project.video = o.video; S.project.audio = o.audio; S.project.texts = o.texts;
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
  })).filter((c) => c.out - c.in > 0.05);
  base.audio = (Array.isArray(p.audio) ? p.audio : []).filter((c) => base.media[c.mediaId]).map((c) => ({
    id: c.id || uid(), mediaId: c.mediaId, lane: c.lane === 1 ? 1 : 0, start: Math.max(0, num(c.start, 0)), in: num(c.in, 0),
    dur: num(c.dur, 1), volume: num(c.volume, 1), fadeIn: num(c.fadeIn, 0), fadeOut: num(c.fadeOut, 0),
  })).filter((c) => c.dur > 0.05);
  base.texts = (Array.isArray(p.texts) ? p.texts : []).map((t) => ({
    id: t.id || uid(), lane: t.lane === 1 ? 1 : 0, start: Math.max(0, num(t.start, 0)), dur: Math.max(0.3, num(t.dur, 3)),
    text: String(t.text ?? 'TEXTO'), style: t.style || 'titulo', size: num(t.size, 96), color: t.color || '', y: num(t.y, 0.2),
  }));
  return base;
}
