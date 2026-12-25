/* Order-email engine. Plain JavaScript, no DOM: the web page and the Gmail script run this same file. */
var OE = (function () {
  'use strict';

  // ---------------------------------------------------------------- text
  function normalize(t) {
    return String(t == null ? '' : t).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
      .replace(/[\u00A0\u2007\u202F]/g, ' ').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u034F]/g, '')
      .replace(/[ \t]+$/gm, '');
  }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // Literal text as a tolerant pattern: any amount of space, any digits where the sample had digits.
  function lit(s) {
    return String(s).split(/(\s+|\d+(?:[.,]\d+)*)/).map(function (p) {
      if (!p) return '';
      if (/^\s+$/.test(p)) return '\\s*';
      if (/^\d/.test(p)) return '\\d+(?:[.,]\\d+)*';
      return esc(p);
    }).join('');
  }

  // ---------------------------------------------------------------- value types
  var MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  var MN = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
  var CUR = '(?:US\\$|CA\\$|AU\\$|NZ\\$|[$€£¥]|(?:USD|EUR|GBP|CAD|AUD|NZD)\\b)';
  var CAP = {
    number: '((?:-\\s?)?(?:' + CUR + '\\s?)?-?\\d+(?:[.,\']\\d+)*(?:\\s?' + CUR + ')?)',
    date: '((?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\.?,?\\s+)?(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th)?[\\s\\-]+' + MN + ',?[\\s\\-]+\\d{4}|' + MN + '\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}))',
    text: '(.+?)'
  };
  function parseNumber(raw, decimal) {
    var s = String(raw).replace(/US\$|CA\$|AU\$|NZ\$|USD|EUR|GBP|CAD|AUD|NZD|[$€£¥\s']/gi, '');
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var dec = decimal === ',' ? ',' : '.', tho = dec === '.' ? ',' : '.';
    var d = esc(dec), t = esc(tho);
    var ok = new RegExp('^(?:\\d{1,3}(?:' + t + '\\d{3})+|\\d+)(?:' + d + '\\d+)?$');
    if (!ok.test(s)) return { ok: false, why: 'cannot read "' + raw + '" as a number with "' + dec + '" as the decimal mark' };
    var n = Number(s.split(tho).join('').replace(dec, '.'));
    return { ok: true, value: neg ? -n : n };
  }
  function parseDate(raw, order) {
    var s = String(raw).replace(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\.?,?\s+/i, ''), m, y, mo, d;
    function mon(w) { return MONTHS.indexOf(w.slice(0, 3).toLowerCase()) + 1; }
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) {
      y = +m[3]; if (y < 100) y += 2000;
      if (order === 'dmy') { d = +m[1]; mo = +m[2]; } else { mo = +m[1]; d = +m[2]; }
    } else if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-]+([A-Za-z]+)\.?,?[\s\-]+(\d{4})/))) { d = +m[1]; mo = mon(m[2]); y = +m[3]; }
    else if ((m = s.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/))) { mo = mon(m[1]); d = +m[2]; y = +m[3]; }
    else return { ok: false, why: 'cannot read "' + raw + '" as a date' };
    var f = new Date(Date.UTC(y, mo - 1, d));
    if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mo - 1 || f.getUTCDate() !== d)
      return { ok: false, why: '"' + raw + '" is not a valid date in ' + (order === 'dmy' ? 'day/month' : 'month/day') + ' order' };
    return { ok: true, value: y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d };
  }
  function convert(raw, type, tpl) {
    if (type === 'number') return parseNumber(raw, tpl.decimal);
    if (type === 'date') return parseDate(raw, tpl.dateOrder);
    return { ok: true, value: String(raw).trim() };
  }

  // ---------------------------------------------------------------- splitting a pasted batch
  var HEADER = /^(?:From|Sent|Date|To|Cc|Subject|Reply-To|Delivered-To|Message-ID):\s?/i;
  var SEPLINE = /^\s*(?:[-=_*#~]\s?){5,}\s*$/;
  function cut(lines, starts) {
    var out = [], prev = 0;
    starts.concat([lines.length]).forEach(function (s) {
      if (s > prev) out.push(lines.slice(prev, s));
      prev = Math.max(prev, s);
    });
    return out.map(function (b) { return b.join('\n').trim(); }).filter(function (b) { return /[A-Za-z0-9]/.test(b.replace(/^-+ ?Forwarded message ?-+$/gim, '')); });
  }
  function headerStarts(lines, name) {
    var re = new RegExp('^' + name + ':\\s?', 'i'), starts = [], last = -1;
    lines.forEach(function (l, i) {
      if (!re.test(l) || i <= last) return;
      var a = i, b = i;
      while (a > 0 && HEADER.test(lines[a - 1])) a--;
      while (b + 1 < lines.length && HEADER.test(lines[b + 1])) b++;
      starts.push(a); last = b;
    });
    return starts;
  }
  function splitBatch(text, mode, custom) {
    var t = normalize(text), lines = t.split('\n'), starts = [], used = mode || 'auto', i;
    if (!t.trim()) return { emails: [], used: used };
    function by(m) {
      var s = [];
      if (m === 'from' || m === 'subject') return headerStarts(lines, m === 'from' ? 'From' : 'Subject');
      lines.forEach(function (l, k) {
        if (m === 'line' && SEPLINE.test(l)) s.push(k);
        if (m === 'mbox' && /^From \S+.*\d{1,2}:\d{2}.*\d{4}/.test(l)) s.push(k);
        if (m === 'custom' && custom && l.trim().toLowerCase().indexOf(custom.trim().toLowerCase()) === 0) s.push(k);
      });
      return s;
    }
    if (used === 'auto') {
      var order = ['mbox', 'from', 'subject', 'line'];
      used = 'none';
      for (i = 0; i < order.length; i++) {
        var s = by(order[i]);
        if (order[i] === 'line') {
          var parts = cut(lines, s);
          if (s.length && parts.length > 1 && parts.every(function (p) { return p.replace(/^\s*(?:[-=_*#~]\s?){5,}\s*$/gm, '').trim().split('\n').length >= 3; })) { used = 'line'; break; }
        } else if (s.length >= 2) { used = order[i]; break; }
      }
    }
    starts = used === 'none' ? [] : by(used);
    var emails = cut(lines, starts);
    if (used === 'line') emails = emails.map(function (e) { return e.replace(/^\s*(?:[-=_*#~]\s?){5,}\s*\n/, '').trim(); }).filter(Boolean);
    return { emails: emails, used: used };
  }

  // ---------------------------------------------------------------- .eml (MIME). Input: one byte per character.
  function b64(s) {
    var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', out = [], buf = 0, bits = 0, i, v;
    for (i = 0; i < s.length; i++) {
      v = A.indexOf(s.charAt(i));
      if (v < 0) continue;
      buf = ((buf << 6) | v) & 0xffffff; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return out;
  }
  function qp(s, header) {
    if (header) s = s.replace(/_/g, ' ');
    s = s.replace(/[ \t]+$/gm, '').replace(/=\n/g, '');
    var out = [], i;
    for (i = 0; i < s.length; i++) {
      if (s.charAt(i) === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { out.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
      else out.push(s.charCodeAt(i) & 255);
    }
    return out;
  }
  function bytesOf(s) { var o = [], i; for (i = 0; i < s.length; i++) o.push(s.charCodeAt(i) & 255); return o; }
  function headersOf(block) {
    var h = {};
    block.replace(/\n[ \t]+/g, ' ').split('\n').forEach(function (l) {
      var m = l.match(/^([!-9;-~]+):\s?(.*)$/);
      if (m && !(m[1].toLowerCase() in h)) h[m[1].toLowerCase()] = m[2];
    });
    return h;
  }
  function words(s, decode) {
    // Raw 8-bit header bytes first, then the encoded words (which are pure ASCII).
    return String(s || '').replace(/[\x80-\xff]+/g, function (run) { return decode(bytesOf(run), 'utf-8'); })
      .replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, function (_, cs, enc, data) {
        return decode(enc.toLowerCase() === 'b' ? b64(data) : qp(data, true), cs);
      });
  }
  function entities(s) {
    var map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', ndash: '–', mdash: '—', euro: '€', pound: '£', yen: '¥', middot: '·', bull: '•', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', copy: '©', reg: '®', trade: '™', zwnj: '', zwj: '' };
    return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, function (all, e) {
      if (e.charAt(0) === '#') {
        var n = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
      }
      return map.hasOwnProperty(e) ? map[e] : all;
    });
  }
  function htmlToText(h) {
    var s = String(h).replace(/<!--[\s\S]*?-->/g, '').replace(/<(head|style|script|title)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/<\/t[dh]>\s*/gi, '\t').replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|table|ul|ol|blockquote)>|<hr[^>]*>/gi, '\n')
      .replace(/<(p|div|table|h[1-6])\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '');
    return entities(s).split('\n').map(function (l) { return l.replace(/[ \t]*\t[ \t]*/g, '\t').replace(/ {2,}/g, ' ').trim(); })
      .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function walk(raw, decode, found, depth) {
    var cutAt = raw.indexOf('\n\n'), head = cutAt < 0 ? raw : raw.slice(0, cutAt), body = cutAt < 0 ? '' : raw.slice(cutAt + 2);
    var h = headersOf(head), ct = h['content-type'] || 'text/plain', type = ct.split(';')[0].trim().toLowerCase();
    var bm = ct.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
    if (/^multipart\//.test(type) && bm && depth < 8) {
      var mark = '--' + (bm[1] || bm[2]), parts = ('\n' + body).split('\n' + mark);
      for (var i = 1; i < parts.length; i++) {
        if (parts[i].slice(0, 2) === '--') break;
        walk(parts[i].replace(/^[^\n]*\n/, ''), decode, found, depth + 1);
      }
      return h;
    }
    if (/attachment/i.test(h['content-disposition'] || '')) return h;
    if (type !== 'text/plain' && type !== 'text/html') return h;
    var enc = (h['content-transfer-encoding'] || '').trim().toLowerCase();
    var bytes = enc === 'base64' ? b64(body) : enc === 'quoted-printable' ? qp(body) : bytesOf(body);
    var cs = (ct.match(/charset\s*=\s*"?([^";\s]+)/i) || [])[1] || 'utf-8';
    found[type === 'text/plain' ? 'plain' : 'html'].push(decode(bytes, cs));
    return h;
  }
  function parseEml(binary, decode) {
    var raw = String(binary).replace(/\r\n?/g, '\n').replace(/^From [^\n]*\n/, '').replace(/^\n+/, '');
    var found = { plain: [], html: [] }, h = walk(raw, decode, found, 0);
    var body = found.plain.join('\n').trim();
    if (body.length < 20 && found.html.length) body = htmlToText(found.html.join('\n'));
    var out = { subject: words(h.subject, decode), from: words(h.from, decode), date: h.date || '', id: (h['message-id'] || '').trim(), body: normalize(body) };
    out.text = normalize('Subject: ' + out.subject + '\nFrom: ' + out.from + '\nDate: ' + out.date + '\n\n' + out.body).trim();
    return out;
  }

  // ---------------------------------------------------------------- learning a rule from one selection
  function lineAt(text, pos) {
    var a = text.lastIndexOf('\n', pos - 1) + 1, b = text.indexOf('\n', pos);
    if (b < 0) b = text.length;
    return { start: a, end: b, text: text.slice(a, b), index: text.slice(0, a).split('\n').length - 1 };
  }
  // Turns a highlighted value into {line, col, len} of the sample, trimmed to one line.
  function locate(text, start, end) {
    while (start < end && /\s/.test(text.charAt(start))) start++;
    while (end > start && /\s/.test(text.charAt(end - 1))) end--;
    if (end <= start) return { error: 'Highlight the value first, then tap the field button.' };
    if (text.slice(start, end).indexOf('\n') > -1) return { error: 'Highlight a value on one line only.' };
    var L = lineAt(text, start);
    return { line: L.index, col: start - L.start, len: end - start };
  }
  function delimiter(after) {
    var m = after.match(/^\s*([^\sA-Za-z0-9]{1,3}|[A-Za-z0-9]+[^\sA-Za-z0-9]?|\S+)/);
    return m ? m[1] : '';
  }
  function tail(before) {
    var parts = before.match(/\S+\s*/g) || [], k = Math.max(0, parts.length - 3);
    while (k > 0 && !/[A-Za-z]/.test(parts.slice(k).join(''))) k--;
    return parts.slice(k).join('');
  }
  function orderRegexes(r) {
    var cap = CAP[r.type] || CAP.text, stop = '\\s*$';
    if (r.type === 'text' && r.after && delimiter(r.after)) stop = '(?:\\s*' + lit(delimiter(r.after)) + ')';
    // A number followed by a space and three digits ("1 245") is not read as 1: it gets flagged.
    else if (r.type !== 'text') stop = r.type === 'number' ? '(?!\\d| \\d{3}(?!\\d))' : '';
    var before = r.before || '';
    if (before.trim()) {
      var b = before.replace(/^\s+/, ''), list = ['^\\s*' + lit(b) + cap + stop, '(?:^|[^A-Za-z0-9])' + lit(b) + cap + stop];
      var tl = tail(b);
      if (tl !== b && /[A-Za-z#:]/.test(tl)) list.push('(?:^|[^A-Za-z0-9])' + lit(tl) + cap + stop);
      return list;
    }
    if (r.after && delimiter(r.after)) return ['^\\s*' + cap + '\\s*' + lit(delimiter(r.after))];
    return ['^\\s*' + cap + '\\s*$'];
  }
  function matchesOf(lines, src) {
    var re = new RegExp(src, 'i'), out = [];
    lines.forEach(function (l, i) { var m = l.match(re); if (m) out.push({ line: i, value: m[1].trim() }); });
    return out;
  }
  function labelLine(line) { return '^\\s*' + lit(line.trim()) + '\\s*$'; }
  // Rule for an order-level field (one value per email).
  function orderRule(lines, sel) {
    var L = lines[sel.line], r = { before: L.slice(0, sel.col), after: L.slice(sel.col + sel.len), type: sel.type };
    // A number whose only "label" is a currency sign ($80.50 under a "Total" line) is found by the line above.
    var onlyCurrency = sel.type === 'number' && /^\s*(?:US\$|CA\$|AU\$|NZ\$|[$€£¥]|USD|EUR|GBP|CAD|AUD|NZD)\s*$/.test(r.before);
    if (onlyCurrency || (!r.before.trim() && !(r.after && delimiter(r.after)))) {
      var p = sel.line - 1;
      while (p >= 0 && !lines[p].trim()) p--;
      if (p >= 0) {
        var off = 0, k;
        for (k = p + 1; k <= sel.line; k++) if (lines[k].trim()) off++;
        r.anchor = lines[p].trim(); r.offset = off;
      }
    }
    if (!r.anchor) {
      var list = orderRegexes(r), i, j, found;
      for (i = 0; i < list.length; i++) {
        found = matchesOf(lines, list[i]);
        for (j = 0; j < found.length; j++) if (found[j].line === sel.line) { r.nth = j; return r; }
      }
      r.nth = 0;
    }
    return r;
  }
  function readOrderField(lines, r) {
    if (r.anchor) {
      var re = new RegExp(labelLine(r.anchor), 'i'), i, k, n;
      for (i = 0; i < lines.length; i++) {
        if (!re.test(lines[i])) continue;
        for (k = i + 1, n = 0; k < lines.length; k++) {
          if (!lines[k].trim()) continue;
          if (++n === r.offset) { var m = lines[k].match(new RegExp('^\\s*' + (CAP[r.type] || CAP.text) + '\\s*$', 'i')); return m ? m[1].trim() : null; }
        }
      }
      return null;
    }
    var list = orderRegexes(r), x, found;
    for (x = 0; x < list.length; x++) {
      found = matchesOf(lines, list[x]);
      if (found.length) return found[Math.min(r.nth || 0, found.length - 1)].value;
    }
    return null;
  }

  // ---------------------------------------------------------------- line items
  // Item fields marked on one example item are turned into a "group": one pattern per line of the item.
  function compact(lines) {
    var out = [];
    lines.forEach(function (l, i) { if (l.trim() && !SEPLINE.test(l)) out.push({ i: i, t: l }); });
    return out;
  }
  function compileGroup(group) {
    return group.map(function (g) {
      if (!g.parts) return null;
      var src = '^\\s*';
      g.parts.forEach(function (p) { src += p.field === undefined ? lit(p.lit) : CAP[p.type]; });
      return new RegExp(src + '\\s*$', 'i');
    });
  }
  function matchGroup(res, group, rows, at) {
    var values = {}, k;
    if (at + group.length > rows.length) return null;
    for (k = 0; k < group.length; k++) {
      if (!res[k]) continue;
      var m = rows[at + k].t.match(res[k]);
      if (!m) return null;
      var n = 1;
      group[k].parts.forEach(function (p) { if (p.field !== undefined) values[p.field] = m[n++].trim(); });
    }
    return values;
  }
  function stopLabel(line) {
    var m = line.trim().match(/^([^:\d$€£]{2,}?)\s*(?=[:\d$€£]|$)/);
    return m ? m[1].trim() : '';
  }
  function itemRule(lines, sels) {
    var rows = compact(lines), at = {}, idx;
    rows.forEach(function (r, k) { at[r.i] = k; });
    idx = sels.map(function (s) { return at[s.line]; });
    var lo = Math.min.apply(null, idx), hi = Math.max.apply(null, idx), group = [], k;
    if (hi - lo > 7) return { error: 'The item fields are too far apart. Mark them all on the same item.' };
    for (k = lo; k <= hi; k++) {
      var on = sels.filter(function (s) { return at[s.line] === k; }).sort(function (a, b) { return a.col - b.col; });
      if (!on.length) { group.push({}); continue; }
      var line = rows[k].t, parts = [], pos = 0, lead = line.length - line.replace(/^\s+/, '').length;
      pos = lead;
      for (var i = 0; i < on.length; i++) {
        if (on[i].col < pos) return { error: 'Two item fields overlap. Remove one and mark it again.' };
        parts.push({ lit: line.slice(pos, on[i].col) }, { field: on[i].name, type: on[i].type });
        pos = on[i].col + on[i].len;
      }
      parts.push({ lit: line.slice(pos) });
      group.push({ parts: parts });
    }
    var res = compileGroup(group), size = group.length, first = lo, next = lo + size;
    while (first - size >= 0 && matchGroup(res, group, rows, first - size)) first -= size;
    while (matchGroup(res, group, rows, next)) next += size;
    return {
      group: group,
      start: first > 0 ? stopLabel(rows[first - 1].t) : '',
      stop: next < rows.length ? stopLabel(rows[next].t) : ''
    };
  }
  function readItems(lines, items, problems) {
    var rows = compact(lines), res = compileGroup(items.group), from = 0, to = rows.length, i, found = [], unread = [];
    if (items.start) {
      var sre = new RegExp('^\\s*' + lit(items.start) + (/[A-Za-z]$/.test(items.start) ? '(?![A-Za-z])' : ''), 'i');
      for (i = 0; i < rows.length; i++) if (sre.test(rows[i].t)) { from = i + 1; break; }
      if (i === rows.length) problems.push({ field: 'items', reason: 'start line "' + items.start + '" not found' });
    }
    var bounded = false;
    if (items.stop) {
      var ere = new RegExp('^\\s*' + lit(items.stop) + '(?![A-Za-z])', 'i');
      for (i = from; i < rows.length; i++) if (ere.test(rows[i].t)) { to = i; bounded = true; break; }
      if (!bounded) problems.push({ field: 'items', reason: 'end line "' + items.stop + '" not found, check the item count' });
    }
    var inBlock = rows.slice(0, to), last = -1;
    for (i = from; i < to;) {
      var v = matchGroup(res, items.group, inBlock, i);
      if (v) { found.push(v); i += items.group.length; last = i; }
      else { unread.push({ at: i, t: rows[i].t.trim() }); i++; }
    }
    if (!bounded) {
      // Without an end line only the lines caught between items, or right under the last one, are suspicious.
      var firstHit = -1;
      for (i = from; i < to && firstHit < 0; i++) if (matchGroup(res, items.group, inBlock, i)) firstHit = i;
      unread = unread.filter(function (u) {
        if (firstHit < 0 || u.at < firstHit) return false;
        if (u.at < last) return true;
        return u.at === last && rows[u.at].i === rows[u.at - 1].i + 1;
      });
    }
    unread.slice(0, 3).forEach(function (u) { problems.push({ field: 'items', reason: 'line not read as an item: "' + u.t.slice(0, 80) + '"' }); });
    if (unread.length > 3) problems.push({ field: 'items', reason: (unread.length - 3) + ' more unread lines' });
    if (!found.length) problems.push({ field: 'items', reason: 'no item line matched' });
    return found;
  }

  // ---------------------------------------------------------------- template
  // selections: [{name, type: text|number|date, scope: order|item, optional, line, col, len}] on one sample email
  function buildTemplate(sample, selections, opts) {
    var lines = normalize(sample).split('\n'), o = opts || {};
    var tpl = { app: 'order-email-template', version: 1, decimal: o.decimal === ',' ? ',' : '.', dateOrder: o.dateOrder === 'dmy' ? 'dmy' : 'mdy', fields: [], items: null };
    var itemSels = [];
    selections.forEach(function (s) {
      var f = { name: s.name, type: s.type, scope: s.scope, optional: !!s.optional };
      if (s.scope === 'item') itemSels.push(s);
      else f.rule = orderRule(lines, s);
      tpl.fields.push(f);
    });
    if (itemSels.length) {
      var it = itemRule(lines, itemSels);
      if (it.error) return { error: it.error };
      if (o.start !== undefined && o.start !== null) it.start = o.start;
      if (o.stop !== undefined && o.stop !== null) it.stop = o.stop;
      tpl.items = it;
    }
    return tpl;
  }
  function checkTemplate(t) {
    var types = { text: 1, number: 1, date: 1 };
    if (!t || t.app !== 'order-email-template' || t.version !== 1 || !Array.isArray(t.fields) || !t.fields.length) return 'This is not an order email template.';
    var bad = t.fields.some(function (f) { return !f || typeof f.name !== 'string' || !types[f.type] || (f.scope !== 'item' && !(f.scope === 'order' && f.rule)); });
    var hasItem = t.fields.some(function (f) { return f && f.scope === 'item'; });
    if (bad || (hasItem && !(t.items && Array.isArray(t.items.group) && t.items.group.length))) return 'The template file is incomplete.';
    return '';
  }
  function extract(text, tpl) {
    var lines = normalize(text).split('\n'), problems = [], order = {}, items = [];
    tpl.fields.forEach(function (f) {
      if (f.scope === 'item') return;
      var raw = readOrderField(lines, f.rule);
      if (raw === null || raw === '') { if (!f.optional) problems.push({ field: f.name, reason: 'not found' }); order[f.name] = ''; return; }
      var c = convert(raw, f.type, tpl);
      if (!c.ok) { problems.push({ field: f.name, reason: c.why }); order[f.name] = raw; } else order[f.name] = c.value;
    });
    // Two different order numbers in one text usually means two emails were not split.
    var key = keyField(tpl);
    tpl.fields.forEach(function (f) {
      if (f.name !== key || !f.rule || f.rule.anchor || f.rule.nth) return;
      var list = orderRegexes(f.rule), i, found;
      for (i = 0; i < list.length; i++) {
        found = matchesOf(lines, list[i]);
        if (!found.length) continue;
        if (found.some(function (x) { return x.value.toLowerCase() !== found[0].value.toLowerCase(); }))
          problems.push({ field: f.name, reason: 'more than one value in this email, check that the batch was split' });
        return;
      }
    });
    if (tpl.items) {
      var itemFields = tpl.fields.filter(function (f) { return f.scope === 'item'; });
      items = readItems(lines, tpl.items, problems).map(function (v, n) {
        var row = {};
        itemFields.forEach(function (f) {
          var c = convert(v[f.name] === undefined ? '' : v[f.name], f.type, tpl);
          if (!c.ok) { problems.push({ field: f.name, reason: 'item ' + (n + 1) + ': ' + c.why }); row[f.name] = v[f.name] || ''; } else row[f.name] = c.value;
        });
        return row;
      });
    }
    return { order: order, items: items, problems: problems };
  }
  // The field that identifies an order, used to spot duplicates.
  function keyField(tpl) {
    var f = tpl.fields.filter(function (x) { return x.scope === 'order' && /order|booking|reservation|invoice|confirmation|reference/i.test(x.name) && x.type !== 'date' && !/total|amount|date/i.test(x.name); })[0];
    return f ? f.name : '';
  }
  function subjectOf(text) {
    var m = String(text).match(/^Subject:\s*(.*)$/im);
    return (m ? m[1] : (String(text).trim().split('\n')[0] || '')).slice(0, 90);
  }
  // results + rows for a whole batch. One row per line item; order-level numbers only on the first row of each order.
  function run(emails, tpl, opts) {
    var o = opts || {}, key = keyField(tpl), seen = {};
    var orderF = tpl.fields.filter(function (f) { return f.scope !== 'item'; }), itemF = tpl.fields.filter(function (f) { return f.scope === 'item'; });
    var header = orderF.concat(itemF).map(function (f) { return f.name; }).concat(['Email #', 'Status']);
    var rows = [header], results = [];
    emails.forEach(function (text, n) {
      var r = extract(text, tpl);
      r.number = n + 1; r.subject = subjectOf(text);
      if (key && r.order[key] !== '') {
        var k = String(r.order[key]).toLowerCase();
        if (seen[k]) r.problems.push({ field: key, reason: 'duplicate of email #' + seen[k] }); else seen[k] = n + 1;
      }
      results.push(r);
      var nothing = orderF.every(function (f) { return r.order[f.name] === ''; }) && !r.items.length;
      if (nothing || (r.problems.length && o.skipFlagged)) return;
      var status = r.problems.length ? 'CHECK: ' + r.problems.map(function (p) { return p.field; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ') : 'OK';
      (r.items.length ? r.items : [{}]).forEach(function (it, i) {
        rows.push(orderF.map(function (f) { return i && f.type === 'number' && f.name !== key && !o.repeatTotals ? '' : r.order[f.name]; })
          .concat(itemF.map(function (f) { return it[f.name] === undefined ? '' : it[f.name]; })).concat([n + 1, status]));
      });
    });
    var bad = [['Email #', 'Subject or first line', 'Field', 'What went wrong']];
    results.forEach(function (r) { r.problems.forEach(function (p) { bad.push([r.number, r.subject, p.field, p.reason]); }); });
    return { rows: rows, problems: bad, results: results, flagged: results.filter(function (r) { return r.problems.length; }).length };
  }

  return {
    normalize: normalize, splitBatch: splitBatch, parseEml: parseEml, htmlToText: htmlToText, parseNumber: parseNumber, parseDate: parseDate,
    locate: locate, buildTemplate: buildTemplate, checkTemplate: checkTemplate, extract: extract, run: run, keyField: keyField
  };
})();
