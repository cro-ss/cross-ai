(function () {
  'use strict';
  var KEY = 'sow-generator-v1';
  var TRADES = window.TRADES;
  var OURS = ['Labor, tools and equipment for the Included work', 'Materials named in the Included work, unless listed as supplied by others', 'Daily cleanup of debris from our own work'];
  var CHANGE = 'Work not listed under Included work is not part of this price. Added work needs a written change order, agreed before it starts.';

  function $(id) { return document.getElementById(id); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function tradeById(id) { return TRADES.filter(function (t) { return t.id === id; })[0] || TRADES[0]; }
  function lines(s) { return String(s || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }

  function freshTrade(t) {
    return {
      tasks: t.tasks.map(function () { return { s: '', w: 'GC' }; }),
      faces: t.interfaces.map(function (f) { return { s: f[1], w: f[2] }; }),
      custom: [], items: [],
      assume: t.assume.join('\n'), ours: OURS.join('\n'), provide: t.provide.join('\n'),
      edited: null
    };
  }
  function freshState() { return { trade: 'hvac', project: {}, changes: true, sign: true, silent: true, by: {} }; }

  // Accepts only the shapes the page knows, so a damaged or foreign backup cannot break it.
  function clean(raw) {
    var st = freshState();
    if (!raw || typeof raw !== 'object') return st;
    var str = function (v) { return typeof v === 'string' ? v.slice(0, 20000) : ''; };
    var mark = function (v) { return v === 'i' || v === 'x' || v === 'o' ? v : ''; };
    st.trade = tradeById(raw.trade).id;
    st.changes = raw.changes !== false; st.sign = raw.sign !== false; st.silent = raw.silent !== false;
    ['company', 'client', 'project', 'address', 'date', 'by'].forEach(function (k) { st.project[k] = str(raw.project && raw.project[k]); });
    TRADES.forEach(function (t) {
      var r = raw.by && raw.by[t.id];
      if (!r) return;
      var d = freshTrade(t);
      ['tasks', 'faces'].forEach(function (k) {
        d[k].forEach(function (row, i) { var x = r[k] && r[k][i]; if (x) { row.s = mark(x.s); row.w = str(x.w); } });
      });
      d.custom = (Array.isArray(r.custom) ? r.custom : []).map(function (x) { return { text: str(x && x.text), s: mark(x && x.s), w: str(x && x.w) }; }).filter(function (x) { return x.text; });
      d.items = (Array.isArray(r.items) ? r.items : []).map(function (x) { return { d: str(x && x.d), q: str(x && x.q), u: str(x && x.u) }; }).filter(function (x) { return x.d; });
      ['assume', 'ours', 'provide'].forEach(function (k) { if (typeof r[k] === 'string') d[k] = str(r[k]); });
      if (typeof r.edited === 'string') d.edited = r.edited.slice(0, 200000);
      st.by[t.id] = d;
    });
    return st;
  }

  // ------------------------------------------------------------- pure logic
  function buildModel(st, t) {
    var d = st.by[t.id] || freshTrade(t), m = { included: [], excluded: [], others: [], notIncluded: [], items: d.items.slice() };
    function put(text, s, w) {
      if (s === 'i') m.included.push(text);
      else if (s === 'x') m.excluded.push(text);
      else if (s === 'o') m.others.push({ text: text, who: (w || '').trim() || 'Others' });
      else m.notIncluded.push(text);
    }
    t.tasks.forEach(function (x, i) { put(x, d.tasks[i].s, d.tasks[i].w); });
    d.custom.forEach(function (c) { put(c.text, c.s, c.w); });
    t.interfaces.forEach(function (f, i) { put(f[0], d.faces[i].s, d.faces[i].w); });
    m.assume = lines(d.assume); m.ours = lines(d.ours); m.provide = lines(d.provide);
    return m;
  }

  // Rows pasted from a spreadsheet -> line items. Quantities stay exactly as written; prices are never read.
  function parseRows(rows) {
    var head = rows[0].map(function (h) { return String(h); });
    var money = head.map(function (h) { return !/qty|quantity|count/i.test(h) && /price|cost|\brate\b|total|amount|markup|margin|\$/i.test(h); });
    var safe = head.map(function (h, i) { return money[i] ? '' : h; });
    var di = Tabla.columna(safe, ['description', 'task', 'scope', 'item', 'name', 'material']);
    var qi = Tabla.columna(safe, ['quantity', 'qty', 'count', 'takeoff']);
    var ui = Tabla.columna(safe, ['unit', 'uom', 'units']);
    // A first row that already carries a number is data, not a header ("Countertop cutouts | 2 | ea").
    var header = (di > -1 || qi > -1) && !rows[0].some(function (c) { return !isNaN(Tabla.numero(c)); });
    if (header && di < 0) return { items: [], notes: ['I could not find a Description column. Rename that header to "Description".'] };
    if (!header) { di = 0; qi = 1; ui = 2; }
    var ni = Tabla.columna(safe, ['note', 'notes', 'comment', 'comments', 'remarks']), aside = [];
    var out = [], notes = [], seen = {}, noQty = 0, odd = 0, dup = 0, totals = 0, blank = 0;
    (header ? rows.slice(1) : rows).forEach(function (r) {
      var cell = function (i) { var v = i > -1 && r[i] != null ? r[i] : ''; return String(typeof v === 'number' ? Tabla.redondear(v, 4) : v).trim(); };
      var desc = cell(di), q = cell(qi), u = cell(ui);
      if (!desc) { blank++; return; }
      if (/^(grand |sub)?[- ]?total\b/i.test(desc)) { totals++; return; }
      if (header && ni > -1 && /by others|by owner|\bnic\b|alternate|not in contract/i.test(cell(ni))) { aside.push(desc + ' (' + cell(ni) + ')'); return; }
      if (!q) noQty++;
      else if (!(Tabla.numero(q) > 0)) odd++;
      if (seen[desc.toLowerCase()]) dup++;
      seen[desc.toLowerCase()] = 1;
      out.push({ d: desc, q: q, u: u });
    });
    if (!header) notes.push('No header row recognized: column 1 was read as description, 2 as quantity, 3 as unit.');
    else notes.push('Read "' + head[di] + '" as description' + (qi > -1 ? ', "' + head[qi] + '" as quantity' : ', no quantity column') + (ui > -1 ? ', "' + head[ui] + '" as unit.' : ', no unit column.'));
    if (aside.length) notes.push('Left out because the note says they are not base scope: ' + aside.join('; ') + '. Add them with "Add your own line" and mark By others or Exclude.');
    var hidden = head.filter(function (h, i) { return money[i]; });
    if (hidden.length) notes.push('Ignored price columns: ' + hidden.join(', ') + '.');
    if (noQty) notes.push(noQty + ' line(s) have no quantity: check them.');
    if (odd) notes.push(odd + ' line(s) have a zero, negative or non-numeric quantity: check them.');
    if (dup) notes.push(dup + ' repeated description(s), kept separate: check for duplicates.');
    if (totals) notes.push(totals + ' total row(s) skipped.');
    if (blank) notes.push(blank + ' row(s) without description skipped.');
    return { items: out, notes: notes };
  }

  // ------------------------------------------------------------- document
  function renderDoc(box, st, t, m) {
    box.textContent = '';
    var p = st.project, n = 0;
    function add(tag, text) { var e = el(tag, text); box.appendChild(e); return e; }
    function list(arr) { var u = add('ul'); arr.forEach(function (x) { u.appendChild(el('li', x)); }); }
    function head(text) { add('h3', (++n) + '. ' + text); }
    add('h2', 'Scope of Work: ' + (p.project || t.name));
    [['Trade', t.name], ['Contractor', p.company], ['Client', p.client], ['Site', p.address], ['Date', p.date], ['Prepared by', p.by]].forEach(function (x) {
      if (x[1]) add('div', x[0] + ': ' + x[1]);
    });
    head('Included work');
    if (m.included.length) list(m.included);
    if (m.items.length) {
      var tb = add('table'), row = function (tag, v) { var tr = el('tr'); v.forEach(function (x) { tr.appendChild(el(tag, x)); }); tb.appendChild(tr); };
      row('th', ['Line item', 'Qty', 'Unit']);
      m.items.forEach(function (i) { row('td', [i.d, i.q || '[confirm]', i.u]); });
    }
    if (!m.included.length && !m.items.length) add('p', '[Nothing marked as included yet]');
    if (m.excluded.length) { head('Exclusions'); list(m.excluded); }
    if (m.others.length) { head('Work by others'); list(m.others.map(function (o) { return o.text + ' (by: ' + o.who + ')'; })); }
    if (st.silent && m.notIncluded.length) { head('Not included'); add('p', 'Not part of this price:'); list(m.notIncluded); }
    if (m.assume.length) { head('Assumptions'); list(m.assume); }
    if (m.ours.length || m.provide.length) {
      head('Responsibilities');
      if (m.ours.length) { add('p', 'We provide:'); list(m.ours); }
      if (m.provide.length) { add('p', 'Client or general contractor provides:'); list(m.provide); }
    }
    if (st.changes) { head('Changes'); add('p', CHANGE); }
    if (st.sign) { head('Acceptance'); add('p', 'Contractor: ______________________   Date: __________'); add('p', 'Client: __________________________   Date: __________'); }
  }

  function docText(node) {
    var out = [];
    (function walk(n) {
      Array.prototype.forEach.call(n.childNodes, function (c) {
        if (c.nodeType === 3) { if (c.textContent.trim()) out.push(c.textContent.trim()); return; }
        var tag = c.nodeName;
        if (tag === 'H2' || tag === 'H3') out.push('', c.textContent.toUpperCase());
        else if (tag === 'LI') out.push('- ' + c.textContent);
        else if (tag === 'TR') out.push(Array.prototype.map.call(c.children, function (x) { return x.textContent; }).join('\t'));
        else if (tag === 'DIV' || tag === 'P') { if (c.querySelector('ul,table,div,p,h2,h3')) walk(c); else out.push(c.textContent); }
        else if (tag === 'BR') out.push('');
        else walk(c);
      });
    })(node);
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  // Rebuilds saved edits keeping only plain document tags, without attributes.
  function safeHTML(htmlText, box) {
    var ok = /^(H2|H3|P|DIV|UL|OL|LI|TABLE|TBODY|TR|TH|TD|BR|B|STRONG|I|EM|U|SPAN)$/;
    var src = new DOMParser().parseFromString(htmlText, 'text/html').body;
    box.textContent = '';
    (function copy(from, to) {
      Array.prototype.forEach.call(from.childNodes, function (c) {
        if (c.nodeType === 3) to.appendChild(document.createTextNode(c.textContent));
        else if (c.nodeType === 1 && ok.test(c.nodeName)) { var e = document.createElement(c.nodeName); to.appendChild(e); copy(c, e); }
        else if (c.nodeType === 1 && !/^(SCRIPT|STYLE)$/.test(c.nodeName)) copy(c, to);
      });
    })(src, box);
  }

  // ------------------------------------------------------------- page
  var state;
  try { state = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { state = freshState(); }
  if (!state.project.date) state.project.date = today();
  var asked = /[?&]trade=(\w+)/.exec(location.search);
  if (asked) state.trade = tradeById(asked[1]).id;

  function trade() { return tradeById(state.trade); }
  function data() { var t = trade(); return state.by[t.id] || (state.by[t.id] = freshTrade(t)); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { $('msg').textContent = 'This browser is not saving your work. Use Save backup.'; } }

  function update() {
    var d = data();
    if (d.edited == null) renderDoc($('doc'), state, trade(), buildModel(state, trade()));
    else safeHTML(d.edited, $('doc'));
    $('editedNote').hidden = d.edited == null;
    save();
  }

  function itemRow(text, row) {
    var box = el('div', null, 'item'), seg = el('div', null, 'seg'), who = el('input');
    box.appendChild(el('p', text));
    seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', text);
    who.value = row.w; who.setAttribute('list', 'parties'); who.setAttribute('aria-label', 'Who does it: ' + text); who.placeholder = 'Who does it?';
    var buttons = [['i', 'Include'], ['x', 'Exclude'], ['o', 'By others']].map(function (o) {
      var b = el('button', o[1], o[0]); b.type = 'button';
      b.addEventListener('click', function () { row.s = row.s === o[0] ? '' : o[0]; paint(); update(); });
      seg.appendChild(b); return [o[0], b];
    });
    function paint() { buttons.forEach(function (x) { x[1].setAttribute('aria-pressed', String(row.s === x[0])); }); who.hidden = row.s !== 'o'; }
    who.addEventListener('input', function () { row.w = who.value; update(); });
    seg.appendChild(who); box.appendChild(seg); paint();
    return box;
  }

  function drawLists() {
    var t = trade(), d = data();
    $('tasks').textContent = ''; $('faces').textContent = '';
    t.tasks.forEach(function (x, i) { $('tasks').appendChild(itemRow(x, d.tasks[i])); });
    d.custom.forEach(function (c) { $('tasks').appendChild(itemRow(c.text, c)); });
    t.interfaces.forEach(function (f, i) { $('faces').appendChild(itemRow(f[0], d.faces[i])); });
    ['assume', 'ours', 'provide'].forEach(function (k) { $(k).value = d[k]; });
    $('importInfo').textContent = d.items.length ? d.items.length + ' imported line(s) in the document.' : '';
  }

  function draw() {
    $('trade').value = state.trade;
    Array.prototype.forEach.call(document.querySelectorAll('[data-p]'), function (i) { i.value = state.project[i.getAttribute('data-p')] || ''; });
    $('changes').checked = state.changes; $('sign').checked = state.sign; $('silent').checked = state.silent;
    drawLists(); update();
  }

  // A change in the checklist says so when hand edits are blocking it.
  function touched() { if (data().edited != null) $('msg').textContent = 'Your hand edits are kept. Use "Discard my edits and rebuild" to apply checklist changes.'; }

  var EXAMPLE_ROWS = 'Description\tQty\tUnit\n80,000 BTU gas furnace\t1\tea\n3 ton evaporator coil\t1\tea\n3 ton condensing unit\t1\tea\nRefrigerant line set, new\t35\tlf\nSupply and return transitions\t2\tea';

  function loadExample() {
    var t = tradeById('hvac'), d = freshTrade(t);
    [0, 1, 2, 3, 4, 6, 8, 9, 12, 13, 15].forEach(function (i) { d.tasks[i].s = 'i'; });
    d.tasks[7].s = 'x';
    d.items = parseRows(Tabla.leerTexto(EXAMPLE_ROWS)).items;
    state.trade = 'hvac'; state.by.hvac = d;
    state.project = { company: 'Sample Mechanical (example)', client: 'Sample homeowner (example)', project: 'Furnace and AC replacement', address: 'Sample address (example)', date: today(), by: '' };
    draw();
    $('msg').textContent = 'Example loaded with invented data. Change anything, or clear it and start yours.';
    $('output').scrollIntoView();
  }

  var parties = el('datalist'); parties.id = 'parties';
  ['GC', 'Owner', 'Electrician', 'Plumber', 'Roofer', 'Painter', 'Carpenter', 'Others'].forEach(function (x) { var o = el('option'); o.value = x; parties.appendChild(o); });
  document.body.appendChild(parties);
  TRADES.forEach(function (t) { var o = el('option', t.name); o.value = t.id; $('trade').appendChild(o); });

  $('trade').addEventListener('change', function () { state.trade = $('trade').value; $('msg').textContent = ''; drawLists(); update(); });
  $('example').addEventListener('click', function () {
    var used = state.by.hvac && (state.by.hvac.edited != null || state.by.hvac.tasks.some(function (r) { return r.s; }));
    if (used && !confirm('This replaces your current HVAC marks and job details with the example. Continue?')) return;
    loadExample();
  });
  $('reset').addEventListener('click', function () {
    if (!confirm('Clear all marks, lines and edits for this trade?')) return;
    delete state.by[state.trade]; $('msg').textContent = 'Cleared.'; drawLists(); update();
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-p]'), function (i) {
    i.addEventListener('input', function () { state.project[i.getAttribute('data-p')] = i.value; touched(); update(); });
  });
  ['assume', 'ours', 'provide'].forEach(function (k) { $(k).addEventListener('input', function () { data()[k] = $(k).value; touched(); update(); }); });
  ['changes', 'sign', 'silent'].forEach(function (k) { $(k).addEventListener('change', function () { state[k] = $(k).checked; touched(); update(); }); });
  ['tasks', 'faces'].forEach(function (k) { $(k).addEventListener('click', function (e) { if (e.target.tagName === 'BUTTON') touched(); }); });
  function addCustom() {
    var v = $('custom').value.trim();
    if (!v) { $('custom').focus(); return; }
    data().custom.push({ text: v, s: 'i', w: 'GC' }); $('custom').value = ''; drawLists(); touched(); update();
  }
  $('add').addEventListener('click', addCustom);
  $('custom').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } });

  Tabla.entrada($('import'), {
    ejemplo: EXAMPLE_ROWS, boton: 'Add as included lines', alto: 6,
    alCargar: function (rows) {
      var r = parseRows(rows);
      if (r.items.length) { data().items = r.items; touched(); update(); }
      $('importInfo').textContent = (r.items.length ? r.items.length + ' line(s) added. ' : '') + r.notes.join(' ');
    }
  });
  $('clearItems').addEventListener('click', function () { data().items = []; $('importInfo').textContent = 'Imported lines removed.'; touched(); update(); });

  $('doc').addEventListener('input', function () { data().edited = $('doc').innerHTML; $('editedNote').hidden = false; save(); });
  $('rebuild').addEventListener('click', function () { data().edited = null; $('msg').textContent = ''; update(); });

  function copied(ok) { var b = $('copy'); b.textContent = ok ? 'Copied' : 'Select the text and press Ctrl+C'; setTimeout(function () { b.textContent = 'Copy'; }, 2500); }
  function oldCopy() {
    var r = document.createRange(), s = getSelection(); r.selectNodeContents($('doc')); s.removeAllRanges(); s.addRange(r);
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) s.removeAllRanges();
    copied(ok);
  }
  $('copy').addEventListener('click', function () {
    if (navigator.clipboard && window.ClipboardItem) {
      var item = new ClipboardItem({
        'text/plain': new Blob([docText($('doc'))], { type: 'text/plain' }),
        'text/html': new Blob([$('doc').innerHTML], { type: 'text/html' })
      });
      navigator.clipboard.write([item]).then(function () { copied(true); }, oldCopy);
    } else oldCopy();
  });
  $('print').addEventListener('click', function () { window.print(); });
  $('txt').addEventListener('click', function () { Tabla.descargar('scope-of-work-' + state.trade + '.txt', docText($('doc'))); });
  $('backup').addEventListener('click', function () { Tabla.descargar('scope-of-work-backup.json', JSON.stringify(state), 'application/json'); });
  $('restore').addEventListener('change', function () {
    var f = $('restore').files[0]; $('restore').value = '';
    if (!f) return;
    f.text().then(function (s) {
      var raw = JSON.parse(s);
      if (!raw || !raw.by || !raw.trade) throw new Error('not a backup');
      state = clean(raw); draw(); $('msg').textContent = 'Backup restored.'; $('msg').scrollIntoView({ block: 'center' });
    }).catch(function () { $('msg').textContent = 'That file is not a backup from this page.'; $('msg').scrollIntoView({ block: 'center' }); });
  });

  // The floating shortcut hides once the document is on screen.
  if (window.IntersectionObserver) new IntersectionObserver(function (es) { $('view').hidden = es[0].isIntersecting; }).observe($('output'));

  draw();

  window.__autoprueba = function () {
    var fail = [], t = tradeById('hvac'), st = freshState(), d = freshTrade(t);
    d.tasks[0].s = 'i'; d.tasks[1].s = 'i'; d.tasks[2].s = 'x'; d.tasks[3].s = 'o'; d.tasks[3].w = 'Owner';
    st.by.hvac = d;
    var m = buildModel(st, t);
    // 16 tasks, 2 included, 1 excluded, 1 by others -> 12 not included; 10 preset gray areas: 4 by others, 6 excluded.
    if (m.included.length !== 2 || m.excluded.length !== 7 || m.others.length !== 5 || m.notIncluded.length !== 12) fail.push('three states');
    if (m.others[0].who !== 'Owner') fail.push('party');
    var r = parseRows(Tabla.leerTexto('Description\tQty\tUnit Price\tUnit\nDuct\t1,250\t9.50\tlf\nGrille\t\t20\tea\nTotal\t9\t\t'));
    if (r.items.length !== 2 || r.items[0].q !== '1,250' || r.items[0].u !== 'lf' || r.items[1].q !== '') fail.push('paste');
    if (JSON.stringify(r.items).indexOf('9.50') > -1) fail.push('price leaked');
    var n = parseRows(Tabla.leerTexto('Description\tQty\tUnit\tNote\nDisconnect\t1\tea\tby others\nThermostat\t1\tea\t'));
    if (n.items.length !== 1 || n.items[0].d !== 'Thermostat') fail.push('note column');
    var q = parseRows(Tabla.leerTexto('Description\tTotal Qty\tUnit\nDuct\t12\tlf'));
    if (q.items[0].q !== '12') fail.push('total qty column');
    var h = parseRows(Tabla.leerTexto('Countertop cutouts\t2\tea\nSink\t1\tea'));
    if (h.items.length !== 2 || h.items[0].q !== '2') fail.push('no header');
    var box = document.createElement('div');
    d.items = r.items; renderDoc(box, st, t, buildModel(st, t));
    var txt = docText(box);
    if (txt.indexOf('Duct\t1,250\tlf') < 0 || txt.indexOf('(by: Owner)') < 0 || txt.indexOf('NOT INCLUDED') < 0) fail.push('document');
    safeHTML('<p onclick="x()">a<img src=x onerror=y()><script>z()<\/script></p>', box);
    if (box.innerHTML !== '<p>a</p>') fail.push('sanitize');
    return { ok: !fail.length, detalle: fail.join(', ') || '8 cases passed' };
  };
})();
