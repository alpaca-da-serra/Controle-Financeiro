# 🦙 Grana da Casa

Controle de gastos da casa, feito para usar no celular todo dia, com um conselheiro financeiro sincerão que comenta seus gastos (com carinho, ou sem filtro, você escolhe).

- **Grátis**: é um site estático hospedado no GitHub Pages.
- **Privado**: os dados ficam só no seu aparelho (não vão para nenhum servidor).
- **Funciona offline** e pode ser instalado na tela inicial como um app.

## Conversa: fale como fala com uma IA 💬

A tela principal é um chat. Você escreve do seu jeito e o conselheiro entende, anota e comenta:

- `gastei 50 no mercado no cartão`
- `uber 23,90 ontem e ifood 62`
- `paguei a luz 180` (atualiza a conta fixa do mês e marca como paga)
- `meu salário é 6500` · `minha meta é guardar 500`
- `quanto sobra?` · `quais contas faltam pagar?` · `onde estou gastando mais?`
- `apaga o último`

Funciona de dois jeitos:

1. **Sem nada configurado**: um interpretador próprio entende frases de gasto em português, até sem internet.
2. **Com IA de verdade (grátis)**: cole uma chave gratuita do Google Gemini em **Ajustes**. Aí ele entende qualquer jeito de escrever, conversa sobre qualquer assunto de dinheiro, dá conselhos e vai aprendendo o seu estilo.

### Como pegar a chave grátis do Gemini
1. Entre em https://aistudio.google.com/apikey com sua conta Google.
2. Clique em **Create API key** (Criar chave de API) e copie a chave (começa com `AIza…`).
3. No app: **Ajustes → Chave do Gemini → cole → Salvar**.

A chave fica guardada só no seu celular e não vai no backup. O plano gratuito tem um limite de mensagens por dia (sobra para o uso normal). Se o limite acabar, o app responde no modo simples até o dia seguinte. No plano gratuito, o Google pode usar as conversas para melhorar os produtos dele, então evite mandar dados sensíveis como senha ou número de cartão.

## As outras abas

| Aba | Para quê |
| --- | --- |
| 🏠 **Resumo** | Lançar um gasto em segundos (valor, categoria, “no cartão”), ver quanto sobra do salário e ouvir o conselheiro. |
| 📅 **Mês** | Contas fixas do mês (marcar como paga, ajustar o valor só daquele mês, ex.: energia), gastos por categoria e lista completa. Use ‹ › no topo para navegar entre meses. |
| 📌 **Fixos** | Lista modelo de gastos fixos que entra todo mês. Adicionar, editar ou remover. |
| ⚙️ **Ajustes** | Salário líquido, meta de guardar, jeito do conselheiro, chave da IA, backup e planilha CSV. |

### Orçamentos (mercado e gasolina)
“Mercado (orçamento)” e “Gasolina (média)” funcionam como orçamento: o que você lança nessas categorias vai sendo descontado deles, e o mês considera o **maior** valor entre o previsto e o que já foi gasto.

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
