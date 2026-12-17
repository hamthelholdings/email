-- Separate hosting credential, while preserving the original Vercel bridge.
alter table public.mr2_config add column if not exists cloudflare_bridge_hash text;
