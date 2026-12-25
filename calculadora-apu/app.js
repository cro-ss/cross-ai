/* Calculadora APU. Todo corre en el navegador; nada se sube. */
(function () {
  'use strict';
  var CLAVE = 'apu-calculadora-v1';
  var TIPOS = [
    { t: 'E', n: 'Equipo', cant: 'Cantidad', precio: 'Tarifa por hora', un: 'hora', nuevo: 'equipo' },
    { t: 'O', n: 'Mano de obra', cant: 'Trabajadores', precio: 'Costo por hora', un: 'hora', nuevo: 'mano de obra' },
    { t: 'M', n: 'Materiales', cant: 'Cantidad', precio: 'Precio unitario', un: 'u', nuevo: 'material' },
    { t: 'T', n: 'Transporte', cant: 'Cantidad', precio: 'Tarifa', un: 'm3-km', nuevo: 'transporte' }
  ];
  var MODOS = { uh: 'unidades/hora', hu: 'horas/unidad', ud: 'unidades/día' };
  var E;            // estado
  var guardar_ok = true;
  function $(id) { return document.getElementById(id); }
  function copia(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function n0(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; }
  function dinero(v) { return (v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function cifra(v) { return String(Math.round((v || 0) * 1e6) / 1e6); }
  function corto(v) { return (v || 0).toLocaleString('en-US', { maximumFractionDigits: 4 }); }

  // ---------------------------------------------------------------- cálculo
  function horas(a) {
    var r = n0(a.rend);
    if (!r) return 0;
    return a.modo === 'hu' ? r : a.modo === 'ud' ? n0(a.jornada) / r : 1 / r;
  }
  function catalogo(est) { var m = {}; est.ins.forEach(function (i) { m[i.id] = i; }); return m; }
  function consumo(tipo, l, h) {
    if (tipo === 'M') return n0(l.cant) * (1 + n0(l.desp) / 100);
    if (tipo === 'T') return n0(l.cant) * n0(l.dist);
    return n0(l.cant) * h;
  }
  function calcular(est, a) {
    var cat = catalogo(est), h = horas(a), s = { E: 0, O: 0, M: 0, T: 0 }, costos = [];
    a.lineas.forEach(function (l, k) {
      var i = cat[l.ins];
      if (!i) return;
      costos[k] = consumo(i.tipo, l, h) * n0(i.precio);
      s[i.tipo] += costos[k];
    });
    var hm = s.O * n0(a.hm) / 100;
    s.E += hm;
    var directo = s.E + s.O + s.M + s.T;
    var ind = est.ind.map(function (x) { return { n: x.n, p: n0(x.p), v: directo * n0(x.p) / 100 }; });
    var suma = ind.reduce(function (t, x) { return t + x.v; }, 0);
    return { h: h, E: s.E, O: s.O, M: s.M, T: s.T, hm: hm, costos: costos, directo: directo, ind: ind, indTotal: suma, total: directo + suma };
  }

  // ---------------------------------------------------------------- lectura de números
  // Con un solo separador se entiende como DECIMAL; si parecía de miles, se avisa.
  function leer(texto) {
    var s = String(texto).replace(/[\s$%]/g, '');
    if (s === '') return { v: 0, aviso: '' };
    var seps = s.match(/[.,]/g) || [];
    var v;
    if (seps.length === 1) v = /^(\d*)[.,](\d*)$/.test(s) && /\d/.test(s) ? Number(s.replace(',', '.')) : NaN;
    else v = Tabla.numero(s);
    if (!isFinite(v) || v < 0) return { v: NaN, aviso: 'No entendí «' + texto + '». Escribe un número positivo, por ejemplo 12.5' };
    var aviso = '';
    if (seps.length === 1 && /^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) {
      aviso = 'Leí «' + texto + '» como ' + cifra(v) + '. Si querías decir ' + s.replace(/[.,]/, '') + ', escríbelo sin separador.';
    } else if (seps.length > 1) aviso = 'Leí «' + texto + '» como ' + cifra(v) + '.';
    return { v: v, aviso: aviso };
  }
  function avisar(t) { $('aviso').textContent = t || ''; $('aviso').hidden = !t; }

  // ---------------------------------------------------------------- guardado
  function ejemplo() { var e = copia(window.EJEMPLOS); e.ejemplo = true; return e; }
  function vacio() {
    var id = uid();
    return { v: 1, ind: [{ n: 'Indirectos', p: 15 }, { n: 'Utilidad', p: 10 }], ins: [], apus: [nuevoAPU(id, 'APU-01')], act: id };
  }
  function nuevoAPU(id, cod) { return { id: id, cod: cod, nom: '', un: '', rend: 1, modo: 'uh', jornada: 8, hm: 5, lineas: [] }; }
  // Acepta solo lo que la calculadora entiende; devuelve null si el archivo no sirve.
  function sanear(o) {
    if (!o || o.v !== 1 || !Array.isArray(o.ins) || !Array.isArray(o.apus) || !o.apus.length || !Array.isArray(o.ind)) return null;
    var num = function (x) { return n0(Number(x)); }, txt = function (x) { return String(x == null ? '' : x).slice(0, 200); };
    var ids = {};
    var ins = o.ins.filter(function (i) { return i && 'EOMT'.indexOf(i.tipo) > -1 && String(i.tipo).length === 1; }).map(function (i) {
      ids[txt(i.id)] = 1;
      return { id: txt(i.id), tipo: i.tipo, nom: txt(i.nom), un: txt(i.un), precio: num(i.precio) };
    });
    var apus = o.apus.filter(function (a) { return a && Array.isArray(a.lineas); }).map(function (a) {
      return {
        id: txt(a.id) || uid(), cod: txt(a.cod), nom: txt(a.nom), un: txt(a.un), rend: num(a.rend), modo: MODOS[a.modo] ? a.modo : 'uh',
        jornada: num(a.jornada) || 8, hm: num(a.hm),
        lineas: a.lineas.filter(function (l) { return l && ids[txt(l.ins)]; }).map(function (l) { return { ins: txt(l.ins), cant: num(l.cant), desp: num(l.desp), dist: num(l.dist) }; })
      };
    });
    if (!apus.length) return null;
    var ind = o.ind.slice(0, 3).map(function (x) { return { n: txt(x && x.n), p: num(x && x.p) }; });
    var act = apus.some(function (a) { return a.id === o.act; }) ? o.act : apus[0].id;
    return { v: 1, ind: ind, ins: ins, apus: apus, act: act, ejemplo: !!o.ejemplo };
  }
  function cargar() {
    try { var o = sanear(JSON.parse(localStorage.getItem(CLAVE))); if (o) return o; } catch (e) { /* sin datos */ }
    return ejemplo();
  }
  function guardar() {
    try { localStorage.setItem(CLAVE, JSON.stringify(E)); guardar_ok = true; } catch (e) { guardar_ok = false; }
    $('guardado').textContent = guardar_ok ? 'Se guarda solo en este navegador. Descarga un respaldo para no perderlo.' : 'Este navegador no permite guardar. Descarga un respaldo antes de cerrar.';
  }
  function actual() { return E.apus.filter(function (a) { return a.id === E.act; })[0] || E.apus[0]; }

  // ---------------------------------------------------------------- pantalla
  function campo(et, attrs, valor) {
    return '<label class="mini"><span>' + esc(et) + '</span><input ' + attrs + ' value="' + esc(valor) + '"></label>';
  }
  function pintarEditor() {
    var a = actual(), cat = catalogo(E);
    $('sel').innerHTML = E.apus.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === a.id ? ' selected' : '') + '>' + esc((x.cod ? x.cod + ' · ' : '') + (x.nom || 'Rubro sin nombre')) + '</option>'; }).join('');
    $('cod').value = a.cod; $('nom').value = a.nom; $('un').value = a.un;
    $('rend').value = cifra(a.rend); $('modo').value = a.modo; $('jornada').value = cifra(a.jornada);
    $('cajaJornada').hidden = a.modo !== 'ud';
    $('secciones').innerHTML = TIPOS.map(function (T) {
      var filas = a.lineas.map(function (l, k) {
        var i = cat[l.ins];
        if (!i || i.tipo !== T.t) return '';
        var extra = T.t === 'M' ? campo('Desperdicio %', 'inputmode="decimal" data-l="desp" data-k="' + k + '"', cifra(l.desp)) :
          T.t === 'T' ? campo('Distancia (km)', 'inputmode="decimal" data-l="dist" data-k="' + k + '"', cifra(l.dist)) : '';
        return '<div class="linea' + (extra ? ' con-extra' : '') + '">' +
          '<label class="mini desc"><span>Descripción</span><input data-i="nom" data-id="' + esc(i.id) + '" value="' + esc(i.nom) + '" placeholder="Nombre del ' + T.nuevo + '"></label>' +
          campo('Unidad', 'data-i="un" data-id="' + esc(i.id) + '"', i.un) +
          campo(T.cant, 'inputmode="decimal" data-l="cant" data-k="' + k + '"', cifra(l.cant)) + extra +
          campo(T.precio, 'inputmode="decimal" data-i="precio" data-id="' + esc(i.id) + '"', cifra(i.precio)) +
          '<div class="mini costo"><span>Costo</span><b data-costo="' + k + '"></b></div>' +
          '<button type="button" class="quitar" data-quitar="' + k + '" aria-label="Quitar ' + esc(i.nom) + '">×</button></div>';
      }).join('');
      var usados = {};
      a.lineas.forEach(function (l) { usados[l.ins] = 1; });
      var libres = E.ins.filter(function (i) { return i.tipo === T.t && !usados[i.id]; });
      var hm = T.t === 'E' ? '<div class="hm"><label for="hm">Herramienta menor (% de la mano de obra)</label><input id="hm" inputmode="decimal" data-hm value="' + esc(cifra(a.hm)) + '"><b id="hmv"></b></div>' : '';
      return '<div class="seccion"><h3>' + T.n + ' <span class="sub" data-sub="' + T.t + '"></span></h3>' + filas + hm +
        '<select class="anadir" data-anadir="' + T.t + '" aria-label="Añadir ' + T.nuevo + '"><option value="">+ Añadir ' + T.nuevo + '…</option><option value="*">Uno nuevo</option>' +
        libres.map(function (i) { return '<option value="' + esc(i.id) + '">' + esc(i.nom || '(sin nombre)') + ' · ' + esc(corto(i.precio)) + '/' + esc(i.un) + '</option>'; }).join('') + '</select></div>';
    }).join('');
    $('ind').innerHTML = E.ind.map(function (x, k) {
      return '<div class="fila-ind"><input data-ind="n" data-k="' + k + '" value="' + esc(x.n) + '" aria-label="Nombre del porcentaje ' + (k + 1) + '"><input inputmode="decimal" data-ind="p" data-k="' + k + '" value="' + esc(cifra(x.p)) + '" aria-label="Porcentaje ' + (k + 1) + '"><span>%</span><b data-indv="' + k + '"></b>' +
        '<button type="button" class="quitar" data-qind="' + k + '" aria-label="Quitar porcentaje">×</button></div>';
    }).join('');
    $('masInd').hidden = E.ind.length >= 3;
    $('esEjemplo').hidden = !E.ejemplo;
    pintarNumeros();
  }
  function pintarNumeros() {
    var a = actual(), r = calcular(E, a);
    $('conv').textContent = r.h ? (a.modo === 'ud' ? corto(a.rend) + ' u/día ÷ ' + corto(a.jornada) + ' h = ' : '') + corto(1 / r.h) + (corto(1 / r.h) === '1' ? ' unidad' : ' unidades') + ' por hora = ' + corto(r.h) + (corto(r.h) === '1' ? ' hora' : ' horas') + ' por unidad' : 'Escribe un rendimiento mayor que cero: sin él, equipo y mano de obra valen 0.';
    Array.prototype.forEach.call(document.querySelectorAll('[data-costo]'), function (e) { e.textContent = dinero(r.costos[+e.getAttribute('data-costo')]); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sub]'), function (e) { e.textContent = dinero(r[e.getAttribute('data-sub')]); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-indv]'), function (e) { e.textContent = dinero(r.ind[+e.getAttribute('data-indv')].v); });
    $('hmv').textContent = dinero(r.hm);
    $('total').textContent = dinero(r.total);
    $('total2').textContent = dinero(r.total);
    $('porUn').textContent = a.un ? 'por ' + a.un : 'por unidad';
    $('directo').textContent = dinero(r.directo);
    var partes = [['Equipo', r.E, '#2b2a27'], ['Mano de obra', r.O, '#d9642a'], ['Materiales', r.M, '#2f7d4f'], ['Transporte', r.T, '#8a6db1'], ['Indirectos y utilidad', r.indTotal, '#c9a227']];
    $('barra').innerHTML = partes.map(function (p) { return r.total ? '<i style="width:' + (p[1] / r.total * 100) + '%;background:' + p[2] + '"></i>' : ''; }).join('');
    $('pesos').innerHTML = partes.map(function (p) { return '<tr><td><i class="punto" style="background:' + p[2] + '"></i>' + p[0] + '</td><td class="num">' + dinero(p[1]) + '</td><td class="num">' + (r.total ? (p[1] / r.total * 100).toFixed(1) : '0.0') + ' %</td></tr>'; }).join('');
    pintarComparar();
    pintarImpresion(a, r);
  }
  function pintarComparar() {
    var a = actual(), base = calcular(E, a).total;
    $('comparar').innerHTML = '<tr><th>Rubro</th><th>Un.</th><th class="num">Equipo</th><th class="num">M. de obra</th><th class="num">Materiales</th><th class="num">Transp.</th><th class="num">Directo</th><th class="num">Precio</th><th class="num">Frente al abierto</th></tr>' +
      E.apus.map(function (x) {
        var r = calcular(E, x), d = r.total - base;
        return '<tr' + (x.id === a.id ? ' class="abierto"' : '') + '><td><button type="button" class="enlace" data-ver="' + esc(x.id) + '">' + esc((x.cod ? x.cod + ' · ' : '') + (x.nom || 'Rubro sin nombre')) + '</button></td><td>' + esc(x.un) + '</td>' +
          [r.E, r.O, r.M, r.T, r.directo].map(function (v) { return '<td class="num">' + dinero(v) + '</td>'; }).join('') + '<td class="num"><b>' + dinero(r.total) + '</b></td><td class="num">' +
          (x.id === a.id ? '—' : (d >= 0 ? '+' : '−') + dinero(Math.abs(d)) + (base ? ' (' + (d >= 0 ? '+' : '−') + Math.abs(d / base * 100).toFixed(1) + ' %)' : '')) + '</td></tr>';
      }).join('');
  }
  function pintarImpresion(a, r) {
    var cat = catalogo(E);
    var h = '<h2>Análisis de precio unitario</h2><p><b>' + esc(a.cod) + ' · ' + esc(a.nom) + '</b><br>Unidad: ' + esc(a.un) + ' · Rendimiento: ' + esc(corto(a.rend)) + ' ' + MODOS[a.modo] + ' (' + corto(r.h) + ' h por unidad)' + (E.ejemplo ? '<br>Precios de ejemplo.' : '') + '</p>';
    TIPOS.forEach(function (T) {
      var f = '';
      a.lineas.forEach(function (l, k) {
        var i = cat[l.ins];
        if (!i || i.tipo !== T.t) return;
        f += '<tr><td>' + esc(i.nom) + '</td><td>' + esc(i.un) + '</td><td class="num">' + corto(l.cant) + (T.t === 'M' && l.desp ? ' (+' + corto(l.desp) + ' %)' : '') + (T.t === 'T' ? ' × ' + corto(l.dist) + ' km' : '') + '</td><td class="num">' + corto(i.precio) + '</td><td class="num">' + dinero(r.costos[k]) + '</td></tr>';
      });
      if (T.t === 'E' && r.hm) f += '<tr><td>Herramienta menor (' + corto(a.hm) + ' % de mano de obra)</td><td></td><td></td><td></td><td class="num">' + dinero(r.hm) + '</td></tr>';
      if (f) h += '<table><tr><th>' + T.n + '</th><th>Unidad</th><th class="num">Cantidad</th><th class="num">Precio</th><th class="num">Costo</th></tr>' + f + '<tr><td colspan="4"><b>Subtotal</b></td><td class="num"><b>' + dinero(r[T.t]) + '</b></td></tr></table>';
    });
    h += '<table><tr><td>Costo directo</td><td class="num">' + dinero(r.directo) + '</td></tr>' + r.ind.map(function (x) { return '<tr><td>' + esc(x.n) + ' (' + corto(x.p) + ' %)</td><td class="num">' + dinero(x.v) + '</td></tr>'; }).join('') +
      '<tr><td><b>Precio unitario (sin impuestos)</b></td><td class="num"><b>' + dinero(r.total) + '</b></td></tr></table>';
    $('impreso').innerHTML = h;
  }

  // ---------------------------------------------------------------- Excel con fórmulas
  function hojasExcel(est, apus) {
    var cat = catalogo(est), usados = {};
    apus.forEach(function (a) { a.lineas.forEach(function (l) { usados[l.ins] = 1; }); });
    var lista = est.ins.filter(function (i) { return usados[i.id]; });
    var fila = {};
    lista.forEach(function (i, k) { fila[i.id] = k + 2; });
    var NOM = { E: 'Equipo', O: 'Mano de obra', M: 'Material', T: 'Transporte' };
    var insumos = [['Tipo', 'Descripción', 'Unidad', 'Precio']].concat(lista.map(function (i) { return [NOM[i.tipo], i.nom, i.un, { v: i.precio, fmt: 'alerta' }]; }));
    var datos = [['Porcentaje (nombre editable)', 'Valor']].concat(est.ind.map(function (x) { return [{ v: x.n, fmt: 'alerta' }, { v: n0(x.p) / 100, fmt: 'pct' }]; }));
    var F = function (f, v, fmt) { return { f: f, v: v, fmt: fmt || 'num2' }; };
    var IN = function (v) { return { v: v, fmt: 'alerta' }; };
    var resumen = [['Hoja', 'Código', 'Rubro', 'Unidad', 'Equipo', 'Mano de obra', 'Materiales', 'Transporte', 'Costo directo', 'Indirectos y utilidad', 'Precio unitario']];
    var hojas = apus.map(function (a, n) {
      var nombre = 'APU' + (n + 1), r = calcular(est, a), h = r.h;
      var f = [['Análisis de precio unitario', '', '', '', '', '', ''], ['Código', a.cod], ['Rubro', a.nom], ['Unidad', a.un],
        ['Rendimiento (' + MODOS[a.modo] + ')', IN(n0(a.rend))], ['Jornada (horas)', IN(n0(a.jornada))]];
      var fh = a.modo === 'hu' ? 'B5' : a.modo === 'ud' ? 'IF(B5>0,B6/B5,0)' : 'IF(B5>0,1/B5,0)';
      f.push(['Horas por unidad', F(fh, h, 'negrita')]);
      var sub = {}, filaMO = null, filaHM = null;
      ['E', 'O', 'M', 'T'].forEach(function (t) {
        var titulo = { E: 'Equipo', O: 'Mano de obra', M: 'Materiales', T: 'Transporte' }[t];
        var extra = t === 'M' ? 'Desperdicio' : t === 'T' ? 'Distancia (km)' : '';
        f.push([{ v: titulo, fmt: 'encabezado' }, { v: 'Unidad', fmt: 'encabezado' }, { v: 'Cantidad', fmt: 'encabezado' }, { v: extra, fmt: 'encabezado' },
          { v: 'Precio', fmt: 'encabezado' }, { v: t === 'E' || t === 'O' ? 'Horas por unidad' : 'Consumo por unidad', fmt: 'encabezado' }, { v: 'Costo', fmt: 'encabezado' }]);
        var ini = f.length + 1;
        a.lineas.forEach(function (l, k) {
          var i = cat[l.ins];
          if (!i || i.tipo !== t) return;
          var x = f.length + 1, p = fila[i.id];
          var cons = t === 'M' ? 'C' + x + '*(1+D' + x + ')' : t === 'T' ? 'C' + x + '*D' + x : 'C' + x + '*$B$7';
          f.push([F('Insumos!B' + p + '&""', i.nom, 'normal'), F('Insumos!C' + p + '&""', i.un, 'normal'), IN(n0(l.cant)),
            t === 'M' ? { v: n0(l.desp) / 100, fmt: 'pct' } : t === 'T' ? IN(n0(l.dist)) : '',
            F('Insumos!D' + p, n0(i.precio)), F(cons, consumo(t, l, h), 'negrita'), F('F' + x + '*E' + x, r.costos[k])]);
        });
        if (t === 'E') { filaHM = f.length + 1; f.push(['Herramienta menor (% de mano de obra)', '', { v: n0(a.hm) / 100, fmt: 'pct' }, '', '', '', 0]); }
        var fin = f.length;
        sub[t] = f.length + 1;
        if (t === 'O') filaMO = sub[t];
        f.push([{ v: 'Subtotal ' + titulo.toLowerCase(), fmt: 'negrita' }, '', '', '', '', '', F(fin >= ini ? 'SUM(G' + ini + ':G' + fin + ')' : '0', r[t])]);
      });
      f[filaHM - 1][6] = F('C' + filaHM + '*G' + filaMO, r.hm);
      var fd = f.length + 1;
      f.push([{ v: 'COSTO DIRECTO', fmt: 'negrita' }, '', '', '', '', '', F('G' + sub.E + '+G' + sub.O + '+G' + sub.M + '+G' + sub.T, r.directo)]);
      r.ind.forEach(function (x, k) {
        var y = f.length + 1;
        f.push([F('Datos!A' + (k + 2) + '&""', x.n, 'normal'), '', F('Datos!B' + (k + 2), x.p / 100, 'pct'), '', '', '', F('G' + fd + '*C' + y, x.v)]);
      });
      var ft = f.length + 1;
      f.push([{ v: 'PRECIO UNITARIO', fmt: 'negrita' }, '', '', '', '', '', F(r.ind.length ? 'SUM(G' + fd + ':G' + (ft - 1) + ')' : 'G' + fd, r.total)]);
      var ref = function (c) { return nombre + '!' + c; };
      var fr = resumen.length + 1;
      resumen.push([nombre, F(ref('B2') + '&""', a.cod, 'normal'), F(ref('B3') + '&""', a.nom, 'normal'), F(ref('B4') + '&""', a.un, 'normal'),
        F(ref('G' + sub.E), r.E), F(ref('G' + sub.O), r.O), F(ref('G' + sub.M), r.M), F(ref('G' + sub.T), r.T), F(ref('G' + fd), r.directo),
        F(ref('G' + ft) + '-I' + fr, r.indTotal), F(ref('G' + ft), r.total)]);
      return { nombre: nombre, filas: f, anchos: [42, 14, 14, 15, 12, 18, 14] };
    });
    return [{ nombre: 'Resumen', filas: resumen, anchos: [8, 10, 46, 9, 12, 14, 12, 12, 14, 20, 15] },
      { nombre: 'Insumos', filas: insumos, anchos: [14, 42, 10, 14] },
      { nombre: 'Datos', filas: datos, anchos: [32, 12] }].concat(hojas);
  }

  // ---------------------------------------------------------------- lista de precios pegada
  var TIPO_TXT = { e: 'E', equipo: 'E', equipos: 'E', maquinaria: 'E', 'mano de obra': 'O', mo: 'O', o: 'O', m: 'M', material: 'M', materiales: 'M', t: 'T', transporte: 'T' };
  function prepararPrecios(filas, est) {
    var h = filas[0], cT = Tabla.columna(h, ['tipo']), cN = Tabla.columna(h, ['descripcion', 'insumo', 'nombre']), cU = Tabla.columna(h, ['unidad', 'und', 'un']), cP = Tabla.columna(h, ['precio', 'tarifa', 'costo']);
    if (cN < 0 || cP < 0) return { error: 'Necesito al menos las columnas «Descripción» y «Precio» en la primera fila.' };
    var cambios = [], fuera = 0;
    filas.slice(1).forEach(function (f) {
      var nom = String(f[cN]).trim(), r = typeof f[cP] === 'number' ? { v: f[cP] } : leer(f[cP]);
      if (!nom || String(f[cP]).trim() === '' || !isFinite(r.v)) { fuera++; return; }
      var tipo = cT > -1 ? TIPO_TXT[Tabla.norm(f[cT])] : null;
      var ya = est.ins.filter(function (i) { return Tabla.norm(i.nom) === Tabla.norm(nom) && (!tipo || i.tipo === tipo); });
      cambios.push({ nom: nom, un: cU > -1 ? String(f[cU]) : '', tipo: tipo || (ya[0] ? ya[0].tipo : 'M'), precio: r.v, original: String(f[cP]), ids: ya.map(function (i) { return i.id; }), antes: ya[0] ? ya[0].precio : null });
    });
    return { cambios: cambios, fuera: fuera };
  }

  // ---------------------------------------------------------------- eventos
  function cambioTotal() { guardar(); pintarEditor(); }
  // ¿Hay trabajo propio que se perdería al reemplazar?
  function hayTrabajo() {
    var f = function (x) { return JSON.stringify([x.ind, x.ins, x.apus]); };
    return f(E) !== f(sanear(window.EJEMPLOS));
  }
  function iniciar() {
    E = cargar();
    var app = $('app');
    app.addEventListener('input', function (ev) {
      var t = ev.target, a = actual();
      if (t.id === 'nom' || t.id === 'un' || t.id === 'cod') a[t.id] = t.value;
      else if (t.id === 'modo') return;
      else if (t.getAttribute('data-i') === 'nom' || t.getAttribute('data-i') === 'un') catalogo(E)[t.getAttribute('data-id')][t.getAttribute('data-i')] = t.value;
      else if (t.getAttribute('data-ind') === 'n') E.ind[+t.getAttribute('data-k')].n = t.value;
      else if (t.getAttribute('inputmode') === 'decimal') {
        var r = leer(t.value);
        if (!isFinite(r.v)) return;
        poner(t, r.v);
      } else return;
      guardar(); pintarNumeros();
    });
    function poner(t, v) {
      var a = actual();
      if (t.id === 'rend' || t.id === 'jornada') a[t.id] = v;
      else if (t.hasAttribute('data-hm')) a.hm = v;
      else if (t.hasAttribute('data-l')) a.lineas[+t.getAttribute('data-k')][t.getAttribute('data-l')] = v;
      else if (t.hasAttribute('data-ind')) E.ind[+t.getAttribute('data-k')].p = v;
      else if (t.getAttribute('data-i') === 'precio') catalogo(E)[t.getAttribute('data-id')].precio = v;
    }
    app.addEventListener('change', function (ev) {
      var t = ev.target, a = actual();
      if (t.id === 'sel') { E.act = t.value; avisar(''); cambioTotal(); }
      else if (t.id === 'modo') {
        var h = horas(a);
        a.modo = t.value;
        if (h) a.rend = Math.round((a.modo === 'hu' ? h : a.modo === 'ud' ? n0(a.jornada) / h : 1 / h) * 1e6) / 1e6;
        cambioTotal();
      } else if (t.hasAttribute('data-anadir') && t.value) {
        var tipo = t.getAttribute('data-anadir'), id = t.value;
        if (id === '*') {
          id = uid();
          E.ins.push({ id: id, tipo: tipo, nom: '', un: TIPOS.filter(function (x) { return x.t === tipo; })[0].un, precio: 0 });
        }
        a.lineas.push({ ins: id, cant: 1, desp: 0, dist: tipo === 'T' ? 1 : 0 });
        cambioTotal();
        var campos = document.querySelectorAll('[data-i="nom"][data-id="' + id + '"]');
        if (t.value === '*' && campos[0]) campos[0].focus();
      } else if (t.getAttribute('inputmode') === 'decimal') {
        var r = leer(t.value);
        avisar(r.aviso);
        if (isFinite(r.v)) t.value = cifra(r.v);
      }
    });
    app.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      var a = actual();
      if (b.hasAttribute('data-quitar')) { a.lineas.splice(+b.getAttribute('data-quitar'), 1); cambioTotal(); }
      else if (b.hasAttribute('data-qind')) { E.ind.splice(+b.getAttribute('data-qind'), 1); cambioTotal(); }
      else if (b.hasAttribute('data-ver')) { E.act = b.getAttribute('data-ver'); cambioTotal(); $('app').scrollIntoView({ behavior: 'smooth' }); }
    });
    $('masInd').addEventListener('click', function () { E.ind.push({ n: 'Imprevistos', p: 0 }); cambioTotal(); });
    function agregar(x) { E.apus.push(x); E.act = x.id; avisar(''); cambioTotal(); }
    $('nuevo').addEventListener('click', function () { agregar(nuevoAPU(uid(), 'APU-' + ('0' + (E.apus.length + 1)).slice(-2))); $('nom').focus(); });
    $('duplicar').addEventListener('click', function () { var c = copia(actual()); c.id = uid(); c.cod += '-B'; c.nom += ' (copia)'; agregar(c); });
    $('borrar').addEventListener('click', function () {
      var a = actual();
      if (!confirm('¿Borrar «' + (a.nom || a.cod) + '»? No se puede deshacer.')) return;
      E.apus = E.apus.filter(function (x) { return x.id !== a.id; });
      if (!E.apus.length) E.apus.push(nuevoAPU(uid(), 'APU-01'));
      E.act = E.apus[0].id; cambioTotal();
    });
    $('blanco').addEventListener('click', function () {
      if (!confirm('Se borran los rubros y los precios guardados en este navegador. ¿Empezar en blanco?')) return;
      E = vacio(); avisar(''); cambioTotal(); $('nom').focus();
    });
    $('verEjemplo').addEventListener('click', function () {
      if (hayTrabajo() && !confirm('Los ejemplos reemplazan lo guardado en este navegador. ¿Continuar?')) return;
      E = ejemplo(); avisar(''); cambioTotal();
    });
    var hoy = function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    $('xlsxUno').addEventListener('click', function () { Tabla.descargarXLSX('APU_' + (actual().cod || 'rubro').replace(/[^\w-]+/g, '_') + '_' + hoy() + '.xlsx', hojasExcel(E, [actual()])); });
    $('xlsxTodos').addEventListener('click', function () { Tabla.descargarXLSX('APU_todos_' + hoy() + '.xlsx', hojasExcel(E, E.apus)); });
    $('imprimir').addEventListener('click', function () { window.print(); });
    $('respaldo').addEventListener('click', function () { Tabla.descargar('respaldo_APU_' + hoy() + '.json', JSON.stringify(E, null, 1), 'application/json'); });
    $('restaurar').addEventListener('change', function () {
      var f = this.files[0], input = this;
      if (!f) return;
      f.text().then(function (t) {
        var o = null;
        try { o = sanear(JSON.parse(t.replace(/^\uFEFF/, ''))); } catch (e) { /* no es json */ }
        input.value = '';
        if (!o) { avisar('Ese archivo no es un respaldo de esta calculadora. No cambié nada.'); return; }
        if (hayTrabajo() && !confirm('El respaldo reemplaza lo guardado en este navegador. ¿Continuar?')) return;
        E = o; cambioTotal(); avisar('Respaldo cargado: ' + o.apus.length + ' rubros y ' + o.ins.length + ' insumos.');
      });
    });
    var pendiente = null;
    Tabla.entrada($('precios'), {
      etiqueta: 'Pega tu lista con encabezados: Tipo, Descripción, Unidad, Precio', boton: 'Ver cómo se lee', alto: 5,
      ejemplo: 'Tipo\tDescripción\tUnidad\tPrecio\nMaterial\tCemento (saco de 50 kg)\tsaco\t8.60\nMano de obra\tPeón\thora\t3.75',
      alCargar: function (filas) {
        pendiente = prepararPrecios(filas, E);
        $('aplicar').hidden = !!pendiente.error || !pendiente.cambios.length;
        if (pendiente.error) { $('previa').textContent = pendiente.error; return; }
        Tabla.pintar($('previa'), [['Descripción', 'Venía escrito', 'Se lee', 'Precio anterior', 'Qué pasa']].concat(pendiente.cambios.map(function (c) {
          return [c.nom, c.original, cifra(c.precio), c.antes == null ? '—' : cifra(c.antes), c.ids.length ? 'Actualiza' : 'Nuevo'];
        })));
        if (pendiente.fuera) $('previa').insertAdjacentHTML('beforeend', '<p class="pequeno mal">' + pendiente.fuera + ' fila(s) sin nombre o sin precio válido no se aplican.</p>');
      }
    });
    $('aplicar').addEventListener('click', function () {
      if (!pendiente || !pendiente.cambios) return;
      var cat = catalogo(E);
      pendiente.cambios.forEach(function (c) {
        if (c.ids.length) c.ids.forEach(function (id) { cat[id].precio = c.precio; });
        else E.ins.push({ id: uid(), tipo: c.tipo, nom: c.nom, un: c.un || 'u', precio: c.precio });
      });
      avisar('Precios aplicados: ' + pendiente.cambios.length + '. Todos los rubros se recalcularon.');
      this.hidden = true; $('previa').textContent = ''; cambioTotal();
    });
    guardar_ok = true;
    pintarEditor();
    $('guardado').textContent = 'Se guarda solo en este navegador. Descarga un respaldo para no perderlo.';
  }

  window.__autoprueba = function () {
    var fallos = [];
    function cerca(q, a, b) { if (Math.abs(a - b) > 1e-6) fallos.push(q + ': ' + a + ' ≠ ' + b); }
    var est = {
      ind: [{ n: 'Indirectos', p: 15 }, { n: 'Utilidad', p: 10 }],
      ins: [{ id: 'e', tipo: 'E', precio: 20 }, { id: 'o', tipo: 'O', precio: 4 }, { id: 'm', tipo: 'M', precio: 2 }, { id: 't', tipo: 'T', precio: 0.3 }],
      apus: []
    };
    var a = { rend: 4, modo: 'uh', jornada: 8, hm: 5, lineas: [{ ins: 'e', cant: 1 }, { ins: 'o', cant: 2 }, { ins: 'm', cant: 3, desp: 5 }, { ins: 't', cant: 0.5, dist: 10 }] };
    var r = calcular(est, a);
    // A mano: equipo 5 + herramienta 0.10; mano de obra 2; materiales 6.30; transporte 1.50; directo 14.90; total 14.90 × 1.25
    cerca('equipo', r.E, 5.1); cerca('mano de obra', r.O, 2); cerca('materiales', r.M, 6.3); cerca('transporte', r.T, 1.5);
    cerca('directo', r.directo, 14.9); cerca('total', r.total, 18.625);
    cerca('u/día', horas({ rend: 16, modo: 'ud', jornada: 8 }), 0.5);
    cerca('h/u', horas({ rend: 0.25, modo: 'hu' }), 0.25);
    cerca('sin rendimiento', horas({ rend: 0, modo: 'uh' }), 0);
    est.ins[2].precio = 4;
    cerca('precio de la lista', calcular(est, a).total, (14.9 + 6.3) * 1.25);
    cerca('coma decimal', leer('0,125').v, 0.125); cerca('miles y decimal', leer('1.234,50').v, 1234.5);
    if (!leer('1,250').aviso) fallos.push('falta aviso en 1,250');
    var x = hojasExcel({ ind: est.ind, ins: est.ins }, [a]);
    var total = x[0].filas[1][10];
    if (!total || !total.f || Math.abs(total.v - calcular(est, a).total) > 1e-6) fallos.push('resumen de Excel sin fórmula');
    var ej = window.EJEMPLOS, t = calcular(ej, ej.apus[0]).total;
    cerca('ejemplo hormigón (calculado aparte en Python)', Math.round(t * 10000) / 10000, 160.5975);
    return { ok: !fallos.length, detalle: fallos.join(' · ') || '15 casos correctos' };
  };
  window.APU = { calcular: calcular, leer: leer, hojas: hojasExcel, estado: function () { return E; } };
  iniciar();
})();
