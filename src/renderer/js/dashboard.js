/* Painel do canal: métricas do YouTube que a Zernio entrega (inscritos, visualizações, vídeos) */
const Dashboard = (() => {
  const root = $('#dash'), body = $('#dashBody'), chanBox = $('#dashChan');
  let days = 28, accountId = null, chans = null, loading = false;

  const nf = new Intl.NumberFormat('pt-BR');
  const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const fmtN = (v) => (v == null ? '—' : nf.format(Math.round(v)));
  const fmtC = (v) => compact.format(v);
  const fmtD = (s) => { const [y, m, d] = s.split('-'); return `${d}/${m}`; };
  const fmtDL = (s) => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

  function niceMax(v) {
    if (v <= 0) return 1;
    const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }

  /* gráfico simples em SVG: linha (inscritos) ou barras (visualizações), com dica ao passar o mouse */
  function chart({ data, kind, color, tip, minZero = true }) {
    const wrap = h('div', { class: 'chart' });
    let lastW = 0;
    const draw = () => {
    const W = Math.max(240, Math.round(wrap.clientWidth || 640)), H = 220, L = 44, R = 10, T = 10, B = 24;
    if (W === lastW) return;
    lastW = W;
    wrap.innerHTML = '';
    const vals = data.map((d) => d.value);
    let lo = minZero ? 0 : Math.min(...vals), hi = Math.max(...vals);
    if (!minZero) { const pad = Math.max(1, (hi - lo) * 0.15); lo = Math.max(0, Math.floor(lo - pad)); hi = hi + pad; }
    const top = minZero ? niceMax(hi) : hi;
    const span = top - lo || 1;
    const x = (i) => L + (data.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (data.length - 1));
    const bw = Math.max(2, Math.min(28, (W - L - R) / data.length - 2));
    const xb = (i) => L + (i + 0.5) * ((W - L - R) / data.length);
    const y = (v) => T + (1 - (v - lo) / span) * (H - T - B);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const g = svgEl('g', { class: 'grid' }), ax = svgEl('g', { class: 'axis' });
    for (let k = 0; k <= 4; k++) {
      const v = lo + (span * k) / 4, yy = y(v);
      g.append(svgEl('line', { x1: L, x2: W - R, y1: yy, y2: yy }));
      const t = svgEl('text', { x: L - 6, y: yy + 3.5, 'text-anchor': 'end' }); t.textContent = fmtC(v); ax.append(t);
    }
    const step = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(W / 90))));
    data.forEach((d, i) => {
      if (i % step && i !== data.length - 1) return;
      const t = svgEl('text', { x: kind === 'bar' ? xb(i) : x(i), y: H - 6, 'text-anchor': 'middle' }); t.textContent = d.label; ax.append(t);
    });
    svg.append(g, ax);
    if (kind === 'line') {
      svg.append(svgEl('path', { d: data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join(''), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
    } else {
      const base = y(lo);
      data.forEach((d, i) => {
        if (!d.value) return;
        const yy = y(d.value), hgt = Math.max(1, base - yy), r = Math.min(4, bw / 2, hgt);
        const x0 = xb(i) - bw / 2;
        svg.append(svgEl('path', { d: `M${x0},${base}V${yy + r}Q${x0},${yy} ${x0 + r},${yy}H${x0 + bw - r}Q${x0 + bw},${yy} ${x0 + bw},${yy + r}V${base}Z`, fill: color }));
      });
    }
    const cross = svgEl('line', { y1: T, y2: H - B, stroke: 'var(--muted)', 'stroke-width': 1, 'stroke-dasharray': '3 3', visibility: 'hidden', 'vector-effect': 'non-scaling-stroke' });
    const dot = svgEl('circle', { r: 4.5, fill: color, stroke: 'var(--panel)', 'stroke-width': 2, visibility: 'hidden' });
    svg.append(cross, dot);
    const tipEl = h('div', { class: 'chart-tip', hidden: true });
    wrap.append(svg, tipEl);
    wrap.onpointermove = (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = kind === 'bar' ? clamp(Math.floor(((px - L) / (W - L - R)) * data.length), 0, data.length - 1)
        : clamp(Math.round(((px - L) / (W - L - R)) * (data.length - 1)), 0, data.length - 1);
      const d = data[i], cx = kind === 'bar' ? xb(i) : x(i), cy = y(d.value);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      if (kind === 'line') { dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible'); }
      tipEl.hidden = false; tipEl.innerHTML = '';
      tipEl.append(...tip(d));
      tipEl.style.left = (cx / W) * r.width + 'px';
      tipEl.style.top = (cy / H) * r.height + 'px';
    };
    wrap.onpointerleave = () => { tipEl.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
    };
    requestAnimationFrame(draw);
    new ResizeObserver(debounce(draw, 80)).observe(wrap);
    return wrap;
  }

  /* soma as visualizações por dia (ou semana, em períodos longos) de publicação */
  function viewsByDay(videos, from, to, d) {
    const week = d > 90;
    const buckets = new Map();
    const key = (s) => {
      if (!week) return s;
      const dt = new Date(s + 'T12:00:00'); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
      return dt.toISOString().slice(0, 10);
    };
    for (let t = new Date(from + 'T12:00:00'); t <= new Date(to + 'T12:00:00'); t.setDate(t.getDate() + 1)) {
      const k = key(t.toISOString().slice(0, 10));
      if (!buckets.has(k)) buckets.set(k, { date: k, value: 0, n: 0 });
    }
    for (const v of videos) { const b = buckets.get(key(v.publishedAt)); if (b) { b.value += v.views; b.n++; } }
    return { week, rows: [...buckets.values()].map((b) => ({ ...b, label: fmtD(b.date) })) };
  }

  function kpi(label, value, sub, cls = '') { return h('div', { class: 'kpi' }, h('span', {}, label), h('b', {}, value), sub ? h('small', { class: cls }, sub) : null); }

  function renderData(d) {
    body.innerHTML = '';
    for (const w of d.warnings || []) body.append(h('div', { class: 'dash-warn' }, '⚠ ' + w));
    const vids = d.videos.filter((v) => v.publishedAt >= d.from && v.publishedAt <= d.to);
    const fol = d.followers;
    const subsNow = d.channel?.followers ?? (fol.length ? fol[fol.length - 1].value : null);
    const gained = fol.length >= 2 ? fol[fol.length - 1].value - fol[0].value : null;
    const views = vids.reduce((a, v) => a + v.views, 0);
    const eng = vids.reduce((a, v) => a + v.likes + v.comments + v.shares, 0);
    body.append(h('div', { class: 'kpis' },
      kpi('Inscritos', fmtN(subsNow), gained == null ? 'crescimento aparece em alguns dias' : `${gained >= 0 ? '+' : ''}${fmtN(gained)} no período`, gained == null ? '' : gained >= 0 ? 'up' : 'down'),
      kpi('Visualizações', fmtN(views), 'dos vídeos publicados no período'),
      kpi('Vídeos publicados', fmtN(vids.length), vids.length ? `média de ${fmtN(views / vids.length)} views por vídeo` : ''),
      kpi('Engajamento', views ? (eng / views * 100).toFixed(1).replace('.', ',') + '%' : '—', `${fmtN(eng)} curtidas, comentários e compartilhamentos`)));

    const grid = h('div', { class: 'dgrid' });
    const subsCard = h('div', { class: 'card' }, h('h3', {}, 'Inscritos por dia'), h('p', { class: 'sub' }, `${fmtDL(d.from)} a ${fmtDL(d.to)}`));
    if (fol.length >= 2) subsCard.append(chart({ data: fol.map((r) => ({ ...r, label: fmtD(r.date) })), kind: 'line', color: '#22c55e', minZero: false, tip: (r) => [h('b', {}, fmtN(r.value) + ' inscritos'), h('small', {}, fmtDL(r.date))] }));
    else subsCard.append(h('div', { class: 'chart' }, h('div', { class: 'chart-empty' }, 'A Zernio atualiza os inscritos uma vez por dia. O gráfico aparece depois de alguns dias de canal conectado.')));
    const top = [...vids].sort((a, b) => b.views - a.views)[0];
    const topCard = h('div', { class: 'card' }, h('h3', {}, 'Vídeo que mais viralizou'), h('p', { class: 'sub' }, 'no período escolhido'));
    if (top) {
      const th = h('div', { class: 'th' }); if (top.thumb) th.style.backgroundImage = `url("${top.thumb}")`;
      topCard.append(h('div', { class: 'top-vid' }, th, h('div', {},
        h('h4', {}, top.title), h('div', { class: 'big' }, fmtN(top.views)), h('div', { class: 'muted' }, 'visualizações'),
        h('div', { class: 'stats-row', style: { marginTop: '8px' } }, h('span', {}, '❤ ' + fmtN(top.likes)), h('span', {}, '💬 ' + fmtN(top.comments)), h('span', {}, '↗ ' + fmtN(top.shares))),
        h('div', { class: 'muted', style: { marginTop: '6px', fontSize: '12px' } }, 'Publicado em ' + fmtDL(top.publishedAt)),
        top.url ? h('button', { class: 'btn-ghost', style: { marginTop: '10px' }, onclick: () => window.api.openExternal(top.url) }, icon('youtube'), 'Abrir no YouTube') : null)));
    } else topCard.append(h('div', { class: 'chart-empty', style: { height: '160px' } }, 'Nenhum vídeo publicado nesse período.'));
    grid.append(subsCard, topCard);
    body.append(grid);

    const vb = viewsByDay(vids, d.from, d.to, d.days);
    const viewsCard = h('div', { class: 'card' }, h('h3', {}, `Visualizações por ${vb.week ? 'semana' : 'dia'} de publicação`), h('p', { class: 'sub' }, 'Soma das visualizações de cada vídeo, no dia em que ele foi publicado'));
    if (vids.length) viewsCard.append(chart({ data: vb.rows, kind: 'bar', color: '#38bdf8', tip: (r) => [h('b', {}, fmtN(r.value) + ' visualizações'), h('small', {}, `${vb.week ? 'semana de ' : ''}${fmtDL(r.date)} · ${r.n} vídeo${r.n === 1 ? '' : 's'}`)] }));
    else viewsCard.append(h('div', { class: 'chart' }, h('div', { class: 'chart-empty' }, 'Sem vídeos nesse período.')));
    body.append(viewsCard);

    const list = [...vids].sort((a, b) => b.views - a.views).slice(0, 15);
    if (list.length) {
      const max = list[0].views || 1;
      const tb = h('table', { class: 'vtable' }, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Vídeo'), h('th', {}, 'Publicado'), h('th', { class: 'n' }, 'Visualizações'), h('th', { style: { width: '18%' } }), h('th', { class: 'n' }, 'Curtidas'), h('th', { class: 'n' }, 'Comentários'))));
      const tbody = h('tbody');
      list.forEach((v, i) => tbody.append(h('tr', {},
        h('td', {}, String(i + 1)),
        h('td', {}, v.url ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); window.api.openExternal(v.url); } }, v.title) : v.title),
        h('td', {}, fmtD(v.publishedAt)),
        h('td', { class: 'n' }, fmtN(v.views)),
        h('td', {}, h('div', { class: 'vbar', style: { width: (v.views / max) * 100 + '%' } })),
        h('td', { class: 'n' }, fmtN(v.likes)),
        h('td', { class: 'n' }, fmtN(v.comments)))));
      tb.append(tbody);
      body.append(h('div', { class: 'card' }, h('h3', {}, 'Vídeos com mais visualizações'), tb));
    }
  }

  function empty(title, text, btnText, fn) {
    body.innerHTML = '';
    body.append(h('div', { class: 'dash-empty' }, icon('youtube'), h('b', {}, title), h('span', {}, text), btnText ? h('button', { class: 'btn-primary', onclick: fn }, btnText) : null));
  }

  function renderChan() {
    chanBox.innerHTML = '';
    const c = chans?.list.find((x) => x.id === accountId);
    if (!c) { chanBox.append(h('b', {}, 'Painel do canal')); return; }
    if (c.picture) chanBox.append(h('img', { src: c.picture }));
    if (chans.list.length > 1) {
      const sel = h('select', { class: 'input' });
      for (const x of chans.list) sel.append(h('option', { value: x.id, selected: x.id === accountId }, x.name));
      sel.addEventListener('change', () => { accountId = sel.value; renderChan(); load(); });
      chanBox.append(sel);
    } else chanBox.append(h('b', {}, c.name));
  }

  async function load() {
    if (loading) return;
    loading = true;
    body.innerHTML = '';
    body.append(h('div', { class: 'dash-empty' }, h('span', {}, 'Carregando métricas…')));
    const r = await window.api.ytDashboard({ accountId, days });
    loading = false;
    if (!r.ok) return empty('Não deu para carregar as métricas', r.error, 'Tentar de novo', load);
    renderData(r.data);
  }

  async function open() {
    root.hidden = false;
    const st = await Settings.get();
    if (!st.zernio) { chanBox.innerHTML = ''; return empty('Conecte seu canal', 'Coloque a chave da Zernio e conecte o canal do YouTube para ver inscritos, visualizações e os vídeos que mais viralizaram.', 'Abrir Configurações', () => { close(); Settings.open(); }); }
    const r = await window.api.ytChannels();
    if (!r.ok) return empty('Não deu para falar com a Zernio', r.error, 'Tentar de novo', open);
    chans = r.data;
    if (!chans.list.length) return empty('Nenhum canal conectado', 'Conecte o canal do YouTube em Configurações.', 'Abrir Configurações', () => { close(); Settings.open(); });
    if (!accountId || !chans.list.some((c) => c.id === accountId)) accountId = chans.selected || chans.list[0].id;
    renderChan();
    load();
  }
  function close() { root.hidden = true; }

  $$('#dashRange button').forEach((b) => b.addEventListener('click', () => {
    days = +b.dataset.d;
    $$('#dashRange button').forEach((x) => x.classList.toggle('on', x === b));
    if (accountId) load();
  }));
  $('#dashReload').addEventListener('click', () => (accountId ? load() : open()));
  $('#dashClose').addEventListener('click', close);
  $('#btnDash').addEventListener('click', open);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) close(); });
  return { open, close, chart, viewsByDay, renderData };
})();
