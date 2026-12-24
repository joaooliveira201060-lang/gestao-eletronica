-- Registros da Eletrônica: instalação do banco no Supabase.
-- Cole tudo em SQL Editor e clique em Run. Pode ser executado de novo sem apagar dados.

create table if not exists public.reg_equipe (
  id uuid primary key references auth.users(id) on delete restrict,
  nome text not null unique,
  papel text not null check (papel in ('gestor','tecnico','diretoria')),
  faz_distribuicao boolean not null default false,
  faz_laudo boolean not null default false,
  ativo boolean not null default true
);
create table if not exists public.reg_registros (
  id text primary key,
  tipo text not null check (tipo in ('pro','dis','lau','ate')),
  dados jsonb not null,
  criado_por uuid, criado_em timestamptz not null default now(),
  atualizado_por uuid, atualizado_em timestamptz not null default now()
);
create table if not exists public.reg_liberacoes (
  id text primary key references public.reg_registros(id),
  dados jsonb not null,
  por uuid, em timestamptz not null default now()
);
create table if not exists public.reg_rates (
  id text primary key,
  numero text not null constraint reg_rates_numero unique,
  laudo_id text constraint reg_rates_laudo unique references public.reg_registros(id),
  status text not null default 'rascunho',
  conclusao text not null default '',
  dados jsonb not null,
  criado_por uuid, criado_em timestamptz not null default now(),
  atualizado_por uuid, atualizado_em timestamptz not null default now()
);

create or replace function public.reg_papel() returns text
language sql stable security definer set search_path = '' as
$$ select papel from public.reg_equipe where id = auth.uid() and ativo $$;
revoke all on function public.reg_papel() from public, anon;
grant execute on function public.reg_papel() to authenticated;

-- Registra quem criou e quem alterou, sem depender da página.
create or replace function public.reg_carimbo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.criado_por := auth.uid(); new.criado_em := now();
  else new.id := old.id; new.criado_por := old.criado_por; new.criado_em := old.criado_em; end if;
  new.atualizado_por := auth.uid(); new.atualizado_em := now();
  return new;
end $$;

-- Regras do setor.
create or replace function public.reg_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.tipo <> old.tipo then raise exception 'O tipo do registro não pode mudar'; end if;
    if old.dados ? 'anulado' then raise exception 'Registro anulado não pode ser alterado'; end if;
    if exists (select 1 from public.reg_liberacoes l where l.id = old.id) then
      raise exception 'Registro liberado não pode ser alterado'; end if;
  end if;
  if new.dados->>'tipo' is distinct from new.tipo then raise exception 'Tipo inconsistente'; end if;
  if new.tipo = 'pro' and (coalesce(new.dados->>'exe','') = '' or new.dados->>'exe' = new.dados->>'resp') then
    raise exception 'Na produção, quem executa não inspeciona'; end if;
  return new;
end $$;
create or replace function public.reg_liberar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.reg_registros r where r.id = new.id
     and r.tipo in ('pro','dis') and not r.dados ? 'anulado') then
    raise exception 'Este registro não pode ser liberado'; end if;
  new.por := auth.uid(); new.em := now();
  return new;
end $$;

revoke all on function public.reg_carimbo(), public.reg_regras(), public.reg_liberar() from public, anon, authenticated;

drop trigger if exists carimbo on public.reg_registros;
create trigger carimbo before insert or update on public.reg_registros for each row execute function public.reg_carimbo();
drop trigger if exists regras on public.reg_registros;
create trigger regras before insert or update on public.reg_registros for each row execute function public.reg_regras();
drop trigger if exists carimbo on public.reg_rates;
create trigger carimbo before insert or update on public.reg_rates for each row execute function public.reg_carimbo();
drop trigger if exists liberar on public.reg_liberacoes;
create trigger liberar before insert on public.reg_liberacoes for each row execute function public.reg_liberar();

-- Acesso: só quem está em reg_equipe. Diretoria apenas consulta. Só o gestor libera.
alter table public.reg_equipe enable row level security;
alter table public.reg_registros enable row level security;
alter table public.reg_liberacoes enable row level security;
alter table public.reg_rates enable row level security;
revoke all on public.reg_equipe, public.reg_registros, public.reg_liberacoes, public.reg_rates from anon, authenticated;
grant select on public.reg_equipe to authenticated;
grant select, insert, update on public.reg_registros to authenticated;
grant select, insert, delete on public.reg_liberacoes to authenticated;
grant select, insert, update, delete on public.reg_rates to authenticated;

drop policy if exists ver on public.reg_equipe;
create policy ver on public.reg_equipe for select to authenticated using (public.reg_papel() is not null);
drop policy if exists ver on public.reg_registros;
create policy ver on public.reg_registros for select to authenticated using (public.reg_papel() is not null);
drop policy if exists criar on public.reg_registros;
create policy criar on public.reg_registros for insert to authenticated with check (public.reg_papel() in ('gestor','tecnico'));
drop policy if exists alterar on public.reg_registros;
create policy alterar on public.reg_registros for update to authenticated using (public.reg_papel() in ('gestor','tecnico'));
drop policy if exists ver on public.reg_liberacoes;
create policy ver on public.reg_liberacoes for select to authenticated using (public.reg_papel() is not null);
drop policy if exists criar on public.reg_liberacoes;
create policy criar on public.reg_liberacoes for insert to authenticated with check (public.reg_papel() = 'gestor');
drop policy if exists apagar on public.reg_liberacoes;
create policy apagar on public.reg_liberacoes for delete to authenticated using (public.reg_papel() = 'gestor');
drop policy if exists ver on public.reg_rates;
create policy ver on public.reg_rates for select to authenticated using (public.reg_papel() is not null);
drop policy if exists criar on public.reg_rates;
create policy criar on public.reg_rates for insert to authenticated with check (public.reg_papel() in ('gestor','tecnico'));
drop policy if exists alterar on public.reg_rates;
create policy alterar on public.reg_rates for update to authenticated using (public.reg_papel() in ('gestor','tecnico'));
drop policy if exists apagar on public.reg_rates;
create policy apagar on public.reg_rates for delete to authenticated using (public.reg_papel() in ('gestor','tecnico') and status = 'rascunho');

-- Fotos do RATE, em espaço privado.
insert into storage.buckets (id, name, public) values ('reg-fotos','reg-fotos',false) on conflict (id) do nothing;
drop policy if exists reg_fotos_ver on storage.objects;
create policy reg_fotos_ver on storage.objects for select to authenticated using (bucket_id = 'reg-fotos' and public.reg_papel() is not null);
drop policy if exists reg_fotos_criar on storage.objects;
create policy reg_fotos_criar on storage.objects for insert to authenticated with check (bucket_id = 'reg-fotos' and public.reg_papel() in ('gestor','tecnico'));
