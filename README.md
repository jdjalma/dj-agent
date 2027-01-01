# dj-agent

DJ pessoal de música eletrônica. Você pede pelo Telegram (ou pela página local) e ele toca sets longos do YouTube no Brave deste PC.

> Projeto pessoal e experimental, sem ligação com YouTube, Telegram, Deezer ou Brave. Nas trocas, a página usa dois players do YouTube (um mudo, carregando), o que pode não estar de acordo com os termos do YouTube. Use por sua conta.

## Configurar (uma vez)

1. `cp .env.example .env`
2. **YouTube:** no [Google Cloud](https://console.cloud.google.com/), crie um projeto, ative a **YouTube Data API v3** e crie uma **chave de API** em *APIs e serviços → Credenciais*. Restrinja a chave a essa API. Cole em `YOUTUBE_API_KEY`.
3. **Telegram:** converse com o **@BotFather**, envie `/newbot` e cole o token em `TELEGRAM_BOT_TOKEN`.
4. Inicie, mande qualquer mensagem ao seu bot e ele responde o seu ID. Cole em `TELEGRAM_USER_ID` e reinicie.

"Parecido com" usa a API pública do Deezer, sem chave.

## Usar

```bash
npm start         # abre o player no Brave; Ctrl+C encerra tudo
npm run player    # só para reabrir a janela, se você a fechou
```

Exemplos: `toca melodic techno por 2 horas`, `algo para trabalhar`, `toca a música Strobe deadmau5`, `adiciona deep house`, um link do YouTube, `/pular`, `/volume 60`, `/parar`.

- Muda o clima a partir do que toca: `mais animado`, `mais calmo`, `mais romântico`, `tá muito parado`.
- Só lembra da letra? `aquela que fala já senti saudade já fiz muita coisa errada` ou `toca` + o trecho. Ele mostra o que achou antes de tocar.
- Link de álbum ou playlist (YouTube ou YouTube Music) toca tudo na ordem, até 200 músicas.
- `limpa a fila` tira tudo o que vem depois, sem parar a música atual.
- `anterior` volta uma; `não era isso` desfaz o último pedido e registra o engano em `/falhas`.
- Na dúvida, ele pergunta em vez de tocar.
- Artistas e estilos como pagode, rock e MPB tocam **músicas**; eletrônica, climas e pedidos com tempo tocam **sets**. Para escolher: `músicas de techno`, `set do Alok`. `toca a música X` toca só ela.
- `só músicas` e `só sets` ficam valendo até você mandar `formato livre`.
- Com duração, ele baixa o som e para quando os sets escolhidos acabam. Sem duração, continua no mesmo estilo.
- `pular` leva a algo parecido com o que está tocando. Se você pediu um artista, segue nele. Sem fila, procura artistas parecidos ou outro do mesmo estilo.
- O som não para: no fim, a música abaixa, um efeito cobre a troca e a próxima entra. Duas músicas nunca tocam juntas. Sem fila, ele escolhe algo parecido.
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
| Pedir, Tocar depois desta, Pôr na fila, Ver outra sugestão, `/fila`, `/curti` | sim | sim | não |
| Tocar agora, pular, pausar, parar, limpar a fila, volume, `/naocurti` | sim | não | não |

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

O YouTube dá cerca de 100 buscas gratuitas por dia. Para render mais, os resultados ficam guardados por 7 dias em `dados/buscas.json`, e links quase não gastam. Se acabar, ele avisa a hora em que volta e usa o que já buscou.

## IA local (opcional)

Sem IA, os pedidos são entendidos por regras. Para pedidos mais livres, instale o [Ollama](https://ollama.com/), baixe um modelo e preencha `OLLAMA_MODEL` no `.env`. Se o Ollama falhar, as regras assumem.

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
- `src/dj.js`: fila, modo rádio e comandos
- `src/memoria.js`, `src/deezer.js`: gosto, artistas parecidos e pedidos que falharam
- `src/telegram.js`, `src/servidor.js`: entradas (o servidor só aceita acesso deste PC)
- `public/`: página com o player oficial do YouTube

Quando o YouTube corta a transmissão, ele retoma do mesmo ponto; os cortes ficam em `dados/player.log`.

Testes: `npm test` (as frases reconhecidas estão em `test/frases.test.js`)

## Licença

[MIT](LICENSE)
