'use strict';

/* ============================================================
   Conversa: você escreve do seu jeito e o conselheiro anota.
   Sem chave de IA: usa o interpretador local (funciona offline).
   Com chave grátis do Gemini: conversa livre, como no ChatGPT.
   ============================================================ */

const MAX_CHAT = 300;
let pensando = false;

const catPorId = (id) => CATEGORIAS.find((c) => c.id === id) || CATEGORIAS.find((c) => c.id === 'outros');
const mesDeHoje = () => chaveMes(new Date());

/* ---------------- tela ---------------- */
function boasVindas() {
  const nome = E.ia.chave ? 'Pode falar comigo do jeito que você fala com qualquer IA.' : 'Pode escrever do seu jeito, que eu entendo.';
  return `Oi! Eu sou o conselheiro da casa 🦙 ${nome}\n\nExemplos:\n• gastei 50 no mercado no cartão\n• uber 23,90 ontem\n• paguei a luz 180\n• ar condicionado, parcela 3 de 10 de 250\n• condomínio vence dia 10\n• meu salário é 6500\n• vai entrar 1500 do freela dia 15\n• quanto sobra? · quanto devo?\n\nDica: o microfone do teclado do celular também funciona, é só ditar.`;
}

function htmlMsg(txt) {
  return esc(txt).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
}

function renderChat() {
  const caixa = $('#chat');
  if (!caixa) return;
  const msgs = E.chat.length ? E.chat : [{ de: 'ia', txt: boasVindas() }];
  const eu = quemSou();
  caixa.innerHTML = msgs.map((m) => {
    const outro = m.de === 'eu' && m.autor && m.autor !== eu;
    return `<div class="msg ${outro ? 'outro' : m.de}">${outro ? `<small class="autor">${esc(m.autor)}</small>` : ''}${htmlMsg(m.txt)}</div>`;
  }).join('')
    + (pensando ? '<div class="msg ia digitando"><span></span><span></span><span></span></div>' : '');
  if ($('#aba-conversa').classList.contains('ativa')) requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
}

function addMsg(de, txt) {
  E.chat.push({ id: uid(), de, txt, quando: Date.now(), ...(de === 'eu' && quemSou() ? { autor: quemSou() } : {}) });
  if (E.chat.length > MAX_CHAT) E.chat = E.chat.slice(-MAX_CHAT);
  salvar();
}

/* ---------------- ações (usadas pelo local e pela IA) ---------------- */
function lancar({ valor, cat, desc, data, cartao }) {
  const l = { id: uid(), data, valor, cat, desc: desc || '', cartao: !!cartao, criado: Date.now(), autor: quemSou() };
  E.lancamentos.push(l);
  return l;
}

function ajustarFixo(fixo, valor, pago, chave = mesDeHoje()) {
  E.meses[chave] ??= { valores: {}, pagos: {} };
  if (valor != null) {
    E.meses[chave].valores[fixo.id] = valor;
    if (fixo.valor == null) fixo.valor = valor; // aproveita para preencher o modelo
  }
  if (pago) E.meses[chave].pagos[fixo.id] = true;
}

function statusMes() {
  const d = dadosMes(mesDeHoje());
  if (!d.renda) return `📊 Este mês: ${brl(d.total)} comprometidos. (Me conta seu salário para eu calcular a sobra.)`;
  const pct = Math.round((d.total / d.renda) * 100);
  return `📊 Este mês: ${brl(d.total)} de ${brl(d.renda)} que entram (${pct}%). Sobra ${brl(d.renda - d.total)}.`
    + (d.extrasPrevistas ? ` (Contando ${brl(d.extrasPrevistas)} que ainda vai entrar.)` : '');
}

function linhaLanc(l) {
  const c = catPorId(l.cat);
  const quando = l.data === hojeISO() ? '' : ` em ${l.data.split('-').reverse().slice(0, 2).join('/')}`;
  return `${c.emoji} ${l.desc || c.nome}: **${brl(l.valor)}**${l.cartao ? ' no cartão' : ''}${quando}`;
}

/* ---------------- dívidas e vencimentos (usado pelo local e pela IA) ---------------- */
function registrarDivida(i) {
  const existe = Dividas.achar(i.nome);
  if (!existe) {
    if (!i.nome) return { txt: 'Anoto, mas me diz o nome dessa dívida. Ex.: “ar condicionado, parcela 3 de 10 de 250”.' };
    if (!(i.valorParcela > 0) && !(i.valorTotal > 0)) return { txt: `Quanto é cada parcela de ${i.nome}? Ex.: “${i.nome}, parcela 3 de 10 de 250”.` };
    if (i.valorParcela > 0 && !(i.totalParcelas > 0)) return { txt: `Em quantas parcelas é ${i.nome}? Ex.: “${i.nome}, parcela 3 de 10 de ${String(i.valorParcela).replace('.', ',')}”.` };
  }
  const { dv, novo } = Dividas.salvar(i);
  let txt = `${novo ? 'Anotei na aba Dívidas' : 'Atualizei'}:\n${Dividas.descrever(dv)}`;
  if (novo && dv.tipo === 'parcelada' && !(i.parcelaAtual > 0) && dv.totalParcelas > 1) {
    txt += `\n\nConsiderei que a 1ª parcela é deste mês. Se já está mais adiante, me fala: “${dv.nome} parcela 4”.`;
  }
  if (novo) txt += '\n\n' + pick({
    carinho: ['Tudo bem ter parcelas, o importante é saber quando elas acabam. Agora a gente sabe. 💚'],
    sincero: ['Mais uma pra conta. Conhecer o inimigo é metade da batalha; a outra metade é não arrumar inimigo novo.', 'Anotada. Até ela acabar, nada de parcela nova, combinado?'],
    'sem-filtro': ['Parcela é salário que você gastou antes de receber. Anotado, mas tô de olho.'],
  }[E.tom || 'sincero']);
  return { txt, mexeu: true };
}

// "o ar condicionado é no cartão de painho", "muda o ar condicionado para o boleto"
const FORMA_PAGAMENTO = '((?:cart[aã]o|boleto|carn[eê]|pix|conta|nubank|inter|itau|itaú|bradesco|santander|caixa|cr[eé]dito|d[eé]bito|dinheiro)(?=\\s|$).*)';
const RE_PAGAMENTO = [
  new RegExp(`^(?:o |a )?(.+?)\\s+(?:é |e |está |esta |tá |ta |fica |vai |foi |eh )?(?:no|na|pelo|pela)\\s+${FORMA_PAGAMENTO}$`, 'i'),
  new RegExp(`^(?:muda|mude|troca|troque|coloca|coloque|passa|passe|bota|bote)\\s+(?:o |a )?(.+?)\\s+(?:para|pra|pro|no|na)\\s+(?:o |a )?${FORMA_PAGAMENTO}$`, 'i'),
];
function intencaoPagamento(texto) {
  const t = texto.trim().replace(/[.!]+$/, '');
  for (const re of RE_PAGAMENTO) {
    const m = t.match(re);
    if (m && !/\d/.test(m[1])) {
      const dv = Dividas.achar(m[1]);
      if (dv) return { dv, pagamento: m[2].trim() };
    }
  }
  return null;
}
function definirPagamento(nome, pagamento) {
  const dv = typeof nome === 'object' ? nome : Dividas.achar(nome);
  if (!dv) return { txt: `Não achei “${nome}” nas dívidas.` };
  const p = String(pagamento || '').trim().slice(0, 40);
  if (p) dv.pagamento = p.charAt(0).toUpperCase() + p.slice(1); else delete dv.pagamento;
  return { txt: p ? `💳 ${dv.nome} agora está como **${dv.pagamento}**.` : `💳 Tirei a forma de pagamento de ${dv.nome}.`, mexeu: true };
}

