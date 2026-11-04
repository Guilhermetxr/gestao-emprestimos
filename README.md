# Gestão de Empréstimos

Sistema para controlar empréstimos a juros: clientes, parcelas, pagamentos (total ou parcial) e métricas do mês, no geral e por cliente.

HTML/CSS/JS puro + Firebase (Auth com e-mail e senha + Firestore), sem build. Projeto Firebase: `agiota-5aa03`, na conta entropydg@gmail.com.

## Como usar

- Entre com e-mail e senha. No primeiro acesso, use **Criar conta**. Cada conta enxerga só os próprios dados (`firestore.rules`).
- Os dados ficam na nuvem e sincronizam entre celular e computador em tempo real. Sem internet continua funcionando e envia quando a conexão voltar.
- Se o aparelho tiver dados da versão antiga (salvos só no navegador), o sistema oferece enviá-los para a nuvem no primeiro login.
- **Configurações → Baixar backup** gera uma cópia extra em `.json`.

## Desenvolvimento

- `npm run dev`: sobe os emuladores (Auth, Firestore e Hosting em http://localhost:5000) com dados de teste separados do projeto real. Para apontar o localhost para o projeto real, abra com `?prod`.
- `npm run deploy`: publica o site e as regras do Firestore.
- No console do Firebase, **Authentication → Método de login → E-mail/senha** precisa estar ativado.

## Regras de cálculo

- **Juros simples ao mês sobre o capital**: total = capital × (1 + taxa × meses). Exemplo: R$ 1.000 a 15% em 3 parcelas mensais dá R$ 1.450 (3x R$ 483,33).
- Parcelas quinzenais, semanais ou diárias convertem o prazo em meses (15, 7 ou 1 dia ÷ 30).
- **Taxa**: a taxa padrão fica em Configurações. Cada cliente pode ter uma **taxa personalizada**, que já vem preenchida ao lançar um empréstimo dele. A taxa ainda pode ser trocada só naquele empréstimo. Mudar a taxa padrão não altera empréstimos já lançados.
- **Pagamento**: "Pagou tudo" quita a parcela, "Pagou uma parte" lança o valor informado e "Quitou o empréstimo" paga todas as parcelas. Se o valor passar da parcela, o excedente abate as próximas.
- **Lucro (juros) recebido**: cada pagamento é dividido entre capital e juros na proporção do empréstimo. Por exemplo, num empréstimo de R$ 1.000 com total de R$ 1.450, 31% de cada pagamento conta como juros.
- **Capital na rua**: quanto do dinheiro emprestado ainda não voltou.
- Tudo é editável: dados e taxa do cliente, valor e juros do empréstimo (com recálculo das parcelas), valor e vencimento de cada parcela, além de adicionar ou remover parcelas e desfazer pagamentos.

## Estrutura

- `public/js/calc.js`: datas, juros, parcelas e métricas
- `public/js/store.js`: dados em memória sincronizados com o Firestore (`users/{uid}/clients`, `users/{uid}/loans`, `users/{uid}/meta/settings`)
- `public/js/app.js`: telas e formulários
- `public/js/main.js`: login e inicialização
- `public/js/firebase.js` e `firebase-config.js`: SDK do Firebase e configuração
- `public/css/styles.css`: visual (modo claro/escuro automático, responsivo)
- `firestore.rules`: segurança (cada conta só acessa `users/{seu uid}`)
