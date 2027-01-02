/* شرباكة: the family book's page (its own folder; the hash holds only the route). Sign-in is the way in; the trees come
   from the database (book_open), never from the site's files. Only a signed-in account with the link
   looks (the database refuses anyone else); it suggests a change; the book's admins approve them here (or in /dash/), and their own
   changes go in straight away. Addresses: #code, #code/t/<tree>, #code/t/<tree>/<person>, #code/review. */
(function (root) {
  'use strict';

  var URL_ = 'https://jfvbubrhghmivdjfbcku.supabase.co';
  var KEY = 'sb_publishable_nom1uzSkzypbyYisBt2-dQ_psJfSZEe';  // public key: the link's code and the admin checks guard the data
  var STORE = 'shorbaka.auth';
  var $ = function (id) { return document.getElementById(id); };
  var A = root.ACCOUNT, D = root.BOOKDRAW, OPS = root.BOOKOPS;
  var st = { code: '', book: null, fams: [], tree: null, zoom: 1, level: 1, focus: null, review: null, waiting: 0 };

  /* ---------- database ---------- */
  function token() {
    try { var s = JSON.parse(localStorage.getItem(STORE) || 'null'); return (s && (s.access_token || (s.currentSession && s.currentSession.access_token))) || ''; }
    catch (e) { return ''; }
  }
  function rpc(name, args, retried) {
    return fetch(URL_ + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + (token() || KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {})
    }).then(function (res) {
      return res.text().then(function (txt) {
        var body = null;
        try { body = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (res.ok) return body;
        var err = new Error((body && body.message) || ('HTTP ' + res.status)); err.status = res.status; err.code = body && body.code;
        throw err;
      });
    }).catch(function (e) {
      if (!retried && e.status === 401) return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return rpc(name, args, true); });
      throw e;
    });
  }
  function upload(file) {
    var name = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('') + '.pdf';
    return fetch(URL_ + '/storage/v1/object/book/' + name, {
      method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + token(), 'Content-Type': 'application/pdf', 'x-upsert': 'false' }, body: file
    }).then(function (r) { if (!r.ok) throw new Error('upload ' + r.status); return name; });
  }

  /* ---------- small things ---------- */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function toast(t) { var x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { x.hidden = true; }, 3000); }
  function famLabel(f) { return (/^صفحات/.test(f) ? '' : 'عائلة ') + f; }
  function treeTitle(t) { return t.roots.length === 1 && !(st.hideF && t.roots[0].g === 'f') ? t.roots[0].name : famLabel(t.fam); }
  // '#code' or '#code.nf' (girls' names hidden: the shared link and everything opened from it)
  // the hash is only the route: '' (home), 't/<tree>[/<node>]', 'review', 's/<share code>'; 'nf/' in front hides the girls' names
  function base(hideF) { return (hideF == null ? st.hideF : hideF) ? 'nf' : ''; }
  function tidyHash(x) { return x.replace(/^#\//, '#'); }
  var PAGE = location.origin + location.pathname.replace(/index\.html$/, '');
  function link(treeId, nodeId, hideF, withShow) { return PAGE + (withShow ? showQ() : '') + tidyHash('#' + base(hideF) + (treeId ? '/t/' + treeId + (nodeId ? '/' + nodeId : '') : '')); }
  function view(id) { ['v-wait', 'v-login', 'v-gone', 'v-fail', 'v-home', 'v-tree', 'v-review', 'v-stats', 'v-links'].forEach(function (v) { $(v).hidden = v !== id; }); }
  var norm = function (s) { return String(s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652؟?]/g, '').replace(/\s+/g, ' ').trim(); };

  /* ---------- loading ---------- */
  function parseHash() {
    var h = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    if ((h[0] || '').trim() === 's') return { share: (h[1] || '').trim() };  // #s/<code>: a shared tree, by its own random code
    var hideF = h[0] === 'nf'; if (hideF || h[0] === '') h.shift();
    return { hideF: hideF, tree: h[0] === 't' || h[0] === 'v' ? parseInt(h[1], 10) : null, node: h[0] === 't' ? (h[2] || null) : null, view: h[0] === 'v', review: h[0] === 'review', stats: h[0] === 'stats', links: h[0] === 'links' };
  }
  function load() {
    var h = parseHash();
    // a shared tree opens for anyone: the database gives that one tree only, found by the link's random code
    if (h.share) {
      return rpc('book_share_view', { p_token: h.share }).then(function (r) {
        if (!r || !r.tree) { view('v-gone'); return; }
        st.hideF = !!r.nf;
        st.book = { meta: r.meta || {}, trees: [r.tree], partial: true, share: h.share, admin: false, owner: false, scope: null, claims: [] };
        st.fams = [{ name: r.tree.fam, trees: [r.tree] }];
        document.title = (r.meta && r.meta.title || 'شجرة العائلة') + ' | شرباكة';
        $('bar-title').textContent = r.meta && r.meta.title || 'شجرة العائلة';
        route();
      }).catch(function (e) { view('v-fail'); if (root.console) console.warn(e); });
    }
    st.hideF = h.hideF;
    // everything else needs an account (the database gives the book's code only to a signed-in account)
    if (!signedIn()) { st.book = null; $('site-foot').hidden = true; view('v-login'); return Promise.resolve(); }
    return (st.code ? Promise.resolve(st.code) : rpc('book_main_code')).then(function (c) {
      if (!c) return null;
      st.code = c;
      return rpc('book_open', { p_code: st.code });
    }).then(function (b) {
      if (!b) { view('v-gone'); return; }
      st.book = b;
      b.trees = b.trees || [];
      var fams = [], by = {};
      b.trees.forEach(function (t) { if (!by[t.fam]) { by[t.fam] = { name: t.fam, trees: [] }; fams.push(by[t.fam]); } by[t.fam].trees.push(t); });
      st.fams = fams;
      document.title = (b.meta && b.meta.title || 'شجرة العائلة') + ' | شرباكة';
      $('bar-title').textContent = b.meta && b.meta.title || 'شجرة العائلة';
      $('bar-review').hidden = !b.admin;
      if (b.admin) countWaiting();
      loadMe();
      return loadLinks().then(route);
    }).catch(function (e) { view('v-fail'); if (root.console) console.warn(e); });
  }
  function countWaiting() {
    return rpc('book_waiting').then(function (r) {
      st.rows = r || []; st.waiting = st.rows.length; revN(st.waiting);
      if (!$('v-tree').hidden && st.tree) { treeSugg(); draw(); }
    }).catch(function () {});
  }
  function route() {
    if (!st.book) { if (parseHash().share) load(); return; }
    // the footer (credit, Shorbaka, founder) on every page of the book
    $('h-foot').textContent = 'التعديلات والإضافات على مصدر الشجرة الرئيسي تمت عن طريق أبناء العائلة بموافقة المشرفين';
    var fd = $('h-founder'), fdn = (st.book.meta || {}).founder; fd.textContent = '';
    if (fdn) { fd.appendChild(document.createTextNode('مؤسس موقع شرباكة')); fd.appendChild(el('b', '', fdn)); }
    $('site-foot').hidden = false;
    var h = parseHash();
    if (h.share) {
      if (st.book.share !== h.share) { st.book = null; load(); return; }
      st.vonly = true; document.body.classList.add('vonly');
      $('t-full').textContent = 'افتح ' + ((st.book.meta || {}).title || 'شجرة العائلة') + ' كاملة';
      D.setHideF(st.hideF); closeSheet();
      return showTree(st.book.trees[0], null);
    }
    // leaving a shared tree for the rest of the book: sign in first (or the whole book once signed in)
    if (st.book.partial) { st.book = null; load(); return; }
    if (h.hideF !== st.hideF) { st.hideF = h.hideF; }
    D.setHideF(st.hideF);
    closeSheet();
    // a shared tree (#code/v/<tree>): the drawing alone to look at, like the PDF page, with zoom and fit
    st.vonly = !!(h.view && h.tree); document.body.classList.toggle('vonly', st.vonly);
    $('t-full').textContent = 'افتح ' + ((st.book.meta || {}).title || 'شجرة العائلة') + ' كاملة';
    if (h.review && st.book.admin) return showReview();
    if (h.links && st.book.admin) return showLinks();
    if (h.stats) return showStats();
    var t = h.tree ? st.book.trees.filter(function (x) { return x.id === h.tree; })[0] : null;
    if (t) return showTree(t, h.node);
    showHome();
  }
  function go(hash) { hash = tidyHash(hash); if (location.hash === hash || (hash === '#' && !location.hash)) route(); else location.hash = hash; }

  /* ---------- home ---------- */
  function showHome() {
    view('v-home'); document.body.classList.remove('wide'); st.back = null; pickBar();
    var b = st.book, meta = b.meta || {};
    var orig = $('h-original');
    orig.hidden = !meta.original || !b.admin;  // whole-book files: admins only (people take their family or tree)
    if (meta.original) {
      $('h-original-t').textContent = 'نزّل الملف الأصلي';
      orig.onclick = function (e) {
        e.preventDefault();
        origFile().then(function (buf) {
          var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }));
          a.download = (meta.title || 'original') + '.pdf'; document.body.appendChild(a); a.click(); a.remove();
        }).catch(function () { toast('ما قدرنا ننزل الملف'); });
      };
    }
    $('h-updated').hidden = !b.trees.length || !b.admin;
    // the original file's introduction (kept in the database with the book, never in the code)
    var intro = meta.intro || [], it = $('h-intro-t'); it.textContent = '';
    $('h-intro').hidden = !intro.length;
    $('h-intro-h').textContent = 'مقدمة ' + (meta.title || 'الملف') + ' الإلكترونية';
    intro.forEach(function (t) {
      var hw = /^✍/.test(t), x = hw ? t.replace(/^✍\s*/, '') + ' (بخط اليد)' : t;
      var p = el('p', /^\{/.test(t) ? 'ayah' : hw ? 'hw' : /^والحمد لله/.test(t) ? 'sig' : '');
      // a web address in the text becomes a link (Ali: the family's own site)
      x.split(/((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:net|com|org)(?:\/\S*)?)/i).forEach(function (part, i) {
        if (i % 2) { var a = el('a', 'lnk', part); a.href = /^http/.test(part) ? part : 'https://' + part; a.target = '_blank'; a.rel = 'noopener'; a.dir = 'ltr'; p.appendChild(a); }
        else if (part) p.appendChild(document.createTextNode(part));
      });
      it.appendChild(p);
    });
    // (Ali: no «افتح المقدمة من الملف الأصلي» button under the intro)
    $('h-updated').onclick = function () { makePdf({ name: '', all: true, trees: b.trees }); };
    $('h-title').textContent = meta.title || 'شجرة العائلة';
    $('h-by').textContent = meta.byline ? 'المصدر: ' + meta.byline : '';
    var people = 0;
    b.trees.forEach(function (t) { OPS.walk(t.roots, function (n) { if (!(st.hideF && n.g === 'f')) people++; }); });
    $('h-st2').hidden = true;  // new names and edits are on the statistics page now (Ali)
    $('h-n-fam').textContent = st.fams.length; $('h-n-tree').textContent = b.trees.length; $('h-n-ppl').textContent = people.toLocaleString('en-US');
    var trees = function (k) { return k + (k === 1 ? ' شجرة' : k <= 10 ? ' أشجار' : ' شجرة'); };
    var box = $('h-fams'); box.textContent = '';
    st.fams.forEach(function (f) {
      var row = el('div', 'fam'), nm = el('button', 'nm');
      nm.type = 'button';
      var page = /^صفحات/.test(f.name);
      nm.appendChild(el('span', 'av' + (page ? ' pg' : ''), page ? '+' : f.name.replace(/^(بنات|أبناء|ابناء|بن|بو)\s+/, '').replace(/^ال/, '').charAt(0)));
      var tx = el('span', 'tx'); tx.appendChild(el('b', '', famLabel(f.name))); tx.appendChild(el('small', '', trees(f.trees.length)));
      nm.appendChild(tx);
      nm.onclick = function () { go('#' + base() + '/t/' + f.trees[0].id); };
      row.appendChild(nm); box.appendChild(row);  // the PDF is on the tree's page (Ali: not on the list)
    });
    search();
  }
  /* ---------- name statistics (Ali: how many are called علي or محمد, in a nice way) ---------- */
  // the first name, the way people say it: «عبد الله» and «عبدالله» are one name, so are «أحمد» and «احمد»
  function firstName(name) {
    var w = String(name || '').replace(/[؟?✍]/g, '').replace(/[\u064B-\u0652]/g, '').trim().split(/\s+/);
    if (!w[0]) return null;
    var f = /^(عبد|ابو|أبو)$/.test(w[0]) && w[1] ? w[0] + w[1] : w[0];
    return f.length > 1 ? f : null;
  }
  var nameKey = function (f) { return norm(f).replace(/\s+/g, ''); };
  function statsData() {
    var by = {}, fams = {}, all = [], kidsMax = null, deep = null, hw = 0, men = 0, women = 0;
    st.book.trees.forEach(function (t) {
      var fam = famLabel(t.fam);
      var go = function (list, depth, up) {
        (list || []).forEach(function (n) {
          var f = firstName(n.name);
          if (!f || (st.hideF && n.g === 'f')) { (n.groups || []).forEach(function (g) { go(g.kids, depth + 1, n); }); return; }
          var k = nameKey(f), g = n.g === 'f' ? 'f' : 'm';
          if (g === 'f') women++; else men++;
          if (n.hw) hw++;
          var e = by[k] || (by[k] = { k: k, m: 0, f: 0, spell: {}, fams: {} });
          e[g]++; e.spell[f] = (e.spell[f] || 0) + 1; e.fams[fam] = (e.fams[fam] || 0) + 1;
          fams[fam] = (fams[fam] || 0) + 1;
          all.push({ t: t, n: n, k: k, up: up });
          var kids = 0; (n.groups || []).forEach(function (gr) { kids += (gr.kids || []).length; });
          if (!kidsMax || kids > kidsMax.c) kidsMax = { c: kids, t: t, n: n };
          if (!deep || depth > deep.c) deep = { c: depth, t: t, n: n };
          (n.groups || []).forEach(function (gr) { go(gr.kids, depth + 1, n); });
        });
      };
      go(t.roots, 1, null);
    });
    var list = Object.keys(by).map(function (k) { var e = by[k]; e.name = Object.keys(e.spell).sort(function (a, b) { return e.spell[b] - e.spell[a]; })[0]; return e; });
    return { by: by, list: list, fams: fams, all: all, kidsMax: kidsMax, deep: deep, hw: hw, men: men, women: women };
  }
  function showStats() {
    view('v-stats'); document.body.classList.remove('wide'); window.scrollTo(0, 0);
    var d = statsData(), box = $('s-box'); box.textContent = '';
    var hd = el('div', 'sth'); hd.appendChild(el('div', 'kick', 'إحصائيات الأسامي'));
    hd.appendChild(el('h1', '', (st.book.meta || {}).title || 'شجرة العائلة'));
    var sg = el('div', 'stats');
    [[d.men + d.women, 'اسم'], [d.list.length, 'اسم مختلف'], [Object.keys(d.fams).length, 'عائلة']].forEach(function (x) { var c = el('div'); c.appendChild(el('b', '', x[0].toLocaleString('en-US'))); c.appendChild(document.createTextNode(x[1])); sg.appendChild(c); });
    hd.appendChild(sg); box.appendChild(hd);
    // «كم واحد اسمه …»
    var q = el('div', 'stq'); q.appendChild(el('h3', '', 'كم واحد اسمه…'));
    var inp = el('input'); inp.type = 'search'; inp.placeholder = 'اكتب اسم، مثلاً علي'; inp.autocomplete = 'off'; q.appendChild(inp);
    var ans = el('div', 'ans'); q.appendChild(ans); box.appendChild(q);
    inp.oninput = function () {
      ans.textContent = ''; var k = nameKey(firstName(inp.value) || ''), e = k && d.by[k];
      ans.className = 'ans' + (k ? ' on' : ''); if (!k) return;
      if (!e) { ans.appendChild(el('p', 'sub', 'ما لقينا أحد اسمه «' + inp.value.trim() + '»')); return; }
      var bn = el('div', 'big-n'); bn.appendChild(el('b', '', String(e.m + e.f))); bn.appendChild(document.createTextNode('اسمه «' + e.name + '»')); ans.appendChild(bn);
      var gk = e.m >= e.f ? 'm' : 'f', rank = d.list.filter(function (x) { return x[gk]; }).sort(function (a, b) { return b[gk] - a[gk]; }).indexOf(e) + 1;
      if (rank && rank <= 30) ans.appendChild(el('p', 'sub', (rank === 1 ? 'أكثر اسم ' : 'رقم ' + rank + ' بين أسامي ') + (gk === 'm' ? 'الرجال' : 'النساء') + (rank === 1 ? ' بالشجرة كلها 👑' : '')));
      if (e.m && e.f) { var sp = el('div', 'split'); [['m', e.m, 'رجال وأولاد'], ['f', e.f, 'نساء وبنات']].forEach(function (x) { var s = el('span', x[0]); s.appendChild(el('b', '', String(x[1]))); s.appendChild(document.createTextNode(x[2])); sp.appendChild(s); }); ans.appendChild(sp); }
      var fs = el('div', 'fams'); Object.keys(e.fams).sort(function (a, b) { return e.fams[b] - e.fams[a]; }).slice(0, 12).forEach(function (f) { fs.appendChild(el('span', '', f + ' · ' + e.fams[f])); }); ans.appendChild(fs);
      var res = el('div', 'res more'), hitsAll = d.all.filter(function (x) { return x.k === k; });
      hitsAll.forEach(function (x, i) {
        var b = el('button'); b.type = 'button'; b.appendChild(el('b', '', x.n.name + (x.up && x.up.g !== 'f' && x.up.name ? ' بن ' + x.up.name : '')));
        b.appendChild(el('small', '', famLabel(x.t.fam))); b.onclick = function () { go('#' + base() + '/t/' + x.t.id + '/' + x.n.i); }; b.hidden = i >= 6; res.appendChild(b);
      });
      ans.appendChild(res);
      if (hitsAll.length > 6) { var all = el('button', 'big soft', 'اعرضهم كلهم (' + hitsAll.length + ')'); all.type = 'button'; all.style.marginTop = '8px'; all.onclick = function () { [].forEach.call(res.children, function (c) { c.hidden = false; }); all.remove(); }; ans.appendChild(all); }
    };
    var grid = el('div', 'stg'); box.appendChild(grid);
    var bars = function (title, cls, rows, onTap) {
      var c = el('div', 'stc ' + cls); c.appendChild(el('h3', '', title)); var bx = el('div', 'bars'), max = rows.length ? rows[0].v : 1;
      rows.forEach(function (r, i) {
        var b = el('button', 'bar1'); b.type = 'button'; b.appendChild(el('span', 'rk', String(i + 1))); b.appendChild(el('span', 'nm', r.name));
        var tr = el('span', 'tr'), fill = el('i'); fill.style.width = Math.max(4, Math.round(r.v / max * 100)) + '%'; tr.appendChild(fill); b.appendChild(tr);
        b.appendChild(el('span', 'n', String(r.v))); if (onTap) b.onclick = function () { onTap(r); }; bx.appendChild(b);
      });
      c.appendChild(bx); grid.appendChild(c);
    };
    var ask = function (r) { inp.value = r.name; inp.oninput(); q.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    bars('أكثر أسامي الرجال', 'm', d.list.filter(function (e) { return e.m; }).sort(function (a, b) { return b.m - a.m; }).slice(0, 10).map(function (e) { return { name: e.name, v: e.m }; }), ask);
    if (!st.hideF) bars('أكثر أسامي النساء', 'f', d.list.filter(function (e) { return e.f; }).sort(function (a, b) { return b.f - a.f; }).slice(0, 10).map(function (e) { return { name: e.name, v: e.f }; }), ask);
    // a few facts, each opens its place in the tree
    var fc = el('div', 'stc'); fc.appendChild(el('h3', '', 'تدري إن…')); var facts = el('div', 'facts'); fc.appendChild(facts);
    var fact = function (e, n, txt, who, fn) { var b = el('button', 'fact'); b.type = 'button'; b.appendChild(el('span', 'e', e)); b.appendChild(el('b', '', n)); b.appendChild(el('small', '', txt)); if (who) b.appendChild(el('em', '', who)); if (fn) b.onclick = fn; facts.appendChild(b); };
    // what the family added and fixed on Shorbaka (Ali: one small card, not on the home page)
    var sx = st.book.stats;
    if (sx) {
      var sc = el('div', 'fact wide'); sc.appendChild(el('span', 'e', '🌱')); sc.appendChild(el('small', '', 'من بداية النسخة الإلكترونية بموقع شرباكة'));
      var two = el('div', 'two');
      // tap a box to see the names themselves (Ali); the numbers become the people in those lists once they load
      var nb = {};
      [['add', sx.added || 0, 'اسم جديد'], ['edit', sx.edited || 0, 'تعديل']].forEach(function (x) {
        var c = el('button', 'nw'); c.type = 'button'; nb[x[0]] = el('b', '', Number(x[1]).toLocaleString('en-US'));
        c.appendChild(nb[x[0]]); c.appendChild(el('small', '', x[2] + ' ‹')); c.onclick = function () { newsCard(x[0], fc); }; two.appendChild(c);
      });
      sc.appendChild(two); facts.appendChild(sc);
      loadNews().then(function (rows) {
        ['add', 'edit'].forEach(function (k) { nb[k].textContent = rows.filter(function (r) { return r.kind === k; }).length.toLocaleString('en-US'); });
      }).catch(function () {});
    }
    var famTop = Object.keys(d.fams).sort(function (a, b) { return d.fams[b] - d.fams[a]; });
    if (d.kidsMax) fact('👨‍👧‍👦', d.kidsMax.c + ' أبناء وبنات', 'أكثر أب عنده أبناء وبنات', d.kidsMax.n.name, function () { go('#' + base() + '/t/' + d.kidsMax.t.id + '/' + d.kidsMax.n.i); });
    if (d.deep) fact('🌳', d.deep.c + ' أجيال', 'أطول سلسلة بشجرة وحدة', famLabel(d.deep.t.fam), function () { go('#' + base() + '/t/' + d.deep.t.id + '/' + d.deep.n.i); });
    if (famTop[0]) fact('🏠', d.fams[famTop[0]].toLocaleString('en-US') + ' اسم', 'أكبر عائلة بالأسامي', famTop[0]);
    var once = d.list.filter(function (e) { return e.m + e.f === 1; }).length;
    fact('✨', String(once), 'اسم ما تكرر ولا مرة');
    var pm = Math.round(d.men / Math.max(1, d.men + d.women) * 100);
    fact('👨', pm + '%', 'رجال وأولاد', d.men.toLocaleString('en-US') + ' اسم');
    if (!st.hideF) fact('👩', (100 - pm) + '%', 'نساء وبنات', d.women.toLocaleString('en-US') + ' اسم');
    if (d.hw) fact('✍', String(d.hw), 'اسم مكتوب بخط اليد بالأصل');
    if (facts.children.length % 2 === 0) facts.lastChild.style.gridColumn = '1 / -1';  // no lonely card at the end
    grid.appendChild(fc);
    bars('الأسامي بكل عائلة', 'fm', famTop.map(function (f) { return { name: f, v: d.fams[f] }; }), null);
    // at the bottom (Ali): who is on it: accounts that opened the book, its admins, and the way to become one
    if (sx && sx.users != null) {
      var uc = el('div', 'stc users'); uc.appendChild(el('span', 'e', '👥')); uc.appendChild(el('small', '', 'على موقع شرباكة'));
      var two2 = el('div', 'two');
      [[sx.users, 'مستخدم'], [sx.admins || 1, 'مشرف']].forEach(function (x) { var c = el('div'); c.appendChild(el('b', '', Number(x[0]).toLocaleString('en-US'))); c.appendChild(el('small', '', x[1])); two2.appendChild(c); });
      uc.appendChild(two2);
      if (!st.book.admin) {
        var mb = el('button', 'big navy', '🛡 أبي أصير مشرف'); mb.type = 'button'; mb.style.marginTop = '10px';
        mb.onclick = function () {
          need(modAsk);
        };
        uc.appendChild(mb);
      }
      box.appendChild(uc);
    }
  }

  // names added or changed since the original file (DB book_news: signed-in only, hidden names left out)
  function loadNews() {
    if (st.news && Date.now() - st.news.at < 60000) return Promise.resolve(st.news.rows);
    return rpc('book_news').then(function (r) { st.news = { at: Date.now(), rows: r || [] }; return st.news.rows; });
  }
  // the list opens in its own card under the facts (Ali: not a pop-up, it will grow), each name with its date
  function newsDate(at) {
    if (!at) return '';
    var M = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var d = new Date(new Date(at).getTime() + 3 * 3600000);  // Kuwait
    return d.getUTCDate() + ' ' + M[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  function newsCard(kind, after) {
    var old = $('nw-card');
    if (old) { var same = old.dataset.kind === kind; old.remove(); if (same) return; }
    var c = el('div', 'stc nwc'); c.id = 'nw-card'; c.dataset.kind = kind;
    var hd = el('div', 'nwh'), h = el('h3', '', kind === 'add' ? 'الأسامي الجديدة' : 'التعديلات'), x = el('button', 'nwx', '✕');
    x.type = 'button'; x.setAttribute('aria-label', 'سكّر'); x.onclick = function () { c.remove(); };
    hd.appendChild(h); hd.appendChild(x); c.appendChild(hd);
    var list = el('div', 'nwl'); list.textContent = 'لحظة…'; c.appendChild(list);
    after.parentNode.insertBefore(c, after.nextSibling);
    c.scrollIntoView({ behavior: 'smooth', block: 'start' });
    loadNews().then(function (rows) {
      rows = rows.filter(function (r) { return r.kind === kind && !(st.hideF && r.g === 'f'); });
      list.textContent = '';
      h.textContent = rows.length + (kind === 'add' ? ' اسم جديد' : ' تعديل');
      if (!rows.length) { list.appendChild(el('p', 'sub', 'للحين ما في شي.')); return; }
      var shown = 0, more = el('button', 'big soft', '');
      more.type = 'button';
      var put = function () {
        rows.slice(shown, shown + 20).forEach(function (r) {
          var it = el('button', 'nwi ' + (r.g === 'f' ? 'f' : 'm')); it.type = 'button';
          var top = el('div', 'nwt'); top.appendChild(el('b', '', r.name)); top.appendChild(el('span', 'dt', newsDate(r.at))); it.appendChild(top);
          it.appendChild(el('small', '', [r.under ? (r.g === 'f' ? 'بنت ' : 'ولد ') + r.under : '', famLabel(r.fam || '')].filter(Boolean).join(' · ')));
          if (r.was) it.appendChild(el('small', 'was', 'كان: ' + r.was));
          it.onclick = function () { go('#' + base() + '/t/' + r.tree + '/' + r.i); };
          list.appendChild(it);
        });
        shown = Math.min(rows.length, shown + 20);
        more.hidden = shown >= rows.length; more.textContent = 'اعرض الباقي (' + (rows.length - shown) + ')';
      };
      more.onclick = put; put(); c.appendChild(more);
    }).catch(function () { list.textContent = 'ما قدرنا نجيبها، جرّب مرة ثانية.'; });
  }

  function search() {
    var q = norm($('h-q').value), box = $('h-res');
    box.textContent = '';
    if (q.length < 2) { box.hidden = true; return; }
    var hits = [];
    // a name with its father and grandfathers after it («name father» finds every such name whose father has that name)
    var walk = function (t, list, chain, raw) {
      (list || []).forEach(function (n) {
        var full = norm(n.name) + (chain ? ' ' + chain : ''), fullRaw = String(n.name || '').replace(/؟/g, '').trim() + (raw ? ' ' + raw : '');
        if (hits.length < 40 && !(st.hideF && n.g === 'f') && (full + ' ').indexOf(q) === 0) hits.push({ t: t, n: n, up: raw ? { name: raw } : null });
        (n.groups || []).forEach(function (g) { walk(t, g.kids, n.g === 'f' ? '' : full, n.g === 'f' ? '' : fullRaw); });
      });
    };
    st.book.trees.forEach(function (t) { walk(t, t.roots, '', ''); });
    box.hidden = false;
    if (!hits.length) { box.appendChild(el('button', '', 'ما لقينا هالاسم')); return; }
    hits.forEach(function (h) {
      var b = el('button'); b.type = 'button';
      b.appendChild(el('b', '', h.n.name + (h.up ? ' ' + (h.n.g === 'f' ? 'بنت' : 'بن') + ' ' + h.up.name.split(' ').slice(0, 2).join(' ') : '')));
      b.appendChild(el('small', '', famLabel(h.t.fam) + ' · ' + treeTitle(h.t)));
      b.onclick = function () { go('#' + base() + '/t/' + h.t.id + '/' + h.n.i); };
      box.appendChild(b);
    });
  }

  /* ---------- a tree ---------- */
  function showTree(t, focus) {
    view('v-tree');
    st.tree = t; st.focus = focus || null;
    chgLoad(t);
    var fam = st.fams.filter(function (f) { return f.name === t.fam; })[0];
    $('t-fam').textContent = famLabel(t.fam);
    var row = $('t-trees'); row.textContent = '';
    if (fam.trees.length > 1) fam.trees.forEach(function (x) {
      var b = el('button', '', treeTitle(x)); b.type = 'button';
      b.setAttribute('aria-current', String(x === t));
      b.onclick = function () { go('#' + base() + '/t/' + x.id); };
      row.appendChild(b);
      if (x === t) setTimeout(function () { b.scrollIntoView({ inline: 'center', block: 'nearest' }); }, 0);
    });
    row.hidden = fam.trees.length < 2;
    $('t-title').textContent = treeTitle(t);
    var lab = t.label && /[\u0600-\u06FF]/.test(t.label) ? ' ' + t.label : '';
    $('t-src').textContent = t.src ? 'الصفحة ' + t.src + ' في الملف الأصلي' + lab : '';
    // the legend shows «بخط اليد» and «مو واضح» only when this tree still has such names
    var hasHw = false, hasUnc = false;
    OPS.walk(t.roots, function (n) { if (n.hw) hasHw = true; if (/[؟?]/.test(n.name || '')) hasUnc = true; });
    $('lg-hw').hidden = !hasHw; $('lg-unc').hidden = !hasUnc;
    var meta0 = st.book.meta || {}, pg = parseInt(t.src, 10);
    $('t-orig').hidden = !(meta0.original && pg > 0);
    $('t-orig').onclick = function () { origPage(pg); };
    var ix = fam.trees.indexOf(t);
    $('t-pos').textContent = fam.trees.length > 1 ? 'شجرة ' + (ix + 1) + ' من ' + fam.trees.length : '';
    $('t-pos').hidden = fam.trees.length < 2;
    var notes = $('t-notes'); notes.textContent = '';
    notes.appendChild(el('h3', '', 'ملاحظات من الملف'));
    (st.hideF ? [] : t.notes || []).forEach(function (n) { var hw = n.charAt(0) === '✍'; notes.appendChild(el('p', hw ? 'hw' : '', hw ? n.slice(1).trim() + ' (بخط اليد)' : n)); });
    notes.hidden = st.hideF || !(t.notes || []).length;
    var all = st.book.trees, i = all.indexOf(t);
    $('t-prev').disabled = i <= 0; $('t-next').disabled = i >= all.length - 1;
    $('t-prev-n').textContent = i > 0 ? treeTitle(all[i - 1]) : '';
    $('t-next-n').textContent = i < all.length - 1 ? treeTitle(all[i + 1]) : '';
    document.body.classList.add('wide');
    $('t-prev').onclick = function () { if (i > 0) go('#' + base() + '/t/' + all[i - 1].id); };
    $('t-next').onclick = function () { if (i < all.length - 1) go('#' + base() + '/t/' + all[i + 1].id); };
    if (st.lkRing && st.lkRing !== st.focus) st.lkRing = null;
    retChip(); pickBar();
    st.zoom = null; st.level = 'fit'; tidyLabel(); treeSugg(); showOpts();
    draw();
    window.scrollTo(0, 0);
  }
  /* ---------- «اعرض»: births, women, the dead (kept on this device) ---------- */
  var SHOWKEY = 'shorbaka.book.show2';
  st.show = (function () { try { return Object.assign({ b: false, f: true, m: true, w: true, h: true }, JSON.parse(localStorage.getItem(SHOWKEY) || '{}')); } catch (e) { return { b: false, f: true, m: true, w: true, h: true }; } })();
  (function () {
    var q = (location.search.match(/[?&]show=([a-z0-9]+)/) || [])[1];
    if (q) ['b', 'f', 'm', 'w', 'h'].forEach(function (k, i) { if (q.length > i) st.show[k] = q.charAt(i) === '1'; });
  })();
  // the «اعرض» choices as the PDF draws them, and as a shared link carries them
  function pdfShow() { return { b: !!st.show.b, dropF: !st.show.f, moms: st.show.m !== false, wv: st.show.w !== false, hb: st.show.h !== false }; }
  function showQ() { return '?show=' + ['b', 'f', 'm', 'w', 'h'].map(function (k) { return st.show[k] ? '1' : '0'; }).join(''); }
  function viewOpt() { return { hideF: st.hideF || !st.show.f, dropF: !st.show.f, births: st.show.b, dead: true, moms: st.show.m !== false, wv: st.show.w !== false, hb: st.show.h !== false }; }
  function showOpts() {
    var box = $('t-show'); box.textContent = '';
    box.appendChild(el('span', 'lb', 'اعرض'));
    [['b', 'المواليد'], ['f', 'النساء'], ['m', 'الأمهات'], ['w', 'الزوجات'], ['h', 'الأزواج']].forEach(function (o) {
      if (o[0] === 'f' && st.hideF) return;  // a link without the girls' names never shows them
      var b = el('button', '', o[1]); b.type = 'button';
      b.setAttribute('aria-pressed', String(!!st.show[o[0]]));
      b.onclick = function () {
        st.show[o[0]] = !st.show[o[0]];
        try { localStorage.setItem(SHOWKEY, JSON.stringify(st.show)); } catch (e) {}
        showOpts(); st.zoom = null; draw();
      };
      box.appendChild(b);
    });
  }
  // the drawing fills the screen under the title card, so the whole tree shows without scrolling the page
  function fitStage() {
    var cv = $('t-canvas'), top = cv.getBoundingClientRect().top + window.scrollY;
    cv.style.height = Math.max(380, Math.min(1000, window.innerHeight - top - 14)) + 'px';
  }
  function draw() {
    var t = st.tree, roots = t.roots;
    fitStage();
    var mk = canEdit() && !st.vonly ? marks() : {}, mine = st.me && st.me.tree === t.id ? st.me.i : null;
    var vf = claimed(t), lkm = st.vonly ? {} : linkMarks(t.id);
    st.sgMap = {};
    var pend = canEdit() && !st.vonly ? rowsHere().filter(function (r) { return r.op && ['note', 'me', 'mod'].indexOf(r.op.t) < 0; }) : [];
    if (pend.length) { roots = withSugg(roots, pend); mk = {}; }
    var ch = canEdit() && !st.vonly && st.chg && st.chg[t.id] ? st.chg[t.id].m : {};
    $('lg-chg').hidden = !Object.keys(ch).length;
    $('lg-lk').hidden = !Object.keys(lkm).length;
    if (st.focus || mine || Object.keys(mk).length || Object.keys(vf).length || Object.keys(ch).length || Object.keys(lkm).length) {
      if (!pend.length) roots = JSON.parse(JSON.stringify(roots));
      OPS.walk(roots, function (n) { if (mk[n.i]) n.fresh = true; if (n.i === mine) n.me = true; if (vf[n.i]) n.vf = true; if (ch[n.i]) { n.chg = ch[n.i].t; n.chBy = ch[n.i].by; } if (lkm[n.i]) n.lk = true; markText(n, lkm); });
      var f = st.focus && OPS.find(roots, st.focus); if (f) { if (st.lkRing === st.focus) f.lkhl = true; else f.hl = true; }
    }
    var cv = $('t-canvas'), fw = cv.clientWidth - 24, fh = cv.clientHeight - 24, box = $('t-svg');
    var pic, fitOf = function (p) { return Math.min(fw / p.w, fh / p.h); };
    if (st.level === 'fit') {  // try every shape, keep the one that shows the whole tree biggest
      ['fit', 2, 1].forEach(function (lv) { var p = D.screenSVG(roots, lv, { w: fw, h: fh }, viewOpt()); if (!pic || fitOf(p) > fitOf(pic) * 1.02) pic = p; });
    } else pic = D.screenSVG(roots, st.level, { w: fw, h: fh }, viewOpt());
    st.fit = Math.min(1.25, fw / pic.w, fh / pic.h);  // the whole tree on the screen
    if (st.zoom == null) st.zoom = st.focus ? Math.max(st.fit, 0.75) : st.fit;
    box.innerHTML = pic.svg;
    var svg = box.querySelector('svg');
    svg.setAttribute('width', Math.round(pic.w * st.zoom)); svg.setAttribute('height', Math.round(pic.h * st.zoom));
    svg.onclick = function (e) { if (st.vonly) return; var g = e.target.closest && e.target.closest('.nd'); if (!g) return; var i = g.getAttribute('data-i'), tx = e.target.closest('[data-l]'); if (tx) { var key = i + '~' + tx.getAttribute('data-l'); if (st.pick) return pickConfirm(key); if (linksOf(st.tree.id, key).length) return openLinks(key); return openPerson(i); } if (st.pick) return pickWhich(i); if (e.target.closest('.lk') && linksOf(st.tree.id, i).length) return openLinks(i); if (st.sgMap[i]) openSugg(st.sgMap[i]); else openPerson(i); };
    if (st.focus) {
      var g = svg.querySelector('.nd[data-i="' + st.focus + '"]');
      if (g) setTimeout(function () {
        var r = g.getBoundingClientRect(), c = cv.getBoundingClientRect();
        cv.scrollLeft += (r.left + r.width / 2) - (c.left + c.width / 2);
        cv.scrollTop += (r.top + r.height / 2) - (c.top + c.height / 2);
        cv.scrollIntoView({ block: 'center' });
      }, 30);
    } else {
      cv.scrollTop = 0; cv.scrollLeft = cv.scrollWidth;  // RTL: start at the right
    }
  }
  // «ترتيب» as on the site: each press gathers the tree tighter, then back to the start.
  var LEVELS = ['fit', 1, 2, 3, 0];
  function tidyLabel() { if (st.level === 'fit') st.press = 0; $('t-tidy').title = st.press ? 'ترتيب ' + (st.press + 1) : 'ترتيب'; }
  function tidy() {
    // skip a step that comes out the same as the one shown (a small tree has fewer shapes)
    var cv = $('t-canvas'), fit = { w: cv.clientWidth - 24, h: cv.clientHeight - 24 };
    var size = function (lv) { var p = D.screenSVG(st.tree.roots, lv, fit, viewOpt()); return p.w + 'x' + p.h; }, now = size(st.level);
    for (var k = 0; k < LEVELS.length; k++) {
      st.level = LEVELS[(LEVELS.indexOf(st.level) + 1) % LEVELS.length];
      if (size(st.level) !== now || st.level === 'fit') break;
    }
    st.press = (st.press || 0) + 1; st.zoom = null; tidyLabel(); draw();
  }
  // zoom to z keeping the point (fx, fy) on the screen (default: the middle) where it is
  function zoomAt(z, fx, fy) {
    var cv = $('t-canvas'), svg = $('t-svg').querySelector('svg');
    if (!svg) return;
    var old = st.zoom, c = cv.getBoundingClientRect();
    z = Math.max(Math.min(0.25, st.fit || 1), Math.min(3, z));
    if (Math.abs(z - old) < 1e-4) return;
    if (fx == null) { fx = c.left + c.width / 2; fy = c.top + c.height / 2; }
    var r = svg.getBoundingClientRect(), ax = (fx - r.left) / r.width, ay = (fy - r.top) / r.height;
    var w = parseFloat(svg.getAttribute('width')) / old, h = parseFloat(svg.getAttribute('height')) / old;
    st.zoom = z;
    svg.setAttribute('width', Math.round(w * z)); svg.setAttribute('height', Math.round(h * z));
    var r2 = svg.getBoundingClientRect();
    cv.scrollLeft += (r2.left + ax * r2.width) - fx;
    cv.scrollTop += (r2.top + ay * r2.height) - fy;
  }
  function zoomBy(k) { zoomAt(st.zoom * k); }
  // two fingers on a phone, pinch on a trackpad (ctrl + wheel)
  (function () {
    var cv = $('t-canvas'), p0 = null;
    var two = function (e) { var a = e.touches[0], b = e.touches[1]; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
    cv.addEventListener('touchstart', function (e) { if (e.touches.length === 2) { p0 = two(e); p0.z = st.zoom; } }, { passive: true });
    cv.addEventListener('touchmove', function (e) {
      if (!p0 || e.touches.length !== 2) return;
      e.preventDefault();
      var p = two(e);
      cv.scrollLeft -= p.x - (p0.lx == null ? p0.x : p0.lx); cv.scrollTop -= p.y - (p0.ly == null ? p0.y : p0.ly);  // two-finger drag moves too
      p0.lx = p.x; p0.ly = p.y;
      zoomAt(p0.z * p.d / p0.d, p.x, p.y);
    }, { passive: false });
    cv.addEventListener('touchend', function (e) { if (e.touches.length < 2) p0 = null; });
    cv.addEventListener('wheel', function (e) { if (!e.ctrlKey) return; e.preventDefault(); zoomAt(st.zoom * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); }, { passive: false });
    // Safari on a Mac trackpad
    var g0 = 1;
    cv.addEventListener('gesturestart', function (e) { e.preventDefault(); g0 = st.zoom; });
    cv.addEventListener('gesturechange', function (e) { e.preventDefault(); if (!('ontouchstart' in window)) zoomAt(g0 * e.scale, e.clientX, e.clientY); });  // phones use the touches above
  })();


  /* ---------- sheets ---------- */
  function openSheet(build) { var b = $('sheet-body'); b.textContent = ''; build(b); $('sheet').hidden = false; $('dim').hidden = false; $('sheet').scrollTop = 0; }
  function closeSheet() { $('sheet').hidden = true; $('dim').hidden = true; }
  function where(id) {
    var out = null;
    OPS.walk(st.tree.roots, function (n, up) { if (n.i === id) out = { n: n, up: up }; });
    if (!out) return null;
    var chain = [], cur = out.up, guard = 0;
    while (cur && guard++ < 8) { chain.push(cur.name.split(' ')[0]); var u = null; OPS.walk(st.tree.roots, function (n, p) { if (n === cur) u = p; }); cur = u; }
    out.line = chain.length ? (out.n.g === 'f' ? 'بنت ' : 'بن ') + chain.join(' بن ') : '';
    out.mother = null;
    if (out.up) (out.up.groups || []).forEach(function (g) { if (g.label && (g.kids || []).indexOf(out.n) >= 0) out.mother = g.label.replace(/^✍\s*/, ''); });
    return out;
  }
  function signedIn() { return !!(A && A.user && A.user()); }

  function openPerson(id) {
    var w = where(id);
    if (!w) return;
    var n = w.n;
    openSheet(function (b) {
      b.appendChild(el('h2', '', n.name));
      if (w.line) b.appendChild(el('p', 'sub', w.line));
      var pills = el('div', 'pills');
      if (w.mother) pills.appendChild(el('span', '', w.mother));
      var life = D.lifeLine(n); if (life) pills.appendChild(el('span', 'g', life));
      if (pills.childNodes.length) b.appendChild(pills);
      (n.notes || []).forEach(function (t) { b.appendChild(el('p', 'sub', t)); });
      linkRows(b, n);
      var s = el('div', 'stack');
      var add = function (txt, cls, fn) { var x = el('button', 'big ' + cls, txt); x.type = 'button'; x.onclick = fn; s.appendChild(x); };
      if (canEdit() && /[؟?]/.test(n.name || '')) add('✓ الاسم صحيح، شيل الأصفر', 'navy', function () {
        send({ t: 'ok', i: n.i, of_name: n.name }, '').catch(function () { toast('ما ضبط، جرّب مرة ثانية'); });
      });
      add('✏️ عدّل الاسم، الميلاد، الوفاة', 'line', function () { need(function () { editForm(n); }); });
      add('＋ ضيف ولد أو بنت', 'line', function () { need(function () { kidForm(n); }); });
      var moms = (n.groups || []).filter(function (g) { return g.label; }).map(function (g) { return g.label; })
        .concat((n.notes || []).filter(function (t) { return /^زوجته\s/.test(t); }).map(function (t) { return 'N:' + t; }));
      if (moms.length) add(n.g === 'f' ? '✏️ عدّل أو شيل اسم الأب' : '✏️ عدّل أو شيل اسم الأم أو الزوجة', 'line', function () { need(function () { momForm(n, moms[0]); }); });
      if (w.up && w.up.g !== 'f') add(w.mother ? '👩 غيّر أمه / أمها' : '👩 حدد أمه / أمها', 'line', function () { need(function () { kidMomForm(n, w.up, w.mother); }); });
      if (n.g !== 'f') add('＋ ضيف زوجة', 'line', function () { need(function () { wifeForm(n); }); });
      if (n.g === 'f') { var hl = (n.notes || []).filter(function (t) { return /^(✍\s*)?زوجها\s/.test(t); })[0]; add(hl ? '✏️ عدّل أو شيل اسم زوجها' : '＋ ضيف زوجها', 'line', function () { need(function () { husbandForm(n, hl); }); }); }
      if (st.tree.roots.indexOf(n) >= 0) add(n.g === 'f' ? '＋ ضيف أبوها' : '＋ ضيف أبوه', 'line', function () { need(function () { dadForm(n); }); });
      add('🗑 شيل هالاسم (مضاف غلط)', 'soft', function () { need(function () { removeForm(n); }); });
      add('💬 ملاحظة ثانية', 'soft', function () { need(function () { noteForm(n); }); });
      if (claimed(st.tree)[n.i]) {
        b.appendChild(el('p', 'vfis', '✓ مؤكد: صاحب الاسم أكد إن هذا هو'));
        if (canEdit()) add('👤 منو صاحب الاسم؟', 'line', function () { claimWho(n); });
      }
      var isMe = st.me && st.me.tree === st.tree.id && st.me.i === n.i;
      if (isMe) b.appendChild(el('p', 'meis', st.me.status === 'yes' ? '📍 هذا أنت' : '⏳ قلت «هذا أنا»، ينتظر موافقة المشرف'));
      else { var kr = kinTo(st.tree.id, n.i); if (kr) { var kb = el('div', 'kinis'); kb.appendChild(el('b', '', '📍 يصير لك: ' + kr.word)); if (kr.path) kb.appendChild(el('small', '', kr.path)); b.appendChild(kb); } }
      if (isMe && st.me.status === 'yes' && !canEdit()) add('🛡 أبي أصير مشرف', 'line', function () { need(function () { modForm(n); }); });
      else if (!st.me) add('🙋 هذا أنا', 'line', function () { need(function () { if (st.me) { closeSheet(); toast('اخترت اسمك قبل'); } else meForm(n); }); });
      if (n.hx) b.appendChild(el('p', 'meis', isMe ? '🔒 اسمك مخفي، محد يشوفه غيرك والمشرفين' : '🔒 مخفي بطلب صاحبه، يشوفه المشرفين بس'));
      if (isMe && st.me.status === 'yes') add(n.hx ? '🔓 رجّع اسمي' : '🔒 اخفِ اسمي', 'line', function () { need(function () { hxForm(n, !n.hx); }); });
      else if (canEdit() && n.hx) add('🔓 رجّع الاسم', 'line', function () { need(function () { hxForm(n, false); }); });
      if (canEdit()) add('🔗 اربطه بشخص بشجرة ثانية', 'line', function () { pickStart(n); });
      else add('🔗 اقترح ربطه بشخص بشجرة ثانية', 'line', function () { need(function () { pickStart(n); }); });
      add('📤 شارك هالشخص', 'sand', function () { share(link(st.tree.id, n.i), n.name); });
      b.appendChild(s);
      if (!signedIn()) b.appendChild(el('p', 'small', 'للتعديل والإضافة لازم تسجل دخول (قوقل أو إيميل)، علشان نعرف منو اقترح.'));
      else if (!canEdit()) b.appendChild(el('p', 'small', 'أي تعديل يوصل للمشرفين، ويطلع بالشجرة بعد ما يوافقون عليه.'));
    });
  }

  function need(fn) { if (signedIn()) fn(); else signIn(fn); }

  function signIn(after) {
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'سجل دخول'));
      b.appendChild(el('p', 'sub', st.book ? 'علشان نعرف منو اقترح التعديل.' : 'علشان تشوف شجرة العائلة.'));
      var g = el('div', 'gbtn'); b.appendChild(g);
      var err = el('p', 'err');
      var done = function (e) { if (e) { err.textContent = 'ما ضبط الدخول، جرّب مرة ثانية.'; return; } afterIn(after); };
      if (A && A.on()) A.googleButton(g, done).catch(function () { g.textContent = ''; });
      if (A && A.emailOn && A.emailOn()) {
        b.appendChild(el('p', 'or', 'أو بالإيميل'));
        var f = el('div', 'f'), mail = el('input'), send = el('button', 'big navy', 'أرسل لي كود'), code = el('input'), ok = el('button', 'big navy', 'دخول');
        mail.type = 'email'; mail.placeholder = 'name@example.com'; mail.dir = 'ltr'; mail.autocomplete = 'email';
        code.type = 'text'; code.inputMode = 'numeric'; code.placeholder = 'الكود اللي وصلك'; code.hidden = true; ok.hidden = true;
        send.type = ok.type = 'button'; send.style.marginTop = ok.style.marginTop = '8px';
        send.onclick = function () {
          var v = mail.value.trim(); if (!/.+@.+\..+/.test(v)) { err.textContent = 'اكتب إيميلك صح'; return; }
          send.disabled = true; err.textContent = '';
          A.sendEmailCode(v).then(function () { code.hidden = ok.hidden = false; send.hidden = true; code.focus(); })
            .catch(function () { send.disabled = false; err.textContent = 'ما قدرنا نرسل الكود، جرّب بعد شوي.'; });
        };
        ok.onclick = function () {
          ok.disabled = true; err.textContent = '';
          A.verifyEmailCode(mail.value.trim(), code.value.trim()).then(function () { afterIn(after); })
            .catch(function () { ok.disabled = false; err.textContent = 'الكود مو صحيح'; });
        };
        f.appendChild(mail); f.appendChild(send); f.appendChild(code); f.appendChild(ok); b.appendChild(f);
      }
      b.appendChild(err);
    });
  }
  function afterIn(after) {
    if (!st.book || st.book.partial) { st.book = null; closeSheet(); load(); return; }
    // the account may be an admin: ask again with it
    var keep = st.tree && st.tree.id;
    rpc('book_open', { p_code: st.code }).then(function (bk) {
      if (bk) { st.book.admin = bk.admin; st.book.owner = bk.owner; st.book.scope = bk.scope; st.book.claims = bk.claims; $('bar-review').hidden = !bk.admin; if (bk.admin) countWaiting(); if (!$('v-home').hidden) showHome(); }
      meChip(); loadMe();
      if (keep) after(); else closeSheet();
    });
  }

  function field(f, label, el_) { var l = el('label', '', label); f.appendChild(l); f.appendChild(el_); return el_; }
  function input(v, ph) { var i = el('input'); i.type = 'text'; i.value = v || ''; if (ph) i.placeholder = ph; return i; }
  function lifeFields(f, p) {
    var two = el('div', 'two'), a = el('div'), c = el('div');
    var b = field(a, 'سنة الميلاد', input(p.b, 'مثال: 1950')), d = field(c, 'سنة الوفاة', input(p.d, ''));
    b.inputMode = d.inputMode = 'numeric';
    two.appendChild(a); two.appendChild(c); f.appendChild(two);
    var tog = el('label', 'tog'), x = el('input');
    x.type = 'checkbox'; x.checked = !!(p.x || p.d);
    tog.appendChild(document.createTextNode(p.g === 'f' ? 'متوفية' : 'متوفي')); tog.appendChild(x); f.appendChild(tog);
    return function () { return { b: b.value.trim(), d: d.value.trim(), x: x.checked || !!d.value.trim() }; };
  }
  function formSheet(title, build, submit, ownTel) {
    openSheet(function (b) {
      b.appendChild(el('h2', '', title));
      var f = el('div', 'f'), get = build(f);
      // the first suggestion asks for the member's mobile once; the admins keep it to call if needed
      var tel = null;
      if (!canEdit() && !st.phone && !ownTel) {
        tel = field(f, 'رقم موبايلك', input('', '')); tel.type = 'tel'; tel.inputMode = 'tel'; tel.dir = 'ltr'; tel.autocomplete = 'tel';
        f.appendChild(el('p', 'small', 'نطلبه مرة وحدة بس، ويظل عند المشرفين علشان لو احتاجوا يتصلون عليك.'));
      }
      var note = field(f, canEdit() ? 'السبب (اختياري)' : 'ملاحظة للمشرفين (اختياري)', el('textarea'));
      var go = el('button', 'big navy', canEdit() ? 'احفظ' : 'أرسل الاقتراح'), err = el('p', 'err');
      go.type = 'button'; go.style.marginTop = '14px';
      go.onclick = function () {
        var op;
        try {
          op = get();
          if (tel && tel.value.replace(/\D/g, '').length < 7) throw new Error(tel.value.trim() ? 'رقم الموبايل مو كامل' : 'اكتب رقم موبايلك');
        } catch (e) { err.textContent = e.message; return; }
        go.disabled = true; err.textContent = '';
        (tel ? rpc('book_set_phone', { p_phone: tel.value.trim() }).then(function (r) {
          if (!r || !r.ok) { var e = new Error('phone'); e.say = 'رقم الموبايل مو صحيح'; throw e; }
          st.phone = tel.value.trim();
        }) : Promise.resolve()).then(function () { return submit(op, note.value.trim()); }).catch(function (e) { go.disabled = false; err.textContent = e && e.say || 'ما ضبط، جرّب مرة ثانية.'; });
      };
      var back = el('button', 'big soft', 'رجوع'); back.type = 'button'; back.style.marginTop = '8px'; back.onclick = closeSheet;
      b.appendChild(f); b.appendChild(go); b.appendChild(back); b.appendChild(err);
    });
  }
  function need1(v, what) { if (!String(v || '').trim()) throw new Error('اكتب ' + what); return v; }
  function snapshot(n) { var o = { name: n.name, g: n.g }; if (n.notes && n.notes.length) o.notes = n.notes.slice(); ['b', 'd', 'x'].forEach(function (k) { if (n[k]) o[k] = n[k]; }); return o; }

  function editForm(n) {
    formSheet('تعديل «' + n.name + '»', function (f) {
      var name = field(f, 'الاسم', input(n.name));
      var notes = field(f, 'المعلومات تحت الاسم (كل سطر لحاله)', el('textarea')); notes.value = (n.notes || []).join('\n');
      var life = lifeFields(f, n);
      return function () {
        need1(name.value, 'الاسم');
        var set = Object.assign({ name: name.value.trim(), g: n.g, notes: notes.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean) }, life());
        var was = snapshot(n);
        var same = function (o) { return JSON.stringify([o.name, o.notes || [], o.b || '', o.d || '', !!(o.x || o.d)]); };
        if (same(was) === same(set)) throw new Error('ما تغيّر شي');
        return { t: 'edit', i: n.i, was: was, set: set };
      };
    }, send);
  }
  // her husband is a line «زوجها …» under her name: change it, take it away, or add one
  function husbandForm(n, line) {
    var bare = line ? line.replace(/^✍\s*/, '').replace(/^زوجها\s+/, '') : '';
    formSheet(line ? 'زوج «' + n.name + '»' : 'ضيف زوج «' + n.name + '»', function (f) {
      var nm = field(f, 'اسم زوجها', input(bare, ''));
      if (line) f.appendChild(el('p', 'sub', 'إذا تبي تشيله، امسح الاسم وأرسل.'));
      return function () {
        var v = nm.value.trim();
        if (!line && !v) throw new Error('اكتب اسم زوجها');
        if (line && v === bare) throw new Error('ما تغيّر شي');
        var notes = (n.notes || []).slice(), j = line ? notes.indexOf(line) : -1;
        if (j >= 0) { if (v) notes[j] = (/^✍/.test(line) ? '✍ ' : '') + 'زوجها ' + v; else notes.splice(j, 1); } else notes.push('زوجها ' + v);
        var was = snapshot(n), set = Object.assign({}, was, { notes: notes });
        return { t: 'edit', i: n.i, was: was, set: set };
      };
    }, send);
  }
  function kidForm(n) {
    formSheet('ضيف تحت «' + n.name + '»', function (f) {
      var g = 'm', seg = el('div', 'seg'), boy = el('button', '', 'ولد'), girl = el('button', '', 'بنت');
      boy.type = girl.type = 'button';
      var setG = function (v) { g = v; boy.setAttribute('aria-pressed', String(v === 'm')); girl.setAttribute('aria-pressed', String(v === 'f')); };
      boy.onclick = function () { setG('m'); }; girl.onclick = function () { setG('f'); }; setG('m');
      seg.appendChild(boy); seg.appendChild(girl); f.appendChild(seg);
      var name = field(f, 'الاسم', input('', ''));
      var labels = (n.groups || []).filter(function (x) { return x.label && !/^(✍\s*)?زوجته/.test(x.label); }).map(function (x) { return x.label; });
      var lone = OPS.wives({ notes: n.notes, groups: (n.groups || []).filter(function (x) { return x.label && /^(✍\s*)?زوجته/.test(x.label) && !(x.kids || []).length; }) });
      var sel = null, other = null;
      if (n.g !== 'f') {
        sel = field(f, 'أمه / أمها', el('select'));
        var opt = function (v, t) { var o = el('option', '', t); o.value = v; sel.appendChild(o); };
        opt('', 'غير محدد'); labels.forEach(function (l) { opt('L:' + l, l.replace(/^✍\s*/, '')); }); lone.forEach(function (w) { opt('W:' + w, w); }); opt('N', 'أم ثانية…');
        other = input('', 'اسم الأم'); other.hidden = true; other.style.marginTop = '6px'; f.appendChild(other);
        sel.onchange = function () { other.hidden = sel.value !== 'N'; if (!other.hidden) other.focus(); };
      }
      var life = lifeFields(f, { g: 'm' });
      return function () {
        need1(name.value, 'الاسم');
        var op = { t: 'kid', of: n.i, of_name: n.name, p: Object.assign({ name: name.value.trim(), g: g }, life()) };
        if (sel && sel.value.indexOf('L:') === 0) op.mother = sel.value.slice(2);
        if (sel && sel.value === 'N') op.new_mother = need1(other.value, 'اسم الأم').trim();
        if (sel && sel.value.indexOf('W:') === 0) op.new_mother = sel.value.slice(2);
        return op;
      };
    }, send);
  }
  // «أبي أصير مشرف» (Ali): only after the person has set where they are («هذا أنا», confirmed); the choices are
  // then named after their own place: my tree / my whole family / the whole book
  function modAsk() {
    var me = st.me && st.me.status === 'yes' ? st.book.trees.filter(function (t) { return t.id === st.me.tree; })[0] : null;
    var n = me && OPS.find(me.roots, st.me.i);
    if (n) { st.tree = me; modForm(n); return; }
    var wait = st.me && st.me.status !== 'yes';
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'أبي أصير مشرف'));
      b.appendChild(el('p', 'sub', wait ? 'اخترت مكانك بالشجرة، وينتظر موافقة المشرف. أول ما يوافق تقدر تطلب تصير مشرف.'
        : 'أول شي حدد وينك بالشجرة: دوّر على اسمك، اضغط عليه، واختار «🙋 هذا أنا». بعد ما يتأكد المشرف تقدر تطلب تصير مشرف.'));
      if (!wait) {
        var s = el('button', 'big navy', '🔎 دوّر على اسمي'); s.type = 'button'; s.style.marginTop = '14px';
        s.onclick = function () { closeSheet(); go('#' + base()); setTimeout(function () { var q = $('h-q'); if (q) { q.scrollIntoView({ block: 'center' }); q.focus(); } }, 250); };
        b.appendChild(s);
      }
      var x = el('button', 'big soft', 'رجوع'); x.type = 'button'; x.style.marginTop = '8px'; x.onclick = closeSheet; b.appendChild(x);
    });
  }
  function modForm(n) {
    formSheet('أبي أصير مشرف', function (f) {
      f.appendChild(el('p', 'sub', 'المشرف يوافق على الإضافات والتعديلات ويعدل بنفسه. اختار على وين، وحط رقمك علشان نتواصل معاك.'));
      var sc = 'tree', seg = el('div', 'pick');
      var root = st.tree.roots[0] && st.tree.roots[0].name, all = ((st.book.meta && st.book.meta.title) || 'العائلة').replace(/^شجرة\s+/, '');
      var opts = [['tree', 'شجرتي بس', root ? 'شجرة ' + root : ''], ['fam', 'عائلتي كاملة', famLabel(st.tree.fam)], ['all', 'كل العائلة', all]];
      opts.forEach(function (o) {
        var b = el('button'); b.type = 'button'; b.appendChild(el('b', '', o[1])); if (o[2]) b.appendChild(el('small', '', o[2]));
        b.onclick = function () { sc = o[0]; seg.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); };
        b.setAttribute('aria-pressed', String(o[0] === sc)); seg.appendChild(b);
      });
      field(f, 'مشرف على', seg);
      var ph = field(f, 'رقم تلفونك', input(st.phone || '', '')); ph.type = 'tel'; ph.inputMode = 'tel'; ph.dir = 'ltr';
      return function () {
        var p = need1(ph.value, 'رقم تلفونك').trim();
        if (p.replace(/\D/g, '').length < 7) throw new Error('رقم التلفون مو كامل');
        return { t: 'mod', i: n.i, of_name: n.name, scope: sc, fam: st.tree.fam, phone: p };
      };
    }, function (op, note) {
      return rpc('book_suggest', { p_code: st.code, p_tree: st.tree.id, p_op: op, p_note: note || '' }).then(function (r) {
        if (r && r.error) { var e = new Error(r.error); e.say = 'ما ضبط، جرّب مرة ثانية.'; throw e; }
        closeSheet(); toast('وصل طلبك للمشرف ✓');
      });
    }, true);
  }
  function kidMomForm(n, dad, was) {
    formSheet('أم «' + n.name + '»', function (f) {
      var sel = field(f, 'أمه / أمها', el('select'));
      var opt = function (v, t) { var o = el('option', '', t); o.value = v; sel.appendChild(o); return o; };
      opt('', 'غير محدد');
      (dad.groups || []).filter(function (g) { return g.label && !/^(✍\s*)?زوجته/.test(g.label); }).forEach(function (g) {
        var o = opt('L:' + g.label, g.label.replace(/^✍\s*/, '')); if ((g.kids || []).indexOf(n) >= 0) o.selected = true;
      });
      OPS.wives({ notes: dad.notes, groups: (dad.groups || []).filter(function (g) { return g.label && /^(✍\s*)?زوجته/.test(g.label); }) })
        .forEach(function (wn) { opt('W:' + wn, wn); });
      opt('N', 'أم ثانية…');
      var other = input('', 'اسم الأم'); other.hidden = true; other.style.marginTop = '6px'; f.appendChild(other);
      sel.onchange = function () { other.hidden = sel.value !== 'N'; if (!other.hidden) other.focus(); };
      return function () {
        var op = { t: 'kidmom', i: n.i, of: dad.i, of_name: dad.name, kid_name: n.name, was: was || '' };
        if (sel.value.indexOf('L:') === 0) op.mother = sel.value.slice(2);
        else if (sel.value.indexOf('W:') === 0) op.new_mother = sel.value.slice(2);
        else if (sel.value === 'N') op.new_mother = need1(other.value, 'اسم الأم').trim();
        return op;
      };
    }, send);
  }
  function momForm(n, pick) {
    var labels = (n.groups || []).filter(function (g) { return g.label; }).map(function (g) { return g.label; })
      .concat((n.notes || []).filter(function (t) { return /^زوجته\s/.test(t); }).map(function (t) { return 'N:' + t; }));
    formSheet((n.g === 'f' ? 'اسم الأب' : 'الأم والزوجة') + ' تحت «' + n.name + '»', function (f) {
      var sel = null;
      if (labels.length > 1) {
        sel = field(f, 'أي وحدة؟', el('select'));
        labels.forEach(function (l) { var o = el('option', '', l.replace(/^N:/, '').replace(/^✍\s*/, '')); o.value = l; if (l === pick) o.selected = true; sel.appendChild(o); });
      }
      var cur = function () { return sel ? sel.value : pick || labels[0]; };
      var bareOf = function (l) { return String(l || '').replace(/^N:/, '').replace(/^✍\s*/, '').replace(/^(امهم|أمهم|امه|امها|زوجته|ابوهم|أبوهم|والدهم)\s+/, ''); };
      var name = field(f, 'الاسم الصحيح', input(bareOf(cur()), ''));
      if (sel) sel.onchange = function () { name.value = bareOf(sel.value); };
      var tog = el('label', 'tog'), x = el('input'); x.type = 'checkbox';
      tog.appendChild(document.createTextNode('شيله (العيال يبقون)')); tog.appendChild(x); f.appendChild(tog);
      x.onchange = function () { name.disabled = x.checked; };
      return function () {
        var l = cur(), nm = x.checked ? '' : need1(name.value, 'الاسم').trim();
        if (!x.checked && nm === bareOf(l)) throw new Error('ما غيّرت شي');
        return { t: 'mom', of: n.i, of_name: n.name, label: l, name: nm };
      };
    }, send);
  }
  function wifeForm(n) {
    formSheet('ضيف زوجة لـ«' + n.name + '»', function (f) {
      var name = field(f, 'اسمها كامل', input('', ''));
      return function () {
        var w = need1(name.value, 'اسمها').trim();
        if (OPS.wives(n).some(function (x) { return OPS.same(x, w); })) throw new Error('هي موجودة أصلاً تحت اسمه (أم عياله أو زوجته)');
        return { t: 'wife', of: n.i, of_name: n.name, name: w };
      };
    }, send);
  }
  function dadForm(n) {
    formSheet('ضيف أبو «' + n.name + '»', function (f) {
      var name = field(f, 'اسم الأب', input('', ''));
      var life = lifeFields(f, { g: 'm' });
      return function () { return { t: 'dad', i: n.i, of_name: n.name, p: Object.assign({ name: need1(name.value, 'اسمه').trim(), g: 'm' }, life()) }; };
    }, send);
  }
  /* ---------- «تعديلاتي»: what I sent and where it stands ---------- */
  function mine() {
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'تعديلاتي'));
      // the member's mobile: shown on top, changed any time
      var pf = el('div', 'f mph'), ph = field(pf, 'رقم موبايلي', input(st.phone || '', '')), pok = el('button', 'chip navy', 'احفظ');
      ph.type = 'tel'; ph.inputMode = 'tel'; ph.dir = 'ltr'; ph.autocomplete = 'tel'; pok.type = 'button';
      var prow = el('div', 'mph-row'); ph.parentNode.insertBefore(prow, ph); prow.appendChild(ph); prow.appendChild(pok);
      pok.onclick = function () {
        var v = ph.value.trim();
        if (v.replace(/\D/g, '').length < 7) { toast(v ? 'رقم الموبايل مو كامل' : 'اكتب رقم موبايلك'); return; }
        pok.disabled = true;
        rpc('book_set_phone', { p_phone: v }).then(function (r) {
          pok.disabled = false;
          if (r && r.ok) { st.phone = v; toast('انحفظ رقمك ✓'); } else toast('رقم الموبايل مو صحيح');
        }).catch(function () { pok.disabled = false; toast('ما ضبط، جرّب مرة ثانية.'); });
      };
      b.appendChild(pf);
      if (!st.phone) rpc('book_my_phone').then(function (r) { if (r && !ph.value) { st.phone = r; ph.value = r; } }).catch(function () {});
      var box = el('div', 'mine'); box.textContent = 'لحظة…'; b.appendChild(box);
      var x = el('button', 'big soft', 'سكّر'); x.type = 'button'; x.style.marginTop = '12px'; x.onclick = closeSheet; b.appendChild(x);
      rpc('book_mine', { p_code: st.code }).then(function (rows) {
        box.textContent = '';
        rows = rows || [];
        if (!rows.length) { box.appendChild(el('p', 'sub', 'ما سويت أي تعديل للحين. اضغط على أي اسم بالشجرة علشان تعدله أو تضيف.')); return; }
        var n = { wait: 0, yes: 0, no: 0, saved: 0 };
        rows.forEach(function (r) { n[r.status] = (n[r.status] || 0) + 1; });
        var sum = el('div', 'msum');
        [['wait', 'قيد المراجعة'], ['yes', 'انقبلت'], ['no', 'انرفضت'], ['saved', 'انحفظت']].forEach(function (k) { if (n[k[0]]) sum.appendChild(el('span', 'st ' + k[0], n[k[0]] + ' ' + k[1])); });
        box.appendChild(sum);
        rows.forEach(function (r) {
          var t = st.book.trees.filter(function (x) { return x.id === r.tree; })[0];
          var row = el('button', 'mrow'); row.type = 'button';
          var title = r.kind === 'h' ? r.what : OPS.describe(r.op || {}).title;
          var top = el('div', 'mt'); top.appendChild(el('b', '', title));
          var lab = { wait: '⏳ قيد المراجعة', yes: '✓ انقبل', no: '✕ انرفض', saved: '✓ انحفظ' }[r.status] || r.status;
          top.appendChild(el('span', 'st ' + r.status, lab)); row.appendChild(top);
          row.appendChild(el('small', '', famLabel(r.fam) + (t ? ' · ' + treeTitle(t) : '') + ' · ' + new Date(r.at).toLocaleDateString('en-GB')));
          if (r.note) row.appendChild(el('small', 'nt', 'ملاحظتك: ' + r.note));
          row.onclick = function () { var id = r.op && (r.op.i || r.op.of); go('#' + base() + '/t/' + r.tree + (id && r.status !== 'no' ? '/' + id : '')); };
          box.appendChild(row);
        });
      }).catch(function () { box.textContent = 'ما قدرنا نجيب تعديلاتك، جرّب مرة ثانية.'; });
    });
  }

  /* ---------- admins at three levels; confirmed names ---------- */
  // may this account change tree t (default: the open one)? all / its family / that tree
  function canEdit(t) {
    t = t || st.tree; var sc = st.book && st.book.scope;
    if (!sc || !t) return false;
    return !!sc.all || (sc.fam || []).indexOf(t.fam) >= 0 || (sc.trees || []).indexOf(t.id) >= 0;
  }
  function claimed(t) { var m = {}; ((st.book && st.book.claims) || []).forEach(function (c) { if (t && c.tree === t.id) m[c.i] = true; }); return m; }
  var LEVEL = function (r) { return r.site_admin ? 'مشرف الموقع' : r.scope === 'all' ? 'مشرف على كل العائلة' : r.scope === 'fam' ? 'مشرف على ' + famLabel(r.fam || '') : r.scope === 'tree' ? 'مشرف على شجرة وحدة' : ''; };
  function claimWho(n) {
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'صاحب «' + n.name + '»'));
      var box = el('div', 'who'); box.textContent = 'لحظة…'; b.appendChild(box);
      var x = el('button', 'big soft', 'سكّر'); x.type = 'button'; x.style.marginTop = '12px'; x.onclick = closeSheet; b.appendChild(x);
      rpc('book_claim_who', { p_tree: st.tree.id, p_i: n.i }).then(function (rows) {
        box.textContent = '';
        (rows || []).forEach(function (r) {
          var c = el('div', 'wc');
          c.appendChild(el('b', '', r.name || '—'));
          c.appendChild(el('small', 'em', r.email || ''));
          c.appendChild(el('small', '', (r.status === 'yes' ? '✓ مؤكد' : '⏳ ينتظر') + ' · ' + new Date(r.at).toLocaleDateString('en-GB') + (LEVEL(r) ? ' · ' + LEVEL(r) : '')));
          if (st.book.owner && r.user && !r.site_admin) {
            c.appendChild(el('p', 'wl', 'خله مشرف على:'));
            var g = el('div', 'wg');
            var grant = function (txt, scope, on) {
              var btn = el('button', on ? 'on' : '', txt); btn.type = 'button';
              btn.onclick = function () {
                btn.disabled = true;
                (scope ? rpc('book_admin_grant', { p_user: r.user, p_scope: scope, p_tree: st.tree.id }) : rpc('book_admin_remove', { p_id: r.user }))
                  .then(function () { toast(scope ? 'صار مشرف ✓' : 'انشال الإشراف'); claimWho(n); })
                  .catch(function () { btn.disabled = false; toast('ما ضبط، جرّب مرة ثانية'); });
              };
              g.appendChild(btn);
            };
            grant('كل العائلة', 'all', r.scope === 'all');
            grant(famLabel(st.tree.fam), 'fam', r.scope === 'fam' && r.fam === st.tree.fam);
            grant('هالشجرة بس', 'tree', r.scope === 'tree' && r.tree === st.tree.id);
            if (r.scope) grant('شيل الإشراف', null, false);
            c.appendChild(g);
          }
          box.appendChild(c);
        });
        if (!(rows || []).length) box.appendChild(el('p', 'sub', 'ما لقينا صاحب الاسم.'));
      }).catch(function () { box.textContent = 'ما قدرنا نجيبه، جرّب مرة ثانية.'; });
    });
  }

  /* ---------- «هذا أنا» ---------- */
  function loadMe() {
    if (!signedIn()) { st.me = null; meUI(); return; }
    rpc('book_me', { p_code: st.code }).then(function (r) { st.me = r && r.tree ? r : null; meUI(); }).catch(function () {});
    rpc('book_my_phone').then(function (r) { st.phone = r || null; }).catch(function () {});
  }
  function revN(n) { var e = $('bar-review-n'); e.hidden = !n; e.textContent = n || ''; }
  function meUI() {
    $('h-me').hidden = $('t-me').hidden = true;  // it lives in the top bar now, next to the suggestions
    [$('bar-where')].forEach(function (b) {
      b.hidden = !st.me;
      if (!st.me) return;
      b.innerHTML = '<svg viewBox="0 0 24 24">' + (st.me.status === 'yes' ? '<path d="M12 21s-6-5.5-6-10.5a6 6 0 0 1 12 0C18 15.5 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/>' : '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>') + '</svg><span>ويني؟</span>';
      b.title = st.me.status === 'yes' ? '' : '«هذا أنا» ينتظر الموافقة';
      b.onclick = function () { go('#' + base() + '/t/' + st.me.tree + '/' + st.me.i); };
    });
    if (!$('v-tree').hidden && st.tree) draw();
  }
  function meForm(n) {
    formSheet('«' + n.name + '» هذا أنت؟', function (f) {
      f.appendChild(el('p', 'sub', 'يوصل للمشرفين يتأكدون، وبعدها يطلع لك مكانك بالشجرة على طول. تقدر تختار اسم واحد بس.'));
      return function () { return { t: 'me', i: n.i, of_name: n.name }; };
    }, function (op, note) {
      return rpc('book_suggest', { p_code: st.code, p_tree: st.tree.id, p_op: op, p_note: note || '' }).then(function (r) {
        if (r && r.error) { var e = new Error(r.error); e.say = r.error === 'wait' ? 'أرسلت وايد، جرّب بعد ساعة.' : 'ما ضبط، جرّب مرة ثانية.'; throw e; }
        return canEdit() && r && r.ok ? rpc('book_decide', { p_sid: r.ok, p_yes: true }) : null;
      }).then(function () {
        closeSheet(); toast(canEdit() ? 'تم ✓ هذا أنت' : 'وصل للمشرفين ✓'); loadMe(); if (st.book.admin) countWaiting();
      });
    });
  }

  function removeForm(n) {
    var under = -1; OPS.walk([n], function () { under++; });
    if (st.tree.roots.length === 1 && st.tree.roots[0] === n) { toast('هذا أول اسم بالشجرة، ما ينشال'); return; }
    formSheet('شيل «' + n.name + '» من الشجرة', function (f) {
      f.appendChild(el('p', 'sub', under ? 'تحته ' + under + ' اسم، راح ينشالون معه.' : 'إذا الاسم مضاف غلط أو مكرر، يوصل للمشرفين ويشيلونه.'));
      return function () { return { t: 'remove', i: n.i, of_name: n.name, was: snapshot(n), under: under }; };
    }, send);
  }
  // «اخفِ اسمي»: the person (confirmed «هذا أنا») hides their own name; a lock takes its place for everyone
  function hxForm(n, on) {
    formSheet(on ? 'تبي تخفي اسمك؟' : 'تبي ترجّع اسمك؟', function (f) {
      f.appendChild(el('p', 'sub', on ? 'مكانك يظل بالشجرة بس بدل اسمك يطلع قفل، بالموقع والـPDF والمشاركة. أنت والمشرفين بس تشوفون اسمك.' : 'اسمك يرجع يطلع للكل.'));
      return function () { return { t: 'hx', i: n.i, of_name: n.name, on: !!on }; };
    }, function (op, note) { return send(op, note); });
  }
  function noteForm(n) {
    formSheet('ملاحظة عن «' + n.name + '»', function (f) {
      f.appendChild(el('p', 'sub', 'اكتب أي شي ثاني تبي المشرفين يعرفونه (اسم غلط، شخص ناقص، أي تصحيح).'));
      return function () { return { t: 'note', i: n.i, of_name: n.name }; };
    }, function (op, note) {
      if (!note) { var e = new Error(); e.say = 'اكتب الملاحظة'; return Promise.reject(e); }
      return send(op, note);
    });
  }

  // The tree as it is in the database now: a change is always made on it, never on an old copy.
  function latest(t) { return rpc('book_tree', { p_tree: t.id }).then(function (r) { if (Array.isArray(r)) t.roots = r; return t; }); }

  /* ---------- suggestions on the tree itself (admins) ---------- */
  function rowsHere() { return (st.rows || []).filter(function (r) { return st.tree && r.tree === st.tree.id; }); }
  // What changed since the original file, and by whom (admins only): the tree's saved history, oldest
  // first, compared step by step. A person who isn't in the first state was added; one whose name or lines
  // differ from it was changed; the last step that touched them names who did it.
  function chgLoad(t) {
    st.chg = st.chg || {};
    if (st.chg[t.id] || !canEdit(t)) return;
    st.chg[t.id] = { m: {} };
    rpc('book_tree_log', { p_tree: t.id }).then(function (log) {
      if (!log || !log.length) return;
      var fp = function (n) { return JSON.stringify([n.name || '', n.g || '', n.notes || [], n.b || '', n.d || '', !!n.x]); };
      var map = function (roots) { var o = {}; OPS.walk(roots || [], function (n) { o[n.i] = fp(n); }); return o; };
      var states = log.map(function (h) { return map(h.before); }).concat([map(t.roots)]), first = states[0], m = {};
      for (var k = 0; k < log.length; k++) {
        var a = states[k], b = states[k + 1];
        Object.keys(b).forEach(function (id) { if (a[id] !== b[id]) m[id] = log[k].by || ''; });
      }
      var now = states[states.length - 1], out = {};
      Object.keys(now).forEach(function (id) {
        if (!(id in first)) out[id] = { t: 'add', by: m[id] || '' };
        else if (first[id] !== now[id]) out[id] = { t: 'ed', by: m[id] || '' };
      });
      st.chg[t.id] = { m: out };
      if (st.tree === t) draw();
    }).catch(function () {});
  }
  function marks() { var m = {}; rowsHere().forEach(function (r) { var o = r.op || {}; var id = o.i || o.of; if (id) m[id] = true; }); return m; }
  // The tree with every waiting suggestion drawn in its place (admins): new people with a blinking
  // dashed ring, changed people with a dotted ring and what they were, people to take out faded.
  // A tap on any of them opens that suggestion.
  function withSugg(roots, rows) {
    var cur = JSON.parse(JSON.stringify(roots)), was = {};
    OPS.walk(roots, function (n) { was[n.i] = n; });
    rows.forEach(function (r) {
      var op = r.op, before = {};
      OPS.walk(cur, function (n) { before[n.i] = true; });
      if (op.t === 'remove') {
        var x = OPS.find(cur, op.i); if (!x) return;
        OPS.walk([x], function (n) { n.sgDel = true; }); x.sgRow = r.id; st.sgMap[x.i] = r; return;
      }
      try { cur = OPS.apply(cur, op); } catch (e) { return; }
      OPS.walk(cur, function (n) {
        if (!before[n.i]) { n.sgNew = true; st.sgMap[n.i] = r; }
      });
      var id = op.t === 'edit' || op.t === 'ok' ? op.i : op.t === 'dad' || op.t === 'kid' ? null : op.t === 'kidmom' ? op.i : op.of;  // adding a child doesn't change the parent
      var y = id && OPS.find(cur, id);
      if (y && !y.sgNew) {
        y.sgEd = true; st.sgMap[y.i] = r;
        var o = was[y.i];
        if (op.t === 'edit' && o && o.name !== y.name) y.notes = ['كان: ' + o.name].concat(y.notes || []);
      }
    });
    return cur;
  }
  function openSugg(r) {
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'اقتراح'));
      var box = el('div', 'sugg tsugg'); b.appendChild(box);
      sugCard(r, box, true);
    });
  }
  function treeSugg() {
    var box = $('t-sugg'), rows = st.book && canEdit() ? rowsHere() : [];
    box.textContent = ''; box.hidden = !rows.length;
    if (!rows.length) return;
    box.appendChild(el('h3', '', rows.length === 1 ? 'اقتراح واحد على هالشجرة' : rows.length + ' اقتراحات على هالشجرة'));
    // the ones that change the drawing are on the tree itself; only the rest are cards here
    var onTree = function (r) { return r.op && ['note', 'me', 'mod'].indexOf(r.op.t) < 0; };
    var drawn = rows.filter(onTree);
    if (drawn.length) {
      var lg = el('div', 'sglegend');
      [['new', 'جديد'], ['ed', 'تعديل'], ['del', 'حذف']].forEach(function (k) {
        if (!drawn.some(function (r) { return k[0] === 'del' ? r.op.t === 'remove' : k[0] === 'new' ? r.op.t === 'kid' || r.op.t === 'dad' : r.op.t !== 'remove' && r.op.t !== 'kid' && r.op.t !== 'dad'; })) return;
        var x = el('span', 'k-' + k[0]); x.appendChild(el('i')); x.appendChild(document.createTextNode(k[1])); lg.appendChild(x);
      });
      box.appendChild(el('p', 'sghint', 'مكانها على الرسم تحت. اضغط على أي اسم عليه نقاط علشان توافق أو ترفض.'));
      box.appendChild(lg);
      var more = el('button', 'sgmore', 'اعرضها كقائمة'); more.type = 'button';
      var list = el('div'); list.hidden = true;
      more.onclick = function () { list.hidden = !list.hidden; more.textContent = list.hidden ? 'اعرضها كقائمة' : 'خبّ القائمة'; };
      drawn.forEach(function (r) { sugCard(r, list); });
      box.appendChild(more); box.appendChild(list);
    }
    rows.filter(function (r) { return !onTree(r); }).forEach(function (r) { sugCard(r, box); });
  }
  function sugCard(r, box, inSheet) {
      var d = OPS.describe(r.op || {}), c = el('div', 'sg');
      c.appendChild(el('b', '', d.title));
      c.appendChild(el('small', '', 'من ' + (r.from || r.email || '') + (r.phone ? ' · ' : '')));
      if (r.phone) { var tl = el('a', 'tel', r.phone); tl.href = 'tel:' + r.phone.replace(/[^\d+]/g, ''); tl.dir = 'ltr'; c.lastChild.appendChild(tl); }
      if (d.before.length || d.after.length) {
        var cmp = el('div', 'cmp');
        var a = el('div', 'was'); a.appendChild(el('i', '', 'قبل')); a.appendChild(document.createTextNode(d.before.join('، ')));
        var b = el('div', 'now'); b.appendChild(el('i', '', 'بعد')); b.appendChild(document.createTextNode(d.after.join('، ')));
        cmp.appendChild(a); cmp.appendChild(b); c.appendChild(cmp);
      }
      if (r.note) c.appendChild(el('p', 'nt', 'ملاحظته: ' + r.note));
      var act = el('div', 'act'), yes = el('button', 'y', r.op && r.op.t === 'note' ? '✓ تم' : r.op && r.op.t === 'me' ? '✓ صح، هذا هو' : r.op && r.op.t === 'mod' ? '✓ خله مشرف' : '✓ موافق'), no = el('button', 'n', '✕ رفض'), where_ = el('button', 'w', 'وينه؟'), err = el('p', 'err');
      yes.type = no.type = where_.type = 'button';
      var id = r.op && (r.op.i || r.op.of);
      where_.onclick = function () { st.focus = id; st.zoom = null; draw(); };
      where_.hidden = !id;
      yes.onclick = function () {
        yes.disabled = no.disabled = true; err.textContent = '';
        var t = st.tree, roots;
        var job = r.op.t === 'mod' ? rpc('book_admin_grant', { p_user: r.user, p_scope: r.op.scope, p_tree: r.tree }).then(function () { return rpc('book_decide', { p_sid: r.id, p_yes: true }); }) : r.op.t === 'note' || r.op.t === 'me' ? rpc('book_decide', { p_sid: r.id, p_yes: true }) : latest(t).then(function () {
          roots = OPS.apply(t.roots, r.op);
          return rpc('book_save', { p_tree: t.id, p_roots: roots, p_what: d.title + ' (اقتراح ' + (r.from || '') + ')', p_sid: r.id }).then(function () { t.roots = roots; });
        });
        job.then(function () { if (inSheet) closeSheet(); toast(r.op.t === 'mod' ? 'صار مشرف ✓' : r.op.t === 'note' || r.op.t === 'me' ? 'تم ✓' : 'انضاف للشجرة ✓'); countWaiting(); })
          .catch(function (e) { yes.disabled = no.disabled = false; err.textContent = e && e.message === 'missing' ? 'الشخص اللي يتكلم عنه ما عاد موجود بالشجرة. ارفضه أو عدّل بنفسك.' : 'ما ضبط، جرّب مرة ثانية.'; });
      };
      no.onclick = function () {
        yes.disabled = no.disabled = true;
        rpc('book_decide', { p_sid: r.id, p_yes: false }).then(function () { if (inSheet) closeSheet(); toast('انرفض'); countWaiting(); }).catch(function () { yes.disabled = no.disabled = false; err.textContent = 'ما ضبط، جرّب مرة ثانية.'; });
      };
      if (r.op && r.op.t === 'mod' && !st.book.owner) yes.hidden = true;
      if (inSheet) where_.hidden = true;
      act.appendChild(yes); act.appendChild(no); act.appendChild(where_);
      c.appendChild(act); c.appendChild(err); box.appendChild(c);
  }

  // A suggestion; for admins, the change itself.
  function send(op, note) {
    var t = st.tree;
    if (canEdit() && op.t !== 'note') {
      var roots, d = OPS.describe(op);
      return latest(t).then(function () {
        roots = OPS.apply(t.roots, op);
        return rpc('book_save', { p_tree: t.id, p_roots: roots, p_what: d.title + (note ? ' (' + note + ')' : ''), p_sid: null });
      }).then(function () {
        t.roots = roots;
        closeSheet(); toast('انحفظ بالشجرة ✓'); draw();
      });
    }
    return rpc('book_suggest', { p_code: st.code, p_tree: t.id, p_op: op, p_note: note || '' }).then(function (r) {
      if (r && r.error) { var e = new Error(r.error); e.say = r.error === 'wait' ? 'أرسلت وايد اقتراحات، جرّب بعد ساعة.' : r.error === 'in' ? 'سجل دخول أول.' : r.error === 'phone' ? 'اكتب رقم موبايلك أول.' : 'ما ضبط، جرّب مرة ثانية.'; throw e; }
      openSheet(function (b) {
        var ok = el('div', 'ok'); ok.appendChild(el('div', 'c', '✓')); ok.appendChild(el('h2', '', 'وصل اقتراحك'));
        ok.appendChild(el('p', 'sub', 'المشرفين بيراجعونه، وإذا وافقوا بيطلع بالشجرة.'));
        var x = el('button', 'big soft', 'تمام'); x.type = 'button'; x.style.marginTop = '14px'; x.onclick = closeSheet;
        b.appendChild(ok); b.appendChild(x);
      });
    });
  }

  /* ---------- one page of the original file ---------- */
  // The original PDF is fetched once, and the page is copied into a small PDF of its own (pdf-lib, loaded on first use).
  // the original file sits in a private bucket: only a signed-in account gets it, never by a plain link
  function origFile() {
    if (st.origBuf) return Promise.resolve(st.origBuf);
    return fetch(URL_ + '/storage/v1/object/authenticated/book/' + encodeURIComponent((st.book.meta || {}).original), { headers: { apikey: KEY, Authorization: 'Bearer ' + (token() || KEY) } })
      .then(function (r) { if (!r.ok) throw new Error('get'); return r.arrayBuffer(); }).then(function (a) { st.origBuf = a; return a; });
  }
  function origPage(pg) {
    var meta = st.book.meta || {}, bar = el('i');
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'الصفحة ' + pg + ' من الملف الأصلي'));
      b.appendChild(el('p', 'sub', 'قاعد يجهزها…'));
      var p = el('div', 'prog'); p.appendChild(bar); bar.style.width = '15%'; b.appendChild(p);
    });
    var lib = root.PDFLib ? Promise.resolve() : new Promise(function (ok, no) { var sc = document.createElement('script'); sc.src = '/vendor/pdf-lib-1.17.1.min.js'; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
    var buf = origFile();
    Promise.all([lib, buf]).then(function (r) {
      bar.style.width = '70%';
      var L = root.PDFLib;
      return L.PDFDocument.load(r[1]).then(function (src) {
        if (pg > src.getPageCount()) throw new Error('page');
        return L.PDFDocument.create().then(function (out) {
          return out.copyPages(src, [pg - 1]).then(function (ps) { out.addPage(ps[0]); out.setTitle((meta.title || '') + ' · ' + pg); return out.save(); });
        });
      });
    }).then(function (bytes) {
      var name = (meta.title ? meta.title + ' - ' : '') + 'الصفحة ' + pg + '.pdf';
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      openSheet(function (b) {
        b.appendChild(el('h2', '', 'الصفحة ' + pg + ' من الملف الأصلي'));
        var s = el('div', 'stack');
        var op = el('a', 'big navy', 'افتح الصفحة'); op.href = url; op.target = '_blank'; op.rel = 'noopener'; s.appendChild(op);
        var dl = el('a', 'big line', 'حمّلها'); dl.href = url; dl.download = name; s.appendChild(dl);
        var x = el('button', 'big soft', 'سكّر'); x.type = 'button'; x.onclick = closeSheet; s.appendChild(x);
        b.appendChild(s);
      });
    }).catch(function (e) {
      if (root.console) console.warn(e);
      openSheet(function (b) { b.appendChild(el('h2', '', 'ما ضبط')); b.appendChild(el('p', 'sub', 'ما قدرنا نجيب الصفحة. جرّب مرة ثانية.')); });
    });
  }

  /* ---------- share, PDF ---------- */
  function share(url, title) {
    if (navigator.share) { navigator.share({ title: title || '', url: url }).catch(function () {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('انسخ الرابط ✓'); }, function () { root.prompt('انسخ الرابط', url); });
  }
  // First the page's direction: «بالعرض», «بالطول», or each page the way it fits best.
  // From a tree's page it asks first: this tree only, or the whole family.
  function makePdf(fam, tree) {
    openSheet(function (b) {
      b.appendChild(el('h2', '', fam.all ? 'الملف المحدث' : 'PDF ' + famLabel(fam.name)));
      if (fam.all) b.appendChild(el('p', 'sub', 'كل الأشجار بآخر الإضافات والتعديلات (' + fam.trees.length + ' شجرة)، وياخذ شوي وقت.'));
      b.appendChild(el('p', 'sub', 'كل صفحة فيها QR يفتح الشجرة نفسها بالموقع. ويطلع بنفس اختياراتك في «اعرض».'));
      var f = el('div', 'f'), only = !!tree;
      if (tree && fam.trees.length > 1) {
        var seg = el('div', 'seg');
        [[true, 'هالشجرة بس'], [false, famLabel(fam.name) + ' كلها']].forEach(function (o) {
          var x = el('button', '', o[1]); x.type = 'button'; x.setAttribute('aria-pressed', String(o[0] === only));
          x.onclick = function () { only = o[0]; seg.querySelectorAll('button').forEach(function (y) { y.setAttribute('aria-pressed', String(y === x)); }); };
          seg.appendChild(x);
        });
        field(f, 'شنو تبي بالملف؟', seg);
      }
      if (f.childNodes.length) b.appendChild(f);
      var s = el('div', 'stack');
      [['', 'تلقائي (كل صفحة على راحتها)'], ['land', 'بالعرض'], ['port', 'بالطول']].forEach(function (o, i) {
        var x = el('button', 'big ' + (i ? 'line' : 'navy'), o[1]); x.type = 'button';
        x.onclick = function () { buildPdf(fam, o[0] || null, !!st.hideF || !st.show.f, only ? tree : null); };
        s.appendChild(x);
      });
      b.appendChild(s);
    });
  }
  function buildPdf(fam, orient, hideF, one) {
    var bar = el('i'), what = fam.all ? 'النسخة المحدثة من شرباكة' : one ? famLabel(fam.name) + ' - ' + treeTitle(one) : famLabel(fam.name);
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'PDF ' + (fam.all ? what : famLabel(fam.name))));
      b.appendChild(el('p', 'sub', 'قاعد يرسم الصفحات… كل صفحة فيها QR يفتح الشجرة نفسها.'));
      var p = el('div', 'prog'); p.appendChild(bar); b.appendChild(p);
    });
    // each page's QR opens that tree's share link (its own random code, no sign-in), like «شارك الشجرة»
    var list = one ? [one] : fam.trees, tks = {};
    rpc('book_share_many', { p_code: st.code, p_trees: list.map(function (t) { return t.id; }), p_nf: !!hideF }).then(function (r) { tks = r || {}; }).then(function () {
      return root.BOOKPDF.make(st.book, list, {
        url: function (t) { return tks[t.id] ? PAGE + showQ() + '#s/' + tks[t.id] : link(t.id, null, hideF, true); },
        orient: orient, hideF: hideF, all: !!fam.all, show: pdfShow(),
        progress: function (d, all) { bar.style.width = Math.round(d / all * 100) + '%'; }
      });
    }).then(function (blob) {
      var name = (st.book.meta && st.book.meta.title ? st.book.meta.title + ' - ' : '') + what + '.pdf';
      var url = URL.createObjectURL(blob);
      openSheet(function (b) {
        b.appendChild(el('h2', '', 'جاهز'));
        b.appendChild(el('p', 'sub', what + ' · PDF'));
        var s = el('div', 'stack');
        var dl = el('a', 'big navy', 'حمّل ملف PDF'); dl.href = url; dl.download = name; s.appendChild(dl);
        if (navigator.canShare && root.File) {
          var file = new File([blob], name, { type: 'application/pdf' });
          if (navigator.canShare({ files: [file] })) { var sh = el('button', 'big line', 'شارك الملف'); sh.type = 'button'; sh.onclick = function () { navigator.share({ files: [file], title: name }).catch(function () {}); }; s.appendChild(sh); }
        }
        var x = el('button', 'big soft', 'سكّر'); x.type = 'button'; x.onclick = closeSheet; s.appendChild(x);
        b.appendChild(s);
      });
    }).catch(function (e) {
      if (root.console) console.warn(e);
      openSheet(function (b) { b.appendChild(el('h2', '', 'ما ضبط')); b.appendChild(el('p', 'sub', 'ما قدرنا نسوي الملف. جرّب مرة ثانية.')); });
    });
  }


  /* ---------- links between trees: a wife in one tree is the same woman as a daughter in another ---------- */
  function treeById(id) { return (st.book.trees || []).filter(function (x) { return x.id === id; })[0] || null; }
  // a person in any tree: the node, its parent, and «name father grandfather…» to tell people apart
  // a spouse written as text under a person: mother pills («امهم …», older «زوجته …» pills) and «زوجته … / زوجها …» lines
  var SPOUSE = /^(✍\s*)?(امهم|امه|امها|زوجته|زوجها)\s+/;
  function spouseTexts(n) {
    return (n.groups || []).filter(function (g) { return g.label && SPOUSE.test(g.label); }).map(function (g) { return g.label; })
      .concat((n.notes || []).filter(function (x) { return SPOUSE.test(x); }));
  }
  function findIn(t, id) {
    if (!t) return null;
    id = String(id || ''); var cut = id.indexOf('~'), pid = cut > 0 ? id.slice(0, cut) : id, txt = cut > 0 ? id.slice(cut + 1) : null;
    var out = null, par = {};
    OPS.walk(t.roots, function (n, up) { par[n.i] = up; if (n.i === pid) out = { n: n, up: up, t: t }; });
    if (!out || !out.n.name) return null;
    var chain = [], cur = out.up, g = 0;
    while (cur && g++ < 5) { chain.push(String(cur.name || '').split(' ')[0]); cur = par[cur.i]; }
    out.full = out.n.name + (chain.length ? ' ' + chain.join(' ') : '');
    if (txt != null) {
      if (spouseTexts(out.n).indexOf(txt) < 0) return null;
      var m = txt.match(SPOUSE), by = out.n;
      out = { word: m[2], t: t, up: by, by: by, n: { i: id, g: m[2] === 'زوجها' ? 'm' : 'f', name: txt.replace(SPOUSE, '').trim() }, txt: true };
      out.full = out.n.name;
      out.sub = (out.n.g === 'm' ? 'زوج ' : 'زوجة ') + (findIn(t, by.i) || { full: by.name }).full;
    }
    out.hidden = st.hideF && (out.n.g === 'f' || (out.by && out.by.g === 'f'));
    return out;
  }
  function loadLinks() {
    st.links = [];
    if (!signedIn() || !st.book || st.book.partial) return Promise.resolve();
    return rpc('book_links').then(function (r) { st.links = r || []; }).catch(function () { st.links = []; });
  }
  // this person's links, each seen from this side: the other tree and person
  function linksOf(tree, i) {
    var out = [];
    (st.links || []).forEach(function (l) {
      if (l.a === tree && l.ai === i) out.push({ id: l.id, k: l.k, t: l.b, i: l.bi });
      else if (l.b === tree && l.bi === i) out.push({ id: l.id, k: l.k, t: l.a, i: l.ai });
    });
    return out.filter(function (x) { var o = findIn(treeById(x.t), x.i); return o && !o.hidden; });
  }
  function linkMarks(tree) { var m = {}; (st.links || []).forEach(function (l) { if (l.a === tree) m[l.ai] = true; if (l.b === tree) m[l.bi] = true; }); Object.keys(m).forEach(function (i) { if (!linksOf(tree, i).length) delete m[i]; }); return m; }
  function markText(n, lkm) { var out = spouseTexts(n).filter(function (x) { return lkm[n.i + '~' + x]; }); if (out.length) n.lkl = out; }
  function relWord(k, n, o) { return k === 'same' ? 'نفس الشخص' : o && o.n.g === 'f' ? 'زوجته' : o && o.n.g === 'm' ? 'زوجها' : n.g === 'f' ? 'زوجها' : 'زوجته'; }
  function where2(t) { return t.id === st.tree.id ? 'بنفس الشجرة' : 'في شجرة ' + treeTitle(t); }
  function linkCard(b, n, x, who) {
    var o = findIn(treeById(x.t), x.i); if (!o) return;
    var c = el('div', 'lkcard');
    c.appendChild(el('span', 'lkr', '🔗 ' + (who ? who + ': ' : '') + relWord(x.k, n, o)));
    c.appendChild(el('b', '', o.full));
    if (o.sub) c.appendChild(el('small', '', o.sub));
    c.appendChild(el('small', '', where2(o.t)));
    var go1 = el('button', 'big navy', 'افتح مكانه ←'); go1.type = 'button';
    go1.onclick = function () { jump(n, o); };
    c.appendChild(go1);
    if (canEdit() || canEdit(o.t)) {
      var del = el('button', 'lkdel', 'شيل الربط'); del.type = 'button';
      del.onclick = function () {
        del.disabled = true;
        rpc('book_link_del', { p_id: x.id }).then(loadLinks).then(function () { closeSheet(); draw(); toast('انشال الربط'); })
          .catch(function () { del.disabled = false; toast('ما ضبط، جرّب مرة ثانية'); });
      };
      c.appendChild(del);
    }
    b.appendChild(c);
  }
  function linkRows(b, n) {
    linksOf(st.tree.id, n.i).forEach(function (x) { linkCard(b, n, x); });
    // his wives and their mother written as text under him: their links too
    spouseTexts(n).forEach(function (txt) {
      var key = n.i + '~' + txt, xs = linksOf(st.tree.id, key); if (!xs.length) return;
      var me = findIn(st.tree, key); if (!me) return;
      xs.forEach(function (x) { linkCard(b, me.n, x, me.full); });
    });
  }
  function openLinks(id) {
    var w = findIn(st.tree, id); if (!w) return;
    var pid = w.txt ? w.by.i : w.n.i, ww = where(pid);
    openSheet(function (b) {
      b.appendChild(el('h2', '', w.txt ? w.full : w.n.name));
      if (w.txt) b.appendChild(el('p', 'sub', w.sub)); else if (ww && ww.line) b.appendChild(el('p', 'sub', ww.line));
      if (w.txt) linksOf(st.tree.id, id).forEach(function (x) { linkCard(b, w.n, x); }); else linkRows(b, w.n);
      var more = el('button', 'big soft', 'كل المعلومات والتعديل'); more.type = 'button'; more.style.marginTop = '8px';
      more.onclick = function () { openPerson(pid); }; b.appendChild(more);
    });
  }
  // open the other tree on that person, with a gold ring, and remember the way back
  function jump(n, o) {
    var from = String(n.i).split('~')[0], fw = findIn(st.tree, from);
    st.back = { tree: st.tree.id, i: from, name: String(fw ? fw.n.name : n.name || '').split(' ')[0] };
    var to = o.txt ? o.by.i : o.n.i;
    st.lkRing = to; closeSheet();
    go('#' + base() + '/t/' + o.t.id + '/' + to);
  }
  function retChip() {
    var c = $('t-ret'), b = st.back;
    var show = !!b && !(b.tree === st.tree.id && st.focus === b.i);
    c.hidden = !show; if (!show) return;
    c.textContent = '↩ رجوع لـ' + b.name;
    c.onclick = function () { st.back = null; st.lkRing = b.i; go('#' + base() + '/t/' + b.tree + '/' + b.i); };
  }

  /* admins link two people by hand: «اربطه» on one, then find the other in any tree and tap */
  // a person with a wife/mother/husband written under him: ask which one
  function chooseOf(n, then, title) {
    var ts = spouseTexts(n);
    if (!ts.length) return then(n.i);
    openSheet(function (b) {
      b.appendChild(el('h2', '', title));
      var s = el('div', 'stack');
      [n.i].concat(ts.map(function (x) { return n.i + '~' + x; })).forEach(function (key) {
        var o = findIn(st.tree, key); if (!o) return;
        var x = el('button', 'big ' + (key === n.i ? 'navy' : 'line'), o.txt ? o.word + ': ' + o.full : o.n.name); x.type = 'button';
        x.onclick = function () { then(key); }; s.appendChild(x);
      });
      b.appendChild(s);
    });
  }
  function pickWhich(i) { var w = findIn(st.tree, i); if (!w) return; chooseOf(w.n, pickConfirm, 'منو تبي تربط؟'); }
  function pickStart(n) { chooseOf(n, pickBegin, 'منو تبي تربط؟'); }
  function pickBegin(key) {
    var w = findIn(st.tree, key); if (!w) return; var n = w.n;
    st.pick = { tree: st.tree.id, i: key, n: n, full: w.full };
    closeSheet(); pickBar();
    toast('دوّر على الشخص الثاني بأي شجرة وطق عليه');
  }
  function pickBar() {
    var bar = $('pick'); if (!bar) return;
    bar.hidden = !st.pick || $('v-tree').hidden && $('v-home').hidden;
    if (!st.pick) return;
    $('pick-t').textContent = 'اختار اللي تبي تربطه مع «' + st.pick.full + '»: افتح شجرته وطق على اسمه';
  }
  function pickConfirm(id) {
    var p = st.pick, a = findIn(treeById(p.tree), p.i), b2 = findIn(st.tree, id);
    if (!a || !b2) return;
    if (p.tree === st.tree.id && p.i === id) { toast('هذا نفس الاسم، اختار غيره'); return; }
    var kind = a.n.g !== b2.n.g ? 'spouse' : 'same', boss = canEdit(a.t) || canEdit(b2.t);
    openSheet(function (b) {
      b.appendChild(el('h2', '', boss ? 'اعتمد الربط؟' : 'ترسل اقتراح الربط؟'));
      var pair = el('div', 'lkpair');
      [a, b2].forEach(function (o, k) {
        if (k) pair.appendChild(el('span', 'lkx', '↕'));
        var c = el('div', 'lkp'); c.appendChild(el('b', '', o.full)); if (o.sub) c.appendChild(el('small', '', o.sub)); c.appendChild(el('small', '', 'شجرة ' + treeTitle(o.t))); pair.appendChild(c);
      });
      b.appendChild(pair);
      var chips = el('div', 'lkk');
      [['spouse', 'زوج وزوجة'], ['same', 'نفس الشخص']].forEach(function (c) {
        var x = el('button', 'chip' + (kind === c[0] ? ' navy' : ' line'), c[1]); x.type = 'button';
        x.onclick = function () { kind = c[0]; Array.prototype.forEach.call(chips.children, function (y) { y.className = 'chip line'; }); x.className = 'chip navy'; };
        chips.appendChild(x);
      });
      b.appendChild(chips);
      var s = el('div', 'stack'), ok = el('button', 'big navy', boss ? '✓ اعتمد الربط' : '✓ أرسل الاقتراح للمشرفين'), again = el('button', 'big soft', 'اختار غيره'), stop = el('button', 'big soft', 'إلغاء الربط');
      ok.type = again.type = stop.type = 'button';
      ok.onclick = function () {
        ok.disabled = true;
        rpc(boss ? 'book_link_make' : 'book_link_ask', { p_a: p.tree, p_ai: p.i, p_b: st.tree.id, p_bi: id, p_kind: kind }).then(loadLinks).then(function () {
          st.pick = null; pickBar(); closeSheet(); draw(); toast(boss ? '✓ انربطوا' : '✓ وصل اقتراحك للمشرفين، يطلع الربط بعد ما يوافقون');
        }).catch(function () { ok.disabled = false; toast('ما ضبط، جرّب مرة ثانية'); });
      };
      again.onclick = closeSheet;
      stop.onclick = function () { st.pick = null; pickBar(); closeSheet(); };
      s.appendChild(ok); s.appendChild(again); s.appendChild(stop); b.appendChild(s);
    });
  }

  /* the suggestion list: found from «زوجته…/زوجها…/امهم…» lines and full names; one tap each */
  function linkCount() {
    var c = $('r-links'); if (!c) return;
    rpc('book_link_sugg').then(function (r) {
      st.lsugg = r || [];
      c.hidden = !st.lsugg.length;
      $('r-links-n').textContent = st.lsugg.length;
    }).catch(function () { c.hidden = true; });
  }
  function showLinks() {
    view('v-links'); document.body.classList.remove('wide');
    var box = $('l-box'); box.textContent = 'لحظة…';
    var shown = 30;
    var render = function () {
      box.textContent = '';
      var rows = (st.lsugg || []).map(function (r) {
        var a = findIn(treeById(r.a), r.ai), b = findIn(treeById(r.b), r.bi);
        return a && b ? { r: r, a: a, b: b } : null;
      }).filter(Boolean);
      box.appendChild(el('h2', 'lkh', 'اقتراحات الربط'));
      box.appendChild(el('p', 'lks', rows.length ? rows.length + ' اقتراح، من النظام ومن الأعضاء. كل واحد بطقة: ✓ اربط أو ✕ مو هو. بعد الربط يطلع 🔗 جنب الاسمين.' : 'ما في اقتراحات الحين.'));
      var same = rows.filter(function (x) { return x.r.k === 'same' && !x.r.who; });
      if (same.length > 1) {
        var all = el('button', 'big line', '✓ اربط كل «نفس الشخص» (' + same.length + ')'); all.type = 'button';
        all.onclick = function () {
          all.disabled = true;
          Promise.all(same.map(function (x) { return rpc('book_link_set', { p_id: x.r.id, p_ok: true }); })).then(function () {
            st.lsugg = st.lsugg.filter(function (r) { return r.k !== 'same'; }); return loadLinks();
          }).then(function () { toast('✓ انربطوا'); render(); }).catch(function () { all.disabled = false; toast('ما ضبط، جرّب مرة ثانية'); });
        };
        box.appendChild(all);
      }
      rows.slice(0, shown).forEach(function (x) {
        var c = el('div', 'lkcard sg');
        c.appendChild(el('span', 'lkr', x.r.k === 'same' ? '🔗 نفس الشخص' : '🔗 زوج وزوجة'));
        [x.a, x.b].forEach(function (o, k) {
          if (k) c.appendChild(el('span', 'lkx', '↕'));
          var p = el('button', 'lkp', ''); p.type = 'button';
          p.appendChild(el('b', '', o.full)); if (o.sub) p.appendChild(el('small', '', o.sub)); p.appendChild(el('small', '', 'شجرة ' + treeTitle(o.t)));
          p.onclick = function () { go('#' + base() + '/t/' + o.t.id + '/' + (o.txt ? o.by.i : o.n.i)); };
          c.appendChild(p);
        });
        if (x.r.who) c.appendChild(el('small', 'lkwho', 'اقترحه ' + x.r.who));
        else if (x.r.k === 'spouse' && x.r.why) c.appendChild(el('small', 'lkwhy', 'مكتوب بالشجرة: ' + x.r.why));
        var row = el('div', 'lkbtn'), yes = el('button', 'chip navy', '✓ اربط'), no = el('button', 'chip line', '✕ مو هو');
        yes.type = no.type = 'button';
        var decide = function (ok) {
          yes.disabled = no.disabled = true;
          rpc('book_link_set', { p_id: x.r.id, p_ok: ok }).then(function () {
            st.lsugg = st.lsugg.filter(function (r) { return r.id !== x.r.id; });
            c.remove(); return ok ? loadLinks() : null;
          }).catch(function () { yes.disabled = no.disabled = false; toast('ما ضبط، جرّب مرة ثانية'); });
        };
        yes.onclick = function () { decide(true); }; no.onclick = function () { decide(false); };
        row.appendChild(yes); row.appendChild(no); c.appendChild(row);
        box.appendChild(c);
      });
      if (rows.length > shown) {
        var m = el('button', 'big soft', 'اعرض أكثر'); m.type = 'button';
        m.onclick = function () { shown += 30; render(); };
        box.appendChild(m);
      }
    };
    rpc('book_link_sugg').then(function (r) { st.lsugg = r || []; render(); }).catch(function () { box.textContent = 'ما قدرنا نجيب الاقتراحات، جرّب مرة ثانية.'; });
  }


  /* ---------- «شنو يصير لي؟»: once you picked yourself («ويني»), each name says what it is to you ---------- */
  // every ancestor of a person, nearest first: the parent in the tree; at a tree's top, the same person's parent
  // in the tree it is linked to («نفس الشخص»); and a mother who lives in another tree, linked to the mother pill
  // over the kids (or to the father, when he has one wife only)
  function nodeAt(tree, i) {
    var t = treeById(tree), par = {}, node = null;
    if (!t) return null;
    OPS.walk(t.roots, function (n, up) { par[n.i] = up; if (n.i === i) node = n; });
    return node ? { t: t, n: node, up: par[i] || null, par: par } : null;
  }
  function sameKeys(key) {
    var out = [key];
    (st.links || []).forEach(function (l) { if (l.k !== 'same') return; if (l.a + '/' + l.ai === key) out.push(l.b + '/' + l.bi); if (l.b + '/' + l.bi === key) out.push(l.a + '/' + l.ai); });
    return out;
  }
  function otherEnd(l, tree, id) { return l.a === tree && l.ai === id ? { t: l.b, i: l.bi } : l.b === tree && l.bi === id ? { t: l.a, i: l.ai } : null; }
  function parentsOf(tree, i) {
    var at = nodeAt(tree, i), out = [];
    if (!at) return out;
    if (at.up) out.push({ t: tree, i: at.up.i });
    else (st.links || []).forEach(function (l) {  // top of the tree, the same person elsewhere: their parent there
      if (l.k !== 'same') return; var o = otherEnd(l, tree, i); if (!o || String(o.i).indexOf('~') >= 0) return;
      var there = nodeAt(o.t, o.i); if (there && there.up) out.push({ t: o.t, i: there.up.i });
    });
    if (at.up) {  // his mother, if she is a person in a tree (linked to her pill, or to him with one wife only)
      var dad = at.up, grp = (dad.groups || []).filter(function (g) { return (g.kids || []).indexOf(at.n) >= 0; })[0], lab = grp && grp.label;
      var wives = spouseTexts(dad);
      (st.links || []).forEach(function (l) {
        var o = lab ? otherEnd(l, tree, dad.i + '~' + lab) : null;
        if (!o) { o = otherEnd(l, tree, dad.i); if (!o || l.k !== 'spouse') o = null; else if (lab ? norm(lab).indexOf(norm(String((nodeAt(o.t, o.i) || { n: { name: '' } }).n.name).split(' ')[0])) < 0 : wives.length > 1) o = null; }
        if (!o || String(o.i).indexOf('~') >= 0) return;
        var w = nodeAt(o.t, o.i); if (w && w.n.g === 'f') out.push({ t: o.t, i: o.i });
      });
    }
    return out;
  }
  function ancestors(tree, i) {
    var start = nodeAt(tree, i); if (!start) return [];
    var list = [{ t: tree, n: start.n, keys: sameKeys(tree + '/' + i), d: 0, prev: null }], seen = {}, q = 0;
    list[0].keys.forEach(function (k) { seen[k] = true; });
    while (q < list.length && list.length < 400) {
      var e = list[q++];
      if (e.d >= 12) continue;
      parentsOf(e.t, e.n.i).forEach(function (p) {
        var key = p.t + '/' + p.i; if (seen[key]) return;
        var at = nodeAt(p.t, p.i); if (!at) return;
        var ks = sameKeys(key); ks.forEach(function (k) { seen[k] = true; });
        list.push({ t: p.t, n: at.n, keys: ks, d: e.d + 1, prev: e });
      });
    }
    return list;
  }
  function pathTo(e) { var out = []; while (e) { out.unshift(e); e = e.prev; } return out; }  // from the person up to e
  function kinTo(tree, i) {
    if (!st.me || !st.links) return '';
    var A1 = ancestors(st.me.tree, st.me.i), B1 = ancestors(tree, i);
    if (!A1.length || !B1.length) return '';
    var best = null;
    A1.forEach(function (x) { B1.forEach(function (y) {
      if ((!best || x.d + y.d < best[0].d + best[1].d) && x.keys.some(function (k) { return y.keys.indexOf(k) >= 0; })) best = [x, y];
    }); });
    if (!best) return '';
    var me = pathTo(best[0]), him = pathTo(best[1]), a = best[0].d, b = best[1].d;
    if (a === 0 && b === 0) return '';
    var M = function (o) { return o.n.g !== 'f'; }, first = function (o) { return String(o.n.name || '').split(' ')[0]; };
    var kid = function (o) { return M(o) ? 'ولد' : 'بنت'; };
    // my ancestor j levels up: أبوك، جدك، جد أبوك، جد جدك…
    var T = function (j) { return j === 1 ? (M(me[1]) ? 'أبوك' : 'أمك') : j === 2 ? (M(me[2]) ? 'جدك' : 'جدتك') : (M(me[j]) ? 'جد ' : 'جدة ') + T(j - 2); };
    var word;
    if (b === 0) word = a === 2 ? T(2) + '، ' + (M(me[2]) ? 'أبو ' : 'أم ') + T(1) : T(a);
    else {
      var down = him.slice(0, b - 1).map(kid).join(' ');  // from him up to the one who is my relative's child
      var top;
      if (a === 0) top = M(him[b - 1]) ? 'ولدك' : 'بنتك';
      else if (a === 1) top = M(him[b - 1]) ? 'أخوك' : 'أختك';
      else {  // brother or sister of my ancestor a-1 levels up: عمك، خالتك، عم أبوك، خال جدك…
        var p = him[b - 1], dadSide = M(me[a - 1]);
        var u = dadSide ? (M(p) ? 'عم' : 'عمة') : (M(p) ? 'خال' : 'خالة');
        top = a === 2 ? (u === 'عمة' ? 'عمتك' : u === 'خالة' ? 'خالتك' : u + 'ك') : u + ' ' + T(a - 2);
      }
      word = (down ? down + ' ' : '') + top;
    }
    // the whole way, step by step: «أبوك … ← أمه … ← أبوها … ← ولده …»
    var steps = [], prev = me[0];
    for (var k = 1; k <= a; k++) { steps.push((k === 1 ? (M(me[1]) ? 'أبوك' : 'أمك') : (M(me[k]) ? 'أبو' : 'أم') + (M(prev) ? 'ه' : 'ها')) + ' ' + first(me[k])); prev = me[k]; }
    for (var j = b - 1; j >= 0; j--) { steps.push((a === 0 && j === b - 1 ? (M(him[j]) ? 'ولدك' : 'بنتك') : kid(him[j]) + (M(prev) ? 'ه' : 'ها')) + ' ' + first(him[j])); prev = him[j]; }
    return { word: word, path: a + b >= 2 ? steps.join(' ← ') : '' };
  }
  /* ---------- admins ---------- */
  function showReview() {
    view('v-review'); document.body.classList.remove('wide'); linkCount();
    if (!st.review) st.review = root.BOOKREVIEW.mount($('r-box'), {
      rpc: rpc, owner: !!st.book.owner, book: function () { return st.book; }, upload: upload, toast: toast,
      link: function (tree, node) { return '#t/' + tree + (node ? '/' + node : ''); },
      changed: function (n) { st.waiting = n; revN(n); },
      reload: function () { rpc('book_open', { p_code: st.code }).then(function (b) { if (b) { st.book.trees = b.trees || []; st.book.meta = b.meta; var by = {}; st.fams = []; st.book.trees.forEach(function (t) { if (!by[t.fam]) { by[t.fam] = { name: t.fam, trees: [] }; st.fams.push(by[t.fam]); } by[t.fam].trees.push(t); }); } }); }
    });
    else st.review.refresh();
  }

  function meChip() {
    var u = A && A.user && A.user();
    $('bar-in').hidden = !!u || !(A && A.on());
    $('bar-me').hidden = !u;
    $('bar-mine').hidden = !u;
    if (u) $('bar-me').textContent = u.first || u.name || u.email.split('@')[0];
  }

  /* ---------- start ---------- */
  $('go-home').onclick = function () { if (st.book) go('#' + base()); };
  $('t-back').onclick = function () { go('#' + base()); };
  $('s-back').onclick = function () { go('#' + base()); };
  $('h-stats').onclick = function () { go('#' + base() + '/stats'); };
  $('t-full').onclick = function () { go('#'); };  // from a shared tree to the whole book
  $('r-back').onclick = function () { history.length > 1 ? history.back() : go('#' + base()); };
  $('bar-review').onclick = function () { go('#' + base() + '/review'); };
  $('r-links').onclick = function () { go('#' + base() + '/links'); };
  $('l-back').onclick = function () { go('#' + base() + '/review'); };
  $('pick-x').onclick = function () { st.pick = null; pickBar(); };
  $('bar-mine').onclick = function () { if (st.book) mine(); };
  $('bar-in').onclick = function () { signIn(function () { closeSheet(); }); };
  $('t-share').onclick = function () {
    openSheet(function (b) {
      b.appendChild(el('h2', '', 'شارك هالشجرة'));
      b.appendChild(el('p', 'sub', 'الرابط يفتح هالشجرة على طول، وبنفس اختياراتك في «اعرض».'));
      var s = el('div', 'stack'), x = el('button', 'big navy', 'شارك الرابط'); x.type = 'button';
      x.onclick = function () {
        x.disabled = true;
        var t = st.tree, nf = !!(st.hideF || !st.show.f);
        rpc('book_share_make', { p_code: st.code, p_tree: t.id, p_nf: nf }).then(function (tk) {
          if (!tk) throw new Error('share');
          closeSheet(); share(PAGE + showQ() + '#s/' + tk, treeTitle(t));
        }).catch(function () { x.disabled = false; toast('ما ضبط، جرّب مرة ثانية.'); });
      };
      s.appendChild(x); b.appendChild(s);
    });
  };
  $('t-pdf').onclick = function () { makePdf(st.fams.filter(function (f) { return f.name === st.tree.fam; })[0], st.tree); };
  $('t-tidy').onclick = tidy;
  $('z-in').onclick = function () { zoomBy(1.25); };
  $('z-out').onclick = function () { zoomBy(0.8); };
  $('z-fit').onclick = function () { st.zoom = null; st.focus = null; draw(); };
  var lastW = 0;
  window.addEventListener('resize', function () {
    var w = $('t-canvas').clientWidth;
    if ($('v-tree').hidden || !st.tree || Math.abs(w - lastW) < 40) return;
    lastW = w; if (st.zoom === st.fit) { st.zoom = null; draw(); }
  });
  $('dim').onclick = closeSheet;
  $('h-q').oninput = search;
  window.addEventListener('hashchange', route);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  Promise.all([document.fonts ? document.fonts.load('600 10px "Readex Pro"').catch(function () {}) : null,
    A ? A.ready.catch(function () {}) : null]).then(function () {
    meChip();
    if (A) A.onChange(function () { meChip(); if (!signedIn() && st.book && !st.book.partial) { st.book = null; closeSheet(); load(); } });
    $('login-go').onclick = function () { signIn(function () {}); };
    return load();
  });
})(window);
