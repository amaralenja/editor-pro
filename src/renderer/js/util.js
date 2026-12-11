/* utilidades gerais */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Math.random().toString(36).slice(2, 10);
const FPS = 30;

function fmt(t) {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}
function fmtShort(t) {
  t = Math.max(0, t || 0);
  if (t < 60) return t.toFixed(1) + 's';
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
}
function fileUrl(p) {
  if (!p) return '';
  return 'file:///' + encodeURI(p.replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F');
}
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
function toast(msg, type = '') {
  const t = h('div', { class: 'toast ' + type }, msg);
  $('#toasts').append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 320); }, type === 'err' ? 5000 : 2600);
}
function setRangeFill(r) {
  const p = ((r.value - r.min) / (r.max - r.min)) * 100;
  r.style.setProperty('--p', p + '%');
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/* ícones próprios do Editor PRO: traço arredondado + preenchimento suave (duotone) */
const I = (p, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ${extra}>${p}</svg>`;
const D = (tone, line) => I(`<g fill="currentColor" stroke="none" opacity=".22">${tone}</g>${line}`);
const ICON = {
  ball: D('<circle cx="12" cy="12" r="9.2"/>', '<circle cx="12" cy="12" r="9.2"/><path d="m12 7.6 3.6 2.6-1.4 4.3H9.8L8.4 10.2z" fill="currentColor"/><path d="M12 2.8v4.8M15.6 10.2l4.9-1.4M14.2 14.5l2.9 4.6M9.8 14.5l-2.9 4.6M8.4 10.2 3.5 8.8"/>'),
  file: D('<path d="M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>', '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M11.5 11v6M8.5 14h6"/>'),
  folder: D('<path d="M3 8h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M3 10h18"/>'),
  save: D('<path d="M7 14h10v7H7z"/>', '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7.5 3v4.5h7V3M7 21v-7h10v7"/>'),
  undo: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: I('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  export: D('<rect x="4" y="13" width="16" height="8" rx="2.5"/>', '<path d="M12 3v11M7.5 7.5 12 3l4.5 4.5"/><path d="M4.5 13v4.5A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5V13"/>'),
  film: D('<rect x="7" y="3" width="10" height="18"/>', '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18M17 3v18M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>'),
  text: D('<rect x="3" y="3" width="18" height="18" rx="4"/>', '<path d="M7.5 8V7h9v1M12 7v10M10 17h4"/><rect x="3" y="3" width="18" height="18" rx="4"/>'),
  tiktok: D('<circle cx="10" cy="15" r="3.5"/>', '<path d="M13.5 3v11.6a3.6 3.6 0 1 1-3.6-3.6"/><path d="M13.5 3c.4 2.9 2.4 4.7 5.3 5"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  upload: D('<path d="M4 15h16v3.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5z"/>', '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15"/>'),
  download: D('<path d="M5 19h14v2H5z"/>', '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>'),
  start: I('<path d="M6 5v14"/><path d="M18 6.5v11a1 1 0 0 1-1.6.8l-7-5.5a1 1 0 0 1 0-1.6l7-5.5a1 1 0 0 1 1.6.8z" fill="currentColor"/>'),
  end: I('<path d="M18 5v14"/><path d="M6 6.5v11a1 1 0 0 0 1.6.8l7-5.5a1 1 0 0 0 0-1.6l-7-5.5A1 1 0 0 0 6 6.5z" fill="currentColor"/>'),
  back: I('<path d="M11 7v10l-7-5zM20 7v10l-7-5z" fill="currentColor"/>'),
  fwd: I('<path d="M13 7v10l7-5zM4 7v10l7-5z" fill="currentColor"/>'),
  play: I('<path d="M7.5 5.3v13.4a1 1 0 0 0 1.5.9l10.6-6.7a1 1 0 0 0 0-1.8L9 4.4a1 1 0 0 0-1.5.9z" fill="currentColor"/>'),
  pause: I('<rect x="6.5" y="5" width="3.6" height="14" rx="1.2" fill="currentColor"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.2" fill="currentColor"/>'),
  scissors: D('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/>', '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.2 15.8M14.5 14.5 20 20M8.2 8.2 12 12"/>'),
  trash: D('<path d="M6 7h12l-1 13H7z"/>', '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>'),
  zoomout: D('<circle cx="11" cy="11" r="7"/>', '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5M8 11h6"/>'),
  zoomin: D('<circle cx="11" cy="11" r="7"/>', '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5M8 11h6M11 8v6"/>'),
  check: I('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  music: D('<circle cx="6.5" cy="17.5" r="3"/><circle cx="17.5" cy="15.5" r="3"/>', '<path d="M9.5 17.5V5.2l11-2.2v12.5"/><circle cx="6.5" cy="17.5" r="3"/><circle cx="17.5" cy="15.5" r="3"/><path d="m9.5 9 11-2.2"/>'),
  image: D('<path d="m3 17 5-5 4 4 3-3 6 6v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="8.5" r="1.8"/><path d="m3 17 5-5 9 9M13 15l2-2 6 6"/>'),
  video: D('<rect x="3" y="6" width="13" height="12" rx="3"/>', '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10.2 4.2-2.6a.6.6 0 0 1 .8.5v7.8a.6.6 0 0 1-.8.5L16 13.8z"/>'),
  x: I('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  volume: D('<path d="M11 5 6.5 9H4v6h2.5L11 19z"/>', '<path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5L11 19z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.2a8.2 8.2 0 0 1 0 11.6"/>'),
  mute: D('<path d="M11 5 6.5 9H4v6h2.5L11 19z"/>', '<path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5L11 19z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
  center: D('<circle cx="12" cy="12" r="4"/>', '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>'),
  gear: D('<circle cx="12" cy="12" r="3.2"/>', '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8 14 5l3-.4.6 2.9 2.6 1.6-1.2 2.9 1.2 2.9-2.6 1.6-.6 2.9-3-.4-2 2.2-2-2.2-3 .4-.6-2.9-2.6-1.6L5 12 3.8 9.1l2.6-1.6.6-2.9 3 .4z"/>'),
  layers: D('<path d="m12 3 9 5-9 5-9-5z"/>', '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5M3 16.5l9 5 9-5"/>'),
  spark: D('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>', '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'),
  script: D('<path d="M6 3h9l4 4v14H6z"/>', '<path d="M6.5 3H15l4 4v12a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M15 3v4h4M8.5 11h7M8.5 14.5h7M8.5 18h4"/>'),
  youtube: D('<rect x="2.5" y="5" width="19" height="14" rx="4.5"/>', '<rect x="2.5" y="5" width="19" height="14" rx="4.5"/><path d="M10.2 9.2v5.6a.4.4 0 0 0 .6.3l4.6-2.8a.4.4 0 0 0 0-.6l-4.6-2.8a.4.4 0 0 0-.6.3z" fill="currentColor"/>'),
  cc: D('<rect x="3" y="5" width="18" height="14" rx="3.5"/>', '<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M10.5 10.2a2.2 2.2 0 1 0 0 3.6M16.5 10.2a2.2 2.2 0 1 0 0 3.6"/>'),
  copy: D('<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/>', '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>'),
  key: D('<circle cx="8" cy="15" r="4.5"/>', '<circle cx="8" cy="15" r="4.5"/><circle cx="8" cy="15" r="1.2" fill="currentColor"/><path d="m11.3 11.7 8.7-8.7M16.5 6.5l2.6 2.6M14.3 8.7l2 2"/>'),
  alert: D('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>', '<path d="M12 9v4.5M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'),
  chart: D('<path d="M4 20V10l5 3 5-6 6 3v10z"/>', '<path d="M3.5 3.5v15A2 2 0 0 0 5.5 20.5h15"/><path d="m7 14 3.5-3.5 3 3 5.5-6"/><circle cx="19" cy="7.5" r="1.4" fill="currentColor"/>'),
  grid: D('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>', '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
  calendar: D('<path d="M3.5 9.5h17v8a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3z"/>', '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><circle cx="8.5" cy="14" r=".9" fill="currentColor"/><circle cx="12" cy="14" r=".9" fill="currentColor"/><circle cx="15.5" cy="14" r=".9" fill="currentColor"/>'),
  clock: D('<circle cx="12" cy="12" r="9"/>', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.3 2"/>'),
  comment: D('<path d="M4 6.5A3.5 3.5 0 0 1 7.5 3h9A3.5 3.5 0 0 1 20 6.5v6a3.5 3.5 0 0 1-3.5 3.5H11l-5 4v-4.2A3.5 3.5 0 0 1 4 12.5z"/>', '<path d="M4 6.5A3.5 3.5 0 0 1 7.5 3h9A3.5 3.5 0 0 1 20 6.5v6a3.5 3.5 0 0 1-3.5 3.5H11l-5 4v-4.2A3.5 3.5 0 0 1 4 12.5z"/><path d="M8.5 8.5h7M8.5 11.5h4"/>'),
  reply: I('<path d="M10 6 4 11.5l6 5.5"/><path d="M4.5 11.5H14a6 6 0 0 1 6 6V19"/>'),
  heart: D('<path d="M12 20s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20z"/>', '<path d="M12 20s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20z"/>'),
  eye: D('<circle cx="12" cy="12" r="3.2"/>', '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3.2"/>'),
  eyeoff: I('<path d="M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-2.9 3.6M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18 12 18a9 9 0 0 0 4.6-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  users: D('<circle cx="9" cy="8" r="3.6"/>', '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M15.5 4.6a3.6 3.6 0 0 1 0 6.8M18 14.2A6.5 6.5 0 0 1 21.5 20"/>'),
  up: I('<path d="M7 17 17 7M9 7h8v8"/>'),
  down: I('<path d="M7 7l10 10M17 9v8H9"/>'),
  refresh: I('<path d="M20 11.5a8 8 0 0 0-14.6-4.4L4 9"/><path d="M4 4.5V9h4.5M4 12.5a8 8 0 0 0 14.6 4.4L20 15"/><path d="M20 19.5V15h-4.5"/>'),
  external: I('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'),
  send: D('<path d="M21 3 3.5 10.5l7 2.9 2.9 7z"/>', '<path d="M21 3 3.5 10.5l7 2.9 2.9 7z"/><path d="M21 3 10.5 13.4"/>'),
  left: I('<path d="m15 5-7 7 7 7"/>'),
  right: I('<path d="m9 5 7 7-7 7"/>'),
  chevdown: I('<path d="m6 9 6 6 6-6"/>'),
  wand: D('<path d="M14.5 5.5 18.5 9.5 8 20l-4-4z"/>', '<path d="m3.5 20.5 11-11M13 8l3 3M17 2.5v3M15.5 4h3M20.5 9v3M19 10.5h3M8 3v2M7 4h2"/>'),
  effects: D('<circle cx="12" cy="12" r="4.5"/>', '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>'),
  sliders: I('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  trophy: D('<path d="M7 4h10v5a5 5 0 0 1-10 0z"/>', '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4.5v1.5A3.5 3.5 0 0 0 8 11M17 6h2.5v1.5A3.5 3.5 0 0 1 16 11M12 14v3.5M8.5 20.5h7M9.5 17.5h5v3h-5z"/>'),
  target: D('<circle cx="12" cy="12" r="9"/>', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>'),
  fire: D('<path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-4.5-4-6-4.5-11-3 1.8-5 4.5-4.8 7.6C8 10.3 7.3 9.4 7 8c-1.5 1.6-1.5 4-1.5 6.5A6.5 6.5 0 0 0 12 21z"/>', '<path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-4.5-4-6-4.5-11-3 1.8-5 4.5-4.8 7.6C8 10.3 7.3 9.4 7 8c-1.5 1.6-1.5 4-1.5 6.5A6.5 6.5 0 0 0 12 21z"/><path d="M12 21a2.8 2.8 0 0 1-2.8-2.8c0-2 1.6-2.7 2.3-4.5 1.6 1 3.3 2.4 3.3 4.5A2.8 2.8 0 0 1 12 21z"/>'),
  share: I('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>'),
  ban: I('<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'),
  home: D('<path d="M4 10.5 12 4l8 6.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>', '<path d="M4 10.5 12 4l8 6.5V19a2 2 0 0 1-2 2h-3.5v-6h-5v6H6a2 2 0 0 1-2-2z"/>'),
  mic: D('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>'),
  chat: D('<path d="M4 5h16v11H9l-5 4z"/>', '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>'),
  stop: D('<rect x="6" y="6" width="12" height="12" rx="2"/>', '<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  palette: D('<circle cx="12" cy="12" r="9"/>', '<path d="M12 3a9 9 0 0 0 0 18c1.3 0 1.8-.9 1.8-1.8 0-1.4-1-1.6-1-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7" r="1.1" fill="currentColor"/><circle cx="15" cy="7.5" r="1.1" fill="currentColor"/>'),
};
function paintIcons(root = document) {
  for (const e of root.querySelectorAll('[data-icon]')) {
    if (e.__iconDone === e.dataset.icon) continue;
    e.__iconDone = e.dataset.icon;
    e.innerHTML = ICON[e.dataset.icon] || '';
  }
}
const icon = (name) => { const s = h('span', { 'data-icon': name }); s.innerHTML = ICON[name] || ''; s.__iconDone = name; return s; };
