# ⚽ Editor PRO

Editor de vídeo **simples e leve** para criar vídeos de futebol em **9:16** (TikTok, Reels, Shorts).
Feito para PC fraco: a prévia é leve, os arquivos pesados são otimizados sozinhos e o ffmpeg já vem junto na instalação.

## O que ele faz

- **Importar** vídeos, músicas, narração e fotos (botão ou arrastando do Windows)
- **Baixar vídeo do TikTok** pelo link (aba TikTok) — já entra na biblioteca
- **Linha do tempo**: arrastar e soltar, mudar a ordem, aparar as pontas, dividir (S), apagar (Delete)
- **Enquadramento 9:16**: "Fundo desfocado" (vídeo deitado com fundo borrado) ou "Preencher tela", com zoom e posição
- **TikTok automático**: copiou o link no navegador, voltou para o editor, ele baixa sozinho (dá para colar vários links)
- **Textos prontos** para futebol: Título, Destaque, Nome do jogador, Placa verde, Legenda e Legenda falada
- **Camadas como no CapCut**: várias trilhas de texto, de vídeo/foto por cima e de áudio (botão +). Arraste a camada ou o texto direto na tela do celular; a roda do mouse muda o tamanho
- **Linha do tempo redimensionável**: arraste a barrinha acima dela para aumentar ou diminuir
- **Legenda automática**: ouve a narração no seu PC (sem internet) e cria uma legenda por frase, cada uma solta para mover e ajustar
- **Roteiro com IA** (Anthropic): gera gancho, partes, textos de tela e hashtags no estilo dos exemplos que você colar em Configurações
- **Postar no YouTube** pela [Zernio](https://zernio.com): ao terminar de exportar, envia o vídeo com título, descrição e tags escritos pela IA a partir do que foi narrado
- **Painel do canal**: inscritos, crescimento, visualizações, vídeo que mais viralizou e ranking dos vídeos (7, 28, 90 dias ou 1 ano)
- **Chaves seguras**: as chaves da Anthropic e da Zernio ficam criptografadas no seu usuário do Windows e nunca voltam para a tela, o projeto ou o GitHub
- **Desfazer/refazer** (Ctrl+Z / Ctrl+Y) e **salvamento automático** (abriu de novo, está tudo lá)
- **Exportar** em HD 1080×1920 ou Leve 720×1280
- **Atualiza sozinho**: quando sai versão nova, o programa baixa e pede para reiniciar

## Instalar

Baixe o `Editor-PRO-Setup-x.y.z.exe` na página **Releases** do GitHub e abra.
Na primeira vez o Windows pode mostrar "O Windows protegeu o computador" (o programa não tem assinatura paga): clique em **Mais informações → Executar assim mesmo**.

## Para quem desenvolve

```powershell
npm install        # baixa Electron, ffmpeg e yt-dlp para a pasta bin/
npm start          # abre o editor
npm run dist       # gera o instalador em dist/ (sem publicar)
```

### Lançar uma atualização para todo mundo

```powershell
npm run lancar
```

Isso sobe a versão (ex.: 1.0.0 → 1.0.1), cria a tag e envia para o GitHub.
O GitHub Actions gera o instalador e publica na página Releases.
Quem já tem o programa instalado recebe a atualização automaticamente.

> O repositório precisa ser **público** para a atualização automática funcionar sem senha.

## Onde ficam os arquivos

- Vídeos exportados: `Vídeos\Editor PRO\Exportados`
- Downloads do TikTok: `Vídeos\Editor PRO\Downloads TikTok`
- Projetos salvos (.edpro): `Vídeos\Editor PRO\Projetos`
- Registro de erros: `%APPDATA%\Editor PRO\log.txt`
