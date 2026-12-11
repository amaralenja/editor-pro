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
    const notReady = S.project.video.concat(S.project.audio).map((c) => S.status[c.mediaId]).find((s) => s && s.state !== 'ready');
    if (notReady) { toast(notReady.state === 'missing' ? 'Tem arquivo que não foi encontrado no PC. Remova ou importe de novo.' : 'Espere os arquivos terminarem de carregar', 'err'); return; }
    Preview.pause();
    const base = (S.project.name && S.project.name !== 'Projeto sem nome' ? S.project.name : 'video-futebol')
      .replace(/[\\/:*?"<>|]/g, '').trim() || 'video';
    const d = new Date();
    $('#exName').value = `${base}-${String(d.getDate()).padStart(2, '0')}${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    view('setup');
    modal.hidden = false;
  }

  async function go() {
    const name = ($('#exName').value || 'video').replace(/[\\/:*?"<>|]/g, '').trim() + '.mp4';
    const pick = await window.api.chooseExport(name);
    if (!pick.ok || !pick.data) return;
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
    view('done');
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
          sw: m.width, sh: m.height, fit: c.fit, zoom: c.zoom, posX: c.posX, posY: c.posY, volume: c.volume,
        };
      }),
      audios: S.project.audio.filter((a) => a.start < total - 0.01).map((a) => {
        const m = media(a.mediaId);
        const dur = Math.min(a.dur, total - a.start);
        return { src: m.path, in: a.in, dur, start: a.start, volume: a.volume, fadeIn: a.fadeIn, fadeOut: Math.min(a.fadeOut, dur) };
      }),
      texts: [...S.project.texts].sort((a, b) => a.lane - b.lane).filter((t) => t.start < total - 0.01 && String(t.text).trim())
        .map((t) => ({ start: t.start, end: Math.min(t.start + t.dur, total), png: textToPng(t, W, H) })),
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
