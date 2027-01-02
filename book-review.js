/* شرباكة: the family book (/qenaat/): what a suggestion changes (BOOKOPS), and the admins' panel to approve
   or turn them down, see the last changes and take one back, choose who else approves, and upload the
   original memo (BOOKREVIEW). The panel shows on /qenaat/ for the book's admins and in /dash/.
   A suggestion (op) is one of:
     { t: 'edit', i, was: {name, notes, b, d, x}, set: {name, notes, b, d, x} }   change a person
     { t: 'kid', of, of_name, mother: label | null | '', new_mother, p: {name, g, b, d, x} }   a son or daughter
     { t: 'wife', of, of_name, name }   a wife (a pill «زوجته …» under him)
     { t: 'note', i, of_name }   just words for the admins (the suggestion's note)
     { t: 'dad', i, of_name, p: {name, b, d, x} }   a father above a top name of the tree
     { t: 'kidmom', i, of, of_name, kid_name, was, mother: label | null, new_mother }   move a child under another mother
     { t: 'mom', of, of_name, label, name }   rename the mother pill «label» under him, or take it away (name '')
     { t: 'ok', i, of_name }   an admin confirms an unclear name: its «؟» go
     { t: 'mod', i, of_name, scope: 'all'|'fam'|'tree', fam, phone }   «أبي أصير مشرف» (the owner agrees by making them admin)
     { t: 'me', i, of_name }   «هذا أنا»: the sender says they are this person (agreeing changes no tree)
     { t: 'hx', i, of_name, on }   «اخفِ اسمي» / «رجّع اسمي»: the person hides their own name (n.hx), a lock for everyone
     { t: 'remove', i, of_name, was: {name, ...}, under: N }   take a wrongly added person out, with everyone under them */
