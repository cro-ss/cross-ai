/* Motor de cálculo: sin dependencias. Todas las cantidades salen con la fórmula que las produjo. */
(function (w) {
  'use strict';
  var BASE = {
    bloqueL: 40, bloqueH: 20, bloqueE: 10, junta: 1.5, pegaArena: 5, fvMortero: 1.3, densCemento: 1440,
    enlEsp: 1.5, enlArena: 4, contraArena: 2, contraRipio: 4, losaArena: 2, losaRipio: 3, fvHormigon: 1.52,
    alivH: 20, alivHBloque: 15, alivCaseton: 40, alivNervio: 10, alivPorCaseton: 2,
    adhesivoM2: 5, porcelanaM2: 0.4, rendPintura: 35, manos: 2,
    despBloque: 5, despPega: 20, despEnlucido: 10, despHormigon: 5, despCeramica: 10, despPintura: 5,
    sacoCemento: 50, pasoArena: 0.5, pasoRipio: 0.5, cajaPiso: 1.44, cajaPared: 1.44, sacoAdhesivo: 25, fundaPorcelana: 2, envasePintura: 1
  };
  var MATERIALES = [
    { id: 'cemento', nombre: 'Cemento', base: 'kg', pres: 'sacoCemento', unidad: function (p) { return 'saco de ' + f(p.sacoCemento) + ' kg'; } },
    { id: 'arena', nombre: 'Arena', base: 'm³', pres: 'pasoArena', unidad: function () { return 'm³'; }, continuo: true },
    { id: 'ripio', nombre: 'Ripio (grava)', base: 'm³', pres: 'pasoRipio', unidad: function () { return 'm³'; }, continuo: true },
    { id: 'bloque', nombre: 'Bloque o ladrillo de pared', base: 'u', pres: null, unidad: function (p) { return 'unidad de ' + f(p.bloqueL) + '×' + f(p.bloqueH) + '×' + f(p.bloqueE) + ' cm'; } },
    { id: 'bloqueLosa', nombre: 'Bloque de alivianamiento (losa)', base: 'u', pres: null, unidad: function (p) { return 'unidad de ' + f(p.alivHBloque) + ' cm de alto'; } },
    { id: 'cerPiso', nombre: 'Cerámica de piso', base: 'm²', pres: 'cajaPiso', unidad: function (p) { return 'caja de ' + f(p.cajaPiso) + ' m²'; } },
    { id: 'cerPared', nombre: 'Cerámica de pared', base: 'm²', pres: 'cajaPared', unidad: function (p) { return 'caja de ' + f(p.cajaPared) + ' m²'; } },
    { id: 'adhesivo', nombre: 'Mortero adhesivo para cerámica', base: 'kg', pres: 'sacoAdhesivo', unidad: function (p) { return 'saco de ' + f(p.sacoAdhesivo) + ' kg'; } },
    { id: 'porcelana', nombre: 'Porcelana para juntas', base: 'kg', pres: 'fundaPorcelana', unidad: function (p) { return 'funda de ' + f(p.fundaPorcelana) + ' kg'; } },
    { id: 'pintura', nombre: 'Pintura', base: 'gal', pres: 'envasePintura', unidad: function (p) { return p.envasePintura === 1 ? 'galón' : 'envase de ' + f(p.envasePintura) + ' gal'; } }
  ];

  // Número para mostrar: coma decimal, sin separador de miles (así no hay dudas al leerlo).
  function f(n, d) {
    var k = Math.pow(10, d == null ? 2 : d);
    return String(Math.round((n + 1e-9) * k) / k).replace('.', ',');
  }
  // Lee lo que escribe el usuario en una casilla: coma o punto son SIEMPRE decimales. Vacío = 0. Inválido = NaN.
  function leer(v) {
    var s = String(v == null ? '' : v).trim().replace(/\s/g, '');
    if (s === '') return 0;
    if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return NaN;
    return Number(s.replace(',', '.'));
  }

  function calcularAmbiente(a, p) {
    var lineas = [], avisos = [], tot = {};
    var veces = leer(a.veces === '' || a.veces == null ? 1 : a.veces);
    var L = leer(a.largo), A = leer(a.ancho), H = leer(a.alto), comp = leer(a.compartido), espContra = leer(a.espContra === undefined ? 6 : a.espContra),
      espLosa = leer(a.espLosa === undefined ? 12 : a.espLosa), hCer = leer(a.altoCer === undefined ? 1.8 : a.altoCer);
    var hace = a.hace || {}, tipo = a.tipo;
    var malos = [veces, L, A, H, comp, espContra, espLosa, hCer].some(isNaN);
    if (malos) return { lineas: [], tot: {}, avisos: ['Hay una casilla con un valor que no es un número. Usa solo cifras y una coma o punto decimal.'] };
    var e = p.bloqueE / 100;
    function suma(id, q) { tot[id] = (tot[id] || 0) + q * veces; }
    function linea(titulo, formula) { lineas.push({ titulo: titulo, formula: formula }); }

    // Vanos (puertas y ventanas)
    var areaVanos = 0, anchoVanos = 0, areaVanosCer = 0, detalleVanos = [];
    if (tipo !== 'superficie') (a.vanos || []).forEach(function (v) {
      var n = leer(v.n), an = leer(v.ancho), al = leer(v.alto), ant = leer(v.antepecho);
      if ([n, an, al, ant].some(isNaN)) { avisos.push('Revisa las puertas y ventanas: hay un valor que no es un número.'); return; }
      if (!(n * an * al)) return;
      if (ant + al > H + 1e-9) avisos.push('Una puerta o ventana (antepecho + alto = ' + f(ant + al) + ' m) es más alta que la pared (' + f(H) + ' m).');
      areaVanos += n * an * al; anchoVanos += n * an;
      areaVanosCer += n * an * Math.max(0, Math.min(hCer, ant + al) - ant);
      detalleVanos.push(f(n) + ' × ' + f(an) + ' × ' + f(al));
    });
    if (detalleVanos.length) linea('Vanos a descontar', detalleVanos.join(' + ') + ' = ' + f(areaVanos) + ' m²');

    var largoEje = 0, largoInt = 0, largoExt = 0;
    if (tipo === 'cuarto') {
      if (!(L > 0 && A > 0 && H > 0)) return { lineas: [], tot: {}, avisos: ['Completa largo, ancho y alto de este cuarto.'] };
      largoInt = 2 * (L + A);
      largoEje = Math.max(0, 2 * (L + A) + 4 * e - comp);
      largoExt = Math.max(0, 2 * (L + A) + 8 * e - comp);
    } else if (tipo === 'muro') {
      if (!(L > 0 && H > 0)) return { lineas: [], tot: {}, avisos: ['Completa largo y alto de este muro.'] };
      largoInt = largoEje = largoExt = L;
    } else if (!(L > 0 && A > 0)) return { lineas: [], tot: {}, avisos: ['Completa largo y ancho de esta superficie.'] };

    function mortero(titulo, volumen, arena) {
      var seco = volumen * p.fvMortero, cem = seco / (1 + arena) * p.densCemento, are = seco * arena / (1 + arena);
      suma('cemento', cem); suma('arena', are);
      linea(titulo + ': cemento (mezcla 1:' + f(arena) + ')', f(volumen, 4) + ' m³ × ' + f(p.fvMortero) + ' ÷ ' + f(1 + arena) + ' × ' + f(p.densCemento) + ' kg/m³ = ' + f(cem) + ' kg');
      linea(titulo + ': arena', f(volumen, 4) + ' m³ × ' + f(p.fvMortero) + ' × ' + f(arena) + ' ÷ ' + f(1 + arena) + ' = ' + f(are, 3) + ' m³');
    }
    function hormigon(titulo, volumen, arena, ripio) {
      var seco = volumen * p.fvHormigon, t = 1 + arena + ripio, cem = seco / t * p.densCemento, are = seco * arena / t, rip = seco * ripio / t;
      var mez = ' (mezcla 1:' + f(arena) + ':' + f(ripio) + ')';
      suma('cemento', cem); suma('arena', are); suma('ripio', rip);
      linea(titulo + ': cemento' + mez, f(volumen, 3) + ' m³ × ' + f(p.fvHormigon) + ' ÷ ' + f(t) + ' × ' + f(p.densCemento) + ' = ' + f(cem) + ' kg');
      linea(titulo + ': arena y ripio', f(volumen, 3) + ' × ' + f(p.fvHormigon) + ' × ' + f(arena) + ' ÷ ' + f(t) + ' = ' + f(are, 3) + ' m³ de arena; × ' + f(ripio) + ' ÷ ' + f(t) + ' = ' + f(rip, 3) + ' m³ de ripio');
    }

    // Paredes
    if (tipo !== 'superficie') {
      if (hace.paredes) {
        var bruto = largoEje * H, neto = Math.max(0, bruto - areaVanos);
        var L1 = p.bloqueL / 100, H1 = p.bloqueH / 100, j = p.junta / 100, porM2 = 1 / ((L1 + j) * (H1 + j));
        var u = neto * porM2 * (1 + p.despBloque / 100);
        var volPega = neto * e * Math.max(0, 1 - porM2 * L1 * H1) * (1 + p.despPega / 100);
        linea('Área de pared a levantar', (tipo === 'cuarto' ? 'eje 2×(' + f(L) + '+' + f(A) + ') + 4×' + f(e) + (comp ? ' − ' + f(comp) + ' compartidos' : '') + ' = ' + f(largoEje) + ' m; ' : '') + f(largoEje) + ' × ' + f(H) + ' − ' + f(areaVanos) + ' = ' + f(neto) + ' m²');
        linea('Bloques o ladrillos', f(neto) + ' m² × 1 ÷ ((' + f(L1) + '+' + f(j, 3) + ') × (' + f(H1) + '+' + f(j, 3) + ')) = ' + f(porM2) + ' u/m²; con ' + f(p.despBloque) + ' % de desperdicio = ' + f(u, 1) + ' u');
        linea('Mortero de pega', f(neto) + ' m² × ' + f(e) + ' m × (1 − ' + f(porM2) + ' × ' + f(L1) + ' × ' + f(H1) + ') + ' + f(p.despPega) + ' % = ' + f(volPega, 4) + ' m³');
        suma('bloque', u); mortero('Pega', volPega, p.pegaArena);
      }
      var caras = tipo === 'cuarto' ? { enlInt: hace.enlInt ? 1 : 0, enlExt: hace.enlExt ? 1 : 0, pinInt: hace.pinInt ? 1 : 0, pinExt: hace.pinExt ? 1 : 0 }
        : { enlInt: leer(a.carasEnl), enlExt: 0, pinInt: leer(a.carasPin), pinExt: 0 };
      var netoInt = Math.max(0, largoInt * H - areaVanos), netoExt = Math.max(0, largoExt * H - areaVanos);
      var areaEnl = netoInt * caras.enlInt + netoExt * caras.enlExt;
      if (areaEnl > 0) {
        var volEnl = areaEnl * p.enlEsp / 100 * (1 + p.despEnlucido / 100);
        linea('Área de enlucido', (caras.enlInt ? f(netoInt) + (tipo === 'muro' ? ' m² × ' + f(caras.enlInt) + ' cara(s)' : ' m² interior') : '') + (caras.enlExt ? (caras.enlInt ? ' + ' : '') + f(netoExt) + ' m² exterior' : '') + ' = ' + f(areaEnl) + ' m²');
        linea('Mortero de enlucido', f(areaEnl) + ' × ' + f(p.enlEsp / 100, 3) + ' m + ' + f(p.despEnlucido) + ' % = ' + f(volEnl, 4) + ' m³');
        mortero('Enlucido', volEnl, p.enlArena);
      }
      var areaCer = 0;
      if (hace.cerPared && hCer > 0) {
        var h = Math.min(hCer, H);
        areaCer = Math.max(0, largoInt * h - areaVanosCer);
        linea('Cerámica de pared, área', f(largoInt) + ' m × ' + f(h) + ' m − ' + f(areaVanosCer) + ' m² de vanos en esa altura = ' + f(areaCer) + ' m²');
        ceramica('cerPared', 'Cerámica de pared', areaCer);
      }
      var areaPin = Math.max(0, netoInt * caras.pinInt - areaCer) + netoExt * caras.pinExt;
      if (areaPin > 0) pintura('Pintura de paredes', areaPin);
    }

    function ceramica(id, titulo, area) {
      var conDesp = area * (1 + p.despCeramica / 100);
      suma(id, conDesp); suma('adhesivo', area * p.adhesivoM2); suma('porcelana', area * p.porcelanaM2);
      linea(titulo, f(area) + ' m² + ' + f(p.despCeramica) + ' % = ' + f(conDesp) + ' m²');
      linea(titulo + ': adhesivo y porcelana', f(area) + ' × ' + f(p.adhesivoM2) + ' = ' + f(area * p.adhesivoM2) + ' kg; ' + f(area) + ' × ' + f(p.porcelanaM2) + ' = ' + f(area * p.porcelanaM2) + ' kg');
    }
    function pintura(titulo, area) {
      var gal = area * p.manos / p.rendPintura * (1 + p.despPintura / 100);
      suma('pintura', gal);
      linea(titulo, f(area) + ' m² × ' + f(p.manos) + ' manos ÷ ' + f(p.rendPintura) + ' m²/gal + ' + f(p.despPintura) + ' % = ' + f(gal) + ' gal');
    }

    // Piso, losa y cielo raso
    if (tipo !== 'muro') {
      var piso = L * A, Lo = tipo === 'cuarto' ? L + 2 * e : L, Ao = tipo === 'cuarto' ? A + 2 * e : A, losaA = Lo * Ao;
      if (hace.contrapiso) {
        var vc = piso * espContra / 100 * (1 + p.despHormigon / 100);
        linea('Contrapiso, volumen', f(L) + ' × ' + f(A) + ' × ' + f(espContra / 100, 3) + ' + ' + f(p.despHormigon) + ' % = ' + f(vc, 3) + ' m³');
        hormigon('Contrapiso', vc, p.contraArena, p.contraRipio);
      }
      if (hace.cerPiso) ceramica('cerPiso', 'Cerámica de piso', piso);
      if (a.losa === 'maciza') {
        var vm = losaA * espLosa / 100 * (1 + p.despHormigon / 100);
        linea('Losa maciza, volumen', f(Lo) + ' × ' + f(Ao) + ' × ' + f(espLosa / 100, 3) + ' + ' + f(p.despHormigon) + ' % = ' + f(vm, 3) + ' m³');
        hormigon('Losa', vm, p.losaArena, p.losaRipio);
      } else if (a.losa === 'alivianada') {
        var c = p.alivCaseton / 100, n = p.alivNervio / 100, cas = 1 / ((c + n) * (c + n));
        var m3m2 = p.alivH / 100 - cas * c * c * p.alivHBloque / 100;
        if (m3m2 <= 0) avisos.push('Revisa la losa alivianada: el bloque ocupa más que la losa.');
        var va = losaA * Math.max(0, m3m2) * (1 + p.despHormigon / 100), ub = losaA * cas * p.alivPorCaseton * (1 + p.despBloque / 100);
        suma('bloqueLosa', ub);
        linea('Losa alivianada, hormigón por m²', f(p.alivH / 100) + ' − ' + f(cas) + ' casetones × ' + f(c) + '² × ' + f(p.alivHBloque / 100) + ' = ' + f(m3m2, 4) + ' m³/m²');
        linea('Losa alivianada, volumen', f(Lo) + ' × ' + f(Ao) + ' × ' + f(m3m2, 4) + ' + ' + f(p.despHormigon) + ' % = ' + f(va, 3) + ' m³');
        linea('Bloques de alivianamiento', f(losaA) + ' m² × ' + f(cas) + ' × ' + f(p.alivPorCaseton) + ' + ' + f(p.despBloque) + ' % = ' + f(ub, 1) + ' u');
        hormigon('Losa', va, p.losaArena, p.losaRipio);
      }
      if (hace.cieloEnl) {
        var vcl = piso * p.enlEsp / 100 * (1 + p.despEnlucido / 100);
        linea('Cielo raso, mortero', f(piso) + ' m² × ' + f(p.enlEsp / 100, 3) + ' + ' + f(p.despEnlucido) + ' % = ' + f(vcl, 4) + ' m³');
        mortero('Cielo raso', vcl, p.enlArena);
      }
      if (hace.cieloPin) pintura('Pintura de cielo raso', piso);
    }
    if (!lineas.length) avisos.push('No hay trabajos marcados en este ambiente.');
    if (veces !== 1) linea('Repeticiones', 'todo lo anterior × ' + f(veces));
    return { lineas: lineas, tot: tot, avisos: avisos };
  }

  // Suma todos los ambientes y redondea UNA sola vez, al final, a unidades de compra.
  function calcular(proy) {
    var p = {}, avisos = [], k;
    for (k in BASE) {
      var v = proy.params && proy.params[k] !== undefined && proy.params[k] !== '' ? leer(proy.params[k]) : BASE[k];
      var puedeCero = /^desp|^junta$/.test(k);
      if (isNaN(v) || (!puedeCero && !(v > 0))) { avisos.push('Ajuste no válido: se usa el valor inicial en «' + k + '».'); v = BASE[k]; }
      p[k] = v;
    }
    var tot = {}, ambientes = (proy.ambientes || []).map(function (a) {
      var r = calcularAmbiente(a, p);
      Object.keys(r.tot).forEach(function (id) { tot[id] = (tot[id] || 0) + r.tot[id]; });
      return r;
    });
    var lista = MATERIALES.filter(function (m) { return tot[m.id] > 1e-9; }).map(function (m) {
      var q = tot[m.id], tam = m.pres ? p[m.pres] : 1, pasos = Math.ceil(q / tam - 1e-7);
      var comprar = m.continuo ? pasos * tam : pasos;
      return { id: m.id, nombre: m.nombre, base: m.base, exacto: q, comprar: Math.round(comprar * 1000) / 1000, unidad: m.unidad(p) };
    });
    return { params: p, ambientes: ambientes, tot: tot, lista: lista, avisos: avisos };
  }
  w.Motor = { BASE: BASE, calcular: calcular, leer: leer, f: f };
})(window);
