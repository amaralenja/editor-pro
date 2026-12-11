/* Chat de edição: a pessoa digita ou fala o que quer mudar e a IA mexe no vídeo pelas ferramentas abaixo.
   A chave fica no processo principal; aqui só rodam as ferramentas, direto no projeto aberto. */
/* setinhas que "editam" enquanto a IA trabalha: andam pela linha do tempo e pela prévia e clicam na cena que está mudando */
const Hands = (() => {
  const layer = h('div', { class: 'hands' });
  document.body.append(layer);
  const mk = (color) => {
    const el = h('div', { class: 'hand' });
    el.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5 20 11l-7 1.6-3.4 6.9z" fill="${color}" stroke="#0a0d12" stroke-width="1.6" stroke-linejoin="round"/></svg><i></i>`;
    layer.append(el);
    return { el, busyUntil: 0 };
  };
  const cur = [mk('#22c55e'), mk('#facc15')];
  let timer = null, on = false;
  const move = (c, x, y, ms = 700) => {
    c.el.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.2,1)`;
    c.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const click = (c, delay = 0) => setTimeout(() => { c.el.classList.remove('click'); void c.el.offsetWidth; c.el.classList.add('click'); }, delay);
  const visible = (r) => r && r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight;
  const pointIn = (r, pad = 0.15) => [r.left + r.width * (pad + Math.random() * (1 - 2 * pad)), r.top + r.height * (pad + Math.random() * (1 - 2 * pad))];
  function spots() {
    const out = [];
    for (const sel of ['#preview', '.tl-scroll', '#props']) { const r = document.querySelector(sel)?.getBoundingClientRect(); if (visible(r)) out.push(r); }
    const clips = [...document.querySelectorAll('.clip')].map((e) => e.getBoundingClientRect()).filter(visible);
    for (let i = 0; i < 3 && clips.length; i++) out.push(clips[(Math.random() * clips.length) | 0]);
    return out;
  }
  function wander() {
    const S0 = spots();
    if (!S0.length) return;
    for (const c of cur) {
      if (Date.now() < c.busyUntil) continue;
      const r = S0[(Math.random() * S0.length) | 0];
      const [x, y] = pointIn(r);
      move(c, x, y, 650 + Math.random() * 400);
      if (Math.random() < 0.55) { // arrasta um pouquinho pra lá e pra cá
        setTimeout(() => move(c, x + (Math.random() * 90 - 45), y + (Math.random() * 16 - 8), 380), 820);
        click(c, 760);
      }
    }
  }
  function start() {
    if (on) return;
    on = true;
    const r = document.querySelector('#chatInput')?.getBoundingClientRect();
    for (const c of cur) { c.el.style.transition = 'none'; c.el.style.transform = `translate(${(r?.right || 200) - 40}px, ${(r?.top || 600) + 10}px)`; }
    layer.classList.add('on');
    setTimeout(wander, 60);
    timer = setInterval(wander, 1300);
  }
  function stop() { on = false; clearInterval(timer); layer.classList.remove('on'); }
  // aponta para o que está sendo mudado: cena (clipe da linha do tempo), legenda, áudio
  function focus(sel) {
    if (!on) return;
    const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!el) return;
    el.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    const r = el.getBoundingClientRect();
    const a = cur[0], b = cur[1];
    a.busyUntil = b.busyUntil = Date.now() + 2200;
    move(a, r.left + Math.min(r.width / 2, 60), r.top + r.height / 2, 600);
    click(a, 620);
    setTimeout(() => move(a, r.left + Math.min(r.width / 2, 60) + 40, r.top + r.height / 2, 420), 900);
    const p = document.querySelector('#preview')?.getBoundingClientRect();
    if (visible(p)) { const [x, y] = pointIn(p, 0.25); move(b, x, y, 750); click(b, 800); }
  }
  function focusCena(n) {
    const id = videoLayout()[(n | 0) - 1]?.clip.id;
    if (id) focus(`.clip[data-type="video"][data-id="${id}"]`);
  }
  return { start, stop, focus, focusCena };
})();

const Chat = (() => {
  const box = $('#chatLog'), input = $('#chatInput'), btnSend = $('#chatSend'), btnMic = $('#chatMic');
  let msgs = [];      // conversa no formato da API (o histórico só cresce, nunca é editado)
  let busy = false;

  /* ---------- tela ---------- */
  function bubble(role, text) {
    const b = h('div', { class: 'chm ' + role }, text);
    box.append(b);
    box.scrollTop = box.scrollHeight;
    return b;
  }
  function work(text) { const b = h('div', { class: 'chm work' }, h('i', { class: 'spin' }), h('span', {}, text)); box.append(b); box.scrollTop = box.scrollHeight; return b; }
  function hello() {
    box.innerHTML = '';
    bubble('bot', 'Fala o que você quer mudar no vídeo. Ex.: "troca a foto da cena 3 por uma do Messi com a Bola de Ouro", "põe um vídeo de drible do Ronaldinho no meio", "deixa a legenda maior", "muda a capa para QUEM FOI O REI?".');
  }
  hello();
  on('loaded', () => { msgs = []; hello(); });

  /* ---------- estado do vídeo que vai junto de cada pedido ---------- */
  const isCover = (c, i) => i === 0 && S.project.cover && c.mediaId === S.project.cover.png;
  const r1 = (n) => Math.round(n * 10) / 10;
  function resumo() {
    const P = S.project;
    const words = Array.isArray(P.transcript) ? P.transcript : [];
    const say = (a, b) => words.filter((w) => w.t0 >= a - 0.05 && w.t0 < b - 0.05).map((w) => w.w).join(' ').trim();
    const cenas = videoLayout().map((r, i) => {
      const m = media(r.clip.mediaId) || {};
      return {
        cena: i + 1, inicio: r1(r.start), duracao: r1(r.dur),
        tipo: isCover(r.clip, i) ? 'capa' : m.kind === 'image' ? 'foto' : 'video',
        arquivo: m.name, busca: m.pinQuery || undefined,
        movimento: r.clip.move, transicao: r.clip.trans, filtro: r.clip.filter,
        fala: isCover(r.clip, i) ? undefined : say(r.start, r.start + r.dur) || undefined,
      };
    });
    const caps = P.texts.filter((t) => t.auto).sort((a, b) => a.start - b.start);
    return {
      duracao_total: r1(projectEnd()),
      cenas,
      legenda: caps.length ? { estilo: caps[0].style, efeito: caps[0].anim, tamanho: caps[0].size, altura: caps[0].y, linhas: caps.length } : 'sem legenda',
      textos: P.texts.filter((t) => !t.auto).map((t) => ({ id: t.id, texto: t.text, inicio: r1(t.start), duracao: r1(t.dur), estilo: t.style, altura: t.y })),
      audios: P.audio.map((a) => ({ tipo: a.sfx ? 'whoosh' : a.duck ? 'musica' : a.lane === 0 ? 'narracao' : 'audio', arquivo: media(a.mediaId)?.name, inicio: r1(a.start), duracao: r1(a.dur), volume: a.volume })),
      capa: P.cover ? { linha1: P.cover.l1, linha2: P.cover.l2, emoji: P.cover.emoji } : 'sem capa',
      roteiro: P.script ? [P.script.titulo, P.script.gancho].filter(Boolean).join(' / ') : undefined,
    };
  }

  /* ---------- ferramentas ---------- */
  const cenaAt = (n) => {
    const lay = videoLayout();
    const r = lay[(n | 0) - 1];
    if (!r) throw new Error(`Não existe cena ${n} (o vídeo tem ${lay.length})`);
    return { ...r, idx: (n | 0) - 1 };
  };
  const pick = (v, obj) => (v != null && v !== '' && v in obj ? v : null);

  function placeMedia(clip, m) {
    const len = clipDur(clip);
    clip.mediaId = m.id;
    clip.fit = (m.width || 1) > (m.height || 1) * 1.05 ? 'blur' : 'cover';
    clip.zoom = 1; clip.posX = 0; clip.posY = 0; clip.volume = 0;
    if (m.kind === 'image') {
      clip.in = 0; clip.out = len; clip.speed = 1;
      if (clip.move === 'nenhum') clip.move = 'aproximar';
    } else {
      const dur = m.duration || len;
      clip.move = clip.move === 'impacto' ? 'impacto' : 'nenhum';
      clip.in = dur > len + 1 ? Math.min(1, dur - len) : 0; // pula o começo parado
      const avail = dur - clip.in;
      if (avail >= len) { clip.speed = 1; clip.out = clip.in + len; }
      else { clip.speed = Math.max(0.5, avail / len); clip.out = clip.in + Math.min(avail, len * clip.speed); } // curto: câmera lenta
    }
  }

  const TOOLS = {
    async ver_projeto() { return resumo(); },

    async trocar_cena({ cena, busca, tipo = 'foto', pular = 0 }, ui) {
      const r = cenaAt(cena);
      if (isCover(r.clip, r.idx)) throw new Error('A cena 1 é a capa: use a ferramenta capa');
      const m = await Pin.fetchFirst(busca, tipo === 'video' ? 'video' : 'foto', { skip: pular | 0, onStep: (t) => ui(`${t} (cena ${cena})`) });
      placeMedia(r.clip, m);
      commit();
      Preview.seek(r.start + 0.05);
      return `Cena ${cena} agora tem ${m.kind === 'image' ? 'a foto' : 'o vídeo'} ${m.name} (${m.width}x${m.height})${m.kind === 'video' && clipSpeed(r.clip) < 1 ? ', em câmera lenta porque o vídeo é curto' : ''}.`;
    },

    async editar_cena({ cena, movimento, transicao, filtro, zoom }) {
      const r = cenaAt(cena);
      const c = r.clip, done = [];
      if (pick(movimento, MOVES)) { c.move = movimento; done.push('movimento ' + MOVES[movimento]); }
      if (pick(filtro, FILTERS)) { c.filter = filtro; done.push('filtro ' + FILTERS[filtro].label); }
      if (zoom != null && Number.isFinite(+zoom)) { c.zoom = clamp(+zoom, 1, 2.5); done.push('zoom ' + c.zoom); }
      if (pick(transicao, TRANSITIONS)) {
        const had = c.trans !== 'corte';
        c.trans = transicao; done.push('transição ' + TRANSITIONS[transicao]);
        if (transicao !== 'corte' && !had && r.start > 0.2) await Sfx.add(r.start, true);
      }
      commit();
      Preview.seek(r.start + 0.05);
      return done.length ? `Cena ${cena}: ${done.join(', ')}.` : 'Nada para mudar.';
    },

    async dividir_cena({ cena }) {
      const r = cenaAt(cena);
      const c = r.clip;
      if (r.dur < 1.2) throw new Error('Essa cena é curta demais para dividir');
      const mid = c.in + (c.out - c.in) / 2;
      const c2 = JSON.parse(JSON.stringify(c));
      c2.id = uid(); c2.in = mid; c2.trans = 'corte';
      if (c.move === 'aproximar') c2.move = 'afastar';
      c.out = mid;
      S.project.video.splice(r.idx + 1, 0, c2);
      commit();
      return `A cena ${cena} virou as cenas ${cena} e ${cena + 1} (${r1(r.dur / 2)} s cada). As cenas depois mudaram de número.`;
    },

    async apagar_cena({ cena }) {
      const r = cenaAt(cena);
      const V = S.project.video;
      if (V.length < 2) throw new Error('Não dá para apagar a única cena');
      const prev = V[r.idx - 1], next = V[r.idx + 1];
      const okPrev = prev && media(prev.mediaId)?.kind === 'image' && !isCover(prev, r.idx - 1);
      const okNext = next && media(next.mediaId)?.kind === 'image';
      V.splice(r.idx, 1);
      if (okPrev) prev.out += r.dur * clipSpeed(prev);
      else if (okNext) next.out += r.dur * clipSpeed(next);
      commit();
      return okPrev || okNext ? `Apaguei a cena ${cena}; a foto vizinha cobre o tempo dela.` : `Apaguei a cena ${cena}. Atenção: o vídeo ficou ${r1(r.dur)} s mais curto que a narração.`;
    },

    async capa({ linha1, linha2, emoji, busca_foto, cena_foto }, ui) {
      const o = {};
      if (linha1 != null) o.l1 = linha1;
      if (linha2 != null) o.l2 = linha2;
      if (emoji != null) o.emoji = emoji;
      if (cena_foto) o.media = cenaAt(cena_foto).clip.mediaId;
      if (busca_foto) o.media = (await Pin.fetchFirst(busca_foto, 'foto', { onStep: ui })).id;
      ui('Desenhando a capa…');
      const cv = await Montador.redoCover(o);
      Preview.seek(0);
      return `Capa: "${cv.l1}" / "${cv.l2}" ${cv.emoji || ''}${o.media ? ', com foto nova' : ''}.`;
    },

    async legenda({ estilo, efeito, tamanho, altura, trocar }) {
      const caps = S.project.texts.filter((t) => t.auto);
      if (!caps.length) throw new Error('O vídeo ainda não tem legenda automática (aba Textos > Legendar automaticamente)');
      let n = 0;
      for (const t of caps) {
        if (pick(estilo, TEXT_STYLES)) t.style = estilo;
        if (pick(efeito, TEXT_ANIMS)) t.anim = efeito;
        if (tamanho != null && Number.isFinite(+tamanho)) t.size = clamp(+tamanho, 30, 140);
        if (altura != null && Number.isFinite(+altura)) t.y = clamp(+altura, 0.05, 0.95);
        for (const x of Array.isArray(trocar) ? trocar : []) {
          if (!x?.de) continue;
          const re = new RegExp(x.de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
          const nt = t.text.replace(re, x.para ?? '');
          if (nt !== t.text) { t.text = nt.replace(/\s+/g, ' ').trim(); n++; }
        }
      }
      if (pick(estilo, TEXT_STYLES)) $('#capStyle').value = estilo;
      if (pick(efeito, TEXT_ANIMS)) $('#capAnim').value = efeito;
      commit();
      return `Legenda atualizada (${caps.length} linhas${n ? `, ${n} correções` : ''}).`;
    },

    async texto_na_tela({ acao, id, texto, inicio, duracao, estilo, altura, tamanho }) {
      const T = S.project.texts;
      if (acao === 'adicionar') {
        const st = pick(estilo, TEXT_STYLES) || 'destaque';
        const start = Math.max(0, +inicio || 0);
        const t = { id: uid(), lane: 1, start, dur: Math.max(0.5, +duracao || Math.max(1, projectEnd() - start)), text: String(texto || 'TEXTO'), style: st, size: +tamanho || 72, color: '', x: 0.5, y: altura != null ? clamp(+altura, 0.05, 0.95) : 0.12, anim: 'pop', hl: '' };
        S.project.tracks.text = Math.max(S.project.tracks.text, 2);
        T.push(t); commit();
        return `Texto "${t.text}" adicionado (id ${t.id}).`;
      }
      const t = T.find((x) => x.id === id) || (T.filter((x) => !x.auto).length === 1 ? T.find((x) => !x.auto) : null);
      if (!t) throw new Error('Não achei esse texto (use o id que aparece em "textos")');
      if (acao === 'apagar') { T.splice(T.indexOf(t), 1); commit(); return 'Texto apagado.'; }
      if (texto != null) t.text = String(texto);
      if (inicio != null) t.start = Math.max(0, +inicio);
      if (duracao != null) t.dur = Math.max(0.3, +duracao);
      if (pick(estilo, TEXT_STYLES)) t.style = estilo;
      if (altura != null) t.y = clamp(+altura, 0.05, 0.95);
      if (tamanho != null) t.size = clamp(+tamanho, 24, 200);
      commit();
      return 'Texto atualizado.';
    },

    async audio({ musica_volume, narracao_volume, tirar_musica, whoosh }) {
      const A = S.project.audio, done = [];
      const music = A.filter((a) => a.duck || (a.lane > 0 && !a.sfx));
      if (tirar_musica) { for (const a of music) A.splice(A.indexOf(a), 1); done.push('música removida'); }
      else if (musica_volume != null) { for (const a of music) a.volume = clamp(+musica_volume, 0, 1.5); done.push('música em ' + Math.round(musica_volume * 100) + '%'); }
      if (narracao_volume != null) { for (const a of A) if (a.lane === 0 && !a.sfx && !a.duck) a.volume = clamp(+narracao_volume, 0, 1.5); done.push('narração em ' + Math.round(narracao_volume * 100) + '%'); }
      if (whoosh === false) { for (const a of A.filter((x) => x.sfx)) A.splice(A.indexOf(a), 1); done.push('whoosh removido'); }
      if (whoosh === true && !A.some((x) => x.sfx)) {
        for (const r of videoLayout()) if (r.clip.trans !== 'corte' && r.start > 0.2) await Sfx.add(r.start, true);
        done.push('whoosh nas transições');
      }
      if (!music.length && (musica_volume != null || tirar_musica)) done.push('(o vídeo não tem música)');
      commit();
      return done.join(', ') || 'Nada para mudar.';
    },

    async desfazer({ vezes = 1 }) {
      let n = 0;
      for (; n < clamp(vezes | 0 || 1, 1, 20) && canUndo(); n++) undo();
      return n ? `Desfiz ${n} mudança(s).` : 'Não tem nada para desfazer.';
    },
  };
  const LABEL = { ver_projeto: 'Olhando o vídeo…', trocar_cena: 'Buscando no Pinterest…', editar_cena: 'Mexendo na cena…', dividir_cena: 'Dividindo a cena…', apagar_cena: 'Apagando a cena…', capa: 'Refazendo a capa…', legenda: 'Mexendo na legenda…', texto_na_tela: 'Mexendo no texto…', audio: 'Ajustando o áudio…', desfazer: 'Desfazendo…' };

  /* ---------- conversa ---------- */
  async function send(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    if (!S.project.video.length) { bubble('me', text); bubble('bot', 'O vídeo ainda está vazio. Monte primeiro (aba Roteiro > Montar vídeo pronto) e depois me fala o que mudar.'); return; }
    busy = true; btnSend.disabled = true; input.value = '';
    bubble('me', text);
    msgs.push({ role: 'user', content: [{ type: 'text', text: `${text}\n\n<estado_do_video>\n${JSON.stringify(resumo())}\n</estado_do_video>` }] });
    let w = work('Pensando…');
    Hands.start();
    try {
      for (let turn = 0; turn < 14; turn++) {
        const r = await (window.__chatAi || window.api.aiChat)(msgs); // __chatAi: só nos testes
        if (!r.ok) throw new Error(r.error);
        if (r.data.refused) { msgs = []; w.remove(); bubble('bot', r.data.content[0].text); return; }
        msgs.push({ role: 'assistant', content: r.data.content });
        const said = r.data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        const calls = r.data.content.filter((b) => b.type === 'tool_use');
        if (said && calls.length) { w.remove(); bubble('bot', said); w = work('…'); }
        if (r.data.stop_reason !== 'tool_use' || !calls.length) { w.remove(); if (said) bubble('bot', said); return; }
        const results = [];
        for (const c of calls) {
          const ui = (t) => { w.lastChild.textContent = t; };
          ui(LABEL[c.name] || 'Editando…');
          const inp = c.input || {};
          if (inp.cena) Hands.focusCena(inp.cena);
          else if (c.name === 'capa') Hands.focusCena(1);
          else if (c.name === 'legenda' || c.name === 'texto_na_tela') Hands.focus('.clip[data-type="text"]');
          else if (c.name === 'audio') Hands.focus('.clip[data-type="audio"]');
          try {
            const fn = TOOLS[c.name];
            if (!fn) throw new Error('Ferramenta desconhecida');
            const out = await fn(c.input || {}, ui);
            results.push({ type: 'tool_result', tool_use_id: c.id, content: typeof out === 'string' ? out : JSON.stringify(out) });
          } catch (e) {
            results.push({ type: 'tool_result', tool_use_id: c.id, content: 'Erro: ' + (e.message || e), is_error: true });
          }
        }
        msgs.push({ role: 'user', content: results });
      }
      w.remove(); bubble('bot', 'Fiz bastante coisa de uma vez e parei aqui. Confere na prévia e me diz o que mais mudar.');
    } catch (e) {
      w.remove();
      bubble('bot err', e.message || String(e));
      // a conversa pode ter ficado pela metade (pedido de ferramenta sem resposta): começa de novo
      const last = msgs[msgs.length - 1];
      if (last?.role === 'user' && last.content.some((b) => b.type === 'text')) msgs.pop();
      else if (last?.role === 'assistant') msgs = [];
    } finally { busy = false; btnSend.disabled = false; Hands.stop(); input.focus(); }
  }

  btnSend.addEventListener('click', () => send(input.value));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } e.stopPropagation(); });

  /* ---------- falar em vez de digitar (o whisper transcreve no próprio PC) ---------- */
  let rec = null, chunks = [], t0 = 0, stream = null;
  async function startRec() {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { toast('Não consegui usar o microfone. Confira se ele está ligado e liberado no Windows.', 'err'); return; }
    chunks = [];
    rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = onStop;
    rec.start(250);
    t0 = performance.now();
    btnMic.classList.add('rec');
    btnMic.title = 'Clique para parar e enviar';
    btnMic.innerHTML = ''; btnMic.append(icon('stop'));
  }
  async function onStop() {
    stream?.getTracks().forEach((t) => t.stop());
    btnMic.classList.remove('rec'); btnMic.title = 'Falar o pedido'; btnMic.innerHTML = ''; btnMic.append(icon('mic'));
    const dur = (performance.now() - t0) / 1000;
    if (dur < 0.6) return;
    const w = work('Ouvindo o que você falou…');
    btnMic.disabled = true;
    try {
      const buf = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
      const r = await window.api.voiceText(buf, dur);
      w.remove();
      if (!r.ok) throw new Error(r.error);
      if (!r.data) throw new Error('Não entendi o áudio. Tente falar mais perto do microfone.');
      send(r.data);
    } catch (e) { w.remove(); toast(e.message || String(e), 'err'); }
    finally { btnMic.disabled = false; }
  }
  btnMic.addEventListener('click', () => { if (busy) return; if (rec && rec.state === 'recording') rec.stop(); else startRec(); });

  return { send, resumo, tools: TOOLS };
})();
