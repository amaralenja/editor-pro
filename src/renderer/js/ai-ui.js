/* legenda automática (cada frase vira um bloco solto) e roteiro com IA */

/* texto do roteiro salvo no projeto, usado como contexto pela IA */
function scriptText() {
  const s = S.project.script;
  if (!s) return '';
  return [s.titulo, s.gancho, ...(s.blocos || []).map((b) => b.narracao), s.final].filter(Boolean).join('\n');
}
/* o que foi narrado: transcrição (ou as legendas, se a pessoa editou) */
function narratedText() {
  const caps = S.project.texts.filter((t) => t.auto).sort((a, b) => a.start - b.start).map((t) => t.text);
  if (caps.length) return caps.join(' ');
  return (S.project.transcript || []).map((w) => w.w).join(' ');
}

const Captions = (() => {
  // visual e efeito escolhidos antes de gerar
  const capStyle = $('#capStyle'), capAnim = $('#capAnim');
  for (const [k, st] of Object.entries(TEXT_STYLES)) if (st.caption) capStyle.append(h('option', { value: k }, st.label));
  for (const [k, l] of Object.entries(TEXT_ANIMS)) capAnim.append(h('option', { value: k }, l));
  capStyle.value = 'impacto'; capAnim.value = 'karaoke';
  on('loaded', () => {
    const t = S.project.texts.find((x) => x.auto);
    if (t && TEXT_STYLES[t.style]?.caption) capStyle.value = t.style;
    if (t && TEXT_ANIMS[t.anim]) capAnim.value = t.anim;
  });
  const btn = $('#btnCaptions'), prog = $('#capProgress'), bar = $('#capBar'), status = $('#capStatus');
  let busy = false;
  window.api.onCaptionProgress(({ stage, pct }) => {
    bar.style.width = (pct || 0) + '%';
    status.textContent = stage + (pct ? ` ${Math.round(pct)}%` : '');
  });

  function sources() {
    const out = [];
    for (const r of videoLayout()) {
      const m = media(r.clip.mediaId);
      if (m && m.kind === 'video' && m.hasAudio && (r.clip.volume ?? 1) > 0) out.push({ src: m.path, in: r.clip.in, dur: r.dur, start: r.start, volume: r.clip.volume, speed: clipSpeed(r.clip) });
    }
    for (const a of S.project.audio) { const m = media(a.mediaId); if (m && !a.duck && !a.sfx) out.push({ src: m.path, in: a.in, dur: a.dur, start: a.start, volume: a.volume }); }
    for (const o of S.project.overlays) { const m = media(o.mediaId); if (m && m.kind === 'video' && m.hasAudio && o.volume > 0) out.push({ src: m.path, in: o.in, dur: o.dur, start: o.start, volume: o.volume }); }
    return out;
  }

  /* junta as palavras em frases curtas: até 3 palavras / 22 letras, quebra em pontuação e pausas */
  function group(words) {
    const sel = (typeof $ === 'function' && $('#capLen')?.value) || '3';
    const MAXW = sel === '1' ? 1 : sel === '2' ? 2 : sel === 'frase' ? 7 : 3;
    const MAXL = sel === '1' ? 16 : sel === '2' ? 18 : sel === 'frase' ? 42 : 22;
    const out = [];
    let cur = null;
    const flush = () => { if (cur) { out.push(cur); cur = null; } };
    for (const w of words) {
      const word = w.w.trim();
      if (!word) continue;
      if (cur) {
        const gap = w.t0 - cur.t1;
        const len = (cur.text + ' ' + word).length;
        if (gap > 0.6 || cur.n >= MAXW || len > MAXL || w.t1 - cur.t0 > 2.5) flush();
      }
      if (!cur) cur = { text: word, t0: w.t0, t1: w.t1, n: 1, words: [{ t0: w.t0, t1: w.t1 }] };
      else { cur.text += ' ' + word; cur.t1 = w.t1; cur.n++; cur.words.push({ t0: w.t0, t1: w.t1 }); }
      if (/[.!?;:,]$/.test(word)) flush();
    }
    flush();
    // tempo mínimo de leitura e sem sobreposição
    for (let i = 0; i < out.length; i++) {
      const c = out[i], next = out[i + 1];
      c.t1 = Math.max(c.t1, c.t0 + 0.4);
      if (next && c.t1 > next.t0) c.t1 = Math.max(c.t0 + 0.15, next.t0);
      if (next && next.t0 - c.t1 < 0.25) c.t1 = next.t0; // emenda frases próximas para não piscar
      c.text = c.text.replace(/[.,;:]+$/, '');
    }
    return out;
  }

  async function run() {
    if (busy) return;
    const src = sources();
    if (!src.length) return toast('Coloque a narração ou um vídeo com som na linha do tempo primeiro', 'err');
    const old = S.project.texts.filter((t) => t.auto);
    if (old.length && !confirm(`Já tem ${old.length} legendas automáticas. Trocar pelas novas?`)) return;
    busy = true; btn.disabled = true; prog.hidden = false; bar.style.width = '0%'; status.textContent = 'Preparando…';
    try {
      const r = await window.api.captions({ total: Math.max(projectEnd(), 0.5), sources: src });
      if (!r.ok) throw new Error(r.error);
      S.project.transcript = r.data;
      const groups = group(r.data);
      if ($('#capAi').checked) {
        const st = await Settings.get();
        if (st.anthropic) {
          status.textContent = 'IA corrigindo nomes e acentos…'; bar.style.width = '100%';
          const fix = await window.api.aiLegendas(groups.map((g) => g.text), scriptText());
          if (fix.ok && Array.isArray(fix.data)) fix.data.forEach((t, i) => { if (String(t).trim()) groups[i].text = String(t).trim().replace(/[.,;:]+$/, ''); });
          else if (!fix.ok) toast('Correção da IA não rodou: ' + fix.error, 'err');
        }
      }
      // estilo: usa o visual da legenda antiga, se a pessoa já tinha ajustado
      const pickStyle = $('#capStyle')?.value, pickAnim = $('#capAnim')?.value;
      const look = old[0] && (!pickStyle || (old[0].style === pickStyle && (old[0].anim || 'nenhum') === pickAnim))
        ? { style: old[0].style, size: old[0].size, color: old[0].color, x: old[0].x, y: old[0].y, anim: old[0].anim, hl: old[0].hl }
        : { style: pickStyle || 'falada', size: (TEXT_STYLES[pickStyle] || {}).upper ? 70 : 74, color: '', x: old[0]?.x ?? 0.5, y: old[0]?.y ?? 0.7, anim: pickAnim || 'pop', hl: '' };
      S.project.texts = S.project.texts.filter((t) => !t.auto);
      // trilha própria para as legendas: a primeira trilha de texto que estiver vazia
      let lane = old[0]?.lane;
      if (lane == null) {
        lane = 0;
        while (S.project.texts.some((t) => t.lane === lane)) lane++;
        S.project.tracks.text = Math.max(S.project.tracks.text, lane + 1);
      }
      for (const g of groups) S.project.texts.push({ id: uid(), lane, start: g.t0, dur: Math.max(0.15, g.t1 - g.t0), text: g.text, auto: true, words: (g.words || []).map((w) => ({ t0: Math.max(0, w.t0 - g.t0), t1: Math.max(0, w.t1 - g.t0) })), ...look });
      commit(); Preview.refresh();
      toast(`${groups.length} legendas criadas. Clique em uma para mover ou editar.`, 'ok');
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      busy = false; btn.disabled = false; prog.hidden = true;
    }
  }
  btn.addEventListener('click', run);

  function applyToAll(t) {
    for (const x of S.project.texts) if (x.auto) Object.assign(x, { style: t.style, size: t.size, color: t.color, x: t.x, y: t.y, anim: t.anim, hl: t.hl });
    commit(); Preview.refresh(); toast('Visual aplicado em todas as legendas', 'ok');
  }
  // "mexeu em uma, muda todas": visual, cor, efeito, tamanho e posição iguais em todas as legendas automáticas
  let linked = localStorage.getItem('capLinked') !== '0';
  function sync(t) {
    if (!t || !t.auto || !linked) return;
    for (const x of S.project.texts) if (x.auto && x !== t) Object.assign(x, { style: t.style, size: t.size, color: t.color, x: t.x, y: t.y, anim: t.anim, hl: t.hl });
  }
  const setLinked = (v) => { linked = !!v; localStorage.setItem('capLinked', linked ? '1' : '0'); };
  return { run, applyToAll, group, sync, isLinked: () => linked, setLinked };
})();

