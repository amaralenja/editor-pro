/* Configurações: chaves (cofre criptografado), canais do YouTube pela Zernio, legenda e roteiro.
   As chaves só vão da tela para o cofre; nunca voltam para cá (só aparece "••••1234"). */
const Settings = (() => {
  const modal = $('#settingsModal'), body = $('#settingsBody');
  let st = null, chans = null, chanErr = null;

  const close = () => { modal.hidden = true; keysMode = null; keysFile = null; };
  $$('[data-close]', modal).forEach((b) => b.addEventListener('click', close));
  modal.addEventListener('pointerdown', (e) => { if (e.target === modal) close(); });

  async function load() {
    const r = await window.api.settingsGet();
    st = r.ok ? r.data : {};
    return st;
  }
  async function loadChannels() {
    chans = null; chanErr = null;
    if (!st?.zernio) return;
    const r = await window.api.ytChannels();
    if (r.ok) chans = r.data; else chanErr = r.error;
  }

  function secretField({ name, title, hint, placeholder, link, linkText }) {
    const saved = st[name];
    const inp = h('input', { class: 'input', type: 'password', placeholder: saved ? 'Chave salva ' + saved + ' · cole outra para trocar' : placeholder, spellcheck: 'false', autocomplete: 'off' });
    const btn = h('button', { class: 'btn-primary' }, icon('key'), 'Salvar');
    btn.addEventListener('click', async () => {
      const v = inp.value.trim();
      if (!v) { inp.focus(); return; }
      btn.disabled = true; btn.lastChild.textContent = 'Testando…';
      const r = await window.api.secretSet(name, v);
      inp.value = '';
      btn.disabled = false; btn.lastChild.textContent = 'Salvar';
      if (!r.ok) return toast(r.error, 'err');
      toast('Chave testada e guardada com segurança', 'ok');
      await open();
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    const rm = saved ? h('button', { class: 'btn-ghost btn-danger', onclick: async () => {
      if (!confirm('Apagar a chave salva deste PC?')) return;
      await window.api.secretRemove(name); toast('Chave apagada'); open();
    } }, icon('trash'), 'Apagar') : null;
    return h('div', { class: 'field' },
      h('span', {}, title),
      saved ? h('div', { class: 'set-ok' }, icon('check'), 'Chave salva ' + saved) : null,
      h('div', { class: 'row' }, inp, h('div', { style: { flex: '0 0 auto', display: 'flex', gap: '6px' } }, btn, rm)),
      h('div', { class: 'lock' }, hint, ' ', h('a', { href: '#', style: { color: 'var(--green)' }, onclick: (e) => { e.preventDefault(); window.api.openExternal(link); } }, linkText)));
  }

  function channelsBlock() {
    if (!st.zernio) return h('p', { class: 'muted' }, 'Salve a chave da Zernio acima para conectar seus canais.');
    if (chanErr) return h('p', { class: 'muted', style: { color: '#fca5a5' } }, chanErr);
    if (!chans) return h('p', { class: 'muted' }, 'Carregando canais…');
    const list = h('div', { class: 'chan-list' });
    for (const c of chans.list) {
      const b = h('button', { class: 'chan' + (c.id === chans.selected ? ' on' : '') },
        c.picture ? h('img', { src: c.picture }) : h('div', { class: 'ph' }),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('b', {}, c.name),
          h('small', {}, c.needsReconnection ? '⚠ precisa reconectar' : (c.followers != null ? c.followers.toLocaleString('pt-BR') + ' inscritos' : (c.username ? '@' + c.username : '')))),
        c.id === chans.selected ? h('span', { class: 'set-ok' }, icon('check'), 'Usado nas postagens') : null);
      b.addEventListener('click', async () => { await window.api.ytSelect(c.id); chans.selected = c.id; render(); });
      list.append(b);
    }
    if (!chans.list.length) list.append(h('p', { class: 'muted' }, 'Nenhum canal conectado ainda.'));
    const add = h('button', { class: 'btn-primary' }, icon('plus'), chans.list.length ? 'Conectar outro canal' : 'Conectar canal do YouTube');
    add.addEventListener('click', async () => {
      add.disabled = true; add.lastChild.textContent = 'Termine no navegador…';
      const r = await window.api.ytConnect();
      add.disabled = false;
      if (!r.ok) { toast(r.error, 'err'); render(); return; }
      toast('Canal conectado: ' + (r.data.username || 'YouTube'), 'ok');
      await loadChannels(); render();
    });
    return h('div', { class: 'field' }, list, h('div', {}, add));
  }

  /* backup das chaves com senha (levar para outro computador) */
  let keysMode = null, keysFile = null;
  function pwInput(ph) {
    const i = h('input', { class: 'input', type: 'password', placeholder: ph, autocomplete: 'new-password', spellcheck: 'false' });
    const eye = h('button', { class: 'pw-eye', type: 'button', title: 'Mostrar senha', onclick: () => { i.type = i.type === 'password' ? 'text' : 'password'; } }, icon('eye'));
    return { el: h('div', { class: 'pw-wrap' }, i, eye), input: i };
  }
  function strength(pw) {
    let sc = 0;
    if (pw.length >= 8) sc++; if (pw.length >= 12) sc++; if (pw.length >= 16) sc++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) sc++; if (/\d/.test(pw)) sc++; if (/[^A-Za-z0-9]/.test(pw)) sc++;
    return pw.length < 8 ? 0 : Math.min(4, Math.ceil(sc / 1.5));
  }
  function keysBlock() {
    const has = !!(st.anthropic || st.zernio);
    const sec = h('div', { class: 'set-sec' }, h('h3', {}, icon('key'), 'Levar as chaves para outro computador'),
      h('div', { class: 'lock' }, 'Crie um arquivo trancado com uma senha sua. No outro computador, abra Configurações, clique em "Importar backup" e digite a mesma senha. A senha não fica salva em lugar nenhum: se esquecer, é só colar as chaves de novo.'));
    const tabs = h('div', { class: 'row' },
      h('button', { class: 'btn-ghost' + (keysMode === 'export' ? ' on' : ''), disabled: has ? null : 'disabled', title: has ? '' : 'Salve uma chave primeiro', onclick: () => { keysMode = keysMode === 'export' ? null : 'export'; render(); } }, icon('download'), 'Exportar backup'),
      h('button', { class: 'btn-ghost' + (keysMode === 'import' ? ' on' : ''), onclick: () => { keysMode = keysMode === 'import' ? null : 'import'; keysFile = null; render(); } }, icon('upload'), 'Importar backup'));
    sec.append(tabs);
    if (keysMode === 'export') {
      const p1 = pwInput('Crie uma senha (mínimo 8 caracteres)'), p2 = pwInput('Repita a senha');
      const bar = h('div', { class: 'pw-meter' }, h('i'), h('i'), h('i'), h('i')), lbl = h('small', { class: 'pw-lbl' }, '');
      const upd = () => {
        const n = strength(p1.input.value);
        [...bar.children].forEach((x, i) => { x.className = i < n ? 'on s' + n : ''; });
        lbl.textContent = p1.input.value ? ['Curta demais', 'Fraca', 'Razoável', 'Boa', 'Forte'][n] : '';
      };
      p1.input.addEventListener('input', upd);
      const go = h('button', { class: 'btn-primary' }, icon('download'), h('span', {}, 'Criar arquivo de backup'));
      go.addEventListener('click', async () => {
        const a = p1.input.value, b2 = p2.input.value;
        if (a.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres', 'err'); p1.input.focus(); return; }
        if (a !== b2) { toast('As duas senhas não são iguais', 'err'); p2.input.focus(); return; }
        go.disabled = true; go.lastChild.textContent = 'Trancando…';
        const r = await window.api.keysExport(a);
        go.disabled = false; go.lastChild.textContent = 'Criar arquivo de backup';
        if (!r.ok) return toast(r.error, 'err');
        if (!r.data) return;
        p1.input.value = p2.input.value = '';
        keysMode = null; render();
        toast('Backup criado: ' + r.data.path, 'ok');
      });
      sec.append(h('div', { class: 'keys-pane' }, p1.el, h('div', { class: 'pw-row' }, bar, lbl), p2.el,
        h('div', { class: 'lock' }, 'Vão juntas: ' + [st.anthropic && 'chave da Anthropic', st.zernio && 'chave da Zernio e o canal escolhido'].filter(Boolean).join(', ') + ', e os exemplos de roteiro. Guarde o arquivo num pendrive ou no seu Drive.'),
        go));
    }
    if (keysMode === 'import') {
      const pick = h('button', { class: 'btn-ghost' }, icon('folder'), h('span', {}, keysFile ? keysFile.split(/[\\/]/).pop() : 'Escolher arquivo .edkeys'));
      pick.addEventListener('click', async () => { const r = await window.api.keysPick(); if (!r.ok) return toast(r.error, 'err'); if (r.data) { keysFile = r.data; render(); } });
      const p = pwInput('Senha do backup');
      const go = h('button', { class: 'btn-primary', disabled: keysFile ? null : 'disabled' }, icon('upload'), h('span', {}, 'Importar chaves'));
      go.addEventListener('click', async () => {
        if (!p.input.value) { p.input.focus(); return; }
        go.disabled = true; go.lastChild.textContent = 'Abrindo…';
        const r = await window.api.keysImport(keysFile, p.input.value);
        go.disabled = false; go.lastChild.textContent = 'Importar chaves';
        if (!r.ok) { toast(r.error, 'err'); p.input.select(); return; }
        p.input.value = ''; keysMode = null; keysFile = null;
        toast('Chaves importadas: ' + r.data.map((n) => ({ anthropic: 'Anthropic', zernio: 'Zernio' }[n] || n)).join(' e '), 'ok');
        await open();
      });
      p.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
      sec.append(h('div', { class: 'keys-pane' }, pick, p.el,
        (st.anthropic || st.zernio) ? h('div', { class: 'lock' }, 'As chaves do backup vão substituir as que estão salvas neste computador.') : null, go));
    }
    return sec;
  }

  function render() {
    body.innerHTML = '';
    if (st.encryption === false) body.append(h('div', { class: 'dash-warn' }, 'A criptografia do Windows não está disponível neste PC, então as chaves não podem ser salvas.'));

    body.append(h('div', { class: 'set-sec' },
      h('h3', {}, icon('spark'), 'IA da Anthropic (roteiro, legendas e descrição)'),
      secretField({ name: 'anthropic', title: 'Chave da API', placeholder: 'sk-ant-…', hint: 'Fica criptografada no seu usuário do Windows. Nunca vai para o projeto nem para o GitHub.', link: 'https://console.anthropic.com/settings/keys', linkText: 'Pegar minha chave' })));

    body.append(h('div', { class: 'set-sec' },
      h('h3', {}, icon('youtube'), 'YouTube pela Zernio (postar e métricas)'),
      secretField({ name: 'zernio', title: 'Chave da API da Zernio', placeholder: 'Cole a chave da Zernio', hint: 'Crie a chave no painel da Zernio. Ela também fica criptografada neste PC.', link: 'https://zernio.com/', linkText: 'Abrir Zernio' }),
      channelsBlock()));

    body.append(keysBlock());

    // Pinterest: a pessoa entra com a própria conta numa janela do Pinterest; o editor só guarda o login (cookie), nunca a senha
    const pinBox = h('div', { class: 'set-sec' }, h('h3', {}, icon('image'), 'Pinterest (busca de fotos e vídeos)'), h('div', { class: 'lock' }, 'Verificando…'));
    body.append(pinBox);
    window.api.pinStatus().then((r) => {
      const on = r.ok && r.data;
      const btn = h('button', { class: on ? 'btn-ghost' : 'btn-primary' }, icon(on ? 'x' : 'external'), on ? 'Sair do Pinterest' : 'Entrar no Pinterest');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const x = on ? await window.api.pinLogout() : await window.api.pinLogin();
        await Pin.status(true);
        if (!on) toast(x.ok && x.data ? 'Pinterest conectado: a busca agora traz mais fotos e vídeos' : 'Não entrou no Pinterest', x.ok && x.data ? 'ok' : 'err');
        render();
      });
      pinBox.lastChild.replaceWith(h('div', {},
        h('div', { class: 'lock' }, on
          ? 'Conectado. O chat e o "Montar vídeo" buscam fotos e vídeos com a sua conta.'
          : 'Sem entrar, a busca já funciona, mas traz só umas 15 fotos e nenhum vídeo. Entrando com a sua conta (numa janela do próprio Pinterest), aparecem muito mais fotos e os vídeos. O editor não vê sua senha.'),
        btn));
    });

    const capSeg = h('div', { class: 'seg' });
    for (const [v, lbl] of [['rapido', 'Rápida (148 MB)'], ['preciso', 'Mais precisa (488 MB)']]) {
      const b = h('button', { class: (st.captionModel || 'rapido') === v ? 'on' : '' }, lbl);
      b.addEventListener('click', async () => { await window.api.settingsSet({ captionModel: v }); st.captionModel = v; render(); });
      capSeg.append(b);
    }
    body.append(h('div', { class: 'set-sec' }, h('h3', {}, icon('cc'), 'Legenda automática'), capSeg,
      h('div', { class: 'lock' }, 'A transcrição roda no seu PC, sem internet. O modelo é baixado só na primeira vez. A "mais precisa" erra menos nomes de jogadores, mas demora mais em PC fraco.')));

    const refs = h('textarea', { class: 'input', rows: 6, placeholder: 'Cole aqui roteiros/narrações de vídeos que deram certo. A IA vai seguir o mesmo jeito de falar.' });
    refs.value = st.styleRefs || '';
    refs.addEventListener('change', async () => { await window.api.settingsSet({ styleRefs: refs.value }); st.styleRefs = refs.value; toast('Exemplos salvos', 'ok'); });
    body.append(h('div', { class: 'set-sec' }, h('h3', {}, icon('script'), 'Exemplos de roteiro que funcionam'), refs));
  }

  async function open() {
    await load();
    modal.hidden = false;
    render();
    await loadChannels();
    if (!body.contains(document.activeElement) || document.activeElement.type !== 'password') render();
  }
  $('#btnSettings').addEventListener('click', open);
  return { open, get: load };
})();
