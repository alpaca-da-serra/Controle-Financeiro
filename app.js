'use strict';

/* ============================================================
   Controle Financeiro: gastos da casa com conselheiro sincerão.
   Tudo fica salvo no próprio aparelho (localStorage).
   ============================================================ */

const CHAVE = 'grana-da-casa-v1';

const CATEGORIAS = [
  { id: 'mercado', nome: 'Mercado', emoji: '🛒' },
  { id: 'gasolina', nome: 'Gasolina', emoji: '⛽' },
  { id: 'comida', nome: 'Comer fora', emoji: '🍔' },
  { id: 'transporte', nome: 'Transporte', emoji: '🚗' },
  { id: 'casa', nome: 'Casa', emoji: '🏠' },
  { id: 'saude', nome: 'Saúde', emoji: '💊' },
  { id: 'lazer', nome: 'Lazer', emoji: '🎉' },
  { id: 'compras', nome: 'Compras', emoji: '🛍️' },
  { id: 'outros', nome: 'Outros', emoji: '📦' },
];

// Gastos fixos iniciais (null = ainda não informado)
const FIXOS_INICIAIS = [
  { nome: 'Condomínio', valor: null },
  { nome: 'Mercado (orçamento)', valor: null, cat: 'mercado' },
  { nome: 'Internet', valor: null },
  { nome: 'Energia', valor: null },
  { nome: 'IA', valor: null },
  { nome: 'Netflix + YouTube Premium', valor: null },
  { nome: 'Gasolina (média)', valor: 850, cat: 'gasolina' },
  { nome: 'Cartão de crédito (fatura média)', valor: 2500, cartao: true },
  { nome: 'Internet do celular', valor: 150 },
];

