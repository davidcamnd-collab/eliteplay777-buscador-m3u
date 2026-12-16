# Buscador M3U

Site para testar e pesquisar conteúdo em várias listas M3U ao mesmo tempo.

Você adiciona os links das listas (5 ou mais), carrega e pesquisa — por
exemplo, **Vingadores**. O resultado mostra exatamente **em qual lista** e
**em qual pasta** (`group-title`) o conteúdo está, com o tipo
(filme / série / canal) e botão para copiar o link do item.

## Como usar

1. Cole o link M3U de cada lista e dê um nome a ela.
2. Clique em **Carregar listas**. Cada lista mostra o total de itens,
   filmes, séries, canais e pastas — serve também para testar se a lista
   está funcionando.
3. Pesquise o conteúdo. A busca ignora acentos e maiúsculas.

As listas ficam salvas só no navegador (localStorage).

## Limitação importante (CORS / http)

O GitHub Pages serve o site em `https://`. Navegadores bloqueiam, a partir
de um site https, a leitura de listas em `http://` (conteúdo misto) e de
listas cujo servidor não libera CORS — que é o caso da maioria dos painéis
IPTV. Nesses casos há duas saídas:

- **Enviar o arquivo**: baixe o `.m3u` da lista e envie pelo botão 📁.
  Funciona sempre, sem servidor.
- **Proxy próprio gratuito**: o `worker-proxy.js` deste repositório já
  está publicado como Cloudflare Worker em
  `https://eliteplay777-proxy.eliteplay777.workers.dev` e o site já vem
  com esse endereço preenchido em "Opções avançadas (proxy)". O link da
  lista passa pelo seu próprio Worker — nunca use proxy público de
  terceiros, porque o link M3U carrega usuário e senha.

## Publicar no GitHub Pages

1. Crie um repositório público (ex.: `eliteplay777-buscador-m3u`) e envie estes arquivos.
2. No repositório: **Settings > Pages > Branch: main / (root) > Save**.
3. O site fica em `https://SEU-USUARIO.github.io/eliteplay777-buscador-m3u/`.
