/* Page logic for the free tool. Everything runs in the browser; nothing is sent or stored. */
(function () {
  'use strict';
  var M = window.Motor, Tb = window.Tabla;
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, txt) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (txt != null) e.textContent = txt;
    return e;
  }
  var table = null, info = null, sel = null, history = [], cuts = [];

  var EXAMPLE = [
    'NORTHSIDE HARDWARE (sample data)',
    'Code Description Qty Unit price Amount',
    'FX-0012 Hex bolt M8 x 30 200 0.12 24.00',
    '00457 Flat washer M8 500 0.03 15.00',
    'CB-25 Cable tie 250 mm 40 1.15 46.00',
    'PT-7 Wall plug 8 mm, bag of 100 6 4.75 28.50',
    'SB-90 Silicone sealant, clear 12 3.40 48.00',
    'GL-3 Work gloves 101.85 18.50',
    'Page 1 of 2',
    'Code Description Qty Unit price Amount',
    'AN-5 Anchor bolt M10 x 80 1,200 1.25 1,500.00',
    'TP-48 PTFE tape 25 0.6015.00',
    'Subtotal 1,687.80',
    'VAT 15% 253.17',
    'Total 1,940.97'
  ].join('\n');

  function options() {
    return { fmt: $('fmt').value, layout: $('layout').value, ncols: +$('ncols').value || 0, cuts: cuts };
  }
  function checkOptions() {
    var tol = M.num($('tol').value.replace(',', '.'), 'dot');
    return { qty: $('rq').value, price: $('rp').value, amt: $('ra').value, tol: isNaN(tol) ? 0.01 : tol };
  }
  function resetRoles() { ['rq', 'rp', 'ra'].forEach(function (id) { $(id).value = 'auto'; }); }

  function run() {
    var text = $('src').value;
    $('cutbox').hidden = $('layout').value !== 'fixed' || !text.trim();
    if (!$('cutbox').hidden) drawCuts();
    if (!text.trim()) { table = null; $('out').hidden = true; say('Paste the text first, or press "Try the example".', true); return; }
    table = M.parse(text, options()); history = []; sel = null; resetRoles();
    if (!table.rows.length) { $('out').hidden = true; say('No rows found in that text.', true); return; }
    say('');
    $('out').hidden = false;
    render();
  }
  function say(t, bad) { $('msg').textContent = t; $('msg').className = 'pequeno ' + (bad ? 'mal' : 'tenue'); }

  // ---------------------------------------------------------------- fixed-width column cuts
  function rawLines() { return $('src').value.split(/\r\n|\r|\n/).filter(function (l) { return l.trim(); }); }
  function autoCuts() {
    var L = rawLines(), max = L.reduce(function (m, l) { return Math.max(m, l.length); }, 0), out = [], i;
    var blank = function (i) { return L.filter(function (l) { return i >= l.length || l[i] === ' '; }).length / L.length >= 0.95; };
    for (i = 1; i < max; i++) if (i > 1 && blank(i - 1) && blank(i - 2) && !blank(i)) out.push(i);
    return out;
  }
  function drawCuts() {
    var box = $('cutview'), L = rawLines().slice(0, 12);
    var max = rawLines().reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    box.textContent = '';
    L.forEach(function (l) {
      var line = el('div'), i;
      for (i = 0; i < Math.min(max, 200); i++) {
        var s = el('span', { 'data-i': i }, l[i] || ' ');
        if (cuts.indexOf(i) > -1) s.className = 'cut';
        line.appendChild(s);
      }
      box.appendChild(line);
    });
  }
  $('cutview').addEventListener('click', function (e) {
    var i = e.target.getAttribute('data-i');
    if (i == null || +i === 0) return;
    i = +i;
    var k = cuts.indexOf(i);
    if (k > -1) cuts.splice(k, 1); else cuts.push(i);
    cuts.sort(function (a, b) { return a - b; });
    run();
  });
  $('cutauto').addEventListener('click', function () { cuts = autoCuts(); run(); });

  // ---------------------------------------------------------------- edits
  function snapshot() { history.push(JSON.stringify(table)); if (history.length > 60) history.shift(); }
  function trimColumns() {
    // drop a last column that an edit left completely empty and unnamed
    var n = table.header.length;
    while (n > 1 && /^Column \d+$/.test(table.header[n - 1]) && table.rows.every(function (r) { return !String(r.c[n - 1]).trim(); })) {
      table.header.pop(); table.rows.forEach(function (r) { r.c.pop(); }); n--;
    }
  }
  function addColumn(at) {
    var k = 1; while (table.header.indexOf('Column ' + k) > -1) k++;
    table.header.splice(at, 0, 'Column ' + k);
    table.rows.forEach(function (r) { r.c.splice(at, 0, ''); });
    resetRoles();
  }
  function wordsOf(v) { return String(v).trim().split(/\s+/).filter(Boolean); }
  function join(a, b) { return (String(a).trim() + ' ' + String(b).trim()).trim(); }
  function moveLeft(row, c) { var w = wordsOf(row.c[c]); if (!w.length) return; row.c[c - 1] = join(row.c[c - 1], w.shift()); row.c[c] = w.join(' '); }
  function moveRight(row, c) { var w = wordsOf(row.c[c]); if (!w.length) return; row.c[c + 1] = join(w.pop(), row.c[c + 1]); row.c[c] = w.join(' '); }
  function shiftRight(r, c, value) {
    var row = table.rows[r];
    if (String(row.c[row.c.length - 1]).trim()) addColumn(table.header.length);
    row.c.splice(c, 0, value || ''); row.c.pop();
  }
  function act(name, arg) {
    if (!sel) return;
    var r = sel.r, c = sel.c, row = table.rows[r], n = table.header.length;
    snapshot();
    var items = table.rows.filter(function (x, i) { return info.kinds[i] === 'item'; });
    if (name === 'set') row.c[c] = arg.trim();
    else if (name === 'left') { if (c > 0) moveLeft(row, c); }
    else if (name === 'right') { if (c === n - 1) addColumn(n); moveRight(row, c); }
    else if (name === 'join') { if (c < n - 1) { row.c[c] = join(row.c[c], row.c[c + 1]); row.c[c + 1] = ''; } }
    else if (name === 'split') {
      var w = wordsOf(row.c[c]), a = w.slice(0, arg).join(' '), b = w.slice(arg).join(' ');
      row.c[c] = a;
      if (c === n - 1) { addColumn(n); row.c[c + 1] = b; }
      else if (!String(row.c[c + 1]).trim()) row.c[c + 1] = b;
      else shiftRight(r, c + 1, b);
    }
    else if (name === 'push') shiftRight(r, c, '');
    else if (name === 'pull') { row.c.splice(c, 1); row.c.push(''); }
    else if (name === 'delrow') { table.rows.splice(r, 1); sel = null; }
    else if (name === 'uprow') { if (r > 0) { var p = table.rows[r - 1]; row.c.forEach(function (v, i) { p.c[i] = join(p.c[i], v); }); table.rows.splice(r, 1); sel = { r: r - 1, c: c }; } }
    else if (name === 'coljoin') { if (c < n - 1) { table.rows.forEach(function (x) { x.c[c] = join(x.c[c], x.c[c + 1]); x.c.splice(c + 1, 1); }); table.header.splice(c + 1, 1); resetRoles(); } }
    else if (name === 'coladd') addColumn(c + 1);
    else if (name === 'coldel') { if (n > 1) { table.header.splice(c, 1); table.rows.forEach(function (x) { x.c.splice(c, 1); }); sel = null; resetRoles(); } }
    else if (name === 'colright') { if (c === n - 1) addColumn(n); items.forEach(function (x) { if (wordsOf(x.c[c]).length > 1) moveRight(x, c); }); }
    else if (name === 'colleft') { if (c > 0) items.forEach(function (x) { if (wordsOf(x.c[c]).length > 1) moveLeft(x, c); }); }
    else if (name === 'rename') table.header[c] = arg.trim() || table.header[c];
    if (sel) { trimColumns(); if (!table.rows.length) sel = null; else { sel.r = Math.min(sel.r, table.rows.length - 1); sel.c = Math.min(sel.c, table.header.length - 1); } }
    render();
  }

  // ---------------------------------------------------------------- screen
  function money(n) { return n == null ? '' : n.toLocaleString(table.fmt === 'comma' ? 'de-DE' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function roleSelect(id, value) {
    var s = $(id), keep = s.value;
    s.textContent = '';
    s.appendChild(el('option', { value: 'auto' }, 'Auto' + (value >= 0 ? ' (' + table.header[value] + ')' : ' (none)')));
    s.appendChild(el('option', { value: '-1' }, 'None'));
    table.header.forEach(function (h, i) { s.appendChild(el('option', { value: i }, h)); });
    s.value = keep || 'auto';
    if (!s.value) s.value = 'auto';
  }
  function render() {
    info = M.analyze(table, checkOptions());
    var auto = M.analyze(table, { tol: 0 }).roles;
    roleSelect('rq', auto.qty); roleSelect('rp', auto.price); roleSelect('ra', auto.amt);

    var v = $('verdict');
    v.textContent = '';
    var big = el('p', { 'class': 'resultado' });
    if (info.spaced) { big.textContent = 'Do not trust these figures: thousands seem to be separated by spaces (2 900.00). Remove those spaces in the box above and press "Rebuild and check".'; big.className += ' mal'; }
    else if (info.fail) { big.textContent = info.fail + (info.fail > 1 ? ' figures do not add up' : ' figure does not add up'); big.className += ' mal'; }
    else if (info.unknown) { big.textContent = info.unknown + (info.unknown > 1 ? ' rows could not be checked' : ' row could not be checked'); big.className += ' mal'; }
    else if (info.pass) { big.textContent = 'All ' + info.pass + ' checks add up'; big.className += ' ok'; }
    else big.textContent = 'Nothing to check yet';
    v.appendChild(big);
    var bits = [info.pass + ' passed', info.fail + ' failed', info.unknown + ' not checked', info.items + ' item rows'];
    if (info.roles.amt >= 0) bits.push('items add to ' + money(info.sum));
    v.appendChild(el('p', { 'class': 'pequeno' }, bits.join(' · ')));
    v.appendChild(el('p', { 'class': 'pequeno tenue' }, 'Numbers read as ' + (table.fmt === 'comma' ? '1.234,56 (comma decimals)' : '1,234.56 (dot decimals)') + '. Change "Number format" if that is wrong.' +
      (info.rowChecks ? '' : ' No quantity x price check: pick the Qty, Price and Amount columns below if your table has them.') +
      (info.hasTotal ? '' : ' No subtotal or total line was found: compare the sum above with your PDF.')));
    var list = info.checks.filter(function (x) { return x.ok === false; });
    if (list.length) {
      var ul = el('ul', { 'class': 'limpia no pequeno' });
      var shift = list.reduce(function (n, x) { return n + (x.type === 'row' ? x.expected - x.found : 0); }, 0);
      list.slice(0, 20).forEach(function (x) {
        var why = shift && (x.type === 'subtotal' || x.type === 'total') && Math.abs(x.found - (x.expected + shift)) <= 0.011 ? '. It matches quantity x price of the rows, so the mistake is probably in the failing rows.' : '';
        ul.appendChild(el('li', {}, x.label + ': shows ' + money(x.found) + ', should be ' + money(x.expected) + ' (difference ' + money(Math.round((x.found - x.expected) * 100) / 100) + ')' + why));
      });
      v.appendChild(ul);
    }

    var t = el('table'), tr = el('tr');
    tr.appendChild(el('th', {}, '#'));
    table.header.forEach(function (h, i) { tr.appendChild(el('th', info.types[i] === 'num' ? { 'class': 'num' } : {}, h)); });
    t.appendChild(tr);
    table.rows.forEach(function (row, r) {
      var line = el('tr', { 'class': 'k-' + info.kinds[r] });
      var tag = el('td', { 'class': 'tenue' }, r + 1);
      if (row.notes && row.notes.length) { tag.textContent = (r + 1) + ' *'; tag.title = row.notes.join('; '); }
      line.appendChild(tag);
      row.c.forEach(function (val, c) {
        var cls = [], d = el('td', { tabindex: '0', 'data-r': r, 'data-c': c }, val), key = r + ':' + c;
        if (info.types[c] === 'num') cls.push('num');
        if (info.bad[key]) { cls.push('bad'); d.title = info.bad[key]; }
        else if (info.warn[key]) { cls.push('warn'); d.title = info.warn[key]; }
        if (sel && sel.r === r && sel.c === c) cls.push('sel');
        d.className = cls.join(' ');
        line.appendChild(d);
      });
      t.appendChild(line);
    });
    $('grid').textContent = ''; $('grid').appendChild(t);

    var notes = [];
    table.rows.forEach(function (row, r) { (row.notes || []).forEach(function (n) { notes.push('Row ' + (r + 1) + ': ' + n); }); });
    table.ignored.forEach(function (l) { notes.push('Left out of the table: "' + l + '"'); });
    $('notes').textContent = '';
    notes.forEach(function (n) { $('notes').appendChild(el('li', {}, n)); });
    $('notesbox').hidden = !notes.length;
    $('notescount').textContent = 'What the tool changed or left out (' + notes.length + ')';
    $('undo').disabled = !history.length;
    editor();
  }

  function editor() {
    var box = $('editor');
    box.textContent = '';
    if (!sel) { box.appendChild(el('p', { 'class': 'pequeno tenue' }, 'Click any cell to edit, split, merge or move it.')); return; }
    var val = String(table.rows[sel.r].c[sel.c]), w = wordsOf(val);
    function button(label, name, parent) {
      var b = el('button', { type: 'button', 'class': 'mini', 'data-act': name }, label);
      b.addEventListener('click', function () { act(name); });
      parent.appendChild(b);
    }
    box.appendChild(el('p', { 'class': 'pequeno' }, 'Row ' + (sel.r + 1) + ', column "' + table.header[sel.c] + '"' + (info.bad[sel.r + ':' + sel.c] ? ' · ' + info.bad[sel.r + ':' + sel.c] : info.warn[sel.r + ':' + sel.c] ? ' · ' + info.warn[sel.r + ':' + sel.c] : '')));
    var line = el('div', { 'class': 'editline' }), input = el('input', { id: 'cellvalue', 'aria-label': 'Cell value' });
    input.value = val;
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') act('set', input.value); });
    var save = el('button', { type: 'button', 'class': 'mini' }, 'Save value');
    save.addEventListener('click', function () { act('set', input.value); });
    line.appendChild(input); line.appendChild(save); box.appendChild(line);
    if (w.length > 1) {
      var s = el('p', { 'class': 'pequeno splitter' }, 'Split: click where the second cell starts  ');
      w.forEach(function (x, i) {
        if (i) { var cut = el('button', { type: 'button', 'class': 'mini cutbtn', 'aria-label': 'Split before ' + x }, '|'); cut.addEventListener('click', function () { act('split', i); }); s.appendChild(cut); }
        s.appendChild(el('span', {}, x));
      });
      box.appendChild(s);
    }
    var g1 = el('div', { 'class': 'grupo' });
    g1.appendChild(el('b', {}, 'This cell'));
    button('← first word left', 'left', g1); button('last word right →', 'right', g1); button('Merge with next cell', 'join', g1);
    button('Shift cells right', 'push', g1); button('Remove cell, shift left', 'pull', g1);
    var g2 = el('div', { 'class': 'grupo' });
    g2.appendChild(el('b', {}, 'Whole column'));
    button('← first words left', 'colleft', g2); button('last words right →', 'colright', g2); button('Merge with next column', 'coljoin', g2);
    button('Add column after', 'coladd', g2); button('Delete column', 'coldel', g2);
    var ren = el('button', { type: 'button', 'class': 'mini' }, 'Rename to the value above');
    ren.addEventListener('click', function () { act('rename', input.value); });
    g2.appendChild(ren);
    var g3 = el('div', { 'class': 'grupo' });
    g3.appendChild(el('b', {}, 'Row'));
    button('Merge into row above', 'uprow', g3); button('Delete row', 'delrow', g3);
    box.appendChild(g1); box.appendChild(g2); box.appendChild(g3);
  }
  function pick(e) {
    var r = e.target.getAttribute('data-r');
    if (r == null) return;
    sel = { r: +r, c: +e.target.getAttribute('data-c') };
    Array.prototype.forEach.call($('grid').querySelectorAll('.sel'), function (x) { x.classList.remove('sel'); });
    e.target.classList.add('sel');
    editor();
  }
  $('grid').addEventListener('click', pick);
  $('grid').addEventListener('keydown', function (e) { if (e.key === 'Enter') pick(e); });
  $('undo').addEventListener('click', function () { if (!history.length) return; table = JSON.parse(history.pop()); sel = null; resetRoles(); render(); });

  // ---------------------------------------------------------------- export
  function typed(v, c, a, fmt) {
    var s = String(v).trim();
    if (a.types[c] === 'num' && s && !/%$/.test(s)) { var n = M.num(s, fmt); if (!isNaN(n)) return n; }
    return s;
  }
  function col(c) { var s = ''; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; }
  function ranges(c, rows) {
    var out = [], i = 0, j;
    while (i < rows.length) {
      j = i; while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1) j++;
      out.push('Table!' + col(c) + (rows[i] + 2) + (j > i ? ':' + col(c) + (rows[j] + 2) : ''));
      i = j + 1;
    }
    return out.length && out.length < 250 ? 'SUM(' + out.join(',') + ')' : '';
  }
  function sheets(t, a, tol) {
    var main = [t.header.slice()].concat(t.rows.map(function (row, r) {
      return row.c.map(function (v, c) {
        var val = typed(v, c, a, t.fmt), key = r + ':' + c;
        return a.bad[key] || a.warn[key] ? { v: val, fmt: 'alerta' } : val;
      });
    }));
    var rep = [['Check', 'Source row in Table', 'Expected', 'Found', 'Difference', 'Status']];
    var A = a.roles.amt, itemRows = [], lastSub = -1;
    a.kinds.forEach(function (k, r) { if (k === 'item' && !isNaN(M.num(t.rows[r].c[A] || '', t.fmt))) itemRows.push(r); });
    function of(kind) { var out = []; a.kinds.forEach(function (k, r) { if (k === kind) out.push(r); }); return out; }
    a.checks.forEach(function (x) {
      var n = rep.length + 1, er = x.r + 2, exp = x.expected, f = '', found = '';
      if (x.ok === null) { rep.push([x.label, er, '', x.found == null ? '' : x.found, '', 'NOT CHECKED']); return; }
      if (x.type === 'row') { f = 'ROUND(Table!' + col(a.roles.qty) + er + '*Table!' + col(a.roles.price) + er + ',2)'; found = 'Table!' + col(x.c) + er; }
      else {
        var above = itemRows.filter(function (r) { return r > lastSub && r < x.r; });
        found = x.type === 'total' || x.type === 'subtotal' ? 'Table!' + col(x.c) + er : 'ABS(Table!' + col(x.c) + er + ')';
        if (x.type === 'subtotal') {
          var sec = above.reduce(function (s, r) { return s + M.num(t.rows[r].c[A], t.fmt); }, 0);
          f = ranges(A, Math.abs(sec - exp) < 0.005 ? above : itemRows.filter(function (r) { return r < x.r; }));
          lastSub = x.r;
        } else if (x.type === 'total') {
          f = ranges(A, itemRows);
          ['tax', 'shipping', 'discount'].forEach(function (k) {
            of(k).forEach(function (r) {
              var cc = t.rows[r].c.length - 1;
              while (cc >= 0 && (isNaN(M.num(t.rows[r].c[cc], t.fmt)) || /%$/.test(t.rows[r].c[cc]))) cc--;
              if (f && cc >= 0) f += (k === 'discount' ? '-' : '+') + 'ABS(Table!' + col(cc) + (r + 2) + ')';
            });
          });
        }
      }
      rep.push([x.label, er, f ? { f: f, v: exp, fmt: 'num2' } : { v: exp, fmt: 'num2' }, { f: found, v: x.found, fmt: 'num2' },
        { f: 'ROUND(D' + n + '-C' + n + ',2)', v: Math.round((x.found - exp) * 100) / 100, fmt: 'num2' },
        { f: 'IF(ABS(E' + n + ')<=' + (tol + 0.000001) + ',"OK","CHECK")', v: x.ok ? 'OK' : 'CHECK' }]);
    });
    return [{ nombre: 'Table', filas: main }, { nombre: 'Check report', filas: rep, anchos: [46, 18, 14, 14, 12, 14] }];
  }
  $('xlsx').addEventListener('click', function () { Tb.descargarXLSX('pdf-table-checked.xlsx', sheets(table, info, checkOptions().tol)); });
  $('csv').addEventListener('click', function () { Tb.descargarCSV('pdf-table.csv', [table.header].concat(table.rows.map(function (r) { return r.c; }))); });
  function copy(text) {
    var done = function () { say('Copied.'); $('copymsg').textContent = 'Copied.'; };
    var fallback = function () { var a = el('textarea'); a.value = text; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); done(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  }
  $('copy').addEventListener('click', function () {
    copy([table.header].concat(table.rows.map(function (r) { return r.c; })).map(function (r) { return r.map(function (v) { v = String(v).replace(/\t/g, ' '); return /^[=@+]/.test(v) ? "'" + v : v; }).join('\t'); }).join('\n'));
  });
  $('copylines').addEventListener('click', function () {
    copy(table.rows.map(function (r) { return r.c.filter(function (v) { return String(v).trim(); }).join(' '); }).join('\n'));
  });

  $('go').addEventListener('click', run);
  $('ex').addEventListener('click', function () { $('src').value = EXAMPLE; $('fmt').value = 'auto'; $('layout').value = 'auto'; $('ncols').value = '0'; cuts = []; run(); });
  $('clear').addEventListener('click', function () { $('src').value = ''; table = null; cuts = []; $('out').hidden = true; $('cutbox').hidden = true; say(''); $('src').focus(); });
  $('src').addEventListener('paste', function () { setTimeout(run, 0); });
  ['fmt', 'layout', 'ncols'].forEach(function (id) {
    $(id).addEventListener('change', function () { if (id === 'layout' && $('layout').value === 'fixed' && !cuts.length) cuts = autoCuts(); run(); });
  });
  ['rq', 'rp', 'ra', 'tol'].forEach(function (id) { $(id).addEventListener('change', function () { if (table) render(); }); });

  window.__autoprueba = function () {
    var fails = [];
    function eq(name, a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(name + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)); }
    // 1. example invoice. By hand: items 24+15+46+28.50+48+18.50+1500+15 = 1695.00; SB-90 is 12 x 3.40 = 40.80, not 48.00.
    var t = M.parse(EXAMPLE), a = M.analyze(t, {});
    eq('rows', [t.rows.length, a.items], [11, 8]);
    eq('sum', a.sum, 1695);
    eq('leading zero kept', t.rows[1].c[0], '00457');
    eq('glued by math', t.rows[5].c.slice(2), ['10', '1.85', '18.50']);
    eq('glued decimals', t.rows[7].c.slice(3), ['0.60', '15.00']);
    eq('failed', a.checks.filter(function (x) { return !x.ok; }).map(function (x) { return [x.type, x.expected]; }),
      [['row', 40.8], ['subtotal', 1695], ['tax', 254.25], ['total', 1948.17]]);
    // 2. comma decimals: 120 x 8,50 = 1020; 15 x 22,40 = 336; total 1356
    var e = M.parse('Descripcion Cantidad Precio Importe\nCemento 120 8,50 1.020,00\nArena 15 22,40 336,00\nTotal 1.356,00'), ea = M.analyze(e, {});
    eq('comma', [e.fmt, ea.pass, ea.fail, ea.sum], ['comma', 3, 0, 1356]);
    // 3. one cell per line: 25 + 15 + 5.50 = 45.50
    var v = M.parse('Code\nDescription\nQty\nPrice\nTotal\n001\nPipe\n10\n2.50\n25.00\n002\nElbow\n20\n0.75\n15.00\n003\nTee\n5\n1.10\n5.50\nTotal\n45.50'), va = M.analyze(v, {});
    eq('one per line', [v.layout, v.header.length, va.pass, va.fail, v.rows[0].c[0]], ['vertical', 5, 4, 0, '001']);
    // 4. discount and shipping: 100 - 10 + 5 = 95
    var d = M.analyze(M.parse('Item Qty Price Amount\nBox 4 25.00 100.00\nDiscount -10.00\nShipping 5.00\nTotal 95.00'), {});
    eq('discount and shipping', [d.pass, d.fail], [2, 0]);
    // 4b. thousands written with a space must never pass
    var sp = M.analyze(M.parse('Code Description Qty Price Amount\nX1 Steel beam 2 1 250.00 2 500.00\nX2 Plate 4 100.00 400.00\nTotal 2 900.00'), {});
    eq('spaced thousands', [sp.spaced, sp.unknown], [true, 1]);
    // 5. the report keeps a code as text and uses a live formula
    var s = sheets(t, a, 0.01);
    eq('text code in xlsx', s[0].filas[2][0], '00457');
    eq('formula', s[1].filas[1][2].f, 'ROUND(Table!C2*Table!D2,2)');
    return { ok: !fails.length, detalle: fails.join(' | ') || '6 known cases pass' };
  };
})();
