# ProjetoInvest

Controle financeiro pessoal. Aplicação web instalável (PWA) construída para substituir
uma planilha de controle de gastos, com os dados em um banco relacional.

**No ar:** https://leorgabriel.github.io/ProjetoInvest/

## Arquitetura

| Camada | Escolha |
|---|---|
| Interface | HTML, CSS e JavaScript sem framework, em arquivo único |
| Hospedagem | GitHub Pages |
| Dados e autenticação | Supabase (PostgreSQL + Auth) |
| Acesso aos dados | PostgREST e funções RPC, direto do navegador |

Não há servidor próprio nem etapa de build: o navegador fala direto com o Postgres
através da API do Supabase, e toda a autorização é feita no banco.

## Segurança

- **Row Level Security** em todas as tabelas, com a política `user_id = auth.uid()`.
  Sem sessão válida, qualquer consulta volta vazia.
- **Views com `security_invoker`**, para que os relatórios respeitem a RLS de quem consulta.
- **Cadastro por convite**: um gatilho em `auth.users` recusa qualquer e-mail que não
  esteja na tabela `convite`.
- A chave publicável no código do cliente é pública por projeto e não concede acesso
  a dado nenhum sozinha.

## Modelo de dados

```
categoria · conta_pagamento · pessoa      cadastros
compra ──< lancamento >── rateio >── pessoa
recorrencia ──< lancamento                contas fixas geradas por mês
entrada · orcamento · fatura              receitas, limites e faturas
investimento ──< movimento_investimento   patrimônio, separado do saldo
```

A tabela central é `lancamento`, com uma linha por gasto e por mês de competência.
Compras parceladas são uma `compra` com N lançamentos; contas fixas são uma
`recorrencia` que gera um lançamento por mês; e `rateio` registra a parte de cada
pessoa num gasto dividido, em percentual ou em valor.

## Funcionalidades

- Lançamento à vista, parcelado e fixo, com divisão entre pessoas
- Orçamento por categoria com alerta de estouro
- Projeção de fechamento do mês pelo ritmo de gastos
- Faturas por cartão, com detalhamento e baixa
- Controle do que cada pessoa deve, com quitação em lote
- Comprometimento dos meses futuros e fechamento anual
- Acompanhamento de investimentos, separado do saldo corrente
- App único e responsivo: menu lateral no computador (recolhido em tablets) e pílula de navegação
  flutuante com botão "+" no celular; formulários abrem como gaveta inferior no celular e painel
  lateral direito no computador
- Telas: **Início** (gasto do dia a dia × média, categorias e orçamento, contas a pagar, resultado
  do mês, patrimônio e avisos), **Lançamentos** (linha do tempo de meses, busca, extrato agrupado por dia,
  abas por categoria e tipo, débito e caixa), **Ano** (fluxo de caixa e projeção de saldo),
  **Investimentos**, **Open Finance** e **Ajustes**; a tela atual fica no endereço (`#inicio`, `#lancamentos`…)
- Tela **Análises** (só em telas a partir de 1024px; `painel.html` redireciona para ela) com filtros globais, indicadores com variação,
  evolução mensal, gastos por categoria, filtro cruzado pelos gráficos, tabela de lançamentos,
  fluxo do dinheiro, realizado × orçamento (ou média), comprometimento futuro e calendário de gastos,
  patrimônio (investimentos e carteira de caixa), pessoas (rateios a receber),
  destaque de gastos fora do padrão e exportação dos lançamentos em CSV

## Estrutura