function pagarParcelaDe(nome) {
  const dv = Dividas.achar(nome);
  if (!dv) return { txt: `Não achei “${nome}” nas dívidas. Quer cadastrar? Ex.: “${nome}, parcela 3 de 10 de 250”.` };
  Dividas.marcarPaga(dv);
  return { txt: `✅ Parcela de ${dv.nome} deste mês marcada como paga.\n${Dividas.descrever(dv)}`, mexeu: true };
}

function quitarDivida(nome) {
  const dv = Dividas.achar(nome);
  if (!dv) return { txt: `Não achei “${nome}” nas dívidas.` };
  dv.quitada = true;
  return { txt: `🎉 ${dv.nome} quitada! Agora o valor que ia pra ela pode ir para a reserva, não para outra parcela.`, mexeu: true };
}

function definirVencimento(nome, dia) {
  if (!(dia >= 1 && dia <= 31)) return { txt: 'Esse dia não existe no calendário. Me fala de 1 a 31.' };
  const f = Interpretador.acharFixo(Interpretador.norm(nome), E.fixos)
    || E.fixos.find((x) => Interpretador.norm(x.nome).startsWith(Interpretador.norm(nome)));
  if (f) { f.dia = dia; return { txt: `📌 ${f.nome} vence todo dia ${dia}. Vou te avisar quando estiver chegando.` }; }
  const dv = Dividas.achar(nome);
  if (dv) { dv.dia = dia; return { txt: `💳 ${dv.nome} vence todo dia ${dia}. Vou te avisar quando estiver chegando.` }; }
  return { txt: `Não achei “${nome}” nas contas fixas nem nas dívidas.` };
}

function textoVencimentos() {
  const v = proximosVencimentos(31);
  if (!v.length) return 'Nada vencendo que eu saiba. (Para eu avisar, me fala: “condomínio vence dia 10”.)';
  return 'Próximos vencimentos:\n' + v.map((x) => `• ${x.atrasada ? '⚠️ ATRASADA ' : ''}${x.nome}: dia ${x.dia}${x.valor != null ? `, ${brl(x.valor)}` : ''}`).join('\n');
}

/* ---------------- receitas ---------------- */
function registrarReceita(i) {
  const r = { id: uid(), data: i.data || hojeISO(), valor: i.valor, desc: (i.desc || 'Entrada').slice(0, 40), prevista: !!i.prevista, criado: Date.now(), autor: quemSou() };
  if (i.salario || ehSalario(r.desc)) r.salario = true;
  E.receitas.push(r);
  const quando = r.data === hojeISO() ? '' : ` para ${r.data.split('-').reverse().slice(0, 2).join('/')}`;
  const comentario = pick(r.prevista
    ? ['Anotado como previsto. Só gasto quando cair, combinado? Dinheiro prometido não paga boleto.', 'Previsto anotado. Me avisa quando cair (“caiu o ' + r.desc.toLowerCase() + '”).']
    : ['Dinheiro entrando, que alegria! Antes de comemorar, separa um pedaço pra reserva.', 'Entrou! Agora é não deixar sair tudo de novo. 😅']);
  return `💰 ${r.prevista ? 'Vai entrar' : 'Entrou'}: ${r.desc} **+${brl(r.valor)}**${quando}\n\n${comentario}`;
}

function confirmarReceita(desc) {
  const alvo = Interpretador.norm(desc || '');
  const previstas = E.receitas.filter((r) => r.prevista);
  const r = previstas.find((x) => Interpretador.norm(x.desc).includes(alvo) || (alvo && alvo.includes(Interpretador.norm(x.desc))));
  // "caiu o salário": sem prevista anotada, registra o que falta do salário cadastrado
  if (!r && ehSalario(desc) && E.salario) {
    const d = dadosMes(mesDeHoje());
    const falta = E.salario - d.salarioAnotado;
    if (falta <= 0) return { txt: `O salário deste mês (${brl(E.salario)}) já está todo anotado. Se entrou mais, me fala o valor.` };
    registrarReceita({ valor: falta, desc: 'Salário', salario: true });
    return { txt: `💼 Salário entrou: **+${brl(falta)}**. Agora paga as contas primeiro e guarda a meta antes de olhar a vitrine.`, mexeu: true };
  }
  if (!r) return { txt: alvo ? `Não achei “${desc}” nas entradas previstas. Se entrou dinheiro novo, me fala o valor: “recebi 300 de ${desc}”.` : 'O que caiu? Me fala o valor também, tipo “recebi 300 do freela”.' };
  r.prevista = false;
  r.data = r.data > hojeISO() ? hojeISO() : r.data;
  return { txt: `✅ ${r.desc} entrou: **+${brl(r.valor)}**. Agora é dinheiro de verdade.`, mexeu: true };
}

/* ---------------- apagar, zerar e editar ---------------- */
// ações em massa esperam um "sim" na próxima mensagem
let pendente = null; // { pergunta, executar: () => texto }

const dataCurta = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
const linhaReceita = (r) => `💰 ${r.desc}: +${brl(r.valor)} (${dataCurta(r.data)}${r.prevista ? ', previsto' : ''})`;

// procura gastos e receitas pelo que a pessoa citou (palavras, categoria, valor, data)
function acharItens({ palavras = [], cat, valor, data, alvo }) {
  const doMes = (x) => x.data.slice(0, 7) >= somaMesesISO(mesDeHoje(), -2); // até 2 meses para trás
  const itens = [];
  if (alvo !== 'receitas') for (const l of E.lancamentos) if (doMes(l)) itens.push({ tipo: 'lanc', obj: l, texto: Interpretador.norm(`${l.desc} ${catPorId(l.cat).nome}`) });
  if (alvo !== 'lancamentos') for (const r of E.receitas) if (doMes(r)) itens.push({ tipo: 'receita', obj: r, texto: Interpretador.norm(`${r.desc} receita entrada`) });
  const pontos = (i) => {
    let p = 0;
    for (const w of palavras) if (i.texto.split(' ').some((t) => t.startsWith(w))) p += 2;
    if (cat && i.tipo === 'lanc' && i.obj.cat === cat) p += 2;
    if (valor != null && Math.abs(i.obj.valor - valor) < 0.01) p += 3;
    if (data && i.obj.data === data) p += 1;
    return p;
  };
  const precisa = (palavras.length ? 2 : 0) || (cat ? 2 : 0) || (valor != null ? 3 : 1);
  return itens.map((i) => ({ ...i, p: pontos(i) })).filter((i) => i.p >= precisa)
    .sort((a, b) => b.p - a.p || (b.obj.criado || 0) - (a.obj.criado || 0) || b.obj.data.localeCompare(a.obj.data));
}
function somaMesesISO(chave, n) { const [a, m] = chave.split('-').map(Number); return chaveMes(new Date(a, m - 1 + n, 1)); }

