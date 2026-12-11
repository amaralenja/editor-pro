// Chamadas à IA (Claude). A chave fica no cofre e só é usada aqui, no processo principal.
const AnthropicPkg = require('@anthropic-ai/sdk');
const Anthropic = AnthropicPkg.default || AnthropicPkg;
const { zodOutputFormat } = require('@anthropic-ai/sdk/helpers/zod');
const { z } = require('zod');
const { secure, config } = require('./secure');

const MODEL = 'claude-opus-5-5';

function client() {
  const key = secure.get('anthropic');
  if (!key) throw new Error('Configure sua chave da Anthropic em Configurações (ícone de engrenagem)');
  return new Anthropic({ apiKey: key, maxRetries: 2, timeout: 120000 });
}

function friendly(e) {
  if (e instanceof Anthropic.AuthenticationError) return new Error('Chave da Anthropic inválida. Confira em Configurações.');
  if (e instanceof Anthropic.PermissionDeniedError) return new Error('Sua chave não tem permissão para usar esse modelo.');
  if (e instanceof Anthropic.RateLimitError) return new Error('Muitos pedidos seguidos para a IA. Espere um pouco e tente de novo.');
  if (e instanceof Anthropic.BadRequestError) return new Error('A IA recusou o pedido: ' + (e.message || '').slice(0, 200));
  if (e instanceof Anthropic.APIConnectionError) return new Error('Sem conexão com a IA. Confira sua internet.');
  if (e instanceof Anthropic.APIError) return new Error(`Erro da IA (${e.status}). Tente de novo.`);
  return e;
}

async function parse({ system, user, schema, effort = 'low', maxTokens = 16000 }) {
  try {
    const r = await client().messages.parse({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      output_config: { effort, format: zodOutputFormat(schema) },
      messages: [{ role: 'user', content: user }],
    });
    if (r.stop_reason === 'refusal') throw new Error('A IA não quis gerar esse conteúdo. Tente outro tema.');
    if (!r.parsed_output) throw new Error('A IA respondeu num formato inesperado. Tente de novo.');
    return r.parsed_output;
  } catch (e) { throw friendly(e); }
}

async function testKey(key) {
  const c = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 20000 });
  try { await c.models.retrieve(MODEL); return true; } catch (e) { throw friendly(e); }
}

/* ---------- roteiro ---------- */
const ROTEIRO = z.object({
  titulo: z.string(),
  gancho: z.string(),
  blocos: z.array(z.object({ narracao: z.string(), texto_tela: z.string(), visual: z.string() })),
  final: z.string(),
  hashtags: z.array(z.string()),
  capa: z.object({ linha1: z.string(), linha2: z.string() }),
});

