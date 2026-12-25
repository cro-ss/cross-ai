/* Earthwork engine: parsing, average end area, mass ordinate, balance points, waste/borrow, truck loads. */
(function () {
  'use strict';
  var EPS = 1e-6;

  // Which character is the decimal mark? 'point' | 'comma', plus a flag when the pasted values do not settle it.
  function detectDecimal(values) {
    var comma = 0, point = 0, doubt = '';
    values.forEach(function (v) {
      var s = String(v).replace(/^.*\+/, '').trim(), m;
      if (/\d\.\d+,\d/.test(s)) comma += 10;
      else if (/\d,\d+\.\d/.test(s)) point += 10;
      else if ((m = s.match(/^-?(\d*)([.,])(\d+)$/))) {
        if (m[3].length !== 3 || /^0*$/.test(m[1])) { if (m[2] === ',') comma++; else point++; }
        else doubt = doubt || String(v);
      }
    });
    if (comma && !point) return { mode: 'comma', doubt: '' };
    if (point && !comma) return { mode: 'point', doubt: '' };
    return { mode: 'point', doubt: doubt, mixed: comma > 0 && point > 0 };
  }
  function num(v, mode) {
    var s = String(v == null ? '' : v).replace(/[\s\u00a0]/g, '');
    if (s === '') return NaN;
    s = mode === 'comma' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    return /^-?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
  }
  // "0+020", "12+50.5", "1+020,5" or a plain distance. Three digits after "+" = 1000 per station, two = 100.
  function station(v, units, mode) {
    var s = String(v == null ? '' : v).trim().replace(/^(sta\.?|km|k)\s*/i, ''), m;
    if (s.indexOf('+') > -1) {
      m = s.match(/^(\d+)\s*\+\s*(\d+)([.,]\d+)?$/);
      if (!m) return { err: 'station "' + v + '" is not in the form 0+020' };
      var len = m[2].length, k = len >= 3 ? 1000 : len === 2 ? 100 : (units === 'imperial' ? 100 : 1000);
      var rest = Number(m[2] + (m[3] ? '.' + m[3].slice(1) : ''));
      if (rest >= k) return { err: 'station "' + v + '": the part after + must be less than ' + k };
      return { x: Number(m[1]) * k + rest, k: k };
    }
    var n = num(s, mode);
    return isNaN(n) ? { err: 'station "' + v + '" is not a number' } : { x: n, k: 0 };
  }

  // rows: array of arrays as read from the pasted table.
  function parse(rows, opt) {
    var units = opt.units || 'metric', errors = [], warnings = [], data = [];
    var cols = { s: 0, c: 1, f: 2 }, first = 0, head = rows[0] || [];
    if (head.length && station(head[0], units, 'point').err && station(head[0], units, 'comma').err) {
      first = 1;
      var find = function (re, not) { for (var i = 0; i < head.length; i++) if (i !== not && re.test(String(head[i]).toLowerCase())) return i; return -1; };
      var c = find(/cut|corte|exc/), f = find(/fill|relleno|emb|terrap/, c), s = find(/^\s*(sta|station|chain|abs|pk|km|dist|prog)/);
      if (c > -1 || f > -1) cols = { s: s > -1 ? s : 0, c: c, f: f };
    }
    var body = rows.slice(first), sample = [];
    body.forEach(function (r) { [cols.s, cols.c, cols.f].forEach(function (i) { if (i > -1 && r[i] !== undefined && r[i] !== '') sample.push(r[i]); }); });
    var det = detectDecimal(sample), mode = opt.decimal === 'comma' || opt.decimal === 'point' ? opt.decimal : det.mode;
    if (opt.decimal !== 'comma' && opt.decimal !== 'point') {
      if (det.mixed) errors.push({ row: 0, msg: 'the table mixes decimal points and decimal commas. Choose one under "Decimal mark" or fix the cells' });
      else if (det.doubt) warnings.push('"' + det.doubt + '" could be read two ways. It was read with a decimal point (comma = thousands). Check the table below or set "Decimal mark".');
    }
    var prev = null, stationK = 0;
    body.forEach(function (r, i) {
      var row = i + first + 1;
      var rs = r[cols.s], st = station(rs, units, mode), bad = false;
      if (st.err) { errors.push({ row: row, msg: st.err }); return; }
      if (st.k) { if (stationK && st.k !== stationK) errors.push({ row: row, msg: 'station "' + rs + '" uses a different number of digits after + than the rows above' }); stationK = stationK || st.k; }
      var area = function (i2, name) {
        if (i2 < 0 || r[i2] === undefined || r[i2] === '' || r[i2] === '-') return 0;
        var n = num(r[i2], mode);
        if (isNaN(n)) { errors.push({ row: row, msg: name + ' area "' + r[i2] + '" is not a number' }); bad = true; return 0; }
        if (n < 0) { errors.push({ row: row, msg: name + ' area is negative (' + r[i2] + '). Enter areas as positive numbers in their own column' }); bad = true; return 0; }
        return n;
      };
      var cut = area(cols.c, 'cut'), fill = area(cols.f, 'fill');
      if (prev !== null && st.x < prev - 1e-9) { errors.push({ row: row, msg: 'station "' + rs + '" is behind the previous one. Stations must increase' }); bad = true; }
      if (prev !== null && Math.abs(st.x - prev) <= 1e-9) warnings.push('Row ' + row + ' repeats a station: that interval has zero length.');
      prev = st.x;
      if (!bad) data.push({ x: st.x, cut: cut, fill: fill, row: row, label: String(rs).trim() });
    });
    if (!errors.length && data.length < 2) errors.push({ row: 0, msg: 'at least two stations are needed' });
    if (cols.c < 0) warnings.push('No cut column was found: cut areas were taken as zero.');
    if (cols.f < 0 || (first === 0 && (rows[0] || []).length < 3)) warnings.push('No fill column was found: fill areas were taken as zero.');
    return { data: data, errors: errors, warnings: warnings, decimal: mode, stationK: stationK || (units === 'imperial' ? 100 : 1000) };
  }

  // chainage where a straight segment of the mass curve equals level
  function cross(a, b, level) { return a.x + (b.x - a.x) * (level - a.m) / (b.m - a.m); }

  function compute(data, opt) {
    var div = opt.units === 'imperial' ? 27 : 1, sw = opt.swell / 100, sh = opt.shrink / 100, cap = opt.capacity;
    var rows = [], m = 0, T = { cut: 0, fill: 0, adj: 0, cross: 0 };
    data.forEach(function (d, i) {
      var r = { x: d.x, label: d.label, cutA: d.cut, fillA: d.fill, len: 0, cut: 0, fill: 0, adj: 0, net: 0, m: 0 };
      if (i) {
        var p = data[i - 1];
        r.len = d.x - p.x;
        r.cut = (p.cut + d.cut) / 2 * r.len / div;
        r.fill = (p.fill + d.fill) / 2 * r.len / div;
        r.adj = r.fill / (1 - sh);
        r.net = r.cut - r.adj;
        m += r.net; if (Math.abs(m) < EPS) m = 0;
        r.m = m; T.cut += r.cut; T.fill += r.fill; T.adj += r.adj; T.cross += Math.min(r.cut, r.adj);
      }
      rows.push(r);
    });
    // balance points on the zero line
    var balance = [], i, a, b;
    for (i = 1; i < rows.length; i++) {
      a = rows[i - 1]; b = rows[i];
      if (b.m === 0 && a.m !== 0) balance.push(b.x);
      else if (a.m * b.m < 0) balance.push(cross(a, b, 0));
    }
    var end = rows[rows.length - 1].m, x0 = rows[0].x, xc = balance.length ? balance[balance.length - 1] : x0, xe = xc;
    if (end !== 0) {
      for (i = 1; i < rows.length; i++) {
        a = rows[i - 1]; b = rows[i];
        if (b.x <= xc) continue;
        var lo = a.x < xc ? { x: xc, m: 0 } : a;
        if ((lo.m - end) * (b.m - end) <= 0) { xe = Math.abs(b.m - lo.m) < EPS ? lo.x : cross(lo, b, end); break; }
      }
    }
    // volume hauled along the line: zero line up to xc, then a line at the final ordinate from xe
    var moved = 0;
    function walk(from, to, level) {
      for (var j = 1; j < rows.length; j++) {
        var p = rows[j - 1], q = rows[j], s = Math.max(p.x, from), t = Math.min(q.x, to);
        if (t - s <= 1e-9) continue;
        var ys = p.m + (q.m - p.m) * (s - p.x) / q.len - level, yt = p.m + (q.m - p.m) * (t - p.x) / q.len - level;
        if (ys * yt < 0) moved += Math.abs(yt);
        else moved += Math.max(0, Math.abs(yt) - Math.abs(ys));
      }
    }
    walk(x0, xc, 0);
    walk(xe, rows[rows.length - 1].x, end);
    var waste = end > 0 ? end : 0, borrow = end < 0 ? -end : 0;
    var loads = function (bank) { return Math.ceil(bank * (1 + sw) / cap - 1e-9); };
    T.end = end;
    return {
      rows: rows, totals: T, balance: balance, waste: waste, borrow: borrow, moved: moved,
      zone: end !== 0 ? { from: xc, to: xe } : null,
      loads: { waste: loads(waste), borrow: loads(borrow), haul: loads(moved), cross: loads(T.cross) }
    };
  }

  function label(x, k) {
    var neg = x < 0 ? '-' : '', v = Math.round(Math.abs(x) * 100) / 100, n = Math.floor(v / k + 1e-9), r = v - n * k;
    var t = r.toFixed(Math.abs(r - Math.round(r)) < 1e-6 ? 0 : 2), digits = k === 1000 ? 3 : 2;
    while (t.split('.')[0].length < digits) t = '0' + t;
    return neg + n + '+' + t;
  }

  window.Earth = { parse: parse, compute: compute, station: station, label: label, detectDecimal: detectDecimal, num: num };
})();
