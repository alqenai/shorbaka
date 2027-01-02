/* شرباكة: the family book (/qenaat/): lays out and draws its trees as SVG, on the screen and as A4 pages
   (pt units) for the PDF, in the look of «شجرة عائلتي»: teal men, coral women, the mother as a pill over
   her children, gold for what was handwritten in the original, yellow under a name that isn't clear.
   A person: { i, name, g: 'm'|'f', hw, notes: [], top: [], b, d, x, groups: [{ label, kids: [] }] }
   (b born, d died: years as typed; x: passed away). */
(function () {
  'use strict';
  const C = { line: '#BFCAD6', boy: '#1FAFA2', girl: '#F0796D', gold: '#A3801F', frame: '#E4D3A6', navy: '#0E2A47',
    slate: '#4A607A', soft: '#6C8096', unc: '#FFE7A3', pill: '#FDEDEB', pillT: '#B6483E' };
  const PAGE = { land: { w: 842, h: 595 }, port: { w: 595, h: 842 } };
  const FONT = '"Readex Pro"';
  const BASE = { name: 10, note: 7.2, pill: 7.4, r: 8.5, ring: 1.6, hgap: 7, vgap: 16, line: 1.4 };
  const MIN_NAME = 7.4, MAX_NAME = 13;
  const cv = document.createElement('canvas').getContext('2d');
  function tw(t, size, w) { cv.font = (w || 500) + ' ' + size + 'px ' + FONT; return cv.measureText(t).width; }
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const initial = n => { if (!n) return ''; return initial0(n); };
  const initial0 = n => { const s = n.replace(/^(عبد\s?)/, 'ع').replace(/[^\u0621-\u064A]/g, ''); return s ? s[0] === 'ا' && n.trim().startsWith('أ') ? 'أ' : s[0] : '؟'; };
  function first(n) { return n.replace(/[؟]/g, '').trim(); }

  // The line under a name for birth and death, from b / d / x.
  function lifeLine(n) {
    const f = n.g === 'f', out = [];
    if (n.b && SHOW.b) out.push('مواليد ' + n.b);
    if (SHOW.dead === 'pdf') {
      if (n.d) out.push((f ? 'توفيت ' : 'توفي ') + n.d);
      else if (n.x) out.push(f ? 'رحمها الله' : 'رحمه الله');
    } else if (SHOW.dead === 'on' && n.d) out.push('سنة ' + n.d);  // the word «متوفي» is beside the name
    return out.join(' · ');
  }
  // A copy of the people ready to lay out (layout writes onto the nodes).
  // «أخفي أسامي البنات»: a woman is a pale circle with a lock and no name or lines, mother/wife pills go
  // (her kids hang from their father), and a man's lines about his wives and his mother go too.
  let HIDE_F = false, SCREEN = false;
  // what the screen shows (the PDF keeps everything): b = birth years, dead = people who passed away
  let SHOW = { b: true, dead: 'pdf' };  // dead: 'pdf' the PDF's lines, 'on' «متوفي» beside the name, 'off' nothing
  const isDead = n => !!(n.x || n.d);
  // «اعرض»: mothers (pills over the kids, «امه …» lines), wives («زوجته …») and husbands («زوجها …»), each its own switch
  const momLine = t => /^(✍\s*)?(امه|امها|امهم|أمه|أمها|أمهم|والدت)/.test(String(t).trim());
  const hbLine = t => /^(✍\s*)?(زوجها|ازواجها)/.test(String(t).trim());
  const wvLine = t => !hbLine(t) && /^(✍\s*)?(زوج|ازواج|تزوج)/.test(String(t).trim());
  const lineOk = t => !(SHOW.moms === false && momLine(t)) && !(SHOW.wv === false && wvLine(t)) && !(SHOW.hb === false && hbLine(t));
  function labelOk(l) {
    if (/^✍?\s*(ابو|أبو|والد)/.test(l)) return true;
    return /زوجته/.test(l) ? SHOW.wv !== false : SHOW.moms !== false;
  }
  function setHideF(on) { HIDE_F = !!on; }
  // the PDF with the screen's «اعرض» choices (null = everything, the way the PDF always was)
  function setShow(o) { SHOW = Object.assign({ b: true, dead: 'pdf' }, o || {}); }
  const womanLine = t => /^(✍\s*)?(زوج|ازواج|امه|امها|امهم|أمه|أمها|أمهم|والدت)/.test(String(t).trim());
  // «متوفي» goes on its own small, light line under the name (so the drawing keeps its width)
  const DEAD = '\u2063';
  // admins only: «أضافه …» / «عدّله …» in violet under a name added or changed since the original file
  const CHG = '\u2064';
  function noteSVG(t, x, y, anchor) {
    const d = t.charAt(0) === DEAD, c = t.charAt(0) === CHG;
    return `<text x="${x}" y="${y}" font-size="${d || c ? BASE.note * 0.88 : BASE.note}" ${c ? 'font-weight="600" ' : ''}fill="${d ? '#9AABBC' : c ? '#7A5BC7' : C.slate}" text-anchor="${anchor}" direction="rtl">${esc(d || c ? t.slice(1) : t)}</text>`;
  }
  function prep(roots) {
    const cp = n0 => {
      // a wife with no children under her is a line «زوجته …» under him, not a pill (older adds were pills)
      let n = n0;
      const lone = (n.groups || []).filter(g => g.label && /^(✍\s*)?زوجته/.test(g.label) && !(g.kids || []).length);
      if (lone.length) n = Object.assign({}, n, { groups: n.groups.filter(g => lone.indexOf(g) < 0), notes: (n.notes || []).concat(lone.map(g => g.label)) });
      // a name its owner hid (n.hx): a lock for everyone; on the screen an admin or the owner still sees the name
      const f = n.g === 'f', self = !!n.hx && !(SCREEN && n.name), hide = (HIDE_F && f) || self;
      const notes = hide ? [] : (n.chg ? [CHG + (n.chg === 'add' ? (n.chBy ? 'أضافه ' + n.chBy : 'إضافة جديدة') : (n.chBy ? 'عدّله ' + n.chBy : 'معدّل'))] : []).concat(SHOW.dead === 'on' && isDead(n) ? [DEAD + (f ? 'متوفية' : 'متوفي')] : []).concat((n.notes || []).filter(t => !(HIDE_F && womanLine(t)) && lineOk(t)), lifeLine(n) ? [lifeLine(n)] : []);
      return { i: n.i, name: hide ? '' : String(n.name || ''), g: f ? 'f' : 'm', hw: !!n.hw, unc: !hide && /؟/.test(n.name || ''),
        notes, top: HIDE_F ? [] : (n.top || []).slice(), hl: !!n.hl, fresh: !!n.fresh, chg: hide ? null : n.chg || null, sgNew: !!n.sgNew, sgEd: !!n.sgEd, sgDel: !!n.sgDel, me: !!n.me, vf: !!n.vf, lkl: hide ? [] : (n.lkl || []), lk: !!n.lk && !hide, lkhl: !!n.lkhl && !hide, hidden: hide, hidSelf: self, hxSeen: !!n.hx && !self,
        groups: (n.groups || []).map(g => ({ raw: g.label || '', label: g.label && labelOk(g.label) ? (HIDE_F ? (/^✍?\s*(ابو|أبو|والد)/.test(g.label) ? g.label : null) : g.label) : null, kids: (function (ks) { return byAge(ks, ks.map(cp)); })((g.kids || []).filter(k => !(SHOW.dropF && k.g === 'f' && !(k.groups || []).some(g => (g.kids || []).length)))) })) };
    };
    return (roots || []).map(cp);
  }
  // brothers and sisters with a birth date: the eldest on the right (first), the youngest on the left.
  // Children without a date keep their place; only the dated ones swap among themselves.
  function bornKey(b) {
    const t = String(b || '').replace(/[\u0660-\u0669]/g, c => c.charCodeAt(0) - 0x660).replace(/[\u06F0-\u06F9]/g, c => c.charCodeAt(0) - 0x6F0);
    const ns = t.match(/\d+/g); if (!ns) return null;
    const yi = ns.findIndex(x => x.length === 4); if (yi < 0) return null;
    const y = +ns[yi]; let m = 0, d = 0;
    if (yi === 0) { m = +(ns[1] || 0); d = +(ns[2] || 0); } else { d = ns.length > 2 ? +ns[yi - 2] : 0; m = +ns[yi - 1]; }
    if (m > 12) { const k = m; m = d; d = k; }
    return y * 10000 + m * 100 + d;
  }
  function byAge(src, kids) {
    const keys = src.map(k => bornKey(k.b));
    const slots = keys.map((k, j) => k == null ? -1 : j).filter(j => j >= 0);
    if (slots.length < 2) return kids;
    const sorted = slots.slice().sort((x, y) => keys[x] - keys[y] || x - y), out = kids.slice();
    slots.forEach((j, n) => { out[j] = kids[sorted[n]]; });
    return out;
  }

  /* ---- measuring ---- */
  const NOTE_MAX = 86;
  function wrapNote(t) {
    if (tw(t, BASE.note, 400) <= NOTE_MAX) return [t];
    const words = t.split(' '), out = []; let cur = '';
    words.forEach(w => { const x = cur ? cur + ' ' + w : w; if (tw(x, BASE.note, 400) > NOTE_MAX && cur) { out.push(cur); cur = w; } else cur = x; });
    if (cur) out.push(cur);
    return out;
  }
  // a spouse written as text (pill or line): tappable on the screen to link, 🔗 when linked
  const SPOUSE = /^(✍\s*)?(امهم|امه|امها|زوجته|زوجها)\s+/;
  function measure(n) {
    n.nlSrc = [];
    n.nl = [].concat(...n.notes.map(t => { const lk = (n.lkl || []).indexOf(t) >= 0, w = wrapNote(lk ? '🔗 ' + t : t); w.forEach(() => n.nlSrc.push(SCREEN && !n.hidden && SPOUSE.test(t) ? t : null)); return w; }));
    const nameW = tw(n.name, BASE.name, 600);
    const notesW = n.nl.map(t => tw(t, BASE.note, 400));
    const topW = (n.top || []).map(t => tw(t, BASE.note, 400));
    n.w = Math.max(nameW + 6, BASE.r * 2 + 4, ...notesW.map(x => x + 4), ...topW.map(x => x + 4));
    n.topH = (n.top || []).length * BASE.note * 1.35;
    n.h = n.topH + BASE.r * 2 + 3 + BASE.name * 1.25 + n.nl.length * BASE.note * 1.3;
    // inline (stacked) form: circle at the right, text to its left
    const textW = Math.max(nameW, ...notesW, ...topW);
    n.iw = BASE.r * 2 + 5 + textW + 4;
    n.ih = Math.max(BASE.r * 2 + 2, BASE.name * 1.3 + (n.nl.length + (n.top || []).length) * BASE.note * 1.3) + 3;
    n.groups.forEach(g => { g.lk = !!g.label && (n.lkl || []).indexOf(g.raw) >= 0; g.pw = g.label ? tw((g.lk ? '🔗 ' : '') + g.label, BASE.pill, 500) + 12 : 0; g.kids.forEach(measure); });
    if (n.stub) { const sw = tw(n.stubText.replace(/\{s\d+\}/, '000'), BASE.note, 600); n.w = Math.max(n.w, sw + 8); n.h += BASE.note * 1.4; n.iw = Math.max(n.iw, BASE.r * 2 + 9 + sw); n.ih += BASE.note * 1.3; }
  }
  const isLeaf = n => !n.groups.some(g => g.kids.length);
  const PILL_H = () => BASE.pill * 1.9;

  /* ---- layout: returns subtree width; sets n.sw ---- */
  function size(n) {
    let sum = 0;
    n.groups.forEach((g, i) => {
      if (!g.kids.length) { g.sw = g.pw; sum += g.sw; return; }
      if (g.stack) {
        g.kids.forEach(k => { if (!isLeaf(k)) { size(k); k.subH = place(k, 0, 0) + BASE.vgap * 0.6; } });
        g.sw = Math.max(g.pw, Math.max(...g.kids.map(k => isLeaf(k) ? k.iw : k.sw)) + 10);
        g.sh = g.kids.reduce((a, k) => a + (isLeaf(k) ? k.ih : k.subH), 0);
      } else {
        g.kids.forEach(size);
        g.sw = Math.max(g.pw, g.kids.reduce((a, k) => a + k.sw, 0) + BASE.hgap * (g.kids.length - 1));
      }
      sum += g.sw;
    });
    const gg = n.groups.filter(g => g.kids.length || g.label).length;
    sum += BASE.hgap * 1.8 * Math.max(0, gg - 1);
    n.sw = Math.max(n.w, sum);
    return n.sw;
  }
  // x: right edge of the subtree (RTL: first child at the right), y: top
  function place(n, xr, y) {
    n.y = y;
    const gs = n.groups.filter(g => g.kids.length || g.label);
    let total = gs.reduce((a, g) => a + g.sw, 0) + BASE.hgap * 1.8 * Math.max(0, gs.length - 1);
    let cx = xr - (n.sw - total) / 2;
    const hasPill = gs.some(g => g.label);
    const kidY = y + n.h + BASE.vgap + (hasPill ? PILL_H() + BASE.vgap * 1.5 : 0);
    let bottom = y + n.h;
    gs.forEach(g => {
      g.xr = cx; g.xl = cx - g.sw;
      if (g.stack) {
        let yy = kidY;
        g.kids.forEach(k => {
          if (isLeaf(k)) { k.inline = true; k.x = g.xr - 8; k.y = yy; k.tickY = yy + k.ih / 2; k.tickX = k.x; yy += k.ih; }
          else { k.inline = false; const b = place(k, g.xr - 10, yy); k.tickY = yy + k.topH + BASE.r; k.tickX = k.x + BASE.r + 1; yy = b + BASE.vgap * 0.6; }
          bottom = Math.max(bottom, yy);
        });
        g.spineX = g.xr - 3;
      } else {
        g.kids.forEach(k => k.inline = false);
        let kx = cx - (g.sw - (g.kids.reduce((a, k) => a + k.sw, 0) + BASE.hgap * Math.max(0, g.kids.length - 1))) / 2;
        g.kids.forEach(k => { const b = place(k, kx, kidY); bottom = Math.max(bottom, b); kx -= k.sw + BASE.hgap; });
      }
      cx -= g.sw + BASE.hgap * 1.8;
    });
    // centre the parent over its children
    if (gs.length && gs.some(g => g.kids.length)) {
      const xs = [];
      gs.forEach(g => { if (g.stack) xs.push(g.spineX); else g.kids.forEach(k => xs.push(k.x)); if (!g.kids.length) xs.push((g.xr + g.xl) / 2); });
      let c = (Math.max(...xs) + Math.min(...xs)) / 2;
      n.x = Math.min(xr - n.w / 2, Math.max(xr - n.sw + n.w / 2, c));
    } else n.x = xr - n.sw / 2;
    n.kidY = kidY;
    return bottom;
  }

  function layoutRoots(roots) {
    roots.forEach(measure);
    let xr = 0, H = 0;
    roots.forEach(r => { size(r); });
    const W = roots.reduce((a, r) => a + r.sw, 0) + 30 * (roots.length - 1);
    xr = W;
    roots.forEach(r => { H = Math.max(H, place(r, xr, 0)); xr -= r.sw + 30; });
    return { W, H };
  }

  function allGroups(roots) { const out = []; const walk = n => n.groups.forEach(g => { out.push(g); g.kids.forEach(walk); }); roots.forEach(walk); return out; }
  function count(n) { return 1 + n.groups.reduce((a, g) => a + g.kids.reduce((b, k) => b + count(k), 0), 0); }

  function best(roots, box) {
    // try rows, then stack leaf groups one by one (biggest first) while the scale improves
    const score = L => Math.min(box.land.w / L.W, box.land.h / L.H, MAX_NAME / BASE.name);
    const scoreP = L => Math.min(box.port.w / L.W, box.port.h / L.H, MAX_NAME / BASE.name);
    const evalNow = () => {
      const L = layoutRoots(roots); const a = score(L), b = scoreP(L);
      if (ORIENT === 'land') return { L, s: a, o: 'land' };
      if (ORIENT === 'port') return { L, s: b, o: 'port' };
      return { L, s: Math.max(a, b), o: a >= b ? 'land' : 'port' };
    };
    allGroups(roots).forEach(g => g.stack = false);
    let cur = evalNow();
    const cands = allGroups(roots).filter(g => g.kids.length >= 2).sort((a, b) => (b.kids.every(isLeaf) - a.kids.every(isLeaf)) || (b.kids.length - a.kids.length));
    for (const g of cands) {
      g.stack = true;
      const nx = evalNow();
      if (nx.s > cur.s * 1.001) cur = nx; else g.stack = false;
    }
    cur = evalNow();
    return cur;
  }

  // 'land' / 'port' forces every page that way (the PDF's «بالعرض» / «بالطول»); null picks the better one per page.
  let ORIENT = null;
  function setOrient(o) { ORIENT = o === 'land' || o === 'port' ? o : null; }

  /* ---- drawing ---- */
  function path(d, extra) { return `<path d="${d}" fill="none" stroke="${C.line}" stroke-width="${BASE.line}" stroke-linecap="round" stroke-linejoin="round" ${extra || ''}/>`; }
  function elbow(x1, y1, x2, y2, ym) {
    // down from (x1,y1) to ym, across to x2, down to y2, with rounded corners
    const r = Math.min(5, Math.abs(x2 - x1) / 2, Math.abs(ym - y1), Math.abs(y2 - ym));
    if (Math.abs(x2 - x1) < 0.5) return `M${x1},${y1}L${x2},${y2}`;
    const sx = x2 > x1 ? 1 : -1;
    return `M${x1},${y1}L${x1},${ym - r}Q${x1},${ym} ${x1 + sx * r},${ym}L${x2 - sx * r},${ym}Q${x2},${ym} ${x2},${ym + r}L${x2},${y2}`;
  }
  function nodeSVG(n) { return n.hidden ? '<g>' + nodeInner(n) + '</g>' : `<g class="nd${n.sgNew ? ' sg-new' : n.sgEd ? ' sg-ed' : n.sgDel ? ' sg-del' : ''}" data-i="${esc(n.i || '')}">` + nodeInner(n) + '</g>'; }
  function halo(cx, cy, n) {
    // suggestions waiting on the tree (screen only): the look of the site's own suggestion rings
    if (n.sgNew) return `<circle class="sg-ring" cx="${cx}" cy="${cy}" r="${BASE.r + 6.5}" fill="#FFF1DC" stroke="#E8912D" stroke-width="2" stroke-dasharray="0.1 3.6" stroke-linecap="round"/>` + sgTag(cx + BASE.r * 0.95, cy - BASE.r * 0.95, '+');
    if (n.sgEd) return `<circle class="sg-ring" cx="${cx}" cy="${cy}" r="${BASE.r + 6.5}" fill="#FFF1DC" stroke="#E8912D" stroke-width="2" stroke-dasharray="0.1 3.6" stroke-linecap="round"/>` + sgTag(cx + BASE.r * 0.95, cy - BASE.r * 0.95, '✎');
    if (n.sgDel) return `<circle cx="${cx}" cy="${cy}" r="${BASE.r + 6.5}" fill="none" stroke="#E8912D" stroke-width="2" stroke-dasharray="0.1 3.6" stroke-linecap="round"/>` + sgTag(cx + BASE.r * 0.95, cy - BASE.r * 0.95, '−');
    if (n.lkhl) return `<circle class="lk-ring" cx="${cx}" cy="${cy}" r="${BASE.r + 6}" fill="#F6E3B4" stroke="${C.gold}" stroke-width="2.2"/>`;
    if (n.hl) return `<circle cx="${cx}" cy="${cy}" r="${BASE.r + 5}" fill="${C.unc}" opacity="0.9"/>`;
    if (n.me) return `<circle cx="${cx}" cy="${cy}" r="${BASE.r + 5.5}" fill="#F6E3B4" stroke="${C.gold}" stroke-width="1.2"/>`;
    if (n.fresh) return `<circle cx="${cx}" cy="${cy}" r="${BASE.r + 5}" fill="#FFD9D3"/>`;
    return '';
  }
  // the small orange tag on a suggestion: + new, ✎ changed, − to take out
  function sgTag(x, y, t) { const r = BASE.r * 0.5; return `<g transform="translate(${x + r * 0.5},${y - r * 0.5})"><circle r="${r}" fill="#E8912D" stroke="#fff" stroke-width="${r * 0.3}"/><text y="${r * 0.42}" font-size="${r * 1.35}" font-weight="700" fill="#fff" text-anchor="middle">${t}</text></g>`; }
  // linked to a person in another tree (screen only): a small gold chain on the circle's lower corner
  function lkBadge(x, y) { const r = BASE.r * 0.56, s = r * 1.3 / 12; return `<g class="lk"><circle cx="${x}" cy="${y}" r="${r}" fill="${C.gold}" stroke="#fff" stroke-width="${r * 0.3}"/><path transform="translate(${x - 12 * s},${y - 12 * s}) scale(${s})" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>`; }
  // «مؤكد»: someone confirmed «هذا أنا» for this person
  function badge(x, y) { const r = BASE.r * 0.45; return `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.boy}" stroke="#fff" stroke-width="${r * 0.35}"/><path d="M${x - r * 0.45},${y}l${r * 0.32},${r * 0.34}l${r * 0.6},-${r * 0.68}" fill="none" stroke="#fff" stroke-width="${r * 0.32}" stroke-linecap="round" stroke-linejoin="round"/>`; }
  // a hidden name. Girls' names hidden from a shared link: an eye with a line through it. Someone who hid
  // their own name (asked for it, an admin agreed): a lock. Either way there is someone here, without saying who.
  function hidIcon(cx, cy, self) {
    const s = BASE.r / 10, k = self ? '#4A607A' : '#D9675C';
    if (self) {
      const w = 8 * s, h = 6 * s, top = cy - 1.2 * s;
      return `<path d="M${cx - 2.6 * s} ${top}v${-2 * s}a${2.6 * s} ${2.6 * s} 0 0 1 ${5.2 * s} 0v${2 * s}" fill="none" stroke="${k}" stroke-width="${1.5 * s}" stroke-linecap="round"/>` +
        `<rect x="${cx - w / 2}" y="${top}" width="${w}" height="${h}" rx="${1.4 * s}" fill="${k}"/>`;
    }
    const e = 5.2 * s, v = 3.4 * s;
    return `<g fill="none" stroke="${k}" stroke-width="${1.3 * s}" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M${cx - e} ${cy}Q${cx} ${cy - 2 * v} ${cx + e} ${cy}Q${cx} ${cy + 2 * v} ${cx - e} ${cy}z"/>` +
      `<circle cx="${cx}" cy="${cy}" r="${1.5 * s}"/><path d="M${cx - 4.4 * s} ${cy + 4.4 * s}L${cx + 4.4 * s} ${cy - 4.4 * s}"/></g>`;
  }
  // the owner or an admin looking at a hidden name: a small lock on the circle's corner
  function hxBadge(x, y) {
    const s = BASE.r / 22, k = '#D9675C';
    return `<circle cx="${x}" cy="${y}" r="${BASE.r * 0.42}" fill="#fff" stroke="${k}" stroke-width="${BASE.ring * 0.6}"/>` +
      `<path d="M${x - 2.6 * s} ${y - 0.6 * s}v${-2 * s}a${2.6 * s} ${2.6 * s} 0 0 1 ${5.2 * s} 0v${2 * s}" fill="none" stroke="${k}" stroke-width="${1.4 * s}"/>` +
      `<rect x="${x - 4 * s}" y="${y - 0.6 * s}" width="${8 * s}" height="${5.6 * s}" rx="${1.2 * s}" fill="${k}"/>`;
  }
  function nodeInner(n) {
    const col = n.g === 'f' ? C.girl : C.boy, out = [];
    const ringAttr = n.hw ? `stroke-dasharray="2.2 1.8"` : '';
    if (n.inline) {
      const cx = n.x - BASE.r, cy = n.y + n.ih / 2;
      out.push(halo(cx, cy, n));
      out.push(`<rect x="${n.x - n.iw}" y="${n.y}" width="${n.iw}" height="${n.ih}" fill="transparent"/>`);
      out.push(`<circle cx="${cx}" cy="${cy}" r="${BASE.r}" fill="${n.hidden ? (n.hidSelf ? '#EEF1F4' : '#FDEDEB') : '#fff'}" stroke="${n.hw ? C.gold : col}" stroke-width="${BASE.ring}" ${ringAttr}/>`);
      out.push(n.hidden ? hidIcon(cx, cy, n.hidSelf) : `<text x="${cx}" y="${cy + BASE.r * 0.36}" font-size="${BASE.r * 0.95}" font-weight="700" fill="${C.navy}" text-anchor="middle">${esc(initial(n.name))}</text>`);
      if (n.vf) out.push(badge(cx + BASE.r * 0.8, cy - BASE.r * 0.8));
      if (n.hxSeen) out.push(hxBadge(cx - BASE.r * 0.8, cy - BASE.r * 0.8));
      if (n.lk) out.push(lkBadge(cx - BASE.r * 1.1, cy + BASE.r * 0.3));
      const tx = n.x - BASE.r * 2 - 4;
      const lines = (n.top || []).length + 1 + n.nl.length;
      let ty = cy - (lines * BASE.note * 1.3 + (BASE.name - BASE.note)) / 2 + BASE.name * 0.95;
      (n.top || []).forEach(t => { out.push(`<text x="${tx}" y="${ty - BASE.name * 0.25}" font-size="${BASE.note}" fill="${C.soft}" text-anchor="start" direction="rtl">${esc(t)}</text>`); ty += BASE.note * 1.3; });
      if (n.unc || n.chg) { const w = tw(n.name, BASE.name, 600); out.push(`<rect x="${tx - w - 2}" y="${ty - BASE.name * 0.95}" width="${w + 4}" height="${BASE.name * 1.3}" rx="2.5" fill="${n.unc ? C.unc : '#ECE5FB'}"/>`); }
      out.push(`<text x="${tx}" y="${ty}" font-size="${BASE.name}" font-weight="600" fill="${n.hw ? C.gold : C.navy}" text-anchor="start" direction="rtl">${esc(n.name)}</text>`);
      ty += BASE.name * 0.2;
      n.nl.forEach((t, k) => { ty += BASE.note * 1.3; out.push(tapL(n.nlSrc[k], noteSVG(t, tx, ty, 'start'))); });
      if (n.stub) { ty += BASE.note * 1.3; out.push(`<text x="${tx}" y="${ty}" font-size="${BASE.note}" font-weight="600" fill="${C.gold}" text-anchor="start" direction="rtl">${esc(n.stubText)}</text>`); }
      return out.join('');
    }
    let y = n.y;
    (n.top || []).forEach(t => { y += BASE.note * 1.1; out.push(`<text x="${n.x}" y="${y}" font-size="${BASE.note}" fill="${C.soft}" text-anchor="middle" direction="rtl">${esc(t)}</text>`); y += BASE.note * 0.25; });
    const cy = y + BASE.r;
    out.push(halo(n.x, cy, n));
    out.push(`<rect x="${n.x - n.w / 2}" y="${n.y}" width="${n.w}" height="${n.h}" fill="transparent"/>`);
    out.push(`<circle cx="${n.x}" cy="${cy}" r="${BASE.r}" fill="${n.hidden ? (n.hidSelf ? '#EEF1F4' : '#FDEDEB') : '#fff'}" stroke="${n.hw ? C.gold : col}" stroke-width="${BASE.ring}" ${ringAttr}/>`);
    out.push(n.hidden ? hidIcon(n.x, cy, n.hidSelf) : `<text x="${n.x}" y="${cy + BASE.r * 0.36}" font-size="${BASE.r * 0.95}" font-weight="700" fill="${C.navy}" text-anchor="middle">${esc(initial(n.name))}</text>`);
    if (n.vf) out.push(badge(n.x + BASE.r * 0.8, cy - BASE.r * 0.8));
    if (n.hxSeen) out.push(hxBadge(n.x - BASE.r * 0.8, cy - BASE.r * 0.8));
    if (n.lk) out.push(lkBadge(n.x - BASE.r * 1.1, cy + BASE.r * 0.3));
    let ty = cy + BASE.r + 3 + BASE.name * 0.95;
    if (n.unc || n.chg) { const w = tw(n.name, BASE.name, 600); out.push(`<rect x="${n.x - w / 2 - 2}" y="${ty - BASE.name * 0.95}" width="${w + 4}" height="${BASE.name * 1.3}" rx="2.5" fill="${n.unc ? C.unc : '#ECE5FB'}"/>`); }
    out.push(`<text x="${n.x}" y="${ty}" font-size="${BASE.name}" font-weight="600" fill="${n.hw ? C.gold : C.navy}" text-anchor="middle" direction="rtl">${esc(n.name)}</text>`);
    ty += BASE.name * 0.3;
    n.nl.forEach((t, k) => { ty += BASE.note * 1.3; out.push(tapL(n.nlSrc[k], noteSVG(t, n.x, ty - BASE.note * 0.2, 'middle'))); });
    if (n.stub) { ty += BASE.note * 1.45; out.push(`<text x="${n.x}" y="${ty}" font-size="${BASE.note}" font-weight="600" fill="${C.gold}" text-anchor="middle" direction="rtl">${esc(n.stubText)}</text>`); }
    return out.join('');
  }
  function tapL(src, svg) { return src ? `<g class="sp" data-l="${esc(src)}">${svg}</g>` : svg; }
  function pillSVG(g, x, y) {
    const hw = g.label.startsWith('✍'), t = (g.lk ? '🔗 ' : '') + (hw ? g.label.slice(1).trim() : g.label);
    const dad = /^(والد|ابو|أبو)/.test(t);
    const w = tw(t, BASE.pill, 500) + 12, h = PILL_H();
    return `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${dad ? '#E6F6F4' : C.pill}" stroke="${hw ? C.gold : dad ? C.boy : C.girl}" stroke-width="0.9" ${hw ? 'stroke-dasharray="2 1.6"' : ''}/>` +
      `<text x="${x}" y="${y + h * 0.66}" font-size="${BASE.pill}" font-weight="500" fill="${hw ? C.gold : dad ? '#137A70' : C.pillT}" text-anchor="middle" direction="rtl">${esc(t)}</text>`;
  }
  function drawNode(n, out) {
    out.push(nodeSVG(n));
    if (n.inline) return;
    const gs = n.groups.filter(g => g.kids.length || g.label);
    if (!gs.length) return;
    const py = n.y + n.h - n.nl.length * BASE.note * 1.3 - BASE.name * 1.25 - 3; // bottom of circle
    const startY = n.y + n.h + 2;
    const hasPill = gs.some(g => g.label);
    const midY = startY + BASE.vgap * 0.5;
    gs.forEach(g => {
      let gx;
      if (g.label) gx = Math.min(g.xr - g.pw / 2, Math.max(g.xl + g.pw / 2, g.stack ? g.spineX - g.pw / 2 + 6 : g.kids.length ? (g.kids[0].x + g.kids[g.kids.length - 1].x) / 2 : (g.xr + g.xl) / 2));
      else if (g.stack) gx = g.spineX;
      else if (g.kids.length) gx = (g.kids[0].x + g.kids[g.kids.length - 1].x) / 2;
      else gx = (g.xr + g.xl) / 2;
      let topY = startY, barY = n.kidY - BASE.vgap * 0.5;
      if (g.label) {
        const pillY = startY + BASE.vgap * 1.3;
        out.push(path(elbow(n.x, startY, gx, pillY, midY)));
        out.push(SCREEN && !n.hidden && n.i && SPOUSE.test(g.raw) ? `<g class="nd" data-i="${esc(n.i)}">${tapL(g.raw, pillSVG(g, gx, pillY))}</g>` : pillSVG(g, gx, pillY));
        topY = pillY + PILL_H();
      } else if (hasPill) {
        // no mother: run straight down past the pills
      }
      if (!g.kids.length) return;
      if (g.stack) {
        const ys = g.kids.map(k => k.tickY), last = ys[ys.length - 1], lk = g.kids[g.kids.length - 1];
        if (!g.label) out.push(path(elbow(n.x, startY, g.spineX, n.kidY - 2, midY)));
        else out.push(path(elbow(gx, topY, g.spineX, n.kidY - 2, topY + (n.kidY - topY) / 2)));
        out.push(path(`M${g.spineX},${g.label ? n.kidY - 2 : topY}L${g.spineX},${last - 4}Q${g.spineX},${last} ${g.spineX - 4},${last}L${lk.tickX},${last}`));
        g.kids.slice(0, -1).forEach(k => out.push(path(`M${g.spineX},${k.tickY}L${k.tickX},${k.tickY}`)));
      } else {
        const fromX = g.label ? gx : n.x, fromY = g.label ? topY : startY;
        g.kids.forEach(k => out.push(path(elbow(fromX, fromY, k.x, k.y - 1, g.label ? barY : (hasPill ? barY : midY)))));
      }
      g.kids.forEach(k => drawNode(k, out));
    });
  }

  /* ---- splitting a big tree over pages ---- */
  let stubId = 0;
  function cutBiggest(roots) {
    // the biggest subtree that is not a root and has children
    let bestN = null, bestC = 0, bestParent = null;
    const walk = (n, depth) => n.groups.forEach(g => g.kids.forEach(k => {
      const c = count(k);
      if (!isLeaf(k) && c > bestC && c >= 6) { bestC = c; bestN = k; bestParent = n; }
      walk(k, depth + 1);
    }));
    roots.forEach(r => walk(r, 0));
    if (!bestN) return null;
    const copy = Object.assign({}, bestN);
    copy.top = [];
    const id = 's' + (++stubId);
    bestN.groups = []; bestN.stub = id; bestN.stubText = '⟵ ذريته في صفحة ' + '{' + id + '}';
    if (bestN.g === 'f') bestN.stubText = '⟵ ذريتها في صفحة ' + '{' + id + '}';
    copy.stubOf = id; copy.parentName = bestParent.name;
    return copy;
  }

  function treePages(tree, famName) {
    const queue = [{ roots: tree.roots, cont: null }], pages = [];
    while (queue.length) {
      const job = queue.shift();
      let res;
      for (let guard = 0; guard < 60; guard++) {
        res = best(job.roots, BOXES);
        if (res.s * BASE.name >= MIN_NAME) break;
        const sub = cutBiggest(job.roots);
        if (!sub) break;
        queue.push({ roots: [sub], cont: sub });
      }
      pages.push({ kind: 'tree', fam: famName, tree, roots: job.roots, cont: job.cont, fit: res });
    }
    return pages;
  }

  const BOXES = { land: { w: 842 - 80, h: 595 - 172 }, port: { w: 595 - 70, h: 842 - 178 } };

  function treeSVG(pg, notesH) {
    const nb = notesH ? { land: { w: BOXES.land.w, h: BOXES.land.h - notesH(842) }, port: { w: BOXES.port.w, h: BOXES.port.h - notesH(595) } } : BOXES;
    const res = best(pg.roots, nb); // re-run: stubs may have changed sizes
    const P = PAGE[res.o], box = nb[res.o], s = res.s, L = res.L;
    const out = [];
    pg.roots.forEach(r => drawNode(r, out));
    const ox = P.w / 2 - L.W * s / 2, oy = 92 + Math.max(0, (box.h - L.H * s) / 2) * 0.35;
    return { o: res.o, body: `<g transform="translate(${ox},${oy}) scale(${s})">${out.join('')}</g>`, s };
  }

  // The whole tree for the screen, unsplit: { svg, w, h } in px, names at about 15px.
  // level («ترتيب»): 0 the people in wide rows, 1 gathered for a wide screen, 2 for a tall one, 3 every family in a column.
  // level 'fit' (the default): the shape that shows the whole tree biggest in a box of fit.w x fit.h.
  // opt: { hideF, births, dead, dropF (women with nobody under them leave the drawing) } for the screen's «اعرض» switches
  function screenSVG(roots, level, fit, opt) {
    opt = opt || {};
    const keepF = HIDE_F, keepS = SHOW, keepC = SCREEN; SCREEN = true;
    HIDE_F = !!opt.hideF; SHOW = { b: opt.births !== false, dead: opt.dead ? 'on' : 'off', dropF: !!opt.dropF, moms: opt.moms !== false, wv: opt.wv !== false, hb: opt.hb !== false };
    try { return screenSVG0(roots, level, fit); } finally { HIDE_F = keepF; SHOW = keepS; SCREEN = keepC; }
  }
  function screenSVG0(roots, level, fit) {
    const rs = prep(roots), lv = level == null ? 1 : level;
    let L;
    const keep = ORIENT; ORIENT = null;
    if (lv === 'fit') {
      const k = 6000 / Math.max(1, fit.w), bx = { w: fit.w * k, h: fit.h * k };  // big box: only the shape counts, not the name cap
      L = best(rs, { land: bx, port: bx }).L;
    } else if (lv === 1) L = best(rs, { land: { w: 1400, h: 900 }, port: { w: 1400, h: 900 } }).L;
    else if (lv === 2) L = best(rs, { land: { w: 700, h: 1400 }, port: { w: 700, h: 1400 } }).L;
    else { allGroups(rs).forEach(g => { g.stack = lv === 3 && g.kids.length >= 2; }); L = layoutRoots(rs); }
    ORIENT = keep;
    const s = 1.5, pad = 24;
    const out = [];
    rs.forEach(r => drawNode(r, out));
    const w = Math.ceil(L.W * s + pad * 2), h = Math.ceil(L.H * s + pad * 2);
    return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family='${FONT}, sans-serif'><g transform="translate(${pad},${pad}) scale(${s})">${out.join('')}</g></svg>` };
  }
  function pagesOf(tree, famName) { return treePages(Object.assign({}, tree, { roots: prep(tree.roots) }), famName); }

  window.BOOKDRAW = { setHideF, setShow, setOrient, pagesOf, treeSVG, screenSVG, lifeLine, C, PAGE, tw, esc, BASE };
})();
