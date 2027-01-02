-- «اسم جديد / تعديل» lists on the stats page (Ali 2027-01-02): every signed-in member can see which names were
-- added and which were changed since the original file, tree by tree. Built by comparing each tree with how it
-- was before its first saved change. Names their owners hid (n.hx) never show; no phones, notes or who sent it.
create or replace function public.book_flat(p jsonb, p_par text) returns table (i text, name text, g text, par text, hx boolean, sig jsonb)
language plpgsql immutable set search_path = '' as $$
declare n jsonb; gr jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return; end if;
  for n in select * from jsonb_array_elements(p) loop
    i := n->>'i'; name := coalesce(n->>'name', ''); g := n->>'g'; par := p_par; hx := coalesce((n->>'hx')::boolean, false);
    sig := (n - 'i' - 'groups' - 'hx' - 'hw' - 'unc') || jsonb_build_object('labels',
      (select coalesce(jsonb_agg(coalesce(x->>'label', '')), '[]'::jsonb) from jsonb_array_elements(coalesce(n->'groups', '[]'::jsonb)) x));
    return next;
    for gr in select * from jsonb_array_elements(coalesce(n->'groups', '[]'::jsonb)) loop
      return query select * from public.book_flat(coalesce(gr->'kids', '[]'::jsonb), n->>'i');
    end loop;
  end loop;
end $$;

create or replace function public.book_news() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'sign in' using errcode = '42501'; end if;
  return (with first as (
      select distinct on (h.tree_id) h.tree_id, h.roots_before from public.book_history h order by h.tree_id, h.id),
    last_at as (select h.tree_id, max(h.at) at from public.book_history h group by h.tree_id),
    rows as (
      select t.id tree, t.fam, t.fam_ord, t.ord, la.at, c.i, c.name, c.g, c.par, c.hx, o.i oi, o.name oname, o.hx ohx, c.sig, o.sig osig,
        (select p.name from public.book_flat(t.roots, null) p where p.i = c.par and not p.hx limit 1) par_name
      from public.book_trees t join first f on f.tree_id = t.id join last_at la on la.tree_id = t.id
      cross join lateral public.book_flat(t.roots, null) c
      left join lateral (select * from public.book_flat(f.roots_before, null) o where o.i = c.i limit 1) o on true)
    select coalesce(jsonb_agg(jsonb_build_object('kind', case when r.oi is null then 'add' else 'edit' end,
        'tree', r.tree, 'fam', r.fam, 'i', r.i, 'name', r.name, 'g', r.g, 'under', r.par_name, 'at', r.at,
        'was', case when r.oi is not null and not r.ohx and r.oname <> r.name then r.oname end)
        order by r.at desc, r.fam_ord, r.ord), '[]'::jsonb)
    from rows r
    where not r.hx and r.name <> '' and (r.oi is null or r.sig <> r.osig));
end $$;

revoke all on function public.book_flat(jsonb, text), public.book_news() from public, anon;
grant execute on function public.book_news() to authenticated;
