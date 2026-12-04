'use strict';

/* ============================================================
   Dívidas e parcelas.
   Uma dívida pode ser:
   - parcelada: valor da parcela, total de parcelas e o mês da 1ª parcela
     (o app calcula sozinho em que parcela está a cada mês);
   - valor único: um valor total, até ser marcada como quitada.
   Parcelas no cartão já estão dentro da fatura, então não somam de novo.
   ============================================================ */

const Dividas = (() => {
  const somaMeses = (chave, n) => {
    const [a, m] = chave.split('-').map(Number);
    const d = new Date(a, m - 1 + n, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const difMeses = (de, ate) => {
    const [a1, m1] = de.split('-').map(Number);
    const [a2, m2] = ate.split('-').map(Number);
    return (a2 - a1) * 12 + (m2 - m1);
  };
  const nomeMes = (chave) => {
    const [a, m] = chave.split('-').map(Number);
    return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '');
  };
  const pagaNoMes = (dv, chave) => !!(E.meses[chave] && E.meses[chave].pagosDiv && E.meses[chave].pagosDiv[dv.id]);

  /** situação da dívida num mês */
  function info(dv, chave) {
    if (dv.tipo === 'unica') {
      return { ativa: !dv.quitada, parcela: null, falta: dv.quitada ? 0 : dv.valorTotal || 0, valorMes: 0, fim: null };
    }
    const n = difMeses(dv.inicio, chave) + 1; // número da parcela neste mês
    const fim = somaMeses(dv.inicio, dv.totalParcelas - 1);
    const noPrazo = n >= 1 && n <= dv.totalParcelas;
    const ativa = !dv.quitada && noPrazo;
    let faltam = 0; // parcelas que ainda faltam pagar (contando a deste mês se não foi paga)
    if (!dv.quitada) {
      if (n < 1) faltam = dv.totalParcelas;
      else if (noPrazo) faltam = dv.totalParcelas - n + (pagaNoMes(dv, chave) ? 0 : 1);
    }
    return {
      ativa, parcela: noPrazo ? n : null, faltam, falta: faltam * dv.valorParcela,
      valorMes: ativa ? dv.valorParcela : 0, fim, paga: pagaNoMes(dv, chave),
    };
  }

  /** o que as dívidas pesam num mês */
  function doMes(chave) {
    const itens = (E.dividas || []).map((dv) => ({ dv, ...info(dv, chave) }));
    const ativas = itens.filter((i) => i.valorMes > 0);
    return {
      itens,
      ativas,
      totalMes: ativas.filter((i) => !i.dv.cartao).reduce((s, i) => s + i.valorMes, 0),
      noCartaoMes: ativas.filter((i) => i.dv.cartao).reduce((s, i) => s + i.valorMes, 0),
    };
  }

  /** visão geral a partir do mês atual */
  function resumo() {
    const chave = chaveMes(new Date());
    const itens = (E.dividas || []).map((dv) => ({ dv, ...info(dv, chave) }));
    const abertas = itens.filter((i) => i.falta > 0);
    const totalDevido = abertas.reduce((s, i) => s + i.falta, 0);
    const fins = abertas.filter((i) => i.fim).map((i) => i.fim).sort();
    return { itens, abertas, totalDevido, livreEm: fins.at(-1) || null };
  }

  const normNome = (s) => Interpretador.norm(String(s || '')).replace(/^(o|a|do|da|de)\s+/, '');

  function achar(nome) {
    const alvo = normNome(nome);
    if (!alvo) return null;
    const lista = E.dividas || [];
    return lista.find((d) => normNome(d.nome) === alvo)
      || lista.find((d) => normNome(d.nome).includes(alvo) || alvo.includes(normNome(d.nome)));
  }

  /**
   * Cria ou atualiza (pelo nome) uma dívida.
   * dados: { nome, valorParcela, totalParcelas, parcelaAtual, valorTotal, cartao, dia }
   */
  function salvar(dados) {
    E.dividas ??= [];
    const hoje = chaveMes(new Date());
    let dv = dados.id ? E.dividas.find((d) => d.id === dados.id) : achar(dados.nome);
    const novo = !dv;
    if (novo) {
      dv = { id: uid(), nome: String(dados.nome || 'Dívida').slice(0, 40), criado: Date.now(), autor: quemSou() };
      E.dividas.push(dv);
    } else if (dados.nome) {
      dv.nome = String(dados.nome).slice(0, 40);
    }
    if (dados.valorTotal > 0 && !(dados.totalParcelas > 0)) {
      dv.tipo = 'unica';
      dv.valorTotal = dados.valorTotal;
    } else {
      dv.tipo = 'parcelada';
      if (dados.valorParcela > 0) dv.valorParcela = dados.valorParcela;
      else if (dados.valorTotal > 0 && dados.totalParcelas > 0) dv.valorParcela = Math.round((dados.valorTotal / dados.totalParcelas) * 100) / 100;
      if (dados.totalParcelas > 0) dv.totalParcelas = Math.round(dados.totalParcelas);
      dv.totalParcelas ??= 1;
      dv.valorParcela ??= 0;
      if (dados.parcelaAtual > 0) dv.inicio = somaMeses(hoje, -(Math.round(dados.parcelaAtual) - 1));
      dv.inicio ??= hoje;
    }
    if (dados.cartao != null) dv.cartao = !!dados.cartao;
    if (dados.dia >= 1 && dados.dia <= 31) dv.dia = Math.round(dados.dia);
    // forma de pagamento em texto livre ("cartão de painho", "boleto", "Nubank")
    if (dados.pagamento != null) { const p = String(dados.pagamento).trim().slice(0, 40); if (p) dv.pagamento = p; else delete dv.pagamento; }
    dv.quitada = false;
    return { dv, novo };
  }

  function marcarPaga(dv, chave = chaveMes(new Date()), paga = true) {
    E.meses[chave] ??= { valores: {}, pagos: {} };
    E.meses[chave].pagosDiv ??= {};
    E.meses[chave].pagosDiv[dv.id] = paga;
  }

  function descrever(dv, chave = chaveMes(new Date())) {
    const i = info(dv, chave);
    if (dv.tipo === 'unica') return `💸 ${dv.nome}: **${brl(dv.valorTotal)}**${dv.quitada ? ' (quitada)' : ''}`;
    const parcela = i.parcela ? `parcela ${i.parcela} de ${dv.totalParcelas}` : i.faltam ? `começa em ${nomeMes(dv.inicio)}` : 'terminou';
    return `💳 ${dv.nome}: ${parcela} de **${brl(dv.valorParcela)}**${dv.pagamento ? ` (${dv.pagamento})` : dv.cartao ? ' (no cartão)' : ''}${i.falta ? `, faltam ${brl(i.falta)}, termina em ${nomeMes(i.fim)}` : ''}`;
  }

  /* ---------------- tela ---------------- */
  function render() {
    const lista = document.getElementById('lista-dividas');
    if (!lista) return;
    const r = resumo();
    const chave = chaveMes(new Date());
    const m = doMes(chave);
    document.getElementById('d-total').textContent = brl(r.totalDevido);
    document.getElementById('d-mes').textContent = brl(m.totalMes + m.noCartaoMes) + (m.noCartaoMes ? ` (${brl(m.noCartaoMes)} no cartão)` : '');
    document.getElementById('d-livre').textContent = r.livreEm ? nomeMes(r.livreEm) : r.abertas.length ? '—' : 'já está livre 🎉';
    document.getElementById('d-dica').textContent = dica(r);

    const abertas = r.itens.filter((i) => i.falta > 0).sort((a, b) => (a.fim || '9999').localeCompare(b.fim || '9999'));
    const fechadas = r.itens.filter((i) => i.falta <= 0);
    lista.innerHTML = abertas.length ? abertas.map(itemHtml).join('') : '<li class="vazio">Nenhuma dívida cadastrada. Que paz!</li>';
    const q = document.getElementById('lista-quitadas');
    q.innerHTML = fechadas.map(itemHtml).join('');
    document.getElementById('card-quitadas').hidden = !fechadas.length;
    const formas = [...new Set((E.dividas || []).map((d) => d.pagamento).filter(Boolean))];
    document.getElementById('dv-pagamentos').innerHTML = formas.map((f) => `<option value="${esc(f)}">`).join('');
  }

  function itemHtml(i) {
    const { dv } = i;
    const unica = dv.tipo === 'unica';
    const pct = unica ? (dv.quitada ? 100 : 0) : Math.round(((dv.totalParcelas - i.faltam) / dv.totalParcelas) * 100);
    const linha1 = unica ? 'Valor único' : `${i.parcela ? `Parcela ${i.parcela} de ${dv.totalParcelas}` : i.faltam ? `Começa em ${nomeMes(dv.inicio)}` : `${dv.totalParcelas} parcelas`} · ${brl(dv.valorParcela)}/mês`;
    const extras = [dv.cartao && !dv.pagamento ? 'na minha fatura' : '', dv.dia ? `vence dia ${dv.dia}` : '', dv.autor ? esc(dv.autor) : ''].filter(Boolean).join(' · ');
    const linha2 = i.falta > 0 ? `Faltam ${brl(i.falta)}${i.fim ? ` · termina em ${nomeMes(i.fim)}` : ''}` : 'Quitada ✅';
    const podePagar = !unica && i.valorMes > 0 && !dv.cartao;
    return `<li class="divida">
      ${podePagar ? `<input type="checkbox" data-pagar-div="${dv.id}" ${i.paga ? 'checked' : ''} aria-label="Parcela deste mês paga">` : `<span class="emoji">${unica ? '💸' : '💳'}</span>`}
      <div class="info"><b>${esc(dv.nome)}</b>
        <button class="etiqueta${dv.pagamento ? '' : ' vazia'}" data-pagamento-div="${dv.id}">💳 ${dv.pagamento ? esc(dv.pagamento) : 'como paga?'}</button>
        <small>${linha1}${extras ? ' · ' + extras : ''}</small>
        <div class="mini-barra"><div style="width:${pct}%"></div></div><small>${linha2}</small></div>
      <div class="acoes">
        <button class="x" data-editar-div="${dv.id}" aria-label="Editar">✎</button>
        ${i.falta > 0 ? `<button class="x" data-quitar-div="${dv.id}" aria-label="Quitar" title="Quitar">✓</button>` : ''}
        <button class="x" data-remover-div="${dv.id}" aria-label="Remover">×</button>
      </div></li>`;
  }

  function dica(r) {
    if (!r.abertas.length) return 'Sem dívidas: guarde o valor que iria para parcelas e monte uma reserva de emergência.';
    const quase = r.abertas.filter((i) => i.faltam && i.faltam <= 2);
    if (quase.length) return `${quase[0].dv.nome} está acabando (${quase[0].faltam === 1 ? 'última parcela' : 'faltam 2 parcelas'}). Quando terminar, não troque por outra parcela: mande esse valor para a reserva.`;
    const pesoMes = r.abertas.reduce((s, i) => s + i.valorMes, 0);
    if (E.salario && pesoMes > E.salario * 0.3) return `As parcelas comem ${Math.round((pesoMes / E.salario) * 100)}% do salário. Acima de 30% é zona de perigo: nada de parcela nova até aliviar.`;
    return 'Antes de parcelar algo novo, pergunte: eu compraria isso à vista se tivesse o dinheiro? Se a resposta é não, não parcele.';
  }

  /* ---------------- formulário ---------------- */
  const $id = (id) => document.getElementById(id);
  function lerNum(id) { return lerValor($id(id).value); }

  function trocarTipo() {
    const unica = $id('dv-tipo').value === 'unica';
    document.querySelectorAll('.so-parcelada').forEach((el) => { el.hidden = unica; });
    document.querySelectorAll('.so-unica').forEach((el) => { el.hidden = !unica; });
  }

  function limparForm() {
    $id('form-divida').reset();
    $id('form-divida').dataset.editando = '';
    $id('dv-titulo').textContent = 'Nova dívida';
    trocarTipo();
  }

  function editar(dv) {
    const f = $id('form-divida');
    f.dataset.editando = dv.id;
    $id('dv-titulo').textContent = `Editar: ${dv.nome}`;
    $id('dv-nome').value = dv.nome;
    $id('dv-tipo').value = dv.tipo === 'unica' ? 'unica' : 'parcelada';
    $id('dv-valor').value = dv.valorParcela ?? '';
    $id('dv-total').value = dv.totalParcelas ?? '';
    $id('dv-atual').value = dv.tipo === 'unica' ? '' : Math.max(difMeses(dv.inicio, chaveMes(new Date())) + 1, 1);
    $id('dv-valor-total').value = dv.valorTotal ?? '';
    $id('dv-dia').value = dv.dia ?? '';
    $id('dv-cartao').checked = !!dv.cartao;
    $id('dv-pagamento').value = dv.pagamento || '';
    trocarTipo();
    f.scrollIntoView({ behavior: 'smooth' });
  }

  function ligar() {
    $id('dv-tipo').onchange = trocarTipo;
    $id('dv-cancelar').onclick = limparForm;
    $id('form-divida').onsubmit = (ev) => {
      ev.preventDefault();
      const unica = $id('dv-tipo').value === 'unica';
      const nome = $id('dv-nome').value.trim();
      const dados = unica
        ? { nome, valorTotal: lerNum('dv-valor-total') }
        : { nome, valorParcela: lerNum('dv-valor'), totalParcelas: lerNum('dv-total'), parcelaAtual: lerNum('dv-atual') || 1 };
      dados.dia = lerNum('dv-dia');
      dados.cartao = $id('dv-cartao').checked;
      dados.pagamento = $id('dv-pagamento').value;
      const valido = unica ? dados.valorTotal > 0 : dados.valorParcela > 0 && dados.totalParcelas > 0 && dados.parcelaAtual <= dados.totalParcelas;
      if (!nome || !valido) { toast('Confere: nome, valor e parcelas (a parcela atual não pode passar do total).'); return; }
      const id = ev.target.dataset.editando;
      if (id) {
        const dv = E.dividas.find((d) => d.id === id);
        if (dv) { delete dv.inicio; delete dv.valorParcela; delete dv.totalParcelas; delete dv.valorTotal; delete dv.dia; }
        dados.id = id;
      }
      const { novo } = salvar(dados);
      salvarEstado();
      limparForm();
      toast(novo ? pick(['Dívida anotada. Agora ela não se esconde mais.', 'Anotada. Conhecer o inimigo é metade da batalha.']) : 'Dívida atualizada.');
    };
    document.body.addEventListener('click', (ev) => {
      const t = ev.target;
      const achaId = (k) => E.dividas.find((d) => d.id === t.dataset[k]);
      if (t.dataset.editarDiv) editar(achaId('editarDiv'));
      else if (t.dataset.pagamentoDiv) {
        const dv = achaId('pagamentoDiv');
        const r = prompt(`Como você paga “${dv.nome}”? (ex.: cartão de painho, boleto, Nubank). Vazio para tirar.`, dv.pagamento || '');
        if (r === null) return;
        if (r.trim()) dv.pagamento = r.trim().slice(0, 40); else delete dv.pagamento;
        salvarEstado();
        toast(r.trim() ? `Anotado: ${dv.nome} no ${r.trim()}.` : 'Forma de pagamento removida.');
      }
      else if (t.dataset.quitarDiv) {
        const dv = achaId('quitarDiv');
        if (!confirm(`Marcar “${dv.nome}” como quitada?`)) return;
        dv.quitada = true; salvarEstado();
        toast('Quitada! 🎉 Agora resista à tentação de arrumar outra.');
      } else if (t.dataset.removerDiv) {
        const dv = achaId('removerDiv');
        if (!confirm(`Remover “${dv.nome}”? (Se foi paga, prefira o ✓ de quitar.)`)) return;
        E.dividas = E.dividas.filter((d) => d !== dv); salvarEstado();
      }
    });
    document.body.addEventListener('change', (ev) => {
      const t = ev.target;
      if (!t.dataset.pagarDiv) return;
      const dv = E.dividas.find((d) => d.id === t.dataset.pagarDiv);
      marcarPaga(dv, t.dataset.mes || chaveMes(new Date()), t.checked);
      salvarEstado();
      if (t.checked) toast('Parcela paga. Uma a menos! 💪');
    });
    trocarTipo();
  }
  // salvar() e render() vêm do app.js (carregado depois deste arquivo)
  const salvarEstado = () => { window.salvarApp(); window.renderApp(); };

  return { info, doMes, resumo, salvar, achar, marcarPaga, descrever, render, ligar, nomeMes, somaMeses, difMeses };
})();
