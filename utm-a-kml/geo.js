/* Cálculo: lectura de coordenadas, UTM <-> geográficas, datum, áreas, rumbos, KML y GeoJSON. Sin dependencias. */
var Geo = (function () {
  'use strict';
  var RAD = Math.PI / 180, K0 = 0.9996;
  var WGS = { a: 6378137, f: 1 / 298.257223563 }, INTL = { a: 6378388, f: 1 / 297 };
  // t = traslación (m), r = rotación (segundos, convención de marco de coordenadas EPSG 9607), s = escala (ppm)
  var DATUMS = {
    wgs84:  { nombre: 'WGS84 / SIRGAS', el: WGS, t: null },
    psad_ec: { nombre: 'PSAD56 Ecuador (EPSG:3990)', el: INTL, t: [-60.31, 245.935, 31.008], r: [-12.324, -3.755, 7.37], s: 0.447, prec: '5 m' },
    psad_ec3: { nombre: 'PSAD56 Ecuador, 3 parámetros (EPSG:1206)', el: INTL, t: [-278, 171, -367], prec: '7 m' },
    psad_pe: { nombre: 'PSAD56 Perú (EPSG:1208)', el: INTL, t: [-279, 175, -379], prec: '16 m' },
    psad_ve: { nombre: 'PSAD56 Venezuela (EPSG:1209)', el: INTL, t: [-295, 173, -371], prec: '23 m' },
    propio: { nombre: 'Otro datum sobre Internacional 1924, con mis parámetros', el: INTL, t: [0, 0, 0] }
  };

  function serie(el) {
    var n = el.f / (2 - el.f), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
    return {
      e: Math.sqrt(el.f * (2 - el.f)),
      A: el.a / (1 + n) * (1 + n2 / 4 + n4 / 64),
      al: [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280],
      be: [n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360, n2 / 48 + n3 / 15 - 437 * n4 / 1440, 17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280]
    };
  }
  function meridiano(zona) { return zona * 6 - 183; }
  function geoAUtm(lat, lon, zona, sur, el) {
    var s = serie(el), e = s.e, l = (lon - meridiano(zona)) * RAD, t = Math.tan(lat * RAD), q = Math.sqrt(1 + t * t);
    var sig = Math.sinh(e * Math.atanh(e * t / q)), tp = t * Math.sqrt(1 + sig * sig) - sig * q;
    var xi = Math.atan2(tp, Math.cos(l)), eta = Math.asinh(Math.sin(l) / Math.sqrt(tp * tp + Math.cos(l) * Math.cos(l)));
    var x = xi, y = eta, j;
    for (j = 1; j <= 4; j++) {
      x += s.al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      y += s.al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    return { e: 500000 + K0 * s.A * y, n: (sur ? 10000000 : 0) + K0 * s.A * x };
  }
  function utmAGeo(E, N, zona, sur, el) {
    var s = serie(el), e = s.e, xi = (N - (sur ? 10000000 : 0)) / (K0 * s.A), eta = (E - 500000) / (K0 * s.A), x = xi, y = eta, j, i;
    for (j = 1; j <= 4; j++) {
      x -= s.be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      y -= s.be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    var tp = Math.sin(x) / Math.sqrt(Math.sinh(y) * Math.sinh(y) + Math.cos(x) * Math.cos(x)), l = Math.atan2(Math.sinh(y), Math.cos(x)), t = tp;
    for (i = 0; i < 6; i++) {
      var q = Math.sqrt(1 + t * t), sig = Math.sinh(e * Math.atanh(e * t / q)), ti = t * Math.sqrt(1 + sig * sig) - sig * q;
      t += (tp - ti) / Math.sqrt(1 + ti * ti) * (1 + (1 - e * e) * t * t) / ((1 - e * e) * q);
    }
    return { lat: Math.atan(t) / RAD, lon: meridiano(zona) + l / RAD };
  }
  // Lleva geográficas del datum elegido a WGS84 (altura elipsoidal 0).
  function aWGS84(lat, lon, d, propio) {
    if (!d.t) return { lat: lat, lon: lon };
    var t = propio || d.t, a = d.el.a, e2 = d.el.f * (2 - d.el.f), p = lat * RAD, l = lon * RAD;
    var Nn = a / Math.sqrt(1 - e2 * Math.sin(p) * Math.sin(p));
    var X = Nn * Math.cos(p) * Math.cos(l), Y = Nn * Math.cos(p) * Math.sin(l), Z = Nn * (1 - e2) * Math.sin(p);
    var r = d.r || [0, 0, 0], sec = RAD / 3600, rx = r[0] * sec, ry = r[1] * sec, rz = r[2] * sec, m = 1 + (d.s || 0) * 1e-6;
    var x = t[0] + m * (X + rz * Y - ry * Z), y = t[1] + m * (-rz * X + Y + rx * Z), z = t[2] + m * (ry * X - rx * Y + Z);
    var ew = WGS.f * (2 - WGS.f), h = Math.hypot(x, y), f = Math.atan2(z, h * (1 - ew)), i;
    for (i = 0; i < 6; i++) f = Math.atan2(z + ew * WGS.a / Math.sqrt(1 - ew * Math.sin(f) * Math.sin(f)) * Math.sin(f), h);
    return { lat: f / RAD, lon: Math.atan2(y, x) / RAD };
  }
  // Distancia geodésica sobre el elipsoide (Vincenty, inverso).
  function geodesica(p1, p2, el) {
    var a = el.a, f = el.f, b = a * (1 - f), L = (p2.lon - p1.lon) * RAD;
    var U1 = Math.atan((1 - f) * Math.tan(p1.lat * RAD)), U2 = Math.atan((1 - f) * Math.tan(p2.lat * RAD));
    var s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2), l = L, prev, i = 0, ss, cs, sg, sa, c2a, cm, C;
    do {
      ss = Math.hypot(c2 * Math.sin(l), c1 * s2 - s1 * c2 * Math.cos(l));
      if (ss === 0) return 0;
      cs = s1 * s2 + c1 * c2 * Math.cos(l); sg = Math.atan2(ss, cs);
      sa = c1 * c2 * Math.sin(l) / ss; c2a = 1 - sa * sa;
      cm = c2a ? cs - 2 * s1 * s2 / c2a : 0;
      C = f / 16 * c2a * (4 + f * (4 - 3 * c2a));
      prev = l; l = L + (1 - C) * f * sa * (sg + C * ss * (cm + C * cs * (-1 + 2 * cm * cm)));
    } while (Math.abs(l - prev) > 1e-12 && ++i < 100);
    var u2 = c2a * (a * a - b * b) / (b * b);
    var A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    var ds = B * ss * (cm + B / 4 * (cs * (-1 + 2 * cm * cm) - B / 6 * cm * (-3 + 4 * ss * ss) * (-3 + 4 * cm * cm)));
    return b * A * (sg - ds);
  }
  // Área con signo en la cuadrícula (Gauss). Positiva = antihorario.
  function areaPlana(p) {
    var s = 0, i, a, b, x0 = p[0].e, y0 = p[0].n;
    for (i = 0; i < p.length; i++) { a = p[i]; b = p[(i + 1) % p.length]; s += (a.e - x0) * (b.n - y0) - (b.e - x0) * (a.n - y0); }
    return s / 2;
  }
  // Área sobre el elipsoide: proyección cilíndrica equivalente, con cada lado dividido en 40 tramos.
  function areaElipsoidal(p, zona, sur, el) {
    var e = Math.sqrt(el.f * (2 - el.f)), pts = [], i, k, a, b, g0 = utmAGeo(p[0].e, p[0].n, zona, sur, el);
    function q(lat) { var s = Math.sin(lat * RAD); return (1 - e * e) * (s / (1 - e * e * s * s) - Math.log((1 - e * s) / (1 + e * s)) / (2 * e)); }
    var q0 = q(g0.lat);
    for (i = 0; i < p.length; i++) {
      a = p[i]; b = p[(i + 1) % p.length];
      for (k = 0; k < 40; k++) {
        var g = utmAGeo(a.e + (b.e - a.e) * k / 40, a.n + (b.n - a.n) * k / 40, zona, sur, el);
        pts.push({ e: el.a * (g.lon - g0.lon) * RAD, n: el.a * (q(g.lat) - q0) / 2 });
      }
    }
    return Math.abs(areaPlana(pts));
  }

  function azimut(a, b) { var z = Math.atan2(b.e - a.e, b.n - a.n) / RAD; return z < 0 ? z + 360 : z; }
  function dms(grados, dec) {
    var k = Math.pow(10, dec), t = Math.round(grados * 3600 * k), D = Math.floor(t / (3600 * k)), M = Math.floor(t % (3600 * k) / (60 * k)), S = (t % (60 * k)) / k;
    function z(x, n) { var s = String(x); while (s.split('.')[0].length < n) s = '0' + s; return s; }
    return z(D, 2) + '° ' + z(M, 2) + "' " + z(S.toFixed(dec), 2) + '"';
  }
  function rumbo(az) {
    var ang = az <= 90 ? az : az <= 180 ? 180 - az : az < 270 ? az - 180 : 360 - az;
    return (az <= 90 || az >= 270 ? 'N ' : 'S ') + dms(ang, 1) + (az <= 180 ? ' E' : ' W');
  }

  function cruce(a, b, c, d) {
    function o(p, q, r) { var v = (q.e - p.e) * (r.n - p.n) - (q.n - p.n) * (r.e - p.e); return Math.abs(v) < 1e-6 ? 0 : v > 0 ? 1 : -1; }
    function en(p, q, r) { return r.e >= Math.min(p.e, q.e) - 1e-6 && r.e <= Math.max(p.e, q.e) + 1e-6 && r.n >= Math.min(p.n, q.n) - 1e-6 && r.n <= Math.max(p.n, q.n) + 1e-6; }
    var o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
    return (o1 * o2 < 0 && o3 * o4 < 0) || (!o1 && en(a, b, c)) || (!o2 && en(a, b, d)) || (!o3 && en(c, d, a)) || (!o4 && en(c, d, b));
  }
  function cruces(p) {
    var r = [], n = p.length, i, j;
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (cruce(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) r.push([i, j]);
    }
    return r;
  }

  // ---------------------------------------------------------------- lectura del texto pegado
  // Devuelve {v: número, duda: true si se interpretó un separador de miles} o null.
  function num(s, dec, esUtm) {
    s = String(s).trim().replace(/\u2212/g, '-').replace(/\s*m$/i, '').replace(/[\s\u00A0]/g, '');
    if (!/^[-+]?\d[\d.,]*$/.test(s)) return null;
    var duda = false;
    if (dec === 'punto') s = s.replace(/,/g, '');
    else if (dec === 'coma') s = s.replace(/\./g, '').replace(',', '.');
    else {
      var p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
      if (p > -1 && c > -1) s = p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
      else if ((s.match(/[.,]/g) || []).length > 1) s = s.replace(/[.,]/g, '');
      else if (esUtm && /^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) { s = s.replace(/[.,]/, ''); duda = true; }
      else s = s.replace(',', '.');
    }
    var v = Number(s);
    return isFinite(v) ? { v: v, duda: duda } : null;
  }
  function celdas(linea) {
    if (linea.indexOf('\t') > -1) return linea.split('\t').map(function (c) { return c.trim(); });
    if (linea.indexOf(';') > -1) return linea.split(';').map(function (c) { return c.trim(); });
    var esp = linea.trim().split(/\s+/).map(function (c) { return c.replace(/,+$/, ''); }).filter(Boolean);
    if (esp.filter(function (c) { return num(c, 'auto', false); }).length >= 2) return esp;
    return linea.split(',').map(function (c) { return c.trim(); });
  }
  function norm(s) { return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function encabezado(c) {
    var h = {}, i, t;
    for (i = 0; i < c.length; i++) {
      t = norm(c[i]).replace(/\s*\(.*\)$/, '').replace(/_/g, ' ');
      if (h.e == null && /^(este|easting|e|x|coordenada (este|x)|coord\.? (este|x))$/.test(t)) h.e = i;
      else if (h.n == null && /^(norte|northing|n|y|coordenada (norte|y)|coord\.? (norte|y))$/.test(t)) h.n = i;
      else if (h.lat == null && /^lat(itud|itude)?$/.test(t)) h.lat = i;
      else if (h.lon == null && /^(lon|lng|long|longitud|longitude)$/.test(t)) h.lon = i;
      else if (h.id == null && /^(punto|pto\.?|vertice|id|no?\.?|nombre|est\.?|estacion|p)$/.test(t)) h.id = i;
    }
    return (h.e != null && h.n != null) || (h.lat != null && h.lon != null) ? h : null;
  }
  var RE_DMS = /(-?\d+(?:[.,]\d+)?)\s*[°º]\s*(?:(\d+(?:[.,]\d+)?)\s*['’′]\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:"|”|″|''))?\s*([NSEWO](?![a-z]))?/gi;
  function parDms(linea) {
    var m, r = [], ini = -1;
    RE_DMS.lastIndex = 0;
    while ((m = RE_DMS.exec(linea))) {
      if (ini < 0) ini = m.index;
      var g = Number(m[1].replace(',', '.')), mi = Number((m[2] || '0').replace(',', '.')), se = Number((m[3] || '0').replace(',', '.'));
      if (mi >= 60 || se >= 60) return { error: 'minutos o segundos fuera de 0 a 59' };
      var v = Math.abs(g) + mi / 60 + se / 3600, h = (m[4] || '').toUpperCase();
      if (m[1][0] === '-' || h === 'S' || h === 'W' || h === 'O') v = -v;
      r.push({ v: v, h: h });
    }
    if (r.length !== 2) return { error: 'se esperaban dos ángulos (latitud y longitud)' };
    if (/[EWO]/.test(r[0].h) || /[NS]/.test(r[1].h)) r.reverse();
    return { lat: r[0].v, lon: r[1].v, id: linea.slice(0, ini).replace(/[\s,;:]+$/, '').trim() };
  }
  // op: {tipo: 'utm'|'geo', dec: 'auto'|'punto'|'coma', orden: 'auto'|'en'|'ne'}
  function leer(texto, op) {
    var utm = op.tipo !== 'geo', pts = [], errores = [], avisos = [], h = null, primera = true, dudas = [], supuesto = [], invertidas = 0;
    String(texto).split(/\r?\n/).forEach(function (linea, k) {
      var nf = k + 1;
      if (!linea.trim()) return;
      var c = celdas(linea);
      if (primera) { primera = false; h = encabezado(c); if (h) return; if (!/\d/.test(linea)) return; }
      function mal(m) { errores.push({ fila: nf, texto: linea.trim(), motivo: m }); }
      var id = '', a, b;
      if (!utm && /[°º]/.test(linea)) {
        var d = parDms(linea);
        if (d.error) return mal(d.error);
        if (Math.abs(d.lat) > 84 || Math.abs(d.lon) > 180) return mal('latitud o longitud fuera de rango');
        pts.push({ id: d.id, lat: d.lat, lon: d.lon, fila: nf });
        return;
      }
      if (h) {
        var ia = utm ? h.e : h.lat, ib = utm ? h.n : h.lon;
        if (ia == null || ib == null) return mal(utm ? 'el encabezado no tiene columnas Este y Norte' : 'el encabezado no tiene columnas Latitud y Longitud');
        a = num(c[ia] || '', op.dec, utm); b = num(c[ib] || '', op.dec, utm);
        id = h.id != null ? c[h.id] || '' : '';
        if (!a || !b) return mal('coordenada vacía o que no es un número');
      } else {
        var nums = [], ids = [];
        c.forEach(function (x, i) { var v = num(x, op.dec, utm); if (v) nums.push({ i: i, v: v, s: x }); else if (x) ids.push({ i: i, s: x }); });
        if (nums.length >= 3 && nums[0].i === 0 && /^\d{1,5}$/.test(nums[0].s)) id = nums.shift().s;
        if (nums.length < 2) return mal('faltan dos coordenadas numéricas');
        if (!id && ids.length && ids[0].i < nums[0].i) id = ids[0].s;
        a = nums[0].v; b = nums[1].v;
        if (utm) {
          if (op.orden === 'ne') { var t = a; a = b; b = t; }
          else if (op.orden !== 'en') {
            var fuera = function (v) { return v < 100000 || v > 900000; };
            if (fuera(a.v) && !fuera(b.v)) { var u = a; a = b; b = u; invertidas++; }
            else if (!fuera(a.v) && !fuera(b.v)) supuesto.push(nf);
          }
        } else if (Math.abs(a.v) > 90) { var w = a; a = b; b = w; }
      }
      if (a.duda || b.duda) dudas.push(nf);
      if (utm) {
        if (a.v < 100000 || a.v > 900000) return mal('Este fuera del rango UTM (100 000 a 900 000): ' + a.v);
        if (b.v < 0 || b.v > 10000000) return mal('Norte fuera del rango UTM (0 a 10 000 000): ' + b.v);
        pts.push({ id: id, e: a.v, n: b.v, fila: nf });
      } else {
        if (Math.abs(a.v) > 84 || Math.abs(b.v) > 180) return mal('latitud o longitud fuera de rango');
        pts.push({ id: id, lat: a.v, lon: b.v, fila: nf });
      }
    });
    if (dudas.length) avisos.push('Filas ' + dudas.join(', ') + ': un número como 723.456 se leyó como 723456 (separador de miles). Si eran decimales, cambie «Separador decimal».');
    if (invertidas) avisos.push('Se detectó el orden Norte, Este en ' + invertidas + ' fila(s) y se corrigió. Compruébelo en la tabla.');
    if (supuesto.length) avisos.push('No se puede saber cuál es Este y cuál Norte: se supuso Este, Norte. Cambie «Orden de columnas» si no es así.');
    var u = pts[0], z = pts[pts.length - 1];
    if (pts.length > 3 && (utm ? Math.hypot(u.e - z.e, u.n - z.n) < 0.005 : Math.abs(u.lat - z.lat) < 5e-8 && Math.abs(u.lon - z.lon) < 5e-8)) {
      pts.pop(); avisos.push('El último punto repite al primero: se usó una sola vez.');
    }
    pts.forEach(function (p, i) { if (!p.id) p.id = 'P' + (i + 1); });
    return { puntos: pts, errores: errores, avisos: avisos };
  }

  // op: {zona, sur, datum, propio:[dx,dy,dz], altura}
  function calcular(pts, op) {
    var d = DATUMS[op.datum], propio = op.datum === 'propio' ? op.propio : null, n = pts.length, i, avisos = [];
    var p = pts.map(function (q) {
      var r = { id: q.id, fila: q.fila };
      if (q.lat == null) { r.e = q.e; r.n = q.n; var g = utmAGeo(q.e, q.n, op.zona, op.sur, d.el); r.lat = g.lat; r.lon = g.lon; }
      else { r.lat = q.lat; r.lon = q.lon; var u = geoAUtm(q.lat, q.lon, op.zona, op.sur, d.el); r.e = u.e; r.n = u.n; }
      r.w = aWGS84(r.lat, r.lon, d, propio);
      return r;
    });
    var res = { puntos: p, lados: [], avisos: avisos, cruces: [], datum: d, zona: op.zona, sur: op.sur };
    var repetidos = [];
    for (i = 0; i < n; i++) if (n > 1 && Math.hypot(p[(i + 1) % n].e - p[i].e, p[(i + 1) % n].n - p[i].n) < 0.005 && (n > 2 || i === 0)) repetidos.push(p[i].id + ' y ' + p[(i + 1) % n].id);
    if (repetidos.length) avisos.push('Vértices en la misma posición: ' + repetidos.join('; ') + '.');
    var cerrado = n >= 3, firmada = cerrado ? areaPlana(p) : 0;
    var per = 0, perE = 0, lados = cerrado ? n : n - 1;
    for (i = 0; i < lados; i++) {
      var a = p[i], b = p[(i + 1) % n], dist = Math.hypot(b.e - a.e, b.n - a.n), az = azimut(a, b), ang = null;
      if (cerrado) { var atras = (azimut(p[(i + n - 1) % n], a) + 180) % 360; ang = ((firmada > 0 ? az - atras : atras - az) + 360) % 360; }
      per += dist; perE += geodesica(a, b, d.el);
      res.lados.push({ desde: a, hasta: b, dist: dist, az: az, rumbo: rumbo(az), angulo: ang });
    }
    res.perimetro = per; res.perimetroElip = perE;
    res.area = Math.abs(firmada); res.sentido = firmada > 0 ? 'antihorario' : 'horario';
    res.areaElip = cerrado && res.area > 0 ? areaElipsoidal(p, op.zona, op.sur, d.el) : 0;
    res.areaTerreno = op.altura != null ? res.areaElip * Math.pow(1 + op.altura / 6371000, 2) : null;
    if (cerrado) {
      res.cruces = cruces(p);
      if (res.cruces.length) avisos.push('EL POLÍGONO SE CRUZA: lados ' + res.cruces.slice(0, 4).map(function (c) { return p[c[0]].id + '-' + p[(c[0] + 1) % n].id + ' con ' + p[c[1]].id + '-' + p[(c[1] + 1) % n].id; }).join('; ') + '. Revise el orden de los vértices; el área no es válida.');
    }
    if (op.sur && p.some(function (q) { return q.n < 1000000; })) avisos.push('Hay nortes menores de 1 000 000 m en hemisferio sur: revise el hemisferio.');
    if (p.some(function (q) { return Math.abs(q.lon - meridiano(op.zona)) > 3.5; })) avisos.push('Hay puntos a más de 3,5° del meridiano central: revise la zona.');
    return res;
  }

  function xml(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function co(q) { return q.w.lon.toFixed(8) + ',' + q.w.lat.toFixed(8) + ',0'; }
  function kml(r, nombre) {
    var p = r.puntos, desc = 'Datum de origen: ' + r.datum.nombre + '. UTM ' + r.zona + (r.sur ? ' S' : ' N') + '.';
    if (p.length >= 3) desc += ' Área de cuadrícula: ' + r.area.toFixed(2) + ' m². Perímetro: ' + r.perimetro.toFixed(2) + ' m.';
    var geom = p.length >= 3 ? '<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>' + p.concat(p[0]).map(co).join(' ') + '</coordinates></LinearRing></outerBoundaryIs></Polygon>'
      : p.length === 2 ? '<LineString><tessellate>1</tessellate><coordinates>' + p.map(co).join(' ') + '</coordinates></LineString>' : '';
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + xml(nombre) + '</name>\n' +
      '<Style id="pred"><LineStyle><color>ff2a64d9</color><width>3</width></LineStyle><PolyStyle><color>402a64d9</color></PolyStyle></Style>\n' +
      (geom ? '<Placemark><name>' + xml(nombre) + '</name><description>' + xml(desc) + '</description><styleUrl>#pred</styleUrl>' + geom + '</Placemark>\n' : '') +
      p.map(function (q) { return '<Placemark><name>' + xml(q.id) + '</name><description>' + xml('E ' + q.e.toFixed(3) + ' N ' + q.n.toFixed(3)) + '</description><Point><coordinates>' + co(q) + '</coordinates></Point></Placemark>'; }).join('\n') +
      '\n</Document></kml>\n';
  }
  function geojson(r, nombre) {
    var p = r.puntos, f = [], c = function (q) { return [+q.w.lon.toFixed(8), +q.w.lat.toFixed(8)]; };
    if (p.length >= 3) {
      var anillo = (r.sentido === 'horario' ? p.slice().reverse() : p.slice());
      anillo.push(anillo[0]);
      f.push({ type: 'Feature', properties: { nombre: nombre, area_cuadricula_m2: +r.area.toFixed(2), area_elipsoidal_m2: +r.areaElip.toFixed(2), perimetro_m: +r.perimetro.toFixed(2), datum_origen: r.datum.nombre }, geometry: { type: 'Polygon', coordinates: [anillo.map(c)] } });
    }
    p.forEach(function (q) { f.push({ type: 'Feature', properties: { nombre: q.id, este: +q.e.toFixed(3), norte: +q.n.toFixed(3) }, geometry: { type: 'Point', coordinates: c(q) } }); });
    return JSON.stringify({ type: 'FeatureCollection', features: f }, null, 1);
  }
  return { DATUMS: DATUMS, geoAUtm: geoAUtm, utmAGeo: utmAGeo, aWGS84: aWGS84, geodesica: geodesica, areaPlana: areaPlana, areaElipsoidal: areaElipsoidal, rumbo: rumbo, dms: dms, num: num, leer: leer, calcular: calcular, kml: kml, geojson: geojson, meridiano: meridiano };
})();
if (typeof module !== 'undefined') module.exports = Geo;
