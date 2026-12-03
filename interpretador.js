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

  function acharData(t, hoje) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    if (/\banteontem\b/.test(t)) d.setDate(d.getDate() - 2);
    else if (/\bontem\b/.test(t)) d.setDate(d.getDate() - 1);
    else {
      const m = t.match(/\bdia (\d{1,2})\b/);
      if (m) {
        const dia = Number(m[1]);
        if (dia >= 1 && dia <= 31) {
          if (dia > d.getDate()) d.setMonth(d.getMonth() - 1);
          d.setDate(dia);
        }
      }
    }
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function limparDescricao(original) {
    let s = original
      .replace(/\b(hoje|ontem|anteontem|dia \d{1,2})\b/gi, ' ')
      .replace(/(?:r\$\s*)?\d[\d.,]*\s*(mil|k|reais|real|conto|contos|pila|pilas)?/gi, ' ')
      .replace(/\b(no|na|pelo|pela|com o|com a|via)?\s*(cart[aã]o( de cr[eé]dito)?|cr[eé]dito|d[eé]bito|pix|dinheiro|parcelad[oa])\b/gi, ' ')
      .replace(/\b(eu|gastei|paguei|comprei|torrei|foi|foram|deu|saiu|custou|botei|coloquei|mais|uns|umas|um|uma|de|do|da|dos|das|no|na|nos|nas|em|com|pra|para|o|a|os|as|so|só|agora|hj)\b/gi, ' ')
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (s.length > 40) s = s.slice(0, 40).trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  // separa "mercado 200 e gasolina 100" em dois pedaços
  function quebrar(texto) {
    return texto
      .split(/\n|;|\s+e\s+(?=[^\d]*\d)|,\s+(?=[^\d,]*[a-zà-ú][^\d,]*\d)|\s+\+\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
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
    if (/(salario|ganho|recebo|caiu|cai na conta)/.test(t) && !/\?/.test(t) && !/quanto/.test(t)) {
      const m = t.match(NUM);
      if (m && /salario|ganho|recebo/.test(t)) return [{ tipo: 'salario', valor: lerNumero(m) }];
    }
    // meta de guardar
    if (/\bmeta\b/.test(t) && /guard|poupar|economiz|juntar|meta/.test(t)) {
      const m = t.match(NUM);
      if (m) return [{ tipo: 'meta', valor: lerNumero(m) }];
    }
    // desfazer
    if (/\b(apaga|apague|desfaz|desfaca|cancela|cancele|remove|tira|exclui)\b/.test(t) && /(ultimo|ultima|isso|esse|essa|lancamento)/.test(t)) {
      return [{ tipo: 'desfazer' }];
    }
    // ajuda
    if (/^(ajuda|help|como (te )?uso|o que (voce )?(sabe|faz)|comandos)\??$/.test(t)) return [{ tipo: 'ajuda' }];

    // perguntas
    const ehPergunta = /\?$/.test(t) || /^(quanto|qual|como|onde|me (mostra|da|fala)|resumo|mostra)/.test(t) || /\b(resumo|extrato|balanco)\b/.test(t);
    if (ehPergunta && !/\b(gastei|paguei|comprei)\b.*\d/.test(t)) {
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

  return { interpretar, norm, acharCategoria };
})();

if (typeof module !== 'undefined') module.exports = Interpretador;
