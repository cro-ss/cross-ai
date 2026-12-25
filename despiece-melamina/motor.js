/* Motor de despiece: funciones puras, sin DOM. Medidas en milímetros. */
(function () {
  'use strict';
  var BISAGRAS = [[900, 2], [1600, 3], [2000, 4], [1e9, 5]];

  function parametros() {
    return {
      t: 15, tf: 6, fondo: 'sobrepuesto', ranura: 8, retranura: 15,
      puerta: 'superpuesta', gp: 2, hc: 13, margenCorr: 10, descCaja: 40,
      amarre: 100, retRep: 20, holRep: 1,
      descCanto: false, cantoFino: 0.45, cantoGrueso: 1, sobrante: 30,
      veta: false, tabL: 2440, tabA: 2150, desp: 25, cobro: 'entero',
      pTab: 60, pFondo: 22, pFino: 0.6, pGrueso: 1.2, pCorte: 6,
      pBis: 1.2, pCorr: 6, pJal: 1.5, pPata: 0.6, pColg: 3, pSop: 0.1, pIns: 2,
      margen: 35, modoMargen: 'costo', impuesto: 0,
      cantos: {
        lateral: [1, 0, 'fino'], piso: [1, 0, 'fino'], amarre: [1, 0, 'fino'], repisa: [1, 0, 'fino'],
        division: [1, 0, 'fino'], zocalo: [1, 0, 'fino'], puerta: [2, 2, 'grueso'], frente: [2, 2, 'grueso'],
        caja: [1, 0, 'fino']
      }
    };
  }

  var TIPOS = {
    bajo: { nombre: 'Mueble bajo', w: 600, h: 720, d: 560, puertas: 1, cajones: 0, repisas: 1, divisiones: 0, zocalo: 0, frente: 150, conFondo: true, mo: 15 },
    alto: { nombre: 'Mueble alto', w: 800, h: 700, d: 320, puertas: 2, cajones: 0, repisas: 1, divisiones: 0, zocalo: 0, frente: 0, conFondo: true, mo: 12 },
    cajonera: { nombre: 'Cajonera', w: 500, h: 720, d: 560, puertas: 0, cajones: 3, repisas: 0, divisiones: 0, zocalo: 0, frente: 0, conFondo: true, mo: 25 },
    closet: { nombre: 'Clóset', w: 1800, h: 2400, d: 600, puertas: 4, cajones: 0, repisas: 4, divisiones: 1, zocalo: 80, frente: 0, conFondo: true, mo: 60 },
    pieza: { nombre: 'Pieza suelta', largo: 600, ancho: 100, unidades: 1, cl: 1, ca: 0, canto: 'fino', material: 'mel' }
  };

  function nuevo(tipo) {
    var base = TIPOS[tipo], m = { tipo: tipo, cant: 1, extra: 0 };
    Object.keys(base).forEach(function (k) { m[k] = base[k]; });
    return m;
  }

  function abajo(x) { return Math.floor(x + 1e-9); }
  function dec(x) { return Math.round(x * 100) / 100; }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function ent(v) { return Math.max(0, Math.round(num(v))); }

  function cabe(largo, ancho, P, puedeGirar) {
    var L = P.tabL, A = P.tabA;
    return (largo <= L && ancho <= A) || (puedeGirar && largo <= A && ancho <= L);
  }

  function bisagrasPorPuerta(alto) {
    for (var i = 0; i < BISAGRAS.length; i++) if (alto <= BISAGRAS[i][0]) return BISAGRAS[i][1];
    return 5;
  }

  function despiezarModulo(m, P, etiqueta) {
    var piezas = [], avisos = [], errores = [], herr = { bis: 0, corr: 0, jal: 0, pata: 0, colg: 0, sop: 0, ins: 0 };
    var cant = ent(m.cant), t = num(P.t), tf = num(P.tf);
    var nombre = m.nombre || (TIPOS[m.tipo] ? TIPOS[m.tipo].nombre : 'Módulo');
    function err(x) { errores.push(etiqueta + ' ' + nombre + ': ' + x); }
    function avi(x) { avisos.push(etiqueta + ' ' + nombre + ': ' + x); }

    function pieza(rotulo, n, largo, ancho, regla, mat) {
      if (n <= 0 || cant <= 0) return;
      largo = dec(largo); ancho = dec(ancho);
      if (largo <= 0 || ancho <= 0) { err(rotulo + ' queda con medida cero o negativa. Revisa las medidas.'); return; }
      var c = regla ? P.cantos[regla] : [0, 0, 'fino'];
      var esp = c[2] === 'grueso' ? num(P.cantoGrueso) : num(P.cantoFino);
      var lc = P.descCanto ? dec(largo - c[1] * esp) : largo, ac = P.descCanto ? dec(ancho - c[0] * esp) : ancho;
      var material = mat || 'mel';
      if (!cabe(lc, ac, P, !P.veta || material === 'fondo')) err(rotulo + ' de ' + lc + ' × ' + ac + ' mm no cabe en un tablero de ' + P.tabL + ' × ' + P.tabA + ' mm.');
      piezas.push({ mod: etiqueta, modulo: nombre, pieza: rotulo, cant: n * cant, largo: lc, ancho: ac, largoFin: largo, anchoFin: ancho, mat: material, cl: c[0], ca: c[1], ct: c[2] });
    }

    if (m.tipo === 'pieza') {
      var reglaPieza = [ent(m.cl), ent(m.ca), m.canto === 'grueso' ? 'grueso' : 'fino'];
      P = Object.assign({}, P, { cantos: Object.assign({}, P.cantos, { suelta: reglaPieza }) });
      pieza(nombre, ent(m.unidades), num(m.largo), num(m.ancho), 'suelta', m.material === 'fondo' ? 'fondo' : 'mel');
      return { piezas: piezas, avisos: avisos, errores: errores, herr: herr, mo: 0, extra: num(m.extra) * cant };
    }

    var W = num(m.w), H = num(m.h), D = num(m.d), zh = num(m.zocalo);
    var np = ent(m.puertas), nc = (m.tipo === 'cajonera' || m.tipo === 'bajo') ? ent(m.cajones) : 0;
    var nr = ent(m.repisas), nd = m.tipo === 'closet' ? ent(m.divisiones) : 0;
    var gp = num(P.gp), emb = P.puerta === 'embutida';
    var fondo = m.conFondo === false ? 'sin' : P.fondo;
    var Wi = W - 2 * t, Hi = H - zh - 2 * t;
    var Dc = fondo === 'sobrepuesto' ? D - tf : D;                       // profundidad de laterales, piso y tapa
    var Di = fondo === 'ranurado' ? D - num(P.retranura) - tf : fondo === 'interior' ? D - t : Dc; // fondo útil interior
    var Du = emb && (np > 0 || nc > 0) ? Di - t : Di;                    // útil delante, si el frente va embutido
    if (Wi < 100 || Hi < 100 || Du - num(P.retRep) < 50) {
      err('las medidas son demasiado pequeñas para el espesor elegido (escríbelas en milímetros).');
      return { piezas: [], avisos: avisos, errores: errores, herr: herr, mo: 0, extra: 0 };
    }

    pieza('Lateral', 2, H, Dc, 'lateral');
    pieza('Piso', 1, Wi, Dc, 'piso');
    if (m.tipo === 'bajo' || m.tipo === 'cajonera') pieza('Amarre superior', 2, Wi, num(P.amarre), 'amarre');
    else pieza('Tapa', 1, Wi, Dc, 'piso');
    if (zh > 0) pieza('Zócalo', 1, Wi, zh, 'zocalo');
    pieza('División vertical', nd, Hi, Du, 'division');
    var anchoRep = abajo((Wi - nd * t) / (nd + 1)) - num(P.holRep);
    pieza('Repisa', nr, anchoRep, Du - num(P.retRep), 'repisa');
    if (nr > 0 && anchoRep > 900) avi('repisa de ' + anchoRep + ' mm sin apoyo al centro: puede pandearse.');

    var fh = 0;
    if (nc > 0) {
      var altoFrentes = emb ? Hi : H - zh;
      fh = np > 0 ? num(m.frente) : abajo((altoFrentes - gp * (nc + 1)) / nc);
      var fw = emb ? Wi - 2 * gp : W - 2 * gp;
      pieza('Frente de cajón', nc, fw, fh, 'frente');
      if (np > 0) pieza('Travesaño bajo cajón', 1, Wi, num(P.amarre), 'amarre');
      var bw = Wi - 2 * num(P.hc), bh = abajo(fh - num(P.descCaja));
      var Lc = Math.min(600, Math.floor((Du - num(P.margenCorr)) / 50) * 50);
      if (Lc < 250) err('no hay fondo suficiente para una corredera de 250 mm.');
      else if (bh < 50 || bw - 2 * t < 50) err('el cajón queda demasiado bajo o angosto (' + (bw - 2 * t) + ' × ' + bh + ' mm).');
      else {
        pieza('Lateral de cajón', 2 * nc, Lc, bh, 'caja');
        pieza('Frente y trasera interior de cajón', 2 * nc, bw - 2 * t, bh, 'caja');
        pieza('Base de cajón', nc, bw, Lc, null, 'fondo');
        herr.corr = nc;
        if (np === 0 && bh < 80) avi('caja de cajón de solo ' + bh + ' mm de alto.');
      }
      herr.jal += nc;
    }

    if (np > 0) {
      var libre = emb ? Hi : H - zh;
      var dh = nc > 0 ? libre - nc * (fh + gp) - 2 * gp : libre - 2 * gp;
      var dw = abajo(((emb ? Wi : W) - gp * (np + 1)) / np);
      pieza('Puerta', np, dh, dw, 'puerta');
      if (dw > 600) avi('puerta de ' + dw + ' mm de ancho: considera una puerta más.');
      herr.bis = np * bisagrasPorPuerta(dh);
      herr.jal += np;
    }

    if (fondo !== 'sin') {
      var fAlto, fAncho, matF = 'fondo';
      if (fondo === 'sobrepuesto') { fAlto = H - zh; fAncho = W; }
      else if (fondo === 'ranurado') { fAlto = Hi + 2 * num(P.ranura) - 1; fAncho = Wi + 2 * num(P.ranura) - 1; }
      else { fAlto = Hi; fAncho = Wi; matF = 'mel'; }
      var partes = cabe(fAlto, fAncho, P, matF === 'fondo' || !P.veta) ? 1 : Math.ceil(fAncho / P.tabA);
      pieza('Fondo' + (partes > 1 ? ' (en ' + partes + ' paños)' : ''), partes, fAlto, dec(fAncho / partes), null, matF);
    }

    if ((m.tipo === 'bajo' || m.tipo === 'cajonera') && zh === 0) herr.pata = 4;
    if (m.tipo === 'alto') herr.colg = 1;
    herr.sop = 4 * nr;
    herr.ins = 1;
    Object.keys(herr).forEach(function (k) { herr[k] *= cant; });
    return { piezas: piezas, avisos: avisos, errores: errores, herr: herr, mo: num(m.mo) * cant, extra: num(m.extra) * cant };
  }

  function precioDeVenta(costo, margen, modo) {
    var m = num(margen) / 100;
    if (modo === 'venta') return m < 1 ? costo / (1 - m) : NaN;
    return costo * (1 + m);
  }

  function calcular(modulos, P) {
    var piezas = [], avisos = [], errores = [], herr = { bis: 0, corr: 0, jal: 0, pata: 0, colg: 0, sop: 0, ins: 0 }, mo = 0, extra = 0;
    modulos.forEach(function (m, i) {
      var r = despiezarModulo(m, P, 'M' + (i + 1));
      piezas = piezas.concat(r.piezas); avisos = avisos.concat(r.avisos); errores = errores.concat(r.errores);
      Object.keys(herr).forEach(function (k) { herr[k] += r.herr[k]; });
      mo += r.mo; extra += r.extra;
    });
    var area = { mel: 0, fondo: 0 }, canto = { fino: 0, grueso: 0 };
    piezas.forEach(function (p) {
      area[p.mat] += p.cant * p.largo * p.ancho / 1e6;
      var mm = p.cl * p.largoFin + p.ca * p.anchoFin + (p.cl + p.ca) * num(P.sobrante);
      canto[p.ct] += p.cant * mm / 1000;
    });
    var areaTab = num(P.tabL) * num(P.tabA) / 1e6, tab = {}, fr = {};
    ['mel', 'fondo'].forEach(function (k) {
      fr[k] = areaTab > 0 ? area[k] * (1 + num(P.desp) / 100) / areaTab : 0;
      tab[k] = Math.ceil(fr[k] - 1e-9);
    });
    var cob = P.cobro === 'entero' ? tab : fr;
    var lineas = [];
    function linea(concepto, cantidad, unidad, precio) { if (cantidad > 0) lineas.push({ concepto: concepto, cantidad: cantidad, unidad: unidad, precio: num(precio), total: cantidad * num(precio) }); }
    linea('Tablero melamina ' + P.t + ' mm', cob.mel, 'tablero', P.pTab);
    linea('Tablero de fondo ' + P.tf + ' mm', cob.fondo, 'tablero', P.pFondo);
    linea('Tapacanto ' + P.cantoFino + ' mm (con pegado)', canto.fino, 'm', P.pFino);
    linea('Tapacanto ' + P.cantoGrueso + ' mm (con pegado)', canto.grueso, 'm', P.pGrueso);
    linea('Servicio de corte', cob.mel + cob.fondo, 'tablero', P.pCorte);
    linea('Bisagras', herr.bis, 'u', P.pBis);
    linea('Correderas', herr.corr, 'par', P.pCorr);
    linea('Jaladeras', herr.jal, 'u', P.pJal);
    linea('Patas regulables', herr.pata, 'u', P.pPata);
    linea('Colgadores (juego)', herr.colg, 'juego', P.pColg);
    linea('Soportes de repisa', herr.sop, 'u', P.pSop);
    linea('Tornillos, tarugos y pega', herr.ins, 'módulo', P.pIns);
    linea('Otros herrajes', extra > 0 ? 1 : 0, 'global', extra);
    linea('Mano de obra', mo > 0 ? 1 : 0, 'global', mo);
    var costo = lineas.reduce(function (s, l) { return s + l.total; }, 0);
    var precio = precioDeVenta(costo, P.margen, P.modoMargen);
    var conImp = precio * (1 + num(P.impuesto) / 100);
    if (isNaN(precio)) errores.push('El margen sobre la venta debe ser menor que 100 %.');
    return { piezas: piezas, avisos: avisos, errores: errores, herr: herr, area: area, canto: canto, tableros: tab, fraccion: fr, lineas: lineas, costo: costo, precio: precio, precioFinal: conImp };
  }

  function textoCantos(p) {
    var s = [];
    if (p.cl) s.push(p.cl + 'L');
    if (p.ca) s.push(p.ca + 'A');
    return s.length ? s.join('+') + (p.ct === 'grueso' ? ' grueso' : '') : '-';
  }

  function agrupar(piezas) {
    var mapa = {}, lista = [];
    piezas.forEach(function (p) {
      var k = [p.mat, p.largo, p.ancho, textoCantos(p)].join('|');
      if (!mapa[k]) { mapa[k] = Object.assign({}, p, { cant: 0, nombres: [], mods: [] }); lista.push(mapa[k]); }
      var g = mapa[k];
      g.cant += p.cant;
      if (g.nombres.indexOf(p.pieza) < 0) g.nombres.push(p.pieza);
      if (g.mods.indexOf(p.mod) < 0) g.mods.push(p.mod);
    });
    lista.forEach(function (g) { g.pieza = g.nombres.join(', '); g.modulo = g.mods.join(', '); g.mod = ''; });
    return lista.sort(function (a, b) { return (a.mat === b.mat ? 0 : a.mat === 'mel' ? -1 : 1) || b.largo - a.largo || b.ancho - a.ancho; });
  }

  window.Motor = { parametros: parametros, TIPOS: TIPOS, nuevo: nuevo, calcular: calcular, agrupar: agrupar, textoCantos: textoCantos, precioDeVenta: precioDeVenta, bisagrasPorPuerta: bisagrasPorPuerta };
})();
