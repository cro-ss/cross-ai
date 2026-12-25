/* Column mapping and merge logic. No DOM here. The Python script follows the same rules. */
(function () {
  'use strict';
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  var SYN = [
    ['email', 'e mail', 'email address', 'e mail address', 'mail', 'customer email', 'contact email'],
    ['first name', 'firstname', 'given name', 'fname'],
    ['last name', 'lastname', 'surname', 'family name', 'lname'],
    ['customer name', 'full name', 'name', 'client', 'client name', 'customer', 'contact name'],
    ['phone', 'phone number', 'telephone', 'tel', 'mobile', 'mobile number', 'contact number'],
    ['date', 'order date', 'invoice date', 'issue date', 'issued', 'transaction date', 'created at', 'created date', 'date created'],
    ['amount', 'total', 'invoice amount', 'invoice total', 'amount due', 'total amount', 'order total', 'line total', 'grand total'],
    ['unit price', 'price', 'price each', 'item price'],
    ['quantity', 'qty', 'units', 'qty ordered', 'quantity ordered'],
    ['sku', 'item code', 'product code', 'part number', 'item number'],
    ['product', 'product name', 'item', 'item name', 'item description', 'description'],
    ['order id', 'order no', 'order number', 'order', 'order ref', 'order reference'],
    ['invoice number', 'invoice no', 'invoice id', 'invoice', 'inv no', 'inv number'],
    ['customer id', 'client id', 'account number', 'account no', 'customer number'],
    ['company', 'company name', 'organization', 'organisation', 'business name'],
    ['address', 'street', 'street address', 'address line 1', 'address 1'],
    ['city', 'town'],
    ['state', 'province', 'state province'],
    ['zip', 'zip code', 'postal code', 'postcode', 'post code'],
    ['notes', 'note', 'comments', 'comment', 'remarks']
  ];
  var TOTAL_WORDS = ['total', 'totals', 'subtotal', 'sub total', 'grand total'];

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/#/g, ' number ').replace(/%/g, ' pct ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  function empty(v) { return v === '' || v == null; }
  function synGroup(h) {
    var k = h.replace(/\b(usd|eur|gbp)\b/g, '').replace(/\s+/g, ' ').trim(), i;
    for (i = 0; i < SYN.length; i++) if (SYN[i].indexOf(k) > -1) return i;
    return -1;
  }

  // Headers of one sheet: blank ones get a name, repeated ones get a number.
  function headersOf(row) {
    var seen = {};
    return row.map(function (c, i) {
      var h = String(c == null ? '' : c).trim() || 'Column ' + (i + 1), base = h, n = 1;
      while (seen[norm(h) || h]) h = base + ' (' + (++n) + ')';
      seen[norm(h) || h] = 1;
      return h;
    });
  }
  function keyOf(h) { return norm(h) || String(h).trim().toLowerCase(); }
  function signature(headers) { return headers.map(keyOf).sort().join('|'); }

  function knownHeaders(rules) {
    var k = {};
    SYN.forEach(function (g) { g.forEach(function (x) { k[x] = 1; }); });
    if (rules) rules.columns.forEach(function (c) { (c.aliases || []).forEach(function (a) { k[a] = 1; }); });
    return k;
  }
  // Which row holds the headers. A saved signature wins; otherwise the fullest row of text among the first 15.
  function findHeader(rows, rules) {
    var known = knownHeaders(rules), best = 0, top = -1e9, i, max = Math.min(15, rows.length - 1);
    if (rules) for (i = 0; i < max; i++) if (rules.sources[signature(headersOf(rows[i]))]) return i;
    for (i = 0; i < max; i++) {
      var score = 0;
      rows[i].forEach(function (c) {
        if (empty(c)) return;
        var t = String(c).trim();
        score += /^[\d\s.,$€£%()\/:-]+$/.test(t) ? -1 : 1;
        if (known[norm(t)]) score += 3;
      });
      if (score > top) { top = score; best = i; }
    }
    return best;
  }

  // ---------------------------------------------------------------- numbers and dates
  function cleanNumber(v) {
    var s = String(v).trim(), neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/US\$|\bUSD\b|\bEUR\b|\bGBP\b|[$€£\s\u00A0\u202F']/g, '');
    if (/^-/.test(s)) { neg = true; s = s.slice(1); } else if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); } else s = s.replace(/^\+/, '');
    if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
    if (/^0\d/.test(s) || s.replace(/\D/g, '').length > 15) return null; // codes such as 007 stay text
    return { s: s, neg: neg };
  }
  // 'point', 'comma', '' (no separator) or '?' (1,234 could be either)
  function decimalHint(v) {
    if (typeof v === 'number' || empty(v)) return '';
    var c = cleanNumber(v);
    if (!c) return '';
    var s = c.s, p = s.lastIndexOf('.'), k = s.lastIndexOf(',');
    if (p > -1 && k > -1) return p > k ? 'point' : 'comma';
    if (p < 0 && k < 0) return '';
    var sep = p > -1 ? '.' : ',', parts = s.split(sep), here = sep === '.' ? 'point' : 'comma', other = sep === '.' ? 'comma' : 'point';
    if (parts.length > 2) return other;
    if (parts[1].length !== 3 || parts[0].length > 3 || parts[0] === '0' || parts[0] === '') return here;
    return '?';
  }
  function parseNumber(v, dec) {
    if (typeof v === 'number') return v;
    var c = cleanNumber(v);
    if (!c) return null;
    if (/[.,]/.test(c.s) && dec !== 'point' && dec !== 'comma') return null;
    var d = dec === 'comma' ? ',' : '.', t = d === ',' ? '\\.' : ',';
    var re = new RegExp('^(\\d{1,3}(' + t + '\\d{3})+|\\d*)(\\' + d + '\\d+)?$');
    if (!re.test(c.s)) return null;
    var n = Number(c.s.split(d === ',' ? '.' : ',').join('').replace(',', '.'));
    return isNaN(n) ? null : (c.neg ? -n : n);
  }
  var RE_SLASH = /^(\d{1,2})([\/.-])(\d{1,2})\2(\d{4}|\d{2})$/;
  function dateHint(v) {
    var m = RE_SLASH.exec(String(v).trim());
    if (!m) return '';
    var a = +m[1], b = +m[3];
    if (a > 12 && b <= 12) return 'dmy';
    if (b > 12 && a <= 12) return 'mdy';
    return '?';
  }
  function iso(y, m, d) {
    var f = new Date(Date.UTC(y, m - 1, d));
    if (f.getUTCFullYear() !== y || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }
  function parseDate(v, order) {
    var s = String(v).trim(), m, x;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})([ T]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(s))) {
      x = iso(+m[1], +m[2], +m[3]);
      return x && (m[4] ? x + ' ' + m[4].slice(1, 6).replace(/:$/, '') : x);
    }
    if ((m = RE_SLASH.exec(s))) {
      if (order !== 'dmy' && order !== 'mdy') return null;
      var y = +m[4]; if (y < 100) y += 2000;
      return order === 'dmy' ? iso(y, +m[3], +m[1]) : iso(y, +m[1], +m[3]);
    }
    if ((m = /^(\d{1,2})[ -]([A-Za-z]{3,9})\.?[ ,-]+(\d{4})$/.exec(s)) && MONTHS[m[2].slice(0, 3).toLowerCase()]) return iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
    if ((m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(s)) && MONTHS[m[1].slice(0, 3).toLowerCase()]) return iso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
    return null;
  }
  function looksDate(v) { var s = String(v).trim(); return RE_SLASH.test(s) || parseDate(s, 'dmy') !== null; }

  // One convention per column; if the column gives no clue, the one seen in the rest of the file.
  function vote(values, hint, a, b) {
    var x = 0, y = 0, q = 0;
    values.forEach(function (v) { var h = hint(v); if (h === a) x++; else if (h === b) y++; else if (h === '?') q++; });
    return { pick: x && !y ? a : y && !x ? b : '', mixed: !!(x && y), unsure: q };
  }
  function conventions(src) {
    var all = [];
    src.data.forEach(function (r) { for (var i = 0; i < r.length; i++) all.push(r[i]); });
    var fd = vote(all, decimalHint, 'point', 'comma'), ft = vote(all, dateHint, 'mdy', 'dmy');
    src.conv = src.headers.map(function (_, c) {
      var col = src.data.map(function (r) { return r[c]; });
      var d = vote(col, decimalHint, 'point', 'comma'), t = vote(col, dateHint, 'mdy', 'dmy');
      return {
        decimal: src.decimal !== 'auto' ? src.decimal : d.mixed ? '' : d.pick || fd.pick,
        dates: src.dates !== 'auto' ? src.dates : t.mixed ? '' : t.pick || ft.pick
      };
    });
  }

  // ---------------------------------------------------------------- sources and suggestions
  function makeSource(file, sheet, rows, rules, headerRow) {
    var h = headerRow == null ? findHeader(rows, rules) : headerRow;
    var src = { file: file, sheet: sheet, rows: rows, headerRow: h, headers: headersOf(rows[h] || []), data: rows.slice(h + 1), decimal: 'auto', dates: 'auto', include: true };
    var saved = rules && rules.sources[signature(src.headers)];
    if (rules && rules.ignore.indexOf(signature(src.headers)) > -1) src.include = false;
    if (saved) { src.decimal = saved.decimal || 'auto'; src.dates = saved.dates || 'auto'; }
    return src;
  }
  function distinct(src, c) {
    var o = {}, n = 0, i, v;
    for (i = 0; i < src.data.length && n < 400; i++) { v = norm(src.data[i][c]); if (v && !o[v]) { o[v] = 1; n++; } }
    return o;
  }
  function emailShare(src, c) {
    var n = 0, e = 0;
    src.data.slice(0, 200).forEach(function (r) { if (!empty(r[c])) { n++; if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(r[c]))) e++; } });
    return n ? e / n : 0;
  }
  // Returns {columns:[names], maps:[[{to, why}]]}. Saved rules first, then names, synonyms and contents.
  function suggest(sources, rules) {
    var columns = [], info = [], maps = [];
    function addColumn(name) { columns.push(name); info.push({ keys: {}, group: -1, values: {}, email: 0 }); return columns.length - 1; }
    function learn(i, src, c) {
      var x = info[i], k = keyOf(src.headers[c]), g = synGroup(k), d = distinct(src, c);
      x.keys[k] = 1;
      if (g > -1) x.group = g;
      Object.keys(d).forEach(function (v) { x.values[v] = 1; });
      x.email = Math.max(x.email, emailShare(src, c));
    }
    function byName(n) { var i; for (i = 0; i < columns.length; i++) if (norm(columns[i]) === norm(n)) return i; return -1; }
    if (rules) rules.columns.forEach(function (col) {
      var i = addColumn(col.name);
      (col.aliases || []).forEach(function (a) { info[i].keys[a] = 1; var g = synGroup(a); if (g > -1) info[i].group = g; });
    });
    sources.forEach(function (src, s) {
      var used = {}, map = src.headers.map(function () { return null; });
      maps[s] = map;
      if (!src.include) return;
      var saved = rules && rules.sources[signature(src.headers)];
      function set(c, i, why) { map[c] = { to: columns[i], why: why }; used[i] = 1; learn(i, src, c); }
      function pass(fn) { src.headers.forEach(function (h, c) { if (!map[c]) fn(keyOf(h), c); }); }
      function first(test) { var i; for (i = 0; i < columns.length; i++) if (!used[i] && test(info[i], i)) return i; return -1; }
      pass(function (k, c) {
        if (saved && Object.prototype.hasOwnProperty.call(saved.map, k)) {
          if (saved.map[k] === null) { map[c] = { to: null, why: 'saved rule' }; return; }
          var i = byName(saved.map[k]); if (i < 0) i = addColumn(saved.map[k]);
          set(c, i, 'saved rule');
        } else if (rules && rules.skip.indexOf(k) > -1) map[c] = { to: null, why: 'saved rule' };
      });
      if (rules) pass(function (k, c) {
        var i = first(function (x, j) { return rules.columns[j] && (rules.columns[j].aliases || []).indexOf(k) > -1; });
        if (i > -1) set(c, i, 'saved rule');
      });
      pass(function (k, c) { var i = first(function (x, j) { return x.keys[k] || keyOf(columns[j]) === k; }); if (i > -1) set(c, i, 'same name'); });
      pass(function (k, c) {
        var g = synGroup(k), words = k.split(' ').sort().join(' ');
        var i = first(function (x) { return (g > -1 && x.group === g) || Object.keys(x.keys).some(function (a) { return a.split(' ').sort().join(' ') === words; }); });
        if (i > -1) set(c, i, 'synonym');
      });
      if (s > 0) pass(function (k, c) {
        var mail = emailShare(src, c), i = -1;
        if (mail >= 0.8) i = first(function (x) { return x.email >= 0.8; });
        if (i < 0) {
          var d = Object.keys(distinct(src, c)).filter(function (v) { return /\p{L}/u.test(v); });
          if (d.length >= 3) i = first(function (x) { return d.filter(function (v) { return x.values[v]; }).length / d.length >= 0.6; });
        }
        if (i > -1) set(c, i, 'similar values, please check');
      });
      pass(function (k, c) {
        var name = src.headers[c], n = 1;
        while (byName(name) > -1) name = src.headers[c] + ' ' + (++n);
        set(c, addColumn(name), rules ? 'new, not in your rules' : 'new column');
      });
    });
    return { columns: columns, maps: maps };
  }

  // ---------------------------------------------------------------- merge
  var ID_LIKE = /\b(id|code|zip|postcode|phone|tel|mobile|sku|account|invoice|number|no)\b/;
  // "Invoice Amount" or "Account Balance" hold money, not codes, although they contain an ID word.
  var ID_END = /\b(id|code|zip|postcode|phone|tel|mobile|sku|account|invoice|number|no)( \d+)?$/;
  var MEASURE = /\b(amount|total|subtotal|price|value|balance|cost|fee|fees|sum|qty|quantity|count|units|paid|due|sales|revenue|tax|vat|discount|net|gross|charge|charges|number of|no of)\b/;
  function idName(n) { return ID_LIKE.test(n) && (ID_END.test(n) || !MEASURE.test(n)); }
  function plain(v) { return typeof v === 'number' ? String(v) : String(v == null ? '' : v).trim().toLowerCase(); }
  // state: {sources, columns, maps, types:{name:'auto|text|number|date'}, dupKey:[names]}
  function merge(state) {
    var live = [], report = { sources: [], skipped: [], partial: [], conflicts: [], duplicates: 0, totals: [], totalRows: 0 };
    state.sources.forEach(function (src, s) {
      if (!src.include) return;
      conventions(src);
      var at = {};
      state.maps[s].forEach(function (m, c) {
        if (m && m.to !== null && at[m.to] === undefined) at[m.to] = c;
        else report.skipped.push({ source: label(src), header: src.headers[c], filled: src.data.filter(function (r) { return !empty(r[c]); }).length });
      });
      live.push({ src: src, at: at });
    });
    var columns = state.columns.filter(function (n) { return live.some(function (l) { return l.at[n] !== undefined; }); });
    columns.forEach(function (n) {
      var lack = live.filter(function (l) { return l.at[n] === undefined; }).map(function (l) { return label(l.src); });
      if (lack.length) report.partial.push({ column: n, missing: lack });
    });
    // Words such as "Total" in a row's first filled cell mark it as a total row, not a record.
    live.forEach(function (l) {
      l.isTotal = l.src.data.map(function (r) {
        var t = r.filter(function (v) { return !empty(v); })[0];
        return t !== undefined && TOTAL_WORDS.indexOf(norm(t)) > -1;
      });
    });
    var types = columns.map(function (n) {
      if (state.types && state.types[n] && state.types[n] !== 'auto') return state.types[n];
      var total = 0, num = 0, dat = 0, idText = false;
      live.forEach(function (l) {
        var c = l.at[n];
        if (c === undefined) return;
        l.src.data.forEach(function (r, i) {
          var v = r[c];
          if (empty(v) || l.isTotal[i]) return;
          total++;
          if (typeof v === 'number') num++;
          else if (looksDate(v)) dat++;
          else if (cleanNumber(v)) { num++; if (idName(norm(n))) idText = true; }
        });
      });
      if (total && dat / total >= 0.8) return 'date';
      if (total && num / total >= 0.8 && !idText && !idName(norm(n))) return 'number';
      if (!idName(norm(n))) mixedKinds(n); // INV-001 beside 101 is normal for codes
      return 'text';
    });
    var rows = [];
    live.forEach(function (l) {
      var src = l.src, sums = {}, stated = {}, count = 0;
      src.data.forEach(function (r, i) {
        var isTotal = l.isTotal[i];
        var out = columns.map(function (n, k) {
          var c = l.at[n];
          if (c === undefined) return '';
          var v = r[c];
          if (empty(v)) return '';
          var type = types[k], x = v;
          if (isTotal && typeof v === 'string' && TOTAL_WORDS.indexOf(norm(v)) > -1) return v;
          if (type === 'number') {
            x = parseNumber(v, src.conv[c].decimal);
            if (x === null) { conflict(n, src, v, cleanNumber(v) && decimalHint(v) !== '' ? 'ambiguous or mixed number format, kept as text' : 'not a number, kept as text'); return v; }
            if (isTotal) stated[n] = x; else sums[n] = (sums[n] || 0) + x;
          } else if (type === 'date') {
            x = parseDate(v, src.conv[c].dates);
            if (x === null) { conflict(n, src, v, RE_SLASH.test(String(v).trim()) ? 'day and month order unclear or impossible date, kept as text' : 'not a date, kept as text'); return v; }
          }
          return x;
        });
        if (isTotal) report.totalRows++; else count++;
        rows.push({ file: src.file, sheet: src.sheet, values: out, dupOf: '', check: isTotal ? 'looks like a total row' : '' });
      });
      Object.keys(stated).forEach(function (n) {
        var sum = Math.round((sums[n] || 0) * 100) / 100;
        report.totals.push({ source: label(src), column: n, stated: stated[n], sum: sum, ok: Math.abs(sum - stated[n]) < 0.005 });
      });
      report.sources.push({ source: label(src), file: src.file, sheet: src.sheet, rows: count, headerRow: src.headerRow + 1, sums: sums });
    });
    var key = (state.dupKey || []).filter(function (n) { return columns.indexOf(n) > -1; });
    var idx = (key.length ? key : columns).map(function (n) { return columns.indexOf(n); });
    var seen = new Map();
    rows.forEach(function (row, i) {
      if (row.check) return;
      var parts = idx.map(function (k) { return plain(row.values[k]); });
      if (parts.every(function (p) { return p === ''; })) return;
      var id = JSON.stringify(parts);
      if (seen.has(id)) { row.dupOf = 'row ' + seen.get(id); report.duplicates++; } else seen.set(id, i + 2);
    });
    report.types = types;
    report.duplicateKey = key;
    return { columns: columns, types: types, rows: rows, report: report };

    // A text column where one file holds numbers or dates and another holds words.
    function mixedKinds(n) {
      var kinds = live.filter(function (l) { return l.at[n] !== undefined; }).map(function (l) {
        var total = 0, num = 0, ex = '';
        l.src.data.forEach(function (r, i) {
          var v = r[l.at[n]];
          if (empty(v) || l.isTotal[i]) return;
          total++; ex = ex || String(v);
          if (typeof v === 'number' || looksDate(v) || cleanNumber(v)) num++;
        });
        return total ? { src: l.src, numeric: num / total >= 0.8, ex: ex } : null;
      }).filter(Boolean);
      if (kinds.some(function (k) { return k.numeric; }) && kinds.some(function (k) { return !k.numeric; }))
        kinds.forEach(function (k) { conflict(n, k.src, k.ex, k.numeric ? 'numbers or dates here, words in another file' : 'words here, numbers or dates in another file'); });
    }
    function conflict(column, src, value, why) {
      var hit = report.conflicts.filter(function (x) { return x.column === column && x.source === label(src) && x.why === why; })[0];
      if (!hit) report.conflicts.push(hit = { column: column, source: label(src), why: why, count: 0, examples: [] });
      hit.count++;
      if (hit.examples.length < 3) hit.examples.push(String(value));
    }
  }
  function label(src) { return src.sheet ? src.file + ' / ' + src.sheet : src.file; }

  function outputHeader(columns) {
    var h = ['Source file', 'Source sheet'].concat(columns, ['Duplicate of', 'Check']), seen = {};
    return h.map(function (n) { var x = n, i = 1; while (seen[x.toLowerCase()]) x = n + ' ' + (++i); seen[x.toLowerCase()] = 1; return x; });
  }
  function table(result) {
    return [outputHeader(result.columns)].concat(result.rows.map(function (r) { return [r.file, r.sheet].concat(r.values, [r.dupOf, r.check]); }));
  }

  // ---------------------------------------------------------------- rules file
  function makeRules(state) {
    var rules = { app: 'column-merge-rules', version: 1, columns: [], skip: [], sources: {}, ignore: [], duplicate_key: (state.dupKey || []).slice() };
    var owners = {}, skipped = {}, mapped = {};
    state.sources.forEach(function (src, s) {
      if (!src.include) { rules.ignore.push(signature(src.headers)); return; }
      var map = {};
      src.headers.forEach(function (h, c) {
        var k = keyOf(h), to = state.maps[s][c] ? state.maps[s][c].to : null;
        map[k] = to;
        if (to === null) skipped[k] = 1; else { mapped[k] = 1; (owners[k] = owners[k] || {})[to] = 1; }
      });
      rules.sources[signature(src.headers)] = { map: map, decimal: src.decimal, dates: src.dates };
    });
    state.columns.forEach(function (n) {
      var aliases = Object.keys(owners).filter(function (k) { var o = Object.keys(owners[k]); return o.length === 1 && o[0] === n && !skipped[k]; }).sort();
      var used = Object.keys(owners).some(function (k) { return owners[k][n]; });
      if (used) rules.columns.push({ name: n, type: (state.types && state.types[n]) || 'auto', aliases: aliases });
    });
    rules.skip = Object.keys(skipped).filter(function (k) { return !mapped[k]; }).sort();
    return rules;
  }
  function readRules(text) {
    var r = JSON.parse(text);
    if (!r || r.app !== 'column-merge-rules' || !Array.isArray(r.columns) || typeof r.sources !== 'object') throw new Error('not a rules file');
    r.skip = r.skip || [];
    r.ignore = r.ignore || [];
    r.duplicate_key = r.duplicate_key || [];
    return r;
  }

  window.Merge = {
    norm: norm, keyOf: keyOf, headersOf: headersOf, signature: signature, findHeader: findHeader, parseNumber: parseNumber, parseDate: parseDate,
    decimalHint: decimalHint, makeSource: makeSource, suggest: suggest, merge: merge, table: table, outputHeader: outputHeader, makeRules: makeRules, readRules: readRules, label: label
  };
})();
