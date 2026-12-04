/* ============================================================
   Nuvem: login com Google e dados compartilhados (Firebase).
   Só entra em ação se firebase-config.js estiver preenchido.

   Estrutura no Firestore (cada registro é um documento próprio):
     casas/principal                      → salário, meta, tom, IA, memória, meses (valores e pagos)
     casas/principal/lancamentos/{id}     → gastos
     casas/principal/receitas/{id}        → entradas
     casas/principal/dividas/{id}         → dívidas e parcelas
     casas/principal/fixos/{id}           → contas fixas
     casas/principal/chat/{id}            → conversa
     casas/principal/backups/{dia}-{n}    → backup automático diário (últimos 14 dias)

   Regras para não perder dados:
   • só o registro que mudou é gravado, nunca a lista inteira;
   • ao abrir, o que está no aparelho e o que está na nuvem são MESCLADOS
     (vale o mais recente de cada registro; o que só existe aqui é enviado);
   • excluir = marcar como excluído (vai para a lixeira e dá para restaurar);
   • falha ao salvar aparece num aviso vermelho com "tentar de novo";
   • a cada abertura confere se a quantidade de registros não diminuiu e faz backup.
   ============================================================ */
import { initializeApp } from './vendor/firebase/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithCredential, connectAuthEmulator, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
} from './vendor/firebase/firebase-auth.js';
import {
  initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, onSnapshot, setDoc, deleteDoc, getDoc, getDocs, query, orderBy, limitToLast, deleteField,
} from './vendor/firebase/firebase-firestore.js';

const CONFIG = window.FIREBASE_CONFIG;
const COLECOES = ['lancamentos', 'receitas', 'dividas', 'fixos'];
const CAMPOS_CASA = ['salario', 'meta', 'tom', 'memoria', 'ia', 'meses'];
const LIMITE_CHAT = 300;
const DIAS_DE_BACKUP = 14;
const PARTE_BACKUP = 700000; // caracteres por documento de backup (limite do Firestore é 1 MB)

/* ---------------- utilidades ---------------- */
const limpo = (o) => JSON.parse(JSON.stringify(o ?? null)); // tira undefined
// JSON com as chaves em ordem: o mesmo registro sempre vira o mesmo texto
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
// o que conta para saber se o registro mudou (sem os carimbos de quem/quando)
const conteudo = (item) => { const { atualizado, por, ...resto } = item; return canon(resto); };
const carimbo = (i) => (i.excluido ? i.excluidoEm || 0 : i.atualizado || 0);
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
const gravarLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const hoje = () => hojeISO();

function ordenar(k) {
  if (k === 'fixos') E.fixos.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || (a.criado || 0) - (b.criado || 0));
  else E[k].sort((a, b) => (a.criado || 0) - (b.criado || 0) || String(a.data || '').localeCompare(String(b.data || '')));
}

/* ---------------- lixeira (local, espelha os excluídos da nuvem) ---------------- */
const lixo = Object.fromEntries(COLECOES.map((k) => [k, new Map(Object.entries(ler('grana-lixeira', {})[k] || {}))]));
const salvarLixeira = () => gravarLocal('grana-lixeira', Object.fromEntries(COLECOES.map((k) => [k, Object.fromEntries(lixo[k])])));

/* ---------------- casa: campos "planos" (meses vira uma folha por valor) ---------------- */
function planificar(fonte) {
  const p = new Map();
  for (const k of CAMPOS_CASA) {
    if (k !== 'meses') { p.set(k, canon(fonte[k] ?? null)); continue; }
    for (const [mes, m] of Object.entries(fonte.meses || {})) {
      for (const tipo of ['valores', 'pagos']) {
        for (const [id, v] of Object.entries((m && m[tipo]) || {})) p.set(`meses|${mes}|${tipo}|${id}`, canon(v));
      }
    }
  }
  return p;
}
function aplicarPlano(plano) {
  const meses = {};
  for (const [caminho, json] of plano) {
    const v = JSON.parse(json);
    if (!caminho.startsWith('meses|')) { E[caminho] = v; continue; }
    const [, mes, tipo, id] = caminho.split('|');
    meses[mes] ??= { valores: {}, pagos: {} };
    meses[mes][tipo][id] = v;
  }
  E.meses = meses;
}
function parcial(caminhos, plano) {
  // objeto aninhado só com o que mudou (setDoc com merge mescla em profundidade)
  const o = {};
  for (const c of caminhos) {
    const v = plano.has(c) ? JSON.parse(plano.get(c)) : deleteField();
    if (!c.startsWith('meses|')) { o[c] = plano.has(c) ? v : null; continue; }
    const [, mes, tipo, id] = c.split('|');
    o.meses ??= {}; o.meses[mes] ??= {}; o.meses[mes][tipo] ??= {};
    o.meses[mes][tipo][id] = v;
  }
  return o;
}

