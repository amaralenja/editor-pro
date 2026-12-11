/* inicialização, barra de cima, controles e atalhos */
(() => {
  paintIcons();

  /* ---- nome do projeto ---- */
  const nameBox = $('#projectName');
  const nameInput = h('input', { class: 'name-input', spellcheck: 'false', title: 'Clique para renomear o projeto' });
  Object.assign(nameInput.style, { background: 'transparent', border: '0', outline: 'none', textAlign: 'center', color: 'inherit', width: '100%', WebkitAppRegion: 'no-drag', cursor: 'text' });
  nameBox.replaceChildren(nameInput);
  const syncName = () => { nameInput.value = S.project.name; document.title = S.project.name + ' · Editor PRO'; };
  nameInput.addEventListener('change', () => { S.project.name = nameInput.value.trim() || 'Projeto sem nome'; syncName(); autosave(); });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });

  /* ---- carregar projeto ---- */
  function loadProject(p, path) {
    Preview.pause();
    S.project = sanitizeProject(p);
    S.projectPath = path || null;
    S.status = {};
    S.sel = null;
    S.playhead = 0;
    syncName();
    Library.render();
    resetHistory();
    emit('change'); emit('select'); emit('time'); emit('loaded');
    Library.checkMissing();
    autosave();
  }

  $('#btnNew').addEventListener('click', () => {
    const has = S.project.video.length || S.project.audio.length || S.project.texts.length || S.project.overlays.length || Object.keys(S.project.media).length;
    if (has && !confirm('Começar um projeto novo?\nO projeto atual será fechado (salve antes se quiser guardar).')) return;
    loadProject(newProject(), null);
  });
  $('#btnOpen').addEventListener('click', async () => {
    const r = await window.api.projectOpen();
    if (!r.ok) return toast(r.error, 'err');
    if (!r.data) return;
    try { loadProject(JSON.parse(r.data.json), r.data.path); toast('Projeto aberto', 'ok'); }
    catch { toast('Esse arquivo de projeto está danificado', 'err'); }
  });
  async function save() {
    if (S.project.name === 'Projeto sem nome' && !S.projectPath) { /* o nome vem do arquivo */ }
    const r = await window.api.projectSave(serialize(), S.projectPath);
    if (!r.ok) return toast(r.error, 'err');
    if (!r.data) return;
    S.projectPath = r.data;
    if (S.project.name === 'Projeto sem nome') { S.project.name = r.data.split(/[\\/]/).pop().replace(/\.edpro$/i, ''); syncName(); }
    autosave();
    toast('Projeto salvo', 'ok');
  }
  $('#btnSave').addEventListener('click', save);
  $('#btnUndo').addEventListener('click', undo);
  $('#btnRedo').addEventListener('click', redo);
  on('history', () => { $('#btnUndo').disabled = !canUndo(); $('#btnRedo').disabled = !canRedo(); });
  $('#btnExport').addEventListener('click', () => Exporter.open());
  $('#btnImport').addEventListener('click', async () => {
    const r = await window.api.pickMedia();
    if (r.ok && r.data.length) Library.importPaths(r.data);
  });

  /* ---- controles de reprodução ---- */
  const playBtn = $('#btnPlay');
  on('play', (p) => { playBtn.firstElementChild.dataset.icon = p ? 'pause' : 'play'; paintIcons(playBtn); });
  playBtn.addEventListener('click', () => Preview.toggle());
  $('#btnStart').addEventListener('click', () => Preview.seek(0));
  $('#btnEnd').addEventListener('click', () => Preview.seek(totalVideo()));
  $('#btnBack').addEventListener('click', () => Preview.seek(S.playhead - 1));
  $('#btnFwd').addEventListener('click', () => Preview.seek(S.playhead + 1));
  const tCur = $('#tCur'), tTotal = $('#tTotal');
  on('time', () => { tCur.textContent = fmt(S.playhead); });
  on('change', () => {
    tTotal.textContent = fmt(totalVideo());
    $('#previewEmpty').hidden = S.project.video.length > 0 || S.project.texts.length > 0;
    Preview.refresh();
  });
  $('#chkGuides').addEventListener('change', (e) => { $('#guides').hidden = !e.target.checked; });

  /* ---- linha do tempo ---- */
  const zoom = $('#zoom');
  setRangeFill(zoom);
  zoom.addEventListener('input', () => Timeline.setZoom(+zoom.value));
  $('#chkSnap').addEventListener('change', (e) => { S.snap = e.target.checked; });
  $('#btnSplit').addEventListener('click', () => Actions.split());
  $('#btnDelete').addEventListener('click', () => Actions.removeSelected());

  /* ---- linha do tempo maior ou menor (arrastar a barrinha) ---- */
  const resizer = $('#tlResizer');
  const setTl = (px) => {
    const v = clamp(Math.round(px), 160, Math.max(200, window.innerHeight - 44 - 260));
    document.body.style.setProperty('--tl-h', v + 'px');
    return v;
  };
  setTl(+localStorage.getItem('tlHeight') || 300);
  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add('on');
    const y0 = e.clientY, h0 = $('#timeline').getBoundingClientRect().height;
    const move = (ev) => { setTl(h0 + (y0 - ev.clientY)); };
    const up = () => {
      resizer.classList.remove('on');
      resizer.removeEventListener('pointermove', move);
      resizer.removeEventListener('pointerup', up);
      localStorage.setItem('tlHeight', Math.round($('#timeline').getBoundingClientRect().height));
      Timeline.render();
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up);
  });
  resizer.addEventListener('dblclick', () => { localStorage.setItem('tlHeight', setTl(300)); Timeline.render(); });
  window.addEventListener('resize', () => setTl($('#timeline').getBoundingClientRect().height));

  /* ---- atalhos ---- */
  window.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') { if (e.key === 'Escape') e.target.blur(); return; }
    if (!$('#exportModal').hidden) { if (e.key === 'Escape' && !Exporter.isRunning()) $('#exportModal').hidden = true; return; }
    if (!$('#settingsModal').hidden) { if (e.key === 'Escape') $('#settingsModal').hidden = true; return; }
    if (!$('#dash').hidden) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (e.ctrlKey && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (e.ctrlKey && k === 's') { e.preventDefault(); save(); }
    else if (e.ctrlKey && k === 'e') { e.preventDefault(); Exporter.open(); }
    else if (e.ctrlKey || e.altKey) return;
    else if (e.code === 'Space') { e.preventDefault(); Preview.toggle(); }
    else if (k === 's') Actions.split();
    else if (k === 'delete' || k === 'backspace') Actions.removeSelected();
    else if (k === 'arrowleft') { e.preventDefault(); Preview.seek(S.playhead - (e.shiftKey ? 1 : 1 / FPS)); }
    else if (k === 'arrowright') { e.preventDefault(); Preview.seek(S.playhead + (e.shiftKey ? 1 : 1 / FPS)); }
    else if (k === 'home') Preview.seek(0);
    else if (k === 'end') Preview.seek(totalVideo());
    else if (k === 'escape') select(null);
  });

  /* ---- arrastar arquivos do Windows ---- */
  const overlay = $('#dropOverlay');
  let dragDepth = 0;
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; overlay.hidden = false; });
  window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) overlay.hidden = true; });
  window.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0; overlay.hidden = true;
    const files = Array.from(e.dataTransfer?.files || []);
    const paths = files.map((f) => window.api.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    showTab('media');
    const overTimeline = $('#timeline').contains(document.elementFromPoint(e.clientX, e.clientY));
    const added = await Library.importPaths(paths);
    if (overTimeline) for (const m of added) if (S.status[m.id]?.state === 'ready') (m.kind === 'audio' ? Actions.addAudio(m, 0) : Actions.addVideo(m));
  });

  /* ---- atualização automática ---- */
  const pill = $('#updatePill');
  window.api.onUpdateStatus((s) => {
    pill.hidden = false;
    if (s.state === 'pronto') {
      pill.classList.add('ready');
      pill.textContent = `Versão ${s.version} pronta · Reiniciar e atualizar`;
      pill.onclick = () => { if (Exporter.isRunning()) return toast('Espere a exportação terminar'); window.api.installUpdate(); };
    } else {
      pill.classList.remove('ready');
      pill.textContent = s.pct != null ? `Baixando atualização ${Math.round(s.pct)}%` : 'Baixando atualização…';
      pill.onclick = null;
    }
  });

  /* ---- começar: recupera o último trabalho ---- */
  (async () => {
    const r = await window.api.autosaveRead();
    let ok = false;
    if (r.ok && r.data) {
      try { const o = JSON.parse(r.data); loadProject(o.project, o.projectPath); ok = true; } catch {}
    }
    if (!ok) loadProject(newProject(), null);
    const info = await window.api.appInfo();
    if (info.ok) document.querySelector('.brand').title = 'Versão ' + info.data.version;
  })();
})();
document.fonts && Promise.all(FONTS_TO_LOAD.map((f) => document.fonts.load(f).catch(() => null))).then(() => Preview.refresh());