function removerItem(i) {
  if (i.tipo === 'lanc') { E.lancamentos = E.lancamentos.filter((x) => x !== i.obj); return `🗑️ Apagado: ${linhaLanc(i.obj)}`; }
  if (i.tipo === 'receita') { E.receitas = E.receitas.filter((x) => x !== i.obj); return `🗑️ Apagado: ${linhaReceita(i.obj)}`; }
  if (i.tipo === 'divida') { E.dividas = E.dividas.filter((x) => x !== i.obj); return `🗑️ Dívida apagada: ${i.obj.nome}`; }
  if (i.tipo === 'fixo') { E.fixos = E.fixos.filter((x) => x !== i.obj); return `🗑️ Conta fixa removida: ${i.obj.nome}`; }
  return '';
}

function apagarUm(busca) {
  if (busca.alvo === 'dividas' || busca.alvo === 'fixos') {
    const nome = busca.palavras.join(' ');
    const obj = busca.alvo === 'dividas' ? Dividas.achar(nome)
      : E.fixos.find((f) => Interpretador.norm(f.nome).includes(nome)) || Interpretador.acharFixo(nome, E.fixos);
    if (!obj) return { txt: `Não achei “${nome}” ${busca.alvo === 'dividas' ? 'nas dívidas' : 'nas contas fixas'}.` };
    return { txt: removerItem({ tipo: busca.alvo === 'dividas' ? 'divida' : 'fixo', obj }), mexeu: true };
  }
  const achados = acharItens(busca);
  if (!achados.length) return { txt: 'Não achei esse item para apagar. Me fala com mais detalhe, tipo “apaga o ifood de 45 de ontem”.' };
  const empate = achados.filter((x) => x.p === achados[0].p).length;
  const txt = removerItem(achados[0]);
  return { txt: txt + (empate > 1 ? `\n(Tinha ${empate} parecidos, apaguei o mais recente. Se era outro, me fala.)` : ''), mexeu: true };
}

// "zera toda a receita", "apaga todos os gastos do mês", "zera o mercado"
function prepararApagarTudo({ alvo, cat, mes }) {
  mes = mes || mesDeHoje();
  const nomeMes = Dividas.nomeMes(mes);
  let lista, oque, executar;
  if (alvo === 'receitas') {
    lista = E.receitas.filter((r) => r.data.startsWith(mes));
    const tiraSalario = !!E.salario;
    const partesTxt = [];
    if (lista.length) partesTxt.push(`${lista.length} receita${lista.length === 1 ? '' : 's'} de ${nomeMes} (${brl(lista.reduce((s2, r) => s2 + r.valor, 0))})`);
    if (tiraSalario) partesTxt.push(`o salário cadastrado (${brl(E.salario)})`);
    oque = partesTxt.join(' e ');
    if (!lista.length && !tiraSalario) return { txt: `Não tem receita em ${nomeMes} para apagar.` };
    executar = () => { E.receitas = E.receitas.filter((r) => !r.data.startsWith(mes)); if (tiraSalario) { E.salario = null; preencherAjustes(); } return `🗑️ Receita de ${nomeMes} zerada.`; };
  } else if (alvo === 'dividas') {
    lista = E.dividas || [];
    if (!lista.length) return { txt: 'Não tem dívida cadastrada.' };
    oque = `todas as ${lista.length} dívidas`;
    executar = () => { E.dividas = []; return '🗑️ Dívidas apagadas.'; };
  } else {
    lista = E.lancamentos.filter((l) => l.data.startsWith(mes) && (!cat || l.cat === cat));
    if (!lista.length) return { txt: `Não tem gasto${cat ? ` de ${catPorId(cat).nome}` : ''} em ${nomeMes} para apagar.` };
    oque = `${lista.length} gasto${lista.length === 1 ? '' : 's'}${cat ? ` de ${catPorId(cat).nome}` : ''} de ${nomeMes} (${brl(lista.reduce((s2, l) => s2 + l.valor, 0))})`;
    executar = () => { const ids = new Set(lista.map((l) => l.id)); E.lancamentos = E.lancamentos.filter((l) => !ids.has(l.id)); return `🗑️ Apagados: ${oque}.`; };
  }
  pendente = { executar };
  return { txt: `⚠️ Vou apagar ${oque}. Não tem volta. Confirma? Responde **sim** para apagar ou **não** para deixar como está.` };
}

// edição pedida pela IA: { id, valor, descricao, data, categoria }
function editarItem(a) {
  const l = E.lancamentos.find((x) => x.id === a.id);
  const r = !l && E.receitas.find((x) => x.id === a.id);
  const obj = l || r;
  if (!obj) return '';
  if (Number(a.valor) > 0) obj.valor = Math.round(Number(a.valor) * 100) / 100;
  if (a.descricao) obj.desc = String(a.descricao).slice(0, 40);
  if (/^\d{4}-\d{2}-\d{2}$/.test(a.data || '')) obj.data = a.data;
  if (l && CATEGORIAS.some((c) => c.id === a.categoria)) l.cat = a.categoria;
  if (l && typeof a.cartao === 'boolean') l.cartao = a.cartao;
  if (r && typeof a.prevista === 'boolean') r.prevista = a.prevista;
  return `✏️ Corrigido: ${l ? linhaLanc(l) : linhaReceita(r)}`;
}

