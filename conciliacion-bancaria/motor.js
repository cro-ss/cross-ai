/* Motor de la conciliación: leer montos, emparejar, clasificar y sumar. Sin pantalla. Los montos van en centavos. */
(function () {
  'use strict';
  var T = window.Tabla;

  // ---------- montos
  function limpio(v) { return String(v == null ? '' : v).replace(/US\$|USD|[$€\s\u00A0\u202F']/gi, ''); }
  function detectarDecimal(valores) {
    var coma = 0, punto = 0, dudosos = [];
    valores.forEach(function (v) {
      if (typeof v === 'number') return;
      var s = limpio(v).replace(/[()+-]/g, '');
      if (!/^[\d.,]+$/.test(s)) return;
      var p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
      if (p > -1 && c > -1) { if (p > c) punto++; else coma++; return; }
      if (p < 0 && c < 0) return;
      var sep = p > -1 ? '.' : ',', partes = s.split(sep), cola = partes[partes.length - 1].length;
      if (partes.length > 2) { if (sep === '.') coma++; else punto++; }
      else if (cola === 3 && partes[0] !== '0') dudosos.push(String(v));
      else if (sep === ',') coma++; else punto++;
    });
    var modo, aviso = '';
    if (coma && punto) { modo = coma >= punto ? 'coma' : 'punto'; aviso = 'Hay montos con coma decimal y otros con punto decimal. Revisa los totales leídos.'; }
    else if (coma) modo = 'coma';
    else if (punto) modo = 'punto';
    else if (dudosos.length) {
      modo = dudosos[0].indexOf('.') > -1 ? 'coma' : 'punto';
      aviso = '«' + dudosos[0] + '» se leyó como miles (sin decimales). Si no es así, cambia «Decimales».';
    } else modo = 'punto';
    return { modo: modo, aviso: aviso };
  }
  // Devuelve centavos, 0 si la celda está vacía o NaN si no es un número.
  function centavos(v, modo) {
    if (typeof v === 'number') return Math.round(v * 100);
    var s = limpio(v);
    if (s === '' || s === '-' || s === '—') return 0;
    if (modo === 'coma') s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    else s = s.replace(/,(?=\d{3}(\D|$))/g, '');
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
    s = s.replace(/[()+-]/g, '');
    if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return NaN;
    var n = Math.round(Number(s) * 100);
    return neg ? -n : n;
  }

  // ---------- columnas
  function filaEncabezado(filas) {
    for (var i = 0; i < Math.min(filas.length, 20); i++) {
      if (filas[i].some(function (c) { return /^fecha|^date|fecha$/.test(T.norm(c)); })) return i;
    }
    return filas.length && filas[0].some(function (c) { return T.fecha(c); }) ? -1 : 0;
  }
  function buscar(cab, nombres, usadas) {
    var h = cab.map(T.norm), i, j;
    for (i = 0; i < nombres.length; i++) for (j = 0; j < h.length; j++) if (usadas.indexOf(j) < 0 && h[j] === nombres[i]) return j;
    for (i = 0; i < nombres.length; i++) for (j = 0; j < h.length; j++) if (usadas.indexOf(j) < 0 && h[j].indexOf(nombres[i]) > -1 && h[j].indexOf('saldo') < 0) return j;
    return -1;
  }
  function detectar(filas, lado) {
    var fe = filaEncabezado(filas);
    var cab = fe < 0 ? filas[0].map(function (_, i) { return 'Columna ' + (i + 1); }) : filas[fe].map(function (c, i) { return String(c || 'Columna ' + (i + 1)); });
    var u = [], m = { enc: fe, cab: cab, invertir: false, decimal: 'auto' };
    function tomar(k, nombres) { var j = buscar(cab, nombres, u); if (j > -1) u.push(j); m[k] = j; }
    tomar('fecha', ['fecha', 'date']);
    if (m.fecha < 0) { m.fecha = 0; u.push(0); }
    tomar('desc', ['descripcion', 'concepto', 'detalle', 'glosa', 'transaccion', 'description']);
    tomar('ref', ['referencia', 'documento', 'comprobante', 'no. documento', 'cheque', 'ref', 'numero', 'doc', 'n°']);
    var banco = lado === 'banco';
    tomar('ent', banco ? ['credito', 'creditos', 'abono', 'abonos', 'deposito', 'depositos', 'ingreso', 'ingresos', 'entradas', 'haber'] : ['debe', 'debito', 'debitos', 'ingreso', 'ingresos', 'entradas']);
    tomar('sal', banco ? ['debito', 'debitos', 'cargo', 'cargos', 'retiro', 'retiros', 'egreso', 'egresos', 'salidas', 'debe'] : ['haber', 'credito', 'creditos', 'egreso', 'egresos', 'salidas']);
    tomar('monto', ['monto', 'valor', 'importe', 'cantidad', 'amount']);
    tomar('tipo', ['d/c', 'c/d', 'tipo', 'signo']);
    m.modo = (m.ent > -1 && m.sal > -1) ? 'dos' : 'uno';
    if (m.modo === 'uno' && m.monto < 0) {
      for (var j = cab.length - 1; j >= 0; j--) if (u.indexOf(j) < 0 || j === m.ent || j === m.sal) { m.monto = j; break; }
    }
    if (m.tipo > -1) {
      var vals = filas.slice(fe + 1, fe + 30).map(function (f) { return T.norm(f[m.tipo]); }).filter(Boolean);
      if (!vals.length || !vals.every(function (v) { return /^(d|c|db|cr|debito|credito|cargo|abono|\+|-)$/.test(v); })) m.tipo = -1;
    }
    return m;
  }

  // ---------- lectura de un lado
  function leer(filas, m, lado) {
    var datos = filas.slice(m.enc + 1), cols = m.modo === 'dos' ? [m.ent, m.sal] : [m.monto];
    var todos = [];
    datos.forEach(function (f) { cols.forEach(function (c) { if (c > -1) todos.push(f[c]); }); });
    var det = detectarDecimal(todos), modo = m.decimal === 'auto' ? det.modo : m.decimal;
    var movs = [], fuera = [], ent = 0, sal = 0;
    datos.forEach(function (f, i) {
      var nf = i + m.enc + 2, fecha = T.fecha(f[m.fecha]), v;
      if (m.modo === 'dos') {
        var a = centavos(f[m.ent], modo), b = centavos(f[m.sal], modo);
        v = isNaN(a) || isNaN(b) ? NaN : Math.abs(a) * (a < 0 ? -1 : 1) - Math.abs(b) * (b < 0 ? -1 : 1);
      } else {
        v = centavos(f[m.monto], modo);
        if (m.tipo > -1 && !isNaN(v)) {
          var t = T.norm(f[m.tipo]);
          if (t) {
            var deb = /^(d|db|debito|cargo)$/.test(t), neg = t === '-' ? true : t === '+' ? false : (lado === 'banco' ? deb : !deb);
            v = neg ? -Math.abs(v) : Math.abs(v);
          }
        }
      }
      if (m.invertir && !isNaN(v)) v = -v;
      var motivo = isNaN(v) ? 'monto ilegible' : !fecha ? 'sin fecha válida' : v === 0 ? 'monto cero' : '';
      if (motivo) { if (f.some(function (c) { return c !== ''; })) fuera.push({ fila: nf, motivo: motivo, texto: f.join(' · ') }); return; }
      if (v > 0) ent += v; else sal -= v;
      movs.push({ fila: nf, fecha: fecha, desc: String(m.desc > -1 ? f[m.desc] : ''), ref: String(m.ref > -1 ? f[m.ref] : ''), v: v });
    });
    return { movs: movs, fuera: fuera, ent: ent, sal: sal, decimal: modo, aviso: m.decimal === 'auto' ? det.aviso : '' };
  }

  // ---------- emparejamiento
  function dias(a, b) { return Math.round((Date.parse(a) - Date.parse(b)) / 86400000); }
  function refClave(r) { var d = String(r).replace(/\D/g, '').replace(/^0+/, ''); return d.length >= 3 ? d : ''; }
  function esCheque(x) { return /\bcheque\b|\bchq\b|\bch[\/. #-]*\d/.test(T.norm(x.desc + ' ' + x.ref)); }
  function parecido(a, b) {
    var x = T.norm(a).split(/[^a-z0-9]+/).filter(function (w) { return w.length > 2; }), y = T.norm(b).split(/[^a-z0-9]+/);
    return x.filter(function (w) { return y.indexOf(w) > -1; }).length;
  }
  // d = fecha banco - fecha libro. El libro suele ir antes (cheques y depósitos por acreditar).
  function enVentana(b, l, op) {
    var d = dias(b.fecha, l.fecha), max = esCheque(l) || esCheque(b) ? Math.max(op.tol, op.tolCheque) : op.tol;
    return d >= -op.tol && d <= max;
  }

  function conciliar(B, L, op) {
    var usB = B.map(function () { return false; }), usL = L.map(function () { return false; }), grupos = [];
    function unir(bs, ls, tipo, nota) { bs.forEach(function (i) { usB[i] = true; }); ls.forEach(function (j) { usL[j] = true; }); grupos.push({ b: bs, l: ls, tipo: tipo, nota: nota || '' }); }

    // 1) mismo número de documento y mismo monto
    B.forEach(function (b, i) {
      var r = refClave(b.ref);
      if (!r) return;
      var mejor = -1;
      L.forEach(function (l, j) {
        if (!usL[j] && l.v === b.v && refClave(l.ref) === r && Math.abs(dias(b.fecha, l.fecha)) <= 180 &&
          (mejor < 0 || Math.abs(dias(b.fecha, l.fecha)) < Math.abs(dias(b.fecha, L[mejor].fecha)))) mejor = j;
      });
      if (mejor > -1) unir([i], [mejor], 'documento');
    });

    // 2) mismo monto y fechas cercanas: primero las parejas más próximas y después se reacomoda para no dejar ninguna suelta
    var pares = [], cand = {};
    B.forEach(function (b, i) {
      if (usB[i]) return;
      L.forEach(function (l, j) {
        if (usL[j] || l.v !== b.v || !enVentana(b, l, op)) return;
        pares.push({ i: i, j: j, d: Math.abs(dias(b.fecha, l.fecha)), p: parecido(b.desc, l.desc) });
      });
    });
    pares.sort(function (x, y) { return x.d - y.d || y.p - x.p || x.i - y.i || x.j - y.j; });
    var deB = {}, deL = {};
    pares.forEach(function (p) {
      (cand[p.i] = cand[p.i] || []).push(p.j);
      if (deB[p.i] === undefined && deL[p.j] === undefined) { deB[p.i] = p.j; deL[p.j] = p.i; }
    });
    function aumentar(i, visto) {
      return (cand[i] || []).some(function (j) {
        if (visto[j]) return false;
        visto[j] = true;
        if (deL[j] === undefined || aumentar(deL[j], visto)) { deL[j] = i; deB[i] = j; return true; }
        return false;
      });
    }
    Object.keys(cand).forEach(function (i) { if (deB[i] === undefined) aumentar(+i, {}); });
    Object.keys(deB).forEach(function (i) { unir([+i], [deB[i]], 'monto y fecha'); });

    // 3) un movimiento contra la suma de varios (en los dos sentidos)
    if (op.agrupar) {
      for (var k = 2; k <= 6; k++) {
        agrupar(B, usB, L, usL, k, true);
        agrupar(L, usL, B, usB, k, false);
      }
    }
    function agrupar(U, usU, V, usV, k, unoEsBanco) {
      U.forEach(function (u, i) {
        if (usU[i]) return;
        var c = [];
        V.forEach(function (v, j) {
          if (usV[j] || (v.v > 0) !== (u.v > 0) || Math.abs(v.v) >= Math.abs(u.v)) return;
          if (unoEsBanco ? enVentana(u, v, op) : enVentana(v, u, op)) c.push({ j: j, n: Math.abs(v.v), d: Math.abs(dias(u.fecha, v.fecha)) });
        });
        if (c.length < k) return;
        c.sort(function (x, y) { return x.d - y.d || y.n - x.n; });
        c = c.slice(0, k > 4 ? 18 : 30).sort(function (x, y) { return y.n - x.n; });
        var resto = [], s = 0, z;
        for (z = c.length - 1; z >= 0; z--) { s += c[z].n; resto[z] = s; }
        // busca hasta dos combinaciones de exactamente n partidas
        function combos(n) {
        var halladas = [], sel = [];
        (function probar(desde, falta) {
          if (halladas.length > 1) return;
          if (sel.length === n) { if (falta === 0) halladas.push(sel.slice()); return; }
          for (var q = desde; q <= c.length - (n - sel.length); q++) {
            if (resto[q] < falta) return;
            if (c[q].n > falta) continue;
            sel.push(c[q].j); probar(q + 1, falta - c[q].n); sel.pop();
          }
        })(0, Math.abs(u.v));
        return halladas;
        }
        var halladas = combos(k), otra = halladas.length > 1;
        if (!halladas.length) return;
        for (z = k + 1; z <= 6 && !otra; z++) otra = combos(z).length > 0;
        var nota = otra ? 'Hay más de una combinación que suma este valor: revísala.' : '';
        var js = halladas[0].sort(function (a, b) { return a - b; });
        unir(unoEsBanco ? [i] : js, unoEsBanco ? js : [i], 'agrupado', nota);
      });
    }
    return grupos;
  }

  function libres(n, grupos, lado) {
    var u = {};
    grupos.forEach(function (g) { g[lado].forEach(function (i) { u[i] = 1; }); });
    var r = [];
    for (var i = 0; i < n; i++) if (!u[i]) r.push(i);
    return r;
  }

  // ---------- duplicados y pistas
  function duplicados(M, lib) {
    var mapa = {};
    M.forEach(function (x, i) {
      var r = refClave(x.ref), k = x.v + '|' + (r ? 'r' + r : x.fecha + '|' + T.norm(x.desc));
      (mapa[k] = mapa[k] || []).push(i);
    });
    return Object.keys(mapa).filter(function (k) { return mapa[k].length > 1; }).map(function (k) {
      var idx = mapa[k];
      return { idx: idx, sueltos: idx.filter(function (i) { return lib.indexOf(i) > -1; }) };
    });
  }
  function digitosCambiados(a, b) {
    var x = String(Math.abs(a)), y = String(Math.abs(b));
    return x.length === y.length && x !== y && x.split('').sort().join('') === y.split('').sort().join('') && (Math.abs(a) - Math.abs(b)) % 9 === 0;
  }
  function pistas(B, L, lb, ll, op) {
    var out = [], usado = {};
    lb.forEach(function (i) {
      var b = B[i];
      ll.some(function (j) {
        var l = L[j];
        if (usado[j]) return false;
        var mismoRef = refClave(b.ref) && refClave(b.ref) === refClave(l.ref), cerca = enVentana(b, l, op), tipo = '';
        if (b.v === -l.v && (cerca || mismoRef)) tipo = 'signo';
        else if (b.v === l.v) tipo = 'fecha';
        else if ((b.v > 0) === (l.v > 0) && (mismoRef || (cerca && digitosCambiados(b.v, l.v)))) tipo = digitosCambiados(b.v, l.v) ? 'digitos' : 'monto';
        if (!tipo) return false;
        usado[j] = 1; out.push({ tipo: tipo, b: i, l: j });
        return true;
      });
    });
    return out;
  }

  // ---------- conciliación de dos saldos
  // clase: clave 'b3' o 'l5' con valor 'error' si la partida pendiente es un error de ese lado.
  function saldos(B, L, grupos, clase, saldoB, saldoL) {
    var lb = libres(B.length, grupos, 'b'), ll = libres(L.length, grupos, 'l');
    var s = { dep: [], pag: [], errB: [], nc: [], nd: [], errL: [] };
    ll.forEach(function (j) { s[clase['l' + j] === 'error' ? 'errL' : L[j].v > 0 ? 'dep' : 'pag'].push(j); });
    lb.forEach(function (i) { s[clase['b' + i] === 'error' ? 'errB' : B[i].v > 0 ? 'nc' : 'nd'].push(i); });
    function suma(M, a) { return a.reduce(function (t, i) { return t + M[i].v; }, 0); }
    var t = { dep: suma(L, s.dep), pag: -suma(L, s.pag), errB: -suma(B, s.errB), nc: suma(B, s.nc), nd: -suma(B, s.nd), errL: -suma(L, s.errL) };
    var r = { partidas: s, tot: t, lb: lb, ll: ll, ajB: null, ajL: null, dif: null };
    if (saldoB != null) r.ajB = saldoB + t.dep - t.pag + t.errB;
    if (saldoL != null) r.ajL = saldoL + t.nc - t.nd + t.errL;
    if (saldoB != null && saldoL != null) r.dif = r.ajB - r.ajL;
    return r;
  }

  window.Motor = { centavos: centavos, detectarDecimal: detectarDecimal, detectar: detectar, leer: leer, conciliar: conciliar, libres: libres, duplicados: duplicados, pistas: pistas, saldos: saldos, dias: dias };
})();
