/* Interface of the checker. */
(function () {
  'use strict';
  var C = window.Checker;
  var $ = function (id) { return document.getElementById(id); };
  var current = null, fileName = '';

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  var ERRORS = {
    'old-doc': 'This is an old .doc file or a password-protected one. In Word, remove the password if any, use File > Save As > Word Document (.docx), and try again.',
    'not-docx': 'This is not a Word .docx file. Save your manual as .docx and try again.',
    'too-big': 'The document is too large for the browser. Split the manual or compress its pictures, then try again.',
    'old-browser': 'Your browser cannot open .docx files. Use a current version of Chrome, Edge, Firefox or Safari.',
    'bad-xml': 'The file is damaged: Word XML could not be read. Open it in Word, save a copy and try again.'
  };
  function status(msg, bad) { var s = $('status'); s.textContent = msg; s.className = bad ? 'nota' : 'tenue pequeno'; }

  async function check(buffer, name) {
    status('Checking…');
    $('report').hidden = true;
    try {
      current = C.analyze(await C.readDocx(buffer));
      fileName = name;
      render();
      status('Checked "' + name + '" on this device. Nothing was uploaded.');
    } catch (e) {
      current = null;
      status(ERRORS[e.message] || 'I could not read that file. Open it in Word, save a copy as .docx and try again.', true);
    }
  }

  function where(it) { return (it.n ? 'Paragraph ' + it.n + ' · ' : '') + 'Section: ' + it.section; }

  function render() {
    var r = current, box = $('findings'), s = r.stats;
    box.textContent = '';
    $('summary').textContent = r.total ? r.total + (r.total === 1 ? ' thing to fix' : ' things to fix') : 'No problems found by these rules';
    $('facts').textContent = s.paragraphs + ' paragraphs · ' + s.headings + ' real headings · ' + s.tables + (s.tables === 1 ? ' table' : ' tables') + ' · table of contents: ' + (s.toc ? 'yes' : 'no') + ' · main text: ' + s.bodyFont + ' ' + s.bodySize + ' pt';
    var counts = $('counts');
    counts.textContent = '';
    [1, 2, 3].forEach(function (g) {
      var n = r.checks.filter(function (c) { return c.group === g; }).reduce(function (a, c) { return a + c.items.length; }, 0);
      var card = el('div', { 'class': 'tarjeta' });
      card.appendChild(el('div', { 'class': 'resultado' }, String(n)));
      card.appendChild(el('div', { 'class': 'pequeno' }, C.GROUPS[g]));
      counts.appendChild(card);
    });
    $('notes').textContent = r.notes.join(' ');
    $('notes').hidden = !r.notes.length;
    var lastGroup = 0;
    r.checks.forEach(function (c) {
      if (c.group !== lastGroup) { lastGroup = c.group; box.appendChild(el('h3', { 'class': 'grupo' }, C.GROUPS[c.group])); }
      var card = el('article', { 'class': 'tarjeta hallazgo' });
      card.appendChild(el('h4', {}, c.title + ' (' + c.items.length + ')'));
      card.appendChild(el('p', { 'class': 'pequeno tenue' }, c.why));
      card.appendChild(el('p', { 'class': 'pequeno pasos-titulo' }, 'How to fix it in Word'));
      var steps = el('ol', { 'class': 'pequeno' });
      c.steps.forEach(function (x) { steps.appendChild(el('li', {}, x)); });
      card.appendChild(steps);
      var list = el('ul', { 'class': 'casos' });
      function item(it) {
        var li = el('li');
        li.appendChild(el('div', { 'class': 'texto' }, it.text));
        li.appendChild(el('div', { 'class': 'pequeno tenue' }, where(it) + (it.note ? ' · ' + it.note : '')));
        return li;
      }
      c.items.slice(0, 5).forEach(function (it) { list.appendChild(item(it)); });
      card.appendChild(list);
      if (c.items.length > 5) {
        var more = el('button', { type: 'button', 'class': 'btn btn-secundario mas' }, 'Show all ' + c.items.length);
        more.addEventListener('click', function () { c.items.slice(5).forEach(function (it) { list.appendChild(item(it)); }); more.remove(); });
        card.appendChild(more);
      }
      box.appendChild(card);
    });
    var out = $('outline');
    out.textContent = '';
    if (!r.outline.length) out.appendChild(el('li', {}, 'No paragraph uses a heading style.'));
    r.outline.forEach(function (h) { out.appendChild(el('li', { style: 'margin-left:' + (h.level - 1) * 18 + 'px' }, h.text)); });
    $('downloads').hidden = !r.total;
    $('report').hidden = false;
    $('report').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // One row per task, already in fixing order. Text from the document must never run as a formula.
  function rows(r) {
    var out = [['Done', 'Order', 'Priority', 'Problem', 'Paragraph', 'Section', 'Text', 'Detail', 'How to fix in Word']], k = 0;
    function safe(s) { s = String(s); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; }
    r.checks.forEach(function (c) {
      c.items.forEach(function (it) {
        out.push(['[ ]', ++k, C.GROUPS[c.group], c.title, it.n || '', safe(it.section), safe(it.text), safe(it.note), c.steps.join(' ')]);
      });
    });
    return out;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function reportHtml(r, name) {
    var h = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Task list: ' + esc(name) + '</title><style>body{font-family:Segoe UI,Arial,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;line-height:1.45;color:#222}h2{margin-top:28px;font-size:1.15rem}h3{font-size:1rem;margin-bottom:4px}li{margin:6px 0;break-inside:avoid}ul{list-style:none;padding-left:0}small{color:#666}</style></head><body><h1>Task list for ' + esc(name) + '</h1><p>' + r.total + ' tasks, in the order to fix them. Paragraph numbers count every paragraph in the file, including blank lines and table cells.</p>';
    var g = 0;
    r.checks.forEach(function (c) {
      if (c.group !== g) { g = c.group; h += '<h2>' + esc(C.GROUPS[g]) + '</h2>'; }
      h += '<h3>' + esc(c.title) + '</h3><p><small>' + esc(c.steps.join(' ')) + '</small></p><ul>';
      c.items.forEach(function (it) { h += '<li><label><input type="checkbox"> ' + esc(it.text) + '</label><br><small>' + esc(where(it) + (it.note ? ' · ' + it.note : '')) + '</small></li>'; });
      h += '</ul>';
    });
    return h + '</body></html>';
  }
  function save(name, content, type) {
    var a = el('a', { href: URL.createObjectURL(new Blob([content], { type: type })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function base() { return fileName.replace(/\.docx$/i, '') + '-task-list'; }

  function sampleBuffer() {
    var bin = atob(window.SAMPLE_DOCX), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a.buffer;
  }

  $('file').addEventListener('change', async function () {
    var f = this.files[0];
    if (f) await check(await f.arrayBuffer(), f.name);
    this.value = '';
  });
  var drop = $('drop');
  ['dragover', 'dragenter'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('encima'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove('encima'); }); });
  drop.addEventListener('drop', async function (e) {
    e.preventDefault();
    var f = e.dataTransfer.files[0];
    if (f) await check(await f.arrayBuffer(), f.name);
  });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
  $('sample').addEventListener('click', function () { check(sampleBuffer(), 'sample-manual-with-problems.docx'); });
  $('dl-html').addEventListener('click', function () { if (current) save(base() + '.html', reportHtml(current, fileName), 'text/html'); });
  $('dl-csv').addEventListener('click', function () { if (current) window.Tabla.descargarCSV(base() + '.csv', rows(current)); });

  // ------------------------------------------------------------ self test with values counted by hand
  window.__autoprueba = async function () {
    var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    var styles = '<w:styles ' + W + '><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
      [1, 3].map(function (n) { return '<w:style w:type="paragraph" w:styleId="H' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr></w:style>'; }).join('') + '</w:styles>';
    function p(t, style, rpr) { return '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') + '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + t + '</w:t></w:r></w:p>'; }
    function run(body) { return C.analyze({ document: '<w:document ' + W + '><w:body>' + body + '</w:body></w:document>', styles: styles, theme: '' }); }
    function n(r, id) { var c = r.checks.filter(function (x) { return x.id === id; })[0]; return c ? c.items.length : 0; }
    var text = p('This is an ordinary paragraph of the manual with enough words in it.');
    var fails = [];
    function eq(label, got, want) { if (got !== want) fails.push(label + ': ' + got + ' != ' + want); }
    // 1: bold short line = hand-made heading; typed list items; three blank lines
    var a = run(p('Holidays', '', '<w:b/>') + text + p('- first point') + p('- second point') + '<w:p/><w:p/><w:p/>' + text);
    eq('fake heading', n(a, 'fake-heading'), 1); eq('typed list', n(a, 'typed-list'), 2); eq('blank run', n(a, 'empty-run'), 1); eq('total', a.total, 4);
    // 2: H1 then H3 = level jump; typed numbers 1 and 3 = out of order
    var b = run(p('1. Scope', 'H1') + text + p('3. Leave', 'H3') + text);
    eq('typed heading numbers', n(b, 'typed-heading-number'), 2); eq('level jump', n(b, 'level-jump'), 1); eq('order', n(b, 'number-order'), 0);
    var b2 = run(p('1. Scope', 'H1') + text + p('3. Leave', 'H1') + text);
    eq('order same level', n(b2, 'number-order'), 1);
    // 3: a stale TOC field that lists "Old title" while the heading is "New title"
    var toc = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Old title</w:t><w:tab/><w:t>2</w:t></w:r></w:p><w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    var c = run(toc + p('New title', 'H1') + text + p('Small print', 'H3'));
    eq('missing', n(c, 'toc-missing'), 1); eq('stale', n(c, 'toc-stale'), 1); eq('too deep', n(c, 'toc-depth'), 1); eq('no toc', n(c, 'no-toc'), 0);
    // 4: the sample file goes through the real unzip
    var s = C.analyze(await C.readDocx(sampleBuffer()));
    eq('sample typed toc', n(s, 'typed-toc'), 3); eq('sample table header', n(s, 'table-header'), 1); eq('sample no toc', n(s, 'no-toc'), 1);
    eq('csv formula guard', rows({ checks: [{ group: 1, title: 't', steps: [], items: [{ n: 1, section: 's', text: '=1+1', note: '' }] }] })[1][6], "'=1+1");
    return { ok: !fails.length, detalle: fails.join('; ') || 'all cases pass' };
  };
  window.__check = check;
})();
