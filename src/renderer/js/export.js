/* janela de exportação */
const Exporter = (() => {
  const modal = $('#exportModal');
  let quality = 'hd', lastOut = null, running = false;

  const view = (v) => $$('.m-view', modal).forEach((x) => { x.hidden = x.dataset.view !== v; });
  const close = () => { if (!running) modal.hidden = true; };
  $$('[data-close]', modal).forEach((b) => b.addEventListener('click', close));
  modal.addEventListener('pointerdown', (e) => { if (e.target === modal) close(); });
  $$('#exQuality .opt').forEach((b) => b.addEventListener('click', () => {
    quality = b.dataset.q;
    $$('#exQuality .opt').forEach((x) => x.classList.toggle('active', x === b));
  }));

  function open() {
    if (!S.project.video.length) { toast('Coloque pelo menos um vídeo ou foto na linha do tempo'); return; }
    const notReady = S.project.video.concat(S.project.audio, S.project.overlays).map((c) => S.status[c.mediaId]).find((s) => s && s.state !== 'ready');
    if (notReady) { toast(notReady.state === 'missing' ? 'Tem arquivo que não foi encontrado no PC. Remova ou importe de novo.' : 'Espere os arquivos terminarem de carregar', 'err'); return; }
    Preview.pause();
    const base = (S.project.name && S.project.name !== 'Projeto sem nome' ? S.project.name : 'video-futebol')
      .replace(/[\\/:*?"<>|]/g, '').trim() || 'video';
    const d = new Date();
    $('#exName').value = `${base}-${String(d.getDate()).padStart(2, '0')}${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    view('setup');
    modal.hidden = false;
    prepYt();
  }

  /* ---------- YouTube (Zernio) ---------- */
  let ytChannel = null;
  const ytPost = $('#ytPost'), ytFields = $('#ytFields');
  ytPost.addEventListener('change', () => { ytFields.hidden = !ytPost.checked; if (ytPost.checked) checkYt(); });
  async function prepYt() {
    const p = S.project.post || {};
    $('#ytTitle').value = p.titulo || '';
    $('#ytDesc').value = p.descricao || '';
    $('#ytTags').value = (p.tags || []).join(', ');
    $('#ytPrivacy').value = p.privacidade || 'public';
    ytFields.hidden = !ytPost.checked;
    if (ytPost.checked) checkYt();
    renderWhen();
  }
  async function checkYt() {
    const box = $('#ytChan');
    const st = await Settings.get();
    if (!st.zernio) { box.innerHTML = ''; box.append('Falta conectar o YouTube. ', h('a', { href: '#', style: { color: 'var(--green)' }, onclick: (e) => { e.preventDefault(); Settings.open(); } }, 'Abrir Configurações')); ytChannel = null; return; }
    box.textContent = 'Carregando canal…';
    const r = await window.api.ytChannels();
    if (!r.ok) { box.textContent = r.error; ytChannel = null; return; }
    ytChannel = r.data.list.find((c) => c.id === r.data.selected) || null;
    box.textContent = ytChannel ? `Vai postar em: ${ytChannel.name}` : 'Nenhum canal conectado. Conecte em Configurações.';
  }
  function saveMeta() {
    S.project.post = {
      titulo: $('#ytTitle').value.trim(), descricao: $('#ytDesc').value.trim(),
      tags: $('#ytTags').value.split(',').map((x) => x.trim()).filter(Boolean), privacidade: $('#ytPrivacy').value,
    };
    autosave();
    return S.project.post;
  }
  async function aiMeta() {
    const st = await Settings.get();
    if (!st.anthropic) { toast('Coloque sua chave da Anthropic em Configurações'); return null; }
    const narr = narratedText();
    if (!narr && !scriptText()) toast('Dica: rode a legenda automática antes, assim a IA lê o que foi narrado');
    const r = await window.api.aiPostagem({ narrado: narr, roteiro: scriptText(), nome: S.project.name });
    if (!r.ok) { toast(r.error, 'err'); return null; }
    $('#ytTitle').value = r.data.titulo; $('#ytDesc').value = r.data.descricao; $('#ytTags').value = r.data.tags.join(', ');
    return saveMeta();
  }
  $('#ytAi').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true; b.lastChild.textContent = 'Escrevendo…';
    await aiMeta();
    b.disabled = false; b.lastChild.textContent = 'Gerar com IA';
  });
  ['#ytTitle', '#ytDesc', '#ytTags', '#ytPrivacy'].forEach((s) => $(s).addEventListener('change', saveMeta));

  /* quando postar: agora ou agendado */
  const ytWhen = { mode: 'now', date: null };
  function renderWhen() {
    $$('#ytWhenMode button').forEach((b) => b.classList.toggle('on', b.dataset.m === ytWhen.mode));
    const box = $('#ytSched');
    box.hidden = ytWhen.mode !== 'schedule';
    box.innerHTML = '';
    if (ytWhen.mode === 'schedule') box.append(SchedPicker.build(ytWhen.date, (d) => { ytWhen.date = d; }));
  }
  $$('#ytWhenMode button').forEach((b) => b.addEventListener('click', () => { ytWhen.mode = b.dataset.m; renderWhen(); }));

  async function postYt(file) {
    const res = $('#ytResult'), bar = $('#ytBar'), stt = $('#ytStatus');
    res.hidden = false; bar.style.width = '0%';
    let meta = saveMeta();
    if (!meta.titulo) { stt.textContent = 'IA escrevendo título e descrição…'; meta = (await aiMeta()) || meta; }
    if (!meta.titulo) meta.titulo = S.project.name;
    stt.textContent = 'Enviando para o YouTube…';
    running = true;
    const when = ytWhen.mode === 'schedule' && ytWhen.date ? { scheduledFor: ytWhen.date.toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {};
    if (when.scheduledFor && ytWhen.date.getTime() < Date.now() + 2 * 60000) { stt.textContent = '❌ O horário escolhido passou enquanto exportava. O vídeo ficou salvo no computador: agende de novo com outro horário.'; return; }
    const r = await window.api.ytUpload(file, { ...meta, ...when, accountId: ytChannel?.id });
    running = false;
    if (!r.ok) { stt.textContent = '❌ ' + r.error; return; }
    bar.style.width = '100%';
    stt.innerHTML = '';
    if (r.data.scheduled) stt.append('✅ Agendado para ' + new Date(r.data.scheduled).toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '. Veja ou mude o horário em Painel → Agendados.');
    else if (r.data.url) stt.append('✅ Postado! ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); window.api.openExternal(r.data.url); } }, r.data.url));
    else stt.append('✅ Enviado! O YouTube ainda está processando; o link aparece no seu canal em alguns minutos.');
  }
  window.api.onYtProgress(({ pct, stage }) => {
    $('#ytBar').style.width = (pct || 0) + '%';
    if (stage) $('#ytStatus').textContent = `${stage} ${Math.round(pct || 0)}%`;
  });

  async function go() {
    const name = ($('#exName').value || 'video').replace(/[\\/:*?"<>|]/g, '').trim() + '.mp4';
    const pick = await window.api.chooseExport(name);
    if (!pick.ok || !pick.data) return;
    if (ytPost.checked && !ytChannel) { toast('Conecte um canal do YouTube em Configurações ou desmarque a postagem', 'err'); return; }
    saveMeta();
    if (ytPost.checked && ytWhen.mode === 'schedule' && (!ytWhen.date || ytWhen.date.getTime() < Date.now() + 5 * 60000)) { toast('Escolha um dia e horário no futuro para agendar', 'err'); return; }
    await Promise.all(FONTS_TO_LOAD.map((f) => document.fonts.load(f).catch(() => null)));
    if (S.project.audio.some((a) => a.duck)) { setPct(0, 'Ouvindo onde tem voz…'); await Voice.ensure(); }
    const job = buildJob(pick.data, quality);
    view('progress');
    setPct(0, 'Preparando…');
    running = true;
    const r = await window.api.exportVideo(job);
    running = false;
    if (!r.ok) {
      if (r.error === 'CANCELADO') { view('setup'); toast('Exportação cancelada'); return; }
      view('setup');
      toast(r.error, 'err');
      return;
    }
    lastOut = r.data;
    $('#exPath').textContent = lastOut;
    $('#ytResult').hidden = true;
    view('done');
    if (ytPost.checked && ytChannel) postYt(lastOut);
  }

  function buildJob(outPath, quality) {
    const W = quality === 'leve' ? 720 : 1080, H = quality === 'leve' ? 1280 : 1920;
    const total = totalVideo();
    return {
      width: W, height: H, quality, outPath, total,
      clips: S.project.video.map((c) => {
        const m = media(c.mediaId);
        return {
          kind: m.kind, src: m.path, in: c.in, dur: clipDur(c), hasAudio: m.hasAudio,
          sw: m.width, sh: m.height, fit: c.fit, zoom: c.zoom, posX: c.posX, posY: c.posY, volume: c.volume, grade: filterParams(c),
          speed: clipSpeed(c), move: c.move, trans: c.trans,
        };
      }),
      audios: S.project.audio.filter((a) => a.start < total - 0.01).map((a) => {
        const m = media(a.mediaId);
        const dur = Math.min(a.dur, total - a.start);
        return { src: m.path, in: a.in, dur, start: a.start, volume: a.volume, fadeIn: a.fadeIn, fadeOut: Math.min(a.fadeOut, dur), duck: a.duck ? Voice.spansFor({ ...a, dur }) : null, duckLevel: a.duckLevel };
      }),
      overlays: [...S.project.overlays].sort((a, b) => a.lane - b.lane).filter((o) => o.start < total - 0.01).map((o) => {
        const m = media(o.mediaId);
        const r = overlayRect(o, m, W, H);
        return { kind: m.kind, src: m.path, in: o.in, dur: Math.min(o.dur, total - o.start), start: o.start, hasAudio: m.hasAudio, volume: o.volume, w: r.w, h: r.h, x: r.x, y: r.y };
      }),
      texts: [...S.project.texts].sort((a, b) => a.lane - b.lane).filter((t) => t.start < total - 0.01 && String(t.text).trim())
        .map((t) => ({ start: t.start, end: Math.min(t.start + t.dur, total), ...textExport(t, W, H) })).filter((t) => t.png || t.frames),
    };
  }
  function setPct(p, stage) {
    $('#exPct').textContent = Math.floor(p) + '%';
    $('#exBar').style.width = p + '%';
    if (stage) $('#exStage').textContent = stage;
  }
  window.api.onExportProgress(({ pct, stage }) => setPct(pct, stage));
  $('#exGo').addEventListener('click', go);
  $('#exCancel').addEventListener('click', () => window.api.cancelExport());
  $('#exOpen').addEventListener('click', () => lastOut && window.api.openPath(lastOut));
  $('#exFolder').addEventListener('click', () => lastOut && window.api.showInFolder(lastOut));
  return { open, buildJob, isRunning: () => running };
})();
