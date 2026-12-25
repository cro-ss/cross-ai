(function () {
  'use strict';
  var KEY = 'qc-builder-v1';
  var NOTE = 'This is an estimate, not a final quote. The final price is confirmed after we see the job.';
  function $(id) { return document.getElementById(id); }
  function opt(label, op, v) { return { label: label, op: op, v: v }; }
  function base(title, extra) {
    var c = { title: title, intro: 'Answer a few questions to see a price range.', currency: '$', base: 0, min: 0, spread: 10, step: 5, color: '#1f5f8b', email: '', whatsapp: '', note: NOTE, fields: [] };
    Object.keys(extra).forEach(function (k) { c[k] = extra[k]; });
    c.fields.forEach(function (f, i) { f.id = 'f' + (i + 1); });
    return c;
  }
  var TEMPLATES = {
    painting: function () { return base('Painting estimate', { min: 350, fields: [
      { type: 'number', label: 'Wall area (sq ft)', def: 800, rate: 2 },
      { type: 'choice', label: 'Coats of paint', def: 0, options: [opt('One coat', 'x', 1), opt('Two coats', 'x', 1.45)] },
      { type: 'choice', label: 'Wall condition', def: 0, options: [opt('Good', 'x', 1), opt('Needs patching', 'x', 1.2)] },
      { type: 'check', label: 'Paint trim and doors', op: '+', v: 250 }] }); },
    cleaning: function () { return base('House cleaning estimate', { base: 60, min: 120, fields: [
      { type: 'number', label: 'Bedrooms', def: 3, rate: 25 },
      { type: 'number', label: 'Bathrooms', def: 2, rate: 30 },
      { type: 'choice', label: 'Type of cleaning', def: 0, options: [opt('Standard', 'x', 1), opt('Deep', 'x', 1.5), opt('Move-out', 'x', 1.8)] },
      { type: 'check', label: 'Inside the oven', op: '+', v: 35 },
      { type: 'choice', label: 'How often', def: 0, options: [opt('One time', 'x', 1), opt('Every two weeks', 'x', 0.9), opt('Weekly', 'x', 0.85)] }] }); },
    fencing: function () { return base('Fence estimate', { min: 1000, step: 10, fields: [
      { type: 'number', label: 'Fence length (ft)', def: 120, rate: 28 },
      { type: 'choice', label: 'Fence height', def: 0, options: [opt('4 ft', 'x', 1), opt('6 ft', 'x', 1.25)] },
      { type: 'number', label: 'Number of gates', def: 1, rate: 250 },
      { type: 'check', label: 'Remove the old fence', op: '+', v: 300 }] }); },
    blank: function () { return base('Get an estimate', { fields: [{ type: 'number', label: 'Quantity', def: 1, rate: 50 }] }); }
  };
  var cfg = TEMPLATES.painting(), previous = null;

  // ---------- reading what the user types
  function money(s) {
    var t = String(s).trim().replace(/^\$/, '');
    if (!/^-?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(t) || !/\d/.test(t)) return NaN;
    return parseFloat(t.replace(/,/g, ''));
  }
  function rule(s) {
    var m = String(s).trim().match(/^([x*×+\-]?)\s*(.+)$/i);
    if (!m) return null;
    var n = money(m[2]);
    if (isNaN(n)) return null;
    if (/^[x*×]$/i.test(m[1])) return n >= 0 ? { op: 'x', v: n } : null;
    return { op: '+', v: m[1] === '-' ? -n : n };
  }
  function ruleText(o) { return (o.op === 'x' ? 'x' : o.v < 0 ? '-' : '+') + Math.abs(o.v); }
  function parseOptions(text) {
    var good = [], bad = [];
    text.split('\n').forEach(function (line) {
      if (!line.trim()) return;
      var i = line.lastIndexOf('='), r = i > 0 ? rule(line.slice(i + 1)) : null;
      if (r) good.push({ label: line.slice(0, i).trim(), op: r.op, v: r.v }); else bad.push(line.trim());
    });
    return { good: good, bad: bad };
  }
  // Imported files are not trusted: rebuild the settings field by field.
  function clean(o) {
    if (!o || !Array.isArray(o.fields)) throw new Error('not a calculator');
    var str = function (v, d) { return typeof v === 'string' ? v.slice(0, 500) : d; };
    var num = function (v, d) { return typeof v === 'number' && isFinite(v) ? v : d; };
    var o2 = function (x) { return { label: str(x && x.label, 'Option'), op: x && x.op === 'x' ? 'x' : '+', v: num(x && x.v, 0) }; };
    var c = base('', {});
    ['title', 'intro', 'currency', 'color', 'email', 'whatsapp', 'note'].forEach(function (k) { c[k] = str(o[k], c[k]); });
    ['base', 'min', 'spread', 'step'].forEach(function (k) { c[k] = num(o[k], c[k]); });
    c.fields = o.fields.slice(0, 200).map(function (f, i) {
      var type = ['number', 'area', 'choice', 'check'].indexOf(f.type) >= 0 ? f.type : 'number';
      var g = { id: 'f' + (i + 1), type: type, label: str(f.label, 'Field') };
      if (type === 'number') { g.def = num(f.def, 0); g.rate = num(f.rate, 0); }
      if (type === 'area') { g.defL = num(f.defL, 10); g.defW = num(f.defW, 10); g.rate = num(f.rate, 0); }
      if (type === 'check') { g.op = f.op === 'x' ? 'x' : '+'; g.v = num(f.v, 0); g.def = !!f.def; }
      if (type === 'choice') { g.options = (Array.isArray(f.options) && f.options.length ? f.options : [{}]).map(o2); g.def = 0; }
      return g;
    });
    return c;
  }

  // ---------- output
  function uid() { return 'qc-' + Math.random().toString(36).slice(2, 8); }
  var blockId = uid();
  function block() { return qcBlock(cfg, blockId, 'cfg.fields', qcCompute); }
  function refresh() {
    var holder = $('preview');
    holder.textContent = '';
    var host = document.createElement('div');
    holder.appendChild(host);
    qcRender(host, cfg, cfg.fields, qcCompute);
    $('code').value = block();
    $('nocontact').hidden = !!(cfg.email || String(cfg.whatsapp).replace(/\D/g, ''));
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* private mode */ }
  }

  // ---------- editor
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  var serial = 0;
  function control(parent, label, value, onInput, tag) {
    var box = el('div', { 'class': 'campo' }), id = 'c' + (++serial);
    var i = el(tag || 'input', { id: id });
    if (tag === 'textarea') i.setAttribute('rows', '4'); else i.type = 'text';
    i.value = value;
    var warn = el('div', { 'class': 'pequeno mal', role: 'status' });
    i.addEventListener('input', function () {
      var problem = onInput(i.value);
      warn.textContent = problem || '';
      refresh();
    });
    box.appendChild(el('label', { 'for': id }, label)); box.appendChild(i); box.appendChild(warn);
    parent.appendChild(box);
    return i;
  }
  function numeric(set) {
    return function (s) {
      var n = s.trim() === '' ? 0 : money(s);
      if (isNaN(n)) return 'Not a number. Use a dot for decimals, e.g. 2.50';
      set(n);
    };
  }
  var TYPES = { number: 'Number × price per unit', area: 'Length × width × price per unit', choice: 'Drop-down options', check: 'Yes / no extra' };
  function editor() {
    var list = $('fields');
    list.textContent = '';
    cfg.fields.forEach(function (f, i) {
      var card = el('div', { 'class': 'tarjeta campo-editor' });
      control(card, 'Field ' + (i + 1) + ': question shown to the visitor', f.label, function (v) { f.label = v; });
      card.appendChild(el('p', { 'class': 'pequeno tenue' }, TYPES[f.type]));
      var row = el('div', { 'class': 'fila' });
      if (f.type === 'number') {
        control(row, 'Price per unit', f.rate, numeric(function (n) { f.rate = n; }));
        control(row, 'Starting value', f.def, numeric(function (n) { f.def = n; }));
      } else if (f.type === 'area') {
        control(row, 'Price per square unit', f.rate, numeric(function (n) { f.rate = n; }));
        control(row, 'Starting length', f.defL, numeric(function (n) { f.defL = n; }));
        control(row, 'Starting width', f.defW, numeric(function (n) { f.defW = n; }));
      } else if (f.type === 'check') {
        control(row, 'When ticked: +150 adds, x1.2 multiplies', ruleText(f), function (s) {
          var r = rule(s);
          if (!r) return 'Write +150, -20 or x1.2';
          f.op = r.op; f.v = r.v;
        });
      } else {
        control(row, 'One option per line: Name = +150 or Name = x1.2', f.options.map(function (o) { return o.label + ' = ' + ruleText(o); }).join('\n'), function (s) {
          var p = parseOptions(s);
          if (p.good.length) f.options = p.good;
          if (p.bad.length) return 'Ignored until fixed: ' + p.bad.join(' | ');
        }, 'textarea');
      }
      card.appendChild(row);
      var actions = el('div', { 'class': 'mini' });
      [['Move up', -1], ['Move down', 1], ['Delete', 0]].forEach(function (a) {
        var b = el('button', { type: 'button', 'class': 'btn btn-secundario' }, a[0]);
        b.addEventListener('click', function () {
          if (a[1] === 0) { keep(); cfg.fields.splice(i, 1); }
          else {
            var j = i + a[1];
            if (j < 0 || j >= cfg.fields.length) return;
            cfg.fields.splice(j, 0, cfg.fields.splice(i, 1)[0]);
          }
          editor(); refresh();
        });
        actions.appendChild(b);
      });
      card.appendChild(actions);
      list.appendChild(card);
    });
    var g = $('general');
    g.textContent = '';
    function text(label, key) { control(g, label, cfg[key], function (v) { cfg[key] = v.trim(); }); }
    function number(label, key) { control(g, label, cfg[key], numeric(function (n) { cfg[key] = Math.max(n, 0); })); }
    text('Calculator title', 'title');
    text('Short intro', 'intro');
    text('Your email (for the "Email this quote" button)', 'email');
    text('Your WhatsApp number with country code, digits only', 'whatsapp');
    var row = el('div', { 'class': 'fila' });
    g.appendChild(row);
    var g0 = g; g = row;
    number('Base price', 'base');
    number('Minimum job price', 'min');
    number('Range: plus or minus %', 'spread');
    number('Round to nearest', 'step');
    text('Currency symbol', 'currency');
    g = g0;
    var colorBox = el('div', { 'class': 'campo' }), color = el('input', { type: 'color', id: 'color' });
    color.value = cfg.color;
    color.addEventListener('input', function () { cfg.color = color.value; refresh(); });
    colorBox.appendChild(el('label', { 'for': 'color' }, 'Button color')); colorBox.appendChild(color); g.appendChild(colorBox);
    text('Disclaimer under the buttons', 'note');
  }
  function keep() { previous = JSON.stringify(cfg); $('undo').hidden = false; }
  function load(c) { cfg = c; editor(); refresh(); }
  function say(msg) { $('msg').textContent = msg; }
  function download(name, content, type) {
    var a = el('a', { download: name });
    a.href = URL.createObjectURL(new Blob([content], { type: type }));
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function importText(t) {
    try { var c = clean(qcReadBlock(t)); keep(); load(c); say('Settings loaded.'); }
    catch (e) { say('That is not a calculator block or settings file from this builder.'); }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-template]'), function (b) {
    b.addEventListener('click', function () { keep(); load(TEMPLATES[b.getAttribute('data-template')]()); say('Example loaded. The prices are made up: replace them with yours.'); });
  });
  $('undo').addEventListener('click', function () { if (previous) { load(JSON.parse(previous)); previous = null; this.hidden = true; say('Restored.'); } });
  $('add').addEventListener('click', function () {
    var type = $('newtype').value;
    var f = { type: type, label: type === 'area' ? 'Area (ft)' : type === 'choice' ? 'Choose one' : type === 'check' ? 'Add an extra' : 'Quantity' };
    if (type === 'number') { f.def = 1; f.rate = 10; }
    if (type === 'area') { f.defL = 10; f.defW = 10; f.rate = 1; }
    if (type === 'choice') { f.options = [opt('Option A', '+', 0), opt('Option B', '+', 50)]; f.def = 0; }
    if (type === 'check') { f.op = '+'; f.v = 50; }
    f.id = 'f' + (cfg.fields.reduce(function (m, x) { return Math.max(m, +x.id.slice(1)); }, 0) + 1);
    cfg.fields.push(f); editor(); refresh();
  });
  $('copy').addEventListener('click', function () {
    var code = block();
    function manual() {
      $('codebox').open = true; $('code').focus(); $('code').select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* manual copy */ }
      say(ok ? 'Copied. Paste it into an HTML block on your site.' : 'Press Ctrl+C (or Cmd+C) to copy the selected code.');
    }
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(function () { say('Copied. Paste it into an HTML block on your site.'); }, manual);
    else manual();
  });
  $('testpage').addEventListener('click', function () {
    download('quote-calculator-test.html', '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Calculator test</title></head><body>\n' + block() + '</body></html>\n', 'text/html');
  });
  $('export').addEventListener('click', function () { download('quote-calculator-settings.json', JSON.stringify(cfg, null, 2), 'application/json'); });
  $('file').addEventListener('change', function () {
    var f = this.files[0];
    if (f) f.text().then(importText);
    this.value = '';
  });
  $('paste').addEventListener('click', function () { importText($('pasted').value); });

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  if (saved) { try { cfg = clean(JSON.parse(saved)); say('Your last calculator was restored.'); } catch (e) { /* keep the example */ } }
  editor(); refresh();

  window.__autoprueba = function () {
    function calc(c, v) { var t = qcCompute(c, v).total, r = qcRange(t, c.min, c.spread, c.step); return [Math.round(t * 100) / 100, r.low, r.high].join('/'); }
    var cases = [
      // 800*2=1600, x1.45=2320, +250=2570; -10%=2313 -> 2315; +10%=2827 -> 2825
      ['painting', calc(TEMPLATES.painting(), { f1: 800, f2: 1, f3: 0, f4: true }), '2570/2315/2825'],
      // 60+75+60=195, x1.5=292.5, +35=327.5, x0.9=294.75
      ['cleaning', calc(TEMPLATES.cleaning(), { f1: 3, f2: 2, f3: 1, f4: true, f5: 1 }), '294.75/265/325'],
      // 120*28=3360, x1.25=4200, +250, +300 = 4750
      ['fencing', calc(TEMPLATES.fencing(), { f1: 120, f2: 1, f3: 1, f4: true }), '4750/4280/5230'],
      // 10*28=280, under the 1000 minimum
      ['minimum', calc(TEMPLATES.fencing(), { f1: 10, f2: 0, f3: 0, f4: false }), '280/1000/1000'],
      ['area', String(qcCompute({ base: 5, fields: [{ id: 'a', type: 'area', rate: 2 }] }, { a: { l: 10, w: 3 } }).total), '65'],
      ['input', [qcNum('1,250'), money('1,5'), money('2.50'), rule('x1.2').v].map(String).join(' '), '1250 NaN 2.5 1.2'],
      // The exported block must run on its own and keep its settings
      ['block', (function () {
        var c = TEMPLATES.painting(); c.title = 'A </script> B';
        var b = qcBlock(c, 'qc-t', 'cfg.fields', qcCompute), js = b.slice(b.indexOf('<script>') + 8, b.lastIndexOf('</scr'));
        var host = document.createElement('div');
        new Function('document', js)({ getElementById: function () { return host; }, createElement: function (t) { return document.createElement(t); } });
        return [js.indexOf('</script'), host.shadowRoot.querySelector('.big').textContent, clean(qcReadBlock(b)).title === c.title].join(' ');
      })(), '-1 $1,440 to $1,760 true']
    ];
    var bad = cases.filter(function (c) { return c[1] !== c[2]; });
    return { ok: !bad.length, detalle: bad.length ? JSON.stringify(bad) : cases.length + ' cases ok' };
  };
})();
