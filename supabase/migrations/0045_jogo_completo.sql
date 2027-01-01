-- Jogo completo (01/01/2027): no lugar da assinatura, um pagamento só, e a conta não vence mais.
--
-- O acesso continua sendo uma data, até quando a conta joga (subscriptions.paid_until). No jogo completo
-- ela vira uma data que não chega (1/1/2200): o portão do site e tudo o que lê essa data seguem iguais.
-- full_at diz desde quando a conta tem o jogo completo; days_until, até quando ela jogaria sem nenhum
-- pagamento (teste grátis e dias de convite), que é para onde ela volta se o dinheiro for devolvido.
--
-- Qualquer pagamento aprovado dá o jogo completo, também um Pix gerado no preço antigo e pago depois da
-- troca. Quem já tinha pago a assinatura (R$ 3, R$ 3,50 ou R$ 29,90) ganha o jogo completo aqui. Convite
-- segue igual: 7 dias para quem convidou, quando o amigo paga pela primeira vez.
--
-- Para voltar à assinatura, basta trocar private.pay_days pela regra anotada nela: quem tem o jogo
-- completo continua com ele.

set local lock_timeout = '5s';

alter table public.subscriptions
  add column if not exists full_at timestamptz,
  add column if not exists days_until timestamptz;
comment on column public.subscriptions.full_at is 'desde quando a conta tem o jogo completo, sem vencimento; nulo: joga por dias';
comment on column public.subscriptions.days_until is 'com o jogo completo: até quando a conta jogaria sem nenhum pagamento (volta a valer se o dinheiro for devolvido)';

-- a data que não chega
create or replace function private.full_until()
returns timestamptz language sql immutable set search_path = '' as $$
  select timestamptz '2200-01-01 00:00:00+00'
$$;

-- dias de jogo que um pagamento vale, pelo valor pago; nulo: o jogo completo.
-- Para voltar à assinatura, sem tirar nada de quem comprou:
--   select case when p_amount >= 29 then 365 when p_amount >= 19 then null else 30 end
create or replace function private.pay_days(p_amount numeric)
returns int language sql immutable set search_path = '' as $$
  select null::int
$$;

-- soma dias à conta, a partir de agora ou do fim dos dias que ela tem (com o jogo completo, ficam guardados)
create or replace function private.add_days(p_user uuid, p_days int)
returns void language sql set search_path = '' as $$
  insert into public.subscriptions as s (user_id, paid_until, updated_at)
  values (p_user, now() + make_interval(days => p_days), now())
  on conflict (user_id) do update
    set paid_until = case when s.full_at is null then greatest(s.paid_until, now()) + make_interval(days => p_days) else s.paid_until end,
        days_until = case when s.full_at is null then s.days_until else greatest(s.days_until, now()) + make_interval(days => p_days) end,
        updated_at = now();
$$;
revoke all on function private.add_days(uuid, int) from public;

