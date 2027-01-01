# dj-agent

DJ pessoal: recebe pedidos em português pelo Telegram ou pela página local e toca vídeos do YouTube em uma janela do Brave neste PC. O uso está no `README.md`; aqui fica o que é preciso saber para mexer no código.

## Comandos

```bash
npm test                                          # todos os testes (node:test), sem rede
node --test test/dj.test.js                       # um arquivo
node --test --test-name-pattern="entende pedidos" # por nome
npm start                                         # roda de verdade
```

Não há dependências, build nem linter: só Node >= 22.9 e ES modules. Mantenha assim, sem pacotes npm, salvo pedido explícito.

`npm start` abre o Brave, toca som, conecta ao bot real e pode gastar cota do YouTube. Não rode sem o usuário pedir; para validar, use os testes.

## Como um pedido anda

1. `src/telegram.js` ou `src/servidor.js` (`POST /api/pedido`) chama `dj.pedirComPrevia(texto, { controle })`.
2. `src/interpretar.js` converte o texto em `{ acao, modo, busca, quando, ... }`. Primeiro tenta os comandos de `src/comandos.js`, depois as regras de pedido. O Ollama, se configurado, só entra em parte dos casos, e as regras valem se ele falhar.
3. `src/dj.js` executa: `#preparar` acha os candidatos sem mexer no som, e `#aplicar` põe para tocar ou na fila. Se algo já toca, o pedido vira sugestão com botões, resolvida em `escolherSugestao`.
4. `Dj` emite `estado`; o servidor repassa por SSE (`/api/eventos`) e `public/player.js` toca. A página devolve `posicao`, `fim`, `erro` e `bloqueado` em `/api/player`.

`src/index.js` monta tudo. `Dj` recebe `youtube`, `interpretar`, `similares`, `memoria` e `analise` prontos, o que permite testar com objetos falsos; os clientes HTTP aceitam `fetchImpl`.

## Regras que o código supõe

- **Um pedido por vez:** os métodos públicos que mudam o estado passam por `#emOrdem`. De dentro deles, chame os métodos `#privados`; esperar por outro método público trava a cadeia.
- **`uid` não é `videoId`:** cada item que vai tocar ganha um `uid` novo. Eventos do player com `uid` antigo são ignorados, e trocar o `uid` faz a página recarregar o vídeo.
- **Mudou o estado, chame `#mudou()`:** ele salva e avisa a página. `#salvar()` só grava.
- **`modo`:** `set` (mix longo), `faixas` (músicas avulsas) ou `faixa` (uma só). O padrão vem de `formatoNatural`: eletrônica dá `set`, o resto dá `faixas`.
- **`manual: true`** marca o que uma pessoa pôs na fila. O DJ pode descartar as próprias escolhas, mas não essas.
- **Tocar agora não apaga a fila:** música, link ou lista entra na frente; um novo estilo descarta só o que não é `manual`.
- **Pular segue a fila**, mesmo a que o DJ escolheu. Só com ela vazia é que procura parecidos.
- **O som não para sozinho**, exceto quando a pessoa pediu um tempo (`comDuracao`).
- **Misturar não é sortear:** `misturar` monta um set com `montarSet` (`src/mixagem.js`); só `embaralhar` é aleatório. O `momento` de cada item (abertura, subida, pico, respiro, despedida) também orienta a troca.
- **Na mistura, o andamento manda:** `atrito` pesa a quebra de BPM acima de energia e estilo. O set montado antes de medir tudo é refeito em `#refinarSet`, se a fila estiver intacta.
- **BPM pode faltar:** `perfilDe(v)` usa, nesta ordem, o que a pessoa ensinou (`memoria.bpms`), o título, o Deezer, o que foi ensinado de outras do mesmo artista e o típico do estilo (os dois últimos com `estimado: true`).
- **Deezer:** os termos proíbem montar base com os dados dele, copiar ou analisar o áudio. O BPM fica só na memória (`src/analise.js`): não grave em disco nem baixe as prévias. Estilo novo em `src/estilos.js` precisa de uma linha em `TIPICO`.
- **Troca entre músicas:** `#prepararTroca` escolhe o efeito quando o `uid` muda; `public/efeitos.js` o sintetiza e define a curva de saída. O YouTube não deixa filtrar o áudio do vídeo: só o volume é controlável. Efeito novo entra em `EFEITOS` e `REPERTORIO`, e no `REPERTORIO` da página.
- **Duas músicas nunca soam juntas:** em `public/player.js` há dois decks, e o próximo carrega mudo até o atual terminar de sumir.
- **Cota do YouTube:** cerca de 100 buscas por dia. Novas chamadas a `search` precisam passar pelo cache de `buscar()`; prefira o que já está guardado (`temGuardada`) e o canal do artista (`#doCanal`), que não conta como busca.
- **Sugestões e agente nunca pesquisam:** `#combinaComFila` só usa `#gratisDe` (buscas guardadas e canais). A procura leva segundos, então roda fora da cadeia `#emOrdem`, e só a inclusão na fila entra nela.
- **Erros visíveis:** só `new Error('mensagem')` simples, sem `code`, chega ao usuário (`mensagemPublica`). Escreva essas mensagens para quem usa; as demais viram um aviso genérico.

## Segurança

- Não leia nem exponha `.env` e `dados/` (gosto, grupo do Telegram, perfil do Brave com cookies). Nenhum dos dois vai para o Git.
- Grave dados com `gravarJson`, que restringe a leitura ao dono e troca o arquivo de forma atômica.
- O endereço da API do Telegram contém o token: nunca registre a URL nem o erro original do `fetch`.
- O servidor escuta só em `127.0.0.1` e confere `Host` e `Origin`. Não afrouxe isso: ele não tem senha.
- A CSP proíbe script e estilo embutidos no HTML. Arquivo novo em `public/` precisa entrar em `ARQUIVOS`, em `src/servidor.js`.
- Regex nova em texto do usuário: evite repetição dentro de repetição, como `(?:k+)+`, que trava o processo com um texto comprido. `test/seguranca.test.js` mede isso.
- `controle: false` é um admin do grupo que não é o dono. Ação que mexe no som ou em preferências deve entrar em `SO_DONO`, em `src/dj.js`.

## Novo comando

1. Regex em `TABELA` (`src/comandos.js`). O texto chega sem acentos e em minúsculas, e a primeira linha que casar vence.
2. `case` em `#executar` (`src/dj.js`) e, se for o caso, `SO_DONO`.
3. Frases reais em `test/frases.test.js`, inclusive parecidas que **não** devem acionar o comando.
4. Se for útil divulgar: `AJUDA` (`src/dj.js`), `setMyCommands` (`src/telegram.js`), botão em `public/index.html` e `README.md`.

Na dúvida sobre o que a pessoa quis dizer, o DJ pergunta em vez de tocar.

## Estilo

- Tudo em português: nomes, comentários, testes, mensagens e commits.
- Comentários curtos, só para explicar o porquê.
- Respostas ao usuário curtas e informais, com um emoji no início.
- Commits são uma frase sobre o que muda para quem usa, com ponto final. Ex.: `O DJ passa a limpar a fila sem parar a música que está tocando.`
