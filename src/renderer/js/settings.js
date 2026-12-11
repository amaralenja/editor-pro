/* Configurações: chaves (cofre criptografado), canais do YouTube pela Zernio, legenda e roteiro.
   As chaves só vão da tela para o cofre; nunca voltam para cá (só aparece "••••1234"). */
const Settings = (() => {
  const modal = $('#settingsModal'), body = $('#settingsBody');
  let st = null, chans = null, chanErr = null;

  const close = () => { modal.hidden = true; };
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
    render();
  }
  $('#btnSettings').addEventListener('click', open);
  return { open, get: load };
})();