/* ---------------- utilidades ---------------- */
const $ = (s) => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const brl = (n) => (n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const hojeISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const chaveMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
function lerValor(txt) {
  if (txt == null) return null;
  let s = String(txt).trim().replace(/[R$\s]/g, '');
  if (!s) return null;
  // aceita "1.234,56", "1234,56" e "1234.56"
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- estado ---------------- */
function estadoInicial() {
  return {
    versao: 1,
    salario: null,
    meta: null,
    tom: 'sincero',
    fixos: FIXOS_INICIAIS.map((f, ordem) => ({ id: uid(), ordem, ...f })),
    meses: {},        // { 'AAAA-MM': { valores: {idFixo: n}, pagos: {idFixo: true} } }
    lancamentos: [],  // { id, data:'AAAA-MM-DD', valor, cat, desc, cartao }
    chat: [],         // { de: 'eu'|'ia', txt, quando }
    memoria: [],      // o que o conselheiro aprendeu sobre o seu jeito
    ia: { chave: '', modelo: '' },
    dividas: [],      // parcelas e dívidas (ver dividas.js)
    receitas: [],     // { id, data, valor, desc, prevista } dinheiro entrando além do salário
  };
}
let E;
try { E = JSON.parse(localStorage.getItem(CHAVE)) || estadoInicial(); }
catch { E = estadoInicial(); }
// completa dados salvos por versões antigas do app
function migrar() {
  const base = estadoInicial();
  for (const k of ['chat', 'memoria', 'ia', 'dividas', 'receitas']) if (E[k] == null) E[k] = base[k];
  for (const f of E.fixos) {
    if (f.cat || f.cartao) continue;
    if (/^mercado/i.test(f.nome)) f.cat = 'mercado';
    else if (/^gasolina/i.test(f.nome)) f.cat = 'gasolina';
  }
}
migrar();
const salvar = () => {
  localStorage.setItem(CHAVE, JSON.stringify(E));
  if (window.aoSalvar) window.aoSalvar(); // envia para a nuvem quando o login estiver ativo
};
const quemSou = () => (window.usuario && window.usuario.nome) || '';

let mesAtual = new Date();
mesAtual.setDate(1);
let catSelecionada = 'mercado';

/* ---------------- cálculos ---------------- */
function dadosMes(chave) {
  const m = E.meses[chave] || { valores: {}, pagos: {} };
  const lanc = E.lancamentos.filter((l) => l.data.startsWith(chave));
  const fixos = E.fixos.map((f) => {
    const v = chave in E.meses && f.id in m.valores ? m.valores[f.id] : f.valor;
    return { ...f, valorMes: v, pago: !!m.pagos[f.id] };
  });
  const noCartao = lanc.filter((l) => l.cartao).reduce((s, l) => s + l.valor, 0);
  const foraCartao = lanc.filter((l) => !l.cartao).reduce((s, l) => s + l.valor, 0);
  // gastos fora do cartão por categoria (para os orçamentos como mercado e gasolina)
  const gastoCat = {};
  for (const l of lanc) if (!l.cartao) gastoCat[l.cat] = (gastoCat[l.cat] || 0) + l.valor;
  const catsOrcamento = new Set(fixos.filter((f) => f.cat).map((f) => f.cat));
  const div = Dividas.doMes(chave);
  let totalFixos = 0;
  let pendentes = 0;
  for (const f of fixos) {
    // parcelas de dívidas no cartão também estão dentro da fatura
    f.gasto = f.cartao ? noCartao + div.noCartaoMes : f.cat ? gastoCat[f.cat] || 0 : null;
    if (f.valorMes == null) {
      pendentes++;
      if (f.cat) totalFixos += f.gasto;
      continue;
    }
    // Cartão e orçamentos: conta o maior entre o valor previsto e o que já foi lançado
    totalFixos += f.gasto != null ? Math.max(f.valorMes, f.gasto) : f.valorMes;
  }
  const temFixoCartao = fixos.some((f) => f.cartao && f.valorMes != null);
  // Compras no cartão já estão “dentro” da fatura; só contam à parte se não houver fixo de cartão
  const variaveis = lanc.filter((l) => !l.cartao && !catsOrcamento.has(l.cat)).reduce((s, l) => s + l.valor, 0)
    + (temFixoCartao ? 0 : noCartao + div.noCartaoMes);
  const totalDividas = div.totalMes; // parcelas fora do cartão
  const total = totalFixos + variaveis + totalDividas;
  const porCat = {};
  for (const l of lanc) porCat[l.cat] = (porCat[l.cat] || 0) + l.valor;
  // receita do mês: salário + tudo o que entrou ou vai entrar (as previstas contam, mas aparecem separadas)
  const receitas = (E.receitas || []).filter((r) => r.data.startsWith(chave)).sort((a, b) => a.data.localeCompare(b.data));
  const soma = (lista) => lista.reduce((s, r) => s + r.valor, 0);
  const extras = receitas.filter((r) => !r.salario);
  const extrasRecebidas = soma(extras.filter((r) => !r.prevista));
  const extrasPrevistas = soma(extras.filter((r) => r.prevista));
  // entradas marcadas como salário (ex.: "caiu o salário", adiantamento) não somam em dobro:
  // o salário do mês é o maior entre o cadastrado e o que já foi anotado como salário
  const salarioAnotado = soma(receitas.filter((r) => r.salario));
  const salarioMes = Math.max(E.salario || 0, salarioAnotado);
  const renda = salarioMes + extrasRecebidas + extrasPrevistas;
  return { receitas, extrasRecebidas, extrasPrevistas, salarioMes, salarioAnotado, renda, fixos, lanc, noCartao, foraCartao, totalFixos, variaveis, totalDividas, div, total, pendentes, porCat };
}

/* ---------------- o conselheiro ---------------- */
const FALAS = {
  semSalario: {
    carinho: ['Oi! Antes de tudo: quanto cai na sua conta por mês? Vai em Ajustes e me conta, prometo não julgar (muito).'],
    sincero: ['Eu sou bom, mas não sou vidente. Coloca seu salário em Ajustes para eu saber o tamanho do estrago.'],
    'sem-filtro': ['Sem salário cadastrado eu tô dirigindo de olho fechado. Ajustes, agora. Eu espero.'],
  },
  tranquilo: {
    carinho: ['Tá tudo sob controle. Orgulho! Continua assim que o você do futuro agradece.', 'Mês tranquilo até agora. Respira, mas não relaxa demais, viu?'],
    sincero: ['Até aqui, tudo nos conformes. Não é hora de comemorar comprando coisa, hein.', 'Mês saudável. Se sobrar, guarda antes de “aparecer uma oportunidade”.'],
    'sem-filtro': ['Tá indo bem. Estranho. Vou ficar de olho mesmo assim.', 'Números bonitos. Não estraga tudo no fim de semana.'],
  },
  atencao: {
    carinho: ['Já foi mais da metade do que entra. Nada de pânico, mas bora segurar o ritmo, combinado?'],
    sincero: ['Passou da metade do que entra. A partir daqui cada “só um lanchinho” conta.', 'Metade do dinheiro já tem dono. A outra metade quer muito ter também.'],
    'sem-filtro': ['Metade do que entra evaporou. Pergunta sincera: precisava mesmo?'],
  },
  alerta: {
    carinho: ['Ei, já tá em {pct} do que entra. Vamos dar uma pausa nos gastos extras? Eu sei que você consegue.'],
    sincero: ['{pct} do que entra comprometido. Sinal amarelo piscando. Corta delivery e compra por impulso até o mês virar.', 'Faltam {sobra} até o fundo do poço. Hora de modo econômico.'],
    'sem-filtro': ['{pct} do que entra. Seu cartão tá pedindo arrego. Fecha o app de compras. Agora.'],
  },
  limite: {
    carinho: ['Chegamos bem pertinho do limite ({pct}). Daqui até o fim do mês, só o essencial, tá? Tô contigo.'],
    sincero: ['{pct} do que entra. Isso aqui não é mais alerta, é sirene. Só o essencial até o próximo pagamento.'],
    'sem-filtro': ['{pct}. Eu não vou nem fazer piada. Para tudo que não for comida, remédio e conta.'],
  },
  estourou: {
    carinho: ['O mês fechou no vermelho em {falta}. Respira. Vamos olhar juntos onde dá para cortar no próximo?'],
    sincero: ['Estourou em {falta}. Isso vira juros, e juros não têm coração. Olha a aba Mês e escolhe o que cortar.', 'Você está gastando {falta} a mais do que ganha. Ou aumenta a renda, ou diminui a festa.'],
    'sem-filtro': ['Gastou {falta} a mais do que ganha. Não é falta de dinheiro, é excesso de “mereço”. Bora resolver.'],
  },
};

const REACOES = {
  gasolina: ['Gasolina anotada. Dá para juntar os trajetos da semana?', 'Tanque cheio, bolso mais leve. Anotado.'],
  mercado: ['Mercado é necessário. Só confere se não entrou chocolate “de brinde”.', 'Comida em casa: a decisão mais rica que existe.'],
  comida: ['Delivery de novo? O fogão tá se sentindo abandonado.', 'Comer fora é bom. Comer fora toda hora é um financiamento.'],
  transporte: ['Anotado. Gasolina não está barata para ninguém.', 'Rodar custa. Dá para juntar trajetos?'],
  casa: ['Casa bem cuidada, bolso nem tanto. Anotado.'],
  saude: ['Saúde é prioridade. Esse eu nem comento.'],
  lazer: ['Lazer também é necessário. Com moderação, igual a tudo que é bom.', 'Se divertiu? Ótimo. Agora o resto do mês é na base do “programa grátis”.'],
  compras: ['Precisava ou “só tava barato”? Eu sei a resposta, mas quero ouvir de você.', 'Comprinha anotada. Ela vai aparecer na fatura, igual fantasma.'],
  outros: ['Anotado. “Outros” é onde o dinheiro vai se esconder, fica de olho.'],
};

function conselho(d) {
  const tom = E.tom || 'sincero';
  if (!d.renda) return { txt: pick(FALAS.semSalario[tom]), nivel: '' };
  const pct = d.total / d.renda;
  const vars = {
    pct: Math.round(pct * 100) + '%',
    sobra: brl(d.renda - d.total),
    falta: brl(d.total - d.renda),
  };
  let faixa, nivel = '';
  if (pct > 1) { faixa = 'estourou'; nivel = 'perigo'; }
  else if (pct >= 0.9) { faixa = 'limite'; nivel = 'perigo'; }
  else if (pct >= 0.75) { faixa = 'alerta'; nivel = 'alerta'; }
  else if (pct >= 0.5) { faixa = 'atencao'; }
  else faixa = 'tranquilo';
  let txt = pick(FALAS[faixa][tom]).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  if (E.meta && faixa !== 'estourou') {
    const sobra = d.renda - d.total;
    txt += sobra >= E.meta
      ? ` E a meta de guardar ${brl(E.meta)} ainda cabe. Guarda logo no começo do mês que dói menos.`
      : ` A meta de guardar ${brl(E.meta)} já não cabe, faltam ${brl(E.meta - Math.max(sobra, 0))}.`;
  }
  const rd = Dividas.resumo();
  if (rd.totalDevido > 0 && Math.random() < 0.5) txt += ` Lembrando: ainda tem ${brl(rd.totalDevido)} em dívidas${rd.livreEm ? `, livre em ${Dividas.nomeMes(rd.livreEm)}` : ''}.`;
  const venc = proximosVencimentos(3);
  if (venc.length) txt += ` ⏰ ${venc[0].atrasada ? 'Atrasada' : venc[0].dias === 0 ? 'Vence hoje' : `Vence em ${venc[0].dias} dia${venc[0].dias > 1 ? 's' : ''}`}: ${venc[0].nome}.`;
  if (d.pendentes) txt += ` (Ah: ${d.pendentes} conta${d.pendentes > 1 ? 's' : ''} fixa${d.pendentes > 1 ? 's' : ''} sem valor. Preenche na aba Fixos para eu não te enganar.)`;
  return { txt, nivel };
}

function reacaoLancamento(l, d) {
  let txt = pick(REACOES[l.cat] || REACOES.outros);
  if (E.salario && l.valor >= E.salario * 0.1) txt = `${brl(l.valor)} de uma vez? Isso é ${Math.round((l.valor / E.salario) * 100)}% do salário. ` + txt;
  if (d.renda && d.total > d.renda) txt += ' E sim, o mês já passou do que entra.';
  return txt;
}

/* ---------------- renderização ---------------- */
function render() {
  if (typeof renderChat === 'function') renderChat();
  const chave = chaveMes(mesAtual);
  const d = dadosMes(chave);
  const titulo = mesAtual.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  $('#mes-titulo').textContent = titulo.charAt(0).toUpperCase() + titulo.slice(1);

  // conselheiro
  const c = conselho(d);
  $('#conselho').textContent = c.txt;
  $('.conselheiro').className = 'card conselheiro ' + c.nivel;

  // resumo
  // receita é uma coisa só: salário + tudo que entrou ou vai entrar
  const aEntrar = d.extrasPrevistas + (d.salarioAnotado ? Math.max((E.salario || 0) - d.salarioAnotado, 0) : 0);
  $('#r-renda').innerHTML = d.renda ? brl(d.renda) + (aEntrar ? `<small>${brl(aEntrar)} ainda vai entrar</small>` : '') : 'definir';
  const salarioLinha = E.salario && d.salarioAnotado < E.salario
    ? `<li class="${d.salarioAnotado ? '' : 'prevista'}"><span>💼</span>
      <div class="info"><b>${d.salarioAnotado ? 'Resto do salário' : 'Salário (todo mês)'}</b><small>${d.salarioAnotado ? `de ${brl(E.salario)} · ainda vai entrar` : 'previsto · valor em Ajustes'}</small></div>
      <span class="valor positivo">+${brl(E.salario - d.salarioAnotado)}</span></li>` : '';
  $('#lista-receitas').innerHTML = salarioLinha + (d.receitas.length ? d.receitas.map((r) => `
    <li class="${r.prevista ? 'prevista' : ''}">
      <input type="checkbox" data-receber="${r.id}" ${r.prevista ? '' : 'checked'} aria-label="Já entrou">
      ${r.salario ? '<span>💼</span>' : ''}<div class="info"><b>${esc(r.desc || 'Entrada')}</b><small>${r.data.split('-').reverse().slice(0, 2).join('/')}${r.prevista ? ' · previsto' : ' · recebido'}${r.autor ? ' · ' + esc(r.autor) : ''}</small></div>
      <span class="valor positivo">+${brl(r.valor)}</span>
      <button class="x" data-remover-receita="${r.id}" aria-label="Apagar">×</button></li>`).join('') : salarioLinha ? '' : '<li class="vazio">Nenhuma receita neste mês.</li>');
  $('#r-fixos').textContent = brl(d.totalFixos);
  $('#r-variaveis').textContent = brl(d.variaveis) + (d.noCartao ? ` (+${brl(d.noCartao)} no cartão)` : '');
  $('#r-dividas').textContent = brl(d.totalDividas) + (d.div.noCartaoMes ? ` (+${brl(d.div.noCartaoMes)} no cartão)` : '');
  $('#linha-dividas').hidden = !d.totalDividas && !d.div.noCartaoMes;
  const venc = proximosVencimentos(7);
  $('#card-venc').hidden = !venc.length;
  $('#lista-venc').innerHTML = venc.map((v) => `<li class="${v.atrasada ? 'atrasada' : ''}"><span>${v.tipo === 'divida' ? '💳' : '📌'}</span>
    <div class="info"><b>${esc(v.nome)}</b><small>${v.atrasada ? `atrasada (dia ${v.dia})` : v.dias === 0 ? 'vence hoje' : v.dias === 1 ? 'vence amanhã' : `vence dia ${v.dia}`}</small></div>
    <span class="valor">${v.valor != null ? brl(v.valor) : ''}</span></li>`).join('');
  const sobra = d.renda - d.total;
  $('#r-sobra').textContent = d.renda ? brl(sobra) : '—';
  $('#r-sobra').classList.toggle('negativo', !!d.renda && sobra < 0);
  // receita x gastos: as duas barras na mesma escala
  const escala = Math.max(d.renda, d.total, 1);
  $('#r-receita').textContent = d.renda ? brl(d.renda) : 'definir';
  $('#r-gastos').textContent = brl(d.total);
  $('#r-gastos').classList.toggle('negativo', !!d.renda && d.total > d.renda);
  $('#barra-receita').style.width = (d.renda / escala) * 100 + '%';
  const barra = $('#barra-uso');
  barra.style.width = (d.total / escala) * 100 + '%';
  barra.className = d.renda && d.total > d.renda ? 'perigo' : '';

  // ritmo (só no mês corrente)
  const agora = new Date();
  let ritmo = '';
  if (chave === chaveMes(agora) && d.foraCartao + d.noCartao > 0) {
    const dia = agora.getDate();
    const diasNoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
    const porDia = (d.foraCartao + d.noCartao) / dia;
    ritmo = `No ritmo atual (${brl(porDia)}/dia no dia a dia), o mês fecha com uns ${brl(porDia * diasNoMes)} de gastos variáveis.`;
  }
  $('#r-ritmo').textContent = ritmo;

  // quanto dá para gastar por dia até o fim do mês (já tirando a meta de guardar)
  const ehMesCorrente = chave === chaveMes(agora);
  const diasRestantes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate() - agora.getDate() + 1;
  const livre = sobra - (E.meta || 0);
  $('#linha-dia').hidden = !(ehMesCorrente && d.renda);
  $('#r-dia').innerHTML = (livre > 0 ? brl(livre / diasRestantes) : 'nada 😬') + (E.meta ? '<small>já guardando a meta</small>' : '');
  $('#r-dia').classList.toggle('negativo', livre <= 0);

  // comparação com o mês anterior (só o dia a dia, que é onde dá para mexer)
  const ant = new Date(mesAtual.getFullYear(), mesAtual.getMonth() - 1, 1);
  const dAnt = dadosMes(chaveMes(ant));
  const varAnt = dAnt.foraCartao + dAnt.noCartao;
  let comp = '';
  if (varAnt > 0) {
    // no mês corrente, compara com o mesmo pedaço do mês anterior (até o mesmo dia)
    const ateDia = ehMesCorrente ? agora.getDate() : 31;
    const antAteHoje = dAnt.lanc.filter((l) => Number(l.data.slice(8)) <= ateDia).reduce((s2, l) => s2 + l.valor, 0);
    const atual = d.foraCartao + d.noCartao;
    const base = ehMesCorrente ? antAteHoje : varAnt;
    if (base > 0) {
      const dif = (atual - base) / base;
      const nomeAnt = ant.toLocaleDateString('pt-BR', { month: 'long' });
      comp = Math.abs(dif) < 0.05
        ? `Dia a dia igual a ${nomeAnt}${ehMesCorrente ? ' até esta data' : ''}.`
        : `Dia a dia ${dif > 0 ? '📈' : '📉'} ${Math.round(Math.abs(dif) * 100)}% ${dif > 0 ? 'acima' : 'abaixo'} de ${nomeAnt}${ehMesCorrente ? ' até esta data' : ''} (${brl(base)}).`;
    }
  }
  $('#r-comparacao').textContent = comp;

  // últimos
  const ord = [...d.lanc].sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));
  $('#ultimos').innerHTML = ord.length ? ord.slice(0, 5).map(itemLanc).join('') : '<li class="vazio">Nada lançado neste mês ainda.</li>';
  $('#lista-lanc').innerHTML = ord.length ? ord.map(itemLanc).join('') : '<li class="vazio">Nada lançado neste mês ainda.</li>';

  // fixos do mês
  $('#lista-fixos-mes').innerHTML = d.fixos.map((f) => `
    <li class="${f.pago ? 'pago' : ''}">
      <input type="checkbox" data-pagar="${f.id}" ${f.pago ? 'checked' : ''} aria-label="Pago">
      <div class="info"><b>${esc(f.nome)}</b>${f.gasto ? `<small>${brl(f.gasto)} já lançado${f.cartao ? ' no cartão' : ''}</small>` : ''}</div>
      <button class="valor ${f.valorMes == null ? 'definir' : ''}" data-ajustar="${f.id}">${f.valorMes == null ? 'definir' : brl(f.valorMes)}</button>
    </li>`).join('');

  // parcelas do mês
  $('#lista-div-mes').innerHTML = d.div.ativas.length ? d.div.ativas.map((i) => `
    <li class="${i.paga ? 'pago' : ''}">
      ${i.dv.cartao ? '<span>💳</span>' : `<input type="checkbox" data-pagar-div="${i.dv.id}" data-mes="${chave}" ${i.paga ? 'checked' : ''} aria-label="Paga">`}
      <div class="info"><b>${esc(i.dv.nome)}</b><small>parcela ${i.parcela} de ${i.dv.totalParcelas}${i.dv.cartao ? ' · na fatura do cartão' : ''}</small></div>
      <span class="valor">${brl(i.valorMes)}</span></li>`).join('') : '<li class="vazio">Nenhuma parcela neste mês.</li>';

  Dividas.render();

  // por categoria
  const maxCat = Math.max(1, ...Object.values(d.porCat));
  const cats = CATEGORIAS.filter((c) => d.porCat[c.id]).sort((a, b) => d.porCat[b.id] - d.porCat[a.id]);
  $('#lista-cats').innerHTML = cats.length ? cats.map((c) => `
    <li><span>${c.emoji}</span><div class="info"><b>${c.nome}</b>
      <div class="mini-barra"><div style="width:${(d.porCat[c.id] / maxCat) * 100}%"></div></div></div>
      <span class="valor">${brl(d.porCat[c.id])}</span></li>`).join('') : '<li class="vazio">Sem lançamentos do dia a dia.</li>';

  // modelo de fixos
  $('#lista-fixos').innerHTML = E.fixos.map((f) => `
    <li><div class="info"><button class="nome" data-renomear-fixo="${f.id}" aria-label="Mudar o nome">${esc(f.nome)} ✏️</button>${f.cartao ? '<small>Fatura do cartão: compras lançadas “no cartão” entram aqui</small>' : f.cat ? '<small>Orçamento: os lançamentos dessa categoria entram aqui</small>' : ''}</div>
      <button class="dia" data-dia-fixo="${f.id}">${f.dia ? `dia ${f.dia}` : 'vence?'}</button>
      <button class="valor ${f.valor == null ? 'definir' : ''}" data-editar="${f.id}">${f.valor == null ? 'definir' : brl(f.valor)}</button>
      <button class="x" data-remover-fixo="${f.id}" aria-label="Remover">×</button></li>`).join('');
}

