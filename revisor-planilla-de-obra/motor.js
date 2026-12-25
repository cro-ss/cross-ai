/* Motor del revisor de planillas. No toca la pantalla: recibe tablas y devuelve observaciones. */
(function () {
  'use strict';
  var CAMPOS = [
    ['codigo', 'Código o ítem'], ['desc', 'Descripción del rubro'], ['unidad', 'Unidad'],
    ['contratado', 'Cantidad contratada'], ['precio', 'Precio unitario'],
    ['anterior', 'Cantidad anterior'], ['actual', 'Cantidad actual (este periodo)'], ['acumulado', 'Cantidad acumulada'],
    ['importe', 'Importe de este periodo'], ['importeAcum', 'Importe acumulado']
  ];
  var NUMERICOS = ['contratado', 'precio', 'anterior', 'actual', 'acumulado', 'importe', 'importeAcum'];

  function norm(s) { return Tabla.norm(s).replace(/[._:]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  // Reconoce el significado de un encabezado. Devuelve el nombre del campo o ''.
  function clasificar(h) {
    var s = norm(h);
    if (!s) return '';
    var dinero = /(importe|valor|monto|costo|inversi[oó]n|\$|usd|subtotal|parcial)/.test(s);
    if (/(precio|p unit|^p ?u( |$)|unitario)/.test(s)) return /(total|importe|monto)/.test(s) ? '' : 'precio';
    if (/(saldo|por ejecutar|%|porcentaje|diferencia)/.test(s)) return '';
    if (/(anterior|previo|previa)/.test(s)) return dinero ? '' : 'anterior';
    if (/acumulad|acum\b/.test(s)) return dinero ? 'importeAcum' : 'acumulado';
    if (/(contrat|contractual|presupuestad|cant(idad)? (de )?presupuesto)/.test(s)) return dinero ? '' : 'contratado';
    if (/(actual|presente|periodo|esta planilla|este mes|del mes|ejecutad)/.test(s)) return dinero ? 'importe' : 'actual';
    if (/^(unidad|und|unid|un|u)$/.test(s)) return 'unidad';
    if (/(descripcion|concepto|detalle|actividad|partida)/.test(s)) return 'desc';
    if (/(codigo|^cod$|item|^no$|^n[°º]$|^#$|numero)/.test(s)) return 'codigo';
    if (/^rubros?( |$)/.test(s)) return 'rubro';
    if (/^(importe|valor|monto|total|parcial|subtotal)( total| parcial)?$/.test(s)) return 'importe';
    if (/^(cantidad|cant)$/.test(s)) return 'cantidad';
    return '';
  }

  function mapear(cab) {
    var m = {}, rubro = -1, cant = -1;
    cab.forEach(function (h, i) {
      var c = clasificar(h);
      if (c === 'rubro') { if (rubro < 0) rubro = i; }
      else if (c === 'cantidad') { if (cant < 0) cant = i; }
      else if (c && m[c] === undefined) m[c] = i;
    });
    if (rubro > -1) { if (m.desc === undefined) m.desc = rubro; else if (m.codigo === undefined) m.codigo = rubro; }
    if (cant > -1 && m.contratado === undefined) m.contratado = cant;
    return m;
  }

  // Busca la fila de encabezados (también si son dos filas: «Cantidades» arriba y «Anterior, Actual» debajo).
  function encabezado(filas) {
    var mejor = { n: -1, fila: 0, cab: filas[0] || [] }, r, i;
    for (r = 0; r < Math.min(filas.length, 20); r++) {
      var opciones = [filas[r].slice()];
      if (r > 0) {
        var grupo = '';
        opciones.push(filas[r].map(function (h, k) {
          var g = String(filas[r - 1][k] || '').trim();
          if (g) grupo = g;
          var hijo = String(h || '').trim();
          if (!hijo) return String(filas[r - 1][k] || '');
          if (['anterior', 'actual', 'acumulado', 'contratado'].indexOf(clasificar(hijo)) > -1 && /(valor|importe|monto|inversi)/i.test(grupo)) return 'importe ' + hijo;
          return clasificar(hijo) ? hijo : (grupo + ' ' + hijo).trim();
        }));
      }
      for (i = 0; i < opciones.length; i++) {
        var m = mapear(opciones[i]), n = Object.keys(m).length;
        var numericas = filas[r].filter(function (c) { return String(c).trim() !== '' && !isNaN(Tabla.numero(c)); }).length;
        if (numericas <= 1 && n > mejor.n) mejor = { n: n, fila: r, cab: opciones[i] };
      }
    }
    return { fila: mejor.fila, cab: mejor.cab, mapa: mapear(mejor.cab) };
  }

  // ¿La coma o el punto es el separador decimal? Mira solo las columnas numéricas.
  function detectarDecimal(filas, columnas) {
    var coma = 0, punto = 0, dudas = [];
    filas.forEach(function (f) {
      columnas.forEach(function (k) {
        var v = f[k];
        if (typeof v !== 'string') return;
        var s = v.replace(/US\$|USD|[$€%\s\u00A0()+-]/g, '');
        if (!/^[\d.,]+$/.test(s)) return;
        var p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
        if (p > -1 && c > -1) { if (c > p) coma++; else punto++; return; }
        if (c > -1) { if (s.split(',').length > 2) punto++; else if (s.length - c - 1 !== 3 || /^0?,/.test(s)) coma++; else dudas.push(v); }
        if (p > -1) { if (s.split('.').length > 2) coma++; else if (s.length - p - 1 !== 3 || /^0?\./.test(s)) punto++; else dudas.push(v); }
      });
    });
    var modo = coma > punto ? 'coma' : punto > coma ? 'punto' : 'auto';
    return { modo: modo, mezcla: coma > 0 && punto > 0, dudas: modo === 'auto' ? dudas : [] };
  }

  function numero(v, modo) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).trim();
    if (s === '' || /^[$\s]*[-–—]+$/.test(s)) return 0;
    if (modo === 'coma') s = s.replace(/\./g, '').replace(/,/g, '.');
    else if (modo === 'punto') s = s.replace(/,/g, '');
    if (modo !== 'auto') {
      var limpio = s.replace(/US\$|USD|[$€%\s\u00A0']/gi, '');
      if (/^\(?-?\d+(\.\d+)?\)?-?$/.test(limpio)) { var n = Number(limpio.replace(/[()-]/g, '')); return /^[(-]|-$/.test(limpio) ? -n : n; }
    }
    return Tabla.numero(s);
  }

  function red(n, d) { return Tabla.redondear(n, d); }
  function trunc(n, d) { var k = Math.pow(10, d); return (n < 0 ? -1 : 1) * Math.floor(Math.abs(n) * k + 1e-7) / k; }

  function clave(o) {
    var c = norm(o.codigo).replace(/\s/g, '');
    return c ? c : norm(o.desc);
  }

  // Convierte una tabla en filas con nombres de campo.
  function leer(filas, mapa, filaCab, modo) {
    var rubros = [], totales = [], ignoradas = 0, ilegibles = [], conAjuste = false, totalesAjustados = 0;
    filas.slice(filaCab + 1).forEach(function (f, i) {
      var o = { fila: filaCab + i + 2 }, hay = false, texto = f.map(String).join(' ');
      ['codigo', 'desc', 'unidad'].forEach(function (c) { o[c] = mapa[c] === undefined ? '' : String(f[mapa[c]]).trim(); });
      var malas = [];
      NUMERICOS.forEach(function (c) {
        var crudo = mapa[c] === undefined ? '' : f[mapa[c]];
        if (String(crudo).trim() === '') { o[c] = null; return; }
        var n = numero(crudo, modo);
        if (isNaN(n)) { o[c] = null; malas.push({ campo: c, crudo: String(crudo) }); } else o[c] = n;
        if (c !== 'importe' && c !== 'importeAcum') hay = true;
      });
      var primero = norm(o.desc || o.codigo || f.filter(function (x) { return String(x).trim(); })[0] || '');
      var esTotal = /^(sub ?total|total|suma)\b/.test(norm(o.desc)) || /^(sub ?total|total|suma)\b/.test(norm(o.codigo)) || /^(sub ?total|total|suma)\b/.test(primero) ||
        (!o.desc && !o.codigo && f.some(function (x) { return /^(sub ?total|total|suma)\b/.test(norm(x)); }));
      var sinCantidades = !o.precio && o.anterior === null && o.actual === null && o.contratado === null;
      // Una fila de IVA, anticipo, retención, etc.: los totales que siguen ya no son la suma de los rubros.
      if (sinCantidades && /(^|[\s(\-])(i ?v ?a|igv|itbis|impuestos?|anticipo|amortizaci[oó]n|retenci[oó]n(es)?|multas?|descuentos?|reajustes?|fondo de garant[ií]a)(?![a-z])/.test(norm(texto))) { conAjuste = true; ignoradas++; return; }
      if (esTotal && sinCantidades) {
        if (conAjuste) { totalesAjustados++; ignoradas++; return; }
        if (o.importe !== null && !/(iva|impuesto|a pagar|liquido|general con|acumulad|contrat|presupuest)/.test(norm(texto))) totales.push({ despues: rubros.length, valor: o.importe, nombre: o.desc || o.codigo || 'Total' });
        else ignoradas++;
        return;
      }
      if (!hay) { ignoradas++; return; }
      malas.forEach(function (x) { ilegibles.push({ o: o, campo: x.campo, crudo: x.crudo }); });
      o.clave = clave(o);
      rubros.push(o);
      conAjuste = false;
    });
    return { rubros: rubros, totales: totales, ignoradas: ignoradas, ilegibles: ilegibles, totalesAjustados: totalesAjustados };
  }

  function porClave(lista) {
    var m = new Map();
    lista.forEach(function (o) {
      if (!o.clave) return;
      var a = m.get(o.clave);
      if (!a) m.set(o.clave, Object.assign({}, o));
      else ['anterior', 'actual', 'acumulado', 'contratado'].forEach(function (c) { if (o[c] !== null) a[c] = (a[c] || 0) + o[c]; });
    });
    return m;
  }

  /* entrada: {filas, mapa, filaCab, anterior: filas|null, contrato: filas|null}
     aj: {decimal:'auto|coma|punto', decDinero, decCant, redondeo:'redondear|truncar|ambos', tolDinero, tolCant, holgura, totalDeclarado} */
  function analizar(ent, aj) {
    var avisos = [], obs = [], lineas = [];
    var cab = ent.mapa ? { mapa: ent.mapa, fila: ent.filaCab } : encabezado(ent.filas);
    var mapa = cab.mapa;
    var cols = NUMERICOS.filter(function (c) { return mapa[c] !== undefined; }).map(function (c) { return mapa[c]; });
    var det = detectarDecimal(ent.filas.slice(cab.fila + 1), cols);
    var modo = aj.decimal === 'auto' ? det.modo : aj.decimal;
    if (aj.decimal === 'auto' && det.mezcla) avisos.push('En la tabla hay números con coma decimal y con punto decimal. Revisa «Así se leyó» y fija el separador en Ajustes.');
    if (aj.decimal === 'auto' && det.dudas.length) avisos.push('Número ambiguo: «' + det.dudas[0] + '» se leyó como ' + numero(det.dudas[0], 'auto') + '. Si es un millar o un decimal distinto, elige el separador en Ajustes.');
    if (mapa.actual === undefined) return { error: 'Falta la columna «Cantidad actual (este periodo)». Elígela en «Columnas reconocidas».', mapa: mapa };
    if (mapa.precio === undefined && mapa.importe === undefined) return { error: 'Falta el precio unitario o el importe. Elígelo en «Columnas reconocidas».', mapa: mapa };
    if (mapa.codigo === undefined && mapa.desc === undefined) return { error: 'Falta el código o la descripción del rubro. Elígelo en «Columnas reconocidas».', mapa: mapa };

    var dd = aj.decDinero, dc = aj.decCant, tolD = aj.tolDinero + 1e-9, tolC = aj.tolCant + 1e-9;
    var P = leer(ent.filas, mapa, cab.fila, modo);
    if (P.totalesAjustados) avisos.push('Los totales que vienen después de IVA, anticipo, retenciones u otros ajustes no se compararon: esta revisión es sin impuestos ni descuentos.');
    function otra(filas, nombre) {
      if (!filas || filas.length < 2) return null;
      var h = encabezado(filas), m = h.mapa;
      var cs = NUMERICOS.filter(function (c) { return m[c] !== undefined; }).map(function (c) { return m[c]; });
      var d = detectarDecimal(filas.slice(h.fila + 1), cs);
      var lec = leer(filas, m, h.fila, aj.decimal === 'auto' ? (d.modo === 'auto' ? modo : d.modo) : aj.decimal);
      if (m.codigo === undefined && m.desc === undefined) { avisos.push('En ' + nombre + ' no encontré el código ni la descripción: no se usó.'); return null; }
      return { mapa: m, lista: lec.rubros };
    }
    var ant = otra(ent.anterior, 'la planilla anterior'), con = otra(ent.contrato, 'el contrato');
    if (ant && ant.mapa.acumulado === undefined && !(ant.mapa.anterior !== undefined && ant.mapa.actual !== undefined)) {
      avisos.push('En la planilla anterior no encontré la columna de acumulado: no se comparó.'); ant = null;
    }
    if (con && con.mapa.contratado === undefined && con.mapa.precio === undefined) { avisos.push('En el contrato no encontré cantidad ni precio: no se usó.'); con = null; }
    var mAnt = ant ? porClave(ant.lista) : null, mCon = con ? porClave(con.lista) : null;
    var usaCodigo = mapa.codigo !== undefined;
    [[ant, 'la planilla anterior'], [con, 'el contrato']].forEach(function (x) {
      if (x[0] && usaCodigo !== (x[0].mapa.codigo !== undefined)) avisos.push('La planilla y ' + x[1] + ' no usan la misma clave (una tiene código y la otra no). El cruce puede fallar.');
    });
    if (mapa.contratado === undefined && !(con && con.mapa.contratado !== undefined)) avisos.push('No hay cantidad contratada: no se revisaron excedidos ni rubros sin contrato.');
    if (mapa.acumulado === undefined) avisos.push('No hay columna de acumulado: no se revisó la suma del acumulado.');
    if (mapa.importe === undefined) avisos.push('No hay columna de importe de este periodo: no se revisaron multiplicaciones; lo cobrado se calculó como cantidad × precio.');
    if (mapa.anterior === undefined && !mAnt) avisos.push('No hay cantidad anterior: los excedidos se calculan sobre acumulado menos actual, o solo sobre lo actual.');

    var vistos = new Map();
    // Números dentro de los textos, con el mismo separador decimal de la planilla.
    function n(x) { return x.toLocaleString(modo === 'coma' ? 'de-DE' : 'en-US', { maximumFractionDigits: 4 }); }
    function anotar(o, tipo, unidad, recibido, recalc, difDinero, nota) {
      obs.push({ codigo: o.codigo, desc: o.desc, tipo: tipo, unidad: unidad, recibido: recibido, recalculado: recalc,
        dif: recibido === null || recalc === null ? null : red(recibido - recalc, unidad === 'dinero' ? dd : dc), dinero: difDinero === null ? null : red(difDinero, dd), nota: nota });
    }
    P.ilegibles.forEach(function (x) { anotar(x.o, 'Celda ilegible', 'texto', null, null, null, 'Fila ' + x.o.fila + ': «' + x.crudo + '» no es un número (' + x.campo + '). Se trató como vacío.'); });

    var suma = 0, sumaAdm = 0;
    P.rubros.forEach(function (o) {
      var actual = red(o.actual || 0, dc);
      var c = mCon ? mCon.get(o.clave) : null, p = mAnt ? mAnt.get(o.clave) : null;
      var acAnt = null;
      if (p) acAnt = p.acumulado !== null ? p.acumulado : (p.anterior || 0) + (p.actual || 0);
      var declAnt = o.anterior !== null ? o.anterior : (o.acumulado !== null ? o.acumulado - actual : (mapa.anterior !== undefined ? 0 : null));
      var anterior = red(acAnt !== null ? acAnt : (declAnt || 0), dc);
      var precioP = o.precio, precio = c && c.precio !== null ? c.precio : precioP;
      var contratado = c && c.contratado !== null ? c.contratado : o.contratado;
      var hayContratado = mapa.contratado !== undefined || (con && con.mapa.contratado !== undefined);
      var sinContrato = mCon ? !c : (hayContratado && !contratado);
      var previas = vistos.get(o.clave) || 0, repetido = vistos.has(o.clave);
      vistos.set(o.clave, previas + actual);
      var calcImp = precioP === null ? null : red(actual * precioP, dd), trImp = precioP === null ? null : trunc(actual * precioP, dd);
      var esperado = aj.redondeo === 'truncar' ? trImp : calcImp;
      var cobrado = o.importe !== null ? o.importe : (esperado || 0);
      var multOk = true;

      if (repetido) anotar(o, 'Rubro repetido', 'texto', null, null, null, 'El mismo rubro aparece más de una vez. Confirma que no se cobre dos veces.');
      if (precioP === null && mapa.precio !== undefined && actual) anotar(o, 'Sin precio unitario', 'texto', null, null, null, 'Hay cantidad este periodo pero no hay precio.');
      if (o.importe !== null && esperado !== null) {
        multOk = Math.abs(o.importe - esperado) <= tolD || (aj.redondeo === 'ambos' && Math.abs(o.importe - trImp) <= tolD);
        if (!multOk) anotar(o, 'Multiplicación no cuadra', 'dinero', o.importe, esperado, o.importe - esperado, n(actual) + ' × ' + n(precioP) + ' = ' + n(esperado));
      }
      if (o.importeAcum !== null && o.acumulado !== null && precioP !== null) {
        var ea = aj.redondeo === 'truncar' ? trunc(o.acumulado * precioP, dd) : red(o.acumulado * precioP, dd);
        // El importe acumulado suele sumar periodos ya redondeados: se admite un margen de 12 periodos.
        var margen = Math.max(aj.tolDinero, 12 * Math.pow(10, -dd)) + 1e-9;
        if (Math.abs(o.importeAcum - ea) > margen) anotar(o, 'Importe acumulado no cuadra', 'dinero', o.importeAcum, ea, o.importeAcum - ea, 'Acumulado × precio. No se suma al total observado.');
      }
      if (o.acumulado !== null && declAnt !== null) {
        var ac = red(declAnt + actual, dc);
        if (Math.abs(o.acumulado - ac) > tolC) anotar(o, 'Acumulado mal sumado', 'cantidad', o.acumulado, ac, precio === null ? null : (o.acumulado - ac) * precio, 'Anterior ' + n(declAnt) + ' + actual ' + n(actual) + ' = ' + n(ac) + '. Por aclarar: este importe no se suma al total.');
      }
      if (acAnt !== null && declAnt !== null && !repetido && Math.abs(declAnt - acAnt) > tolC)
        anotar(o, '«Anterior» distinto del acumulado aprobado', 'cantidad', declAnt, red(acAnt, dc), precio === null ? null : (declAnt - acAnt) * precio, 'La planilla anterior terminó en ' + n(red(acAnt, dc)) + '. Por aclarar antes de aprobar: este importe no se suma al total.');
      if (mAnt && !p && declAnt) anotar(o, 'Trae «anterior» y no está en la planilla anterior', 'cantidad', declAnt, 0, precio === null ? null : declAnt * precio, 'No hay respaldo de esa cantidad anterior. Por aclarar: no se suma al total.');
      if (c && c.precio !== null && precioP !== null && Math.abs(precioP - c.precio) > 1e-6)
        anotar(o, 'Precio distinto del contrato', 'precio', precioP, c.precio, (precioP - c.precio) * actual, 'Se usa el precio del contrato para lo admisible.');
      if (c && c.contratado !== null && o.contratado !== null && Math.abs(o.contratado - c.contratado) > tolC)
        anotar(o, 'Cantidad contratada cambiada', 'cantidad', o.contratado, c.contratado, null, 'La planilla muestra una cantidad contratada distinta a la del contrato.');
      if (actual < -tolC) anotar(o, 'Cantidad negativa', 'cantidad', actual, null, null, 'Confirma que sea un descuento acordado.');

      var qadm = actual;
      if (sinContrato) {
        qadm = actual < 0 ? actual : 0;
        if (actual || anterior) anotar(o, 'Rubro sin contrato', 'cantidad', actual, 0, cobrado, mCon ? 'No está en el contrato que pegaste. Requiere autorización escrita.' : 'No tiene cantidad contratada. Requiere autorización escrita.');
      } else if (hayContratado && contratado !== null && contratado !== undefined) {
        var limite = contratado * (1 + aj.holgura / 100);
        var total = red(anterior + previas + actual, dc), exceso = red(total - limite, dc);
        if (exceso > tolC) {
          qadm = actual < 0 ? actual : Math.max(0, Math.min(actual, red(limite - anterior - previas, dc)));
          var enPeriodo = red(actual - qadm, dc);
          anotar(o, 'Excede lo contratado', 'cantidad', total, red(limite, dc), precio === null ? null : enPeriodo * precio,
            'Acumulado real ' + n(total) + ' frente a ' + n(red(limite, dc)) + ' permitido. Excede ' + n(exceso) + '; de este periodo se observan ' + n(enPeriodo) + '.');
        }
      }
      var admisible;
      var precioOk = precioP === null || precio === null || Math.abs(precio - precioP) <= 1e-6;
      if (!sinContrato && qadm === actual && multOk && precioOk) admisible = cobrado;
      else if (precio === null) admisible = sinContrato ? 0 : cobrado;
      else admisible = aj.redondeo === 'truncar' ? trunc(qadm * precio, dd) : red(qadm * precio, dd);
      var difL = red(cobrado - admisible, dd);
      if (Math.abs(difL) <= tolD) { difL = 0; admisible = cobrado; }
      suma += cobrado; sumaAdm += admisible;
      lineas.push({ codigo: o.codigo, desc: o.desc, anterior: anterior, actual: actual, contratado: contratado, precio: precioP, cobrado: red(cobrado, dd), admisible: red(admisible, dd), dif: difL });
    });

    if (mAnt) {
      var presentes = new Set(P.rubros.map(function (o) { return o.clave; }));
      mAnt.forEach(function (p, k) {
        var q = p.acumulado !== null ? p.acumulado : (p.anterior || 0) + (p.actual || 0);
        if (!presentes.has(k) && q) anotar(p, 'Rubro que desapareció', 'cantidad', 0, q, null, 'Estaba en la planilla anterior con acumulado y ya no aparece.');
      });
    }

    // Subtotales y totales escritos en la planilla: vale si cuadra con todo lo anterior o con su capítulo.
    var errTotal = 0, desde = 0, totalPlanilla = null;
    function sumar(a, b) { return red(lineas.slice(a, b).reduce(function (s, l) { return s + l.cobrado; }, 0), dd); }
    var listaTot = P.totales.slice();
    if (aj.totalDeclarado !== null && aj.totalDeclarado !== undefined) listaTot = [{ despues: lineas.length, valor: aj.totalDeclarado, nombre: 'Total escrito a mano' }];
    var margenT = Math.max(aj.tolDinero, 0) + 1e-9, ultimo = null;
    listaTot.forEach(function (t) {
      var todo = sumar(0, t.despues), cap = sumar(desde, t.despues);
      var ok = Math.abs(t.valor - todo) <= margenT || Math.abs(t.valor - cap) <= margenT;
      if (!ok) {
        var ref = desde > 0 && Math.abs(t.valor - cap) < Math.abs(t.valor - todo) ? cap : todo;
        anotar({ codigo: '', desc: t.nombre }, 'Total no cuadra con los rubros', 'dinero', t.valor, ref, t.valor - ref, 'Suma de los importes de los rubros: ' + n(ref) + '.');
      }
      if (t.despues === lineas.length) ultimo = { valor: t.valor, ok: ok, todo: todo };
      desde = t.despues;
    });
    if (ultimo) { totalPlanilla = ultimo.valor; if (!ultimo.ok && ultimo.valor > ultimo.todo) errTotal = red(ultimo.valor - ultimo.todo, dd); }

    var enLineas = red(lineas.reduce(function (s, l) { return s + (l.dif > 0 ? l.dif : 0); }, 0), dd);
    var aFavor = red(lineas.reduce(function (s, l) { return s + (l.dif < 0 ? -l.dif : 0); }, 0), dd);
    return {
      mapa: mapa, filaCab: cab.fila, modo: modo, avisos: avisos, obs: obs, lineas: lineas, rubros: P.rubros, ignoradas: P.ignoradas,
      cobrado: red(suma, dd), admisible: red(sumaAdm, dd), totalPlanilla: totalPlanilla, errTotal: errTotal,
      observado: red(enLineas + errTotal, dd), aFavor: aFavor, conAnterior: !!ant, conContrato: !!con
    };
  }

  window.Motor = { CAMPOS: CAMPOS, analizar: analizar, encabezado: encabezado, clasificar: clasificar, numero: numero, detectarDecimal: detectarDecimal };
})();
