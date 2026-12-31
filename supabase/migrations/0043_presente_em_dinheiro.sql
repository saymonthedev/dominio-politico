-- Presente de boas festas em dinheiro do jogo (31/12), no lugar dos dias de jogo da 0042, que não chegaram
-- a sair (só havia o presente de teste).
--
-- Cada personagem em atividade da conta recebe uma vez por mundo, até o prazo. O dinheiro entra pelo motor do
-- jogo, junto com a marca do presente na ficha do personagem (abrir duas vezes não soma de novo); aqui fica
-- quem já recebeu e quanto. Conta criada depois do começo não entra.

set local lock_timeout = '5s';

drop function if exists public.gift_open(text);
drop table if exists private.gift_claims;
drop table if exists private.gifts;

create table private.gifts (
  id text primary key,
  -- em reais de 2026: nos mundos que já passaram disso, o jogo corrige pela inflação
  money int not null check (money between 1000 and 5000000),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  -- em teste: só esta conta vê o presente (vazio: todos os que já tinham conta no começo)
  only_for uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
alter table private.gifts enable row level security;

create table private.gift_claims (
  gift text not null references private.gifts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  world_id text not null,
  person_id text not null,
  -- quanto caiu na conta do personagem
  money bigint not null,
  claimed_at timestamptz not null default now(),
  primary key (gift, user_id, world_id)
);
create index gift_claims_user_idx on private.gift_claims (user_id);
alter table private.gift_claims enable row level security;

-- o presente mais recente (até 60 dias depois do prazo) e os personagens em atividade da conta, com o que
-- cada um já recebeu; null: não há presente
create or replace function public.gift_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'id', g.id, 'money', g.money, 'ends_at', g.ends_at,
      'open', now() < g.ends_at,
      'mine', u.created_at <= g.starts_at,
      'people', coalesce((
        select jsonb_agg(jsonb_build_object('world', o.world_id, 'person', o.person_id, 'name', p.name, 'money', c.money) order by o.world_id)
          from private.person_owners o
          join public.persons p on p.world_id = o.world_id and p.id = o.person_id and p.status = 'ACTIVE'
          left join private.gift_claims c on c.gift = g.id and c.user_id = u.id and c.world_id = o.world_id
         where o.user_id = u.id), '[]'::jsonb))
    from private.gifts g
    join auth.users u on u.id = (select auth.uid())
   where now() >= g.starts_at and now() < g.ends_at + interval '60 days' and (g.only_for is null or g.only_for = u.id)
   order by g.starts_at desc
   limit 1
$$;
revoke all on function public.gift_status() from public, anon;
grant execute on function public.gift_status() to authenticated;

-- registra que o personagem recebeu (o servidor do jogo chama depois de gravar o dinheiro no mundo)
create or replace function public.gift_done(p_secret text, p_gift text, p_user uuid, p_world text, p_person text, p_money bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into private.gift_claims (gift, user_id, world_id, person_id, money)
  values (p_gift, p_user, p_world, p_person, p_money)
  on conflict do nothing;
end $$;
revoke all on function public.gift_done(text, text, uuid, text, text, bigint) from public;
grant execute on function public.gift_done(text, text, uuid, text, text, bigint) to anon, authenticated;

notify pgrst, 'reload schema';
