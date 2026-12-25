/* Pantalla de la conciliación. Todo ocurre en este equipo. */
(function () {
  'use strict';
  var T = window.Tabla, M = window.Motor, LADOS = ['banco', 'libro'];
  var E = { banco: { filas: null, mapa: null, lect: null }, libro: { filas: null, mapa: null, lect: null }, grupos: null, clase: {} };
  var zona = {}, MEMORIA = 'conciliacion-banco-libro';
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') e.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  function din(c) { return (c < 0 ? '-' : '') + (Math.abs(c) / 100).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }); }
  function dmy(f) { return f ? f.slice(8, 10) + '/' + f.slice(5, 7) + '/' + f.slice(0, 4) : ''; }
  function saldo(id) {
    var v = $(id).value.trim();
    if (!v) return null;
    var c = M.centavos(v, M.detectarDecimal([v]).modo);
    return isNaN(c) ? null : c;
  }
  function opciones() {
    return { tol: Math.max(0, +$('tol').value || 0), tolCheque: Math.max(0, +$('tolch').value || 0), agrupar: $('agrupar').checked };
  }

  // ---------- columnas de cada lado
  function cargar(lado, filas) {
    var s = E[lado];
    if (!filas || filas.length < 2) { s.filas = null; s.mapa = null; s.lect = null; $('map-' + lado).textContent = ''; limpiarResultado(); return; }
    var firma = JSON.stringify(filas[0]);
    if (!s.mapa || s.firma !== firma) { s.mapa = M.detectar(filas, lado); s.firma = firma; }
    s.filas = filas;
    releer(lado);
    mapeo(lado);
    limpiarResultado();
  }
  function releer(lado) { var s = E[lado]; s.lect = M.leer(s.filas, s.mapa, lado); }
  function mapeo(lado) {
    var s = E[lado], m = s.mapa, caja = $('map-' + lado);
    caja.textContent = '';
    function cambio(k, v) { m[k] = v; releer(lado); mapeo(lado); limpiarResultado(); }
    function sel(rotulo, k, lista, conNada) {
      var id = lado + '-' + k, x = el('select', { id: id });
      if (conNada) x.appendChild(el('option', { value: '-1', text: '(ninguna)' }));
      lista.forEach(function (o) { x.appendChild(el('option', { value: o[0], text: o[1] })); });
      x.value = String(m[k]);
      x.addEventListener('change', function () { cambio(k, k === 'modo' || k === 'decimal' ? x.value : +x.value); });
      return el('div', { class: 'campo' }, [el('label', { for: id, text: rotulo }), x]);
    }
    var cols = m.cab.map(function (c, i) { return [String(i), c]; });
    var campos = [sel('Fecha', 'fecha', cols), sel('Descripción', 'desc', cols, true), sel('N° documento', 'ref', cols, true),
      sel('Montos en', 'modo', [['dos', 'dos columnas'], ['uno', 'una columna']])];
    if (m.modo === 'dos') campos.push(sel('Entra dinero', 'ent', cols, true), sel('Sale dinero', 'sal', cols, true));
    else campos.push(sel('Monto', 'monto', cols), sel('Columna D/C', 'tipo', cols, true));
    campos.push(sel('Decimales', 'decimal', [['auto', 'automático'], ['coma', 'coma (1.250,50)'], ['punto', 'punto (1,250.50)']]));
    var inv = el('input', { type: 'checkbox', id: lado + '-inv' });
    inv.checked = m.invertir;
    inv.addEventListener('change', function () { cambio('invertir', inv.checked); });
    var l = s.lect;
    caja.appendChild(el('details', s.abierto ? { open: '' } : {}, [el('summary', { text: 'Columnas detectadas (cámbialas si algo no cuadra)' }),
      el('div', { class: 'fila columnas' }, campos), el('label', { class: 'check' }, [inv, ' Invertir el signo de todo'])]));
    caja.querySelector('details').addEventListener('toggle', function (ev) { s.abierto = ev.target.open; });
    caja.appendChild(el('p', { class: 'pequeno leido' }, [el('strong', { text: l.movs.length + ' movimientos leídos. ' }),
      'Entra: ' + din(l.ent) + ' · Sale: ' + din(l.sal) + ' · decimales con ' + l.decimal + (l.fuera.length ? ' · ' + l.fuera.length + ' filas sin leer' : '')]));
    if (l.aviso) caja.appendChild(el('p', { class: 'nota pequeno', text: l.aviso }));
  }

  // ---------- conciliar
  function limpiarResultado() { E.grupos = null; E.clase = {}; $('salida').hidden = true; $('estado').textContent = ''; }
  function decir(t) { $('estado').textContent = t; }
  function conciliar(sinMover) {
    if (!E.banco.lect || !E.libro.lect || !E.banco.lect.movs.length || !E.libro.lect.movs.length) {
      decir('Faltan datos: pega o abre el movimiento del banco y también tu libro, con encabezados.'); return;
    }
    if (E.banco.lect.movs.length > 5000 || E.libro.lect.movs.length > 5000) { decir('Son más de 5.000 movimientos en un lado. Divide por mes.'); return; }
    decir('');
    E.grupos = M.conciliar(E.banco.lect.movs, E.libro.lect.movs, opciones());
    E.clase = {};
    if (!$('corte').value) $('corte').value = E.banco.lect.movs.map(function (x) { return x.fecha; }).sort().pop();
    pintar();
    if (sinMover !== true) $('salida').scrollIntoView({ behavior: 'smooth' });
  }
  function calc() { return M.saldos(E.banco.lect.movs, E.libro.lect.movs, E.grupos, E.clase, saldo('finB'), saldo('finL')); }

  function controles(r) {
    // ¿los saldos escritos cuadran con las filas pegadas?
    var out = [], B = E.banco.lect.movs, L = E.libro.lect.movs;
    var mes = B.map(function (x) { return x.fecha; }).sort()[0].slice(0, 8) + '01';
    var iB = saldo('iniB'), iL = saldo('iniL'), fB = saldo('finB'), fL = saldo('finL'), d;
    if (iB != null && fB != null) {
      d = fB - iB - B.reduce(function (t, x) { return t + x.v; }, 0);
      out.push(d ? { mal: 1, t: 'Banco: saldo inicial + movimientos pegados no da el saldo final. Faltan o sobran filas por ' + din(d) + '.' } : { t: 'Banco: saldo inicial + movimientos = saldo final.' });
    }
    if (iL != null && fL != null) {
      d = fL - iL - L.reduce(function (t, x) { return t + (x.fecha >= mes ? x.v : 0); }, 0);
      out.push(d ? { mal: 1, t: 'Libro: saldo inicial + movimientos desde el ' + dmy(mes) + ' no da el saldo final. Faltan o sobran filas por ' + din(d) + '.' } : { t: 'Libro: saldo inicial + movimientos = saldo final.' });
    }
    if (r.dif) {
      var a = Math.abs(r.dif), quien = [];
      [[B, 'banco'], [L, 'libro']].forEach(function (p) {
        p[0].forEach(function (x) {
          if (Math.abs(x.v) === a) quien.push('la fila ' + x.fila + ' del ' + p[1] + ' vale justo la diferencia');
          else if (Math.abs(x.v) * 2 === a) quien.push('la fila ' + x.fila + ' del ' + p[1] + ' vale la mitad (¿registrada con el signo al revés?)');
        });
      });
      if (quien.length) out.push({ mal: 1, t: 'Pista: ' + quien.slice(0, 3).join('; ') + '.' });
      if (a % 9 === 0) out.push({ mal: 1, t: 'Pista: la diferencia es divisible para 9, algo típico de dos dígitos invertidos (96 por 69), sobre todo en un saldo escrito a mano.' });
      if (iB != null && iL != null && iB !== iL) out.push({ mal: 1, t: 'Los saldos iniciales ya difieren en ' + din(iB - iL) + '. Pega en el libro, con su fecha original, lo que quedó pendiente el mes anterior.' });
      else out.push({ mal: 1, t: 'Revisa: saldos finales bien copiados, filas sin leer y partidas pendientes de meses anteriores (van en el libro con su fecha original).' });
    }
    return out;
  }

  function tabla(cab, filas, numericas) {
    var t = el('table', {}, [el('tr', {}, cab.map(function (c, i) { return el('th', { class: numericas.indexOf(i) > -1 ? 'num' : '', text: c }); }))]);
    filas.forEach(function (f) { t.appendChild(el('tr', {}, f.map(function (c, i) { return el('td', { class: numericas.indexOf(i) > -1 ? 'num' : '' }, [typeof c === 'number' ? String(c) : c]); }))); });
    return el('div', { class: 'tabla-scroll' }, [t]);
  }
  function lineaMov(x) { return 'fila ' + x.fila + ' · ' + dmy(x.fecha) + ' · ' + x.desc + (x.ref ? ' (' + x.ref + ')' : '') + ' · ' + din(x.v); }
  var NOMBRES = { dep: 'Depósito en tránsito', pag: 'Cheque o pago en tránsito', nc: 'Nota de crédito por registrar', nd: 'Nota de débito por registrar' };

  function pintar() {
    var B = E.banco.lect.movs, L = E.libro.lect.movs, r = calc(), s = $('salida');
    var dups = M.duplicados(L, r.ll).map(function (d) { d.lado = 'libro'; return d; }).concat(M.duplicados(B, r.lb).map(function (d) { d.lado = 'banco'; return d; }));
    var pis = M.pistas(B, L, r.lb.filter(function (i) { return E.clase['b' + i] !== 'error'; }), r.ll.filter(function (j) { return E.clase['l' + j] !== 'error'; }), opciones());
    var dobles = dups.filter(function (d) { return d.sueltos.some(function (i) { return E.clase[d.lado[0] + i] !== 'error'; }); });
    s.textContent = ''; s.hidden = false;

    // resumen
    var cab = el('div', { class: 'tarjeta', id: 'resumen' });
    var porRevisar = pis.length + dobles.length + E.grupos.filter(function (g) { return g.nota; }).length;
    var casados = E.grupos.reduce(function (t, g) { return t + g.b.length; }, 0);
    if (r.dif == null) cab.appendChild(el('p', { class: 'resultado', text: 'Escribe los saldos finales del banco y del libro (arriba) para ver la diferencia.' }));
    else cab.appendChild(el('p', { class: 'resultado ' + (r.dif ? 'mal' : 'ok'), id: 'dif', text: r.dif ? 'No cuadra. Diferencia: ' + din(r.dif) : (porRevisar ? 'Los saldos cuadran, pero hay ' + porRevisar + (porRevisar === 1 ? ' punto' : ' puntos') + ' por revisar' : 'Cuadra. Diferencia: 0,00') }));
    cab.appendChild(el('p', { text: casados + ' de ' + B.length + ' movimientos del banco emparejados · ' + r.lb.length + ' solo en banco · ' + r.ll.length + ' solo en libro.' }));
    controles(r).forEach(function (c) { cab.appendChild(el('p', { class: 'pequeno ' + (c.mal ? 'mal' : 'ok'), text: c.t })); });
    cab.appendChild(el('div', { class: 'acciones' }, [el('button', { class: 'btn', type: 'button', id: 'bajar', onclick: descargar, text: 'Descargar conciliación en Excel' }),
      el('button', { class: 'btn btn-secundario', type: 'button', onclick: function () { window.print(); }, text: 'Imprimir' })]));
    s.appendChild(cab);

    // dos saldos
    function bloque(titulo, ini, lineas, fin) {
      var filas = [[titulo, ini == null ? '—' : din(ini)]].concat(lineas);
      filas.push([el('strong', { text: 'Saldo conciliado' }), el('strong', { text: fin == null ? '—' : din(fin) })]);
      return el('div', {}, [tabla(['Concepto', 'Valor'], filas, [1])]);
    }
    var t = r.tot, n = r.partidas;
    s.appendChild(el('h3', { text: 'Conciliación de dos saldos' }));
    s.appendChild(el('div', { class: 'dos', id: 'dos-saldos' }, [
      bloque('Saldo según banco', saldo('finB'), [['(+) Depósitos en tránsito (' + n.dep.length + ')', din(t.dep)], ['(−) Cheques y pagos en tránsito (' + n.pag.length + ')', din(t.pag)], ['(±) Errores del banco (' + n.errB.length + ')', din(t.errB)]], r.ajB),
      bloque('Saldo según libro', saldo('finL'), [['(+) Notas de crédito (' + n.nc.length + ')', din(t.nc)], ['(−) Notas de débito (' + n.nd.length + ')', din(t.nd)], ['(±) Errores del libro (' + n.errL.length + ')', din(t.errL)]], r.ajL)]));

    // pistas y duplicados
    if (pis.length || dups.length) {
      var caja = el('div', { class: 'tarjeta', id: 'pistas' }, [el('h3', { text: 'Por revisar' })]);
      pis.forEach(function (p) {
        var b = B[p.b], l = L[p.l];
        var txt = { digitos: 'Posibles dígitos invertidos', monto: 'Mismo documento, montos distintos', signo: 'Posible registro al revés (entrada por salida)', fecha: 'Mismo monto, pero las fechas están fuera de la tolerancia' }[p.tipo];
        var botones = [el('button', { type: 'button', class: 'mini', onclick: function () {
          if (p.tipo === 'fecha') E.grupos.push({ b: [p.b], l: [p.l], tipo: 'manual', nota: '' }); else E.clase['l' + p.l] = 'error';
          pintar();
        }, text: p.tipo === 'fecha' ? 'Emparejar' : 'El error está en el libro' })];
        caja.appendChild(el('div', { class: 'pista' }, [el('strong', { text: txt + (b.v !== l.v ? ' (diferencia ' + din(Math.abs(b.v) - Math.abs(l.v)) + ')' : '') }),
          el('div', { class: 'pequeno', text: 'Banco: ' + lineaMov(b) }), el('div', { class: 'pequeno', text: 'Libro: ' + lineaMov(l) }), el('div', {}, botones)]));
      });
      dups.forEach(function (d) {
        var X = d.lado === 'libro' ? L : B, k = d.lado[0];
        var sueltos = d.sueltos.filter(function (i) { return E.clase[k + i] !== 'error'; });
        var titulo = 'Repetido en el ' + d.lado + ': ' + d.idx.length + ' veces ' + din(X[d.idx[0]].v) +
          (sueltos.length ? ' y ' + sueltos.length + ' sin pareja: posible doble registro' : d.sueltos.length ? ' (ya marcado como error)' : ', cada uno con su pareja (parece correcto)');
        var hijos = [el('strong', { text: titulo })].concat(d.idx.map(function (i) { return el('div', { class: 'pequeno', text: lineaMov(X[i]) }); }));
        if (sueltos.length) hijos.push(el('div', {}, [el('button', { type: 'button', class: 'mini', onclick: function () { sueltos.forEach(function (i) { E.clase[k + i] = 'error'; }); pintar(); }, text: 'Es doble registro: tratar como error del ' + d.lado })]));
        caja.appendChild(el('div', { class: 'pista' }, hijos));
      });
      s.appendChild(caja);
    }

    // pendientes
    function pendientes(lado, idx, titulo) {
      var X = lado === 'banco' ? B : L, k = lado[0];
      s.appendChild(el('h3', { text: titulo + ' (' + idx.length + ')' }));
      if (!idx.length) { s.appendChild(el('p', { class: 'tenue', text: 'Nada pendiente.' })); return; }
      s.appendChild(tabla(['✓', 'Fila', 'Fecha', 'Detalle', 'Valor', 'En la conciliación va como'], idx.map(function (i) {
        var x = X[i], c = el('input', { type: 'checkbox', 'data-lado': k, 'data-i': i, 'aria-label': 'Seleccionar fila ' + x.fila + ' del ' + lado });
        var auto = lado === 'banco' ? (x.v > 0 ? 'nc' : 'nd') : (x.v > 0 ? 'dep' : 'pag');
        var q = el('select', { 'aria-label': 'Clasificación de la fila ' + x.fila }, [el('option', { value: '', text: NOMBRES[auto] }), el('option', { value: 'error', text: 'Error del ' + lado })]);
        q.value = E.clase[k + i] || '';
        q.addEventListener('change', function () { E.clase[k + i] = q.value; pintar(); });
        return [c, x.fila, dmy(x.fecha), x.desc + (x.ref ? ' (' + x.ref + ')' : ''), din(x.v), q];
      }), [4]));
    }
    pendientes('banco', r.lb, 'Está en el banco y falta en tu libro');
    pendientes('libro', r.ll, 'Está en tu libro y el banco no lo muestra');
    if (r.lb.length || r.ll.length) {
      var msg = el('span', { class: 'pequeno', role: 'status' });
      s.appendChild(el('div', { class: 'acciones' }, [el('button', { type: 'button', class: 'btn btn-secundario', id: 'manual', onclick: function () {
        var bs = [], ls = [], sb = 0, sl = 0;
        s.querySelectorAll('input[data-lado]:checked').forEach(function (c) { var i = +c.getAttribute('data-i'); if (c.getAttribute('data-lado') === 'b') { bs.push(i); sb += B[i].v; } else { ls.push(i); sl += L[i].v; } });
        if (bs.length + ls.length < 2) msg.textContent = 'Marca las partidas que van juntas.';
        else if (sb !== sl) msg.textContent = 'No suman igual: banco ' + din(sb) + ', libro ' + din(sl) + '.';
        else { E.grupos.push({ b: bs, l: ls, tipo: 'manual', nota: '' }); pintar(); }
      }, text: 'Emparejar a mano lo marcado' }), msg]));
    }

    // emparejados
    var det = el('details', { id: 'emparejados' }, [el('summary', { text: 'Ver lo emparejado (' + E.grupos.length + ')' })]);
    det.appendChild(tabla(['Banco', 'Libro', 'Cómo', ''], E.grupos.map(function (g, n) {
      var celda = function (X, a) { return el('div', {}, a.map(function (i) { return el('div', { class: 'pequeno', text: lineaMov(X[i]) }); })); };
      return [celda(B, g.b), celda(L, g.l), g.tipo + (g.nota ? ' · ' + g.nota : ''), el('button', { type: 'button', class: 'mini', onclick: function () { E.grupos.splice(n, 1); pintar(); $('emparejados').open = true; }, text: 'Separar' })];
    }), []));
    s.appendChild(det);

    var fuera = E.banco.lect.fuera.map(function (f) { return ['banco', f.fila, f.motivo, f.texto]; }).concat(E.libro.lect.fuera.map(function (f) { return ['libro', f.fila, f.motivo, f.texto]; }));
    if (fuera.length) s.appendChild(el('details', {}, [el('summary', { text: 'Filas que no se leyeron (' + fuera.length + ')' }), tabla(['Lado', 'Fila', 'Motivo', 'Contenido'], fuera, [])]));
    guardar();
  }

  // ---------- Excel
  function libroExcel() {
    var B = E.banco.lect.movs, L = E.libro.lect.movs, r = calc(), h = [], n = r.partidas;
    function fila(a, b, c, d, e) { h.push([a || '', b || '', c || '', d === undefined ? '' : d, e === undefined ? '' : e]); return h.length; }
    var N = function (c) { return { v: c / 100, fmt: 'num2' }; }, F = function (f, c, fmt) { return { f: f, v: c / 100, fmt: fmt || 'num2' }; }, B_ = function (t) { return { v: t, fmt: 'negrita' }; };
    function seccion(titulo, X, idx, factor, total) {
      var cab = fila(B_(titulo)), ini = h.length + 1;
      if (!idx.length) fila('', '', '(ninguna)');
      idx.forEach(function (i) { fila(dmy(X[i].fecha), X[i].ref, X[i].desc, N(X[i].v * factor)); });
      h[cab - 1][4] = F('SUM(D' + ini + ':D' + h.length + ')', total);
      return 'E' + cab;
    }
    fila(B_('CONCILIACIÓN BANCARIA'));
    fila('Empresa', '', $('empresa').value); fila('Banco y cuenta', '', $('cuenta').value); fila('Fecha de corte', '', dmy($('corte').value));
    fila('Fecha', 'Documento', 'Detalle', 'Partida', 'Total');
    h[4] = h[4].map(B_);
    function lado(titulo, saldoIni, secciones, ajustado) {
      fila();
      var s0 = fila(B_(titulo), '', '', '', saldoIni == null ? '' : N(saldoIni)), ref = 'E' + s0;
      var f = ref;
      secciones.forEach(function (x) { f += x[0] + seccion(x[1], x[2], x[3], x[4], x[5]); });
      return fila(B_('SALDO CONCILIADO SEGÚN ' + (titulo.indexOf('BANCO') > -1 ? 'BANCO' : 'LIBRO')), '', '', '', F(f, ajustado == null ? 0 : ajustado, 'num2'));
    }
    var fB = lado('SALDO SEGÚN ESTADO DE CUENTA DEL BANCO', saldo('finB'), [
      ['+', '(+) Depósitos en tránsito', L, n.dep, 1, r.tot.dep], ['-', '(−) Cheques y pagos en tránsito', L, n.pag, -1, r.tot.pag], ['+', '(±) Errores del banco (ajuste)', B, n.errB, -1, r.tot.errB]], r.ajB);
    var fL = lado('SALDO SEGÚN LIBRO', saldo('finL'), [
      ['+', '(+) Notas de crédito por registrar', B, n.nc, 1, r.tot.nc], ['-', '(−) Notas de débito por registrar', B, n.nd, -1, r.tot.nd], ['+', '(±) Errores del libro (ajuste)', L, n.errL, -1, r.tot.errL]], r.ajL);
    fila();
    fila(B_('DIFERENCIA (debe ser 0,00)'), '', '', '', r.dif == null ? 'Falta un saldo' : F('ROUND(E' + fB + '-E' + fL + ',2)', r.dif, 'num2'));
    fila(); fila();
    fila('______________________', '', '______________________', '______________________');
    fila('Elaborado por', '', 'Revisado por', 'Aprobado por');

    var emp = [['Grupo', 'Lado', 'Fila', 'Fecha', 'Documento', 'Detalle', 'Valor', 'Cómo se emparejó']];
    E.grupos.forEach(function (g, k) {
      [['Banco', B, g.b], ['Libro', L, g.l]].forEach(function (p) { p[2].forEach(function (i) { var x = p[1][i]; emp.push([k + 1, p[0], x.fila, dmy(x.fecha), x.ref, x.desc, N(x.v), g.tipo]); }); });
    });
    var pen = [['Lado', 'Fila', 'Fecha', 'Documento', 'Detalle', 'Valor', 'Clasificación']];
    [['dep', L, 'Libro'], ['pag', L, 'Libro'], ['errL', L, 'Libro'], ['nc', B, 'Banco'], ['nd', B, 'Banco'], ['errB', B, 'Banco']].forEach(function (p) {
      n[p[0]].forEach(function (i) { var x = p[1][i]; pen.push([p[2], x.fila, dmy(x.fecha), x.ref, x.desc, N(x.v), NOMBRES[p[0]] || 'Error del ' + p[2].toLowerCase()]); });
    });
    var hojas = [{ nombre: 'Conciliación', filas: h, encabezado: false, anchos: [34, 14, 44, 16, 16] },
      { nombre: 'Emparejados', filas: emp, anchos: [8, 8, 7, 12, 14, 44, 14, 18] }, { nombre: 'Pendientes', filas: pen, anchos: [8, 7, 12, 14, 44, 14, 30] }];
    var fuera = E.banco.lect.fuera.map(function (f) { return ['Banco', f.fila, f.motivo, f.texto]; }).concat(E.libro.lect.fuera.map(function (f) { return ['Libro', f.fila, f.motivo, f.texto]; }));
    if (fuera.length) hojas.push({ nombre: 'No leídas', filas: [['Lado', 'Fila', 'Motivo', 'Contenido']].concat(fuera), anchos: [8, 7, 20, 80] });
    return hojas;
  }
  function descargar() { T.descargarXLSX('conciliacion-' + ($('corte').value || 'bancaria') + '.xlsx', libroExcel()); }

  // ---------- respaldo y memoria del navegador
  var CAMPOS = ['empresa', 'cuenta', 'corte', 'iniB', 'iniL', 'finB', 'finL', 'tol', 'tolch'];
  function estadoActual() {
    var o = { v: 1, campos: {}, agrupar: $('agrupar').checked, grupos: E.grupos, clase: E.clase };
    CAMPOS.forEach(function (c) { o.campos[c] = $(c).value; });
    LADOS.forEach(function (l) { o[l] = E[l].filas ? { filas: E[l].filas, mapa: E[l].mapa, firma: E[l].firma } : null; });
    return o;
  }
  function restaurar(o) {
    if (!o || o.v !== 1 || !o.campos) throw new Error('formato');
    CAMPOS.forEach(function (c) { $(c).value = o.campos[c] || ''; });
    $('agrupar').checked = !!o.agrupar;
    LADOS.forEach(function (l) {
      var d = o[l];
      zona[l].area.value = d ? T.aCSV(d.filas, '\t') : '';
      if (d) { E[l].mapa = d.mapa; E[l].firma = d.firma; cargar(l, d.filas); } else cargar(l, null);
    });
    if (o.grupos && E.banco.lect && E.libro.lect) { E.grupos = o.grupos; E.clase = o.clase || {}; pintar(); }
  }
  function guardar() {
    try { if ($('recordar').checked) localStorage.setItem(MEMORIA, JSON.stringify(estadoActual())); } catch (e) { decir('El navegador no dejó guardar. Usa «Descargar respaldo».'); }
  }

  // ---------- arranque
  LADOS.forEach(function (l) {
    zona[l] = T.entrada($('in-' + l), { alCargar: function (f) { cargar(l, f); }, alto: 6, boton: 'Leer', etiqueta: l === 'banco' ? 'Movimiento del banco (pegado desde Excel, con encabezados)' : 'Tu libro de bancos (pegado desde Excel, con encabezados)' });
    var reloj;
    zona[l].area.addEventListener('input', function () { clearTimeout(reloj); reloj = setTimeout(function () { var v = zona[l].area.value; cargar(l, v.trim() ? T.leerTexto(v) : null); }, 350); });
  });
  function ejemplo() {
    var x = window.EJEMPLO;
    Object.keys(x.saldos).forEach(function (k) { $(k).value = x.saldos[k]; });
    Object.keys(x.datos).forEach(function (k) { $(k).value = x.datos[k]; });
    LADOS.forEach(function (l) { E[l].mapa = null; zona[l].poner(x[l]); });
    conciliar();
  }
  $('ejemplo').addEventListener('click', ejemplo);
  $('conciliar').addEventListener('click', function () {
    LADOS.forEach(function (l) { var v = zona[l].area.value; if (v.trim() && (!E[l].filas || E[l].filas.length !== T.leerTexto(v).length)) cargar(l, T.leerTexto(v)); });
    conciliar();
  });
  ['iniB', 'iniL', 'finB', 'finL', 'empresa', 'cuenta', 'corte'].forEach(function (c) { $(c).addEventListener('change', function () { if (E.grupos) pintar(); }); });
  ['tol', 'tolch', 'agrupar'].forEach(function (c) { $(c).addEventListener('change', function () { if (E.grupos) conciliar(true); }); });
  $('respaldo').addEventListener('click', function () { T.descargar('respaldo-conciliacion.json', JSON.stringify(estadoActual()), 'application/json'); });
  $('restaurar').addEventListener('change', function (ev) {
    var f = ev.target.files[0];
    if (!f) return;
    f.text().then(function (t) { restaurar(JSON.parse(t)); decir('Respaldo restaurado.'); }).catch(function () { decir('Ese archivo no es un respaldo de esta herramienta.'); });
    ev.target.value = '';
  });
  $('recordar').addEventListener('change', function () { if ($('recordar').checked) guardar(); else localStorage.removeItem(MEMORIA); });
  $('borrar').addEventListener('click', function () {
    try { localStorage.removeItem(MEMORIA); } catch (e) { /* sin memoria */ }
    CAMPOS.forEach(function (c) { $(c).value = c === 'tol' ? '3' : c === 'tolch' ? '60' : ''; });
    $('recordar').checked = false;
    LADOS.forEach(function (l) { zona[l].area.value = ''; E[l].mapa = null; cargar(l, null); });
  });
  try {
    var previo = localStorage.getItem(MEMORIA);
    if (previo) { $('recordar').checked = true; restaurar(JSON.parse(previo)); }
  } catch (e) { /* sin memoria del navegador */ }

  // ---------- autoprueba con valores calculados a mano
  window.__autoprueba = function () {
    var fallos = [];
    function igual(n, a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) fallos.push(n + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
    igual('coma', M.centavos('1.250,50', 'coma'), 125050);
    igual('punto', M.centavos('$ 1,250.50', 'punto'), 125050);
    igual('miles sin decimales', M.centavos('1.250', M.detectarDecimal(['1.250', '96,30']).modo), 125000);
    igual('paréntesis', M.centavos('(45,00)', 'coma'), -4500);
    var op = { tol: 3, tolCheque: 60, agrupar: true };
    function mv(f, v, d) { return { fecha: f, v: v, desc: d || '', ref: '', fila: 0 }; }
    igual('suma de varios', M.conciliar([mv('2026-03-09', 35000)], [mv('2026-03-07', 10000), mv('2026-03-08', 20000), mv('2026-03-09', 5000)], op).map(function (g) { return g.l; }), [[0, 1, 2]]);
    igual('avisa otra combinación más larga', !!M.conciliar([mv('2026-03-09', 45000)], [mv('2026-03-09', 15000), mv('2026-03-09', 30000), mv('2026-03-08', 10000), mv('2026-03-08', 15500), mv('2026-03-08', 19500)], op)[0].nota, true);
    igual('tolerancia', M.conciliar([mv('2026-03-10', 500)], [mv('2026-03-01', 500)], op).length, 0);
    igual('reacomodo', M.conciliar([mv('2026-03-01', 500), mv('2026-03-03', 500)], [mv('2026-03-03', 500), mv('2026-03-05', 500)], { tol: 2, tolCheque: 2 }).length, 2);
    var x = window.EJEMPLO, l = {};
    LADOS.forEach(function (k) { var f = T.leerTexto(x[k]); l[k] = M.leer(f, M.detectar(f, k), k).movs; });
    var g = M.conciliar(l.banco, l.libro, op), r = M.saldos(l.banco, l.libro, g, {}, 687385, 713100);
    igual('ejemplo: banco ajustado', r.ajB, 701955);
    igual('ejemplo: libro ajustado', r.ajL, 701955);
    igual('ejemplo: pendientes', [r.lb.length, r.ll.length], [4, 4]);
    var p = M.pistas(l.banco, l.libro, r.lb, r.ll, op);
    igual('ejemplo: dígitos', p.map(function (q) { return q.tipo; }), ['digitos']);
    var clase = {};
    var r2;
    var dup = M.duplicados(l.libro, r.ll)[0].sueltos[0]; clase['l' + dup] = 'error'; clase['l' + p[0].l] = 'error';
    r2 = M.saldos(l.banco, l.libro, g, clase, 687385, 713100);
    igual('ejemplo corregido', [r2.ajB, r2.ajL, r2.dif], [713385, 713385, 0]);
    return { ok: !fallos.length, detalle: fallos.join(' | ') || 'todos los casos correctos' };
  };
})();
