# Redesign do ProjetoInvest inspirado no Visor

Repositório: `C:\Users\Leonardo\projects\ProjetoInvest` (PWA, HTML/CSS/JS sem framework, Supabase, GitHub Pages).

## Context
O usuário quer o ProjetoInvest visualmente e em usabilidade o mais próximo possível do Visor
(https://dashboard.visorfinance.app), mantendo identidade própria (roxo, sem logo/ilustrações do Visor).
Hoje há dois apps separados (`index.html` mobile e `painel.html` desktop) com ~420 linhas de CSS.
Resultado esperado: um app único e responsivo, com menu lateral no PC e pílula flutuante no celular,
componentes no estilo Visor e telas reorganizadas.

## Decisões já tomadas (não reabrir)
| Tema | Decisão |
|---|---|
| Cor de destaque | **Manter roxo `#7C5CFF`** (no lugar do azul do Visor) |
| Fonte | **DM Sans** (Google Fonts) + `font-variant-numeric: tabular-nums` |
| Estrutura | **Unificar** em `index.html`; `painel.html` vira redirecionamento para `index.html#analises` |
| Nav celular | **Pílula flutuante** com 4 ícones sem texto + **botão redondo "+" separado** à direita |
| Telas | Manter a lógica de Mês/Ano/Investimentos: **Mês vira "Início"** (cards), lista vira tela **Lançamentos**; Compromissos fica como card/seção dentro do Início |
| Pílula (celular) | **Início, Lançamentos, Compromissos (âncora no Início), Mais** — "Mais" abre gaveta com Ano, Investimentos, Open Finance, Ajustes |
| Início | Card "Você gastou X a mais/menos que a média" (destaque roxo, gráfico mês × média, **sem carrossel de dicas**), Rosca de categorias + ranking (abas Categorias \| Orçamento), Card contas a pagar, Resultado (receita × gasto vs mês anterior), Patrimônio, Alerta de saldo projetado negativo |
| Lançamentos | Linha do tempo de meses no topo, busca + barra de resumo, abas Extrato \| Categoria \| Tipo, **agrupado por dia** (Hoje/Ontem/data) |
| Formulários | Gaveta inferior no celular, **painel lateral direito no PC** (mesmo componente `sheet`) |
| Dicas automáticas | **Não** |
| Recursos do painel (filtros, tabela, fluxo, calendário, anomalias, CSV) | Tela **"Análises" só no PC** (≥1024px) |
| Gráficos | Manter **ECharts** de `js/painel/graficos.js`, só restilizar |
| Ordem | Base → casca → telas (fases abaixo) |
| Git | Branch **`redesign`**, **um commit por fase**; `main` segue no ar |

## Referência visual extraída do Visor (medida no DOM em 08/12/2026)
- Fundo app `#0F0F0F`; card `#1A1A1A`; superfície 2 / hover / pílula ativa `#2A2A2A`; borda ~`rgba(255,255,255,.06)`.
- Texto `#F8F9FA`; secundário `#B3B3B3`; terciário `#808080`; textos translúcidos (60%/50%/40%).
- Destaque Visor `#1760FD` → **no nosso app: `#7C5CFF`** (hover ~`#6A48F5`, fundo suave `rgba(124,92,255,.15)`).
- Negativo `#E7000B` (fundo `rgba(231,0,11,.15)`); positivo `#008236`/verde claro; laranja `#FF9E3D` (parcelas/destaque gráfico); azul claro para "contas fixas".
- Raios: 12px (cards/inputs, mais comum), 8px (pequenos), 16px (cards grandes), 6px (selos), 9999px (pílulas/abas).
- Fonte DM Sans; valores grandes ~32–40px peso 600–700 com legenda 14px cinza ao lado.
- Padrões: abas em pílula dentro dos cards; selo de variação (ícone + %, fundo translúcido verde/vermelho);
  ícone de categoria em quadradinho colorido 24px; etiqueta de categoria (pílula com cor da categoria a 15%);
  listas com linhas de 1px; menu ⋮ por linha; estados vazios com ícone + título + texto + botão primário.
- **Desktop:** menu lateral ~200px (grupos com rótulos pequenos cinza, item ativo com fundo + texto da cor de destaque, perfil no rodapé), topo fino com título, busca (atalho Ctrl+K), seletor de mês em pílula, sino e botão "+" quadrado colorido; grade de cards 2–3 colunas.
- **Mobile (390px):** sem menu lateral nem topo cheio; cards empilhados em 1 coluna com margem 12–16px; seções alternáveis viram fila de pílulas roláveis na horizontal; pílula de navegação flutuante no rodapé (cantos totais, fundo `#1A1A1A`, borda sutil, item ativo com fundo destaque suave) + círculo separado à direita.
- Telas observadas: Visão Geral, Transações (timeline de meses com saldos, futuros tracejados; resumo `qtd · entradas · saídas · saldo`; grupos por dia), Compromissos (card "Falta pagar neste ciclo", barras empilhadas próximos 6 meses parcelas × fixas, lista por data), Fluxo de Caixa, Contas, Cartões (cards de fatura fechada/ciclo atual com selo "Pago"), Categorias (rosca + árvore de categorias), Metas (estado vazio), Projeção (barras + linha de saldo projetado), Patrimônio.

**Primeiro passo da implementação:** salvar esta seção em `docs/referencia-visual.md` no repositório.

## Arquivos-chave (estado atual)
- `index.html` — shell mobile: `#login`, `#app > header .topo`, `main.wrap > section.tela#t-{mes,ano,guardado,of,cadastros}`, `#fab`, `nav#nav`.
- `css/estilo.css` (295 linhas; variáveis `--bg --s1 --s2 --bd --tx --mu --ac --ac-s --ok --er --wr --r --nav` no topo).
- `css/painel.css` (124 linhas; breakpoint único `max-width:1023px`).
- `js/nav.js` — `abrir(t)`, `carregar()`, `montarMeses()`, `sheetMesAno()`; liga `nav button[data-t]` e `#fab`.
- `js/mes.js` — `telaMes`, `secao`, `subsecao`, `linha(x,deb)`, `ligarSwipe`, `sheetNovoLancamento`, `formHTML/formEventos`, `sheetOrcamento`, `sheetEntrada`, `sheetItem`.
- `js/util.js` — `$`, `esc`, `brl`, `num`, `toast`, `erro`, `sheet(titulo,html,onMount)`, `fechar`, `sheetAberto`.
- `js/ano.js`, `js/guardado.js`, `js/openfinance.js`, `js/cadastros.js`, `js/debito.js`, `js/pluggy-debito.js`.
- `painel.html` + `js/painel/*` (`app.js` troca seção por `#hash`; `dados.js` busca paginada e agregações puras; `filtros.js`; `graficos.js` ECharts com `COR` e `BASE`; `visao.js`, `tabela.js`, `fluxo.js`, `patrimonio.js`, `pessoas.js`, `anomalias.js`, `exportar.js`, `sessao.js`).

## Fases

### Fase 0 — Preparação
- `git checkout -b redesign`; criar `docs/referencia-visual.md` (seção acima).

### Fase 1 — Base visual (`css/estilo.css`)
- Reescrever `:root` com tokens nomeados: `--bg #0F0F0F`, `--s1 #1A1A1A`, `--s2 #2A2A2A`, `--bd rgba(255,255,255,.06)`, `--tx #F8F9FA`, `--tx2 #B3B3B3`, `--mu #808080`, `--ac #7C5CFF`, `--ac-h`, `--ac-s rgba(124,92,255,.15)`, `--ok`, `--ok-s`, `--er #E7000B`, `--er-s`, `--wr #FF9E3D`, `--r-sm 8px`, `--r 12px`, `--r-lg 16px`, `--r-pill 9999px`, espaçamentos `--e1..--e6` (4/8/12/16/24/32), tipografia `--f-xs..--f-xxl`.
- **Manter os nomes antigos** (`--s1`, `--ac`, etc.) para não quebrar regras existentes; só mudar valores.
- `<link>` DM Sans (400/500/600/700, `display=swap`) em `index.html` e `painel.html`; `body{font-family:"DM Sans",…; font-variant-numeric:tabular-nums}`.
- Atualizar `COR` e `BASE.textStyle.fontFamily` em `js/painel/graficos.js` para os tokens novos (séries: roxo, laranja `#FF9E3D`, verde, vermelho).
- `theme-color` → `#0F0F0F`.
- Commit: "Phase 1: Visor-style design tokens and DM Sans".

### Fase 2 — Componentes (CSS + helpers em `js/ui.js` novo)
Classes CSS reutilizáveis: `.card`, `.card--destaque` (borda e rodapé roxos), `.valor-g` + `.legenda`, `.selo.selo--ok/.selo--er`, `.abas` (pílulas; reaproveitar `.seg` existente se compatível), `.cat-ico` (quadradinho colorido), `.cat-tag`, `.linha-lanc` (ícone · título/sub · tag · valor · ⋮), `.grupo-dia`, `.vazio`, `.skel` (carregamento), `.btn`/`.btn--primario`/`.btn--ghost`, `.pilula-nav`, `.fab-redondo`.
Helpers JS pequenos em `js/ui.js`: `card(titulo,corpo,{destaque})`, `selo(variacao)`, `abas(id,opcoes,ativa,onTroca)`, `vazio(icone,titulo,texto,acao)`, `grupoPorDia(itens,campoData)`.
- `sheet()` em `js/util.js`: adicionar classe que no ≥1024px vira **painel lateral direito** (largura 420px, altura total, animação da direita) e no celular continua gaveta inferior. Mesma API, nenhum chamador muda.
- Commit: "Phase 2: shared UI components".

### Fase 3 — Casca unificada e responsiva (`index.html`, `js/nav.js`, CSS)
- Layout: `<aside class="lateral">` (≥1024px: 220px fixo; 768–1023px: recolhido só ícones; <768px: oculto) + `<header class="topo">` (título da tela, busca Ctrl+K — opcional, ver "Fora do escopo" —, seletor de mês em pílula, botão "+") + `<main>`.
- Menu lateral com grupos: **Organização** (Início, Lançamentos), **Controle** (Ano, Investimentos, Open Finance), **Análises** (só ≥1024px), rodapé (Ajustes, Sair, nome do usuário).
- Celular: `nav#nav` vira `.pilula-nav` flutuante (Início, Lançamentos, Compromissos → `abrir("inicio")` + rolar até `#card-compromissos`, Mais → gaveta com Ano, Investimentos, Open Finance, Ajustes, Sair) + `#fab` vira `.fab-redondo` ao lado. Respeitar `env(safe-area-inset-bottom)`; `main` com `padding-bottom` suficiente.
- Roteamento: `abrir(t)` passa a refletir em `location.hash` (`#inicio`, `#lancamentos`, `#ano`, `#guardado`, `#of`, `#cadastros`, `#analises`) e ler o hash na carga (reaproveitar a ideia de `js/painel/app.js`).
- Novas sections: `#t-inicio` (ex-`t-mes`), `#t-lancamentos`, `#t-analises`.
- Alvos de toque ≥44px; `:focus-visible` com anel roxo.
- Commit: "Phase 3: unified responsive shell".

### Fase 4 — Tela Início (`js/mes.js` → dividir em `js/inicio.js` + `js/lancamentos.js`; formulários continuam em `mes.js` ou vão para `js/form-lancamento.js`)
Grade: 1 coluna no celular, 2–3 colunas ≥1024px (como na Visão Geral do Visor).
1. **Card destaque "Você gastou R$ X a mais/menos este mês"** — gasto acumulado até hoje vs média dos 3 meses anteriores até o mesmo dia; mini gráfico ECharts (linha mês atual + linha tracejada média). Reaproveitar o cálculo de projeção já existente na tela Mês.
2. **Rosca de categorias + ranking** com abas Categorias | Orçamento (Orçamento = barras de progresso com o que hoje está em `sheetOrcamento`/orçamento por categoria).
3. **Contas a pagar** (`#card-compromissos`) — recorrências/parcelas do mês ainda não vencidas/pagas: ícones, "N contas a pagar · Total R$ X · Até dd/mm"; toque expande lista por data.
4. **Resultado** — receita (`entrada`) × gasto do mês, valor e selo vs mês anterior; aba "Divisão" com o que pessoas devem (rateio, já existe).
5. **Patrimônio** — total de `investimento` com variação no mês e mini gráfico (reaproveitar `js/painel/patrimonio.js`).
6. **Alerta de saldo** — só aparece se a projeção (tela Ano já projeta 3/6/12 meses) indicar saldo negativo.
- Todos os cards com estado vazio e skeleton.
- Commit: "Phase 4: Início screen".

### Fase 5 — Tela Lançamentos (`js/lancamentos.js`)
- **Linha do tempo de meses** no topo: faixa rolável horizontal com ~6 meses passados e 6 futuros, saldo de cada mês (vermelho/verde), futuros com linha tracejada; clicar troca `S.mes/S.ano` (substitui o `sheetMesAno` no celular, que continua disponível pelo topo).
- **Abas** Extrato | Categoria | Tipo (Tipo = à vista / parcelado / fixo / débito Pluggy).
- **Busca** (texto, filtra no cliente) + **barra de resumo**: quantidade · entradas · saídas · saldo do filtro.
- **Agrupado por dia** (Hoje, Ontem, "qua, 10 de dezembro"), linhas no padrão `.linha-lanc` reaproveitando `linha(x,deb)` e `ligarSwipe` de `mes.js` (swipe continua no celular; ⋮ com Editar/Excluir no PC).
- Faturas e débito (`js/debito.js`, `js/pluggy-debito.js`) mantêm a lógica, só visual novo.
- Commit: "Phase 5: Lançamentos screen".

### Fase 6 — Restilizar Ano, Investimentos, Open Finance, Ajustes
- Aplicar `.card`, `.abas`, `.valor-g`, `.selo`, `.vazio` em `js/ano.js`, `js/guardado.js`, `js/openfinance.js`, `js/cadastros.js`. Sem mudar regras de negócio.
- Ano: estilo "Fluxo de Caixa"/"Projeção" do Visor (barras resultado + linha saldo projetado).
- Investimentos: estilo "Patrimônio" (card destaque com patrimônio líquido + gráfico de evolução + composição em rosca).
- Login (`#login`): centralizado, card `--s1`, botão primário roxo.
- Commit: "Phase 6: restyle remaining screens".

### Fase 7 — Análises (PC) e aposentadoria do painel
- Montar `#t-analises` reaproveitando `js/painel/*` (filtros, visão, tabela, fluxo, patrimônio, pessoas, anomalias, exportar). Mover a carga de `js/painel/app.js` para uma função `telaAnalises()` chamada por `carregar()`; usar a sessão do app (remover login próprio de `js/painel/sessao.js`).
- Item "Análises" só aparece ≥1024px; se a janela encolher estando nela, mostrar aviso "disponível no computador".
- `painel.html` → página mínima que redireciona para `index.html#analises`. Unir `css/painel.css` ao `estilo.css` ou importar só nessa tela.
- Atualizar `README.md` (estrutura e telas).
- Commit: "Phase 7: Análises screen, retire painel.html".

## Fora do escopo (decidido)
Carrossel de dicas automáticas; telas novas sem dados (Metas, Desejos, Compromissos como tela própria); trocar cor para azul; logo/ilustrações/ícones do Visor. Busca global Ctrl+K: opcional, só se sobrar tempo na Fase 3.

## Verificação (a cada fase)
1. Servir localmente: `npx serve .` (ou `python -m http.server 8080`) na raiz do repo e abrir `http://localhost:8080`.
2. Testar nas larguras **390px, 768px, 1024px, 1440px** (DevTools → modo dispositivo): nada cortado, sem rolagem horizontal, pílula não cobre conteúdo, painel lateral do `sheet` no PC.
3. Fluxos que não podem quebrar: login/logout; novo lançamento à vista, parcelado e fixo com rateio; editar/excluir (swipe no celular, ⋮ no PC); orçamento; baixa de fatura; troca de mês; tela Ano; Investimentos; Open Finance sincroniza.
4. Console sem erros; Lighthouse (Acessibilidade ≥ 90, contraste ok); PWA continua instalável (`manifest.webmanifest`, `theme-color`).
5. Comparar lado a lado com os prints/descrição de `docs/referencia-visual.md`.
6. Ao final da Fase 7: abrir `painel.html` e confirmar redirecionamento; merge de `redesign` em `main` **só com aprovação do usuário**.

## Como iniciar na nova janela do VS Code
Abrir `C:\Users\Leonardo\projects\ProjetoInvest`, iniciar o Claude Code e colar:
> "Execute o plano de redesign descrito em `docs/referencia-visual.md` e no plano abaixo, começando pela Fase 0, um commit por fase na branch `redesign`. Pare ao fim de cada fase para eu revisar." (+ colar este plano)
