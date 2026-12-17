create or replace function public.mr2_ai_reserve(p_kind text)
returns boolean language plpgsql security invoker set search_path to '' as $$
declare n integer; max_count integer; day_end timestamptz; k text;
begin
 max_count := case p_kind when 'command' then 25 when 'voice' then 15 when 'image' then 4 else 0 end;
 if max_count=0 then return false; end if;
 day_end := (date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC';
 k := 'mailroom-ai-daily-' || p_kind;
 insert into public.mr2_rates(key,count,resets_at) values(k,1,day_end)
 on conflict(key) do update set count=case when public.mr2_rates.resets_at<=now() then 1 else public.mr2_rates.count+1 end,
 resets_at=case when public.mr2_rates.resets_at<=now() then day_end else public.mr2_rates.resets_at end
 returning count into n;
 return n<=max_count;
end $$;
revoke all on function public.mr2_ai_reserve(text) from public, anon, authenticated;
grant execute on function public.mr2_ai_reserve(text) to service_role;
