-- Presente de boas festas e avisos por e-mail (30/12).
--
-- Presente: dias de jogo para quem já tinha conta quando ele começou. Cada jogador abre o seu em
-- /presente, uma vez, até o prazo; os dias contam da abertura e somam ao que a conta ainda tem. Conta
-- criada depois do começo não entra (senão, bastaria criar outra conta para jogar de graça).
--
-- Correio: fila de e-mails para os jogadores. A tarefa de 15 em 15 minutos manda um punhado por vez,
-- dentro do limite diário do serviço de e-mail (a recuperação de senha usa o mesmo limite e fica com
-- uma folga). Quem pediu para sair da lista não recebe. Só o servidor do jogo, com o segredo, lê a fila.

set local lock_timeout = '5s';

create table if not exists private.gifts (
  id text primary key,
  days int not null check (days between 1 and 60),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  -- em teste: só esta conta vê o presente (vazio: todos os que já tinham conta no começo)
  only_for uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
alter table private.gifts enable row level security;

create table if not exists private.gift_claims (
  gift text not null references private.gifts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  paid_until timestamptz not null,
  primary key (gift, user_id)
);
create index if not exists gift_claims_user_idx on private.gift_claims (user_id);
alter table private.gift_claims enable row level security;

-- o presente mais recente (até 60 dias depois do prazo) e a situação da conta nele; null: não há presente
create or replace function public.gift_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'id', g.id, 'days', g.days, 'ends_at', g.ends_at,
      'open', now() < g.ends_at,
      'mine', u.created_at <= g.starts_at,
      'opened_at', c.claimed_at, 'until', c.paid_until)
    from private.gifts g
    join auth.users u on u.id = (select auth.uid())
    left join private.gift_claims c on c.gift = g.id and c.user_id = u.id
   where now() >= g.starts_at and now() < g.ends_at + interval '60 days' and (g.only_for is null or g.only_for = u.id)
   order by g.starts_at desc
   limit 1
$$;
revoke all on function public.gift_status() from public, anon;
grant execute on function public.gift_status() to authenticated;

