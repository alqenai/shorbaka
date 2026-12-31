/* شرباكة: the family book (/q/) as A4 PDF pages, made in the browser: one family, or one tree.
   Pages as in the printed book: a cover, then each tree on its own page(s) (a big tree runs over several,
   «ذرية X»), with the book's title and the family on the top border, the collector and the site at the
   foot, and a QR in the corner that opens that tree on the site.
   Needs book-draw.js and vendor/qrcode-generator. Each page is drawn as SVG, painted on a canvas and
   kept as a JPEG; the PDF is those pictures, with a link over each QR. */
(function (root) {
  'use strict';
  var D = function () { return root.BOOKDRAW; };
  var esc = function (s) { return root.BOOKDRAW.esc(s); };
  var assets = null;

  function b64(buf) {
    var bin = '', bytes = new Uint8Array(buf), step = 0x8000;
    for (var i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(bin);
  }
  // The font (inside every page, so the picture has the right letters) and the marks.
  function load() {
    if (assets) return assets;
    var get = function (u, bin) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return bin ? r.arrayBuffer() : r.text(); }); };
    assets = Promise.all([
      get('/vendor/readex-pro/arabic.woff2', true), get('/vendor/readex-pro/latin.woff2', true),
      get('/brand/logo/svg/mark-for-light-bg.svg'), get('/brand/logo/svg/mark-for-dark-bg.svg'),
      get('/brand/logo/svg/wordmark-for-dark-bg.svg')
    ]).then(function (r) {
      var clean = function (s) { return s.replace(/<\?xml[^>]*>/, '').replace(/<title>.*?<\/title>/, ''); };
      return {
        css: '@font-face{font-family:"Readex Pro";src:url(data:font/woff2;base64,' + b64(r[0]) + ') format("woff2");unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFC,U+200C-200F;font-weight:200 800}' +
          '@font-face{font-family:"Readex Pro";src:url(data:font/woff2;base64,' + b64(r[1]) + ') format("woff2");font-weight:200 800}',
        light: clean(r[2]), dark: clean(r[3]), word: clean(r[4])
      };
    }, function (e) { assets = null; throw e; });
    return assets;
  }

  // today in Kuwait, «1 يناير 2027» (English digits)
  function printDate() {
    var M = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var d = new Date(Date.now() + 3 * 3600 * 1000);
    return d.getUTCDate() + ' ' + M[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  function qrSvg(url, x, y, size) {
    var q = root.qrcode(0, 'M');
    q.addData(url); q.make();
    var n = q.getModuleCount(), m = size / (n + 2), d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (x + (c + 1) * m).toFixed(2) + ',' + (y + (r + 1) * m).toFixed(2) + 'h' + m.toFixed(2) + 'v' + m.toFixed(2) + 'h-' + m.toFixed(2) + 'z';
    return '<rect x="' + x + '" y="' + y + '" width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#0E2A47"/>';
  }
  function para(text, x, y, width, size, color, lh) {
    var R = D(), words = String(text).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (R.tw(t, size, 400) > width && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return { svg: lines.map(function (l, i) { return '<text x="' + x + '" y="' + (y + i * size * lh) + '" font-size="' + size + '" fill="' + color + '" text-anchor="start" direction="rtl">' + esc(l) + '</text>'; }).join(''), h: lines.length * size * lh };
  }

  /* The pages: [{ o: 'land'|'port', body: svg inside, link: { rect, uri } | null }].
     book: { meta: { title, byline }, trees }, trees: the trees to print (one family, or one), opts.url(tree) → the link. */
  function compose(book, trees, opts, A) {
    var R = D(), C = R.C, meta = book.meta || {}, out = [];
    var title = meta.title || '', by = meta.byline || '';
    var fam = trees[0] ? trees[0].fam : '';
    var famOf = function (f) { return (/^صفحات/.test(f) ? '' : 'عائلة ') + f; }, famLine = opts.all ? title : famOf(fam);
    // cover
    (function () {
      var o = opts.orient === 'port' ? 'port' : 'land', P = R.PAGE[o], dy = (P.h - 595) / 2;
      out.push({ o: o, link: null, body: '<rect width="' + P.w + '" height="' + P.h + '" fill="' + C.navy + '"/>' +
        '<rect x="20" y="20" width="' + (P.w - 40) + '" height="' + (P.h - 40) + '" rx="16" fill="none" stroke="#E9C46A" stroke-opacity="0.45" stroke-width="1.2"/>' +
        '<g transform="translate(0,' + dy + ')">' +
        '<g transform="translate(' + (P.w / 2 - 40) + ',150)">' + A.dark.replace('<svg ', '<svg width="80" height="50" ') + '</g>' +
        (opts.all ? '' : '<text x="' + P.w / 2 + '" y="236" font-size="15" font-weight="500" fill="#E9C46A" text-anchor="middle" direction="rtl">' + esc(title) + '</text>') +
        '<text x="' + P.w / 2 + '" y="300" font-size="' + (o === 'port' ? 36 : 44) + '" font-weight="700" fill="#F4EFE6" text-anchor="middle" direction="rtl">' + esc(famLine) + '</text>' +
        (by ? '<text x="' + P.w / 2 + '" y="338" font-size="12" fill="#9DB2C8" text-anchor="middle" direction="rtl">المصدر: ' + esc(by) + '</text>' : '') +
        '<text x="' + P.w / 2 + '" y="' + (by ? 360 : 338) + '" font-size="10" fill="#7F96AE" text-anchor="middle" direction="rtl">تاريخ الطباعة: ' + printDate() + '</text>' +
        '</g>' +
        (meta.founder ? '<text x="' + P.w / 2 + '" y="' + (P.h - 118) + '" font-size="10.5" font-weight="600" fill="#E9C46A" text-anchor="middle" direction="rtl">مؤسس موقع شرباكة: ' + esc(meta.founder) + '</text>' : '') +
        '<text x="' + P.w / 2 + '" y="' + (P.h - 100) + '" font-size="10" fill="#9DB2C8" text-anchor="middle" direction="rtl">التعديلات والإضافات والتنسيق وإعادة الرسم تمت عن طريق موقع شرباكة بموافقة المشرفين</text>' +
        '<g transform="translate(' + (P.w / 2 - 50) + ',' + (P.h - 88) + ')">' + A.word.replace('<svg ', '<svg width="100" height="27" ') + '</g>' +
        '<text x="' + P.w / 2 + '" y="' + (P.h - 44) + '" font-size="9" fill="#9DB2C8" text-anchor="middle">shorbaka.com</text>' });
    })();

    var pages = [];
    trees.forEach(function (t) { R.pagesOf(t, t.fam).forEach(function (p) { p.src = t; pages.push(p); }); });
    var first = 2;
    pages.forEach(function (p, i) { p.no = first + i; });
    var stubPage = {};
    pages.forEach(function (p) { if (p.cont) stubPage[p.cont.stubOf] = p.no; });
    var fix = function (s) { return String(s).replace(/\{(s\d+)\}/g, function (m, id) { return stubPage[id] || '؟'; }); };
    var walkFix = function (n) { if (n.stubText) n.stubText = fix(n.stubText); n.groups.forEach(function (g) { g.kids.forEach(walkFix); }); };
    pages.forEach(function (p) { p.roots.forEach(walkFix); });

    function frame(P, no, src, url, srcShort, famLine) {
      var g = '<rect x="20" y="20" width="' + (P.w - 40) + '" height="' + (P.h - 40) + '" rx="16" fill="none" stroke="' + C.frame + '" stroke-width="1.2"/>';
      var bt = title, bw = R.tw(bt, 9.5, 700);
      g += '<rect x="' + (P.w - 58 - bw - 24) + '" y="11" width="' + (bw + 34) + '" height="18" fill="#fff"/>' +
        '<g transform="translate(' + (P.w - 76) + ',14)">' + A.light.replace('<svg ', '<svg width="17" height="11" ') + '</g>' +
        '<text x="' + (P.w - 80) + '" y="24" font-size="9.5" font-weight="700" fill="' + C.navy + '" text-anchor="start" direction="rtl">' + esc(bt) + '</text>';
      var fw = R.tw(famLine, 9.5, 600);
      g += '<rect x="50" y="11" width="' + (fw + 30) + '" height="18" fill="#fff"/>' +
        '<rect x="56" y="12" width="' + (fw + 18) + '" height="16" rx="8" fill="' + C.pill + '" stroke="' + C.gold + '" stroke-width="0.9"/>' +
        '<text x="' + (65 + fw) + '" y="23.6" font-size="9.5" font-weight="600" fill="' + C.navy + '" text-anchor="start" direction="rtl">' + esc(famLine) + '</text>';
      // the right corner: the source (with the page in the original), then how the book is kept
      var up = 6, cy = P.h - 47 - up, narrow = P.w < 700, pd = 'تاريخ الطباعة: ' + printDate(), sh = narrow ? 5.5 : 0;  // a narrow page: the date goes under the right lines
      var c1 = 'المصدر: ', c2 = 'التعديلات والإضافات والتنسيق وإعادة الرسم تمت عن طريق موقع شرباكة بموافقة المشرفين';
      var s1 = src ? ' · ' + (srcShort || src) : '';
      var rw = Math.max(R.tw(c1 + (by || ''), 8.2, 600) + R.tw(s1, 7.5, 400), R.tw(c2, 7.4, 500));
      if (by || s1) g += '<text x="' + (P.w - 40) + '" y="' + (cy - 3 - sh) + '" font-size="8.2" fill="' + C.soft + '" text-anchor="start" direction="rtl">' + (by ? c1 + '<tspan font-weight="600" fill="' + C.gold + '">' + esc(by) + '</tspan>' : '') + '<tspan font-size="7.5">' + esc(by ? s1 : s1.replace(/^ · /, '')) + '</tspan></text>';
      g += '<text x="' + (P.w - 40) + '" y="' + (cy + 9.5 - sh) + '" font-size="7.4" font-weight="500" fill="' + C.navy + '" text-anchor="start" direction="rtl">' + c2 + '</text>';
      if (narrow) g += '<text x="' + (P.w - 40) + '" y="' + (cy + 20.5 - sh) + '" font-size="7.2" fill="' + C.soft + '" text-anchor="start" direction="rtl">' + pd + '</text>';
      // the left corner: one card with the QR, what it is for, and the mark + site; then the page number
      var L = 40;
      if (url) {
        var q1 = 'امسح الكود لزيارة صفحة الشجرة', q2 = 'للتعديل أو الإضافة', q3 = 'shorbaka.com';
        var tw1 = Math.max(R.tw(q1, 8, 700), R.tw(q2, 7.2, 500), 18 + 4 + R.tw(q3, 7.8, 600)), cw = 5 + 38 + 9 + tw1 + 10, tx = 40 + cw - 10, top = P.h - 70 - up;
        g += '<rect x="40" y="' + top + '" width="' + cw + '" height="46" rx="9" fill="#FAF6EE" stroke="' + C.gold + '" stroke-width="0.8"/>' +
          '<rect x="44" y="' + (top + 4) + '" width="38" height="38" rx="4" fill="#fff"/>' + qrSvg(url, 44.5, top + 4.5, 37) +
          '<text x="' + tx + '" y="' + (top + 16) + '" font-size="8" font-weight="700" fill="' + C.navy + '" text-anchor="start" direction="rtl">' + q1 + '</text>' +
          '<text x="' + tx + '" y="' + (top + 26.5) + '" font-size="7.2" font-weight="500" fill="' + C.gold + '" text-anchor="start" direction="rtl">' + q2 + '</text>' +
          '<text x="' + tx + '" y="' + (top + 39) + '" font-size="7.8" font-weight="600" fill="' + C.slate + '" text-anchor="end" direction="ltr">' + q3 + '</text>' +
          '<g transform="translate(' + (tx - R.tw(q3, 7.8, 600) - 22) + ',' + (top + 30) + ')">' + A.light.replace('<svg ', '<svg width="18" height="12" ') + '</g>';
        L = 40 + cw + 14;
      } else {
        g += '<g transform="translate(' + (L + 26) + ',' + (cy - 6.5) + ')">' + A.light.replace('<svg ', '<svg width="20" height="13" ') + '</g>';
      }
      g += '<text x="' + L + '" y="' + (cy + 3) + '" font-size="9" font-weight="600" fill="' + C.navy + '" text-anchor="start" direction="ltr">' + no + '</text>';
      // the print date, beside the page number
      var dig = String(no).length * 5.4;
      if (!narrow) g += '<line x1="' + (L + dig + 7) + '" y1="' + (cy - 5) + '" x2="' + (L + dig + 7) + '" y2="' + (cy + 5) + '" stroke="' + C.frame + '" stroke-width="1"/>' +
        '<text x="' + (L + dig + 14 + R.tw(pd, 7.5, 400)) + '" y="' + (cy + 2.6) + '" font-size="7.5" fill="' + C.soft + '" text-anchor="start" direction="rtl">' + pd + '</text>';
      return g;
    }

    pages.forEach(function (p) {
      var t = p.src;
      var notes = (!p.cont && !opts.hideF && t.notes && t.notes.length) ? t.notes.map(function (n) { var hw = n.charAt(0) === '✍'; return { hw: hw, t: hw ? n.slice(1).trim() + ' (بخط اليد)' : n }; }) : [];
      var tv = R.treeSVG(p, notes.length ? function (pw) { return notes.reduce(function (a, r) { return a + para(r.t, 0, 0, pw - 90, 8.3, '#000', 1.45).h; }, 0) + 22; } : null);
      var P = R.PAGE[tv.o];
      var head = (function (famLine) { return p.cont ? (p.cont.name ? 'ذرية ' + p.cont.name : 'تكملة') : (p.roots.length === 1 && p.roots[0].name ? p.roots[0].name : famLine); })(famOf(t.fam));
      var src = t.src ? 'الصفحة ' + t.src + ' في الملف الأصلي' + (t.label ? ' ' + t.label : '') : '';
      var url = opts.url ? opts.url(t) : null;
      var famLine = famOf(t.fam);
      var body = frame(P, p.no, src, url, t.src && t.label ? 'الصفحة ' + t.src + ' في الملف الأصلي' : '', famLine) +
        '<text x="' + P.w / 2 + '" y="' + (p.cont ? 58 : 64) + '" font-size="17" font-weight="700" fill="' + C.navy + '" text-anchor="middle" direction="rtl">' + esc(head) + '</text>' +
        (p.cont ? '<text x="' + P.w / 2 + '" y="77" font-size="9.5" font-weight="500" fill="' + C.gold + '" text-anchor="middle" direction="rtl">' + esc('تكملة من شجرة ' + (p.roots[0] && opts.hideF && t.roots[0] && t.roots[0].g === 'f' ? famLine : (t.roots[0] ? t.roots[0].name : ''))) + '</text>' : '') + tv.body;
      if (notes.length) {
        var hs = notes.map(function (r) { return para(r.t, 0, 0, P.w - 90, 8.3, '#000', 1.45).h; });
        var y = P.h - 84 - hs.reduce(function (a, h) { return a + h; }, 0) + 8.3;
        notes.forEach(function (r, i) { body += para(r.t, P.w - 40, y, P.w - 90, 8.3, r.hw ? C.gold : C.slate, 1.45).svg; y += hs[i]; });
      }
      out.push({ o: tv.o, body: body, link: url ? { rect: [44, 34, 82, 72], uri: url } : null });  // link: over the QR, in points from the bottom
    });
    return out;
  }

  // One page as a JPEG: { bytes, w, h } (px at scale k).
  function paint(pg, A, k) {
    var P = D().PAGE[pg.o];
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + P.w * k + '" height="' + P.h * k + '" viewBox="0 0 ' + P.w + ' ' + P.h + '" font-family="Readex Pro"><style>' + A.css + '</style><rect width="100%" height="100%" fill="#fff"/>' + pg.body + '</svg>';
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = function () {
        var cv = document.createElement('canvas');
        cv.width = Math.round(P.w * k); cv.height = Math.round(P.h * k);
        var cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        // Safari paints an SVG's fonts a moment late: give it a frame before reading the canvas
        cx.drawImage(img, 0, 0, cv.width, cv.height);
        setTimeout(function () {
          cx.drawImage(img, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url);
          cv.toBlob(function (b) {
            if (!b) return reject(new Error('jpeg'));
            b.arrayBuffer().then(function (ab) { resolve({ bytes: new Uint8Array(ab), w: cv.width, h: cv.height }); });
          }, 'image/jpeg', 0.86);
        }, 30);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('page')); };
      img.src = url;
    });
  }

  // Many pages, each a picture, with links: pages [{ o, jpeg: { bytes, w, h }, link }].
  function pdfOf(pages, title) {
    var enc = new TextEncoder(), parts = [], at = 0, offs = [];
    var put = function (x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); at += b.length; };
    var obj = function (n, body) { offs[n] = at; put(n + ' 0 obj\n' + body + '\nendobj\n'); };
    var text = function (t) { var h = 'FEFF'; for (var i = 0; i < t.length; i++) h += ('000' + t.charCodeAt(i).toString(16).toUpperCase()).slice(-4); return '<' + h + '>'; };
    var num = function (v) { return String(Math.round(v * 100) / 100); };
    put('%PDF-1.4\n'); put(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    // 1 catalog, 2 pages, then 4 objects per page (page, image, content, link), then info
    var n = 3, kids = [], plan = pages.map(function (p) { var o = { page: n, img: n + 1, cont: n + 2, link: n + 3 }; n += 4; kids.push(o.page + ' 0 R'); return o; });
    var info = n;
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pages.length + ' >>');
    pages.forEach(function (p, i) {
      var o = plan[i], P = D().PAGE[p.o];
      obj(o.page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + P.w + ' ' + P.h + '] /Resources << /XObject << /Im0 ' + o.img + ' 0 R >> >> /Contents ' + o.cont + ' 0 R' + (p.link ? ' /Annots [' + o.link + ' 0 R]' : '') + ' >>');
      offs[o.img] = at;
      put(o.img + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.jpeg.w + ' /Height ' + p.jpeg.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.bytes.length + ' >>\nstream\n');
      put(p.jpeg.bytes); put('\nendstream\nendobj\n');
      var draw = 'q ' + P.w + ' 0 0 ' + P.h + ' 0 0 cm /Im0 Do Q';
      obj(o.cont, '<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream');
      // link.rect in PDF points, counted from the bottom-left
      obj(o.link, p.link ? '<< /Type /Annot /Subtype /Link /Rect [' + p.link.rect.map(num).join(' ') + '] /Border [0 0 0] /A << /S /URI /URI (' + p.link.uri + ') >> >>' : 'null');
    });
    obj(info, '<< /Title ' + text(title) + ' /Creator (shorbaka.com) /Producer (shorbaka.com) >>');
    var xref = at;
    put('xref\n0 ' + (info + 1) + '\n0000000000 65535 f \n' + offs.slice(1, info + 1).map(function (o) { return ('000000000' + o).slice(-10) + ' 00000 n \n'; }).join(''));
    put('trailer\n<< /Size ' + (info + 1) + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }

  /* make(book, trees, { url(tree), progress(done, all), orient: 'land' | 'port' | null, hideF }) → Promise<Blob>. */
  function make(book, trees, opts) {
    opts = opts || {};
    return load().then(function (A) {
      return document.fonts.load('600 10px "Readex Pro"').then(function () { return A; });
    }).then(function (A) {
      root.BOOKDRAW.setOrient(opts.orient); root.BOOKDRAW.setHideF(opts.hideF);
      var pages;
      try { pages = compose(book, trees, opts, A); } finally { root.BOOKDRAW.setOrient(null); root.BOOKDRAW.setHideF(false); }
      var done = [], i = 0;
      var next = function () {
        if (i >= pages.length) return Promise.resolve();
        var p = pages[i++];
        return paint(p, A, 2).then(function (j) {
          done.push({ o: p.o, jpeg: j, link: p.link });
          if (opts.progress) opts.progress(done.length, pages.length);
          return next();
        });
      };
      return next().then(function () { return pdfOf(done, (book.meta && book.meta.title || '') + (opts.all ? '' : ' · ' + (trees[0] ? trees[0].fam : ''))); });
    });
  }

  root.BOOKPDF = { make: make, compose: compose, load: load };
})(window);
