-- Virada das rodadas sem refazer gravação (31/12): o relógio dos mundos grava no papel anônimo, que tem
-- 3 segundos por comando. Com o banco ocupado, cada lote era cancelado no meio e refeito do zero, o que
-- ocupava o banco ainda mais: a virada, que leva 1 minuto, passava de 3. As gravações do motor (todas
-- exigem o segredo do servidor) passam a ter os mesmos 15 segundos de quem joga, como as leituras já
-- tinham na 0041. O limite curto do papel anônimo continua valendo para todo o resto.

alter function public.sim_apply(text, text, jsonb, int) set statement_timeout = '15s';
alter function public.sim_fill(text, text, jsonb) set statement_timeout = '15s';
alter function public.sim_journal_put(text, text, text, text) set statement_timeout = '15s';
alter function public.sim_journal_get(text, text) set statement_timeout = '15s';
alter function public.sim_journal_done(text, text, text, bigint, boolean) set statement_timeout = '15s';
alter function public.sim_lease_rev(text, text, text, int) set statement_timeout = '15s';
alter function public.sim_release_rev(text, text, text, boolean) set statement_timeout = '15s';

notify pgrst, 'reload schema';
