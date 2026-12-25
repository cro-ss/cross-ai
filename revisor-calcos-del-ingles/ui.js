(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function crear(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
  var res = null, texto = '', filtro = 'todo', ignorados = {}, delArchivo = null;

  var EJ_ES = 'Guía de Instalación Rápida\n' +
    'En adición a las herramientas, usted va a necesitar una caja conteniendo 12 pernos M10.\n' +
    'Por favor note que la bomba soporta una presión máxima de 6.5 bar y pesa 1,250 Kgs.\n' +
    'Lave sus manos y remueva la tapa antes del 4 de Julio, asegurando que el equipo está siendo apagado.\n' +
    'Esto no hace sentido si el switch está en "ON."\n' +
    'Eventualmente, el motor alcanza el 80% de su capacidad.';
  var EJ_EN = 'Quick Installation Guide\n' +
    'In addition to the tools, you will need a box containing 12 M10 bolts.\n' +
    'Please note that the pump supports a maximum pressure of 6.5 bar and weighs 1,250 kg.\n' +
    'Wash your hands and remove the cover before July 4, ensuring that the unit is being powered off.\n' +
    'This does not make sense if the switch is "ON."\n' +
    'Eventually, the motor reaches 85% of its capacity.';

  function glosario() {
    var pegado = $('glosario').value.trim();
    var g = pegado ? Calcos.glosarioDeFilas(Tabla.leerTexto(pegado)) : (delArchivo || []);
    $('estado-glosario').textContent = g.length ? 'Glosario cargado: ' + g.length + ' términos.' : (pegado ? 'No reconozco la tabla. Necesito al menos dos columnas: Inglés y Español.' : 'Sin glosario cargado.');
    return g;
  }
  function visibles() {
    return res.hallazgos.filter(function (h) { return !ignorados[h.id + '|' + h.frag] && !ignorados['regla|' + h.id]; });
  }
  function revisar() {
    texto = $('texto').value.replace(/\r\n?/g, '\n');
    var g = glosario();
    if (!texto.trim()) {
      $('resultados').hidden = false; $('resumen').textContent = 'Pega primero el texto en español.';
      $('detalle').textContent = ''; $('salida').hidden = true; $('lista').textContent = ''; res = null; return;
    }
    res = Calcos.analizar(texto, { original: $('original').value, decimal: $('decimal').value, glosario: g });
    $('resultados').hidden = false; $('salida').hidden = false;
    pintar();
  }
  function pintar() {
    var v = visibles();
    var ne = v.filter(function (h) { return h.nivel === 'error'; }).length, nr = v.length - ne;
    $('resumen').textContent = ne + (ne === 1 ? ' error seguro · ' : ' errores seguros · ') + nr + ' por revisar';
    $('detalle').textContent = res.palabras + ' palabras' + ($('original').value.trim() ? ' · comparado con el original' : '') + '. Toca una marca para ver su explicación.';
    var lista = v.filter(function (h) { return filtro === 'todo' || h.nivel === filtro; });
    pintarTexto(lista);
    var caja = $('lista'); caja.textContent = '';
    if (!lista.length) caja.appendChild(crear('p', 'tenue', 'No hay avisos en esta vista. Eso no garantiza que el texto esté correcto.'));
    lista.forEach(function (h, n) {
      var d = crear('div', 'tarjeta h ' + h.nivel); d.id = 'h' + n;
      var cab = crear('p'); cab.appendChild(crear('strong', h.nivel === 'error' ? 'mal' : '', (h.nivel === 'error' ? 'Error seguro' : 'Revisar') + ' · ' + h.cat)); d.appendChild(cab);
      if (h.frag) { var f = crear('p'); f.appendChild(crear('code', '', h.frag.length > 140 ? h.frag.slice(0, 137) + '…' : h.frag)); d.appendChild(f); }
      d.appendChild(crear('p', '', h.regla));
      if (h.alt) d.appendChild(crear('p', '', '→ ' + h.alt));
      var mini = crear('div', 'mini');
      if (h.ini >= 0) mini.appendChild(boton('Ver en el texto', function () { foco(n); }));
      mini.appendChild(boton('Ignorar', function () { ignorados[h.id + '|' + h.frag] = 1; $('restaurar').hidden = false; pintar(); }));
      mini.appendChild(boton('Ignorar esta regla', function () { ignorados['regla|' + h.id] = 1; $('restaurar').hidden = false; pintar(); }));
      if (h.fuente) { var a = crear('a', 'pequeno', 'Fuente RAE'); a.href = h.fuente; a.target = '_blank'; a.rel = 'noopener'; mini.appendChild(a); }
      d.appendChild(mini); caja.appendChild(d);
    });
  }
  function boton(t, fn) { var b = crear('button', 'btn btn-secundario', t); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function pintarTexto(lista) {
    var cortes = [0, texto.length];
    lista.forEach(function (h) { if (h.ini >= 0) cortes.push(h.ini, h.fin); });
    cortes = cortes.sort(function (a, b) { return a - b; }).filter(function (x, i, a) { return !i || x !== a[i - 1]; });
    var caja = $('salida'); caja.textContent = '';
    for (var i = 0; i < cortes.length - 1; i++) {
      var a = cortes[i], b = cortes[i + 1], ids = [], err = false, corto = null, largo = Infinity;
      lista.forEach(function (h, n) {
        if (h.ini >= 0 && h.ini <= a && h.fin >= b) { ids.push(n); if (h.nivel === 'error') err = true; if (h.fin - h.ini < largo) { largo = h.fin - h.ini; corto = n; } }
      });
      var trozo = texto.slice(a, b);
      if (!ids.length) { caja.appendChild(document.createTextNode(trozo)); continue; }
      var m = crear('mark', err ? 'error' : 'revisar', trozo);
      m.dataset.ids = ' ' + ids.join(' ') + ' ';
      m.title = lista[corto].regla;
      (function (n) { m.addEventListener('click', function () { var d = $('h' + n); d.scrollIntoView({ block: 'center' }); }); })(corto);
      caja.appendChild(m);
    }
  }
  function foco(n) {
    var marcas = $('salida').querySelectorAll('mark'), primera = null;
    Array.prototype.forEach.call(marcas, function (m) {
      var si = m.dataset.ids.indexOf(' ' + n + ' ') > -1;
      m.classList.toggle('foco', si);
      if (si && !primera) primera = m;
    });
    if (primera) primera.scrollIntoView({ block: 'center' });
  }

  $('revisar').addEventListener('click', function () { revisar(); if (res) $('resumen').scrollIntoView({ block: 'start' }); });
  $('ejemplo').addEventListener('click', function () {
    $('texto').value = EJ_ES; $('original').value = EJ_EN; $('decimal').value = 'coma'; $('det-original').open = true;
    ignorados = {}; $('restaurar').hidden = true; revisar(); $('resumen').scrollIntoView({ block: 'start' });
  });
  $('limpiar').addEventListener('click', function () {
    ['texto', 'original', 'glosario', 'archivo'].forEach(function (i) { $(i).value = ''; });
    delArchivo = null; res = null; ignorados = {}; $('restaurar').hidden = true; $('resultados').hidden = true; $('salida').textContent = ''; $('lista').textContent = ''; glosario();
  });
  $('restaurar').addEventListener('click', function () { ignorados = {}; this.hidden = true; if (res) pintar(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-f]'), function (b) {
    b.addEventListener('click', function () {
      filtro = b.dataset.f;
      Array.prototype.forEach.call(document.querySelectorAll('[data-f]'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      if (res) pintar();
    });
  });
  $('archivo').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    $('estado-glosario').textContent = 'Leyendo…';
    Tabla.leerArchivo(f).then(function (hojas) {
      var h = hojas.filter(function (x) { return /glosario/i.test(x.nombre); })[0] || hojas[0];
      delArchivo = Calcos.glosarioDeFilas(h.filas); $('glosario').value = ''; glosario();
      if (!delArchivo.length) $('estado-glosario').textContent = 'No encontré las columnas Inglés y Español en ese archivo.';
    }).catch(function () { delArchivo = null; $('estado-glosario').textContent = 'No pude leer ese archivo. Guárdalo como .xlsx o .csv.'; });
  });
  $('csv').addEventListener('click', function () {
    if (!res) return;
    var filas = [['N.º', 'Nivel', 'Categoría', 'Línea', 'Fragmento', 'Contexto', 'Explicación', 'Alternativa']];
    // Un apóstrofo delante evita que la hoja de cálculo tome el texto como fórmula.
    function seguro(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }
    visibles().forEach(function (h, i) {
      var linea = h.ini < 0 ? '' : texto.slice(0, h.ini).split('\n').length;
      var ctx = h.ini < 0 ? '' : texto.slice(Math.max(0, h.ini - 30), h.fin + 30).replace(/\n/g, ' ');
      filas.push([i + 1, h.nivel === 'error' ? 'Error seguro' : 'Revisar', h.cat, linea, seguro(h.frag), seguro(ctx), h.regla, seguro(h.alt)]);
    });
    Tabla.descargarCSV('informe-calcos.csv', filas, ';');
  });

  window.__autoprueba = function () {
    var fallos = [];
    function ids(t, o) { return Calcos.analizar(t, o).hallazgos.map(function (h) { return h.id; }); }
    function caso(n, cond) { if (!cond) fallos.push(n); }
    var a = ids('Esto no hace sentido. El evento tomará lugar el 4 de Julio.');
    caso('calcos', a.join() === 'hacer-sentido,tomar-lugar,mayus-fecha');
    var b = Calcos.analizar('El costo es de 1,250.50 dólares y sube 5% al año.');
    caso('millar y porcentaje', b.errores === 1 && b.revisar === 1);
    var c = ids('Instale 12 pernos.', { original: 'Install 14 bolts.' });
    caso('cifras', c.length === 2 && c[0].indexOf('cifra-falta') === 0 && c[1].indexOf('cifra-sobra') === 0);
    caso('texto limpio', ids('Lávese las manos antes de abrir la tapa. La bomba admite hasta 6,5 bar.').length === 0);
    var g = Calcos.glosarioDeFilas([['Inglés', 'Español', 'Evitar'], ['curb', 'bordillo', 'curva']]);
    caso('glosario', ids('Pinte la curva.', { glosario: g }).join() === 'glosario-curb');
    var f = Calcos.analizar('Actualmente no se usa.', { original: 'It is actually not used.' });
    caso('falso amigo confirmado', f.errores === 1);
    var g2 = Calcos.glosarioDeFilas([['N.º', 'Área', 'Inglés', 'Español', 'Evitar'], ['1', 'Obra', 'spare parts', 'repuestos', 'partes de sobra']]);
    caso('glosario con otras columnas', g2.length === 1 && g2[0].en === 'spare parts' && g2[0].es[0] === 'repuestos');
    return { ok: !fallos.length, detalle: fallos.length ? 'fallan: ' + fallos.join(', ') : '7 casos correctos' };
  };
})();
