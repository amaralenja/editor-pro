/* painéis: biblioteca de mídia, textos, TikTok e propriedades */

/* ---------- importar ---------- */
const Library = (() => {
  const grid = $('#mediaGrid');

  async function importPaths(paths) {
    const added = [];
    for (const p of paths) {
      if (!p) continue;
      const exists = Object.values(S.project.media).find((m) => m.path.toLowerCase() === p.toLowerCase());
      if (exists) { added.push(exists); continue; }
      const id = uid();
      const m = { id, path: p, name: p.split(/[\\/]/).pop(), kind: 'video', duration: 0, width: 0, height: 0, hasAudio: false };
      S.project.media[id] = m;
      S.status[id] = { state: 'loading' };
      added.push(m);
    }
    render();
    for (const m of added) if (S.status[m.id]?.state === 'loading') await loadOne(m);
    autosave();
    return added;
  }

  async function loadOne(m) {
    const r = await window.api.probe(m.path);
    if (!r.ok) {
      S.status[m.id] = { state: 'error', msg: r.error };
      render();
      toast(`${m.name}: ${r.error}`, 'err');
      return;
    }
    const info = r.data;
    Object.assign(m, {
      kind: info.kind, duration: info.duration, width: info.width, height: info.height, hasAudio: info.hasAudio,
      thumb: info.thumb, wave: info.wave, proxy: info.proxy || null, key: info.key,
    });
    if (info.needsProxy) {
      S.status[m.id] = { state: 'proxy', pct: 0 };
      render();
      const pr = await window.api.makeProxy(info);
      if (!pr.ok) { S.status[m.id] = { state: 'error', msg: pr.error }; toast(`${m.name}: ${pr.error}`, 'err'); render(); return; }
      m.proxy = pr.data;
    }
    S.status[m.id] = { state: 'ready' };
    render();
    emit('change');
    Preview.refresh();
  }

  window.api.onProxyProgress(({ path, pct }) => {
    const m = Object.values(S.project.media).find((x) => x.path === path);
    if (!m || !S.status[m.id]) return;
    S.status[m.id].pct = pct;
    const card = grid.querySelector(`[data-id="${m.id}"] .bar i`);
    if (card) card.style.width = pct + '%';
    const lbl = grid.querySelector(`[data-id="${m.id}"] .state span`);
    if (lbl) lbl.textContent = `Otimizando ${Math.round(pct)}%`;
  });

  function removeMedia(m) {
    const used = [S.project.video, S.project.audio, S.project.overlays].some((l) => l.some((c) => c.mediaId === m.id));
    if (used && !confirm(`"${m.name}" está na linha do tempo. Remover da biblioteca e da linha do tempo?`)) return;
    Preview.release(m.id);
    S.project.video = S.project.video.filter((c) => c.mediaId !== m.id);
    S.project.audio = S.project.audio.filter((a) => a.mediaId !== m.id);
    S.project.overlays = S.project.overlays.filter((a) => a.mediaId !== m.id);
    delete S.project.media[m.id];
    delete S.status[m.id];
    if (S.sel && !findItem(S.sel)) S.sel = null;
    render();
    commit(); emit('select');
  }

  function quickAdd(m) {
    if (m.kind === 'audio') Actions.addAudio(m, 0);
    else Actions.addVideo(m);
  }

  function render() {
    grid.innerHTML = '';
    const list = Object.values(S.project.media);
    $('#emptyMedia').hidden = list.length > 0;
    for (const m of list) {
      const st = S.status[m.id] || { state: 'ready' };
      const kindIcon = m.kind === 'audio' ? 'music' : m.kind === 'image' ? 'image' : 'video';
      const thumb = h('div', { class: 'thumb' },
        h('span', { class: 'kind' }, icon(kindIcon)),
        m.kind !== 'image' && m.duration ? h('span', { class: 'badge' }, fmtShort(m.duration)) : null);
      const img = m.kind === 'audio' ? m.wave : m.thumb;
      if (img) thumb.style.backgroundImage = `url("${fileUrl(img)}")`;
      const card = h('div', { class: `mcard ${m.kind}${st.state !== 'ready' ? ' busy' : ''}${st.state === 'error' || st.state === 'missing' ? ' error' : ''}`, 'data-id': m.id, title: m.path },
        thumb, h('div', { class: 'name' }, m.name));
      if (st.state === 'ready') {
        const add = h('button', { class: 'add', title: m.kind === 'audio' ? 'Colocar na trilha de áudio' : 'Colocar no fim da linha do tempo' }, icon('plus'));
        add.addEventListener('pointerdown', (e) => e.stopPropagation());
        add.addEventListener('click', (e) => { e.stopPropagation(); quickAdd(m); });
        card.append(add);
        card.addEventListener('dblclick', () => quickAdd(m));
        card.addEventListener('pointerdown', (e) => startDrag(e, m));
      }
      const del = h('button', { class: 'del', title: 'Remover da biblioteca' }, icon('x'));
      del.addEventListener('pointerdown', (e) => e.stopPropagation());
      del.addEventListener('click', (e) => { e.stopPropagation(); removeMedia(m); });
      card.append(del);
      if (st.state === 'loading') thumb.append(h('div', { class: 'state' }, h('span', {}, 'Lendo arquivo…')));
      if (st.state === 'proxy') thumb.append(h('div', { class: 'state' }, h('span', {}, `Otimizando ${Math.round(st.pct || 0)}%`), h('div', { class: 'bar' }, h('i', { style: { width: (st.pct || 0) + '%' } }))));
      if (st.state === 'error') thumb.append(h('div', { class: 'state' }, icon('alert'), h('span', {}, st.msg || 'Erro')));
      if (st.state === 'missing') thumb.append(h('div', { class: 'state' }, icon('alert'), h('span', {}, 'Arquivo não encontrado')));
      grid.append(card);
    }
  }

  /* arrastar da biblioteca para a linha do tempo */
  function startDrag(e, m) {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY;
    let ghost = null;
    const move = (ev) => {
      if (!ghost) {
        if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 6) return;
        ghost = h('div', { class: 'drag-ghost' }, m.name);
        document.body.append(ghost);
      }
      ghost.style.left = ev.clientX + 'px';
      ghost.style.top = ev.clientY + 'px';
      Timeline.dragOver(ev.clientX, ev.clientY, m);
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (ghost) { ghost.remove(); if (!Timeline.drop(ev.clientX, ev.clientY, m)) Timeline.dragEnd(); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  async function checkMissing() {
    const list = Object.values(S.project.media);
    if (!list.length) return;
    const r = await window.api.exists(list.map((m) => m.path));
    if (!r.ok) return;
    list.forEach((m, i) => {
      if (!r.data[i]) S.status[m.id] = { state: 'missing' };
      else S.status[m.id] = { state: 'loading' };
    });
    render();
    // relê para garantir miniaturas e cópias leves
    for (const m of list) if (S.status[m.id].state === 'loading') await loadOne(m);
  }

  return { importPaths, render, checkMissing };
})();

/* ---------- abas ---------- */
$$('#tabs .tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
function showTab(name) {
  $$('#tabs .tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
  $$('.tab-page').forEach((x) => x.classList.toggle('active', x.dataset.page === name));
}

/* ---------- textos ---------- */
(() => {
  const box = $('#textPresets');
  for (const [key, st] of Object.entries(TEXT_STYLES)) {
    const b = h('button', { class: 'tpreset', title: 'Adicionar ' + st.label }, h('div', { class: 'tp-canvas' }, styleThumb(key, st.sample, 116, 46)), h('small', {}, st.label));
    b.addEventListener('click', () => Actions.addText(key));
    box.append(b);
  }
})();

/* ---------- TikTok ---------- */
(() => {
  const input = $('#ttUrl'), btn = $('#btnTt'), prog = $('#ttProgress'), bar = $('#ttBar'), status = $('#ttStatus'), auto = $('#ttAuto');
  const queue = [], seen = new Set();
  let busy = false, label = '';
  window.api.onTiktokProgress(({ pct, msg }) => {
    bar.style.width = pct + '%';
    status.textContent = label + (msg || `Baixando… ${Math.round(pct)}%`);
  });
  const linksIn = (txt) => (String(txt).match(/https?:\/\/[^\s"'<>]+/g) || []).filter((u) => /tiktok\.com\/|pinterest\.[a-z.]+\/pin\/|pin\.it\//i.test(u));
  function enqueue(urls) {
    let n = 0;
    for (const u of urls) if (!queue.includes(u)) { queue.push(u); n++; }
    if (n) run();
    return n;
  }
  async function run() {
    if (busy) return;
    busy = true; btn.disabled = true; prog.hidden = false;
    let ok = 0;
    while (queue.length) {
      const url = queue[0];
      const left = queue.length;
      label = left > 1 ? `(${left} na fila) ` : '';
      bar.style.width = '0%'; status.textContent = label + 'Conectando…';
      const r = await window.api.tiktok(url);
      queue.shift();
      if (!r.ok) { toast(r.error, 'err'); continue; }
      seen.add(url);
      status.textContent = label + 'Pronto! Importando…';
      const [m] = await Library.importPaths([r.data]);
      if (m && m.kind === 'image' && m.width && Math.max(m.width, m.height) < 900) toast(`Foto pequena (${m.width}x${m.height}): no vídeo ela pode ficar borrada. Procure a mesma foto em tamanho maior no Pinterest.`);
      ok++;
    }
    busy = false; btn.disabled = false; prog.hidden = true;
    if (ok) { showTab('media'); toast(ok > 1 ? `${ok} arquivos baixados e importados ⚽` : 'Baixado e importado ⚽', 'ok'); }
  }
  function go() {
    const urls = linksIn(input.value);
    if (!urls.length) { input.focus(); toast('Cole o link do TikTok ou do pin do Pinterest'); return; }
    input.value = '';
    enqueue(urls);
  }
  btn.addEventListener('click', go);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });

  // link copiado no navegador: baixa sozinho (ou pergunta)
  window.api.settingsGet().then((r) => { if (r.ok) auto.checked = r.data.autoTikTok; });
  auto.addEventListener('change', () => window.api.settingsSet({ autoTikTok: auto.checked }));
  window.api.onTiktokClipboard((d) => {
    const url = typeof d === 'string' ? d.trim() : d?.url;
    if (!url || seen.has(url) || queue.includes(url)) return;
    if (auto.checked) { enqueue([url]); toast((/pin/i.test(url) ? 'Link do Pinterest' : 'Link do TikTok') + ' copiado · baixando para a biblioteca…'); return; }
    seen.add(url);
    const t = h('div', { class: 'toast', style: { pointerEvents: 'auto', display: 'flex', gap: '10px', alignItems: 'center' } },
      (/pin/i.test(url) ? 'Link do Pinterest' : 'Link do TikTok') + ' copiado.',
      h('button', { class: 'btn-primary', style: { height: '30px' }, onclick: () => { seen.delete(url); enqueue([url]); t.remove(); } }, 'Baixar'));
    $('#toasts').append(t);
    setTimeout(() => t.remove(), 9000);
  });
  $('#btnTtFolder').addEventListener('click', async () => {
    const r = await window.api.appInfo();
    if (r.ok) window.api.openPath(r.data.dlDir);
  });
})();

/* ---------- propriedades ---------- */
const Props = (() => {
  const box = $('#props');

  function slider({ label, min, max, step = 1, value, fmt: f = (v) => v, onInput, onChange }) {
    const val = h('b', {}, f(value));
    const r = h('input', { type: 'range', class: 'range', min, max, step, value });
    setRangeFill(r);
    r.addEventListener('input', () => { setRangeFill(r); val.textContent = f(+r.value); onInput(+r.value); Preview.refresh(); });
    r.addEventListener('change', () => { onChange ? onChange(+r.value) : commit(); });
    r.addEventListener('dblclick', () => { /* nada */ });
    return h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, label, val), r);
  }
  function seg(options, current, onPick, cls = '') {
    const s = h('div', { class: 'seg ' + cls });
    for (const [v, lbl] of options) {
      const b = h('button', { class: v === current ? 'on' : '' }, lbl);
      b.addEventListener('click', () => onPick(v));
      s.append(b);
    }
    return s;
  }
  const pct = (v) => Math.round(v * 100) + '%';
  const sec = (v) => (v ? v.toFixed(1) + 's' : 'desligado');

  function headFor(m, title, sub) {
    const th = h('div', { class: 'pthumb' });
    const img = m && (m.kind === 'audio' ? m.wave : m.thumb);
    if (img) th.style.backgroundImage = `url("${fileUrl(img)}")`;
    else th.append(icon(m ? 'music' : 'text'));
    return h('div', { class: 'p-head' }, th, h('div', { style: { minWidth: 0 } }, h('h3', { style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, title), h('small', {}, sub)));
  }
  const actions = () => h('div', { class: 'p-sec' }, h('div', { class: 'row' },
    h('button', { class: 'btn-ghost', onclick: () => Actions.split() }, icon('scissors'), 'Dividir'),
    h('button', { class: 'btn-ghost btn-danger', onclick: () => Actions.removeSelected() }, icon('trash'), 'Apagar')));

  function render() {
    // não redesenha enquanto o usuário digita no texto
    if (document.activeElement && box.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
    box.innerHTML = '';
    const it = findItem(S.sel);
    if (!it) return renderEmpty();
    if (S.sel.type === 'video') return renderVideo(it);
    if (S.sel.type === 'audio') return renderAudio(it);
    if (S.sel.type === 'overlay') return renderOverlay(it);
    return renderText(it);
  }

  function renderEmpty() {
    box.append(h('div', { class: 'props-empty' },
      h('h3', {}, 'Como usar'),
      h('div', { class: 'tipbox' }, '1. Importe ou baixe do TikTok · 2. Arraste para a linha do tempo · 3. Coloque textos e música · 4. Exportar ⚽'),
      h('p', { style: { margin: 0 } }, 'Clique em um clipe na linha do tempo para ajustar aqui.'),
      h('h3', { style: { marginTop: '6px' } }, 'Atalhos'),
      h('div', { class: 'shortcuts' },
        h('kbd', {}, 'Espaço'), 'Tocar / pausar',
        h('kbd', {}, 'S'), 'Dividir na agulha',
        h('kbd', {}, 'Delete'), 'Apagar selecionado',
        h('kbd', {}, 'Ctrl+Z'), 'Desfazer',
        h('kbd', {}, 'Ctrl+Y'), 'Refazer',
        h('kbd', {}, '← →'), 'Andar 1 quadro (Shift: 1s)',
        h('kbd', {}, 'Ctrl+Roda'), 'Zoom da linha do tempo',
        h('kbd', {}, 'Ctrl+S'), 'Salvar projeto')));
  }

  function renderVideo(c) {
    const m = media(c.mediaId);
    const isImg = m.kind === 'image';
    box.append(headFor(m, m.name, isImg ? 'Foto' : `Vídeo · ${m.width}×${m.height}`));
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Enquadramento 9:16'),
      seg([['blur', 'Fundo desfocado'], ['cover', 'Preencher tela']], c.fit, (v) => { c.fit = v; if (v === 'cover') c.zoom = Math.max(1, c.zoom); commit(); Preview.refresh(); })));
    box.append(slider({ label: 'Zoom', min: 1, max: 3, step: 0.01, value: c.zoom, fmt: pct, onInput: (v) => { c.zoom = v; } }));
    box.append(slider({ label: 'Posição horizontal', min: -1, max: 1, step: 0.01, value: c.posX, fmt: (v) => (Math.abs(v) < 0.01 ? 'centro' : v < 0 ? 'esquerda ' + pct(-v) : 'direita ' + pct(v)), onInput: (v) => { c.posX = v; } }));
    box.append(slider({ label: 'Posição vertical', min: -1, max: 1, step: 0.01, value: c.posY, fmt: (v) => (Math.abs(v) < 0.01 ? 'centro' : v < 0 ? 'cima ' + pct(-v) : 'baixo ' + pct(v)), onInput: (v) => { c.posY = v; } }));
    box.append(h('div', { class: 'p-sec' }, h('button', { class: 'btn-ghost', onclick: () => { c.zoom = 1; c.posX = 0; c.posY = 0; commit(); Preview.refresh(); } }, icon('center'), 'Centralizar de novo')));
    box.append(motionSection(c, m));
    box.append(filterSection(c, m));
    if (!isImg) {
      if (m.hasAudio) box.append(slider({ label: 'Volume do vídeo', min: 0, max: 2, step: 0.01, value: c.volume, fmt: (v) => (v === 0 ? 'mudo' : pct(v)), onInput: (v) => { c.volume = v; } }));
      else box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Volume', h('b', {}, 'sem som'))));
      if (m.hasAudio) box.append(h('div', { class: 'p-sec' }, seg([[1, 'Com som'], [0, 'Mudo']], c.volume > 0 ? 1 : 0, (v) => { c.volume = v; commit(); })));
    } else {
      const inp = h('input', { class: 'input num', type: 'number', min: 0.5, max: 600, step: 0.5, value: clipDur(c).toFixed(1) });
      inp.addEventListener('change', () => { c.out = clamp(+inp.value || 3, 0.5, 600); c.in = 0; commit(); });
      box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Duração (segundos)'), inp));
    }
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Duração no vídeo', h('b', {}, fmtShort(clipDur(c))))));
    box.append(actions());
  }

  function chips(options, current, onPick) {
    const w = h('div', { class: 'chips' });
    for (const [v, lbl] of options) {
      const b = h('button', { class: 'chip' + (v === current ? ' on' : '') }, lbl);
      b.addEventListener('click', () => onPick(v));
      w.append(b);
    }
    return w;
  }
  const startOf = (c) => videoLayout().find((r) => r.clip.id === c.id)?.start ?? 0;

  // velocidade, movimento, transição e cortar silêncios
  function motionSection(c, m) {
    const isImg = m.kind === 'image';
    const wrap = h('div', { class: 'p-sec' });
    if (!isImg) {
      wrap.append(h('div', { class: 'p-label' }, icon('fwd'), 'Velocidade', h('b', {}, clipSpeed(c) === 1 ? 'normal' : String(clipSpeed(c)).replace('.', ',') + 'x')),
        chips(SPEEDS, clipSpeed(c), (v) => { c.speed = v; commit(); Preview.refresh(); }),
        h('small', { class: 'p-hint' }, 'Câmera lenta no lance (0,5x) ou acelerar o que não importa (2x). O som acompanha sem ficar fino.'));
    }
    wrap.append(h('div', { class: 'p-label', style: { marginTop: isImg ? '0' : '12px' } }, icon('zoomin'), 'Movimento'),
      chips(Object.entries(MOVES), c.move || 'nenhum', (v) => { c.move = v; commit(); Preview.refresh(); Preview.playRange(startOf(c), Math.min(1.6, clipDur(c))); }));
    wrap.append(h('div', { class: 'p-label', style: { marginTop: '12px' } }, icon('effects'), 'Transição de entrada'),
      chips(Object.entries(TRANSITIONS), c.trans || 'corte', (v) => { c.trans = v; commit(); Preview.refresh(); const s0 = startOf(c); Preview.playRange(Math.max(0, s0 - 0.5), 1.3); }),
      h('button', { class: 'link-btn', onclick: () => {
        S.project.video.forEach((x, i) => { if (i > 0) x.trans = c.trans; }); commit(); Preview.refresh(); toast('Transição usada em todos os cortes', 'ok');
      } }, icon('copy'), 'Usar em todos os cortes'));
    if (!isImg && m.hasAudio) {
      const one = h('button', { class: 'btn-ghost' }, icon('scissors'), h('span', {}, 'Cortar silêncios'));
      one.addEventListener('click', () => SilenceCut.clip(c, one));
      const all = h('button', { class: 'link-btn' }, icon('scissors'), h('span', {}, 'Cortar silêncios de todos os clipes'));
      all.addEventListener('click', () => SilenceCut.all(all));
      wrap.append(h('div', { class: 'p-label', style: { marginTop: '12px' } }, icon('wand'), 'Pausas da fala'),
        h('small', { class: 'p-hint' }, 'Tira as pausas e respiros da narração e junta as falas. Deixa o Short mais rápido.'), one, all);
    }
    return wrap;
  }

  function filterSection(c, m) {
    const wrap = h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, icon('palette'), 'Filtro de cor'));
    const grid = h('div', { class: 'filter-grid' });
    const img = m.thumb ? fileUrl(m.thumb) : '';
    for (const [k, f] of Object.entries(FILTERS)) {
      const p = filterParams({ filter: k });
      const sw = h('div', { class: 'fthumb', style: { backgroundImage: img ? `url("${img}")` : '', filter: cssFilter(p) } });
      const tint = h('i', { style: { background: Math.abs(p.w) > 0.01 ? (p.w > 0 ? `rgba(255,140,40,${p.w * 0.4})` : `rgba(40,120,255,${-p.w * 0.4})`) : 'transparent', boxShadow: p.v ? `inset 0 0 ${14 * p.v}px ${6 * p.v}px rgba(0,0,0,.7)` : 'none' } });
      const b = h('button', { class: 'fbtn' + ((c.filter || 'nenhum') === k ? ' on' : '') }, h('div', { class: 'fwrap' }, sw, tint), h('small', {}, f.label));
      b.addEventListener('click', () => { c.filter = k; commit(); Preview.refresh(); });
      grid.append(b);
    }
    wrap.append(grid);
    c.adj = c.adj || { b: 0, c: 0, s: 0, w: 0, v: 0 };
    const sgn = (v) => (Math.abs(v) < 0.005 ? '0' : (v > 0 ? '+' : '−') + Math.round(Math.abs(v) * 100));
    const adj = h('details', { class: 'adj' }, h('summary', {}, icon('sliders'), 'Ajustes finos'));
    adj.open = !!(c.adj.b || c.adj.c || c.adj.s || c.adj.w || c.adj.v);
    adj.append(
      slider({ label: 'Brilho', min: -0.3, max: 0.3, step: 0.01, value: c.adj.b, fmt: sgn, onInput: (v) => { c.adj.b = v; } }),
      slider({ label: 'Contraste', min: -0.5, max: 0.6, step: 0.01, value: c.adj.c, fmt: sgn, onInput: (v) => { c.adj.c = v; } }),
      slider({ label: 'Saturação', min: -1, max: 1, step: 0.01, value: c.adj.s, fmt: sgn, onInput: (v) => { c.adj.s = v; } }),
      slider({ label: 'Temperatura', min: -1, max: 1, step: 0.01, value: c.adj.w, fmt: (v) => (Math.abs(v) < 0.005 ? 'neutra' : v > 0 ? 'quente ' + Math.round(v * 100) : 'fria ' + Math.round(-v * 100)), onInput: (v) => { c.adj.w = v; } }),
      slider({ label: 'Vinheta', min: 0, max: 1, step: 0.01, value: c.adj.v, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => { c.adj.v = v; } }),
      h('button', { class: 'link-btn', onclick: () => { c.adj = { b: 0, c: 0, s: 0, w: 0, v: 0 }; commit(); Preview.refresh(); render(); } }, icon('refresh'), 'Zerar ajustes'),
    );
    wrap.append(adj);
    const all = h('button', { class: 'btn-ghost', onclick: () => { for (const x of S.project.video) { x.filter = c.filter; x.adj = { ...c.adj }; } commit(); Preview.refresh(); toast('Filtro aplicado em todos os clipes', 'ok'); } }, icon('copy'), 'Usar em todos os clipes');
    wrap.append(all);
    return wrap;
  }

  function renderAudio(a) {
    const m = media(a.mediaId);
    box.append(headFor(m, m.name, m.kind === 'audio' ? 'Áudio' : 'Som do vídeo'));
    box.append(slider({ label: 'Volume', min: 0, max: 2, step: 0.01, value: a.volume, fmt: (v) => (v === 0 ? 'mudo' : pct(v)), onInput: (v) => { a.volume = v; } }));
    box.append(slider({ label: 'Aumentar aos poucos (início)', min: 0, max: 5, step: 0.1, value: a.fadeIn, fmt: sec, onInput: (v) => { a.fadeIn = v; } }));
    box.append(slider({ label: 'Abaixar aos poucos (fim)', min: 0, max: 5, step: 0.1, value: a.fadeOut, fmt: sec, onInput: (v) => { a.fadeOut = v; } }));
    const duck = h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, icon('music'), 'É música de fundo?'),
      seg([[true, 'Sim, abaixa na voz'], [false, 'Não']], !!a.duck, async (v) => {
        a.duck = v; commit(); render();
        if (v) {
          const bad = await Voice.ensure();
          Preview.refresh();
          toast(bad ? 'Não consegui ouvir parte das falas' : 'A música vai abaixar sozinha quando tiver alguém falando', bad ? 'err' : 'ok');
        }
      }),
      h('small', { class: 'p-hint' }, 'A música abaixa sozinha quando tem narração ou fala no vídeo, e volta quando a fala para.'));
    if (a.duck) duck.append(slider({ label: 'Volume da música durante a fala', min: 0.05, max: 0.6, step: 0.01, value: a.duckLevel ?? 0.25, fmt: pct, onInput: (v) => { a.duckLevel = v; } }));
    else {
      const cut = h('button', { class: 'btn-ghost' }, icon('scissors'), h('span', {}, 'Cortar silêncios desta narração'));
      cut.addEventListener('click', () => SilenceCut.audio(a, cut));
      duck.append(cut);
    }
    box.append(duck);
    const lanes = Array.from({ length: S.project.tracks.audio }, (_, i) => [i, 'Áudio ' + (i + 1)]);
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Trilha'), seg(lanes, a.lane, (v) => { a.lane = v; commit(); }, lanes.length > 2 ? 'three' : '')));
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Começa em', h('b', {}, fmt(a.start))), h('div', { class: 'p-label' }, 'Duração', h('b', {}, fmtShort(a.dur)))));
    box.append(actions());
  }

  function renderOverlay(o) {
    const m = media(o.mediaId);
    box.append(headFor(m, m.name, 'Camada por cima do vídeo'));
    box.append(h('div', { class: 'tipbox' }, 'Arraste a camada na tela do celular para mudar de lugar. Use a roda do mouse em cima dela para mudar o tamanho.'));
    box.append(slider({ label: 'Tamanho', min: 0.05, max: 1.5, step: 0.01, value: o.scale, fmt: pct, onInput: (v) => { o.scale = v; } }));
    box.append(slider({ label: 'Posição horizontal', min: 0, max: 1, step: 0.005, value: o.x, fmt: pct, onInput: (v) => { o.x = v; } }));
    box.append(slider({ label: 'Posição vertical', min: 0, max: 1, step: 0.005, value: o.y, fmt: pct, onInput: (v) => { o.y = v; } }));
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'row' },
      h('button', { class: 'btn-ghost', onclick: () => { o.x = 0.5; o.y = 0.5; o.scale = 1; commit(); Preview.refresh(); } }, icon('center'), 'Tela cheia'),
      h('button', { class: 'btn-ghost', onclick: () => { o.x = 0.5; commit(); Preview.refresh(); } }, 'Centralizar'))));
    if (m.kind === 'video' && m.hasAudio) box.append(slider({ label: 'Volume da camada', min: 0, max: 2, step: 0.01, value: o.volume, fmt: (v) => (v === 0 ? 'mudo' : pct(v)), onInput: (v) => { o.volume = v; } }));
    if (m.kind === 'image') {
      const inp = h('input', { class: 'input num', type: 'number', min: 0.3, max: 600, step: 0.5, value: o.dur.toFixed(1) });
      inp.addEventListener('change', () => { o.dur = clamp(+inp.value || 3, 0.3, 600); commit(); });
      box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Duração (segundos)'), inp));
    }
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Começa em', h('b', {}, fmt(o.start))), h('div', { class: 'p-label' }, 'Duração', h('b', {}, fmtShort(o.dur)))));
    box.append(actions());
  }

  function renderText(t) {
    const st = TEXT_STYLES[t.style] || TEXT_STYLES.titulo;
    const sy = () => Captions.sync(t); // legenda: muda todas juntas
    box.append(headFor(null, t.auto ? 'Legenda' : 'Texto', st.label));
    if (t.auto) {
      const ck = h('input', { type: 'checkbox' });
      ck.checked = Captions.isLinked();
      ck.addEventListener('change', () => { Captions.setLinked(ck.checked); if (ck.checked) { sy(); commit(); Preview.refresh(); } });
      box.append(h('div', { class: 'tipbox' }, h('label', { class: 'check' }, ck, ' Mudar todas as legendas juntas'),
        h('small', {}, 'Ligado: o que você mudar aqui (fonte, cor, efeito, tamanho, posição) vale para todas. Arrastar a legenda na tela também. O texto continua sendo de cada uma.')));
    }
    const ta = h('textarea', { class: 'input', rows: 3, spellcheck: 'false' });
    ta.value = t.text;
    ta.addEventListener('input', () => { t.text = ta.value; Preview.refresh(); });
    ta.addEventListener('change', () => commit());
    ta.addEventListener('blur', () => { commit(); render(); });
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Escreva o texto'), ta));
    const grid = h('div', { class: 'style-grid' });
    for (const [k, s] of Object.entries(TEXT_STYLES)) {
      const b = h('button', { class: k === t.style ? 'on' : '', title: s.label }, styleThumb(k, k === 'nome' ? 'NOME' : s.sample.split(' ').slice(0, 2).join(' '), 78, 34));
      b.addEventListener('click', () => { t.style = k; t.color = ''; sy(); commit(); Preview.refresh(); });
      grid.append(b);
    }
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Estilo'), grid));
    const sw = h('div', { class: 'swatches' });
    const curColor = t.color || st.color;
    for (const c of SWATCHES) {
      const b = h('button', { class: c.toLowerCase() === curColor.toLowerCase() ? 'on' : '', style: { background: c }, title: c });
      b.addEventListener('click', () => { t.color = c; sy(); commit(); Preview.refresh(); });
      sw.append(b);
    }
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Cor do ' + st.colorIs), sw));
    // efeito de entrada / karaokê
    const fx = h('div', { class: 'chips' });
    for (const [k, lbl] of Object.entries(TEXT_ANIMS)) {
      const b = h('button', { class: 'chip' + ((t.anim || 'nenhum') === k ? ' on' : '') }, lbl);
      b.addEventListener('click', () => { t.anim = k; sy(); commit(); Preview.refresh(); if (k !== 'nenhum') Preview.playRange?.(t.start, Math.min(t.dur, 2.5)); });
      fx.append(b);
    }
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, icon('effects'), 'Efeito'), fx));
    if (t.anim === 'karaoke' || st.wordBox) {
      const hs = h('div', { class: 'swatches' });
      const curHl = t.hl || st.hl || '#facc15';
      for (const c of SWATCHES.slice(0, -1)) {
        const b = h('button', { class: c.toLowerCase() === curHl.toLowerCase() ? 'on' : '', style: { background: c }, title: c });
        b.addEventListener('click', () => { t.hl = c; sy(); commit(); Preview.refresh(); });
        hs.append(b);
      }
      box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Cor da palavra falada'), hs));
    }
    box.append(slider({ label: 'Tamanho', min: 30, max: 220, step: 1, value: t.size, fmt: (v) => Math.round(v), onInput: (v) => { t.size = v; sy(); } }));
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Posição'),
      seg([[0.15, 'Topo'], [0.5, 'Meio'], [0.75, 'Embaixo']], [0.15, 0.5, 0.75].find((v) => Math.abs(v - t.y) < 0.01), (v) => { t.y = v; sy(); commit(); Preview.refresh(); }, 'three')));
    box.append(slider({ label: 'Ajuste fino da altura', min: 0.03, max: 0.97, step: 0.005, value: t.y, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => { t.y = v; sy(); } }));
    box.append(slider({ label: 'Posição horizontal', min: 0.1, max: 0.9, step: 0.005, value: t.x ?? 0.5, fmt: (v) => (Math.abs(v - 0.5) < 0.006 ? 'centro' : Math.round(v * 100) + '%'), onInput: (v) => { t.x = v; sy(); } }));
    const inp = h('input', { class: 'input num', type: 'number', min: 0.3, max: 600, step: 0.5, value: t.dur.toFixed(1) });
    inp.addEventListener('change', () => { t.dur = clamp(+inp.value || 3, 0.3, 600); commit(); });
    box.append(h('div', { class: 'p-sec' }, h('div', { class: 'p-label' }, 'Duração (segundos)'), inp));
    box.append(actions());
  }

  on('select', render);
  on('change', render);
  on('props', render);
  return { render };
})();
