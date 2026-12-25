/* Survey points to DXF. Everything runs in the browser. The same rules are in the Python batch script. */
(function () {
  'use strict';

  var LINE_CODES = 'EP EOP EG CL TOE TOP FL FENCE FNC BL CURB BC TC SW EOG BLDG BDY WALL DITCH SWALE PL ROW GUT LIP'.split(' ');
  var COLORS = [[1, 'Red'], [2, 'Yellow'], [3, 'Green'], [4, 'Cyan'], [5, 'Blue'], [6, 'Magenta'], [7, 'White / black'], [8, 'Gray'], [30, 'Orange']];
  var SCREEN = { 1: '#d32f2f', 2: '#b58900', 3: '#2e8b3d', 4: '#0097a7', 5: '#1e54c9', 6: '#a3369c', 7: '#222222', 8: '#8a8a8a', 30: '#e0701a' };
  var CYCLE = [1, 5, 3, 6, 30, 4, 2, 8];

  // ------------------------------------------------------------- numbers and columns
  function parseNum(v, decimal) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[\s\u00A0]/g, '');
    if (decimal === 'comma') {
      if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
      s = s.replace(',', '.');
    } else if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    return /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s) ? Number(s) : NaN;
  }
  function guessDecimal(rows) {
    var comma = 0, dot = 0;
    rows.slice(0, 200).forEach(function (r) {
      r.forEach(function (c, i) {
        if (typeof c !== 'string' || i > 3) return;
        if (/^-?\d+,\d+$/.test(c)) comma++;
        if (/^-?[\d,]*\d\.\d+$/.test(c)) dot++;
      });
    });
    return comma > 0 && dot === 0 ? 'comma' : 'dot';
  }
  /* Space separated files (common in .txt point exports): the reader returns one cell per line. */
  function splitSpaces(rows) {
    if (!rows.length || rows[0].length !== 1) return rows;
    return rows.map(function (r) {
      var t = String(r[0]).trim().split(/\s+/);
      return t.length > 5 ? t.slice(0, 4).concat([t.slice(4).join(' ')]) : t;
    });
  }
  var NAMES = {
    p: /^(p|pt|pn|pnt|point|point ?(no|number|num|id|#)|pt ?(no|num|id|#)|no\.?|number|num|id|name)$/,
    n: /^(n|north|northing|y)( ?[\(\[].*)?$/,
    e: /^(e|east|easting|x)( ?[\(\[].*)?$/,
    z: /^(z|elev|elevation|el|height|rl|level|alt|altitude)( ?[\(\[].*)?$/,
    d: /^(d|desc|description|code|feature( code)?|raw desc(ription)?|remarks?)$/
  };
  var ORDERS = { PNEZD: ['p', 'n', 'e', 'z', 'd'], PENZD: ['p', 'e', 'n', 'z', 'd'], NEZD: ['n', 'e', 'z', 'd'], ENZD: ['e', 'n', 'z', 'd'] };
  function headerMap(row) {
    var map = {};
    row.forEach(function (c, i) {
      var h = String(c).toLowerCase().replace(/[_\s]+/g, ' ').trim();
      for (var k in NAMES) if (map[k] === undefined && NAMES[k].test(h)) { map[k] = i; break; }
    });
    return map;
  }
  function isHeader(row, decimal) {
    var nums = row.slice(0, 4).filter(function (c) { return !isNaN(parseNum(c, decimal)); }).length;
    return nums < 2;
  }
  function readPoints(raw, opt) {
    var rows = splitSpaces(raw), decimal = opt.decimal && opt.decimal !== 'auto' ? opt.decimal : guessDecimal(rows);
    var header = rows.length && isHeader(rows[0], decimal) ? rows[0] : null;
    var body = header ? rows.slice(1) : rows, order = opt.order || 'auto', map = null, used = order, warnings = [];
    if (order === 'auto' && header) {
      var h = headerMap(header);
      if (h.n !== undefined && h.e !== undefined) { map = h; used = 'headers'; }
    }
    if (!map) {
      if (order === 'auto') {
        used = 'PNEZD';
        warnings.push('No column names found, so the file was read as PNEZD (point, northing, easting, elevation, description). Change "Column order" if that is wrong.');
      }
      map = {};
      ORDERS[used].forEach(function (k, i) { map[k] = i; });
    }
    var points = [], skipped = [], noZ = 0, textZ = 0;
    body.forEach(function (r, i) {
      var line = i + (header ? 2 : 1);
      var n = parseNum(r[map.n], decimal), e = parseNum(r[map.e], decimal);
      if (!isFinite(n) || !isFinite(e)) { skipped.push(line); return; }
      var z = map.z === undefined ? NaN : parseNum(r[map.z], decimal), hasZ = isFinite(z);
      if (!hasZ) noZ++;
      if (!hasZ && map.z !== undefined && /[A-Za-z]/.test(String(r[map.z] == null ? '' : r[map.z]))) textZ++;
      var desc = map.d === undefined ? '' : String(r[map.d] == null ? '' : r[map.d]);
      // unquoted commas inside the last (description) column create extra cells: keep them
      var last = Math.max.apply(null, Object.keys(map).map(function (k) { return map[k]; }));
      if (map.d === last) desc = [desc].concat(r.slice(last + 1).filter(function (c) { return c !== ''; })).join(' ');
      points.push({ p: map.p === undefined ? String(points.length + 1) : String(r[map.p] == null ? '' : r[map.p]), n: n, e: e, z: hasZ ? z : 0, hasZ: hasZ, desc: desc.trim(), line: line });
    });
    if (skipped.length) warnings.push(skipped.length + ' row(s) skipped because northing or easting is not a number: line ' + skipped.slice(0, 8).join(', ') + (skipped.length > 8 ? '…' : '') + '.');
    if (noZ) warnings.push(noZ + ' point(s) have no elevation: they are placed at Z = 0 and get no elevation label.');
    if (textZ) warnings.push(textZ + ' row(s) have text where the elevation should be, so that text is not used as the field code. If your file has no elevation column, add an empty one before the description.');
    var s = swapCheck(points);
    if (s) warnings.push(s);
    var seen = {}, dup = [];
    points.forEach(function (q) { if (q.p && seen[q.p]) dup.push(q.p); seen[q.p] = 1; });
    if (dup.length) warnings.push('Repeated point numbers: ' + dup.slice(0, 6).join(', ') + (dup.length > 6 ? '…' : '') + '.');
    return { points: points, skipped: skipped, warnings: warnings, decimal: decimal, order: used };
  }
  /* Heuristic only. UTM eastings stay between 160,000 and 840,000; northings are usually far larger. */
  function swapCheck(pts) {
    if (!pts.length) return '';
    var geo = pts.every(function (q) { return Math.abs(q.n) <= 180 && Math.abs(q.e) <= 180 && String(q.n).split('.').length > 1 && (String(q.n).split('.')[1] || '').length >= 4; });
    if (geo) return 'These look like latitude/longitude. This tool expects projected (grid) coordinates: convert them first.';
    var swapped = pts.filter(function (q) { return q.e > 1000000 && q.n >= 160000 && q.n <= 840000; }).length;
    return swapped > pts.length * 0.8 ? 'Northing and Easting look swapped (the "easting" values are far too large for UTM). Check the preview or use "Column order".' : '';
  }

  // ------------------------------------------------------------- codes, layers and lines
  function words(s) { return String(s || '').toUpperCase().split(/[\s,;]+/).filter(Boolean); }
  function describe(desc, opt) {
    var t = String(desc || '').trim().split(/\s+/).filter(Boolean), code = (t.shift() || '').toUpperCase() || 'NOCODE';
    var st = words(opt.start), en = words(opt.end), cl = words(opt.close), r = { code: code, string: code, start: false, end: false, close: false };
    words(t.join(" ")).forEach(function (u) {
      if (st.indexOf(u) > -1) r.start = true;
      else if (en.indexOf(u) > -1) r.end = true;
      else if (cl.indexOf(u) > -1) r.close = true;
    });
    if (opt.suffix) {
      var m = code.match(/^(.*?[A-Z_\-])(\d+)$/);
      if (m) r.code = m[1].replace(/[\-_]$/, '');
    }
    return r;
  }
  function ascii(s) {
    return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/°/g, '%%d').replace(/±/g, '%%p')
      .replace(/[\r\n\t^]+/g, ' ').replace(/[^\x20-\x7E]/g, '?');
  }
  function layerName(s) { return ascii(s).toUpperCase().replace(/[^A-Z0-9_$\-]/g, '_').slice(0, 26) || 'NOCODE'; }
  function codeTable(points, opt, saved) {
    var table = {}, order = [];
    points.forEach(function (q) {
      var d = describe(q.desc, opt);
      if (!table[d.code]) {
        table[d.code] = { code: d.code, count: 0, marked: false };
        order.push(d.code);
      }
      table[d.code].count++;
      if (d.start || d.end || d.close) table[d.code].marked = true;
    });
    return order.map(function (c, i) {
      var t = table[c], s = (saved || {})[c] || {};
      t.layer = layerName(s.layer || c);
      t.color = s.color || CYCLE[i % CYCLE.length];
      t.line = s.line !== undefined ? s.line : (t.marked || LINE_CODES.indexOf(c.replace(/\d+$/, '')) > -1);
      return t;
    });
  }
  function dist(a, b) { return Math.sqrt((a.e - b.e) * (a.e - b.e) + (a.n - b.n) * (a.n - b.n)); }
  function buildLines(points, table, opt) {
    var rules = {}, open = {}, lines = [], keys = [], gap = Number(opt.gap) || 0;
    table.forEach(function (t) { rules[t.code] = t; });
    function flush(k, closed) {
      var v = open[k];
      if (v && v.pts.length > 1) lines.push({ code: v.code, pts: v.pts, closed: !!closed && v.pts.length > 2 });
      delete open[k];
    }
    points.forEach(function (q) {
      var d = describe(q.desc, opt), rule = rules[d.code];
      if (!rule || !rule.line) return;
      var k = d.string;
      if (keys.indexOf(k) < 0) keys.push(k);
      if (d.start || (open[k] && gap > 0 && dist(open[k].pts[open[k].pts.length - 1], q) > gap)) flush(k);
      if (!open[k]) open[k] = { code: d.code, pts: [] };
      open[k].pts.push(q);
      if (d.close) flush(k, true); else if (d.end) flush(k);
    });
    keys.forEach(function (k) { flush(k); });
    return lines;
  }

  // ------------------------------------------------------------- DXF R12 (AC1009), ASCII
  function f(n) { return n.toFixed(6); }
  function autoHeight(points) {
    if (points.length < 2) return 1;
    var es = points.map(function (q) { return q.e; }), ns = points.map(function (q) { return q.n; });
    var span = Math.max(es.reduce(function (a, b) { return Math.max(a, b); }) - es.reduce(function (a, b) { return Math.min(a, b); }),
      ns.reduce(function (a, b) { return Math.max(a, b); }) - ns.reduce(function (a, b) { return Math.min(a, b); }));
    var raw = span / 80;
    if (!(raw > 0)) return 1;
    var k = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / k;
    return Number(((m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * k).toPrecision(2));
  }
  function buildDXF(points, table, opt) {
    var o = [], layers = {}, rules = {}, lines = buildLines(points, table, opt), ents = [];
    var h = Number(opt.height) > 0 ? Number(opt.height) : autoHeight(points), dec = opt.zdec === undefined || opt.zdec === '' ? 3 : Math.max(0, Math.min(6, Number(opt.zdec)));
    function g(code, val) { o.push(String(code), String(val)); }
    function ent(code, val) { ents.push(String(code), String(val)); }
    function layer(name, color) { if (!layers[name]) layers[name] = color; return name; }
    function xyz(q, dx, dy) { ent(10, f(q.e + (dx || 0))); ent(20, f(q.n + (dy || 0))); ent(30, f(q.z)); }
    function text(lay, q, dy, value) {
      if (value === '') return;
      ent(0, 'TEXT'); ent(8, lay); xyz(q, h * 0.6, dy); ent(40, f(h)); ent(1, ascii(value).slice(0, 250));
    }
    table.forEach(function (t) { rules[t.code] = t; });
    lines.forEach(function (l) {
      var t = rules[l.code], lay = layer(t.layer, t.color);
      ent(0, 'POLYLINE'); ent(8, lay); ent(66, 1); ent(10, f(0)); ent(20, f(0)); ent(30, f(0)); ent(70, l.closed ? 9 : 8);
      l.pts.forEach(function (q) { ent(0, 'VERTEX'); ent(8, lay); xyz(q); ent(70, 32); });
      ent(0, 'SEQEND'); ent(8, lay);
    });
    points.forEach(function (q) {
      var t = rules[describe(q.desc, opt).code];
      ent(0, 'POINT'); ent(8, layer(t.layer + '-PT', t.color)); xyz(q);
      if (opt.num !== false) text(layer(t.layer + '-NO', t.color), q, h * 0.4, q.p);
      if (opt.elev !== false && q.hasZ) text(layer(t.layer + '-Z', t.color), q, -h * 0.9, q.z.toFixed(dec));
      if (opt.desc !== false && q.desc) text(layer(t.layer + '-DESC', t.color), q, -h * 2.2, q.desc);
    });
    var min = [0, 0, 0], max = [0, 0, 0];
    points.forEach(function (q, i) {
      [q.e, q.n, q.z].forEach(function (v, k) { if (!i || v < min[k]) min[k] = v; if (!i || v > max[k]) max[k] = v; });
    });
    g(0, 'SECTION'); g(2, 'HEADER');
    g(9, '$ACADVER'); g(1, 'AC1009');
    g(9, '$EXTMIN'); g(10, f(min[0])); g(20, f(min[1])); g(30, f(min[2]));
    g(9, '$EXTMAX'); g(10, f(max[0])); g(20, f(max[1])); g(30, f(max[2]));
    g(9, '$PDMODE'); g(70, 3);
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1);
    g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, f(0));
    g(0, 'ENDTAB');
    var names = Object.keys(layers).sort();
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, names.length + 1);
    [['0', 7]].concat(names.map(function (n) { return [n, layers[n]]; })).forEach(function (l) {
      g(0, 'LAYER'); g(2, l[0]); g(70, 0); g(62, l[1]); g(6, 'CONTINUOUS');
    });
    g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'STYLE'); g(70, 1);
    g(0, 'STYLE'); g(2, 'STANDARD'); g(70, 0); g(40, f(0)); g(41, f(1)); g(50, f(0)); g(71, 0); g(42, f(h)); g(3, 'txt'); g(4, '');
    g(0, 'ENDTAB');
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'ENTITIES');
    var head = o.join('\r\n'), tail = ['0', 'ENDSEC', '0', 'EOF', ''];
    return { dxf: head + '\r\n' + ents.concat(tail).join('\r\n'), lines: lines, layers: names, height: h };
  }

  // ------------------------------------------------------------- code table as CSV (same file the batch script reads)
  function tableToRows(saved) {
    return [['code', 'layer', 'color', 'line', 'symbol_radius']].concat(Object.keys(saved).sort().map(function (c) {
      return [c, saved[c].layer, saved[c].color, saved[c].line ? 'yes' : 'no', ''];
    }));
  }
  function rowsToTable(rows) {
    var head = (rows[0] || []).map(function (c) { return String(c).toLowerCase().trim(); }), out = {};
    var ic = head.indexOf('code'), il = head.indexOf('layer'), io = head.indexOf('color'), iv = head.indexOf('line');
    if (ic < 0) return null;
    rows.slice(1).forEach(function (r) {
      var c = String(r[ic]).toUpperCase().trim(), col = parseInt(r[io], 10);
      if (!c || /[*?]/.test(c)) return;
      out[c] = { layer: layerName(r[il] || c), color: col >= 1 && col <= 255 ? col : 7, line: /^(yes|y|1|true)$/i.test(String(r[iv]).trim()) };
    });
    return out;
  }

  window.Survey = { parseNum: parseNum, readPoints: readPoints, codeTable: codeTable, buildLines: buildLines, buildDXF: buildDXF, layerName: layerName, tableToRows: tableToRows, rowsToTable: rowsToTable };

  window.__autoprueba = function () {
    var fail = [], base = { start: 'ST BEG', end: 'END', close: 'CLS CLOSE', gap: 0, height: 1, zdec: 2 };
    function eq(name, a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) fail.push(name + ': got ' + JSON.stringify(a) + ', expected ' + JSON.stringify(b)); }
    // 1. PNEZD without headers: northing comes first
    var a = readPoints([['1', '5000', '1000', '10.5', 'EP'], ['2', '5000', '1010', '10.6', 'EP']], base);
    eq('pnezd', [a.points[0].n, a.points[0].e, a.points[0].z, a.order], [5000, 1000, 10.5, 'PNEZD']);
    // 2. decimal comma
    var b = readPoints([['1', '5000,25', '1000,5', '10', 'CL']], base);
    eq('comma', [b.decimal, b.points[0].n, b.points[0].e], ['comma', 5000.25, 1000.5]);
    // 3. headers in X,Y order
    var c = readPoints([['Point', 'X', 'Y', 'Z', 'Code'], ['7', '100', '200', '5', 'MH']], base);
    eq('headers', [c.points[0].e, c.points[0].n], [100, 200]);
    // 4. two strings with end/start marks, one closed figure, one unlined code
    var rows = [['1', '0', '0', '1', 'EP'], ['2', '0', '10', '1', 'EP END'], ['3', '5', '0', '1', 'EP'], ['4', '5', '10', '1', 'EP'],
      ['5', '20', '0', '1', 'BLDG'], ['6', '20', '5', '1', 'BLDG'], ['7', '25', '5', '1', 'BLDG CLS'], ['8', '9', '9', '1', 'TREE']];
    var d = readPoints(rows, base), t = codeTable(d.points, base), r = buildDXF(d.points, t, base);
    eq('lines', r.lines.map(function (l) { return [l.code, l.pts.length, l.closed]; }), [['EP', 2, false], ['BLDG', 3, true], ['EP', 2, false]]);
    eq('points', (r.dxf.match(/\r\nPOINT\r\n/g) || []).length, 8);
    eq('layers', r.layers.indexOf('TREE-PT') > -1 && r.layers.indexOf('EP') > -1 && r.layers.indexOf('TREE') < 0, true);
    // 5. max gap breaks a string; 6. swapped UTM warning
    var g = { start: '', end: '', close: '', gap: 50, height: 1 };
    var e = readPoints([['1', '0', '0', '1', 'CL'], ['2', '0', '10', '1', 'CL'], ['3', '0', '500', '1', 'CL'], ['4', '0', '510', '1', 'CL']], g);
    eq('gap', buildLines(e.points, codeTable(e.points, g), g).length, 2);
    eq('swap', readPoints([['1', '500000', '9680000', '2500', 'EP']], base).warnings.some(function (w) { return /swapped/.test(w); }), true);
    return { ok: !fail.length, detalle: fail.length ? fail.join(' | ') : '8 checks passed' };
  };

  // ------------------------------------------------------------- page
  var $ = function (id) { return document.getElementById(id); };
  if (!$('input')) return;
  var KEY = 'survey2dxf.codes', KEYO = 'survey2dxf.options';
  var saved = {}, raw = null, state = null, input;
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { saved = {}; }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* private mode */ } }
  var OPTS = ['order', 'decimal', 'height', 'zdec', 'gap', 'start', 'end', 'close'], CHECKS = ['suffix', 'num', 'elev', 'desc'];
  function options() {
    var o = {};
    OPTS.forEach(function (k) { o[k] = $('o-' + k).value; });
    CHECKS.forEach(function (k) { o[k] = $('o-' + k).checked; });
    return o;
  }
  try {
    var prev = JSON.parse(localStorage.getItem(KEYO)) || {};
    ['start', 'end', 'close', 'zdec'].forEach(function (k) { if (prev[k] !== undefined) $('o-' + k).value = prev[k]; });
    CHECKS.forEach(function (k) { if (prev[k] !== undefined) $('o-' + k).checked = prev[k]; });
  } catch (e) { /* ignore */ }

  var EXAMPLE = [
    'Point,Northing,Easting,Elevation,Description',
    '1,5000.00,1000.00,101.20,CP',
    '101,5004.00,1002.00,100.85,EP ST', '102,5004.60,1012.00,100.92,EP', '103,5005.80,1022.00,101.01,EP', '104,5007.40,1032.00,101.12,EP END',
    '201,5010.00,1001.60,100.99,CL', '202,5010.60,1011.60,101.06,CL', '203,5011.80,1021.60,101.15,CL', '204,5013.40,1031.60,101.26,CL',
    '301,5022.00,1006.00,101.60,BLDG', '302,5022.00,1018.00,101.60,BLDG', '303,5030.00,1018.00,101.61,BLDG', '304,5030.00,1006.00,101.59,BLDG CLS',
    '401,5018.00,1024.00,101.35,TREE OAK 0.4', '402,5025.00,1029.00,101.48,TREE PINE 0.3',
    '501,5016.00,1000.50,101.10,FENCE ST', '502,5034.00,1000.80,101.70,FENCE', '503,5034.50,1014.00,101.82,FENCE END',
    '504,5034.50,1022.00,101.90,FENCE ST', '505,5034.20,1033.00,101.95,FENCE END',
    '601,5008.50,1027.00,101.05,MH sewer'
  ].join('\n');

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function fileBase() { var v = $('o-name').value.replace(/\.dxf$/i, '').replace(/[\\\/:*?"<>|]+/g, '_').trim(); return v || 'points'; }

  function refresh() {
    if (!raw) return;
    var opt = options();
    try { localStorage.setItem(KEYO, JSON.stringify(opt)); } catch (e) { /* ignore */ }
    var data = readPoints(raw, opt);
    $('output').hidden = false;
    var w = $('warnings');
    w.textContent = '';
    data.warnings.forEach(function (t) { w.appendChild(el('p', { 'class': 'nota' }, t)); });
    if (!data.points.length) {
      state = null; $('download').disabled = true; $('summary').textContent = 'No points could be read. Check "Column order" and "Decimal mark".';
      $('codes').textContent = ''; $('reading').textContent = ''; draw(null); return;
    }
    var table = codeTable(data.points, opt, saved), res = buildDXF(data.points, table, opt);
    state = { data: data, table: table, res: res, opt: opt };
    $('download').disabled = false;
    $('summary').textContent = plural(data.points.length, 'point') + ' · ' + plural(res.lines.length, 'polyline') + ' · ' + plural(res.layers.length, 'layer') + ' · text height ' + res.height;
    var q = data.points[0];
    $('reading').textContent = 'Read as ' + (data.order === 'headers' ? 'named columns' : data.order) + ', decimal ' + data.decimal + '. First point: ' + q.p + ' · N ' + q.n + ' · E ' + q.e + ' · Z ' + (q.hasZ ? q.z : 'none') + ' · "' + q.desc + '"';
    paintCodes(table);
    draw(state);
  }
  function paintCodes(table) {
    var t = el('table'), head = el('tr');
    ['Code', 'Points', 'Layer', 'Color', 'Join with line'].forEach(function (h) { head.appendChild(el('th', {}, h)); });
    t.appendChild(head);
    table.forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('td', {}, row.code));
      tr.appendChild(el('td', { 'class': 'num' }, row.count));
      var lay = el('input', { type: 'text', value: row.layer, maxlength: '26', 'aria-label': 'Layer for ' + row.code, 'data-k': row.code + ':layer' });
      var col = el('select', { 'aria-label': 'Color for ' + row.code, 'data-k': row.code + ':color' });
      COLORS.forEach(function (c) { var o = el('option', { value: c[0] }, c[1]); col.appendChild(o); });
      if (!COLORS.some(function (c) { return c[0] === row.color; })) col.appendChild(el('option', { value: row.color }, 'ACI ' + row.color));
      col.value = row.color;
      var chk = el('input', { type: 'checkbox', 'aria-label': 'Join ' + row.code + ' points with a line', 'data-k': row.code + ':line' });
      chk.checked = row.line;
      function save() {
        saved[row.code] = { layer: layerName(lay.value || row.code), color: Number(col.value), line: chk.checked };
        store();
        var k = document.activeElement && document.activeElement.getAttribute('data-k');
        refresh();
        if (k) { var again = document.querySelector('[data-k="' + k.replace(/["\\]/g, '\\$&') + '"]'); if (again) again.focus(); }
      }
      [lay, col, chk].forEach(function (c) { c.addEventListener('change', save); var td = el('td'); td.appendChild(c); tr.appendChild(td); });
      t.appendChild(tr);
    });
    $('codes').textContent = '';
    $('codes').appendChild(t);
  }

  function draw(st) {
    var cv = $('preview'), ratio = window.devicePixelRatio || 1, W = cv.clientWidth || 600, H = Math.round(Math.min(520, Math.max(260, W * 0.65)));
    cv.width = W * ratio; cv.height = H * ratio; cv.style.height = H + 'px';
    var c = cv.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    if (!st) return;
    var pts = st.data.points, minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
    pts.forEach(function (q) { minE = Math.min(minE, q.e); maxE = Math.max(maxE, q.e); minN = Math.min(minN, q.n); maxN = Math.max(maxN, q.n); });
    var pad = 34, s = Math.min((W - 2 * pad - 30) / Math.max(maxE - minE, 1e-6), (H - 2 * pad) / Math.max(maxN - minN, 1e-6));
    if (!isFinite(s) || s > 1e6) s = 1;
    var ox = (W - (maxE - minE) * s) / 2, oy = (H - (maxN - minN) * s) / 2;
    function X(q) { return ox + (q.e - minE) * s; }
    function Y(q) { return H - oy - (q.n - minN) * s; }
    var rules = {};
    st.table.forEach(function (t) { rules[t.code] = t; });
    c.lineWidth = 1.8;
    st.res.lines.forEach(function (l) {
      c.strokeStyle = SCREEN[rules[l.code].color] || '#444';
      c.beginPath();
      l.pts.forEach(function (q, i) { if (i) c.lineTo(X(q), Y(q)); else c.moveTo(X(q), Y(q)); });
      if (l.closed) c.closePath();
      c.stroke();
    });
    c.font = '11px sans-serif';
    pts.slice(0, 5000).forEach(function (q) {
      var rule = rules[describe(q.desc, st.opt).code];
      c.fillStyle = SCREEN[rule.color] || '#444';
      c.fillRect(X(q) - 2.5, Y(q) - 2.5, 5, 5);
      if (pts.length <= 80 && W > 500) { c.fillStyle = '#444'; c.fillText(q.p + ' ' + rule.code, X(q) + 5, Y(q) - 4); }
    });
    c.fillStyle = c.strokeStyle = '#222'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(W - 20, 42); c.lineTo(W - 20, 14); c.moveTo(W - 24, 21); c.lineTo(W - 20, 14); c.lineTo(W - 16, 21); c.stroke();
    c.fillText('N', W - 24, 55);
    var unit = Math.pow(10, Math.floor(Math.log(90 / s) / Math.LN10)), bar = unit * (90 / s / unit >= 5 ? 5 : 90 / s / unit >= 2 ? 2 : 1);
    c.beginPath(); c.moveTo(12, H - 12); c.lineTo(12 + bar * s, H - 12); c.stroke();
    c.fillText(Number(bar.toPrecision(1)) + ' units', 12, H - 17);
  }

  input = Tabla.entrada($('input'), {
    ejemplo: EXAMPLE, boton: 'Read points', alto: 9,
    etiqueta: 'Paste points: PNEZD, PENZD, or with column names (comma, tab, semicolon or spaces)',
    pista: '101,5004.00,1002.00,100.85,EP ST\n102,5004.60,1012.00,100.92,EP',
    alCargar: function (rows) {
      raw = rows;
      input.decir(rows.length + ' lines read. Your data stays on this device.');
      refresh();
      $('output').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  OPTS.concat(CHECKS).forEach(function (k) { $('o-' + k).addEventListener('change', refresh); });
  $('swap').addEventListener('click', function () {
    var v = $('o-order').value, cur = v === 'auto' && state ? state.data.order : v;
    var flip = { PNEZD: 'PENZD', PENZD: 'PNEZD', NEZD: 'ENZD', ENZD: 'NEZD', auto: 'PENZD' };
    if (cur === 'headers' && raw) {
      raw = splitSpaces(raw);
      var r = raw[0].map(String), h = r.map(function (x) { return x.toLowerCase().trim(); });
      raw = [r.map(function (x, i) { return /^(n|north|northing|y)\b/.test(h[i]) ? 'Easting' : /^(e|east|easting|x)\b/.test(h[i]) ? 'Northing' : x; })].concat(raw.slice(1));
    } else $('o-order').value = flip[cur] || 'PENZD';
    refresh();
  });
  $('download').addEventListener('click', function () { if (state) Tabla.descargar(fileBase() + '.dxf', state.res.dxf, 'application/dxf'); });
  $('codes-save').addEventListener('click', function () {
    var all = {};
    Object.keys(saved).forEach(function (k) { all[k] = saved[k]; });
    (state ? state.table : []).forEach(function (t) { all[t.code] = { layer: t.layer, color: t.color, line: t.line }; });
    Tabla.descargarCSV('codes.csv', tableToRows(all));
  });
  $('codes-load').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    if (!file) return;
    Tabla.leerArchivo(file).then(function (sheets) {
      var t = rowsToTable(sheets[0].filas);
      if (!t) { $('codes-msg').textContent = 'That file has no "code" column. Use a codes.csv saved from here.'; return; }
      Object.keys(t).forEach(function (k) { saved[k] = t[k]; });
      store(); $('codes-msg').textContent = Object.keys(t).length + ' code rules loaded.'; refresh();
    }).catch(function () { $('codes-msg').textContent = 'I could not read that file.'; });
    ev.target.value = '';
  });
  $('codes-reset').addEventListener('click', function () { saved = {}; store(); $('codes-msg').textContent = 'Code rules reset.'; refresh(); });
  window.addEventListener('resize', function () { if (state) draw(state); });
})();