function itemLanc(l) {
  const c = CATEGORIAS.find((x) => x.id === l.cat) || CATEGORIAS.at(-1);
  const data = l.data.split('-').reverse().slice(0, 2).join('/');
  return `<li><span>${c.emoji}</span>
    <div class="info"><b>${esc(l.desc || c.nome)}</b><small>${data}${l.cartao ? ' · cartão' : ''}${l.autor ? ' · ' + esc(l.autor) : ''}</small></div>
    <span class="valor">${brl(l.valor)}</span>
    <button class="x" data-remover="${l.id}" aria-label="Apagar">×</button></li>`;
}

function renderChips() {
  $('#q-cats').innerHTML = CATEGORIAS.map((c) =>
    `<button type="button" role="radio" data-cat="${c.id}" aria-checked="${c.id === catSelecionada}">${c.emoji} ${c.nome}</button>`).join('');
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 4500);
}

/* ---------------- eventos ---------------- */
$('#mes-ant').onclick = () => { mesAtual.setMonth(mesAtual.getMonth() - 1); render(); };
$('#mes-prox').onclick = () => { mesAtual.setMonth(mesAtual.getMonth() + 1); render(); };

document.querySelectorAll('.abas button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.abas button').forEach((x) => x.classList.toggle('ativa', x === b));
    document.querySelectorAll('.aba').forEach((s) => s.classList.toggle('ativa', s.id === 'aba-' + b.dataset.aba));
    window.scrollTo(0, 0);
  };
});