/* ---------------- respostas locais ---------------- */
function responderLocal(intencoes) {
  const partes = [];
  const lancados = [];
  let mexeuNoMes = false;
  for (const i of intencoes) {
    switch (i.tipo) {
      case 'lancar': {
        lancados.push(lancar(i));
        mexeuNoMes = true;
        break;
      }
      case 'fixo': {
        const f = E.fixos.find((x) => x.id === i.id);
        if (!f) break;
        ajustarFixo(f, i.valor, i.pago);
        const mes = new Date().toLocaleDateString('pt-BR', { month: 'long' });
        const valorTxt = i.valor != null ? brl(i.valor) : (() => { const v = dadosMes(mesDeHoje()).fixos.find((x) => x.id === f.id).valorMes; return v != null ? brl(v) : 'valor ainda não definido'; })();
        partes.push(`📌 ${f.nome} de ${mes}: **${valorTxt}**${i.pago ? ', marcado como pago ✅' : ' (ainda não marquei como pago)'}.`);
        mexeuNoMes = true;
        break;
      }
      case 'salario':
        E.salario = i.valor;
        preencherAjustes();
        partes.push(`Salário de **${brl(i.valor)}** anotado. Agora sei com quanto a gente está brincando.`);
        mexeuNoMes = true;
        break;
      case 'meta':
        E.meta = i.valor;
        preencherAjustes();
        partes.push(`Meta de guardar **${brl(i.valor)}** por mês. Vou te cobrar, viu?`);
        break;
      case 'apagar': {
        const r = apagarUm(i);
        partes.push(r.txt);
        if (r.mexeu) mexeuNoMes = true;
        break;
      }
      case 'novoFixo': {
        const existe = E.fixos.find((f) => Interpretador.norm(f.nome) === Interpretador.norm(i.nome));
        if (existe) {
          if (i.valor != null) existe.valor = i.valor;
          partes.push(`📌 “${existe.nome}” já era conta fixa${i.valor != null ? `; valor atualizado para **${brl(i.valor)}**` : ''}.`);
        } else {
          E.fixos.push({ id: uid(), nome: i.nome.slice(0, 40), valor: i.valor, ordem: Date.now(), criado: Date.now() });
          partes.push(`📌 Nova conta fixa: **${i.nome}**${i.valor != null ? ` de ${brl(i.valor)} por mês` : ' (sem valor ainda, me fala quanto é)'}. Mais um boleto na família.`);
        }
        mexeuNoMes = true;
        break;
      }
      case 'apagarTudo':
        partes.push(prepararApagarTudo(i).txt);
        break;
      case 'desfazer': {
        // apaga o último lançamento feito por quem está falando
        const meus = E.lancamentos.filter((x) => !quemSou() || !x.autor || x.autor === quemSou());
        const l = meus.reduce((a, b) => ((b.criado || 0) >= (a ? a.criado || 0 : -1) ? b : a), null);
        if (l) E.lancamentos = E.lancamentos.filter((x) => x !== l);
        partes.push(l ? `Apaguei: ${linhaLanc(l)}. Fingimos que nunca aconteceu.` : 'Não tem nada seu para apagar. Ficha limpa!');
        mexeuNoMes = !!l;
        break;
      }
      case 'consulta':
        partes.push(consultar(i));
        break;
      case 'receita': {
        partes.push(registrarReceita(i));
        mexeuNoMes = true;
        break;
      }
      case 'receitaRecebida': {
        const r = confirmarReceita(i.desc);
        partes.push(r.txt);
        if (r.mexeu) mexeuNoMes = true;
        break;
      }
      case 'divida':
      case 'pagarParcela':
      case 'quitar':
      case 'vencimento': {
        const r = i.tipo === 'divida' ? registrarDivida(i) : i.tipo === 'pagarParcela' ? pagarParcelaDe(i.nome)
          : i.tipo === 'quitar' ? quitarDivida(i.nome) : definirVencimento(i.nome, i.dia);
        partes.push(r.txt);
        if (r.mexeu) mexeuNoMes = true;
        break;
      }
      case 'ajuda':
        partes.push(boasVindas());
        break;
      default:
        partes.push(pick({
          carinho: ['Hmm, não entendi direitinho. Tenta assim: “gastei 30 no uber” ou “quanto sobra?”'],
          sincero: ['Não entendi. Me fala o valor e com o quê, tipo “ifood 45” ou “paguei a luz 180”.'],
          'sem-filtro': ['Isso aí eu não entendi. Valor + o quê. Ex.: “mercado 200”. Simples assim.'],
        }[E.tom || 'sincero']) + (E.ia.chave ? '' : '\n\nSe quiser conversar sobre qualquer coisa, coloca a chave grátis da IA em Ajustes.'));
    }
  }
  if (lancados.length) {
    const titulo = lancados.length > 1 ? 'Anotei tudo:' : 'Anotado:';
    const d = dadosMes(mesDeHoje());
    partes.unshift(`${titulo}\n${lancados.map(linhaLanc).join('\n')}\n\n${reacaoLancamento(lancados.at(-1), d)}`);
  }
  if (mexeuNoMes) partes.push(statusMes());
  salvar();
  return partes.join('\n\n');
}

