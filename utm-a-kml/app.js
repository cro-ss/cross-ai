(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var CLAVE = 'utmkml-v1', res = null;
  var CAMPOS = ['nombre', 'tipo', 'zona', 'hemi', 'datum', 'dec', 'orden', 'altura', 'dx', 'dy', 'dz', 'texto'];
  var EJEMPLO = 'Punto\tEste\tNorte\nP1\t721000.00\t9680000.00\nP2\t721062.40\t9680011.20\nP3\t721071.80\t9679958.60\nP4\t721038.50\t9679931.10\nP5\t720995.30\t9679949.70';

  Object.keys(Geo.DATUMS).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = Geo.DATUMS[k].nombre; $('datum').appendChild(o); });
  for (var z = 1; z <= 60; z++) { var o = document.createElement('option'); o.value = z; o.textContent = z + ' (meridiano ' + Math.abs(Geo.meridiano(z)) + (Geo.meridiano(z) < 0 ? '° O)' : '° E)'); $('zona').appendChild(o); }
  $('zona').value = 17;

  function estado() { var s = {}; CAMPOS.forEach(function (c) { s[c] = $(c).value; }); return s; }
  function poner(s) { CAMPOS.forEach(function (c) { if (typeof s[c] === 'string') $(c).value = s[c]; }); }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(estado())); } catch (e) { /* sin almacenamiento */ } }
  function f(n, d) { return n.toLocaleString('es-EC', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true }); }
  function el(tag, txt, cl) { var e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cl) e.className = cl; return e; }

  function calcular() {
    var utm = $('tipo').value === 'utm';
    $('propio').hidden = $('datum').value !== 'propio';
    var l = Geo.leer($('texto').value, { tipo: $('tipo').value, dec: $('dec').value, orden: $('orden').value });
    var zona = +$('zona').value, sur = $('hemi').value === 'S', extra = [];
    if (!utm && l.puntos.length) {
      zona = Math.min(60, Math.floor((l.puntos[0].lon + 180) / 6) + 1); sur = l.puntos[0].lat < 0;
      $('zona').value = zona; $('hemi').value = sur ? 'S' : 'N';
      extra.push('Entrada geográfica: se calculó la zona ' + zona + (sur ? ' S' : ' N') + ' a partir del primer punto.');
    }
    guardar();
    var errores = $('errores'); errores.textContent = '';
    if (l.errores.length) {
      var caja = el('div', null, 'nota alerta');
      caja.appendChild(el('strong', l.errores.length + ' fila(s) con error. No se usaron: el resultado está incompleto hasta corregirlas.'));
      var ul = el('ul'); l.errores.slice(0, 10).forEach(function (e) { ul.appendChild(el('li', 'Fila ' + e.fila + ' («' + e.texto.slice(0, 60) + '»): ' + e.motivo)); });
      caja.appendChild(ul); errores.appendChild(caja);
    }
    $('salida').hidden = !l.puntos.length;
    if (!l.puntos.length) { res = null; return; }
    var alt = $('altura').value.trim() === '' ? null : Geo.num($('altura').value, 'auto', false);
    var n3 = function (id) { var v = Geo.num($(id).value || '0', 'auto', false); return v ? v.v : 0; };
    res = Geo.calcular(l.puntos, { zona: zona, sur: sur, datum: $('datum').value, propio: [n3('dx'), n3('dy'), n3('dz')], altura: alt ? alt.v : null });
    res.errores = l.errores;
    var av = $('avisos'); av.textContent = '';
    l.avisos.concat(extra, res.avisos).forEach(function (a) { av.appendChild(el('p', a, 'nota' + (/CRUZA/.test(a) ? ' alerta' : ''))); });
    var cerrado = res.puntos.length >= 3, valido = cerrado && !res.cruces.length;
    var r = $('resumen'); r.textContent = '';
    function dato(t, v, sub) { var d = el('div', null, 'tarjeta'); d.appendChild(el('div', t, 'pequeno tenue')); d.appendChild(el('div', v, 'resultado')); if (sub) d.appendChild(el('div', sub, 'pequeno tenue')); r.appendChild(d); }
    dato('Área de cuadrícula (UTM)', valido ? f(res.area, 2) + ' m²' : '—', valido ? f(res.area / 10000, 4) + ' ha' : cerrado ? 'El polígono se cruza' : 'Hacen falta 3 vértices');
    dato('Área elipsoidal', valido ? f(res.areaElip, 2) + ' m²' : '—', valido ? f(res.areaElip / 10000, 4) + ' ha · diferencia ' + f(res.area - res.areaElip, 2) + ' m²' : '');
    if (valido && res.areaTerreno != null) dato('Área a la altura indicada', f(res.areaTerreno, 2) + ' m²', 'Aproximación por altura media');
    dato('Perímetro (cuadrícula)', f(res.perimetro, 2) + ' m', 'Geodésico: ' + f(res.perimetroElip, 2) + ' m');
    var tb = $('cuadro'); tb.textContent = '';
    res.puntos.forEach(function (p, i) {
      var tr = el('tr'), s = res.lados[i];
      [p.id, s ? s.desde.id + ' - ' + s.hasta.id : '', s ? s.rumbo : '', s ? f(s.dist, 2) : '', s && s.angulo != null ? Geo.dms(s.angulo, 0) : '', f(p.e, 3), f(p.n, 3)].forEach(function (v, k) { tr.appendChild(el('td', v, k === 3 || k >= 5 ? 'num' : '')); });
      tb.appendChild(tr);
    });
    $('cab').textContent = $('nombre').value + ' · UTM zona ' + res.zona + (res.sur ? ' Sur' : ' Norte') + ' · ' + res.datum.nombre + (res.puntos.length >= 3 ? ' · sentido ' + res.sentido : '');
    $('nota-datum').textContent = res.datum.t
      ? 'KML y GeoJSON salen en WGS84. La conversión desde este datum tiene una precisión aproximada de ' + (res.datum.prec || 'la de sus parámetros') + ': sirve para ubicar el predio, no para replantear.'
      : 'KML y GeoJSON salen en WGS84. Confirme que sus coordenadas no están en PSAD56: el error sería de cientos de metros.';
    $('geo').textContent = 'Primer vértice en WGS84: ' + res.puntos[0].w.lat.toFixed(7) + ', ' + res.puntos[0].w.lon.toFixed(7);
    dibujar(res);
  }

  function dibujar(r) {
    var p = r.puntos, W = 640, H = 440, M = 56, es = p.map(function (q) { return q.e; }), ns = p.map(function (q) { return q.n; });
    var e0 = Math.min.apply(null, es), e1 = Math.max.apply(null, es), n0 = Math.min.apply(null, ns), n1 = Math.max.apply(null, ns);
    var k = Math.min((W - 2 * M) / Math.max(e1 - e0, 0.01), (H - 2 * M) / Math.max(n1 - n0, 0.01));
    var X = function (e) { return (W / 2 + (e - (e0 + e1) / 2) * k).toFixed(1); }, Y = function (n) { return (H / 2 - (n - (n0 + n1) / 2) * k).toFixed(1); };
    var ns_ = 'http://www.w3.org/2000/svg', svg = $('dibujo'); svg.textContent = '';
    function s(tag, a, t) { var e = document.createElementNS(ns_, tag); Object.keys(a).forEach(function (x) { e.setAttribute(x, a[x]); }); if (t != null) e.textContent = t; svg.appendChild(e); }
    s(p.length >= 3 ? 'polygon' : 'polyline', { points: p.map(function (q) { return X(q.e) + ',' + Y(q.n); }).join(' '), fill: p.length >= 3 ? (r.cruces.length ? '#f6d5d3' : '#fbe9dc') : 'none', stroke: r.cruces.length ? '#b3261e' : '#d9642a', 'stroke-width': 2 });
    p.forEach(function (q) {
      s('circle', { cx: X(q.e), cy: Y(q.n), r: 4, fill: '#2b2a27' });
      if (p.length <= 40) s('text', { x: +X(q.e) + (q.e >= (e0 + e1) / 2 ? 8 : -8), y: +Y(q.n) + (q.n >= (n0 + n1) / 2 ? -8 : 16), 'font-size': 14, 'text-anchor': q.e >= (e0 + e1) / 2 ? 'start' : 'end', fill: '#2b2a27' }, q.id);
    });
    s('path', { d: 'M24 56 L24 20 M18 30 L24 18 L30 30', stroke: '#2b2a27', 'stroke-width': 2, fill: 'none' });
    s('text', { x: 24, y: 72, 'font-size': 13, 'text-anchor': 'middle' }, 'N');
    var base = Math.pow(10, Math.floor(Math.log(150 / k) / Math.LN10)), larg = [5, 2, 1].map(function (m) { return m * base; }).filter(function (v) { return v * k <= 150; })[0] || base;
    s('path', { d: 'M20 ' + (H - 16) + ' h' + (larg * k).toFixed(1), stroke: '#2b2a27', 'stroke-width': 3 });
    s('text', { x: 20, y: H - 24, 'font-size': 13 }, (larg >= 1 ? larg : larg.toFixed(2)) + ' m');
  }

  function nombreArchivo(ext) { return (Tabla.norm($('nombre').value).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'predio') + '.' + ext; }
  function puedeBajar() {
    if (!res) return false;
    var p = [];
    if (res.errores.length) p.push('hay ' + res.errores.length + ' fila(s) con error que no se incluirán');
    if (res.cruces.length) p.push('el polígono se cruza');
    return !p.length || window.confirm('Atención: ' + p.join(' y ') + '. ¿Descargar de todos modos?');
  }
  function hojas() {
    var p = res.puntos, n = p.length, filas = [['Punto', 'Lado', 'Rumbo', 'Distancia (m)', 'Ángulo interior', 'Este (m)', 'Norte (m)', 'Latitud WGS84', 'Longitud WGS84']];
    p.forEach(function (q, i) {
      var s = res.lados[i], sig = (i + 1) % n + 2, dist = '';
      if (s) dist = { f: 'SQRT((F' + sig + '-F' + (i + 2) + ')^2+(G' + sig + '-G' + (i + 2) + ')^2)', v: s.dist, fmt: 'num2' };
      filas.push([q.id, s ? s.desde.id + ' - ' + s.hasta.id : '', s ? s.rumbo : '', dist, s && s.angulo != null ? Geo.dms(s.angulo, 0) : '', q.e, q.n, +q.w.lat.toFixed(8), +q.w.lon.toFixed(8)]);
    });
    var r = [['Concepto', 'Valor'], ['Proyecto', $('nombre').value], ['Sistema', 'UTM zona ' + res.zona + (res.sur ? ' Sur' : ' Norte')], ['Datum', res.datum.nombre],
      ['Perímetro de cuadrícula (m)', { f: 'SUM(Cuadro!D2:D' + (n + 1) + ')', v: res.perimetro, fmt: 'num2' }]];
    if (n >= 3 && !res.cruces.length) {
      // Gauss con coordenadas relativas al primer vértice, para no perder decimales.
      var formula = 'ABS(SUMPRODUCT(Cuadro!F2:F' + n + '-Cuadro!F2,Cuadro!G3:G' + (n + 1) + '-Cuadro!G2)-SUMPRODUCT(Cuadro!F3:F' + (n + 1) + '-Cuadro!F2,Cuadro!G2:G' + n + '-Cuadro!G2))/2';
      r.push(['Área de cuadrícula (m²)', { f: formula, v: res.area, fmt: 'num2' }], ['Área elipsoidal (m²)', Math.round(res.areaElip * 100) / 100]);
    }
    return [{ nombre: 'Cuadro', filas: filas, anchos: [10, 16, 22, 14, 16, 14, 14, 16, 16] }, { nombre: 'Resumen', filas: r, anchos: [30, 34] }];
  }

  $('b-kml').onclick = function () { if (puedeBajar()) Tabla.descargar(nombreArchivo('kml'), Geo.kml(res, $('nombre').value || 'Predio'), 'application/vnd.google-earth.kml+xml'); };
  $('b-geojson').onclick = function () { if (puedeBajar()) Tabla.descargar(nombreArchivo('geojson'), Geo.geojson(res, $('nombre').value || 'Predio'), 'application/geo+json'); };
  $('b-xlsx').onclick = function () { if (puedeBajar()) Tabla.descargarXLSX(nombreArchivo('xlsx'), hojas()); };
  $('b-print').onclick = function () { window.print(); };
  $('b-invertir').onclick = function () {
    var l = $('texto').value.split(/\r?\n/).filter(function (x) { return x.trim(); });
    var cab = l.length && !/\d{4}|[°º]/.test(l[0]) ? [l.shift()] : [];
    $('texto').value = cab.concat(l.reverse()).join('\n'); calcular();
  };
  $('b-ejemplo').onclick = function () { poner({ nombre: 'Predio de ejemplo', tipo: 'utm', zona: '17', hemi: 'S', datum: 'wgs84', dec: 'auto', orden: 'auto', altura: '', texto: EJEMPLO }); calcular(); $('salida').scrollIntoView({ behavior: 'smooth' }); };
  $('b-calcular').onclick = function () { calcular(); if (res) $('salida').scrollIntoView({ behavior: 'smooth' }); else $('texto').focus(); };
  $('b-limpiar').onclick = function () { $('texto').value = ''; calcular(); };
  $('archivo').onchange = function () {
    var a = this.files[0]; this.value = '';
    if (!a) return;
    Tabla.leerArchivo(a).then(function (h) {
      var hoja = h.filter(function (x) { return x.filas.length; })[0];
      if (!hoja) throw new Error('vacío');
      $('texto').value = hoja.filas.map(function (fila) { return fila.join('\t'); }).join('\n');
      $('dec').value = 'auto'; calcular();
    }).catch(function () { $('errores').textContent = 'No pude leer ese archivo. Use .xlsx, .csv o .txt.'; });
  };
  $('b-respaldo').onclick = function () { Tabla.descargar('respaldo-' + nombreArchivo('json'), JSON.stringify(estado()), 'application/json'); };
  $('restaurar').onchange = function () {
    var a = this.files[0]; this.value = '';
    if (a) a.text().then(function (t) { poner(JSON.parse(t)); calcular(); }).catch(function () { $('errores').textContent = 'Ese archivo no es un respaldo de esta herramienta.'; });
  };
  var reloj;
  CAMPOS.forEach(function (c) { $(c).addEventListener('input', function () { clearTimeout(reloj); reloj = setTimeout(calcular, 300); }); });

  try { var g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); if (g) poner(g); } catch (e) { /* sin datos guardados */ }
  calcular();

  window.__autoprueba = function () {
    var fallos = [], cerca = function (n, a, b, tol) { if (!(Math.abs(a - b) <= tol)) fallos.push(n + ': ' + a + ' != ' + b); };
    var w = { a: 6378137, f: 1 / 298.257223563 }, grs = { a: 6378137, f: 1 / 298.257222101 };
    // Meridiano central, latitud 45: N = 0,9996 x arco de meridiano (4 984 944,378 m)
    var u = Geo.geoAUtm(45, -81, 17, false, w); cerca('E45', u.e, 500000, 0.001); cerca('N45', u.n, 4982950.400, 0.005);
    // Ejemplo publicado Flinders Peak - Buninyong (GRS80, zona 55 Sur)
    var F = { lat: -(37 + 57 / 60 + 3.7203 / 3600), lon: 144 + 25 / 60 + 29.5244 / 3600 }, B = { lat: -(37 + 39 / 60 + 10.1561 / 3600), lon: 143 + 55 / 60 + 35.3839 / 3600 };
    var uf = Geo.geoAUtm(F.lat, F.lon, 55, true, grs); cerca('FE', uf.e, 273741.297, 0.005); cerca('FN', uf.n, 5796489.777, 0.005);
    cerca('geodesica', Geo.geodesica(F, B, grs), 54972.271, 0.005);
    var v = Geo.utmAGeo(uf.e, uf.n, 55, true, grs); cerca('inversa lat', v.lat, F.lat, 1e-9); cerca('inversa lon', v.lon, F.lon, 1e-9);
    // Cuadrado de 100 m
    var l = Geo.leer('P1;500000;9000000\nP2;500100;9000000\nP3;500100;9000100\nP4;500000;9000100', { tipo: 'utm', dec: 'auto', orden: 'auto' });
    var c = Geo.calcular(l.puntos, { zona: 17, sur: true, datum: 'wgs84', altura: null });
    cerca('area', c.area, 10000, 1e-6); cerca('perimetro', c.perimetro, 400, 1e-6); cerca('angulo', c.lados[0].angulo, 90, 1e-9);
    // En el meridiano central el factor de escala es 0,9996
    cerca('elipsoidal', c.areaElip, 10000 / (0.9996 * 0.9996), 0.05);
    if (c.lados[2].rumbo !== 'N 90° 00\' 00.0" W') fallos.push('rumbo ' + c.lados[2].rumbo);
    // PSAD56 Ecuador: los dos juegos de parámetros EPSG deben coincidir a pocos metros
    var a1 = Geo.aWGS84(-2.9, -79, Geo.DATUMS.psad_ec), a2 = Geo.aWGS84(-2.9, -79, Geo.DATUMS.psad_ec3);
    cerca('datum lat', a1.lat, a2.lat, 0.00006); cerca('datum lon', a1.lon, a2.lon, 0.00006);
    // Lectura con coma decimal, orden N,E y polígono cruzado
    var m = Geo.leer('1\t9.679.123,45\t723.456,78\nxx\n2\t9679100\t723400', { tipo: 'utm', dec: 'auto', orden: 'auto' });
    cerca('coma E', m.puntos[0].e, 723456.78, 1e-6); cerca('coma N', m.puntos[0].n, 9679123.45, 1e-6); cerca('errores', m.errores.length, 1, 0);
    var x = Geo.calcular(Geo.leer('500000 9000000\n500100 9000100\n500100 9000000\n500000 9000100', { tipo: 'utm', dec: 'auto', orden: 'auto' }).puntos, { zona: 17, sur: true, datum: 'wgs84', altura: null });
    cerca('cruce', x.cruces.length, 1, 0);
    return { ok: !fallos.length, detalle: fallos.length ? fallos.join(' | ') : 'UTM, geodésica, área, rumbos, datum y lectura correctos' };
  };
})();
