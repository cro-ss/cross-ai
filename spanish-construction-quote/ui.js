(function () {
  'use strict';
  var Q = window.Quote, last = null;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) p.appendChild(arguments[i]); return p; }

  function card(big, label, cls) { return add(el('div', 'tarjeta'), el('div', 'resultado ' + (cls || ''), big), el('div', 'tenue', label)); }

  function render(scroll) {
    var text = $('quote').value;
    if (!text.trim()) { $('results').hidden = true; $('quote').focus(); return; }
    var r = last = Q.analyze(text, { country: $('country').value, format: $('format').value, rate: $('rate').value.replace(',', '.').replace(/[^\d.]/g, '') });
    $('results').hidden = false;
    var bad = r.math.length + r.items.filter(function (l) { return l.flags.some(function (f) { return f.kind === 'math'; }); }).length;
    var missing = r.checks.filter(function (c) { return c.state !== 'present'; }).length;
    var s = $('summary'); s.textContent = '';
    add(s, card(String(r.items.length), 'priced or numbered lines read'),
      card(Q.money(r.sum), 'sum of the line totals'),
      card(String(bad), 'arithmetic problems', bad ? 'mal' : 'ok'),
      card(String(missing), 'topics missing or excluded', missing ? 'mal' : 'ok'));
    var mb = $('mathbox'); mb.textContent = '';
    r.math.forEach(function (m) { mb.appendChild(el('p', 'flag bad', m)); });
    if (r.extraTax) mb.appendChild(el('p', 'flag', (r.extraTax.sure ? 'Tax is added on top: at ' : 'Tax is not mentioned. If it is added on top, at ') + r.extraTax.rate + '% it would add ' + Q.money(r.extraTax.amount) + ', for ' + Q.money(r.extraTax.base + r.extraTax.amount) + ' in total.'));
    if (r.deposit !== null) mb.appendChild(el('p', 'flag', 'Deposit requested: ' + r.deposit + '%' + (r.sum ? ' (about ' + Q.money(r.sum * r.deposit / 100) + ' of the line totals)' : '') + '.'));
    mb.appendChild(el('p', 'pequeno tenue', 'Numbers were read as ' + (/comma/.test(r.fmt) ? '1.234,50 (comma = decimals)' : '1,234.50 (dot = decimals)') + '. Amounts below are shown as 1,234.50. If they look wrong, change "Numbers are written".'));
    if (!r.items.length) mb.appendChild(el('p', 'flag bad', 'No priced lines found. Put each item and its numbers on one line.'));

    var box = $('lines'); box.textContent = '';
    r.items.forEach(function (l) {
      var c = el('article', 'tarjeta line');
      add(c, el('div', 'es', l.n + '. ' + l.desc), el('div', 'read', l.reading));
      var nums = el('div', 'nums');
      nums.appendChild(el('span', '', 'Unit: ' + (l.unit ? l.unit + ' = ' + Q.units[l.unit].en : 'not stated')));
      nums.appendChild(el('span', '', 'Qty: ' + (l.qty === null ? '—' : Q.qtyText(l.qty))));
      nums.appendChild(el('span', '', 'Unit price: ' + (l.pu === null ? '—' : Q.money(l.pu))));
      nums.appendChild(el('span', '', 'Line total: ' + (l.total === null ? '—' : Q.money(l.total) + (l.computed ? ' (calculated)' : ''))));
      c.appendChild(nums);
      l.flags.forEach(function (f) { c.appendChild(el('div', 'flag ' + (f.t === 'bad' ? 'bad' : ''), f.m)); });
      var tip = Q.tips[l.cat];
      if (tip && tip[0]) c.appendChild(add(el('p', 'pequeno'), el('b', '', 'What to check: '), document.createTextNode(tip[0])));
      var d = el('details');
      d.appendChild(el('summary', 'pequeno', 'Terms in this line' + (tip && tip[1] ? ' and a question to ask' : '')));
      var seen = {};
      l.matches.forEach(function (t) { if (seen[t.es]) return; seen[t.es] = 1; d.appendChild(add(el('p', 'pequeno'), el('b', '', t.es + ': '), document.createTextNode(t.en + (t.note ? '. ' + t.note : '')))); });
      if (l.unit && Q.units[l.unit].note) d.appendChild(add(el('p', 'pequeno'), el('b', '', l.unit + ': '), document.createTextNode(Q.units[l.unit].note)));
      if (tip && tip[1]) d.appendChild(el('p', 'pequeno', '“' + tip[1] + '” (' + tip[2] + ')'));
      c.appendChild(d);
      box.appendChild(c);
    });

    var ob = $('otherlines'); ob.textContent = '';
    var others = r.lines.filter(function (l) { return l.kind !== 'item' && l.kind !== 'header'; });
    if (others.length) {
      ob.appendChild(el('h3', '', 'Totals, conditions and notes'));
      others.forEach(function (l) { var c = el('div', 'tarjeta line'); add(c, el('div', 'es', l.raw), el('div', 'read', Q.gloss(l.raw))); ob.appendChild(c); });
    }

    var ck = $('checks'); ck.textContent = '';
    var label = { missing: ['Not found', 'mal'], excluded: ['Not included', 'mal'], present: ['Mentioned', 'ok'] };
    var order = { excluded: 0, missing: 1, present: 2 };
    r.checks.slice().sort(function (a, b) { return order[a.state] - order[b.state]; }).forEach(function (c) {
      var body = el('div'); body.appendChild(el('div', '', c.label));
      if (c.evidence) body.appendChild(el('div', 'pequeno tenue', '“' + c.evidence + '”'));
      ck.appendChild(add(el('div', 'chk'), el('b', 's ' + label[c.state][1], label[c.state][0]), body));
    });

    var qb = $('questions'); qb.textContent = '';
    r.questions.forEach(function (q, i) {
      var lab = el('label', 'q'), box2 = el('input'); box2.type = 'checkbox'; box2.checked = true; box2.value = i;
      var t = el('span'); add(t, el('span', '', q.es), el('br'), el('span', 'pequeno tenue', q.en + '  [' + q.why + ']'));
      add(lab, box2, t); qb.appendChild(lab);
    });
    if (!r.questions.length) qb.appendChild(el('p', '', 'No questions generated.'));
    $('copied').textContent = ''; $('copybox').hidden = true;
    if (scroll) $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function message(both) {
    var picked = Array.prototype.slice.call(document.querySelectorAll('#questions input:checked')).map(function (b) { return last.questions[+b.value]; });
    if (!picked.length) return '';
    var es = 'Buenos días. Gracias por la cotización. Antes de decidir, me ayudaría con estas preguntas:\n\n' + picked.map(function (q, i) { return (i + 1) + '. ' + q.es; }).join('\n') + '\n\nMuchas gracias.';
    if (!both) return es;
    return es + '\n\n--- English ---\n' + picked.map(function (q, i) { return (i + 1) + '. ' + q.en; }).join('\n');
  }
  function copy(both) {
    var m = message(both), ok = $('copied'), ta = $('copybox');
    if (!m) { ok.textContent = 'Tick at least one question.'; return; }
    ta.value = m; ta.hidden = false;
    function manual() { ta.focus(); ta.select(); ok.textContent = 'Select the text below and copy it.'; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(m).then(function () { ok.textContent = 'Copied. Paste it into WhatsApp or email.'; }, manual); else manual();
  }

  function glossary() {
    var k = Q.norm($('search').value.trim());
    var units = Object.keys(Q.units).map(function (u) { var x = Q.units[u]; return { es: x.es, en: x.en, note: x.note }; });
    var all = units.concat(Q.terms);
    var hit = all.filter(function (t) { return !k || Q.norm(t.es + ' ' + t.en).indexOf(k) > -1; });
    if (k) hit.sort(function (a, b) { return (Q.norm(b.es) === k) - (Q.norm(a.es) === k); });
    else hit = Q.terms;
    var max = k ? 60 : 12, tb = $('gloss'); tb.textContent = '';
    hit.slice(0, max).forEach(function (t) { tb.appendChild(add(el('tr'), el('td', '', t.es), el('td', '', t.en), el('td', 'pequeno tenue', t.note))); });
    $('more').textContent = hit.length > max ? 'Showing ' + max + ' of ' + hit.length + '. Type to narrow the list.' : (hit.length ? '' : 'Not in the glossary.');
    $('count').textContent = all.length;
  }

  $('go').addEventListener('click', function () { render(true); });
  $('example').addEventListener('click', function () { $('quote').value = window.EJEMPLO; $('country').value = 'ec'; $('format').value = 'auto'; $('rate').value = '15'; render(true); });
  $('clear').addEventListener('click', function () { $('quote').value = ''; $('results').hidden = true; });
  $('country').addEventListener('change', function () { $('rate').value = this.value === 'ec' ? '15' : ''; if (!$('results').hidden) render(); });
  $('format').addEventListener('change', function () { if (!$('results').hidden) render(); });
  $('rate').addEventListener('change', function () { if (!$('results').hidden) render(); });
  $('copyEs').addEventListener('click', function () { copy(false); });
  $('copyBoth').addEventListener('click', function () { copy(true); });
  $('print').addEventListener('click', function () { window.print(); });
  $('csv').addEventListener('click', function () {
    if (!last) return;
    var rows = [['Item', 'Spanish', 'English reading', 'Unit', 'Qty', 'Unit price', 'Line total', 'Notes']];
    last.items.forEach(function (l) { rows.push([l.n, l.desc, l.reading, l.unit || '', l.qty === null ? '' : l.qty, l.pu === null ? '' : l.pu, l.total === null ? '' : l.total, l.flags.map(function (f) { return f.m; }).join(' ')]); });
    window.Tabla.descargarCSV('quote-explained.csv', rows);
  });
  $('search').addEventListener('input', glossary);
  glossary();

  window.__autoprueba = function () {
    var fails = [];
    function eq(name, got, want) { if (got !== want) fails.push(name + ': ' + got + ' != ' + want); }
    var r = Q.analyze(window.EJEMPLO, { country: 'ec' });
    eq('format', r.fmt, 'auto-comma');
    eq('items', r.items.length, 10);
    eq('sum', r.sum, 2480);
    var l7 = r.items[6];
    eq('line7 calc', l7.calc, 945); eq('line7 total', l7.total, 954);
    eq('line9 qty', r.items[8].qty, 3.2);
    eq('debris', r.checks[0].state, 'missing');
    eq('tax', r.checks.filter(function (c) { return c.id === 'tax'; })[0].state, 'excluded');
    eq('tax amount', r.extraTax.amount, 372);
    eq('deposit', r.deposit, 70);
    var d = Q.analyze('Pintura interior 2 manos 85 m2 x 4.50 = 382.50\nAdecuación de cocina $1,200', { country: 'mx' });
    eq('x qty', d.items[0].qty, 85); eq('x total', d.items[0].total, 382.5); eq('thousands', d.items[1].total, 1200);
    eq('phrase', Q.gloss('cerámica de piso'), 'floor tile');
    eq('plural', Q.findTerms('paredes')[0].term.en, 'wall');
    var e = Q.analyze('Punto de desagüe PVC 50 mm pto 3 30,00 90,00', {});
    eq('size kept', e.items[0].desc, 'Punto de desagüe PVC 50 mm'); eq('pto qty', e.items[0].qty, 3);
    eq('auto thousands', Q.analyze('Pintura 10 m2 3.50 35.00\nMano de obra $1.500', {}).items[1].total, 1500);
    var w = Q.analyze('Arreglar fuga en la cocina 60 dólares\nColocación de 20 m2 de porcelanato a 18 dólares el metro\nMesón de granito 3 metros x 150 = 450\n5 Punto de luz pto 4 28,00 112,00', {});
    eq('currency word', w.items[0].total, 60); eq('per metre total', w.items[1].total, 360); eq('metres qty', w.items[2].qty, 3); eq('metres total', w.items[2].total, 450);
    eq('item number before punto', w.items[3].desc, 'Punto de luz');
    if (Q.terms.length < 300) fails.push('glossary too small');
    return { ok: !fails.length, detalle: fails.join('; ') || ('24 checks passed, ' + Q.terms.length + ' terms') };
  };
})();
