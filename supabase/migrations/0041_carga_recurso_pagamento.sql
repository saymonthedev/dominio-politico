-- Mundo de 2006 parado, recurso da condenação e aviso de pagamento de conta excluída (30/12).
--
-- 1. O relógio dos mundos roda no papel anônimo, que tem 3 s por comando. Sem a cópia guardada fora do
--    banco (perdida, ou com mais de 2h30), a carga completa lia as fichas dos personagens do mundo de
--    2006 em ~3,8 s e era cancelada: o mundo ficava parado até um jogador logado (15 s) abrir a tela.
--    As funções de carga passam a ter 25 s, valendo para quem as chama. Elas conferem a chave do motor
--    antes de ler qualquer coisa, então o limite maior não abre nada para fora.
-- 2. Processo com condenação saía da memória no mesmo dia, e a tela oferecia um recurso que o motor não
--    encontrava (relato do jogador Kgyu Araújo). Agora ele fica carregado até 30 dias depois da próxima
--    data do processo, o que cobre o prazo do recurso e o julgamento na 2ª instância. A mesma regra está
--    em trimToLoad (apps/web/lib/sim.ts).
-- 3. O Mercado Pago avisa por dias sobre um Pix; se a conta foi excluída nesse meio tempo, o registro
--    falhava e o aviso voltava para sempre. O pagamento passa a ser guardado sem dono e sem crédito.

set local lock_timeout = '5s';

create or replace function public.sim_world_part(p_secret text, p_world text, p_part text)
returns json language plpgsql stable security definer set search_path = '' set statement_timeout = '25s' as $$
declare
  w jsonb;
  game_date date;
  open_elections text[];
begin
  if not private.check_secret(p_secret) then raise exception 'forbidden' using errcode = '42501'; end if;
  select (to_jsonb(x) - 'lease_until' - 'lease_holder' - 'created_at' - 'start_year' - 'status')
         || jsonb_build_object('seed', (select s.seed from private.world_seeds s where s.world_id = x.id)),
         x.game_date
    into w, game_date from public.worlds x where id = p_world;
  if w is null then return null; end if;

  if p_part = 'core' then
    return json_build_object(
      'world', w,
      'economy', (select to_json(e) from public.economy_snapshots e where e.world_id = p_world order by e.month desc limit 1),
      'voter_segments', (select coalesce(json_agg(x), '[]'::json) from public.voter_segments x where x.world_id = p_world),
      'bills', (select coalesce(json_agg(x), '[]'::json) from public.bills x where x.world_id = p_world and x.status = 'TRAMITANDO'),
      'policies', (select coalesce(json_agg(x), '[]'::json) from public.policies x where x.world_id = p_world and x.status in ('EM_ANDAMENTO','ATRASADA')),
      'rumors', (select coalesce(json_agg(x), '[]'::json) from public.rumors x where x.world_id = p_world and x.status = 'ATIVO')
    );
  elsif p_part = 'persons' then
    -- o dono do personagem fica em tabela privada; entra no lugar da coluna (sempre vazia)
    return json_build_object('persons', (
      select coalesce(json_agg(json_populate_record(p, json_build_object('user_id', o.user_id))), '[]'::json)
        from public.persons p
        left join private.person_owners o on o.world_id = p.world_id and o.person_id = p.id
       where p.world_id = p_world and (p.status = 'ACTIVE' or p.kind = 'PLAYER')
    ));
  elsif p_part = 'person_states' then
    return json_build_object('person_states', (
      select coalesce(json_agg(s), '[]'::json)
        from public.person_states s
        join public.persons p on p.world_id = s.world_id and p.id = s.id
       where s.world_id = p_world and (p.status = 'ACTIVE' or p.kind = 'PLAYER')
    ));
  elsif p_part = 'parties' then
    return json_build_object(
      'parties', (select coalesce(json_agg(x), '[]'::json) from public.parties x where x.world_id = p_world),
      'factions', (select coalesce(json_agg(x), '[]'::json) from public.factions x where x.world_id = p_world),
      'memberships', (select coalesce(json_agg(x), '[]'::json) from public.memberships x where x.world_id = p_world and x.status = 'ATIVA'),
      'affiliation_requests', (select coalesce(json_agg(x), '[]'::json) from public.affiliation_requests x where x.world_id = p_world and x.status = 'PENDENTE'),
      'relationships', (select coalesce(json_agg(x), '[]'::json) from public.relationships x where x.world_id = p_world)
    );
  elsif p_part = 'elections' then
    select coalesce(array_agg(id), '{}') into open_elections from public.elections where world_id = p_world and status <> 'ENCERRADA';
    return json_build_object(
      'elections', (select coalesce(json_agg(x), '[]'::json) from public.elections x where x.world_id = p_world),
      'races', (select coalesce(json_agg(x), '[]'::json) from public.races x where x.world_id = p_world and x.election_id = any(open_elections)),
      'candidacies', (select coalesce(json_agg(x), '[]'::json) from public.candidacies x where x.world_id = p_world and x.election_id = any(open_elections)),
      'debates', (select coalesce(json_agg(x), '[]'::json) from public.debates x where x.world_id = p_world and x.status in ('AGENDADO', 'AO_VIVO'))
    );
  elsif p_part = 'mandates' then
    return json_build_object('mandates', (
      select coalesce(json_agg(x), '[]'::json) from public.mandates x
       where x.world_id = p_world and (x.status in ('ATIVO','FUTURO') or x.end_on > (game_date - interval '9 years'))
    ));
  elsif p_part = 'crime' then
    return json_build_object(
      'illicit_acts', (select coalesce(json_agg(x), '[]'::json) from public.illicit_acts x where x.world_id = p_world and (not x.discovered or x.created_on > (game_date - interval '6 years'))),
      'investigations', (select coalesce(json_agg(x), '[]'::json) from public.investigations x where x.world_id = p_world and (x.outcome is null or (x.outcome = 'CONDENADO' and x.next_step_on > game_date - 30)))
    );
  end if;
  raise exception 'parte desconhecida: %', p_part;
