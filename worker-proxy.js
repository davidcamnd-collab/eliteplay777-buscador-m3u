// Proxy opcional (Cloudflare Worker, plano gratuito) para listas M3U em
// http:// ou sem CORS, que o navegador bloqueia em sites https://.
//
// Como usar:
// 1. Crie um Worker em https://dash.cloudflare.com (Workers & Pages > Create).
// 2. Cole este código e publique. Você recebe um endereço tipo
//    https://buscador-m3u.SEU-USUARIO.workers.dev
// 3. No site, abra "Opções avançadas (proxy)" e cole esse endereço.
//
// Segurança: troque ORIGEM_PERMITIDA pelo endereço do seu site no GitHub
// Pages para ninguém mais usar seu proxy. O link da lista (com usuário e
// senha) passa pelo SEU Worker, não por proxy de terceiros.

const ORIGEM_PERMITIDA = 'https://davidcamnd-collab.github.io';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const destino = url.searchParams.get('url');
    const origem = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': origem === ORIGEM_PERMITIDA ? origem : ORIGEM_PERMITIDA,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!destino || !/^https?:\/\//i.test(destino)) {
      return new Response('Informe ?url=LINK_DA_LISTA', { status: 400, headers: cors });
    }
    try {
      const resp = await fetch(destino, {
        headers: { 'User-Agent': 'Mozilla/5.0 (BuscadorM3U)' },
        redirect: 'follow',
      });
      const texto = await resp.text();
      return new Response(texto, {
        status: resp.status,
        headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    } catch (e) {
      return new Response('Erro ao buscar a lista: ' + e.message, { status: 502, headers: cors });
    }
  },
};
