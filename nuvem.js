/* ============================================================
   Nuvem: login com Google e dados compartilhados (Firebase).
   Só entra em ação se firebase-config.js estiver preenchido.
   Estrutura no Firestore:
     casas/principal                 → salário, meta, fixos, meses, IA, memória
     casas/principal/lancamentos/{id}
     casas/principal/chat/{id}
   ============================================================ */
import { initializeApp } from './vendor/firebase/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithCredential, connectAuthEmulator, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
} from './vendor/firebase/firebase-auth.js';
import {
  initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, onSnapshot, setDoc, deleteDoc, getDoc, getDocs, query, orderBy, limitToLast,
} from './vendor/firebase/firebase-firestore.js';

const CONFIG = window.FIREBASE_CONFIG;
const CAMPOS_CASA = ['salario', 'meta', 'tom', 'fixos', 'meses', 'memoria', 'ia', 'dividas', 'receitas'];
const LIMITE_CHAT = 300;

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
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (CONFIG.emulador) { // só para testes locais
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    window.__entrarTeste = (email, nome) => signInWithCredential(auth, GoogleAuthProvider.credential(
      JSON.stringify({ sub: email, email, email_verified: true, name: nome })));
  }
  const casa = doc(db, 'casas', 'principal');
  const colLanc = collection(casa, 'lancamentos');
  const colChat = collection(casa, 'chat');

  // o que a nuvem já tem (para mandar só o que mudou)
  let sinc = null;
  let desligar = [];

  const limpo = (o) => JSON.parse(JSON.stringify(o)); // tira undefined
  const pegarCasa = () => limpo(Object.fromEntries(CAMPOS_CASA.map((k) => [k, E[k] ?? null])));

  function enviar() {
    if (!sinc) return;
    const cfg = pegarCasa();
    const cfgJson = JSON.stringify(cfg);
    if (cfgJson !== sinc.casa) { sinc.casa = cfgJson; setDoc(casa, cfg).catch(erroEscrita); }

    const idsLanc = new Set();
    for (const l of E.lancamentos) {
      idsLanc.add(l.id);
      const j = JSON.stringify(limpo(l));
      if (sinc.lanc.get(l.id) !== j) { sinc.lanc.set(l.id, j); setDoc(doc(colLanc, l.id), limpo(l)).catch(erroEscrita); }
    }
    for (const id of [...sinc.lanc.keys()]) {
      if (!idsLanc.has(id)) { sinc.lanc.delete(id); deleteDoc(doc(colLanc, id)).catch(erroEscrita); }
    }

    const idsChat = new Set();
    for (const m of E.chat) {
      if (!m.id) m.id = uid();
      idsChat.add(m.id);
      if (!sinc.chat.has(m.id)) { sinc.chat.add(m.id); setDoc(doc(colChat, m.id), limpo(m)).catch(erroEscrita); }
    }
    // só apaga mensagens quando alguém limpa a conversa (não quando ela só ficou comprida)
    if (E.chat.length === 0) {
      for (const id of sinc.chat) deleteDoc(doc(colChat, id)).catch(erroEscrita);
      sinc.chat.clear();
    }
  }

  function erroEscrita(e) {
    console.error(e);
    if (e.code === 'permission-denied') toast('A nuvem recusou a gravação: este e-mail não tem permissão.');
  }

  async function entrarNaCasa(user) {
    const nome = (user.displayName || user.email).split(' ')[0];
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
      // offline: segue com o que estiver salvo no aparelho
      console.warn(e);
    }

    // primeira vez neste aparelho com login: junta o que só existia aqui
    const jaSincronizado = localStorage.getItem('grana-nuvem') === user.uid;
    sinc = { casa: null, lanc: new Map(), chat: new Set() };
    if (snapCasa && snapCasa.exists()) {
      const nuvem = snapCasa.data();
      const [lancNuvem, chatNuvem] = await Promise.all([getDocs(colLanc), getDocs(colChat)]).catch(() => [null, null]);
      const localLanc = jaSincronizado ? [] : E.lancamentos;
      const localChat = jaSincronizado ? [] : E.chat;
      const localCasa = pegarCasa();
      for (const k of CAMPOS_CASA) if (nuvem[k] !== undefined) E[k] = nuvem[k];
      if (!jaSincronizado && nuvem.salario == null && localCasa.salario != null) {
        Object.assign(E, localCasa); // a nuvem estava vazia de configurações: aproveita as daqui
      }
      if (lancNuvem) {
        const ids = new Set(lancNuvem.docs.map((d) => d.id));
        lancNuvem.docs.forEach((d) => sinc.lanc.set(d.id, JSON.stringify(d.data())));
        E.lancamentos = [...lancNuvem.docs.map((d) => d.data()), ...localLanc.filter((l) => !ids.has(l.id))];
      }
      if (chatNuvem) {
        const ids = new Set(chatNuvem.docs.map((d) => d.id));
        chatNuvem.docs.forEach((d) => sinc.chat.add(d.id));
        E.chat = [...chatNuvem.docs.map((d) => d.data()), ...localChat.filter((m) => !ids.has(m.id))]
          .sort((a, b) => (a.quando || 0) - (b.quando || 0));
      }
      sinc.casa = JSON.stringify(limpo(nuvem));
    }
    migrar();
    localStorage.setItem('grana-nuvem', user.uid);
    window.aoSalvar = enviar;
    // chave da IA vinda de um link (#chave=...): vale para a casa toda
    if (window.chaveDoLink) { E.ia = { ...(E.ia || {}), chave: window.chaveDoLink, modeloAuto: '' }; window.chaveDoLink = null; }
    salvar(); // envia o que faltar
    if (window.lembreteDoDia) window.lembreteDoDia();
    preencherAjustes();
    render();
    tela('dentro');

    // tempo real: o que um lança, o outro vê na hora
    desligar.push(onSnapshot(casa, (s) => {
      if (!s.exists()) return;
      const d = s.data();
      for (const k of CAMPOS_CASA) if (d[k] !== undefined) E[k] = d[k];
      sinc.casa = JSON.stringify(limpo(d));
      migrar();
      guardarLocal(); preencherAjustes(); render();
    }, erroLeitura));
    desligar.push(onSnapshot(colLanc, (s) => {
      sinc.lanc = new Map(s.docs.map((d) => [d.id, JSON.stringify(d.data())]));
      E.lancamentos = s.docs.map((d) => d.data()).sort((a, b) => (a.criado || 0) - (b.criado || 0));
      guardarLocal(); render();
    }, erroLeitura));
    desligar.push(onSnapshot(query(colChat, orderBy('quando'), limitToLast(LIMITE_CHAT)), (s) => {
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
    window.aoSalvar = null; window.usuario = null; sinc = null;
  }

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
}
