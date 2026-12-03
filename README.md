# 🦙 Grana da Casa

Controle de gastos da casa, feito para usar no celular todo dia, com um conselheiro financeiro sincerão que comenta seus gastos (com carinho, ou sem filtro, você escolhe).

- **Grátis**: é um site estático hospedado no GitHub Pages.
- **Privado**: os dados ficam só no seu aparelho (não vão para nenhum servidor).
- **Funciona offline** e pode ser instalado na tela inicial como um app.

## O que dá para fazer

| Aba | Para quê |
| --- | --- |
| 🏠 **Hoje** | Lançar um gasto em segundos (valor, categoria, “no cartão”), ver quanto sobra do salário e ouvir o conselheiro. |
| 📅 **Mês** | Contas fixas do mês (marcar como paga, ajustar o valor só daquele mês, ex.: energia), gastos por categoria e lista completa. Use ‹ › no topo para navegar entre meses. |
| 📌 **Fixos** | Lista modelo de gastos fixos que entra todo mês. Adicionar, editar ou remover. |
| ⚙️ **Ajustes** | Salário líquido, meta de guardar, jeito do conselheiro, backup e planilha CSV. |

### Como o cartão de crédito é contado
O gasto fixo “Cartão de crédito (fatura média)” representa a fatura. Quando você lança uma compra marcando **no cartão**, ela vai para dentro dessa fatura (não é contada duas vezes). A fatura considerada no mês é o **maior** valor entre a média cadastrada e o que você já lançou no cartão.

## Colocar no ar (GitHub Pages), uma vez só

1. No GitHub, abra o repositório → **Settings** → **Pages**.
2. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
3. Em **Branch**, escolha `main` e a pasta `/ (root)`, depois **Save**.
4. Espere 1 ou 2 minutos. O endereço aparece no topo da página, algo como
   `https://alpaca-da-serra.github.io/Controle-Financeiro/`.

> O GitHub Pages grátis funciona em repositório **público**. Os seus gastos não ficam no repositório (ficam só no celular), então o código ser público não expõe seus dados.

## Instalar no celular

**iPhone (Safari):** abra o endereço → botão Compartilhar (quadrado com seta) → **Adicionar à Tela de Início**.

**Android (Chrome):** abra o endereço → menu ⋮ → **Instalar app** (ou “Adicionar à tela inicial”).

## Backup (importante!)
Como os dados ficam no aparelho, se você apagar os dados do navegador ou trocar de celular, eles somem. Em **Ajustes → Baixar backup** você salva um arquivo `.json` (mande para seu e-mail ou Drive). Para recuperar: **Ajustes → Restaurar backup**.

## Para quem for mexer no código
HTML, CSS e JavaScript puros, sem build. Para testar localmente: `python3 -m http.server` na pasta e abrir `http://localhost:8000`. Ao alterar arquivos, aumente a versão de `CACHE` em `sw.js` para os celulares pegarem a atualização.
