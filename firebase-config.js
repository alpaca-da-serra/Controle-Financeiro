// Configuração do Firebase (login com Google + dados compartilhados).
// Estes valores NÃO são senha: o Firebase foi feito para eles ficarem no site.
// Quem protege os dados são as regras do banco (firestore.rules), que só
// deixam entrar os e-mails autorizados.
// Enquanto estiver null, o app funciona sozinho no aparelho, sem login.
window.FIREBASE_CONFIG = null;