$('#q-cats').onclick = (ev) => {
  const b = ev.target.closest('[data-cat]');
  if (!b) return;
  catSelecionada = b.dataset.cat;
  renderChips();
};

// entrada que é o próprio salário (ou um pedaço dele) não soma em dobro com o salário cadastrado
const ehSalario = (txt) => /\b(salario|adiantamento|holerite|contracheque)\b/.test(Interpretador.norm(txt || ''));

let modoRapido = 'gasto';
document.querySelectorAll('#form-rapido .modo button').forEach((b) => {
  b.onclick = () => {
    modoRapido = b.dataset.modo;
    $('#form-rapido').dataset.modo = modoRapido;
    document.querySelectorAll('#form-rapido .modo button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $('#q-desc').placeholder = modoRapido === 'entrada' ? 'De onde? (ex.: salário, freela, Pix do João)' : 'O quê? (opcional)';
    $('#q-botao').textContent = modoRapido === 'entrada' ? 'Anotar receita' : 'Lançar gasto';
    $('#q-valor').focus();
  };
});

$('#form-rapido').onsubmit = (ev) => {
  ev.preventDefault();
  const valor = lerValor($('#q-valor').value);
  if (!valor || valor <= 0) { toast('Valor inválido. Zero reais eu também consigo gastar, mas não precisa anotar.'); return; }
  if (modoRapido === 'entrada') {
    const data = $('#q-data').value || hojeISO();
    const desc = $('#q-desc').value.trim() || 'Entrada';
    E.receitas.push({ id: uid(), data, valor, desc, prevista: data > hojeISO(), ...(ehSalario(desc) && { salario: true }), criado: Date.now(), autor: quemSou() });
    salvar();
    $('#q-valor').value = '';
    $('#q-desc').value = '';
    const [a, m] = data.split('-').map(Number);
    mesAtual = new Date(a, m - 1, 1);
    render();
    toast(data > hojeISO() ? 'Anotado como previsto. Dinheiro prometido ainda não paga boleto.' : pick(['Entrou! 💰 Separa um pedaço pra reserva antes que ele fuja.', 'Receita anotada. Dinheiro bom é dinheiro com destino.']));
    return;
  }
  const l = {
    id: uid(),
    data: $('#q-data').value || hojeISO(),
    valor,
    cat: catSelecionada,
    desc: $('#q-desc').value.trim(),
    cartao: $('#q-cartao').checked,
    criado: Date.now(),
    autor: quemSou(),
  };
  E.lancamentos.push(l);
  salvar();
  $('#q-valor').value = '';
  $('#q-desc').value = '';
  // mostra o mês do lançamento
  const [a, m] = l.data.split('-').map(Number);
  mesAtual = new Date(a, m - 1, 1);
  render();
  toast(reacaoLancamento(l, dadosMes(chaveMes(mesAtual))));
};

document.body.addEventListener('click', (ev) => {
  const t = ev.target;
  if (t.dataset.remover) {
    if (!confirm('Apagar este lançamento?')) return;
    E.lancamentos = E.lancamentos.filter((l) => l.id !== t.dataset.remover);
    salvar(); render();
  } else if (t.dataset.ajustar) {
    const f = E.fixos.find((x) => x.id === t.dataset.ajustar);
    const chave = chaveMes(mesAtual);
    const atual = dadosMes(chave).fixos.find((x) => x.id === f.id).valorMes;
    const r = prompt(`${f.nome}: valor só para ${$('#mes-titulo').textContent}`, atual ?? '');
    if (r === null) return;
    const v = lerValor(r);
    if (Number.isNaN(v)) { toast('Não entendi esse número.'); return; }
    E.meses[chave] ??= { valores: {}, pagos: {} };
    E.meses[chave].valores[f.id] = v;
    if (f.valor == null && v != null) f.valor = v; // aproveita para preencher o modelo
    salvar(); render();
  } else if (t.dataset.editar) {
    const f = E.fixos.find((x) => x.id === t.dataset.editar);
    const r = prompt(`${f.nome}: valor mensal`, f.valor ?? '');
    if (r === null) return;
    const v = lerValor(r);
    if (Number.isNaN(v)) { toast('Não entendi esse número.'); return; }
    f.valor = v;
    salvar(); render();
  } else if (t.dataset.removerReceita) {
    if (!confirm('Apagar esta entrada?')) return;
    E.receitas = E.receitas.filter((r) => r.id !== t.dataset.removerReceita);
    salvar(); render();
  } else if (t.dataset.diaFixo) {
    const f = E.fixos.find((x) => x.id === t.dataset.diaFixo);
    const r = prompt(`${f.nome}: vence todo dia… (1 a 31, vazio para tirar)`, f.dia ?? '');
    if (r === null) return;
    const dia = parseInt(r, 10);
    if (r.trim() && !(dia >= 1 && dia <= 31)) { toast('Dia inválido. Calendário tem de 1 a 31, pelo menos por enquanto.'); return; }
    if (r.trim()) f.dia = dia; else delete f.dia;
    salvar(); render();
  } else if (t.dataset.renomearFixo) {
    const f = E.fixos.find((x) => x.id === t.dataset.renomearFixo);
    const r = prompt('Novo nome da conta fixa:', f.nome);
    if (r === null || !r.trim()) return;
    f.nome = r.trim().slice(0, 40);
    salvar(); render();
    toast(`Agora se chama “${f.nome}”.`);
  } else if (t.dataset.restaurar) {
    const [k, id] = t.dataset.restaurar.split(':');
    const item = window.Nuvem && window.Nuvem.restaurar(k, id);
    if (item) { render(); renderSeguranca(); toast('Voltou! ♻️'); }
  } else if (t.dataset.restaurarBackup) {
    if (!confirm('Trazer de volta o que existia nesse backup e sumiu? Nada do que existe hoje será apagado.')) return;
    t.disabled = true;
    window.Nuvem.restaurarBackup(t.dataset.restaurarBackup)
      .then((n) => { render(); renderSeguranca(true); toast(n ? `${n} registro${n > 1 ? 's' : ''} de volta. ♻️` : 'Nada tinha sumido: está tudo aqui.'); })
      .catch((e) => { console.error(e); toast('Não consegui ler esse backup.'); })
      .finally(() => { t.disabled = false; });
  } else if (t.dataset.removerFixo) {
    const f = E.fixos.find((x) => x.id === t.dataset.removerFixo);
    if (!confirm(`Remover “${f.nome}” das contas fixas? (Fica na lixeira, em Ajustes, se precisar de volta.)`)) return;
    E.fixos = E.fixos.filter((x) => x !== f);
    salvar(); render();
  }
});

document.body.addEventListener('change', (ev) => {
  const r = E.receitas.find((x) => x.id === ev.target.dataset.receber);
  if (!r) return;
  r.prevista = !ev.target.checked;
  salvar(); render();
  if (ev.target.checked) toast(pick(['Dinheiro na conta! Agora segura ele aí. 💰', 'Entrou! Antes de gastar, separa a parte da reserva.']));
});

$('#form-receita').onsubmit = (ev) => {
  ev.preventDefault();
  const valor = lerValor($('#rc-valor').value);
  if (!(valor > 0)) { toast('Valor inválido.'); return; }
  const data = $('#rc-data').value || hojeISO();
  const desc = $('#rc-desc').value.trim() || 'Entrada';
  E.receitas.push({ id: uid(), data, valor, desc, prevista: !$('#rc-recebido').checked || data > hojeISO(), ...(ehSalario(desc) && { salario: true }), criado: Date.now(), autor: quemSou() });
  salvar(); ev.target.reset(); $('#rc-data').value = hojeISO(); $('#rc-recebido').checked = true; render();
  toast('Entrada anotada. Dinheiro bom é dinheiro com destino.');
};

document.body.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.pagar) {
    const chave = chaveMes(mesAtual);
    E.meses[chave] ??= { valores: {}, pagos: {} };
    E.meses[chave].pagos[t.dataset.pagar] = t.checked;
    salvar(); render();
    if (t.checked) toast(pick(['Conta paga é conta que não cobra juros. 👏', 'Uma a menos! Riscada com sucesso.', 'Pagou em dia? Isso é quase terapia.']));
  }
});

