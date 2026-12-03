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
      return `Resumo de ${agora.toLocaleDateString('pt-BR', { month: 'long' })}:\n• Receita: ${d.renda ? brl(d.renda) : 'não informada'}\n• Salário: ${d.salarioMes ? brl(d.salarioMes) : 'não informado'}${d.extrasRecebidas + d.extrasPrevistas ? `\n• Outras entradas: ${brl(d.extrasRecebidas + d.extrasPrevistas)}${d.extrasPrevistas ? ` (${brl(d.extrasPrevistas)} previsto)` : ''}` : ''}\n• Fixos e orçamentos: ${brl(d.totalFixos)}\n• Dia a dia: ${brl(d.variaveis)}${d.totalDividas ? `\n• Parcelas: ${brl(d.totalDividas)}` : ''}\n• Sobra: ${d.renda ? brl(d.renda - d.total) : '—'}\n\n${c.txt}`;
    }
  }
}

/* ---------------- IA de verdade (Gemini, opcional) ---------------- */
const API = 'https://generativelanguage.googleapis.com/v1beta';

function contextoIA() {
  const d = dadosMes(mesDeHoje());
  const ultimos = [...E.lancamentos].slice(-15).map((l) =>
    `${l.id} | ${l.data} | ${brl(l.valor)} | ${l.cat} | ${l.desc || '-'}${l.cartao ? ' | cartão' : ''}`).join('\n');
  return [
    `Hoje é ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${hojeISO()}).`,
    `Salário líquido: ${E.salario ? brl(E.salario) : 'não informado'}. Meta de guardar: ${E.meta ? brl(E.meta) : 'não definida'}.`,
    `Gastos fixos deste mês:\n${d.fixos.map((f) => `- ${f.nome}: ${f.valorMes == null ? 'valor não definido' : brl(f.valorMes)}${f.gasto ? ` (lançado até agora: ${brl(f.gasto)})` : ''}${f.pago ? ' [pago]' : ''}`).join('\n')}`,
    `Totais do mês (antes das ações desta mensagem): fixos e orçamentos ${brl(d.totalFixos)}, dia a dia ${brl(d.variaveis)}, no cartão ${brl(d.noCartao)}, total ${brl(d.total)}, receita do mês (salário + todas as entradas) ${brl(d.renda)}${d.renda ? `, sobra ${brl(d.renda - d.total)}` : ''}.`,
    `Por categoria no mês: ${Object.entries(d.porCat).map(([k, v]) => `${k} ${brl(v)}`).join(', ') || 'nada ainda'}.`,
    `Últimos lançamentos (id | data | valor | categoria | descrição):\n${ultimos || 'nenhum'}`,
    `Entradas anotadas neste mês: ${dadosMes(mesDeHoje()).receitas.map((r) => `${r.desc} ${brl(r.valor)} em ${r.data}${r.prevista ? ' (previsto)' : ' (recebido)'}${r.salario ? ' [salário]' : ''}`).join('; ') || 'nenhuma'}.`,
    `Dívidas e parcelas:\n${(E.dividas || []).map((dv) => '- ' + Dividas.descrever(dv).replace(/\*\*/g, '')).join('\n') || 'nenhuma'}`,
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
- Definir o salário FIXO mensal (só quando ela disser quanto é o salário dela, ex.: "meu salário é 6500"): {"tipo":"salario","valor":6500}   Definir meta de guardar: {"tipo":"meta","valor":500}
- Apagar um lançamento: {"tipo":"apagar","id":"<id da lista>"}
- Dinheiro ENTRANDO, de qualquer fonte (entrou, caiu, recebi, pingou, vai entrar, me pagaram, Pix, vendi, reembolso, freela, 13º...): {"tipo":"receita","valor":1500,"descricao":"Freela","data":"AAAA-MM-DD","prevista":true,"salario":false}
  TUDO que ela disser que entrou vira "receita", nunca "salario". Se o dinheiro que entrou for o salário ou parte dele (adiantamento), use "salario":true (assim não soma em dobro com o salário cadastrado).
  "prevista" é true quando ainda não entrou (vai entrar, vão me pagar, dia futuro). Confirmar que uma prevista entrou: {"tipo":"receita_recebida","descricao":"Freela"}
  Atenção: receita NUNCA é gasto nem dívida. Dívida é só quando a pessoa deve ou parcelou algo. Na dúvida se é entrada ou saída, pergunte.
- Dívida parcelada (compra em X vezes, financiamento) ou atualizar uma existente pelo nome: {"tipo":"divida","nome":"Ar-condicionado","valorParcela":250,"totalParcelas":10,"parcelaAtual":3,"cartao":false,"dia":10}
  Dívida de valor único (empréstimo, dinheiro devido a alguém): {"tipo":"divida","nome":"Dívida com João","valorTotal":500}
  Compras parceladas vão para dívidas, não para "lancar". Se não souber em que parcela está, omita parcelaAtual (vale como 1ª parcela neste mês).
- Marcar a parcela deste mês como paga: {"tipo":"pagar_parcela","nome":"Ar-condicionado"}   Quitar dívida: {"tipo":"quitar","nome":"..."}
- Dia de vencimento de conta fixa ou dívida: {"tipo":"vencimento","nome":"Condomínio","dia":10}
Se ela citar um gasto sem valor, pergunte o valor e não registre. Nunca registre o mesmo gasto duas vezes.
Os totais abaixo são de ANTES das ações desta mensagem: considere suas ações ao responder.

Responda SOMENTE com JSON neste formato:
{"resposta":"texto para ela","acoes":[...],"memoria":["nota curta opcional"]}

DADOS ATUAIS
${contextoIA()}`;
}

async function escolherModelo() {
  const r = await fetch(`${API}/models?pageSize=100`, { headers: { 'x-goog-api-key': E.ia.chave } });
  if (!r.ok) throw new Error('chave');
  const { models = [] } = await r.json();
  const ok = models.filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')
    && /flash/.test(m.name) && !/(image|tts|audio|live|embedding|thinking)/.test(m.name));
  // prefere os estáveis e mais novos, sem "lite"
  const nota = (m) => (/-latest$/.test(m.name) ? 3 : 0) + (/preview|exp/.test(m.name) ? -2 : 0) + (/lite/.test(m.name) ? -1 : 0)
    + Number((m.name.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
  ok.sort((a, b) => nota(b) - nota(a));
  if (!ok.length) throw new Error('modelo');
  E.ia.modeloAuto = ok[0].name.replace(/^models\//, '');
  salvar();
  return E.ia.modeloAuto;
}

async function chamarGemini(texto, tentativa = 0) {
  const modelo = E.ia.modelo || E.ia.modeloAuto || 'gemini-flash-latest';
  const comNome = (m) => (m.de === 'eu' && m.autor ? `[${m.autor}] ${m.txt}` : m.txt);
  const historico = E.chat.slice(-13, -1).map((m) => ({ role: m.de === 'eu' ? 'user' : 'model', parts: [{ text: comNome(m) }] }));
  const corpo = {
    systemInstruction: { parts: [{ text: instrucoesIA() }] },
    contents: [...historico, { role: 'user', parts: [{ text: quemSou() ? `[${quemSou()}] ${texto}` : texto }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.8 },
  };
  const r = await fetch(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': E.ia.chave },
    body: JSON.stringify(corpo),
  });
  if ((r.status === 404 || r.status === 400) && !E.ia.modelo && tentativa === 0) {
    const erro = await r.text();
    if (r.status === 404 || /model/i.test(erro)) { await escolherModelo(); return chamarGemini(texto, 1); }
    throw new Error('http ' + r.status);
  }
  if (r.status === 429) throw new Error('limite');
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error('chave');
  if (!r.ok) throw new Error('http ' + r.status);
  const json = await r.json();
  const bruto = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  const limpo = bruto.replace(/^```(?:json)?\s*|\s*```$/g, '');
  try { return JSON.parse(limpo); } catch { return { resposta: bruto, acoes: [] }; }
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
          parcelaAtual: num(a.parcelaAtual), valorTotal: num(a.valorTotal), cartao: a.cartao, dia: num(a.dia) })
        : a.tipo === 'pagar_parcela' ? pagarParcelaDe(a.nome) : a.tipo === 'quitar' ? quitarDivida(a.nome) : definirVencimento(a.nome, Number(a.dia));
      feitos.push(r.txt.split('\n\n')[0]);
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
      const l = E.lancamentos.find((x) => x.id === a.id);
      if (l) { E.lancamentos = E.lancamentos.filter((x) => x !== l); feitos.push(`🗑️ Apagado: ${linhaLanc(l)}`); mexeu = true; }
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

/* ---------------- envio ---------------- */
async function enviar(texto) {
  texto = texto.trim();
  if (!texto || pensando) return;
  addMsg('eu', texto);
  let resposta;
  if (E.ia.chave && navigator.onLine !== false) {
    pensando = true; /* lembrete do dia: vencimentos de hoje, amanhã ou atrasados (id fixo para não duplicar entre aparelhos) */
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
    try {
      const r = await chamarGemini(texto);
      const { feitos, mexeu } = executarAcoesIA(r.acoes);
      aprender(r.memoria);
      resposta = String(r.resposta || '').trim() || 'Feito.';
      if (feitos.length) resposta += `\n\n${feitos.join('\n')}`;
      if (mexeu) resposta += `\n${statusMes()}`;
    } catch (e) {
      const motivo = {
        limite: 'A IA grátis bateu o limite por agora',
        chave: 'A chave da IA não funcionou (confere em Ajustes)',
        modelo: 'Não achei um modelo de IA disponível para essa chave',
      }[e.message] || 'Fiquei sem falar com a IA';
      resposta = `(${motivo}, então respondi no modo simples.)\n\n` + responderLocal(Interpretador.interpretar(texto, { fixos: E.fixos }));
    } finally {
      pensando = false;
    }
  } else {
    resposta = responderLocal(Interpretador.interpretar(texto, { fixos: E.fixos }));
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
