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

module.exports = { testKey, gerarRoteiro, corrigirLegendas, gerarPostagem, sugerirResposta };
