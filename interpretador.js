'use strict';

/* ============================================================
   Interpretador local: entende frases em português sem internet.
   Ex.: "gastei 50 no mercado no cartão", "uber 23,90 ontem",
        "paguei a luz 180", "meu salário é 6500", "quanto sobra?"
   Devolve uma lista de intenções; quem executa é o app.
   ============================================================ */

const Interpretador = (() => {
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

  // palavra-chave → categoria (ordem importa: a primeira que bater ganha)
  const PALAVRAS_CAT = [
    ['gasolina', ['gasolina', 'combustivel', 'etanol', 'alcool', 'diesel', 'posto', 'abasteci', 'abastecer', 'tanque']],
    ['mercado', ['mercado', 'supermercado', 'feira', 'hortifruti', 'sacolao', 'acougue', 'padaria', 'atacadao', 'assai', 'carrefour', 'compras do mes', 'mercadinho']],
    ['comida', ['ifood', 'delivery', 'lanche', 'pizza', 'hamburguer', 'burger', 'restaurante', 'almoco', 'jantar', 'cafe', 'sorvete', 'acai', 'bar', 'cerveja', 'chopp', 'marmita', 'sushi', 'pastel', 'comida', 'mcdonalds', 'bk', 'rappi']],
    ['transporte', ['uber', '99pop', '99 taxi', 'taxi', 'onibus', 'metro', 'estacionamento', 'pedagio', 'oficina', 'mecanico', 'pneu', 'lavagem', 'lava jato', 'passagem', 'transporte', 'ipva', 'multa']],
    ['saude', ['farmacia', 'remedio', 'medico', 'consulta', 'exame', 'dentista', 'drogaria', 'plano de saude', 'terapia', 'psicologo', 'academia', 'vitamina']],
    ['casa', ['casa', 'gas', 'botijao', 'limpeza', 'faxina', 'diarista', 'conserto', 'reforma', 'material de construcao', 'moveis', 'eletrodomestico', 'agua', 'aluguel']],
    ['lazer', ['cinema', 'show', 'viagem', 'passeio', 'festa', 'jogo', 'ingresso', 'balada', 'hotel', 'role', 'spotify', 'livro']],
    ['compras', ['roupa', 'sapato', 'tenis', 'shopee', 'shein', 'amazon', 'mercado livre', 'magalu', 'loja', 'presente', 'maquiagem', 'cosmetico', 'perfume', 'celular novo', 'eletronico', 'compra', 'comprei']],
  ];

  // apelidos para achar os gastos fixos pelo nome
  const APELIDOS_FIXOS = {
    condominio: ['condominio', 'condo'],
    energia: ['energia', 'luz', 'conta de luz', 'enel', 'cemig', 'light', 'copel', 'celesc', 'coelba', 'equatorial', 'neoenergia'],
    'internet do celular': ['internet do celular', 'plano do celular', 'conta do celular', 'celular', 'chip', 'dados moveis'],
    internet: ['internet', 'wifi', 'wi-fi', 'fibra', 'banda larga'],
    ia: ['ia', 'chatgpt', 'gpt', 'claude', 'gemini', 'inteligencia artificial'],
    netflix: ['netflix', 'youtube', 'streaming', 'youtube premium'],
    cartao: ['fatura', 'conta do cartao', 'fatura do cartao'],
  };

  const NUM = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(mil|k)?\b/;

  function lerNumero(m) {
    let s = m[1];
    if (/\.\d{3}/.test(s) && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    let n = Number(s);
    if (m[2]) n *= 1000;
    return Math.round(n * 100) / 100;
  }

  function temPalavra(texto, palavra) {
    return new RegExp(`(^|[^a-z0-9])${palavra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(texto);
  }

  // a palavra-chave mais longa vence ("mercado livre" é compras, não mercado)
  function acharCategoria(t) {
    let melhor = null;
    for (const [cat, palavras] of PALAVRAS_CAT) {
      for (const p of palavras) {
        if ((!melhor || p.length > melhor.tam) && temPalavra(t, p)) melhor = { cat, tam: p.length };
      }
    }
    return melhor && melhor.cat;
  }

  // procura um gasto fixo citado na frase
  function acharFixo(t, fixos) {
    let melhor = null;
    for (const f of fixos) {
      if (f.cat) continue; // orçamentos (mercado, gasolina) viram lançamentos normais
      const nome = norm(f.nome);
      const candidatos = f.cartao ? [] : [nome.split('(')[0].trim()];
      for (const [chave, apelidos] of Object.entries(APELIDOS_FIXOS)) {
        if (nome.startsWith(chave) || (chave === 'cartao' && f.cartao)) candidatos.push(...apelidos);
      }
      // "Internet" não pode pegar "internet do celular"
      if (nome.startsWith('internet') && !nome.includes('celular')) {
        if (/celular|chip|dados moveis/.test(t)) continue;
      }
      for (const c of candidatos) {
        if (c && temPalavra(t, c) && (!melhor || c.length > melhor.tam)) melhor = { fixo: f, tam: c.length };
      }
    }
    return melhor && melhor.fixo;
  }

  const DIAS_SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  // futuro = a frase fala de algo que ainda vai acontecer ("vai entrar dia 15", "na sexta")
  function acharData(t, hoje, futuro = false) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const sem = t.match(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/);
    if (/\banteontem\b/.test(t)) d.setDate(d.getDate() - 2);
    else if (/\bontem\b/.test(t)) d.setDate(d.getDate() - 1);
    else if (/\bdepois de amanha\b/.test(t)) d.setDate(d.getDate() + 2);
    else if (/\bamanha\b/.test(t)) d.setDate(d.getDate() + 1);
    else if (/\b(semana que vem|proxima semana)\b/.test(t) && !sem) d.setDate(d.getDate() + 7);
    else if (/\b(mes que vem|proximo mes)\b/.test(t) && !/\bdia \d/.test(t)) d.setMonth(d.getMonth() + 1, 1);
    else if (sem) {
      const alvo = DIAS_SEMANA.indexOf(sem[1]);
      let delta = alvo - d.getDay();
      if (futuro) { if (delta <= 0) delta += 7; } else if (delta > 0) delta -= 7;
      d.setDate(d.getDate() + delta);
    } else {
      const m = t.match(/\bdia (\d{1,2})\b/);
      if (m) {
        const dia = Number(m[1]);
        if (dia >= 1 && dia <= 31) {
          if (/\b(mes que vem|proximo mes)\b/.test(t)) d.setMonth(d.getMonth() + 1);
          else if (futuro && dia < d.getDate()) d.setMonth(d.getMonth() + 1);
          else if (!futuro && dia > d.getDate()) d.setMonth(d.getMonth() - 1);
          d.setDate(dia);
        }
      }
    }
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // palavras que não entram na descrição (comparadas sem acento)
  const FORA_DA_DESCRICAO = new Set(('eu gastei paguei comprei torrei foi foram deu saiu custou botei coloquei mais uns umas um uma '
    + 'de do da dos das no na nos nas em com pra pro para o a os as so agora hj hoje ontem anteontem amanha depois dia semana mes que vem proximo proxima '
    + 'cartao credito debito pix dinheiro parcelado parcelada via pelo pela mil k reais real conto contos pila pilas r$ '
    + 'vai vao vou ira iria deve devem entrar entra entrou entrando cair cai caiu receber recebi recebo recebemos receberei ganhei ganhar '
    + 'me nos pagar pagaram pagou pagam pago previsto prevista pingou depositou depositaram deram deu transferiu transferiram mandou mandaram reembolsaram estornaram entraram '
    + 'domingo segunda terca quarta quinta sexta sabado feira por').split(' '));
  function limparDescricao(original) {
    const palavras = String(original).split(/[\s,;:!?()]+/).filter((p) => {
      const n = norm(p).replace(/[^a-z0-9$]/g, '');
      return n && !/\d/.test(n) && !FORA_DA_DESCRICAO.has(n);
    });
    let s = palavras.join(' ').replace(/[^\p{L}\p{N}\s-]/gu, '').trim();
    if (s.length > 40) s = s.slice(0, 40).trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  /* ---------------- receitas (dinheiro entrando) ---------------- */
  const VERBO_RECEITA = /\b(recebi|recebo|receber|recebemos|vou receber|vamos receber|ganhei|entrou|entraram|entra|entrar|entrando|caiu|cair|cai|pingou|me pagou|me pagaram|me pagar|vao me pagar|vai me pagar|me pagam|me deve|me devem|me transferiu|me transferiram|transferiram|me mandou|me mandaram|me deu|me deram|depositou|depositaram|deposito|vendi|vender|reembolso|reembolsaram|estorno|estornaram|cashback|rendimento|rendeu|dividendos|renda extra|freela|bonus|bonificacao|adiantamento|decimo terceiro|13o|13 salario|ferias|plr|restituicao|pensao)\b/;
  // fala de dinheiro que JÁ entrou ou vai entrar (diferente de "meu salário é 5000")
  const RECEBIMENTO = /\b(entrou|entraram|entrando|caiu|cai hoje|recebi|recebemos|pingou|depositou|depositaram|me pagou|me pagaram|chegou|veio|vai entrar|vai cair|vou receber|vamos receber|adiantamento)\b/;
  const SALARIO = /\b(salario|adiantamento|holerite|contracheque)\b/;
  const FUTURO = /\b(vai|vao|vou|vamos|ira|irao|deve|devem|previsto|prevista|amanha|semana que vem|proxima semana|mes que vem|proximo mes|receber|cair|entrar|me pagar)\b/;

  function interpretarReceita(t, original, hoje) {
    if (!VERBO_RECEITA.test(t)) return null;
    // "me deve" é dinheiro a receber; "eu devo" é dívida (tratado em outro lugar)
    if (/\b(devo|devendo)\b/.test(t) && !/\bme dev/.test(t)) return null;
    const m = t.match(NUM);
    if (!m) return null;
    const futuro = FUTURO.test(t) || /\bme dev/.test(t);
    const data = acharData(t, hoje, futuro);
    const hojeIso = acharData('', hoje);
    // "de onde": o que vem depois de do/da/de/com (ou a frase limpa)
    const decimo = /\b(13o|13|decimo terceiro)\b/.test(t);
    let desc = decimo ? '13º salário' : limparDescricao(original);
    if (/\bvendi\b/.test(t) && desc && !/^venda/i.test(desc)) desc = 'Venda: ' + desc.replace(/^vendi\s*/i, '');
    const salario = !decimo && SALARIO.test(t);
    if (salario && !/salario|adiantamento/i.test(norm(desc))) desc = 'Salário' + (desc ? ` (${desc})` : '');
    const r = { tipo: 'receita', valor: lerNumero(m), desc: desc || 'Entrada', data, prevista: futuro || data > hojeIso };
    if (salario) r.salario = true;
    return r;
  }

  // separa "mercado 200 e gasolina 100" em dois pedaços
  function quebrar(texto) {
    return texto
      .split(/\n|;|\s+e\s+(?=[^\d]*\d)|,\s+(?=[^\d,]*[a-zà-ú][^\d,]*\d)|\s+\+\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
  }


  /* ---------------- dívidas e parcelas ---------------- */
  const PALAVRAS_DIVIDA = /\b(parcelas?|parcelei|parcelado|parcelada|estou|esta|to|ja|faltam|falta|vezes|devo|devendo|divida|dividas|emprestimo|emprestado|peguei|total|valor|comprei|ainda|tenho|minha|meu|cada|sobra|restam|resta|com|pro|pra|para|ao|em|na|no|de|do|da|o|a|e|um|uma|vence|todo|dia)\b/g;

  // nome da dívida a partir da frase original (mantém os acentos)
  const FORA_DO_NOME = new Set(['cartao', 'credito', 'debito', 'pix', 'x', 'mil', 'k', 'reais', 'real', 'conto', 'contos', 'r$', 'pelo', 'pela']);
  function nomeDivida(original) {
    const palavras = String(original).split(/[\s,;:!?()]+/).filter((p) => {
      const n = norm(p).replace(/[^a-z0-9$]/g, '');
      if (!n || /\d/.test(n)) return false;
      PALAVRAS_DIVIDA.lastIndex = 0;
      return !FORA_DO_NOME.has(n) && !new RegExp(`^(${PALAVRAS_DIVIDA.source.slice(3, -3)})$`).test(n);
    });
    const s = palavras.join(' ').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().slice(0, 40);
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function interpretarDivida(t, original = t) {
    let m;
    // "condomínio vence dia 10"
    if ((m = t.match(/^(?:o |a )?(.+?)\s+vence\s+(?:todo\s+)?(?:dia\s+)?(\d{1,2})\b/)) && !/\d/.test(m[1])) {
      return { tipo: 'vencimento', nome: m[1].replace(/\b(conta|boleto)\s+(d[oa]\s+)?/, '').trim(), dia: Number(m[2]) };
    }
    // "quitei o ar condicionado"
    if ((m = t.match(/\b(?:quitei|terminei de pagar|acabei de pagar|liquidei)\s+(?:a |o )?(?:divida\s+(?:d[oa]\s+|com\s+(?:o |a )?)?)?(.+)$/)) && !/\d{2,}/.test(m[1])) {
      return { tipo: 'quitar', nome: nomeDivida(original.slice(-m[1].length)) || m[1] };
    }
    // "paguei a parcela do ar condicionado"
    if ((m = t.match(/\bpaguei\s+(?:a\s+)?(?:\d{1,3}\S*\s+)?parcela\s+(?:\d{1,3}\s+)?(?:de\s+\d{1,3}\s+)?(?:d[oa]s?\s+)?([a-z].*)$/)) && !/\d[\d.,]*\s*(reais|$)/.test(m[1])) {
      return { tipo: 'pagarParcela', nome: nomeDivida(original.slice(-m[1].length)) || m[1] };
    }

    const X = t.match(/\b(\d{1,3})\s*x\s*(?:de\s*)?(?:r\$\s*)?(\d[\d.,]*)?/);
    const PARC = t.match(/\bparcelas?\s*(\d{1,3})\s*(?:de|\/)\s*(\d{1,3})\b/)
      || t.match(/\b(\d{1,3})\s*\/\s*(\d{1,3})\b(?=\s*(?:de\s*)?(?:r\$\s*)?\d)/); // "4/12 de 199,90"
    const NA = t.match(/\bna\s*(\d{1,3})\s*(?:a|o|ª|º)?\s*(?:parcela\s*)?(?:de|\/)\s*(\d{1,3})\b(?!\s*(?:reais|mil|,\d))/);
    const QTD = t.match(/\b(\d{1,3})\s*parcelas\s*(?:de\s*(?:r\$\s*)?(\d[\d.,]*))?/);
    const FALTAM = t.match(/\b(?:falta|faltam|restam|resta)\s*(\d{1,3})\s*parcelas?/);
    const PARCELA_N = t.match(/\b(?:parcela|na)\s*(\d{1,3})\s*(?:a|o|ª|º)?\b(?!\s*(?:de|\/|x|reais|mil|[.,]\d))/);
    const DEVO = /\b(devo|to devendo|estou devendo|peguei emprestado|emprestimo|divida de)\b/.test(t);
    if (!X && !PARC && !NA && !QTD && !FALTAM && !DEVO && !(PARCELA_N && /\bparcela\b/.test(t))) return null;

    // valor em dinheiro: o número que sobra depois de tirar as contagens
    let resto = t;
    for (const c of [PARC, NA, FALTAM]) if (c) resto = resto.replace(c[0], ' ');
    if (X) resto = resto.replace(X[0], ' ');
    if (QTD) resto = resto.replace(QTD[0], ' ');
    if (PARCELA_N && !PARC && !NA) resto = resto.replace(PARCELA_N[0], ' ');
    resto = resto.replace(/\bdia\s*\d{1,2}\b/, ' ');
    const numResto = resto.match(NUM);
    const valorSolto = numResto ? lerNumero(numResto) : null;
    const lerTxt = (s) => lerNumero(s.match(NUM));

    const d = { tipo: 'divida', cartao: /\b(cartao|credito)\b/.test(t) && !/\b(debito|pix|boleto)\b/.test(t) };
    const dia = t.match(/\bvence\s+(?:todo\s+)?dia\s+(\d{1,2})\b/);
    if (dia) d.dia = Number(dia[1]);

    d.totalParcelas = Number((PARC && PARC[2]) || (NA && NA[2]) || (X && X[1]) || (QTD && QTD[1]) || 0) || null;
    d.parcelaAtual = Number((PARC && PARC[1]) || (NA && NA[1]) || 0) || null;
    if (FALTAM) {
      const faltam = Number(FALTAM[1]);
      if (d.totalParcelas && !d.parcelaAtual) d.parcelaAtual = d.totalParcelas - faltam + 1;
      if (!d.totalParcelas) { d.totalParcelas = faltam; d.parcelaAtual = 1; }
    }
    if (!d.parcelaAtual && PARCELA_N && /\bparcela\b/.test(t)) d.parcelaAtual = Number(PARCELA_N[1]);

    if (X && X[2]) d.valorParcela = lerTxt(X[2]);
    else if (QTD && QTD[2]) d.valorParcela = lerTxt(QTD[2]);
    else if (valorSolto) {
      const ehTotal = /\b(total|ao todo|no total)\b/.test(t) || (d.totalParcelas && /\bem\s*\d{1,3}\s*(x|vezes|parcelas)\b/.test(t));
      if (!d.totalParcelas && DEVO) d.valorTotal = valorSolto;
      else if (ehTotal) d.valorTotal = valorSolto;
      else d.valorParcela = valorSolto;
    }
    if (d.parcelaAtual && d.totalParcelas && d.parcelaAtual > d.totalParcelas) d.parcelaAtual = d.totalParcelas;

    // nome: "pro joão" em empréstimos, senão o que sobrar da frase
    const credor = DEVO && original.toLowerCase().match(/\s(?:pro|pra|para o|para a|ao|com o|com a|com)\s+([^\d]{2,30})$/);
    const quem = credor && credor[1].trim().replace(/^(minha|meu)\s+/, '');
    d.nome = (quem ? 'Dívida com ' + quem.charAt(0).toUpperCase() + quem.slice(1) : nomeDivida(original)) || '';
    for (const k of Object.keys(d)) if (d[k] == null) delete d[k];
    return d;
  }

  /* ---------------- apagar e zerar ---------------- */
  const VERBO_APAGAR = /^(?:(?:por favor|pf|pode|quero|preciso)\s+)?(?:(?:apagar|zerar|limpar|remover|tirar|excluir|deletar)\s+|(apaga|apague|zera|zere|limpa|limpe|remove|remova|tira|tire|exclui|exclua|deleta|delete|desconsidera|desconsidere)\b\s*)/;
  const PALAVRAS_FORA_APAGAR = new Set('o a os as do da dos das de no na nos nas um uma esse essa este esta aquele aquela meu minha lancamento lancamentos gasto gastos item valor que eu lancei anotei coloquei por favor pf pode da lista toda todo todas todos tudo mes deste desse este ultimo ultima hoje ontem anteontem reais real r$'.split(' '));

  function interpretarApagar(t, hoje) {
    const m = t.match(VERBO_APAGAR);
    if (!m) return null;
    const resto = t.slice(m[0].length).trim();
    // "apaga o último" continua sendo desfazer
    if (/^(o |a )?(ultim[oa]|isso|esse|essa)( lancamento| gasto)?$/.test(resto)) return null;
    if (/\b(conversa|chat|historico)\b/.test(resto)) return null;
    const zera = /^(zera|zere|zerar|limpa|limpe|limpar)/.test(m[0].replace(/^(por favor|pf|pode|quero|preciso)\s+/, ''));
    const tudo = zera || /\b(tod[oa]s?|tudo)\b/.test(resto);
    let alvo = null;
    if (/\b(receitas?|entradas?|renda|ganhos?)\b/.test(resto)) alvo = 'receitas';
    else if (/\b(dividas?|parcelas?|parcelamentos?)\b/.test(resto)) alvo = 'dividas';
    else if (/\b(fixos?|fixas?|contas? fixas?)\b/.test(resto)) alvo = 'fixos';
    else if (/\b(gastos?|lancamentos?|despesas?)\b/.test(resto)) alvo = 'lancamentos';
    const cat = acharCategoria(resto);
    const mes = /\b(mes passado|ultimo mes)\b/.test(resto)
      ? `${new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).getFullYear()}-${String(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).getMonth() + 1).padStart(2, '0')}` : undefined;
    if (tudo && (alvo === 'receitas' || alvo === 'dividas' || alvo === 'lancamentos' || (cat && alvo !== 'fixos'))) {
      return { tipo: 'apagarTudo', alvo: alvo || 'lancamentos', cat: alvo && alvo !== 'lancamentos' ? undefined : cat || undefined, mes };
    }
    const num = resto.match(NUM);
    const temData = /\b(hoje|ontem|anteontem|dia \d{1,2}|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(resto);
    const limpo = resto.replace(/\b(receitas?|entradas?|dividas?|parcelas?|fixos?|fixas?|contas?)\b/g, ' ');
    const palavras = limpo.split(/[^a-z0-9]+/).filter((w) => w && !/\d/.test(w) && !PALAVRAS_FORA_APAGAR.has(w) && w.length > 1)
      .filter((w) => !['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo', 'dia'].includes(w));
    if (!palavras.length && !num && !cat) return null;
    const r = { tipo: 'apagar', alvo, palavras, data: temData ? acharData(resto, hoje) : undefined };
    if (num) r.valor = lerNumero(num);
    if (cat && !palavras.some((w) => w.length > 2)) r.cat = cat; else if (cat) r.cat = cat;
    for (const k of Object.keys(r)) if (r[k] === undefined || r[k] === null) delete r[k];
    return r;
  }

  /**
   * @param {string} texto    o que a pessoa escreveu
   * @param {object} ctx      { fixos, hoje: Date }
   * @returns {Array} intenções
   */
  function interpretar(texto, ctx) {
    const hoje = ctx.hoje || new Date();
    const t = norm(texto);
    if (!t) return [];

    // salário
    // ("meu salário é 6500", "ganho 5000 por mês"; já "caiu 450 do salário" é receita do mês)
    if (/(salario|ganho|recebo)/.test(t) && !/\?/.test(t) && !/quanto/.test(t) && !RECEBIMENTO.test(t)) {
      const m = t.match(NUM);
      if (m && (/salario/.test(t) || /\b(ganho|recebo)\b.*\b(por mes|mensal|todo mes)\b/.test(t)) && !/\b(extra|freela|bonus|decimo|13)\b/.test(t)) {
        return [{ tipo: 'salario', valor: lerNumero(m) }];
      }
    }
    // meta de guardar
    if (/\bmeta\b/.test(t) && /guard|poupar|economiz|juntar|meta/.test(t)) {
      const m = t.match(NUM);
      if (m) return [{ tipo: 'meta', valor: lerNumero(m) }];
    }
    // receitas: "vai entrar 1500 do freela", "recebi 200 do João", "vendi o sofá por 800"
    if (!/\?$/.test(t) && !/^(quanto|qual|quais|como)/.test(t)) {
      const rec = interpretarReceita(t, texto.trim(), hoje);
      if (rec) return [rec];
    }
    // "caiu o freela" / "recebi o freela" (sem valor): confirma uma entrada prevista
    if (/^(ja )?(caiu|entrou|recebi|chegou|pingou)\b/.test(t) && !/\d/.test(t)) {
      return [{ tipo: 'receitaRecebida', desc: texto.trim().replace(/^(j[aá]\s+)?(caiu|entrou|recebi|chegou|pingou)\s+(o|a|os|as|meu|minha)?\s*/i, '') }];
    }

    // nova conta fixa: "adiciona conta fixa academia 120", "nova conta fixa: escola 900"
    if (/^(adiciona|adicionar|adicione|cria|criar|crie|nova|novo|inclui|incluir|inclua|cadastra|cadastrar|cadastre|coloca|coloque)\b/.test(t) && /\b(conta fixa|contas fixas|fixo|fixa|gasto fixo)\b/.test(t)) {
      const num = t.match(NUM);
      const nome = texto.trim().replace(/^\S+\s+/, '').replace(/\b(uma|um|a|o|nova|novo|conta fixa|contas fixas|gasto fixo|fixo|fixa|nos|nas|aos|de|com|valor|por mes|por mês|mensal|todo mes|todo mês|r\$)\b/gi, ' ')
        .replace(/\d[\d.,]*\s*(reais)?/g, ' ').replace(/[:;,]/g, ' ').replace(/\s+/g, ' ').trim();
      if (nome) return [{ tipo: 'novoFixo', nome: nome.charAt(0).toUpperCase() + nome.slice(1), valor: num ? lerNumero(num) : null }];
    }

    // apagar / zerar: "zera toda a receita", "apaga o ifood de ontem", "tira o freela da receita"
    const ap = interpretarApagar(t, hoje);
    if (ap) return [ap];

    // desfazer
    if (/\b(apaga|apague|desfaz|desfaca|cancela|cancele|remove|tira|exclui)\b/.test(t) && /(ultimo|ultima|isso|esse|essa|lancamento)/.test(t)) {
      return [{ tipo: 'desfazer' }];
    }
    // ajuda
    if (/^(ajuda|help|como (te )?uso|o que (voce )?(sabe|faz)|comandos)\??$/.test(t)) return [{ tipo: 'ajuda' }];

    // atalhos sem ponto de interrogação
    if (/^(minhas )?(dividas|parcelas)$/.test(t)) return [{ tipo: 'consulta', sobre: 'dividas' }];

    // "paguei o condomínio" (sem valor): marca a conta fixa ou a parcela como paga
    if (/^(ja )?paguei\b/.test(t) && !/\d/.test(t)) {
      const fixo = acharFixo(t, ctx.fixos || []);
      if (fixo) return [{ tipo: 'fixo', id: fixo.id, nome: fixo.nome, valor: null, pago: true }];
      const resto = texto.trim().replace(/^(j[aá]\s+)?paguei\s+(a\s+|o\s+)?(parcela\s+)?(d[oa]s?\s+)?/i, '');
      if (resto) return [{ tipo: 'pagarParcela', nome: resto }];
    }

    // dívidas e parcelas (antes de virar gasto comum)
    const ehPerguntaDivida = /\?$/.test(t) || /^(quanto|qual|quais|como|onde)/.test(t);
    if (!ehPerguntaDivida) {
      const div = interpretarDivida(t, texto.trim());
      if (div) return [div];
    }

    // perguntas
    const ehPergunta = /\?$/.test(t) || /^(quanto|qual|como|onde|me (mostra|da|fala)|resumo|mostra)/.test(t) || /\b(resumo|extrato|balanco)\b/.test(t);
    if (ehPergunta && !/\b(gastei|paguei|comprei)\b.*\d/.test(t)) {
      if (/(devo|divida|dividas|parcela|parcelas|emprestimo)/.test(t) && !/\d/.test(t) && !/me dev/.test(t)) return [{ tipo: 'consulta', sobre: 'dividas' }];
      if (/(entrar|entrou|entrada|receb|receita|ganhei|renda|me dev)/.test(t)) return [{ tipo: 'consulta', sobre: 'receitas' }];
      if (/(vence|vencimento|vencendo)/.test(t)) return [{ tipo: 'consulta', sobre: 'vencimentos' }];
      if (/(fixo|fixa|conta|boleto)/.test(t) && /(pag|falta|pendente|aberto)/.test(t)) return [{ tipo: 'consulta', sobre: 'pendentes' }];
      if (/(sobra|sobrou|resta|restou|livre|posso gastar|ainda tenho|falta)/.test(t)) return [{ tipo: 'consulta', sobre: 'sobra' }];
      const cat = acharCategoria(t);
      if (cat) return [{ tipo: 'consulta', sobre: 'categoria', cat }];
      if (/(cartao|fatura)/.test(t)) return [{ tipo: 'consulta', sobre: 'cartao' }];
      if (/(onde|maior|mais gast|vilao|culpa)/.test(t)) return [{ tipo: 'consulta', sobre: 'ranking' }];
      if (/(hoje)/.test(t)) return [{ tipo: 'consulta', sobre: 'hoje' }];
      return [{ tipo: 'consulta', sobre: 'resumo' }];
    }

    // lançamentos (um ou vários)
    const intencoes = [];
    for (const pedaco of quebrar(texto)) {
      const p = norm(pedaco);
      const m = p.match(NUM);
      if (!m) continue;
      const valor = lerNumero(m);
      if (!(valor > 0)) continue;
      const fixo = acharFixo(p, ctx.fixos || []);
      const catDaFrase = acharCategoria(p);
      if (fixo && (!catDaFrase || /\b(paguei|pago|veio|chegou|conta|boleto|fatura|mensalidade)\b/.test(p))) {
        intencoes.push({ tipo: 'fixo', id: fixo.id, nome: fixo.nome, valor, pago: /\b(paguei|pago|paga|quitei)\b/.test(p) });
        continue;
      }
      const cartao = /\b(cartao|credito|parcel)/.test(p) && !/\b(debito|pix|dinheiro)\b/.test(p);
      intencoes.push({
        tipo: 'lancar',
        valor,
        cat: acharCategoria(p) || 'outros',
        desc: limparDescricao(pedaco),
        data: acharData(p, hoje),
        cartao,
      });
    }
    if (intencoes.length) {
      // "no cartão" dito só no fim vale para todos: "mercado 200 e farmácia 50 no cartão"
      if (/\b(cartao|credito)\b/.test(t) && intencoes.filter((i) => i.tipo === 'lancar').every((i) => !i.cartao)) {
        const ultimo = norm(quebrar(texto).at(-1));
        if (/\b(cartao|credito)\b/.test(ultimo)) intencoes.forEach((i) => { if (i.tipo === 'lancar') i.cartao = true; });
      }
      return intencoes;
    }
    return [{ tipo: 'naoEntendi' }];
  }

  return { interpretar, norm, acharCategoria, interpretarDivida, acharFixo, interpretarReceita, interpretarApagar };
})();

if (typeof module !== 'undefined') module.exports = Interpretador;
