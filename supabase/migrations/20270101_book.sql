-- شرباكة: a private family book (shorbaka.com/q/#code): many trees in families, redrawn from a printed
-- family memo. Anyone with the link sees it; a signed-in account can suggest a change (a name, a note,
-- birth / death, a new child or wife); the book's admins approve or turn down each one.
--
-- The names live only in these tables, never in the site's code. The link's code is the only way in:
-- nothing here lists books or answers without it. Admins: the site's admins (public.admins, who also
-- add and remove the others) and the accounts in public.book_admins.

-- One book for now (id = 1). meta: { title, byline, original } (original = file name in storage bucket "book").
create table public.book_config (
  id int primary key default 1 check (id = 1),
  code text not null unique,
  meta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- One row per tree. roots: the people, as the site draws them:
-- [{ i, name, g ('m'|'f'), hw, unc, notes: [..], top: [..], b, d, x, groups: [{ label, kids: [..] }] }]
create table public.book_trees (
  id int primary key,
  fam text not null,
  fam_ord int not null,
  ord int not null,
  src text not null default '',
  label text not null default '',
  notes jsonb not null default '[]'::jsonb,
  roots jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.book_suggestions (
  id bigint generated always as identity primary key,
  tree_id int not null references public.book_trees (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  user_email text not null default '',
  op jsonb not null,
  note text not null default '',
  status text not null default 'wait' check (status in ('wait', 'yes', 'no')),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz
);
create index book_suggestions_wait on public.book_suggestions (status, created_at);

-- Every change to a tree, with the tree before it, so any change can be taken back.
create table public.book_history (
  id bigint generated always as identity primary key,
  tree_id int not null references public.book_trees (id) on delete cascade,
  suggestion_id bigint,
  what text not null default '',
  roots_before jsonb not null,
  by_id uuid,
  by_name text not null default '',
  at timestamptz not null default now()
);

create table public.book_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  added_at timestamptz not null default now()
);

-- Signed-in accounts that opened the link, so it shows in their account menu.
create table public.book_seen (
  user_id uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);

alter table public.book_config enable row level security;
alter table public.book_trees enable row level security;
alter table public.book_suggestions enable row level security;
alter table public.book_history enable row level security;
alter table public.book_admins enable row level security;
alter table public.book_seen enable row level security;
-- No policies on purpose: everything goes through the functions below.
revoke all on public.book_config, public.book_trees, public.book_suggestions, public.book_history,
  public.book_admins, public.book_seen from anon, authenticated;

create function public.book_am_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create function public.book_am_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
      or exists (select 1 from public.book_admins where user_id = (select auth.uid()));
$$;

create function public.book_check(owner boolean default false) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (owner and not public.book_am_owner()) or (not owner and not public.book_am_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

create function public.book_who() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''),
    split_part(coalesce(u.email, ''), '@', 1))
  from auth.users u where u.id = (select auth.uid());
$$;

-- The whole book, for the link's code: { meta, admin, trees: [...] }, or null.
create function public.book_open(p_code text) returns jsonb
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
    'trees', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'fam', fam, 'fam_ord', fam_ord, 'ord', ord,
        'src', src, 'label', label, 'notes', notes, 'roots', roots) order by fam_ord, ord), '[]'::jsonb)
      from public.book_trees));
end $$;

-- The link's code for the account menu: for admins, and for accounts that opened it before.
create function public.book_my_link() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.book_am_admin()
      or exists (select 1 from public.book_seen where user_id = (select auth.uid()))
    then (select jsonb_build_object('code', code, 'title', meta->>'title') from public.book_config where id = 1)
    else null end;
$$;

-- A signed-in account suggests one change to one tree. {"ok": id} or {"error": "gone" | "in" | "bad" | "wait"}.
create function public.book_suggest(p_code text, p_tree int, p_op jsonb, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  nid bigint;
begin
  if not exists (select 1 from public.book_config where code = trim(coalesce(p_code, ''))) then
    return jsonb_build_object('error', 'gone');
  end if;
  if me is null then return jsonb_build_object('error', 'in'); end if;
  if p_op is null or jsonb_typeof(p_op) <> 'object' or pg_column_size(p_op) > 16000
     or char_length(coalesce(p_note, '')) > 1000
     or not exists (select 1 from public.book_trees where id = p_tree) then
    return jsonb_build_object('error', 'bad');
  end if;
  if (select count(*) from public.book_suggestions where user_id = me and created_at > now() - interval '1 hour') >= 40 then
    return jsonb_build_object('error', 'wait');
  end if;
  insert into public.book_suggestions (tree_id, user_id, user_name, user_email, op, note)
    values (p_tree, me, coalesce(public.book_who(), ''), coalesce((select email from auth.users where id = me), ''),
      p_op, coalesce(p_note, ''))
    returning id into nid;
  return jsonb_build_object('ok', nid);
end $$;

-- Admins: the waiting suggestions, oldest first.
create function public.book_waiting() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'tree', s.tree_id, 'fam', t.fam, 'src', t.src,
      'from', s.user_name, 'email', s.user_email, 'op', s.op, 'note', s.note, 'at', s.created_at)
      order by s.created_at), '[]'::jsonb)
    from public.book_suggestions s join public.book_trees t on t.id = s.tree_id where s.status = 'wait');
