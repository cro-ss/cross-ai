/* Rules engine: Shopify product CSV pre-import check. Pure functions, no DOM, no network.
   A CSV structure scanner lives here because a linter needs physical line numbers and the exact raw text. */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- bytes -> text
  function decode(buf) {
    var u = new Uint8Array(buf), issues = [];
    if ((u[0] === 0xff && u[1] === 0xfe) || (u[0] === 0xfe && u[1] === 0xff)) {
      issues.push(issue('reject', 1, '', 'The file is UTF-16, not UTF-8. The fixed file is saved as UTF-8.'));
      return { text: new TextDecoder(u[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(u), issues: issues };
    }
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(u), issues: issues }; } catch (e) { /* not UTF-8 */ }
    var strict = new TextDecoder('utf-8', { fatal: true }), loose = new TextDecoder('windows-1252'), start = 0, line = 1, i, bad = 0;
    for (i = 0; i <= u.length; i++) {
      if (i === u.length || u[i] === 10) {
        var part = u.subarray(start, i);
        try { strict.decode(part); } catch (e2) {
          bad++;
          if (bad <= 8) issues.push(issue('reject', line, '', 'Not UTF-8. Shopify reports this as "Illegal quoting". Check the accented letters and symbols in this line.', clip(loose.decode(part).replace(/\r$/, ''))));
        }
        start = i + 1; line++;
      }
    }
    if (bad > 8) issues.push(issue('reject', 0, '', (bad - 8) + ' more lines are not UTF-8.'));
    return { text: loose.decode(u), issues: issues };
  }

  function issue(sev, line, col, msg, text) { return { sev: sev, line: line, col: col || '', msg: msg, text: text || '' }; }
  function clip(s, at) {
    s = String(s);
    if (s.length <= 140) return s;
    var a = Math.max(0, (at || 0) - 60);
    return (a ? '…' : '') + s.slice(a, a + 130) + '…';
  }

  // ---------------------------------------------------------------- CSV structure
  function sniff(text) {
    var head = '', q = false, i, c, n = { ',': 0, ';': 0, '\t': 0 };
    for (i = 0; i < text.length && i < 20000; i++) {
      c = text[i];
      if (c === '"') q = !q;
      else if (!q && (c === '\n' || c === '\r')) { if (head.trim()) break; }
      else if (!q && n[c] !== undefined) n[c]++;
      head += c;
    }
    return n[';'] > n[','] && n[';'] >= n['\t'] ? ';' : n['\t'] > n[','] ? '\t' : ',';
  }

  function parseCSV(text) {
    text = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var sep = sniff(text), lines = text.split(/\r\n|\n|\r/), rec = [], records = [], issues = [], cell = '', inq = false, wasq = false;
    var line = 1, col = 0, start = 1, qLine = 0, qCol = 0, fatal = false, seen = {}, badQuotes = 0, i, c, nx;
    function stray(msg) {
      if (seen[line + msg]) return;
      seen[line + msg] = 1;
      if (++badQuotes <= 12) issues.push(issue('reject', line, '', msg, clip(lines[line - 1], col)));
    }
    function endCell() { rec.push(cell); cell = ''; wasq = false; }
    function endRec() { endCell(); records.push({ line: start, cells: rec }); rec = []; }
    for (i = 0; i < text.length; i++) {
      c = text[i]; nx = text[i + 1]; col++;
      if (inq) {
        if (c === '"') {
          if (nx === '"') { cell += '"'; i++; col++; }
          else if (nx === undefined || nx === sep || nx === '\n' || nx === '\r') { inq = false; wasq = true; }
          else { cell += '"'; stray('Illegal quoting: a single quote mark inside a quoted cell. Write it twice ("").'); }
        } else {
          cell += c;
          if (c === '\n' || (c === '\r' && nx !== '\n')) { line++; col = 0; }
        }
      } else if (c === '"') {
        if (cell.trim() === '' && !wasq) {
          if (cell !== '') stray('Illegal quoting: a space before the opening quote mark.');
          cell = ''; inq = true; qLine = line; qCol = col;
        } else { cell += c; stray('Illegal quoting: a quote mark in a cell that is not wrapped in quotes (for example 12" for inches).'); }
      } else if (c === sep) endCell();
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && nx === '\n') i++;
        endRec(); line++; col = 0; start = line;
      } else cell += c;
    }
    if (inq) {
      fatal = true;
      issues.push(issue('reject', qLine, '', 'Illegal quoting: a quote mark opens here and never closes. Fix it by hand, then check again.', clip(lines[qLine - 1], qCol)));
    }
    if (cell !== '' || rec.length || wasq) endRec();
    if (badQuotes > 12) issues.push(issue('reject', 0, '', (badQuotes - 12) + ' more lines have quoting errors.'));
    lines.forEach(function (l, k) {
      if (/(^|[,;\t])\s*[\u201C\u201D][^,;\t]*[\u201C\u201D]\s*($|[,;\t])/.test(l) && issues.length < 40)
        issues.push(issue('warn', k + 1, '', 'Curly quote marks around a cell. CSV needs straight quotes (").', clip(l)));
    });
    return { sep: sep, records: records, issues: issues, fatal: fatal };
  }

  function toCSV(rows) {
    return rows.map(function (r) {
      return r.map(function (v) {
        v = v == null ? '' : String(v);
        return /[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(',');
    }).join('\n') + '\n';
  }

  // ---------------------------------------------------------------- columns
  var ALIAS = {
    title: ['title'], handle: ['url handle', 'handle'], body: ['description', 'body (html)'], vendor: ['vendor'], category: ['product category'],
    type: ['type'], tags: ['tags'], collection: ['collection', 'category'], published: ['published on online store', 'published'], status: ['status'],
    sku: ['sku', 'variant sku'], barcode: ['barcodes', 'barcode', 'variant barcode', 'variant barcodes'],
    o1n: ['option1 name'], o1v: ['option1 value'], o1l: ['option1 linkedto', 'option1 linked to'],
    o2n: ['option2 name'], o2v: ['option2 value'], o2l: ['option2 linkedto', 'option2 linked to'],
    o3n: ['option3 name'], o3v: ['option3 value'], o3l: ['option3 linkedto', 'option3 linked to'],
    price: ['price', 'variant price'], compare: ['compare-at price', 'variant compare at price'], cost: ['cost per item'],
    tax: ['charge tax', 'variant taxable'], taxcode: ['tax code', 'variant tax code'],
    tracker: ['inventory tracker', 'variant inventory tracker'], qty: ['inventory quantity', 'variant inventory qty'],
    policy: ['continue selling when out of stock', 'variant inventory policy'],
    grams: ['weight value (grams)', 'variant grams'], wunit: ['weight unit for display', 'variant weight unit'],
    ship: ['requires shipping', 'variant requires shipping'], fulfil: ['fulfillment service', 'variant fulfillment service'],
    image: ['product image url', 'image src'], imgpos: ['image position'], imgalt: ['image alt text'], vimage: ['variant image url', 'variant image'],
    gift: ['gift card'], seot: ['seo title'], seod: ['seo description'],
    plen: ['packed product length'], pwid: ['packed product width'], phei: ['packed product height'], punit: ['packed product dimension unit']
  };
  var NAME = {}; Object.keys(ALIAS).forEach(function (k) { ALIAS[k].forEach(function (a) { NAME[a] = k; }); });
  var OTHER = /product\.metafields\.|^google shopping \/|^(included|price|compare[- ]at price) \/|^unit price /i;
  var DEPENDENT = ['sku', 'barcode', 'price', 'compare', 'cost', 'tax', 'tracker', 'qty', 'policy', 'grams', 'wunit', 'ship', 'fulfil', 'vimage'];
  var LABEL = { title: 'Title', handle: 'URL handle', body: 'Description', vendor: 'Vendor', category: 'Product category', type: 'Type', tags: 'Tags', published: 'Published', status: 'Status', sku: 'SKU', barcode: 'Barcodes', price: 'Price', compare: 'Compare-at price', cost: 'Cost per item', tracker: 'Inventory tracker', qty: 'Inventory quantity', policy: 'Continue selling when out of stock', grams: 'Weight (grams)', seot: 'SEO title', seod: 'SEO description', o1n: 'Option1 name', o1v: 'Option1 value' };

  function slug(s) {
    return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`"]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  }

  // Table -> products. records[0] is the header row.
  function model(records) {
    var head = (records[0] || { cells: [] }).cells.map(function (h) { return String(h).trim(); });
    var has = {}, dup = [], unknown = [], rows = [], order = [], by = {};
    head.forEach(function (h, i) {
      var k = NAME[h.toLowerCase().replace(/\s+/g, ' ')];
      if (k) { if (has[k] !== undefined) dup.push(h); else has[k] = i; }
      else if (h && !OTHER.test(h)) unknown.push(h);
    });
    records.slice(1).forEach(function (r) {
      if (!r.cells.some(function (c) { return String(c).trim() !== ''; })) return;
      var o = { line: r.line, n: r.cells.length, extra: r.cells.slice(head.length).some(function (c) { return String(c).trim() !== ''; }) };
      Object.keys(has).forEach(function (k) { o[k] = String(r.cells[has[k]] == null ? '' : r.cells[has[k]]).trim(); });
      o.rawHandle = has.handle === undefined ? '' : String(r.cells[has.handle] || '');
      o.key = has.handle !== undefined ? o.handle.toLowerCase() : slug(o.title);
      rows.push(o);
    });
    var prev = null;
    rows.forEach(function (o) {
      var key = o.key || (has.handle === undefined && prev ? prev : '');
      if (!key) key = '#line' + o.line;
      var p = by[key];
      if (!p) { p = by[key] = { key: key, rows: [], split: false }; order.push(p); }
      else if (prev !== key) p.split = true;
      p.rows.push(o); prev = key;
    });
    order.forEach(function (p) {
      var f = p.rows[0];
      p.title = f.title || '';
      p.names = [f.o1n || '', f.o2n || '', f.o3n || ''];
      p.variants = p.rows.filter(function (r, i) {
        return i === 0 || ['o1v', 'o2v', 'o3v', 'sku', 'price', 'grams', 'qty'].some(function (k) { return r[k]; });
      });
      p.variants.forEach(function (v) { v.combo = [v.o1v || '', v.o2v || '', v.o3v || ''].join(' / ').replace(/( \/ )+$/, ''); });
      p.isDefault = p.variants.length === 1 && /^(default title)?$/i.test(p.variants[0].combo);
    });
    return { head: head, has: has, dup: dup, unknown: unknown, rows: rows, products: order, by: by };
  }

  // ---------------------------------------------------------------- numbers
  function money(v) {
    var s = String(v).trim();
    if (s === '') return { state: 'blank' };
    if (/^\d+(\.\d+)?$/.test(s)) return { state: 'ok', n: +s, three: /\.\d{3}$/.test(s) };
    var t = s.replace(/^(USD|EUR|GBP|CAD|AUD|US\$|CA\$|A\$)\s*|\s*(USD|EUR|GBP|CAD|AUD)$/gi, '').replace(/[$€£¥\s\u00A0]/g, '');
    if (/^-/.test(t) || /^\(.*\)$/.test(t)) return { state: 'negative' };
    var f = null;
    if (/^\d+(\.\d+)?$/.test(t)) f = t;
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) f = t.replace(/,/g, '');
    else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) f = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d+,\d{1,2}$/.test(t)) f = t.replace(',', '.');
    return f === null ? { state: 'bad' } : { state: 'fixable', fixed: f, n: +f };
  }
  var BOOL = { yes: 'true', y: 'true', '1': 'true', no: 'false', n: 'false', '0': 'false' };

  // ---------------------------------------------------------------- single-file checks
  function check(m) {
    var out = [], h = m.has, cap = {}, extraKinds = 0;
    function add(sev, line, col, msg, kind) {
      var k = kind || (col + msg.slice(0, 30));
      cap[k] = (cap[k] || 0) + 1;
      if (cap[k] <= 6) out.push(issue(sev, line, col, msg));
      else extraKinds++;
    }
    if (!m.head.length || !m.rows.length) { out.push(issue('reject', 1, '', 'No data rows found. The first line must be the headers, followed by at least one product.')); return out; }
    if (h.title === undefined) add('reject', 1, 'Title', 'Missing column "Title". Shopify requires it.');
    m.dup.forEach(function (d) { add('reject', 1, d, 'Column "' + d + '" appears twice (or under its old and new name). Keep one.'); });
    var codes = m.head.map(function (x) { return x.toLowerCase(); });
    if (codes.indexOf('barcode') > -1 && codes.indexOf('barcodes') > -1) add('reject', 1, 'Barcodes', 'A file with both "Barcode" and "Barcodes" fails to import.');
    if (codes.some(function (x) { return /^option[4-9] /.test(x); })) add('reject', 1, 'Option4', 'A product can have up to 3 options.');
    if (m.unknown.length) add('warn', 1, '', 'Headers not on Shopify\'s column list, check the spelling: ' + m.unknown.slice(0, 8).map(function (u) { return '"' + u + '"'; }).join(', ') + (m.unknown.length > 8 ? '…' : '') + '.');
    var multi = m.products.some(function (p) { return p.variants.length > 1; });
    if (h.handle === undefined) add(multi || DEPENDENT.some(function (k) { return h[k] !== undefined; }) ? 'warn' : 'info', 1, 'URL handle', 'No "URL handle" column. It is needed for variants and to update existing products.');
    var dep = DEPENDENT.filter(function (k) { return h[k] !== undefined; });
    if (dep.length && (h.o1n === undefined || h.o1v === undefined))
      add('destroy', 1, 'Option1', 'Variant data (' + dep.slice(0, 4).map(function (k) { return LABEL[k] || k; }).join(', ') + ') without both "Option1 name" and "Option1 value": the import fails, or on overwrite existing variants are deleted and replaced by one default variant.');

    var skus = {};
    m.products.forEach(function (p) {
      var f = p.rows[0], line = f.line;
      if (h.handle !== undefined) {
        if (!f.handle) add(f.title ? 'info' : 'reject', line, 'URL handle', f.title ? 'Blank handle: Shopify builds it from the title.' : 'Line has no handle and no title.');
        else if (/\s/.test(f.handle)) add('reject', line, 'URL handle', 'Handle "' + f.handle + '" contains spaces. Use letters, numbers and dashes.');
        else if (!/^[\p{L}\p{M}\p{N}-]+$/u.test(f.handle)) add('warn', line, 'URL handle', 'Handle "' + f.handle + '" has characters other than letters, numbers and dashes.');
      }
      if (h.title !== undefined && !f.title && f.handle) add('reject', line, 'Title', 'First line of "' + f.handle + '" has no title ("Ignored line … did not contain product data"). Put the title here, or sort so the titled line comes first.');
      p.rows.slice(1).forEach(function (r) {
        if (r.title && f.title && r.title !== f.title) add('reject', r.line, 'Title', 'Handle "' + p.key + '" already used on line ' + line + ' with the title "' + f.title + '". Two products cannot share a handle.');
      });
      if (p.split) add('warn', line, 'URL handle', 'Rows for "' + p.key + '" are not next to each other. Keep all lines of one product together.');
      if (h.status !== undefined && f.title) {
        if (!f.status) add('reject', line, 'Status', 'Status is blank. If the column is present it needs active, draft or archived.');
        else if (!/^(active|draft|archived)$/i.test(f.status)) add('reject', line, 'Status', 'Status "' + f.status + '" is not active, draft or archived.');
      }
      if (f.tags && f.tags.split(',').length > 250) add('reject', line, 'Tags', 'More than 250 tags.');
      if (f.seot && f.seot.length > 70) add('warn', line, 'SEO title', 'SEO title has ' + f.seot.length + ' characters (limit 70).');
      if (f.seod && f.seod.length > 320) add('warn', line, 'SEO description', 'SEO description has ' + f.seod.length + ' characters (limit 320).');
      if (f.collection && f.collection.length > 255) add('reject', line, 'Collection', 'Collection name is longer than 255 characters.');
      if (p.rows.filter(function (r) { return r.image; }).length > 250) add('reject', line, 'Product image URL', 'More than 250 images for one product.');

      // options
      if (h.o1n !== undefined && h.o1v !== undefined) {
        var combos = {};
        if (p.variants.length > 1 && !p.names[0]) add('reject', line, 'Option1 name', '"' + p.key + '" has ' + p.variants.length + ' variant lines but no Option1 name on its first line.');
        p.variants.forEach(function (v) {
          [1, 2, 3].forEach(function (n) {
            var val = v['o' + n + 'v'], name = p.names[n - 1];
            if (val && !name) add('reject', v.line, 'Option' + n + ' value', 'Value "' + val + '" but the first line of this product has no Option' + n + ' name.');
            if (name && !val && (p.variants.length > 1 || h.price !== undefined)) add('reject', v.line, 'Option' + n + ' value', 'Option' + n + ' "' + name + '" has no value on this line.');
          });
          var ck = v.combo.toLowerCase();
          if (p.names[0] && combos[ck] !== undefined) add('reject', v.line, 'Option1 value', 'Options are not unique: "' + (v.combo || '(blank)') + '" is already on line ' + combos[ck] + '.');
          else combos[ck] = v.line;
        });
      }
      p.variants.forEach(function (v) {
        if (h.price !== undefined && v.price === '') add('reject', v.line, 'Price', 'Price can\'t be blank on a variant line.');
        if (h.sku !== undefined && v.sku) { var k = v.sku.toLowerCase(); if (skus[k]) add('warn', v.line, 'SKU', 'SKU "' + v.sku + '" is also on line ' + skus[k] + '.'); else skus[k] = v.line; }
      });
    });

    m.rows.forEach(function (r) {
      var l = r.line;
      if (r.extra) add('reject', l, '', 'This line has more cells than the header row: a comma or quote mark is probably misplaced.');
      else if (r.n < m.head.length) add('warn', l, '', 'This line has ' + r.n + ' cells but the header row has ' + m.head.length + '.');
      ['price', 'compare', 'cost'].forEach(function (k) {
        if (!r[k]) return;
        var x = money(r[k]);
        if (x.state === 'fixable') add('reject', l, LABEL[k], '"' + r[k] + '" must be a plain number such as ' + x.fixed + ' (no currency symbol or separators).');
        else if (x.state === 'bad') add('reject', l, LABEL[k], '"' + r[k] + '" is not a number.');
        else if (x.state === 'negative') add('reject', l, LABEL[k], '"' + r[k] + '" is negative.');
        else if (x.three) add('warn', l, LABEL[k], '"' + r[k] + '" has 3 decimals. If you meant thousands, remove the dot.');
      });
      var pr = money(r.price || ''), cp = money(r.compare || '');
      if (pr.n !== undefined && cp.n !== undefined && cp.n > 0 && cp.n <= pr.n) add('warn', l, 'Compare-at price', 'Compare-at price ' + r.compare + ' is not higher than price ' + r.price + ', so no sale price is shown.');
      [['published', 'Published'], ['tax', 'Charge tax'], ['ship', 'Requires shipping'], ['gift', 'Gift card']].forEach(function (b) {
        if (r[b[0]] && !/^(true|false)$/i.test(r[b[0]])) add('reject', l, b[1], '"' + r[b[0]] + '" must be true or false.');
      });
      if (/^true$/i.test(r.gift || '')) add('warn', l, 'Gift card', 'A CSV cannot create a gift card; create it in the Shopify admin.');
      if (r.tracker && !/^(shopify|shipwire|amazon_marketplace_web)$/i.test(r.tracker)) add('warn', l, 'Inventory tracker', '"' + r.tracker + '" is not shopify, shipwire, amazon_marketplace_web or blank.');
      if (r.policy && !/^(deny|continue)$/i.test(r.policy)) add('reject', l, LABEL.policy, 'Inventory policy "' + r.policy + '" must be deny or continue.');
      if (r.qty && !/^-?\d+$/.test(r.qty)) add('reject', l, 'Inventory quantity', 'Inventory quantity "' + r.qty + '" is not a whole number.');
      if (h.qty !== undefined && r.tracker && r.qty === '') add('reject', l, 'Inventory quantity', 'Inventory quantity can\'t be blank when stock is tracked.');
      if (r.grams && !/^\d+(\.0+)?$/.test(r.grams)) add('reject', l, 'Weight value (grams)', '"' + r.grams + '" must be grams as a whole number, without units.');
      if (r.wunit && !/^(g|kg|lb|oz)$/i.test(r.wunit)) add('warn', l, 'Weight unit', '"' + r.wunit + '" is not g, kg, lb or oz.');
      var packed = ['plen', 'pwid', 'phei', 'punit'].filter(function (k) { return r[k]; }).length;
      if (packed && packed < 4 && !/^false$/i.test(r.ship || '')) add('reject', l, 'Packed product', 'Fill in all four packed product columns or none.');
      ['image', 'vimage'].forEach(function (k) {
        var u = r[k]; if (!u) return;
        var col = k === 'image' ? 'Product image URL' : 'Variant image URL';
        if (!/^https?:\/\//i.test(u)) add('reject', l, col, '"' + clip(u).slice(0, 60) + '" is not a public web address (https://…).');
        else if (/\s/.test(u)) add('reject', l, col, 'Image address contains spaces.');
        else if (/_(thumb|small|medium)\.(jpe?g|png|gif|webp)(\?|$)/i.test(u)) add('warn', l, col, 'Image file name ends in _thumb, _small or _medium.');
      });
      if (r.imgpos && !/^[1-9]\d*$/.test(r.imgpos)) add('warn', l, 'Image position', 'Image position must be 1, 2, 3…');
      if (r.imgalt && r.imgalt.length > 512) add('reject', l, 'Image alt text', 'Alt text is longer than 512 characters.');
      ['sku', 'barcode'].forEach(function (k) {
        if (/^\d(\.\d+)?E\+\d+$/i.test(r[k] || '')) add('destroy', l, LABEL[k], '"' + r[k] + '" is scientific notation: a spreadsheet damaged a long number. Restore it from the original file.');
      });
    });
    var hidden = Object.keys(cap).reduce(function (s, k) { return s + Math.max(0, cap[k] - 6); }, 0);
    if (hidden) out.push(issue('info', 0, '', hidden + ' more lines repeat the problems listed above (first 6 of each kind shown).'));
    return out;
  }

  // ---------------------------------------------------------------- compare with current export
  function same(k, a, b) {
    if (k === 'price' || k === 'compare' || k === 'cost' || k === 'grams' || k === 'qty') {
      var x = money(a), y = money(b);
      if (x.n !== undefined && y.n !== undefined) return x.n === y.n;
    }
    if (k === 'status' || k === 'policy' || k === 'published' || k === 'tracker') return a.toLowerCase() === b.toLowerCase();
    return a.replace(/\r\n?/g, '\n').trim() === b.replace(/\r\n?/g, '\n').trim();
  }

  function compare(cur, nxt, overwrite) {
    var d = { deleted: [], reid: [], erased: [], prices: [], changes: [], created: [], dupes: [], skipped: [], images: [], untouched: 0, matched: 0, notes: [] };
    var titles = {}, skus = {};
    cur.products.forEach(function (p) {
      if (p.title) titles[p.title.toLowerCase()] = p.key;
      p.variants.forEach(function (v) { if (v.sku) skus[v.sku.toLowerCase()] = p.key; });
    });
    var hasOpt = nxt.has.o1n !== undefined && nxt.has.o1v !== undefined;
    var dep = DEPENDENT.some(function (k) { return nxt.has[k] !== undefined; });
    nxt.products.forEach(function (p) {
      var old = cur.by[p.key];
      if (!old) {
        d.created.push({ handle: p.key, title: p.title, n: p.variants.length });
        var twin = p.title && titles[p.title.toLowerCase()], why = twin ? 'same title' : '';
        if (!twin) p.variants.some(function (v) { twin = v.sku && skus[v.sku.toLowerCase()]; why = twin ? 'same SKU ' + v.sku : ''; return !!twin; });
        if (twin) d.dupes.push({ handle: p.key, like: twin, why: why });
        return;
      }
      if (!overwrite) { d.skipped.push(p.key); return; }
      d.matched++;
      var f = old.rows[0], g = p.rows[0];
      ['title', 'body', 'vendor', 'category', 'type', 'tags', 'published', 'status', 'seot', 'seod'].forEach(function (k) {
        if (nxt.has[k] === undefined || cur.has[k] === undefined) return;
        var a = f[k] || '', b = g[k] || '';
        if (same(k, a, b)) return;
        if (!b && a) d.erased.push({ handle: p.key, variant: '', field: LABEL[k], was: a });
        else d.changes.push({ handle: p.key, variant: '', field: LABEL[k], was: a, now: b });
      });
      if (nxt.has.image !== undefined && cur.has.image !== undefined) {
        var keep = {}; p.rows.forEach(function (r) { if (r.image) keep[r.image.split('?')[0]] = 1; });
        var lost = old.rows.filter(function (r) { return r.image && !keep[r.image.split('?')[0]]; }).length;
        if (lost) d.images.push({ handle: p.key, n: lost });
      }
      if (!hasOpt) {
        if (dep && !old.isDefault) old.variants.forEach(function (v) { d.deleted.push({ handle: p.key, variant: v.combo, sku: v.sku || '', why: 'no Option1 columns: replaced by one default variant' }); });
        return;
      }
      var names = old.names.filter(Boolean).join(' / '), newNames = p.names.filter(Boolean).join(' / ');
      if (names && newNames && names.toLowerCase() !== newNames.toLowerCase()) d.changes.push({ handle: p.key, variant: '', field: 'Option names', was: names, now: newNames });
      var newBy = {}, oldBy = {};
      p.variants.forEach(function (v) { newBy[v.combo] = v; });
      old.variants.forEach(function (v) { oldBy[v.combo] = v; });
      var gone = old.variants.filter(function (v) { return !newBy[v.combo]; });
      var added = p.variants.filter(function (v) { return !oldBy[v.combo]; });
      gone.forEach(function (v) {
        var i = added.findIndex(function (w) { return (v.sku && w.sku === v.sku) || w.combo.toLowerCase().replace(/\s/g, '') === v.combo.toLowerCase().replace(/\s/g, ''); });
        if (i > -1) { d.reid.push({ handle: p.key, was: v.combo, now: added[i].combo, sku: v.sku || '' }); added.splice(i, 1); }
        else d.deleted.push({ handle: p.key, variant: v.combo, sku: v.sku || '', why: 'in your export, not in the new file' });
      });
      added.forEach(function (w) { d.changes.push({ handle: p.key, variant: w.combo, field: 'New variant', was: '', now: w.combo }); });
      old.variants.forEach(function (v) {
        var w = newBy[v.combo]; if (!w) return;
        ['price', 'compare', 'cost', 'sku', 'barcode', 'tracker', 'qty', 'policy', 'grams'].forEach(function (k) {
          if (nxt.has[k] === undefined || cur.has[k] === undefined) return;
          var a = v[k] || '', b = w[k] || '';
          if (same(k, a, b)) return;
          if (!b && a) d.erased.push({ handle: p.key, variant: v.combo, field: LABEL[k], was: a });
          else if (k === 'price' || k === 'compare') {
            var x = money(a).n, y = money(b).n;
            d.prices.push({ handle: p.key, variant: v.combo, field: LABEL[k], was: a, now: b, pct: x && y !== undefined ? Math.round((y - x) / x * 100) : null });
          } else d.changes.push({ handle: p.key, variant: v.combo, field: LABEL[k], was: a, now: b });
        });
      });
    });
    d.untouched = cur.products.filter(function (p) { return !nxt.by[p.key]; }).length;
    var missing = Object.keys(cur.has).filter(function (k) { return nxt.has[k] === undefined && LABEL[k]; });
    if (missing.length) d.notes.push('Columns you left out keep their current values: ' + missing.map(function (k) { return LABEL[k]; }).join(', ') + '.');
    return d;
  }

  // ---------------------------------------------------------------- safe fixes
  function fix(records, cur) {
    var m = model(records), h = m.has, log = [], n = records[0].cells.length;
    var rows = [records[0].cells.map(function (c) { var t = String(c).trim(); if (t !== c) log.push({ line: 1, col: t, was: c, now: t }); return t; })];
    records.slice(1).forEach(function (rec) {
      if (!rec.cells.some(function (c) { return String(c).trim() !== ''; })) { log.push({ line: rec.line, col: '', was: 'empty line', now: 'removed' }); return; }
      var cells = rec.cells.slice();
      while (cells.length > n && String(cells[cells.length - 1]).trim() === '') cells.pop();
      while (cells.length < n) cells.push('');
      function set(k, fn) {
        if (h[k] === undefined) return;
        var was = String(cells[h[k]]), now = fn(was);
        if (now !== was) { log.push({ line: rec.line, col: m.head[h[k]], was: was, now: now }); cells[h[k]] = now; }
      }
      set('handle', function (v) {
        var t = v.trim();
        if (/\s/.test(t) && !(cur && cur.by[t.toLowerCase()])) t = t.split(/\s+/).join('-').toLowerCase().replace(/-{2,}/g, '-');
        return t;
      });
      ['price', 'compare', 'cost'].forEach(function (k) { set(k, function (v) { var x = money(v); return x.state === 'fixable' ? x.fixed : v.trim(); }); });
      ['published', 'tax', 'ship', 'gift'].forEach(function (k) { set(k, function (v) { var t = v.trim(); return BOOL[t.toLowerCase()] || t; }); });
      ['status', 'policy', 'tracker', 'qty', 'wunit'].forEach(function (k) { set(k, function (v) { return v.trim(); }); });
      set('grams', function (v) {
        var x = v.trim().match(/^(\d+(?:\.\d+)?)\s*(g|kg)$/i);
        return x ? String(Math.round(+x[1] * (x[2].toLowerCase() === 'kg' ? 1000 : 1))) : v.trim();
      });
      rows.push(cells);
    });
    return { rows: rows, log: log };
  }

  // ---------------------------------------------------------------- whole run
  function analyze(src, curSrc, overwrite) {
    var p = src.records ? src : parseCSV(src.text);
    var issues = (src.issues || []).concat(p.records === src.records ? [] : p.issues);
    var text = src.text || '';
    if (text.indexOf('\uFFFD') > -1 || /Ã[©¨±³¡º]|â€[™œ“\u009d]/.test(text)) {
      text.split(/\r\n|\n/).some(function (l, i) {
        if (/\uFFFD|Ã[©¨±³¡º]|â€[™œ“\u009d]/.test(l)) { issues.push(issue('warn', i + 1, '', 'Broken characters: this text was decoded with the wrong encoding earlier. Fix it in the source and save as UTF-8.', clip(l))); return true; }
        return false;
      });
    }
    if (p.sep !== ',' && !src.pasted) issues.push(issue('reject', 1, '', 'Cells are separated by ' + (p.sep === ';' ? 'semicolons' : 'tabs') + '. Shopify needs commas. The fixed file uses commas.'));
    if (!p.records.length) return { issues: issues.concat([issue('reject', 1, '', 'The file is empty.')]), model: null, diff: null, fixed: null };
    var m = model(p.records);
    issues = issues.concat(check(m));
    var cur = null, diff = null;
    if (curSrc) {
      cur = model((curSrc.records ? curSrc : parseCSV(curSrc.text)).records);
      if (cur.has.handle === undefined || cur.has.title === undefined) issues.push(issue('warn', 0, '', 'The second file does not look like a Shopify product export (no URL handle and Title columns), so nothing was compared.'));
      else {
        diff = compare(cur, m, overwrite !== false);
        if (diff.dupes.length) diff.dupes.slice(0, 6).forEach(function (x) { issues.push(issue('warn', m.by[x.handle].rows[0].line, 'URL handle', '"' + x.handle + '" will be a new product, but your store has "' + x.like + '" with the ' + x.why + '. Wrong handle?')); });
      }
    }
    var adds = diff ? diff.created.length : m.products.length;
    if (m.has.status === undefined && m.has.title !== undefined && adds && (!curSrc || diff))
      issues.push(issue(diff ? 'warn' : 'info', 1, 'Status', 'No "Status" column: Shopify uploads new products as active (visible). Add Status with draft if you want to review them first.'));
    var fixed = null;
    if (!p.fatal && !m.rows.some(function (r) { return r.extra; })) fixed = fix(p.records, cur);
    var rank = { destroy: 0, reject: 1, warn: 2, info: 3 };
    issues.sort(function (a, b) { return rank[a.sev] - rank[b.sev] || a.line - b.line; });
    return { issues: issues, model: m, diff: diff, fixed: fixed };
  }

  // ---------------------------------------------------------------- supplier list -> Shopify CSV
  var OUT = ['Title', 'URL handle', 'Description', 'Vendor', 'Type', 'Tags', 'Published on online store', 'Status', 'SKU', 'Barcodes', 'Option1 name', 'Option1 value', 'Option2 name', 'Option2 value', 'Option3 name', 'Option3 value', 'Price', 'Compare-at price', 'Cost per item', 'Inventory tracker', 'Inventory quantity', 'Continue selling when out of stock', 'Weight value (grams)', 'Requires shipping', 'Fulfillment service', 'Product image URL'];
  // map: {name, desc, vendor, type, tags, sku, barcode, price, compare, cost, qty, grams, image, o1, o2, o3: column index or -1}
  function convert(table, map, opt) {
    opt = opt || {};
    var head = table[0], groups = [], by = {};
    function get(r, k) { return map[k] > -1 && map[k] !== undefined ? String(r[map[k]] == null ? '' : r[map[k]]).trim() : ''; }
    function num(v) { var x = money(v); return x.state === 'fixable' ? x.fixed : v; }
    table.slice(1).forEach(function (r) {
      var name = get(r, 'name'); if (!name && !r.join('').trim()) return;
      var key = slug(name) || '#' + groups.length;
      if (!by[key]) { by[key] = { key: key, rows: [] }; groups.push(by[key]); }
      by[key].rows.push(r);
    });
    var rows = [OUT.slice()];
    var opts = ['o1', 'o2', 'o3'].filter(function (k) { return map[k] > -1; });
    groups.forEach(function (g) {
      var used = opts.filter(function (k) { return g.rows.some(function (r) { return get(r, k); }); });
      var images = {};
      g.rows.forEach(function (r, i) {
        var names = ['', '', ''], vals = ['', '', ''];
        used.forEach(function (k, j) { vals[j] = get(r, k); if (!i) names[j] = String(head[map[k]]).trim(); });
        if (!used.length) { if (!i) names[0] = 'Title'; vals[0] = 'Default Title'; }
        var img = get(r, 'image'), show = img && !images[img] ? img : ''; images[img] = 1;
        var qty = get(r, 'qty');
        rows.push([i ? '' : get(r, 'name'), g.key.charAt(0) === '#' ? '' : g.key, i ? '' : get(r, 'desc'), i ? '' : (get(r, 'vendor') || opt.vendor || ''), i ? '' : get(r, 'type'), i ? '' : get(r, 'tags'),
          i ? '' : 'true', i ? '' : (opt.status || 'draft'), get(r, 'sku'), get(r, 'barcode'),
          names[0], vals[0], names[1], vals[1], names[2], vals[2], num(get(r, 'price')), num(get(r, 'compare')), num(get(r, 'cost')),
          qty === '' ? '' : 'shopify', qty, 'deny', get(r, 'grams'), 'true', 'manual', show]);
      });
    });
    // Leave out columns that are empty everywhere and were not mapped, so an overwrite cannot blank them.
    var drop = {};
    [['Description', 'desc'], ['Vendor', 'vendor'], ['Type', 'type'], ['Tags', 'tags'], ['SKU', 'sku'], ['Barcodes', 'barcode'], ['Compare-at price', 'compare'], ['Cost per item', 'cost'], ['Inventory tracker', 'qty'], ['Inventory quantity', 'qty'], ['Weight value (grams)', 'grams'], ['Product image URL', 'image'], ['Price', 'price']].forEach(function (x) {
      if (!(map[x[1]] > -1) && !(x[0] === 'Vendor' && opt.vendor)) drop[x[0]] = 1;
    });
    ['2', '3'].forEach(function (n) { if (rows.slice(1).every(function (r) { return !r[OUT.indexOf('Option' + n + ' value')]; })) { drop['Option' + n + ' name'] = 1; drop['Option' + n + ' value'] = 1; } });
    var keep = OUT.map(function (x, i) { return drop[x] ? -1 : i; }).filter(function (i) { return i > -1; });
    return rows.map(function (r) { return keep.map(function (i) { return r[i]; }); });
  }

  var api = { decode: decode, parseCSV: parseCSV, toCSV: toCSV, model: model, check: check, compare: compare, fix: fix, analyze: analyze, convert: convert, money: money, slug: slug };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Motor = api;
})(this);
