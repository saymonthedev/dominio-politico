-- Troca do SIM_SECRET (23/11), parte 2: o segredo antigo deixa de valer.
-- A publicação com o segredo novo (vercel-pro-2026-11) está no ar desde 23/11 11:09 (UTC) e já
-- montou mundos pelo banco; a cópia antiga não abriu, o que confirma que o valor mudou.
-- Os registros 'sim' e 'vercel' (outros ambientes) ficam como estão.
delete from private.app_secrets where name = 'vercel-pro';
