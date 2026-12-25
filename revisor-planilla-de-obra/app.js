/* Pantalla del revisor: entradas, resultados, informe, guardado y autoprueba. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var CLAVE = 'revisor-planilla-v1';
  var EJ = [
    ['Código', 'Rubro', 'Unidad', 'Cant. contratada', 'Precio unitario', 'Anterior', 'Actual', 'Acumulado', 'Importe actual'],
    ['1.01', 'Replanteo y nivelación', 'm2', '500.00', '1.20', '500.00', '0.00', '500.00', '0.00'],
    ['1.02', 'Excavación manual', 'm3', '320.00', '4.50', '250.00', '90.00', '340.00', '405.00'],
    ['2.01', 'Hormigón en cadenas', 'm3', '45.00', '165.00', '18.00', '12.00', '30.00', '1980.00'],
    ['2.02', 'Acero de refuerzo', 'kg', '3800.00', '1.85', '1500.00', '800.00', '2400.00', '1480.00'],
    ['3.01', 'Mampostería de bloque', 'm2', '260.00', '14.35', '60.00', '85.50', '145.50', '1262.93'],
    ['3.02', 'Enlucido interior', 'm2', '520.00', '8.40', '0.00', '120.00', '120.00', '1008.00'],
    ['E.01', 'Cerramiento provisional', 'm', '', '12.00', '0.00', '30.00', '30.00', '360.00'],
    ['', 'TOTAL', '', '', '', '', '', '', '6595.93']
  ];
  var EJ_ANT = [['Código', 'Rubro', 'Acumulado'], ['1.01', 'Replanteo y nivelación', '500.00'], ['1.02', 'Excavación manual', '250.00'], ['2.01', 'Hormigón en cadenas', '16.00'], ['2.02', 'Acero de refuerzo', '1500.00'], ['3.01', 'Mampostería de bloque', '60.00'], ['3.02', 'Enlucido interior', '0.00']];
  function tsv(f) { return f.map(function (x) { return x.join('\t'); }).join('\n'); }

  var filas = null, filaCab = 0, mapa = null, resultado = null, esEjemplo = false;
  var archivos = { ant: null, con: null };

  var principal = Tabla.entrada($('entrada'), {
    ejemplo: tsv(EJ), boton: 'Revisar', alto: 5,
    alCargar: function (f, origen) {
      if (origen === 'ejemplo') { esEjemplo = true; archivos.ant = archivos.con = null; anterior.area.value = tsv(EJ_ANT); contrato.area.value = ''; $('aj-total').value = ''; $('inf-obra').value = 'Obra de ejemplo (datos ficticios)'; $('inf-num').value = '3'; }
      else if (esEjemplo) { esEjemplo = false; anterior.area.value = ''; archivos.ant = null; $('inf-obra').value = ''; $('inf-num').value = ''; }
      filas = f;
      var h = Motor.encabezado(f); filaCab = h.fila; mapa = h.mapa;
      revisar();
      $('salida').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  var anterior = Tabla.entrada($('entrada-ant'), { boton: 'Comparar', alCargar: function (f, o) { archivos.ant = o === 'texto' ? null : f; if (filas) revisar(); else anterior.decir('Listo. Ahora pega la planilla actual arriba.'); } });
  var contrato = Tabla.entrada($('entrada-con'), { boton: 'Cruzar con el contrato', alCargar: function (f, o) { archivos.con = o === 'texto' ? null : f; if (filas) revisar(); else contrato.decir('Listo. Ahora pega la planilla actual arriba.'); } });

  function extra(ent, cual) { return ent.area.value.trim() ? Tabla.leerTexto(ent.area.value) : archivos[cual]; }

  function valorAj(id, def) {
    var t = $(id).value.trim().replace(',', '.'), n = Number(t);
    return t === '' || !isFinite(n) || n < 0 ? def : n;
  }
  function ajustes() {
    var total = $('aj-total').value.trim();
    var sep = $('aj-decimal').value;
    var tot = total === '' ? null : Motor.numero(total, sep === 'auto' ? Motor.detectarDecimal([[total]], [0]).modo : sep);
    return {
      decimal: sep, redondeo: $('aj-redondeo').value, decDinero: +$('aj-decDinero').value, decCant: +$('aj-decCant').value,
      tolDinero: valorAj('aj-tolDinero', 0.01), tolCant: valorAj('aj-tolCant', 0.005), holgura: valorAj('aj-holgura', 0),
      totalDeclarado: tot === null || isNaN(tot) ? null : tot
    };
  }

  function fmt(n, d) {
    if (n === null || n === undefined || isNaN(n)) return '';
    var loc = resultado && resultado.modo === 'coma' ? 'de-DE' : 'en-US';
    return n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 4) });
  }
  function dinero(n) { var d = +$('aj-decDinero').value; return n === null || n === undefined ? '' : n.toLocaleString(resultado && resultado.modo === 'coma' ? 'de-DE' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function valorObs(o, v) { return v === null ? '' : o.unidad === 'dinero' ? dinero(v) : fmt(v, 2); }

  function pintarColumnas() {
    var caja = $('columnas'); caja.textContent = '';
    var cab = Motor.encabezado(filas).cab;
    Motor.CAMPOS.forEach(function (c) {
      var d = document.createElement('div'), l = document.createElement('label'), s = document.createElement('select');
      d.className = 'campo'; l.textContent = c[1]; s.id = 'col-' + c[0]; l.htmlFor = s.id;
      s.add(new Option('(no está)', ''));
      cab.forEach(function (h, i) { s.add(new Option(String(h) || 'Columna ' + (i + 1), i)); });
      s.value = mapa[c[0]] === undefined ? '' : mapa[c[0]];
      s.addEventListener('change', function () { if (s.value === '') delete mapa[c[0]]; else mapa[c[0]] = +s.value; revisar(); });
      d.appendChild(l); d.appendChild(s); caja.appendChild(d);
    });
  }

  function textoInforme(r) {
    var L = [], obra = $('inf-obra').value.trim(), num = $('inf-num').value.trim();
    L.push('INFORME DE OBSERVACIONES A LA PLANILLA' + (num ? ' N.º ' + num : ''));
    if (obra) L.push('Obra: ' + obra);
    var h = new Date();
    L.push('Fecha de revisión: ' + h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0') + '-' + String(h.getDate()).padStart(2, '0'));
    L.push('Valores sin impuestos ni retenciones.', '');
    L.push('Cobrado en los rubros:   ' + dinero(r.cobrado));
    L.push('Admisible en los rubros: ' + dinero(r.admisible));
    if (r.errTotal) L.push('Cobrado de más en el total escrito: ' + dinero(r.errTotal));
    L.push('TOTAL OBSERVADO:         ' + dinero(r.observado));
    if (r.aFavor) L.push('Cobrado de menos (a favor del contratista): ' + dinero(r.aFavor));
    L.push('');
    if (!r.obs.length) L.push('No se encontraron diferencias aritméticas ni excedidos con los datos entregados.');
    else {
      L.push('Observaciones (' + r.obs.length + '):', '');
      r.obs.forEach(function (o, i) {
        L.push((i + 1) + '. ' + [o.codigo, o.desc].filter(Boolean).join(' ') + ' · ' + o.tipo);
        var p = [];
        if (o.recibido !== null) p.push('Recibido: ' + valorObs(o, o.recibido));
        if (o.recalculado !== null) p.push('Recalculado: ' + valorObs(o, o.recalculado));
        if (o.dif !== null) p.push('Diferencia: ' + valorObs(o, o.dif));
        if (o.dinero !== null) p.push('En dinero: ' + dinero(o.dinero));
        if (p.length) L.push('   ' + p.join(' | '));
        L.push('   ' + o.nota);
      });
    }
    var pos = r.lineas.filter(function (l) { return l.dif; });
    if (pos.length) {
      L.push('', 'Dinero por rubro (cobrado / admisible / diferencia):');
      pos.forEach(function (l) { L.push('- ' + [l.codigo, l.desc].filter(Boolean).join(' ') + ': ' + dinero(l.cobrado) + ' / ' + dinero(l.admisible) + ' / ' + dinero(l.dif)); });
    }
    L.push('', 'Se solicita corregir o sustentar por escrito cada observación antes de aprobar la planilla.',
      'Esta revisión es aritmética y documental. No verifica las cantidades ejecutadas en sitio.');
    return L.join('\n');
  }
  function escribirInforme() { if (resultado && !resultado.error) $('informe').value = textoInforme(resultado); }

  function revisar() {
    if (!filas) return;
    var r = Motor.analizar({ filas: filas, filaCab: filaCab, mapa: mapa, anterior: extra(anterior, 'ant'), contrato: extra(contrato, 'con') }, ajustes());
    resultado = r;
    $('salida').hidden = false;
    pintarColumnas();
    $('error').hidden = !r.error; $('error').textContent = r.error || '';
    $('cuerpo').hidden = !!r.error;
    $('avisos').textContent = '';
    if (r.error) { $('det-col').open = true; guardar(); return; }
    var av = r.avisos.slice();
    if (!r.rubros.length) av.unshift('No encontré filas de rubros con cantidades. Revisa las columnas reconocidas.');
    if (r.ignoradas) av.push(r.ignoradas + ' fila(s) sin cantidades (títulos o resúmenes) no se revisaron.');
    av.forEach(function (t) { var p = document.createElement('p'); p.className = 'nota'; p.textContent = t; $('avisos').appendChild(p); });
    $('c-obs').textContent = dinero(r.observado);
    $('c-cob').textContent = dinero(r.cobrado);
    $('c-adm').textContent = dinero(r.admisible);
    $('c-n').textContent = r.obs.length;
    if (r.obs.length) {
      Tabla.pintar($('tabla-obs'), [['Rubro', 'Observación', 'Recibido', 'Recalculado', 'Diferencia', 'En dinero']].concat(r.obs.map(function (o) {
        return [[o.codigo, o.desc].filter(Boolean).join(' '), o.tipo, valorObs(o, o.recibido), valorObs(o, o.recalculado), valorObs(o, o.dif), o.dinero === null ? '' : dinero(o.dinero)];
      })), { max: 500, clase: function (f, c) { return f && c === 1 ? 'obs' : ''; } });
      [].forEach.call($('tabla-obs').querySelectorAll('tr'), function (tr, i) {  // la explicación va debajo de cada observación: en columna aparte quedaba fuera de la vista
        var o = r.obs[i - 1], s = document.createElement('small');
        if (o && o.nota) { s.className = 'explica'; s.textContent = o.nota; tr.children[1].appendChild(s); }
      });
    } else $('tabla-obs').textContent = 'No se encontraron diferencias con estos datos. Falta comprobar en sitio que las cantidades sean reales.';
    var pos = r.lineas.filter(function (l) { return l.dif; });
    var tl = pos.map(function (l) { return [[l.codigo, l.desc].filter(Boolean).join(' '), dinero(l.cobrado), dinero(l.admisible), dinero(l.dif)]; });
    if (r.errTotal) tl.push(['Total escrito de más', '', '', dinero(r.errTotal)]);
    if (tl.length) Tabla.pintar($('tabla-lineas'), [['Rubro', 'Cobrado', 'Admisible', 'Diferencia']].concat(tl), { max: 500 });
    else $('tabla-lineas').textContent = 'Sin dinero observado.';
    if (r.rubros.length) Tabla.pintar($('leido'), [['Código', 'Rubro', 'Contratado', 'Precio', 'Anterior', 'Actual', 'Acumulado', 'Importe']].concat(r.rubros.map(function (o) {
      return [o.codigo, o.desc, fmt(o.contratado, 2), fmt(o.precio, 2), fmt(o.anterior, 2), fmt(o.actual, 2), fmt(o.acumulado, 2), fmt(o.importe, 2)];
    })), { max: 100 }); else $('leido').textContent = '';
    escribirInforme();
    guardar();
  }

  var AJUSTES = ['aj-decimal', 'aj-redondeo', 'aj-decDinero', 'aj-decCant', 'aj-tolDinero', 'aj-tolCant', 'aj-holgura', 'aj-total'];
  AJUSTES.forEach(function (id) { $(id).addEventListener('change', function () { revisar(); guardar(); }); });
  ['inf-obra', 'inf-num'].forEach(function (id) { $(id).addEventListener('input', function () { escribirInforme(); guardar(); }); });

  // ---------------- guardado local, respaldo y restauración
  function estado() {
    var aj = {}; AJUSTES.concat(['inf-obra', 'inf-num']).forEach(function (id) { aj[id] = $(id).value; });
    return { app: CLAVE, filas: filas, filaCab: filaCab, mapa: mapa, ant: extra(anterior, 'ant'), con: extra(contrato, 'con'), aj: aj, ejemplo: esEjemplo };
  }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(estado())); } catch (e) { /* sin almacenamiento */ } }
  function aplicar(e) {
    if (!e || e.app !== CLAVE) throw new Error('formato');
    Object.keys(e.aj || {}).forEach(function (id) { if ($(id)) $(id).value = e.aj[id]; });
    filas = e.filas; filaCab = e.filaCab; mapa = e.mapa; esEjemplo = !!e.ejemplo;
    archivos.ant = archivos.con = null;
    anterior.area.value = e.ant ? tsv(e.ant) : ''; contrato.area.value = e.con ? tsv(e.con) : '';
    principal.area.value = filas ? tsv(filas) : '';
    if (filas) revisar(); else $('salida').hidden = true;
  }
  $('respaldo').addEventListener('click', function () { Tabla.descargar('respaldo_revision_planilla.json', JSON.stringify(estado()), 'application/json'); });
  $('restaurar').addEventListener('change', function () {
    var f = this.files[0]; this.value = '';
    if (!f) return;
    f.text().then(function (t) { aplicar(JSON.parse(t)); $('estado-resp').textContent = 'Respaldo restaurado.'; })
      .catch(function () { $('estado-resp').textContent = 'Ese archivo no es un respaldo de este revisor.'; });
  });
  $('borrar').addEventListener('click', function () {
    if (!window.confirm('¿Borrar la planilla guardada en este navegador?')) return;
    try { localStorage.removeItem(CLAVE); } catch (e) { /* sin almacenamiento */ }
    location.reload();
  });

  $('copiar').addEventListener('click', function () {
    var a = $('informe');
    function manual() { a.select(); var ok = document.execCommand('copy'); $('estado-inf').textContent = ok ? 'Informe copiado.' : 'Selecciona el texto y cópialo.'; }
    if (navigator.clipboard) navigator.clipboard.writeText(a.value).then(function () { $('estado-inf').textContent = 'Informe copiado.'; }, manual);
    else manual();
  });
  $('imprimir').addEventListener('click', function () { $('imprimible').textContent = $('informe').value; window.print(); });
  $('xlsx').addEventListener('click', function () {
    var r = resultado;
    Tabla.descargarXLSX('observaciones_planilla.xlsx', [
      { nombre: 'Observaciones', anchos: [10, 30, 34, 13, 13, 13, 13, 70], filas: [['Código', 'Rubro', 'Observación', 'Recibido', 'Recalculado', 'Diferencia', 'En dinero', 'Detalle']].concat(r.obs.map(function (o) { return [o.codigo, o.desc, o.tipo, o.recibido, o.recalculado, o.dif, o.dinero, o.nota]; })) },
      { nombre: 'Dinero por rubro', anchos: [10, 34, 14, 14, 14], filas: [['Código', 'Rubro', 'Cobrado', 'Admisible', 'Diferencia']].concat(r.lineas.map(function (l) { return [l.codigo, l.desc, l.cobrado, l.admisible, l.dif]; }), [['', 'Total cobrado de más en el total escrito', '', '', r.errTotal], ['', 'TOTAL OBSERVADO', '', '', { v: r.observado, fmt: 'alerta' }]]) }
    ]);
  });

  // ---------------- autoprueba: casos calculados a mano
  window.__autoprueba = function () {
    var base = { decimal: 'auto', redondeo: 'redondear', decDinero: 2, decCant: 4, tolDinero: 0.01, tolCant: 0.005, holgura: 0, totalDeclarado: null };
    function aj(o) { return Object.assign({}, base, o || {}); }
    var mal = [];
    function ver(n, a, b) { if (a !== b) mal.push(n + ': ' + a + ' ≠ ' + b); }
    function tipos(r) { return r.obs.map(function (o) { return o.tipo; }); }
    // 1) Ejemplo completo: 90 de excedido + 36 de multiplicación + 360 sin contrato + 100 del total = 586
    var r = Motor.analizar({ filas: EJ, anterior: EJ_ANT }, aj());
    ver('observado', r.observado, 586); ver('cobrado', r.cobrado, 6495.93); ver('admisible', r.admisible, 6009.93); ver('n', r.obs.length, 6);
    ['Excede lo contratado', 'Acumulado mal sumado', 'Multiplicación no cuadra', 'Rubro sin contrato', '«Anterior» distinto del acumulado aprobado', 'Total no cuadra con los rubros'].forEach(function (t) { ver(t, tipos(r).filter(function (x) { return x === t; }).length, 1); });
    // 2) Truncado: 3.333 × 3 = 9.999; truncado 9.99, redondeado 10.00
    var t = [['Código', 'Rubro', 'Cantidad contratada', 'Precio unitario', 'Actual', 'Importe actual'], ['1', 'A', '10', '3.333', '3', '9.99']];
    ver('truncar', Motor.analizar({ filas: t }, aj({ redondeo: 'truncar' })).obs.length, 0);
    ver('tolerancia', Motor.analizar({ filas: t }, aj({ tolDinero: 0 })).obs.length, 1);
    ver('ambos', Motor.analizar({ filas: t }, aj({ redondeo: 'ambos', tolDinero: 0 })).obs.length, 0);
    // 3) Coma decimal y contrato con otro precio: (12,50 − 12,00) × 100 = 50
    var p = [['Item', 'Descripción', 'Contratado', 'P. unitario', 'Anterior', 'Actual', 'Importe'], ['1', 'B', '1.000,00', '12,50', '0,00', '100,00', '1.250,00']];
    var c = [['Item', 'Contratado', 'Precio unitario'], ['1', '1.000,00', '12,00']];
    var q = Motor.analizar({ filas: p, contrato: c }, aj());
    ver('coma', q.cobrado, 1250); ver('precio', q.observado, 50);
    // 4) Encabezado en dos filas y holgura del 10 %: 100 contratado, 108 ejecutado
    var d = [['Código', 'Rubro', 'Contrato', 'Precio', 'Cantidades', '', ''], ['', '', 'Cantidad contratada', 'unitario', 'Anterior', 'Actual', 'Acumulado'], ['1', 'C', '100', '2', '90', '18', '108']];
    ver('dos filas', Motor.analizar({ filas: d }, aj()).observado, 16);
    ver('holgura', Motor.analizar({ filas: d }, aj({ holgura: 10 })).observado, 0);
    // 5) Subtotal, IVA y total con IVA: el impuesto no es dinero observado
    var v = [['Código', 'Rubro', 'Cantidad contratada', 'Precio unitario', 'Actual', 'Importe actual'], ['1', 'D', '10', '100', '2', '200'], ['', 'SUBTOTAL', '', '', '', '200'], ['', 'I.V.A. 15%', '', '', '', '30'], ['', 'TOTAL', '', '', '', '230']];
    ver('con IVA', Motor.analizar({ filas: v }, aj()).observado, 0);
    return { ok: !mal.length, detalle: mal.length ? mal.join(' · ') : 'Todos los casos coinciden' };
  };

  try { var g = localStorage.getItem(CLAVE); if (g) { var e = JSON.parse(g); if (e.filas) aplicar(e); } } catch (e) { /* guardado ilegible: se ignora */ }
})();
