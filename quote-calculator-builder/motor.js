/* Shared engine. The same functions draw the preview and are written into the copied block. */
function qcNum(v) {
  var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,(?=\d{3}(\D|$))/g, ''));
  return isFinite(n) && n > 0 ? n : 0;
}
function qcRange(total, min, spread, step) {
  function fix(x) {
    if (step > 0) x = Math.round(x / step) * step;
    return Math.max(Math.round(x * 100) / 100, min || 0);
  }
  var p = (spread || 0) / 100;
  return { low: fix(total * (1 - p)), high: fix(total * (1 + p)) };
}
function qcMoney(cur, n) {
  var whole = Math.abs(n - Math.round(n)) < 0.005;
  return cur + n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}
function qcRender(host, cfg, inputs, compute) {
  var root = host.shadowRoot || host.attachShadow({ mode: 'open' });
  root.textContent = '';
  var hex = /^#[0-9a-f]{6}$/i.test(cfg.color) ? cfg.color : '#1f5f8b';
  var lum = (parseInt(hex.substr(1, 2), 16) * 299 + parseInt(hex.substr(3, 2), 16) * 587 + parseInt(hex.substr(5, 2), 16) * 114) / 1000;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  var style = el('style');
  style.textContent = ':host{all:initial;display:block}*{box-sizing:border-box}' +
    '.box{font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#222;background:#fff;border:1px solid #d9d9d9;border-radius:12px;padding:20px;max-width:520px;margin:0 auto;text-align:left}' +
    'h3{margin:0 0 6px;font-size:21px;line-height:1.25}p{margin:0 0 12px}.f{margin:0 0 12px}label{display:block;font-weight:600;font-size:14px;margin:0 0 4px}' +
    'input,select{font:inherit;color:#222;background:#fff;border:1px solid #bbb;border-radius:8px;padding:9px 10px;width:100%;margin:0}' +
    '.two{display:flex;gap:8px}.two>div{flex:1;min-width:0}small{display:block;font-size:12px;color:#666}' +
    '.ck{display:flex;gap:8px;align-items:center;font-weight:600;font-size:14px}.ck input{width:18px;height:18px}' +
    '.res{background:#f4f4f4;border-radius:10px;padding:14px;margin:14px 0 10px}.big{font-size:28px;font-weight:750}ul{margin:6px 0 0;padding-left:18px;font-size:14px}' +
    '.btns{display:flex;flex-wrap:wrap;gap:8px}a.b,button.b{font:inherit;font-weight:650;text-decoration:none;cursor:pointer;border-radius:8px;padding:10px 16px;border:1px solid ' + hex + ';background:' + hex + ';color:' + (lum > 160 ? '#111' : '#fff') + '}' +
    'button.alt{background:#fff;color:#222;border-color:#bbb}textarea{width:100%;height:140px;margin-top:8px;font:13px monospace}.note{font-size:13px;color:#666;margin:10px 0 0}';
  root.appendChild(style);
  var box = el('div', 'box');
  root.appendChild(box);
  box.appendChild(el('h3', '', cfg.title || 'Get an estimate'));
  if (cfg.intro) box.appendChild(el('p', '', cfg.intro));
  var getters = [];
  function numberInput(value, label) {
    var i = el('input');
    i.type = 'number'; i.min = '0'; i.step = 'any'; i.inputMode = 'decimal'; i.value = value; i.setAttribute('aria-label', label);
    i.addEventListener('input', update);
    return i;
  }
  inputs.forEach(function (f) {
    var wrap = el('div', 'f');
    box.appendChild(wrap);
    if (f.type === 'check') {
      var lab = el('label', 'ck'), c = el('input');
      c.type = 'checkbox'; c.checked = !!f.def; c.addEventListener('change', update);
      lab.appendChild(c); lab.appendChild(el('span', '', f.label)); wrap.appendChild(lab);
      getters.push({ f: f, get: function () { return c.checked; }, text: function () { return c.checked ? 'Yes' : 'No'; } });
      return;
    }
    wrap.appendChild(el('label', '', f.label));
    if (f.type === 'choice') {
      var s = el('select');
      s.setAttribute('aria-label', f.label);
      f.options.forEach(function (o, k) { var op = el('option', '', o.label); op.value = k; s.appendChild(op); });
      s.value = f.def || 0; s.addEventListener('change', update); wrap.appendChild(s);
      getters.push({ f: f, get: function () { return +s.value; }, text: function () { return f.options[+s.value].label; } });
    } else if (f.type === 'area') {
      var two = el('div', 'two'), a = el('div'), b = el('div');
      var l = numberInput(f.defL, f.label + ' length'), w = numberInput(f.defW, f.label + ' width');
      a.appendChild(l); a.appendChild(el('small', '', 'Length')); b.appendChild(w); b.appendChild(el('small', '', 'Width'));
      two.appendChild(a); two.appendChild(b); wrap.appendChild(two);
      getters.push({ f: f, get: function () { return { l: qcNum(l.value), w: qcNum(w.value) }; }, text: function () { return qcNum(l.value) + ' x ' + qcNum(w.value); } });
    } else {
      var n = numberInput(f.def, f.label);
      wrap.appendChild(n);
      getters.push({ f: f, get: function () { return qcNum(n.value); }, text: function () { return String(qcNum(n.value)); } });
    }
  });
  var res = el('div', 'res'), big = el('div', 'big'), list = el('ul');
  res.setAttribute('aria-live', 'polite');
  res.appendChild(el('small', '', cfg.resultLabel || 'Estimated price'));
  res.appendChild(big); res.appendChild(list); box.appendChild(res);
  var btns = el('div', 'btns');
  box.appendChild(btns);
  var mail = null, wa = null, message = '';
  if (cfg.email) { mail = el('a', 'b', 'Email this quote'); mail.target = '_blank'; mail.rel = 'noopener'; btns.appendChild(mail); }
  var digits = String(cfg.whatsapp || '').replace(/\D/g, '');
  if (digits) { wa = el('a', 'b', 'Send on WhatsApp'); wa.target = '_blank'; wa.rel = 'noopener'; btns.appendChild(wa); }
  var copy = el('button', 'b alt', 'Copy details');
  copy.type = 'button'; btns.appendChild(copy);
  var fallback = el('textarea');
  fallback.hidden = true; fallback.readOnly = true; fallback.setAttribute('aria-label', 'Quote details');
  box.appendChild(fallback);
  copy.addEventListener('click', function () {
    function show() { fallback.hidden = false; fallback.value = message; fallback.select(); }
    if (navigator.clipboard) navigator.clipboard.writeText(message).then(function () { copy.textContent = 'Copied'; }, show);
    else show();
  });
  if (cfg.note) box.appendChild(el('p', 'note', cfg.note));
  function update() {
    var v = {};
    getters.forEach(function (g) { v[g.f.id] = g.get(); });
    var out = compute(cfg, v);
    var r = qcRange(out.total, cfg.min, cfg.spread, cfg.step);
    var price = r.low === r.high ? qcMoney(cfg.currency, r.low) : qcMoney(cfg.currency, r.low) + ' to ' + qcMoney(cfg.currency, r.high);
    big.textContent = price;
    list.textContent = '';
    (out.details || []).forEach(function (d) { list.appendChild(el('li', '', d)); });
    message = 'Quote request: ' + (cfg.title || '') + '\n\n' + getters.map(function (g) { return g.f.label + ': ' + g.text(); }).join('\n') +
      '\n\nEstimate shown: ' + price + (out.details && out.details.length ? '\n' + out.details.join('\n') : '') + '\n\nMy name:\nAddress or ZIP:\nBest time to reach me:';
    fallback.value = message;
    copy.textContent = 'Copy details';
    if (mail) mail.href = 'mailto:' + encodeURIComponent(cfg.email).replace('%40', '@') + '?subject=' + encodeURIComponent('Quote request: ' + (cfg.title || '')) + '&body=' + encodeURIComponent(message);
    if (wa) wa.href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  }
  update();
}
/* Rule used by the builder: start with the base price and apply the fields from top to bottom. */
function qcCompute(cfg, v) {
  var total = +cfg.base || 0;
  function apply(o) { if (o.op === 'x') total *= o.v; else total += o.v; }
  cfg.fields.forEach(function (f) {
    var x = v[f.id];
    if (f.type === 'number') total += qcNum(x) * f.rate;
    else if (f.type === 'area') total += qcNum(x && x.l) * qcNum(x && x.w) * f.rate;
    else if (f.type === 'choice') { if (f.options[x]) apply(f.options[x]); }
    else if (x) apply(f);
  });
  return { total: Math.max(total, 0), details: [] };
}
function qcBlock(cfg, id, inputsExpr, compute) {
  var json = JSON.stringify(cfg).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  var code = [qcNum, qcRange, qcMoney, qcRender, compute].map(String).join('\n').replace(/\r/g, '').replace(/\n[ \t]*(?=\n)/g, '');
  return '<!-- Quote calculator: paste this whole block into an HTML / Code block -->\n' +
    '<div id="' + id + '"><noscript>Please enable JavaScript to see the price calculator.</noscript></div>\n' +
    '<script>\n(function () {\nvar cfg = /*qc-config-start*/' + json + '/*qc-config-end*/;\n' + code +
    '\nqcRender(document.getElementById("' + id + '"), cfg, ' + inputsExpr + ', ' + compute.name + ');\n})();\n</scr' + 'ipt>\n';
}
function qcReadBlock(text) {
  var m = String(text).match(/\/\*qc-config-start\*\/([\s\S]*?)\/\*qc-config-end\*\//);
  return JSON.parse(m ? m[1] : text);
}
