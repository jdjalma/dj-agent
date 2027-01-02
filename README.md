# dj-agent

DJ pessoal que entende pedidos em português. Você pede pelo Telegram (ou pela página local) e ele toca músicas e sets do YouTube no Brave deste PC, sem deixar o som parar.

> Projeto pessoal e experimental, sem ligação com YouTube, Telegram, Deezer ou Brave. Nas trocas, a página usa dois players do YouTube (um mudo, carregando), o que pode não estar de acordo com os termos do YouTube. Use por sua conta.

## Requisitos

- [Node.js](https://nodejs.org/) 22.9 ou mais novo. Não há dependências: dispensa `npm install`.
- [Brave](https://brave.com/), com o comando `brave-browser` disponível. Para usar outro navegador baseado no Chromium, veja `NAVEGADOR` em [Opções](#opções).
- Uma chave gratuita da YouTube Data API v3.
- Opcional: um bot do Telegram, para pedir pelo celular.

## Configurar (uma vez)

1. `cp .env.example .env`
2. **YouTube:** no [Google Cloud](https://console.cloud.google.com/), crie um projeto, ative a **YouTube Data API v3** e crie uma **chave de API** em *APIs e serviços → Credenciais*. Restrinja a chave a essa API. Cole em `YOUTUBE_API_KEY`.
3. **Telegram (opcional):** converse com o **@BotFather**, envie `/newbot` e cole o token em `TELEGRAM_BOT_TOKEN`.
4. Inicie, mande qualquer mensagem ao seu bot e ele responde o seu ID. Cole em `TELEGRAM_USER_ID` e reinicie.

Sem o Telegram, pule os passos 3 e 4 e peça pela página do player.

"Parecido com" usa a API pública do Deezer, sem chave.

## Usar

```bash
npm start         # abre o player no Brave; Ctrl+C encerra tudo
npm run player    # só para reabrir a janela, se você a fechou
```

A página do player fica em <http://localhost:8095>, com campo de pedido, botões e a fila.

Exemplos: `toca melodic techno por 2 horas`, `algo para trabalhar`, `toca a música Strobe deadmau5`, `adiciona deep house`, um link do YouTube, `/pular`, `/volume 60`, `/parar`.

- Muda o clima a partir do que toca: `mais animado`, `mais calmo`, `mais romântico`, `tá muito parado`.
- Só lembra da letra? `aquela que fala já senti saudade já fiz muita coisa errada` ou `toca` + o trecho. Ele mostra o que achou antes de tocar.
- Link de álbum ou playlist (YouTube ou YouTube Music) toca tudo na ordem, até 200 músicas.
- Link da página de um artista (`/@nome`) toca as músicas do canal dele, até 200, em ordem aleatória. Se o canal tiver poucas, completa com uma busca.
- **Sugestões**: lista até 10 músicas que combinam com a fila, para você escolher quais entram. `completa a fila` põe todas de uma vez.
- **Agente**: ligado, completa a fila sozinho quando ela fica com menos de 3 itens. Liga e desliga no botão da página, com `/agente`, `liga o agente` ou `desliga o agente`. Não age em pedidos com tempo (`por 2 horas`).
- **Misturar fila** (botão na página e em **Ver fila**, no Telegram), `/misturar` ou `mistura a fila` monta um set com o que está na fila, sem parar a música atual: abre, sobe até o pico e respira no fim, com BPMs, energia e clima que se encaixam, sem repetir artista em seguida e com uma surpresa no meio da subida. Cada mistura sai diferente. Filas longas têm vários picos. O que as pessoas pediram continua antes do que o DJ escolheu.
- **Ensine o BPM:** com a música tocando, mande `essa é 150 bpm` ou `/bpm 150`. O DJ guarda e usa como estimativa nas outras do mesmo artista que não têm medição. `/bpm` mostra o que ele acha da atual, e `/esquecer artista` apaga.
- O BPM vem do Deezer e fica só na memória: ao abrir, ele mede de novo a fila salva e mostra `medindo…` enquanto isso. Se a mistura sair antes de medir tudo, ele refaz a ordem quando terminar e avisa no Telegram, a menos que você tenha mexido na fila. Quando o Deezer não tem o BPM, o DJ estima pelo estilo e mostra com `~`.
- `aleatório` ou `embaralha` só sorteia a ordem. Também vale no pedido: `toca músicas do Astrix no aleatório`, ou `aleatório` junto com o link de uma playlist.
- **Por artista** (mesmos lugares), ou `organiza a fila por artista`, junta as músicas de cada artista e, se a fila foi misturada, recupera a ordem que elas tinham.
- Para escolher uma música da fila, clique nela na página ou toque no número dela em **Ver fila**, no Telegram. Ela toca na hora, e o resto da fila continua.
- `limpa a fila` tira tudo o que vem depois, sem parar a música atual.
- `anterior` volta uma; `não era isso` desfaz o último pedido e registra o engano em `/falhas`.
- Na dúvida, ele pergunta em vez de tocar.
- Artistas e estilos como pagode, rock e MPB tocam **músicas**; eletrônica, climas e pedidos com tempo tocam **sets**. Para escolher: `músicas de techno`, `set do Alok`. `toca a música X` toca só ela.
- `só músicas` e `só sets` ficam valendo até você mandar `formato livre`.
- Com duração, ele baixa o som e para quando os sets escolhidos acabam. Sem duração, continua no mesmo estilo.
- `pular` toca a próxima da fila. Sem fila, procura artistas parecidos ou outro do mesmo estilo. Para mudar de rumo com a fila cheia: `toca agora algo parecido`.
- **Tocar agora** não apaga a fila: uma música, link ou playlist passa na frente e o resto continua depois. Um novo estilo ou artista troca as escolhas do DJ, mas mantém o que as pessoas puseram.
- O som não para: no fim, a música sai, um efeito cobre a troca e a próxima entra. São 11 efeitos (subida com impacto, virada de bateria, ponte de bumbo, scratch, freio de disco, eco, sirene dub, batucada, palmas, sinos e onda suave), escolhidos pelo estilo, pela energia e pelo momento do set, no andamento das músicas. Duas músicas nunca tocam juntas. Sem fila, ele escolhe algo parecido.
- `sem efeitos` tira o efeito e mantém a música abaixando; `com efeitos` volta.
- O som sai neste PC. Ele precisa ficar ligado, com a janela do player aberta.
- Ao reiniciar, a fila volta pausada: mande `/continuar`.

## Ouvir antes de trocar

Se algo já está tocando, `toca X` não interrompe: aparece a sugestão com **Prévia** (abre no seu celular), **Copiar link**, **Tocar agora**, **Tocar depois desta**, **Pôr na fila** (depois dos outros pedidos), **Ver fila** e **Ver outra sugestão**. Para ir direto: `toca agora X`, `depois toca X`. Só para ver: `prévia de X`.

## Usar em um grupo do Telegram

1. Crie o grupo, adicione o bot e torne-o **administrador** (sem isso ele não responde em grupo onde só admins escrevem).
2. No grupo, envie `/ativar` com a sua conta (sem o modo de admin anônimo). Só um grupo fica ativo; `/desativar` desliga.
3. Peça com `/tocar X` ou `@seu_bot toca X`. O resto da conversa é ignorado.

| | Você (dono) | Admins | Membros |
|---|---|---|---|
| Ouvir a prévia | sim | sim | sim |
| Pedir, sugestões, completar a fila, Tocar depois desta, Pôr na fila, Ver outra sugestão, `/fila`, `/curti` | sim | sim | não |
| Tocar agora, escolher na fila, pular, pausar, parar, limpar, misturar, ensinar o BPM, embaralhar ou organizar a fila, ligar o agente, volume, `/naocurti`, `/aprendido`, `/falhas` | sim | não | não |

## O que ele aprende

Fica em `dados/memoria.json`, só neste PC.

| Ação | Artista ou estilo | Vídeo |
|---|---|---|
| Ouvir 5 minutos | +1 | +1 |
| `/curti` | +3 | +3 |
| Pular antes de 3 minutos | -1 | -1 |
| `/naocurti` (também pula) | -2 | -3 |

Com -3, o vídeo não toca mais e o artista sai das sugestões de parecidos (mas ainda toca se você pedir pelo nome). `/aprendido` mostra, `/esquecer nome` apaga e `/falhas` lista os pedidos não atendidos.

## Limite de buscas

O YouTube dá cerca de 100 buscas gratuitas por dia. Para render mais, os resultados ficam guardados por 7 dias em `dados/buscas.json`, e links quase não gastam. Quando a fila acaba, ele usa primeiro o que já buscou e as músicas do canal do artista, que não contam como busca; só pesquisa se não houver nada novo ali. As **sugestões** e o **agente** nunca pesquisam: usam os canais dos artistas da fila e de parecidos (pelo Deezer) e as buscas guardadas. Por isso, nem todo artista rende sugestões. Se acabar, ele avisa a hora em que volta e usa o que já buscou.

## IA local (opcional)

Sem IA, os pedidos são entendidos por regras. Para pedidos mais livres, instale o [Ollama](https://ollama.com/), baixe um modelo e preencha `OLLAMA_MODEL` no `.env`. Se o Ollama falhar, as regras assumem.

## Opções

Ficam no `.env`. Só a `YOUTUBE_API_KEY` é obrigatória.

| Variável | Padrão | Para que serve |
|---|---|---|
| `YOUTUBE_API_KEY` | | Chave da YouTube Data API v3 |
| `TELEGRAM_BOT_TOKEN` | | Token do @BotFather |
| `TELEGRAM_USER_ID` | | Seu ID: define quem é o dono do DJ |
| `PORTA` | `8095` | Porta da página local |
| `ABRIR_PLAYER` | `sim` | `nao` para o `npm start` não abrir a janela |
| `NAVEGADOR` | `brave-browser` | Comando de outro navegador baseado no Chromium |
| `REGIAO` | `BR` | País usado nas buscas e para descartar vídeos bloqueados |
| `OLLAMA_MODEL` | | Modelo da IA local; vazio usa só as regras |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Endereço do Ollama |

## Segurança

- Chaves só no `.env`, e dados pessoais só em `dados/`. Os dois ficam fora do Git; proteja o primeiro com `chmod 600 .env`.
- Restrinja a chave do Google à **YouTube Data API v3**.
- Vazou? Troque na hora: `/revoke` no @BotFather para o token; no Google Cloud, apague a chave e crie outra. Apagar o commit não basta.
- O servidor atende só este PC e recusa pedidos de outros sites. Não o exponha na internet: ele não tem senha.
- Quem for admin do grupo pode fazer buscas e gastar a cota diária do YouTube.

## Estrutura

- `src/interpretar.js`: texto → ação
- `src/comandos.js`, `src/estilos.js`: comandos falados, e estilos com a energia de cada um
- `src/youtube.js`: busca e filtro de vídeos que não tocam fora do YouTube
- `src/mixagem.js`, `src/analise.js`: o perfil de cada música (BPM, energia, clima), a montagem do set, a escolha das trocas e os BPMs medidos
- `src/dj.js`: fila, modo rádio e comandos
- `src/memoria.js`, `src/deezer.js`: gosto, artistas parecidos e pedidos que falharam
- `src/telegram.js`, `src/servidor.js`: entradas (o servidor só aceita acesso deste PC)
- `src/janela.js`: abre e fecha a janela do Brave
- `public/`: página com o player oficial do YouTube, as trocas e os efeitos

Quando o YouTube corta a transmissão, ele retoma do mesmo ponto; os cortes ficam em `dados/player.log`.

Testes: `npm test` (as frases reconhecidas estão em `test/frases.test.js`). Para mexer no código, comece pelo [CLAUDE.md](CLAUDE.md).

## Licença

[MIT](LICENSE)