end $$;
revoke all on function public.sim_world_part(text, text, text) from public;
grant execute on function public.sim_world_part(text, text, text) to anon, authenticated;

-- versão antiga da carga (reserva do app): passa a ser a mesma, com as mesmas regras
create or replace function public.sim_load_part(p_secret text, p_world text, p_part text)
returns jsonb language sql security definer set search_path = '' set statement_timeout = '25s' as $$
  select public.sim_world_part(p_secret, p_world, p_part)::jsonb
$$;
revoke all on function public.sim_load_part(text, text, text) from public;
grant execute on function public.sim_load_part(text, text, text) to anon, authenticated;

alter function public.sim_world_delta(text, text, bigint) set statement_timeout = '20s';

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
      insert into public.subscriptions (user_id, paid_until, updated_at)
      values (p_user, now() + make_interval(days => n_days), now())
      on conflict (user_id) do update
        set paid_until = greatest(public.subscriptions.paid_until, now()) + make_interval(days => n_days), updated_at = now();
      -- primeiro pagamento de quem chegou por convite: quem convidou ganha 7 dias
      if not exists (select 1 from private.payments x where x.user_id = p_user and x.credited and x.id <> p_payment) then
        select r.inviter into inviter_id from private.referrals r
         where r.invited = p_user and r.rewarded_at is null and r.inviter is not null and r.inviter <> p_user
         for update;
        if inviter_id is not null then
          insert into public.subscriptions (user_id, paid_until, updated_at)
          values (inviter_id, now() + interval '7 days', now())
          on conflict (user_id) do update
            set paid_until = greatest(public.subscriptions.paid_until, now()) + interval '7 days', updated_at = now();
          update private.referrals set rewarded_at = now() where invited = p_user;
        end if;
      end if;
    end if;
  elsif p_status in ('refunded', 'charged_back', 'cancelled') then
    -- devolvido ou contestado depois de creditado: os dias do pagamento saem
    update private.payments set credited = false where id = p_payment and credited returning true into changed;
    if coalesce(changed, false) then
      update public.subscriptions set paid_until = paid_until - make_interval(days => n_days), updated_at = now() where user_id = p_user;
    end if;
  end if;

  select s.paid_until into until from public.subscriptions s where s.user_id = p_user;
  return until;
end $$;
revoke all on function public.pay_register(text, text, uuid, numeric, text) from public;
grant execute on function public.pay_register(text, text, uuid, numeric, text) to anon, authenticated;

notify pgrst, 'reload schema';