-- dá o jogo completo à conta; falso: ela já tinha
create or replace function private.grant_full(p_user uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  n int;
begin
  insert into public.subscriptions as s (user_id, paid_until, full_at, days_until, updated_at)
  values (p_user, private.full_until(), now(), now(), now())
  on conflict (user_id) do update
    set days_until = s.paid_until, paid_until = private.full_until(), full_at = now(), updated_at = now()
    where s.full_at is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function private.grant_full(uuid) from public;

create or replace function public.pay_register(p_secret text, p_payment text, p_user uuid, p_amount numeric, p_status text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  changed boolean;
  until timestamptz;
  n_days int := private.pay_days(p_amount);
  inviter_id uuid;
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  -- conta excluída depois de gerar o Pix: o pagamento fica registrado, sem dono e sem crédito
  if p_user is not null and not exists (select 1 from auth.users u where u.id = p_user) then p_user := null; end if;
  insert into private.payments (id, user_id, amount, status, approved_at)
  values (p_payment, p_user, p_amount, p_status, case when p_status = 'approved' then now() end)
  on conflict (id) do update
    set status = excluded.status,
        approved_at = coalesce(private.payments.approved_at, excluded.approved_at);

  if p_status = 'approved' and p_user is not null then
    -- credita uma vez só por pagamento (a trava da linha segura duas conferências ao mesmo tempo)
    update private.payments set credited = true where id = p_payment and not credited returning true into changed;
    if coalesce(changed, false) then
      if n_days is not null then
        perform private.add_days(p_user, n_days);
      elsif not private.grant_full(p_user) then
        -- pagou de novo sem precisar (dois Pix abertos): vai para o painel, para o dinheiro ser devolvido
        insert into private.app_errors (source, path, message)
        values ('pagamento', '/comprar', format('Pagamento repetido: a conta já tinha o jogo completo. Devolva R$ %s no Mercado Pago (pagamento %s).', replace(to_char(p_amount, 'FM999990.00'), '.', ','), p_payment));
      end if;
      -- primeiro pagamento de quem chegou por convite: quem convidou ganha 7 dias
      if not exists (select 1 from private.payments x where x.user_id = p_user and x.credited and x.id <> p_payment) then
        select r.inviter into inviter_id from private.referrals r
         where r.invited = p_user and r.rewarded_at is null and r.inviter is not null and r.inviter <> p_user
         for update;
        if inviter_id is not null then
          perform private.add_days(inviter_id, 7);
          update private.referrals set rewarded_at = now() where invited = p_user;
        end if;
      end if;
    end if;
  elsif p_status in ('refunded', 'charged_back', 'cancelled') then
    -- devolvido ou contestado depois de creditado: sai o que o pagamento deu
    update private.payments set credited = false where id = p_payment and credited returning true into changed;
    if coalesce(changed, false) then
      update public.subscriptions s
         set paid_until = case when s.full_at is null then s.paid_until - make_interval(days => coalesce(n_days, 0)) else coalesce(s.days_until, now()) end,
             full_at = null, days_until = null, updated_at = now()
       where s.user_id = p_user
         -- com outro pagamento valendo, a conta continua com o jogo completo
         and (s.full_at is null or not exists (select 1 from private.payments x where x.user_id = p_user and x.credited));
    end if;
  end if;

  select s.paid_until into until from public.subscriptions s where s.user_id = p_user;
  return until;
end $$;
revoke all on function public.pay_register(text, text, uuid, numeric, text) from public;
grant execute on function public.pay_register(text, text, uuid, numeric, text) to anon, authenticated;

-- quem já tinha pago a assinatura ganha o jogo completo, com a data da troca em full_at: a tela de
-- pagamento reconhece essas contas por ela (apps/web/lib/price.ts). Em days_until fica a data sem os dias
-- que foram pagos (30 por Pix mensal, 365 pelo anual): somando de volta, dá para saber até quando ia a
-- assinatura
update public.subscriptions s
   set days_until = s.paid_until - make_interval(days => p.days),
       paid_until = private.full_until(), full_at = timestamptz '2027-01-01 00:00:00-03', updated_at = now()
  from (
    select x.user_id, sum(case when x.amount >= 29 then 365 else 30 end)::int as days
      from private.payments x
     where x.credited and x.user_id is not null
     group by x.user_id
  ) p
 where p.user_id = s.user_id and s.full_at is null;

-- /admin: a mesma retenção, com quantas contas têm o jogo completo e quantas compraram no preço único
create or replace function public.admin_retention(p_secret text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  res jsonb;
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  with users as (
    select u.id, u.created_at from auth.users u where u.email_confirmed_at is not null
  ),
  owners as (
    select distinct o.user_id from private.person_owners o
  ),
  paid as (
    select p.user_id, p.amount, p.approved_at from private.payments p where p.credited and p.user_id is not null
  ),
  first_paid as (
    select user_id, min(approved_at) as at from paid group by user_id
  ),
  ev as (
    select o.user_id, e.created_at
      from public.worlds w
      cross join lateral (
        select x.actors, x.created_at from public.world_events x
         where x.world_id = w.id and x.type = any (private.player_event_types()) and x.created_at > now() - interval '30 days'
      ) e
      join private.person_owners o on o.world_id = w.id and o.person_id = e.actors[1]
  ),
  -- uma passada só pelos eventos: a última atividade de cada conta e quantas contas jogaram em cada dia
  ev_user as (
    select user_id, max(created_at) as last_at from ev group by user_id
  ),
  ev_day as (
    select (created_at at time zone 'America/Sao_Paulo')::date as d, count(distinct user_id) as n from ev group by 1
  ),
  days as (
    select generate_series((now() at time zone 'America/Sao_Paulo')::date - 13, (now() at time zone 'America/Sao_Paulo')::date, interval '1 day')::date as d
  )
  select jsonb_build_object(
    'accounts', (select count(*) from users),
    'accounts_7d', (select count(*) from users where created_at > now() - interval '7 days'),
    'accounts_30d', (select count(*) from users where created_at > now() - interval '30 days'),
    'with_character', (select count(*) from users u join owners o on o.user_id = u.id),
    'with_character_30d', (select count(*) from users u join owners o on o.user_id = u.id where u.created_at > now() - interval '30 days'),
    -- de quem criou a conta há 2 a 30 dias e jogou: quantos voltaram depois do primeiro dia
    'cohort_30d', (select count(*) from users u join ev_user x on x.user_id = u.id where u.created_at between now() - interval '30 days' and now() - interval '2 days'),
    'returned_30d', (select count(*) from users u join ev_user x on x.user_id = u.id where u.created_at between now() - interval '30 days' and now() - interval '2 days' and x.last_at > u.created_at + interval '1 day'),
    'active_24h', (select count(distinct user_id) from ev where created_at > now() - interval '24 hours'),
    'active_7d', (select count(distinct user_id) from ev where created_at > now() - interval '7 days'),
    'trials', (select count(*) from public.subscriptions s where s.trial_at is not null),
    'trials_paid', (select count(*) from public.subscriptions s join first_paid f on f.user_id = s.user_id where s.trial_at is not null),
    'paying', (select count(*) from public.subscriptions s where s.paid_until > now() + interval '2 hours' and exists (select 1 from first_paid f where f.user_id = s.user_id)),
    'lapsed_30d', (select count(*) from public.subscriptions s where s.paid_until <= now() and s.paid_until > now() - interval '30 days' and exists (select 1 from first_paid f where f.user_id = s.user_id)),
    'revenue_month', (select coalesce(sum(amount), 0) from paid where (approved_at at time zone 'America/Sao_Paulo') >= date_trunc('month', now() at time zone 'America/Sao_Paulo')),
    'revenue_30d', (select coalesce(sum(amount), 0) from paid where approved_at > now() - interval '30 days'),
    'revenue_total', (select coalesce(sum(amount), 0) from paid),
    'payments_30d', (select count(*) from paid where approved_at > now() - interval '30 days'),
    'annual', (select count(*) from paid where amount >= 29),
    'full', (select count(*) from public.subscriptions s where s.full_at is not null),
    'sold', (select count(distinct user_id) from paid where amount >= 19 and amount < 29),
    'referrals', (select count(*) from private.referrals),
    'referrals_rewarded', (select count(*) from private.referrals where rewarded_at is not null),
    'days', (
      select jsonb_agg(jsonb_build_object(
        'd', d,
        'new', (select count(*) from users u where (u.created_at at time zone 'America/Sao_Paulo')::date = d),
        'played', (select count(*) from users u where (u.created_at at time zone 'America/Sao_Paulo')::date = d and exists (select 1 from owners o where o.user_id = u.id)),
        'paid', (select count(*) from first_paid f where (f.at at time zone 'America/Sao_Paulo')::date = d),
        'active', coalesce((select n from ev_day where ev_day.d = days.d), 0)
      ) order by d)
      from days
    )
  ) into res;
  return res;
end $$;
revoke all on function public.admin_retention(text) from public;
grant execute on function public.admin_retention(text) to anon, authenticated;

notify pgrst, 'reload schema';
