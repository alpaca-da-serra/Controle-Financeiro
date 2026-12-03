// Configuração do Firebase (login com Google + dados compartilhados).
// Estes valores NÃO são senha: o Firebase foi feito para eles ficarem no site.
// Quem protege os dados são as regras do banco (firestore.rules), que só
// deixam entrar os e-mails autorizados.
// authDomain é o próprio site: a página de login do Firebase fica copiada em
// /__/auth/ (ver .github/workflows/arquivos-login.yml). Isso é necessário para
// o login funcionar no Safari do iPhone.
// Para voltar a funcionar sozinho no aparelho, sem login, troque por null.
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCaaSe3XsDp2nldstIPgPKf6mhWw5mMYwo',
  authDomain: location.hostname.endsWith('github.io') ? location.hostname : 'grana-da-casa.firebaseapp.com',
  projectId: 'grana-da-casa',
  storageBucket: 'grana-da-casa.firebasestorage.app',
  messagingSenderId: '36500506238',
  appId: '1:36500506238:web:950937e45e468ea358ba2f',
};
