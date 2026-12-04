# 🦙 Controle Financeiro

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
- `ar condicionado, parcela 3 de 10 de 250` · `geladeira 12x de 300 no cartão` · `devo 500 pro João`
- `condomínio vence dia 10` · `paguei o condomínio` · `quanto devo?` · `o que vence essa semana?`

Funciona de dois jeitos:

1. **Sem nada configurado**: um interpretador próprio entende frases de gasto em português, até sem internet.
2. **Com IA de verdade (grátis)**: cole uma chave gratuita do Google Gemini em **Ajustes**. Aí ele entende qualquer jeito de escrever, conversa sobre qualquer assunto de dinheiro, dá conselhos e vai aprendendo o seu estilo.

### Como pegar a chave grátis do Gemini
1. Entre em https://aistudio.google.com/apikey com sua conta Google.
2. Clique em **Create API key** (Criar chave de API) e copie a chave (começa com `AIza…`).
3. No app: **Ajustes → Chave do Gemini → cole → Salvar**.

A chave fica guardada só no seu celular e não vai no backup. O plano gratuito tem um limite de mensagens por dia (sobra para o uso normal). Se o limite acabar, o app responde no modo simples até o dia seguinte. No plano gratuito, o Google pode usar as conversas para melhorar os produtos dele, então evite mandar dados sensíveis como senha ou número de cartão.

## Dívidas e parcelas 💳

A aba **Dívidas** guarda compras parceladas, financiamentos e empréstimos. Dá para cadastrar pelo formulário ou falando na conversa.

- Para parceladas, você informa o valor da parcela, em qual parcela está e quantas são. A cada mês o app avança sozinho e mostra quanto falta e quando termina.
- Parcelas **no cartão** aparecem na lista, mas não somam de novo no mês, porque já estão dentro da fatura.
- Parcelas fora do cartão entram no saldo do mês e podem ser marcadas como pagas, como as contas fixas.
- O resumo mostra quanto você ainda deve no total e em que mês fica livre das parcelas, com uma dica do conselheiro.

- Cada dívida tem uma etiqueta 💳 com a forma de pagamento em texto livre (ex.: “cartão de painho”, “boleto”). Toque na etiqueta para mudar, ou diga no chat: “o ar condicionado é no cartão de painho”. A opção “na minha fatura” continua dizendo se a parcela entra na fatura do seu cartão.

## Receitas (tudo o que entra) 💰

- A **Receita** do mês é uma coisa só: o salário cadastrado + tudo o que entrou ou vai entrar (freela, Pix, vendas, reembolsos…). No Resumo ela aparece numa barra verde, ao lado da barra dos gastos.
- Pelo chat, qualquer frase de dinheiro entrando vira receita: “entrou 200 do Pix da Maria”, “pingou 300 do freela”, “vai entrar 1500 dia 20”.
- O salário fixo só muda quando você diz quanto ele é (“meu salário é 6500”) ou em Ajustes. Se disser “entrou 450 do salário” ou “caiu o salário”, isso é anotado como salário recebido, sem somar em dobro.
- No Resumo também dá para trocar o “Gastei” por “Entrou” e anotar uma receita em dois toques.
- O Resumo mostra quanto dá para gastar por dia até o fim do mês (já guardando a meta) e compara o dia a dia com o mês anterior.

## Apagar e corrigir pelo chat 🗑️

- “apaga o ifood de ontem”, “tira o freela da receita”, “apaga a dívida do ar condicionado”, “remove a Netflix dos fixos”: apaga na hora e diz o que apagou.
- “zera toda a receita”, “zera o mercado”, “apaga todos os gastos do mês”: pede confirmação antes (responda **sim** ou **não**).
- Com a IA ligada, também dá para corrigir: “o ifood de ontem foi 52, não 45”.

## Seus dados estão protegidos 🛡️

