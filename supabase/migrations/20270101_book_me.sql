-- «هذا أنا»: an account says which person in the book it is (a suggestion {t:'me', i, of_name}); once an
-- admin agrees, the page shows the account where it is. Returns the account's latest agreed claim,
-- else its waiting one: {tree, i, name, status} or null.
create or replace function public.book_me(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tree', s.tree_id, 'i', s.op->>'i', 'name', s.op->>'of_name', 'status', s.status)
  from public.book_suggestions s
  where exists (select 1 from public.book_config where code = trim(coalesce(p_code, '')))
    and (select auth.uid()) is not null and s.user_id = (select auth.uid())
    and s.op->>'t' = 'me' and s.status in ('yes', 'wait')
  order by (s.status = 'yes') desc, s.created_at desc
  limit 1;
$$;
revoke all on function public.book_me(text) from public, anon;
grant execute on function public.book_me(text) to authenticated;