(function (root) {
  'use strict';

  /* ---------- the people ---------- */
  function walk(roots, fn) {
    var go = function (n, up) { fn(n, up); (n.groups || []).forEach(function (g) { (g.kids || []).forEach(function (k) { go(k, n); }); }); };
    (roots || []).forEach(function (r) { go(r, null); });
  }
  function find(roots, id) { var hit = null; walk(roots, function (n) { if (n.i === id) hit = n; }); return hit; }
  function nextId(roots) { var m = 0; walk(roots, function (n) { var v = parseInt(String(n.i || '').slice(1), 10); if (v > m) m = v; }); return 'n' + (m + 1); }
  var clean = function (s, max) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max || 120); };
  function person(p) {
    var o = { name: clean(p.name, 80) };
    if (p.g === 'f' || p.g === 'm') o.g = p.g;
    if (p.notes) o.notes = p.notes.map(function (x) { return clean(x, 300); }).filter(Boolean);
    if (clean(p.b, 20)) o.b = clean(p.b, 20);
    if (clean(p.d, 20)) o.d = clean(p.d, 20);
    if (p.x) o.x = true;
    return o;
  }

  // wives and mothers by name: «امهم X», «زوجته X», «✍ …» all mean X; spelling (أ/ا, ة/ه, ى/ي) doesn't matter
  function bare(t) { return clean(String(t || '').replace(/^✍\s*/, '').replace(/^(امهم|أمهم|امه|أمه|امها|أمها|زوجته)\s+/, '')); }
  function key(t) { return clean(t).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652؟?]/g, ''); }
  function same(a, b) {
    var x = key(a), y = key(b);
    if (!x || !y) return false;
    if (x === y || x.indexOf(y + ' ') === 0 || y.indexOf(x + ' ') === 0) return true;
    var p = x.split(' '), q = y.split(' ');  // same first and last word: a shorter and a fuller spelling of one name
    return p.length > 1 && q.length > 1 && p[0] === q[0] && p[p.length - 1] === q[q.length - 1];
  }
  function wives(n) {
    return (n.groups || []).filter(function (g) { return g.label; }).map(function (g) { return bare(g.label); })
      .concat((n.notes || []).filter(function (t) { return /^زوجته\s/.test(t); }).map(bare));
  }

  function groupFor(n, op) {
    var g = null;
    if (clean(op.new_mother)) {
    var nm = clean(op.new_mother, 80);
    var line = (n.notes || []).filter(function (t) { return /^زوجته\s/.test(t) && same(bare(t), nm); })[0];
    if (line && bare(line).length > nm.length) nm = bare(line);  // keep the fuller name
    // she may already be there as a mother pill or a wife line: use her
    g = n.groups.filter(function (x) { return x.label && same(bare(x.label), nm); })[0] || null;
    if (!g) { g = { label: 'امهم ' + nm, kids: [] }; n.groups.push(g); }
    if (n.notes) { n.notes = n.notes.filter(function (t) { return !(/^زوجته\s/.test(t) && same(bare(t), nm)); }); if (!n.notes.length) delete n.notes; }
    } else if (op.mother) {
    g = n.groups.filter(function (x) { return x.label === op.mother; })[0] || null;
    if (!g) { g = { label: op.mother, kids: [] }; n.groups.push(g); }
    } else {
    g = n.groups.filter(function (x) { return !x.label; })[0] || null;
    if (!g) { g = { label: null, kids: [] }; n.groups.unshift(g); }
    }
    return g;
  }

  // A copy of the tree with op done to it; throws when the person it is about isn't there any more.
  function apply(roots, op) {
    var out = JSON.parse(JSON.stringify(roots || []));
    if (op.t === 'note' || op.t === 'me' || op.t === 'mod') return out;
    if (op.t === 'kidmom') {  // put a child under another mother (or under none)
      var dad = find(out, op.of), kid = null;
      if (!dad) throw new Error('missing');
      (dad.groups || []).forEach(function (x) { var j = (x.kids || []).findIndex(function (k) { return k.i === op.i; }); if (j >= 0) { kid = x.kids.splice(j, 1)[0]; } });
      if (!kid) throw new Error('missing');
      dad.groups = dad.groups || [];
      var tg = groupFor(dad, op);
      tg.kids = tg.kids || []; tg.kids.push(kid);
      dad.groups = dad.groups.filter(function (x) { return x.label || (x.kids || []).length; });
      return out;
    }
    if (op.t === 'mom') {  // change or take away the mother pill over some of his children
      var pn = find(out, op.of);
      if (!pn) throw new Error('missing');
      var nn = clean(op.name, 80);
      if (/^N:/.test(op.label)) {  // a wife line «زوجته …» under his name
        var j = (pn.notes || []).indexOf(op.label.slice(2));
        if (j < 0) throw new Error('missing');
        if (nn) pn.notes[j] = 'زوجته ' + nn; else pn.notes.splice(j, 1);
        if (!pn.notes.length) delete pn.notes;
        return out;
      }
      var mg = (pn.groups || []).filter(function (x) { return x.label === op.label; })[0];
      if (!mg) throw new Error('missing');
      if (nn) {
        var m = String(op.label).replace(/^✍\s*/, '').match(/^(امهم|أمهم|امه|امها|زوجته|ابوهم|أبوهم|والدهم)\s/);
        mg.label = (m ? m[1] : 'امهم') + ' ' + nn;
      } else {
        var plain = pn.groups.filter(function (x) { return !x.label && x !== mg; })[0];
        if (plain) { plain.kids = (plain.kids || []).concat(mg.kids || []); pn.groups.splice(pn.groups.indexOf(mg), 1); }
        else if ((mg.kids || []).length) mg.label = null;
        else pn.groups.splice(pn.groups.indexOf(mg), 1);
      }
      return out;
    }
    if (op.t === 'hx') {  // a person hides their own name (the database blanks it for everyone but admins and them)
      var hx = find(out, op.i);
      if (!hx) throw new Error('missing');
      if (op.on) hx.hx = true; else delete hx.hx;
      return out;
    }
    if (op.t === 'ok') {  // an admin says an unclear name («؟») is right as it is
      var u = find(out, op.i);
      if (!u) throw new Error('missing');
      u.name = clean(String(u.name || '').replace(/[؟?]/g, ' '), 80) || u.name;
      delete u.unc;
      return out;
    }
    if (op.t === 'dad') {
      var top = out.findIndex(function (r) { return r.i === op.i; });
      if (top < 0) throw new Error('missing');
      var dad = person(op.p || {});
      if (!dad.name) throw new Error('empty');
      dad.i = nextId(out); dad.g = 'm'; if (dad.d) dad.x = true;
      dad.groups = [{ label: null, kids: [out[top]] }];
      out[top] = dad;
      return out;
    }
    if (op.t === 'remove') {
      var hit = false;
      var drop = function (list) { var j = list.findIndex(function (k) { return k.i === op.i; }); if (j >= 0) { list.splice(j, 1); hit = true; } };
      if (out.length > 1) drop(out); else if (out[0] && out[0].i === op.i) throw new Error('only');
      walk(out, function (x) { (x.groups || []).forEach(function (g) { drop(g.kids || []); }); });
      if (!hit) throw new Error('missing');
      return out;
    }
    var n = find(out, op.t === 'edit' ? op.i : op.of);
    if (!n) throw new Error('missing');
    if (op.t === 'edit') {
      var s = person(op.set || {});
      if (!s.name) throw new Error('empty');
      n.name = s.name;
      if (s.notes && s.notes.length) n.notes = s.notes; else delete n.notes;
      ['b', 'd'].forEach(function (k) { if (s[k]) n[k] = s[k]; else delete n[k]; });
      if (s.x || s.d) n.x = true; else delete n.x;
      delete n.unc;
      return out;
    }
    n.groups = n.groups || [];
    if (op.t === 'wife') {
      // a short line «زوجته …» under him (no pill: it takes no room); not when she is already there
      var w = clean(op.name, 80);
      if (!w) throw new Error('empty');
      if (wives(n).some(function (x) { return same(x, w); })) throw new Error('same');
      n.notes = (n.notes || []).concat(['زوجته ' + w]);
      return out;
    }
    if (op.t === 'kid') {
      var k = person(op.p || {});
      if (!k.name) throw new Error('empty');
      k.i = nextId(out); k.g = k.g || 'm';
      if (k.d) k.x = true;
      var g = groupFor(n, op);
      g.kids = g.kids || [];
      g.kids.push(k);
      return out;
    }
    throw new Error('op');
  }

  function life(p) { return root.BOOKDRAW ? root.BOOKDRAW.lifeLine(p || {}) : ''; }
  function lines(p) {
    p = p || {};
    return [p.name || '—'].concat(p.notes || []).concat(life(p) ? [life(p)] : []);
  }
  // { title, before: [lines], after: [lines] } for the panel
  function describe(op) {
    if (op.t === 'edit') return { title: 'تعديل «' + ((op.was && op.was.name) || '') + '»', before: lines(op.was), after: lines(op.set) };
    if (op.t === 'kid') {
      var under = (op.p && op.p.g === 'f' ? 'بنت' : 'ولد') + ' تحت «' + (op.of_name || '') + '»';
      var m = clean(op.new_mother) ? 'امهم ' + clean(op.new_mother) : (op.mother || '');
      return { title: 'إضافة ' + under, before: ['—'], after: lines(op.p).concat(m ? [m] : []) };
    }
    if (op.t === 'wife') return { title: 'إضافة زوجة لـ«' + (op.of_name || '') + '»', before: ['—'], after: ['زوجته ' + (op.name || '')] };
    if (op.t === 'kidmom') { var km = clean(op.new_mother) || bare(op.mother || ''); return { title: 'أم «' + (op.kid_name || '') + '» بن «' + (op.of_name || '') + '»', before: [op.was || 'غير محدد'], after: [km || 'غير محدد'] }; }
    if (op.t === 'mom') return { title: (clean(op.name) ? 'تعديل اسم ' : 'شيل اسم ') + (/زوجته/.test(op.label) ? 'الزوجة' : 'الأم') + ' تحت «' + (op.of_name || '') + '»', before: [String(op.label || '').replace(/^N:/, '').replace(/^✍\s*/, '')], after: [clean(op.name) ? ((String(op.label || '').replace(/^N:/, '').replace(/^✍\s*/, '').match(/^(امهم|أمهم|امه|امها|زوجته|ابوهم|أبوهم|والدهم)\s/) || [0, 'امهم'])[1] + ' ' + clean(op.name)) : 'بدون اسم الأم'] };
    if (op.t === 'ok') return { title: 'الاسم صحيح: «' + (op.of_name || '') + '»', before: [op.of_name || ''], after: [clean(String(op.of_name || '').replace(/[؟?]/g, ' '))] };
    if (op.t === 'mod') return { title: 'يبي يصير مشرف على ' + (op.scope === 'all' ? 'كل العائلة' : op.scope === 'fam' ? (/^صفحات/.test(op.fam || '') ? '' : 'عائلة ') + (op.fam || '') : 'شجرة «' + (op.of_name || '') + '»'), before: [], after: ['📞 ' + (op.phone || '')] };
    if (op.t === 'hx') return { title: (op.on ? 'يبي يخفي اسمه: «' : 'يبي يرجّع اسمه: «') + (op.of_name || '') + '»', before: [op.on ? op.of_name || '' : '🔒'], after: [op.on ? '🔒 اسم مخفي' : op.of_name || ''] };
    if (op.t === 'me') return { title: 'يقول «هذا أنا»: ' + (op.of_name || ''), before: [], after: [] };
    if (op.t === 'dad') return { title: 'إضافة أبو لـ«' + (op.of_name || '') + '»', before: ['—'], after: lines(op.p).concat(['أبو ' + (op.of_name || '')]) };
    if (op.t === 'remove') return { title: 'شيل «' + (op.of_name || '') + '» من الشجرة', before: lines(op.was).concat(op.under ? ['وتحته ' + op.under + ' اسم'] : []), after: ['ينشال من الشجرة' + (op.under ? ' مع اللي تحته' : '')] };
    return { title: 'ملاحظة' + (op.of_name ? ' عن «' + op.of_name + '»' : ''), before: [], after: [] };
  }

  root.BOOKOPS = { wives: wives, same: same, apply: apply, describe: describe, find: find, walk: walk, nextId: nextId };

  /* ---------- the panel ---------- */
  var css = '.bk-rv{color:#0E2A47;font-family:"Readex Pro",system-ui,sans-serif;text-align:start}' +
    '.bk-rv h3{font-size:1rem;margin:18px 2px 10px;color:inherit}.bk-rv .bk-c{background:#fff;color:#0E2A47;border-radius:16px;padding:14px;margin:0 0 10px;box-shadow:0 0 0 1px #E3E8EE}' +
    '.bk-rv .bk-h{display:flex;justify-content:space-between;gap:8px;font-size:.82rem;color:#6C8096;margin-bottom:8px;flex-wrap:wrap}.bk-rv .bk-h b{color:#0E2A47;font-size:.9rem}' +
    '.bk-rv .bk-t{font-weight:700;font-size:.92rem;margin-bottom:8px}' +
    '.bk-rv .bk-cmp{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:.88rem}.bk-rv .bk-cmp div{border-radius:10px;padding:8px 10px;line-height:1.6}' +
    '.bk-rv .bk-was{background:#FBEDEC}.bk-rv .bk-now{background:#E3F6F4}.bk-rv .bk-cmp small{display:block;color:#6C8096;font-size:.72rem}' +
    '.bk-rv .bk-note{font-size:.84rem;color:#4A607A;margin-top:8px;white-space:pre-wrap}' +
    '.bk-rv .bk-act{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}.bk-rv button,.bk-rv a.bk-b{font:inherit;cursor:pointer;border:0;border-radius:10px;padding:8px 14px;font-weight:700;font-size:.86rem;text-decoration:none;display:inline-flex;align-items:center}' +
    '.bk-rv .bk-yes{background:#1FAFA2;color:#fff}.bk-rv .bk-no{background:#fff;color:#B6483E;box-shadow:inset 0 0 0 1.5px #E7B6AF}.bk-rv .bk-see{background:#F1F4F7;color:#0E2A47}' +
    '.bk-rv .bk-empty{color:#6C8096;font-size:.9rem;padding:6px 2px}.bk-rv .bk-err{color:#B6483E;font-size:.84rem;margin-top:6px}' +
    '.bk-rv .bk-row{display:flex;align-items:center;gap:10px;justify-content:space-between;padding:8px 0;border-top:1px solid #EEF1F4;font-size:.88rem}.bk-rv .bk-row:first-child{border-top:0}' +
    '.bk-rv .bk-row small{color:#6C8096}.bk-rv input[type=email]{font:inherit;flex:1;min-width:0;padding:8px 12px;border-radius:10px;border:1.5px solid #DDE3EA}' +
    '.bk-rv .bk-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 6px}.bk-rv .bk-tabs button{background:#F1F4F7;color:#4A607A}.bk-rv .bk-tabs button[aria-pressed=true]{background:#0E2A47;color:#fff}';

  var df = new Intl.DateTimeFormat('ar-KW-u-nu-latn', { timeZone: 'Asia/Kuwait', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function when(t) { try { return df.format(new Date(t)); } catch (e) { return ''; } }

  /* mount(box, { rpc(name, args), owner, book: () => book | Promise<book>, link(treeId, nodeId), saved(treeId, roots),
       upload(file) → Promise<name>, toast(text), changed(count) }) */
  function mount(box, o) {
    if (!document.getElementById('bk-rv-css')) { var st = el('style'); st.id = 'bk-rv-css'; st.textContent = css; document.head.appendChild(st); }
    box.textContent = '';
    box.classList.add('bk-rv');
    var tabs = el('div', 'bk-tabs'), body = el('div');
    var list = [['wait', 'الاقتراحات'], ['done', 'آخر التعديلات']].concat(o.owner ? [['admins', 'المشرفين'], ['files', 'الملفات']] : []);
    var cur = 'wait';
    list.forEach(function (t) {
      var b = el('button', '', t[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(t[0] === cur));
      b.onclick = function () { cur = t[0]; tabs.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); show(); };
      t.btn = b; tabs.appendChild(b);
    });
    box.appendChild(tabs); box.appendChild(body);
    var say = o.toast || function () {};
    var fail = function (e) { say('ما ضبط، جرّب مرة ثانية'); if (root.console) console.warn(e); };

    function treeOf(book, id) { return (book.trees || []).filter(function (t) { return t.id === id; })[0]; }

    function waiting() {
      body.textContent = 'لحظة…';
      return o.rpc('book_waiting').then(function (rows) {
        rows = rows || [];
        if (o.changed) o.changed(rows.length);
        list[0].btn.textContent = 'الاقتراحات' + (rows.length ? ' (' + rows.length + ')' : '');
        body.textContent = '';
        if (!rows.length) { body.appendChild(el('p', 'bk-empty', 'ما في اقتراحات تنتظر.')); return; }
        rows.forEach(function (r) {
          var c = el('div', 'bk-c'), h = el('div', 'bk-h'), d = describe(r.op || {});
          var left = el('span'); left.appendChild(el('b', '', (/^صفحات/.test(r.fam) ? '' : 'عائلة ') + r.fam)); left.appendChild(document.createTextNode(r.src ? ' · صفحة ' + r.src : ''));
          h.appendChild(left); var who = el('span', '', (r.from || r.email || '') + ' · ' + when(r.at)); h.appendChild(who);
          if (r.phone) { var tl = el('a', '', r.phone); tl.href = 'tel:' + r.phone.replace(/[^\d+]/g, ''); tl.dir = 'ltr'; tl.style.cssText = 'color:#137A70;font-weight:600;margin-inline-start:6px'; who.appendChild(document.createTextNode(' · ')); who.appendChild(tl); }
          c.appendChild(h); c.appendChild(el('div', 'bk-t', d.title));
          if (d.before.length || d.after.length) {
            var cmp = el('div', 'bk-cmp'), a = el('div', 'bk-was'), b = el('div', 'bk-now');
            a.appendChild(el('small', '', 'قبل')); a.appendChild(document.createTextNode(d.before.join('\n')));
            b.appendChild(el('small', '', 'بعد')); b.appendChild(document.createTextNode(d.after.join('\n')));
            a.style.whiteSpace = b.style.whiteSpace = 'pre-line';
            cmp.appendChild(a); cmp.appendChild(b); c.appendChild(cmp);
          }
          if (r.note) c.appendChild(el('div', 'bk-note', 'ملاحظته: ' + r.note));
          var act = el('div', 'bk-act'), yes = el('button', 'bk-yes', r.op && r.op.t === 'note' ? '✓ تم' : r.op && r.op.t === 'me' ? '✓ صح، هذا هو' : r.op && r.op.t === 'mod' ? '✓ خله مشرف' : '✓ موافق'), no = el('button', 'bk-no', '✕ رفض');
          yes.type = no.type = 'button';
          var err = el('div', 'bk-err');
          yes.onclick = function () {
            yes.disabled = no.disabled = true; err.textContent = '';
            Promise.resolve(o.book()).then(function (book) {
              if (r.op.t === 'mod') return o.rpc('book_admin_grant', { p_user: r.user, p_scope: r.op.scope, p_tree: r.tree }).then(function () { return o.rpc('book_decide', { p_sid: r.id, p_yes: true }); });
              if (r.op.t === 'note' || r.op.t === 'me') return o.rpc('book_decide', { p_sid: r.id, p_yes: true });
              var t = treeOf(book, r.tree), roots;
              if (!t) throw new Error('missing');
              // always on the tree as it is now in the database, never on the copy loaded earlier
              return o.rpc('book_tree', { p_tree: r.tree }).then(function (now) { if (Array.isArray(now)) t.roots = now; roots = apply(t.roots, r.op); return go(); });
              function go() {
              return o.rpc('book_save', { p_tree: r.tree, p_roots: roots, p_what: d.title + ' (اقتراح ' + (r.from || '') + ')', p_sid: r.id }).then(function () {
                t.roots = roots; if (o.saved) o.saved(r.tree, roots);
              });
              }
            }).then(function () { say('انضاف للشجرة'); waiting(); }).catch(function (e) {
              yes.disabled = no.disabled = false;
              err.textContent = e && e.message === 'missing' ? 'الشخص اللي يتكلم عنه ما عاد موجود بالشجرة (يمكن تغيّر). ارفضه أو عدّل بنفسك.' : 'ما ضبط، جرّب مرة ثانية.';
            });
          };
          no.onclick = function () {
            yes.disabled = no.disabled = true;
            o.rpc('book_decide', { p_sid: r.id, p_yes: false }).then(function () { say('انرفض'); waiting(); }).catch(function (e) { yes.disabled = no.disabled = false; fail(e); });
          };
          if (r.op && r.op.t === 'mod' && !o.owner) yes.hidden = true;  // only the owner makes admins
          act.appendChild(yes); act.appendChild(no);
          if (o.link) { var see = el('a', 'bk-b bk-see', 'شوفه بالشجرة'); see.href = o.link(r.tree, r.op.i || r.op.of); see.target = o.newTab ? '_blank' : ''; act.appendChild(see); }
          c.appendChild(act); c.appendChild(err);
          body.appendChild(c);
        });
      }).catch(function (e) { body.textContent = 'ما قدرنا نجيب الاقتراحات.'; if (root.console) console.warn(e); });
    }

    function done() {
      body.textContent = 'لحظة…';
      return o.rpc('book_changes').then(function (rows) {
        body.textContent = '';
        rows = rows || [];
        if (!rows.length) { body.appendChild(el('p', 'bk-empty', 'ما في تعديلات للحين.')); return; }
        var c = el('div', 'bk-c');
        rows.forEach(function (r) {
          var row = el('div', 'bk-row'), t = el('div');
          t.appendChild(el('div', '', r.what || ''));
          t.appendChild(el('small', '', (/^صفحات/.test(r.fam) ? '' : 'عائلة ') + r.fam + (r.src ? ' · صفحة ' + r.src : '') + ' · ' + (r.by || '') + ' · ' + when(r.at)));
          var back = el('button', 'bk-see', 'رجّعه'); back.type = 'button';
          back.onclick = function () {
            if (!root.confirm('ترجع الشجرة مثل ما كانت قبل هالتعديل؟')) return;
            back.disabled = true;
            o.rpc('book_undo', { p_id: r.id }).then(function () { say('رجعت'); if (o.reload) o.reload(); done(); }).catch(function (e) { back.disabled = false; fail(e); });
          };
          row.appendChild(t); row.appendChild(back); c.appendChild(row);
        });
        body.appendChild(c);
      }).catch(function (e) { body.textContent = 'ما قدرنا نجيب التعديلات.'; if (root.console) console.warn(e); });
    }

    function admins() {
      body.textContent = 'لحظة…';
      return o.rpc('book_admins_list').then(function (rows) {
        body.textContent = '';
        var c = el('div', 'bk-c');
        c.appendChild(el('p', 'bk-empty', 'مشرفين لوحة التحكم يوافقون دايمًا. وهنا تضيف أي أحد ثاني يوافق ويرفض معاك.'));
        (rows || []).forEach(function (r) {
          var row = el('div', 'bk-row'), t = el('div');
          t.appendChild(el('div', '', r.name || r.email)); if (r.name) t.appendChild(el('small', '', r.email));
          var lv = r.scope === 'fam' ? 'على ' + (/^صفحات/.test(r.fam || '') ? '' : 'عائلة ') + (r.fam || '') : r.scope === 'tree' ? 'على شجرة ' + (r.tree_name || '') : 'على كل العائلة';
          t.appendChild(el('small', '', lv));
          var rm = el('button', 'bk-no', 'شيله'); rm.type = 'button';
          rm.onclick = function () { rm.disabled = true; o.rpc('book_admin_remove', { p_id: r.id }).then(admins).catch(function (e) { rm.disabled = false; fail(e); }); };
          row.appendChild(t); row.appendChild(rm); c.appendChild(row);
        });
        var add = el('div', 'bk-row'), inp = el('input'), go = el('button', 'bk-yes', '+ ضيف مشرف'), err = el('div', 'bk-err');
        inp.type = 'email'; inp.placeholder = 'إيميله اللي يدخل فيه شرباكة'; inp.dir = 'ltr'; go.type = 'button';
        go.onclick = function () {
          var v = inp.value.trim(); if (!v) return;
          go.disabled = true; err.textContent = '';
          o.rpc('book_admin_add', { p_email: v }).then(function (r) {
            go.disabled = false;
            if (r && r.error === 'none') { err.textContent = 'ما في حساب بهالإيميل. خله يدخل shorbaka.com مرة وحدة، وبعدها ضيفه.'; return; }
            say('انضاف'); admins();
          }).catch(function (e) { go.disabled = false; fail(e); });
        };
        add.appendChild(inp); add.appendChild(go); c.appendChild(add); c.appendChild(err);
        body.appendChild(c);
      }).catch(function (e) { body.textContent = 'ما قدرنا نجيب المشرفين.'; if (root.console) console.warn(e); });
    }

    function files() {
      body.textContent = '';
      Promise.resolve(o.book()).then(function (book) {
        var c = el('div', 'bk-c');
        c.appendChild(el('div', 'bk-t', 'الملف الأصلي (PDF)'));
        c.appendChild(el('p', 'bk-empty', book.meta && book.meta.original ? 'مرفوع، والناس تنزله من الصفحة الرئيسية. تقدر تبدله بملف ثاني.' : 'للحين ما انرفع. ارفعه علشان يطلع زر «نزّل الملف الأصلي».'));
        var pick = el('input'); pick.type = 'file'; pick.accept = 'application/pdf';
        var st = el('div', 'bk-err');
        pick.onchange = function () {
          var f = pick.files && pick.files[0]; if (!f) return;
          st.style.color = '#4A607A'; st.textContent = 'قاعد يرفع…';
          o.upload(f).then(function (name) { return o.rpc('book_set_original', { p_name: name }).then(function () { book.meta = Object.assign({}, book.meta, { original: name }); }); })
            .then(function () { st.textContent = 'انرفع ✓'; if (o.reload) o.reload(); })
            .catch(function (e) { st.style.color = ''; st.textContent = 'ما انرفع، جرّب مرة ثانية.'; if (root.console) console.warn(e); });
        };
        c.appendChild(pick); c.appendChild(st);
        body.appendChild(c);
        if (!(book.trees || []).length) {
          var c2 = el('div', 'bk-c');
          c2.appendChild(el('div', 'bk-t', 'ملف الأشجار'));
          c2.appendChild(el('p', 'bk-empty', 'الكتاب فاضي. ارفع ملف الأشجار (JSON) مرة وحدة بس.'));
          var pj = el('input'); pj.type = 'file'; pj.accept = 'application/json,.json';
          var s2 = el('div', 'bk-err');
          pj.onchange = function () {
            var f = pj.files && pj.files[0]; if (!f) return;
            s2.style.color = '#4A607A'; s2.textContent = 'قاعد يحمل…';
            f.text().then(function (txt) { return o.rpc('book_import', { p_rows: JSON.parse(txt) }); })
              .then(function (n) { s2.textContent = 'انحملت ' + n + ' شجرة ✓'; if (o.reload) o.reload(); })
              .catch(function (e) { s2.style.color = ''; s2.textContent = 'ما ضبط: ' + (e && e.message || ''); });
          };
          c2.appendChild(pj); c2.appendChild(s2); body.appendChild(c2);
        }
      });
    }

    function show() { return cur === 'wait' ? waiting() : cur === 'done' ? done() : cur === 'admins' ? admins() : files(); }
    show();
    return { refresh: show };
  }

  root.BOOKREVIEW = { mount: mount };
})(window);
