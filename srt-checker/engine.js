/* SRT comparison engine. Runs entirely in the browser. All times are in milliseconds. */
(function () {
  'use strict';
  var DEF = { cps: 17, cpl: 42, lines: 2, minDur: 833, maxDur: 7000, gap: 83, tol: 500 };
  var UNIVERSAL = /^(ok|okay|no|ah|oh|eh|mm|mmm|hmm|wow|ha|haha)$/;
  var ENGLISH = /^(the|and|you|is|are|this|that|with|what|your|have|we're|it's|of|to|for|my|how|they)$/;
  var WEAK = /(^|\s)(el|la|los|las|un|una|unos|unas|de|del|a|al|en|con|por|para|y|o|que|su|sus|mi|mis|tu|tus|se|no|lo|le)$/i;
  var TIME = /^\s*(\d{1,3}):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(\d{1,3}):(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;

  function ms(h, m, s, f) { return ((+h * 60 + +m) * 60 + +s) * 1000 + +(f + '00').slice(0, 3); }
  function stamp(t) {
    function p(n, w) { return ('000' + n).slice(-w); }
    var h = Math.floor(t / 3600000);
    return (h > 99 ? String(h) : p(h, 2)) + ':' + p(Math.floor(t / 60000) % 60, 2) + ':' + p(Math.floor(t / 1000) % 60, 2) + ',' + p(t % 1000, 3);
  }
  function parse(text) {
    var L = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/), at = [], bad = [], cues = [];
    L.forEach(function (l, i) { if (TIME.test(l)) at.push(i); else if (l.indexOf('-->') >= 0) bad.push(i + 1); });
    function isIndex(i, prevNum) {
      if (i < 0 || !/^\s*\d+\s*$/.test(L[i])) return false;
      return i === 0 || !L[i - 1].trim() || +L[i] === prevNum + 1;
    }
    var prev = 0;
    at.forEach(function (i, k) {
      var m = TIME.exec(L[i]), num = null, end = k + 1 < at.length ? at[k + 1] : L.length;
      if (isIndex(i - 1, prev)) num = +L[i - 1];
      if (k + 1 < at.length && isIndex(end - 1, num === null ? prev + 1 : num)) end--;
      var body = L.slice(i + 1, end).map(function (x) { return x.trim(); }).filter(function (x) { return x && x.indexOf('-->') < 0; });
      prev = num === null ? prev + 1 : num;
      cues.push({ pos: k + 1, num: num, start: ms(m[1], m[2], m[3], m[4]), end: ms(m[5], m[6], m[7], m[8]), lines: body });
    });
    return { cues: cues, bad: bad };
  }
  function vis(l) { return l.replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim(); }
  function plain(c) { return c.lines.map(vis).join(' ').replace(/\s+/g, ' ').trim(); }
  function chars(c) { return c.lines.reduce(function (a, l) { return a + Array.from(vis(l).normalize('NFC')).length; }, 0); }
  function cpsOf(c) { return c.end > c.start ? chars(c) / ((c.end - c.start) / 1000) : 0; }
  function words(s) { return s.toLowerCase().replace(/[’]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) || []; }
  function numbers(s) {
    s = s.replace(/(^|[^\d.,])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?!\d)/g, function (_, a, b) { return a + b.replace(/\D/g, ''); });
    return (s.match(/\d+(?:[.,:]\d+)*/g) || []).map(function (n) {
      return /^\d{1,3}([.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, '') : n.replace(/,/g, '.');
    }).sort();
  }

  /* A constant shift of the whole translated file (for example an added intro). */
  function findOffset(O, T, tol) {
    var bins = new Map();
    T.forEach(function (t, j) {
      var seen = {};
      for (var i = Math.max(0, j - 30); i < Math.min(O.length, j + 31); i++) {
        var d = t.start - O[i].start, b = Math.round(d / 100);
        if (seen[b]) continue;
        seen[b] = 1;
        if (!bins.has(b)) bins.set(b, []);
        bins.get(b).push(d);
      }
    });
    function around(b) { return [b - 1, b, b + 1].reduce(function (a, k) { return a.concat(bins.get(k) || []); }, []); }
    var best = [];
    Array.from(bins.keys()).sort(function (a, b) { return Math.abs(a) - Math.abs(b) || a - b; }).forEach(function (b) {
      var a = around(b); if (a.length > best.length) best = a;
    });
    if (best.length < 3 || best.length < 0.4 * Math.min(O.length, T.length) || around(0).length >= 0.8 * best.length) return 0;
    best.sort(function (a, b) { return a - b; });
    var med = best[Math.floor(best.length / 2)];
    return Math.abs(med) > tol ? med : 0;
  }
  function overlap(a, b, off) { return Math.min(a.end, b.end - off) - Math.max(a.start, b.start - off); }

  /* Order-preserving alignment by time, then merged or split cues are attached to their neighbour. */
  function align(O, T, off) {
    var n = O.length, m = T.length, W = m + 1, SKIP = 0.55, back = new Uint8Array((n + 1) * W);
    var prev = new Float64Array(W), cur = new Float64Array(W), i, j;
    for (j = 1; j <= m; j++) { prev[j] = j * SKIP; back[j] = 3; }
    for (i = 1; i <= n; i++) {
      cur[0] = i * SKIP; back[i * W] = 2;
      for (j = 1; j <= m; j++) {
        var best = prev[j] + SKIP, how = 2, o = O[i - 1], t = T[j - 1], ov = overlap(o, t, off);
        if (cur[j - 1] + SKIP < best) { best = cur[j - 1] + SKIP; how = 3; }
        if (ov > 0 || Math.abs(t.start - off - o.start) < 1000) {
          var uni = Math.max(o.end, t.end - off) - Math.min(o.start, t.start - off);
          var c = prev[j - 1] + 0.9 * (1 - Math.max(0, ov) / (uni || 1));
          if (c <= best) { best = c; how = 1; }
        }
        cur[j] = best; back[i * W + j] = how;
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    var mo = new Array(n), mt = new Array(m);
    i = n; j = m;
    while (i > 0 || j > 0) {
      var h = back[i * W + j];
      if (h === 1) { mo[i - 1] = j - 1; mt[j - 1] = i - 1; i--; j--; } else if (h === 2) i--; else j--;
    }
    var parent = [];
    function find(x) { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; }
    for (i = 0; i < n + m; i++) parent[i] = i;
    function join(a, b) { parent[find(a)] = find(b); }
    var linked = new Array(n + m);
    for (i = 0; i < n; i++) if (mo[i] !== undefined) { join(i, n + mo[i]); linked[i] = linked[n + mo[i]] = true; }
    function attach(list, others, match, isO) {
      list.forEach(function (c, a) {
        if (match[a] !== undefined) return;
        var hit = -1, top = 0;
        /* search around the nearest matched neighbour */
        others.forEach(function (d, b) {
          var ov = isO ? overlap(c, d, off) : overlap(d, c, off);
          if (ov > top) { top = ov; hit = b; }
        });
        if (hit >= 0 && top >= 0.5 * (c.end - c.start)) {
          var x = isO ? a : n + a, y = isO ? n + hit : hit;
          join(x, y); linked[x] = linked[y] = true;
        }
      });
    }
    attach(O, T, mo, true); attach(T, O, mt, false);
    var groups = new Map(), missing = [], extra = [];
    for (i = 0; i < n + m; i++) {
      if (!linked[i]) { if (i < n) missing.push(i); else extra.push(i - n); continue; }
      var r = find(i);
      if (!groups.has(r)) groups.set(r, { o: [], t: [] });
      if (i < n) groups.get(r).o.push(i); else groups.get(r).t.push(i - n);
    }
    return { groups: Array.from(groups.values()), missing: missing, extra: extra };
  }

  function options(o) { var r = {}; Object.keys(DEF).forEach(function (k) { r[k] = o && isFinite(o[k]) ? +o[k] : DEF[k]; }); return r; }

  function check(origText, transText, opt) {
    var p = options(opt), P = parse(transText), T = P.cues, PO = parse(origText || ''), O = PO.cues;
    var issues = [], info = { orig: O.length, trans: T.length, offset: 0, matched: 0, compared: O.length > 0 };
    function add(sev, type, msg, o, t) {
      issues.push({
        sev: sev, type: type, msg: msg, o: o ? o.pos : '', t: t ? t.pos : '',
        at: stamp((t || o || { start: 0 }).start), when: (t || o) ? (t || o).start : -1,
        orig: o ? o.lines.join(' / ') : '', trans: t ? t.lines.join(' / ') : ''
      });
    }
    PO.bad.forEach(function (l) { add('error', 'Broken timecode', 'Original file, line ' + l + ': this timecode cannot be read.'); });
    P.bad.forEach(function (l) { add('error', 'Broken timecode', 'Translated file, line ' + l + ': this timecode cannot be read.'); });
    if (/\uFFFD/.test(transText)) add('error', 'Damaged characters', 'The translated file contains the replacement character. Accented letters were probably lost. Export it again as UTF-8.');

    var mate = [];
    if (O.length && T.length) {
      var off = findOffset(O, T, p.tol), A = align(O, T, off);
      info.offset = off;
      if (off) add('warning', 'Whole file shifted', 'The translated file runs ' + (Math.abs(off) / 1000).toFixed(1) + ' s ' + (off > 0 ? 'later' : 'earlier') + ' than the original. This is fine only if the video itself changed.');
      A.missing.forEach(function (i) { add('error', 'Missing cue', 'This line of the original has no translation at that time.', O[i], null); });
      A.extra.forEach(function (j) { add('check', 'Extra cue', 'No original line at this time. Confirm it is intended.', null, T[j]); });
      A.groups.forEach(function (g) {
        var go = g.o.map(function (i) { return O[i]; }), gt = g.t.map(function (j) { return T[j]; }), o = go[0], t = gt[0];
        var both = {
          o: { pos: go.map(function (c) { return c.pos; }).join('+'), start: o.start, lines: [].concat.apply([], go.map(function (c) { return c.lines; })) },
          t: { pos: gt.map(function (c) { return c.pos; }).join('+'), start: t.start, lines: [].concat.apply([], gt.map(function (c) { return c.lines; })) }
        };
        info.matched += go.length;
        gt.forEach(function (c) { mate[c.pos] = { o: both.o, one: go.length === 1 && gt.length === 1 ? o : null }; });
        if (go.length > 1) add('check', 'Merged cues', go.length + ' original cues are covered by ' + gt.length + ' translated cue(s). Check that nothing was dropped.', both.o, both.t);
        else if (gt.length > 1) add('check', 'Split cue', 'One original cue became ' + gt.length + ' cues.', both.o, both.t);
        var ds = t.start - off - o.start, de = gt[gt.length - 1].end - off - go[go.length - 1].end;
        if (Math.abs(ds) > p.tol || Math.abs(de) > p.tol) add('warning', 'Timing moved', 'Start moved ' + signed(ds) + ', end moved ' + signed(de) + ' compared with the original.', both.o, both.t);
        var so = both.o.lines.map(vis).join(' '), st = both.t.lines.map(vis).join(' ');
        if (!st.trim()) return;
        var no = numbers(so), nt = numbers(st);
        if (no.join('|') !== nt.join('|')) add(no.length && nt.length ? 'error' : 'check', 'Numbers differ', 'Original has [' + no.join(', ') + '], translation has [' + nt.join(', ') + ']. A number written as a word can be correct.', both.o, both.t);
        if (so.length >= 25 && st.length < 0.4 * so.length) add('check', 'Much shorter', 'The translation is less than 40% of the original length. Something may be cut off.', both.o, both.t);
        gt.forEach(function (c) {
          var ct = words(plain(c)), key = ct.join(' ');
          if (!/\p{L}/u.test(key) || ct.every(function (w) { return UNIVERSAL.test(w); })) return;
          var same = go.some(function (x) { return words(plain(x)).join(' ') === key; }) || words(so).join(' ') === key;
          if (same) {
            var names = plain(c).split(' ').every(function (w) { return !/^[^\p{L}]*\p{Ll}/u.test(w); });
            if (ct.length > 1 && !names) add('error', 'Not translated', 'Same text as the original.', both.o, c);
            else add('check', 'Same as original', 'Fine if it is a name or a brand. Otherwise it was not translated.', both.o, c);
          } else if (ct.filter(function (w) { return ENGLISH.test(w); }).length >= 2) {
            add('check', 'English left in', 'This line still contains several English words.', both.o, c);
          }
        });
      });
    }

    var openQ = 0, openE = 0, badNum = 0, order = 0;
    T.forEach(function (c, k) {
      var next = T[k + 1], o = mate[c.pos] ? mate[c.pos].o : null, dur = c.end - c.start, text = plain(c);
      function a(sev, type, msg) { add(sev, type, msg, o, c); }
      if (!text) a('error', 'Empty cue', 'This cue has no text.');
      if (dur <= 0) a('error', 'Bad timing', 'The end time is not after the start time.');
      else {
        if (cpsOf(c) > p.cps + 1e-9) a('warning', 'Too fast to read', cpsOf(c).toFixed(1) + ' characters per second (limit ' + p.cps + ').');
        if (dur < p.minDur) a('warning', 'Too short on screen', (dur / 1000).toFixed(2) + ' s (minimum ' + (p.minDur / 1000).toFixed(2) + ' s).');
        if (dur > p.maxDur) a('warning', 'Too long on screen', (dur / 1000).toFixed(1) + ' s (maximum ' + (p.maxDur / 1000) + ' s).');
      }
      var longest = Math.max.apply(null, [0].concat(c.lines.map(function (l) { return Array.from(vis(l).normalize('NFC')).length; })));
      if (longest > p.cpl) a('warning', 'Line too long', longest + ' characters in one line (limit ' + p.cpl + ').');
      if (c.lines.length > p.lines) a('warning', 'Too many lines', c.lines.length + ' lines (limit ' + p.lines + ').');
      if (c.lines.slice(0, -1).some(function (l) { return WEAK.test(vis(l)); })) a('check', 'Awkward line break', 'A line ends with an article, preposition or similar short word.');
      if (next) {
        if (next.start < c.start) order++;
        else if (next.start < c.end) a('error', 'Overlap', 'Still on screen when the next cue starts (' + ((c.end - next.start) / 1000).toFixed(2) + ' s).');
        else if (next.start - c.end < p.gap) a('check', 'Very small gap', (next.start - c.end) + ' ms before the next cue (minimum ' + p.gap + ' ms).');
      }
      if (c.num !== k + 1) badNum++;
      var missingMark = '';
      (text.match(/[¿?¡!]/g) || []).forEach(function (ch) {
        if (ch === '¿') openQ++; else if (ch === '¡') openE++;
        else if (ch === '?') { if (openQ) openQ--; else if (!/\?\?|!\?/.test(text)) missingMark = '¿'; }
        else { if (openE) openE--; else if (!/!!|\?!/.test(text)) missingMark = '¡'; }
      });
      if (missingMark) a('warning', 'Missing ' + missingMark, 'Spanish needs the opening mark ' + missingMark + ' where the question or exclamation starts.');
    });
    if (badNum) add('warning', 'Numbering', badNum + ' cue number(s) are missing or out of sequence. "Download fixed SRT" renumbers them.');
    if (order) add('error', 'Out of order', order + ' cue(s) start before the previous one. "Download fixed SRT" sorts them.');
    issues.sort(function (a, b) { return a.when - b.when; });
    var count = { error: 0, warning: 0, check: 0 };
    issues.forEach(function (x) { count[x.sev]++; });
    return { issues: issues, count: count, info: info, cues: T, mate: mate, opt: p };
  }
  function signed(v) { return (v >= 0 ? '+' : '-') + (Math.abs(v) / 1000).toFixed(2) + ' s'; }

  function wrap(lines, p) {
    if (lines.some(function (l) { return /^[-–—]/.test(vis(l)); })) return lines;
    var words_ = lines.join(' ').match(/(?:<[^>]*>|\{[^}]*\}|[^\s<{])+|[<{]/g) || [];
    function len(a) { return Array.from(vis(a.join(' ')).normalize('NFC')).length; }
    if (len(words_) <= p.cpl) return [words_.join(' ')];
    if (p.lines < 2) return lines;
    var best = null, score = 1e9;
    for (var k = 1; k < words_.length; k++) {
      var a = words_.slice(0, k), b = words_.slice(k), x = len(a), y = len(b);
      if (x > p.cpl || y > p.cpl) continue;
      var s = Math.abs(x - y) - (/[.,;:?!]$/.test(vis(a.join(' '))) ? 15 : 0) + (WEAK.test(vis(a.join(' '))) ? 20 : 0);
      if (s < score) { score = s; best = [a.join(' '), b.join(' ')]; }
    }
    return best || lines;
  }

  /* Mechanical fixes only: order, numbering, line wrapping, timing inside free space. Words are never changed. */
  function fix(res, restore) {
    var p = res.opt;
    var c = res.cues.map(function (x) {
      var m = res.mate[x.pos], y = { start: x.start, end: x.end, lines: x.lines.slice() };
      if (restore && m && m.one) { y.start = m.one.start + res.info.offset; y.end = m.one.end + res.info.offset; }
      return y;
    }).sort(function (a, b) { return a.start - b.start; });
    c.forEach(function (x, k) {
      var long = x.lines.length > p.lines || x.lines.some(function (l) { return Array.from(vis(l).normalize('NFC')).length > p.cpl; });
      if (long) x.lines = wrap(x.lines, p);
      var limit = k + 1 < c.length ? c[k + 1].start - p.gap : Infinity;
      if (x.end > limit && limit > x.start + 200) x.end = limit;
      var need = Math.max(p.minDur, Math.ceil(chars(x) / p.cps * 1000));
      x.end = Math.max(x.end, Math.min(x.start + Math.min(need, p.maxDur), limit));
    });
    return c.map(function (x, k) { return (k + 1) + '\r\n' + stamp(x.start) + ' --> ' + stamp(x.end) + '\r\n' + x.lines.join('\r\n') + '\r\n'; }).join('\r\n');
  }

  function report(res, names) {
    var r = ['SUBTITLE CHECK REPORT', 'Original: ' + (names.orig || '(not provided)'), 'Translation: ' + (names.trans || '(pasted text)'),
      'Cues: ' + (res.info.compared ? res.info.orig + ' original, ' : '') + res.info.trans + ' translated',
      'Found: ' + res.count.error + ' errors, ' + res.count.warning + ' warnings, ' + res.count.check + ' to check',
      'Limits used: ' + res.opt.cps + ' characters per second, ' + res.opt.cpl + ' per line, ' + res.opt.lines + ' lines, ' + (res.opt.minDur / 1000) + ' to ' + (res.opt.maxDur / 1000) + ' s on screen, timing tolerance ' + res.opt.tol + ' ms.',
      'Errors = very likely wrong. Warnings = hard to read or timing problem. Check = a person should look.',
      'This is an automatic check. It does not judge whether the translation is accurate or natural.', ''];
    [['error', 'ERRORS'], ['warning', 'WARNINGS'], ['check', 'TO CHECK']].forEach(function (s) {
      var list = res.issues.filter(function (x) { return x.sev === s[0]; });
      if (!list.length) return;
      r.push('=== ' + s[1] + ' (' + list.length + ') ===', '');
      list.forEach(function (x) {
        r.push((x.when >= 0 ? x.at + '  ' : '') + (x.t ? 'translated cue #' + x.t : x.o ? 'original cue #' + x.o : 'file') + '  -  ' + x.type);
        r.push('  ' + x.msg);
        if (x.orig) r.push('  Original:    ' + x.orig);
        if (x.trans) r.push('  Translation: ' + x.trans);
        r.push('');
      });
    });
    return r.join('\r\n');
  }
  window.SRT = { parse: parse, check: check, fix: fix, report: report, stamp: stamp, defaults: DEF };
})();
