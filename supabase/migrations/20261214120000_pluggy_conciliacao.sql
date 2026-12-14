-- Conciliação entre transações da Pluggy (cartão) e lançamentos manuais.
-- A comparação automática (valor + data próxima) roda no app; esta tabela guarda só
-- as decisões do usuário: vínculo manual a um lançamento, ou "ignorar".
create table if not exists public.pluggy_conciliacao (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pluggy_id text not null,
  lancamento_id uuid references public.lancamento(id) on delete set null,
  ignorado boolean not null default false,
  criado_em timestamptz not null default now(),
  primary key (user_id, pluggy_id)
);
alter table public.pluggy_conciliacao enable row level security;
create policy pluggy_conciliacao_dono on public.pluggy_conciliacao for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Qual forma de pagamento do app corresponde a cada conta da Pluggy.
create table if not exists public.pluggy_conta_vinculo (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conta_pluggy text not null,
  conta_id uuid not null references public.conta_pagamento(id) on delete cascade,
  primary key (user_id, conta_pluggy)
);
alter table public.pluggy_conta_vinculo enable row level security;
create policy pluggy_conta_vinculo_dono on public.pluggy_conta_vinculo for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- "Não é este lançamento": o par automático recusado, para não ser sugerido de novo.
alter table public.pluggy_conciliacao add column if not exists recusado uuid;

-- Fatura do Nubank (croma-platinum) -> Nubank Crédito.
insert into public.pluggy_conta_vinculo(user_id,conta_pluggy,conta_id)
values ('84591a7c-ebfc-4330-9d74-c09301009d11','bc595a35-3b34-4069-b048-3766c7f75c26','dd1ada18-c919-4d48-984a-37997ce3d154')
on conflict do nothing;
