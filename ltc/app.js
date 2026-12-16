'use strict';

/* ---------- Núcleo: leitura e busca (testável fora do navegador) ---------- */

function normalizar(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tipoDoItem(nome, pasta, url) {
  const u = (url || '').toLowerCase();
  if (u.includes('/movie/')) return 'Filme';
  if (u.includes('/series/')) return 'Série';
  if (u.includes('/live/')) return 'Canal';
  const p = normalizar(pasta);
  if (/\b(filme|filmes|movie|movies|cinema)\b/.test(p)) return 'Filme';
  if (/\b(serie|series|temporada)\b/.test(p)) return 'Série';
  if (/\b(canal|canais|tv|ao vivo|live)\b/.test(p)) return 'Canal';
  return 'Outro';
}

// Lê o texto de uma lista M3U e devolve [{nome, pasta, url, tipo}]
function parseM3U(texto) {
  const itens = [];
  const linhas = String(texto || '').split(/\r?\n/);
  let atual = null;
  for (const linhaBruta of linhas) {
    const linha = linhaBruta.trim();
    if (!linha) continue;
    if (linha.startsWith('#EXTINF')) {
      const virgula = linha.indexOf(',');
      const attrs = virgula >= 0 ? linha.slice(0, virgula) : linha;
      const nome = virgula >= 0 ? linha.slice(virgula + 1).trim() : '';
      const grupo = /group-title="([^"]*)"/i.exec(attrs);
      const tvgName = /tvg-name="([^"]*)"/i.exec(attrs);
      const logo = /tvg-logo="([^"]*)"/i.exec(linha);
      atual = {
        nome: nome || (tvgName ? tvgName[1].trim() : 'Sem nome'),
        pasta: grupo && grupo[1].trim() ? grupo[1].trim() : '(sem pasta)',
        url: '',
        tipo: 'Outro',
        capa: logo && /^https?:\/\//i.test(logo[1].trim()) ? logo[1].trim() : '',
      };
    } else if (linha.startsWith('#')) {
      continue;
    } else if (atual) {
      atual.url = linha;
      atual.tipo = tipoDoItem(atual.nome, atual.pasta, atual.url);
      itens.push(atual);
      atual = null;
    }
  }
  return itens;
}

// listas: [{nome, itens}] -> resultados agrupados por lista + pasta
function buscar(listas, termo, filtroTipo) {
  const t = normalizar(termo);
  if (!t) return [];
  const palavras = t.split(' ');
  const grupos = new Map();
  for (const lista of listas) {
    for (const item of lista.itens || []) {
      if (filtroTipo && item.tipo !== filtroTipo) continue;
      const alvo = normalizar(item.nome + ' ' + item.pasta);
      if (!palavras.every((p) => alvo.includes(p))) continue;
      const chave = lista.nome + '||' + item.pasta;
      if (!grupos.has(chave)) grupos.set(chave, { lista: lista.nome, pasta: item.pasta, itens: [], vistos: new Map() });
      const grupo = grupos.get(chave);
      // Episódios da mesma série viram um resultado só: basta mostrar que achou.
      const base = item.nome
        .replace(/\s*[-–:]?\s*S\d{1,2}\s*E\d{1,3}.*$/i, '')
        .replace(/\s*[-–:]?\s*(temporada|episódio|episodio|ep\.?|capítulo|capitulo)\s*\d+.*$/i, '')
        .trim() || item.nome;
      const chaveItem = normalizar(base) + '||' + item.tipo;
      if (grupo.vistos.has(chaveItem)) {
        grupo.vistos.get(chaveItem).episodios += 1;
      } else {
        const copia = { ...item, nome: base, episodios: 1 };
        grupo.vistos.set(chaveItem, copia);
        grupo.itens.push(copia);
      }
    }
  }
  return [...grupos.values()].sort(
    (a, b) => a.lista.localeCompare(b.lista) || a.pasta.localeCompare(b.pasta)
  );
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { normalizar, tipoDoItem, parseM3U, buscar };
}

