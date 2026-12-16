/* Montador: monta o Short pronto (capa nos primeiros quadros, narração sem silêncio, imagens com zoom,
   flash + whoosh depois do gancho, música que abaixa na voz, legenda amarela e logo).
   Funciona só com o Editor PRO; a IA (chave da Anthropic) só escreve o roteiro e a frase da capa. */
const CAPA_DUR = 0.1; // 3 quadros: o YouTube deixa escolher esse quadro como capa

/* ---------- desenho da capa ---------- */
function drawCover(ctx, W, H, o) {
  ctx.save();
  ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, W, H);
  if (o.img && o.iw) {
    const s = Math.max(W / o.iw, H / o.ih) * 1.06;
    const dw = o.iw * s, dh = o.ih * s;
    const px = clamp(o.focusX ?? 0.5, 0, 1);
    ctx.filter = 'contrast(1.16) saturate(1.4) brightness(1.04)';
    ctx.drawImage(o.img, (W - dw) * px, (H - dh) / 2, dw, dh);
    ctx.filter = 'none';
  }
  // escurece embaixo para o texto saltar
  const g = ctx.createLinearGradient(0, H * 0.5, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.88)');
  ctx.fillStyle = g; ctx.fillRect(0, H * 0.5, W, H * 0.5);
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);

  // texto: linha 1 branca, linha 2 amarela, contorno preto grosso
  const lines = [];
  const fit = (txt, color) => {
    const words = String(txt || '').toUpperCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    let size = W * 0.15;
    const font = (s) => `400 ${s}px Anton`;
    // quebra em no máximo 2 linhas e diminui até caber
    for (;;) {
      ctx.font = font(size);
      const rows = [];
      let cur = '';
      for (const w of words) {
        const t = cur ? cur + ' ' + w : w;
        if (ctx.measureText(t).width > W * 0.9 && cur) { rows.push(cur); cur = w; } else cur = t;
      }
      rows.push(cur);
      if ((rows.length <= 2 && rows.every((r) => ctx.measureText(r).width <= W * 0.9)) || size < W * 0.06) { rows.forEach((r) => lines.push({ r, color, size })); break; }
      size *= 0.92;
    }
  };
  fit(o.l1, '#ffffff'); fit(o.l2, '#facc15');
  const lh = (s) => s * 1.08;
  const blockH = lines.reduce((a, l) => a + lh(l.size), 0);
  let y = H * 0.9 - blockH;
  const textTop = y;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
  for (const l of lines) {
    ctx.font = `400 ${l.size}px Anton`;
    ctx.lineWidth = l.size * 0.16; ctx.strokeStyle = '#000';
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = l.size * 0.12; ctx.shadowOffsetY = l.size * 0.05;
    ctx.strokeText(l.r, W / 2, y);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = l.color; ctx.fillText(l.r, W / 2, y);
    y += lh(l.size);
  }
  // emoji em cima do texto
  if (o.emoji) {
    ctx.font = `${W * 0.11}px "Segoe UI Emoji"`;
    ctx.textBaseline = 'bottom';
    ctx.fillText(o.emoji + o.emoji, W * 0.78, textTop - 6);
  }
  // círculo amarelo + seta verde apontando para ele
  if (o.circle) {
    const cx = o.circle.x * W, cy = o.circle.y * H, r = (o.circle.r || 0.16) * W;
    ctx.lineWidth = W * 0.014; ctx.strokeStyle = '#facc15';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowColor = 'transparent';
    if (o.arrow !== false) {
      const sx = cx < W / 2 ? W * 0.78 : W * 0.22, sy = Math.max(textTop - W * 0.2, cy + r + W * 0.12);
      const ang = Math.atan2(cy - sy, cx - sx);
      const ex = cx - Math.cos(ang) * (r + W * 0.03), ey = cy - Math.sin(ang) * (r + W * 0.03);
      const mx = (sx + ex) / 2 + (cx < W / 2 ? 1 : -1) * W * 0.08, my = (sy + ey) / 2 + W * 0.05;
      ctx.strokeStyle = '#22c55e'; ctx.lineWidth = W * 0.022; ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      const a2 = Math.atan2(ey - my, ex - mx), hl = W * 0.06;
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.moveTo(ex + Math.cos(a2) * hl * 0.4, ey + Math.sin(a2) * hl * 0.4);
      ctx.lineTo(ex - Math.cos(a2 - 0.55) * hl, ey - Math.sin(a2 - 0.55) * hl);
      ctx.lineTo(ex - Math.cos(a2 + 0.55) * hl, ey - Math.sin(a2 + 0.55) * hl);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

/* imagem de um arquivo (foto inteira ou um quadro do vídeo) */
function mediaFrame(m, at) {
  return new Promise((res) => {
    if (m.kind === 'image') {
      const im = new Image();
      im.onload = () => res({ img: im, iw: im.naturalWidth, ih: im.naturalHeight });
      im.onerror = () => res(null);
      im.src = fileUrl(m.path);
      return;
    }
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto';
    v.onloadedmetadata = () => { v.currentTime = clamp((at ?? 0.3) * (v.duration || 1), 0, Math.max(0, (v.duration || 1) - 0.1)); };
    v.onseeked = () => {
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      res({ img: c, iw: c.width, ih: c.height });
      v.removeAttribute('src'); v.load();
    };
    v.onerror = () => res(null);
    v.src = fileUrl(mediaSrc(m));
  });
}

const coverClip = (mediaId) => ({ id: uid(), mediaId, in: 0, out: CAPA_DUR, fit: 'cover', zoom: 1, posX: 0, posY: 0, volume: 0, speed: 1, move: 'nenhum', trans: 'corte', filter: 'nenhum', adj: { b: 0, c: 0, s: 0, w: 0, v: 0 } });
async function waitReady(ids, ms = 60000) {
  const t0 = Date.now();
  while (ids.some((id) => S.status[id] && S.status[id].state !== 'ready' && S.status[id].state !== 'error') && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 250));
}

/* som de whoosh numa posição da linha do tempo */
const Sfx = {
  async media() {
    const r = await window.api.sfxWhoosh();
    if (!r.ok) throw new Error(r.error);
    let m = Object.values(S.project.media).find((x) => x.path === r.data);
    if (!m) { [m] = await Library.importPaths([r.data]); await waitReady([m.id]); }
    return m;
  },
  async add(at, noCommit) {
    const m = await this.media();
    const lane = Math.max(1, S.project.tracks.audio - 1);
    S.project.tracks.audio = Math.max(S.project.tracks.audio, lane + 1);
    S.project.audio.push({ id: uid(), mediaId: m.id, lane: 2 < S.project.tracks.audio ? 2 : lane, start: Math.max(0, at - 0.38), in: 0, dur: m.duration || 0.7, volume: 0.7, fadeIn: 0, fadeOut: 0, sfx: true });
    if (!noCommit) { commit(); Preview.refresh(); }
  },
};

/* ---------- janela ---------- */
const Montador = (() => {
  let st = null;

  function lib() {
    const all = Object.values(S.project.media).filter((m) => S.status[m.id]?.state !== 'error');
    return {
      audios: all.filter((m) => m.kind === 'audio' && !/whoosh\.wav$/i.test(m.path)),
      visuals: all.filter((m) => m.kind === 'image' || m.kind === 'video'),
      images: all.filter((m) => m.kind === 'image'),
    };
  }

  async function open() {
    const L = lib();
    if (!L.audios.length) {
      toast('Importe primeiro a narração (áudio) na aba Mídia', 'err');
      return;
    }
    const sc = S.project.script;
    const isMusic = (m) => /m[uú]sica|music|trilha|beat|song|instrumental|bgm/i.test(m.name);
    const narr = L.audios.slice().sort((a, b) => (isMusic(a) - isMusic(b)) || (b.duration || 0) - (a.duration || 0));
    st = {
      narr: narr[0].id, music: '', logo: '',
      pick: new Set(L.visuals.map((m) => m.id)),
      cut: true, caps: true, whoosh: true, manchete: false, capa: true, auto: !L.visuals.length, videos: true,
      cover: { media: L.visuals[0]?.id || '', l1: sc?.capa?.linha1 || '', l2: sc?.capa?.linha2 || '', emoji: '🤬', circle: null, at: 0.3, focusX: 0.5 },
    };
    const mus = L.audios.find((m) => isMusic(m) && m.id !== st.narr);
    st.music = mus ? mus.id : '';
    render();
  }

  let back = null, coverCanvas = null, frameCache = {};
  async function frameOf(id) {
    if (!media(id)) return null;
    const k = id + '|' + st.cover.at;
    if (!frameCache[k]) frameCache[k] = await mediaFrame(media(id), st.cover.at);
    return frameCache[k];
  }
  async function paintCover() {
    if (!coverCanvas) return;
    const f = await frameOf(st.cover.media);
    const ctx = coverCanvas.getContext('2d');
    await document.fonts.load('400 40px Anton').catch(() => null);
    drawCover(ctx, coverCanvas.width, coverCanvas.height, { ...st.cover, ...(f || {}) });
  }

  function render() {
    back?.remove();
    const L = lib();
    const opt = (list, cur, none) => [none ? h('option', { value: '' }, none) : null, ...list.map((m) => h('option', { value: m.id, selected: m.id === cur ? 'selected' : null }, `${m.name} (${fmtShort(m.duration || 0)})`))];
    const sel = (list, key, none) => { const s = h('select', { class: 'input' }, ...opt(list, st[key], none)); s.addEventListener('change', () => { st[key] = s.value; }); return s; };
    const chk = (key, label) => { const i = h('input', { type: 'checkbox' }); i.checked = !!st[key]; i.addEventListener('change', () => { st[key] = i.checked; }); return h('label', { class: 'check' }, i, ' ' + label); };

    const grid = h('div', { class: 'mt-grid' });
    for (const m of L.visuals) {
      const on = st.pick.has(m.id);
      const b = h('button', { class: 'mt-item' + (on ? ' on' : ''), title: m.name }, h('i', { style: { backgroundImage: m.thumb || m.kind === 'image' ? `url("${fileUrl(m.kind === 'image' ? m.path : m.thumb)}")` : '' } }), h('small', {}, m.name));
      b.addEventListener('click', () => { if (st.pick.has(m.id)) st.pick.delete(m.id); else st.pick.add(m.id); b.classList.toggle('on'); });
      grid.append(b);
    }

    // capa
    coverCanvas = h('canvas', { width: 360, height: 640, class: 'mt-cover', title: 'Clique no rosto para pôr o círculo' });
    coverCanvas.addEventListener('click', (e) => {
      const r = coverCanvas.getBoundingClientRect();
      st.cover.circle = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r: st.cover.circle?.r || 0.16 };
      paintCover();
    });
    const cv = st.cover;
    const cMedia = h('select', { class: 'input' }, ...L.visuals.map((m) => h('option', { value: m.id, selected: m.id === cv.media ? 'selected' : null }, m.name)));
    cMedia.addEventListener('change', () => { cv.media = cMedia.value; render(); });
    const l1 = h('input', { class: 'input', value: cv.l1, placeholder: 'LINHA BRANCA (ex.: DETONOU O RAPHINHA)' });
    const l2 = h('input', { class: 'input', value: cv.l2, placeholder: 'LINHA AMARELA (ex.: AO VIVO NA TV)' });
    l1.addEventListener('input', () => { cv.l1 = l1.value; paintCover(); });
    l2.addEventListener('input', () => { cv.l2 = l2.value; paintCover(); });
    const emo = h('div', { class: 'chips' });
    for (const e of ['', '🤬', '😳', '😱', '🔥', '💀', '😂']) {
      const b = h('button', { class: 'chip' + (cv.emoji === e ? ' on' : '') }, e || 'Nenhum');
      b.addEventListener('click', () => { cv.emoji = e; [...emo.children].forEach((x) => x.classList.remove('on')); b.classList.add('on'); paintCover(); });
      emo.append(b);
    }
    const size = h('input', { type: 'range', class: 'range', min: 0.06, max: 0.3, step: 0.01, value: cv.circle?.r || 0.16 });
    setRangeFill(size);
    size.addEventListener('input', () => { setRangeFill(size); if (cv.circle) { cv.circle.r = +size.value; paintCover(); } });
    const focus = h('input', { type: 'range', class: 'range', min: 0, max: 1, step: 0.01, value: cv.focusX });
    setRangeFill(focus);
    focus.addEventListener('input', () => { setRangeFill(focus); cv.focusX = +focus.value; paintCover(); });
    const frameAt = media(cv.media)?.kind === 'video' ? (() => {
      const r = h('input', { type: 'range', class: 'range', min: 0, max: 1, step: 0.01, value: cv.at });
      setRangeFill(r);
      r.addEventListener('change', () => { setRangeFill(r); cv.at = +r.value; paintCover(); });
      return h('div', { class: 'field' }, h('span', {}, 'Momento do vídeo'), r);
    })() : null;
    const saveCover = h('button', { class: 'btn-ghost' }, icon('download'), h('span', {}, 'Salvar capa como imagem'));
    saveCover.addEventListener('click', async () => {
      const p = await coverPng();
      toast('Capa salva: ' + p, 'ok');
      window.api.showInFolder(p);
    });

    const go = h('button', { class: 'btn-primary' }, icon('wand'), h('span', {}, 'Montar vídeo'));
    go.addEventListener('click', () => build(go));

    const modal = h('div', { class: 'modal wide mt-modal' },
      h('div', { class: 'm-head' }, h('h2', {}, 'Montar vídeo pronto'), h('button', { class: 'tbtn icon', onclick: close }, icon('x'))),
      h('p', { class: 'muted', style: { marginTop: '4px' } }, 'Escolha a narração e as imagens. O editor monta tudo: capa, cortes, zoom, flash com whoosh depois do gancho, música abaixando na voz e legenda amarela. Depois é só ajustar.'),
      h('div', { class: 'mt-cols' },
        h('div', { class: 'mt-left' },
          h('div', { class: 'field' }, h('span', {}, 'Narração (sua voz)'), sel(L.audios, 'narr')),
          h('div', { class: 'field' }, h('span', {}, 'Música de fundo'), sel(L.audios, 'music', 'Sem música')),
          h('div', { class: 'field' }, h('span', {}, 'Logo do canal (aparece embaixo)'), sel(L.images, 'logo', 'Sem logo')),
          chk('auto', 'Buscar as fotos no Pinterest sozinho (uma para cada frase)'),
          chk('videos', 'Pôr vídeos de lances no meio (também do Pinterest)'),
          h('small', { class: 'p-hint' }, 'Com essa opção, o editor ouve a narração e baixa do Pinterest a foto certa para cada frase. Sem ela, usa as imagens marcadas abaixo.'),
          h('div', { class: 'field' }, h('span', {}, 'Imagens e vídeos (na ordem em que entram)'), L.visuals.length ? grid : h('small', { class: 'p-hint' }, 'Nenhuma imagem importada: o editor vai buscar no Pinterest.')),
          chk('cut', 'Cortar silêncios da narração'),
          chk('caps', 'Legenda amarela automática'),
          chk('whoosh', 'Som de whoosh nas transições'),
          chk('manchete', 'Frase da capa fixa no topo do vídeo'),
          chk('capa', 'Pôr a capa nos primeiros quadros')),
        h('div', { class: 'mt-right' },
          h('div', { class: 'p-label' }, icon('image'), 'Capa'),
          coverCanvas,
          h('small', { class: 'p-hint' }, 'Clique no rosto para pôr o círculo amarelo e a seta.'),
          h('div', { class: 'field' }, h('span', {}, 'Imagem da capa'), cMedia),
          frameAt,
          h('div', { class: 'field' }, h('span', {}, 'Mover a imagem para o lado'), focus),
          l1, l2,
          h('div', { class: 'field' }, h('span', {}, 'Emoji'), emo),
          h('div', { class: 'field' }, h('span', {}, 'Tamanho do círculo'), size),
          saveCover)),
      h('div', { class: 'mt-foot' }, h('button', { class: 'btn-ghost', onclick: close }, 'Cancelar'), go));
    back = h('div', { class: 'modal-back' }, modal);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    document.body.append(back);
    paintCover();
  }
  function close() { back?.remove(); back = null; coverCanvas = null; }

  async function coverPng() {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const f = await frameOf(st.cover.media);
    await document.fonts.load('400 40px Anton').catch(() => null);
    drawCover(c.getContext('2d'), 1080, 1920, { ...st.cover, ...(f || {}) });
    const r = await window.api.coverSave(c.toDataURL('image/png'), S.project.name || st.cover.l1 || 'capa');
    if (!r.ok) throw new Error(r.error);
    return r.data;
  }

  async function build(btn) {
    const narrM = media(st.narr);
    let visuals = [...st.pick].map(media).filter(Boolean);
    if (!narrM) return toast('Escolha a narração', 'err');
    if (!visuals.length && !st.auto) return toast('Marque pelo menos uma imagem ou vídeo, ou deixe o editor buscar no Pinterest', 'err');
    const has = S.project.video.length || S.project.audio.length || S.project.texts.length || S.project.overlays.length;
    if (has && !confirm('Isso troca o que está na linha do tempo agora. Continuar?')) return;
    const lbl = btn.lastChild;
    btn.disabled = true;
    const step = (t) => { lbl.textContent = t; };
    try {
      const P = S.project;
      const sc0 = P.script;
      P.cover = null;
      P.video = []; P.audio = []; P.texts = []; P.overlays = [];
      P.tracks = { text: 2, overlay: 1, audio: 3 };
      let t0 = 0;
      // 1) capa (no modo automático ela é feita depois, com a primeira foto baixada)
      const coverLater = st.capa && !media(st.cover.media);
      if (coverLater) t0 = CAPA_DUR;
      if (st.capa && !coverLater) {
        step('Fazendo a capa…');
        const png = await coverPng();
        const [cm] = await Library.importPaths([png]);
        await waitReady([cm.id]);
        P.video.push(coverClip(cm.id));
        P.cover = { ...st.cover, png: cm.id };
        t0 = CAPA_DUR;
      }
      // 2) narração
      const narr = { id: uid(), mediaId: narrM.id, lane: 0, start: t0, in: 0, dur: narrM.duration, volume: 1, fadeIn: 0, fadeOut: 0 };
      P.audio.push(narr);
      if (st.cut) { step('Cortando silêncios…'); try { await SilenceCut.raw(narr); } catch {} }
      const D = P.audio.filter((a) => a.lane === 0).reduce((s, a) => Math.max(s, a.start + a.dur), 0) - t0;
      // legenda antes das imagens: assim cada imagem troca no começo de uma frase
      let capsDone = false;
      if (st.caps) {
        step('Ouvindo a narração…');
        commit();
        $('#capStyle').value = 'amarela';
        $('#capAnim').value = 'pop';
        await Captions.run();
        for (const x of S.project.texts) if (x.auto) { x.y = 0.74; x.size = 64; }
        capsDone = S.project.texts.some((x) => x.auto);
      }
      // 3) imagens: uma por frase da narração, na ordem (fallback: de 2 a 4 s cada)
      step('Montando as imagens…');
      const words = (Array.isArray(S.project.transcript) ? S.project.transcript : []).filter((w) => w && w.w && w.w.trim());
      const phraseStarts = S.project.texts.filter((x) => x.auto).map((x) => x.start - t0).filter((x) => x > 0.3).sort((a, b) => a - b);
      let segs = [];
      if (words.length) {
        let s0 = 0;
        words.forEach((w, i) => {
          const nx = words[i + 1];
          if (nx && (/[.!?]["”']?$/.test(w.w.trim()) || nx.t0 - w.t1 > 0.45)) { const cut = nx.t0 - t0; if (cut > s0 + 0.3 && cut < D - 0.3) { segs.push([s0, cut]); s0 = cut; } }
        });
        segs.push([s0, D]);
      }
      // frase curta junta com a vizinha (duas curtas seguidas viram uma; senão gruda na anterior)
      for (let guard = 0; guard < 50; guard++) {
        const i = segs.findIndex(([x, y]) => y - x < 2.4);
        if (i < 0 || segs.length < 2) break;
        const len = (j) => segs[j] ? segs[j][1] - segs[j][0] : 1e9;
        const j = i === 0 ? 1 : (i + 1 < segs.length && len(i + 1) < 2.4) ? i + 1 : i - 1;
        const [a1, b1] = [Math.min(i, j), Math.max(i, j)];
        segs.splice(a1, 2, [segs[a1][0], segs[b1][1]]);
      }
      // ponto de corte bom dentro de um trecho: começo de legenda perto do meio
      const midCut = ([x, y]) => {
        const want = (x + y) / 2;
        const c = phraseStarts.filter((p) => p > x + 1.5 && p < y - 1.5).sort((p, q) => Math.abs(p - want) - Math.abs(q - want))[0];
        return c ?? (y - x > 4 ? want : null);
      };
      if (segs.length >= 2) {
        // sobrou imagem: divide os trechos mais longos para usar todas
        while (segs.length < visuals.length) {
          const i = segs.reduce((bi, sg, j) => (sg[1] - sg[0] > segs[bi][1] - segs[bi][0] ? j : bi), 0);
          const c = midCut(segs[i]);
          if (c == null) break;
          segs.splice(i, 1, [segs[i][0], c], [c, segs[i][1]]);
        }
      } else {
        segs = []; // sem pontuação: trechos de 2 a 4 s
        const L = clamp(D / (visuals.length || Math.ceil(D / 3.5)), 2, 4);
        for (let x = 0; x < D - 0.05;) { let len = Math.min(L, D - x); if (D - x - len < 1.2) len = D - x; segs.push([x, x + len]); x += len; }
      }
      if (st.auto) {
        // trecho longo vira dois: duas fotos diferentes seguram mais a atenção
        for (let g = 0; g < 30; g++) {
          const i = segs.findIndex(([x, y]) => y - x > 6.2);
          if (i < 0) break;
          const c = midCut(segs[i]);
          if (c == null) break;
          segs.splice(i, 1, [segs[i][0], c], [c, segs[i][1]]);
        }
        const say = ([x, y]) => words.filter((w) => w.t0 - t0 >= x - 0.05 && w.t0 - t0 < y - 0.05).map((w) => w.w).join(' ').trim();
        const frases = segs.map(say);
        step('Escolhendo a foto de cada frase…');
        let buscas = null;
        const tema = [sc0?.titulo, sc0?.gancho, ...(sc0?.blocos || []).map((b) => b.narracao + (b.visual ? ` [foto: ${b.visual}]` : '')), sc0?.final].filter(Boolean).join('\n') || frases.join(' ');
        const r = await window.api.aiBuscas({ frases, tema, videos: st.videos });
        if (r.ok && r.data) buscas = r.data;
        else {
          const tudo = tema + ' ' + frases.join(' ');
          buscas = frases.map((f) => ({ busca: queryFrom(f, tudo), tipo: 'foto' }));
          if (st.videos && segs.length >= 3) { // sem IA: 2 lances em vídeo no meio, de preferência nas frases de ação
            const acao = /gol|dribl|lance|jogad|chut|falta|magia|genial|craque|bola no p[ée]/i;
            const idx = segs.map((_, k) => k).filter((k) => k > 0 && k < segs.length - 1);
            const pickV = [...idx.filter((k) => acao.test(frases[k])), Math.round(segs.length * 0.35), Math.round(segs.length * 0.7)]
              .filter((k, i, a) => idx.includes(k) && a.indexOf(k) === i).slice(0, 2);
            const nome = topName(tudo) || 'futebol';
            for (const k of pickV) buscas[k] = { busca: `${nome} ${/gol/i.test(frases[k]) ? 'gol' : 'dribles'}`.toLowerCase(), tipo: 'video' };
          }
        }
        Pin.reset();
        const got = [];
        for (let k = 0; k < segs.length; k++) {
          step(`Buscando no Pinterest ${k + 1} de ${segs.length}…`);
          let m = null;
          const need = segs[k][1] - segs[k][0];
          try { m = buscas[k].tipo === 'video' ? await Pin.fetchVideo(buscas[k].busca, { need }) : await Pin.fetchFirst(buscas[k].busca, 'foto'); }
          catch { try { if (buscas[k].tipo === 'video') m = await Pin.fetchFirst(queryFrom(frases[k], tema + ' ' + frases.join(' ')), 'foto'); } catch {} }
          got.push(m || got[k - 1] || visuals[k % (visuals.length || 1)] || null);
        }
        for (let k = 0; k < got.length; k++) if (!got[k]) got[k] = got.find(Boolean);
        if (!got[0]) throw new Error('Não consegui baixar nenhuma foto do Pinterest. Confira a internet.');
        visuals = got;
      }
      const used = {};
      const addClip = (m, len, move, zoom = 1) => {
        const c = { id: uid(), mediaId: m.id, fit: m.width > m.height * 2.2 ? 'blur' : 'cover', zoom, posX: 0, posY: 0, volume: 0, speed: 1, trans: 'corte', filter: 'estadio', adj: { b: 0, c: 0, s: 0, w: 0, v: 0 } };
        if (m.kind === 'image') { c.in = 0; c.out = len; c.move = move; }
        else {
          const off = used[m.id] || ((m.duration || 0) > len + 3 ? Math.min(1.5, (m.duration - len) * 0.15) : 0); // pula o começo parado
          c.in = (m.duration || len) - off < len ? Math.max(0, (m.duration || len) - len) : off;
          c.out = Math.min(m.duration || len, c.in + len);
          used[m.id] = c.out >= (m.duration || 0) - 0.3 ? 0 : c.out;
          c.move = 'nenhum';
        }
        P.video.push(c);
        return c.out - c.in;
      };
      let placed = 0;
      segs.forEach(([x, y], k) => {
        const m = visuals[k % visuals.length];
        const want = y - placed;
        const c = m.kind === 'image' && want > 6.5 ? midCut([placed, y]) : null;
        if (c != null) { // trecho longo: a mesma foto em dois enquadramentos
          placed += addClip(m, c - placed, 'aproximar');
          placed += addClip(m, y - placed, 'afastar', 1.15);
        } else placed += addClip(m, want, k % 2 ? 'afastar' : 'aproximar');
      });
      if (coverLater) {
        step('Fazendo a capa…');
        const _imgs = visuals.filter((m) => m.kind === 'image' && m.width && m.height);
        st.cover.media = (_imgs.slice().sort((a, b) => a.width / a.height - b.width / b.height)[0] || visuals.find((m) => m.kind === 'image') || visuals[0]).id;
        const png = await coverPng();
        const [cm] = await Library.importPaths([png]);
        await waitReady([cm.id]);
        P.video.unshift(coverClip(cm.id));
        P.cover = { ...st.cover, png: cm.id };
      }
      // 4) flash depois do gancho
      const sc = S.project.script;
      const hookT = sc?.gancho ? sc.gancho.split(/\s+/).filter(Boolean).length / 2.7 : 3;
      const lay = () => videoLayout();
      const firstAfter = lay().find((r) => r.start >= t0 + Math.max(1.5, hookT) - 0.8 && r.clip.mediaId !== P.video[0].mediaId) || lay()[Math.min(2, lay().length - 1)];
      if (firstAfter && firstAfter.start > t0 + 0.5) { firstAfter.clip.trans = 'flash'; firstAfter.clip.move = 'impacto'; }
      // 5) whoosh
      if (st.whoosh) {
        step('Pondo os efeitos sonoros…');
        for (const r of lay()) if (r.clip.trans && r.clip.trans !== 'corte') await Sfx.add(r.start, true);
      }
      // 6) música (repete se for curta) abaixando na voz
      if (st.music && st.music !== st.narr) {
        const mm = media(st.music);
        let s0 = t0;
        while (s0 < t0 + D - 0.1) {
          const dur = Math.min(mm.duration, t0 + D - s0);
          P.audio.push({ id: uid(), mediaId: mm.id, lane: 1, start: s0, in: 0, dur, volume: 0.55, fadeIn: s0 === t0 ? 0.3 : 0, fadeOut: s0 + dur >= t0 + D - 0.1 ? 1.2 : 0, duck: true, duckLevel: 0.18 });
          s0 += dur;
        }
      }
      // 7) logo e frase fixa
      const total = t0 + D;
      if (st.logo) P.overlays.push({ id: uid(), mediaId: st.logo, lane: 0, start: t0, in: 0, dur: D, x: 0.5, y: 0.9, scale: 0.22, volume: 0 });
      if (st.manchete && (st.cover.l1 || st.cover.l2)) P.texts.push({ id: uid(), lane: 1, start: t0, dur: D, text: [st.cover.l1, st.cover.l2].filter(Boolean).join(' '), style: 'destaque', size: 64, color: '', x: 0.5, y: 0.1, anim: 'nenhum', hl: '' });
      commit();
      Preview.seek(0);
      // 8) legenda amarela
      if (st.caps && !capsDone) {
        step('Fazendo a legenda…');
        $('#capStyle').value = 'amarela';
        $('#capAnim').value = 'pop';
        await Captions.run();
        for (const x of S.project.texts) if (x.auto) { x.y = 0.74; x.size = 64; }
        commit();
      }
      close();
      toast(`Vídeo montado: ${fmtShort(total)}. Confira na prévia e ajuste o que quiser.`, 'ok');
    } catch (e) {
      toast(e.message || String(e), 'err');
    } finally { btn.disabled = false; lbl.textContent = 'Montar vídeo'; }
  }

  // busca simples quando não tem IA: nomes próprios da frase (ou do vídeo todo) + "futebol"
  function topName(tudo) {
    const n = (tudo.match(/\b[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{3,}/g) || []).filter((x) => !/^(Deixa|Esse|Essa|Isso|Quem|Depois|Agora|Hoje|Então|Olha|Bola|Ouro|Copa|Real|Madrid|Barcelona|Barça)$/.test(x));
    const f = {}; for (const x of n) f[x] = (f[x] || 0) + 1;
    return Object.keys(f).sort((a, b) => f[b] - f[a])[0] || '';
  }
  function queryFrom(frase, tudo) {
    const nomes = (t) => (t.match(/\b[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{2,}(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{2,})*/g) || [])
      .filter((n) => !/^(Em|No|Na|Ele|Ela|Mas|Só|Um|Uma|Deixa|Esse|Essa|Isso|Quem|Que|Foi|Tem|Com|Para|Pra|Depois|Agora|Hoje|Então|Aí|Olha|Bola|Ouro|Copa)$/.test(n));
    // nome mais citado no vídeo todo = o assunto principal
    const freq = {};
    for (const n of nomes(tudo)) freq[n] = (freq[n] || 0) + 1;
    const top = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
    const own = [...new Set(nomes(frase))].slice(0, 2);
    const parts = own.length ? own : top.slice(0, 2);
    if (own.length && !own.some((n) => top.slice(0, 2).includes(n))) parts.unshift(top[0]);
    const ano = (frase.match(/\b(19|20)\d{2}\b/) || [''])[0];
    const extra = /bola de ouro/i.test(frase) ? 'bola de ouro' : /gol/i.test(frase) ? 'gol' : /ta[çc]a|t[íi]tulo|campe[ãa]o/i.test(frase) ? 'taça' : '';
    return [...parts.filter(Boolean).slice(0, 3), ano, extra].filter(Boolean).join(' ').toLowerCase() || 'futebol';
  }

  // refaz a capa pelo chat: troca frase, emoji ou foto e substitui os primeiros quadros
  async function redoCover(o = {}) {
    const P = S.project;
    const cv = { l1: '', l2: '', emoji: '😱', circle: null, at: 0.3, focusX: 0.5, ...(P.cover || {}), ...o };
    if (o.media && o.media !== P.cover?.media) cv.circle = null; // o círculo era no rosto da foto antiga
    const firstIsCover = P.cover && P.video[0]?.mediaId === P.cover.png;
    if (!media(cv.media)) cv.media = P.video.find((c, i) => !(firstIsCover && i === 0) && media(c.mediaId)?.kind === 'image')?.mediaId || P.video.find((c, i) => !(firstIsCover && i === 0))?.mediaId;
    if (!media(cv.media)) throw new Error('Não tem foto no vídeo para fazer a capa');
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const f = await mediaFrame(media(cv.media), cv.at);
    await document.fonts.load('400 40px Anton').catch(() => null);
    drawCover(c.getContext('2d'), 1080, 1920, { ...cv, ...(f || {}) });
    const r = await window.api.coverSave(c.toDataURL('image/png'), P.name || cv.l1 || 'capa');
    if (!r.ok) throw new Error(r.error);
    const [cm] = await Library.importPaths([r.data]);
    await waitReady([cm.id]);
    if (firstIsCover) P.video[0].mediaId = cm.id;
    else { // não tinha capa: entra no começo e empurra o resto
      P.video.unshift(coverClip(cm.id));
      for (const it of [...P.audio, ...P.texts, ...P.overlays]) it.start += CAPA_DUR;
    }
    P.cover = { ...cv, png: cm.id };
    commit();
    return P.cover;
  }

  $('#btnMontar')?.addEventListener('click', open);
  return { open, drawCover, redoCover, queryFrom, waitReady };
})();
