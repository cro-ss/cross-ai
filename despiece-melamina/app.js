(function () {
  'use strict';
  var CLAVE = 'despiece-melamina-v1';
  var $ = function (id) { return document.getElementById(id); };
  var estado = null, ultimo = null;

  function el(tag, attrs, texto) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (texto != null) e.textContent = texto;
    return e;
  }
  function f2(n) { return isFinite(n) ? n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'; }
  function f1(n) { return n.toLocaleString('es-EC', { maximumFractionDigits: 2, useGrouping: false }); }
  function plata(n) { return isFinite(n) ? '$ ' + f2(n) : '—'; }

  function inicial() { return { modulos: [Motor.nuevo('bajo')], P: Motor.parametros(), proyecto: '' }; }
  function sanear(d) {
    var base = inicial();
    if (!d || !Array.isArray(d.modulos)) throw new Error('formato');
    var P = Object.assign(base.P, d.P || {});
    P.cantos = Object.assign(Motor.parametros().cantos, (d.P || {}).cantos || {});
    return { P: P, proyecto: String(d.proyecto || ''), modulos: d.modulos.filter(function (m) { return m && Motor.TIPOS[m.tipo]; }).map(function (m) { return Object.assign(Motor.nuevo(m.tipo), m); }) };
  }
  function cargar() {
    try { var s = localStorage.getItem(CLAVE); if (s) return sanear(JSON.parse(s)); } catch (e) { /* sin almacenamiento */ }
    return inicial();
  }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (e) { /* sin almacenamiento */ } }

  function ejemploCocina() {
    function m(tipo, o) { return Object.assign(Motor.nuevo(tipo), o); }
    estado.proyecto = 'Cocina de ejemplo';
    estado.modulos = [
      m('bajo', { nombre: 'Bajo fregadero', w: 800, puertas: 2, repisas: 0, conFondo: false }),
      m('cajonera', { nombre: 'Cajonera', w: 500 }),
      m('bajo', { nombre: 'Bajo con cajón', w: 900, puertas: 2, cajones: 1, mo: 25 }),
      m('alto', { nombre: 'Alto doble', w: 800, cant: 2 })
    ];
  }

  var CAMPOS = {
    bajo: [['w', 'Ancho'], ['h', 'Alto sin patas'], ['d', 'Fondo'], ['puertas', 'Puertas'], ['cajones', 'Cajones'], ['repisas', 'Repisas'], ['frente', 'Alto frente de cajón (si hay puertas)'], ['zocalo', 'Zócalo (0 = patas)']],
    alto: [['w', 'Ancho'], ['h', 'Alto'], ['d', 'Fondo'], ['puertas', 'Puertas'], ['repisas', 'Repisas']],
    cajonera: [['w', 'Ancho'], ['h', 'Alto sin patas'], ['d', 'Fondo'], ['cajones', 'Cajones'], ['zocalo', 'Zócalo (0 = patas)']],
    closet: [['w', 'Ancho'], ['h', 'Alto'], ['d', 'Fondo'], ['puertas', 'Puertas'], ['divisiones', 'Divisiones verticales'], ['repisas', 'Repisas (total)'], ['zocalo', 'Zócalo']],
    pieza: [['largo', 'Largo (veta)'], ['ancho', 'Ancho'], ['unidades', 'Piezas'], ['cl', 'Cantos en largos (0-2)'], ['ca', 'Cantos en anchos (0-2)']]
  };

  function campo(rotulo, valor, tipo, alCambiar, opciones) {
    var c = el('div', { 'class': 'campo' }), l = el('label', {}, rotulo), i;
    if (opciones) {
      i = el('select');
      opciones.forEach(function (o) { var x = el('option', { value: o[0] }, o[1]); i.appendChild(x); });
      i.value = valor;
    } else {
      i = el('input', tipo === 'number' ? { type: 'number', min: '0', step: 'any', inputmode: 'decimal' } : { type: 'text' });
      i.value = valor == null ? '' : valor;
    }
    var id = 'c' + (campo.n = (campo.n || 0) + 1);
    i.id = id; l.htmlFor = id;
    i.addEventListener(opciones ? 'change' : 'input', function () {
      alCambiar(tipo === 'number' ? (i.value === '' ? 0 : Math.max(0, Number(i.value))) : i.value);
      recalcular();
    });
    c.appendChild(l); c.appendChild(i);
    return c;
  }

  function pintarModulos() {
    var caja = $('modulos');
    caja.textContent = '';
    if (!estado.modulos.length) caja.appendChild(el('p', { 'class': 'tenue' }, 'No hay módulos. Agrega uno con los botones de arriba.'));
    estado.modulos.forEach(function (m, i) {
      var t = el('div', { 'class': 'tarjeta modulo' }), cab = el('div', { 'class': 'mod-cab' });
      cab.appendChild(el('strong', {}, 'M' + (i + 1) + ' · ' + Motor.TIPOS[m.tipo].nombre));
      var dup = el('button', { type: 'button', 'class': 'mini' }, 'Duplicar'), bor = el('button', { type: 'button', 'class': 'mini' }, 'Quitar');
      dup.addEventListener('click', function () { estado.modulos.splice(i + 1, 0, Object.assign({}, m)); pintarModulos(); recalcular(); });
      bor.addEventListener('click', function () { estado.modulos.splice(i, 1); pintarModulos(); recalcular(); });
      cab.appendChild(dup); cab.appendChild(bor); t.appendChild(cab);
      var fila = el('div', { 'class': 'fila' });
      fila.appendChild(campo('Nombre', m.nombre, 'text', function (v) { m.nombre = v; }));
      fila.appendChild(campo(m.tipo === 'pieza' ? 'Veces' : 'Cantidad de módulos', m.cant, 'number', function (v) { m.cant = v; }));
      CAMPOS[m.tipo].forEach(function (c) { fila.appendChild(campo(c[1], m[c[0]], 'number', function (v) { m[c[0]] = v; })); });
      if (m.tipo === 'pieza') {
        fila.appendChild(campo('Tipo de canto', m.canto, 'text', function (v) { m.canto = v; }, [['fino', 'Fino'], ['grueso', 'Grueso']]));
        fila.appendChild(campo('Material', m.material, 'text', function (v) { m.material = v; }, [['mel', 'Melamina'], ['fondo', 'Fondo']]));
      } else {
        fila.appendChild(campo('Lleva fondo', m.conFondo === false ? 'no' : 'si', 'text', function (v) { m.conFondo = v === 'si'; }, [['si', 'Sí'], ['no', 'No']]));
        fila.appendChild(campo('Mano de obra ($ por módulo)', m.mo, 'number', function (v) { m.mo = v; }));
      }
      fila.appendChild(campo('Otros herrajes ($)', m.extra, 'number', function (v) { m.extra = v; }));
      t.appendChild(fila);
      caja.appendChild(t);
    });
  }

  var REGLAS = [
    ['t', 'Espesor melamina (mm)'], ['tf', 'Espesor del fondo (mm)'],
    ['fondo', 'Tipo de fondo', [['sobrepuesto', 'Clavado por detrás'], ['ranurado', 'En ranura'], ['interior', 'Melamina por dentro'], ['sin', 'Sin fondo']]],
    ['ranura', 'Profundidad de ranura (mm)'], ['retranura', 'Retiro de la ranura (mm)'],
    ['puerta', 'Puertas y frentes', [['superpuesta', 'Superpuestos'], ['embutida', 'Embutidos']]],
    ['gp', 'Holgura de puerta y frente (mm)'], ['hc', 'Holgura de corredera por lado (mm)'], ['margenCorr', 'Margen detrás de la corredera (mm)'],
    ['descCaja', 'Caja de cajón: frente menos (mm)'], ['amarre', 'Ancho de amarres (mm)'], ['retRep', 'Retiro de repisa (mm)'], ['holRep', 'Holgura de repisa (mm)'],
    ['cantoFino', 'Tapacanto fino (mm)'], ['cantoGrueso', 'Tapacanto grueso (mm)'], ['sobrante', 'Sobrante de canto por borde (mm)'],
    ['descCanto', 'Descontar el grosor del canto al cortar', [['no', 'No'], ['si', 'Sí']]],
    ['veta', 'El tablero tiene veta (no girar piezas)', [['no', 'No'], ['si', 'Sí']]],
    ['tabL', 'Largo del tablero (mm)'], ['tabA', 'Ancho del tablero (mm)'], ['desp', 'Desperdicio estimado (%)']
  ];
  var PRECIOS = [
    ['pTab', 'Tablero melamina'], ['pFondo', 'Tablero de fondo'], ['pFino', 'Canto fino por metro, pegado'], ['pGrueso', 'Canto grueso por metro, pegado'],
    ['pCorte', 'Corte por tablero'], ['pBis', 'Bisagra (unidad)'], ['pCorr', 'Correderas (par)'], ['pJal', 'Jaladera'], ['pPata', 'Pata regulable'],
    ['pColg', 'Colgadores (juego)'], ['pSop', 'Soporte de repisa'], ['pIns', 'Tornillos y pega por módulo'],
    ['cobro', 'Cobrar tableros', [['entero', 'Enteros'], ['fraccion', 'Solo la fracción usada']]],
    ['margen', 'Margen (%)'], ['modoMargen', 'El margen se calcula', [['costo', 'Sobre el costo'], ['venta', 'Sobre el precio de venta']]],
    ['impuesto', 'Impuesto a sumar (%)']
  ];
  var BOOL = { descCanto: 1, veta: 1 };
  var PIEZAS_CANTO = [['lateral', 'Laterales'], ['piso', 'Piso y tapa'], ['amarre', 'Amarres y travesaños'], ['repisa', 'Repisas'], ['division', 'Divisiones'], ['zocalo', 'Zócalo'], ['puerta', 'Puertas'], ['frente', 'Frentes de cajón'], ['caja', 'Caja de cajón']];

  function pintarReglas() {
    function llenar(id, lista) {
      var c = $(id); c.textContent = '';
      lista.forEach(function (r) {
        var k = r[0];
        if (r[2]) c.appendChild(campo(r[1], BOOL[k] ? (estado.P[k] ? 'si' : 'no') : estado.P[k], 'text', function (v) { estado.P[k] = BOOL[k] ? v === 'si' : v; }, r[2]));
        else c.appendChild(campo(r[1], estado.P[k], 'number', function (v) { estado.P[k] = v; }));
      });
    }
    llenar('reglas', REGLAS);
    llenar('precios', PRECIOS);
    var c = $('cantos'); c.textContent = '';
    var opciones = [];
    ['fino', 'grueso'].forEach(function (tipo) {
      [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2], [2, 1], [2, 2], [0, 1], [0, 2]].forEach(function (x) {
        var cl = x[0], ca = x[1];
        if (!cl && !ca && tipo === 'grueso') return;
        opciones.push([cl + ',' + ca + ',' + tipo, (!cl && !ca) ? 'Sin canto' : Motor.textoCantos({ cl: cl, ca: ca, ct: tipo })]);
      });
    });
    PIEZAS_CANTO.forEach(function (p) {
      var v = estado.P.cantos[p[0]], actual = v[0] + ',' + v[1] + ',' + (!v[0] && !v[1] ? 'fino' : v[2]);
      c.appendChild(campo(p[1], actual, 'text', function (s) { var a = s.split(','); estado.P.cantos[p[0]] = [+a[0], +a[1], a[2]]; }, opciones));
    });
  }

  function filasCorte(r) {
    var lista = $('agrupar').checked ? Motor.agrupar(r.piezas) : r.piezas;
    var filas = [['Cantidad', 'Largo', 'Ancho', 'Cantos', 'Veta', 'Material', 'Pieza', 'Módulo']];
    lista.forEach(function (p) {
      filas.push([p.cant, p.largo, p.ancho, Motor.textoCantos(p), estado.P.veta && p.mat === 'mel' ? 'Sí' : 'No',
        p.mat === 'mel' ? 'Melamina ' + estado.P.t : 'Fondo ' + estado.P.tf, p.pieza, (p.mod ? p.mod + ' ' : '') + p.modulo]);
    });
    return filas;
  }

  function tabla(destino, filas, numericas) {
    var t = el('table');
    filas.forEach(function (f, r) {
      var tr = el('tr');
      f.forEach(function (v, c) {
        var d = el(r ? 'td' : 'th', numericas[c] ? { 'class': 'num' } : {}, typeof v === 'number' ? f1(v) : v);
        tr.appendChild(d);
      });
      t.appendChild(tr);
    });
    destino.textContent = ''; destino.appendChild(t);
  }

  function recalcular() {
    guardar();
    var r = ultimo = Motor.calcular(estado.modulos, estado.P);
    var av = $('avisos'); av.textContent = '';
    r.errores.forEach(function (x) { av.appendChild(el('p', { 'class': 'nota mal' }, 'Error. ' + x)); });
    r.avisos.forEach(function (x) { av.appendChild(el('p', { 'class': 'nota' }, 'Revisa. ' + x)); });
    var mal = r.errores.length > 0;
    $('r-tab').textContent = r.tableros.mel;
    $('r-tabf').textContent = r.tableros.fondo;
    $('r-canto').textContent = f1(Math.ceil((r.canto.fino + r.canto.grueso) * 10) / 10) + ' m';
    $('r-precio').textContent = mal ? '—' : plata(r.precioFinal);
    $('r-detalle').textContent = r.piezas.reduce(function (s, p) { return s + p.cant; }, 0) + ' piezas · melamina ' + f2(r.area.mel) + ' m² · canto fino ' + f2(r.canto.fino) + ' m · canto grueso ' + f2(r.canto.grueso) + ' m';
    ['b-copiar', 'b-csv', 'b-xlsx', 'b-imp', 'b-imp-costo'].forEach(function (id) { $(id).disabled = mal || !r.piezas.length; });
    tabla($('lista'), filasCorte(r), [1, 1, 1]);
    var costos = [['Concepto', 'Cantidad', 'Unidad', 'Precio', 'Total']];
    r.lineas.forEach(function (l) { costos.push([l.concepto, Math.round(l.cantidad * 100) / 100, l.unidad, plata(l.precio), plata(l.total)]); });
    costos.push(['Costo total', '', '', '', plata(r.costo)]);
    costos.push(['Margen (' + f1(estado.P.margen) + ' % ' + (estado.P.modoMargen === 'venta' ? 'sobre la venta' : 'sobre el costo') + ')', '', '', '', plata(r.precio - r.costo)]);
    if (estado.P.impuesto > 0) costos.push(['Impuesto ' + f1(estado.P.impuesto) + ' %', '', '', '', plata(r.precioFinal - r.precio)]);
    costos.push(['Precio de venta', '', '', '', plata(r.precioFinal)]);
    tabla($('costos'), costos, [0, 1, 0, 1, 1]);
    $('titulo-impreso').textContent = estado.proyecto || 'Proyecto sin nombre';
  }

  function repintar() { $('proyecto').value = estado.proyecto; pintarModulos(); pintarReglas(); recalcular(); }

  function copiar() {
    var texto = filasCorte(ultimo).map(function (f) { return f.map(function (v) { return typeof v === 'number' ? String(v).replace('.', $('coma').checked ? ',' : '.') : String(v).replace(/[\t\r\n]/g, ' '); }).join('\t'); }).join('\n');
    var ok = function () { $('copiado').textContent = 'Copiado. Pégalo en Excel o en tu optimizador.'; };
    var aMano = function () {
      var a = el('textarea'); a.value = texto; document.body.appendChild(a); a.select();
      var hecho = false; try { hecho = document.execCommand('copy'); } catch (e) { hecho = false; }
      a.remove();
      if (hecho) ok(); else $('copiado').textContent = 'Tu navegador no dejó copiar. Usa Descargar CSV.';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, aMano); else aMano();
  }

  function imprimir(clase) {
    document.body.classList.add(clase);
    window.print();
    setTimeout(function () { document.body.classList.remove(clase); }, 500);
  }

  function iniciar() {
    estado = cargar();
    Array.prototype.forEach.call(document.querySelectorAll('[data-nuevo]'), function (b) {
      b.addEventListener('click', function () { estado.modulos.push(Motor.nuevo(b.getAttribute('data-nuevo'))); pintarModulos(); recalcular(); $('modulos').lastChild.scrollIntoView({ block: 'nearest' }); });
    });
    var armado = null;
    function confirmar(boton, accion) {
      var texto = boton.textContent;
      boton.addEventListener('click', function () {
        if (armado === boton) { armado = null; boton.textContent = texto; accion(); return; }
        armado = boton; boton.textContent = 'Toca otra vez para confirmar';
        setTimeout(function () { if (armado === boton) armado = null; boton.textContent = texto; }, 3500);
      });
    }
    confirmar($('b-ejemplo'), function () { ejemploCocina(); repintar(); });
    confirmar($('b-vaciar'), function () { estado.modulos = []; estado.proyecto = ''; repintar(); });
    confirmar($('b-reglas'), function () { estado.P = Motor.parametros(); repintar(); });
    $('proyecto').addEventListener('input', function () { estado.proyecto = this.value; recalcular(); });
    $('agrupar').addEventListener('change', recalcular);
    $('b-copiar').addEventListener('click', copiar);
    $('b-csv').addEventListener('click', function () {
      var coma = $('coma').checked;
      var f = filasCorte(ultimo).map(function (fila) { return fila.map(function (v) { return coma && typeof v === 'number' ? String(v).replace('.', ',') : v; }); });
      Tabla.descargarCSV('lista-de-corte.csv', f, coma ? ';' : ',');
    });
    $('b-xlsx').addEventListener('click', function () {
      var costos = [['Concepto', 'Cantidad', 'Unidad', 'Precio', 'Total']];
      ultimo.lineas.forEach(function (l) { costos.push([l.concepto, Tabla.redondear(l.cantidad, 2), l.unidad, l.precio, { v: Tabla.redondear(l.total, 2), fmt: 'moneda' }]); });
      costos.push(['Costo total', '', '', '', { v: Tabla.redondear(ultimo.costo, 2), fmt: 'moneda' }]);
      costos.push(['Precio de venta', '', '', '', { v: Tabla.redondear(ultimo.precioFinal, 2), fmt: 'moneda' }]);
      Tabla.descargarXLSX('despiece.xlsx', [{ nombre: 'Lista de corte', filas: filasCorte(ultimo) }, { nombre: 'Costo', filas: costos }]);
    });
    $('b-imp').addEventListener('click', function () { imprimir('solo-corte'); });
    $('b-imp-costo').addEventListener('click', function () { imprimir('solo-costo'); });
    $('b-respaldo').addEventListener('click', function () { Tabla.descargar('respaldo-despiece.json', JSON.stringify(estado, null, 1), 'application/json'); });
    $('restaurar').addEventListener('change', function () {
      var f = this.files[0], input = this;
      if (!f) return;
      f.text().then(function (t) { estado = sanear(JSON.parse(t)); repintar(); $('respaldo-msg').textContent = 'Respaldo restaurado.'; })
        .catch(function () { $('respaldo-msg').textContent = 'Ese archivo no es un respaldo de esta herramienta.'; })
        .then(function () { input.value = ''; });
    });
    repintar();
  }

  window.__autoprueba = function () {
    var fallos = [];
    function igual(nombre, real, esperado, tol) { if (!(Math.abs(real - esperado) <= (tol || 0.001))) fallos.push(nombre + ': ' + real + ' ≠ ' + esperado); }
    function buscar(r, n) { return r.piezas.filter(function (p) { return p.pieza === n; })[0] || { cant: 0, largo: 0, ancho: 0 }; }
    var P = Motor.parametros();
    // Caso 1: bajo 600 × 720 × 560, 1 puerta, 1 repisa.
    var a = Motor.calcular([Motor.nuevo('bajo')], P);
    igual('lateral ancho', buscar(a, 'Lateral').ancho, 554); igual('piso largo', buscar(a, 'Piso').largo, 570);
    igual('repisa largo', buscar(a, 'Repisa').largo, 569); igual('repisa ancho', buscar(a, 'Repisa').ancho, 534);
    igual('puerta alto', buscar(a, 'Puerta').largo, 716); igual('puerta ancho', buscar(a, 'Puerta').ancho, 596);
    igual('area', a.area.mel, 1.958122, 1e-6); igual('canto fino', a.canto.fino, 3.899, 1e-6); igual('canto grueso', a.canto.grueso, 2.744, 1e-6);
    igual('tableros', a.tableros.mel, 1); igual('bisagras', a.herr.bis, 2);
    // Caso 2: cajonera 500 × 720 × 550 de 3 cajones.
    var b = Motor.calcular([Object.assign(Motor.nuevo('cajonera'), { d: 550 })], P);
    igual('frente alto', buscar(b, 'Frente de cajón').ancho, 237); igual('frente largo', buscar(b, 'Frente de cajón').largo, 496);
    igual('corredera', buscar(b, 'Lateral de cajón').largo, 500); igual('caja alto', buscar(b, 'Lateral de cajón').ancho, 197);
    igual('interior cajón', buscar(b, 'Frente y trasera interior de cajón').largo, 414); igual('base', buscar(b, 'Base de cajón').largo, 444);
    // Caso 3: margen y pieza suelta con descuento de canto.
    igual('sobre costo', Motor.precioDeVenta(100, 35, 'costo'), 135); igual('sobre venta', Motor.precioDeVenta(100, 35, 'venta'), 153.846, 0.001);
    var P3 = Motor.parametros(); P3.descCanto = true; P3.cantoGrueso = 2;
    var c = Motor.calcular([Object.assign(Motor.nuevo('pieza'), { largo: 500, ancho: 300, cl: 2, ca: 1, canto: 'grueso' })], P3);
    igual('corte largo', c.piezas[0].largo, 498); igual('corte ancho', c.piezas[0].ancho, 296);
    return { ok: !fallos.length, detalle: fallos.join('; ') || '3 casos calculados a mano, correctos' };
  };

  iniciar();
})();