function consultar({ sobre, cat }) {
  const d = dadosMes(mesDeHoje());
  const agora = new Date();
  const diasRestantes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate() - agora.getDate() + 1;
  switch (sobre) {
    case 'sobra': {
      if (!d.renda) return 'Sem salário cadastrado eu não sei a sobra. Me fala: “meu salário é …”.';
      const sobra = d.renda - d.total;
      if (sobra <= 0) return `Não sobra nada: você já passou ${brl(-sobra)} do que entra. Modo sobrevivência ativado.`;
      return `Sobram **${brl(sobra)}** este mês. Dá uns **${brl(sobra / diasRestantes)} por dia** até o fim do mês.${E.meta ? ` (Já descontando a meta de guardar ${brl(E.meta)}, seriam ${brl(Math.max(sobra - E.meta, 0) / diasRestantes)} por dia.)` : ''}`;
    }
    case 'pendentes': {
      const abertas = d.fixos.filter((f) => !f.pago && !f.cat);
      const parcelas = d.div.ativas.filter((i) => !i.paga && !i.dv.cartao);
      if (!abertas.length && !parcelas.length) return 'Todas as contas do mês estão pagas. Que orgulho! 👏';
      return 'Ainda faltam:\n' + abertas.map((f) => `• ${f.nome}: ${f.valorMes == null ? 'valor não definido' : brl(f.valorMes)}${f.dia ? ` (dia ${f.dia})` : ''}`)
        .concat(parcelas.map((i) => `• 💳 ${i.dv.nome}: ${brl(i.valorMes)} (parcela ${i.parcela}/${i.dv.totalParcelas})`)).join('\n');
    }
    case 'dividas': {
      const r = Dividas.resumo();
      if (!r.abertas.length) return 'Nenhuma dívida cadastrada. Se tiver alguma, me conta: “ar condicionado, parcela 3 de 10 de 250”.';
      return `Você ainda deve **${brl(r.totalDevido)}**${r.livreEm ? ` e fica livre das parcelas em **${Dividas.nomeMes(r.livreEm)}**` : ''}:\n`
        + r.abertas.map((i) => '• ' + Dividas.descrever(i.dv)).join('\n');
    }
    case 'vencimentos':
      return textoVencimentos();
    case 'receitas': {
      if (!d.receitas.length) return `Receita do mês: **${brl(d.renda)}**${E.salario ? ` (salário de ${brl(E.salario)})` : ''}. Nada mais anotado. Quando entrar algo, me fala: “entrou 500 do freela”.`;
      return `Receita do mês: **${brl(d.renda)}**${d.extrasPrevistas ? ` (${brl(d.extrasPrevistas)} ainda vai entrar)` : ''}\n`
        + (E.salario && d.salarioAnotado < E.salario ? `• 💼 Salário cadastrado: ${brl(E.salario)}${d.salarioAnotado ? ` (${brl(d.salarioAnotado)} já entrou)` : ''}\n` : '')
        + d.receitas.map((r) => `• ${r.prevista ? '⏳' : '✅'} ${r.desc}: ${brl(r.valor)} (${r.data.split('-').reverse().slice(0, 2).join('/')})`).join('\n');
    }
    case 'categoria': {
      const c = catPorId(cat);
      const itens = d.lanc.filter((l) => l.cat === cat);
      const total = itens.reduce((s, l) => s + l.valor, 0);
      if (!itens.length) return `Nada em ${c.nome} este mês. ${c.emoji} Milagre ou esquecimento?`;
      return `${c.emoji} ${c.nome} este mês: **${brl(total)}** em ${itens.length} lançamento${itens.length > 1 ? 's' : ''}.`;
    }
    case 'cartao': {
      const f = d.fixos.find((x) => x.cartao);
      return `💳 No cartão este mês: **${brl(d.noCartao)}** lançados.${f && f.valorMes != null ? ` A fatura média é ${brl(f.valorMes)}.` : ''}`;
    }
    case 'ranking': {
      const ord = Object.entries(d.porCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
      if (!ord.length) return 'Ainda não tem gasto do dia a dia este mês para eu apontar culpados.';
      return 'Onde o dinheiro está indo:\n' + ord.map(([id, v], n) => `${n + 1}. ${catPorId(id).emoji} ${catPorId(id).nome}: ${brl(v)}`).join('\n') + `\n\nO primeiro da lista é o vilão do mês. 🕵️`;
    }
    case 'hoje': {
      const h = d.lanc.filter((l) => l.data === hojeISO());
      if (!h.length) return 'Hoje ainda não teve gasto. Continua assim!';
      return `Hoje: **${brl(h.reduce((s, l) => s + l.valor, 0))}**\n` + h.map(linhaLanc).join('\n');
    }
    default: {
      const c = conselho(d);
      return `Resumo de ${agora.toLocaleDateString('pt-BR', { month: 'long' })}:\n• Receita: ${d.renda ? brl(d.renda) : 'não informada'}${d.extrasPrevistas ? ` (${brl(d.extrasPrevistas)} ainda vai entrar)` : ''}\n• Fixos e orçamentos: ${brl(d.totalFixos)}\n• Dia a dia: ${brl(d.variaveis)}${d.totalDividas ? `\n• Parcelas: ${brl(d.totalDividas)}` : ''}\n• Sobra: ${d.renda ? brl(d.renda - d.total) : '—'}\n\n${c.txt}`;
    }
  }
}

/* ---------------- IA de verdade (Gemini, opcional) ---------------- */
const API = 'https://generativelanguage.googleapis.com/v1beta';

function contextoIA() {
  const d = dadosMes(mesDeHoje());
  const ultimos = [...E.lancamentos].filter((l) => l.data >= somaMesesISO(mesDeHoje(), -1)).slice(-40).map((l) =>
    `${l.id} | ${l.data} | ${brl(l.valor)} | ${l.cat} | ${l.desc || '-'}${l.cartao ? ' | cartão' : ''}`).join('\n');
  return [
    `Hoje é ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${hojeISO()}).`,
    `Salário líquido: ${E.salario ? brl(E.salario) : 'não informado'}. Meta de guardar: ${E.meta ? brl(E.meta) : 'não definida'}.`,
    `Gastos fixos deste mês:\n${d.fixos.map((f) => `- ${f.nome}: ${f.valorMes == null ? 'valor não definido' : brl(f.valorMes)}${f.gasto ? ` (lançado até agora: ${brl(f.gasto)})` : ''}${f.pago ? ' [pago]' : ''}`).join('\n')}`,
    `Totais do mês (antes das ações desta mensagem): fixos e orçamentos ${brl(d.totalFixos)}, dia a dia ${brl(d.variaveis)}, no cartão ${brl(d.noCartao)}, total ${brl(d.total)}, receita do mês (salário + todas as entradas) ${brl(d.renda)}${d.renda ? `, sobra ${brl(d.renda - d.total)}` : ''}.`,
    `Por categoria no mês: ${Object.entries(d.porCat).map(([k, v]) => `${k} ${brl(v)}`).join(', ') || 'nada ainda'}.`,
    `Gastos deste mês e do anterior (id | data | valor | categoria | descrição):\n${ultimos || 'nenhum'}`,
    `Receitas anotadas neste mês (id | data | valor | descrição):\n${dadosMes(mesDeHoje()).receitas.map((r) => `${r.id} | ${r.data} | ${brl(r.valor)} | ${r.desc}${r.prevista ? ' (previsto)' : ' (recebido)'}${r.salario ? ' [salário]' : ''}`).join('\n') || 'nenhuma'}`,
    `Dívidas e parcelas (id | descrição):\n${(E.dividas || []).map((dv) => `${dv.id} | ` + Dividas.descrever(dv).replace(/\*\*/g, '')).join('\n') || 'nenhuma'}`,
    `Ids das contas fixas: ${E.fixos.map((f) => `${f.nome} = ${f.id}`).join('; ')}.`,
    `Vencimentos próximos: ${proximosVencimentos(7).map((v) => `${v.nome} dia ${v.dia}${v.atrasada ? ' (atrasada)' : ''}`).join(', ') || 'nenhum'}.`,
    `O que você já aprendeu sobre o jeito dela: ${E.memoria.length ? E.memoria.join('; ') : 'nada ainda'}.`,
  ].join('\n\n');
}

function instrucoesIA() {
  const tons = {
    carinho: 'carinhoso e acolhedor, mas sem deixar de falar a verdade',
    sincero: 'sincerão: amigo próximo, bem-humorado, quase cômico, mas sério com dinheiro',
    'sem-filtro': 'sem filtro: direto, ácido e engraçado, cobra de verdade (sem ofender)',
  };
  return `Você é o conselheiro financeiro do app "Controle Financeiro", que controla os gastos da casa da usuária.
Personalidade: um amigo muito próximo, humano e engraçado, beirando o cômico, mas que leva os gastos a sério. Um consultor financeiro para quem é desequilibrado com dinheiro: comenta, aconselha, dá bronca quando precisa e comemora as vitórias.
Tom escolhido: ${tons[E.tom] || tons.sincero}.
A casa pode ser compartilhada por mais de uma pessoa: quando houver, o nome de quem escreveu vem entre colchetes no começo da mensagem. Chame a pessoa pelo nome de vez em quando e adapte-se ao jeito de cada uma (anote na memória com o nome).
Vá se adaptando ao estilo de escrita dela (tamanho das mensagens, gírias, emojis, nível de formalidade). Quando perceber algo duradouro sobre o jeito ou a vida financeira dela, devolva em "memoria".
Responda sempre em português do Brasil, curto (até 4 frases) a não ser que ela peça detalhes. Use **negrito** só para valores importantes.
Nunca invente números: use só os dados abaixo e o que ela disser. Valores em reais.

O que você pode fazer, sempre por meio de "acoes":
- Registrar gasto do dia a dia: {"tipo":"lancar","valor":50,"categoria":"mercado","descricao":"Mercado","data":"AAAA-MM-DD","cartao":false}
  Categorias válidas: ${CATEGORIAS.map((c) => c.id).join(', ')}. "cartao" é true se foi no cartão de crédito. Data padrão: hoje.
- Ajustar conta fixa do mês (condomínio, luz, internet...) ou criar uma nova: {"tipo":"fixo","nome":"Energia","valor":180,"pago":true}
- Mudar o valor de TODO mês de uma conta fixa: {"tipo":"fixo_valor","nome":"Internet","valor":130}   Renomear: {"tipo":"renomear_fixo","nome":"Internet","novo_nome":"Fibra Vivo"}
  Excluir conta fixa: {"tipo":"apagar","id":"<id da conta fixa>"}
- Definir o salário FIXO mensal (só quando ela disser quanto é o salário dela, ex.: "meu salário é 6500"): {"tipo":"salario","valor":6500}   Definir meta de guardar: {"tipo":"meta","valor":500}
- Apagar UM item (gasto, receita, dívida ou conta fixa) pelo id das listas abaixo: {"tipo":"apagar","id":"<id>"}
- Corrigir um gasto ou receita: {"tipo":"editar","id":"<id>","valor":45,"descricao":"iFood","data":"AAAA-MM-DD","categoria":"comida"} (mande só o que muda)
- Apagar/zerar TUDO de um tipo no mês ("zera a receita", "apaga todos os gastos", "zera o mercado"): {"tipo":"apagar_tudo","alvo":"receitas|lancamentos|dividas","mes":"AAAA-MM","categoria":"mercado"}
  O app pede confirmação sozinho para apagar_tudo: não diga que já apagou, diga que precisa do "sim" dela.
- Dinheiro ENTRANDO, de qualquer fonte (entrou, caiu, recebi, pingou, vai entrar, me pagaram, Pix, vendi, reembolso, freela, 13º...): {"tipo":"receita","valor":1500,"descricao":"Freela","data":"AAAA-MM-DD","prevista":true,"salario":false}
  TUDO que ela disser que entrou vira "receita", nunca "salario". Se o dinheiro que entrou for o salário ou parte dele (adiantamento), use "salario":true (assim não soma em dobro com o salário cadastrado).
  "prevista" é true quando ainda não entrou (vai entrar, vão me pagar, dia futuro). Confirmar que uma prevista entrou: {"tipo":"receita_recebida","descricao":"Freela"}
  Atenção: receita NUNCA é gasto nem dívida. Dívida é só quando a pessoa deve ou parcelou algo. Na dúvida se é entrada ou saída, pergunte.
- Dívida parcelada (compra em X vezes, financiamento) ou atualizar uma existente pelo nome: {"tipo":"divida","nome":"Ar-condicionado","valorParcela":250,"totalParcelas":10,"parcelaAtual":3,"cartao":false,"dia":10}
  Dívida de valor único (empréstimo, dinheiro devido a alguém): {"tipo":"divida","nome":"Dívida com João","valorTotal":500}
  Compras parceladas vão para dívidas, não para "lancar". Se não souber em que parcela está, omita parcelaAtual (vale como 1ª parcela neste mês).
- Forma de pagamento de uma dívida, texto livre ("cartão de painho", "boleto", "Nubank"): {"tipo":"pagamento_divida","nome":"Ar-condicionado","pagamento":"Cartão de painho"} (também aceito "pagamento" dentro de {"tipo":"divida",...})
- Marcar a parcela deste mês como paga: {"tipo":"pagar_parcela","nome":"Ar-condicionado"}   Quitar dívida: {"tipo":"quitar","nome":"..."}
- Dia de vencimento de conta fixa ou dívida: {"tipo":"vencimento","nome":"Condomínio","dia":10}
Se ela citar um gasto sem valor, pergunte o valor e não registre. Nunca registre o mesmo gasto duas vezes.
Os totais abaixo são de ANTES das ações desta mensagem: considere suas ações ao responder.

Responda SOMENTE com JSON neste formato:
{"resposta":"texto para ela","acoes":[...],"memoria":["nota curta opcional"]}

DADOS ATUAIS
${contextoIA()}`;
}

// traduz o erro do Google para algo que dá para resolver
function motivoErroGemini(status, corpo) {
  let info = {};
  try { info = JSON.parse(corpo).error || {}; } catch { /* corpo não é JSON */ }
  const txt = `${info.status || ''} ${info.message || ''} ${JSON.stringify(info.details || '')}`;
  if (/API_KEY_INVALID|API key not valid|API_KEY_/i.test(txt)) return 'chave';
  if (/SERVICE_DISABLED|has not been used|is disabled|API_KEY_SERVICE_BLOCKED|referer|referrer/i.test(txt)) return 'permissao';
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(txt)) return 'limite';
  if (/location is not supported|FAILED_PRECONDITION/i.test(txt)) return 'regiao';
  if (status === 404 || /model.*(not found|not supported)|is not found for API version/i.test(txt)) return 'modelo';
  if (status === 401 || status === 403) return 'permissao';
  if (status >= 500 || corpo === 'timeout') return 'fora';
  return 'http';
}