$('#form-fixo').onsubmit = (ev) => {
  ev.preventDefault();
  const nome = $('#f-nome').value.trim();
  const v = lerValor($('#f-valor').value);
  if (!nome || Number.isNaN(v)) { toast('Confere o nome e o valor.'); return; }
  E.fixos.push({ id: uid(), nome, valor: v, ordem: Date.now(), criado: Date.now() });
  salvar();
  ev.target.reset();
  render();
  toast(`“${nome}” agora faz parte da família de boletos.`);
};

function preencherAjustes() {
  $('#a-salario').value = E.salario ?? '';
  $('#a-meta').value = E.meta ?? '';
  $('#a-tom').value = E.tom || 'sincero';
  $('#a-chave').value = E.ia.chave || '';
  $('#a-modelo').value = E.ia.modelo || '';
}
$('#form-ajustes').onsubmit = (ev) => {
  ev.preventDefault();
  const s = lerValor($('#a-salario').value);
  const m = lerValor($('#a-meta').value);
  if (Number.isNaN(s) || Number.isNaN(m)) { toast('Algum número ficou esquisito. Confere aí.'); return; }
  E.salario = s; E.meta = m; E.tom = $('#a-tom').value;
  E.ia.chave = $('#a-chave').value.trim();
  E.ia.modelo = $('#a-modelo').value.trim();
  salvar(); render();
  toast('Salvo! Agora eu sei com quanto a gente está brincando.');
};

