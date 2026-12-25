(function () {
  'use strict';
  var CLAVE = 'materiales-por-ambiente-v1', M = window.Motor, f = M.f;
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texto') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  function vacio(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  var TIPOS = { cuarto: 'Cuarto', muro: 'Muro suelto', superficie: 'Piso o losa' };
  function nuevo(tipo, n) {
    var a = { tipo: tipo, nombre: TIPOS[tipo] + ' ' + n, veces: '1', largo: '', ancho: '', alto: '2,5', compartido: '', espContra: '6', espLosa: '12', altoCer: '1,8', losa: '', hace: {}, vanos: [] };
    if (tipo === 'cuarto') a.hace = { paredes: true, enlInt: true, pinInt: true, contrapiso: true, cerPiso: true };
    if (tipo === 'muro') { a.hace = { paredes: true }; a.carasEnl = '2'; a.carasPin = '2'; }
    if (tipo === 'superficie') a.hace = { contrapiso: true };
    return a;
  }
  function ejemplo() {
    var d = nuevo('cuarto', 1), b = nuevo('cuarto', 2), c = nuevo('muro', 3);
    d.nombre = 'Dormitorio'; d.largo = '3,5'; d.ancho = '3';
    d.vanos = [{ n: '1', ancho: '0,9', alto: '2,1', antepecho: '0' }, { n: '1', ancho: '1,5', alto: '1,2', antepecho: '0,9' }];
    b.nombre = 'Baño'; b.largo = '2'; b.ancho = '1,5'; b.compartido = '1,5'; b.hace = { paredes: true, enlInt: true, contrapiso: true, cerPiso: true, cerPared: true, cieloEnl: true, cieloPin: true };
    b.vanos = [{ n: '1', ancho: '0,7', alto: '2,1', antepecho: '0' }, { n: '1', ancho: '0,6', alto: '0,4', antepecho: '1,8' }];
    c.nombre = 'Muro de patio'; c.largo = '6'; c.alto = '2'; c.carasPin = '0';
    return { nombre: 'Ejemplo: dormitorio, baño y muro', ambientes: [d, b, c], params: {}, precios: {} };
  }
  function limpio(x) {
    if (!x || !Array.isArray(x.ambientes)) return null;
    x.params = x.params || {}; x.precios = x.precios || {}; x.nombre = String(x.nombre || '');
    x.ambientes = x.ambientes.filter(function (a) { return a && TIPOS[a.tipo]; });
    x.ambientes.forEach(function (a) { a.hace = a.hace || {}; a.vanos = Array.isArray(a.vanos) ? a.vanos : []; });
    return x;
  }
  var proy = null;
  try { proy = limpio(JSON.parse(localStorage.getItem(CLAVE))); } catch (e) { proy = null; }
  if (!proy) proy = { nombre: '', ambientes: [nuevo('cuarto', 1)], params: {}, precios: {} };
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(proy)); } catch (e) { $('estado').textContent = 'Este navegador no deja guardar: descarga un respaldo.'; } }

  function campo(etq, obj, clave, extra) {
    var i = el('input', { type: 'text', inputmode: extra === 'texto' ? 'text' : 'decimal', value: obj[clave] == null ? '' : obj[clave], autocomplete: 'off' });
    i.addEventListener('input', function () { obj[clave] = i.value; actualizar(); });
    return el('div', { class: 'campo' }, [el('label', {}, [etq, i])]);
  }
  function marca(etq, obj, clave) {
    var i = el('input', { type: 'checkbox' });
    i.checked = !!obj[clave];
    i.addEventListener('change', function () { obj[clave] = i.checked; pintarAmbientes(); actualizar(); });
    return el('label', { class: 'marca' }, [i, ' ' + etq]);
  }
  function selector(etq, obj, clave, opciones) {
    var s = el('select', {}, opciones.map(function (o) { return el('option', { value: o[0], texto: o[1] }); }));
    s.value = obj[clave] || opciones[0][0];
    s.addEventListener('change', function () { obj[clave] = s.value; pintarAmbientes(); actualizar(); });
    return el('div', { class: 'campo' }, [el('label', {}, [etq, s])]);
  }

  function pintarAmbientes() {
    var caja = $('ambientes'); vacio(caja);
    proy.ambientes.forEach(function (a, i) {
      var t = el('div', { class: 'tarjeta ambiente' });
      var nombre = el('input', { type: 'text', class: 'nombre', value: a.nombre, 'aria-label': 'Nombre del ambiente' });
      nombre.addEventListener('input', function () { a.nombre = nombre.value; actualizar(); });
      t.appendChild(el('div', { class: 'cabeza' }, [el('span', { class: 'etiqueta', texto: TIPOS[a.tipo] }), nombre,
        el('button', { type: 'button', class: 'mini', texto: 'Duplicar', onclick: function () { var c = JSON.parse(JSON.stringify(a)); c.nombre += ' (copia)'; proy.ambientes.splice(i + 1, 0, c); pintarAmbientes(); actualizar(); } }),
        el('button', { type: 'button', class: 'mini', texto: 'Quitar', onclick: function () { if (!confirm('¿Quitar «' + a.nombre + '»?')) return; proy.ambientes.splice(i, 1); pintarAmbientes(); actualizar(); } })]));
      var medidas = [campo('Largo (m)', a, 'largo')];
      if (a.tipo !== 'muro') medidas.push(campo('Ancho (m)', a, 'ancho'));
      if (a.tipo !== 'superficie') medidas.push(campo('Alto pared (m)', a, 'alto'));
      medidas.push(campo('Veces igual', a, 'veces'));
      t.appendChild(el('div', { class: 'medidas' }, medidas));
      var h = a.hace, marcas = [];
      if (a.tipo === 'cuarto') marcas = [['Levantar paredes', 'paredes'], ['Enlucir por dentro', 'enlInt'], ['Enlucir por fuera', 'enlExt'], ['Pintar por dentro', 'pinInt'], ['Pintar por fuera', 'pinExt'], ['Cerámica en paredes', 'cerPared'], ['Contrapiso', 'contrapiso'], ['Cerámica en piso', 'cerPiso'], ['Enlucir cielo raso', 'cieloEnl'], ['Pintar cielo raso', 'cieloPin']];
      else if (a.tipo === 'muro') marcas = [['Levantar el muro', 'paredes'], ['Cerámica en una cara', 'cerPared']];
      else marcas = [['Contrapiso', 'contrapiso'], ['Cerámica en piso', 'cerPiso'], ['Enlucir cielo raso', 'cieloEnl'], ['Pintar cielo raso', 'cieloPin']];
      t.appendChild(el('div', { class: 'marcas' }, marcas.map(function (m) { return marca(m[0], h, m[1]); })));
      var extras = [];
      if (a.tipo === 'cuarto' && (h.paredes || h.enlExt || h.pinExt)) extras.push(campo('Metros de pared ya contados en otro cuarto', a, 'compartido'));
      if (a.tipo === 'muro') {
        var op = [['0', 'Ninguna'], ['1', '1 cara'], ['2', '2 caras']];
        extras.push(selector('Caras a enlucir', a, 'carasEnl', op), selector('Caras a pintar', a, 'carasPin', op));
      }
      if (a.tipo !== 'muro') {
        if (h.contrapiso) extras.push(campo('Espesor contrapiso (cm)', a, 'espContra'));
        extras.push(selector('Losa o cubierta de hormigón', a, 'losa', [['', 'Sin losa'], ['maciza', 'Losa maciza'], ['alivianada', 'Losa alivianada']]));
        if (a.losa === 'maciza') extras.push(campo('Espesor losa (cm)', a, 'espLosa'));
      }
      if (a.tipo !== 'superficie' && h.cerPared) extras.push(campo('Alto de cerámica en pared (m)', a, 'altoCer'));
      if (extras.length) t.appendChild(el('div', { class: 'fila' }, extras));
      if (a.tipo !== 'superficie') {
        a.vanos.forEach(function (v, k) {
          t.appendChild(el('div', { class: 'vano' }, [campo('Cuántas', v, 'n'), campo('Ancho (m)', v, 'ancho'), campo('Alto (m)', v, 'alto'), campo('Desde el piso (m)', v, 'antepecho'),
            el('button', { type: 'button', class: 'mini', texto: '✕', 'aria-label': 'Quitar puerta o ventana', onclick: function () { a.vanos.splice(k, 1); pintarAmbientes(); actualizar(); } })]));
        });
        t.appendChild(el('div', { class: 'botones' }, [
          el('button', { type: 'button', class: 'mini', texto: '+ Puerta', onclick: function () { a.vanos.push({ n: '1', ancho: '0,9', alto: '2,1', antepecho: '0' }); pintarAmbientes(); actualizar(); } }),
          el('button', { type: 'button', class: 'mini', texto: '+ Ventana', onclick: function () { a.vanos.push({ n: '1', ancho: '1,2', alto: '1,1', antepecho: '1' }); pintarAmbientes(); actualizar(); } })]));
      }
      t.appendChild(el('p', { class: 'pequeno mal', id: 'aviso-' + i }));
      caja.appendChild(t);
    });
    if (!proy.ambientes.length) caja.appendChild(el('p', { class: 'tenue', texto: 'Agrega un cuarto, un muro o un piso para empezar.' }));
  }

  var ultimo = null;
  function actualizar() {
    var r = M.calcular(proy); ultimo = r; guardar();
    r.ambientes.forEach(function (x, i) { var p = $('aviso-' + i); if (p) p.textContent = x.avisos.join(' '); });
    $('avisos').textContent = r.avisos.join(' ');
    var cuerpo = $('lista-cuerpo'); vacio(cuerpo);
    r.lista.forEach(function (m) {
      var precio = el('input', { type: 'text', inputmode: 'decimal', class: 'precio-u', value: proy.precios[m.id] || '', 'aria-label': 'Precio por ' + m.unidad, placeholder: 'opcional' });
      precio.addEventListener('input', function () { proy.precios[m.id] = precio.value; guardar(); totales(); });
      cuerpo.appendChild(el('tr', {}, [
        el('td', {}, [el('strong', { texto: m.nombre }), el('br'), el('span', { class: 'pequeno tenue', texto: 'cálculo: ' + f(m.exacto) + ' ' + m.base })]),
        el('td', { class: 'num' }, [el('span', { class: 'cant', texto: f(m.comprar) }), el('br'), el('span', { class: 'pequeno', texto: m.unidad })]),
        el('td', { class: 'num col-precio' }, [precio]),
        el('td', { class: 'num col-precio', id: 'sub-' + m.id })]));
    });
    if (!r.lista.length) cuerpo.appendChild(el('tr', {}, [el('td', { colspan: '4', class: 'tenue', texto: 'Escribe las medidas (o carga el ejemplo) y aquí aparece la lista.' })]));
    totales();
    var det = $('formulas'); vacio(det);
    r.ambientes.forEach(function (x, i) {
      if (!x.lineas.length) return;
      det.appendChild(el('h3', { texto: proy.ambientes[i].nombre }));
      det.appendChild(el('ul', { class: 'formulas' }, x.lineas.map(function (l) { return el('li', {}, [el('strong', { texto: l.titulo + ': ' }), l.formula]); })));
    });
  }
  function totales() {
    var total = 0, con = 0, faltan = [], raros = [];
    ultimo.lista.forEach(function (m) {
      var s = proy.precios[m.id] || '', v = M.leer(s), celda = $('sub-' + m.id);
      if (s.trim() === '' || isNaN(v)) { celda.textContent = s.trim() === '' ? '' : 'no es número'; faltan.push(m.nombre); return; }
      if (/^\s*\d{1,3}[.,]\d{3}\s*$/.test(s)) raros.push(m.nombre + ': «' + s.trim() + '» se leyó como ' + f(v, 3));
      var sub = v * m.comprar; total += sub; con++; celda.textContent = sub.toFixed(2).replace('.', ',');
    });
    $('total').textContent = con ? 'Total' + (faltan.length ? ' parcial' : '') + ': ' + total.toFixed(2).replace('.', ',') : '';
    $('total-nota').textContent = con && faltan.length ? 'Sin precio: ' + faltan.join(', ') + '.' : '';
    $('raros').textContent = raros.length ? 'Ojo, la coma y el punto son decimales. ' + raros.join('; ') + '. Para mil, escribe 1000.' : '';
  }

  function filasLista() {
    var filas = [['Material', 'Cantidad a comprar', 'Unidad de compra', 'Precio unitario', 'Subtotal']];
    ultimo.lista.forEach(function (m) {
      var v = M.leer(proy.precios[m.id]);
      filas.push([m.nombre, m.comprar, m.unidad, v > 0 ? v : '', v > 0 ? Math.round(v * m.comprar * 100) / 100 : '']);
    });
    return filas;
  }
  function textoProveedor() {
    return 'Lista de materiales' + (proy.nombre ? ' · ' + proy.nombre : '') + '\n' + ultimo.lista.map(function (m) {
      return '- ' + m.nombre + ': ' + f(m.comprar) + (m.unidad === 'm³' ? ' m³' : ' × ' + m.unidad);
    }).join('\n') + '\nPor favor, cotizar precio y disponibilidad.';
  }
  function decir(t) { $('estado').textContent = t; }
  function hayLista() { if (ultimo.lista.length) return true; decir('Todavía no hay lista: completa las medidas.'); return false; }

  var AJUSTES = [
    ['Bloque o ladrillo y presentaciones de compra', [['bloqueL', 'Bloque: largo (cm)'], ['bloqueH', 'Bloque: alto (cm)'], ['bloqueE', 'Bloque: espesor de pared (cm)'], ['junta', 'Junta de mortero (cm)'], ['sacoCemento', 'Saco de cemento (kg)'], ['pasoArena', 'Arena: se vende de a (m³)'], ['pasoRipio', 'Ripio: se vende de a (m³)'], ['cajaPiso', 'Caja cerámica piso (m²)'], ['cajaPared', 'Caja cerámica pared (m²)'], ['sacoAdhesivo', 'Saco de adhesivo (kg)'], ['fundaPorcelana', 'Funda de porcelana (kg)'], ['envasePintura', 'Envase de pintura (galones)']]],
    ['Dosificaciones y rendimientos', [['pegaArena', 'Pega: partes de arena por 1 de cemento'], ['enlArena', 'Enlucido: partes de arena'], ['enlEsp', 'Espesor de enlucido (cm)'], ['contraArena', 'Contrapiso: arena'], ['contraRipio', 'Contrapiso: ripio'], ['losaArena', 'Losa: arena'], ['losaRipio', 'Losa: ripio'], ['fvMortero', 'Factor de volumen seco, mortero'], ['fvHormigon', 'Factor de volumen seco, hormigón'], ['densCemento', 'Peso del cemento suelto (kg/m³)'], ['adhesivoM2', 'Adhesivo (kg por m²)'], ['porcelanaM2', 'Porcelana (kg por m²)'], ['rendPintura', 'Pintura: m² por galón y por mano'], ['manos', 'Manos de pintura']]],
    ['Desperdicio (%)', [['despBloque', 'Bloques'], ['despPega', 'Mortero de pega'], ['despEnlucido', 'Enlucido'], ['despHormigon', 'Hormigón'], ['despCeramica', 'Cerámica'], ['despPintura', 'Pintura']]],
    ['Losa alivianada', [['alivH', 'Espesor total (cm)'], ['alivHBloque', 'Alto del bloque (cm)'], ['alivCaseton', 'Lado del casetón (cm)'], ['alivNervio', 'Ancho del nervio (cm)'], ['alivPorCaseton', 'Bloques por casetón']]]
  ];
  function pintarAjustes() {
    var caja = $('ajustes'); vacio(caja);
    AJUSTES.forEach(function (g) {
      caja.appendChild(el('h3', { texto: g[0] }));
      caja.appendChild(el('div', { class: 'fila' }, g[1].map(function (c) {
        var i = el('input', { type: 'text', inputmode: 'decimal', 'data-ajuste': c[0], value: proy.params[c[0]] !== undefined ? proy.params[c[0]] : f(M.BASE[c[0]], 3) });
        i.addEventListener('input', function () { proy.params[c[0]] = i.value; actualizar(); });
        return el('div', { class: 'campo' }, [el('label', {}, [c[1], i])]);
      })));
    });
  }
  function cargar(p) { proy = p; $('nombre-proyecto').value = proy.nombre; pintarAmbientes(); pintarAjustes(); actualizar(); }

  $('nombre-proyecto').addEventListener('input', function () { proy.nombre = this.value; guardar(); });
  Object.keys(TIPOS).forEach(function (t) {
    $('mas-' + t).addEventListener('click', function () { proy.ambientes.push(nuevo(t, proy.ambientes.length + 1)); pintarAmbientes(); actualizar(); $('ambientes').lastChild.scrollIntoView({ block: 'nearest' }); });
  });
  function tieneDatos() { return proy.ambientes.some(function (a) { return a.largo || a.ancho; }); }
  $('ejemplo').addEventListener('click', function () {
    if (tieneDatos() && proy.nombre.indexOf('Ejemplo') !== 0 && !confirm('El ejemplo reemplaza tu proyecto. ¿Continuar?')) return;
    cargar(ejemplo()); $('lista').scrollIntoView({ behavior: 'smooth' });
  });
  $('vaciar').addEventListener('click', function () { if (confirm('¿Borrar todos los ambientes? Los ajustes y precios se conservan.')) cargar({ nombre: '', ambientes: [nuevo('cuarto', 1)], params: proy.params, precios: proy.precios }); });
  $('restablecer').addEventListener('click', function () { proy.params = {}; pintarAjustes(); actualizar(); });
  $('imprimir').addEventListener('click', function () { if (hayLista()) window.print(); });
  $('copiar').addEventListener('click', function () {
    if (!hayLista()) return;
    var t = textoProveedor(), caja = $('texto-copia');
    function aMano() { caja.hidden = false; caja.value = t; caja.select(); decir('Copia el texto seleccionado.'); }
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { decir('Lista copiada, sin precios. Pégala en tu mensaje.'); }, aMano); else aMano();
  });
  $('whatsapp').addEventListener('click', function () { if (hayLista()) window.open('https://wa.me/?text=' + encodeURIComponent(textoProveedor()), '_blank', 'noopener'); });
  $('xlsx').addEventListener('click', function () { if (hayLista()) window.Tabla.descargarXLSX('lista-materiales.xlsx', [{ nombre: 'Lista de compra', filas: filasLista(), anchos: [34, 20, 28, 16, 14] }]); });
  $('respaldo').addEventListener('click', function () {
    var a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(proy)], { type: 'application/json' })), download: 'respaldo-materiales.json' });
    document.body.appendChild(a); a.click(); a.remove(); decir('Respaldo descargado.');
  });
  $('restaurar').addEventListener('change', function () {
    var file = this.files[0], input = this; if (!file) return;
    var l = new FileReader();
    l.onload = function () {
      var p = null; try { p = limpio(JSON.parse(l.result)); } catch (e) { p = null; }
      if (p) { cargar(p); decir('Proyecto restaurado.'); } else decir('Ese archivo no es un respaldo de esta herramienta.');
      input.value = '';
    };
    l.readAsText(file);
  });
  cargar(proy);

  // Casos calculados a mano, con los valores iniciales.
  window.__autoprueba = function () {
    var fallos = [], n = 0;
    function cerca(nombre, x, y) { n++; if (!(Math.abs(x - y) < 0.001)) fallos.push(nombre + ': ' + x + ' en vez de ' + y); }
    function r(a, params) { return M.calcular({ ambientes: [a], params: params || {} }); }
    // Muro 4 x 2,5 = 10 m²; 10 / (0,415 x 0,215) = 112,0762 bloques
    var muro = { tipo: 'muro', largo: '4', alto: '2,5', hace: { paredes: true }, carasEnl: '0', carasPin: '0' };
    var x = r(muro, { despBloque: '0' });
    cerca('bloques', x.tot.bloque, 112.0762); cerca('bloques a comprar', x.lista.filter(function (m) { return m.id === 'bloque'; })[0].comprar, 113);
    // Contrapiso 3 x 4 x 0,06 = 0,72 m³; x 1,52 / 7 x 1440 = 225,1131 kg = 4,5 sacos -> 5
    var piso = { tipo: 'superficie', largo: '3', ancho: '4', espContra: '6', hace: { contrapiso: true } };
    x = r(piso, { despHormigon: '0' });
    cerca('cemento', x.tot.cemento, 225.1337); cerca('ripio', x.tot.ripio, 0.625371); cerca('sacos', x.lista[0].comprar, 5); cerca('arena a comprar', x.lista[1].comprar, 0.5);
    // Cerámica 12 m² + 10 % = 13,2 m²; / 1,44 = 9,17 -> 10 cajas
    x = r({ tipo: 'superficie', largo: '3', ancho: '4', hace: { cerPiso: true } });
    cerca('cajas', x.lista[0].comprar, 10);
    // Pintura: (10 - 0,9 x 2,1) x 2 manos / 35 = 0,463429 gal
    x = r({ tipo: 'muro', largo: '4', alto: '2,5', hace: {}, carasEnl: '0', carasPin: '1', vanos: [{ n: '1', ancho: '0,9', alto: '2,1', antepecho: '0' }] }, { despPintura: '0' });
    cerca('pintura', x.tot.pintura, 0.463429);
    // Cerámica de pared a 1,8 m: 4 x 1,8 = 7,2; ventana 1,5 desde 1,0 resta 1,5 x 0,8 = 1,2
    x = r({ tipo: 'muro', largo: '4', alto: '2,5', altoCer: '1,8', hace: { cerPared: true }, carasEnl: '0', carasPin: '0', vanos: [{ n: '1', ancho: '1,5', alto: '1', antepecho: '1' }] }, { despCeramica: '0' });
    cerca('cerámica pared', x.tot.cerPared, 6);
    // Losa alivianada 1 m²: 0,20 - 4 x 0,16 x 0,15 = 0,104 m³; 8 bloques
    x = r({ tipo: 'superficie', largo: '1', ancho: '1', hace: {}, losa: 'alivianada' }, { despHormigon: '0', despBloque: '0' });
    cerca('bloques losa', x.tot.bloqueLosa, 8); cerca('cemento losa', x.tot.cemento, 0.104 * 1.52 / 6 * 1440);
    // Dos cuartos iguales se suman y se redondea una sola vez: 2 x 4,5019 sacos -> 9 (no 10)
    x = M.calcular({ ambientes: [piso, piso], params: { despHormigon: '0', sacoCemento: '50,1' } });
    cerca('suma antes de redondear', x.lista[0].comprar, 9);
    n++; if (!isNaN(M.leer('1.234,5')) || M.leer('3,5') !== 3.5) fallos.push('lectura de números');
    return { ok: !fallos.length, detalle: fallos.length ? fallos.join('; ') : n + ' comprobaciones correctas' };
  };
})();
