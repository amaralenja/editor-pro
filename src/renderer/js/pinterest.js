/* Pinterest: busca, baixa na maior resolução e importa na biblioteca. Usado pelo chat e pelo Montador. */
const Pin = (() => {
  let logged = null;
  const usedHashes = new Set(); // não repete a mesma foto no mesmo vídeo

  async function status(force) {
    if (logged == null || force) { const r = await window.api.pinStatus(); logged = r.ok ? !!r.data : false; }
    return logged;
  }
  async function search(q, limit = 30) {
    const r = await window.api.pinSearch(q, limit);
    if (!r.ok) throw new Error(r.error);
    logged = r.data.logged;
    return r.data.items;
  }
  const waitMedia = async (id) => {
    for (let i = 0; i < 240 && S.status[id] && !['ready', 'error'].includes(S.status[id].state); i++) await new Promise((r) => setTimeout(r, 250));
  };
  // acha e importa o melhor resultado. tipo: 'foto' | 'video'. skip: pula N resultados bons ("outra foto")
  async function fetchFirst(q, tipo = 'foto', { skip = 0, onStep } = {}) {
    const items = await search(q);
    let list = items.filter((it) => !usedHashes.has(it.hash));
    if (tipo === 'video') {
      const vids = list.filter((it) => it.video && it.pin);
      if (!vids.length) {
        if (!logged) throw new Error('Para pôr vídeos do Pinterest, entre na sua conta do Pinterest em Configurações (engrenagem).');
        throw new Error(`Não achei vídeo no Pinterest para "${q}"`);
      }
      list = vids;
    } else list = list.filter((it) => !it.video);
    if (!list.length) list = items.filter((it) => !it.video);
    // fotos em pé e maiores primeiro (o vídeo é vertical)
    if (tipo !== 'video') list = list.map((it, i) => ({ it, s: i - (it.h > it.w * 1.1 ? 3 : 0) })).sort((a, b) => a.s - b.s).map((x) => x.it);
    let good = 0, last = null;
    for (const it of list.slice(0, 10)) {
      onStep?.(tipo === 'video' ? 'Baixando o vídeo…' : 'Baixando a foto…');
      const r = await window.api.pinFetch(it);
      if (!r.ok) { last = r.error; continue; }
      let m = Object.values(S.project.media).find((x) => x.path === r.data);
      if (!m) { [m] = await Library.importPaths([r.data]); if (!m) continue; await waitMedia(m.id); }
      if (S.status[m.id]?.state === 'error') continue;
      if (m.kind === 'image' && Math.max(m.width || 0, m.height || 0) < 480) continue; // pequena demais: fica borrada
      if (good++ < skip) continue;
      usedHashes.add(it.hash);
      m.pinQuery = q;
      return m;
    }
    throw new Error(last || `Não achei uma ${tipo === 'video' ? 'vídeo' : 'foto'} boa no Pinterest para "${q}"`);
  }
  function reset() { usedHashes.clear(); }
  return { status, search, fetchFirst, reset, waitMedia };
})();
