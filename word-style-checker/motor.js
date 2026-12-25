/* Engine: reads a .docx (a zip of XML files) in the browser and lists what breaks a company manual.
   No library and no network. window.Checker.readDocx(ArrayBuffer) / analyze(parts) */
(function () {
  'use strict';

  // ---------------------------------------------------------------- unzip
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0; }

  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('old-browser');
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readDocx(buffer) {
    var b = new Uint8Array(buffer);
    if (b[0] === 0xD0 && b[1] === 0xCF) throw new Error('old-doc');
    if (b[0] !== 0x50 || b[1] !== 0x4B) throw new Error('not-docx');
    var i = b.length - 22, stop = Math.max(0, b.length - 66000);
    while (i >= stop && u32(b, i) !== 0x06054b50) i--;
    if (i < stop) throw new Error('not-docx');
    var count = u16(b, i + 10), p = u32(b, i + 16), dir = {};
    for (var k = 0; k < count; k++) {
      var n = u16(b, p + 28), x = u16(b, p + 30), c = u16(b, p + 32);
      var name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n));
      dir[name] = { method: u16(b, p + 10), size: u32(b, p + 20), full: u32(b, p + 24), local: u32(b, p + 42) };
      p += 46 + n + x + c;
    }
    async function part(name) {
      var e = dir[name];
      if (!e) return '';
      if (e.full > 60 * 1024 * 1024) throw new Error('too-big');
      var start = e.local + 30 + u16(b, e.local + 26) + u16(b, e.local + 28);
      var data = b.subarray(start, start + e.size);
      if (e.method === 8) data = await inflate(data);
      return new TextDecoder().decode(data);
    }
    if (!dir['word/document.xml']) throw new Error('not-docx');
    var theme = Object.keys(dir).filter(function (f) { return /^word\/theme\/theme\d*\.xml$/.test(f); })[0];
    return { document: await part('word/document.xml'), styles: await part('word/styles.xml'), theme: theme ? await part(theme) : '' };
  }

  // ---------------------------------------------------------------- XML helpers (namespace agnostic)
  function xml(s) {
    var d = new DOMParser().parseFromString(s, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('bad-xml');
    return d;
  }
  function kids(e, name) {
    var out = [];
    for (var c = e && e.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
    return out;
  }
  function kid(e, name) { return kids(e, name)[0] || null; }
  function attr(e, name) {
    if (!e) return null;
    for (var i = 0; i < e.attributes.length; i++) if (e.attributes[i].localName === name) return e.attributes[i].value;
    return null;
  }
  function val(e, child) { return attr(kid(e, child), 'val'); }
  function onOff(rPr, name) {
    var e = kid(rPr, name);
    if (!e) return undefined;
    var v = attr(e, 'val');
    return !(v === '0' || v === 'false' || v === 'off' || v === 'none');
  }

  // ---------------------------------------------------------------- styles
  function runProps(rPr, theme) {
    var o = {};
    if (!rPr) return o;
    var b = onOff(rPr, 'b'); if (b !== undefined) o.bold = b;
    var sz = val(rPr, 'sz'); if (sz) o.size = +sz / 2;
    var f = kid(rPr, 'rFonts');
    if (f) {
      var t = attr(f, 'asciiTheme');
      if (t) o.font = /^major/.test(t) ? theme.major : theme.minor;
      else if (attr(f, 'ascii')) o.font = attr(f, 'ascii');
    }
    return o;
  }
  function paraProps(pPr) {
    var o = {};
    if (!pPr) return o;
    var ol = val(pPr, 'outlineLvl'); if (ol !== null) o.outline = +ol;
    var num = kid(pPr, 'numPr');
    if (num) { var id = val(num, 'numId'); if (id !== null) o.numId = id; }
    var jc = val(pPr, 'jc'); if (jc) o.jc = jc;
    if (onOff(pPr, 'pageBreakBefore')) o.breakBefore = true;
    return o;
  }
  function readStyles(stylesXml, themeXml) {
    var theme = { major: 'Calibri Light', minor: 'Calibri' };
    if (themeXml) {
      var all = xml(themeXml).getElementsByTagName('*');
      for (var i = 0; i < all.length; i++) {
        var n = all[i].localName;
        if (n === 'majorFont' || n === 'minorFont') {
          var latin = kid(all[i], 'latin');
          if (latin && attr(latin, 'typeface')) theme[n === 'majorFont' ? 'major' : 'minor'] = attr(latin, 'typeface');
        }
      }
    }
    var map = {}, defaults = { font: 'Times New Roman', size: 10, bold: false }, defPara = null;
    if (stylesXml) {
      var root = xml(stylesXml).documentElement;
      var dd = kid(root, 'docDefaults');
      if (dd) Object.assign(defaults, runProps(kid(kid(dd, 'rPrDefault'), 'rPr'), theme));
      kids(root, 'style').forEach(function (s) {
        var id = attr(s, 'styleId');
        map[id] = { name: (val(s, 'name') || id || '').toLowerCase(), base: val(s, 'basedOn'), p: paraProps(kid(s, 'pPr')), r: runProps(kid(s, 'rPr'), theme) };
        if (attr(s, 'type') === 'paragraph' && /^(1|true|on)$/.test(attr(s, 'default') || '')) defPara = id;
      });
    }
    function chain(id) {
      var out = [], seen = {};
      while (id && map[id] && !seen[id]) { seen[id] = 1; out.unshift(map[id]); id = map[id].base; }
      return out;
    }
    function resolve(id) {
      var p = {}, r = {};
      chain(id).forEach(function (s) { Object.assign(p, s.p); Object.assign(r, s.r); });
      return { p: p, r: r, name: map[id] ? map[id].name : '' };
    }
    return { theme: theme, defaults: defaults, defPara: defPara, resolve: resolve };
  }

  // ---------------------------------------------------------------- document -> list of paragraphs
  function readBody(docXml, st) {
    var doc = xml(docXml), body = null;
    kids(doc.documentElement).forEach(function (e) { if (e.localName === 'body') body = e; });
    if (!body) throw new Error('bad-xml');
    var paras = [], tables = [], fields = [], tocInstr = [], tocSdt = false, revisions = false;

    function activeField() {
      var names = [];
      fields.forEach(function (f) { names.push((f.instr.trim().split(/\s+/)[0] || '').toUpperCase()); });
      return names;
    }

    function paragraph(p, ctx) {
      var pPr = kid(p, 'pPr');
      var styleId = val(pPr, 'pStyle') || st.defPara;
      var style = st.resolve(styleId), direct = paraProps(pPr);
      var props = Object.assign({}, style.p, direct);
      var q = {
        n: paras.length + 1, style: style.name, text: '', runs: [], inTable: ctx.table > 0, inToc: ctx.toc || activeField().indexOf('TOC') >= 0,
        numbered: props.numId !== undefined && props.numId !== '0', jc: props.jc || '', sectionBreak: !!kid(pPr, 'sectPr'),
        pageBreak: !!props.breakBefore, directBreakBefore: !!direct.breakBefore, object: false, lineBreaks: 0, crossRefField: false, seq: false
      };
      var level = props.outline;
      var m = /^heading (\d)$/.exec(style.name);
      if (level === undefined && m) level = +m[1] - 1;
      q.level = level !== undefined && level < 9 ? level + 1 : 0;
      if (/^(toc ?\d|table of figures)/.test(style.name)) q.inToc = true;

      function run(r, linkToc) {
        var rPr = kid(r, 'rPr'), rs = val(rPr, 'rStyle');
        var fmt = Object.assign({}, st.defaults, style.r, rs ? st.resolve(rs).r : {}, runProps(rPr, st.theme));
        var t = '';
        var parts = [];
        kids(r).forEach(function (e) {
          if (e.localName === 'AlternateContent') { q.object = true; return; }
          parts.push(e);
        });
        parts.forEach(function (e) {
          var n = e.localName;
          if (n === 'fldChar') {
            var type = attr(e, 'fldCharType');
            if (type === 'begin') fields.push({ instr: '' });
            else if (type === 'end') fields.pop();
            else if (type === 'separate' && fields.length) noteField(fields[fields.length - 1].instr, q);
          } else if (n === 'instrText') {
            if (fields.length) fields[fields.length - 1].instr += e.textContent;
          } else if (n === 't') t += e.textContent;
          else if (n === 'tab') t += '\t';
          else if (n === 'noBreakHyphen') t += '-';
          else if (n === 'br' || n === 'cr') {
            if (attr(e, 'type') === 'page' || attr(e, 'type') === 'column') q.pageBreak = true;
            else { t += '\n'; q.lineBreaks++; }
          } else if (n === 'drawing' || n === 'pict' || n === 'object' || n === 'sym' || n === 'footnoteReference') q.object = true;
        });
        if (!t) return;
        var active = activeField();
        if (active.indexOf('TOC') >= 0) q.inToc = true;
        q.text += t;
        q.runs.push({ text: t, font: fmt.font, size: fmt.size, bold: !!fmt.bold, field: active.length > 0 || linkToc });
      }

      function noteField(instr, target) {
        var name = (instr.trim().split(/\s+/)[0] || '').toUpperCase();
        if (name === 'TOC') { tocInstr.push(instr); target.inToc = true; }
        if (name === 'REF' || name === 'PAGEREF') target.crossRefField = true;
        if (name === 'SEQ') target.seq = true;
      }

      (function walk(e, inField) {
        kids(e).forEach(function (c) {
          var n = c.localName;
          if (n === 'r') run(c, inField);
          else if (n === 'fldSimple') {
            var instr = attr(c, 'instr') || '';
            noteField(instr, q);
            walk(c, true);
          } else if (n === 'del' || n === 'moveFrom') revisions = true;
          else if (n === 'ins' || n === 'moveTo') { revisions = true; walk(c, inField); }
          else if (n === 'hyperlink' || n === 'smartTag' || n === 'sdt' || n === 'sdtContent') walk(c, inField);
          else if (n === 'oMath' || n === 'oMathPara') q.object = true;
        });
      })(p, false);
      paras.push(q);
    }

    (function blocks(e, ctx) {
      kids(e).forEach(function (c) {
        var n = c.localName;
        if (n === 'p') paragraph(c, ctx);
        else if (n === 'tbl') {
          var rows = [];
          (function findRows(x) { kids(x).forEach(function (y) { if (y.localName === 'tr') rows.push(y); else if (y.localName === 'sdt' || y.localName === 'sdtContent') findRows(y); }); })(c);
          if (rows.length && !ctx.table) {
            var cells = kids(rows[0], 'tc'), trPr = kid(rows[0], 'trPr');
            var head = cells.map(function (tc) {
              return Array.prototype.map.call(tc.getElementsByTagName('*'), function (x) { return x.localName === 't' ? x.textContent : ''; }).join('');
            }).join(' | ');
            tables.push({ at: paras.length + 1, rows: rows.length, cols: cells.length, header: !!(trPr && onOff(trPr, 'tblHeader')), head: head });
          }
          rows.forEach(function (tr) { kids(tr, 'tc').forEach(function (tc) { blocks(tc, { table: ctx.table + 1, toc: ctx.toc }); }); });
        } else if (n === 'sdt') {
          var gallery = c.getElementsByTagName('*'), isToc = false;
          for (var i = 0; i < gallery.length; i++) if (gallery[i].localName === 'docPartGallery' && /table of contents/i.test(attr(gallery[i], 'val') || '')) isToc = true;
          if (isToc) tocSdt = true;
          blocks(kid(c, 'sdtContent') || c, { table: ctx.table, toc: ctx.toc || isToc });
        } else if (n === 'sdtContent' || n === 'customXml' || n === 'ins') blocks(c, ctx);
      });
    })(body, { table: 0, toc: false });

    return { paras: paras, tables: tables, tocInstr: tocInstr, tocSdt: tocSdt, revisions: revisions };
  }

  // ---------------------------------------------------------------- rules
  var CHECKS = [
    { id: 'no-toc', group: 1, title: 'No automatic table of contents',
      why: 'A contents list typed by hand never updates, and readers of a long manual cannot jump to a section.',
      steps: ['Fix the headings listed below first, so every section uses Heading 1, 2 or 3.', 'Delete any hand-typed contents list.', 'Click where the contents should go, then References > Table of Contents > Automatic Table 1.'] },
    { id: 'typed-toc', group: 1, title: 'Contents list typed by hand',
      why: 'These lines look like a table of contents, but their titles and page numbers are plain text.',
      steps: ['Select the typed lines and delete them.', 'References > Table of Contents > Automatic Table 1.'] },
    { id: 'fake-heading', group: 1, title: 'Likely heading made by hand',
      why: 'It looks like a title (bold or large) but has no heading style, so Word leaves it out of the table of contents and the Navigation pane.',
      steps: ['Click inside the paragraph.', 'Home > Styles > Heading 1, 2 or 3 (Ctrl+Alt+1, 2 or 3 on Windows).', 'To keep your look: format one heading as you like, then right-click the style > Update Heading 1 to Match Selection.'] },
    { id: 'toc-missing', group: 1, title: 'Heading not in the current table of contents',
      why: 'The contents list saved in the file does not contain this heading. It is usually out of date.',
      steps: ['Right-click the table of contents > Update Field.', 'Choose "Update entire table", not "Update page numbers only".', 'If it is still missing, check that its level is inside the range the contents list shows.'] },
    { id: 'toc-stale', group: 1, title: 'Contents entry with no matching heading',
      why: 'The contents list shows a title that no heading has now. The heading was renamed or removed, or lost its style.',
      steps: ['Find the section. If its title has no heading style, apply one.', 'Right-click the table of contents > Update Field > Update entire table.'] },
    { id: 'toc-depth', group: 1, title: 'Heading level deeper than the contents list shows',
      why: 'The table of contents field is limited to certain levels, so this heading never appears in it.',
      steps: ['Either raise the heading to a level the list shows,', 'or References > Table of Contents > Custom Table of Contents, and increase "Show levels".'] },
    { id: 'long-heading', group: 1, title: 'Body text using a heading style',
      why: 'The whole paragraph will be copied into the table of contents.',
      steps: ['Click inside the paragraph.', 'Home > Styles > Normal.', 'If only its first words are the title, press Enter after them and give that line the heading style.'] },
    { id: 'empty-heading', group: 1, title: 'Empty line with a heading style',
      why: 'It can create a blank entry in the table of contents or a number with no title.',
      steps: ['Turn on marks with Ctrl+Shift+8.', 'Click the empty heading line and delete it, or set it to Normal.'] },
    { id: 'level-jump', group: 1, title: 'Heading level skipped',
      why: 'Going from level 1 straight to level 3 makes the outline and the numbering confusing.',
      steps: ['Click the heading.', 'Apply the heading style one level up (on Windows, Alt+Shift+Left arrow does the same).'] },
    { id: 'typed-heading-number', group: 2, title: 'Heading number typed by hand',
      why: 'When you add or move a section, typed numbers do not renumber.',
      steps: ['Delete the typed number and the space after it.', 'Click a Heading 1 > Home > Multilevel List > pick a list that shows "Heading 1" next to its levels.', 'Do this once; all headings of each level number themselves.'] },
    { id: 'typed-list', group: 2, title: 'List number or bullet typed by hand',
      why: 'Word does not know this is a list: it will not renumber, and wrapped lines will not align.',
      steps: ['Delete the typed number or bullet and the space or tab after it.', 'With the paragraphs selected, use Home > Numbering or Home > Bullets (or the List Number / List Bullet styles).'] },
    { id: 'number-order', group: 2, title: 'Typed heading numbers out of order',
      why: 'The number does not follow the previous one at the same level: something was added, moved or removed.',
      steps: ['Replace all typed heading numbers with a multilevel list (see "Heading number typed by hand").', 'Check any text that refers to the old number.'] },
    { id: 'typed-reference', group: 2, title: 'Section or table number typed in the text',
      why: '"See section 4.2" stays 4.2 after the sections are renumbered.',
      steps: ['Number the headings automatically first.', 'Delete the typed number, then References > Cross-reference, choose the item and insert.', 'Before printing: select all (Ctrl+A) and press F9.'] },
    { id: 'typed-caption', group: 2, title: 'Table or figure caption typed by hand',
      why: 'Typed captions do not renumber and cannot be listed automatically.',
      steps: ['Delete the typed label and number.', 'References > Insert Caption, choose Table or Figure.'] },
    { id: 'table-header', group: 3, title: 'Table without a repeating header row',
      why: 'When the table runs onto a second page, readers lose the column titles.',
      steps: ['Click in the first row.', 'Table Layout tab (called Layout in some versions) > Repeat Header Rows.', 'If the table is only used to position text, you can ignore this.'] },
    { id: 'empty-run', group: 3, title: 'Space made by pressing Enter several times',
      why: 'Blank lines move when text changes, leaving headings at the bottom of a page or gaps at the top.',
      steps: ['Turn on marks with Ctrl+Shift+8 and delete the empty lines.', 'For a new page use Ctrl+Enter. For space between paragraphs use Layout > Spacing > After, set in the style.'] },
    { id: 'empty-single', group: 3, title: 'Blank lines used as paragraph spacing',
      why: 'Spacing that depends on blank lines is uneven and breaks when text moves.',
      steps: ['Right-click the Normal style > Modify > Format > Paragraph, set Spacing After (for example 6 pt).', 'Then delete the blank lines.'] },
    { id: 'broken-sentence', group: 3, title: 'Sentence cut by Enter',
      why: 'One sentence is split into two paragraphs, often after pasting from a PDF. It will not re-flow.',
      steps: ['Click at the end of the first line.', 'Press Delete to join it with the next one, then add a space if needed.'] },
    { id: 'line-break', group: 3, title: 'Manual line breaks (Shift+Enter)',
      why: 'Line breaks glue several lines into one paragraph. In headings they distort the contents list; in justified text they stretch words.',
      steps: ['Turn on marks with Ctrl+Shift+8 (a line break looks like a bent arrow).', 'Delete it, or replace it with Enter if a new paragraph is meant.'] },
    { id: 'spacing', group: 3, title: 'Spaces or tabs used to line things up',
      why: 'The alignment shifts with another font, printer or page size.',
      steps: ['Delete the extra spaces or tabs.', 'Use Home > Paragraph alignment, the ruler indents, a single tab stop, or a table.'] },
    { id: 'mixed-font', group: 3, title: 'Font or size different from the rest',
      why: 'Mixed fonts usually come from pasted text and make the manual look assembled from pieces.',
      steps: ['Select the paragraph.', 'Press Ctrl+Space to remove manual character formatting (this also removes manual bold and italic).', 'If it stays different, apply the Normal style.'] }
  ];
  var GROUPS = { 1: 'Fix first: breaks the table of contents', 2: 'Then: numbering and references', 3: 'Last: layout and consistency' };

  var RE_MULTI = /^\s*(\d{1,2}(?:\.\d{1,2}){1,3})\.?[ \t]+(?=\p{Lu})/u;
  var RE_SIMPLE = /^\s*(\d{1,2})[.)][ \t]+(?=\S)/;
  var RE_LETTER = /^\s*(\(?[a-z]\)|[a-z]\.|\(?(?:ii|iii|iv|vi|vii|viii|ix)[.)])[ \t]+(?=\S)/;
  var RE_BULLET = /^\s*[•●▪◦‣·*\-–—\uF0B7\uF0A7][ \t]+(?=\S)/;
  var RE_WORDNUM = /^\s*(section|chapter|article|part|appendix)\s+(\d{1,2}(?:\.\d{1,2})*)\b/i;

  function typedNumber(t) { var m = RE_MULTI.exec(t) || RE_SIMPLE.exec(t) || RE_LETTER.exec(t) || RE_BULLET.exec(t); return m ? m[0] : ''; }
  function headingNumber(t) {
    var m = RE_MULTI.exec(t) || RE_SIMPLE.exec(t);
    if (m) return { text: m[0], parts: m[1].split('.').map(Number), kind: 'plain' };
    m = RE_WORDNUM.exec(t);
    if (m) return { text: m[0], parts: m[2].split('.').map(Number), kind: m[1].toLowerCase() };
    return null;
  }
  function norm(s) { return s.replace(/\s+/g, ' ').trim().toLowerCase(); }
  function bare(s) { var h = headingNumber(s); return norm(h && h.kind === 'plain' ? s.slice(h.text.length) : s); }
  function cut(s, n) { s = s.replace(/\s+/g, ' ').trim(); n = n || 110; return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function words(s) { return s.trim().split(/\s+/).length; }
  function share(q, test) {
    var total = 0, yes = 0;
    q.runs.forEach(function (r) { var n = r.text.replace(/\s/g, '').length; total += n; if (test(r)) yes += n; });
    return total ? yes / total : 0;
  }
  function dominant(weights) { var best = null, top = 0; Object.keys(weights).forEach(function (k) { if (weights[k] > top) { top = weights[k]; best = k; } }); return best; }
  function tocEntry(t) {
    var parts = t.split('\t').map(function (x) { return x.trim(); }).filter(Boolean);
    if (parts.length > 1 && /^([0-9]+|[ivxl]+)$/i.test(parts[parts.length - 1])) parts.pop();
    if (parts.length > 1 && /^((section|chapter|article|part|appendix)\s+)?[\dA-Z]{1,3}([.)]\d{0,2})*[.):]?$/i.test(parts[0])) parts.shift();
    return bare(parts.join(' '));
  }

  function analyze(parts) {
    var st = readStyles(parts.styles, parts.theme);
    var d = readBody(parts.document, st);
    var paras = d.paras, found = {}, sizes = {}, fonts = {};

    paras.forEach(function (q) {
      if (q.inToc || q.inTable || q.level || /title|caption|heading/.test(q.style)) return;
      q.runs.forEach(function (r) {
        var n = r.text.replace(/\s/g, '').length;
        if (!n) return;
        sizes[r.size] = (sizes[r.size] || 0) + n;
        fonts[r.font] = (fonts[r.font] || 0) + n;
      });
    });
    var bodySize = +dominant(sizes) || st.defaults.size, bodyFont = dominant(fonts) || st.defaults.font;

    var hasToc = d.tocSdt || d.tocInstr.length > 0 || paras.some(function (q) { return /^toc ?\d/.test(q.style); });
    var section = '(before the first heading)';
    function add(id, q, text, note) {
      (found[id] = found[id] || []).push({ n: q.n, section: q.section, text: cut(text === undefined ? q.text : text), note: note || '' });
    }

    // Pass 1: typed contents lines, hand-made headings, and which section each paragraph is in.
    paras.forEach(function (q, i) {
      var t = q.text.trim();
      q.empty = !t && !q.object && !q.pageBreak && !q.sectionBreak && !q.inToc;
      q.typedToc = !q.inToc && !q.inTable && /\S.*(\.{4,}|…{2,}|\t)\s*\d{1,3}$/.test(t) && (/\.{4,}|…{2,}/.test(t) || words(t) <= 14);
    });
    paras.forEach(function (q, i) {
      // a lone "text <tab> number" line is not a contents list
      if (q.typedToc && !/\.{4,}|…{2,}/.test(q.text) && !((paras[i - 1] || {}).typedToc || (paras[i + 1] || {}).typedToc)) q.typedToc = false;
    });
    var seenHeading = false;
    paras.forEach(function (q, i) {
      var t = q.text.trim();
      var isHeading = q.level > 0 && !q.inToc && t;
      var coverLine = !seenHeading && q.n <= 8 && q.jc === 'center';
      q.fake = false;
      q.cover = coverLine;
      if (!isHeading && t && !q.inToc && !q.inTable && !q.typedToc && !coverLine && !/title|caption|header|footer|heading/.test(q.style) && !/^(table of )?contents$/i.test(t) &&
          t.length <= 90 && words(t) <= 12 && !/[.,;:!?]$/.test(t) && /\p{L}{3}/u.test(t) && t.indexOf('\n') < 0 && !/_{3,}/.test(t)) {
        var bold = share(q, function (r) { return r.bold; }) > 0.9;
        var big = share(q, function (r) { return r.size >= bodySize + 2; }) > 0.9;
        if (big || (bold && !(q.numbered && !headingNumber(t) && words(t) > 8))) q.fake = true;
      }
      if (isHeading || q.fake) { seenHeading = true; section = cut(t, 60); }
      q.section = section;
    });

    // Table of contents
    var headings = paras.filter(function (q) { return q.level && !q.inToc && !q.inTable && q.text.trim(); });
    var typed = paras.filter(function (q) { return q.typedToc; });
    typed.forEach(function (q) { add('typed-toc', q); });
    if (!hasToc && paras.filter(function (q) { return q.text.trim(); }).length >= 8) {
      add('no-toc', { n: 0, section: 'Whole document' }, 'No table of contents field was found.', headings.length ? headings.length + ' paragraphs use a heading style and would appear in one.' : 'No paragraph uses a heading style yet, so a new contents list would be empty.');
    }
    var range = [1, 9], custom = false, hasRange = false;
    d.tocInstr.forEach(function (instr) {
      var m = /\\o\s+"?(\d)\s*-\s*(\d)"?/.exec(instr);
      if (m) { range = [+m[1], +m[2]]; hasRange = true; }
      if (/\\t\s/.test(instr)) custom = true;
      if (/\\c\s|\\a\s/.test(instr) && !/\\o/.test(instr)) custom = true;
    });
    var entries = paras.filter(function (q) { return q.inToc && !/^table of figures/.test(q.style) && q.text.trim() && (/\t/.test(q.text) || /^toc ?\d/.test(q.style)); });
    if (hasToc) {
      var listed = {};
      entries.forEach(function (q) { listed[tocEntry(q.text)] = true; });
      var headingNames = {};
      headings.forEach(function (q) { headingNames[bare(q.text)] = true; });
      headings.forEach(function (q) {
        if (hasRange && (q.level < range[0] || q.level > range[1])) {
          if (!custom) add('toc-depth', q, q.text, 'Level ' + q.level + '; the list shows levels ' + range[0] + ' to ' + range[1] + '.');
        } else if (!listed[bare(q.text)]) add('toc-missing', q);
      });
      if (!custom) entries.forEach(function (q) { var k = tocEntry(q.text); if (k && !headingNames[k]) add('toc-stale', q, q.text.split('\t').slice(0, -1).join(' ') || q.text); });
    }

    // Headings
    var prevLevel = 0, seq = {};
    paras.forEach(function (q) {
      if (q.inToc) return;
      var t = q.text.trim();
      if (q.level && !q.inTable) {
        if (!t) { if (!q.object) add('empty-heading', q, '(empty heading line, level ' + q.level + ')'); return; }
        if (t.length > 160 || words(t) > 25) add('long-heading', q);
        if (prevLevel && q.level > prevLevel + 1) add('level-jump', q, t, 'Level ' + q.level + ' right after level ' + prevLevel + '.');
        prevLevel = q.level;
      }
      if (q.fake) add('fake-heading', q);
      var h = (q.level || q.fake) && !q.inTable ? headingNumber(t) : null;
      if (h) {
        if (!q.numbered) add('typed-heading-number', q);
        var key = q.level + ':' + h.kind + ':' + h.parts.length + ':' + h.parts.slice(0, -1).join('.'), last = h.parts[h.parts.length - 1];
        if (seq[key] !== undefined && last !== seq[key] + 1 && last !== 1) add('number-order', q, t, 'Previous number at this level ended in ' + seq[key] + '.');
        seq[key] = last;
      } else if (!q.level && !q.fake && !q.typedToc && typedNumber(q.text) && !q.numbered) add('typed-list', q);
    });

    // Text-level checks
    paras.forEach(function (q) {
      if (q.inToc || q.typedToc) return;
      var t = q.text.trim();
      if (!t) return;
      if (!q.level && !q.fake) {
        var plain = q.runs.filter(function (r) { return !r.field; }).map(function (r) { return r.text; }).join('');
        var m = /\b(see|refer to|as per|described in|listed in|shown in|in|under)\s+(section|chapter|table|figure|appendix|clause)\s+(\d{1,2}(\.\d{1,2})*)/i.exec(plain);
        if (m) add('typed-reference', q, t, 'Typed: "' + m[0] + '"');
      }
      if (/^(table|figure)\s+\d+\s*([.:\-–—]|$)/i.test(t) && !q.seq && t.length <= 120) add('typed-caption', q);
      if (q.lineBreaks && !q.inTable && (q.level || q.lineBreaks >= 2 || q.jc === 'both')) add('line-break', q, q.text.replace(/\n/g, ' ↵ '), q.lineBreaks + ' line break(s).');
      var body = q.text.slice(typedNumber(q.text).length);
      if (!q.inTable && (/\S {3,}\S/.test(body) || /\t{2,}/.test(body) || /^ {3,}\S/.test(q.text))) add('spacing', q, q.text.replace(/\t/g, ' → ').replace(/ {3,}/g, ' ··· '));
      if (!q.level && !q.fake && !q.cover && !/title|caption|heading/.test(q.style)) {
        var odd = {};
        var total = 0, off = 0;
        q.runs.forEach(function (r) {
          var n = r.text.replace(/\s/g, '').length;
          total += n;
          if (!n) return;
          if (r.font !== bodyFont || (!q.inTable && Math.abs(r.size - bodySize) >= 1)) { off += n; odd[r.font + ' ' + r.size + ' pt'] = 1; }
        });
        if (off >= 8 && off / total > 0.15) add('mixed-font', q, t, 'Uses ' + Object.keys(odd).slice(0, 3).join(', ') + '; most of the text is ' + bodyFont + ' ' + bodySize + ' pt.');
      }
    });

    // Blank lines and cut sentences
    var run = [], singles = [];
    function closeRun() {
      if (run.length >= 2) {
        var before = paras.slice(0, run[0].n - 1).reverse().filter(function (q) { return q.text.trim(); })[0];
        add('empty-run', run[0], before ? 'After: "' + cut(before.text, 70) + '"' : 'At the start of the document', run.length + ' blank lines in a row.');
      } else if (run.length === 1) singles.push(run[0]);
      run = [];
    }
    paras.forEach(function (q) { if (q.empty && !q.inTable && !q.level) run.push(q); else closeRun(); });
    closeRun();
    if (singles.length >= 5) {
      add('empty-single', singles[0], singles.length + ' single blank lines between paragraphs.', 'First one at paragraph ' + singles[0].n + '.');
    }
    for (var i = 0; i + 1 < paras.length; i++) {
      var a = paras[i], b = paras[i + 1];
      if (a.inTable || b.inTable || a.inToc || a.level || b.level || a.fake || a.numbered || b.numbered) continue;
      var end = a.text.replace(/\s+$/, '');
      if (end.length >= 45 && /[\p{Ll},]$/u.test(end) && /^\p{Ll}/u.test(b.text) && !typedNumber(b.text)) add('broken-sentence', a, '…' + end.slice(-60) + ' ⏎ ' + cut(b.text, 45));
    }

    d.tables.forEach(function (tb) {
      if (tb.header || tb.rows < 3 || tb.cols < 2) return;
      var near = paras[tb.at - 1] || paras[paras.length - 1];
      add('table-header', near || { n: tb.at, section: section }, 'Table starting with: ' + tb.head, tb.rows + ' rows.');
    });

    var checks = CHECKS.filter(function (c) { return found[c.id]; }).map(function (c) {
      return { id: c.id, group: c.group, title: c.title, why: c.why, steps: c.steps, items: found[c.id] };
    });
    var notes = [];
    if (d.revisions) notes.push('The file has tracked changes. The check reads the text as if they were accepted. Accept or reject them before you publish the manual.');
    return {
      checks: checks, notes: notes,
      total: checks.reduce(function (s, c) { return s + c.items.length; }, 0),
      outline: headings.map(function (q) { return { level: q.level, text: cut(q.text, 90) }; }),
      stats: { paragraphs: paras.length, headings: headings.length, tables: d.tables.length, toc: hasToc, bodyFont: bodyFont, bodySize: bodySize }
    };
  }

  window.Checker = { readDocx: readDocx, analyze: analyze, CHECKS: CHECKS, GROUPS: GROUPS };
})();
