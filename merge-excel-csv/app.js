(function () {
  'use strict';
  var M = window.Merge, KEY = 'merge-rules-057';
  var EXAMPLE = [
    ['north_store.csv', 'Order ID,Order Date,Customer Name,Email,Qty,Total\nN-1001,03/05/2026,Ana Ruiz,ana.ruiz@example.com,2,"1,250.00"\nN-1002,03/14/2026,Ben Ito,ben.ito@example.com,1,89.90\nN-1003,03/21/2026,Cleo Park,cleo.park@example.com,4,240.00'],
    ['south_store.csv', 'South branch - March report\nOrder No;Date;Client;E-mail Address;Units;Amount (USD)\nS-501;02/03/2026;Dario Vega;dario.vega@example.com;3;1.100,50\nS-502;18/03/2026;Elsa Moreau;elsa.moreau@example.com;1;45,00\nTotal;;;;4;1.154,50'],
    ['online_shop.csv', 'order_number,created_at,full_name,email_address,quantity,order_total,coupon\nW-77,2026-03-09,Farid Nassar,farid.nassar@example.com,1,59.00,SPRING\nN-1002,2026-03-14,Ben Ito,ben.ito@example.com,1,89.90,\nW-78,2026-03-28,Gina Holt,gina.holt@example.com,2,130.00,']
  ];
  var st = fresh(), rules = null, rulesFrom = '', result = null;
  function fresh() { return { sources: [], columns: [], maps: [], types: {}, dupKey: [], renames: {} }; }
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k]; else if (k === 'on') Object.keys(attrs.on).forEach(function (n) { e.addEventListener(n, attrs.on[n]); }); else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return e;
  }
  function select(options, value, onchange, label) {
    var s = el('select', { 'aria-label': label, on: { change: function () { onchange(s.value); } } });
    options.forEach(function (o) { var x = el('option', { value: o[0], text: o[1] }); if (String(o[0]) === String(value)) x.selected = true; s.appendChild(x); });
    return s;
  }
  function say(text, bad) { var p = $('status'); p.textContent = text; p.className = 'pequeno ' + (bad ? 'mal' : 'tenue'); }
  function exampleSources() { return EXAMPLE.map(function (f) { return M.makeSource(f[0], '', Tabla.leerTexto(f[1]), null); }); }

  // ---------------------------------------------------------------- loading
  async function addFiles(files) {
    var bad = [], added = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (/\.json$/i.test(f.name)) { await loadRulesFile(f); continue; }
      try {
        var sheets = await Tabla.leerArchivo(f), csv = !/\.(xlsx|xlsm)$/i.test(f.name), n = 0;
        sheets.forEach(function (h) {
          if (h.filas.length < 2) return;
          var sheet = csv ? '' : h.nombre;
          // Two different files may share a name: keep both. The very same table is not added twice.
          var name = f.name, k = 1, text = JSON.stringify(h.filas), same;
          while ((same = st.sources.filter(function (s) { return s.file === name && s.sheet === sheet; })[0])) {
            if (JSON.stringify(same.rows) === text) { n++; return; }
            name = f.name + ' (' + (++k) + ')';
          }
          st.sources.push(M.makeSource(name, sheet, h.filas, rules)); n++;
        });
        if (n) added++; else bad.push(f.name + ' (no table found)');
      } catch (e) { bad.push(f.name + (e.message === 'viejo' ? ' (old .xls: save it as .xlsx first)' : ' (could not be read)')); }
    }
    if (added || bad.length) say((added ? added + ' file(s) added. ' : '') + (bad.length ? 'Skipped: ' + bad.join(', ') + '.' : 'Nothing was uploaded.'), bad.length > 0);
    remap();
  }
  async function loadRulesFile(f) {
    try { useRules(M.readRules(await f.text()), f.name); }
    catch (e) { say(f.name + ' is not a rules file saved by this page.', true); }
  }
  function useRules(r, from) {
    rules = r; rulesFrom = from;
    st.types = {}; st.renames = {};
    r.columns.forEach(function (c) { if (c.type && c.type !== 'auto') st.types[c.name] = c.type; });
    st.dupKey = r.duplicate_key.slice();
    st.sources.forEach(function (s, i) { var n = M.makeSource(s.file, s.sheet, s.rows, r); n.include = s.include; st.sources[i] = n; });
    showRules(); remap();
  }
  function showRules() {
    $('rulesState').textContent = rules ? 'Using rules from ' + rulesFrom + ' (' + rules.columns.length + ' columns).' : 'No rules loaded. Matches are suggested from names and contents.';
    $('forget').hidden = !rules;
  }
  function remap() {
    var s = M.suggest(st.sources, rules), ren = function (n) { return n === null ? null : st.renames[n] || n; };
    st.columns = [];
    s.columns.map(ren).forEach(function (n) { if (st.columns.indexOf(n) < 0) st.columns.push(n); });
    st.maps = s.maps.map(function (map, i) {
      var manual = st.sources[i].manual || {};
      return map.map(function (m, c) {
        var h = st.sources[i].headers[c];
        if (Object.prototype.hasOwnProperty.call(manual, h)) {
          if (manual[h] !== null && st.columns.indexOf(manual[h]) < 0) st.columns.push(manual[h]);
          return { to: manual[h], why: 'set by you' };
        }
        return m && { to: ren(m.to), why: m.why };
      });
    });
    draw();
  }
  function rename(from, to) {
    to = to.trim();
    if (!to || to === from) { draw(); return; }
    Object.keys(st.renames).forEach(function (k) { if (st.renames[k] === from) st.renames[k] = to; });
    st.renames[from] = to;
    st.sources.forEach(function (s) { Object.keys(s.manual || {}).forEach(function (h) { if (s.manual[h] === from) s.manual[h] = to; }); });
    if (st.types[from]) { st.types[to] = st.types[from]; delete st.types[from]; }
    st.dupKey = st.dupKey.map(function (n) { return n === from ? to : n; });
    remap();
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    var has = st.sources.length > 0;
    $('work').hidden = !has;
    if (!has) return;
    var box = $('sources'); box.textContent = '';
    st.sources.forEach(function (src, i) { box.appendChild(sourceCard(src, i)); });
    result = M.merge(st);
    drawColumns(); drawReport();
    Tabla.pintar($('preview'), M.table(result), { max: 30 });
  }
  function sourceCard(src, i) {
    var inc = el('input', { type: 'checkbox', on: { change: function () { src.include = inc.checked; remap(); } } });
    inc.checked = src.include;
    var head = el('label', { class: 'src-title' }, [inc, ' ' + M.label(src) + ' ', el('span', { class: 'tenue pequeno', text: src.data.length + ' rows below the header' })]);
    var card = el('div', { class: 'tarjeta src' }, [head]);
    if (!src.include) return card;
    var rows = src.rows.slice(0, Math.min(15, src.rows.length - 1)).map(function (r, k) { return [k, 'Row ' + (k + 1) + ': ' + r.filter(function (c) { return c !== ''; }).join(' | ').slice(0, 60)]; });
    var opts = el('div', { class: 'fila' }, [
      el('div', {}, [el('label', { text: 'Header row' }), select(rows, src.headerRow, function (v) {
        var n = M.makeSource(src.file, src.sheet, src.rows, rules, +v); st.sources[i] = n; remap();
      }, 'Header row of ' + M.label(src))]),
      el('div', {}, [el('label', { text: 'Numbers' }), select([['auto', 'Detect'], ['point', '1,234.50'], ['comma', '1.234,50']], src.decimal, function (v) { src.decimal = v; draw(); }, 'Number format of ' + M.label(src))]),
      el('div', {}, [el('label', { text: 'Dates like 03/04' }), select([['auto', 'Detect'], ['mdy', 'Month first (US)'], ['dmy', 'Day first']], src.dates, function (v) { src.dates = v; draw(); }, 'Date order of ' + M.label(src))])
    ]);
    var t = el('table', { class: 'map' }, [el('tr', {}, [el('th', { text: 'Column in this file' }), el('th', { text: 'Goes to' })])]);
    src.headers.forEach(function (h, c) {
      var m = st.maps[i][c] || { to: null, why: '' };
      var samples = src.data.map(function (r) { return r[c]; }).filter(function (v) { return v !== ''; }).slice(0, 2).join(', ');
      var options = [['', '(leave out)']].concat(st.columns.map(function (n, k) { return [k + 1, n]; }));
      if (st.columns.indexOf(h) < 0) options.push(['new', 'New column: ' + h]);
      var sel = select(options, m.to === null ? '' : st.columns.indexOf(m.to) + 1, function (v) {
        src.manual = src.manual || {};
        src.manual[h] = v === '' ? null : v === 'new' ? h : st.columns[v - 1];
        remap();
      }, 'Target column for ' + h);
      var check = /check|new, not/.test(m.why);
      t.appendChild(el('tr', {}, [
        el('td', {}, [el('strong', { text: h }), el('div', { class: 'tenue pequeno corta', text: samples || '(empty)' })]),
        el('td', {}, [sel, el('div', { class: 'pequeno ' + (check ? 'aviso-txt' : 'tenue'), text: m.why })])
      ]));
    });
    card.appendChild(opts); card.appendChild(el('div', { class: 'tabla-scroll' }, [t]));
    return card;
  }
  function drawColumns() {
    var box = $('columns'); box.textContent = '';
    var t = el('table', { class: 'map' }, [el('tr', {}, [el('th', { text: 'Final column' }), el('th', { text: 'Type' }), el('th', { text: 'Dup. key' })])]);
    result.columns.forEach(function (n, k) {
      var name = el('input', { value: n, 'aria-label': 'Name of column ' + n, on: { change: function () { rename(n, name.value); } } });
      var key = el('input', { type: 'checkbox', 'aria-label': 'Use ' + n + ' to find duplicates', on: { change: function () {
        st.dupKey = st.dupKey.filter(function (x) { return x !== n; }); if (key.checked) st.dupKey.push(n); draw();
      } } });
      key.checked = st.dupKey.indexOf(n) > -1;
      t.appendChild(el('tr', {}, [el('td', {}, [name]), el('td', {}, [select([['auto', 'Auto: ' + result.types[k]], ['text', 'Text'], ['number', 'Number'], ['date', 'Date']], st.types[n] || 'auto', function (v) { st.types[n] = v; draw(); }, 'Type of ' + n)]), el('td', {}, [key])]));
    });
    box.appendChild(el('div', { class: 'tabla-scroll' }, [t]));
  }
  function issueList(res) {
    var r = res.report, list = [];
    r.totals.filter(function (t) { return !t.ok; }).forEach(function (t) {
      list.push(['Total does not add up', t.source, t.column, 'The file says ' + t.stated + ', its rows add up to ' + t.sum + '.']);
    });
    r.conflicts.forEach(function (c) { list.push(['Type conflict', c.source, c.column, c.count + ' value(s): ' + c.why + '. Example: ' + c.examples.join(' · ')]); });
    r.skipped.filter(function (s) { return s.filled; }).forEach(function (s) { list.push(['Column left out', s.source, s.header, s.filled + ' filled cell(s) are not in the merged table.']); });
    if (r.duplicates) list.push(['Duplicate rows', 'all', (r.duplicateKey.length ? r.duplicateKey.join(' + ') : 'whole row'), r.duplicates + ' row(s) repeat an earlier one. They are marked, not deleted.']);
    if (r.totalRows) list.push(['Total rows', 'all', '', r.totalRows + ' row(s) look like totals. They are kept and marked in the Check column.']);
    r.partial.forEach(function (p) { list.push(['Blank in some files', p.missing.join(', '), p.column, 'This file has no column mapped here.']); });
    if (res.rows.length > 1048575) list.push(['Too many rows for Excel', 'all', '', 'Excel holds 1,048,576 rows. Download the CSV instead.']);
    return list;
  }
  function drawReport() {
    var r = result.report, issues = issueList(result), records = result.rows.length - r.totalRows;
    $('headline').textContent = records.toLocaleString('en-US') + ' rows from ' + r.sources.length + ' source(s) · ' + result.columns.length + ' columns';
    var box = $('issues'); box.textContent = '';
    if (!issues.length) box.appendChild(el('p', { class: 'ok', text: 'No conflicts, duplicates or left-out data found.' }));
    else {
      var ul = el('ul', { class: 'issues' });
      issues.slice(0, 60).forEach(function (x) {
        ul.appendChild(el('li', {}, [el('strong', { text: x[0] }), ' · ' + x[1] + (x[2] ? ' · ' + x[2] : '') + ': ' + x[3]]));
      });
      box.appendChild(ul);
    }
    $('dlXlsx').disabled = $('dlCsv').disabled = !result.rows.length;
  }

  // ---------------------------------------------------------------- downloads
  function colLetter(c) { var s = ''; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; }
  function criterion(v) { return '"' + String(v).replace(/[~*?]/g, '~$&').replace(/"/g, '""') + '"'; }
  function sheets(res) {
    var head = M.outputHeader(res.columns), last = res.rows.length + 1;
    function range(i) { var c = colLetter(i); return 'Merged!$' + c + '$2:$' + c + '$' + Math.max(2, last); }
    var numeric = res.columns.map(function (n, k) { return { n: n, k: k }; }).filter(function (x) { return res.types[x.k] === 'number'; });
    var summary = [['Source file', 'Source sheet', 'Header row', 'Rows'].concat(numeric.map(function (x) { return 'Sum of ' + x.n; }))];
    res.report.sources.forEach(function (s) {
      var who = range(0) + ',' + criterion(s.file) + ',' + range(1) + ',' + criterion(s.sheet) + ',' + range(head.length - 1) + ',""';
      summary.push([s.file, s.sheet, s.headerRow, { f: 'COUNTIFS(' + who + ')', v: s.rows }].concat(numeric.map(function (x) {
        return { f: 'SUMIFS(' + range(x.k + 2) + ',' + who + ')', v: Math.round((s.sums[x.n] || 0) * 100) / 100, fmt: 'num2' };
      })));
    });
    var mapping = [['Source file', 'Source sheet', 'Original column', 'Merged column']];
    st.sources.forEach(function (src, i) {
      if (src.include) src.headers.forEach(function (h, c) { var m = st.maps[i][c]; mapping.push([src.file, src.sheet, h, m && m.to !== null ? m.to : '(left out)']); });
    });
    var issues = issueList(res);
    return [
      { nombre: 'Merged', filas: M.table(res) },
      { nombre: 'Summary', filas: summary },
      { nombre: 'Issues', filas: [['Issue', 'Source', 'Column', 'Detail']].concat(issues.length ? issues : [['None found', '', '', '']]) },
      { nombre: 'Mapping', filas: mapping }
    ];
  }
  function remember() {
    try { localStorage.setItem(KEY, JSON.stringify(M.makeRules(st))); return true; } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- wiring
  $('files').addEventListener('change', function () { var f = Array.prototype.slice.call(this.files); this.value = ''; addFiles(f); });
  $('rulesFile').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) loadRulesFile(f); });
  var drop = $('drop');
  ['dragover', 'dragenter'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); addFiles(Array.prototype.slice.call(e.dataTransfer.files)); });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
  $('example').addEventListener('click', function () {
    st = fresh(); rules = null; showRules(); st.sources = exampleSources(); say('Example loaded: three made-up order files with different column names.'); remap();
    $('work').scrollIntoView({ behavior: 'smooth' });
  });
  $('clear').addEventListener('click', function () { st = fresh(); say('Cleared.'); draw(); });
  $('forget').addEventListener('click', function () {
    try { localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
    rules = null; st.types = {}; st.dupKey = []; st.renames = {}; showRules(); remap();
  });
  $('dlXlsx').addEventListener('click', function () { Tabla.descargarXLSX('merged.xlsx', sheets(result)); remember(); });
  $('dlCsv').addEventListener('click', function () { Tabla.descargarCSV('merged.csv', M.table(result)); remember(); });
  $('dlRules').addEventListener('click', function () {
    Tabla.descargar('rules.json', JSON.stringify(M.makeRules(st), null, 2), 'application/json');
    var ok = remember(); say('rules.json downloaded' + (ok ? ' and remembered in this browser.' : '.') + ' Keep the file: next month, load it before or after your new files.');
  });
  try { var saved = localStorage.getItem(KEY); if (saved) { rules = M.readRules(saved); rulesFrom = 'your last session in this browser'; st.dupKey = rules.duplicate_key.slice(); rules.columns.forEach(function (c) { if (c.type !== 'auto') st.types[c.name] = c.type; }); } } catch (e) { rules = null; }
  showRules();

  window.__merge = { sheets: sheets, state: function () { return st; }, result: function () { return result; }, addFiles: addFiles };

  window.__autoprueba = function () {
    var fail = [];
    function eq(name, a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) fail.push(name + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)); }
    eq('comma decimal', M.parseNumber('1.234,50', 'comma'), 1234.5);
    eq('ambiguous 1,234', [M.decimalHint('1,234'), M.parseNumber('1,234', '')], ['?', null]);
    eq('leading zero stays text', M.parseNumber('007', 'point'), null);
    eq('invoice amount is money', (function () { var q = fresh(); q.sources = [M.makeSource('i.csv', '', Tabla.leerTexto('Invoice No,Invoice Amount\n7001,$10.50\n7002,$4.00'), null)]; var g = M.suggest(q.sources, null); q.columns = g.columns; q.maps = g.maps; return M.merge(q).types; })(), ['text', 'number']);
    eq('day first', M.parseDate('03/04/2026', 'dmy'), '2026-04-03');
    eq('impossible date', M.parseDate('31/02/2026', 'dmy'), null);
    var t = fresh(); t.sources = exampleSources(); var s = M.suggest(t.sources, null); t.columns = s.columns; t.maps = s.maps;
    var r = M.merge(t);
    eq('columns', r.columns, ['Order ID', 'Order Date', 'Customer Name', 'Email', 'Qty', 'Total', 'coupon']);
    eq('rows, duplicates, total rows', [r.rows.length, r.report.duplicates, r.report.totalRows], [9, 1, 1]);
    eq('sums', r.report.sources.map(function (x) { return Math.round(x.sums.Total * 100) / 100; }), [1579.9, 1145.5, 278.9]);
    eq('stated total is wrong', r.report.totals.filter(function (x) { return !x.ok; }).map(function (x) { return [x.column, x.stated, x.sum]; }), [['Total', 1154.5, 1145.5]]);
    eq('south date', r.rows[3].values[1], '2026-03-02');
    // next month: same layouts, columns in another order, with the saved rules
    var rr = M.readRules(JSON.stringify(M.makeRules(t)));
    var next = M.makeSource('south_april.csv', '', Tabla.leerTexto('April\nUnits;Client;Order No;Date;Amount (USD);E-mail Address\n2;Hugo Lin;S-601;07/04/2026;10,00;hugo@example.com'), rr);
    var s2 = M.suggest([next], rr);
    eq('rules reused', s2.maps[0].map(function (m) { return [m.to, m.why]; }), [['Qty', 'saved rule'], ['Customer Name', 'saved rule'], ['Order ID', 'saved rule'], ['Order Date', 'saved rule'], ['Total', 'saved rule'], ['Email', 'saved rule']]);
    return { ok: !fail.length, detalle: fail.join('; ') || '12 checks passed' };
  };
})();