const ROTEIRO_SYSTEM = `Você é roteirista de vídeos curtos verticais (TikTok, Reels, Shorts) de FUTEBOL em português do Brasil.
Seus vídeos falam de jogadores, lances, histórias e curiosidades, e são feitos para prender a pessoa até o fim.

Como um roteiro bom funciona:
- GANCHO nos primeiros 2 segundos: uma frase curta que cria curiosidade ou choque (ex.: "Esse jogador foi expulso antes de entrar em campo."). Nada de "Olá", "Fala galera" ou apresentação.
- Desenvolvimento em blocos curtos: cada bloco é UMA ideia, frases curtas e faladas, linguagem de torcedor, sem palavras difíceis.
- Ritmo: cada bloco dura de 3 a 6 segundos falado. Conte cerca de 2,7 palavras por segundo para caber na duração pedida.
- Crie uma virada ou revelação perto do fim (o "porquê" ou o dado mais impressionante).
- Final curto com chamada para comentar ou seguir, ligada ao tema (ex.: "Você lembra desse gol? Comenta aí.").
- "texto_tela": no máximo 4 palavras, em caixa alta, o que aparece escrito na tela (nome do jogador, número, ano).
- "visual": qual imagem/lance mostrar naquele bloco, para o editor saber o que procurar.
- Fatos: use apenas fatos que você tem certeza. Se não tiver certeza de um número ou data, não invente: fale de forma geral.
- Hashtags: de 4 a 8, sem espaço, começando com #, incluindo #futebol.
- "capa": a frase gigante da capa do Short, em CAIXA ALTA, dividida em duas linhas curtas (linha1 e linha2, de 1 a 4 palavras cada). Tem que dar vontade de clicar sem entregar o final: provocação, pergunta ou a frase mais forte do assunto (ex.: linha1 "DETONOU O RAPHINHA", linha2 "AO VIVO NA TV"). A linha2 fica em amarelo.

Se o formato for COMPARAÇÃO (X vs Y) — "quem foi melhor?":
- Gancho = a pergunta que divide a torcida, com os dois nomes (ex.: "O Ronaldinho foi mais genial que o Messi no Barcelona?"), e logo em seguida "Deixa tua opinião aí nos comentários".
- Depois alterne: um bloco com o melhor argumento de um, outro bloco com o melhor do outro, cada um com UM fato forte e certo (título, número, momento marcante). De 2 a 3 argumentos para cada lado.
- Seja justo com os dois: o vídeo não dá a resposta, deixa a torcida brigar nos comentários.
- Perto do fim, uma frase de efeito que resume a diferença (ex.: "Um tem os números. O outro tinha a magia.").
- Final = a pergunta de novo, direta (ex.: "E aí: quem foi maior no Barça?").
- "visual" de cada bloco: diga a foto que deve aparecer (ex.: "foto do Ronaldinho com a Bola de Ouro"), para a pessoa buscar no Pinterest.
- "capa": linha1 com os dois nomes ("RONALDINHO OU MESSI?"), linha2 a pergunta curta ("QUEM FOI MAIOR?").

Se o formato for POLÊMICA / OPINIÃO:
- Gancho com verbo forte e o nome de quem falou e de quem é o alvo (ex.: "O Roger Flores DETONOU o Raphinha depois da última declaração."). 
- Logo depois do gancho, peça a opinião: "Deixa tua opinião aí nos comentários".
- Conte quem falou, o que falou e onde (entrevista, coletiva, rede social, programa). Diga a fonte quando o tema trouxer ("segundo a ESPN").
- Use só o que está no tema. Nunca invente frase, xingamento, briga ou fato que não esteja ali. Pode opinar, mas deixe claro que é opinião.
- Termine com uma pergunta que divide a torcida (ex.: "Ele tá certo ou errado?").`

async function gerarRoteiro({ tema, formato, duracao, tom }) {
  const refs = (config.read().styleRefs || '').trim();
  const user = `Tema: ${tema}
Formato: ${formato || 'história'}
Duração alvo: ${duracao || 45} segundos
Tom: ${tom || 'empolgante'}
${refs ? `\nExemplos de roteiros que já funcionaram no canal (copie o estilo, o ritmo e o jeito de falar, não o conteúdo):\n<exemplos>\n${refs.slice(0, 20000)}\n</exemplos>` : ''}
Escreva o roteiro.`;
  return parse({ system: ROTEIRO_SYSTEM, user, schema: ROTEIRO, effort: 'medium' });
}

/* ---------- ideias de assunto ---------- */
async function sugerirTemas({ formato, evitar }) {
  const schema = z.object({ ideias: z.array(z.object({ tema: z.string(), porque: z.string() })) });
  const system = `Você sugere assuntos para vídeos curtos (Shorts/Reels/TikTok) de FUTEBOL para o público brasileiro.
Dê 6 ideias variadas que fazem a torcida parar de rolar a tela e comentar: jogadores muito conhecidos (brasileiros e craques mundiais), clubes grandes, Copas, rivalidades, lances históricos.
- "tema": a ideia já pronta para virar roteiro, em 1 ou 2 frases, com os nomes certos (ex.: "Ronaldinho ou Messi: quem foi mais genial no Barcelona?").
- "porque": em até 12 palavras, por que isso dá comentário/visualização.
- Varie: jogadores de épocas diferentes, clubes diferentes, Brasil e Europa.
- Use só fatos que você tem certeza. Não invente notícia recente: você não sabe o que aconteceu nesta semana.
Formato pedido:
- Comparação: dois jogadores (ou times/seleções) que dividem a torcida, no estilo "X ou Y?".
- Polêmica / opinião: polêmicas conhecidas e já confirmadas (declarações famosas, lances discutidos, rivalidades), ou uma opinião forte que divide a torcida. Nada de inventar briga.
- História do jogador: trajetórias marcantes, viradas de vida, começo difícil.
- Top 5 / ranking: listas que geram discussão ("5 maiores dribladores brasileiros").
- Curiosidades: fatos pouco conhecidos e verdadeiros.`;
  const user = `Formato: ${formato || 'qualquer'}
${evitar?.length ? `Não repita nem chegue perto destes (já sugeridos ou já feitos):\n${evitar.slice(-60).map((x) => '- ' + x).join('\n')}` : ''}`;
  const r = await parse({ system, user, schema, effort: 'low', maxTokens: 4000 });
  return r.ideias.slice(0, 6);
}

