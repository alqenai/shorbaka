-- The latest copy of one tree, for admins: every change is applied to it right before saving,
-- so a change made meanwhile (by another admin or an approved suggestion) is never written over.
create or replace function public.book_tree(p_tree int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.book_check();
  select roots into r from public.book_trees where id = p_tree;
  if not found then raise exception 'no tree' using errcode = '22023'; end if;
  return r;
end $$;
revoke all on function public.book_tree(int) from public, anon;
grant execute on function public.book_tree(int) to authenticated;