```
index.html            shell: menu lateral, topo, telas, pílula de navegação; <script type="module" src="js/app.js">
css/estilo.css         CSS do app: tokens (cores, raios, espaçamentos, DM Sans), componentes e telas
css/analises.css       CSS da tela Análises (regras presas a #t-analises)
js/estado.js           estado global (S) e constantes (MESES, preparados)
js/supabase-client.js  criação do client do Supabase
js/util.js             helpers ($, esc, brl, num, toast, sheet/fechar…)
js/auth.js             login, criação de conta, sessão
js/ui.js               componentes visuais (card, selo, abas, estado vazio, skeleton, agrupamento por dia)
js/nav.js              menu lateral, pílula, roteamento por #hash, seletor de mês, botão "+"
js/inicio.js           tela Início (cards do mês)
js/lancamentos.js      tela Lançamentos (linha do tempo, busca, extrato por dia)
js/mes.js              linha de lançamento, deslizar/⋮ e formulários (lançamento, fatura, orçamento, entrada…)
js/debito.js           visão Débito e caixa dentro de Lançamentos
js/analises.js         tela Análises: reaproveita js/painel/* com a sessão do app
js/ano.js              tela do ano e projeção de saldo
js/guardado.js         tela de investimentos
js/cadastros.js        categorias, contas, pessoas e convites
js/puxar.js            puxar para atualizar
painel.html            redireciona para index.html#analises (links antigos do painel)
js/painel/dados.js     busca única paginada + funções de agregação puras
js/painel/filtros.js   filtros globais (período, categoria, conta, pessoa, valor, regime, débito)
js/painel/secoes.js    mapa das seções da tela Análises
js/painel/visao.js     seções Visão geral (KPIs, evolução, treemap) e Lançamentos
js/painel/fluxo.js     seção Fluxo e compromissos (sankey, categorias no tempo, realizado × referência,
                       comprometido nos próximos 24 meses, calendário de gastos)
js/painel/patrimonio.js seção Patrimônio (investido, evolução, distribuição por tipo, aplicações, carteira)
js/painel/pessoas.js   seção Pessoas (a receber por pessoa, dividido por mês, pendentes)
js/painel/comum.js     peças compartilhadas entre seções (filtro cruzado, recortes de lançamentos)
js/painel/graficos.js  ECharts (CDN, versão fixa, carregado sob demanda) e cores dos gráficos
js/painel/tabela.js    tabela de lançamentos (ordenação, busca, paginação, exportar CSV)
js/painel/anomalias.js gastos fora do padrão (acima de média + 2 desvios da categoria nos 12 meses anteriores)
js/painel/exportar.js  CSV para o Excel em português (; e vírgula decimal, sem biblioteca)
manifest.webmanifest   manifesto do PWA
icons/                 ícone do app
backup/                exportações diárias do banco, em JSON
db/                    notas sobre o esquema
```

Como é tudo estático (sem build), basta abrir `index.html` servido por HTTP — os módulos JS
usam `import`, que o navegador bloqueia em `file://`. Para testar localmente, sirva a pasta
com qualquer servidor estático (ex.: a extensão "Live Server" do VS Code, ou `npx serve`).

## Banco

As migrações ficam versionadas no próprio Supabase e estão listadas em `db/migracoes.txt`.
O backup diário é gerado pela função `exportar_dados()` e gravado em `backup/`.

## Backup

- `fazer_backup()` grava um snapshot JSON completo (`exportar_dados()`) na tabela
  `backup_diario`, que mantem os ultimos 30 dias. Agendado por `pg_cron` todos os
  dias as 06:10 UTC (03:10 em Brasilia).
- A tabela tem RLS ligado sem policies e `execute` revogado de `anon`/`authenticated`,
  ou seja: nao e acessivel pelo app, apenas pelo service role.
- Restaurar uma versao do HTML: `select restaurar_app(<id>)` (tabela `app_html_versao`,
  ultimas 30 versoes).
- **Atencao:** este repositorio e publico (necessario para o GitHub Pages), portanto
  nenhum export de dados deve ser commitado aqui.

### Copia off-site

O repositorio privado [ProjetoInvest-backup](https://github.com/leorgabriel/ProjetoInvest-backup)
guarda os ultimos 60 dias em JSON. Um GitHub Actions roda todo dia as 03:10, chama a
Edge Function `backup` (que exige o token da tabela `config_app` no header
`x-backup-token`) e commita o arquivo. O token nunca aparece em codigo: fica no
secret `BACKUP_TOKEN` daquele repositorio e no banco.