/* ---------- correção das legendas ---------- */
async function corrigirLegendas(linhas, contexto) {
  const schema = z.object({ linhas: z.array(z.string()) });
  const system = `Você revisa legendas automáticas de vídeos de futebol em português do Brasil.
Corrija ortografia, acentos e principalmente nomes de jogadores, clubes, técnicos e competições que a transcrição escreveu errado.
Regras: devolva EXATAMENTE a mesma quantidade de linhas, na mesma ordem. Não junte, não divida e não acrescente linhas.
Mantenha cada linha curta como veio. Pode tirar vírgulas e pontos finais. Não mude o sentido.`;
  const user = `${contexto ? `Roteiro/assunto do vídeo (para acertar os nomes):\n<roteiro>\n${contexto.slice(0, 8000)}\n</roteiro>\n\n` : ''}Linhas (${linhas.length}):\n${JSON.stringify(linhas)}`;
  const r = await parse({ system, user, schema, effort: 'low' });
  return r.linhas.length === linhas.length ? r.linhas : null;
}

/* ---------- título e descrição para postar ---------- */
const META = z.object({ titulo: z.string(), descricao: z.string(), tags: z.array(z.string()) });
async function gerarPostagem({ narrado, roteiro, nome }) {
  const system = `Você escreve título, descrição e tags de vídeos curtos de futebol para o YouTube Shorts, em português do Brasil.
- Título: até 90 caracteres, chamativo e verdadeiro, sem caixa alta inteira, pode ter 1 emoji. Termine com #shorts.
- Descrição: 2 a 4 frases curtas que resumem o que foi narrado e convidam a comentar, depois uma linha em branco e 5 a 8 hashtags (incluindo #futebol e #shorts).
- Tags: 8 a 15 palavras-chave (jogadores, clubes, competições citados), sem #.
Baseie-se SOMENTE no que foi narrado e no roteiro. Não invente fatos que não aparecem ali.`;
  const user = `Nome do projeto: ${nome || '-'}
${roteiro ? `Roteiro:\n<roteiro>\n${roteiro.slice(0, 8000)}\n</roteiro>\n` : ''}
O que foi narrado no vídeo (transcrição):
<narrado>
${(narrado || '(sem narração)').slice(0, 12000)}
</narrado>`;
  const r = await parse({ system, user, schema: META, effort: 'low' });
  r.titulo = r.titulo.slice(0, 100);
  r.descricao = r.descricao.slice(0, 4900);
  return r;
}

/* ---------- resposta para comentário ---------- */
async function sugerirResposta({ comentario, autor, video }) {
  const schema = z.object({ respostas: z.array(z.string()) });
  const system = `Você é o dono de um canal de futebol no YouTube e responde comentários dos seus inscritos em português do Brasil.
Escreva 3 opções de resposta diferentes: curtas (até 2 frases), simpáticas, com cara de pessoa real, que puxem conversa (uma pergunta de volta funciona bem).
Se o comentário for crítica, responda com educação e sem brigar. Pode usar no máximo 1 emoji por resposta. Não invente fatos.`;
  const user = `Vídeo: ${video || '-'}\nComentário de ${autor || 'um inscrito'}:\n<comentario>\n${String(comentario || '').slice(0, 3000)}\n</comentario>`;
  const r = await parse({ system, user, schema, effort: 'low', maxTokens: 4000 });
  return r.respostas.slice(0, 3);
}

