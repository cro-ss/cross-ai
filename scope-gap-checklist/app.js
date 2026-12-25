/* Scope gap checklist. Pure functions first, then the page. */
(function () {
  'use strict';
  var S = window.SCOPE, KEY = 'scopegap067';
  var LABEL = { I: 'Included', E: 'Excluded', A: 'Assumed', Q: 'Ask', N: 'N/A' };
  var TNAME = {};
  S.trades.forEach(function (t) { TNAME[t[0]] = t[1]; });

  function allOn() { var o = {}; S.trades.forEach(function (t) { o[t[0]] = true; }); return o; }
  function fresh() { return { project: 'N', name: '', trades: allOn(), marks: {}, custom: [], opts: { open: true, change: true, incl: false } }; }

  // ---------- pure logic
  function visible(st) {
    var out = [];
    S.trades.forEach(function (t) {
      if (!st.trades[t[0]]) return;
      var std = S.items.filter(function (it) { return it.t === t[0] && it.p.indexOf(st.project) > -1; });
      var own = st.custom.filter(function (it) { return it.t === t[0]; });
      out = out.concat(std, own);
    });
    return out;
  }
  function withNote(text, note, mode) {
    if (!note) return text;
    return mode === 'a' ? text + ' Note: ' + note : text + ' (' + note + ')';
  }
  function compose(st) {
    var list = visible(st), by = { I: [], E: [], A: [], Q: [] }, unmarked = 0, na = 0;
    list.forEach(function (it) {
      var m = st.marks[it.id] || {};
      if (!m.s) unmarked++;
      else if (m.s === 'N') na++;
      else by[m.s].push({ it: it, note: (m.n || '').trim() });
    });
    var name = st.name.trim() || 'this project';
    var questions = '', last = '', n = 0;
    if (by.Q.length) {
      questions = 'Before I price ' + name + ', I need your answers to these:\n';
      by.Q.forEach(function (x) {
        if (x.it.t !== last) { last = x.it.t; questions += '\n' + TNAME[last] + '\n'; }
        questions += ++n + '. ' + withNote(x.it.q, x.note) + '\n';
      });
    } else questions = 'No open questions: nothing is marked "Ask".\n';

    function block(head, rows, f) {
      return rows.length ? '\n' + head + '\n' + rows.map(function (x, i) { return (i + 1) + '. ' + f(x); }).join('\n') + '\n' : '';
    }
    var clauses = 'SCOPE CLARIFICATIONS: ' + name + '\nThese notes are part of our quote.\n';
    clauses += block('EXCLUSIONS (not included in this price)', by.E, function (x) { return withNote(x.it.i, x.note); });
    clauses += block('ASSUMPTIONS (this price is based on these)', by.A, function (x) { return withNote(x.it.a, x.note, 'a'); });
    if (st.opts.open) clauses += block('OPEN ITEMS (not included until confirmed in writing)', by.Q, function (x) { return withNote(x.it.i, x.note); });
    if (st.opts.incl) clauses += block('INCLUDED', by.I, function (x) { return withNote(x.it.i, x.note); });
    if (st.opts.change) clauses += '\nWork not described in this quote is not included. Changes are priced and approved in writing before the work starts.\n';
    return { total: list.length, unmarked: unmarked, ready: list.length > 0 && unmarked === 0, na: na, by: by, questions: questions, clauses: clauses, list: list };
  }

  window.__autoprueba = function () {
    var fails = [];
    function eq(a, b, msg) { if (a !== b) fails.push(msg + ': ' + a + ' != ' + b); }
    var st = fresh();
    eq(S.items.length, 130, 'total items');
    st.trades = { RF: true };
    eq(visible(st).length, 4, 'roofing items on a new house (tear-off does not apply)');
    st.project = 'A';
    eq(visible(st).length, 5, 'roofing items on an addition');
    st.project = 'K';
    eq(visible(st).length, 0, 'roofing items on a kitchen remodel');
    st.project = 'N';
    var r = compose(st);
    eq(r.unmarked, 4, 'unmarked');
    eq(r.ready, false, 'not ready while unmarked');
    st.marks = { RF01: { s: 'A', n: 'metal roof' }, RF02: { s: 'E' }, RF03: { s: 'Q' }, RF05: { s: 'N' } };
    r = compose(st);
    eq(r.ready, true, 'ready');
    eq(r.by.E.length + ',' + r.by.A.length + ',' + r.by.Q.length + ',' + r.na, '1,1,1,1', 'counts');
    eq(r.clauses.indexOf('with standard underlayment. Note: metal roof') > -1, true, 'note added to assumption');
    eq(r.clauses.indexOf('1. Flashing, drip edge') > -1, true, 'exclusion listed');
    eq(r.questions.indexOf('1. Is attic ventilation specified') > -1, true, 'question listed');
    st.custom = [{ id: 'X1', t: 'RF', i: 'Snow guards', a: 'We have assumed: Snow guards.', q: 'Should our price include this: Snow guards?' }];
    eq(compose(st).unmarked, 1, 'own row also blocks export');
    return { ok: !fails.length, detalle: fails.join('; ') || '13 checks passed' };
  };

  // ---------- page
  var $ = function (id) { return document.getElementById(id); };
  var state = load(), undo = null, open = {};

  function normalise(o) {
    var f = fresh();
    if (!o || typeof o !== 'object') return f;
    if (S.projects.some(function (p) { return p[0] === o.project; })) f.project = o.project;
    f.name = String(o.name || '').slice(0, 80);
    if (o.trades) S.trades.forEach(function (t) { f.trades[t[0]] = !!o.trades[t[0]]; });
    Object.keys(o.marks || {}).forEach(function (k) {
      var m = o.marks[k] || {};
      f.marks[k] = { s: LABEL[m.s] ? m.s : '', n: String(m.n || '').slice(0, 200) };
    });
    (Array.isArray(o.custom) ? o.custom : []).forEach(function (c) {
      if (c && TNAME[c.t] && /^X[a-z0-9]+$/i.test(c.id) && c.i) f.custom.push(own(c.id, c.t, String(c.i).slice(0, 160)));
    });
    if (o.opts) f.opts = { open: !!o.opts.open, change: !!o.opts.change, incl: !!o.opts.incl };
    return f;
  }
  function own(id, t, text) {
    var dot = /[.?!]$/.test(text) ? '' : '.';
    return { id: id, t: t, i: text, a: 'We have assumed the following: ' + text + dot, q: 'Should our price include this: ' + text.replace(/[.?!]+$/, '') + '?', own: true };
  }
  function load() { try { return normalise(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return fresh(); } }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { $('guardado').textContent = 'This browser is not saving your marks. Use "Save a backup file" before you close the page.'; }
  }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }

  function renderSetup() {
    $('tipos').textContent = '';
    S.projects.forEach(function (p) {
      var l = el('label'), r = el('input', { type: 'radio', name: 'tipo', value: p[0] });
      r.checked = state.project === p[0];
      r.addEventListener('change', function () { state.project = p[0]; refresh(); });
      l.appendChild(r); l.appendChild(document.createTextNode(p[1])); $('tipos').appendChild(l);
    });
    $('nombre').value = state.name;
    $('opAbiertos').checked = state.opts.open; $('opCambios').checked = state.opts.change; $('opIncluido').checked = state.opts.incl;
  }
  function renderTrades() {
    $('oficios').textContent = '';
    S.trades.forEach(function (t) {
      var applies = S.items.some(function (i) { return i.t === t[0] && i.p.indexOf(state.project) > -1; });
      if (!applies && !state.custom.some(function (c) { return c.t === t[0]; })) return;
      var l = el('label'), c = el('input', { type: 'checkbox' });
      c.checked = !!state.trades[t[0]];
      c.addEventListener('change', function () { state.trades[t[0]] = c.checked; save(); renderList(); update(); });
      l.appendChild(c); l.appendChild(document.createTextNode(t[1])); $('oficios').appendChild(l);
    });
  }

  function card(it) {
    var m = state.marks[it.id] || {};
    var d = el('div', { 'class': 'item' + (m.s ? '' : ' sin'), id: 'it-' + it.id });
    d.appendChild(el('strong', {}, it.i));
    d.appendChild(el('small', {}, it.own ? 'Your own row' : it.q));
    var g = el('div', { 'class': 'estados', role: 'group', 'aria-label': it.i });
    var note = el('input', { type: 'text', 'class': 'nota-item', maxlength: '200', placeholder: 'Note added to your text (amount, product, sheet)', 'aria-label': 'Note for ' + it.i });
    note.value = m.n || '';
    function paint() {
      var s = (state.marks[it.id] || {}).s;
      Array.prototype.forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.s === s)); });
      d.classList.toggle('sin', !s);
      note.hidden = !(s && s !== 'N') && !note.value;
    }
    Object.keys(LABEL).forEach(function (k) {
      var b = el('button', { type: 'button', 'data-s': k }, LABEL[k]);
      b.addEventListener('click', function () {
        var cur = state.marks[it.id] || { n: '' };
        state.marks[it.id] = { s: cur.s === k ? '' : k, n: cur.n };
        paint(); save(); update();
      });
      g.appendChild(b);
    });
    note.addEventListener('input', function () {
      var cur = state.marks[it.id] || { s: '' };
      state.marks[it.id] = { s: cur.s, n: note.value };
      save(); update();
    });
    d.appendChild(g); d.appendChild(note);
    if (it.own) {
      var del = el('button', { type: 'button', 'class': 'enlace' }, 'Delete this row');
      del.addEventListener('click', function () {
        state.custom = state.custom.filter(function (c) { return c.id !== it.id; });
        delete state.marks[it.id]; refresh();
      });
      d.appendChild(del);
    }
    paint();
    return d;
  }

  function renderList() {
    var box = $('grupos'); box.textContent = '';
    var list = visible(state);
    var shown = S.trades.filter(function (t) { return state.trades[t[0]] && list.some(function (i) { return i.t === t[0]; }); });
    if (!shown.length) box.appendChild(el('p', { 'class': 'nota' }, 'No trades selected. Pick at least one above.'));
    if (!shown.some(function (t) { return open[t[0]]; }) && shown[0]) open[shown[0][0]] = true;
    shown.forEach(function (t) {
      var d = el('details', { 'class': 'oficio', 'data-t': t[0] });
      d.open = !!open[t[0]];
      d.addEventListener('toggle', function () { open[t[0]] = d.open; });
      var s = el('summary'); s.appendChild(el('span', {}, t[1])); s.appendChild(el('span', { 'class': 'tenue pequeno', 'data-cuenta': t[0] }));
      d.appendChild(s);
      var bulk = el('p', { 'class': 'herr' }); bulk.appendChild(el('span', { 'class': 'tenue' }, 'Mark the unmarked ones here:'));
      ['I', 'E', 'Q', 'N'].forEach(function (k) {
        var b = el('button', { type: 'button', 'class': 'enlace' }, LABEL[k]);
        b.addEventListener('click', function () {
          var done = [];
          visible(state).forEach(function (it) {
            var cur = state.marks[it.id] || { n: '' };
            if (it.t === t[0] && !cur.s) { state.marks[it.id] = { s: k, n: cur.n }; done.push(it.id); }
          });
          if (done.length) { undo = done; $('deshacer').hidden = false; save(); renderList(); update(); }
        });
        bulk.appendChild(b);
      });
      d.appendChild(bulk);
      list.filter(function (i) { return i.t === t[0]; }).forEach(function (it) { d.appendChild(card(it)); });
      var add = el('div', { 'class': 'propia' });
      var inp = el('input', { type: 'text', maxlength: '160', placeholder: 'Add your own item to this trade', 'aria-label': 'Add your own item to ' + t[1] });
      var btn = el('button', { type: 'button', 'class': 'btn btn-secundario mini' }, 'Add');
      function addRow() {
        var v = inp.value.trim(); if (!v) return;
        state.custom.push(own('X' + Date.now().toString(36) + state.custom.length, t[0], v));
        refresh();
      }
      btn.addEventListener('click', addRow);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') addRow(); });
      add.appendChild(inp); add.appendChild(btn); d.appendChild(add);
      box.appendChild(d);
    });
  }

  function update() {
    var r = compose(state);
    $('avance').innerHTML = '';
    $('avance').appendChild(el('b', {}, (r.total - r.unmarked) + ' of ' + r.total + ' marked'));
    $('siguiente').disabled = !r.unmarked;
    S.trades.forEach(function (t) {
      var c = document.querySelector('[data-cuenta="' + t[0] + '"]'); if (!c) return;
      var mine = r.list.filter(function (i) { return i.t === t[0]; });
      var done = mine.filter(function (i) { return (state.marks[i.id] || {}).s; }).length;
      c.textContent = done + '/' + mine.length + (done === mine.length ? ' ✓' : '');
    });
    $('salidas').hidden = !r.ready;
    $('bloqueo').hidden = r.ready;
    $('bloqueo').textContent = !r.total ? 'Pick at least one trade to build your texts.' :
      r.unmarked + (r.unmarked === 1 ? ' item is' : ' items are') + ' still unmarked. Mark every item to unlock copy, print and download. "Next unmarked" takes you there.';
    $('txtPreguntas').value = r.ready ? r.questions : '';
    $('txtClausulas').value = r.ready ? r.clauses : '';
    $('resumen').textContent = r.by.E.length + ' excluded · ' + r.by.A.length + ' assumed · ' + r.by.Q.length + ' to ask';
  }
  function refresh() { save(); renderTrades(); renderList(); update(); }

  function report() {
    var box = $('report'); box.textContent = '';
    if (!compose(state).ready) { box.appendChild(el('p', {}, 'Checklist not complete: mark every item before printing.')); return; }
    [['Scope clarifications', $('txtClausulas').value], ['Questions for the client', $('txtPreguntas').value]].forEach(function (p) {
      box.appendChild(el('h2', {}, p[0]));
      var pre = el('div', { style: 'white-space:pre-wrap' }, p[1]);
      box.appendChild(pre);
    });
  }

  function download(name, text, type) {
    var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: type })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  $('nombre').addEventListener('input', function () { state.name = this.value; save(); update(); });
  [['opAbiertos', 'open'], ['opCambios', 'change'], ['opIncluido', 'incl']].forEach(function (p) {
    $(p[0]).addEventListener('change', function () { state.opts[p[1]] = this.checked; save(); update(); });
  });
  $('todos').addEventListener('click', function () { state.trades = allOn(); refresh(); });
  $('ninguno').addEventListener('click', function () { state.trades = {}; refresh(); });
  $('siguiente').addEventListener('click', function () {
    var first = compose(state).list.filter(function (i) { return !(state.marks[i.id] || {}).s; })[0];
    if (!first) return;
    var d = document.querySelector('details[data-t="' + first.t + '"]');
    d.open = true; open[first.t] = true;
    $('it-' + first.id).scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  $('deshacer').addEventListener('click', function () {
    (undo || []).forEach(function (id) { if (state.marks[id]) state.marks[id].s = ''; });
    undo = null; this.hidden = true; save(); renderList(); update();
  });
  function hasWork() { return Object.keys(state.marks).some(function (k) { return state.marks[k].s || state.marks[k].n; }); }
  $('limpiar').addEventListener('click', function () {
    if (hasWork() && !window.confirm('Clear all marks and notes for this job?')) return;
    var c = state.custom; state = fresh(); state.custom = c; open = {}; undo = null; $('deshacer').hidden = true; renderSetup(); refresh();
  });
  $('respaldo').addEventListener('click', function () { download('scope-gap-backup.json', JSON.stringify(state, null, 1), 'application/json'); });
  $('restaurar').addEventListener('change', function () {
    var f = this.files[0], input = this; if (!f) return;
    f.text().then(function (t) {
      var o = JSON.parse(t);
      if (!o || !o.marks || !o.trades) throw new Error('not a backup');
      state = normalise(o); open = {}; renderSetup(); refresh();
    }).catch(function () { window.alert('That file is not a backup made by this page.'); }).then(function () { input.value = ''; });
  });
  $('ejemplo').addEventListener('click', function () {
    if (hasWork() && !window.confirm('Replace your current marks with the example? Save a backup first if you need them.')) return;
    var c = state.custom; state = fresh(); state.custom = c;
    state.name = 'Example: two-storey house (invented)';
    state.trades = { GC: true, PF: true, PL: true };
    var marks = {
      GC01: 'I', GC02: 'I', GC03: 'A:two 20-yard dumpster loads', GC06: 'Q', GC07: 'E', GC08: 'A', GC09: 'E', GC10: 'Q', GC11: 'I', GC12: 'E',
      PF01: 'E', PF02: 'I', PF03: 'E', PF04: 'A:permit set dated 2026-11-30', PF05: 'A', PF06: 'Q', PF07: 'Q', PF08: 'Q', PF09: 'E',
      PL01: 'A:fixture allowance of $3,500', PL02: 'I', PL03: 'Q', PL04: 'A:range and water heater only', PL07: 'I', PL08: 'E'
    };
    Object.keys(marks).forEach(function (k) { var p = marks[k].split(':'); state.marks[k] = { s: p[0], n: p.slice(1).join(':') }; });
    c.forEach(function (x) { state.marks[x.id] = { s: 'N', n: '' }; });
    open = {}; renderSetup(); refresh();
    $('resultado').scrollIntoView({ behavior: 'smooth' });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-copiar]'), function (b) {
    var label = b.textContent;
    b.addEventListener('click', function () {
      var t = $(b.getAttribute('data-copiar'));
      function done() { b.textContent = 'Copied'; setTimeout(function () { b.textContent = label; }, 1500); }
      function old() { t.focus(); t.select(); if (document.execCommand('copy')) done(); else b.textContent = 'Selected: press Ctrl+C'; }
      if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(done, old); else old();
    });
  });
  $('imprimir').addEventListener('click', function () { report(); window.print(); });
  window.addEventListener('beforeprint', report);
  $('bajarTxt').addEventListener('click', function () { download('scope-clarifications.txt', $('txtClausulas').value + '\n\n' + $('txtPreguntas').value, 'text/plain;charset=utf-8'); });
  $('bajarCsv').addEventListener('click', function () {
    var rows = [['ID', 'Trade', 'Item', 'Status', 'Note']];
    compose(state).list.forEach(function (it) {
      var m = state.marks[it.id];
      rows.push([it.id, TNAME[it.t], it.i, LABEL[m.s], m.n || '']);
    });
    window.Tabla.descargarCSV('scope-gap-marks.csv', rows);
  });

  renderSetup(); renderTrades(); renderList(); update();
})();
