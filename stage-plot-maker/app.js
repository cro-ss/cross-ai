/* Stage plot maker: state, drawing, input list and a small one-page PDF writer. No libraries, no network. */
(function () {
  'use strict';
  var KEY = 'stageplot-v1';
  var STANDS = ['', 'Tall boom', 'Short boom', 'Straight', 'Clip', 'None'];
  var GROUPS = { drums: 1, perc: 2, bass: 3, guitar: 4, keys: 5, other: 6, horns: 7, playback: 8, vocal: 9, speech: 10, custom: 11 };

  function c(suffix, mic, stand, p48, group) { return { s: suffix, mic: mic, stand: stand, p48: !!p48, g: group }; }
  var KICK = c('Kick', 'Kick mic', 'Short boom', 0, 'drums'), SNARE = c('Snare', 'Instrument dynamic', 'Clip', 0, 'drums'),
    HAT = c('Hi-hat', 'Small condenser', 'Short boom', 1, 'drums'), TOM1 = c('Rack tom', 'Clip-on mic', 'Clip', 0, 'drums'),
    TOM2 = c('Floor tom', 'Clip-on mic', 'Clip', 0, 'drums'), OH = c('Overhead', 'Condenser', 'Tall boom', 1, 'drums'),
    OHL = c('Overhead L', 'Condenser', 'Tall boom', 1, 'drums'), OHR = c('Overhead R', 'Condenser', 'Tall boom', 1, 'drums');

  /* type: name on stage, shape, channel variants [label, channels], monitor flag */
  var TYPES = {
    vocal: { n: 'Vocal', sh: 'person', t: 'V', v: [['1 vocal mic', [c('', 'Vocal dynamic', 'Tall boom', 0, 'vocal')]]] },
    acoustic: { n: 'Acoustic gtr', sh: 'person', t: 'AG', v: [['DI', [c('', 'DI', 'None', 0, 'guitar')]], ['Mic', [c('', 'Small condenser', 'Short boom', 1, 'guitar')]]] },
    electric: { n: 'Electric gtr', sh: 'person', t: 'EG', v: [['Mic on amp', [c('amp', 'Instrument dynamic', 'Short boom', 0, 'guitar')]], ['DI / modeller', [c('', 'DI', 'None', 0, 'guitar')]], ['Stereo DI', [c('L', 'DI', 'None', 0, 'guitar'), c('R', 'DI', 'None', 0, 'guitar')]]] },
    bass: { n: 'Bass', sh: 'person', t: 'B', v: [['DI', [c('DI', 'DI', 'None', 0, 'bass')]], ['DI + amp mic', [c('DI', 'DI', 'None', 0, 'bass'), c('amp', 'Instrument dynamic', 'Short boom', 0, 'bass')]]] },
    keys: { n: 'Keys', sh: 'keys', t: 'KEYS', v: [['Stereo DI', [c('L', 'DI', 'None', 0, 'keys'), c('R', 'DI', 'None', 0, 'keys')]], ['Mono DI', [c('', 'DI', 'None', 0, 'keys')]]] },
    drums: { n: 'Drums', sh: 'drums', t: 'DR', v: [['5 mics', [KICK, SNARE, HAT, OHL, OHR]], ['7 mics', [KICK, SNARE, HAT, TOM1, TOM2, OHL, OHR]], ['3 mics', [KICK, SNARE, OH]], ['1 mic (kick only)', [KICK]], ['No mics', []]] },
    cajon: { n: 'Cajon', sh: 'box', t: 'CAJ', v: [['1 mic', [c('', 'Kick mic', 'Short boom', 0, 'perc')]], ['2 mics', [c('rear', 'Kick mic', 'Short boom', 0, 'perc'), c('front', 'Instrument dynamic', 'Short boom', 0, 'perc')]]] },
    perc: { n: 'Percussion', sh: 'person', t: 'PC', v: [['1 mic', [c('', 'Condenser', 'Tall boom', 1, 'perc')]], ['2 mics', [c('L', 'Instrument dynamic', 'Short boom', 0, 'perc'), c('R', 'Instrument dynamic', 'Short boom', 0, 'perc')]]] },
    sax: { n: 'Sax', sh: 'person', t: 'SX', v: [['1 mic', [c('', 'Clip-on mic', 'Clip', 1, 'horns')]]] },
    brass: { n: 'Trumpet', sh: 'person', t: 'TP', v: [['1 mic', [c('', 'Instrument dynamic', 'Tall boom', 0, 'horns')]]] },
    violin: { n: 'Violin', sh: 'person', t: 'VN', v: [['DI (pickup)', [c('', 'DI', 'None', 0, 'other')]], ['Clip-on mic', [c('', 'Clip-on mic', 'Clip', 1, 'other')]]] },
    tracks: { n: 'Tracks', sh: 'box', t: 'TRK', v: [['Stereo DI', [c('L', 'DI', 'None', 0, 'playback'), c('R', 'DI', 'None', 0, 'playback')]], ['Stereo + click', [c('L', 'DI', 'None', 0, 'playback'), c('R', 'DI', 'None', 0, 'playback'), c('click', 'DI', 'None', 0, 'playback')]], ['Mono DI', [c('', 'DI', 'None', 0, 'playback')]]] },
    speech: { n: 'Speech mic', sh: 'mic', t: '', v: [['1 mic', [c('', 'Wireless handheld', 'Straight', 0, 'speech')]]] },
    choir: { n: 'Choir mics', sh: 'mic', t: '', v: [['2 mics', [c('L', 'Condenser', 'Tall boom', 1, 'vocal'), c('R', 'Condenser', 'Tall boom', 1, 'vocal')]], ['1 mic', [c('', 'Condenser', 'Tall boom', 1, 'vocal')]]] },
    wedge: { n: 'Wedge', sh: 'wedge', t: '', mon: 'Wedge', v: [['', []]] },
    iem: { n: 'In-ears', sh: 'iem', t: 'IEM', mon: 'In-ear', v: [['', []]] },
    amp: { n: 'Amp', sh: 'amp', t: 'AMP', v: [['', []]] },
    riser: { n: 'Riser', sh: 'riser', t: '', v: [['', []]] },
    power: { n: 'Power', sh: 'power', t: 'AC', v: [['', []]] }
  };
  var PALETTE = ['vocal', 'acoustic', 'electric', 'bass', 'keys', 'drums', 'cajon', 'perc', 'sax', 'brass', 'violin', 'tracks', 'speech', 'choir', 'wedge', 'iem', 'amp', 'riser', 'power'];

  function blank() { return { v: 1, band: '', event: '', date: '', contact: '', notes: '', paper: 'letter', next: 1, items: [], ch: [] }; }
  function find(st, id) { for (var i = 0; i < st.items.length; i++) if (st.items[i].id === id) return st.items[i]; return null; }
  function chName(item, def) { return (item.label + (def.s ? ' ' + def.s : '')).trim(); }
  function newChannels(item) {
    return TYPES[item.type].v[item.variant][1].map(function (d, k) {
      return { item: item.id, k: k, name: chName(item, d), mic: d.mic, stand: d.stand, p48: d.p48, note: '', g: d.g, edited: false };
    });
  }
  function uniqueLabel(st, base) {
    var used = {}; st.items.forEach(function (i) { used[i.label] = 1; });
    if (!used[base]) return base;
    var n = 2; while (used[base + ' ' + n]) n++;
    return base + ' ' + n;
  }
  function addItem(st, type, x, y, label, variant) {
    var it = { id: st.next++, type: type, x: x, y: y, rot: 0, label: uniqueLabel(st, label || TYPES[type].n), variant: variant || 0, mix: '' };
    st.items.push(it);
    st.ch = st.ch.concat(newChannels(it));
    return it;
  }
  function removeItem(st, id) {
    st.items = st.items.filter(function (i) { return i.id !== id; });
    st.ch = st.ch.filter(function (ch) { return ch.item !== id; });
  }
  function rename(st, id, label) {
    var it = find(st, id); if (!it) return;
    it.label = label;
    var defs = TYPES[it.type].v[it.variant][1];
    st.ch.forEach(function (ch) { if (ch.item === id && !ch.edited && defs[ch.k]) ch.name = chName(it, defs[ch.k]); });
  }
  function setVariant(st, id, v) {
    var it = find(st, id); if (!it) return;
    var at = -1;
    st.ch.forEach(function (ch, i) { if (at < 0 && ch.item === id) at = i; });
    st.ch = st.ch.filter(function (ch) { return ch.item !== id; });
    it.variant = v;
    var nuevos = newChannels(it);
    if (at < 0) at = st.ch.length;
    Array.prototype.splice.apply(st.ch, [at, 0].concat(nuevos));
  }
  function sortChannels(st) {
    st.ch = st.ch.map(function (ch, i) { return [ch, i]; })
      .sort(function (a, b) { return (GROUPS[a[0].g] || 99) - (GROUPS[b[0].g] || 99) || a[1] - b[1]; })
      .map(function (p) { return p[0]; });
  }
  function mixes(st) {
    return st.items.filter(function (i) { return TYPES[i.type].mon; }).map(function (i, n) {
      return { n: n + 1, id: i.id, kind: TYPES[i.type].mon, label: i.label, mix: i.mix };
    });
  }

  /* [type, x, y, label, variant, mix] on a 600 x 400 stage; y = 400 is the front edge. */
  var PRESETS = {
    duo: { name: 'Acoustic duo', rows: [
      ['vocal', 190, 250, 'Vocal A'], ['acoustic', 190, 185, 'Guitar A'], ['vocal', 410, 250, 'Vocal B'], ['acoustic', 410, 185, 'Guitar B'],
      ['wedge', 190, 350, 'Wedge A', 0, 'Own vocal and guitar, a little of B'], ['wedge', 410, 350, 'Wedge B', 0, 'Own vocal and guitar, a little of A'], ['power', 300, 120, 'Power']] },
    church: { name: 'Church worship band', rows: [
      ['vocal', 300, 300, 'Leader vocal'], ['acoustic', 300, 235, 'Leader acoustic'], ['vocal', 130, 300, 'BGV 1'], ['vocal', 195, 300, 'BGV 2'],
      ['electric', 470, 250, 'Electric gtr', 1], ['bass', 420, 130, 'Bass'], ['keys', 110, 185, 'Keys'], ['drums', 280, 80, 'Drums', 1], ['tracks', 530, 120, 'Tracks', 1], ['speech', 540, 340, 'Pastor mic'],
      ['iem', 300, 360, 'IEM leader', 0, 'Lead vocal, acoustic, click'], ['iem', 160, 360, 'IEM singers', 0, 'BGVs, leader, keys'], ['iem', 470, 310, 'IEM guitar', 0, 'Electric, leader vocal, click'],
      ['iem', 90, 110, 'IEM keys', 0, 'Keys, leader vocal, click'], ['iem', 355, 130, 'IEM rhythm', 0, 'Kick, bass, click, tracks'], ['power', 40, 60, 'Power']] },
    wedding: { name: 'Wedding / function band', rows: [
      ['vocal', 250, 300, 'Lead vocal'], ['vocal', 345, 300, 'Vocal 2'], ['electric', 460, 245, 'Guitar'], ['bass', 410, 140, 'Bass'], ['keys', 110, 200, 'Keys'],
      ['drums', 290, 85, 'Drums', 1], ['sax', 110, 300, 'Sax'], ['brass', 170, 300, 'Trumpet'], ['tracks', 530, 120, 'DJ / playlist'], ['speech', 540, 340, 'Speeches mic'],
      ['wedge', 250, 370, 'Wedge front SR', 0, 'Vocals, keys'], ['wedge', 345, 370, 'Wedge front SL', 0, 'Vocals, guitar'], ['wedge', 130, 370, 'Wedge horns', 0, 'Horns, lead vocal'], ['wedge', 215, 120, 'Drum fill', 0, 'Bass, keys, lead vocal'],
      ['power', 40, 60, 'Power'], ['power', 560, 60, 'Power 2']] },
    rock: { name: 'Rock four-piece', rows: [
      ['electric', 150, 240, 'Lead gtr'], ['amp', 115, 165, 'Lead amp'], ['amp', 210, 165, 'Rhythm amp'], ['vocal', 300, 300, 'Lead vocal'], ['electric', 300, 235, 'Rhythm gtr'], ['bass', 450, 240, 'Bass'], ['amp', 480, 165, 'Bass amp'],
      ['vocal', 150, 305, 'BV SR'], ['vocal', 450, 305, 'BV SL'], ['drums', 300, 90, 'Drums', 1],
      ['wedge', 150, 370, 'Wedge SR', 0, 'Vocals, rhythm guitar, kick'], ['wedge', 300, 370, 'Wedge centre', 0, 'Lead vocal, lead guitar'], ['wedge', 450, 370, 'Wedge SL', 0, 'Vocals, lead guitar'], ['wedge', 400, 80, 'Drum wedge', 0, 'Bass, kick, lead vocal'],
      ['power', 60, 90, 'Power'], ['power', 540, 90, 'Power 2']] }
  };
  function preset(key) {
    var st = blank();
    PRESETS[key].rows.forEach(function (r) {
      var it = addItem(st, r[0], r[1], r[2], r[3], r[4] || 0); it.mix = r[5] || '';
      if (r[0] === 'amp') it.rot = 0;
    });
    sortChannels(st);
    return st;
  }

  /* ---------- safe loading (files and links come from other people) ---------- */
  function str(v, max) { return String(v == null ? '' : v).slice(0, max); }
  function num(v, min, max, d) { v = Number(v); return isFinite(v) ? Math.min(max, Math.max(min, v)) : d; }
  function sanitize(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.items) || !Array.isArray(o.ch)) throw new Error('not a stage plot');
    var st = blank(), ids = {};
    st.band = str(o.band, 60); st.event = str(o.event, 80); st.date = str(o.date, 30); st.contact = str(o.contact, 100);
    st.notes = str(o.notes, 600); st.paper = o.paper === 'a4' ? 'a4' : 'letter';
    o.items.slice(0, 60).forEach(function (i) {
      if (!i || !Object.prototype.hasOwnProperty.call(TYPES, i.type)) return;
      var id = Math.floor(num(i.id, 1, 1e9, 0)); if (!id || ids[id]) return; ids[id] = 1;
      st.items.push({ id: id, type: i.type, x: num(i.x, 20, 580, 300), y: num(i.y, 20, 380, 200), rot: num(i.rot, 0, 315, 0), label: str(i.label, 28), variant: Math.floor(num(i.variant, 0, TYPES[i.type].v.length - 1, 0)), mix: str(i.mix, 80) });
      st.next = Math.max(st.next, id + 1);
    });
    o.ch.slice(0, 64).forEach(function (h) {
      if (!h) return;
      st.ch.push({ item: ids[h.item] ? Number(h.item) : 0, k: Math.floor(num(h.k, 0, 12, 0)), name: str(h.name, 40), mic: str(h.mic, 30), stand: str(h.stand, 20), p48: !!h.p48, note: str(h.note, 60), g: GROUPS[h.g] ? h.g : 'custom', edited: !!h.edited });
    });
    return st;
  }
  function encode(st) { return btoa(unescape(encodeURIComponent(JSON.stringify(st)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function decode(s) { return sanitize(JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))))); }

  /* ---------- shapes shared by screen and PDF ---------- */
  function shapes(it) {
    var T = TYPES[it.type], out = [], a = it.rot * Math.PI / 180;
    function P(x, y) { return [it.x + x * Math.cos(a) - y * Math.sin(a), it.y + x * Math.sin(a) + y * Math.cos(a)]; }
    function poly(pts, fill, dash) { out.push({ k: 'poly', p: pts.map(function (q) { return P(q[0], q[1]); }), fill: fill, dash: dash }); }
    function rect(x, y, w, h, fill, dash) { poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, dash); }
    function circ(x, y, r, fill) { var q = P(x, y); out.push({ k: 'circ', x: q[0], y: q[1], r: r, fill: fill }); }
    function text(t, x, y, size, bold) { out.push({ k: 'text', t: t, x: x, y: y, size: size, bold: bold }); }
    var ly = 34;
    if (T.sh === 'person') circ(0, 0, 19, 'o');
    else if (T.sh === 'keys') { rect(-38, -13, 76, 26, 'w'); for (var i = -30; i <= 30; i += 10) poly([[i, 7], [i, 13]], null); ly = 28; }
    else if (T.sh === 'drums') { circ(0, 0, 22, 'o'); circ(-27, 8, 11, 'w'); circ(27, 8, 11, 'w'); circ(-20, -20, 10, 'w'); circ(20, -20, 10, 'w'); ly = 37; }
    else if (T.sh === 'box') { rect(-20, -16, 40, 32, 'o'); ly = 31; }
    else if (T.sh === 'mic') { circ(0, -7, 8, 'd'); poly([[0, 1], [0, 14]], null); poly([[-10, 14], [10, 14]], null); ly = 28; }
    else if (T.sh === 'wedge') { poly([[-26, -9], [26, -9], [17, 11], [-17, 11]], 'g'); ly = 25; }
    else if (T.sh === 'iem') { circ(0, 0, 15, 'w'); ly = 28; }
    else if (T.sh === 'amp') { rect(-25, -15, 50, 30, 'g'); ly = 29; }
    else if (T.sh === 'riser') { rect(-75, -48, 150, 96, null, true); ly = 62; }
    else if (T.sh === 'power') { rect(-13, -13, 26, 26, 'y'); ly = 27; }
    if (T.t) text(T.t, it.x, it.y + 4.5, T.t.length > 3 ? 11 : 13, true);
    text(it.label, it.x, Math.min(397, it.y + ly), 12.5, false);
    return out;
  }
  var FILL = { o: '#fbe9dc', w: '#ffffff', g: '#d8d3ca', d: '#2b2a27', y: '#ffe9a8' };

  /* ---------- PDF writer ---------- */
  var HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  var ANSI = { '\u2018': 145, '\u2019': 146, '\u201c': 147, '\u201d': 148, '\u2022': 149, '\u2013': 150, '\u2014': 151, '\u2026': 133, '\u20ac': 128 };
  function ansi(s) {
    return String(s).replace(/\s+/g, ' ').split('').map(function (ch) {
      if (ANSI[ch]) return String.fromCharCode(ANSI[ch]);
      var n = ch.charCodeAt(0);
      return (n >= 32 && n < 127) || (n >= 160 && n < 256) ? ch : '?';
    }).join('');
  }
  function width(s, size, bold) {
    var w = 0, a = ansi(s);
    for (var i = 0; i < a.length; i++) { var n = a.charCodeAt(i) - 32; w += HW[n] || 556; }
    return w * size / 1000 * (bold ? 1.07 : 1);
  }
  function fit(s, size, max, bold) {
    s = String(s == null ? '' : s);
    if (width(s, size, bold) <= max) return s;
    while (s && width(s + '\u2026', size, bold) > max) s = s.slice(0, -1);
    return s + '\u2026';
  }
  function wrap(s, size, max) {
    var out = [];
    String(s).split(/\n/).forEach(function (par) {
      var line = '';
      par.split(/\s+/).forEach(function (w) {
        while (width(w, size) > max) {
          var k = w.length; while (k > 1 && width(w.slice(0, k), size) > max) k--;
          if (line) { out.push(line); line = ''; }
          out.push(w.slice(0, k)); w = w.slice(k);
        }
        var t = line ? line + ' ' + w : w;
        if (width(t, size) > max) { out.push(line); line = w; } else line = t;
      });
      if (line) out.push(line);
    });
    return out;
  }
  function f(n) { return (Math.round(n * 100) / 100).toString(); }
  function rgb(hex) { return [1, 3, 5].map(function (i) { return f(parseInt(hex.substr(i, 2), 16) / 255); }).join(' '); }

  function makePDF(st) {
    var W = st.paper === 'a4' ? 595.28 : 612, H = st.paper === 'a4' ? 841.89 : 792, M = 32, CW = W - 2 * M;
    var out = [], warn = [];
    function Y(y) { return f(H - y); }
    function text(s, x, y, size, bold, color) {
      if (!s) return;
      var t = ansi(s).replace(/([\\()])/g, '\\$1');
      out.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + f(size) + ' Tf ' + rgb(color || '#1d1c1a') + ' rg ' + f(x) + ' ' + Y(y) + ' Td (' + t + ') Tj ET');
    }
    function line(x1, y1, x2, y2, color, w) { out.push(rgb(color || '#c9c2b6') + ' RG ' + f(w || 0.6) + ' w ' + f(x1) + ' ' + Y(y1) + ' m ' + f(x2) + ' ' + Y(y2) + ' l S'); }
    function box(x, y, w, h, fill) { out.push(rgb(fill) + ' rg ' + f(x) + ' ' + Y(y + h) + ' ' + f(w) + ' ' + f(h) + ' re f'); }

    /* header */
    var y = M + 16;
    text(fit(st.band || 'Stage plot and input list', 18, CW - 130, true), M, y, 18, true);
    var tag = 'STAGE PLOT + INPUT LIST'; text(tag, W - M - width(tag, 8, true), y - 6, 8, true, '#b44f1e');
    y += 14; text(fit([st.event, st.date].filter(Boolean).join('  \u2022  '), 10, CW), M, y, 10);
    y += 13; text(fit(st.contact ? 'Contact: ' + st.contact : '', 10, CW), M, y, 10);
    y += 7; line(M, y, W - M, y, '#d9642a', 1.4);
    var top = y + 8;

    /* decide layout: keep the stage as large as the lists allow */
    var mx = mixes(st), n = st.ch.length, cols = 1, rh = 13, plotH = 0, rows = 0, extra = [];
    var chNotes = st.ch.map(function (h, i) { return h.note ? (i + 1) + ': ' + h.note : ''; }).filter(Boolean).join('; ');
    /* short monitor notes go in two columns, long ones get a full row each */
    var mcols = mx.some(function (m) { return width(m.mix, 8.3) > CW / 2 - 162; }) ? 1 : 2, mrows = Math.ceil(mx.length / mcols);
    var tries = [[1, 13.5], [1, 12], [2, 13], [2, 11.5], [2, 10], [2, 9]];
    for (var t = 0; t < tries.length; t++) {
      cols = tries[t][0]; rh = tries[t][1];
      rows = Math.ceil(n / cols);
      var text2 = [st.notes, cols === 2 && chNotes ? 'Channel notes: ' + chNotes : ''].filter(Boolean).join('\n');
      extra = text2 ? wrap(text2, 8.5, CW) : [];
      var need = 18 + (n ? 29 + rows * rh : 0) + (mx.length ? 19 + mrows * 11.5 : 0) + (extra.length ? 12 + Math.min(extra.length, 8) * 11 : 0);
      plotH = Math.min(CW * 2 / 3, H - M - 13 - top - need);
      if (plotH >= (t < tries.length - 1 ? 270 : 170)) break;
    }
    if (plotH < 170) { plotH = 170; warn.push('Too many channels or monitor mixes for one page: shorten the lists.'); }

    /* stage */
    var s = plotH / 400, pw = 600 * s, ox = M + (CW - pw) / 2, oy = top;
    out.push(rgb('#8a8178') + ' RG 1 w ' + f(ox) + ' ' + Y(oy + plotH) + ' ' + f(pw) + ' ' + f(plotH) + ' re S');
    function X(x) { return ox + x * s; }
    function Yp(v) { return oy + v * s; }
    function caption(str, x, yy, align) { var w = width(str, 7, true); text(str, align === 'r' ? x - w : align === 'c' ? x - w / 2 : x, yy, 7, true, '#8a8178'); }
    caption('UPSTAGE (BACK)', ox + pw / 2, oy + 10, 'c');
    caption('STAGE RIGHT', ox + 4, oy + plotH - 5);
    caption('STAGE LEFT', ox + pw - 4, oy + plotH - 5, 'r');
    var ordered = st.items.slice().sort(function (a, b) { return (a.type === 'riser' ? 0 : 1) - (b.type === 'riser' ? 0 : 1); });
    ordered.forEach(function (it) {
      shapes(it).forEach(function (sh) {
        if (sh.k === 'text') {
          var size = Math.max(6.5, sh.size * s), lab = fit(sh.t, size, 110 * s + 10, sh.bold), w = width(lab, size, sh.bold);
          var tx = Math.min(ox + pw - w - 2, Math.max(ox + 2, X(sh.x) - w / 2));
          text(lab, tx, Yp(sh.y), size, sh.bold);
          return;
        }
        var fill = sh.fill ? rgb(FILL[sh.fill]) + ' rg ' : '';
        var path;
        if (sh.k === 'circ') {
          var cx = X(sh.x), cy = H - Yp(sh.y), r = sh.r * s, q = r * 0.5523;
          path = f(cx + r) + ' ' + f(cy) + ' m ' + [[cx + r, cy + q, cx + q, cy + r, cx, cy + r], [cx - q, cy + r, cx - r, cy + q, cx - r, cy], [cx - r, cy - q, cx - q, cy - r, cx, cy - r], [cx + q, cy - r, cx + r, cy - q, cx + r, cy]].map(function (a) { return a.map(f).join(' ') + ' c'; }).join(' ') + ' h';
        } else {
          path = sh.p.map(function (p, i) { return f(X(p[0])) + ' ' + Y(Yp(p[1])) + (i ? ' l' : ' m'); }).join(' ') + (sh.p.length > 2 ? ' h' : '');
        }
        out.push('q ' + fill + rgb('#2b2a27') + ' RG 0.8 w ' + (sh.dash ? '[4 3] 0 d ' : '') + path + (sh.fill ? ' B' : ' S') + ' Q');
      });
    });
    y = oy + plotH + 10;
    var aud = 'AUDIENCE'; caption(aud, ox + pw / 2, y - 1, 'c');
    y += 8;

    /* input list */
    if (n) {
      var gap = 12, colW = (CW - gap * (cols - 1)) / cols, size = Math.min(8.8, rh - 2.6);
      var def = cols === 1 ? [['Ch', 22], ['Source', 140], ['Mic / DI', 108], ['Stand', 62], ['48V', 26], ['Notes', colW - 358]] : [['Ch', 18], ['Source', colW - 170], ['Mic / DI', 82], ['Stand', 50], ['48V', 20]];
      text('INPUT LIST', M, y + 7, 9, true, '#b44f1e'); y += 11;
      for (var col = 0; col < cols; col++) {
        var x0 = M + col * (colW + gap), x = x0, yy = y;
        if (col * rows >= n) break;
        box(x0, yy, colW, 12, '#efe8dc');
        def.forEach(function (d) { text(d[0], x + 2, yy + 8.8, 7.5, true); x += d[1]; });
        yy += 12;
        for (var i = col * rows; i < Math.min(n, (col + 1) * rows); i++) {
          var h = st.ch[i], vals = [String(i + 1), h.name, h.mic, h.stand, h.p48 ? 'Yes' : '', h.note];
          x = x0;
          def.forEach(function (d, k) { text(fit(vals[k], size, d[1] - 4, k === 0), x + 2, yy + rh / 2 + size * 0.36, size, k === 0); x += d[1]; });
          yy += rh; line(x0, yy, x0 + colW, yy, '#ddd6ca', 0.4);
        }
      }
      y += 12 + rows * rh + 6;
    }
    /* monitors */
    if (mx.length) {
      text('MONITOR MIXES', M, y + 7, 9, true, '#b44f1e'); y += 11;
      var half = mrows, noteW = CW / mcols - (mcols === 2 ? 162 : 156);
      mx.forEach(function (m, i) {
        var x = M + (i >= half ? CW / 2 + 6 : 0), yy = y + 8 + (i % half) * 11.5;
        var head = 'Mix ' + m.n + '  ' + m.label + ' (' + m.kind + ')';
        var shown = fit(head, 8.3, 150, true);
        text(shown, x, yy, 8.3, true);
        text(fit(m.mix, 8.3, noteW), x + 154, yy, 8.3);
        if (width(m.mix, 8.3) > noteW) warn.push('Monitor note for "' + m.label + '" is cut off in the PDF: make it shorter.');
      });
      y += half * 11.5 + 8;
    }
    /* notes */
    if (extra.length) {
      var room = Math.max(0, Math.floor((H - M - 12 - y - 11) / 11));
      if (room) {
        text('NOTES FOR THE ENGINEER', M, y + 7, 9, true, '#b44f1e'); y += 11;
        extra.slice(0, room).forEach(function (l, i) { text(i === room - 1 && extra.length > room ? fit(l + ' \u2026\u2026', 8.5, CW - 8) : l, M, y + 8 + i * 11, 8.5); });
      }
      if (extra.length > room) warn.push('Some notes do not fit on the page: shorten them.');
    }

    var content = out.join('\n');
    var objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f(W) + ' ' + f(H) + '] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
      '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    var pdf = '%PDF-1.4\n', off = [];
    objs.forEach(function (o, i) { off.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = pdf.length;
    pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(function (o) { return ('000000000' + o).slice(-10) + ' 00000 n \n'; }).join('') +
      'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    var bytes = new Uint8Array(pdf.length);
    for (var b = 0; b < pdf.length; b++) bytes[b] = pdf.charCodeAt(b) & 255;
    return { bytes: bytes, text: pdf, warnings: warn };
  }

  /* ---------- interface ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var state = blank(), sel = 0, undoStack = [];
  var NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function say(msg) { $('status').textContent = msg; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { say('This browser is not keeping a saved copy. Use "Save file" before you leave.'); } }
  function snapshot() { undoStack.push(JSON.stringify(state)); if (undoStack.length > 40) undoStack.shift(); $('undo').disabled = false; }

  function drawStage() {
    var root = $('layer'); root.textContent = '';
    state.items.slice().sort(function (a, b) { return (a.type === 'riser' ? 0 : 1) - (b.type === 'riser' ? 0 : 1); }).forEach(function (it) {
      var g = svg('g', { 'class': 'it' + (it.id === sel ? ' sel' : ''), 'data-id': it.id, tabindex: 0, role: 'button', 'aria-label': it.label + '. Arrow keys move it, Delete removes it.' });
      g.appendChild(svg('circle', { cx: it.x, cy: it.y, r: 32, 'class': 'hit' }));
      shapes(it).forEach(function (s) {
        var e;
        if (s.k === 'circ') e = svg('circle', { cx: s.x, cy: s.y, r: s.r });
        else if (s.k === 'poly') e = svg(s.p.length > 2 ? 'polygon' : 'polyline', { points: s.p.map(function (p) { return p.join(','); }).join(' ') });
        else {
          var half = width(s.t, s.size, s.bold) / 2 + 2;
          e = svg('text', { x: Math.max(half, Math.min(600 - half, s.x)), y: s.y, 'text-anchor': 'middle', 'font-size': s.size, 'font-weight': s.bold ? 700 : 500, fill: '#1d1c1a' });
          e.textContent = s.t;
        }
        if (s.k !== 'text') { e.setAttribute('fill', s.fill ? FILL[s.fill] : 'none'); e.setAttribute('stroke', '#2b2a27'); e.setAttribute('stroke-width', '1.3'); if (s.dash) e.setAttribute('stroke-dasharray', '6 5'); }
        g.appendChild(e);
      });
      root.appendChild(g);
    });
    $('empty').style.display = state.items.length ? 'none' : '';
  }
  function drawSelected() {
    var it = find(state, sel);
    $('selbox').hidden = !it;
    $('selhint').hidden = !!it;
    if (!it) return;
    var T = TYPES[it.type];
    $('sel-label').value = it.label;
    var v = $('sel-variant'); v.textContent = '';
    T.v.forEach(function (x, i) { v.appendChild(el('option', { value: i }, x[0])); });
    v.value = it.variant;
    $('sel-variant-box').hidden = T.v.length < 2;
    $('sel-mix-box').hidden = !T.mon;
    $('sel-mix').value = it.mix;
  }
  function input(cls, value, label, max) { var i = el('input', { 'class': cls, type: 'text', 'aria-label': label, maxlength: max }); i.value = value; return i; }
  function drawChannels() {
    var box = $('channels'); box.textContent = '';
    state.ch.forEach(function (h, i) {
      var row = el('div', { 'class': 'ch', 'data-i': i });
      row.appendChild(el('b', { 'class': 'n' }, i + 1));
      var a = input('src', h.name, 'Source, channel ' + (i + 1), 40); a.dataset.f = 'name'; row.appendChild(a);
      var m = input('mic', h.mic, 'Mic or DI, channel ' + (i + 1), 30); m.dataset.f = 'mic'; m.setAttribute('list', 'mics'); row.appendChild(m);
      var s = el('select', { 'class': 'std', 'aria-label': 'Stand, channel ' + (i + 1) });
      (STANDS.indexOf(h.stand) < 0 ? STANDS.concat(h.stand) : STANDS).forEach(function (o) { s.appendChild(el('option', { value: o }, o || 'Stand')); });
      s.value = h.stand; s.dataset.f = 'stand'; row.appendChild(s);
      var p = el('label', { 'class': 'p48' }); var cb = el('input', { type: 'checkbox' }); cb.checked = h.p48; cb.dataset.f = 'p48'; p.appendChild(cb); p.appendChild(document.createTextNode(' 48V')); row.appendChild(p);
      var note = input('nt', h.note, 'Note, channel ' + (i + 1), 60); note.dataset.f = 'note'; note.placeholder = 'Note'; row.appendChild(note);
      var bt = el('span', { 'class': 'bt' });
      [['up', '\u2191', 'Move up'], ['down', '\u2193', 'Move down'], ['del', '\u00d7', 'Remove']].forEach(function (x) {
        bt.appendChild(el('button', { type: 'button', 'data-a': x[0], 'aria-label': x[2] + ' channel ' + (i + 1), title: x[2] }, x[1]));
      });
      row.appendChild(bt);
      box.appendChild(row);
    });
    $('chcount').textContent = state.ch.length + (state.ch.length === 1 ? ' channel' : ' channels');
    var mx = mixes(state);
    $('mixlist').textContent = '';
    mx.forEach(function (m) { $('mixlist').appendChild(el('li', {}, 'Mix ' + m.n + ': ' + m.label + ' (' + m.kind + ')' + (m.mix ? ' \u2013 ' + m.mix : ''))); });
    if (!mx.length) $('mixlist').appendChild(el('li', {}, 'No monitors yet. Add a wedge or in-ears.'));
  }
  var FIELDS = ['band', 'event', 'date', 'contact', 'notes', 'paper'];
  function drawAll() { FIELDS.forEach(function (k) { $('f-' + k).value = state[k]; }); drawStage(); drawSelected(); drawChannels(); }
  function changed() { save(); drawStage(); drawSelected(); drawChannels(); say(''); }

  function freeSpot(type) {
    var mon = TYPES[type].mon, ys = mon ? [355, 300, 130] : type === 'drums' ? [85, 160] : [210, 290, 130, 60], xs = [300, 200, 400, 100, 500, 50, 550];
    for (var j = 0; j < ys.length; j++) for (var i = 0; i < xs.length; i++) {
      if (!state.items.some(function (o) { return o.type !== 'riser' && Math.abs(o.x - xs[i]) < 60 && Math.abs(o.y - ys[j]) < 50; })) return [xs[i], ys[j]];
    }
    return [60 + Math.random() * 480, 60 + Math.random() * 280];
  }
  function place(type, x, y) {
    if (state.items.length >= 60 || state.ch.length + TYPES[type].v[0][1].length > 48) { say('This one-page sheet holds up to 48 channels and 60 icons.'); return; }
    snapshot();
    var p = x == null ? freeSpot(type) : [x, y];
    sel = addItem(state, type, p[0], p[1]).id;
    changed();
    var added = TYPES[type].v[0][1].length;
    say(find(state, sel).label + ' added' + (added ? ', with ' + added + (added > 1 ? ' channels' : ' channel') + ' on the input list' : '') + '. Drag it into place.');
  }
  function point(ev) {
    var r = $('stage').getBoundingClientRect();
    return [Math.round(Math.max(20, Math.min(580, (ev.clientX - r.left) * 600 / r.width))), Math.round(Math.max(20, Math.min(380, (ev.clientY - r.top) * 400 / r.height)))];
  }
  function download(name, data, type) {
    var u = URL.createObjectURL(new Blob([data], { type: type })), a = el('a', { href: u, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }
  function fileName(ext) { return ((state.band || 'band').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'band') + '-stage-plot.' + ext; }
  function load(st, msg) { snapshot(); var paper = st.paper; state = st; state.paper = paper; sel = 0; save(); drawAll(); say(msg); }

  function init() {
    PALETTE.forEach(function (k) {
      var b = el('button', { type: 'button', draggable: 'true', 'data-type': k }, '+ ' + TYPES[k].n);
      b.addEventListener('click', function () { place(k); });
      b.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', k); });
      $('palette').appendChild(b);
    });
    var stage = $('stage');
    stage.addEventListener('dragover', function (e) { e.preventDefault(); });
    stage.addEventListener('drop', function (e) { e.preventDefault(); var k = e.dataTransfer.getData('text/plain'); if (Object.prototype.hasOwnProperty.call(TYPES, k)) { var p = point(e); place(k, p[0], p[1]); } });
    var drag = null;
    stage.addEventListener('touchstart', function (e) { if (e.target.closest('.it')) e.preventDefault(); }, { passive: false });
    stage.addEventListener('pointerdown', function (e) {
      var g = e.target.closest('.it');
      if (!g) { sel = 0; drawStage(); drawSelected(); return; }
      var it = find(state, Number(g.dataset.id)), p = point(e);
      sel = it.id; drag = { it: it, dx: it.x - p[0], dy: it.y - p[1], moved: false, before: JSON.stringify(state) };
      stage.setPointerCapture(e.pointerId); drawStage(); drawSelected(); e.preventDefault();
    });
    stage.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var p = point(e), x = Math.max(20, Math.min(580, p[0] + drag.dx)), y = Math.max(20, Math.min(380, p[1] + drag.dy));
      if (x === drag.it.x && y === drag.it.y) return;
      drag.it.x = x; drag.it.y = y; drag.moved = true; drawStage();
    });
    function end() { if (drag && drag.moved) { undoStack.push(drag.before); $('undo').disabled = false; save(); } drag = null; }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('keydown', function (e) {
      var g = e.target.closest('.it'); if (!g) return;
      var it = find(state, Number(g.dataset.id)), d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
      if (!d && e.key !== 'Delete' && e.key !== 'Backspace' && e.key !== 'Enter') return;
      e.preventDefault(); sel = it.id;
      if (d) { snapshot(); it.x = Math.max(20, Math.min(580, it.x + d[0])); it.y = Math.max(20, Math.min(380, it.y + d[1])); }
      else if (e.key !== 'Enter') { snapshot(); removeItem(state, it.id); sel = 0; }
      changed();
      var again = stage.querySelector('[data-id="' + sel + '"]'); if (again) again.focus();
    });

    $('sel-label').addEventListener('change', function () { snapshot(); rename(state, sel, this.value.trim().slice(0, 28) || TYPES[find(state, sel).type].n); changed(); });
    $('sel-variant').addEventListener('change', function () {
      var it = find(state, sel), v = Number(this.value);
      if (state.ch.length - TYPES[it.type].v[it.variant][1].length + TYPES[it.type].v[v][1].length > 48) { say('This one-page sheet holds up to 48 channels.'); this.value = it.variant; return; }
      snapshot(); setVariant(state, sel, v); changed();
    });
    $('sel-mix').addEventListener('change', function () { snapshot(); find(state, sel).mix = this.value.slice(0, 80); changed(); });
    $('sel-rotate').addEventListener('click', function () { snapshot(); var it = find(state, sel); it.rot = (it.rot + 45) % 360; changed(); });
    $('sel-delete').addEventListener('click', function () { snapshot(); removeItem(state, sel); sel = 0; changed(); });

    $('channels').addEventListener('change', function (e) {
      var row = e.target.closest('.ch'), k = e.target.dataset.f; if (!row || !k) return;
      snapshot(); var h = state.ch[Number(row.dataset.i)];
      h[k] = k === 'p48' ? e.target.checked : e.target.value;
      if (k === 'name') h.edited = true;
      save(); say('');
    });
    $('channels').addEventListener('click', function (e) {
      var a = e.target.dataset && e.target.dataset.a; if (!a) return;
      var i = Number(e.target.closest('.ch').dataset.i), j = a === 'up' ? i - 1 : i + 1;
      if (a !== 'del' && (j < 0 || j >= state.ch.length)) return;
      snapshot();
      if (a === 'del') state.ch.splice(i, 1); else { var t = state.ch[i]; state.ch[i] = state.ch[j]; state.ch[j] = t; }
      save(); drawChannels();
      var f2 = a !== 'del' && $('channels').querySelector('.ch[data-i="' + j + '"] [data-a="' + a + '"]'); if (f2) f2.focus();
    });
    $('addch').addEventListener('click', function () {
      if (state.ch.length >= 48) { say('This one-page sheet holds up to 48 channels.'); return; }
      snapshot(); state.ch.push({ item: 0, k: 0, name: 'Spare', mic: '', stand: '', p48: false, note: '', g: 'custom', edited: true }); save(); drawChannels();
    });
    $('sort').addEventListener('click', function () { snapshot(); sortChannels(state); save(); drawChannels(); say('Sorted: drums, percussion, bass, guitars, keys, other, horns, playback, vocals, speech.'); });
    FIELDS.forEach(function (k) {
      var fresh = true;
      $('f-' + k).addEventListener('focus', function () { fresh = true; });
      /* one undo step per visit to a field, so "Undo" never wipes typing as a side effect */
      $('f-' + k).addEventListener('input', function () { if (fresh) { snapshot(); fresh = false; } state[k] = this.value; save(); });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-preset]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-preset'), st = preset(k);
        FIELDS.forEach(function (x) { if (state[x]) st[x] = state[x]; });
        load(st, PRESETS[k].name + ' loaded. Change anything, then download the PDF. "Undo" brings your previous plot back.');
      });
    });
    $('clear').addEventListener('click', function () { var st = blank(); FIELDS.forEach(function (x) { if (x !== 'notes') st[x] = state[x]; }); load(st, 'Stage cleared. Band name and contact stay. "Undo" brings the plot back.'); });
    $('undo').addEventListener('click', function () { if (!undoStack.length) return; state = JSON.parse(undoStack.pop()); sel = 0; this.disabled = !undoStack.length; save(); drawAll(); say('Undone.'); });
    $('pdf').addEventListener('click', function () {
      if (!state.items.length && !state.ch.length) { say('The stage is empty. Add someone or load a preset first.'); return; }
      var p = makePDF(state);
      download(fileName('pdf'), p.bytes, 'application/pdf');
      say(p.warnings.length ? 'PDF downloaded, but check this: ' + p.warnings.join(' ') : 'PDF downloaded: one page. Open it and read it once before you send it.');
    });
    $('csv').addEventListener('click', function () {
      var rows = [['Ch', 'Source', 'Mic / DI', 'Stand', '48V', 'Note']].concat(state.ch.map(function (h, i) {
        /* a leading = + - @ would run as a formula in a spreadsheet */
        return [i + 1, h.name, h.mic, h.stand, h.p48 ? 'Yes' : '', h.note].map(function (v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; });
      }));
      window.Tabla.descargarCSV(fileName('csv').replace('stage-plot', 'input-list'), rows);
    });
    $('savefile').addEventListener('click', function () { download(fileName('json'), JSON.stringify(state, null, 1), 'application/json'); say('File saved. Keep it: open it here to edit the plot for your next gig.'); });
    $('openfile').addEventListener('click', function () { $('file').click(); });
    $('file').addEventListener('change', function () {
      var file = this.files[0], me = this; if (!file) return;
      var r = new FileReader();
      r.onload = function () {
        try { load(sanitize(JSON.parse(r.result)), 'Plot opened.'); } catch (e) { say('That file is not a saved stage plot (.json from "Save file").'); }
        me.value = '';
      };
      r.readAsText(file);
    });
    $('link').addEventListener('click', function () {
      var url = location.href.split('#')[0] + '#p=' + encode(state);
      $('linkbox').hidden = false; $('linkfield').value = url; $('linkfield').select();
      var done = function () { say('Link copied. It contains everything you typed, contact line included.'); };
      var manual = function () { say('Copy the link from the box below.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, manual); else manual();
    });

    var fromLink = /^#p=([A-Za-z0-9_-]+)$/.exec(location.hash);
    try { var saved = localStorage.getItem(KEY); if (saved) state = sanitize(JSON.parse(saved)); } catch (e) { /* damaged or blocked storage: start empty */ }
    drawAll();
    if (fromLink) {
      try { load(decode(fromLink[1]), 'Plot opened from a link. "Undo" brings back what you had before.'); history.replaceState(null, '', location.href.split('#')[0]); }
      catch (e) { say('That link is incomplete or damaged. Ask for the saved file instead.'); }
    }
  }
  init();

  window.StagePlot = { preset: preset, makePDF: makePDF, encode: encode, getState: function () { return state; } };
  window.__autoprueba = function () {
    var errors = [];
    function eq(a, b, msg) { if (a !== b) errors.push(msg + ': ' + a + ' != ' + b); }
    /* 1. duo: 2 vocals + 2 guitars = 4 channels, 2 wedges = 2 mixes, guitars sorted before vocals */
    var d = preset('duo');
    eq(d.ch.length, 4, 'duo channels'); eq(mixes(d).length, 2, 'duo mixes'); eq(d.ch[0].name, 'Guitar A', 'duo first');
    /* 2. rock: drums 7 + bass 1 + guitars 2 + vocals 3 = 13 */
    eq(preset('rock').ch.length, 13, 'rock channels');
    Object.keys(PRESETS).forEach(function (key) { eq(makePDF(preset(key)).warnings.length, 0, key + ' preset fits the page'); });
    /* 3. adding and removing keeps names unique and numbering = position */
    var s = blank(), a = addItem(s, 'vocal', 100, 100), b = addItem(s, 'vocal', 200, 100), k = addItem(s, 'keys', 300, 100);
    eq(b.label, 'Vocal 2', 'unique label'); eq(s.ch.length, 4, 'vocal+vocal+stereo keys');
    removeItem(s, a.id); eq(s.ch.length, 3, 'after remove'); eq(s.ch[0].name, 'Vocal 2', 'renumbered');
    setVariant(s, k.id, 1); eq(s.ch.length, 2, 'mono keys'); rename(s, k.id, 'Piano'); eq(s.ch[1].name, 'Piano', 'rename follows');
    /* 4. link round trip */
    var w = preset('wedding'); w.band = 'Caf\u00e9 (test) \u266b';
    var back = decode(encode(w)); eq(back.band, w.band, 'link band'); eq(back.ch.length, w.ch.length, 'link channels');
    /* 5. PDF: one page, valid cross-reference, also with 48 channels */
    var big = preset('church'); while (big.ch.length < 48) big.ch.push({ item: 0, k: 0, name: 'Spare', mic: '', stand: '', p48: false, note: '', g: 'custom' });
    [w, big].forEach(function (st) {
      var p = makePDF(st), start = Number(/startxref\n(\d+)/.exec(p.text)[1]);
      eq(p.text.slice(0, 5), '%PDF-', 'pdf header'); eq((p.text.match(/\/Type \/Page /g) || []).length, 1, 'pdf pages');
      eq(p.text.substr(start, 4), 'xref', 'pdf xref'); eq(p.warnings.length, 0, 'pdf warnings ' + p.warnings.join('|'));
      eq(p.text.indexOf('(' + st.ch.length + ')') > -1, true, 'last channel printed');
    });
    return { ok: !errors.length, detalle: errors.length ? errors.join('; ') : 'presets, numbering, link and one-page PDF checked' };
  };
})();