/* ---------- buscas no Pinterest para cada frase da narração ---------- */
async function buscasPorFrase({ frases, tema, videos }) {
  const schema = z.object({ cenas: z.array(z.object({ busca: z.string(), tipo: z.enum(['foto', 'video']) })) });
  const system = `Você escolhe as imagens de um vídeo curto de futebol. Para cada frase narrada, escreva a busca que vai achar no Pinterest a foto certa para aparecer enquanto a frase é falada.
Regras:
- A busca tem de 2 a 6 palavras, com o nome do jogador/clube e o momento (ano, título, lance). Ex.: "ronaldinho bola de ouro 2005", "messi barcelona comemorando", "torcida real madrid aplaudindo ronaldinho".
- Mostre a pessoa ou o momento de que a frase fala. Se a frase não cita ninguém, use o assunto principal do vídeo.
- Não repita a mesma busca em frases seguidas: varie o ângulo (comemorando, com a taça, de perfil, com a camisa do clube).
- ${videos ? 'Em 2 ou 3 frases do meio (nunca a primeira nem a última), de preferência as que falam de jogada, gol, drible, talento ou magia, use tipo "video": um lance real da pessoa jogando chama atenção. A busca de vídeo é curta e de jogo: "ronaldinho dribles", "messi gol barcelona", "neymar caneta". No resto, "foto".' : 'Use sempre tipo "foto".'}
- Devolva EXATAMENTE uma cena por frase, na mesma ordem.`;
  const user = `${tema ? `Assunto do vídeo:\n<assunto>\n${String(tema).slice(0, 4000)}\n</assunto>\n\n` : ''}Frases (${frases.length}):\n${JSON.stringify(frases)}`;
  const r = await parse({ system, user, schema, effort: 'low', maxTokens: 6000 });
  return r.cenas.length === frases.length ? r.cenas : null;
}

