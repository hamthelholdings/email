-- Additive pilot configuration. Keep existing Brevo credentials, queue, webhook and all data.
alter table public.mr2_delivery_config
 add column if not exists sender_encrypted_key text,
 add column if not exists sender_test_state text not null default 'not_tested',
 add column if not exists sender_test_at timestamptz,
 add column if not exists sender_test_from text,
 add column if not exists sender_test_campaign text;
