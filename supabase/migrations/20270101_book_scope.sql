-- Admins at three levels (Ali 2027-01-01): the whole book ('all'), one family ('fam', book_trees.fam), or one
-- tree ('tree'). Site admins (public.admins) are owners and can do everything. A confirmed «هذا أنا» shows
-- on the tree for everyone (no names); admins see whose it is and the owner can make that account an admin.
alter table public.book_admins add column if not exists scope text not null default 'all' check (scope in ('all', 'fam', 'tree'));
alter table public.book_admins add column if not exists fam text;
alter table public.book_admins add column if not exists tree_id int;

create or replace function public.book_can(p_tree int) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.book_am_owner() or exists (select 1 from public.book_admins a where a.user_id = (select auth.uid())
    and (a.scope = 'all' or (a.scope = 'tree' and a.tree_id = p_tree)
      or (a.scope = 'fam' and a.fam = (select t.fam from public.book_trees t where t.id = p_tree))));
$$;
create or replace function public.book_must(p_tree int) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.book_can(p_tree) then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

-- what this account may manage: {"all": true} or {"fam": [...], "trees": [...]}, null for nobody
create or replace function public.book_my_scope() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.book_am_owner() then jsonb_build_object('all', true)
    else (select case when count(*) = 0 then null
      when bool_or(a.scope = 'all') then jsonb_build_object('all', true)
      else jsonb_build_object('fam', coalesce(jsonb_agg(a.fam) filter (where a.scope = 'fam'), '[]'::jsonb),
        'trees', coalesce(jsonb_agg(a.tree_id) filter (where a.scope = 'tree'), '[]'::jsonb)) end
      from public.book_admins a where a.user_id = (select auth.uid())) end;
$$;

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
    'claims', (select coalesce(jsonb_agg(distinct jsonb_build_object('tree', s.tree_id, 'i', s.op->>'i')), '[]'::jsonb)
      from public.book_suggestions s where s.op->>'t' = 'me' and s.status = 'yes'),
    'trees', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'fam', fam, 'fam_ord', fam_ord, 'ord', ord,
        'src', src, 'label', label, 'notes', notes, 'roots', roots) order by fam_ord, ord), '[]'::jsonb)
      from public.book_trees));
end $$;

create or replace function public.book_waiting() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'tree', s.tree_id, 'fam', t.fam, 'src', t.src,
      'from', s.user_name, 'email', s.user_email, 'op', s.op, 'note', s.note, 'at', s.created_at)
      order by s.created_at), '[]'::jsonb)
    from public.book_suggestions s join public.book_trees t on t.id = s.tree_id
    where s.status = 'wait' and public.book_can(s.tree_id));
end $$;

create or replace function public.book_save(p_tree int, p_roots jsonb, p_what text, p_sid bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  old jsonb;
begin
  perform public.book_must(p_tree);
  if p_roots is null or jsonb_typeof(p_roots) <> 'array' or pg_column_size(p_roots) > 900000 then
    raise exception 'bad tree' using errcode = '22023';
  end if;
  select roots into old from public.book_trees where id = p_tree for update;
  if not found then raise exception 'no tree' using errcode = '22023'; end if;
  insert into public.book_history (tree_id, suggestion_id, what, roots_before, by_id, by_name)
    values (p_tree, p_sid, left(coalesce(p_what, ''), 300), old, (select auth.uid()), coalesce(public.book_who(), ''));
  update public.book_trees set roots = p_roots, updated_at = now() where id = p_tree;
  if p_sid is not null then
    update public.book_suggestions set status = 'yes', decided_by = (select auth.uid()), decided_at = now()
      where id = p_sid and status = 'wait' and tree_id = p_tree;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.book_decide(p_sid bigint, p_yes boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.book_must((select tree_id from public.book_suggestions where id = p_sid));
  update public.book_suggestions set status = case when p_yes then 'yes' else 'no' end,
    decided_by = (select auth.uid()), decided_at = now()
    where id = p_sid and status = 'wait';
end $$;

create or replace function public.book_tree(p_tree int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.book_must(p_tree);
  select roots into r from public.book_trees where id = p_tree;
  if not found then raise exception 'no tree' using errcode = '22023'; end if;
  return r;
end $$;

create or replace function public.book_changes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check();
  return (select coalesce(jsonb_agg(x order by (x->>'id')::bigint desc), '[]'::jsonb) from (
    select jsonb_build_object('id', h.id, 'tree', h.tree_id, 'fam', t.fam, 'src', t.src, 'what', h.what,
      'by', h.by_name, 'at', h.at) as x
    from public.book_history h join public.book_trees t on t.id = h.tree_id
    where public.book_can(h.tree_id)
    order by h.id desc limit 60) q);
end $$;

create or replace function public.book_undo(p_id bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  h public.book_history;
begin
  select * into h from public.book_history where id = p_id;
  if not found then raise exception 'no change' using errcode = '22023'; end if;
  perform public.book_must(h.tree_id);
  perform public.book_save(h.tree_id, h.roots_before, 'رجوع عن: ' || h.what, null);
end $$;

create or replace function public.book_admins_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check(true);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.user_id, 'email', coalesce(u.email, a.email),
      'name', coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''), 'at', a.added_at,
      'scope', a.scope, 'fam', a.fam, 'tree', a.tree_id, 'tree_name', t.roots->0->>'name')
      order by a.added_at), '[]'::jsonb)
    from public.book_admins a left join auth.users u on u.id = a.user_id left join public.book_trees t on t.id = a.tree_id);
end $$;

-- Owner: make an account an admin of everything, of one family, or of one tree (replaces its old level).
create or replace function public.book_admin_grant(p_user uuid, p_scope text, p_tree int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare f text;
begin
  perform public.book_check(true);
  if p_scope not in ('all', 'fam', 'tree') then raise exception 'bad scope' using errcode = '22023'; end if;
  if p_scope <> 'all' then
    select fam into f from public.book_trees where id = p_tree;
    if f is null then raise exception 'no tree' using errcode = '22023'; end if;
  end if;
  insert into public.book_admins (user_id, email, scope, fam, tree_id)
    values (p_user, coalesce((select email from auth.users where id = p_user), ''), p_scope,
      case when p_scope = 'fam' then f end, case when p_scope = 'tree' then p_tree end)
    on conflict (user_id) do update set scope = excluded.scope, fam = excluded.fam, tree_id = excluded.tree_id;
  return jsonb_build_object('ok', true);
end $$;

-- Admins of that tree: whose «هذا أنا» this person is (name, email, account, and their admin level).
create or replace function public.book_claim_who(p_tree int, p_i text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_must(p_tree);
  return (select coalesce(jsonb_agg(jsonb_build_object('user', s.user_id, 'name', s.user_name, 'email', s.user_email,
      'status', s.status, 'at', s.created_at, 'scope', a.scope, 'fam', a.fam, 'tree', a.tree_id,
      'site_admin', exists (select 1 from public.admins x where x.user_id = s.user_id))
      order by s.created_at desc), '[]'::jsonb)
    from public.book_suggestions s left join public.book_admins a on a.user_id = s.user_id
    where s.tree_id = p_tree and s.op->>'t' = 'me' and s.op->>'i' = p_i and s.status in ('yes', 'wait'));
end $$;

revoke all on function public.book_can(int), public.book_must(int), public.book_my_scope(),
  public.book_admin_grant(uuid, text, int), public.book_claim_who(int, text) from public, anon;
grant execute on function public.book_can(int), public.book_my_scope(), public.book_admin_grant(uuid, text, int),
  public.book_claim_who(int, text) to authenticated;
