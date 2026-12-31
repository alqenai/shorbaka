-- «تعديلاتي»: everything this account sent (suggestions with their status: wait / yes / no) and, for
-- admins, the changes they saved straight away (status 'saved'), newest first.
create or replace function public.book_mine(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is null
      or not exists (select 1 from public.book_config where code = trim(coalesce(p_code, ''))) then null
    else coalesce((select jsonb_agg(x order by x->>'at' desc) from (
      select jsonb_build_object('kind', 's', 'id', s.id, 'tree', s.tree_id, 'fam', t.fam, 'op', s.op, 'note', s.note,
        'status', s.status, 'at', s.created_at, 'decided', s.decided_at) x
      from public.book_suggestions s join public.book_trees t on t.id = s.tree_id
      where s.user_id = (select auth.uid())
      union all
      select jsonb_build_object('kind', 'h', 'id', h.id, 'tree', h.tree_id, 'fam', t.fam, 'what', h.what,
        'status', 'saved', 'at', h.at)
      from public.book_history h join public.book_trees t on t.id = h.tree_id
      where h.by_id = (select auth.uid()) and h.suggestion_id is null
      order by 1 limit 200) q), '[]'::jsonb) end;
$$;
revoke all on function public.book_mine(text) from public, anon;
grant execute on function public.book_mine(text) to authenticated;