const Script = (() => {
  const out = $('#scriptOut'), btn = $('#btnScript');
  let busy = false;

  function render() {
    out.innerHTML = '';
    const s = S.project.script;
    if (!s) return;
    // texto limpo para colar no ElevenLabs: só o que é falado, sem emoji nem marcação; quebra de linha = pausa
    const narr = [s.gancho, ...(s.blocos || []).map((b) => b.narracao), s.final].filter(Boolean)
      .map((x) => String(x).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/[*_#"“”]/g, '').replace(/\s+/g, ' ').trim())
      .filter(Boolean).join('\n\n');
    const words = narr.split(/\s+/).filter(Boolean).length;
    const copy = () => { navigator.clipboard.writeText(narr); toast('Texto copiado. Cole no ElevenLabs e gere a voz.', 'ok'); };
    const ta = h('textarea', { class: 'input el-text', rows: 7, readonly: 'readonly', spellcheck: 'false' });
    ta.value = narr;
    ta.addEventListener('focus', () => ta.select());
    const box = h('div', { class: 'sc-out' },
      h('div', { class: 'sc-title' }, s.titulo || 'Roteiro'),
      h('div', { class: 'el-card' },
        h('div', { class: 'el-head' }, icon('mic'), h('b', {}, 'Texto para o ElevenLabs'), h('small', {}, `${words} palavras · ~${Math.round(words / 2.7)} s`)),
        ta,
        h('div', { class: 'row' },
          h('button', { class: 'btn-primary', onclick: copy }, icon('copy'), 'Copiar texto'),
          h('button', { class: 'btn-ghost', onclick: () => window.api.openExternal('https://elevenlabs.io/app/speech-synthesis/text-to-speech') }, icon('external'), 'Abrir ElevenLabs')),
        h('ol', { class: 'el-steps' },
          h('li', {}, 'Copie o texto e cole no ElevenLabs.'),
          h('li', {}, 'Gere a voz e baixe o arquivo (MP3).'),
          h('li', {}, 'Volte aqui e clique em "Importar a voz" (ou arraste o arquivo para a aba Mídia).'),
          h('li', {}, 'Clique em "Montar o vídeo pronto": o editor legenda e busca as fotos e vídeos sozinho.')),
        h('button', { class: 'btn-ghost wide', onclick: () => $('#btnImport').click() }, icon('upload'), 'Importar a voz')),
      h('div', { class: 'row' },
        h('button', { class: 'btn-ghost', onclick: placeTexts, title: 'Coloca os textos de tela na linha do tempo' }, icon('text'), 'Textos na tela')));
    const blk = (label, text, extra) => h('div', { class: 'sc-block' }, h('b', {}, label), h('p', {}, text), extra || null);
    if (s.gancho) box.append(blk('Gancho (primeiros 2 s)', s.gancho));
    (s.blocos || []).forEach((b, i) => box.append(blk(`Parte ${i + 1}${b.texto_tela ? ' · tela: ' + b.texto_tela : ''}`, b.narracao, b.visual ? h('small', {}, '🎬 ' + b.visual) : null)));
    if (s.final) box.append(blk('Final', s.final));
    if (s.hashtags?.length) box.append(h('div', { class: 'sc-tags' }, s.hashtags.join(' ')));
    if (s.capa) box.append(blk('Frase da capa', `${s.capa.linha1} / ${s.capa.linha2}`));
    box.append(h('button', { class: 'btn-primary wide', style: { marginTop: '10px' }, onclick: () => Montador.open() }, icon('wand'), 'Montar o vídeo pronto'));
    out.append(box);
  }

  /* espalha os "texto_tela" pela duração estimada de cada bloco */
  function placeTexts() {
    const s = S.project.script;
    if (!s) return;
    const parts = [{ n: s.gancho, t: '' }, ...(s.blocos || []).map((b) => ({ n: b.narracao, t: b.texto_tela }))];
    let t = 0, lane = 0;
    while (S.project.texts.some((x) => x.lane === lane && !x.auto) && lane < 11) lane++;
    if (S.project.texts.some((x) => x.lane === lane)) lane = S.project.tracks.text;
    S.project.tracks.text = Math.max(S.project.tracks.text, lane + 1);
    let n = 0;
    for (const p of parts) {
      const d = Math.max(1.5, String(p.n || '').split(/\s+/).filter(Boolean).length / 2.7);
      if (p.t && p.t.trim()) { S.project.texts.push({ id: uid(), lane, start: t, dur: Math.min(d, 4), text: p.t.trim(), style: 'destaque', size: 78, color: '', x: 0.5, y: 0.18 }); n++; }
      t += d;
    }
    commit(); Preview.refresh();
    toast(n ? `${n} textos colocados. Ajuste o tempo depois de pôr a narração.` : 'Esse roteiro não tem textos de tela', n ? 'ok' : '');
  }

  btn.addEventListener('click', async () => {
    if (busy) return;
    const tema = $('#scTema').value.trim();
    if (!tema) { $('#scTema').focus(); return toast('Escreva sobre o que é o vídeo'); }
    const st = await Settings.get();
    if (!st.anthropic) { toast('Coloque sua chave da Anthropic em Configurações'); return Settings.open(); }
    if (S.project.script && !confirm('Trocar o roteiro atual por um novo?')) return;
    busy = true; btn.disabled = true; btn.lastChild.textContent = 'Escrevendo roteiro…';
    const r = await window.api.aiRoteiro({ tema, formato: $('#scFormato').selectedOptions[0].text, duracao: +$('#scDuracao').value, tom: $('#scTom').value });
    busy = false; btn.disabled = false; btn.lastChild.textContent = 'Gerar roteiro';
    if (!r.ok) return toast(r.error, 'err');
    S.project.script = { ...r.data, tema };
    remember([tema]);
    autosave(); render();
    out.querySelector('.el-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // sem ideia de assunto: a IA sugere 6; clicou, vira o tema. Não repete o que já sugeriu ou já virou roteiro
  const idBox = $('#ideias'), idBtn = $('#btnIdeias');
  const seen = () => { try { return JSON.parse(localStorage.getItem('ideiasVistas') || '[]'); } catch { return []; } };
  const remember = (list) => localStorage.setItem('ideiasVistas', JSON.stringify([...seen(), ...list].slice(-80)));
  idBtn.addEventListener('click', async () => {
    if (idBtn.disabled) return;
    const st = await Settings.get();
    if (!st.anthropic && !window.__ideiasAi) { toast('Coloque sua chave da Anthropic em Configurações'); return Settings.open(); }
    idBtn.disabled = true; const lbl = idBtn.lastChild; lbl.textContent = 'Pensando em assuntos…';
    const r = await (window.__ideiasAi || window.api.aiIdeias)({ formato: $('#scFormato').selectedOptions[0].text, evitar: seen() });
    idBtn.disabled = false; lbl.textContent = 'Outras ideias';
    if (!r.ok) return toast(r.error, 'err');
    remember(r.data.map((x) => x.tema));
    idBox.innerHTML = '';
    for (const it of r.data) {
      const b = h('button', { class: 'ideia' }, h('b', {}, it.tema), h('small', {}, it.porque));
      b.addEventListener('click', () => {
        $('#scTema').value = it.tema;
        [...idBox.children].forEach((x) => x.classList.toggle('on', x === b));
        btn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        btn.classList.add('pulse'); setTimeout(() => btn.classList.remove('pulse'), 1600);
      });
      idBox.append(b);
    }
  });

  on('loaded', () => { render(); if (S.project.script?.tema) $('#scTema').value = S.project.script.tema; });
  return { render };
})();