- Cada gasto, receita, dívida e conta fixa é um documento próprio no Firestore (`casas/principal/<tipo>/<id>`). Ao salvar ou editar, só aquele registro é gravado.
- Ao abrir o app, o que está no celular e o que está na nuvem são **mesclados** registro a registro (vale o mais recente). O que só existia no celular é enviado.
- Sem internet tudo continua funcionando; o que ficou na fila sobe quando a conexão volta (aparece “📴 sem internet · N na fila” no topo).
- Se a nuvem recusar uma gravação, aparece um **aviso vermelho** com “Tentar de novo”. Nada é perdido: está guardado no aparelho.
- Apagar nunca apaga de verdade: o registro é marcado como excluído e vai para a **Lixeira** (Ajustes), onde dá para restaurar.
- **Backup automático** todo dia: na nuvem (últimos 14 dias) e no aparelho. Restaurar só traz de volta o que sumiu.
- A cada abertura o app confere se a quantidade de registros diminuiu e avisa se isso acontecer.
- Recomendado: cole o `firestore.rules` atualizado no Firebase (Firestore → Regras), trocando os e-mails. Ele proíbe apagar registros de verdade, até por engano.

## Vencimentos e lembretes ⏰

Contas fixas e parcelas podem ter dia de vencimento: pelo botão “vence?” na aba Fixos, pelo formulário de dívidas ou falando `condomínio vence dia 10`. O Resumo mostra o que vence nos próximos 7 dias, e quando algo vence hoje, amanhã ou está atrasado, o conselheiro deixa um lembrete na conversa.

## As outras abas

| Aba | Para quê |
| --- | --- |
| 🏠 **Resumo** | Lançar um gasto em segundos (valor, categoria, “no cartão”), ver quanto sobra do salário e ouvir o conselheiro. |
| 💳 **Dívidas** | Parcelas e dívidas, quanto falta e quando termina. |
| 📅 **Mês** | Contas fixas do mês (marcar como paga, ajustar o valor só daquele mês, ex.: energia), gastos por categoria e lista completa. Use ‹ › no topo para navegar entre meses. |
| 📌 **Fixos** | Lista modelo de gastos fixos que entra todo mês. Adicionar, editar ou remover. |
| ⚙️ **Ajustes** | Salário líquido, meta de guardar, jeito do conselheiro, chave da IA, backup e planilha CSV. |

### Orçamentos (mercado e gasolina)
“Mercado (orçamento)” e “Gasolina (média)” funcionam como orçamento: o que você lança nessas categorias vai sendo descontado deles, e o mês considera o **maior** valor entre o previsto e o que já foi gasto.

### Como o cartão de crédito é contado
O gasto fixo “Cartão de crédito (fatura média)” representa a fatura. Quando você lança uma compra marcando **no cartão**, ela vai para dentro dessa fatura (não é contada duas vezes). A fatura considerada no mês é o **maior** valor entre a média cadastrada e o que você já lançou no cartão.

## Login com Google e gastos compartilhados 👥

Com o Firebase configurado, o app pede login com Google e só deixa entrar os e-mails autorizados. Todos que entram veem e lançam nos **mesmos** gastos, contas e conversa, em tempo real. A chave da IA também fica compartilhada. Sem o Firebase configurado, o app funciona sozinho em cada aparelho, como antes.

Tudo no plano gratuito do Firebase (Spark), sem cartão de crédito.

### Configurar o Firebase (uma vez só)
1. Entre em https://console.firebase.google.com → **Criar um projeto** → nome `grana-da-casa` → pode desligar o Google Analytics → **Criar projeto**.
2. Menu **Criação → Authentication → Vamos começar** → escolha **Google** → **Ativar** → escolha seu e-mail de suporte → **Salvar**.
3. Ainda em Authentication, aba **Configurações → Domínios autorizados → Adicionar domínio** → o domínio do site (a parte antes da primeira `/`, por exemplo `controle-financeiro-casa.github.io`).
4. Menu **Criação → Firestore Database → Criar banco de dados** → local `southamerica-east1 (São Paulo)` → **modo de produção** → **Criar**.
5. No Firestore, aba **Regras**: apague tudo, cole o conteúdo de [`firestore.rules`](firestore.rules) com os e-mails de vocês no lugar dos exemplos → **Publicar**.
6. Engrenagem ⚙️ → **Configurações do projeto** → em **Seus apps**, clique no ícone **`</>`** (Web) → apelido `grana` → **Registrar app** → copie o bloco `firebaseConfig`.
7. Cole os valores em [`firebase-config.js`](firebase-config.js), no lugar de `null`:
   ```js
   window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "...", projectId: "...", storageBucket: "...", messagingSenderId: "...", appId: "..." };
   ```
   Esses valores não são senha: o Firebase foi feito para eles ficarem públicos no site. Quem protege os dados são as regras do passo 5.

