/* Quote reader. Runs entirely in the browser; nothing is sent anywhere. */
(function () {
  'use strict';
  function norm(s) { return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function variants(t) {
    var v = [t];
    if (t.length > 3 && t.slice(-1) === 's') v.push(t.slice(0, -1));
    if (t.length > 4 && t.slice(-2) === 'es') v.push(t.slice(0, -2));
    return v;
  }
  function words(s) { return String(s).match(/[A-Za-zÀ-ÿ]+[0-9²³]?(?:['.][A-Za-zÀ-ÿ0-9]+)*|[0-9]+(?:[.,\/x][0-9]+)*[A-Za-z%"]*|[^\s]/g) || []; }

  // ---------------------------------------------------------------- glossary
  var TERMS = [], INDEX = {}, UNITS = {};
  (function () {
    var cat = 'gen';
    window.GLOSARIO_TXT.split('\n').forEach(function (l) {
      l = l.trim(); if (!l) return;
      if (l[0] === '#') { cat = l.slice(1); return; }
      var p = l.split('|'), t = { es: p[0], en: p[1], note: p[2] || '', cat: cat, k: norm(p[0]).split(/\s+/) };
      TERMS.push(t);
      variants(t.k[0]).forEach(function (v) { (INDEX[v] = INDEX[v] || []).push(t); });
    });
    window.UNIDADES_TXT.split('\n').forEach(function (l) {
      var p = l.trim().split('|'); if (p.length < 2) return;
      UNITS[norm(p[0])] = { es: p[0], en: p[1], note: p[2] || '' };
    });
  })();
  function same(a, b) { if (a === b) return true; var va = variants(a), vb = variants(b); return va.some(function (x) { return vb.indexOf(x) > -1; }); }

  var SMALL = { de: 'of', del: 'of the', la: 'the', el: 'the', los: 'the', las: 'the', en: 'in', con: 'with', sin: 'without', y: 'and', e: 'and', o: 'or', u: 'or', para: 'for', por: 'per/by', un: 'a', una: 'a', a: 'to', al: 'to the', que: 'that', se: '', no: 'not', su: 'its', sobre: 'on', entre: 'between', hasta: 'up to', desde: 'from', segun: 'according to', tipo: 'type', marca: 'brand', similar: 'similar', etc: 'etc.', cada: 'each', todo: 'all', toda: 'all', incluye: 'includes', incluyen: 'include',
    ejemplo: 'example', inventado: 'invented', fria: 'cold', frio: 'cold', caliente: 'hot', blanco: 'white', blanca: 'white', negro: 'black', liso: 'smooth', fino: 'fine', grueso: 'coarse', alto: 'high', bajo: 'low', simple: 'plain', doble: 'double', corrido: 'continuous', interiores: 'interior', exteriores: 'exterior', nacional: 'locally made', importado: 'imported', antiguo: 'old', completo: 'complete', completa: 'complete', principal: 'main', posterior: 'rear', frontal: 'front', lateral: 'side', metalico: 'metal', metalica: 'metal', electrico: 'electrical', electrica: 'electrical', sanitario: 'plumbing', varias: 'various', varios: 'various', general: 'general', pequeno: 'small', grande: 'large', una_vez: 'once', dos: 'two', tres: 'three', pvc: 'PVC', incluido: 'included', incluida: 'included', incluidos: 'included', precio: 'price', precios: 'prices', trabajo: 'work', trabajos: 'work', puesto: 'placed', zona: 'area', parte: 'part', nueva: 'new', nuevos: 'new', nuevas: 'new', existentes: 'existing', altura: 'height', espesor: 'thickness', calidad: 'quality', color: 'color', medida: 'size', medidas: 'sizes' };

  function findTerms(text) {
    var raw = words(text), k = raw.map(norm), out = [], i = 0;
    while (i < k.length) {
      var best = null;
      variants(k[i]).forEach(function (v) {
        (INDEX[v] || []).forEach(function (t) {
          if (i + t.k.length > k.length) return;
          for (var j = 0; j < t.k.length; j++) if (!same(k[i + j], t.k[j])) return;
          // exact form wins over singular/plural guess
          if (!best || t.k.length > best.k.length || (t.k.length === best.k.length && t.k.join(' ') === k.slice(i, i + t.k.length).join(' '))) best = t;
        });
      });
      // short words that are only unit-like or connectors never count as trade terms
      if (best && !(best.k.length === 1 && SMALL.hasOwnProperty(k[i]) && best.es !== 'incluye')) { out.push({ term: best, i: i, n: best.k.length }); i += best.k.length; }
      else { out.push({ term: null, i: i, n: 1, raw: raw[i] }); i++; }
    }
    return out;
  }
  function gloss(text) {
    var out = [];
    findTerms(text).forEach(function (m) {
      if (m.term) { out.push(m.term.en.replace(/ \(.*?\)/g, '')); return; }
      var k = norm(m.raw);
      if (SMALL.hasOwnProperty(k)) { if (SMALL[k]) out.push(SMALL[k]); }
      else if (UNITS[k]) out.push(UNITS[k].en.replace(/ \(.*?\)/g, ''));
      else if (/^[a-z]{2,}$/.test(k)) out.push('‹' + m.raw + '›');
      else out.push(m.raw);
    });
    return out.join(' ').replace(/ ([,.;:)])/g, '$1').replace(/\( /g, '(');
  }

  // ---------------------------------------------------------------- numbers
  var CUR = /^(us\$|usd|\$|€|eur|mxn|s\/|dolar|dolares|dls|peso|pesos|euro|euros)$/i;
  function detectFormat(text) {
    var comma = 0, dot = 0;
    (text.match(/\d[\d.,]*\d/g) || []).forEach(function (n) {
      if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(n) || /^\d+,\d{2}$/.test(n)) comma++;
      else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(n) || /^\d+\.\d{2}$/.test(n)) dot++;
    });
    return comma > dot ? 'auto-comma' : 'auto-dot';
  }
  function num(tok, fmt) {
    var s = String(tok).replace(/us\$|usd|eur|mxn|[$€()\s]/gi, '').replace(/[.,;:]+$/, '');
    if (!/^-?\d+([.,]\d+)*$/.test(s)) return NaN;
    // automatic mode: a single group of exactly three digits is a thousands separator, not decimals
    if (/^auto/.test(fmt) && /^-?[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return Number(s.replace(/[.,]/, ''));
    if (s.indexOf('.') > -1 && s.indexOf(',') > -1) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (/comma/.test(fmt)) { s = /^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : (s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.')); }
    else { s = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s) ? s.replace(/\./g, '') : s.replace(',', '.')); }
    return Number(s);
  }
  function money(n) { return (Math.round((n + 1e-9) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function qtyText(n) { return Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 }); }
  function unitOf(tok) { var k = norm(tok).replace(/\.$/, ''); return UNITS[k] ? k : null; }

  // ---------------------------------------------------------------- lines
  var SUMMARY = /^(sub[ -]?total|total|gran total|valor total|iva|i\.v\.a\.?|impuestos?|descuento|anticipo|adelanto|abono|saldo|importe total)\b/;
  var CONDITION = /^(son\b|forma de pago|formas de pago|plazo|tiempo|validez|garantia|nota|notas|observacion|incluye|no incluye|no se incluye|no incluido|condiciones|fecha|cliente|proyecto|obra:|direccion|cotizacion|presupuesto|proforma|telefono|celular|correo|ruc|cedula|rfc|atentamente|sr\b|sra\b|senor|precios?\b|los precios|se requiere|ubicacion|contratista|para:|de:|inicio)/;

  function parseLine(line, fmt) {
    var r = { raw: line.trim(), kind: 'other', qty: null, unit: null, pu: null, total: null, amounts: [], flags: [], number: '' };
    var s = r.raw.replace(/[|\t]+/g, '  ').replace(/^[\s•\-–*·]+/, '');
    var m = s.match(/^(\d{1,3}(?:\.\d{1,2})*)(?:\s*[.)\-–]+\s+|\s+)(?=\S)/);
    if (m) {
      var after = s.slice(m[0].length).split(/\s+/)[0];
      var rest0 = s.slice(m[0].length);
      var pointRow = /^puntos?\s+de\b/i.test(rest0) && /(\d[\d.,]*[\s$]+){2}\d[\d.,]*\s*$/.test(rest0);
      if (/[.)\-–]/.test(m[0]) || pointRow || (!unitOf(after) && !CUR.test(after) && !/^[x×\d]/i.test(after))) { r.number = m[1]; s = s.slice(m[0].length); }
    }
    var head = norm(s);
    if (/cantidad|cant\./.test(head) && /(unit|total|descrip)/.test(head) && !/\d/.test(head)) { r.kind = 'header'; r.desc = s; return r; }
    if (SUMMARY.test(head)) {
      r.kind = 'summary'; r.desc = s;
      r.label = head.match(SUMMARY)[1].replace(/[ -]/g, '');
      var pct = s.match(/(\d+(?:[.,]\d+)?)\s*%/); r.pct = pct ? num(pct[1], 'comma') : null;
      var rest = s.replace(/\d+(?:[.,]\d+)?\s*%/g, ' ').split(/[\s:=]+/).map(function (t) { return num(t, fmt); }).filter(function (n) { return !isNaN(n); });
      r.total = rest.length ? rest[rest.length - 1] : null;
      return r;
    }
    if (CONDITION.test(head)) { r.kind = 'condition'; r.desc = s; return r; }
    // separate glued symbols, then read the block of numbers at the end of the line
    var t = s.replace(/(US\$|\$|€)\s*/g, ' $ ').replace(/(\d)\s*[x×*]\s*\$?\s*(?=\d+[.,]\d{2}\b)/g, '$1 x ').replace(/=/g, ' = ').replace(/(\d)(m2|m3|m²|m³|ml)\b/gi, '$1 $2').split(/\s+/).filter(Boolean);
    var i = t.length - 1, tail = [], unit = null, mult = false, each = false, sawMoney = false;
    // "18 dólares el metro", "45 por punto": the last number is a unit price
    var per = t.join(' ').match(/(\d[\d.,]*(?:\s+(?:d[oó]lares|usd|pesos|euros))?)\s+(?:el|la|por|cada)\s+(metro(?:\s+(?:cuadrado|lineal|c[uú]bico))?|m2|m3|ml|punto|unidad|uno)\s*\.?$/i);
    if (per) { t = t.join(' ').slice(0, per.index + per[1].length).split(' '); i = t.length - 1; each = true; }
    while (i >= 0) {
      var tk = t[i], k = norm(tk).replace(/[:;]+$/, ''), n = num(tk, fmt);
      if (!isNaN(n)) tail.unshift({ n: n, raw: tk, money: t[i - 1] === '$' });
      else if (CUR.test(k)) sawMoney = true;
      else if (/^(x|×|\*)$/.test(k)) mult = true;
      else if (/^(c\/u|cada|uno|p\.?u\.?)$/.test(k)) each = true;
      else if (unitOf(k) && unit === null) { unit = unitOf(k); }
      else if (!/^(=|-|–|—|:|,|\.|total:?|valor:?|precio:?|a)$/.test(k)) break;
      i--;
    }
    var desc = t.slice(0, i + 1).join(' ').replace(/\$ /g, '$').replace(/[\s:\-–=,]+$/, '');
    var h = desc.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(m2|m3|m²|m³|ml|m\.l|u|und|unid|unidades|pzas?|ptos?|puntos?|qq|sacos?|gl|glb|global|metros)(?=\s|$|\.)/i);
    if (h && !unit) unit = unitOf(h[2]) || (norm(h[2]) === 'metros' ? 'm' : norm(h[2]) === 'unidades' ? 'u' : null);
    var vals = tail.map(function (a) { return a.n; });
    if (vals.length >= 3) { r.qty = vals[vals.length - 3]; r.pu = vals[vals.length - 2]; r.total = vals[vals.length - 1]; }
    else if (vals.length === 2) {
      if (mult || each) { r.qty = vals[0]; r.pu = vals[1]; }
      else if (h) { r.qty = num(h[1], fmt); r.pu = vals[0]; r.total = vals[1]; }
      else if (unit && vals[0] === 1) { r.qty = 1; r.pu = vals[1]; r.total = vals[1]; }
      else if (unit) { r.qty = vals[0]; r.total = vals[1]; r.flags.push({ t: 'warn', m: 'Only two numbers: read as quantity and line total. There is no unit price.' }); }
      else { r.pu = vals[0]; r.total = vals[1]; r.flags.push({ t: 'warn', m: 'Two amounts and no quantity or unit. The last one was read as the line total.' }); }
    } else if (vals.length === 1) {
      if (unit && !tail[0].money && !sawMoney && !h) r.qty = vals[0];
      else r.total = vals[0];
      if (h && r.total !== null) r.qty = num(h[1], fmt);
      if (each && r.total !== null) { r.pu = r.total; r.total = null; }
    }
    r.desc = desc || s; r.unit = unit;
    if (/^auto/.test(fmt)) tail.forEach(function (a) { var x = a.raw.replace(/[^\d.,]/g, ''); if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(x)) r.flags.push({ t: 'warn', m: '"' + x + '" was read as ' + qtyText(a.n) + ' (thousands). If it means a decimal, choose the number style above.' }); });
    var numbered = !!r.number;
    if (r.total !== null || r.pu !== null || (r.qty !== null && r.unit) || numbered || (h && r.desc)) r.kind = 'item';
    if (!/[a-zA-ZÀ-ÿ]{3}/.test(r.desc)) r.kind = 'other';
    if (r.kind === 'item') {
      if (r.qty !== null && r.pu !== null) {
        var calc = Math.round(r.qty * r.pu * 100 + 1e-6) / 100;
        r.calc = calc;
        if (r.total === null) { r.total = calc; r.computed = true; }
        else if (Math.abs(calc - r.total) > 0.021) r.flags.push({ t: 'bad', m: 'Arithmetic: ' + qtyText(r.qty) + ' × ' + money(r.pu) + ' = ' + money(calc) + ', but the line says ' + money(r.total) + ' (difference ' + money(r.total - calc) + ').', kind: 'math' });
      }
      if (r.pu === null && r.qty !== null && r.total !== null && r.qty !== 1 && !r.flags.length) r.flags.push({ t: 'warn', m: 'No unit price on this line: ask for it so you can compare quotes.' });
      if (r.total === null) r.flags.push({ t: 'bad', m: r.pu !== null ? 'Unit price only: there is no quantity, so this line has no total.' : 'No price on this line.', kind: 'noprice' });
    }
    return r;
  }

  var TIPS = {
    dem: ['Ask whether removing and hauling away the debris is in this price, and what happens to anything worth keeping.', '¿Incluye el retiro de todo el material demolido fuera de la casa?', 'Does it include taking all demolished material off the property?'],
    ear: ['Volumes of soil swell when dug. Ask how the m3 will be measured: in the ground or loaded on the truck.', '¿Cómo se van a medir los metros cúbicos: en el terreno o en la volqueta/camión?', 'How will cubic meters be measured: in the ground or on the truck?'],
    con: ['Ask for dimensions, concrete strength and steel. Without them you cannot compare quotes or check the work.', '¿Qué dimensiones, resistencia del hormigón/concreto y acero de refuerzo tiene esta partida?', 'What dimensions, concrete strength and reinforcing steel does this item have?'],
    mas: ['Ask what area is measured (are door and window openings subtracted?) and whether corners and edges are extra.', '¿Los metros descuentan puertas y ventanas? ¿Los filos y esquinas se cobran aparte?', 'Are doors and windows subtracted from the area? Are edges and corners charged separately?'],
    flo: ['Check whether tile is supplied or only laid, which tile, and how much waste is included.', '¿El precio incluye la cerámica o solo la colocación? ¿Qué marca y formato, y cuánto desperdicio se considera?', 'Does the price include the tile or only installation? Which brand and size, and how much waste is allowed for?'],
    pai: ['Ask paint brand and type, number of coats, and whether patching and primer are included.', '¿Qué marca y tipo de pintura, cuántas manos, e incluye resanes y sellador?', 'Which paint brand and type, how many coats, and are patching and primer included?'],
    roo: ['Waterproofing fails at joints and drains. Ask for the product, the height it goes up the walls, a water test and a written warranty.', '¿Qué producto se usará, hasta qué altura sube, harán prueba de agua y cuál es la garantía?', 'Which product, how far up the walls, will there be a water test, and what is the warranty?'],
    plu: ['A "point" can mean only the outlet or also the pipe run, wall chasing and patching. Also ask for a pressure test.', '¿Qué incluye cada punto (tubería, accesorios, picado y resane) y harán prueba de presión antes de tapar?', 'What is included per point (pipe, fittings, chasing, patching), and will you pressure-test before closing the wall?'],
    ele: ['Ask wire gauge, breakers, grounding, and whether switches, outlets and light fixtures are included.', '¿Incluye interruptores, tomacorrientes y luminarias? ¿Qué calibre de cable, qué protecciones y puesta a tierra?', 'Are switches, outlets and fixtures included? What wire gauge, breakers and grounding?'],
    car: ['Ask for measurements, material, thickness, hardware, and whether removal of the old piece and installation are included.', '¿Puede indicar medidas, material, espesor y herrajes? ¿Incluye retirar lo anterior e instalar?', 'Can you state measurements, material, thickness and hardware? Does it include removing the old one and installing?'],
    mat: ['Ask for the brand, size and how much of it will be delivered.', '¿Qué marca, medida y cantidad de material se entregará?', 'What brand, size and quantity of material will be delivered?'],
    gen: ['', '', '']
  };

  var LOCAL = {
    ec: { debris: 'desalojo de escombros', permit: 'permisos municipales', tax: 'IVA', rate: 15 },
    mx: { debris: 'retiro de escombro', permit: 'licencias o permisos municipales', tax: 'IVA', rate: null },
    es: { debris: 'retirada de escombros', permit: 'licencia o comunicación de obra', tax: 'IVA', rate: null },
    other: { debris: 'retiro de escombros', permit: 'permisos', tax: 'impuestos', rate: null }
  };

  var EXCLUDE = /no (se )?incluye|no incluid|no esta incluid|excluy|excluid|por cuenta del? (cliente|propietario|contratante|dueno)|a cargo del? (cliente|propietario|contratante|dueno)|por separado|se cobra aparte|no contempla/;
  // id, English label, pattern, Spanish question, English translation
  var CHECKS = [
    ['debris', 'Debris removal', /desalojo|escombro|cascajo|retiro de desechos/, '¿El precio incluye el {debris}? ¿Cuántos viajes considera?', 'Does the price include hauling away the debris? How many truckloads are included?'],
    ['protect', 'Protection of floors and furniture', /proteccion (de|del)|proteger|cubrir (pisos|muebles)/, '¿Cómo van a proteger los pisos, muebles y áreas que no se intervienen?', 'How will you protect floors, furniture and areas that are not being worked on?'],
    ['clean', 'Cleaning at the end', /limpieza/, '¿Incluye la limpieza final de obra?', 'Is final post-construction cleaning included?'],
    ['permit', 'Permits and municipal fees', /permiso|licencia|tasas municipales|municipal/, '¿Se necesitan {permit} para este trabajo? ¿Quién los tramita y quién los paga?', 'Does this work need permits? Who applies for them and who pays?'],
    ['tax', 'Sales tax (IVA)', /\biva\b|i\.v\.a|impuesto/, '¿Los precios incluyen {tax}? ¿Me entregará factura por el valor total?', 'Do prices include tax? Will you give me an official invoice for the full amount?'],
    ['duration', 'Duration / deadline', /plazo|tiempo de (ejecucion|entrega)|duracion|\d+ (dias|semanas|meses)/, '¿En cuántos días calendario termina la obra y qué pasa si se atrasa?', 'In how many calendar days will the work be finished, and what happens if it runs late?'],
    ['start', 'Start date', /fecha de inicio|inicio de (obra|trabajos)|inicio:|empezar|comenzar|iniciar/, '¿En qué fecha puede empezar?', 'On what date can you start?'],
    ['payment', 'Payment terms', /forma de pago|anticipo|adelanto|abono|contra entrega|\d+ ?% (al|a la|de)/, '¿Podemos fijar los pagos según avance de obra, con un saldo final al entregar todo corregido?', 'Can we tie payments to work progress, with a final balance once everything is corrected?'],
    ['warranty', 'Warranty', /garantia/, '¿Qué garantía ofrece por escrito, por cuánto tiempo y qué cubre?', 'What written warranty do you offer, for how long, and what does it cover?'],
    ['materials', 'Who buys the materials', /todo costo|materiales? (incluid|por|a cargo)|incluye materiales?|suministro|provision|solo mano de obra|mano de obra|llave en mano/, '¿El precio es a todo costo (materiales y mano de obra) o solo mano de obra?', 'Is this price for labor and materials, or labor only?'],
    ['specs', 'Brands, sizes or quality of materials', /\bmarca\b|modelo|calidad|espesor|formato|\d+ ?x ?\d+|\d+ ?mm|f'c/, '¿Puede indicar marcas, modelos y medidas de los materiales principales?', 'Can you state brands, models and sizes of the main materials?'],
    ['changes', 'How extra work is approved', /trabajos? (adicional|extra)|orden(es)? de cambio|adicionales se|cambios se|modificaciones/, '¿Está de acuerdo en que cualquier trabajo adicional se apruebe por escrito, con precio, antes de hacerlo?', 'Do you agree that any extra work is approved in writing, with a price, before it is done?'],
    ['validity', 'How long the quote is valid', /validez|valida (por|hasta)|vigencia/, '¿Hasta qué fecha es válida esta cotización?', 'Until what date is this quote valid?'],
    ['transport', 'Delivery and transport', /transporte|flete|envio/, '¿Incluye el transporte de materiales hasta la casa?', 'Is transport of materials to the house included?'],
    ['safety', 'Worker insurance and safety', /seguridad|seguro (de|social|contra)|iess|imss|afiliad|riesgos? (del|de) trabajo/, '¿Sus trabajadores están afiliados o asegurados? ¿Quién responde si alguien se accidenta en mi casa?', 'Are your workers insured or registered with social security? Who is responsible if someone is injured at my house?'],
    ['utilities', 'Water and electricity for the job', /agua y (luz|energia)|luz y agua|energia electrica (por|a cargo)|agua (por|a cargo)/, '¿Quién paga el agua y la luz usadas durante la obra?', 'Who pays for water and electricity used during the work?'],
    ['id', 'Contractor identification', /\bruc\b|cedula|\brfc\b|\bnif\b|\bcif\b/, '¿Puede incluir su nombre completo, número de identificación y dirección en la cotización?', 'Can you add your full name, ID or tax number and address to the quote?']
  ];

  function analyze(text, opts) {
    opts = opts || {};
    var loc = LOCAL[opts.country] || LOCAL.ec;
    var fmt = opts.format && opts.format !== 'auto' ? opts.format : detectFormat(text);
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (l) { return parseLine(l, fmt); });
    var items = lines.filter(function (l) { return l.kind === 'item'; });
    var sum = items.reduce(function (a, l) { return a + (l.total || 0); }, 0); sum = Math.round(sum * 100) / 100;
    function find(label) { return lines.filter(function (l) { return l.kind === 'summary' && l.label === label && l.total !== null; })[0]; }
    var sub = find('subtotal'), tax = find('iva') || find('i.v.a') || find('i.v.a.') || find('impuesto') || find('impuestos'), disc = find('descuento');
    var tot = find('total') || find('grantotal') || find('valortotal') || find('importetotal');
    var math = [], questions = [];
    function q(es, en, why) { questions.push({ es: es, en: en, why: why }); }

    items.forEach(function (l, i) {
      l.n = l.number || String(i + 1);
      l.matches = findTerms(l.desc).filter(function (m) { return m.term; }).map(function (m) { return m.term; });
      var trade = l.matches.filter(function (t) { return t.cat !== 'gen' && t.cat !== 'mat'; })[0] || l.matches.filter(function (t) { return t.cat === 'mat'; })[0];
      l.cat = trade ? trade.cat : 'gen';
      l.reading = gloss(l.desc);
      var short = l.desc.length > 70 ? l.desc.slice(0, 67) + '…' : l.desc;
      l.flags.forEach(function (f) {
        if (f.kind === 'math') q('En la partida ' + l.n + ' (' + short + '), ' + qtyText(l.qty) + ' × ' + money(l.pu) + ' da ' + money(l.calc) + ', pero la cotización dice ' + money(l.total) + '. ¿Cuál es el valor correcto?', 'Item ' + l.n + ': ' + qtyText(l.qty) + ' × ' + money(l.pu) + ' is ' + money(l.calc) + ', but the quote says ' + money(l.total) + '. Which is correct?', 'Arithmetic');
        if (f.kind === 'noprice') q('La partida ' + l.n + ' (' + short + ') no tiene precio. ¿Cuánto cuesta?', 'Item ' + l.n + ' has no price. How much is it?', 'Missing price');
      });
      var lump = (l.unit && /^(gl|glb|global|est|lote|pa)$/.test(l.unit)) || /\bglobal\b|\bvarios\b|\bvarias\b/.test(norm(l.desc));
      if (lump) {
        l.flags.push({ t: 'warn', m: 'Vague or lump-sum item: you cannot tell how much work you are paying for.' });
        q('La partida ' + l.n + ' (' + short + ') es global o general. ¿Puede detallar qué incluye, con cantidades?', 'Item ' + l.n + ' is a lump sum or vague. Can you list what it includes, with quantities?', 'Lump sum');
      }
      if (!lump && l.qty !== null && !l.unit) l.flags.push({ t: 'warn', m: 'No unit: is the quantity in square meters, linear meters, pieces?' });
      if (!lump && l.qty === null && l.total !== null) l.flags.push({ t: 'warn', m: 'No quantity: you cannot check this price per unit.' });
    });
    var noQty = items.filter(function (l) { return l.qty === null; });
    if (noQty.length) q('¿Puede indicar cantidad, unidad y precio unitario en las partidas ' + noQty.map(function (l) { return l.n; }).join(', ') + '?', 'Can you state quantity, unit and unit price for items ' + noQty.map(function (l) { return l.n; }).join(', ') + '?', 'No quantities');

    var base = sum - (disc ? Math.abs(disc.total) : 0);
    if (sub && items.length && Math.abs(sub.total - sum) > 0.05) {
      math.push('The line totals add up to ' + money(sum) + ', but the quote states a subtotal of ' + money(sub.total) + ' (difference ' + money(sub.total - sum) + '). Before asking, check that every priced line appears under "Line by line".');
      q('La suma de las partidas da ' + money(sum) + ' y el subtotal dice ' + money(sub.total) + '. ¿Puede revisarlo?', 'The items add up to ' + money(sum) + ' but the subtotal says ' + money(sub.total) + '. Can you check it?', 'Arithmetic');
    }
    if (sub) base = sub.total - (disc ? Math.abs(disc.total) : 0);
    if (tax && tax.pct) {
      var t = Math.round(base * tax.pct) / 100;
      if (Math.abs(t - tax.total) > 0.05) {
        math.push('Tax: ' + tax.pct + '% of ' + money(base) + ' is ' + money(t) + ', but the quote says ' + money(tax.total) + '.');
        q('El ' + tax.pct + '% de ' + money(base) + ' es ' + money(t) + ' y la cotización dice ' + money(tax.total) + '. ¿Puede revisar el impuesto?', tax.pct + '% of ' + money(base) + ' is ' + money(t) + ', but the quote says ' + money(tax.total) + '. Can you check the tax?', 'Arithmetic');
      }
    }
    if (tot && items.length) {
      var expect = base + (tax ? tax.total : 0);
      if (Math.abs(tot.total - expect) > 0.05) {
        math.push('The stated total is ' + money(tot.total) + ', but the lines' + (tax ? ' plus tax' : '') + (disc ? ' minus discount' : '') + ' give ' + money(expect) + '. Before asking, check that every priced line appears under "Line by line".');
        q('El total dice ' + money(tot.total) + ' pero según las partidas debería ser ' + money(expect) + '. ¿Puede revisarlo?', 'The total says ' + money(tot.total) + ' but from the items it should be ' + money(expect) + '. Can you check it?', 'Arithmetic');
      }
    }

    var all = lines.map(function (l) { return { raw: l.raw, k: norm(l.raw) }; });
    var checks = CHECKS.map(function (c) {
      var hit = all.filter(function (l) {
        if (c[0] === 'duration' && /validez|valida|garantia|vigencia/.test(l.k)) return false;
        return c[2].test(l.k);
      });
      var state = 'missing', evidence = hit.length ? hit[0].raw : '';
      if (hit.length) {
        state = 'present';
        var ex = hit.filter(function (l) { return EXCLUDE.test(l.k) || (c[0] === 'tax' && /(mas|\+) ?(el )?(\d+ ?% )?(de )?iva|sin iva|iva aparte|no incluyen? (el )?iva/.test(l.k)); })[0];
        if (ex) { state = 'excluded'; evidence = ex.raw; }
      }
      return { id: c[0], label: c[1], state: state, evidence: evidence, es: c[3].replace('{debris}', loc.debris).replace('{permit}', loc.permit).replace('{tax}', loc.tax), en: c[4] };
    });
    checks.forEach(function (c) {
      if (c.state === 'missing') q(c.es, c.en, c.label + ': not found');
      else if (c.state === 'excluded') q(c.id === 'tax' ? '¿Cuál es el valor total final con ' + loc.tax + ' incluido? ¿Me entregará factura?' : 'La cotización dice "' + c.evidence + '". ¿Cuánto costaría eso y quién se encarga?', c.id === 'tax' ? 'What is the final total including tax? Will you give me an invoice?' : 'The quote says this is not included. What would it cost and who handles it?', c.label + ': not included');
    });

    var deposit = null;
    all.forEach(function (l) {
      if (deposit !== null) return;
      var m = l.k.match(/(?:anticipo|adelanto)\D{0,15}?(\d{1,3}) ?%/) || l.k.match(/(\d{1,3}) ?% (?:de )?(?:anticipo|adelanto|al inicio|a la firma|para empezar|para iniciar)/);
      if (m) deposit = Number(m[1]);
    });
    if (deposit !== null && deposit > 40) q('El anticipo del ' + deposit + '% es alto. ¿Podemos bajarlo y pagar el resto según avance de obra?', 'A ' + deposit + '% deposit is high. Can we lower it and pay the rest as the work progresses?', 'Large deposit');

    var rate = opts.rate !== undefined && opts.rate !== null && opts.rate !== '' ? Number(opts.rate) : loc.rate;
    var taxCheck = checks.filter(function (c) { return c.id === 'tax'; })[0];
    var extraTax = null;
    if (!tax && rate && items.length && taxCheck.state !== 'present') extraTax = { rate: rate, amount: Math.round((sub ? sub.total : sum) * rate) / 100, base: sub ? sub.total : sum, sure: taxCheck.state === 'excluded' };
    return { fmt: fmt, lines: lines, items: items, sum: sum, sub: sub, tax: tax, total: tot, math: math, checks: checks, questions: questions, deposit: deposit, extraTax: extraTax };
  }

  window.Quote = { analyze: analyze, parseLine: parseLine, gloss: gloss, num: num, findTerms: findTerms, terms: TERMS, units: UNITS, tips: TIPS, money: money, qtyText: qtyText, norm: norm, detectFormat: detectFormat };
})();