if (CONFIG && CONFIG.apiKey) iniciar();

function tela(estado, msg = '') {
  const t = document.getElementById('login');
  t.hidden = estado === 'dentro';
  t.dataset.estado = estado;
  document.getElementById('login-msg').textContent = msg;
}

function iniciar() {
  tela('carregando', 'Abrindo…');
  const app = initializeApp(CONFIG);
  const auth = getAuth(app);
  auth.languageCode = 'pt';
  // persistência offline: o que for salvo sem internet fica na fila e sobe quando a conexão voltar
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (CONFIG.emulador) { // só para testes locais
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    window.__entrarTeste = (email, nome) => signInWithCredential(auth, GoogleAuthProvider.credential(
      JSON.stringify({ sub: email, email, email_verified: true, name: nome })));
  }
  const casa = doc(db, 'casas', 'principal');
  const col = Object.fromEntries([...COLECOES, 'chat', 'backups'].map((k) => [k, collection(casa, k)]));

  // o que a nuvem já tem: por coleção, id → conteúdo; na casa, caminho → valor
  let sinc = null;
  let desligar = [];
  let quem = '';

  /* ---------- gravação com controle de falhas ---------- */
  const emVoo = new Map();  // chave → promessa ainda não confirmada pelo servidor
  const falhas = new Map(); // chave → { ref, dados, merge, erro }
  // campos da casa alterados aqui e ainda não confirmados (sobrevivem a fechar o app)
  const pendCasa = new Set(ler('grana-pendente-casa', []));
  const salvarPendCasa = () => gravarLocal('grana-pendente-casa', [...pendCasa]);

  function gravar(chave, ref, dados, merge = false, aoConfirmar) {
    falhas.delete(chave);
    const p = (merge ? setDoc(ref, dados, { merge: true }) : setDoc(ref, dados));
    emVoo.set(chave, p);
    status();
    p.then(() => {
      if (emVoo.get(chave) === p) emVoo.delete(chave);
      if (aoConfirmar) aoConfirmar();
      status();
    }).catch((e) => {
      if (emVoo.get(chave) === p) emVoo.delete(chave);
      console.error('Falha ao salvar', chave, e);
      falhas.set(chave, { ref, dados, merge, aoConfirmar, erro: e });
      status();
    });
  }
  function tentarDeNovo() {
    const lista = [...falhas.entries()];
    falhas.clear();
    for (const [chave, f] of lista) gravar(chave, f.ref, f.dados, f.merge, f.aoConfirmar);
    status();
  }

  /* ---------- aviso e status ---------- */
  function status() {
    const barra = document.getElementById('aviso-nuvem');
    const chip = document.getElementById('sinc');
    if (!barra || !chip) return;
    if (falhas.size) {
      const e = [...falhas.values()][0].erro || {};
      const motivo = e.code === 'permission-denied' ? 'a nuvem recusou por falta de permissão'
        : e.code === 'resource-exhausted' ? 'a cota grátis do Firebase acabou por hoje'
          : e.code === 'invalid-argument' ? 'um registro ficou grande ou inválido'
            : (e.code || e.message || 'erro desconhecido');
      barra.hidden = false;
      barra.querySelector('p').textContent = `⚠️ Não consegui salvar ${falhas.size} alteraç${falhas.size > 1 ? 'ões' : 'ão'} na nuvem (${motivo}). Está tudo guardado neste aparelho, nada foi perdido.`;
    } else if (!barra.dataset.fixo) {
      barra.hidden = true;
    }
    const offline = navigator.onLine === false;
    chip.hidden = !sinc;
    chip.className = falhas.size ? 'erro' : emVoo.size ? (offline ? 'offline' : 'enviando') : 'ok';
    chip.textContent = falhas.size ? '⚠️ erro ao salvar'
      : emVoo.size ? (offline ? `📴 sem internet · ${emVoo.size} na fila` : '⏳ salvando…')
        : offline ? '📴 sem internet' : '☁️ salvo';
  }
  function alertar(msg) {
    const barra = document.getElementById('aviso-nuvem');
    barra.hidden = false;
    barra.dataset.fixo = '1';
    barra.querySelector('p').textContent = msg;
  }
  addEventListener('online', () => { status(); if (falhas.size) tentarDeNovo(); });
  addEventListener('offline', status);

  /* ---------- envio: só o que mudou ---------- */
  function enviar() {
    if (!sinc) return;
    // casa
    const plano = planificar(E);
    const mudou = [];
    for (const [c, v] of plano) if (sinc.casa.get(c) !== v) mudou.push(c);
    for (const c of sinc.casa.keys()) if (!plano.has(c)) mudou.push(c);
    if (mudou.length) {
      const tamanho = canon(Object.fromEntries(plano)).length;
      if (tamanho > 800000) alertar('⚠️ As configurações da casa estão ficando grandes demais para a nuvem. Me avise para eu arrumar.');
      for (const c of mudou) { if (plano.has(c)) sinc.casa.set(c, plano.get(c)); else sinc.casa.delete(c); pendCasa.add(c); }
      salvarPendCasa();
      const versao = new Map(mudou.map((c) => [c, plano.get(c)]));
      gravar('casa:' + mudou.join(','), casa, parcial(mudou, plano), true, () => {
        for (const [c, v] of versao) if (planificar(E).get(c) === v) pendCasa.delete(c);
        salvarPendCasa();
      });
    }
    // registros: um documento por item
    for (const k of COLECOES) {
      const ids = new Set();
      for (const item of E[k]) {
        if (!item.id) item.id = uid();
        ids.add(item.id);
        const c = conteudo(item);
        if (sinc[k].get(item.id)?.c === c) continue;
        item.atualizado = Date.now();
        if (quem) item.por = quem;
        const dados = limpo(item);
        sinc[k].set(item.id, { c, obj: dados });
        lixo[k].delete(item.id);
        gravar(`${k}:${item.id}`, doc(col[k], item.id), dados);
      }
      // sumiu da lista: vai para a lixeira (marcado como excluído, nunca apagado)
      for (const [id, s] of [...sinc[k]]) {
        if (ids.has(id)) continue;
        sinc[k].delete(id);
        const excluido = { ...s.obj, excluido: true, excluidoEm: Date.now(), ...(quem ? { excluidoPor: quem } : {}) };
        lixo[k].set(id, excluido);
        gravar(`${k}:${id}`, doc(col[k], id), excluido);
      }
    }
    salvarLixeira();
    // conversa: cada mensagem é um documento
    for (const m of E.chat) {
      if (!m.id) m.id = uid();
      if (!sinc.chat.has(m.id)) { sinc.chat.add(m.id); gravar(`chat:${m.id}`, doc(col.chat, m.id), limpo(m)); }
    }
    // só apaga mensagens quando alguém limpa a conversa (não quando ela só ficou comprida)
    if (E.chat.length === 0 && sinc.chat.size) {
      for (const id of sinc.chat) deleteDoc(doc(col.chat, id)).catch((e) => console.error(e));
      sinc.chat.clear();
    }
    contar();
  }

  /* ---------- mescla ao abrir: nunca substitui ---------- */
  function mesclarColecao(k, remotos, legado, aparelhoNovo) {
    const melhor = new Map();
    // aparelho que nunca sincronizou: as contas fixas de exemplo daqui não duplicam as da casa
    if (k === 'fixos' && aparelhoNovo && (remotos.length || legado.length)) {
      const nomes = new Set([...remotos, ...legado, ...FIXOS_INICIAIS].map((f) => Interpretador.norm(f.nome || '')));
      E.fixos = E.fixos.filter((f) => f.atualizado || !nomes.has(Interpretador.norm(f.nome || '')));
    }
    const considerar = (item, origem, empateVence) => {
      if (!item || !item.id) return;
      const atual = melhor.get(item.id);
      if (!atual || carimbo(item) > carimbo(atual.item) || (empateVence && carimbo(item) === carimbo(atual.item))) melhor.set(item.id, { item, origem });
    };
    legado.forEach((i) => considerar(i, 'legado', false));
    remotos.forEach((i) => considerar(i, 'nuvem', true));
    lixo[k].forEach((i) => considerar(i, 'lixeira', false));
    E[k].forEach((i) => considerar(i, 'local', false)); // o daqui só ganha se for mais novo
    sinc[k] = new Map(remotos.filter((i) => !i.excluido).map((i) => [i.id, { c: conteudo(i), obj: i }]));
    const ativos = [];
    let soAqui = 0;
    for (const [id, { item, origem }] of melhor) {
      if (item.excluido) { lixo[k].set(id, item); continue; }
      lixo[k].delete(id);
      ativos.push(item);
      if (origem !== 'nuvem') soAqui++;
    }
    E[k] = ativos;
    if (k === 'fixos') E.fixos.forEach((f, i) => { if (f.ordem == null) f.ordem = i; });
    ordenar(k);
    return soAqui;
  }

  /* ---------- conferência de quantidade ---------- */
  function contar() {
    const atual = Object.fromEntries(COLECOES.map((k) => [k, E[k].length + lixo[k].size]));
    const antes = ler('grana-contagem', {});
    const menos = COLECOES.filter((k) => (antes[k] || 0) > atual[k]);
    gravarLocal('grana-contagem', Object.fromEntries(COLECOES.map((k) => [k, Math.max(antes[k] || 0, atual[k])])));
    return { menos, antes, atual };
  }

  /* ---------- backup automático diário ---------- */
  function fotografia() {
    const dados = { versao: 2, quando: Date.now(), por: quem };
    for (const k of ['salario', 'meta', 'tom', 'memoria', 'meses']) dados[k] = E[k];
    for (const k of COLECOES) { dados[k] = E[k]; dados['lixeira_' + k] = [...lixo[k].values()]; }
    return limpo(dados);
  }
  function backupLocal() {
    const chave = 'grana-backup-' + hoje();
    if (localStorage.getItem(chave)) return;
    const texto = JSON.stringify(fotografia());
    const antigos = Object.keys(localStorage).filter((k) => k.startsWith('grana-backup-')).sort();
    while (antigos.length >= 3) localStorage.removeItem(antigos.shift());
    if (!gravarLocal(chave, JSON.parse(texto))) { // aparelho sem espaço: fica só o de hoje
      antigos.forEach((k) => localStorage.removeItem(k));
      gravarLocal(chave, JSON.parse(texto));
    }
  }
  async function backupNuvem() {
    const dia = hoje();
    if (localStorage.getItem('grana-backup-nuvem') === dia) return;
    const lista = await getDocs(col.backups);
    const dias = [...new Set(lista.docs.map((d) => d.id.slice(0, 10)))].sort();
    if (!dias.includes(dia)) {
      const texto = JSON.stringify(fotografia());
      const partes = Math.ceil(texto.length / PARTE_BACKUP);
      for (let i = 0; i < partes; i++) {
        gravar(`backup:${dia}-${i}`, doc(col.backups, `${dia}-${i}`), {
          dia, parte: i, partes, quando: Date.now(), por: quem, texto: texto.slice(i * PARTE_BACKUP, (i + 1) * PARTE_BACKUP),
          registros: Object.fromEntries(COLECOES.map((k) => [k, E[k].length])),
        });
      }
      dias.push(dia);
    }
    // guarda só os últimos dias
    const velhos = new Set(dias.slice(0, Math.max(0, dias.length - DIAS_DE_BACKUP)));
    lista.docs.filter((d) => velhos.has(d.id.slice(0, 10))).forEach((d) => deleteDoc(d.ref).catch(() => {}));
    localStorage.setItem('grana-backup-nuvem', dia);
  }
  async function listarBackups() {
    const locais = Object.keys(localStorage).filter((k) => k.startsWith('grana-backup-') && /\d{4}-\d{2}-\d{2}$/.test(k))
      .map((k) => ({ id: 'local:' + k.slice(13), dia: k.slice(13), onde: 'neste aparelho' }));
    let nuvem = [];
    try {
      const lista = await getDocs(col.backups);
      const porDia = new Map();
      lista.docs.forEach((d) => { const x = d.data(); if (x.parte === 0) porDia.set(x.dia, x); });
      nuvem = [...porDia.values()].map((x) => ({ id: 'nuvem:' + x.dia, dia: x.dia, onde: 'na nuvem', registros: x.registros, por: x.por }));
    } catch (e) { console.warn(e); }
    return [...nuvem, ...locais].sort((a, b) => b.dia.localeCompare(a.dia));
  }
  async function lerBackup(id) {
    const [onde, dia] = id.split(':');
    if (onde === 'local') return ler('grana-backup-' + dia, null);
    const lista = await getDocs(col.backups);
    const partes = lista.docs.map((d) => d.data()).filter((x) => x.dia === dia).sort((a, b) => a.parte - b.parte);
    return JSON.parse(partes.map((x) => x.texto).join(''));
  }
  // restaurar = juntar: volta o que sumiu, não apaga nada do que existe hoje
  function juntarBackup(b) {
    let voltaram = 0;
    for (const k of COLECOES) {
      const conhecidos = new Set([...E[k].map((i) => i.id), ...lixo[k].keys()]);
      for (const item of b[k] || []) {
        if (!item.id || conhecidos.has(item.id)) continue;
        E[k].push(item); voltaram++;
      }
      ordenar(k);
    }
    for (const k of ['salario', 'meta']) if (E[k] == null && b[k] != null) E[k] = b[k];
    return voltaram;
  }

  /* ---------- entrar ---------- */
  async function entrarNaCasa(user) {
    const nome = (user.displayName || user.email).split(' ')[0];
    quem = nome;
    window.usuario = { nome, email: user.email };
    document.getElementById('conta').textContent = `${user.displayName || nome} (${user.email})`;
    tela('carregando', `Oi, ${nome}! Buscando os gastos da casa…`);

    let snapCasa;
    try {
      snapCasa = await getDoc(casa);
    } catch (e) {
      if (e.code === 'permission-denied') {
        tela('negado', `O e-mail ${user.email} não tem acesso a esta casa. Entre com um dos e-mails autorizados.`);
        return;
      }
      console.warn(e); // offline: segue com o que está no aparelho e no cache
    }

    backupLocal(); // antes de mexer em qualquer coisa
    const nuvem = snapCasa && snapCasa.exists() ? snapCasa.data() : {};
    const remotos = {};
    let chatNuvem = null;
    try {
      const snaps = await Promise.all([...COLECOES, 'chat'].map((k) => getDocs(col[k])));
      COLECOES.forEach((k, i) => { remotos[k] = snaps[i].docs.map((d) => d.data()); });
      chatNuvem = snaps.at(-1);
    } catch (e) {
      console.warn(e);
      COLECOES.forEach((k) => { remotos[k] ??= []; });
    }

    sinc = { casa: new Map(), chat: new Set() };
    // casa: vale a nuvem, menos o que foi mudado aqui e ainda não subiu
    const planoNuvem = planificar({ ...Object.fromEntries(CAMPOS_CASA.map((k) => [k, null])), ...nuvem });
    const planoLocal = planificar(E);
    const primeiraVez = !snapCasa || !snapCasa.exists() || nuvem.salario === undefined;
    sinc.casa = new Map(snapCasa && snapCasa.exists() ? planoNuvem : []);
    const plano = new Map(planoNuvem);
    for (const [c, v] of planoLocal) {
      if (pendCasa.has(c) || (primeiraVez && v !== 'null') || (!plano.has(c) && c.startsWith('meses|'))) plano.set(c, v);
    }
    for (const c of pendCasa) if (!planoLocal.has(c)) plano.delete(c);
    aplicarPlano(plano);

    // registros: mescla item a item (inclui as listas antigas que ficavam dentro da casa)
    let soAqui = 0;
    const aparelhoNovo = localStorage.getItem('grana-nuvem') !== user.uid;
    for (const k of COLECOES) soAqui += mesclarColecao(k, remotos[k], Array.isArray(nuvem[k]) ? nuvem[k] : [], aparelhoNovo);

    // conversa (mensagens novas daqui sobem; as da nuvem chegam)
    if (chatNuvem) {
      const ids = new Set(chatNuvem.docs.map((d) => d.id));
      chatNuvem.docs.forEach((d) => sinc.chat.add(d.id));
      const jaSincronizado = localStorage.getItem('grana-nuvem') === user.uid;
      const localChat = jaSincronizado ? [] : E.chat;
      E.chat = [...chatNuvem.docs.map((d) => d.data()), ...localChat.filter((m) => !ids.has(m.id))]
        .sort((a, b) => (a.quando || 0) - (b.quando || 0)).slice(-LIMITE_CHAT);
    }

    migrar();
    localStorage.setItem('grana-nuvem', user.uid);
    window.aoSalvar = enviar;
    // chave da IA vinda de um link (#chave=...): vale para a casa toda
    if (window.chaveDoLink) { E.ia = { ...(E.ia || {}), chave: window.chaveDoLink, modeloAuto: '' }; window.chaveDoLink = null; }
    const { menos, antes, atual } = contar();
    salvar(); // envia o que só existia aqui
    if (nuvem.versaoDados !== 2 && snapCasa) gravar('casa:versao', casa, { versaoDados: 2 }, true);
    if (soAqui) console.info(`${soAqui} registro(s) deste aparelho enviados para a nuvem`);
    if (menos.length) {
      const nomes = { lancamentos: 'gastos', receitas: 'receitas', dividas: 'dívidas', fixos: 'contas fixas' };
      alertar(`⚠️ Encontrei menos registros do que da última vez (${menos.map((k) => `${nomes[k]}: ${atual[k]} de ${antes[k]}`).join(', ')}). Nada foi apagado deste aparelho. Se faltar algo, use Ajustes → Backups automáticos → Restaurar.`);
    }
    if (window.lembreteDoDia) window.lembreteDoDia();
    preencherAjustes();
    render();
    tela('dentro');
    status();
    backupNuvem().catch((e) => console.warn('backup', e));

    // tempo real: o que um lança, o outro vê na hora (registro por registro)
    desligar.push(onSnapshot(casa, (s) => {
      if (!s.exists()) return;
      const d = s.data();
      const planoR = planificar({ ...Object.fromEntries(CAMPOS_CASA.map((k) => [k, null])), ...d });
      sinc.casa = new Map(planoR);
      // o que foi mudado aqui e ainda não confirmado continua valendo
      const atualLocal = planificar(E);
      for (const c of pendCasa) { if (atualLocal.has(c)) planoR.set(c, atualLocal.get(c)); else planoR.delete(c); }
      aplicarPlano(planoR);
      migrar();
      guardarLocal(); preencherAjustes(); render();
    }, erroLeitura));
    for (const k of COLECOES) {
      desligar.push(onSnapshot(col[k], (s) => {
        let mexeu = false;
        for (const ch of s.docChanges()) {
          const id = ch.doc.id;
          const d = ch.doc.data();
          const i = E[k].findIndex((x) => x.id === id);
          if (ch.type === 'removed') {
            // apagado de verdade (por uma versão antiga do app): guarda na lixeira
            if (i >= 0) { const [x] = E[k].splice(i, 1); lixo[k].set(id, { ...x, excluido: true, excluidoEm: Date.now() }); mexeu = true; }
            sinc[k].delete(id);
            continue;
          }
          if (d.excluido) {
            sinc[k].delete(id);
            lixo[k].set(id, d);
            if (i >= 0) { E[k].splice(i, 1); mexeu = true; }
            continue;
          }
          sinc[k].set(id, { c: conteudo(d), obj: d });
          lixo[k].delete(id);
          if (i >= 0) {
            if (carimbo(d) >= carimbo(E[k][i]) && conteudo(E[k][i]) !== conteudo(d)) { E[k][i] = d; mexeu = true; }
          } else { E[k].push(d); mexeu = true; }
        }
        if (mexeu) { ordenar(k); salvarLixeira(); guardarLocal(); render(); }
      }, erroLeitura));
    }
    desligar.push(onSnapshot(query(col.chat, orderBy('quando'), limitToLast(LIMITE_CHAT)), (s) => {
      s.docs.forEach((d) => sinc.chat.add(d.id));
      E.chat = s.docs.map((d) => d.data());
      guardarLocal(); renderChat();
    }, erroLeitura));
  }

  const guardarLocal = () => localStorage.setItem(CHAVE, JSON.stringify(E));
  function erroLeitura(e) {
    console.error(e);
    if (e.code === 'permission-denied') tela('negado', 'Este e-mail perdeu o acesso à casa.');
  }

  function sairDaCasa() {
    desligar.forEach((f) => f()); desligar = [];
    window.aoSalvar = null; window.usuario = null; sinc = null; quem = '';
    status();
  }

  /* ---------- o que o resto do app usa ---------- */
  const NOMES = { lancamentos: 'Gasto', receitas: 'Receita', dividas: 'Dívida', fixos: 'Conta fixa' };
  window.Nuvem = {
    tentarDeNovo,
    lixeira() {
      return COLECOES.flatMap((k) => [...lixo[k].values()].map((i) => ({ k, tipo: NOMES[k], item: i })))
        .sort((a, b) => (b.item.excluidoEm || 0) - (a.item.excluidoEm || 0));
    },
    restaurar(k, id) {
      const i = lixo[k].get(id);
      if (!i) return null;
      const { excluido, excluidoEm, excluidoPor, ...item } = i;
      lixo[k].delete(id);
      E[k].push(item); ordenar(k);
      salvarLixeira(); salvar();
      return item;
    },
    listarBackups,
    async restaurarBackup(id) {
      const b = await lerBackup(id);
      if (!b) throw new Error('backup vazio');
      const n = juntarBackup(b);
      salvar();
      return n;
    },
    juntarBackup: (b) => { const n = juntarBackup(b); salvar(); return n; },
  };

  document.getElementById('b-tentar').onclick = () => { tentarDeNovo(); toast('Tentando salvar de novo…'); };
  document.getElementById('b-fechar-aviso').onclick = () => {
    const barra = document.getElementById('aviso-nuvem');
    delete barra.dataset.fixo;
    if (!falhas.size) barra.hidden = true;
  };

  document.getElementById('b-google').onclick = async () => {
    const provedor = new GoogleAuthProvider();
    provedor.setCustomParameters({ prompt: 'select_account' });
    tela('carregando', 'Abrindo o Google…');
    // No celular (e no app instalado na tela inicial) o redirecionamento é o mais confiável;
    // no computador, a janelinha (popup) é mais cômoda.
    const celular = /iphone|ipad|ipod|android/i.test(navigator.userAgent) || navigator.standalone
      || matchMedia('(display-mode: standalone)').matches;
    if (celular) return signInWithRedirect(auth, provedor);
    try {
      await signInWithPopup(auth, provedor);
    } catch (e) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) {
        return signInWithRedirect(auth, provedor);
      }
      tela('fora', e.code === 'auth/popup-closed-by-user' ? '' : `Não deu para entrar (${e.code || e.message}).`);
    }
  };
  const sair = async () => { sairDaCasa(); await signOut(auth); };
  document.getElementById('b-sair').onclick = sair;
  document.getElementById('b-trocar').onclick = sair;

  getRedirectResult(auth).catch((e) => tela('fora', `Não deu para entrar (${e.code || e.message}).`));
  onAuthStateChanged(auth, (user) => {
    if (user) entrarNaCasa(user);
    else { sairDaCasa(); tela('fora'); }
  });
  document.getElementById('card-conta').hidden = false;
  document.getElementById('card-lixeira').hidden = false;
  document.getElementById('card-backups').hidden = false;
}