### Login no iPhone (Safari)
O Safari bloqueia login feito em outro domínio. Por isso a página de login do Firebase fica copiada no próprio site, em `/__/auth/`, e o `authDomain` aponta para o site. Quem copia é a automação [`arquivos-login.yml`](.github/workflows/arquivos-login.yml): ela roda quando a configuração muda e toda semana, e também dá para rodar à mão em **Actions**.

No Google Cloud, o endereço de retorno do login precisa estar autorizado (uma vez só):
1. https://console.cloud.google.com/apis/credentials (projeto do Firebase).
2. Em **IDs do cliente OAuth 2.0**, abra **Web client (auto created by Google Service)**.
3. Em **Origens JavaScript autorizadas**, adicione `https://controle-financeiro-casa.github.io`.
4. Em **URIs de redirecionamento autorizados**, adicione `https://controle-financeiro-casa.github.io/__/auth/handler`.
5. **Salvar**.

No celular, o login usa redirecionamento (abre o Google na mesma tela e volta). No computador, abre uma janelinha.

Na primeira vez que cada pessoa entra, o que já estava salvo só naquele aparelho é juntado aos dados da casa.

Para liberar mais alguém, adicione o e-mail na lista das regras e publique de novo.

### Para quem for mexer no código
O SDK do Firebase (13.4.0) está copiado em `vendor/firebase/` (licença Apache 2.0) para o app abrir mesmo sem internet. Para testar com os emuladores do Firebase, use uma config com `emulador: true` (ela habilita `window.__entrarTeste(email, nome)`).

## Mudar o endereço do site

No GitHub Pages grátis, o endereço é `https://<dono>.github.io/<repositório>/`. O dono é a conta ou organização onde o repositório está. Para ter um endereço sem o seu nome de usuário, crie uma **organização grátis** e mova o repositório para ela:

1. https://github.com/organizations/plan → **Free** → nome da organização (ex.: `controle-financeiro-casa`; `controle-financeiro` já existe) → conclua.
2. No repositório: **Settings → General → Danger Zone → Transfer ownership** → escolha a organização.
3. (Opcional, deixa o endereço mais curto) **Settings → General → Repository name** → `controle-financeiro-casa.github.io`. O site fica em `https://controle-financeiro-casa.github.io/`.
4. **Settings → Pages** → Branch `main`, pasta `/ (root)` → Save.

Antes de trocar, faça **Ajustes → Baixar backup** no celular. O navegador guarda os dados por endereço, então no endereço novo restaure em **Ajustes → Restaurar backup** (com o login do Firebase ligado, isso não é mais necessário).

## Colocar no ar (GitHub Pages), uma vez só

1. No GitHub, abra o repositório → **Settings** → **Pages**.
2. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
3. Em **Branch**, escolha `main` e a pasta `/ (root)`, depois **Save**.
4. Espere 1 ou 2 minutos. O endereço aparece no topo da página, algo como
   `https://controle-financeiro-casa.github.io/`.

> O GitHub Pages grátis funciona em repositório **público**. Os seus gastos não ficam no repositório (ficam só no celular), então o código ser público não expõe seus dados.

## Instalar no celular

**iPhone (Safari):** abra o endereço → botão Compartilhar (quadrado com seta) → **Adicionar à Tela de Início**.

**Android (Chrome):** abra o endereço → menu ⋮ → **Instalar app** (ou “Adicionar à tela inicial”).

## Backup (importante!)
Como os dados ficam no aparelho, se você apagar os dados do navegador ou trocar de celular, eles somem. Em **Ajustes → Baixar backup** você salva um arquivo `.json` (mande para seu e-mail ou Drive). Para recuperar: **Ajustes → Restaurar backup**.

## Para quem for mexer no código
HTML, CSS e JavaScript puros, sem build. Para testar localmente: `python3 -m http.server` na pasta e abrir `http://localhost:8000`. Ao alterar arquivos, aumente a versão de `CACHE` em `sw.js` para os celulares pegarem a atualização.
