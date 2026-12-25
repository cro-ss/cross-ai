/* Interfaz del revisor. Todo ocurre en el navegador. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var EJEMPLO_TEXTO = [
    'El aprendizaje autónomo se relaciona con la planificación del estudio (Andrade y Molina, 2019). Quispe et al. (2021) encontraron que la retroalimentación temprana mejora la entrega de avances.',
    'Según Cevallos (2018), «la lectura académica se aprende cuando el docente la enseña de forma explícita y sostenida» (p. 34). En otra investigación se afirma que «el hábito de escribir cada día reduce la ansiedad ante la tesis» (Andrade y Molina, 2019).',
    'La motivación también influye (Ortega, 2017; Salcedo, 2020). La Organización Mundial de la Salud (OMS, 2022) advierte sobre el sedentarismo en universitarios. Otros datos apuntan en la misma dirección (Villacís, 2016).'
  ].join('\n');
  var EJEMPLO_REFS = [
    'Andrade, L., y Molina, P. (2019). Planificación del estudio universitario. Editorial Ejemplo.',
    'Cevallos, R. (2018). Leer en la universidad. Editorial Ejemplo.',
    'Organización Mundial de la Salud. (2022). Informe de ejemplo sobre actividad física. https://www.ejemplo.org/informe',
    'Ortega, M. (2015). Motivación y aula. Quito: Editorial Ejemplo.',
    'Quispe, J., Tapia, S. y Borja, K. (2021). Retroalimentación y avances de tesis. Revista de Ejemplo, 4(2), 10-22. https://doi.org/10.0000/ejemplo',
    'Zurita, F. (2014). Métodos de investigación. Editorial Ejemplo.',
    'Villacis, D. (2016). Hábitos de estudio. Editorial Ejemplo.'
  ].join('\n');

  // ---------------------------------------------------------------- leer .docx sin librerías
  async function parteZip(buf, nombre) {
    var v = new DataView(buf), u = new Uint8Array(buf), fin = -1, i;
    for (i = buf.byteLength - 22; i >= 0 && i > buf.byteLength - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error('zip');
    var n = v.getUint16(fin + 10, true), p = v.getUint32(fin + 16, true);
    for (i = 0; i < n; i++) {
      var metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), pos = v.getUint32(p + 42, true);
      var nom = new TextDecoder().decode(u.subarray(p + 46, p + 46 + ln));
      if (nom === nombre) {
        var ini = pos + 30 + v.getUint16(pos + 26, true) + v.getUint16(pos + 28, true), datos = u.subarray(ini, ini + tam);
        if (metodo === 0) return new TextDecoder().decode(datos);
        var flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(flujo).text();
      }
      p += 46 + ln + le + lc;
    }
    return null;
  }
  function parrafosDeXml(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', sal = [];
    Array.prototype.forEach.call(doc.getElementsByTagNameNS(W, 'p'), function (p) {
      var x, estilo = '';
      for (x = p.parentNode; x; x = x.parentNode) if (x.localName === 'Fallback') return;
      var st = p.getElementsByTagNameNS(W, 'pStyle')[0];
      if (st) estilo = st.getAttributeNS(W, 'val') || '';
      if (/^(TOC|TDC|Tabladeilustraciones|TableofFigures)/i.test(estilo)) return;
      var t = '';
      (function andar(nodo) {
        for (var h = nodo.firstElementChild; h; h = h.nextElementSibling) {
          var l = h.localName;
          if (l === 'p' || l === 'Fallback' || l === 'del' || l === 'moveFrom' || l === 'pPr' || l === 'rPr') continue;
          if (l === 't' && h.namespaceURI === W) t += h.textContent;
          else if (l === 'tab') t += ' ';
          else if (l === 'br' || l === 'cr') t += ' ';
          else if (l === 'noBreakHyphen') t += '-';
          else andar(h);
        }
      })(p);
      if (t.trim()) sal.push(t.trim());
    });
    return sal;
  }
  async function leerDocx(file) {
    var buf = await file.arrayBuffer(), cuerpo = await parteZip(buf, 'word/document.xml');
    if (!cuerpo) throw new Error('docx');
    var sep = Citas.separar(parrafosDeXml(cuerpo));
    var notas = await parteZip(buf, 'word/footnotes.xml');
    if (notas) { var n = parrafosDeXml(notas); if (n.length) sep.texto += '\n' + n.join('\n'); }
    return sep;
  }

  // ---------------------------------------------------------------- pintar
  function el(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
  function frase(o) {
    var p = el('p', 'frase');
    p.appendChild(document.createTextNode(o.antes));
    p.appendChild(el('mark', '', o.marca));
    p.appendChild(document.createTextNode(o.despues));
    return p;
  }
  function bloque(titulo, n, nota, clase) {
    var d = el('details', 'bloque ' + clase), s = el('summary');
    s.appendChild(el('span', 'num-b', String(n))); s.appendChild(document.createTextNode(' ' + titulo));
    d.appendChild(s);
    if (nota) d.appendChild(el('p', 'pequeno', nota));
    d.open = n > 0;
    return d;
  }
  function tarjetaCita(c) {
    var t = el('div', 'item');
    t.appendChild(el('strong', '', c.cita));
    t.appendChild(el('span', 'tenue pequeno', ' · párrafo ' + c.parrafo));
    if (c.motivo) t.appendChild(el('p', 'motivo', c.motivo));
    t.appendChild(frase(c.oracion));
    return t;
  }

  var ultimo = null;
  function pintar(r) {
    ultimo = r;
    var cont = $('salida'); cont.textContent = '';
    var falta = r.citas.filter(function (c) { return c.estado === 'falta'; });
    var anio = r.citas.filter(function (c) { return c.estado === 'anio'; });
    var dudas = r.citas.filter(function (c) { return c.estado === 'revisar'; });
    var secundarias = r.citas.filter(function (c) { return c.secundaria; });
    var sin = r.referencias.filter(function (x) { return x.uso === 'sin'; });
    var formaC = r.citas.filter(function (c) { return c.forma.length; });
    var formaR = r.referencias.filter(function (x) { return x.forma.length; });

    var resumen = el('div', 'tarjeta');
    resumen.appendChild(el('p', 'tenue pequeno', 'Se leyeron ' + r.referencias.length + ' referencias y ' + r.citas.length + ' citas en ' + r.parrafos + ' párrafos. Si esos números no cuadran con tu documento, revisa lo que pegaste.'));
    var rej = el('div', 'cifras');
    [[falta.length, 'citas sin referencia'], [sin.length, 'referencias sin citar'], [anio.length, 'con año distinto'], [formaC.length + formaR.length, 'avisos de forma'], [dudas.length + r.sinPagina.length, 'para revisar a mano']].forEach(function (x) {
      var d = el('div'); d.appendChild(el('span', 'resultado', String(x[0]))); d.appendChild(el('span', 'pequeno', x[1])); rej.appendChild(d);
    });
    resumen.appendChild(rej);
    if (!r.citas.length) resumen.appendChild(el('p', 'nota', 'No encontré citas de autor y año. Pega el texto con sus paréntesis, por ejemplo (Pérez, 2020).'));
    if (!r.referencias.length) resumen.appendChild(el('p', 'nota', 'Falta la lista de referencias: pégala en la segunda casilla, una por línea.'));
    if (r.numericas >= 3) resumen.appendChild(el('p', 'nota', 'Hay ' + r.numericas + ' marcas como [1]. APA 7 cita por autor y año: esta herramienta no cruza citas numéricas.'));
    var ac = el('div', 'acciones');
    [['Descargar informe (.xlsx)', function () { Tabla.descargarXLSX('informe_citas.xlsx', [{ nombre: 'Problemas', filas: filasInforme(r), anchos: [22, 34, 10, 60, 90] }]); }],
     ['Descargar .csv', function () { Tabla.descargarCSV('informe_citas.csv', filasInforme(r), ';'); }]].forEach(function (b) {
      var x = el('button', 'btn btn-secundario', b[0]); x.type = 'button'; x.addEventListener('click', b[1]); ac.appendChild(x);
    });
    resumen.appendChild(ac); cont.appendChild(resumen);

    var b1 = bloque('Citas que no están en la lista', falta.length, 'Agrega la referencia o corrige la cita.', 'rojo');
    falta.forEach(function (c) { b1.appendChild(tarjetaCita(c)); });
    var b2 = bloque('Referencias que nunca citas', sin.length, 'En APA 7 la lista solo lleva obras citadas. Cítala o bórrala.', 'rojo');
    sin.forEach(function (x) { var t = el('div', 'item'); t.appendChild(el('strong', '', x.etiqueta)); t.appendChild(el('p', 'frase', x.texto)); b2.appendChild(t); });
    var b3 = bloque('Años que no coinciden', anio.length, 'Abre la fuente y comprueba cuál es el año correcto.', 'rojo');
    anio.forEach(function (c) { b3.appendChild(tarjetaCita(c)); });
    var b4 = bloque('Para revisar a mano', dudas.length + r.sinPagina.length, 'No son errores seguros. Decide tú.', 'ambar');
    dudas.forEach(function (c) { b4.appendChild(tarjetaCita(c)); });
    r.sinPagina.forEach(function (s) { var t = el('div', 'item'); t.appendChild(el('strong', '', 'Cita textual sin página')); t.appendChild(el('span', 'tenue pequeno', ' · párrafo ' + s.parrafo)); t.appendChild(el('p', 'motivo', 'Una cita textual lleva página (p. 25) o número de párrafo.')); t.appendChild(frase(s.oracion)); b4.appendChild(t); });
    var b5 = bloque('Errores de forma frecuentes', formaC.length + formaR.length, 'Reglas generales de APA 7 en español. Si tu universidad pide otra cosa, manda su guía.', 'ambar');
    formaC.forEach(function (c) { var t = tarjetaCita({ cita: c.cita, parrafo: c.parrafo, oracion: c.oracion, motivo: c.forma.join(' ') }); b5.appendChild(t); });
    formaR.forEach(function (x) { var t = el('div', 'item'); t.appendChild(el('strong', '', 'Referencia ' + x.n + ': ' + x.etiqueta)); x.forma.forEach(function (f) { t.appendChild(el('p', 'motivo', f)); }); t.appendChild(el('p', 'frase', x.texto)); b5.appendChild(t); });
    [b1, b2, b3, b4, b5].forEach(function (b) { cont.appendChild(b); });

    if (secundarias.length) {
      var b6 = bloque('Fuentes secundarias (como se citó en)', secundarias.length, 'La obra original no va en la lista si no la leíste; la que leíste, sí.', '');
      b6.open = false;
      secundarias.forEach(function (c) { b6.appendChild(tarjetaCita({ cita: c.cita, parrafo: c.parrafo, oracion: c.oracion, motivo: '' })); });
      cont.appendChild(b6);
    }
    var v = el('details'); v.appendChild(el('summary', '', 'Comprobar cómo se leyó todo'));
    var caja = el('div'), caja2 = el('div'); v.appendChild(caja); v.appendChild(caja2); cont.appendChild(v);
    var ESTADO = { ok: 'En la lista', falta: 'No está', anio: 'Año distinto', revisar: 'Revisar' }, USO = { citada: 'Citada', posible: 'Posible, revisar', sin: 'Nunca citada' };
    if (r.referencias.length) Tabla.pintar(caja, [['#', 'Referencia leída como', 'Uso']].concat(r.referencias.map(function (x) { return [x.n, x.etiqueta, USO[x.uso]]; })), { max: 600 });
    if (r.citas.length) Tabla.pintar(caja2, [['Párrafo', 'Cita', 'Resultado']].concat(r.citas.map(function (c) { return [c.parrafo, c.cita, ESTADO[c.estado]]; })), { max: 1500 });
  }

  function filasInforme(r) {
    var f = [['Tipo', 'Cita o referencia', 'Párrafo', 'Detalle', 'Frase o referencia completa']];
    var T = { falta: 'Cita sin referencia', anio: 'Año distinto', revisar: 'Revisar a mano' };
    r.citas.forEach(function (c) {
      var o = c.oracion.antes + c.oracion.marca + c.oracion.despues;
      if (T[c.estado]) f.push([T[c.estado], c.cita, c.parrafo, c.motivo, o]);
      if (c.forma.length) f.push(['Forma (cita)', c.cita, c.parrafo, c.forma.join(' '), o]);
    });
    r.sinPagina.forEach(function (s) { f.push(['Revisar a mano', 'Cita textual sin página', s.parrafo, 'Agrega p. o párr.', s.oracion.antes + s.oracion.marca + s.oracion.despues]); });
    r.referencias.forEach(function (x) {
      if (x.uso === 'sin') f.push(['Referencia sin citar', x.etiqueta, '', 'No aparece citada en el texto.', x.texto]);
      if (x.forma.length) f.push(['Forma (referencia)', x.etiqueta, '', x.forma.join(' '), x.texto]);
    });
    return f;
  }

  function decir(t, mal) { $('estado').textContent = t; $('estado').className = 'pequeno ' + (mal ? 'mal' : 'tenue'); }
  function revisar() {
    var texto = $('texto').value, refs = $('refs').value;
    if (!refs.trim() && texto.trim()) {
      var s = Citas.separar(texto.split('\n'));
      if (s.encontrado) { $('texto').value = texto = s.texto; $('refs').value = refs = s.refs; }
    }
    if (!texto.trim() || !refs.trim()) { decir(!texto.trim() ? 'Falta el texto de tu tesis (primera casilla).' : 'Falta la lista de referencias (segunda casilla).', true); return; }
    try {
      pintar(Citas.analizar(texto, refs));
      decir('Listo. Mira el resultado abajo.');
      $('salida').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { decir('No pude analizar ese texto. Prueba por capítulos.', true); console.warn(e); }
  }
  function limpiarSalida() { $('salida').textContent = ''; ultimo = null; }

  $('revisar').addEventListener('click', revisar);
  $('ejemplo').addEventListener('click', function () { $('texto').value = EJEMPLO_TEXTO; $('refs').value = EJEMPLO_REFS; revisar(); });
  $('limpiar').addEventListener('click', function () { $('texto').value = ''; $('refs').value = ''; limpiarSalida(); decir('Borrado.'); });
  async function abrir(f) {
    if (!f) return;
    if (!/\.docx$/i.test(f.name)) { decir('Solo abro archivos .docx. Desde .doc o PDF, copia y pega el texto.', true); return; }
    try {
      var s = await leerDocx(f);
      $('texto').value = s.texto; $('refs').value = s.refs; limpiarSalida();
      if (s.encontrado && s.refs) revisar();
      else decir('Leí el documento, pero no hallé un título «Referencias» o «Bibliografía». Pega la lista en la segunda casilla y bórrala del texto.', true);
    } catch (e) { decir('No pude abrir ese .docx. Ábrelo en Word, guárdalo de nuevo como .docx o copia y pega el texto.', true); }
  }
  $('archivo').addEventListener('change', function () { abrir(this.files[0]); this.value = ''; });
  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) { e.preventDefault(); abrir(e.dataTransfer.files[0]); });

  window.__leerDocx = leerDocx;
  window.__autoprueba = function () {
    var r = Citas.analizar(EJEMPLO_TEXTO, EJEMPLO_REFS);
    var n = function (e) { return r.citas.filter(function (c) { return c.estado === e; }).length; };
    var sin = r.referencias.filter(function (x) { return x.uso === 'sin'; }).length;
    var casos = [
      ['referencias leídas', r.referencias.length, 7],
      ['citas sin referencia (Salcedo)', n('falta'), 1],
      ['año distinto (Ortega 2017 frente a 2015)', n('anio'), 1],
      ['referencias sin citar (Zurita)', sin, 1],
      ['cita textual sin página', r.sinPagina.length, 1],
      ['cita con dos años', Citas.analizar('(Paz, 2001a, 2001b)', 'Paz, A. (2001a). Uno. Ed.\nPaz, A. (2001b). Dos. Ed.').citas.filter(function (c) { return c.estado === 'ok'; }).length, 2]
    ];
    var mal = casos.filter(function (c) { return c[1] !== c[2]; });
    return { ok: !mal.length, detalle: mal.length ? JSON.stringify(mal) : casos.length + ' casos' };
  };
})();
