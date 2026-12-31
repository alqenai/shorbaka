-- Counts on the book's home card (Ali 2027-01-01): names added to the memo, changes to it, suggestions waiting
-- (and turned down, not shown for now).
create or replace function public.book_open(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.book_config;
begin
  select * into c from public.book_config where code = trim(coalesce(p_code, ''));
  if not found then return null; end if;
  if (select auth.uid()) is not null then
    insert into public.book_seen (user_id) values ((select auth.uid()))
      on conflict (user_id) do update set at = now();
  end if;
  return jsonb_build_object(
    'meta', c.meta,
    'admin', public.book_am_admin(),
    'owner', public.book_am_owner(),
    'scope', public.book_my_scope(),
    'stats', jsonb_build_object(
      'added', (select count(*) from public.book_history where what like 'إضافة ولد%' or what like 'إضافة بنت%' or what like 'إضافة أبو%'),
      'edited', (select count(*) from public.book_history where not (what like 'إضافة ولد%' or what like 'إضافة بنت%' or what like 'إضافة أبو%') and what not like 'رجوع عن:%'),
      'wait', (select count(*) from public.book_suggestions where status = 'wait' and op->>'t' not in ('note', 'me', 'mod')),
      'no', (select count(*) from public.book_suggestions where status = 'no' and op->>'t' not in ('note', 'me', 'mod'))),
    'claims', (select coalesce(jsonb_agg(distinct jsonb_build_object('tree', s.tree_id, 'i', s.op->>'i')), '[]'::jsonb)
      from public.book_suggestions s where s.op->>'t' = 'me' and s.status = 'yes'),
    'trees', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'fam', fam, 'fam_ord', fam_ord, 'ord', ord,
        'src', src, 'label', label, 'notes', notes, 'roots', roots) order by fam_ord, ord), '[]'::jsonb)
      from public.book_trees));
end $$;
