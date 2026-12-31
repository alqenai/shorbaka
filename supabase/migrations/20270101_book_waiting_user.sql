-- «أبي أصير مشرف»: the owner approves a request by making the sender an admin, so the list carries their account.
create or replace function public.book_waiting() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'tree', s.tree_id, 'fam', t.fam, 'src', t.src,
      'from', s.user_name, 'email', s.user_email, 'user', s.user_id, 'op', s.op, 'note', s.note, 'at', s.created_at)
      order by s.created_at), '[]'::jsonb)
    from public.book_suggestions s join public.book_trees t on t.id = s.tree_id
    where s.status = 'wait' and public.book_can(s.tree_id));
end $$;
