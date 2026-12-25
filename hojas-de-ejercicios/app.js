/* Interfaz: lee el formulario, muestra las hojas, imprime, descarga y guarda en este equipo. */
(function () {
  'use strict';
  var M = window.Motor, CLAVE = 'hojas086';
  function $(id) { return document.getElementById(id); }
  var CAMPOS = ['texto', 'curso', 'titulo', 'enlace', 'instrucciones'];
  var CASILLAS = ['nombre', 'h-Original', 'h-A', 'h-B', 'h-claves'];
  var logo = null, semilla = 1, hojas = [], reloj = null;

  var EJEMPLO = [
    '¿Qué función suma un rango de celdas en Excel?', 'a) PROMEDIO', '*b) SUMA', 'c) CONTAR', 'd) MAX', '',
    '¿Qué referencia no cambia al copiar la fórmula a otra celda?', '*a) $A$1', 'b) A1', 'c) A$1', '',
    'Para pedirle a un asistente de IA un resultado útil, ¿qué conviene incluir?', 'a) Solo una palabra clave', '*b) Contexto, tarea y formato esperado', 'c) El mayor número posible de signos de exclamación', '',
    'Una tabla dinámica permite resumir datos sin escribir fórmulas. (V)',
    'El margen de ganancia y el precio de venta son lo mismo. (F)',
    'Un asistente de IA puede dar datos falsos con tono seguro. (V)', '',
    'El atajo para copiar en Windows es [Ctrl+C].',
    'En Excel, toda fórmula empieza con el signo [igual].', '',
    'Unir:', 'Cliente ideal = Persona a la que mejor le sirve tu oferta', 'Propuesta de valor = Por qué elegirte a ti', 'Embudo de ventas = Pasos desde que te conocen hasta que compran', 'Costo fijo = Gasto que no depende de cuánto vendes', '',
    'Escribe una pregunta que le harías a un cliente antes de cotizar.', 'Respuesta: Respuesta abierta. Vale si pregunta por el alcance, el plazo o el resultado esperado.'
  ].join('\n');

  function config() {
    return { curso: $('curso').value.trim(), titulo: $('titulo').value.trim(), enlace: $('enlace').value.trim(), instrucciones: $('instrucciones').value.trim(), nombre: $('nombre').checked, logo: logo };
  }
  function elegidas() { return hojas.filter(function (h) { return $('h-' + h.nombre).checked; }); }
  function listas(clave) { var c = config(); return elegidas().map(function (h) { return M.bloques(h, c, clave); }); }

  function guardar() {
    var d = { v: 1, semilla: semilla, logo: logo };
    CAMPOS.forEach(function (i) { d[i] = $(i).value; });
    CASILLAS.forEach(function (i) { d[i] = $(i).checked; });
    try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio o bloqueado: se sigue sin guardar */ }
    return d;
  }
  function poner(d) {
    CAMPOS.forEach(function (i) { if (typeof d[i] === 'string') $(i).value = d[i]; });
    CASILLAS.forEach(function (i) { if (typeof d[i] === 'boolean') $(i).checked = d[i]; });
    semilla = +d.semilla || 1;
    logo = d.logo && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(d.logo.url) && d.logo.w > 0 && d.logo.h > 0 ? { url: d.logo.url, w: +d.logo.w, h: +d.logo.h } : null;
    $('quitar-logo').hidden = !logo;
  }

  function pintar() {
    var r = M.analizar($('texto').value), n = r.preguntas.length;
    var cuenta = {};
    r.preguntas.forEach(function (p) { cuenta[p.tipo] = (cuenta[p.tipo] || 0) + 1; });
    $('resumen').textContent = n ? n + (n === 1 ? ' pregunta: ' : ' preguntas: ') + Object.keys(cuenta).map(function (k) { return cuenta[k] + ' de ' + M.TIPOS[k].toLowerCase(); }).join(', ') + '.' : 'Aún no hay preguntas. Pégalas arriba o toca «Ver un ejemplo».';
    var avisos = r.avisos.slice();
    if (n > 0 && n < 4) avisos.push('Con tan pocas preguntas las versiones A y B pueden parecerse mucho.');
    $('avisos').innerHTML = avisos.map(function (a) { return '<li>' + M.esc(a) + '</li>'; }).join('');
    $('avisos').hidden = !avisos.length;
    $('lectura').hidden = !n;
    $('lectura-lista').innerHTML = r.preguntas.map(function (p) { return '<li><b>' + M.TIPOS[p.tipo] + '</b>: ' + M.esc(p.tipo === 'unir' ? p.izq + ' = ' + p.der : p.texto) + '</li>'; }).join('');
    hojas = n ? M.armar(r.preguntas, semilla) : [];
    var html = '';
    listas(false).forEach(function (b) { html += M.aHTML(b); });
    if ($('h-claves').checked) listas(true).forEach(function (b) { html += M.aHTML(b); });
    $('salida').innerHTML = html;
    $('impresion').innerHTML = html;
    document.body.classList.toggle('hay-hojas', !!html);
    var sin = !elegidas().length;
    $('imprimir').disabled = !html;
    $('docx-hojas').disabled = sin;
    $('docx-claves').disabled = sin;
    $('resultado-zona').hidden = !n;
  }
  function cambiar() { clearTimeout(reloj); reloj = setTimeout(function () { pintar(); guardar(); }, 250); }
  function ya() { clearTimeout(reloj); pintar(); guardar(); }

  function descargar(nombre, datos, tipo) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([datos], { type: tipo }));
    a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function base() { return ($('titulo').value.trim() || 'hoja').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'hoja'; }
  var DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  CAMPOS.concat(CASILLAS).forEach(function (i) { $(i).addEventListener('input', cambiar); $(i).addEventListener('change', cambiar); });
  function usaEjemplo() {
    var previo = $('texto').value.trim();
    if (previo && previo !== EJEMPLO && !window.confirm('El ejemplo reemplaza las preguntas que tienes escritas. ¿Continuar?')) return;
    $('texto').value = EJEMPLO;
    if (!$('curso').value) $('curso').value = 'Curso de ejemplo: Excel, IA y negocio';
    if (!$('titulo').value) $('titulo').value = 'Repaso del módulo 1';
    ya();
    $('resumen').scrollIntoView({ block: 'nearest' });
  }
  $('ejemplo').addEventListener('click', usaEjemplo);
  $('vaciar').addEventListener('click', function () { if (!$('texto').value || window.confirm('¿Borrar las preguntas?')) { $('texto').value = ''; ya(); } });
  $('rebarajar').addEventListener('click', function () { semilla += 1; ya(); });
  $('imprimir').addEventListener('click', function () { ya(); window.print(); });
  $('docx-hojas').addEventListener('click', function () { ya(); descargar(base() + '-hojas.docx', M.aDocx(listas(false)), DOCX); });
  $('docx-claves').addEventListener('click', function () { ya(); descargar(base() + '-claves.docx', M.aDocx(listas(true)), DOCX); });

  $('archivo').addEventListener('change', function () {
    var f = this.files[0], input = this;
    if (!f) return;
    function listo(t) { $('texto').value = t; input.value = ''; ya(); }
    function mal(e) { input.value = ''; $('resumen').textContent = (e && e.message && e.message.length > 20) ? e.message : 'No pude leer ese archivo. Guárdalo como .xlsx, .csv o .txt e intenta otra vez.'; }
    if (/\.txt$/i.test(f.name)) { f.text().then(listo, mal); return; }
    window.Tabla.leerArchivo(f).then(function (hs) {
      if (!hs.length || !hs[0].filas.length) { mal(); return; }
      listo(hs[0].filas.map(function (fila) { return fila.map(function (c) { return String(c).replace(/[\t\r\n]+/g, ' ').replace(/^"/, '“'); }).join('\t') + '\t'; }).join('\n'));
    }, mal);
  });

  $('logo').addEventListener('change', function () {
    var f = this.files[0], input = this;
    if (!f) return;
    var url = URL.createObjectURL(f), img = new Image();
    img.onload = function () {
      var k = Math.min(1, 400 / Math.max(img.width || 400, img.height || 400)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.width || 400) * k)); c.height = Math.max(1, Math.round((img.height || 400) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      logo = { url: c.toDataURL('image/png'), w: c.width, h: c.height };
      URL.revokeObjectURL(url); input.value = ''; $('quitar-logo').hidden = false; ya();
    };
    img.onerror = function () { input.value = ''; window.alert('Ese archivo no es una imagen que pueda leer. Usa PNG o JPG.'); };
    img.src = url;
  });
  $('quitar-logo').addEventListener('click', function () { logo = null; this.hidden = true; ya(); });

  $('respaldo').addEventListener('click', function () { descargar(base() + '-respaldo.json', JSON.stringify(guardar()), 'application/json'); });
  $('restaurar').addEventListener('change', function () {
    var f = this.files[0], input = this;
    if (!f) return;
    f.text().then(function (t) {
      input.value = '';
      var d;
      try { d = JSON.parse(t); } catch (e) { d = null; }
      if (!d || typeof d.texto !== 'string') { window.alert('Ese archivo no es un respaldo de esta herramienta.'); return; }
      poner(d); ya();
    });
  });

  try { var previo = JSON.parse(localStorage.getItem(CLAVE)); if (previo) poner(previo); } catch (e) { /* respaldo dañado: empieza vacío */ }
  pintar();

  // Casos calculados a mano.
  window.__autoprueba = function () {
    var fallos = [];
    function ver(c, que) { if (!c) fallos.push(que); }
    var r = M.analizar('1. ¿2+2?\na) 3\n*b) 4\n\nEl agua hierve a 100 °C al nivel del mar. (V)\nLa capital de Francia es [París].\nHTML = Lenguaje de marcado\nCSS = Hojas de estilo');
    ver(r.preguntas.map(function (p) { return p.tipo; }).join() === 'om,vf,completar,unir,unir', 'tipos en texto');
    ver(r.preguntas[1].resp === 'V' && r.preguntas[2].resp === 'París' && r.avisos.length === 0, 'respuestas en texto');
    var t = M.analizar('Pregunta\tRespuesta\tOpción 2\tOpción 3\n¿Capital de Perú?\tLima\tQuito\tBogotá\nEl sol es una estrella.\tVerdadero\nRAM\tMemoria volátil\nSSD\tAlmacenamiento');
    ver(t.preguntas.map(function (p) { return p.tipo; }).join() === 'om,vf,unir,unir', 'tipos desde Excel');
    var h = M.armar(t.preguntas, 5);
    ver(h.length === 3 && h.every(function (x) { return / Lima$/.test(x.secciones[0].items[0].resp) && x.secciones[0].items[0].resp.charAt(0) === 'abc'[x.secciones[0].items[0].opciones.indexOf('Lima')]; }), 'clave de opción múltiple');
    ver(h.every(function (x) { var u = x.secciones[2]; return u.items.every(function (it) { var letra = it.resp.charAt(0); return u.derecha['ABCDEFGHIJ'.indexOf(letra)] === (it.texto === 'RAM' ? 'Memoria volátil' : 'Almacenamiento'); }); }), 'clave de unir');
    var v = M.armar(M.analizar('U? (V)\nD? (F)\nT? (V)\nC? (F)').preguntas, 1).map(function (x) { return x.secciones[0].items.map(function (i) { return i.texto; }).join(''); });
    ver(v[1] !== v[0] && v[2] !== v[0] && v[2] !== v[1] && v[1].split('').sort().join() === v[0].split('').sort().join(), 'versiones distintas');
    var q = M.analizar('¿Qué preguntas?\na) ¿Cuánto tienes?\n*b) ¿Qué necesitas?\n\n- El sol es una estrella. (V)\n- La luna es un planeta. (F)\nSi A1 = 5, calcula el doble.');
    ver(q.preguntas.map(function (p) { return p.tipo; }).join() === 'om,vf,vf,corta' && q.preguntas[0].ops.length === 2 && q.preguntas[3].texto === 'Si A1 = 5, calcula el doble.', 'opciones con signo de pregunta, guiones V/F y signo igual');
    var doc = M.aDocx([M.bloques(h[1], { titulo: 'x' }, false)]);
    ver(doc[0] === 80 && doc[1] === 75 && doc.length > 1500, 'docx');
    return { ok: !fallos.length, detalle: fallos.join('; ') || '9 comprobaciones correctas' };
  };
})();
