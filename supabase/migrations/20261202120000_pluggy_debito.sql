-- Open Finance para contas bancárias de débito, isolado do modelo de crédito.
-- Aplicar no Supabase antes de publicar o frontend/Edge Function.

create table if not exists public.pluggy_debito_conta (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pluggy_account_id text not null,
  pluggy_account_name text not null,
  conta_id uuid not null,
  saldo_base numeric,
  saldo_atual numeric,
  moeda text,
  ativado_em timestamptz,
  saldo_atualizado_em timestamptz,
  sincronizado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, pluggy_account_id),
  unique (user_id, conta_id)
);

create table if not exists public.pluggy_debito_transacao (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pluggy_id text not null,
  pluggy_account_id text not null,
  data date,
  descricao text,
  valor numeric,
  status text,
  categoria text,
  operation_type text,
  moeda text,
  payload jsonb not null default '{}'::jsonb,
  sincronizado_em timestamptz not null default now(),
  primary key (user_id, pluggy_id)
);

create index if not exists pluggy_debito_transacao_conta_data_idx
  on public.pluggy_debito_transacao (user_id, pluggy_account_id, data desc);

alter table public.pluggy_debito_conta enable row level security;
alter table public.pluggy_debito_conta force row level security;
alter table public.pluggy_debito_transacao enable row level security;
alter table public.pluggy_debito_transacao force row level security;

revoke all on public.pluggy_debito_conta from public, anon, authenticated;
revoke all on public.pluggy_debito_transacao from public, anon, authenticated;
grant select, insert, update, delete on public.pluggy_debito_conta to authenticated;
grant select on public.pluggy_debito_transacao to authenticated;
grant all on public.pluggy_debito_conta, public.pluggy_debito_transacao to service_role;

create policy pluggy_debito_conta_select_own on public.pluggy_debito_conta
  for select to authenticated using (user_id = auth.uid());
create policy pluggy_debito_conta_insert_own on public.pluggy_debito_conta
  for insert to authenticated with check (user_id = auth.uid());
create policy pluggy_debito_conta_update_own on public.pluggy_debito_conta
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pluggy_debito_conta_delete_own on public.pluggy_debito_conta
  for delete to authenticated using (user_id = auth.uid());

create policy pluggy_debito_transacao_select_own on public.pluggy_debito_transacao
  for select to authenticated using (user_id = auth.uid());