// modelos rápidos, em ordem de preferência (os que não existirem são pulados sozinhos)
const MODELOS_RAPIDOS = ['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'];
let modelosDaChave = null;

async function listarModelos() {
  if (modelosDaChave) return modelosDaChave;
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': E.ia.chave } });
  if (!r.ok) { const e = new Error(motivoErroGemini(r.status, await r.text())); e.detalhe = `código ${r.status}`; throw e; }
  const { models = [] } = await r.json();
  const nomes = models.filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-.*flash/.test(n) && !/(image|tts|audio|live|embedding|thinking|transcribe|robotics|computer)/.test(n));
  if (!nomes.length) throw new Error('modelo');
  // preferidos primeiro; depois os outros "flash" (lite primeiro, que respondem mais rápido)
  const extras = nomes.filter((n) => !MODELOS_RAPIDOS.includes(n)).sort((x, y) => (/lite/.test(y) - /lite/.test(x)) || y.localeCompare(x));
  modelosDaChave = [...MODELOS_RAPIDOS.filter((n) => nomes.includes(n)), ...extras];
  return modelosDaChave;
}

async function escolherModelo() {
  const lista = await listarModelos();
  return lista[0];
}

async function pedirAoModelo(modelo, corpo) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000); // modelo lento demais: passa para o próximo
  try {
    return await fetch(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': E.ia.chave },
      body: JSON.stringify(corpo),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') return { ok: false, status: 504, text: async () => 'timeout' };
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function chamarGemini(texto) {
  const comNome = (m) => (m.de === 'eu' && m.autor ? `[${m.autor}] ${m.txt}` : m.txt);
  const historico = E.chat.slice(-13, -1).map((m) => ({ role: m.de === 'eu' ? 'user' : 'model', parts: [{ text: comNome(m) }] }));
  const corpo = {
    systemInstruction: { parts: [{ text: instrucoesIA() }] },
    contents: [...historico, { role: 'user', parts: [{ text: quemSou() ? `[${quemSou()}] ${texto}` : texto }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.8 },
  };
  // modelo escolhido em Ajustes manda; senão tenta o último que funcionou e depois os rápidos
  let fila = E.ia.modelo ? [E.ia.modelo] : [E.ia.modeloAuto, ...MODELOS_RAPIDOS].filter(Boolean);
  const tentados = new Set();
  let ultimoErro = null;
  for (let i = 0; i < fila.length && tentados.size < 4; i++) {
    const modelo = fila[i];
    if (tentados.has(modelo)) continue;
    tentados.add(modelo);
    const r = await pedirAoModelo(modelo, corpo);
    if (r.ok) {
      if (!E.ia.modelo && E.ia.modeloAuto !== modelo) { E.ia.modeloAuto = modelo; salvar(); }
      const json = await r.json();
      const bruto = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const limpo = bruto.replace(/^```(?:json)?\s*|\s*```$/g, '');
      try { return JSON.parse(limpo); } catch { return { resposta: bruto, acoes: [] }; }
    }
    const corpoErro = await r.text();
    const motivo = motivoErroGemini(r.status, corpoErro);
    console.warn('Gemini', modelo, r.status, corpoErro);
    ultimoErro = Object.assign(new Error(motivo), { detalhe: `código ${r.status}` });
    // modelo inexistente, ocupado ou lento: tenta o próximo da lista
    if (['modelo', 'fora', 'limite'].includes(motivo) && !E.ia.modelo) {
      if (i === fila.length - 1) {
        try { fila = [...fila, ...(await listarModelos())]; } catch (e) { throw e.message === 'modelo' ? ultimoErro : e; }
      }
      continue;
    }
    throw ultimoErro;
  }
  throw ultimoErro || new Error('modelo');
}

function executarAcoesIA(acoes) {
  let mexeu = false;
  const feitos = [];
  for (const a of Array.isArray(acoes) ? acoes : []) {
    const valor = Number(a.valor);
    if (a.tipo === 'lancar' && valor > 0) {
      const cat = CATEGORIAS.some((c) => c.id === a.categoria) ? a.categoria : 'outros';
      const data = /^\d{4}-\d{2}-\d{2}$/.test(a.data || '') ? a.data : hojeISO();
      feitos.push(linhaLanc(lancar({ valor: Math.round(valor * 100) / 100, cat, desc: String(a.descricao || '').slice(0, 40), data, cartao: !!a.cartao })));
      mexeu = true;
    } else if (a.tipo === 'fixo' && a.nome) {
      const alvo = Interpretador.norm(String(a.nome));
      let f = E.fixos.find((x) => Interpretador.norm(x.nome) === alvo)
        || E.fixos.find((x) => Interpretador.norm(x.nome).startsWith(alvo) || alvo.startsWith(Interpretador.norm(x.nome).split(' (')[0]));
      if (!f) { f = { id: uid(), nome: String(a.nome).slice(0, 40), valor: valor > 0 ? valor : null }; E.fixos.push(f); }
      ajustarFixo(f, valor > 0 ? valor : null, !!a.pago);
      feitos.push(`📌 ${f.nome}${valor > 0 ? `: ${brl(valor)}` : ''}${a.pago ? ' ✅ pago' : ''}`);
      mexeu = true;
    } else if ((a.tipo === 'fixo_valor' || a.tipo === 'renomear_fixo') && a.nome) {
      const alvo = Interpretador.norm(String(a.nome));
      const f = E.fixos.find((x) => Interpretador.norm(x.nome) === alvo) || E.fixos.find((x) => Interpretador.norm(x.nome).includes(alvo));
      if (f && a.tipo === 'fixo_valor' && valor > 0) { f.valor = valor; feitos.push(`📌 ${f.nome}: ${brl(valor)} todo mês`); mexeu = true; }
      if (f && a.tipo === 'renomear_fixo' && a.novo_nome) { const antigo = f.nome; f.nome = String(a.novo_nome).slice(0, 40); feitos.push(`✏️ ${antigo} → ${f.nome}`); mexeu = true; }
    } else if (a.tipo === 'salario' && valor > 0) {
      E.salario = valor; preencherAjustes(); mexeu = true;
      feitos.push(`💰 Salário: ${brl(valor)}`);
    } else if (a.tipo === 'meta' && valor >= 0) {
      E.meta = valor; preencherAjustes();
      feitos.push(`🎯 Meta de guardar: ${brl(valor)}`);
    } else if (['divida', 'pagar_parcela', 'quitar', 'vencimento'].includes(a.tipo) && a.nome) {
      const num = (v) => (Number(v) > 0 ? Number(v) : undefined);
      const r = a.tipo === 'divida'
        ? registrarDivida({ nome: String(a.nome).slice(0, 40), valorParcela: num(a.valorParcela), totalParcelas: num(a.totalParcelas),
          parcelaAtual: num(a.parcelaAtual), valorTotal: num(a.valorTotal), cartao: a.cartao, dia: num(a.dia), pagamento: a.pagamento })
        : a.tipo === 'pagar_parcela' ? pagarParcelaDe(a.nome) : a.tipo === 'quitar' ? quitarDivida(a.nome) : definirVencimento(a.nome, Number(a.dia));
      feitos.push(r.txt.split('\n\n')[0]);
      if (r.mexeu) mexeu = true;
    } else if (a.tipo === 'pagamento_divida' && a.nome) {
      const r = definirPagamento(String(a.nome), a.pagamento);
      feitos.push(r.txt);
      if (r.mexeu) mexeu = true;
    } else if (a.tipo === 'receita' && valor > 0) {
      const data = /^\d{4}-\d{2}-\d{2}$/.test(a.data || '') ? a.data : hojeISO();
      feitos.push(registrarReceita({ valor: Math.round(valor * 100) / 100, desc: String(a.descricao || 'Entrada'), data, prevista: a.prevista ?? data > hojeISO(), salario: a.salario === true }).split('\n\n')[0]);
      mexeu = true;
    } else if (a.tipo === 'receita_recebida') {
      const r = confirmarReceita(String(a.descricao || ''));
      feitos.push(r.txt);
      if (r.mexeu) mexeu = true;
    } else if (a.tipo === 'apagar' && a.id) {
      const achado = [['lanc', E.lancamentos], ['receita', E.receitas], ['divida', E.dividas || []], ['fixo', E.fixos]]
        .map(([tipo, lista]) => ({ tipo, obj: lista.find((x) => x.id === a.id) })).find((x) => x.obj);
      if (achado) { feitos.push(removerItem(achado)); mexeu = true; }
    } else if (a.tipo === 'apagar_tudo' && ['receitas', 'lancamentos', 'dividas'].includes(a.alvo)) {
      const cat = CATEGORIAS.some((c) => c.id === a.categoria) ? a.categoria : undefined;
      feitos.push(prepararApagarTudo({ alvo: a.alvo, cat, mes: /^\d{4}-\d{2}$/.test(a.mes || '') ? a.mes : undefined }).txt);
    } else if (a.tipo === 'editar' && a.id) {
      const t = editarItem(a);
      if (t) { feitos.push(t); mexeu = true; }
    }
  }
  salvar();
  return { feitos, mexeu };
}

function aprender(memoria) {
  for (const m of Array.isArray(memoria) ? memoria : []) {
    const nota = String(m).trim().slice(0, 120);
    if (nota && !E.memoria.includes(nota)) E.memoria.push(nota);
  }
  if (E.memoria.length > 20) E.memoria = E.memoria.slice(-20);
}

const MOTIVOS_IA = {
  chave: 'A chave da IA não é válida. Em Ajustes, cole de novo a chave do Google AI Studio (aistudio.google.com/apikey), inteira e sem espaços. Atenção: a chave do Firebase não serve',
  permissao: 'Essa chave não tem permissão para usar o Gemini. Crie uma chave nova em aistudio.google.com/apikey e cole em Ajustes',
  limite: 'A IA grátis bateu o limite por agora. Daqui a pouco volta',
  modelo: 'Não achei um modelo de IA disponível para essa chave. Deixe o campo Modelo vazio em Ajustes',
  regiao: 'O Google não liberou a IA grátis para essa conta/região',
  fora: 'A IA do Google está sobrecarregada agora. Tenta de novo em alguns minutos',
};

/* ---------------- envio ---------------- */
async function enviar(texto) {
  texto = texto.trim();
  if (!texto || pensando) return;
  addMsg('eu', texto);
  let resposta;
  // resposta a um pedido de confirmação ("zera toda a receita" → "sim")
  if (pendente) {
    const p = pendente;
    pendente = null;
    const t = Interpretador.norm(texto);
    if (/^(sim|s|ss|pode|pode sim|pode apagar|confirmo|confirma|confirmado|isso|ok|bora|manda|apaga|apaga sim|zera|claro)\b/.test(t)) {
      addMsg('ia', p.executar() + '\n' + statusMes());
      salvar(); render();
      return;
    }
    if (/^(nao|n|cancela|deixa|esquece|melhor nao)\b/.test(t)) {
      addMsg('ia', 'Beleza, não apaguei nada. 😮‍💨');
      return;
    }
  }
  if (E.ia.chave && navigator.onLine !== false) {
    pensando = true;
    renderChat();
    try {
      const r = await chamarGemini(texto);
      const { feitos, mexeu } = executarAcoesIA(r.acoes);
      aprender(r.memoria);
      resposta = String(r.resposta || '').trim() || 'Feito.';
      if (feitos.length) resposta += `\n\n${feitos.join('\n')}`;
      if (mexeu) resposta += `\n${statusMes()}`;
    } catch (e) {
      console.warn('IA falhou', e);
      const motivo = MOTIVOS_IA[e.message] || (e instanceof TypeError && /fetch|network|load/i.test(e.message)
        ? 'Não consegui conectar na IA (internet fraca?)'
        : `A IA deu um erro inesperado${e.detalhe ? ` (${e.detalhe})` : `: ${String(e.message).slice(0, 60)}`}`);
      const pg = intencaoPagamento(texto);
      resposta = `(${motivo}. Respondi no modo simples.)\n\n` + (pg ? definirPagamento(pg.dv, pg.pagamento).txt : responderLocal(Interpretador.interpretar(texto, { fixos: E.fixos })));
    } finally {
      pensando = false;
    }
  } else {
    const pg = intencaoPagamento(texto);
    resposta = pg ? definirPagamento(pg.dv, pg.pagamento).txt : responderLocal(Interpretador.interpretar(texto, { fixos: E.fixos }));
  }
  addMsg('ia', resposta);
  mesAtual = new Date(); mesAtual.setDate(1);
  render();
}

$('#form-chat').onsubmit = (ev) => {
  ev.preventDefault();
  const campo = $('#c-texto');
  const t = campo.value;
  campo.value = '';
  ajustarAltura();
  enviar(t);
};
const ajustarAltura = () => {
  const c = $('#c-texto');
  c.style.height = 'auto';
  c.style.height = Math.min(c.scrollHeight, 120) + 'px';
};
$('#c-texto').addEventListener('input', ajustarAltura);
$('#c-texto').addEventListener('keydown', (ev) => {
  // Enter envia no computador; no celular o botão ➤ envia
  if (ev.key === 'Enter' && !ev.shiftKey && !('ontouchstart' in window)) {
    ev.preventDefault();
    $('#form-chat').requestSubmit();
  }
});
$('#sugestoes').onclick = (ev) => {
  const b = ev.target.closest('button');
  if (b) enviar(b.textContent);
};
$('#b-limpar-chat').onclick = () => {
  if (!confirm('Limpar o histórico da conversa? Os gastos continuam salvos.')) return;
  E.chat = []; salvar(); renderChat();
  toast('Conversa limpa. Os números continuam lá, infelizmente.');
};
$('#b-esquecer').onclick = () => {
  if (!confirm('Esquecer o que o conselheiro aprendeu sobre o seu jeito?')) return;
  E.memoria = []; salvar();
  toast('Esqueci tudo. Prazer, eu sou o conselheiro. 🦙');
};
document.querySelector('[data-aba="conversa"]').addEventListener('click', () => renderChat());

renderChat();

/* lembrete do dia: vencimentos de hoje, amanhã ou atrasados (id fixo para não duplicar entre aparelhos) */
function lembreteDoDia() {
  const id = 'lembrete-' + hojeISO();
  if (E.chat.some((m) => m.id === id)) return;
  const v = proximosVencimentos(1);
  if (!v.length) return;
  const linhas = v.map((x) => `• ${x.atrasada ? '⚠️ atrasada: ' : x.dias === 0 ? 'hoje: ' : 'amanhã: '}${x.nome}${x.valor != null ? ` (${brl(x.valor)})` : ''}`);
  E.chat.push({ id, de: 'ia', txt: `⏰ Lembrete do dia:\n${linhas.join('\n')}\n\nQuando pagar, me fala “paguei …” que eu risco da lista.`, quando: Date.now() });
  salvar();
}
window.lembreteDoDia = lembreteDoDia;
lembreteDoDia();
renderChat();

// ao salvar Ajustes com chave, testa na hora se a IA responde (para não descobrir só no chat)
$('#form-ajustes').addEventListener('submit', async () => {
  if (!E.ia.chave) return;
  try {
    E.ia.modeloAuto = '';
    modelosDaChave = null;
    const modelo = E.ia.modelo || await escolherModelo();
    toast(`✅ IA conectada (${modelo}). Pode conversar à vontade.`);
  } catch (e) {
    toast(`⚠️ ${MOTIVOS_IA[e.message] || 'A IA não respondeu' + (e.detalhe ? ` (${e.detalhe})` : '')}.`);
  }
});
