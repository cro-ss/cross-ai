/* Spreadsheet Checker engine. Runs entirely in the browser.
   Needs comun/tabla.js (number/date parsing and .xlsx writing).
   It reads .xlsx itself because it needs what a plain table reader drops: formulas, cell types, hidden rows, exact addresses. */
(function () {
  'use strict';
  var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

  // ---------------------------------------------------------------- addresses
  function colName(c) { var s = ''; while (c > 0) { s = String.fromCharCode(65 + (c - 1) % 26) + s; c = Math.floor((c - 1) / 26); } return s; }
  function colNum(s) { var n = 0, i; for (i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n; }
  function addr(r, c) { return colName(c) + r; }
  function key(r, c) { return r + ':' + c; }
  function round(n) { return Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 100) / 100 || 0; }
  function differs(a, b) { return Math.abs(a - b) > 0.005; }
  function money(n) { return (Math.round(n * 100) / 100 || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); }

  // ---------------------------------------------------------------- zip
  function readZip(buf) {
    var d = new DataView(buf), u = new Uint8Array(buf), dec = new TextDecoder(), i = u.length - 22, list = [], k, p;
    while (i >= 0 && d.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('zip');
    p = d.getUint32(i + 16, true);
    for (k = d.getUint16(i + 10, true); k > 0; k--) {
      var ln = d.getUint16(p + 28, true), off = d.getUint32(p + 42, true), size = d.getUint32(p + 20, true);
      var start = off + 30 + d.getUint16(off + 26, true) + d.getUint16(off + 28, true);
      list.push({ name: dec.decode(u.subarray(p + 46, p + 46 + ln)), method: d.getUint16(p + 10, true), crc: d.getUint32(p + 16, true), size: d.getUint32(p + 24, true), raw: u.subarray(start, start + size) });
      p += 46 + ln + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    return list;
  }
  async function entryText(e) {
    if (!e) return null;
    var b = e.raw;
    if (e.method === 8) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return new TextDecoder().decode(b);
  }
  var CRC = (function () { var t = [], n, k, c; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff, i; for (i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function writeZip(list) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0, total = 0;
    function head(sig, len, fill) { var v = new DataView(new ArrayBuffer(len)); v.setUint32(0, sig, true); fill(v); return new Uint8Array(v.buffer); }
    list.forEach(function (e) {
      var n = enc.encode(e.name), base = off;
      parts.push(head(0x04034b50, 30, function (v) { v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(8, e.method, true); v.setUint16(12, 0x5b98, true); v.setUint32(14, e.crc, true); v.setUint32(18, e.raw.length, true); v.setUint32(22, e.size, true); v.setUint16(26, n.length, true); }), n, e.raw);
      central.push(head(0x02014b50, 46, function (v) { v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x800, true); v.setUint16(10, e.method, true); v.setUint16(14, 0x5b98, true); v.setUint32(16, e.crc, true); v.setUint32(20, e.raw.length, true); v.setUint32(24, e.size, true); v.setUint16(28, n.length, true); v.setUint32(42, base, true); }), n);
      off += 30 + n.length + e.raw.length; total += 46 + n.length;
    });
    var end = head(0x06054b50, 22, function (v) { v.setUint16(8, list.length, true); v.setUint16(10, list.length, true); v.setUint32(12, total, true); v.setUint32(16, off, true); });
    return new Blob(parts.concat(central, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------------------------------------------------------------- reading the workbook
  function xmlDoc(t) { return t == null ? null : new DOMParser().parseFromString(t, 'application/xml'); }
  function all(n, tag) { return n ? Array.prototype.slice.call(n.getElementsByTagNameNS('*', tag)) : []; }
  function kids(n, tag) { return n ? Array.prototype.filter.call(n.children, function (x) { return x.localName === tag; }) : []; }
  function richText(n) { return all(n, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join(''); }
  function resolve(target) { return target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target.replace(/^\.\//, ''); }

  // Moves the relative references of a shared formula.
  function shift(f, dr, dc) {
    return f.split(/("[^"]*")/).map(function (part, i) {
      if (i % 2) return part;
      return part.replace(/(^|[^A-Za-z_\d.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\dA-Za-z_(!])/g, function (m, pre, a1, col, a2, row) {
        return pre + a1 + (a1 ? col : colName(colNum(col) + dc)) + a2 + (a2 ? row : (+row + dr));
      });
    }).join('');
  }

  async function readBook(buf) {
    var entries = readZip(buf), by = {};
    entries.forEach(function (e) { by[e.name] = e; });
    var wb = xmlDoc(await entryText(by['xl/workbook.xml']));
    if (!wb) throw new Error('xlsx');
    var rel = {};
    all(xmlDoc(await entryText(by['xl/_rels/workbook.xml.rels'])), 'Relationship').forEach(function (r) { rel[r.getAttribute('Id')] = resolve(r.getAttribute('Target') || ''); });
    var shared = all(xmlDoc(await entryText(by['xl/sharedStrings.xml'])), 'si').map(richText);
    var st = xmlDoc(await entryText(by['xl/styles.xml'])), custom = {};
    all(st, 'numFmt').forEach(function (f) { custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
    var isDate = kids(all(st, 'cellXfs')[0], 'xf').map(function (x) {
      var id = +(x.getAttribute('numFmtId') || 0);
      if (id >= 14 && id <= 22) return true;
      var code = custom[id];
      return code ? /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/general/i.test(code) : false;
    });
    var sheets = [], nodes = all(wb, 'sheet'), h;
    for (h = 0; h < nodes.length; h++) {
      var rid = '', k, a;
      for (k = 0; k < nodes[h].attributes.length; k++) { a = nodes[h].attributes[k]; if (a.localName === 'id' && a.prefix) rid = a.value; }
      var path = rel[rid], doc = xmlDoc(await entryText(by[path]));
      if (!doc || !all(doc, 'sheetData').length) continue;
      var sheet = { name: nodes[h].getAttribute('name') || 'Sheet', path: path, hidden: /hidden/i.test(nodes[h].getAttribute('state') || ''), cells: {}, hiddenRows: {}, hiddenCols: {}, maxR: 0, maxC: 0, filter: all(doc, 'autoFilter').length > 0 };
      var masters = {}, lastRow = 0;
      all(doc, 'col').forEach(function (c) {
        if (/^(1|true)$/.test(c.getAttribute('hidden') || '')) for (var i = +c.getAttribute('min'); i <= Math.min(+c.getAttribute('max'), 200); i++) sheet.hiddenCols[i] = 1;
      });
      all(doc, 'row').forEach(function (row) {
        var r = +(row.getAttribute('r') || lastRow + 1), lastCol = 0;
        lastRow = r;
        if (/^(1|true)$/.test(row.getAttribute('hidden') || '') || row.getAttribute('ht') === '0') sheet.hiddenRows[r] = 1;
        kids(row, 'c').forEach(function (c) {
          var m = (c.getAttribute('r') || '').match(/^([A-Z]+)/), col = m ? colNum(m[1]) : lastCol + 1;
          lastCol = col;
          var t = c.getAttribute('t') || 'n', v = kids(c, 'v')[0], f = kids(c, 'f')[0], s = +(c.getAttribute('s') || 0);
          var cell = { r: r, c: col, s: s, f: null, kind: 'empty', v: '', date: false };
          if (f) {
            var ft = f.textContent;
            if (f.getAttribute('t') === 'shared') {
              var si = f.getAttribute('si');
              if (ft) masters[si] = { f: ft, r: r, c: col };
              else if (masters[si]) ft = shift(masters[si].f, r - masters[si].r, col - masters[si].c);
            }
            cell.f = ft || null;
          }
          if (t === 's' && v) { cell.kind = 'text'; cell.v = shared[+v.textContent] || ''; }
          else if (t === 'inlineStr') { cell.kind = 'text'; cell.v = richText(c); }
          else if (t === 'str') { cell.kind = 'text'; cell.v = v ? v.textContent : ''; }
          else if (t === 'e') { cell.kind = 'err'; cell.v = v ? v.textContent : '#ERROR'; }
          else if (t === 'b') { cell.kind = 'bool'; cell.v = v && v.textContent === '1' ? 'TRUE' : 'FALSE'; }
          else if (v && v.textContent !== '') { cell.kind = 'num'; cell.v = Number(v.textContent); cell.date = !!isDate[s]; }
          if (cell.kind === 'text' && cell.v === '' && !cell.f) cell.kind = 'empty';
          if (cell.kind === 'empty' && !cell.f) return;
          sheet.cells[key(r, col)] = cell;
          if (r > sheet.maxR) sheet.maxR = r;
          if (col > sheet.maxC) sheet.maxC = col;
        });
      });
      if (sheet.maxR > 20000 || sheet.maxC > 200) throw new Error('big');
      sheets.push(sheet);
    }
    return { entries: entries, by: by, sheets: sheets };
  }

  // ---------------------------------------------------------------- text that should be a number or a date
  function cleanText(s) { return String(s).replace(/[\u00A0\u202F\u2007]/g, ' ').replace(/[\u200B-\u200D\uFEFF]/g, '').trim(); }
  function textNumber(s, comma) {
    var t = cleanText(s).replace(/^'/, '').replace(/\u2212/g, '-');
    if (!t || !/\d/.test(t)) return NaN;
    if (/^0\d+$/.test(t)) return NaN; // 00123 is a code, not an amount
    var pct = /%\s*\)?$/.test(t);
    if (comma) t = t.replace(/\./g, '').replace(',', '.');
    else if ((t.match(/\./g) || []).length > 1 && !/\d{1,3}(\.\d{3}){2,}/.test(t)) return NaN;
    var n = window.Tabla.numero(t);
    return pct ? n / 100 : n;
  }
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function textDate(s) {
    var t = cleanText(s), m;
    if (window.Tabla.fecha(t) && /^\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4}$/.test(t)) return /^\d{4}/.test(t) ? 'year-month-day' : (+t.split(/\D/)[0] > 12 ? 'day/month/year' : (+t.split(/\D/)[1] > 12 ? 'month/day/year' : 'ambiguous (day or month first?)'));
    m = t.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})[ -,]+(\d{2,4})$/) || t.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{2,4})$/);
    if (m && (MONTHS[String(m[1]).slice(0, 3).toLowerCase()] || MONTHS[String(m[2]).slice(0, 3).toLowerCase()])) return 'month written as a word';
    return '';
  }

  // ---------------------------------------------------------------- additive formulas: SUM, SUBTOTAL, +, -
  function splitTop(s, chars) {
    var out = [], depth = 0, cur = '', sign = '+', i, c;
    for (i = 0; i < s.length; i++) {
      c = s[i];
      if (c === '(') depth++;
      if (c === ')') depth--;
      if (!depth && chars.indexOf(c) > -1) { if (cur !== '') out.push({ sign: sign, t: cur }); sign = c; cur = ''; } else cur += c;
    }
    if (cur !== '') out.push({ sign: sign, t: cur });
    return out;
  }
  function parseRefs(t, sheet) {
    var m = t.match(/^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/), list = [], r, c, r1, r2, c1, c2;
    if (m) { c1 = colNum(m[1]); r1 = +m[2]; c2 = m[3] ? colNum(m[3]) : c1; r2 = m[4] ? +m[4] : r1; }
    else if ((m = t.match(/^\$?([A-Z]{1,3}):\$?([A-Z]{1,3})$/))) { c1 = colNum(m[1]); c2 = colNum(m[2]); r1 = 1; r2 = sheet.maxR; }
    else return null;
    if ((Math.abs(r2 - r1) + 1) * (Math.abs(c2 - c1) + 1) > 100000) return null;
    for (r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) list.push([r, c]);
    return list;
  }
  // Returns {refs:[{r,c,sign,skipHidden}], constant, hasSum, negative} or null when the formula is something else.
  function parseFormula(f, sheet) {
    var s = f.replace(/^=/, '').replace(/\s+/g, '').toUpperCase(), out = { refs: [], constant: 0, hasSum: false, negative: false, subtotal: false };
    if (!s || /[!"\[]/.test(s)) return null;
    var terms = splitTop(s, '+-'), i, j;
    for (i = 0; i < terms.length; i++) {
      var t = terms[i].t, sign = terms[i].sign === '-' ? -1 : 1, m, args, skip = false, direct = false;
      if (sign < 0) out.negative = true;
      if ((m = t.match(/^(SUM|SUBTOTAL)\((.*)\)$/))) {
        args = m[2].split(',');
        if (m[1] === 'SUBTOTAL') {
          var code = +args.shift();
          if (code !== 9 && code !== 109) return null;
          skip = code === 109 || sheet.filter; out.subtotal = true;
        }
        out.hasSum = true;
      } else { args = [t]; direct = true; }
      for (j = 0; j < args.length; j++) {
        if (/^-?\d+(\.\d+)?$/.test(args[j])) { out.constant += sign * Number(args[j]); continue; }
        var refs = parseRefs(args[j], sheet);
        if (!refs) return null;
        refs.forEach(function (x) { out.refs.push({ r: x[0], c: x[1], sign: sign, skip: skip, coerce: direct }); });
      }
    }
    return out.refs.length ? out : null;
  }

  // ---------------------------------------------------------------- analysis
  var TOTAL_WORD = /(^|[^a-z])(sub-?total|grand total|totals?|sum)($|[^a-z])/i;
  var ID_HEADER = /^(id|no\.?|#|num(ber)?|code|zip|phone|sku|ref(erence)?|year|po|invoice( (no\.?|number|#|id))?|account( (no\.?|number|#|code))?)$|\b(id|code|number|no\.)$/i;

  function analyzeSheet(sheet, comma) {
    var C = sheet.cells, issues = [], totals = [], marks = {};
    function at(r, c) { return C[key(r, c)]; }
    // Files written by some programs keep formulas without their results: work out the sums ourselves.
    var unsaved = {};
    function result(cell, depth) {
      var k = key(cell.r, cell.c);
      if (k in unsaved) return unsaved[k];
      unsaved[k] = NaN;
      var p = parseFormula(cell.f, sheet);
      if (p && depth < 30) unsaved[k] = p.refs.reduce(function (sum, x) {
        var y = at(x.r, x.c);
        if (!y || (x.skip && sheet.hiddenRows[x.r])) return sum;
        var v = y.kind === 'num' ? y.v : (y.kind === 'empty' && y.f ? result(y, depth + 1) : 0);
        return sum + x.sign * v;
      }, p.constant);
      return unsaved[k];
    }
    function numberIn(cell) {
      if (!cell || cell.date) return NaN;
      if (cell.f && cell.kind === 'empty') return result(cell, 0);
      if (cell.kind === 'num') return cell.v;
      if (cell.kind === 'text') return textNumber(cell.v, comma);
      return NaN;
    }
    function filled(cell) { return cell && (cell.kind !== 'empty' || !!cell.f) && !(cell.kind === 'text' && !cleanText(cell.v)); }
    function issue(type, sev, r, c, msg, fix) {
      var a = addr(r, c);
      issues.push({ type: type, sev: sev, cell: a, r: r, c: c, msg: msg, fix: fix });
      if (marks[a] !== 'problem') marks[a] = sev;
    }
    var r, c;

    // header row: the first row with two or more labels and numbers somewhere below it
    var header = 0, minData = Math.min(2, sheet.maxC);
    for (r = 1; r <= Math.min(sheet.maxR, 15) && !header; r++) {
      var labels = 0, numbers = 0, below = 0, years = [], k;
      for (c = 1; c <= sheet.maxC; c++) {
        var h = at(r, c);
        if (!filled(h)) continue;
        if (h.kind === 'text' && isNaN(textNumber(h.v, comma))) labels++; else if (h.kind === 'num' && h.v >= 1990 && h.v <= 2040 && h.v % 1 === 0 && !h.f) years.push(h.v);
        else numbers++;
      }
      // consecutive years (2025, 2026) are column headings, not amounts
      if (labels && years.every(function (y, i) { return !i || Math.abs(y - years[i - 1]) === 1; })) labels += years.length;
      for (k = r + 1; k <= Math.min(sheet.maxR, r + 6); k++) for (c = 1; c <= sheet.maxC; c++) if (!isNaN(numberIn(at(k, c)))) below++;
      if (labels >= minData && !numbers && below) header = r;
    }
    function headerText(col) { var x = header && at(header, col); return x && filled(x) ? cleanText(x.v) : 'Column ' + colName(col); }

    // total rows: labelled "total", or holding a SUM over cells above
    var parsed = {}, totalRow = {};
    Object.keys(C).forEach(function (k) { if (C[k].f) parsed[k] = parseFormula(C[k].f, sheet); });
    function verticalSum(cell) { var p = parsed[key(cell.r, cell.c)]; return !!(p && p.hasSum && p.refs.every(function (x) { return x.r !== cell.r; })); }
    var dated = {};
    Object.keys(C).forEach(function (k) { var x = C[k]; if (x.date || (x.kind === 'text' && textDate(x.v))) dated[x.r] = 1; });
    Object.keys(C).forEach(function (k) {
      var x = C[k];
      if (x.r === header) return;
      if (x.kind === 'text' && !x.f && x.v.length < 40 && TOTAL_WORD.test(x.v) && !dated[x.r]) totalRow[x.r] = x.v;
      if (verticalSum(x)) {
        var p = parsed[k];
        if (p.refs.every(function (y) { return y.c === x.c && y.r < x.r; })) totalRow[x.r] = totalRow[x.r] || 'Total';
      }
    });

    var dataRows = [];
    for (r = header + 1; r <= sheet.maxR; r++) {
      if (totalRow[r]) continue;
      var n = 0;
      for (c = 1; c <= sheet.maxC; c++) if (filled(at(r, c))) n++;
      if (n) dataRows.push({ r: r, n: n });
    }

    // column types
    var cols = [];
    for (c = 1; c <= sheet.maxC; c++) {
      var nonEmpty = 0, nums = 0, dates = 0, formulas = 0;
      dataRows.forEach(function (d) {
        var x = at(d.r, c);
        if (!filled(x)) return;
        nonEmpty++;
        if (x.f) formulas++;
        if (x.date || (x.kind === 'text' && textDate(x.v))) dates++;
        else if (!isNaN(numberIn(x))) nums++;
      });
      var name = headerText(c);
      var col = { c: c, name: name, nonEmpty: nonEmpty, formulas: formulas, type: 'text' };
      if (nonEmpty && (dates / nonEmpty >= 0.6 || (/date/i.test(name) && dates))) col.type = 'date';
      else if (nums >= 2 && nums / nonEmpty >= 0.6) col.type = ID_HEADER.test(name.trim()) ? 'id' : 'number';
      else if (nums === 1 && nonEmpty === 1) col.type = 'number';
      cols[c] = col;
    }
    var numberCols = cols.filter(function (x) { return x && x.type === 'number'; }).map(function (x) { return x.c; });

    // text-numbers, errors, unreadable values
    dataRows.concat(Object.keys(totalRow).map(function (x) { return { r: +x }; })).forEach(function (d) {
      numberCols.forEach(function (col) {
        var x = at(d.r, col);
        if (!filled(x) || x.kind !== 'text') return;
        var v = textNumber(x.v, comma);
        if (!isNaN(v)) issue('Number stored as text', 'problem', d.r, col, '"' + x.v + '" is text, so SUM ignores it.', 'Convert it to the number ' + money(v) + '.');
        else if (totalRow[d.r] || !numberCols.some(function (n) { return !isNaN(numberIn(at(d.r, n))); })) return;
        else if (/\d/.test(x.v) && /^[\sOolI\d.,$()-]+$/.test(x.v)) issue('Letter inside a number', 'problem', d.r, col, '"' + x.v + '" mixes letters with digits (O for zero, l for one).', 'Retype the number.');
        else issue('Text in a number column', 'check', d.r, col, '"' + x.v + '" is not a number, so it adds nothing to totals.', 'Type the amount, or leave the cell empty if there is none.');
      });
    });
    Object.keys(C).forEach(function (k) {
      var x = C[k];
      if (x.kind === 'err') issue('Error value', 'problem', x.r, x.c, x.v + ' breaks any total that includes this cell.', 'Fix the formula behind it, or wrap it in IFERROR if a blank is really intended.');
    });

    // ---------------- totals
    function blockFor(col, row, label) {
      var prev = header, i;
      for (i = row - 1; i > header; i--) if (totalRow[i] && filled(at(i, col))) { prev = i; break; }
      var set = dataRows.filter(function (d) { return d.r > prev && d.r < row; }).map(function (d) { return d.r; });
      var hasData = set.some(function (i2) { return !isNaN(numberIn(at(i2, col))); });
      if (!hasData || /grand/i.test(label || '')) set = dataRows.filter(function (d) { return d.r < row; }).map(function (d) { return d.r; });
      return set;
    }
    // A reference to a subtotal stands for the detail rows behind it.
    function expand(refs, depth) {
      var out = [];
      refs.forEach(function (x) {
        var cell = at(x.r, x.c);
        if (totalRow[x.r] && x.r !== header && depth < 4) {
          if (x.viaRange && x.subtotalCall && cell && /SUBTOTAL/i.test(cell.f || '')) return; // SUBTOTAL skips other SUBTOTALs
          var p = cell && parsed[key(x.r, x.c)];
          var inner = p && !p.negative ? p.refs : (cell && !cell.f ? blockFor(x.c, x.r, totalRow[x.r]).map(function (i) { return { r: i, c: x.c, sign: 1 }; }) : null);
          if (inner) { expand(inner, depth + 1).forEach(function (y) { out.push({ r: y.r, c: y.c, sign: y.sign * x.sign, skip: y.skip || x.skip, coerce: y.coerce }); }); return; }
          if (!cell) return;
        }
        out.push(x);
      });
      return out;
    }
    function excelValue(refs, constant) {
      return refs.reduce(function (s, x) {
        var cell = at(x.r, x.c);
        if (!cell || (x.skip && sheet.hiddenRows[x.r])) return s;
        var v = cell.kind === 'num' || (cell.kind === 'empty' && cell.f) || x.coerce ? numberIn(cell) : NaN;
        return isNaN(v) ? s : s + x.sign * v;
      }, constant || 0);
    }
    function record(cell, label, expected, p, note) {
      var written = cell.kind === 'num' ? cell.v : (cell.kind === 'text' ? textNumber(cell.v, comma) : NaN);
      var computed = false;
      if (cell.f && cell.kind === 'empty' && p) { written = excelValue(p.refs, p.constant); computed = true; }
      if (cell.kind === 'err') return;
      if (isNaN(written)) return;
      var should = 0, causes = [], explained = 0, expSet = {}, seen = {}, hiddenIn = [];
      expected.forEach(function (e) {
        expSet[key(e.r, e.c)] = 1;
        var v = numberIn(at(e.r, e.c));
        if (!isNaN(v)) { should += v; if (sheet.hiddenRows[e.r] && v) hiddenIn.push({ r: e.r, c: e.c, v: v }); }
      });
      should = round(should);
      function cause(r2, c2, effect, why) {
        var a = addr(r2, c2);
        causes.push({ cell: a, effect: round(effect), why: why });
        explained += effect;
        if (marks[a] !== 'problem') marks[a] = 'problem';
      }
      var formulaRefs = p && !p.negative ? expand(p.refs.map(function (x) { return { r: x.r, c: x.c, sign: x.sign, skip: x.skip, coerce: x.coerce, viaRange: p.refs.length > 1, subtotalCall: p.subtotal }; }), 0) : null;
      if (formulaRefs) {
        formulaRefs.forEach(function (x) {
          var k = key(x.r, x.c), cx = at(x.r, x.c), v = numberIn(cx);
          seen[k] = (seen[k] || 0) + 1;
          if (seen[k] > 1) { if (cx && cx.kind !== 'text' && !isNaN(v)) cause(x.r, x.c, v, 'Counted twice by the formula'); return; }
          if (x.skip && sheet.hiddenRows[x.r]) { if (expSet[k] && !isNaN(v)) cause(x.r, x.c, -v, 'In a hidden or filtered row that SUBTOTAL leaves out'); return; }
          if (!expSet[k]) { if (cx && cx.kind !== 'text' && v) cause(x.r, x.c, v, x.r === header ? 'The formula includes the header cell' : 'The formula adds a cell that is not one of the rows above'); return; }
          if (cx && cx.kind === 'text' && !x.coerce && !isNaN(v) && v) cause(x.r, x.c, -v, 'Stored as text, so the formula skips it');
        });
        expected.forEach(function (e) {
          var v = numberIn(at(e.r, e.c));
          if (!seen[key(e.r, e.c)] && !isNaN(v) && v) cause(e.r, e.c, -v, 'Left out: the formula range does not reach this row');
        });
        var excel = excelValue(p.refs, p.constant);
        if (!computed && differs(excel, written)) causes.push({ cell: addr(cell.r, cell.c), effect: round(written - excel), why: 'The saved result is out of date (Calculation may be set to Manual). Press F9 in Excel.' }), explained += written - excel;
        if (p.constant) causes.push({ cell: addr(cell.r, cell.c), effect: round(p.constant), why: 'A fixed number is typed inside the formula' }), explained += p.constant;
      }
      var gap = round(written - should), typed = !cell.f;
      if (typed && differs(gap, 0)) {
        var textCells = expected.filter(function (e) { var x = at(e.r, e.c); return x && x.kind === 'text' && !isNaN(numberIn(x)); });
        var textSum = textCells.reduce(function (s, e) { return s + numberIn(at(e.r, e.c)); }, 0);
        var hidSum = hiddenIn.reduce(function (s, e) { return s + e.v; }, 0);
        if (textCells.length && !differs(gap, -textSum)) textCells.forEach(function (e) { cause(e.r, e.c, -numberIn(at(e.r, e.c)), 'Stored as text: the typed total matches a sum that skipped it'); });
        else if (hiddenIn.length && !differs(gap, -hidSum)) hiddenIn.forEach(function (e) { cause(e.r, e.c, -e.v, 'Hidden row: the typed total does not include it'); });
      }
      var rest = round(gap - explained);
      var wrong = differs(gap, 0);
      var hints = wrong && differs(rest, 0) ? gapHints(rest, expected.map(function (e) { return { a: addr(e.r, e.c), v: numberIn(at(e.r, e.c)) }; })) : [];
      var t = { cell: addr(cell.r, cell.c), r: cell.r, c: cell.c, label: label, formula: cell.f ? '=' + cell.f : '', written: round(written), should: should, diff: gap, rest: rest, causes: causes, hints: hints, hidden: hiddenIn.map(function (e) { return { cell: addr(e.r, e.c), v: e.v }; }), status: wrong ? 'wrong' : 'ok', note: note || '', expected: expected, rows: !!note };
      if (!wrong && typed) t.warn = 'It matches today, but the number is typed by hand and will not update.';
      else if (!wrong && t.hidden.length) t.warn = 'Correct, but it includes hidden or filtered rows, so the rows you can see do not add up to it.';
      else if (!wrong && causes.length) t.warn = 'The result matches, but the formula has a problem below.';
      totals.push(t);
      if (wrong) marks[t.cell] = 'problem'; else if (t.warn && !marks[t.cell]) marks[t.cell] = 'check';
    }

    var done = {};
    Object.keys(totalRow).map(Number).sort(function (a, b) { return a - b; }).forEach(function (row) {
      numberCols.forEach(function (col) {
        var cell = at(row, col);
        if (!cell) return;
        var p = parsed[key(row, col)];
        if (cell.f && !p) return; // products, averages, lookups: not a sum of rows
        if (p && (p.negative || p.refs.every(function (x) { return x.r === row; }))) return;
        var rows = blockFor(col, row, totalRow[row]);
        // A plain "Total" whose formula reaches above an earlier subtotal is a grand total.
        if (p && /^\s*(totals?|overall.*)\s*:?\s*$/i.test(totalRow[row])) {
          for (var up = row - 1; up > header; up--) if (totalRow[up] && filled(at(up, col))) {
            if (p.refs.some(function (x) { return x.r < up; })) rows = dataRows.filter(function (d) { return d.r < row; }).map(function (d) { return d.r; });
            break;
          }
        }
        if (!rows.length) return;
        done[key(row, col)] = 1;
        record(cell, headerText(col) + ' · ' + cleanText(totalRow[row]), rows.map(function (i) { return { r: i, c: col }; }), p);
      });
    });
    // SUM formulas placed elsewhere (a summary box beside or above the table)
    Object.keys(C).forEach(function (k) {
      var cell = C[k], p = parsed[k];
      if (done[k] || !cell.f || !verticalSum(cell) || p.negative || totalRow[cell.r]) return;
      var col = p.refs[0].c;
      if (!p.refs.every(function (x) { return x.c === col; }) || col === cell.c) return;
      var rows = dataRows.filter(function (d) { return d.r !== cell.r; }).map(function (d) { return { r: d.r, c: col }; });
      done[k] = 1;
      record(cell, 'Sum of ' + headerText(col), rows, p);
    });
    // totals that run across a row
    numberCols.forEach(function (col) {
      if (!/total|sum/i.test(headerText(col))) return;
      var left = numberCols.filter(function (x) { return x < col && !/total|sum/i.test(headerText(x)); });
      if (left.length < 2) return;
      var votes = {}, best = null, matches = 0, rows = 0;
      dataRows.forEach(function (d) {
        var p = parsed[key(d.r, col)], cell = at(d.r, col);
        if (!cell) return;
        rows++;
        if (p && p.hasSum && p.refs.every(function (x) { return x.r === d.r; })) { var sig = p.refs.map(function (x) { return x.c; }).join(','); votes[sig] = (votes[sig] || 0) + 1; }
        var s = left.reduce(function (a, x) { var v = numberIn(at(d.r, x)); return a + (isNaN(v) ? 0 : v); }, 0);
        if (!differs(s, numberIn(cell))) matches++;
      });
      Object.keys(votes).forEach(function (s) { if (!best || votes[s] > votes[best]) best = s; });
      var use = best && votes[best] >= rows * 0.5 ? best.split(',').map(Number) : (matches >= rows * 0.6 ? left : null);
      if (!use) return;
      dataRows.forEach(function (d) {
        var cell = at(d.r, col), p = parsed[key(d.r, col)];
        if (!cell || (cell.f && !p)) return;
        var before = totals.length;
        record(cell, 'Row ' + d.r + ' · ' + headerText(col), use.map(function (x) { return { r: d.r, c: x }; }), p, 'row');
        var t = totals[before];
        if (t && t.status === 'ok' && !t.causes.length) { totals.pop(); if (marks[t.cell] === 'check') delete marks[t.cell]; }
      });
    });

    // ---------------- other checks
    cols.forEach(function (col) {
      if (!col) return;
      var cc = col.c;
      if (col.type === 'number') {
        var vals = [];
        dataRows.forEach(function (d) { var v = numberIn(at(d.r, cc)); if (!isNaN(v)) vals.push({ r: d.r, v: v }); });
        if (!vals.length) return;
        var first = vals[0].r, last = vals[vals.length - 1].r;
        dataRows.forEach(function (d) {
          if (d.r > first && d.r < last && d.n >= 2 && !filled(at(d.r, cc))) issue('Empty cell in a number column', 'check', d.r, cc, col.name + ' is empty on a row that has other data.', 'Enter the amount, or 0 if it really is zero.');
        });
        if (col.formulas >= 4 && col.formulas / col.nonEmpty >= 0.7) dataRows.forEach(function (d) {
          var x = at(d.r, cc);
          if (filled(x) && !x.f) issue('Typed over a formula', 'problem', d.r, cc, 'The other cells in this column are formulas; this one is typed by hand.', 'Copy the formula from the cell above.');
        });
        if (vals.length >= 8) {
          var sorted = vals.map(function (x) { return x.v; }).sort(function (a, b) { return a - b; });
          var med = sorted[Math.floor(sorted.length / 2)];
          var dev = sorted.map(function (x) { return Math.abs(x - med); }).sort(function (a, b) { return a - b; })[Math.floor(sorted.length / 2)] * 1.4826;
          var positive = vals.filter(function (x) { return x.v > 0; }).length / vals.length;
          vals.forEach(function (x) {
            if (x.v < 0 && positive >= 0.9) issue('Unexpected negative', 'check', x.r, cc, money(x.v) + ' is negative while almost every other value is positive.', 'Check the sign.');
            else if (dev > 0 && Math.abs(x.v - med) / dev > 5 && Math.abs(x.v) > Math.abs(med) * 10) issue('Unusually large value', 'check', x.r, cc, money(x.v) + ' is far from the typical ' + money(med) + '.', 'Check for an extra digit or a lost decimal point.');
          });
        }
      }
      if (col.type === 'date') {
        var real = 0, kinds = {}, texts = [];
        dataRows.forEach(function (d) {
          var x = at(d.r, cc);
          if (!filled(x)) return;
          if (x.date) real++;
          else if (x.kind === 'text') { var f = textDate(x.v); texts.push({ r: d.r, v: x.v, f: f }); if (f) kinds[f] = 1; }
          else issue('Not a date', 'check', d.r, cc, money(x.v) + ' is a plain number in a date column.', 'Type the date, or format the cell as a date if it is a date serial.');
        });
        var count = {}, common = '';
        texts.forEach(function (t) { if (t.f) { count[t.f] = (count[t.f] || 0) + 1; if (!common || count[t.f] > count[common]) common = t.f; } });
        texts.forEach(function (t) {
          if (!t.f) issue('Not a date', 'check', t.r, cc, '"' + t.v + '" is not a readable date.', 'Type a real date.');
          else if (real) issue('Date stored as text', 'problem', t.r, cc, '"' + t.v + '" is text while other dates are real dates. Sorting and monthly sums will miss it.', 'Retype it as a date (format read: ' + t.f + ').');
          else if (Object.keys(kinds).length > 1 && t.f !== common) issue('Mixed date formats', 'check', t.r, cc, '"' + t.v + '" looks like ' + t.f + '; this column mixes formats.', 'Use one format, ideally year-month-day.');
        });
      }
    });
    // duplicates: two rows with the same values in every column
    var rowsSeen = {};
    dataRows.forEach(function (d) {
      if (d.n < 2) return;
      var parts = [], c2, hasText = false;
      for (c2 = 1; c2 <= sheet.maxC; c2++) {
        var x = at(d.r, c2), v = x ? numberIn(x) : NaN;
        if (cols[c2] && cols[c2].type === 'number' && /total|sum|balance/i.test(cols[c2].name)) continue;
        parts.push(!filled(x) ? '' : isNaN(v) ? window.Tabla.norm(x.v) : String(round(v)));
        if (filled(x) && (isNaN(v) || x.date)) hasText = true;
      }
      for (c2 = 1; c2 <= sheet.maxC; c2++) { var u = at(d.r, c2); if (u && u.f && u.kind === 'empty' && isNaN(numberIn(u))) return; }
      var sig = parts.join('|');
      if (rowsSeen[sig] && hasText) issue('Possible duplicate row', 'check', d.r, 1, 'Row ' + d.r + ' repeats row ' + rowsSeen[sig] + '.', 'Confirm it is not the same entry twice before deleting anything.');
      else rowsSeen[sig] = d.r;
    });
    var hiddenData = dataRows.filter(function (d) { return sheet.hiddenRows[d.r]; }).map(function (d) { return d.r; });
    if (hiddenData.length) issues.push({ type: 'Hidden or filtered rows', sev: 'check', cell: hiddenData.slice(0, 8).map(function (x) { return 'row ' + x; }).join(', '), r: hiddenData[0], c: 1, msg: hiddenData.length + ' row(s) with data are not visible. SUM still adds them.', fix: 'Unhide all rows (select all, then Unhide) or clear the filter before comparing.' });

    var columns = numberCols.map(function (col) {
      var excel = 0, every = 0, text = 0;
      dataRows.forEach(function (d) {
        var x = at(d.r, col), v = numberIn(x);
        if (isNaN(v)) return;
        every += v;
        if (x.kind === 'text') text++; else excel += v;
      });
      return { c: col, name: headerText(col), excel: round(excel), all: round(every), text: text };
    });

    var blind = Object.keys(C).filter(function (k) { return C[k].f && C[k].kind === 'empty' && !parsed[k]; });
    if (blind.length) issues.push({ type: 'Formulas without a saved result', sev: 'check', cell: addr(C[blind[0]].r, C[blind[0]].c), r: C[blind[0]].r, c: C[blind[0]].c, msg: blind.length + ' formula(s) have no stored value, so totals that depend on them could not be checked.', fix: 'Open the file in Excel, save it, and check it again.' });
    totals.sort(function (a, b) { return (a.status === 'wrong' ? 0 : a.warn ? 1 : 2) - (b.status === 'wrong' ? 0 : b.warn ? 1 : 2) || a.r - b.r || a.c - b.c; });
    issues.sort(function (a, b) { return (a.sev === 'problem' ? 0 : 1) - (b.sev === 'problem' ? 0 : 1) || a.r - b.r || a.c - b.c; });
    return { sheet: sheet, name: sheet.name, header: header, totals: totals, issues: issues, columns: columns, cols: cols, marks: marks, dataRows: dataRows, totalRow: totalRow };
  }

  // What could explain a gap between two totals.
  function gapHints(gap, items) {
    var out = [], g = Math.abs(gap);
    if (g < 0.005) return out;
    items.forEach(function (x) {
      if (isNaN(x.v) || !x.v || out.length > 4) return;
      if (!differs(Math.abs(x.v), g)) out.push(x.a + ' is exactly the gap (' + money(x.v) + '): it may be missing, added twice or entered by mistake.');
      else if (!differs(Math.abs(x.v) * 2, g)) out.push(x.a + ' is half the gap (' + money(x.v) + '): its sign may be flipped.');
    });
    var cents = Math.round(g * 100);
    if (cents % 9 === 0) out.push('The gap divides by 9, a common sign of two swapped digits (54 typed as 45) or a shifted decimal point.');
    if (g < 0.05) out.push('A gap of a few cents usually means rounding: cells show 2 decimals but hold more.');
    return out;
  }

  function analyze(book, opts) {
    opts = opts || {};
    return book.sheets.filter(function (s) { return !s.hidden && s.maxR && s.name !== 'Checker report'; }).map(function (s) { return analyzeSheet(s, opts.decimalComma); });
  }

  // ---------------------------------------------------------------- marked copy
  function el(doc, tag, attrs, text) {
    var e = doc.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function rowNode(doc, data, r) {
    var rows = kids(data, 'row'), i, last = 0;
    if (!data.__rows) { data.__rows = {}; rows.forEach(function (x) { last = +(x.getAttribute('r') || last + 1); x.setAttribute('r', last); data.__rows[last] = x; }); }
    if (data.__rows[r]) return data.__rows[r];
    var row = el(doc, 'row', { r: r }), next = null;
    for (i = 0; i < rows.length; i++) if (+rows[i].getAttribute('r') > r) { next = rows[i]; break; }
    data.insertBefore(row, next);
    data.__rows[r] = row;
    return row;
  }
  function cellNode(doc, data, r, c) {
    var row = rowNode(doc, data, r), list = kids(row, 'c'), i, next = null, last = 0;
    row.removeAttribute('spans');
    for (i = 0; i < list.length; i++) {
      var m = (list[i].getAttribute('r') || '').match(/^([A-Z]+)/), col = m ? colNum(m[1]) : last + 1;
      last = col;
      list[i].setAttribute('r', addr(r, col));
      if (col === c) return list[i];
      if (col > c && !next) next = list[i];
    }
    var n = el(doc, 'c', { r: addr(r, c) });
    row.insertBefore(n, next);
    return n;
  }
  function setContent(doc, node, o) {
    while (node.firstChild) node.removeChild(node.firstChild);
    node.removeAttribute('t');
    if (o.f) { node.appendChild(el(doc, 'f', {}, o.f)); if (o.v != null) node.appendChild(el(doc, 'v', {}, o.v)); }
    else if (typeof o.v === 'number') node.appendChild(el(doc, 'v', {}, o.v));
    else if (o.v != null && o.v !== '') {
      node.setAttribute('t', 'inlineStr');
      var is = el(doc, 'is'), t = el(doc, 't', {}, String(o.v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''));
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      is.appendChild(t); node.appendChild(is);
    }
  }
  function ranges(cells) {
    var out = [], i, a = null, b = null;
    cells.forEach(function (x) {
      if (b && x.c === b.c && x.r === b.r + 1) { b = x; return; }
      if (a) out.push(a === b ? addr(a.r, a.c) : addr(a.r, a.c) + ':' + addr(b.r, b.c));
      a = b = x;
    });
    if (a) out.push(a === b ? addr(a.r, a.c) : addr(a.r, a.c) + ':' + addr(b.r, b.c));
    return out;
  }
  function serialize(doc) {
    var s = new XMLSerializer().serializeToString(doc);
    return s.indexOf('<?xml') === 0 ? s : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
  }

  async function markedCopy(book, results, opts) {
    opts = opts || {};
    var entries = book.entries.slice(), changed = {};
    function put(name, text) {
      var b = new TextEncoder().encode(text), e = { name: name, method: 0, crc: crc32(b), size: b.length, raw: b }, i;
      for (i = 0; i < entries.length; i++) if (entries[i].name === name) { entries[i] = e; return; }
      entries.push(e);
    }
    // styles: two highlight fills plus bold
    var st = xmlDoc(await entryText(book.by['xl/styles.xml']));
    var root = st.documentElement, fills = kids(root, 'fills')[0], xfs = kids(root, 'cellXfs')[0], fonts = kids(root, 'fonts')[0];
    function addFill(rgb) {
      var f = el(st, 'fill'), p = el(st, 'patternFill', { patternType: 'solid' });
      p.appendChild(el(st, 'fgColor', { rgb: rgb })); p.appendChild(el(st, 'bgColor', { indexed: 64 })); f.appendChild(p); fills.appendChild(f);
      fills.setAttribute('count', kids(fills, 'fill').length);
      return kids(fills, 'fill').length - 1;
    }
    var fill = { problem: addFill('FFF8B4B4'), check: addFill('FFFFE699') }, headFill = addFill('FFDDEBD9');
    var bold = el(st, 'font'); bold.appendChild(el(st, 'b')); bold.appendChild(el(st, 'sz', { val: 11 })); bold.appendChild(el(st, 'name', { val: 'Calibri' })); fonts.appendChild(bold); fonts.setAttribute('count', kids(fonts, 'font').length);
    var boldId = kids(fonts, 'font').length - 1, made = {};
    function style(base, attrs, tag) {
      var k = base + tag;
      if (made[k] != null) return made[k];
      var src = kids(xfs, 'xf')[base] || kids(xfs, 'xf')[0], x = src.cloneNode(true);
      Object.keys(attrs).forEach(function (a) { x.setAttribute(a, attrs[a]); });
      xfs.appendChild(x); xfs.setAttribute('count', kids(xfs, 'xf').length);
      made[k] = kids(xfs, 'xf').length - 1;
      return made[k];
    }
    function marked(base, sev) { return style(base, { fillId: fill[sev], applyFill: 1 }, sev); }
    var headStyle = style(0, { fillId: headFill, fontId: boldId, applyFill: 1, applyFont: 1 }, 'head');
    var numStyle = style(0, { numFmtId: 4, applyNumberFormat: 1 }, 'num');

    var fixedNotes = [];
    for (var i = 0; i < results.length; i++) {
      var res = results[i], sheet = res.sheet;
      var doc = xmlDoc(await entryText(book.by[sheet.path])), data = all(doc, 'sheetData')[0];
      Object.keys(res.marks).forEach(function (a) {
        var m = a.match(/^([A-Z]+)(\d+)$/), node = cellNode(doc, data, +m[2], colNum(m[1]));
        node.setAttribute('s', marked(+(node.getAttribute('s') || 0), res.marks[a]));
      });
      // corrected columns, to the right of the data
      var need = {};
      res.columns.forEach(function (col) { if (col.text) need[col.c] = 1; });
      res.totals.forEach(function (t) { if (t.status === 'wrong') need[t.c] = t.rows ? 'row' : 1; });
      var next = sheet.maxC + 2, added = [];
      Object.keys(need).map(Number).forEach(function (col) {
        var head = res.header || 0, name = res.cols[col] ? res.cols[col].name : 'Column ' + colName(col), target = next++;
        added.push(target);
        fixedNotes.push([res.name, colName(target), name + ' (fixed)', 'Corrected copy of column ' + colName(col) + '. The original column is unchanged.']);
        var hn = cellNode(doc, data, head || 1, target);
        if (head) { setContent(doc, hn, { v: name + ' (fixed)' }); hn.setAttribute('s', headStyle); }
        if (need[col] === 'row') {
          res.dataRows.forEach(function (d) {
            var t = res.totals.filter(function (x) { return x.r === d.r && x.c === col; })[0];
            var src = sheet.cells[key(d.r, col)];
            if (!src) return;
            var n = cellNode(doc, data, d.r, target);
            var refs = t ? t.expected : null;
            if (refs) setContent(doc, n, { f: 'SUM(' + refs.map(function (x) { var s2 = sheet.cells[key(x.r, x.c)]; return s2 && s2.kind === 'text' && !isNaN(textNumber(s2.v, opts.decimalComma)) ? textNumber(s2.v, opts.decimalComma) : addr(x.r, x.c); }).join(',') + ')', v: t.should });
            else setContent(doc, n, { f: addr(d.r, col), v: src.kind === 'num' ? src.v : null });
            n.setAttribute('s', numStyle);
          });
          return;
        }
        var lastRow = 0;
        res.dataRows.forEach(function (d) {
          var src = sheet.cells[key(d.r, col)];
          if (!src || d.r <= head) return;
          if (src.kind === 'empty' && src.f) { var fn = cellNode(doc, data, d.r, target); setContent(doc, fn, { f: addr(d.r, col) }); fn.setAttribute('s', numStyle); lastRow = d.r; return; }
          var v = src.kind === 'num' ? src.v : (src.kind === 'text' ? textNumber(src.v, opts.decimalComma) : NaN);
          if (isNaN(v)) return;
          var n = cellNode(doc, data, d.r, target);
          if (src.kind === 'num') setContent(doc, n, { f: addr(d.r, col), v: v }); else setContent(doc, n, { v: v });
          n.setAttribute('s', numStyle);
          lastRow = d.r;
        });
        var totalsHere = res.totals.filter(function (t) { return t.c === col && !t.rows; });
        totalsHere.forEach(function (t) {
          var n = cellNode(doc, data, t.r, target);
          var rg = ranges(t.expected.map(function (e) { return { r: e.r, c: target }; }));
          setContent(doc, n, { f: rg.length > 30 ? 'SUM(' + rg.slice(0, 30).join(',') + ')+SUM(' + rg.slice(30).join(',') + ')' : 'SUM(' + rg.join(',') + ')', v: t.should });
          n.setAttribute('s', style(numStyle, { fontId: boldId, applyFont: 1 }, 'boldnum'));
        });
        if (!totalsHere.length && lastRow) {
          var rows = res.dataRows.filter(function (d) { return d.r > head && d.r <= lastRow; }).map(function (d) { return { r: d.r, c: target }; });
          var sum = res.columns.filter(function (x) { return x.c === col; })[0];
          var tn = cellNode(doc, data, lastRow + 2, target);
          setContent(doc, tn, { f: 'SUM(' + ranges(rows).join(',') + ')', v: sum ? sum.all : null });
          tn.setAttribute('s', style(numStyle, { fontId: boldId, applyFont: 1 }, 'boldnum'));
        }
      });
      if (added.length) {
        var colsNode = kids(doc.documentElement, 'cols')[0];
        if (!colsNode) { colsNode = el(doc, 'cols'); doc.documentElement.insertBefore(colsNode, data); }
        added.forEach(function (t) {
          var overlaps = kids(colsNode, 'col').some(function (x) { return +x.getAttribute('min') <= t && +x.getAttribute('max') >= t; });
          if (!overlaps) colsNode.appendChild(el(doc, 'col', { min: t, max: t, width: 18, customWidth: 1 }));
        });
        var sorted = kids(colsNode, 'col').sort(function (a, b) { return a.getAttribute('min') - b.getAttribute('min'); });
        sorted.forEach(function (x) { colsNode.appendChild(x); });
      }
      var dim = kids(doc.documentElement, 'dimension')[0];
      if (dim) dim.parentNode.removeChild(dim);
      put(sheet.path, serialize(doc));
    }

    // report sheet
    var rows = [['Spreadsheet Checker report'], ['Red cells are problems. Yellow cells are worth checking. Your original file was not modified.'], [], ['TOTALS'], ['Sheet', 'Cell', 'Total', 'Written', 'Should be', 'Difference', 'Result']];
    var heads = { 0: 1, 3: 1, 4: 1 };
    results.forEach(function (res) { res.totals.forEach(function (t) { rows.push([res.name, t.cell, t.label, t.written, t.should, t.diff, t.status === 'wrong' ? 'WRONG' : (t.warn || 'OK')]); }); });
    rows.push([], ['WHY']); heads[rows.length - 1] = 1;
    rows.push(['Sheet', 'Total cell', 'Cell', 'Effect on total', 'Reason']); heads[rows.length - 1] = 1;
    results.forEach(function (res) { res.totals.forEach(function (t) {
      t.causes.forEach(function (x) { rows.push([res.name, t.cell, x.cell, x.effect, x.why]); });
      if (t.status === 'wrong' && differs(t.rest, 0)) rows.push([res.name, t.cell, '', t.rest, 'Not explained by any cell rule. ' + t.hints.join(' ')]);
    }); });
    rows.push([], ['ALL FINDINGS']); heads[rows.length - 1] = 1;
    rows.push(['Sheet', 'Cell', 'Finding', 'What happens', 'What to do']); heads[rows.length - 1] = 1;
    results.forEach(function (res) { res.issues.forEach(function (x) { rows.push([res.name, x.cell, x.type, x.msg, x.fix]); }); });
    if (fixedNotes.length) { rows.push([], ['CORRECTED COLUMNS']); heads[rows.length - 1] = 1; rows.push(['Sheet', 'Column', 'Header', 'Note']); heads[rows.length - 1] = 1; rows = rows.concat(fixedNotes); }

    var rdoc = xmlDoc('<worksheet xmlns="' + NS + '"><cols/><sheetData/></worksheet>'), rcols = all(rdoc, 'cols')[0], rdata = all(rdoc, 'sheetData')[0];
    [18, 12, 30, 22, 46, 40, 40].forEach(function (w, n) { rcols.appendChild(el(rdoc, 'col', { min: n + 1, max: n + 1, width: w, customWidth: 1 })); });
    var wrap = style(0, { applyAlignment: 1 }, 'wrap'), wx = kids(xfs, 'xf')[wrap];
    kids(wx, 'alignment').forEach(function (x) { wx.removeChild(x); });
    wx.insertBefore(el(st, 'alignment', { wrapText: 1, vertical: 'top' }), wx.firstChild);
    rows.forEach(function (row, ri) {
      var rn = el(rdoc, 'row', { r: ri + 1 });
      row.forEach(function (v, ci) {
        var n = el(rdoc, 'c', { r: addr(ri + 1, ci + 1) });
        setContent(rdoc, n, { v: v });
        n.setAttribute('s', heads[ri] ? headStyle : typeof v === 'number' ? numStyle : ri > 4 ? wrap : 0);
        rn.appendChild(n);
      });
      rdata.appendChild(rn);
    });

    var wbx = xmlDoc(await entryText(book.by['xl/workbook.xml'])), relx = xmlDoc(await entryText(book.by['xl/_rels/workbook.xml.rels'])), ct = xmlDoc(await entryText(book.by['[Content_Types].xml']));
    var sheetsNode = all(wbx, 'sheets')[0], existing = kids(sheetsNode, 'sheet'), names = {}, maxId = 0, name = 'Checker report', n2 = 2;
    existing.forEach(function (s) { names[s.getAttribute('name').toLowerCase()] = 1; maxId = Math.max(maxId, +s.getAttribute('sheetId')); });
    while (names[name.toLowerCase()]) name = 'Checker report ' + (n2++);
    var file = 'worksheets/checker_report.xml', k2 = 2;
    while (book.by['xl/' + file]) file = 'worksheets/checker_report' + (k2++) + '.xml';
    var RELNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    var sn = el(wbx, 'sheet', { name: name, sheetId: maxId + 1 });
    sn.setAttributeNS(RELNS, 'r:id', 'rIdChecker');
    sheetsNode.appendChild(sn);
    var rn2 = relx.createElementNS(relx.documentElement.namespaceURI, 'Relationship');
    rn2.setAttribute('Id', 'rIdChecker'); rn2.setAttribute('Type', RELNS + '/worksheet'); rn2.setAttribute('Target', file);
    relx.documentElement.appendChild(rn2);
    var ov = ct.createElementNS(ct.documentElement.namespaceURI, 'Override');
    ov.setAttribute('PartName', '/xl/' + file); ov.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');
    ct.documentElement.appendChild(ov);
    put('xl/' + file, serialize(rdoc));
    put('xl/workbook.xml', serialize(wbx));
    put('xl/_rels/workbook.xml.rels', serialize(relx));
    put('[Content_Types].xml', serialize(ct));
    put('xl/styles.xml', serialize(st));
    return writeZip(entries);
  }

  // ---------------------------------------------------------------- pasted text and CSV become a workbook
  async function bookFromText(text, comma) {
    var BLANK = '\u0001';
    var safe = String(text).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(function (l) { return /^[\t,;|]*$/.test(l) ? BLANK : l; }).join('\n');
    var rows = window.Tabla.leerTexto(safe).map(function (f) { return f.map(function (v) { return v === BLANK ? '' : v; }); });
    if (rows.length < 2) throw new Error('empty');
    var out = rows.map(function (f) {
      return f.map(function (v) {
        // Cleanly formatted numbers are read as numbers; apostrophes, letters and odd values stay as text.
        if (/^'/.test(v)) return v;
        var n = textNumber(v, comma);
        return isNaN(n) ? v : n;
      });
    });
    return readBook(await window.Tabla.crearXLSX([{ nombre: 'Data', filas: out, encabezado: false }]).arrayBuffer());
  }

  window.Checker = { readBook: readBook, analyze: analyze, markedCopy: markedCopy, bookFromText: bookFromText, textNumber: textNumber, gapHints: gapHints, money: money, addr: addr, colName: colName };
})();
