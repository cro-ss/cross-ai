/* Pantalla del creador: pegar, revisar, ajustar y descargar. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'creador-simulador-v1';
  var filas = null, rev = null, entrada;

  function crear(tag, texto, cl) { var e = document.createElement(tag); if (texto != null) e.textContent = texto; if (cl) e.className = cl; return e; }
  function ajustes() { return { titulo: $('titulo').value, minutos: $('minutos').value, n: $('n').value, barajarP: $('barajarP').checked, barajarO: $('barajarO').checked }; }
  function ponerAjustes(a) {
    if (!a) return;
    ['titulo', 'minutos', 'n'].forEach(function (k) { if (a[k] != null) $(k).value = a[k]; });
    ['barajarP', 'barajarO'].forEach(function (k) { if (a[k] != null) $(k).checked = !!a[k]; });
  }
  function proyecto() {
    var p = { tipo: 'proyecto-simulador', filas: filas, ajustes: ajustes() };
    return p;
  }
  function guardar() { try { localStorage.setItem(KEY, JSON.stringify(proyecto())); $('guardado').textContent = 'Guardado en este navegador.'; } catch (e) { $('guardado').textContent = 'Este navegador no deja guardar: usa «Guardar respaldo».'; } }
  function decir(t, mal) { $('estado').textContent = t; $('estado').className = mal ? 'mal' : 'ok'; }

  function alCargar(f, origen) {
    filas = f;
    if (origen === 'ejemplo') { $('titulo').value = 'Práctica de ingreso (ejemplo)'; $('minutos').value = 15; $('n').value = ''; }
    else if ($('titulo').value === 'Práctica de ingreso (ejemplo)') $('titulo').value = '';
    entrada.area.value = Nucleo.aTSV(f);
    pintar(); guardar();
  }

  function pintar() {
    var caja = $('vista');
    caja.textContent = ''; $('estado').textContent = '';
    if (!filas) { $('paso2').hidden = true; return; }
    $('paso2').hidden = false;
    rev = Nucleo.revisar(filas);
    var res = $('resumen');
    if (rev.falta.length) {
      res.textContent = 'No encuentro estas columnas en la primera fila: ' + rev.falta.join(', ') + '. Los encabezados son: Sección, Pregunta, A, B, C, D, E, Correcta, Explicación.';
      res.className = 'mal'; $('opciones-vista').hidden = true; return;
    }
    $('opciones-vista').hidden = false;
    res.textContent = rev.filas.length + ' filas leídas · ' + rev.buenas.length + ' listas · ' + rev.malas + ' con error' + (rev.avisos ? ' · ' + rev.avisos + ' con aviso' : '') + (rev.malas ? '. Corrígelas arriba y pulsa «Revisar».' : '.');
    res.className = rev.malas ? 'mal' : 'ok';
    var solo = $('soloErrores').checked, t = crear('table'), tr = crear('tr');
    ['Fila', 'Pregunta', 'Se leyó como correcta', 'Revisión'].forEach(function (x) { tr.appendChild(crear('th', x)); });
    t.appendChild(tr);
    var ver = rev.filas.filter(function (p) { return !solo || p.errores.length || p.avisos.length; });
    ver.slice(0, 300).forEach(function (p) {
      var r = crear('tr', null, p.errores.length ? 'fila-mal' : p.avisos.length ? 'fila-aviso' : '');
      r.appendChild(crear('td', p.fila));
      r.appendChild(crear('td', (p.q || '(vacía)') + (p.s ? ' [' + p.s + ']' : '')));
      r.appendChild(crear('td', p.c > -1 ? 'ABCDE'[p.c] + ') ' + p.o[p.c] : '—'));
      r.appendChild(crear('td', p.errores.concat(p.avisos).join('; ') || 'Correcta'));
      t.appendChild(r);
    });
    caja.appendChild(t);
    if (ver.length > 300) caja.appendChild(crear('p', 'Se muestran 300 de ' + ver.length + ' filas.', 'pequeno tenue'));
    $('fila-omitir').hidden = !rev.malas;
  }

  function armar() {
    if (!rev || rev.falta.length || !rev.buenas.length) { decir('Primero pega tus preguntas: no hay ninguna lista.', true); return null; }
    if (rev.malas && !$('omitir').checked) { decir('Hay ' + rev.malas + ' filas con error. Corrígelas o marca «Dejar fuera las filas con error».', true); return null; }
    return Nucleo.simulador($('titulo').value, rev.buenas, ajustes());
  }
  function descargar(nombre, contenido, tipo) { Tabla.descargar(nombre, contenido, tipo); }
  function resumenSim(s) { return (s.n && s.n < s.preguntas.length ? s.n + ' de ' + s.preguntas.length : s.preguntas.length) + ' preguntas · ' + (s.minutos ? s.minutos + ' min' : 'sin límite'); }

  function probar(contenido) {
    var f = $('prueba');
    f.hidden = false; f.querySelector('iframe').srcdoc = contenido; f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }


  function paraEntregar() {
    var s = armar();
    return s ? { html: Nucleo.html([s]), nombre: Nucleo.nombreArchivo(s.titulo) } : null;
  }

  function iniciar() {
    entrada = Tabla.entrada($('entrada'), { ejemplo: EJEMPLO_TSV, alCargar: alCargar, boton: 'Revisar', alto: 8, etiqueta: 'Pega aquí tus preguntas (cópialas desde Excel con la fila de encabezados)', pista: 'Sección\tPregunta\tA\tB\tC\tD\tCorrecta\tExplicación' });
    try {
      var p = JSON.parse(localStorage.getItem(KEY));
      if (p) restaurar(p);
    } catch (e) { /* sin datos previos */ }
    $('soloErrores').addEventListener('change', pintar);
    ['titulo', 'minutos', 'n', 'barajarP', 'barajarO'].forEach(function (k) { $(k).addEventListener('change', guardar); });
    $('descargar').addEventListener('click', function () {
      var r = paraEntregar();
      if (!r) return;
      descargar(r.nombre, r.html, 'text/html');
      decir('Descargado: ' + r.nombre + '. Ábrelo con doble clic para comprobarlo antes de enviarlo.');
    });
    $('probar').addEventListener('click', function () { var r = paraEntregar(); if (r) probar(r.html); });
    $('respaldo').addEventListener('click', function () { descargar('respaldo-simulador.json', JSON.stringify(proyecto()), 'application/json'); });
    $('restaurar').addEventListener('change', function () {
      var f = this.files[0], input = this;
      if (!f) return;
      f.text().then(function (t) {
        try {
          var p = JSON.parse(t);
          if (!p || p.tipo !== 'proyecto-simulador') throw new Error('tipo');
          restaurar(p); guardar(); $('guardado').textContent = 'Respaldo restaurado.';
        } catch (e) { $('guardado').textContent = 'Ese archivo no es un respaldo de esta herramienta.'; }
        input.value = '';
      });
    });
    $('borrar').addEventListener('click', function () {
      if (this.dataset.seguro !== '1') { this.dataset.seguro = '1'; this.textContent = 'Pulsa otra vez para borrar'; return; }
      try { localStorage.removeItem(KEY); } catch (e) { /* nada */ }
      location.reload();
    });
  }

  function restaurar(p) {
    ponerAjustes(p.ajustes);
    filas = Array.isArray(p.filas) ? p.filas : null;
    entrada.area.value = filas ? Nucleo.aTSV(filas) : '';
    pintar();
  }

  iniciar();
})();
window.__autoprueba = function () {
  var f = Tabla.leerTexto('Sección\tPregunta\tA\tB\tC\tD\tCorrecta\n' +
    'Num\t2+2\t3\t4\t5\t\tB\nNum\t3+3\t6\t6\t7\t\tA\nVer\tSin clave\tx\ty\t\t\t\nVer\tPor texto\tsol\tluna\t\t\tLuna\nVer\tHueco\tx\t\tz\t\tA');
  var r = Nucleo.revisar(f), fallos = [];
  function caso(n, v, e) { if (JSON.stringify(v) !== JSON.stringify(e)) fallos.push(n + ': ' + JSON.stringify(v)); }
  caso('filas buenas y malas', [r.buenas.length, r.malas], [2, 3]);
  caso('clave por letra y por texto', [r.buenas[0].c, r.buenas[1].c], [1, 1]);
  caso('opciones repetidas', /repetidas/.test(r.filas[1].errores.join()), true);
  caso('número ambiguo', /ambigua/.test(Nucleo.correcta('3', ['3', '4', '5'])), true);
  var p = Puntaje.calificar([{ s: 'A', c: 0 }, { s: 'A', c: 1 }, { s: 'B', c: 2 }, { s: 'B', c: 0 }], [0, 1, 2, null]);
  caso('puntaje', [p.aciertos, p.total, p.sinResponder, p.secciones.map(function (s) { return s.aciertos + '/' + s.total; })], [3, 4, 1, ['2/2', '1/2']]);
  // 3*7919 + 4*611 + 125*31 + 3*1009 + 4*337 + 11*53 = 35034; 35034 mod 9973 = 5115
  caso('control de la línea', Puntaje.control('Demo', 'Ana', 3, 4, 125, 'General:3/4'), 5115);
  return { ok: !fallos.length, detalle: fallos.join(' | ') || '6 casos correctos' };
};