/* ---------- chat que edita o vídeo (as ferramentas rodam na tela do editor) ---------- */
const MOV = ['nenhum', 'impacto', 'aproximar', 'afastar'];
const TRANS = ['corte', 'flash', 'zoom', 'chicote', 'escuro'];
const FILT = ['nenhum', 'vivido', 'estadio', 'cinema', 'quente', 'frio', 'drama', 'retro', 'pb'];
const ESTILOS = ['falada', 'impacto', 'caixa', 'legenda', 'amarela', 'neon', 'quadrinho', 'titulo', 'bebas', 'contorno', 'sombra', 'destaque', 'verde', 'nome'];
const ANIMS = ['nenhum', 'pop', 'fade', 'subir', 'zoom', 'quicar', 'palavra', 'karaoke', 'digitar'];
const obj = (props, req = []) => ({ type: 'object', properties: props, required: req, additionalProperties: false });
const CENA = { type: 'integer', description: 'Número da cena, como aparece em "cenas" no estado do vídeo (a capa é a cena 1 quando existe).' };
const CHAT_TOOLS = [
  { name: 'ver_projeto', description: 'Lê o estado atual do vídeo: cenas (com o que é falado em cada uma), legenda, textos, áudios e capa. Use depois de mudanças grandes para conferir.', input_schema: obj({}) },
  { name: 'trocar_cena', description: 'Busca no Pinterest e troca a foto ou o vídeo de uma cena, mantendo a duração. Vídeo = um lance real (drible, gol) da aba de vídeos do Pinterest, sem som.', input_schema: obj({ cena: CENA, busca: { type: 'string', description: 'Busca de 2 a 6 palavras, ex.: "ronaldinho bola de ouro 2005"' }, tipo: { type: 'string', enum: ['foto', 'video'] }, pular: { type: 'integer', description: 'Quantos resultados pular (use 1, 2… quando a pessoa pedir "outra foto")' } }, ['cena', 'busca', 'tipo']) },
  { name: 'editar_cena', description: 'Muda o movimento, a transição de entrada, o filtro de cor ou o zoom de uma cena. Transição diferente de "corte" ganha whoosh.', input_schema: obj({ cena: CENA, movimento: { type: 'string', enum: MOV }, transicao: { type: 'string', enum: TRANS }, filtro: { type: 'string', enum: FILT }, zoom: { type: 'number', description: '1 = normal, até 2.5' } }, ['cena']) },
  { name: 'dividir_cena', description: 'Divide uma cena em duas no meio (depois dá para trocar a imagem de uma das metades).', input_schema: obj({ cena: CENA }, ['cena']) },
  { name: 'apagar_cena', description: 'Tira uma cena; a cena vizinha (foto) estica para cobrir o tempo e a narração não sai de sincronia.', input_schema: obj({ cena: CENA }, ['cena']) },
  { name: 'capa', description: 'Refaz a capa (os primeiros quadros do vídeo): frase em duas linhas (linha2 fica amarela), emoji e foto.', input_schema: obj({ linha1: { type: 'string' }, linha2: { type: 'string' }, emoji: { type: 'string', enum: ['', '🤬', '😳', '😱', '🔥', '💀', '😂'] }, busca_foto: { type: 'string', description: 'Busca no Pinterest para trocar a foto da capa' }, cena_foto: { type: 'integer', description: 'Usar a foto desta cena na capa' } }) },
  { name: 'legenda', description: 'Muda a legenda automática inteira: visual, efeito, tamanho, altura e correção de palavras.', input_schema: obj({ estilo: { type: 'string', enum: ESTILOS }, efeito: { type: 'string', enum: ANIMS }, tamanho: { type: 'number', description: 'Tamanho da letra, normal 64 (40 a 120)' }, altura: { type: 'number', description: '0 = topo, 1 = embaixo; normal 0.74' }, trocar: { type: 'array', items: obj({ de: { type: 'string' }, para: { type: 'string' } }, ['de', 'para']), description: 'Palavras para corrigir em todas as linhas' } }) },
  { name: 'texto_na_tela', description: 'Adiciona, muda ou apaga um texto fixo na tela (fora da legenda).', input_schema: obj({ acao: { type: 'string', enum: ['adicionar', 'editar', 'apagar'] }, id: { type: 'string', description: 'id do texto (para editar/apagar)' }, texto: { type: 'string' }, inicio: { type: 'number', description: 'segundo em que aparece' }, duracao: { type: 'number' }, estilo: { type: 'string', enum: ESTILOS }, altura: { type: 'number', description: '0 = topo, 1 = embaixo' }, tamanho: { type: 'number' } }, ['acao']) },
  { name: 'audio', description: 'Volume da música e da narração (0 a 1.5), tirar a música, ou tirar/pôr os efeitos de whoosh.', input_schema: obj({ musica_volume: { type: 'number' }, narracao_volume: { type: 'number' }, tirar_musica: { type: 'boolean' }, whoosh: { type: 'boolean' } }) },
  { name: 'desfazer', description: 'Desfaz a última mudança (igual ao Ctrl+Z).', input_schema: obj({ vezes: { type: 'integer' } }) },
];
const CHAT_SYSTEM = `Você é o assistente de edição do Editor PRO, um editor de vídeos curtos verticais (Shorts/Reels/TikTok) de futebol. A pessoa fala ou digita o que quer mudar no vídeo e você faz a mudança usando as ferramentas.
- Cada pedido do usuário vem com <estado_do_video>: as cenas numeradas (com o texto falado em cada uma), legenda, textos, áudios e capa. Use os números das cenas de lá.
- Faça a mudança direto, sem pedir confirmação, a não ser que o pedido seja ambíguo de verdade. Se pedir algo em "todas as cenas", faça em todas.
- Para trocar imagem use buscas específicas (nome do jogador + momento). Se a pessoa disser "não é ele"/"outra foto", busque de novo com "pular" maior ou outra busca.
- Quando a pessoa pedir "um vídeo" (dele jogando, um drible, um gol), use trocar_cena com tipo "video" e uma busca curta de jogo ("ronaldinho dribles", "messi gol"). Se ela não disser a cena, escolha uma do meio que fale de jogada.
- Depois de mudar, responda em 1 ou 2 frases curtas em português do Brasil, falando como gente ("Troquei a foto da cena 3 pelo Messi com a Bola de Ouro."). Nada de listas longas nem de explicar as ferramentas.
- Você não vê as imagens: só o nome do arquivo e a busca. Se a pessoa reclamar de uma foto, troque.
- Não invente o que não fez. Se uma ferramenta der erro, diga o que aconteceu em palavras simples.`;

async function chat(messages) {
  if (!Array.isArray(messages) || !messages.length) throw new Error('Mensagem vazia');
  const body = { model: MODEL, max_tokens: 8000, system: CHAT_SYSTEM, tools: CHAT_TOOLS, output_config: { effort: 'low' }, messages };
  const c = client();
  try {
    let r;
    try { r = await c.beta.messages.create({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }); }
    catch (e) { if (e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message || '')) r = await c.messages.create(body); else throw e; }
    if (r.stop_reason === 'refusal') return { content: [{ type: 'text', text: 'A IA não quis fazer esse pedido. Tente pedir de outro jeito.' }], stop_reason: 'end_turn', refused: true };
    return { content: r.content, stop_reason: r.stop_reason };
  } catch (e) { throw friendly(e); }
}

module.exports = { testKey, sugerirTemas, gerarRoteiro, corrigirLegendas, gerarPostagem, sugerirResposta, buscasPorFrase, chat };
