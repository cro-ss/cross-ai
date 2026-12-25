(function () {
  'use strict';
  var KEY = 'oe083-template';
  var $ = function (id) { return document.getElementById(id); };
  var emails = [], current = 0, out = null;
  var tpl = empty(), itemSample = '', itemSels = [], sel = null;

  function empty() { return { app: 'order-email-template', version: 1, decimal: '.', dateOrder: 'mdy', fields: [], items: null }; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function say(id, text, bad) { var e = $(id); e.textContent = text; e.className = 'pequeno ' + (bad ? 'mal' : 'tenue'); }
  function decode(bytes, charset) {
    var d;
    try { d = new TextDecoder(charset); } catch (e) { d = new TextDecoder('utf-8'); }
    return d.decode(new Uint8Array(bytes));
  }

  // ------------------------------------------------------------ 1. load emails
  function setEmails(list, how) {
    emails = list; current = 0; sel = null;
    var names = { from: 'each "From:" header', subject: 'each "Subject:" header', line: 'the divider lines', mbox: 'the mailbox "From " lines', custom: 'your start text', none: 'no separator', files: 'one per file' };
    say('found', emails.length ? 'Found ' + emails.length + (emails.length === 1 ? ' email' : ' emails') + ' (split by: ' + names[how] + ').' +
      (emails.length === 1 && how !== 'files' ? ' If you pasted more than one, change "Split the batch by".' : '') : 'No emails to read. Paste some text or open files.', !emails.length);
    var ul = $('list'); ul.textContent = '';
    emails.forEach(function (t, i) {
      var m = t.match(/^Subject:\s*(.*)$/im);
      var li = el('li'), b = el('button', 'enlace', (i + 1) + '. ' + (m ? m[1] : t.split('\n')[0]).slice(0, 70));
      b.type = 'button'; b.addEventListener('click', function () { show(i); $('paso2').scrollIntoView(); });
      li.appendChild(b); ul.appendChild(li);
    });
    $('listbox').hidden = emails.length < 1;
    show(0); refresh();
  }
  function splitPaste() {
    var r = OE.splitBatch($('paste').value, $('mode').value, $('custom').value);
    setEmails(r.emails, r.used);
  }
  function binary(file) {
    return file.arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf), s = '', i;
      for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
      return s;
    });
  }
  function openFiles(files) {
    var list = Array.prototype.slice.call(files);
    if (!list.length) return Promise.resolve();
    return Promise.all(list.map(function (f) {
      return binary(f).then(function (raw) {
        if (/\.eml$/i.test(f.name)) return [OE.parseEml(raw, decode).text];
        if (/\.mbox$/i.test(f.name)) return raw.replace(/\r\n/g, '\n').split(/^From \S+.*\d{4}\s*$/m).filter(function (p) { return p.trim(); }).map(function (p) { return OE.parseEml(p, decode).text; });
        if (/\.msg$/i.test(f.name)) throw new Error('Outlook .msg files are not supported. Save the message as text or .eml.');
        var bytes = [], i;
        for (i = 0; i < raw.length; i++) bytes.push(raw.charCodeAt(i));
        return OE.splitBatch(decode(bytes, 'utf-8'), $('mode').value, $('custom').value).emails;
      });
    })).then(function (groups) {
      $('paste').value = '';
      setEmails([].concat.apply([], groups), 'files');
    }).catch(function (e) { say('found', e.message || 'Could not read that file.', true); });
  }

  // ------------------------------------------------------------ 2. mark fields
  function show(i) {
    current = Math.max(0, Math.min(i, emails.length - 1));
    sel = null;
    $('viewer').value = emails[current] || '';
    $('viewer').scrollTop = 0;
    $('pos').textContent = emails.length ? 'Email ' + (current + 1) + ' of ' + emails.length : 'No email loaded';
    say('picked', 'Highlight a value in the email above, then tap the field it belongs to.');
  }
  function remember() {
    var v = $('viewer');
    if (v.selectionEnd > v.selectionStart) {
      sel = { start: v.selectionStart, end: v.selectionEnd };
      say('picked', 'Highlighted: "' + v.value.slice(sel.start, sel.end).slice(0, 60) + '". Now tap a field.');
    }
  }
  function mark(name, type, scope) {
    if (!emails.length) return say('picked', 'Load some emails first.', true);
    if (!sel) return say('picked', 'Highlight the value first, then tap the field button.', true);
    var text = $('viewer').value, p = OE.locate(text, sel.start, sel.end);
    if (p.error) return say('picked', p.error, true);
    p.name = name; p.type = type; p.scope = scope;
    var fields = tpl.fields.slice(), at = fields.map(function (f) { return f.name; }).indexOf(name), field, notice = '';
    if (scope === 'order') {
      field = OE.buildTemplate(text, [p], tpl).fields[0];
      field.optional = at > -1 && fields[at].optional;
      if (at > -1) fields[at] = field; else fields.push(field);
      itemSels = itemSels.filter(function (s) { return s.name !== name; });
    } else {
      if (itemSample !== text) {
        if (tpl.items) notice = ' Line-item fields were started again from this email: mark all of them on the same item.';
        itemSample = text; itemSels = [];
        fields = fields.filter(function (f) { return f.scope !== 'item'; });
      }
      var next = itemSels.filter(function (s) { return s.name !== name; }).concat([p]);
      var built = OE.buildTemplate(text, next, tpl);
      if (built.error) return say('picked', built.error, true);
      itemSels = next;
      tpl.items = built.items;
      field = { name: name, type: type, scope: 'item', optional: false };
      at = fields.map(function (f) { return f.name; }).indexOf(name);
      if (at > -1) fields[at] = field; else fields.push(field);
    }
    tpl.fields = fields;
    if (!fields.some(function (f) { return f.scope === 'item'; })) tpl.items = null;
    sel = null; save(); refresh();
    var r = OE.extract(text, tpl), read = scope === 'order' ? r.order[name] : r.items.map(function (x) { return x[name]; }).join(' | ');
    say('picked', name + ' marked. In this email it reads: ' + (read === '' || read === undefined ? '(nothing)' : read) + '.' + notice);
  }
  function remove(name) {
    tpl.fields = tpl.fields.filter(function (f) { return f.name !== name; });
    itemSels = itemSels.filter(function (s) { return s.name !== name; });
    if (!tpl.fields.some(function (f) { return f.scope === 'item'; })) { tpl.items = null; itemSels = []; itemSample = ''; }
    else if (itemSels.length) { var b = OE.buildTemplate(itemSample, itemSels, tpl); if (!b.error) tpl.items = b.items; }
    else if (tpl.items) tpl.items.group.forEach(function (g) {
      (g.parts || []).forEach(function (p) { if (p.field === name) { p.lit = p.type === 'number' ? '0' : 'x'; delete p.field; delete p.type; } });
    });
    save(); refresh();
  }
  function fieldList() {
    var box = $('fields'); box.textContent = '';
    if (!tpl.fields.length) box.appendChild(el('p', 'pequeno tenue', 'No fields yet.'));
    tpl.fields.forEach(function (f) {
      var d = el('div', 'chip');
      d.appendChild(el('strong', '', f.name));
      d.appendChild(el('span', 'tenue pequeno', (f.scope === 'item' ? 'line item' : 'once per order') + ', ' + f.type));
      if (f.scope === 'order') {
        var lab = el('label', 'opt pequeno'), c = el('input'); c.type = 'checkbox'; c.checked = !!f.optional;
        c.addEventListener('change', function () { f.optional = c.checked; save(); refresh(); });
        lab.appendChild(c); lab.appendChild(document.createTextNode(' may be missing'));
        d.appendChild(lab);
      }
      var x = el('button', 'enlace', 'remove'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + f.name);
      x.addEventListener('click', function () { remove(f.name); });
      d.appendChild(x); box.appendChild(d);
    });
    $('itembounds').hidden = !tpl.items;
    if (tpl.items) { $('start').value = tpl.items.start; $('stop').value = tpl.items.stop; }
    $('decimal').value = tpl.decimal; $('dateorder').value = tpl.dateOrder;
  }

  // ------------------------------------------------------------ 3. results
  function refresh() {
    fieldList();
    var ready = emails.length && tpl.fields.length;
    $('results').hidden = !ready;
    $('noresults').hidden = !!ready;
    if (!ready) { out = null; return; }
    out = OE.run(emails, tpl, { repeatTotals: $('repeat').checked, skipFlagged: $('skip').checked });
    var n = emails.length, bad = out.flagged;
    $('summary').textContent = (out.rows.length - 1) + ' rows · ' + (n - bad) + ' of ' + n + ' emails read cleanly' + (bad ? ' · ' + bad + ' to check' : '');
    Tabla.pintar($('table'), out.rows, { max: 100 });
    var ul = $('problems'); ul.textContent = '';
    out.results.forEach(function (r) {
      if (!r.problems.length) return;
      var li = el('li'), b = el('button', 'enlace', 'Email #' + r.number + ': ' + r.subject);
      b.type = 'button'; b.addEventListener('click', function () { show(r.number - 1); $('paso2').scrollIntoView(); });
      li.appendChild(b);
      li.appendChild(el('div', 'pequeno mal', r.problems.map(function (p) { return p.field + ': ' + p.reason; }).join(' · ')));
      ul.appendChild(li);
    });
    $('badbox').hidden = !bad;
  }

  // ------------------------------------------------------------ template storage
  function save() { try { localStorage.setItem(KEY, JSON.stringify(tpl)); } catch (e) { /* private mode */ } }
  function useTemplate(t) {
    var err = OE.checkTemplate(t);
    if (err) { say('tplmsg', err, true); return false; }
    tpl = t; itemSels = []; itemSample = ''; save(); refresh();
    return true;
  }
  function example() {
    var t = OE.buildTemplate(OE_EXAMPLE.emails[0], OE_EXAMPLE.selections(), {});
    // The example never overwrites a template you saved earlier.
    tpl = t; itemSample = OE_EXAMPLE.emails[0]; itemSels = OE_EXAMPLE.selections().filter(function (s) { return s.scope === 'item'; });
    $('paste').value = OE_EXAMPLE.text; $('mode').value = 'auto';
    splitPaste();
    say('tplmsg', 'Example template loaded. Your saved template is untouched until you change a field.');
    $('paso3').scrollIntoView();
  }

  // ------------------------------------------------------------ wiring
  $('split').addEventListener('click', splitPaste);
  $('paste').addEventListener('paste', function () { setTimeout(splitPaste, 0); });
  $('mode').addEventListener('change', function () { $('customrow').hidden = $('mode').value !== 'custom'; if ($('paste').value) splitPaste(); });
  $('custom').addEventListener('input', function () { if ($('paste').value) splitPaste(); });
  $('files').addEventListener('change', function () { openFiles($('files').files).then(function () { $('files').value = ''; }); });
  $('drop').addEventListener('dragover', function (e) { e.preventDefault(); });
  $('drop').addEventListener('drop', function (e) { e.preventDefault(); openFiles(e.dataTransfer.files); });
  $('example').addEventListener('click', example);
  $('prev').addEventListener('click', function () { show(current - 1); });
  $('next').addEventListener('click', function () { show(current + 1); });
  ['select', 'mouseup', 'keyup', 'touchend'].forEach(function (ev) { $('viewer').addEventListener(ev, remember); });
  document.addEventListener('selectionchange', function () { if (document.activeElement === $('viewer')) remember(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-field]'), function (b) {
    b.addEventListener('click', function () { mark(b.getAttribute('data-field'), b.getAttribute('data-type'), b.getAttribute('data-scope')); });
  });
  $('addcustom').addEventListener('click', function () {
    var name = $('cname').value.trim();
    if (!name) return say('picked', 'Type a name for your field.', true);
    if (name === 'Email #' || name === 'Status') return say('picked', 'That column name is already used.', true);
    mark(name, $('ctype').value, $('cscope').value);
  });
  ['start', 'stop'].forEach(function (k) { $(k).addEventListener('change', function () { if (tpl.items) { tpl.items[k] = $(k).value.trim(); save(); refresh(); } }); });
  $('decimal').addEventListener('change', function () { tpl.decimal = $('decimal').value; save(); refresh(); });
  $('dateorder').addEventListener('change', function () { tpl.dateOrder = $('dateorder').value; save(); refresh(); });
  $('repeat').addEventListener('change', refresh);
  $('skip').addEventListener('change', refresh);
  $('xlsx').addEventListener('click', function () {
    var sheets = [{ nombre: 'Orders', filas: out.rows }];
    if (out.problems.length > 1) sheets.push({ nombre: 'Needs check', filas: out.problems });
    Tabla.descargarXLSX('orders.xlsx', sheets);
  });
  $('csv').addEventListener('click', function () { Tabla.descargarCSV('orders.csv', out.rows); });
  $('savetpl').addEventListener('click', function () {
    if (!tpl.fields.length) return say('tplmsg', 'Mark at least one field first.', true);
    Tabla.descargar('order-template.json', JSON.stringify(tpl, null, 2), 'application/json');
    say('tplmsg', 'Template file downloaded. It holds field positions and labels, not your emails.');
  });
  $('loadtpl').addEventListener('change', function () {
    var f = $('loadtpl').files[0];
    if (!f) return;
    f.text().then(function (s) {
      var t;
      try { t = JSON.parse(s); } catch (e) { return say('tplmsg', 'That file is not valid JSON.', true); }
      if (useTemplate(t)) say('tplmsg', 'Template loaded.');
      $('loadtpl').value = '';
    });
  });
  $('cleartpl').addEventListener('click', function () {
    tpl = empty(); itemSels = []; itemSample = '';
    try { localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
    refresh(); say('tplmsg', 'Template cleared.');
  });

  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && !OE.checkTemplate(saved)) tpl = saved;
  } catch (e) { /* ignore a damaged copy */ }
  refresh();

  // ------------------------------------------------------------ self-test (values worked out by hand)
  window.__autoprueba = function () {
    var bad = [];
    function eq(a, b, what) { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(what + ': ' + JSON.stringify(a)); }
    var split = OE.splitBatch(OE_EXAMPLE.text, 'auto');
    eq([split.used, split.emails.length], ['from', 6], 'split');
    var t = OE.buildTemplate(OE_EXAMPLE.emails[0], OE_EXAMPLE.selections(), {});
    var r = OE.run(split.emails, t);
    // 2 + 3 + 1 + 1 + 1 item rows, newsletter left out; emails 4, 5 and 6 need a check.
    eq([r.rows.length - 1, r.flagged], [8, 3], 'rows');
    eq(r.rows[3], ['1043', '2026-12-04', 'Sample Customer B', 96, 'Linen napkin set', 3, 18, 2, 'OK'], 'second order');
    eq(r.rows[6][3], 1245, 'thousands');
    eq(r.results[4].problems.map(function (p) { return p.field; }), ['Order total'], 'missing total');
    var eml = 'Subject: =?UTF-8?Q?Caf=C3=A9_order?=\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nCr=C3=A8me br=C3=BBl=C3=A9e kit, long li=\r\nne here';
    var p = OE.parseEml(eml, decode);
    eq([p.subject, p.body], ['Café order', 'Crème brûlée kit, long line here'], 'eml');
    eq([OE.parseNumber('$1,234.50', '.').value, OE.parseNumber('1.234,50 €', ',').value, OE.parseNumber('12,50', '.').ok], [1234.5, 1234.5, false], 'numbers');
    eq([OE.parseDate('3 Dec 2026').value, OE.parseDate('04/12/2026', 'dmy').value, OE.parseDate('02/30/2026').ok], ['2026-12-03', '2026-12-04', false], 'dates');
    function total(sample, col, len, others) {
      var tp = OE.buildTemplate(sample, [{ name: 'Order total', type: 'number', scope: 'order', line: 1, col: col, len: len }], {});
      return others.map(function (x) { var e = OE.extract(x, tp); return e.problems.length ? 'flag' : e.order['Order total']; });
    }
    eq(total('Total\n$24.00 USD', 1, 5, ['Item\n$12.00\nTotal\n$80.50 USD']), [80.5], 'total under its label');
    eq(total('x\nTotal: 45.00', 7, 5, ['x\nTotal: 1 245.00']), ['flag'], 'space thousands');
    var two = OE.extract(split.emails[0] + '\n\n' + split.emails[1], t).problems.map(function (p) { return p.field; });
    eq(two.indexOf('Order #') > -1, true, 'unsplit batch');
    return { ok: !bad.length, detalle: bad.length ? bad.join(' | ') : 'split, extraction, .eml, numbers and dates match the hand-checked values' };
  };
})();