-- abre o presente: soma os dias uma vez por conta (a linha do resgate é a trava de dois cliques juntos)
create or replace function public.gift_open(p_gift text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  g private.gifts;
  born timestamptz;
  until timestamptz;
begin
  if uid is null then return jsonb_build_object('ok', false, 'why', 'ENTRAR'); end if;
  select * into g from private.gifts x where x.id = p_gift;
  if not found or now() < g.starts_at or g.only_for <> uid then return jsonb_build_object('ok', false, 'why', 'NAO_EXISTE'); end if;
  select c.paid_until into until from private.gift_claims c where c.gift = g.id and c.user_id = uid;
  if found then return jsonb_build_object('ok', true, 'already', true, 'days', g.days, 'until', until); end if;
  if now() >= g.ends_at then return jsonb_build_object('ok', false, 'why', 'ENCERRADO'); end if;
  select u.created_at into born from auth.users u where u.id = uid;
  if born is null or born > g.starts_at then return jsonb_build_object('ok', false, 'why', 'CONTA_NOVA'); end if;

  insert into private.gift_claims (gift, user_id, paid_until) values (g.id, uid, now()) on conflict do nothing;
  if not found then
    select c.paid_until into until from private.gift_claims c where c.gift = g.id and c.user_id = uid;
    return jsonb_build_object('ok', true, 'already', true, 'days', g.days, 'until', until);
  end if;
  insert into public.subscriptions as s (user_id, paid_until, updated_at)
  values (uid, now() + make_interval(days => g.days), now())
  on conflict (user_id) do update
    set paid_until = greatest(s.paid_until, now()) + make_interval(days => g.days), updated_at = now()
  returning s.paid_until into until;
  update private.gift_claims set paid_until = until where gift = g.id and user_id = uid;
  return jsonb_build_object('ok', true, 'already', false, 'days', g.days, 'until', until);
end $$;
revoke all on function public.gift_open(text) from public, anon;
grant execute on function public.gift_open(text) to authenticated;

-- ---------------------------------------------------------------- correio

create table if not exists private.mailings (
  id text primary key,
  -- modelo do e-mail no código (apps/web/lib/correio.ts)
  template text not null,
  params jsonb not null default '{}',
  status text not null default 'PAUSADO' check (status in ('PAUSADO', 'ENVIANDO', 'CONCLUIDO')),
  -- quantos por dia, somando todas as remessas (o plano gratuito do serviço permite 100)
  per_day int not null default 80 check (per_day between 0 and 5000),
  -- o serviço recusou por limite: só tenta de novo depois
  hold_until timestamptz,
  quota text,
  created_at timestamptz not null default now()
);
alter table private.mailings enable row level security;

create table if not exists private.mail_queue (
  mailing text not null references private.mailings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position int not null default 0,
  status text not null default 'PENDENTE' check (status in ('PENDENTE', 'ENVIANDO', 'ENVIADO', 'FALHOU', 'PULADO')),
  tries int not null default 0,
  taken_at timestamptz,
  sent_at timestamptz,
  provider_id text,
  error text,
  primary key (mailing, user_id)
);
create index if not exists mail_queue_todo_idx on private.mail_queue (mailing, position) where status in ('PENDENTE', 'ENVIANDO');
create index if not exists mail_queue_sent_idx on private.mail_queue (sent_at) where status = 'ENVIADO';
alter table private.mail_queue enable row level security;

create table if not exists private.mail_optout (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.mail_optout enable row level security;

-- separa os próximos e-mails a mandar (com o endereço e o nome do personagem mais recente da conta)
create or replace function public.mail_take(p_secret text, p_max int default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  room int;
  res jsonb;
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from private.mailings m where m.status = 'ENVIANDO' and (m.hold_until is null or m.hold_until <= now())) then
    return '[]'::jsonb;
  end if;
  update private.mail_queue q set status = 'PULADO', error = 'saiu da lista'
   where q.status = 'PENDENTE' and exists (select 1 from private.mail_optout o where o.user_id = q.user_id);
  -- ficou no meio do caminho (o servidor parou): tenta de novo; o serviço reconhece a mesma chave e não manda duas vezes
  update private.mail_queue q set status = case when q.tries < 4 then 'PENDENTE' else 'FALHOU' end
   where q.status = 'ENVIANDO' and q.taken_at < now() - interval '10 minutes';

  select greatest(0, max(m.per_day) - (select count(*) from private.mail_queue s where s.status in ('ENVIADO', 'ENVIANDO') and coalesce(s.sent_at, s.taken_at) > now() - interval '24 hours'))::int
    into room
    from private.mailings m where m.status = 'ENVIANDO' and (m.hold_until is null or m.hold_until <= now());

  with pick as (
    select q.mailing, q.user_id
      from private.mail_queue q
      join private.mailings m on m.id = q.mailing and m.status = 'ENVIANDO' and (m.hold_until is null or m.hold_until <= now())
     where q.status = 'PENDENTE'
     order by q.position, q.user_id
     limit least(greatest(p_max, 0), room)
     for update of q skip locked
  ), took as (
    update private.mail_queue q set status = 'ENVIANDO', tries = q.tries + 1, taken_at = now(), error = null
      from pick p where q.mailing = p.mailing and q.user_id = p.user_id
    returning q.mailing, q.user_id, q.position
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'mailing', t.mailing, 'user', t.user_id, 'email', u.email, 'template', m.template, 'params', m.params,
      'name', (
        select p.name from private.person_owners o
          join public.persons p on p.world_id = o.world_id and p.id = o.person_id
         where o.user_id = t.user_id and p.status = 'ACTIVE' order by o.world_id desc limit 1)
    ) order by t.position), '[]'::jsonb)
    into res
    from took t
    join private.mailings m on m.id = t.mailing
    join auth.users u on u.id = t.user_id;
  return res;
end $$;
revoke all on function public.mail_take(text, int) from public;
grant execute on function public.mail_take(text, int) to anon, authenticated;

-- registra o resultado; p_hold: minutos de espera quando o serviço recusa por limite
create or replace function public.mail_done(p_secret text, p_results jsonb, p_quota text default null, p_hold int default 0)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  update private.mail_queue q
     set status = x.status,
         sent_at = case when x.status = 'ENVIADO' then now() else q.sent_at end,
         tries = case when x.status = 'PENDENTE' then greatest(0, q.tries - 1) else q.tries end,
         provider_id = coalesce(x.id, q.provider_id),
         error = left(x.error, 300)
    from jsonb_to_recordset(p_results) as x (mailing text, "user" uuid, status text, id text, error text)
   where q.mailing = x.mailing and q.user_id = x."user" and x.status in ('ENVIADO', 'FALHOU', 'PENDENTE');
  update private.mailings m
     set quota = coalesce(p_quota, m.quota),
         hold_until = case when p_hold > 0 then now() + make_interval(mins => p_hold) else m.hold_until end
   where m.status = 'ENVIANDO';
  update private.mailings m set status = 'CONCLUIDO'
   where m.status = 'ENVIANDO' and not exists (select 1 from private.mail_queue q where q.mailing = m.id and q.status in ('PENDENTE', 'ENVIANDO'));
end $$;
revoke all on function public.mail_done(text, jsonb, text, int) from public;
grant execute on function public.mail_done(text, jsonb, text, int) to anon, authenticated;

-- sai da lista de avisos (link do próprio e-mail, conferido pelo servidor) ou volta para ela
create or replace function public.mail_optout(p_secret text, p_user uuid, p_out boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_out then
    insert into private.mail_optout (user_id) select u.id from auth.users u where u.id = p_user on conflict do nothing;
  else
    delete from private.mail_optout where user_id = p_user;
  end if;
end $$;
revoke all on function public.mail_optout(text, uuid, boolean) from public;
grant execute on function public.mail_optout(text, uuid, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
