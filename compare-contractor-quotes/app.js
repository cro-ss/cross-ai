/* Quote Leveler. Todo se calcula en el navegador; no hay red. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- reading one quote
  var UNIT = '(sq\\.?\\s*ft\\.?|square\\s+f(?:ee|oo)t|sqft|s\\.f\\.|sf|sq\\.?\\s*yds?\\.?|sy|lin\\.?\\s*ft\\.?|linear\\s+f(?:ee|oo)t|lf|squares|cubic\\s+yards?|cy|sqm|m2|m²|each|ea|pcs?|units?|sheets?|hours?|hrs?)';
  var QTY = new RegExp('(^|[^\\d$.,])(\\d[\\d,]*(?:\\.\\d+)?)\\s*' + UNIT + '(?![a-z0-9])', 'i');
  function unit(u, q) {
    u = u.toLowerCase().replace(/[\s.]/g, '');
    if (/^(sqft|sf|squarefeet|squarefoot)$/.test(u)) return { u: 'SF', k: 1 };
    if (/^(sqyd|sqyds|sy)$/.test(u)) return { u: 'SF', k: 9 };
    if (u === 'squares') return { u: 'SF', k: 100 };
    if (/^(sqm|m2|m²)$/.test(u)) return { u: 'SF', k: 10.7639 };
    if (/^(linft|linearfeet|linearfoot|lf)$/.test(u)) return { u: 'LF', k: 1 };
    if (/^(cubicyards?|cy)$/.test(u)) return { u: 'CY', k: 1 };
    if (/^sheets?$/.test(u)) return { u: 'sheets', k: 1 };
    if (/^(hours?|hrs?)$/.test(u)) return { u: 'hours', k: 1 };
    return { u: 'each', k: 1 };
  }
  var TOTAL = /^\s*(?:grand\s+|quote\s+|contract\s+|bid\s+|project\s+|estimated?\s+)?(?:total|lump\s*sum)(?:\s+(?:price|amount|due|bid|cost(?:\s+of\s+(?:the\s+)?project)?|quote|estimate|investment))?(?:\s*\([^)]*\))?\s*[:=\-–]?\s*(?:usd\s*)?\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:usd)?\s*$/i;
  var PRICE_TOTAL = /^\s*price\s*[:=]\s*(?:usd\s*)?\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:usd)?\s*$/i;
  var SUBTOTAL = /^\s*sub[\s-]?total\b/i;
  var NOTE = /\b(deposit|balance due|payment (terms|schedule)|due (on|at|upon)|valid (for|until)|warranty|estimate\s*(#|no\.?|number)|quote\s*(#|no\.?|number)|thank you)\b|^\s*(date|phone|email|address|prepared (for|by)|licensed?)\b/i;
  var HEAD_EX = /^\s*(exclusions?|excluded(\s+items)?|excludes|not\s+included|does\s+not\s+include)\s*(:|-|–)?\s*/i;
  var HEAD_IN = /^\s*(inclusions?|included(\s+items)?|includes|scope(\s+of\s+work)?|allowances?|line\s+items?)\s*:?\s*$/i;
  var EXCL = /\b(not\s+included|excluded|excludes?|excl\.?|by\s+owner|by\s+others|n\.?i\.?c\.?(?![a-z])|not\s+in\s+(contract|scope))/i;
  var INCL = /\b(included|incl\.?|no\s+charge|n\/c)\b/i;
  var TBD = /\b(tbd|to\s+be\s+determined|t\s*&\s*m|time\s+and\s+materials?)\b/i;
  var ALLOW = /\b(allowance|allow\.)/i;

  // a job title or company name without a price is not a scope item
  var TITLE = /\b(remodel|renovation|estimate|quote|proposal|invoice|llc|inc|ltd|construction|contracting)\b/i;
  // tax and markup lines are parts of a price, not work that can be missing
  var MARKUP = /^(\d+(\.\d+)?\s*%\s*)?(sales\s+)?(tax(es)?|overhead(\s*(and|&)\s*profit)?|profit|o\s*&\s*p|contractor'?s?\s+fee|markup)(\s*\(?\s*\d+(\.\d+)?\s*%\s*\)?)?$/i;

  function num(s, k) { var n = Tabla.numero(s); return k ? n * 1000 : n; }

  function readLine(raw) {
    var s = raw.replace(/\t+/g, '   ').replace(/^\s*(?:[-*•·]|\d{1,2}[.)](?=\s))\s*/, '').trim();
    var o = { raw: raw.trim(), qty: null, unit: '', rate: null, amount: null, warn: '' };
    var rest = s, m, k = 1, uRaw;
    m = rest.match(/\$\s*(\d[\d,]*(?:\.\d+)?)\s*(?:\/|per\s+)\s*(sq\.?\s*ft|sqft|sf|lf|sy|ea|each|sheet|hour|hr|square)\b/i);
    if (m) { o.rate = num(m[1]); rest = rest.replace(m[0], ' '); }
    m = rest.match(QTY);
    if (m) {
      uRaw = unit(m[3], m[2]); k = uRaw.k;
      o.qty = num(m[2]) * k; o.unit = uRaw.u;
      rest = rest.slice(0, m.index) + m[1] + ' ' + rest.slice(m.index + m[0].length);
    }
    m = rest.match(/(?:@|×|\bx\b|\bat\b)\s*\$?\s*(\d[\d,]*(?:\.\d+)?)/i);
    if (m && o.qty !== null) { o.rate = num(m[1]); rest = rest.replace(m[0], ' '); }
    var money = /(-)?\(?\$\s*(-)?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?\)?/gi, hit, last = null;
    while ((hit = money.exec(rest))) last = hit;
    var token = '';
    if (last) {
      o.amount = num(last[3], last[4]); token = last[3];
      if (last[1] || last[2] || /^\(/.test(last[0])) o.amount = -o.amount;
      rest = rest.slice(0, last.index) + ' ' + rest.slice(last.index + last[0].length);
    } else {
      m = rest.match(/(^|\s{2,}|\s|[:=]\s*|\s[-–]\s)(\d[\d,]*(?:\.\d+)?)\s*(?:usd)?\s*$/i);
      // a short bare number ("Install outlets 6") is a count, not a price
      if (m && (m[1] !== ' ' || /[.,]/.test(m[2]) || m[2].length >= 3)) {
        o.amount = num(m[2]); token = m[2]; rest = rest.slice(0, m.index);
      }
    }
    if (/\d\.\d{3}(?!\d)/.test(token) || /\d\.\d{3},\d/.test(s)) o.warn = 'Check this number: it was read as ' + o.amount + '. Use 1,250.50 style.';
    if (o.amount !== null && /\b(discount|credit|deduct)\b/i.test(s) && o.amount > 0) o.amount = -o.amount;
    var fromRate = (o.qty !== null && o.rate !== null) ? Tabla.redondear(o.qty / k * o.rate, 2) : null;
    if (o.amount === null && fromRate !== null) o.amount = fromRate;
    else if (fromRate !== null && Math.abs(fromRate - o.amount) > 1) o.warn = 'Quantity × unit price is ' + money2(fromRate) + ', but the line says ' + money2(o.amount) + '.';

    if (NOTE.test(s) && !EXCL.test(s)) o.status = 'skip';
    else if (EXCL.test(s)) o.status = 'excl';
    else if (o.amount === null && o.qty === null && TITLE.test(s) && s.split(/\s+/).length <= 6 && !INCL.test(s) && !TBD.test(s) && !ALLOW.test(s)) o.status = 'skip';
    else if (o.amount === null && o.qty === null && /[A-Z]{3}/.test(s) && s === s.toUpperCase() && !INCL.test(s)) o.status = 'skip'; // heading in capitals
    else if (ALLOW.test(s)) o.status = 'allow';
    else if (TBD.test(s)) o.status = 'tbd';
    else if (o.amount !== null) o.status = 'priced';
    else o.status = 'incl';

    o.desc = rest.replace(EXCL, ' ').replace(INCL, ' ').replace(TBD, ' ').replace(/\ballowance\b|\ballow\./ig, ' ')
      .replace(/\(\s*\)/g, ' ').replace(/[=$]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:;,\-–]+|[\s:;,\-–.]+$/g, '').trim();
    if (!o.desc) o.desc = s;
    return o;
  }

  function readQuote(text) {
    var lines = [], total = null, excl = false;
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var t = raw.trim(), m;
      if (!t) return;
      if ((m = t.match(TOTAL) || t.match(PRICE_TOTAL))) { total = num(m[1], m[2]); excl = false; return; }
      if (SUBTOTAL.test(t)) { excl = false; return; }
      if (HEAD_IN.test(t)) { excl = false; return; }
      m = t.match(HEAD_EX);
      if (m && (m[3] || m[0].length === t.length)) {
        var after = t.slice(m[0].length).trim();
        excl = true;
        if (after) addExcluded(after);
        return;
      }
      if (/:\s*$/.test(t)) { excl = false; return; }
      var o = readLine(t);
      if (excl && o.amount === null) { addExcluded(t); return; }
      excl = false;
      lines.push(o);
    });
    function addExcluded(t) {
      var parts = t.split(/[;,](?!\d)/);
      if (parts.length > 1) { var end = parts.pop().split(/\s+and\s+/i); parts = parts.concat(end); }
      parts.forEach(function (p) {
        p = p.replace(/^\s*(and\s+|[-*•·]\s*)/i, '').replace(/[.\s]+$/, '').trim();
        if (!p) return;
        var o = readLine(p); o.status = 'excl'; lines.push(o);
      });
    }
    return { lines: lines, total: total };
  }

  // ---------------------------------------------------------------- pairing lines
  var PHRASES = [
    [/\b(debris|trash|waste)\s+(removal|haul\w*|disposal)\b/g, 'debris'], [/\bhaul(ing)?[\s-]+(off|away)\b/g, 'debris'],
    [/\btear[\s-]?(out|off)\b/g, 'demo'], [/\bvinyl\s+plank\b/g, 'lvp'], [/\b(exhaust|vent|ventilation)\s+fan\b/g, 'exhaustfan'], [/\brough[\s-]?in\b/g, 'rough'],
    [/\bsheet\s*rock\b|\bgypsum(\s+board)?\b|\bwall\s?board\b/g, 'drywall'], [/\bclean[\s-]?up\b/g, 'clean'], [/\bback\s?splash\b/g, 'backsplash']];
  var SYN = {
    demolition: 'demo', demolish: 'demo', removal: 'demo', remove: 'demo', hauling: 'debris', haul: 'debris', dumpster: 'debris', disposal: 'debris',
    cabinetry: 'cabinet', bathtub: 'tub', counter: 'countertop', countertops: 'countertop', electric: 'electrical', electrician: 'electrical', plumber: 'plumbing',
    painting: 'paint', painted: 'paint', floor: 'flooring', floors: 'flooring', tiling: 'tile', patching: 'patch', repair: 'patch', repairs: 'patch',
    cleaning: 'clean', lighting: 'light', receptacle: 'outlet', baseboard: 'trim', casing: 'trim', molding: 'trim', roofing: 'roof', shingle: 'roof',
    shingles: 'roof', duct: 'hvac', ductwork: 'hvac', frame: 'framing', insulate: 'insulation', permitting: 'permit' };
  var STOP = {};
  'old replace replacement rotten the a an of and or for to with in on at all new per as up off out price cost fee work labor material install installation installed supply furnish provide including item set existing recessed quartz granite lvp_ ls lump sum'.split(' ').forEach(function (w) { STOP[w] = 1; });
  var WEAK = { kitchen: 1, bathroom: 1, bath: 1, wall: 1, ceiling: 1, rough: 1, finish: 1, patch: 1, new: 1 };
  function tokens(desc) {
    var s = Tabla.norm(desc);
    PHRASES.forEach(function (p) { s = s.replace(p[0], ' ' + p[1] + ' '); });
    var out = {};
    s.split(/[^a-z]+/).forEach(function (w) {
      if (w.length < 2) return;
      if (SYN[w]) w = SYN[w];
      else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) { w = w.slice(0, -1); if (SYN[w]) w = SYN[w]; }
      if (!STOP[w]) out[w] = WEAK[w] ? 0.3 : 1;
    });
    if (!Object.keys(out).length) out[s.trim()] = 1;
    return out;
  }
  function score(a, b) {
    var inter = 0, sa = 0, sb = 0, w;
    for (w in a) { sa += a[w]; if (b[w]) inter += a[w]; }
    for (w in b) sb += b[w];
    if (!inter) return 0;
    var j = inter / (sa + sb - inter), cover = inter / Math.min(sa, sb), r = Math.max(j, cover >= 0.999 && Math.min(sa, sb) >= 1 ? 0.8 : 0);
    if (!!a.demo !== !!b.demo) r *= 0.3; // removing something is not installing it
    return r;
  }
  var TRADES = [['Permits & fees', /permit|inspection/], ['Cleanup & debris', /debris|clean/], ['Demolition', /demo/], ['Framing & carpentry', /framing|beam|stud|subfloor/],
    ['Plumbing', /plumbing|sink|faucet|toilet|drain|shower|tub|heater/], ['Electrical', /electrical|outlet|light|panel|switch|wiring|circuit/], ['HVAC', /hvac|furnace|vent|hood|exhaustfan/],
    ['Insulation', /insulation/], ['Drywall', /drywall|texture/], ['Painting', /paint|primer/], ['Countertops', /countertop/], ['Cabinets', /cabinet|vanity/],
    ['Tile', /tile|backsplash|grout/], ['Flooring', /flooring|lvp|hardwood|carpet/], ['Doors, windows & trim', /window|door|trim/], ['Roofing & exterior', /roof|gutter|siding|deck|fence/], ['Concrete & site', /concrete|excavat|grading|paving/]];
  function trade(tk) {
    var s = Object.keys(tk).join(' '), i;
    for (i = 0; i < TRADES.length; i++) if (TRADES[i][1].test(s)) return i;
    return TRADES.length;
  }
  function tradeName(i) { return i < TRADES.length ? TRADES[i][0] : 'Other'; }

  /* quotes: [{name, text}]; ov: {lineKey: {status, amount, group}} */
  function build(quotes, ov) {
    ov = ov || {};
    var rows = [], byId = {};
    var parsed = quotes.map(function (q, c) {
      var p = readQuote(q.text), seen = {};
      p.name = q.name || ('Contractor ' + 'ABCD'[c]);
      p.lines.forEach(function (l) {
        seen[l.raw + '|' + l.desc] = (seen[l.raw + '|' + l.desc] || 0) + 1;
        l.key = c + '|' + l.raw + '|' + l.desc + '|' + seen[l.raw + '|' + l.desc];
        l.tk = tokens(l.desc);
        var x = ov[l.key];
        if (x) { if (x.status) l.status = x.status; if (x.amount !== undefined) l.amount = x.amount; }
      });
      return p;
    });
    function newRow(l) { var r = { id: l.key, label: l.desc, tk: [l.tk], trade: trade(l.tk), lines: [[], [], [], []] }; rows.push(r); byId[r.id] = r; return r; }
    function put(r, c, l) { r.lines[c].push(l); r.tk.push(l.tk); l.row = r.id; }
    parsed.forEach(function (p, c) {
      var free = p.lines.filter(function (l) { return l.status !== 'skip'; }), pairs = [], used = {}, done = {};
      free.forEach(function (l, i) {
        rows.forEach(function (r, j) {
          var s = Math.max.apply(null, r.tk.map(function (t) { return score(l.tk, t); }));
          if (s >= 0.5) pairs.push([s, i, j]);
        });
      });
      pairs.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; });
      pairs.forEach(function (x) { if (done[x[1]] || used[x[2]]) return; done[x[1]] = used[x[2]] = 1; put(rows[x[2]], c, free[x[1]]); });
      free.forEach(function (l, i) { if (!done[i]) put(newRow(l), c, l); });
    });
    // manual moves
    parsed.forEach(function (p, c) {
      p.lines.forEach(function (l) {
        var x = ov[l.key], to = x && x.group;
        if (!to || l.status === 'skip' || to === l.row) return;
        var from = byId[l.row], dest = to === 'new' ? null : byId[to];
        if (to !== 'new' && !dest) return;
        from.lines[c].splice(from.lines[c].indexOf(l), 1);
        if (!dest) { dest = { id: 'own:' + l.key, label: l.desc, tk: [l.tk], trade: trade(l.tk), lines: [[], [], [], []] }; rows.push(dest); byId[dest.id] = dest; }
        dest.lines[c].push(l); l.row = dest.id;
      });
    });
    rows = rows.filter(function (r) { return r.lines.some(function (a) { return a.length; }); });
    rows.sort(function (a, b) { return a.trade - b.trade; });
    rows.forEach(function (r) {
      r.cells = parsed.map(function (p, c) {
        var a = r.lines[c], cell = { state: 'missing', amount: null, qty: null, unit: '' };
        if (!a.length) return cell;
        var has = function (s) { return a.some(function (l) { return l.status === s; }); };
        cell.state = has('allow') ? 'allow' : has('priced') ? 'priced' : has('incl') ? 'incl' : has('tbd') ? 'tbd' : 'excl';
        a.forEach(function (l) {
          if ((l.status === 'priced' || l.status === 'allow') && l.amount !== null) cell.amount = (cell.amount || 0) + l.amount;
          if (l.qty !== null && l.status !== 'excl') { cell.qty = (cell.qty || 0) + l.qty; cell.unit = l.unit; }
        });
        return cell;
      });
      var anyone = r.cells.some(function (x) { return x.state === 'priced' || x.state === 'allow' || x.state === 'incl'; });
      r.markup = r.lines.every(function (a) { return a.every(function (l) { return MARKUP.test(l.desc); }); });
      r.cells.forEach(function (x) { x.gap = !r.markup && anyone && (x.state === 'missing' || x.state === 'excl' || x.state === 'tbd'); });
      r.nobody = !anyone;
    });
    return { quotes: parsed, rows: rows };
  }

  /* plugs: {rowId|c: number}; level: {rowId: number} */
  function totals(M, plugs, level) {
    return M.quotes.map(function (p, c) {
      var sum = 0;
      p.lines.forEach(function (l) { if ((l.status === 'priced' || l.status === 'allow') && l.amount !== null) sum += l.amount; });
      var t = { name: p.name, sum: Tabla.redondear(sum, 2), stated: p.total, base: p.total !== null ? p.total : sum, added: 0, adj: 0, open: 0, gaps: 0, allow: 0 };
      M.rows.forEach(function (r) {
        var x = r.cells[c];
        if (x.gap) {
          t.gaps++;
          var v = plugs[r.id + '|' + c];
          if (typeof v === 'number' && isFinite(v)) t.added += v; else t.open++;
        }
        if (x.state === 'allow') {
          t.allow++;
          if (typeof level[r.id] === 'number' && x.amount !== null) t.adj += level[r.id] - x.amount;
        }
      });
      t.base = Tabla.redondear(t.base, 2); t.added = Tabla.redondear(t.added, 2); t.adj = Tabla.redondear(t.adj, 2);
      t.leveled = Tabla.redondear(t.base + t.added + t.adj, 2);
      t.noPrice = p.total === null && !p.lines.some(function (l) { return (l.status === 'priced' || l.status === 'allow') && l.amount !== null; });
      t.ok = !t.open && !t.noPrice;
      return t;
    });
  }

  function money2(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

  function questions(M, c, T) {
    var q = [], p = M.quotes[c];
    M.rows.forEach(function (r) {
      var x = r.cells[c], label = '"' + r.label + '"';
      if (x.gap && x.state === 'excl') q.push('Your quote excludes ' + label + '. What would you charge to add it, and who handles it if you do not?');
      else if (x.gap && x.state === 'tbd') q.push('Can you give a fixed price for ' + label + '? If not, what is the rate and the maximum?');
      else if (x.gap) q.push('I do not see ' + label + ' in your quote. Is it included in your price? If not, what would it cost?');
      if (r.markup && x.state === 'missing') q.push('Another quote lists ' + label + ' as a separate line. Is it already inside your total?');
      if (x.state === 'allow') q.push('What does your ' + (x.amount !== null ? money2(x.amount) + ' ' : '') + 'allowance for ' + label + ' cover (material, labor, installation), and how is a higher or lower actual cost billed?');
      if (x.state === 'incl' && p.total !== null) q.push('Please confirm that ' + label + ' is inside your total of ' + money2(p.total) + '.');
      if (x.qty !== null) {
        var max = 0;
        r.cells.forEach(function (y, k) { if (k !== c && y.qty !== null && y.unit === x.unit) max = Math.max(max, y.qty); });
        if (max && max > x.qty * 1.05) q.push('For ' + label + ' you list ' + Math.round(x.qty) + ' ' + x.unit + ' and another quote lists ' + Math.round(max) + '. How did you measure it?');
      }
    });
    var t = T[c];
    if (t.stated !== null && t.sum > 0 && Math.abs(t.stated - t.sum) > 1) q.push('Your priced lines add up to ' + money2(t.sum) + ' but your total is ' + money2(t.stated) + '. What makes up the difference?');
    M.rows.forEach(function (r) { if (r.nobody && r.cells[c].state !== 'missing') q.push('"' + r.label + '" is not in any quote. What would you charge for it?'); });
    q.push('What is your start date and duration, what is the payment schedule, and how are change orders priced and approved?');
    return q;
  }

  // ---------------------------------------------------------------- self test (values worked out by hand)
  window.__autoprueba = function () {
    var f = [];
    function eq(n, a, b) { if (a !== b) f.push(n + ': ' + a + ' != ' + b); }
    var a = readLine('Tile flooring 180 sf @ $9.50'); eq('qty x rate', a.amount, 1710); eq('unit', a.unit, 'SF');
    var b = readLine('Roofing 22 squares $8,800'); eq('squares to SF', b.qty, 2200); eq('amount', b.amount, 8800);
    eq('dash is not minus', readLine('Flashing - $650').amount, 650);
    eq('count is not a price', readLine('Install outlets 6').amount, null);
    var e = readQuote('Demo $900\nExclusions: permits, painting\nTotal: $900'); eq('excluded list', e.lines.filter(function (l) { return l.status === 'excl'; }).length, 2); eq('total line', e.total, 900);
    var M = build([{ text: 'Demolition $1,000\nPermit fees $500\nPainting $800' }, { text: 'Demo $1,200\nPermits: by owner' }], {});
    eq('rows', M.rows.length, 3);
    var T = totals(M, {}, {}); eq('open gaps', T[1].open, 2); eq('not comparable', T[1].ok, false);
    var plugs = {};
    M.rows.forEach(function (r) { if (r.cells[1].gap) plugs[r.id + '|1'] = /permit/i.test(r.label) ? 500 : 900; });
    T = totals(M, plugs, {}); eq('A', T[0].leveled, 2300); eq('B', T[1].leveled, 2600); eq('comparable', T[1].ok, true);
    var N = build([{ text: 'Countertops allowance $3,000' }, { text: 'Countertop $4,200' }], {}), lv = {}; lv[N.rows[0].id] = 4200;
    eq('one countertop row', N.rows.length, 1); eq('allowance leveled', totals(N, {}, lv)[0].leveled, 4200);
    eq('remove is not install', build([{ text: 'Remove cabinets $300' }, { text: 'Cabinet installation $5,000' }], {}).rows.length, 2);
    var B = build([{ text: 'Bathroom remodel\nInstall new tub $1,200\nExhaust fan $400\nTax $215\nTotal estimate: $1,815' }, { text: 'Bathtub $1,400\nVent fan $350' }], {});
    eq('tub and fan paired, title skipped', B.rows.length, 3); var U = totals(B, {}, {}); eq('tax is not a gap', U[1].gaps, 0); eq('total estimate line', U[0].base, 1815);
    return { ok: !f.length, detalle: f.join('; ') || '18 checks passed' };
  };

  // ---------------------------------------------------------------- screen
  if (!document.getElementById('cajas')) return;
  var EXAMPLE = [
    { name: 'Contractor A', text: 'Demolition\t$1,800\nDebris removal and dumpster\t$600\nRough plumbing\t$1,850\nElectrical - 6 outlets and 4 recessed lights\t$2,100\nDrywall repair 220 sf\t$990\nCabinet installation\t$8,600\nQuartz countertops allowance\t$3,500\nTile backsplash 32 sf @ $28 = $896\nLVP flooring 180 sf @ $7.50 = $1,350\nPainting\t$1,200\nPermit fees\t$650\nFinal cleaning\t$300\nTotal: $23,836' },
    { name: 'Contractor B', text: 'Demo $1,900\nPlumbing rough-in $2,100\nElectrical (outlets, recessed lighting) $2,350\nDrywall patching 220 SF $900\nInstall cabinets $9,400\nCountertop allowance (quartz) $2,500\nLVP flooring 150 sf $1,050\nExclusions:\nPermits, painting, backsplash tile, debris hauling, final cleaning\nTotal: $20,200' },
    { name: 'Contractor C', text: 'Demolition 2,100\nDumpster and haul-off 550\nPlumbing 2,050\nElectrical 2,300\nDrywall 220 sq ft 1,100\nCabinets install 8,900\nQuartz countertops 4,200\nBacksplash tile 32 sf 960\nVinyl plank flooring (LVP) 180 sf 1,440\nPaint walls and ceiling: included\nPermits: by owner\nTotal: $23,600' }];
  var KEY = 'quote-leveler-v1';
  var S = { quotes: [{ name: '', text: '' }, { name: '', text: '' }, { name: '', text: '' }], ov: {}, plugs: {}, level: {}, done: false };
  var M = null;
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag), k;
    for (k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage blocked: the tool still works */ } }
  function parseInput(v) { var n = Tabla.numero(v); return isFinite(n) ? n : null; }

  function boxes() {
    var box = $('cajas'); box.textContent = '';
    S.quotes.forEach(function (q, c) {
      var card = el('div', { 'class': 'tarjeta cot' }), L = 'ABCD'[c];
      var n = el('input', { type: 'text', 'aria-label': 'Name of contractor ' + L, placeholder: 'Contractor ' + L }); n.value = q.name;
      var t = el('textarea', { rows: '11', 'aria-label': 'Quote from contractor ' + L, spellcheck: 'false', placeholder: 'Demolition $1,800\nDrywall 220 sf $990\nPermits: by owner\nTotal: $2,790' }); t.value = q.text;
      n.addEventListener('input', function () { q.name = n.value; save(); });
      t.addEventListener('input', function () { q.text = t.value; save(); if (S.done) $('aviso').textContent = 'Quotes changed. Press "Compare quotes" to update the results.'; });
      card.appendChild(n); card.appendChild(t); box.appendChild(card);
    });
    $('bCuarto').hidden = S.quotes.length >= 4;
  }

  function compare(scroll) {
    var filled = [];
    S.quotes.forEach(function (q) { if (q.text.trim()) filled.push(q); });
    if (filled.length < 2) { $('aviso').textContent = 'Paste at least two quotes first.'; $('salida').hidden = true; S.done = false; save(); return; }
    // empty boxes go to the end so column numbers stay stable
    if (S.quotes.slice(0, filled.length).some(function (q) { return !q.text.trim(); })) { S.quotes = filled; S.ov = {}; S.plugs = {}; boxes(); }
    $('aviso').textContent = '';
    M = build(filled, S.ov);
    S.done = true; save();
    $('salida').hidden = false;
    matrix(); readTable(); results();
    if (scroll) $('h2p').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function results() {
    var T = totals(M, S.plugs, S.level), box = $('totales'); box.textContent = '';
    var all = T.every(function (t) { return t.ok; }), min = Math.min.apply(null, T.map(function (t) { return t.leveled; }));
    T.forEach(function (t) {
      var card = el('div', { 'class': 'tarjeta' });
      card.appendChild(el('h3', {}, t.name));
      card.appendChild(el('div', { 'class': 'resultado' }, t.noPrice ? 'No price found' : money2(t.leveled)));
      card.appendChild(el('p', { 'class': t.ok ? 'ok pequeno' : 'mal pequeno' }, t.ok ? (all && t.leveled === min ? 'Lowest leveled total' : 'All gaps estimated') : 'NOT comparable: ' + (t.noPrice ? 'add a price or a Total line' : t.open + (t.open === 1 ? ' gap' : ' gaps') + ' without an estimate')));
      var ul = el('p', { 'class': 'pequeno tenue' });
      ul.textContent = 'Quoted ' + money2(t.base) + ' · your estimates +' + money2(t.added) + (t.adj ? ' · allowance adjustment ' + (t.adj > 0 ? '+' : '') + money2(t.adj) : '') + ' · ' + t.gaps + (t.gaps === 1 ? ' gap' : ' gaps') + ' · ' + t.allow + (t.allow === 1 ? ' allowance' : ' allowances');
      card.appendChild(ul);
      if (t.stated !== null && t.sum > 0 && Math.abs(t.stated - t.sum) > 1) card.appendChild(el('p', { 'class': 'pequeno mal' }, 'Lines add to ' + money2(t.sum) + ', total says ' + money2(t.stated) + '.'));
      box.appendChild(card);
    });
    var v = $('veredicto');
    if (all) {
      var low = T.filter(function (t) { return t.leveled === min; }).map(function (t) { return t.name; });
      var asQuoted = T.slice().sort(function (a, b) { return a.base - b.base; })[0];
      v.textContent = 'With your estimates, ' + low.join(' and ') + (low.length > 1 ? ' tie' : ' is') + ' lowest at ' + money2(min) + '. The lowest price as quoted was ' + asQuoted.name + ' (' + money2(asQuoted.base) + '). Estimates are not offers: confirm them in writing.';
    } else v.textContent = 'No lowest quote yet. Fill every red cell below so the totals cover the same scope.';
    var Q = $('preguntas'); Q.textContent = '';
    M.quotes.forEach(function (p, c) {
      var card = el('div', { 'class': 'tarjeta' }), list = questions(M, c, T);
      var area = el('textarea', { rows: '10', 'aria-label': 'Questions for ' + p.name, readonly: '' });
      area.value = 'Questions about your quote:\n' + list.map(function (q, i) { return (i + 1) + '. ' + q; }).join('\n');
      var b = el('button', { type: 'button', 'class': 'mini' }, 'Copy questions');
      b.addEventListener('click', function () {
        function done() { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy questions'; }, 1500); }
        function old() { area.select(); try { document.execCommand('copy'); done(); } catch (e) { b.textContent = 'Press Ctrl+C'; } }
        if (navigator.clipboard) navigator.clipboard.writeText(area.value).then(done, old); else old();
      });
      card.appendChild(el('h3', {}, p.name + ' (' + list.length + ')')); card.appendChild(area); card.appendChild(b); Q.appendChild(card);
    });
  }

  var STATE = { priced: 'Priced', allow: 'Allowance', incl: 'Included, no separate price', excl: 'Excluded', tbd: 'TBD', missing: 'Not mentioned', skip: 'Ignore (note)' };
  function matrix() {
    var t = $('matriz'); t.textContent = '';
    var head = el('tr'); head.appendChild(el('th', {}, 'Scope'));
    M.quotes.forEach(function (p) { head.appendChild(el('th', {}, p.name)); });
    t.appendChild(head);
    var last = -1;
    M.rows.forEach(function (r) {
      if (r.trade !== last) { last = r.trade; var tr0 = el('tr'); var th = el('th', { colspan: String(M.quotes.length + 1) }, tradeName(last)); tr0.appendChild(th); t.appendChild(tr0); }
      var tr = el('tr'), first = el('td', {}, r.label);
      if (r.nobody) first.appendChild(el('span', { 'class': 'marca-e mal' }, 'In no quote'));
      if (r.cells.some(function (x) { return x.state === 'allow'; })) {
        var lv = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'level to $', 'aria-label': 'Level allowances for ' + r.label });
        if (typeof S.level[r.id] === 'number') lv.value = S.level[r.id];
        lv.addEventListener('input', function () { var n = parseInput(lv.value); if (n === null) delete S.level[r.id]; else S.level[r.id] = n; save(); results(); });
        first.appendChild(lv);
      }
      tr.appendChild(first);
      r.cells.forEach(function (x, c) {
        var td = el('td', { 'class': x.gap ? 'hueco' : x.state === 'allow' ? 'lleno' : '' });
        td.appendChild(el('span', { 'class': 'marca-e' }, STATE[x.state]));
        if (x.amount !== null) td.appendChild(el('span', {}, money2(x.amount)));
        if (x.qty !== null) td.appendChild(el('span', { 'class': 'pequeno tenue' }, ' (' + Tabla.redondear(x.qty, 1).toLocaleString('en-US') + ' ' + x.unit + (x.amount && x.qty ? ', ' + money2(Tabla.redondear(x.amount / x.qty, 2)) + '/' + x.unit : '') + ')'));
        if (x.gap) {
          var k = r.id + '|' + c, inp = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'your estimate', 'aria-label': 'Estimate for ' + r.label + ', ' + M.quotes[c].name, 'data-k': k });
          if (typeof S.plugs[k] === 'number') { inp.value = S.plugs[k]; td.className = 'prov'; }
          inp.addEventListener('input', function () { var n = parseInput(inp.value); if (n === null) delete S.plugs[k]; else S.plugs[k] = n; td.className = n === null ? 'hueco' : 'prov'; save(); results(); });
          td.appendChild(inp);
        }
        tr.appendChild(td);
      });
      t.appendChild(tr);
    });
  }

  function readTable() {
    var box = $('leido'), open = {};
    Array.prototype.forEach.call(box.querySelectorAll('details'), function (d, i) { open[i] = d.open; });
    box.textContent = '';
    M.quotes.forEach(function (p, c) {
      var d = el('details'), warns = p.lines.filter(function (l) { return l.warn; }).length;
      if (open[c]) d.open = true;
      d.appendChild(el('summary', {}, p.name + ': ' + p.lines.length + ' lines read' + (p.total !== null ? ', total ' + money2(p.total) : ', no Total line') + (warns ? ' · ' + warns + ' to check' : '')));
      var w = el('div', { 'class': 'tabla-scroll' }), t = el('table', { 'class': 'leido' }), h = el('tr');
      ['Line', 'Read as', 'Amount', 'Scope row'].forEach(function (x) { h.appendChild(el('th', {}, x)); });
      t.appendChild(h);
      p.lines.forEach(function (l) {
        var tr = el('tr'), a = el('td', {}, l.raw.replace(/\t+/g, ' '));
        if (l.warn) a.appendChild(el('span', { 'class': 'pequeno mal', style: 'display:block' }, l.warn));
        var st = el('select', { 'aria-label': 'How to read: ' + l.desc });
        ['priced', 'allow', 'incl', 'excl', 'tbd', 'skip'].forEach(function (k) { var o = el('option', { value: k }, STATE[k]); if (l.status === k) o.selected = true; st.appendChild(o); });
        var am = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Amount: ' + l.desc }); if (l.amount !== null) am.value = l.amount;
        var gr = el('select', { 'aria-label': 'Scope row: ' + l.desc });
        M.rows.forEach(function (r) { var o = el('option', { value: r.id }, r.label); if (r.id === l.row) o.selected = true; gr.appendChild(o); });
        if (M.rows.every(function (r) { return r.id !== l.row || r.lines.reduce(function (s, x) { return s + x.length; }, 0) > 1; })) gr.appendChild(el('option', { value: 'new' }, '+ Its own row'));
        gr.disabled = l.status === 'skip';
        function set(prop, val) { (S.ov[l.key] = S.ov[l.key] || {})[prop] = val; compare(false); }
        st.addEventListener('change', function () { set('status', st.value); });
        am.addEventListener('change', function () { set('amount', parseInput(am.value)); });
        gr.addEventListener('change', function () { set('group', gr.value); });
        [a, st, am, gr].forEach(function (n, i) { if (!i) { tr.appendChild(n); return; } var td = el('td'); td.appendChild(n); tr.appendChild(td); });
        t.appendChild(tr);
      });
      w.appendChild(t); d.appendChild(w); box.appendChild(d);
    });
  }

  $('bEjemplo').addEventListener('click', function () {
    if (S.quotes.some(function (q) { return q.text.trim() && !EXAMPLE.some(function (x) { return x.text === q.text; }); }) && !window.confirm('Replace your quotes with the example?')) return;
    S = { quotes: JSON.parse(JSON.stringify(EXAMPLE)), ov: {}, plugs: {}, level: {}, done: false };
    boxes(); compare(true);
  });
  $('bLimpiar').addEventListener('click', function () {
    if (S.quotes.some(function (q) { return q.text.trim(); }) && !window.confirm('Erase the quotes and estimates saved in this browser?')) return;
    S = { quotes: [{ name: '', text: '' }, { name: '', text: '' }, { name: '', text: '' }], ov: {}, plugs: {}, level: {}, done: false };
    save(); boxes(); $('salida').hidden = true; $('aviso').textContent = '';
  });
  $('bCuarto').addEventListener('click', function () { S.quotes.push({ name: '', text: '' }); save(); boxes(); });
  $('bComparar').addEventListener('click', function () { compare(true); });
  $('bRellenar').addEventListener('click', function () {
    M.rows.forEach(function (r) {
      var max = null;
      r.cells.forEach(function (x) { if (x.amount !== null && (max === null || x.amount > max)) max = x.amount; });
      r.cells.forEach(function (x, c) { var k = r.id + '|' + c; if (x.gap && S.plugs[k] === undefined && max !== null) S.plugs[k] = max; });
    });
    save(); matrix(); results();
  });
  $('bCSV').addEventListener('click', function () {
    var head = ['Trade', 'Scope item'];
    M.quotes.forEach(function (p) { head.push(p.name + ' status', p.name + ' quoted', p.name + ' your estimate'); });
    var out = [head];
    M.rows.forEach(function (r) {
      var f = [tradeName(r.trade), r.label];
      r.cells.forEach(function (x, c) { var v = S.plugs[r.id + '|' + c]; f.push(STATE[x.state], x.amount === null ? '' : x.amount, x.gap && v !== undefined ? v : ''); });
      out.push(f);
    });
    var T = totals(M, S.plugs, S.level);
    [['Quoted price', 'base'], ['Your gap estimates', 'added'], ['Allowance adjustment', 'adj'], ['Leveled total', 'leveled'], ['Gaps without estimate', 'open']].forEach(function (k) {
      var f = ['Summary', k[0]];
      T.forEach(function (t) { f.push('', t[k[1]], ''); });
      out.push(f);
    });
    Tabla.descargarCSV('quote-comparison.csv', out);
  });
  $('bImprimir').addEventListener('click', function () { window.print(); });
  $('bRespaldo').addEventListener('click', function () { Tabla.descargar('quote-leveler-backup.json', JSON.stringify(S, null, 1), 'application/json'); });
  $('fRestaurar').addEventListener('change', function () {
    var f = this.files[0], input = this;
    if (!f) return;
    f.text().then(function (t) {
      var d = JSON.parse(t);
      if (!Array.isArray(d.quotes) || d.quotes.length > 4 || !d.quotes.every(function (q) { return typeof q.text === 'string'; })) throw new Error('bad');
      S = { quotes: d.quotes, ov: d.ov || {}, plugs: d.plugs || {}, level: d.level || {}, done: false };
      boxes(); compare(true); input.value = '';
    }).catch(function () { $('aviso').textContent = 'That file is not a backup from this tool.'; input.value = ''; });
  });

  try { var old = JSON.parse(localStorage.getItem(KEY)); if (old && Array.isArray(old.quotes)) S = old; } catch (e) { /* nothing saved */ }
  boxes();
  if (S.done) compare(false);
})();
