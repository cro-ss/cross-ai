/* Mail Merge Preview: checking engine. Pure functions, no network, no storage. */
(function (root) {
  'use strict';
  var TAG = /\{\{[ \t]*([^{}<>\n]+?)[ \t]*\}\}|<<[ \t]*([^<>{}\n]+?)[ \t]*>>|«[ \t]*([^«»\n]+?)[ \t]*»/g;
  var MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  var SHEET_ERROR = /^(#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|ERROR!)|#{4,}$)/i;
  var PLACEHOLDER = /^(n\/?a|tbd|tba|todo|x{3,}|\?+|-+|null|undefined|nan)$/i;
  var TYPOS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'outlok.com': 'outlook.com' };

  function key(s) { return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function loose(s) { return key(s).replace(/[^a-z0-9]/g, ''); }
  function distance(a, b) {
    var i, j, prev = [], cur;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }

  /* Splits a text into plain pieces and tag pieces. */
  function parse(text) {
    var parts = [], last = 0, m, re = new RegExp(TAG.source, 'g');
    text = String(text || '');
    while ((m = re.exec(text))) {
      if (m.index > last) parts.push({ text: text.slice(last, m.index) });
      parts.push({ tag: (m[1] || m[2] || m[3]).trim(), raw: m[0] });
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return parts;
  }

  /* Broken tags left in the text: unbalanced braces, or a column name inside single brackets. */
  function malformed(text, headers) {
    var out = [], rest = parse(text).map(function (p) { return p.tag ? ' ' : p.text; }).join('');
    var names = headers.map(key), m, re;
    rest.split('\n').forEach(function (line) {
      var b = line.match(/(\{\{|<<)[^{}<>]{0,40}[}>]?|[{<]?[^{}<>]{0,40}(\}\}|>>)/g);
      if (b) b.forEach(function (x) { out.push(x.trim()); });
    });
    re = /\{([^{}\n]+)\}|\[([^\[\]\n]+)\]|<([^<>\n]+)>/g;
    var clean = rest.replace(/\{\{|\}\}|<<|>>/g, ' ');
    while ((m = re.exec(clean))) {
      if (names.indexOf(key(m[1] || m[2] || m[3])) > -1) out.push(m[0]);
    }
    return out;
  }

  function findColumn(tag, headers) {
    var i;
    for (i = 0; i < headers.length; i++) if (headers[i] === tag) return { col: i, exact: true };
    for (i = 0; i < headers.length; i++) if (key(headers[i]) === key(tag)) return { col: i, exact: false };
    var best = -1, score = 99;
    for (i = 0; i < headers.length; i++) {
      var a = loose(tag), b = loose(headers[i]);
      if (!a || !b) continue;
      var d = distance(a, b);
      if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) > -1 || b.indexOf(a) > -1)) d = Math.min(d, 2);
      if (d < score) { score = d; best = i; }
    }
    return { col: -1, suggestion: score <= 2 ? headers[best] : '' };
  }

  function dateInfo(v) {
    var s = String(v).trim(), m;
    function ok(y, mo, d) {
      if (y < 100) y += 2000;
      var f = new Date(Date.UTC(y, mo - 1, d));
      return f.getUTCMonth() === mo - 1 && f.getUTCDate() === d;
    }
    if ((m = s.match(/^(\d{4})([-\/])(\d{1,2})\2(\d{1,2})(?:[ T]\d{1,2}:.*)?$/))) return { fmt: 'YYYY' + m[2] + 'MM' + m[2] + 'DD', valid: ok(+m[1], +m[3], +m[4]) };
    if ((m = s.match(/^(\d{1,2})([-\/.])(\d{1,2})\2(\d{2}|\d{4})(?: \d{1,2}:.*)?$/))) {
      var a = +m[1], b = +m[3], y = +m[4];
      return { fmt: 'NN' + m[2] + 'NN' + m[2] + (m[4].length === 2 ? 'YY' : 'YYYY'), valid: ok(y, a, b) || ok(y, b, a), dayFirst: a > 12 && b <= 12, monthFirst: b > 12 && a <= 12, ambiguous: a <= 12 && b <= 12 && a !== b };
    }
    var monthIndex = function (w) { return ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(w.slice(0, 3).toLowerCase()) + 1; };
    var width = function (w) { w = w.toLowerCase(); return w === 'may' ? '' : (w.length <= 3 || w === 'sept') ? 'Mon' : 'Month'; };
    if ((m = s.match(new RegExp('^(?:[a-z]+day,? )?(' + MONTHS + ')\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})$', 'i')))) return { fmt: 'Month D, YYYY', width: width(m[1]), valid: ok(+m[3], monthIndex(m[1]), +m[2]) };
    if ((m = s.match(new RegExp('^(\\d{1,2})(?:st|nd|rd|th)?[ -](' + MONTHS + ')\\.?[ -](\\d{2}|\\d{4})$', 'i')))) return { fmt: 'D Month YYYY', width: width(m[2]), valid: ok(+m[3], monthIndex(m[2]), +m[1]) };
    return null;
  }

  function amountInfo(v) {
    var s = String(v).trim();
    var m = s.match(/^[-(]?\s*(US\$|USD|EUR|GBP|[$€£])?\s*-?(\d[\d.,' \u00a0]*)\s*(USD|EUR|GBP|[€£$])?\)?$/i);
    if (!m) return null;
    var num = m[2].trim(), dec = '', places = 0, group = '', d;
    if ((d = num.match(/([.,])(\d+)$/)) && (d[2].length !== 3 || (num.indexOf(d[1] === '.' ? ',' : '.') > -1))) { dec = d[1]; places = d[2].length; num = num.slice(0, -d[0].length); }
    var g = num.match(/[.,' \u00a0]/);
    if (g) group = g[0];
    return { symbol: ((m[1] || '') + (m[3] ? ' after ' + m[3] : '')).toUpperCase(), dec: dec, places: places, group: group, big: num.replace(/\D/g, '').length >= 4 };
  }

  function majority(list) {
    var n = {}, best = null;
    list.forEach(function (x) { n[x] = (n[x] || 0) + 1; if (best === null || n[x] > n[best]) best = x; });
    return best;
  }

  /* Returns { rowIndex: [issue, ...] } for one column that the documents use. */
  function formatIssues(header, values, raw) {
    var found = {}, h = key(header), filled = [];
    values.forEach(function (v, i) { if (v !== '' && !SHEET_ERROR.test(v) && !PLACEHOLDER.test(v)) filled.push({ i: i, v: v }); });
    function add(i, sev, msg) { (found[i] = found[i] || []).push({ sev: sev, type: 'format', field: header, msg: msg }); }
    if (!filled.length) return found;
    if (/phone|mobile|\bid\b|\bzip\b|postal|year|\bcode\b|account/.test(h)) return found;
    var symbols = filled.filter(function (x) { return /[$€£]|USD|EUR|GBP/i.test(x.v) && amountInfo(x.v); }).length;
    // A header such as "Payment Method" or "Paid" is not enough: at least half of the values must read as amounts.
    var numeric = filled.filter(function (x) { return amountInfo(x.v); }).length;
    var moneyHeader = /amount|\bfees?\b|price|total|balance|cost|paid|salary|donation|\bgift\b|tuition|payment/.test(h);
    var isAmount = !/date/.test(h) && ((moneyHeader && numeric >= filled.length * 0.5) || symbols >= filled.length * 0.6);
    var dates = filled.map(function (x) { return dateInfo(x.v); });
    var nDates = dates.filter(Boolean).length;
    var isDate = !isAmount && (nDates >= filled.length * 0.6 || (nDates > 0 && /date|\bdob\b|birth|deadline|\bdue\b|expir/.test(h)));
    if (isDate) {
      var main = majority(dates.filter(Boolean).map(function (d) { return d.fmt; }));
      var mainWidth = majority(dates.filter(function (d) { return d && d.width; }).map(function (d) { return d.width; }));
      var anyDayFirst = dates.some(function (d) { return d && d.dayFirst; }), anyMonthFirst = dates.some(function (d) { return d && d.monthFirst; });
      filled.forEach(function (x, k) {
        var d = dates[k];
        if (!d) {
          if (/^\d{5}(\.\d+)?$/.test(x.v) && +x.v > 30000 && +x.v < 70000) add(x.i, 'error', '"' + x.v + '" looks like a spreadsheet serial number, not a date. Format the cell as a date.');
          else add(x.i, 'warning', '"' + x.v + '" is not a date like the others in "' + header + '".');
          return;
        }
        if (!d.valid) add(x.i, 'error', '"' + x.v + '" is not a real calendar date.');
        else if (d.fmt !== main || (d.width && mainWidth && d.width !== mainWidth)) add(x.i, 'warning', 'Date "' + x.v + '" is written differently from most of "' + header + '".');
        else if (anyDayFirst && anyMonthFirst && (d.dayFirst || d.monthFirst)) add(x.i, 'warning', '"' + header + '" mixes day/month and month/day order. Check "' + x.v + '".');
        else if (anyDayFirst && anyMonthFirst && d.ambiguous) add(x.i, 'warning', '"' + x.v + '" could be read two ways because this column mixes date orders.');
      });
    } else if (isAmount) {
      var info = filled.map(function (x) { return amountInfo(x.v); }), good = info.filter(Boolean);
      var symbol = majority(good.map(function (a) { return a.symbol; }));
      var places = majority(good.map(function (a) { return a.places; }));
      var dec = majority(good.filter(function (a) { return a.dec; }).map(function (a) { return a.dec; }));
      var groups = majority(good.filter(function (a) { return a.big; }).map(function (a) { return a.group || 'none'; }));
      filled.forEach(function (x, k) {
        var a = info[k], why = [];
        if (raw && a && !a.symbol && !symbol) return; // numbers read from a file have no formatting to compare
        if (!a) { add(x.i, 'warning', '"' + x.v + '" is text in the amount column "' + header + '".'); return; }
        if (a.symbol !== symbol) why.push('currency symbol');
        if (a.places !== places) why.push('decimals');
        if (a.dec && dec && a.dec !== dec) why.push('decimal separator');
        if (a.big && (a.group || 'none') !== groups) why.push('thousands separator');
        if (why.length) add(x.i, 'warning', 'Amount "' + x.v + '" differs from most of "' + header + '" (' + why.join(', ') + ').');
      });
    }
    return found;
  }

  function guess(headers, re) { for (var i = 0; i < headers.length; i++) if (re.test(key(headers[i]))) return i; return -1; }

  /* rows[0] = headers. opts: { template, subject, emailCol, nameCol } (-1 = none, undefined = guess). */
  function check(rows, opts) {
    var headers = (rows[0] || []).map(function (h) { return String(h).trim(); });
    var data = rows.slice(1).map(function (r) { return headers.map(function (_, i) { return String(r[i] == null ? '' : r[i]).trim(); }); });
    var emailCol = opts.emailCol === undefined ? guess(headers, /e-?mail|correo/) : opts.emailCol;
    var nameCol = opts.nameCol === undefined ? guess(headers, /name/) : opts.nameCol;
    var template = String(opts.template || ''), subject = String(opts.subject || '');
    var optional = opts.optional || [], body = parse(template), subj = parse(subject), general = [], used = {}, tags = [], seen = {};

    body.concat(subj).forEach(function (p) {
      if (!p.tag || seen['$' + p.raw]) return;
      seen['$' + p.raw] = 1;
      var f = findColumn(p.tag, headers);
      tags.push({ raw: p.raw, col: f.col });
      if (f.col < 0) general.push({ sev: 'error', type: 'missing', msg: 'Tag ' + p.raw + ' has no column in your sheet.' + (f.suggestion ? ' Did you mean "' + f.suggestion + '"?' : '') });
      else {
        used[f.col] = 1;
        if (!f.exact) general.push({ sev: 'warning', type: 'case', msg: 'Tag ' + p.raw + ' is not spelled exactly like the column "' + headers[f.col] + '" (capitals, spaces or accents). Some tools treat them as different. Make them identical.' });
      }
    });
    malformed(subject + '\n' + template, headers).forEach(function (x) {
      general.push({ sev: 'error', type: 'broken', msg: 'Broken tag near "' + x + '". Use {{Column}} or <<Column>>.' });
    });
    var byKey = {};
    headers.forEach(function (h, i) {
      if (!h) { if (data.some(function (r) { return r[i]; })) general.push({ sev: 'warning', type: 'header', msg: 'Column ' + (i + 1) + ' has data but no header.' }); return; }
      if (byKey['$' + key(h)]) general.push({ sev: 'error', type: 'header', msg: 'Two columns are called "' + h + '". A merge tool can only use one of them.' });
      byKey['$' + key(h)] = 1;
    });
    if (!tags.length && template.trim()) general.push({ sev: 'error', type: 'notags', msg: 'The template has no tags. Write tags like {{Name}} or <<Name>>.' });
    var unused = headers.filter(function (h, i) { return h && !used[i] && i !== emailCol; });
    if (unused.length && tags.length) general.push({ sev: 'info', type: 'unused', msg: 'Columns not used by the template or subject: ' + unused.join(', ') + '.' });

    var records = data.map(function (r, n) { return { n: n + 1, values: r, label: nameCol > -1 && r[nameCol] ? r[nameCol] : 'Record ' + (n + 1), issues: [] }; });
    Object.keys(used).map(Number).forEach(function (c) {
      var column = data.map(function (r) { return r[c]; });
      var fmt = c === emailCol ? {} : formatIssues(headers[c], column, opts.fromFile);
      records.forEach(function (rec, i) {
        var v = column[i];
        if (v === '' && c !== emailCol) { if (optional.indexOf(headers[c]) < 0) rec.issues.push({ sev: 'error', type: 'empty', field: headers[c], msg: '"' + headers[c] + '" is empty.' }); }
        else if (SHEET_ERROR.test(v)) rec.issues.push({ sev: 'error', type: 'sheeterror', field: headers[c], msg: '"' + headers[c] + '" contains the spreadsheet error ' + v + '.' });
        else if (PLACEHOLDER.test(v)) rec.issues.push({ sev: 'warning', type: 'placeholder', field: headers[c], msg: '"' + headers[c] + '" says "' + v + '". Is that meant to be sent?' });
        if (fmt[i]) rec.issues = rec.issues.concat(fmt[i]);
      });
    });
    if (emailCol > -1) {
      var first = {};
      records.forEach(function (rec) {
        var v = rec.values[emailCol];
        if (!v) { rec.issues.push({ sev: 'error', type: 'email', field: headers[emailCol], msg: 'No email address.' }); return; }
        v.split(/[,;]/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (a) {
          if (!/^[^\s@<>()"]+@[^\s@<>()"]+\.[a-z]{2,}$/i.test(a) || /\.\.|\.@|@\./.test(a)) { rec.issues.push({ sev: 'error', type: 'email', field: headers[emailCol], msg: '"' + a + '" is not a valid email address.' }); return; }
          var low = a.toLowerCase(), dom = low.split('@')[1];
          if (TYPOS[dom]) rec.issues.push({ sev: 'warning', type: 'typo', field: headers[emailCol], msg: '"' + a + '": did you mean ' + TYPOS[dom] + '?' });
          if (first[low] && first[low] !== rec.n) rec.issues.push({ sev: 'warning', type: 'duplicate', field: headers[emailCol], msg: a + ' is also used in record ' + first[low] + '.' });
          else first[low] = rec.n;
        });
      });
    }
    var templateErrors = general.filter(function (g) { return g.sev === 'error'; }).length;
    return {
      headers: headers, used: Object.keys(used).map(Number), emailCol: emailCol, nameCol: nameCol, body: body, subject: subj, general: general, records: records, templateErrors: templateErrors,
      withErrors: records.filter(function (r) { return r.issues.some(function (i) { return i.sev === 'error'; }); }).length,
      withWarnings: records.filter(function (r) { return r.issues.length && !r.issues.some(function (i) { return i.sev === 'error'; }); }).length,
      clean: records.filter(function (r) { return !r.issues.length; }).length
    };
  }

  /* Pieces of one merged document: {text} or {value, state: ok|empty|missing, field}. */
  function merge(parts, headers, values) {
    return parts.map(function (p) {
      if (!p.tag) return { text: p.text };
      var c = findColumn(p.tag, headers).col;
      if (c < 0) return { value: p.raw, state: 'missing', field: p.tag };
      var v = values[c];
      return v === '' || v == null ? { value: '', state: 'empty', field: headers[c] } : { value: v, state: 'ok', field: headers[c] };
    });
  }
  function plain(pieces) { return pieces.map(function (p) { return p.text !== undefined ? p.text : p.state === 'empty' ? '[EMPTY: ' + p.field + ']' : p.value; }).join(''); }

  var api = { parse: parse, check: check, merge: merge, plain: plain, findColumn: findColumn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MMP = api;
})(this);