function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('#b-export').onclick = () => baixar(`grana-backup-${hojeISO()}.json`, JSON.stringify({ ...E, ia: { ...E.ia, chave: '' } }, null, 2), 'application/json');
$('#b-csv').onclick = () => {
  const chave = chaveMes(mesAtual);
  const d = dadosMes(chave);
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const num = (n) => (n == null ? '' : String(n).replace('.', ','));
  const linhas = [['tipo', 'data', 'descricao', 'categoria', 'valor', 'cartao/pago'].join(';')];
  for (const f of d.fixos) linhas.push(['fixo', chave, q(f.nome), 'fixo', num(f.valorMes), f.pago ? 'pago' : ''].join(';'));
  for (const r of d.receitas) linhas.push(['entrada', r.data, q(r.desc), 'entrada', num(r.valor), r.prevista ? 'previsto' : 'recebido'].join(';'));
  for (const l of d.lanc) {
    const c = CATEGORIAS.find((x) => x.id === l.cat);
    linhas.push(['variavel', l.data, q(l.desc), q(c ? c.nome : l.cat), num(l.valor), l.cartao ? 'cartao' : ''].join(';'));
  }
  baixar(`grana-${chave}.csv`, '﻿' + linhas.join('\n'), 'text/csv');
};
$('#b-import').onchange = async (ev) => {
  const arq = ev.target.files[0];
  if (!arq) return;
  try {
    const novo = JSON.parse(await arq.text());
    if (!Array.isArray(novo.fixos) || !Array.isArray(novo.lancamentos)) throw new Error('formato');
    if (!confirm('Juntar esse backup com os dados de hoje? Só volta o que sumiu, nada é apagado.')) return;
    let n;
    if (window.Nuvem && window.aoSalvar) n = window.Nuvem.juntarBackup(novo);
    else {
      n = 0;
      for (const k of ['lancamentos', 'receitas', 'dividas', 'fixos']) {
        const ids = new Set(E[k].map((i) => i.id));
        for (const i of novo[k] || []) if (i.id && !ids.has(i.id)) { E[k].push(i); n++; }
      }
      for (const k of ['salario', 'meta']) if (E[k] == null && novo[k] != null) E[k] = novo[k];
      migrar(); salvar();
    }
    preencherAjustes(); render();
    toast(n ? `Backup juntado: ${n} registro${n > 1 ? 's' : ''} de volta.` : 'Nada tinha sumido: está tudo aqui.');
  } catch {
    toast('Esse arquivo não parece um backup do Controle Financeiro.');
  } finally {
    ev.target.value = '';
  }
};
$('#b-zerar').onclick = () => {
  if (!confirm('Apagar TODOS os gastos, receitas, dívidas e contas fixas? Com login, isso vale para todo mundo da casa. (Tudo vai para a lixeira, em Ajustes, e dá para restaurar.)')) return;
  const ia = E.ia;
  E = estadoInicial();
  E.ia = ia;
  salvar(); preencherAjustes(); render();
  toast('Tudo zerado. Vida nova, finanças novas.');
};

