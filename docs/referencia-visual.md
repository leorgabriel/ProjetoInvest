# Referência visual extraída do Visor

Base para o redesign descrito em [plano-redesign.md](plano-redesign.md). Medida no DOM de https://dashboard.visorfinance.app em 08/12/2026.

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