end $$;

-- Admins: a new shape for a tree (from a suggestion they approved, or their own change). The old shape
-- goes to the history first. p_sid: the suggestion it comes from, or null.
create function public.book_save(p_tree int, p_roots jsonb, p_what text, p_sid bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  old jsonb;
begin
  perform public.book_check();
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
      where id = p_sid and status = 'wait';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Admins: turn a suggestion down (or close a note that needed no change: p_yes = true).
create function public.book_decide(p_sid bigint, p_yes boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.book_check();
  update public.book_suggestions set status = case when p_yes then 'yes' else 'no' end,
    decided_by = (select auth.uid()), decided_at = now()
    where id = p_sid and status = 'wait';
end $$;

-- Admins: the last changes, newest first.
create function public.book_changes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check();
  return (select coalesce(jsonb_agg(x order by (x->>'id')::bigint desc), '[]'::jsonb) from (
    select jsonb_build_object('id', h.id, 'tree', h.tree_id, 'fam', t.fam, 'src', t.src, 'what', h.what,
      'by', h.by_name, 'at', h.at) as x
    from public.book_history h join public.book_trees t on t.id = h.tree_id
    order by h.id desc limit 60) q);
end $$;

-- Admins: put a tree back the way it was before change p_id (the undo is kept in the history too).
create function public.book_undo(p_id bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  h public.book_history;
begin
  perform public.book_check();
  select * into h from public.book_history where id = p_id;
  if not found then raise exception 'no change' using errcode = '22023'; end if;
  perform public.book_save(h.tree_id, h.roots_before, 'رجوع عن: ' || h.what, null);
end $$;

-- Owner (site admins): who else can approve.
create function public.book_admins_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.book_check(true);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.user_id, 'email', coalesce(u.email, a.email),
      'name', coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''), 'at', a.added_at)
      order by a.added_at), '[]'::jsonb)
    from public.book_admins a left join auth.users u on u.id = a.user_id);
end $$;

-- {"ok": true} or {"error": "none"}: no account with that email (they sign in to shorbaka.com once first).
create function public.book_admin_add(p_email text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid;
begin
  perform public.book_check(true);
  select id into uid from auth.users where lower(email) = lower(trim(coalesce(p_email, ''))) limit 1;
  if uid is null then return jsonb_build_object('error', 'none'); end if;
  insert into public.book_admins (user_id, email) values (uid, lower(trim(p_email))) on conflict (user_id) do nothing;
  return jsonb_build_object('ok', true);
end $$;

create function public.book_admin_remove(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.book_check(true);
  delete from public.book_admins where user_id = p_id;
end $$;

-- Owner: the original memo's file name in the "book" bucket (uploaded from the dashboard).
create function public.book_set_original(p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.book_check(true);
  update public.book_config set meta = meta || jsonb_build_object('original', p_name), updated_at = now() where id = 1;
end $$;

revoke execute on function public.book_am_owner(), public.book_am_admin(), public.book_check(boolean),
  public.book_who(), public.book_open(text), public.book_my_link(), public.book_suggest(text, int, jsonb, text),
  public.book_waiting(), public.book_save(int, jsonb, text, bigint), public.book_decide(bigint, boolean),
  public.book_changes(), public.book_undo(bigint), public.book_admins_list(), public.book_admin_add(text),
  public.book_admin_remove(uuid), public.book_set_original(text) from public, anon, authenticated;
grant execute on function public.book_open(text), public.book_suggest(text, int, jsonb, text) to anon, authenticated;
grant execute on function public.book_am_admin(), public.book_my_link(), public.book_waiting(),
  public.book_save(int, jsonb, text, bigint), public.book_decide(bigint, boolean), public.book_changes(),
  public.book_undo(bigint), public.book_am_owner(), public.book_admins_list(), public.book_admin_add(text),
  public.book_admin_remove(uuid), public.book_set_original(text) to authenticated;

-- The original memo (PDF). A public bucket: a file opens only by its exact (random) name, which only
-- book_open gives out. Only site admins upload (a new name each time); nobody can list the bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('book', 'book', true, 52428800, array['application/pdf'])
  on conflict (id) do nothing;
create policy "book admins upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'book' and public.book_am_owner());

-- Owner: load the trees once, from the file made from the transcription (only while the book is empty).
create function public.book_import(p_rows jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  perform public.book_check(true);
  if exists (select 1 from public.book_trees) then raise exception 'already loaded' using errcode = '22023'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'bad file' using errcode = '22023'; end if;
  insert into public.book_trees (id, fam, fam_ord, ord, src, label, notes, roots)
  select (r->>'id')::int, r->>'fam', (r->>'fam_ord')::int, (r->>'ord')::int, coalesce(r->>'src', ''),
    coalesce(r->>'label', ''), coalesce(r->'notes', '[]'::jsonb), r->'roots'
  from jsonb_array_elements(p_rows) r;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.book_import(jsonb) from public, anon;
grant execute on function public.book_import(jsonb) to authenticated;
