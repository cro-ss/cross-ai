/* Lee la tabla de preguntas, marca errores y arma el archivo del simulador. */
var Nucleo = (function () {
  'use strict';
  var LETRAS = 'ABCDE';
  function txt(v) { return String(v == null ? '' : v).trim(); }
  function igual(s) { return txt(s).toLowerCase().replace(/\s+/g, ' '); }

  function columnas(encabezado) {
    var h = encabezado.map(Tabla.norm), col = { s: -1, q: -1, c: -1, e: -1, o: [-1, -1, -1, -1, -1] };
    var nombres = { s: ['seccion', 'area', 'tema', 'materia', 'categoria'], q: ['pregunta', 'enunciado', 'reactivo'], c: ['correcta', 'respuesta correcta', 'respuesta', 'clave'], e: ['explicacion', 'justificacion', 'retroalimentacion'] };
    h.forEach(function (t, i) {
      Object.keys(nombres).forEach(function (k) { if (col[k] < 0 && nombres[k].indexOf(t) > -1) col[k] = i; });
      var m = t.match(/^(?:(?:opcion|alternativa|respuesta)\s*)?([a-e]|[1-5])$/);
      if (m) { var n = /\d/.test(m[1]) ? +m[1] - 1 : 'abcde'.indexOf(m[1]); if (col.o[n] < 0) col.o[n] = i; }
    });
    return col;
  }

  // Devuelve el índice (0-4) de la opción correcta, o un texto con el motivo del error.
  function correcta(valor, ops) {
    var v = txt(valor);
    if (!v) return 'sin respuesta correcta';
    var porTexto = [], i;
    for (i = 0; i < 5; i++) if (ops[i] && igual(ops[i]) === igual(v)) porTexto.push(i);
    var m = v.match(/^(?:opci[oó]n\s+|alternativa\s+)?([a-eA-E])\s*[\).]?$/);
    var letra = m ? LETRAS.indexOf(m[1].toUpperCase()) : -1;
    var num = /^[1-5]$/.test(v) ? +v - 1 : -1;
    var pos = letra > -1 ? letra : num;
    if (porTexto.length === 1 && pos > -1 && porTexto[0] !== pos) return 'respuesta «' + v + '» ambigua: es el texto de la opción ' + LETRAS[porTexto[0]] + ' y también se puede leer como la opción ' + LETRAS[pos] + '. Escribe la letra';
    if (porTexto.length === 1) return porTexto[0];
    if (porTexto.length > 1) return 'la respuesta correcta coincide con dos opciones';
    if (pos > -1) return ops[pos] ? pos : 'la correcta apunta a una opción vacía (' + LETRAS[pos] + ')';
    return 'la respuesta «' + v.slice(0, 40) + '» no es una letra A-E ni el texto de una opción';
  }

  function revisar(filas) {
    var res = { falta: [], filas: [], buenas: [], malas: 0, avisos: 0 };
    if (!filas || filas.length < 2) { res.falta.push('encabezados y al menos una pregunta'); return res; }
    var col = columnas(filas[0].map(txt));
    if (col.q < 0) res.falta.push('Pregunta');
    if (col.o[0] < 0) res.falta.push('A');
    if (col.o[1] < 0) res.falta.push('B');
    if (col.c < 0) res.falta.push('Correcta');
    if (res.falta.length) return res;
    var vistas = Object.create(null);
    filas.slice(1).forEach(function (f, n) {
      var celda = function (i) { return i < 0 ? '' : txt(f[i]); };
      var p = { s: celda(col.s), q: celda(col.q), o: col.o.map(celda), e: celda(col.e) }, err = [], aviso = [], ult = -1;
      p.o.forEach(function (t, i) { if (t) ult = i; });
      if (!p.q) err.push('sin enunciado');
      if (ult < 1) err.push('necesita al menos dos opciones (A y B)');
      var ops = p.o.slice(0, ult + 1), vacias = [], rep = Object.create(null);
      ops.forEach(function (t, i) {
        if (!t) { vacias.push(LETRAS[i]); return; }
        if (rep[igual(t)] != null) err.push('opciones repetidas (' + LETRAS[rep[igual(t)]] + ' y ' + LETRAS[i] + ')'); else rep[igual(t)] = i;
      });
      if (vacias.length) err.push('opción vacía: ' + vacias.join(', '));
      var c = correcta(celda(col.c), p.o);
      if (typeof c === 'string') err.push(c);
      var huella = igual(p.q) + '|' + ops.map(igual).sort().join('|');
      if (vistas[huella]) aviso.push('pregunta repetida (igual a la fila ' + vistas[huella] + ')'); else vistas[huella] = n + 2;
      var fila = { fila: n + 2, s: p.s, q: p.q, o: ops, c: typeof c === 'number' ? c : -1, e: p.e, errores: err, avisos: aviso };
      res.filas.push(fila);
      if (err.length) res.malas++; else res.buenas.push({ s: p.s, q: p.q, o: ops, c: c, e: p.e });
      if (aviso.length) res.avisos++;
    });
    return res;
  }

  function huella(t) { var h = 5381, i; for (i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); }
  function simulador(titulo, preguntas, aj) {
    var t = Puntaje.limpiar(titulo, 60) || 'Simulador de examen';
    var m = Math.max(0, Math.min(600, Math.round(+aj.minutos || 0))), n = Math.max(0, Math.round(+aj.n || 0));
    return { id: huella([t, m, n, !!aj.barajarP, !!aj.barajarO, JSON.stringify(preguntas)].join('|')), titulo: t, minutos: m, n: n, barajarP: !!aj.barajarP, barajarO: !!aj.barajarO, preguntas: preguntas };
  }
  function base64(t) { var b = new TextEncoder().encode(t), s = '', i; for (i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function html(sims, marca) {
    var titulo = sims.length === 1 ? sims[0].titulo : 'Simuladores', estilo = '', logo = '', nombre = '';
    return '<!doctype html>\n<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(titulo) + '</title><style>' + MOTOR_CSS + estilo + '</style></head><body>' +
      '<header><div class="t">' + logo + '<div>' + nombre + '<span id="titulo">' + esc(titulo) + '</span></div></div><div id="reloj" role="timer"></div></header>' +
      '<main id="app"><div class="caja"><p>Si este mensaje no desaparece, tu visor solo muestra una vista previa. Abre el archivo con un navegador (Chrome, Edge o Firefox).</p></div></main>' +
      '<script type="text/plain" id="datos">' + base64(JSON.stringify({ v: 1, sims: sims })) + '<\/script><script>' + MOTOR_JS + '<\/script></body></html>\n';
  }

  function nombreArchivo(t) { return (Tabla.norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'simulador') + '.html'; }
  function aTSV(filas) { return filas.map(function (f) { return f.map(function (c) { var s = String(c == null ? '' : c); return /[\t\r\n]|^"/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join('\t'); }).join('\n'); }

  return { columnas: columnas, correcta: correcta, revisar: revisar, simulador: simulador, html: html, nombreArchivo: nombreArchivo, aTSV: aTSV };
})();
