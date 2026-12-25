/* Cuaderno de fiado. Todo se guarda en este navegador (localStorage). Los montos se manejan en centavos enteros. */
(function () {
  'use strict';
  var CLAVE = 'fiado055';
  var PLANTILLA = 'Hola {nombre}, le saludo con cariño. En mi cuaderno queda un saldo pendiente de {saldo}, desde el {desde}. ¿Cuándo le queda bien abonar? ¡Gracias!';
  function $(id) { return document.getElementById(id); }

  // ---------------------------------------------------------------- cálculo (funciones puras)
  // "1,50" y "1.50" = un peso cincuenta. "1.250" y "1,250" = mil doscientos cincuenta. Devuelve centavos o null.
  function centavos(v) {
    if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.round(v * 100) || null : null;
    var s = String(v == null ? '' : v).replace(/US\$|S\/|Bs|[$Q\s\u00a0]/g, '');
    var ent, dec = '', m;
    if ((m = s.match(/^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/))) { ent = m[1].replace(/\./g, ''); dec = m[2] || ''; }
    else if ((m = s.match(/^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/))) { ent = m[1].replace(/,/g, ''); dec = m[2] || ''; }
    else if ((m = s.match(/^(\d*)(?:[.,](\d{1,2}))?$/)) && (m[1] || m[2])) { ent = m[1] || '0'; dec = m[2] || ''; }
    else return null;
    var n = Number(ent) * 100 + Number((dec + '00').slice(0, 2));
    return n > 0 && n <= 100000000000 ? n : null;
  }
  function limpiar(n) { return String(n == null ? '' : n).replace(/\s+/g, ' ').trim(); }
  // Une "doña rosa" con "Doña  Rosa" y con "Dona Rosa" sin tilde; la ñ de un apellido como Peña se respeta.
  function llave(n) {
    return limpiar(n).toLowerCase().replace(/^(don|doña|dona) /, function (p) { return p.replace('ñ', 'n'); })
      .replace(/ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'ñ');
  }
  function dias(desde, hasta) { return Math.round((Date.parse(hasta + 'T00:00:00Z') - Date.parse(desde + 'T00:00:00Z')) / 86400000); }
  // Los abonos pagan primero lo más viejo: "desde" es la fecha del fiado más antiguo que todavía no está cubierto.
  function resumir(movs, hoy) {
    var por = {}, lista = [];
    movs.forEach(function (m, i) {
      var k = llave(m.cliente), c = por[k];
      if (!c) { c = por[k] = { llave: k, nombre: m.cliente, movs: [], fiado: 0, abono: 0 }; lista.push(c); }
      c.movs.push({ m: m, i: i });
      if (m.tipo === 'Fiado') c.fiado += m.monto; else c.abono += m.monto;
    });
    lista.forEach(function (c) {
      c.movs.sort(function (a, b) { return a.m.fecha < b.m.fecha ? -1 : a.m.fecha > b.m.fecha ? 1 : a.i - b.i; });
      c.movs = c.movs.map(function (x) { return x.m; });
      c.saldo = c.fiado - c.abono; c.desde = ''; c.dias = 0; c.ultimo = c.movs[c.movs.length - 1].fecha;
      var suma = 0, i;
      for (i = 0; c.saldo > 0 && i < c.movs.length; i++) {
        if (c.movs[i].tipo !== 'Fiado') continue;
        suma += c.movs[i].monto;
        if (suma > c.abono) { c.desde = c.movs[i].fecha; c.dias = Math.max(0, dias(c.desde, hoy)); break; }
      }
    });
    return lista;
  }
  function ordenar(lista, modo) {
    return lista.slice().sort(function (a, b) {
      var da = a.saldo > 0, db = b.saldo > 0;
      if (da !== db) return da ? -1 : 1;
      if (modo === 'nombre') return a.nombre.localeCompare(b.nombre, 'es');
      if (modo === 'saldo') return b.saldo - a.saldo;
      return (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0) || b.saldo - a.saldo;
    });
  }
  function hojas(movs, hoy) {
    var cl = [['Cliente', 'Saldo', 'Debe desde', 'Días', 'Último movimiento']], mv = [['Fecha', 'Cliente', 'Tipo', 'Monto', 'Nota', 'ID']];
    ordenar(resumir(movs, hoy), 'antiguedad').forEach(function (c) { cl.push([c.nombre, c.saldo / 100, c.desde, c.desde ? c.dias : '', c.ultimo]); });
    movs.forEach(function (m) { mv.push([m.fecha, m.cliente, m.tipo, m.monto / 100, m.nota || '', m.id]); });
    return [{ nombre: 'Clientes', filas: cl, anchos: [28, 12, 14, 8, 18] }, { nombre: 'Movimientos', filas: mv, anchos: [12, 28, 9, 12, 30, 16] }];
  }
  // Lee la hoja Movimientos (respaldo de esta app o la del libro de caja). No descarta nada en silencio.
  function desdeFilas(filas) {
    var h = filas[0] || [], T = window.Tabla;
    var cF = T.columna(h, ['Fecha']), cC = T.columna(h, ['Cliente']), cT = T.columna(h, ['Tipo']), cM = T.columna(h, ['Monto']), cN = T.columna(h, ['Nota']), cI = T.columna(h, ['ID']);
    if (cF < 0 || cC < 0 || cT < 0 || cM < 0) return { error: 'La hoja Movimientos necesita las columnas Fecha, Cliente, Tipo y Monto.' };
    var movs = [], malas = [], usados = {};
    filas.slice(1).forEach(function (f, i) {
      var nombre = limpiar(f[cC]), bruto = f[cM];
      if (!nombre && (bruto === '' || bruto == null)) return;
      var fecha = T.fecha(f[cF]), t = limpiar(f[cT]).toLowerCase(), monto = centavos(typeof bruto === 'number' ? bruto : limpiar(bruto));
      if (!nombre || !fecha || (t !== 'fiado' && t !== 'abono') || !monto) { malas.push(i + 2); return; }
      var id = cI > -1 ? limpiar(f[cI]) : '';
      if (!id || usados[id]) id = nuevoId();
      usados[id] = 1;
      movs.push({ id: id, fecha: fecha, cliente: nombre, tipo: t === 'fiado' ? 'Fiado' : 'Abono', monto: monto, nota: cN > -1 ? limpiar(f[cN]) : '' });
    });
    return { movs: movs, malas: malas };
  }
  var serie = 0;
  function nuevoId() { return 'm' + Date.now().toString(36) + (serie++).toString(36) + Math.random().toString(36).slice(2, 5); }

  // ---------------------------------------------------------------- estado
  function vacio() { return { movs: [], moneda: '$', formato: 'es-EC', plantilla: PLANTILLA, respaldo: '', pendientes: 0, primero: '' }; }
  var datos = vacio(), ejemplo = null, abierto = '', memoriaRota = false, deshacer = null;
  function cargar() {
    var crudo = null;
    try { crudo = localStorage.getItem(CLAVE); } catch (e) { memoriaRota = 'sin'; return; }
    if (!crudo) { datos = vacio(); return; }
    try {
      var d = JSON.parse(crudo);
      if (!Array.isArray(d.movs)) throw new Error('forma');
      datos = Object.assign(vacio(), d);
    } catch (e) {
      memoriaRota = 'dañado';
      try { localStorage.setItem(CLAVE + '_dañado', crudo); } catch (x) { /* sin espacio */ }
    }
  }
  function guardar() {
    if (ejemplo || memoriaRota) return !memoriaRota;
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); return true; }
    catch (e) { memoriaRota = 'sin'; return false; }
  }
  function actual() { return ejemplo || datos; }
  function hoy() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function fechaCorta(f) { return f ? f.slice(8) + '/' + f.slice(5, 7) + '/' + f.slice(0, 4) : ''; }
  function plata(c) {
    var a = actual(), s = (Math.abs(c) / 100).toLocaleString(a.formato, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
    return (c < 0 ? '-' : '') + (a.moneda ? a.moneda + ' ' : '') + s;
  }
  function el(tag, cl, txt) { var e = document.createElement(tag); if (cl) e.className = cl; if (txt != null) e.textContent = txt; return e; }
  function boton(txt, cl, fn) { var b = el('button', cl, txt); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function decir(txt, conDeshacer) {
    var a = $('aviso'); a.textContent = ''; a.appendChild(el('span', '', txt));
    if (conDeshacer) a.appendChild(boton('Deshacer', 'mini', function () { if (deshacer) { deshacer(); deshacer = null; decir('Listo, se deshizo.'); pintar(); } }));
    a.hidden = false;
  }
  function cambiar(fn) { var antes = actual().movs.slice(); fn(actual()); deshacer = function () { actual().movs = antes; guardar(); }; guardar(); }
  function contarCambio(n) { var a = actual(); a.pendientes += n; if (!a.primero) a.primero = hoy(); }

  // ---------------------------------------------------------------- pantalla
  function pintar() {
    var a = actual(), h = hoy(), lista = resumir(a.movs, h);
    var deben = lista.filter(function (c) { return c.saldo > 0; });
    var total = deben.reduce(function (s, c) { return s + c.saldo; }, 0);
    var viejo = deben.reduce(function (s, c) { return Math.max(s, c.dias); }, 0);
    $('total').textContent = plata(total);
    $('cuantos').textContent = deben.length;
    $('viejo').textContent = deben.length ? viejo + (viejo === 1 ? ' día' : ' días') : '—';
    $('ejemplo-banda').hidden = !ejemplo;
    var m = $('memoria');
    m.hidden = !memoriaRota;
    m.textContent = memoriaRota === 'dañado' ? 'Los datos guardados en este navegador no se pueden leer. No se ha borrado nada y no se guardará encima. Importe su último respaldo en Excel para continuar.' :
      'Este navegador no deja guardar datos (modo privado o sin espacio). Lo que anote se perderá al cerrar. Ábralo en una ventana normal y libere espacio.';
    $('nombres').textContent = '';
    lista.forEach(function (c) { var o = el('option'); o.value = c.nombre; $('nombres').appendChild(o); });
    pintarRespaldo(a, h);

    var caja = $('lista'); caja.textContent = '';
    var filtro = llave($('buscar').value);
    var ver = ordenar(lista, $('orden').value).filter(function (c) { return !filtro || c.llave.indexOf(filtro) > -1; });
    if (!lista.length) caja.appendChild(el('p', 'tenue', 'Todavía no hay nada anotado. Anote el primer fiado arriba o toque «Ver un ejemplo».'));
    else if (!ver.length) caja.appendChild(el('p', 'tenue', 'Nadie con ese nombre.'));
    ver.forEach(function (c) { caja.appendChild(tarjetaCliente(c, a)); });
    pintarPista();
  }
  function tarjetaCliente(c, a) {
    var t = el('article', 'cli' + (c.saldo > 0 ? (c.dias >= 30 ? ' rojo' : c.dias >= 15 ? ' ambar' : '') : ' cero'));
    var cab = el('div', 'cli-cab'), izq = el('div');
    izq.appendChild(el('h3', '', c.nombre));
    izq.appendChild(el('p', 'pequeno tenue', c.saldo > 0 ? 'Debe desde el ' + fechaCorta(c.desde) + ' · ' + (c.dias === 1 ? '1 día' : c.dias + ' días') : c.saldo < 0 ? 'Tiene saldo a favor' : 'Al día'));
    cab.appendChild(izq); cab.appendChild(el('div', 'saldo', plata(Math.abs(c.saldo))));
    t.appendChild(cab);
    var f = el('div', 'cli-botones');
    f.appendChild(boton('+ Fiado', 'mini', function () { preparar(c.nombre, 'Fiado'); }));
    f.appendChild(boton('+ Abono', 'mini', function () { preparar(c.nombre, 'Abono'); }));
    if (c.saldo > 0) f.appendChild(boton('Recordatorio', 'mini', function () { recordar(c); }));
    var bH = boton(abierto === c.llave ? 'Cerrar historial' : 'Historial', 'mini', function () { abierto = abierto === c.llave ? '' : c.llave; pintar(); });
    bH.setAttribute('aria-expanded', abierto === c.llave);
    f.appendChild(bH); t.appendChild(f);
    if (abierto === c.llave) {
      var ul = el('ul', 'historial');
      c.movs.slice().reverse().forEach(function (m) {
        var li = el('li');
        li.appendChild(el('span', '', fechaCorta(m.fecha) + ' · ' + m.tipo + (m.nota ? ' · ' + m.nota : '')));
        li.appendChild(el('strong', '', (m.tipo === 'Abono' ? '− ' : '+ ') + plata(m.monto)));
        li.appendChild(boton('Borrar', 'mini', function () {
          if (!confirm('¿Borrar este ' + m.tipo.toLowerCase() + ' de ' + plata(m.monto) + ' de ' + c.nombre + '?')) return;
          cambiar(function (d) { d.movs = d.movs.filter(function (x) { return x.id !== m.id; }); contarCambio(1); });
          decir('Movimiento borrado.', true); pintar();
        }));
        ul.appendChild(li);
      });
      t.appendChild(ul);
      t.appendChild(boton('Cambiar el nombre', 'mini', function () {
        var n = limpiar(prompt('Nuevo nombre para ' + c.nombre, c.nombre));
        if (!n || n === c.nombre) return;
        var otro = llave(n) !== c.llave && resumir(actual().movs, hoy()).filter(function (x) { return x.llave === llave(n); })[0];
        if (otro && !confirm('Ya existe «' + otro.nombre + '». ¿Juntar las dos cuentas en una?')) return;
        var final = otro ? otro.nombre : n;
        cambiar(function (d) { d.movs = d.movs.map(function (m) { return llave(m.cliente) === c.llave ? Object.assign({}, m, { cliente: final }) : m; }); contarCambio(1); });
        abierto = llave(final); decir('Nombre actualizado.', true); pintar();
      }));
    }
    return t;
  }
  function preparar(nombre, tipo) {
    $('cliente').value = nombre; ponerTipo(tipo); $('monto').value = ''; pintarPista();
    $('formulario').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('monto').focus({ preventScroll: true });
  }
  function ponerTipo(t) {
    $('t-fiado').checked = t === 'Fiado'; $('t-abono').checked = t === 'Abono';
    $('anotar').textContent = t === 'Fiado' ? 'Anotar fiado' : 'Anotar abono';
  }
  function pintarPista() {
    var n = limpiar($('cliente').value), c = resumir(actual().movs, hoy()).filter(function (x) { return x.llave === llave(n); })[0];
    $('pista-cliente').textContent = !n ? '' : c ? (c.saldo > 0 ? 'Ya está en el cuaderno: debe ' + plata(c.saldo) : c.saldo < 0 ? 'Ya está en el cuaderno: a favor ' + plata(-c.saldo) : 'Ya está en el cuaderno: al día') : 'Cliente nuevo';
    var v = $('monto').value.trim(), x = centavos(v);
    $('pista-monto').textContent = !v ? '' : x ? 'Se anotará ' + plata(x) : 'No entiendo ese monto. Escriba, por ejemplo, 2,50';
    $('pista-monto').className = 'pequeno ' + (v && !x ? 'mal' : 'tenue');
  }
  function anotar(ev) {
    ev.preventDefault();
    var nombre = limpiar($('cliente').value), monto = centavos($('monto').value.trim()), fecha = $('fecha').value, tipo = $('t-abono').checked ? 'Abono' : 'Fiado';
    if (!nombre) { decir('Falta el nombre del cliente.'); $('cliente').focus(); return; }
    if (!monto) { decir('Falta el monto (mayor que cero, por ejemplo 2,50).'); $('monto').focus(); return; }
    if (!fecha) { decir('Falta la fecha.'); $('fecha').focus(); return; }
    if (fecha > hoy()) { decir('La fecha no puede ser futura.'); $('fecha').focus(); return; }
    var c = resumir(actual().movs, hoy()).filter(function (x) { return x.llave === llave(nombre); })[0];
    if (c) nombre = c.nombre;
    var saldo = (c ? c.saldo : 0) + (tipo === 'Fiado' ? monto : -monto);
    if (tipo === 'Abono' && saldo < 0 && !confirm((c ? nombre + ' debe ' + plata(Math.max(0, c.saldo)) : nombre + ' no está en el cuaderno') + '. Este abono deja saldo a favor. ¿Anotarlo?')) return;
    cambiar(function (d) { d.movs.push({ id: nuevoId(), fecha: fecha, cliente: nombre, tipo: tipo, monto: monto, nota: limpiar($('nota').value) }); contarCambio(1); });
    if (navigator.storage && navigator.storage.persist && !ejemplo) navigator.storage.persist().catch(function () {});
    $('formulario').reset(); $('fecha').value = hoy(); ponerTipo('Fiado'); pintar();
    decir(tipo + ' de ' + plata(monto) + ' anotado a ' + nombre + '. ' + (saldo >= 0 ? 'Saldo: ' + plata(saldo) : 'A favor: ' + plata(-saldo)) + '.' + (ejemplo ? ' Es el ejemplo: no se guarda.' : ''), true);
  }

  // ---------------------------------------------------------------- recordatorio
  function mensaje(plantilla, c) {
    return plantilla.replace(/\{nombre\}/g, c.nombre).replace(/\{saldo\}/g, plata(c.saldo)).replace(/\{desde\}/g, fechaCorta(c.desde)).replace(/\{dias\}/g, c.dias);
  }
  var deQuien = null;
  function recordar(c) {
    deQuien = c; $('rec-titulo').textContent = 'Recordatorio para ' + c.nombre;
    $('rec-texto').value = mensaje(actual().plantilla, c); $('rec-estado').textContent = '';
    $('rec-plantilla').value = actual().plantilla;
    $('rec').showModal();
  }
  function copiar() {
    var t = $('rec-texto');
    function listo() { $('rec-estado').textContent = 'Copiado. Péguelo en su mensaje. La aplicación no envía nada.'; }
    function aMano() {
      t.focus(); t.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) listo(); else $('rec-estado').textContent = 'No pude copiar solo. El texto está seleccionado: cópielo a mano.';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(listo, aMano); else aMano();
  }

  // ---------------------------------------------------------------- respaldo
  function toca(a, h) {
    if (!a.movs.length) return false;
    var base = a.respaldo || a.primero || h;
    return a.pendientes >= 20 || (a.pendientes > 0 && dias(base, h) >= 7);
  }
  function pintarRespaldo(a, h) {
    $('ultimo').textContent = 'Último respaldo: ' + (a.respaldo ? fechaCorta(a.respaldo) : 'nunca') + ' · cambios sin respaldar: ' + a.pendientes;
    $('pedir').hidden = !!ejemplo || !toca(a, h);
  }
  function exportar() {
    var a = actual();
    if (!a.movs.length) { decir('No hay nada que respaldar todavía.'); return; }
    window.Tabla.descargarXLSX((ejemplo ? 'ejemplo-fiado-' : 'respaldo-fiado-') + hoy() + '.xlsx', hojas(a.movs, hoy()));
    if (!ejemplo) { a.respaldo = hoy(); a.pendientes = 0; guardar(); }
    pintar(); decir('Respaldo descargado. Revise que esté en Descargas y guárdelo también fuera de este teléfono.');
  }
  function importar(file) {
    if (!file) return;
    window.Tabla.leerArchivo(file).then(function (hs) {
      var h = hs.filter(function (x) { return window.Tabla.norm(x.nombre) === 'movimientos'; })[0] || (hs.length === 1 ? hs[0] : null);
      if (!h) { decir('Ese archivo no tiene una hoja llamada Movimientos.'); return; }
      var r = desdeFilas(h.filas);
      if (r.error) { decir(r.error); return; }
      if (!r.movs.length) { decir('No encontré movimientos válidos en ese archivo. No se cambió nada.'); return; }
      var av = r.malas.length ? '\n\nATENCIÓN: ' + r.malas.length + ' fila(s) no se pueden leer y quedarán fuera (filas ' + r.malas.slice(0, 8).join(', ') + (r.malas.length > 8 ? '…' : '') + ').' : '';
      var tengo = datos.movs.length ? '\n\nReemplaza los ' + datos.movs.length + ' movimientos que hay ahora.' : '';
      if (!confirm('El archivo trae ' + r.movs.length + ' movimientos.' + tengo + av + '\n\n¿Cargarlo?')) return;
      ejemplo = null;
      var antes = datos.movs.slice();
      var rota = memoriaRota === 'dañado';
      if (rota) memoriaRota = false;
      datos.movs = r.movs; datos.pendientes = 0; datos.primero = hoy();
      deshacer = function () { datos.movs = antes; guardar(); };
      guardar(); pintar(); decir('Se cargaron ' + r.movs.length + ' movimientos.', !rota);
    }).catch(function (e) { decir(e && e.message === 'viejo' ? 'Es un .xls antiguo: guárdelo como .xlsx.' : 'No pude leer ese archivo. Use el .xlsx del respaldo.'); });
  }

  // ---------------------------------------------------------------- ejemplo
  function hace(n) { return new Date(Date.parse(hoy() + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10); }
  function datosEjemplo() {
    var d = vacio(); d.moneda = datos.moneda; d.formato = datos.formato; d.plantilla = datos.plantilla;
    [[42, 'Doña Rosa (ejemplo)', 'Fiado', 1250, 'arroz y aceite'], [30, 'Don Luis (ejemplo)', 'Fiado', 800, 'gas'], [20, 'Doña Rosa (ejemplo)', 'Abono', 500, ''],
      [18, 'Vecina del 4 (ejemplo)', 'Fiado', 375, 'leche y pan'], [9, 'Don Luis (ejemplo)', 'Abono', 800, ''], [5, 'Don Luis (ejemplo)', 'Fiado', 260, 'bebidas'], [2, 'Doña Rosa (ejemplo)', 'Fiado', 315, 'huevos']]
      .forEach(function (x) { d.movs.push({ id: nuevoId(), fecha: hace(x[0]), cliente: x[1], tipo: x[2], monto: x[3], nota: x[4] }); });
    return d;
  }

  // ---------------------------------------------------------------- autoprueba con valores calculados a mano
  window.__autoprueba = function () {
    var mal = [];
    function ig(a, b, q) { if (JSON.stringify(a) !== JSON.stringify(b)) mal.push(q + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
    function m(f, c, t, v) { return { id: f + c + t + v, fecha: f, cliente: c, tipo: t, monto: v, nota: '' }; }
    var base = [m('2026-12-01', 'Ana', 'Fiado', 1000), m('2026-12-10', 'Ana', 'Fiado', 500)];
    var a = resumir(base.concat(m('2026-12-12', 'ana', 'Abono', 1000)), '2026-12-25');
    ig([a.length, a[0].saldo, a[0].desde, a[0].dias], [1, 500, '2026-12-10', 15], 'abono cubre el fiado viejo');
    var b = resumir(base.concat(m('2026-12-12', 'Ana', 'Abono', 400)), '2026-12-25')[0];
    ig([b.saldo, b.desde, b.dias], [1100, '2026-12-01', 24], 'abono parcial');
    var c = resumir([m('2026-12-01', 'Beto', 'Fiado', 1000), m('2026-12-02', 'Beto', 'Abono', 1200)], '2026-12-25')[0];
    ig([c.saldo, c.desde], [-200, ''], 'saldo a favor');
    ig(['1,50', '1.250', '1.250,75', '1,250.75', '0.5', '$ 3', 'abc', '-3', '0', '1,2345'].map(centavos), [150, 125000, 125075, 125075, 50, 300, null, null, null, null], 'montos');
    ig([llave('Doña  Rosa') === llave('dona rosa'), llave('José Peña') === llave('jose peña'), llave('Peña') === llave('Pena')], [true, true, false], 'nombres');
    var mv = base.concat(m('2026-12-12', 'Ana', 'Abono', 400));
    var ida = desdeFilas(hojas(mv, '2026-12-25')[1].filas);
    ig(ida.movs, mv, 'respaldo ida y vuelta');
    ig(desdeFilas([['Fecha', 'Cliente', 'Tipo', 'Monto'], ['31/02/2026', 'X', 'Fiado', '1'], ['2026-12-01', 'X', 'otro', '1']]).malas, [2, 3], 'filas malas');
    ig([toca({ movs: [1], pendientes: 20, respaldo: '2026-12-25' }, '2026-12-25'), toca({ movs: [1], pendientes: 1, respaldo: '2026-12-18' }, '2026-12-25'), toca({ movs: [1], pendientes: 1, respaldo: '2026-12-19' }, '2026-12-25')], [true, true, false], 'aviso de respaldo');
    return { ok: !mal.length, detalle: mal.length ? mal.join(' | ') : '8 grupos de casos correctos' };
  };

  // ---------------------------------------------------------------- arranque
  cargar();
  $('fecha').value = hoy(); $('fecha').max = hoy();
  $('moneda').value = datos.moneda; $('formato').value = datos.formato;
  $('formulario').addEventListener('submit', anotar);
  $('cliente').addEventListener('input', pintarPista); $('monto').addEventListener('input', pintarPista);
  $('t-fiado').addEventListener('change', function () { ponerTipo('Fiado'); }); $('t-abono').addEventListener('change', function () { ponerTipo('Abono'); });
  $('buscar').addEventListener('input', pintar); $('orden').addEventListener('change', pintar);
  ['moneda', 'formato'].forEach(function (k) { $(k).addEventListener('change', function () { actual()[k] = $(k).value; if (ejemplo) datos[k] = $(k).value; guardar(); pintar(); }); });
  $('ver-ejemplo').addEventListener('click', function () { ejemplo = datosEjemplo(); abierto = ''; deshacer = null; $('aviso').hidden = true; pintar(); $('cuaderno').scrollIntoView({ behavior: 'smooth' }); });
  $('salir-ejemplo').addEventListener('click', function () { ejemplo = null; abierto = ''; deshacer = null; $('aviso').hidden = true; pintar(); });
  $('exportar').addEventListener('click', exportar); $('exportar2').addEventListener('click', exportar);
  $('archivo').addEventListener('change', function () { importar($('archivo').files[0]); $('archivo').value = ''; });
  $('rec-copiar').addEventListener('click', copiar);
  $('rec-cerrar').addEventListener('click', function () { $('rec').close(); });
  $('rec-guardar').addEventListener('click', function () {
    actual().plantilla = $('rec-plantilla').value.trim() || PLANTILLA; guardar();
    $('rec-texto').value = mensaje(actual().plantilla, deQuien); $('rec-estado').textContent = 'Plantilla guardada.';
  });
  window.addEventListener('storage', function (e) { if (e.key === CLAVE) { memoriaRota = false; cargar(); deshacer = null; pintar(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { $('fecha').max = hoy(); pintar(); } });
  pintar();
  // Sin conexión: solo cuando la página se sirve por internet (desde un archivo local no hace falta).
  if (/^https?:$/.test(location.protocol)) {
    var man = document.createElement('link'); man.rel = 'manifest'; man.href = 'manifest.webmanifest'; document.head.appendChild(man);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; })
      .then(function () { $('sin-red').textContent = 'Listo para abrir sin conexión en este navegador.'; })
      .catch(function () { $('sin-red').textContent = 'En este navegador no se pudo activar el uso sin conexión.'; });
  } else $('sin-red').textContent = 'Abierto desde un archivo: funciona sin internet.';
})();