/* ---------------- vencimentos ---------------- */
// contas fixas e parcelas (fora do cartão) não pagas que vencem nos próximos `dias` dias, ou já atrasadas
function proximosVencimentos(dias = 7) {
  const hoje = new Date();
  const chave = chaveMes(hoje);
  const d = dadosMes(chave);
  const fimDoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  const lista = [];
  const add = (tipo, nome, dia, valor) => {
    const diaReal = Math.min(dia, fimDoMes);
    const falta = diaReal - hoje.getDate();
    if (falta <= dias) lista.push({ tipo, nome, dia: diaReal, valor, dias: Math.max(falta, 0), atrasada: falta < 0 });
  };
  for (const f of d.fixos) if (f.dia && !f.pago && !f.cat) add('fixo', f.nome, f.dia, f.valorMes);
  for (const i of d.div.ativas) if (i.dv.dia && !i.paga && !i.dv.cartao) add('divida', i.dv.nome, i.dv.dia, i.valorMes);
  return lista.sort((a, b) => a.dia - b.dia);
}

window.salvarApp = () => salvar();
window.renderApp = () => render();

/* ---------------- lixeira e backups (Ajustes) ---------------- */
let backupsCarregados = false;
function renderSeguranca(recarregarBackups = false) {
  if (!window.Nuvem) return;
  const itens = window.Nuvem.lixeira().slice(0, 60);
  const descr = ({ k, item }) => k === 'lancamentos' ? `${item.desc || (CATEGORIAS.find((c) => c.id === item.cat) || {}).nome || 'Gasto'} · ${brl(item.valor)}`
    : k === 'receitas' ? `${item.desc || 'Entrada'} · +${brl(item.valor)}` : item.nome || '—';
  $('#lista-lixeira').innerHTML = itens.length ? itens.map((x) => `
    <li><div class="info"><b>${esc(descr(x))}</b><small>${x.tipo}${x.item.excluidoEm ? ' · apagado em ' + new Date(x.item.excluidoEm).toLocaleDateString('pt-BR') : ''}${x.item.excluidoPor ? ' por ' + esc(x.item.excluidoPor) : ''}</small></div>
      <button class="botao-simples mini" data-restaurar="${x.k}:${x.item.id}">Restaurar</button></li>`).join('') : '<li class="vazio">Lixeira vazia.</li>';
  if (backupsCarregados && !recarregarBackups) return;
  backupsCarregados = true;
  window.Nuvem.listarBackups().then((lista) => {
    $('#lista-backups').innerHTML = lista.length ? lista.map((b) => `
      <li><div class="info"><b>${b.dia.split('-').reverse().join('/')}</b><small>${b.onde}${b.registros ? ` · ${b.registros.lancamentos} gastos, ${b.registros.receitas} receitas` : ''}</small></div>
        <button class="botao-simples mini" data-restaurar-backup="${b.id}">Restaurar</button></li>`).join('') : '<li class="vazio">O primeiro backup é feito ao entrar com login.</li>';
  }).catch(() => { $('#lista-backups').innerHTML = '<li class="vazio">Não consegui listar os backups agora.</li>'; });
}
document.querySelector('[data-aba="ajustes"]').addEventListener('click', () => renderSeguranca(true));

/* ---------------- chave da IA por link ---------------- */
// abrir o site com #chave=... salva a chave da IA (o que vem depois do # não sai do aparelho)
(() => {
  const m = location.hash.match(/[#&]chave=([^&]+)/);
  if (!m) return;
  const chave = decodeURIComponent(m[1]).trim();
  history.replaceState(null, '', location.pathname + location.search);
  if (!/^[\w.-]{20,}$/.test(chave)) return;
  window.chaveDoLink = chave; // o login aplica de novo depois de baixar os dados da nuvem
  E.ia = { ...E.ia, chave, modeloAuto: '' };
  salvar();
  setTimeout(() => toast('🔑 Chave da IA salva! Pode conversar no chat.'), 800);
})();

/* ---------------- início ---------------- */
Dividas.ligar();
$('#q-data').value = hojeISO();
$('#rc-data').value = hojeISO();
renderChips();
preencherAjustes();
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
