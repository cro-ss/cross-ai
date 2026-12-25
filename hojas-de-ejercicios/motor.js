/* Motor de las hojas: lee preguntas, detecta el tipo, baraja y arma HTML y Word. Sin red ni librerías. */
(function () {
  'use strict';
  var ORDEN = ['om', 'vf', 'completar', 'unir', 'corta'];
  var TIPOS = { om: 'Opción múltiple', vf: 'Verdadero o falso', completar: 'Completar', unir: 'Unir', corta: 'Respuesta corta' };
  var INSTR = {
    om: 'Marca con un círculo la opción correcta.', vf: 'Escribe V (verdadero) o F (falso) en la línea.',
    completar: 'Completa los espacios en blanco.', unir: 'Escribe en la línea la letra que corresponde.', corta: 'Responde en las líneas.'
  };
  var LETRAS = 'abcdefghij';
  var BLANCO = '______________';

  function limpio(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function sinTildes(s) { return limpio(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function valorVF(s) {
    var t = sinTildes(s).replace(/\.$/, '');
    if (t === 'v' || t === 'verdadero' || t === 'true') return 'V';
    if (t === 'f' || t === 'falso' || t === 'false') return 'F';
    return '';
  }
  var RE_CORCHETE = /(^|[\s(¿¡"«=])\[([^\]]+)\]/g;
  function tieneHueco(s) { RE_CORCHETE.lastIndex = 0; return /_{2,}/.test(s) || RE_CORCHETE.test(s); }

  // ---------------------------------------------------------------- clasificar una pregunta ya separada
  function cerrar(q, avisos) {
    function avisar(t) { avisos.push('Línea ' + q.linea + ': ' + t + ' («' + q.texto.slice(0, 50) + '»).'); }
    var ops = q.ops || [], resp = limpio(q.resp), i;
    var forzado = q.tipo || '';
    if (forzado === 'unir') return { tipo: 'unir', izq: q.texto, der: resp, linea: q.linea };
    if (ops.length === 2 && ops.every(function (o) { return valorVF(o.texto); })) {
      var c = ops.filter(function (o) { return o.ok; })[0];
      resp = c ? c.texto : resp; ops = []; forzado = 'vf';
    }
    if (ops.length >= 2) {
      if (!ops.some(function (o) { return o.ok; }) && resp) {
        var m = resp.match(/^([a-j])\)?\.?$/i);
        for (i = 0; i < ops.length; i++) if ((m && i === LETRAS.indexOf(m[1].toLowerCase())) || sinTildes(ops[i].texto) === sinTildes(resp)) { ops[i].ok = true; break; }
      }
      if (!ops.some(function (o) { return o.ok; })) avisar('no marcaste la opción correcta; pon * delante de ella');
      return { tipo: 'om', texto: q.texto, ops: ops, mezclar: !!q.mezclar, linea: q.linea };
    }
    if (ops.length === 1) { resp = resp || ops[0].texto; avisar('hay una sola opción, la trato como respuesta corta'); }
    if (forzado === 'vf' || (!forzado && valorVF(resp) && !tieneHueco(q.texto))) {
      if (!valorVF(resp)) avisar('falta indicar V o F');
      return { tipo: 'vf', texto: q.texto, resp: valorVF(resp), linea: q.linea };
    }
    if (forzado === 'completar' || (!forzado && tieneHueco(q.texto))) {
      var dentro = [];
      RE_CORCHETE.lastIndex = 0;
      var texto = q.texto.replace(RE_CORCHETE, function (_, antes, pal) { dentro.push(limpio(pal)); return antes + BLANCO; }).replace(/_{2,}/g, BLANCO);
      if (dentro.length) resp = dentro.join('; ');
      if (!resp) avisar('falta la respuesta del espacio en blanco');
      if (texto.indexOf(BLANCO) < 0) texto += ' ' + BLANCO;
      return { tipo: 'completar', texto: texto, resp: resp, linea: q.linea };
    }
    if (!resp) avisar('no tiene respuesta; en la clave quedará «respuesta abierta»');
    return { tipo: 'corta', texto: q.texto, resp: resp, linea: q.linea };
  }

  // ---------------------------------------------------------------- fila de Excel o línea con |
  function tipoDeCelda(s) {
    var t = sinTildes(s);
    if (/multiple|seleccion|^om$/.test(t)) return 'om';
    if (/verdadero|^v ?\/? ?f$|^vf$/.test(t)) return 'vf';
    if (/complet/.test(t)) return 'completar';
    if (/unir|emparej|relacion/.test(t)) return 'unir';
    if (/corta|abierta/.test(t)) return 'corta';
    return '';
  }
  function deFila(celdas, linea, mapa) {
    var texto, resto, tipo = '';
    if (mapa) {
      texto = limpio(celdas[mapa.pregunta]);
      tipo = mapa.tipo > -1 ? tipoDeCelda(celdas[mapa.tipo]) : '';
      resto = celdas.filter(function (_, i) { return i !== mapa.pregunta && i !== mapa.tipo; }).map(limpio).filter(Boolean);
    } else {
      texto = limpio(celdas[0]);
      resto = celdas.slice(1).map(limpio).filter(Boolean);
    }
    texto = texto.replace(/^\d{1,3}[.)]\s+/, '');
    if (!texto) return null;
    var q = { texto: texto, linea: linea, tipo: tipo, ops: [], resp: '' };
    var marcadas = resto.some(function (c) { return /^\*/.test(c); });
    if (tipo === 'om' || (!tipo && resto.length >= 2)) {
      q.ops = resto.map(function (c, i) { return { texto: limpio(c.replace(/^\*/, '')), ok: marcadas ? /^\*/.test(c) : i === 0 }; });
      q.mezclar = !marcadas; // la correcta va primero en la fila: hay que barajar siempre
    } else {
      q.resp = resto.join('; ');
      if (!tipo && resto.length === 1 && !valorVF(q.resp) && !tieneHueco(texto)) {
        var pregunta = /[?.:]$/.test(texto) || /^¿/.test(texto) || /^(explica|escribe|calcula|menciona|nombra|indica|describe|define|enumera)\b/i.test(texto);
        if (!pregunta) q.tipo = 'unir';
      }
    }
    return q;
  }
  function mapaEncabezado(fila) {
    var h = fila.map(sinTildes), mapa = { pregunta: -1, tipo: h.indexOf('tipo') };
    ['pregunta', 'enunciado', 'termino', 'concepto'].forEach(function (n) { if (mapa.pregunta < 0) mapa.pregunta = h.indexOf(n); });
    var otra = h.some(function (c) { return /^(respuesta|correcta|respuesta correcta|definicion|opcion( ?\d| [a-d])?|incorrecta ?\d?)$/.test(c); });
    return mapa.pregunta > -1 && otra ? mapa : null;
  }

  // ---------------------------------------------------------------- texto completo -> preguntas
  function filasTab(texto) {
    var filas = [], fila = [], celda = '', entre = false, i, c;
    for (i = 0; i < texto.length; i++) {
      c = texto[i];
      if (entre) { if (c === '"') { if (texto[i + 1] === '"') { celda += '"'; i++; } else entre = false; } else celda += c; }
      else if (c === '"' && celda === '' && /"(\t|\r|\n|$)/.test(texto.slice(i + 1))) entre = true;
      else if (c === '\t') { fila.push(celda); celda = ''; }
      else if (c === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; }
      else if (c !== '\r') celda += c;
    }
    fila.push(celda); filas.push(fila);
    return filas;
  }
  function analizar(texto) {
    texto = String(texto || '').replace(/^\uFEFF/, '');
    // Las listas de Word traen un tabulador tras «1.» o «a)»: no es una tabla de Excel.
    texto = texto.replace(/^[ \t]*(\*?(?:\d{1,3}[.)]|[a-hA-H][.)]|[•○·\-]))\t+/gm, '$1 ').replace(/^\t+(?=\S)/gm, '');
    var avisos = [], crudas = [], actual = null;
    if (texto.indexOf('\t') > -1) {
      var mapa = null, primera = true;
      filasTab(texto).forEach(function (f, i) {
        if (!f.some(limpio)) return;
        if (primera) { primera = false; mapa = mapaEncabezado(f); if (mapa) return; }
        var q = deFila(f, i + 1, mapa);
        if (q) crudas.push(q);
      });
    } else {
      texto.split(/\r?\n/).forEach(function (bruta, i) {
        var l = bruta.trim(), m, n = i + 1;
        if (!l) return;
        if (/^(unir|relacionar|emparejar|verdadero o falso|opci[oó]n m[uú]ltiple|completar|respuesta corta|preguntas)\s*:?$/i.test(l)) { actual = null; return; }
        if ((m = l.match(/^(?:respuesta|resp\.?|rta\.?|r)\s*:\s*(.+)$/i)) && actual) { actual.resp = m[1]; return; }
        m = l.match(/^(\*)?\s*(?:[a-hA-H][.)]\s+|[a-h]\)|[-•○]\s+)\s*(\*)?\s*(.+)$/) || l.match(/^(\*)\s*()(.+)$/);
        // Con letra (a, b, c) es opción aunque sea una pregunta; con guion, no si es pregunta o trae su propio (V)/(F).
        var conLetra = /^\*?\s*(?:[a-hA-H][.)]\s|[a-h]\))/.test(l);
        if (m && actual && (conLetra || (!/\?$/.test(m[3]) && !/\(\s*(?:v|f|verdadero|falso)\s*\)\s*\.?$/i.test(m[3])))) {
          var op = m[3], ok = !!(m[1] || m[2]);
          if (/\s*(\*|✓|\(correcta\))$/i.test(op)) { ok = true; op = op.replace(/\s*(\*|✓|\(correcta\))$/i, ''); }
          actual.ops.push({ texto: limpio(op), ok: ok });
          return;
        }
        l = l.replace(/^\d{1,3}[.)]\s+/, '').replace(/^[-•]\s+/, '');
        if (l.indexOf('|') > -1) { actual = deFila(l.split('|'), n, null); if (actual) crudas.push(actual); return; }
        var resp = '';
        if ((m = l.match(/\s*(?:\(\s*(v|f|verdadero|falso)\s*\)|(?:→|->|=>)\s*(v|f|verdadero|falso))\s*\.?$/i))) { resp = m[1] || m[2]; l = l.slice(0, m.index); }
        else if ((m = l.match(/([.?])\s+(V|F|Verdadero|Falso|VERDADERO|FALSO)\.?$/))) { resp = m[2]; l = l.slice(0, m.index + 1); }
        else if ((m = l.match(/^(.+?)\s+(?:=|::|↔)\s+(.+)$/)) && !/[?¿]|_{2,}/.test(m[1]) && !/\?$/.test(l) && !/^(si|calcula|resuelve|explica|escribe|indica|completa|dado|dada|sea)\s/i.test(l)) {
          crudas.push({ texto: limpio(m[1]), resp: limpio(m[2]), tipo: 'unir', ops: [], linea: n }); actual = null; return;
        }
        actual = { texto: limpio(l), resp: resp, ops: [], linea: n };
        crudas.push(actual);
      });
    }
    var preguntas = crudas.map(function (q) { return cerrar(q, avisos); });
    var parejas = preguntas.filter(function (p) { return p.tipo === 'unir'; });
    if (parejas.length === 1) {
      var u = parejas[0];
      preguntas[preguntas.indexOf(u)] = { tipo: 'corta', texto: u.izq, resp: u.der, linea: u.linea };
      avisos.push('Línea ' + u.linea + ': para «unir» hacen falta al menos 2 parejas; la puse como respuesta corta.');
    }
    var vistas = {};
    parejas.forEach(function (p) {
      var k = sinTildes(p.der);
      if (vistas[k]) avisos.push('Línea ' + p.linea + ': dos parejas de «unir» tienen la misma definición; el alumno no podrá distinguirlas.');
      vistas[k] = 1;
    });
    return { preguntas: preguntas, avisos: avisos };
  }

  // ---------------------------------------------------------------- barajar (con semilla: la misma hoja se puede reimprimir)
  function azar(semilla) {
    var a = semilla >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Baraja hasta que el orden sea distinto de todos los de "evitar" (si hay suficientes elementos para lograrlo).
  function barajar(lista, rnd, evitar) {
    var res = lista.slice(), intento, i, j, t;
    for (intento = 0; intento < 40; intento++) {
      res = lista.slice();
      for (i = res.length - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); t = res[i]; res[i] = res[j]; res[j] = t; }
      var repetido = (evitar || []).some(function (e) { return e.length === res.length && e.every(function (x, k) { return x === res[k]; }); });
      if (!repetido) break;
    }
    return res;
  }
  var RE_FIJA = /^(todas|ninguna)\b.*(anteriores|las opciones)|^(todas las anteriores|ninguna de las anteriores|ninguna|todas)\.?$/;
  var RE_LETRAS = /\b(a|b|c|d) (y|e|o) (la )?(b|c|d|e)\b|opci[oó]n [a-d]\b/i;
  function ordenOpciones(ops, rnd, evitar) {
    if (ops.some(function (o) { return RE_LETRAS.test(o.texto); })) return ops.slice();
    var libres = ops.filter(function (o) { return !RE_FIJA.test(sinTildes(o.texto)); });
    var fijas = ops.filter(function (o) { return RE_FIJA.test(sinTildes(o.texto)); });
    return barajar(libres, rnd, evitar.map(function (e) { return e.filter(function (o) { return libres.indexOf(o) > -1; }); })).concat(fijas);
  }

  // Devuelve las hojas pedidas: [{nombre:'Original'|'A'|'B', secciones:[{tipo, items, letras}], total}]
  function armar(preguntas, semilla) {
    var secciones = [];
    preguntas.forEach(function (p) {
      var s = secciones.filter(function (x) { return x.tipo === p.tipo; })[0];
      if (!s) { s = { tipo: p.tipo, lista: [] }; secciones.push(s); }
      s.lista.push(p);
    });
    var previas = [], hojas = [];
    ['Original', 'A', 'B'].forEach(function (nombre, v) {
      var rnd = azar((semilla || 1) * 31 + v * 7919), n = 0;
      var hoja = { nombre: nombre, secciones: [], total: preguntas.length, orden: [] };
      secciones.forEach(function (s, si) {
        var antes = previas.map(function (h) { return h.orden[si]; });
        var lista = v === 0 ? s.lista.slice() : barajar(s.lista, rnd, antes.map(function (o) { return o.preguntas; }));
        hoja.orden[si] = { preguntas: lista, ops: [] };
        if (s.tipo === 'unir') {
          var grupos = Math.ceil(lista.length / 8), tam = Math.ceil(lista.length / grupos), g;
          for (g = 0; g < lista.length; g += tam) {
            var trozo = lista.slice(g, g + tam), derecha = barajar(trozo, rnd, [trozo]);
            hoja.secciones.push({ tipo: 'unir', derecha: derecha.map(function (p) { return p.der; }), items: trozo.map(function (p) { return { n: ++n, texto: p.izq, resp: 'ABCDEFGHIJ'[derecha.indexOf(p)] + ') ' + p.der }; }) });
          }
          return;
        }
        hoja.secciones.push({
          tipo: s.tipo, items: lista.map(function (p) {
            var item = { n: ++n, texto: p.texto, resp: p.tipo === 'vf' ? (p.resp === 'V' ? 'Verdadero' : p.resp === 'F' ? 'Falso' : '(falta indicar)') : p.resp };
            if (p.tipo === 'om') {
              var idx = s.lista.indexOf(p);
              var ops = v === 0 && !p.mezclar ? p.ops.slice() : ordenOpciones(p.ops, rnd, antes.map(function (o) { return o.ops[idx]; }).filter(Boolean).concat([p.ops]));
              hoja.orden[si].ops[idx] = ops;
              item.opciones = ops.map(function (o) { return o.texto; });
              item.resp = ops.map(function (o, k) { return o.ok ? LETRAS[k] + ') ' + o.texto : ''; }).filter(Boolean).join('; ') || '(sin marcar)';
            }
            if (p.tipo === 'corta') item.resp = p.resp || 'Respuesta abierta';
            if (p.tipo === 'completar') item.resp = p.resp || '(falta indicar)';
            return item;
          })
        });
      });
      previas.push(hoja);
      hojas.push(hoja);
    });
    return hojas;
  }

  // ---------------------------------------------------------------- bloques comunes a pantalla y Word
  function bloques(hoja, cfg, clave) {
    var b = [], version = hoja.nombre === 'Original' ? '' : 'Versión ' + hoja.nombre;
    b.push({ t: 'cabecera', curso: cfg.curso || '', enlace: cfg.enlace || '', logo: cfg.logo || null });
    b.push({ t: 'titulo', texto: (clave ? 'CLAVE · ' : '') + (cfg.titulo || 'Hoja de ejercicios') + (version ? ' · ' + version : '') });
    if (!clave) {
      if (cfg.instrucciones) b.push({ t: 'p', texto: cfg.instrucciones });
      if (cfg.nombre) b.push({ t: 'p', texto: 'Nombre: ________________________________     Fecha: ______________' });
    }
    var parte = 0;
    hoja.secciones.forEach(function (s) {
      parte++;
      b.push({ t: 'seccion', texto: 'Parte ' + parte + '. ' + TIPOS[s.tipo] });
      if (clave) {
        s.items.forEach(function (it) { b.push({ t: 'resp', n: it.n, texto: s.tipo === 'unir' ? it.texto + ' → ' + it.resp : it.resp }); });
        return;
      }
      b.push({ t: 'instr', texto: INSTR[s.tipo] });
      if (s.tipo === 'unir') {
        var filas = [], i;
        for (i = 0; i < Math.max(s.items.length, s.derecha.length); i++) filas.push([s.items[i] ? s.items[i].n + '. ' + s.items[i].texto + '  ______' : '', s.derecha[i] !== undefined ? 'ABCDEFGHIJ'[i] + ') ' + s.derecha[i] : '']);
        b.push({ t: 'unir', filas: filas });
        return;
      }
      s.items.forEach(function (it) {
        b.push({ t: 'pregunta', n: it.n, texto: (s.tipo === 'vf' ? '______  ' : '') + it.texto });
        (it.opciones || []).forEach(function (o, k) { b.push({ t: 'opcion', texto: LETRAS[k] + ') ' + o }); });
        if (s.tipo === 'corta') { b.push({ t: 'linea' }); b.push({ t: 'linea' }); }
      });
    });
    if (!clave) b.push({ t: 'pie', texto: 'Aciertos: ______ de ' + hoja.total });
    return b;
  }

  function esc(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function urlSegura(s) {
    s = limpio(s);
    if (/^https?:\/\/\S+$/i.test(s)) return s;
    return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? 'https://' + s : '';
  }

  function aHTML(b) {
    var h = '<article class="hoja">';
    b.forEach(function (x) {
      if (x.t === 'cabecera') {
        if (x.logo || x.curso || x.enlace) h += '<header>' + (x.logo ? '<img src="' + x.logo.url + '" alt="Logo">' : '') + '<div><strong>' + esc(x.curso) + '</strong>' + (x.enlace ? '<span>' + esc(x.enlace) + '</span>' : '') + '</div></header>';
      }
      else if (x.t === 'titulo') h += '<h3>' + esc(x.texto) + '</h3>';
      else if (x.t === 'seccion') h += '<h4>' + esc(x.texto) + '</h4>';
      else if (x.t === 'instr') h += '<p class="instr">' + esc(x.texto) + '</p>';
      else if (x.t === 'p') h += '<p>' + esc(x.texto) + '</p>';
      else if (x.t === 'pregunta' || x.t === 'resp') h += '<p class="q"><b>' + x.n + '.</b> ' + esc(x.texto) + '</p>';
      else if (x.t === 'opcion') h += '<p class="op">' + esc(x.texto) + '</p>';
      else if (x.t === 'linea') h += '<div class="linea"></div>';
      else if (x.t === 'pie') h += '<p class="aciertos">' + esc(x.texto) + '</p>';
      else if (x.t === 'unir') h += '<table class="unir"><tbody>' + x.filas.map(function (f) { return '<tr><td>' + esc(f[0]) + '</td><td>' + esc(f[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
    });
    return h + '</article>';
  }

  // ---------------------------------------------------------------- .docx (un zip con XML, sin compresión)
  var CRC = (function () { var t = [], n, c, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(b) { var c = 0xffffffff, i; for (i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(archivos) {
    var enc = new TextEncoder(), partes = [], central = [], pos = 0, tamC = 0;
    function cab(largo, campos) {
      var v = new DataView(new ArrayBuffer(largo));
      campos.forEach(function (c) { if (c[2] === 4) v.setUint32(c[0], c[1], true); else v.setUint16(c[0], c[1], true); });
      return new Uint8Array(v.buffer);
    }
    archivos.forEach(function (a) {
      var nombre = enc.encode(a[0]), datos = typeof a[1] === 'string' ? enc.encode(a[1]) : a[1], c = crc(datos);
      var local = cab(30, [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 33, 2], [14, c, 4], [18, datos.length, 4], [22, datos.length, 4], [26, nombre.length, 2]]);
      var cen = cab(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 33, 2], [16, c, 4], [20, datos.length, 4], [24, datos.length, 4], [28, nombre.length, 2], [42, pos, 4]]);
      partes.push(local, nombre, datos); central.push(cen, nombre);
      pos += 30 + nombre.length + datos.length; tamC += 46 + nombre.length;
    });
    var fin = cab(22, [[0, 0x06054b50, 4], [8, archivos.length, 2], [10, archivos.length, 2], [12, tamC, 4], [16, pos, 4]]);
    var todo = partes.concat(central, [fin]), total = todo.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), k = 0;
    todo.forEach(function (p) { out.set(p, k); k += p.length; });
    return out;
  }
  function run(texto, o) {
    o = o || {};
    return '<w:r><w:rPr>' + (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + (o.sz ? '<w:sz w:val="' + o.sz + '"/>' : '') + '</w:rPr><w:t xml:space="preserve">' + esc(texto) + '</w:t></w:r>';
  }
  function parrafo(runs, p) {
    p = p || {};
    return '<w:p><w:pPr>' + (p.junto ? '<w:keepNext/>' : '') + (p.salto ? '<w:pageBreakBefore/>' : '') + (p.borde ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="888888"/></w:pBdr>' : '') +
      '<w:spacing w:before="' + (p.antes || 0) + '" w:after="' + (p.despues === undefined ? 80 : p.despues) + '"/>' + (p.sangria ? '<w:ind w:left="' + p.sangria + '"/>' : '') + (p.alinear ? '<w:jc w:val="' + p.alinear + '"/>' : '') + '</w:pPr>' + runs + '</w:p>';
  }
  function dibujo(logo) {
    var alto = 640000, ancho = Math.round(alto * logo.w / logo.h);
    if (ancho > 2000000) { alto = Math.round(2000000 * logo.h / logo.w); ancho = 2000000; }
    return '<w:r><w:drawing><wp:inline><wp:extent cx="' + ancho + '" cy="' + alto + '"/><wp:docPr id="1" name="Logo"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + ancho + '" cy="' + alto + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }
  function aDocx(listas) {
    var cuerpo = '', logo = null, enlaces = [];
    listas.forEach(function (b, h) {
      b.forEach(function (x, i) {
        if (x.t === 'cabecera') {
          var runs = '';
          if (x.logo) { logo = x.logo; runs += dibujo(x.logo) + run('   '); }
          if (x.curso) runs += run(x.curso, { b: true, sz: 26 });
          if (x.enlace) {
            var u = urlSegura(x.enlace), r = run((x.curso ? '   ·   ' : '') + x.enlace, { color: 'B44F1E', sz: 19 });
            if (u) { enlaces.push(u); r = '<w:hyperlink r:id="rIdL' + enlaces.length + '">' + r + '</w:hyperlink>'; }
            runs += r;
          }
          cuerpo += parrafo(runs, { salto: h > 0, borde: true, despues: 200 });
        }
        else if (x.t === 'titulo') cuerpo += parrafo(run(x.texto, { b: true, sz: 30 }), { despues: 160, junto: true });
        else if (x.t === 'seccion') cuerpo += parrafo(run(x.texto, { b: true, sz: 24, color: 'B44F1E' }), { antes: 200, junto: true });
        else if (x.t === 'instr') cuerpo += parrafo(run(x.texto, { i: true }), { junto: true });
        else if (x.t === 'p') cuerpo += parrafo(run(x.texto));
        else if (x.t === 'pregunta') cuerpo += parrafo(run(x.n + '. ', { b: true }) + run(x.texto), { antes: 120, junto: b[i + 1] && (b[i + 1].t === 'opcion' || b[i + 1].t === 'linea') });
        else if (x.t === 'resp') cuerpo += parrafo(run(x.n + '. ', { b: true }) + run(x.texto));
        else if (x.t === 'opcion') cuerpo += parrafo(run(x.texto), { sangria: 567, despues: 40, junto: b[i + 1] && b[i + 1].t === 'opcion' });
        else if (x.t === 'linea') cuerpo += parrafo('', { borde: true, antes: 240, sangria: 283, junto: b[i + 1] && b[i + 1].t === 'linea' });
        else if (x.t === 'pie') cuerpo += parrafo(run(x.texto, { b: true }), { antes: 240, alinear: 'right' });
        else if (x.t === 'unir') {
          cuerpo += '<w:tbl><w:tblPr><w:tblW w:w="10206" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4600"/><w:gridCol w:w="5606"/></w:tblGrid>' +
            x.filas.map(function (f) { return '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + [0, 1].map(function (c) { return '<w:tc><w:tcPr><w:tcW w:w="' + (c ? 5606 : 4600) + '" w:type="dxa"/></w:tcPr>' + parrafo(run(f[c]), { antes: 60, despues: 60 }) + '</w:tc>'; }).join('') + '</w:tr>'; }).join('') + '</w:tbl>' + parrafo('');
        }
      });
    });
    var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    var CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    var rels = '<Relationship Id="rIdS" Type="' + R + 'styles" Target="styles.xml"/>' + (logo ? '<Relationship Id="rIdLogo" Type="' + R + 'image" Target="media/logo.png"/>' : '') +
      enlaces.map(function (u, i) { return '<Relationship Id="rIdL' + (i + 1) + '" Type="' + R + 'hyperlink" Target="' + esc(u) + '" TargetMode="External"/>'; }).join('');
    var archivos = [
      ['[Content_Types].xml', CAB + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
      ['_rels/.rels', CAB + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + 'officeDocument" Target="word/document.xml"/></Relationships>'],
      ['word/_rels/document.xml.rels', CAB + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>'],
      ['word/styles.xml', CAB + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="es-ES"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'],
      ['word/document.xml', CAB + '<w:document ' + W + '><w:body>' + cuerpo + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr></w:body></w:document>']
    ];
    if (logo) {
      var bin = atob(logo.url.split(',')[1]), bytes = new Uint8Array(bin.length), k;
      for (k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      archivos.push(['word/media/logo.png', bytes]);
    }
    return zip(archivos);
  }

  window.Motor = { analizar: analizar, armar: armar, bloques: bloques, aHTML: aHTML, aDocx: aDocx, TIPOS: TIPOS, esc: esc };
})();
