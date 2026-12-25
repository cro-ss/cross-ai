/* Engine: rebuild columns from text copied out of a PDF table, then check the arithmetic. No network, no storage. */
(function () {
  'use strict';

  var UNITS = 'pc,pcs,pz,ea,each,un,und,unit,units,u,m,m2,m3,m²,m³,lm,ml,mm,cm,ft,sqm,cum,kg,g,t,ton,tonne,lb,lbs,l,lt,ltr,gal,box,bx,set,sets,pk,pack,roll,rl,bag,pair,pr,dz,doz,hr,hrs,h,day,days,sheet,sht,length,len,can,drum,tube,kit,lot,ls,nr,no'.split(',');
  var CUR = /US\$|USD|EUR|GBP|[$€£]/g;
  var LABELS = [
    ['subtotal', /^(sub[\s-]?total|net total|total (before|excl)|net amount)\b/i],
    ['total', /^(grand total|total|amount due|balance due|invoice total)\b/i],
    ['tax', /^(vat|tax|gst|sales tax|iva)\b/i],
    ['discount', /^(discount|less discount|rebate)\b/i],
    ['shipping', /^(shipping|freight|delivery|carriage|postage)\b/i]
  ];
  var HEADWORD = /\b(qty|quantity|price|amount|description|code|item|total|unit|rate|sku|part|product|value|cost|cant|cantidad|precio|importe|descripcion)\b/i;
  var PHRASES = ['unit price', 'unit cost', 'line total', 'item code', 'part no.', 'part no', 'part number', 'item no.', 'item no', 'product code', 'net amount', 'unit rate', 'precio unitario', 'qty.'];

  function isUnit(t) { return UNITS.indexOf(String(t).toLowerCase().replace(/\.$/, '')) > -1; }
  function seps(fmt) { return fmt === 'comma' ? { d: ',', t: '.' } : { d: '.', t: ',' }; }
  function esc(c) { return c === '.' ? '\\.' : c; }

  // Strict number reader for one decimal style. Returns NaN when the text is not a number in that style.
  function num(v, fmt) {
    var s = String(v == null ? '' : v).replace(CUR, '').replace(/[%\s\u00A0\u202F]/g, ''), k = seps(fmt), neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/^-/.test(s)) { neg = !neg; s = s.slice(1); } else if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }
    var re = new RegExp('^(\\d{1,3}(' + esc(k.t) + '\\d{3})+|\\d+)(' + esc(k.d) + '\\d+)?$|^' + esc(k.d) + '\\d+$');
    if (!re.test(s)) return NaN;
    var n = Number(s.split(k.t).join('').replace(k.d, '.'));
    return neg ? -n : n;
  }

  function detectFormat(text) {
    var dot = (text.match(/\d\.\d{2}(?!\d)/g) || []).length, comma = (text.match(/\d,\d{2}(?!\d)/g) || []).length;
    return comma > dot ? 'comma' : 'dot';
  }

  function clean(line) {
    return line.replace(/(\d)[\u00A0\u202F](?=\d{3}(?!\d))/g, '$1').replace(/[\u00A0\u202F]/g, ' ')
      .replace(/(US\$|[$€£])[ ]+(?=[\d(\-])/g, '$1').replace(/(\d)[ ]+([€£$])(?=\s|$)/g, '$1$2').replace(/(\d)[ ]+%/g, '$1%').replace(/\s+$/, '');
  }

  // "12.00100.00" is two amounts printed with no space between them: split after each pair of decimals.
  function unglue(tok, fmt) {
    var k = seps(fmt), one = '[$€£]?(?:\\d{1,3}(?:' + esc(k.t) + '\\d{3})+|\\d+)' + esc(k.d) + '\\d{2}';
    if (!new RegExp('^(?:' + one + '){2,}$').test(tok)) return null;
    return tok.match(new RegExp(one, 'g'));
  }

  function words(line, fmt, notes) {
    var out = [];
    line.split(/\s+/).filter(Boolean).forEach(function (w) {
      var p = unglue(w, fmt);
      if (p) { out.push.apply(out, p); notes.push('split "' + w + '" into ' + p.join(' | ')); } else out.push(w);
    });
    return out;
  }
  function numTok(w, fmt) { return !isNaN(num(w, fmt)) || /^(-|–|n\/a)$/i.test(w); }
  function labelKind(s) {
    var t = String(s).trim(), i;
    for (i = 0; i < LABELS.length; i++) if (LABELS[i][1].test(t)) return LABELS[i][0];
    return '';
  }
  function lastNumbers(toks, fmt, max) {
    var i = toks.length, nums = [], unit = '';
    while (i > 0) {
      var w = toks[i - 1];
      if (numTok(w, fmt) && !(max && nums.length >= max)) { nums.unshift(w); i--; }
      else if (!unit && nums.length && isUnit(w) && !(max && nums.length >= max && i > 1 && numTok(toks[i - 2], fmt))) {
        // unit between quantity and price ("100 pcs 0.12 12.00") or just before the numbers ("pcs 100 0.12 12.00")
        unit = w; i--;
      } else break;
    }
    return { nums: nums, unit: unit, head: toks.slice(0, i) };
  }

  function chooseK(recs, fmt) {
    var withThree = 0, holds = 0, count = {};
    recs.forEach(function (r) {
      var n = r.tail.nums, L = n.length;
      if (L >= 3) {
        withThree++;
        var q = num(n[L - 3], fmt), p = num(n[L - 2], fmt), a = num(n[L - 1], fmt);
        if (Math.abs(q * p - a) <= 0.011) holds++;
      }
      if (L) count[Math.min(L, 6)] = (count[Math.min(L, 6)] || 0) + 1;
    });
    if (withThree >= 2 && holds / withThree >= 0.5) return 3;
    var best = 0, k;
    for (k = 1; k <= 6; k++) if ((count[k] || 0) > (count[best] || 0)) best = k;
    return best;
  }

  // Quantity glued to unit price ("10012.50" with amount 1250.00): only split when exactly one cut makes the arithmetic work.
  function splitByMath(tok, amount, fmt) {
    var found = [], i;
    for (i = 1; i < tok.length; i++) {
      var a = tok.slice(0, i), b = tok.slice(i);
      if (!/^[1-9]\d*$/.test(a) || /^0\d/.test(b) || !/[.,]\d{2}$/.test(b)) continue;
      var q = num(a, fmt), p = num(b, fmt);
      if (!isNaN(q) && !isNaN(p) && p > 0 && Math.abs(q * p - amount) <= 0.005) found.push([a, b]);
    }
    return found.length === 1 ? found[0] : null;
  }

  function headerNames(line, n) {
    var s = ' ' + line.trim().replace(/\s+/g, ' ') + ' ', held = [];
    PHRASES.forEach(function (p) {
      var re = new RegExp(' (' + p.replace(/\./g, '\\.') + ')(?= )', 'i');
      s = s.replace(re, function (m, x) { held.push(x.replace(/ /g, '\u0001')); return ' ' + x.replace(/ /g, '\u0001'); });
    });
    var w = s.trim().split(' ').map(function (x) { return x.split('\u0001').join(' '); });
    return w.length === n ? w : null;
  }

  function isPageNoise(t) { return /^((page|p[aá]gina)\s*\d+(\s*(of|de|\/)\s*\d+)?|\d+\s*\/\s*\d+|-+\s*\d+\s*-+|continued.*)$/i.test(t.trim()); }

  function finish(header, rows, o, ignored, notes) {
    var n = header.length;
    rows.forEach(function (r) { n = Math.max(n, r.c.length); });
    while (header.length < n) header.push('Column ' + (header.length + 1));
    rows.forEach(function (r) { while (r.c.length < n) r.c.push(''); });
    return { header: header, rows: rows, fmt: o.fmt, layout: o.layout, ignored: ignored, notes: notes };
  }

  // ---- layout 1: words separated by single spaces (the usual PDF copy)
  function parseSpaces(lines, o) {
    var fmt = o.fmt, ignored = [], head = '', recs = [], i, start = 0;
    for (i = 0; i < lines.length; i++) {
      var w0 = words(lines[i], fmt, []), t0 = lastNumbers(w0, fmt);
      if (!t0.nums.length && w0.length > 1 && HEADWORD.test(lines[i])) { head = lines[i].trim(); start = i + 1; break; }
      if (t0.nums.length >= 2) break;
    }
    if (head) for (i = 0; i < start - 1; i++) ignored.push(lines[i]);
    for (i = start; i < lines.length; i++) {
      var line = lines[i].trim(), notes = [];
      if (head && line.replace(/\s+/g, ' ') === head.replace(/\s+/g, ' ')) { ignored.push(line); continue; }
      if (isPageNoise(line)) { ignored.push(line); continue; }
      var w = words(line, fmt, notes), kind = labelKind(line);
      recs.push({ line: line, w: w, tail: lastNumbers(w, fmt), kind: kind, notes: notes });
    }
    var items = recs.filter(function (r) { return !r.kind && r.tail.nums.length; });
    var K = o.ncols || chooseK(items, fmt);
    var units = items.filter(function (r) { return lastNumbers(r.w, fmt, K).unit; }).length, useUnit = items.length > 0 && units / items.length >= 0.5;
    var coded = items.filter(function (r) { return r.tail.head.length > 1 && /\d/.test(r.tail.head[0]); }).length;
    var useCode = items.length > 0 && coded / items.length >= 0.6;
    var names = null, ncol = (useCode ? 1 : 0) + 1 + (useUnit ? 1 : 0) + K, generic = [];
    if (useCode) generic.push('Code');
    generic.push('Description');
    if (useUnit) generic.push('Unit');
    var numNames = K === 3 ? ['Qty', 'Unit price', 'Amount'] : K === 2 ? ['Qty', 'Amount'] : K === 1 ? ['Price'] : [];
    for (i = 0; i < K; i++) generic.push(numNames[i] || 'Number ' + (i + 1));
    if (head) names = headerNames(head, ncol);
    if (names && useCode && useUnit && /unit/i.test(names[2]) === false) names = null;
    var header = names || generic.slice(), di = useCode ? 1 : 0, rows = [];
    recs.forEach(function (r) {
      var c = [], j;
      for (j = 0; j < ncol; j++) c.push('');
      if (r.kind) {
        var last = r.w.length && !isNaN(num(r.w[r.w.length - 1], fmt)) ? r.w[r.w.length - 1] : '';
        c[di] = (last ? r.w.slice(0, -1) : r.w).join(' ');
        c[ncol - 1] = last;
        rows.push({ c: c, notes: r.notes });
        return;
      }
      var tail = lastNumbers(r.w, fmt, K), nums = tail.nums.slice(), head2 = tail.head.slice(), unit = tail.unit;
      if (!nums.length) {
        var prev = rows[rows.length - 1];
        if (prev && /^[a-z(]/.test(r.line)) { prev.c[di] += ' ' + r.line; prev.notes.push('joined wrapped line "' + r.line + '"'); return; }
        c[di] = r.line; rows.push({ c: c, notes: r.notes, text: true });
        return;
      }
      if (K === 3 && nums.length === 2) {
        var amt = num(nums[1], fmt), sp = splitByMath(nums[0].replace(CUR, ''), amt, fmt);
        if (sp) { r.notes.push('split "' + nums[0] + '" into ' + sp.join(' | ') + ' because quantity x price = amount'); nums = [sp[0], sp[1], nums[1]]; }
      }
      if (nums.length < K) r.notes.push('fewer numbers than the other rows: check where they belong');
      if (!useUnit && unit) { head2.push(unit); unit = ''; } // keep the word in the description instead of losing it
      if (useCode) c[0] = head2.length > 1 && /\d/.test(head2[0]) ? head2.shift() : '';
      if (useUnit) {
        if (!unit && head2.length && isUnit(head2[head2.length - 1])) unit = head2.pop();
        c[di + 1] = unit;
      }
      c[di] = head2.join(' ');
      for (j = 0; j < nums.length; j++) c[ncol - nums.length + j] = nums[j];
      var before = rows[rows.length - 1];
      if (before && before.text && !c[di] && !(useCode && c[0])) { // description on one line, numbers on the next
        c[di] = before.c[di]; rows.pop(); r.notes.push('joined the description from the line above');
      }
      rows.push({ c: c, notes: r.notes });
    });
    return finish(header, rows, o, ignored, []);
  }

  function labelColumn(rows, W) {
    var withDigit = rows.filter(function (c) { return c.length === W && /\d/.test(c[0]); }).length;
    return W > 2 && withDigit >= 2 ? 1 : 0;
  }

  // ---- layout 2: columns kept apart by tabs or two or more spaces, or by cuts chosen by the user
  function parseWide(lines, o) {
    var ignored = [], rows = [], header = null;
    function cells(line) {
      if (o.layout === 'fixed') {
        var cuts = [0].concat(o.cuts || []).concat([1e9]), out = [], i;
        for (i = 0; i < cuts.length - 1; i++) out.push(line.slice(cuts[i], cuts[i + 1]).trim());
        return out;
      }
      return line.trim().split(o.layout === 'tabs' ? /\t/ : /\t| {2,}/).map(function (x) { return x.trim(); });
    }
    var all = lines.map(cells), width = {}, W = 1;
    all.forEach(function (c) { if (c.length > 1) width[c.length] = (width[c.length] || 0) + 1; });
    Object.keys(width).forEach(function (k) { if (!width[W] || width[k] > width[W]) W = +k; });
    all.forEach(function (c, i) {
      var line = lines[i].trim(), notes = [];
      if (isPageNoise(line)) { ignored.push(line); return; }
      if (!header && !rows.length && HEADWORD.test(line) && c.every(function (x) { return isNaN(num(x, o.fmt)); })) {
        if (c.length > 1) { header = c; return; }
      }
      if (header && c.join('|') === header.join('|')) { ignored.push(line); return; }
      if (o.layout !== 'fixed') {
        var kind = labelKind(line);
        if (kind && c.length < W) {
          var last = c.length > 1 && !isNaN(num(c[c.length - 1], o.fmt)) ? c[c.length - 1] : '';
          if (!last) { var m = line.match(/^(.*\S)\s+(\S+)$/); if (m && !isNaN(num(m[2], o.fmt))) { c = [m[1], m[2]]; last = m[2]; } }
          if (last) {
            var full = [], j, label = c.slice(0, -1).join(' ');
            for (j = 0; j < W; j++) full.push('');
            full[labelColumn(all, W)] = label; full[W - 1] = last; c = full;
          }
        } else if (c.length < W) notes.push('fewer cells than the other rows: check where they belong');
      }
      rows.push({ c: c, notes: notes });
    });
    return finish(header ? header.slice() : [], rows, o, ignored, []);
  }

  // ---- layout 3: every cell landed on its own line ("everything pastes into one column")
  function parseVertical(lines, o) {
    var fmt = o.fmt, L = lines.map(function (l) { return l.trim(); }).filter(function (l) { return !isPageNoise(l); });
    var end = L.length, i;
    while (end >= 2 && labelKind(L[end - 2]) && !isNaN(num(L[end - 1], fmt))) end -= 2;
    var body = L.slice(0, end), N = o.ncols;
    if (!N) {
      var best = -1, n;
      for (n = 2; n <= 8; n++) {
        if (body.length < n * 3) break;
        var rowsN = Math.floor(body.length / n), good = 0, anyNum = false, c, r;
        for (c = 0; c < n; c++) {
          var isn = 0;
          for (r = 1; r < rowsN; r++) if (!isNaN(num(body[r * n + c], fmt))) isn++;
          var share = isn / (rowsN - 1);
          good += Math.abs(share - 0.5) * 2;
          if (share > 0.8) anyNum = true;
        }
        var score = (anyNum ? good / n : 0) - (body.length % n ? 0.15 : 0);
        if (score > best + 0.001) { best = score; N = n; }
      }
      N = N || 1;
    }
    var header = [], rows = [], start = 0;
    var first = body.slice(0, N);
    if (first.length === N && first.every(function (x) { return isNaN(num(x, fmt)); }) && first.some(function (x) { return HEADWORD.test(x); })) { header = first; start = N; }
    for (i = start; i < body.length; i += N) {
      var part = body.slice(i, i + N);
      rows.push({ c: part, notes: part.length < N ? ['incomplete last row: a line may be missing'] : [] });
    }
    for (i = end; i < L.length; i += 2) {
      var full = [], j;
      for (j = 0; j < N; j++) full.push('');
      full[labelColumn(rows.map(function (r) { return r.c; }), N)] = L[i]; full[N - 1] = L[i + 1] || '';
      rows.push({ c: full, notes: [] });
    }
    return finish(header, rows, { fmt: fmt, layout: 'vertical' }, [], []);
  }

  function detectLayout(lines, fmt) {
    var single = 0, wide = 0, tab = 0, widths = {};
    lines.forEach(function (l) {
      var t = l.trim();
      if (!/\s/.test(t) && !isNaN(num(t, fmt))) single++;
      if (/\t/.test(t)) tab++;
      var n = t.split(/\t| {2,}/).length;
      if (n >= 3) { wide++; widths[n] = (widths[n] || 0) + 1; }
    });
    if (lines.length >= 6 && single / lines.length >= 0.35) return 'vertical';
    if (tab / lines.length >= 0.6) return 'tabs';
    var top = Object.keys(widths).reduce(function (m, k) { return Math.max(m, widths[k]); }, 0);
    if (wide / lines.length >= 0.7 && top / lines.length >= 0.55) return 'wide';
    return 'spaces';
  }

  function parse(text, opts) {
    opts = opts || {};
    var o = { fmt: opts.fmt && opts.fmt !== 'auto' ? opts.fmt : detectFormat(text), ncols: opts.ncols || 0, cuts: opts.cuts || [] };
    var fixed = opts.layout === 'fixed';
    var lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map(function (l) { return fixed ? l.replace(/\s+$/, '') : clean(l); }).filter(function (l) { return l.trim(); });
    if (!lines.length) return { header: [], rows: [], fmt: o.fmt, layout: 'spaces', ignored: [], notes: [] };
    o.layout = opts.layout && opts.layout !== 'auto' ? opts.layout : detectLayout(lines, o.fmt);
    if (o.layout === 'vertical') return parseVertical(lines, o);
    if (o.layout === 'spaces') return parseSpaces(lines, o);
    return parseWide(lines, o);
  }

  // ------------------------------------------------------------------ checking
  function columnTypes(t) {
    return t.header.map(function (h, c) {
      var vals = t.rows.filter(function (r) { return !labelKind(firstText(r, t.fmt)); }).map(function (r) { return String(r.c[c]).trim(); }).filter(function (v) { return v && !/^(-|–|n\/a)$/i.test(v); });
      if (/\b(code|sku|ref|reference|part|barcode|ean|upc)\b|item (no|code|#)|^(no\.?|#|item)$/i.test(h) && !/price|amount/i.test(h)) return 'text';
      if (!vals.length) return 'text';
      if (vals.some(function (v) { return /^0\d+$/.test(v); })) return 'text';
      if (vals.every(function (v) { return /^\d{7,}$/.test(v); })) return 'text';
      var n = vals.filter(function (v) { return !isNaN(num(v, t.fmt)); }).length;
      return n / vals.length >= 0.7 ? 'num' : 'text';
    });
  }
  function firstText(r, fmt) {
    for (var i = 0; i < r.c.length; i++) { var v = String(r.c[i]).trim(); if (v && (isNaN(num(v, fmt)))) return v; }
    return '';
  }
  function cent(n) { return Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }

  function guessRoles(t, types) {
    var numc = [], i;
    types.forEach(function (x, c) { if (x === 'num') numc.push(c); });
    function byName(re, not) { for (var j = 0; j < numc.length; j++) { var h = t.header[numc[j]]; if (re.test(h) && !(not && not.test(h))) return numc[j]; } return -1; }
    var q = byName(/qty|quantity|cant|hours/i), p = byName(/price|rate|cost|precio|unitario/i, /total|amount|extended/i), a = byName(/amount|line total|total|importe|extended|value|ext\b/i);
    if (q < 0 || p < 0 || a < 0) {
      var best = 0, pick = null;
      numc.forEach(function (x) { numc.forEach(function (y) { numc.forEach(function (z) {
        if (x >= y || z === x || z === y || z < y) return;
        var hit = t.rows.filter(function (r) { var v = num(r.c[x], t.fmt) * num(r.c[y], t.fmt); return Math.abs(v - num(r.c[z], t.fmt)) <= 0.011; }).length;
        if (hit > best) { best = hit; pick = [x, y, z]; }
      }); }); });
      if (pick && best >= 1) { q = pick[0]; p = pick[1]; a = pick[2]; }
      else if (numc.length >= 3) { q = numc[numc.length - 3]; p = numc[numc.length - 2]; a = numc[numc.length - 1]; }
      else if (a < 0 && p < 0 && numc.length) a = numc[numc.length - 1];
    }
    return { qty: q, price: p, amt: a >= 0 ? a : (p >= 0 ? p : -1) };
  }

  function analyze(t, o) {
    o = o || {};
    var types = columnTypes(t), roles = guessRoles(t, types);
    ['qty', 'price', 'amt'].forEach(function (k) { if (o[k] != null && o[k] !== '' && o[k] !== 'auto') roles[k] = +o[k]; });
    var tol = (o.tol == null || isNaN(o.tol)) ? 0.01 : Math.abs(o.tol), fmt = t.fmt;
    var A = roles.amt, rowChecks = roles.qty >= 0 && roles.price >= 0 && A >= 0 && roles.price !== A && roles.qty !== A;
    var checks = [], kinds = [], bad = {}, warn = {}, sum = 0, section = 0, items = 0;
    var extras = { tax: 0, discount: 0, shipping: 0 }, totals = [], spaced = false;
    function mark(map, r, c, msg) { map[r + ':' + c] = map[r + ':' + c] ? map[r + ':' + c] + ' · ' + msg : msg; }

    t.rows.forEach(function (row, r) {
      var k = labelKind(firstText(row, fmt));
      var hasNum = types.some(function (x, c) { return x === 'num' && String(row.c[c]).trim() !== ''; });
      // A product whose name starts with "Total" or "Delivery" still has a quantity and a price: it is an item.
      if (k && rowChecks && !isNaN(num(row.c[roles.qty], fmt)) && !isNaN(num(row.c[roles.price], fmt))) k = '';
      kinds[r] = k || (hasNum ? 'item' : 'text');
      types.forEach(function (x, c) {
        var v = String(row.c[c]).trim();
        if (x === 'num' && !k && v && !/^(-|–|n\/a)$/i.test(v) && isNaN(num(v, fmt))) mark(warn, r, c, 'not a number in this format');
      });
      if (kinds[r] === 'item' && A >= 0) {
        var a = num(row.c[A], fmt);
        if (!isNaN(a)) { sum += a; section += a; items++; }
        else mark(warn, r, A, 'amount missing or unreadable, left out of the sum');
        if (rowChecks) {
          var q = num(row.c[roles.qty], fmt), p = num(row.c[roles.price], fmt);
          if (!isNaN(q) && !isNaN(p) && !isNaN(a)) {
            var e = cent(q * p), ok = Math.abs(e - a) <= tol + 1e-9;
            checks.push({ r: r, c: A, type: 'row', label: 'Row ' + (r + 1) + ': quantity x price', expected: e, found: a, ok: ok });
          } else checks.push({ r: r, c: A, type: 'row', label: 'Row ' + (r + 1) + ': quantity x price', expected: null, found: isNaN(a) ? null : a, ok: null });
        }
      } else if (kinds[r] !== 'item' && kinds[r] !== 'text') {
        var col = -1, c;
        if (A >= 0 && !isNaN(num(row.c[A], fmt))) col = A;
        else for (c = row.c.length - 1; c >= 0; c--) if (!isNaN(num(row.c[c], fmt)) && !/%$/.test(row.c[c])) { col = c; break; }
        var v2 = col >= 0 ? num(row.c[col], fmt) : NaN;
        if (isNaN(v2)) return;
        var label = row.c.filter(function (x, i) { return i !== col && String(x).trim(); }).join(' ');
        // "Total 2 900.00" is 2,900.00 written with a space: every figure read from this text is suspect.
        if ((k === 'subtotal' || k === 'total') && /(^|\s)\d{1,3}$/.test(label) && /^\D{0,3}\d{3}([.,]\d{2})?$/.test(String(row.c[col]).trim())) spaced = true;
        if (k === 'subtotal') { totals.push({ r: r, c: col, k: k, label: label, found: v2, section: cent(section), all: cent(sum), n: items }); section = 0; }
        else if (k === 'total') totals.push({ r: r, c: col, k: k, label: label, found: v2 });
        else {
          extras[k] += Math.abs(v2);
          var m = label.match(/(\d+(?:[.,]\d+)?)\s*%/);
          if (m) totals.push({ r: r, c: col, k: k, label: label, found: v2, rate: parseFloat(m[1].replace(',', '.')) });
        }
      }
    });
    sum = cent(sum);
    var base = cent(sum - extras.discount);
    totals.forEach(function (x) {
      var exp;
      if (!items) return;
      if (x.k === 'subtotal') exp = Math.abs(x.found - x.section) <= tol ? x.section : x.all;
      else if (x.k === 'total') exp = cent(sum + extras.tax + extras.shipping - extras.discount);
      else {
        var b = x.k === 'tax' ? base : sum;
        exp = cent(b * x.rate / 100);
        if (x.k === 'tax' && Math.abs(Math.abs(x.found) - exp) > tol) {
          var alt = [cent(sum * x.rate / 100), cent((base + extras.shipping) * x.rate / 100)];
          alt.forEach(function (y) { if (Math.abs(Math.abs(x.found) - y) <= tol) exp = y; });
        }
      }
      var f = x.k === 'subtotal' || x.k === 'total' ? x.found : Math.abs(x.found);
      checks.push({ r: x.r, c: x.c, type: x.k, label: 'Row ' + (x.r + 1) + ': ' + x.label, expected: exp, found: f, ok: Math.abs(exp - f) <= tol + 1e-9 });
    });
    if (spaced) checks.forEach(function (x) { if (x.type === 'subtotal' || x.type === 'total') x.ok = null; });
    checks.sort(function (a, b) { return a.r - b.r; });
    var fail = 0, pass = 0, unk = 0;
    checks.forEach(function (x) {
      if (x.ok === false) { fail++; mark(bad, x.r, x.c, 'expected ' + x.expected.toFixed(2) + ', difference ' + cent(x.found - x.expected).toFixed(2)); }
      else if (x.ok) pass++; else { unk++; mark(warn, x.r, x.c, spaced && x.type !== 'row' ? 'could not check: thousands seem to be separated by spaces' : 'could not check: quantity, price or amount is missing'); }
    });
    var sums = types.map(function (x, c) {
      if (x !== 'num') return null;
      return cent(t.rows.reduce(function (s, row, r) { var v = num(row.c[c], fmt); return s + (kinds[r] === 'item' && !isNaN(v) ? v : 0); }, 0));
    });
    return { types: types, roles: roles, kinds: kinds, checks: checks, bad: bad, warn: warn, sums: sums, sum: sum, spaced: spaced, items: items, pass: pass, fail: fail, unknown: unk, hasTotal: totals.some(function (x) { return x.k === 'total' || x.k === 'subtotal'; }), rowChecks: rowChecks };
  }

  window.Motor = { parse: parse, analyze: analyze, num: num, detectFormat: detectFormat, labelKind: labelKind, columnTypes: columnTypes };
})();