/* ---------- Interface (só no navegador) ---------- */

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  let carregadas = []; // [{nome, itens}]

  function linhaLista(nome = '', url = '') {
    const div = document.createElement('div');
    div.className = 'lista-row';
    div.innerHTML =
      '<input class="nome" placeholder="Nome da lista (ex.: Lista 1)">' +
      '<input class="url" type="url" placeholder="Link M3U (http://.../get.php?...&type=m3u_plus)" autocomplete="off">' +
      '<button type="button" class="baixar" title="Baixar o arquivo .m3u desta lista">⬇️ Baixar arquivo</button>' +
      '<button type="button" class="file-btn" title="Enviar arquivo .m3u">📁</button>' +
      '<button type="button" class="remover" title="Excluir este espaço">🗑 Excluir</button>';
    div.querySelector('.nome').value = nome;
    div.querySelector('.url').value = url;
    div.querySelector('.remover').onclick = () => { div.remove(); atualizarExcluir(); salvar(); };
    div.querySelector('.baixar').onclick = () => {
      const url = div.querySelector('.url').value.trim();
      if (!url) { alert('Cole primeiro o link da lista neste espaço.'); return; }
      // O download sai do aparelho do usuário, então o painel aceita.
      window.open(url, '_blank');
      status('⬇️ Baixando o arquivo da lista <strong>' + escapar(div.querySelector('.nome').value.trim() || 'Lista') +
        '</strong>… Quando terminar, toque no botão 📁 deste espaço e escolha o arquivo baixado (geralmente em Downloads).');
    };
    div.querySelector('.file-btn').onclick = () => {
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = '*/*';
      file.onchange = async () => {
        if (!file.files[0]) return;
        const texto = await file.files[0].text();
        const nomeLista = div.querySelector('.nome').value.trim() || file.files[0].name;
        registrar(nomeLista, texto, 'arquivo');
      };
      document.body.appendChild(file);
      file.click();
      setTimeout(() => file.remove(), 60000);
    };
    div.querySelectorAll('input').forEach((i) => i.addEventListener('change', salvar));
    return div;
  }

  // Com um espaço só, não mostra Excluir; a partir de dois, todos podem sair.
  function atualizarExcluir() {
    const linhas = document.querySelectorAll('.lista-row');
    linhas.forEach((r) => {
      r.querySelector('.remover').style.display = linhas.length > 1 ? '' : 'none';
    });
  }

  function salvar() {
    // A lista consultada NÃO é salva: ao atualizar a página, começa zerado.
    try {
      localStorage.removeItem('buscador-m3u-listas');
      localStorage.setItem('buscador-m3u-proxy', $('proxy').value.trim());
    } catch (e) { /* navegador sem armazenamento: segue sem salvar */ }
  }

  function restaurar() {
    // Sempre começa zerado, com um único espaço vazio.
    try { localStorage.removeItem('buscador-m3u-listas'); } catch (e) { /* ignora */ }
    $('listas').appendChild(linhaLista('Lista 1', ''));
    atualizarExcluir();
    const proxyPadrao = 'https://eliteplay777-proxy.vercel.app';
    try {
      const salvo = localStorage.getItem('buscador-m3u-proxy');
      // Painéis barram o proxy Cloudflare (403/503): troca o antigo pelo da Vercel.
      $('proxy').value = (!salvo || salvo.includes('workers.dev')) ? proxyPadrao : salvo;
    } catch (e) { $('proxy').value = proxyPadrao; }
  }

  function status(html, classe) {
    const div = document.createElement('div');
    div.className = 'st ' + (classe || '');
    div.innerHTML = html;
    $('status').appendChild(div);
    return div;
  }

  function registrar(nome, texto, origem) {
    const itens = parseM3U(texto);
    carregadas = carregadas.filter((l) => l.nome !== nome);
    carregadas.push({ nome, itens });
    const conta = (t) => itens.filter((i) => i.tipo === t).length;
    const pastas = new Set(itens.map((i) => i.pasta)).size;
    status(
      '✅ <strong>' + escapar(nome) + '</strong> (' + origem + '): ' + itens.length +
      ' itens · ' + conta('Filme') + ' filmes · ' + conta('Série') + ' séries · ' +
      conta('Canal') + ' canais · ' + pastas + ' pastas',
      'ok'
    );
    pesquisar();
  }

  function escapar(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function carregar() {
    salvar();
    $('status').innerHTML = '';
    carregadas = [];
    const proxy = $('proxy').value.trim().replace(/\/$/, '');
    const linhas = [...document.querySelectorAll('.lista-row')]
      .map((r) => ({ nome: r.querySelector('.nome').value.trim(), url: r.querySelector('.url').value.trim() }))
      .filter((l) => l.url);
    if (!linhas.length) { status('Cole pelo menos um link de lista ou envie um arquivo 📁.', 'err'); return; }

    for (const [i, lista] of linhas.entries()) {
      const nome = lista.nome || 'Lista ' + (i + 1);
      const st = status(
        'Carregando <strong>' + escapar(nome) + '</strong>… <span class="pct">0%</span>' +
        '<div class="trilha"><div class="limpo"></div><div class="varredora"><svg class="mulher-svg" viewBox="0 0 120 110" aria-hidden="true"> <ellipse cx="52" cy="104" rx="42" ry="4.5" fill="#000" opacity=".35"/> <g class="corpo"> <path d="M38 72 L36 96" stroke="#f2c79b" stroke-width="7" stroke-linecap="round"/> <path d="M50 72 L54 96" stroke="#e8b98a" stroke-width="7" stroke-linecap="round"/> <path d="M28 99 q8-5 15-1 q2 4-3 4 l-10 0 q-4-1-2-3z" fill="#1b1b21"/> <path d="M48 99 q8-5 15-1 q2 4-3 4 l-10 0 q-4-1-2-3z" fill="#1b1b21"/> <path d="M34 34 q10-6 20 0 l7 40 q-17 6-34 0 z" fill="#e50914"/> <path d="M34 34 q10-6 20 0 l2 10 q-12 4-24 0 z" fill="#b00610"/> <path d="M38 48 h13 l4 24 q-10 4-21 0 z" fill="#f5f5f7"/> <path d="M38 48 h13 l1 5 h-15z" fill="#e3e3e8"/> <rect x="36" y="44" width="17" height="4" rx="2" fill="#f5c518"/> <path d="M38 40 L58 56" stroke="#e8b98a" stroke-width="6.5" stroke-linecap="round"/> <circle cx="37" cy="39" r="6" fill="#b00610"/> <circle cx="44" cy="22" r="12" fill="#f2c79b"/> <circle cx="35" cy="11" r="6" fill="#4a2c17"/> <path d="M32 22 a12 12 0 0 1 24-2 l1 10 q-4 2-6-2 l-1-8 q-9-5-16 1 l-1 9 q-3 1-4-2z" fill="#4a2c17"/> <circle cx="35" cy="11" r="2.4" fill="#f5c518"/> <circle cx="49" cy="23" r="1.7" fill="#26262e"/> <path d="M48 28 q3 3 6 1" stroke="#a85b3a" stroke-width="1.8" fill="none" stroke-linecap="round"/> <circle cx="53" cy="27" r="2.6" fill="#f0a58a" opacity=".75"/> <path d="M50 40 L66 50" stroke="#f2c79b" stroke-width="6.5" stroke-linecap="round"/> <circle cx="50" cy="39" r="6" fill="#e50914"/> </g> <g class="vassoura-svg"> <line x1="56" y1="44" x2="88" y2="86" stroke="#a9713a" stroke-width="4.5" stroke-linecap="round"/> <line x1="56" y1="44" x2="88" y2="86" stroke="#c98d4e" stroke-width="1.6" stroke-linecap="round"/> <circle cx="59" cy="55" r="4" fill="#e8b98a"/> <circle cx="67" cy="50" r="4" fill="#f2c79b"/> <path d="M84 80 L104 102 L72 102 Z" fill="#d9b380"/> <path d="M76 102 L85 84 M84 102 L88 85 M92 102 L91 86 M100 102 L95 88" stroke="#b98d4f" stroke-width="2" stroke-linecap="round"/> <path d="M80 88 h15 l2 5 h-19z" fill="#8a5a2b"/> </g> <circle cx="106" cy="96" r="4" fill="#d8c9a8" opacity=".55"/> <circle cx="112" cy="90" r="3" fill="#d8c9a8" opacity=".4"/> <circle cx="100" cy="88" r="2.6" fill="#d8c9a8" opacity=".45"/> </svg></div></div>' +
        '<small class="mb"></small>');
      let ultimoBytes = 0;
      let ultimoTempo = performance.now();
      const mostrarProgresso = (pct, bytes) => {
        const p = Math.max(0, Math.min(100, Math.round(pct)));
        st.querySelector('.pct').textContent = p + '%';
        st.querySelector('.limpo').style.width = p + '%';
        st.querySelector('.varredora').style.left = 'calc(' + p + '% - ' + (p * 0.92) + 'px)';
        st.querySelector('.mb').textContent = bytes ? (bytes / 1048576).toFixed(1) + ' MB baixados' : '';
        // Quanto mais rápido baixa, mais rápido ela varre.
        const agora = performance.now();
        const dt = (agora - ultimoTempo) / 1000;
        if (dt > 0.15 && bytes > ultimoBytes) {
          const mbps = ((bytes - ultimoBytes) / 1048576) / dt;
          const duracao = Math.max(0.12, Math.min(1.1, 1.6 / (mbps + 0.4)));
          st.querySelector('.vassoura-svg').style.animationDuration = duracao + 's';
          st.querySelector('.corpo').style.animationDuration = duracao + 's';
          ultimoBytes = bytes;
          ultimoTempo = agora;
        }
      };
      try {
        // Alguns painéis barram um proxy e aceitam outro: tenta os dois, e
        // também a versão https do link quando ele vem em http.
        const proxies = [...new Set([proxy,
          'https://eliteplay777-proxy.vercel.app',
          'https://eliteplay777-proxy-us.vercel.app',
          'https://eliteplay777-proxy-eu.vercel.app',
          'https://eliteplay777-proxy.eliteplay777.workers.dev'].filter(Boolean))];
        const urls = [lista.url];
        if (/^http:\/\//i.test(lista.url)) urls.push(lista.url.replace(/^http:/i, 'https:'));
        if (/get\.php/i.test(lista.url)) {
          // Alguns painéis só aceitam certas combinações de type/output/porta.
          const semPorta = lista.url.replace(/:(80|8080|25461)(?=\/)/, '');
          const variantes = [
            lista.url.replace(/type=m3u_plus/i, 'type=m3u'),
            lista.url.replace(/output=ts/i, 'output=mpegts'),
            semPorta,
            semPorta.replace(/type=m3u_plus/i, 'type=m3u'),
          ];
          variantes.forEach((v) => { if (v !== lista.url && !urls.includes(v)) urls.push(v); });
        }
        let texto = null;
        let ultimoErro = null;
        for (const u of urls) {
          for (const p of proxies) {
            try {
              const resp = await fetch(p + '/?url=' + encodeURIComponent(u));
              if (!resp.ok) {
                ultimoErro = new Error(resp.status === 503 || resp.status === 403
                  ? 'o servidor da lista recusou o pedido (erro ' + resp.status + ') — pode ser bloqueio do painel, lista vencida ou servidor fora do ar'
                  : 'servidor respondeu ' + resp.status);
                continue;
              }
              // Lê em pedaços para mostrar o progresso (burrinho + %).
              let t = '';
              if (resp.body && resp.body.getReader) {
                const total = Number(resp.headers.get('content-length')) || 0;
                const leitor = resp.body.getReader();
                const decodificador = new TextDecoder();
                let baixado = 0;
                for (;;) {
                  const { done, value } = await leitor.read();
                  if (done) break;
                  baixado += value.length;
                  t += decodificador.decode(value, { stream: true });
                  // Sem tamanho total, estima pela média de uma lista grande.
                  mostrarProgresso(total ? (baixado / total) * 100 : Math.min(97, (baixado / 60000000) * 100), baixado);
                }
                t += decodificador.decode();
              } else {
                t = await resp.text();
              }
              mostrarProgresso(100, t.length);
              if (!t.includes('#EXTINF')) {
                ultimoErro = new Error('a resposta não parece uma lista M3U (login/senha ou link errado?)');
                continue;
              }
              texto = t;
              break;
            } catch (e) { ultimoErro = e; }
          }
          if (texto) break;
        }
        if (!texto) throw ultimoErro || new Error('falha de rede');
        st.remove();
        registrar(nome, texto, 'link');
      } catch (e) {
        st.className = 'st err';
        st.innerHTML = '❌ <strong>' + escapar(nome) + '</strong>: não carregou (' + escapar(e.message) + '). ' +
          'Confira se essa lista abre no aplicativo e tente outra lista; se o painel bloquear o proxy, baixe o arquivo .m3u e envie pelo botão 📁.';
      }
    }
    pesquisar();
  }

  function pesquisar() {
    const termo = $('busca').value;
    const tipo = $('filtroTipo').value;
    const caixa = $('resultados');
    caixa.innerHTML = '';
    if (!carregadas.length) { $('resumo').textContent = 'Carregue as listas para começar.'; return; }
    if (!termo.trim()) {
      const total = carregadas.reduce((s, l) => s + l.itens.length, 0);
      $('resumo').textContent = total + ' itens carregados de ' + carregadas.length + ' lista(s). Digite o que procura.';
      return;
    }
    const grupos = buscar(carregadas, termo, tipo);
    const total = grupos.reduce((s, g) => s + g.itens.length, 0);
    $('resumo').textContent = total
      ? total + ' resultado(s) para “' + termo + '” em ' + grupos.length + ' pasta(s):'
      : 'Nada encontrado para “' + termo + '” nas listas carregadas.';
    for (const g of grupos.slice(0, 60)) {
      const sec = document.createElement('div');
      sec.className = 'grupo';
      sec.innerHTML = '<h3>📋 ' + escapar(g.lista) + '</h3><p class="pasta">📁 Pasta: <strong>' +
        escapar(g.pasta) + '</strong> · ' + g.itens.length + ' item(ns)</p>';
      for (const item of g.itens.slice(0, 50)) {
        const div = document.createElement('div');
        div.className = 'item';
        const icone = item.tipo === 'Canal' ? '📺' : item.tipo === 'Série' ? '🍿' : '🎬';
        div.innerHTML =
          (item.capa
            ? '<img class="capa" src="' + escapar(item.capa) + '" alt="" loading="lazy" onerror="this.outerHTML=\'<span class=&quot;capa capa-vazia&quot;>' + icone + '</span>\'">'
            : '<span class="capa capa-vazia">' + icone + '</span>') +
          '<span class="item-nome">✅ ' + escapar(item.nome) + (item.episodios > 1 ? ' <small>(' + item.episodios + ' episódios)</small>' : '') + '</span><span class="badge">' + item.tipo + '</span>';
        sec.appendChild(div);
      }
      if (g.itens.length > 50) {
        const p = document.createElement('p');
        p.className = 'hint';
        p.textContent = '…e mais ' + (g.itens.length - 50) + ' nesta pasta (refine a busca).';
        sec.appendChild(p);
      }
      caixa.appendChild(sec);
    }
  }

  // ---- Área do cliente: servidores cadastrados (nome + DNS) ----
  // Para cadastrar um servidor novo, adicione uma linha aqui.
  const SERVIDORES = [
    // { nome: 'Servidor 1', dns: 'http://exemplo.com' },
  ];
  if ($('servidor')) {
  const selServidor = $('servidor');
  SERVIDORES.forEach((s) => {
    const op = document.createElement('option');
    op.value = s.dns; op.textContent = s.nome;
    selServidor.appendChild(op);
  });
  const opOutro = document.createElement('option');
  opOutro.value = ''; opOutro.textContent = SERVIDORES.length ? 'Outro servidor (digitar DNS)' : 'Digitar o DNS do servidor';
  selServidor.appendChild(opOutro);
  const atualizarDnsManual = () => { $('dnsManual').style.display = selServidor.value ? 'none' : ''; };
  selServidor.addEventListener('change', atualizarDnsManual);
  atualizarDnsManual();

  async function buscarViaProxies(url) {
    const proxies = [...new Set([$('proxy').value.trim().replace(/\/$/, ''),
      'https://eliteplay777-proxy.vercel.app',
          'https://eliteplay777-proxy-us.vercel.app',
          'https://eliteplay777-proxy-eu.vercel.app',
      'https://eliteplay777-proxy.eliteplay777.workers.dev'].filter(Boolean))];
    let ultimoErro = null;
    for (const p of proxies) {
      try {
        const resp = await fetch(p + '/?url=' + encodeURIComponent(url));
        if (!resp.ok) { ultimoErro = new Error('servidor respondeu ' + resp.status); continue; }
        return await resp.text();
      } catch (e) { ultimoErro = e; }
    }
    throw ultimoErro || new Error('falha de rede');
  }

  $('entrar').onclick = async () => {
    const dnsBruto = (selServidor.value || $('dnsManual').value).trim().replace(/\/+$/, '');
    const usuario = $('usuario').value.trim();
    const senha = $('senha').value;
    const caixa = $('validade');
    caixa.innerHTML = '';
    const aviso = (html, classe) => {
      const div = document.createElement('div');
      div.className = 'st ' + (classe || '');
      div.innerHTML = html;
      caixa.appendChild(div);
      return div;
    };
    if (!dnsBruto || !usuario || !senha) { aviso('Preencha servidor, usuário e senha.', 'err'); return; }
    const dns = /^https?:\/\//i.test(dnsBruto) ? dnsBruto : 'http://' + dnsBruto;
    const nomeServidor = selServidor.value
      ? selServidor.options[selServidor.selectedIndex].textContent
      : dns.replace(/^https?:\/\//i, '');
    const carregando = aviso('⏳ Entrando no servidor <strong>' + escapar(nomeServidor) + '</strong>…');
    try {
      const api = dns + '/player_api.php?username=' + encodeURIComponent(usuario) +
        '&password=' + encodeURIComponent(senha);
      const dados = JSON.parse(await buscarViaProxies(api));
      const info = dados.user_info || {};
      if (!info.auth) throw new Error('usuário ou senha incorretos');
      carregando.remove();
      let validade = 'sem data de vencimento';
      if (info.exp_date) {
        const venc = new Date(Number(info.exp_date) * 1000);
        const dias = Math.ceil((venc - Date.now()) / 86400000);
        validade = venc.toLocaleDateString('pt-BR') + ' às ' +
          venc.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
          (dias >= 0 ? ' (' + dias + ' dia(s) restante(s))' : ' (VENCIDA há ' + Math.abs(dias) + ' dia(s))');
      }
      aviso('✅ <strong>' + escapar(usuario) + '</strong> · Status: <strong>' + escapar(info.status || '-') +
        '</strong><br>📅 Validade: <strong>' + validade + '</strong>' +
        (info.max_connections ? '<br>🔌 Conexões: ' + escapar(info.active_cons || '0') + ' de ' + escapar(info.max_connections) + ' em uso' : ''),
        info.status === 'Active' ? 'ok' : 'err');
      // Monta o link M3U do cliente e carrega para pesquisar.
      const m3u = dns + '/get.php?username=' + encodeURIComponent(usuario) +
        '&password=' + encodeURIComponent(senha) + '&type=m3u_plus&output=ts';
      const primeira = document.querySelector('.lista-row');
      if (primeira) {
        primeira.querySelector('.nome').value = nomeServidor;
        primeira.querySelector('.url').value = m3u;
      }
      carregar();
    } catch (e) {
      carregando.className = 'st err';
      carregando.innerHTML = '❌ Não foi possível entrar: ' + escapar(e.message) +
        '. Confira servidor, usuário e senha.';
    }
  };
  }

  $('exemplo').onclick = () => {
    $('status').innerHTML = '';
    carregadas = [];
    registrar('Lista 1 (exemplo)', [
      '#EXTM3U',
      '#EXTINF:-1 group-title="FILMES | AÇÃO",Vingadores: Ultimato (2019)',
      'http://exemplo.com/movie/usuario/senha/123.mp4',
      '#EXTINF:-1 group-title="FILMES | AÇÃO",John Wick 4 (2023)',
      'http://exemplo.com/movie/usuario/senha/124.mp4',
      '#EXTINF:-1 group-title="CANAIS | ESPORTES",ESPN HD',
      'http://exemplo.com/live/usuario/senha/9.ts',
    ].join('\n'), 'exemplo');
    registrar('Lista 2 (exemplo)', [
      '#EXTM3U',
      '#EXTINF:-1 group-title="FILMES 4K",Vingadores - Era de Ultron (2015)',
      'http://outro-exemplo.com/movie/usuario/senha/55.mkv',
      '#EXTINF:-1 group-title="SÉRIES | MARVEL",Loki S01E01',
      'http://outro-exemplo.com/series/usuario/senha/77.mp4',
    ].join('\n'), 'exemplo');
    $('busca').value = 'Vingadores';
    pesquisar();
  };
  $('addLista').onclick = () => {
    const n = document.querySelectorAll('.lista-row').length + 1;
    $('listas').appendChild(linhaLista('Lista ' + n, ''));
    atualizarExcluir();
    salvar();
  };
  $('carregar').onclick = carregar;
  // Busca só ao tocar no botão (ou Enter), não enquanto digita.
  $('pesquisar').onclick = pesquisar;
  $('busca').addEventListener('keydown', (e) => { if (e.key === 'Enter') pesquisar(); });
  $('filtroTipo').addEventListener('change', pesquisar);
  $('proxy').addEventListener('change', salvar);
  restaurar();
}
