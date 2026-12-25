/* Motor de cruce de citas y referencias (APA 7, texto en español). Funciona sin conexión: no envía nada. */
(function (raiz) {
  'use strict';

  var ANIO = '(?:(?:1[6-9]|20)\\d{2}[a-z]?|s\\.\\s?f\\.(?:-[a-z])?|n\\.\\s?d\\.|en prensa|sin fecha|s\\/f|sf(?![\\p{L}]))';
  var RE_ANIO = new RegExp('(?<![\\p{L}\\d./-])(' + ANIO + ')(?![\\p{L}\\d/]|-\\d|[.,]\\d)', 'giu');
  var RE_FECHA_REF = new RegExp('\\(\\s*(' + ANIO + ')(?:\\s*[-–/]\\s*\\d{4})?(?:\\s*,[^)]*)?\\s*\\)', 'iu');
  var RE_ETAL = /(?:^|\s|,)(et\.?\s*al(?![\p{L}])\.?|y colaboradores|y cols\.?|y otros)/iu;
  var RE_SEC = /(como se cit[óo] en|como se cita en|citad[oa]s? (?:en|por)|as cited in|cit\. en)\s*/iu;
  var RE_PREFIJO = /^\s*(?:vid\.|cf\.|cfr\.|p\.\s?ej\.|e\.\s?g\.|(?:véase|vease|ver|por ejemplo|según|como|también|tambien|adaptado de|tomado de|elaboración propia a partir de|elaboración propia con base en|basado en|con base en|fuente)(?![\p{L}]))[\s,:]*/iu;
  var RE_INSTITUCION = /^(ministerio|universidad|instituto|organizaci[óo]n|asamblea|secretar[íi]a|consejo|comisi[óo]n|banco|fondo|programa|asociaci[óo]n|gobierno|agencia|servicio|superintendencia|corporaci[óo]n|fundaci[óo]n|centro|direcci[óo]n|real academia|registro|congreso|presidencia|contralor[íi]a|defensor[íi]a|federaci[óo]n|sociedad|colegio|cámara|camara|departamento|oficina|unión|union|naciones|american|world|national|international)\b/iu;
  var PALABRAS_SUELTAS = ('según como para en el la los las un una asimismo además también por de del sin embargo finalmente igualmente posteriormente sobre con al así mientras aunque entonces luego ya desde esto este esta estos tal autores autor autora investigación estudio trabajo hasta donde cuando pero y o e que se su sus entre ante bajo tras durante mediante no si sí ambos otros otro otra incluso específicamente actualmente recientemente precisamente justamente tanto primero segundo adicionalmente consecuentemente efectivamente').split(' ');
  var NO_AUTOR = /^(tabla|figura|anexo|apéndice|apendice|capítulo|capitulo|sección|seccion|ecuación|ecuacion|gráfico|grafico|cuadro|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|año|años|n|art|artículo|articulo|página|pagina|fase|periodo|período|desde|entre|hasta|aproximadamente)$/iu;
  var NOMBRE = "(?:(?:de|del|van|von|da|di|De|Del|Van|Von)\\s+(?:la\\s+|los\\s+|las\\s+|der\\s+)?)?\\p{Lu}[\\p{L}'’]*(?:-[\\p{L}'’]+)*";
  var UNIDAD = NOMBRE + '(?:\\s+' + NOMBRE + ')?';
  var UNION = '(?:\\s*,\\s*(?:(?:y|&|e|and)\\s+)?|\\s+(?:y|&|e|and)\\s+)';
  var RE_NARRATIVA = new RegExp('(' + UNIDAD + '(?:' + UNION + UNIDAD + ')*)(\\s*,?\\s+(?:et\\.?\\s*al\\.?|y colaboradores|y cols\\.?|y otros))?\\s*,?\\s*$', 'u');

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/[-‐‑–]/g, ' ').replace(/[“”"«».]/g, '').replace(/\s+/g, ' ').trim();
  }
  function crudo(s) { return String(s || '').toLowerCase().replace(/[-‐‑–]/g, ' ').replace(/[“”"«».]/g, '').replace(/\s+/g, ' ').trim(); }
  function anioNorm(a) {
    a = String(a).toLowerCase().replace(/\s+/g, '');
    var m = a.match(/^(?:s\.f\.|s\/f|sf|sinfecha|n\.d\.)(?:-([a-z]))?$/);
    if (m) return 'sf' + (m[1] || '');
    return a === 'enprensa' ? 'prensa' : a;
  }
  function anioTexto(a) { return a === '' ? 'sin año' : a.indexOf('sf') === 0 ? 's. f.' + (a.length > 2 ? '-' + a.slice(2) : '') : a === 'prensa' ? 'en prensa' : a; }
  function iniciales(nombre) {
    var s = nombre.split(/\s+/).filter(function (p) { return /^\p{Lu}/u.test(p); }).map(function (p) { return p[0]; }).join('');
    return s.length > 1 ? norm(s) : '';
  }
  function distancia(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 1; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }

  // ------------------------------------------------------------------ referencias
  var RE_TITULO_LISTA = /^\s*(?:\d+[.)]?\s*)?(referencias(?: bibliogr[áa]ficas)?|bibliograf[íi]a|lista de referencias|references)\s*:?\s*$/iu;
  var RE_FIN_LISTA = /^\s*(?:\d+[.)]?\s*)?(anexos?|ap[ée]ndices?)(\s+[A-Z0-9]{1,3})?\s*[:.]?\s*$/iu;

  function unirReferencias(texto) {
    var lineas = String(texto).replace(/\r/g, '').split('\n'), lista = [];
    lineas.forEach(function (l) {
      var t = l.replace(/\u00a0/g, ' ').replace(/^\s*(?:[•·▪*]|-\s|\[\d+\]|\d{1,3}[.)]\s)\s*/, '').trim();
      if (!t) { if (lista.length) lista[lista.length - 1].cerrada = true; return; }
      if (RE_TITULO_LISTA.test(t)) return;
      var previa = lista[lista.length - 1];
      var iniciaAutor = /^\p{Lu}[^()]{0,300}?\(/u.test(t) && RE_FECHA_REF.test(t) && !/^\((?:Ed|Eds|Coord|Comp)/.test(t);
      var personal = /^(?:(?:de|del|van|von)\s+)?\p{Lu}[\p{L}'’\- ]{1,40},\s*\p{Lu}\./u.test(t);
      // una lista de autores cortada a la mitad: la línea anterior quedó en coma o «y» y todavía no tiene fecha
      var autoresCortados = previa && !previa.cerrada && /(\.,|&|\.\sy)$/u.test(previa.texto) && !RE_FECHA_REF.test(previa.texto);
      var continua = autoresCortados || previa && !previa.cerrada && !iniciaAutor && (
        /^[\p{Ll}(\d]|^https?:|^doi/u.test(t) && !/^(de|del|van|von)\s+(?:la\s+|los\s+|las\s+|der\s+)?\p{Lu}/u.test(t) ||
        /[,&:\-–]$|\b(y|de|la|el|en)$/u.test(previa.texto) ||
        (!RE_FECHA_REF.test(previa.texto) && personal && /[,&]$/.test(previa.texto)) ||
        (!personal && !RE_FECHA_REF.test(t) && RE_FECHA_REF.test(previa.texto) && previa.texto.length > 40 && !/https?:\/\/\S+$/.test(previa.texto)));
      if (continua) previa.texto += ' ' + t; else lista.push({ texto: t });
    });
    return lista.map(function (x) { return x.texto; });
  }

  function leerReferencia(linea, i) {
    var r = { n: i + 1, texto: linea, autores: [], inst: '', sigla: '', anio: '', titulo: false, forma: [] };
    var m = linea.match(RE_FECHA_REF), parte;
    if (m) { r.anio = anioNorm(m[1]); parte = linea.slice(0, m.index); }
    else {
      var suelto = linea.match(/\b((?:1[6-9]|20)\d{2}[a-z]?)\b/);
      if (suelto) r.anio = suelto[1];
      parte = linea.split(/\(|\.\s(?=\p{Lu}\p{Ll}{2,})/u)[0];
      r.forma.push('No tiene la fecha entre paréntesis después del autor: (2020). o (s. f.).');
    }
    parte = parte.replace(/\s*\((?:eds?|coords?|comps?|orgs?|dirs?|editor(?:es)?|compilador(?:es)?|trads?)\.?\)\.?/giu, '').trim();
    var limpio = parte.replace(/(\p{Lu}\.)\s+(?:y|&|e)\s+/gu, '$1, ').replace(/\.\s*\.\s*\.|…/g, '');
    var re = /\s*,?\s*(?:&\s*|y\s+)?([^,&;()]+?),\s*((?:\p{Lu}[\p{Ll}]?\.[\s\-‐]*)+(?:Jr\.|Sr\.|III|II)?)/uy, a;
    if (!RE_INSTITUCION.test(parte)) while ((a = re.exec(limpio))) r.autores.push(a[1].replace(/^(y|&)\s+/, '').trim());
    if (!r.autores.length) {
      var completo = !RE_INSTITUCION.test(parte) && parte.match(/^((?:(?:de|del|van|von)\s+)?\p{Lu}[\p{L}'’\-]+(?:\s\p{Lu}[\p{L}'’\-]+)?),\s+\p{Lu}\p{Ll}{2,}/u);
      if (completo) {
        r.autores.push(completo[1]);
        r.forma.push('Usa iniciales, no nombres completos: «Apellido, N.».');
      } else {
        var sg = parte.match(/[\[(]([\p{Lu}]{2,12})[\])]\s*\.?$/u);
        if (sg) { r.sigla = norm(sg[1]); parte = parte.slice(0, sg.index); r.forma.push('En la lista de referencias el nombre de la institución va completo, sin la sigla. La sigla se presenta en la primera cita del texto.'); }
        r.inst = parte.replace(/[.\s]+$/, '').replace(/^["“«]|["”»]$/g, '');
        if (!r.inst) r.inst = linea.slice(0, 60);
        r.titulo = !RE_INSTITUCION.test(r.inst) && r.inst.split(/\s+/).length > 2 && /\s\p{Ll}{3,}/u.test(r.inst);
      }
    }
    var t = linea;
    if (/(recuperado|obtenido|disponible) (de|en):?\s*(https?|www)|retrieved from/iu.test(t)) r.forma.push('APA 7 pone la URL directa; «Recuperado de» solo se usa junto con la fecha de consulta.');
    if (/\bdoi:\s*10\.|dx\.doi\.org/i.test(t)) r.forma.push('Escribe el DOI como enlace: https://doi.org/xxxx.');
    if (/(https?:\/\/(?:dx\.)?doi\.org\/\S+|\bdoi:\s*10\.\S+)\.$/i.test(t)) r.forma.push('No pongas punto después del DOI.');
    if (/\.\s+(México(?: D\.?\s?F\.?)?|Madrid|Barcelona|Bogotá|Buenos Aires|Lima|Quito|Guayaquil|Cuenca|Santiago(?: de Chile)?|Caracas|La Habana|Nueva York|New York|Londres|London|Boston|Valencia|Sevilla)(?:,\s*[^:.]{2,25})?:\s+\p{Lu}/u.test(t)) r.forma.push('APA 7 no pide la ciudad de la editorial: deja solo el nombre de la editorial.');
    if (/\bet\.?\s*al\.?/i.test(parte)) r.forma.push('No se usa «et al.» en la lista: se escriben hasta 20 autores.');
    if (r.autores.length > 20) r.forma.push('Más de 20 autores: van los 19 primeros, puntos suspensivos y el último.');
    if (r.autores.length > 1 && /(\p{Lu}\.,?)\s+&\s+\p{Lu}/u.test(parte)) r.forma.push('Revisa: en textos en español suele usarse «y» en lugar de «&». Sigue la guía de tu universidad.');
    return r;
  }
  function etiquetaRef(r) {
    var a = r.autores.length ? r.autores[0] + (r.autores.length === 2 ? ' y ' + r.autores[1] : r.autores.length > 2 ? ' et al.' : '') : r.inst;
    return a + ' (' + anioTexto(r.anio) + ')';
  }

  function revisarLista(refs) {
    var vistos = {}, previa = null;
    function clave(r) { return r.autores.length ? r.autores.join(' ') : r.inst; }
    var col = new Intl.Collator('es', { sensitivity: 'base', ignorePunctuation: false });
    refs.forEach(function (r) {
      var k = norm((r.autores.length ? r.autores.join('|') : r.inst)) + '|' + r.anio;
      if (vistos[k]) r.forma.push('Mismos autores y año que la referencia ' + vistos[k] + ': si son obras distintas, usa ' + r.anio.slice(0, 4) + 'a y ' + r.anio.slice(0, 4) + 'b (en la lista y en el texto). Si es la misma, borra una.');
      else vistos[k] = r.n;
      if (previa && col.compare(clave(r).replace(/^(el|la|los|las|the)\s+/i, ''), clave(previa).replace(/^(el|la|los|las|the)\s+/i, '')) < 0) r.forma.push('Fuera de orden alfabético: debería ir antes de «' + etiquetaRef(previa) + '».');
      previa = r;
    });
  }

  // ------------------------------------------------------------------ texto
  function unirLineas(texto) {
    var l = String(texto).replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n'), p = [], i;
    for (i = 0; i < l.length; i++) {
      var t = l[i].trim();
      if (!t) { p.push(''); continue; }
      var u = p.length ? p[p.length - 1] : '';
      var abierta = u && (u.split('(').length > u.split(')').length);
      var cortada = u && u.length > 45 && !/[.:!?;»”"]$/.test(u) && /^[\p{Ll}(\d]/u.test(t);
      if (abierta || cortada || (u && /[,&]$/.test(u))) p[p.length - 1] = u + ' ' + t; else p.push(t);
    }
    return p.filter(Boolean);
  }
  function oracion(p, ini, fin) {
    var protegido = p.replace(/\b(et al|p|pp|párr|s|f|n|d|ej|Dr|Dra|Ing|Lic|vs|art|núm|Ed|Eds|cap|fig|cf|vid|aprox)\./giu, '$1\u0001').replace(/\b(\p{Lu})\./gu, '$1\u0001');
    var re = /[.!?]["”»]?\s+(?=[\p{Lu}¿¡"“«])/gu, m, a = 0, b = p.length;
    while ((m = re.exec(protegido))) {
      var corte = m.index + m[0].length;
      if (corte <= ini) a = corte; else if (m.index >= fin - 1) { b = m.index + 1; break; }
    }
    var s = p.slice(a, b).trim(), x = ini - a, largo = fin - ini;
    var antes = p.slice(a, ini), marca = p.slice(ini, fin), despues = p.slice(fin, b);
    if (s.length > 360) {
      if (antes.length > 180) antes = '… ' + antes.slice(-180).replace(/^\S*\s/, '');
      if (despues.length > 140) despues = despues.slice(0, 140).replace(/\s\S*$/, '') + ' …';
    }
    return { antes: antes.replace(/^\s+/, ''), marca: marca, despues: despues.replace(/\s+$/, ''), x: x, largo: largo };
  }

  function partirAutores(s) {
    return s.split(/\s*,\s*(?:(?:y|&|e|and)\s+)?|\s+(?:y|&|e|and)\s+/u).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function extraerCitas(parrafos, refs) {
    var citas = [], insts = [];
    refs.forEach(function (r) { if (r.inst) { insts.push(norm(r.inst)); if (r.sigla) insts.push(r.sigla); else if (RE_INSTITUCION.test(r.inst)) insts.push(iniciales(r.inst)); } });
    parrafos.forEach(function (orig, np) {
      // Obra reeditada «1900/1999»: se cruza por el segundo año. Se rellena con espacios para no mover las posiciones.
      var p = orig.replace(/\((\p{Lu}{2,12})\)/gu, '[$1]').replace(/(?<![\p{L}\d./-])(?:1[6-9]|20)\d{2}\/(?=(?:19|20)\d{2}(?![\d\/]))/gu, '     ');
      var re = /\(([^()]*)\)/g, m;
      while ((m = re.exec(p))) leerGrupo(m[1], m.index, m.index + m[0].length);
      function leerGrupo(dentro, ini, fin) {
        var previoAutor = null, huboLibre = false;
        dentro.split(';').forEach(function (seg, ns) {
          var forma = [], secundaria = '', s = seg.trim();
          var sec = s.match(RE_SEC);
          if (sec) {
            var primera = s.slice(0, sec.index).replace(/[,\s]+$/, '');
            if (!/como se cit/i.test(sec[1])) forma.push('Para una fuente secundaria escribe «como se citó en».');
            secundaria = primera || 'la obra original';
            s = s.slice(sec.index + sec[0].length);
          }
          var antesDe = s; while (antesDe !== (antesDe = antesDe.replace(RE_PREFIJO, ''))) { /* quita «véase», «según»… */ }
          s = antesDe;
          RE_ANIO.lastIndex = 0;
          var anios = [], a, primero = -1, largoPrimero = 0;
          while ((a = RE_ANIO.exec(s))) {
            if (/(\bpp?\.|\bpág[\p{L}]*\.?|\bpárr\.?|\bn\s?=)\s*$/iu.test(s.slice(0, a.index))) continue;
            if (primero < 0) { primero = a.index; largoPrimero = a[0].length; }
            else if (!/^[\s,y]*$/u.test(s.slice(primero + largoPrimero, a.index).replace(new RegExp(RE_ANIO.source, 'giu'), ''))) continue;
            anios.push(anioNorm(a[1]));
          }
          RE_ANIO.lastIndex = 0;
          if (!anios.length) {
            if (/^\p{Lu}[^,]*,\s*(\d{2}|\d{4}\d+)$/u.test(s)) citas.push({ np: np, ini: ini, fin: fin, texto: seg.trim(), malAnio: true, forma: [] });
            return;
          }
          var pre = s.slice(0, primero), coma = /,\s*$/.test(pre);
          var autor = pre.replace(/[,\s]+$/, '').replace(/^["“«]|["”»]$/g, '').trim();
          var cita = { np: np, ini: ini, fin: fin, texto: (sec ? 'como se citó en ' : '') + s.slice(0, primero + largoPrimero).replace(/\s+/g, ' ').trim(), anios: anios, forma: forma, secundaria: secundaria, narrativa: false, resto: s.slice(primero) };
          if (!autor) {
            if (previoAutor && ns > 0) { cita.nombres = previoAutor.nombres.slice(); cita.etal = previoAutor.etal; cita.entero = previoAutor.entero; cita.texto = previoAutor.entero + ', ' + cita.texto; }
            else if (ns === 0 || huboLibre) { if (!narrativa(cita, p.slice(Math.max(0, ini - 220), ini), sec)) return; }
            else return;
          } else {
            var sg = autor.match(/\s*\[([\p{Lu}]{2,12})\]$/u);
            if (sg) { cita.sigla = norm(sg[1]); cita.nombreLargo = autor.slice(0, sg.index); autor = cita.nombreLargo; }
            var et = autor.match(RE_ETAL);
            if (et) { cita.etal = true; revisarEtal(et[1], forma); autor = autor.replace(RE_ETAL, ' ').replace(/[,\s]+$/, '').trim(); }
            cita.entero = autor + (cita.etal ? ' et al.' : '');
            var conocida = insts.indexOf(norm(autor)) >= 0;
            if (!cita.sigla && ns === 0 && /^\p{Lu}{2,12}$/u.test(autor)) {
              // «Organización Mundial de la Salud (OMS, 2020)»: la sigla queda presentada por el texto anterior.
              var delante = norm(p.slice(Math.max(0, ini - 200), ini));
              for (var q = 0; q < refs.length; q++) {
                var ni = refs[q].inst && norm(refs[q].inst);
                if (ni && delante.slice(-ni.length) === ni) { cita.sigla = norm(autor); cita.nombreLargo = refs[q].inst; }
              }
            }
            if (!conocida) {
              var palabras = autor.split(/\s+/);
              if (!/^(?:(?:de|del|van|von|da|di|De|Del|Van|Von)\s+(?:la\s+|los\s+|las\s+|der\s+)?)?["“«]?\p{Lu}/u.test(autor) || /\d|[:=]/.test(autor) || NO_AUTOR.test(palabras[0]) || palabras.length > 14) { huboLibre = true; return; }
              if (/\b(de|en|desde|hasta) (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/iu.test(autor)) return;
              if (!coma && !cita.etal && palabras.length > 4) return;
            }
            if (!coma) { cita.sinComa = true; forma.push('Falta la coma entre el autor y el año.'); }
            if (/\s&\s/.test(autor)) forma.push('Revisa: en español suele usarse «y» en lugar de «&». Sigue la guía de tu universidad.');
            if (/\sand\s/.test(autor)) forma.push('Escribe «y» en lugar de «and».');
            cita.nombres = conocida || (RE_INSTITUCION.test(autor)) ? [autor] : partirAutores(autor);
          }
          if (/\bpág[\p{L}]*\.?\s*\d|\bpg\.\s*\d|\bp\s+\d/iu.test(seg)) forma.push('La página se abrevia «p.» (o «pp.» si son varias).');
          if (/(sin fecha|s\/f|\bsf\b|\bs\.f\.|\bn\.\s?d\.)/i.test(cita.resto || '')) forma.push('Sin fecha se escribe «s. f.» (con espacio).');
          previoAutor = cita;
          citas.push(cita);
        });
      }
    });
    function revisarEtal(t, forma) {
      if (/^et/i.test(t)) { if (!/^et al\.$/.test(t)) forma.push('Se escribe «et al.»: sin punto después de «et» y con punto después de «al».'); }
      else forma.push('APA 7 usa «et al.» en lugar de «' + t + '».');
    }
    function narrativa(cita, antes, sec) {
      antes = antes.replace(/[\s(]+$/, '');
      cita.narrativa = true;
      var sg = antes.match(/\s*\[([\p{Lu}]{2,12})\]$/u);
      if (sg) { cita.sigla = norm(sg[1]); antes = antes.slice(0, sg.index); }
      var na = norm(antes), i;
      for (i = 0; i < refs.length; i++) {
        var r = refs[i];
        if (!r.inst) continue;
        var claves = [norm(r.inst)];
        if (r.sigla) claves.push(r.sigla); else if (RE_INSTITUCION.test(r.inst)) claves.push(iniciales(r.inst));
        for (var k = 0; k < claves.length; k++) if (claves[k] && (na === claves[k] || na.slice(-claves[k].length - 1) === ' ' + claves[k])) {
          cita.nombres = [k ? claves[k].toUpperCase() : r.inst]; cita.entero = cita.nombres[0]; cita.texto = cita.entero + ' (' + cita.texto + ')'; return true;
        }
      }
      var m = antes.match(RE_NARRATIVA);
      if (!m) return false;
      var lista = m[1], previo = antes.slice(0, m.index);
      if (!/\s(y|&|e|and)\s/u.test(lista) && lista.indexOf(',') >= 0) lista = lista.slice(lista.lastIndexOf(',') + 1).trim();
      var nombres = partirAutores(lista).map(function (n) {
        var w = n.split(/\s+/);
        while (w.length && PALABRAS_SUELTAS.indexOf(w[0].toLowerCase()) >= 0 && !(w.length > 1 && /^(de|del)$/i.test(w[0]))) w.shift();
        return w.join(' ');
      }).filter(Boolean);
      // «adaptado de Himmel (2002)»: el «de» no es parte del apellido salvo que así esté en la lista.
      if (nombres.length && /^(de|del)\s/.test(nombres[0]) && !refs.some(function (r) { return norm(r.autores[0] || r.inst) === norm(nombres[0]); })) {
        if (!/\p{Lu}[\p{L}]+\s+$/u.test(previo)) nombres[0] = nombres[0].replace(/^(de|del)\s+(la\s+|los\s+|las\s+)?/, '');
      }
      if (!nombres.length || NO_AUTOR.test(nombres[nombres.length - 1].split(' ')[0])) return false;
      cita.dentroDeNombre = /\p{Lu}[\p{L}]+\s+(de|del|de la|de los)\s+$/u.test(previo) || (/^(de|del)\s/.test(nombres[0]) && /\p{Lu}[\p{L}]+\s+$/u.test(previo));
      if (nombres.length === 1 && /\s(de|del)\s/.test(nombres[0]) && /\p{Lu}[\p{L}]+\s+$/u.test(previo)) cita.dentroDeNombre = true;
      // «En Ecuador (2019)», «la pandemia de COVID (2020)»: un lugar o un suceso no es una cita segura.
      if (nombres.length === 1 && !m[2]) {
        var delante = antes.slice(0, antes.length - nombres[0].length);
        cita.quizaNoAutor = /(^|\s)(en|del|para|durante|desde|hasta)\s+$/iu.test(delante) || (/^\p{Lu}{2,}$/u.test(nombres[0]) && /(^|\s)de\s+$/iu.test(delante));
      }
      if (m[2]) { cita.etal = true; revisarEtal(m[2].replace(/^[\s,]+/, ''), cita.forma); }
      if (/\s&\s/.test(lista)) cita.forma.push('En cita narrativa (fuera del paréntesis) va «y», no «&».');
      cita.nombres = nombres;
      cita.entero = nombres.join(' y ') + (cita.etal ? ' et al.' : '');
      cita.texto = cita.entero + ' (' + (sec ? 'como se citó en ' : '') + cita.texto + ')';
      return true;
    }
    return citas;
  }

  // ------------------------------------------------------------------ cruce
  function mismoNombre(a, b) { return norm(a) === norm(b); }

  function candidatos(c, refs, siglas) {
    var n0 = norm(c.nombres[0]), entero = norm(c.nombres.join(' y '));
    var exactos = refs.filter(function (r) {
      if (r.autores.length) {
        if (mismoNombre(r.autores[0], c.nombres[0])) return true;
        // cita narrativa con una palabra de más delante: «Posteriormente García»
        if (c.narrativa && n0.split(' ').length > 1 && n0.slice(-norm(r.autores[0]).length - 1) === ' ' + norm(r.autores[0])) { c.nombres[0] = r.autores[0]; return true; }
        return false;
      }
      var ni = norm(r.inst);
      if (ni === n0 || ni === entero || (c.nombreLargo && ni === norm(c.nombreLargo))) return true;
      if (r.sigla && r.sigla === n0) return true;
      if (siglas[n0] && siglas[n0] === ni) return true;
      if (r.titulo && n0.split(' ').length >= 2 && ni.indexOf(n0) === 0) return true;
      return false;
    });
    return exactos;
  }

  function compatible(c, r) {
    if (!r.autores.length) return true;
    if (c.etal) return r.autores.length >= 3;
    if (c.nombres.length !== r.autores.length) return false;
    return c.nombres.every(function (n, i) { return mismoNombre(n, r.autores[i]); });
  }

  function cercanos(c, refs) {
    var n0 = norm(c.nombres[0]), sal = [];
    refs.forEach(function (r) {
      var primero = norm(r.autores.length ? r.autores[0] : r.inst), motivo = '';
      var w = primero.split(' '), v = n0.split(' ');
      if (r.autores.length && (w.length > 1 || v.length > 1) && (w.indexOf(n0) >= 0 || v.indexOf(primero) >= 0)) motivo = 'El apellido coincide solo en parte: la referencia dice «' + r.autores[0] + '». Usa en el texto los mismos apellidos de la lista.';
      else if (r.autores.slice(1).some(function (a) { return norm(a) === n0; })) motivo = '«' + c.nombres[0] + '» aparece como segundo autor o posterior. La cita debe empezar por el primer autor, en el orden de la referencia.';
      else if (n0.length >= 4 && distancia(n0, primero) <= (n0.length >= 8 ? 2 : 1)) motivo = 'Se parece a «' + (r.autores[0] || r.inst) + '»: revisa cómo está escrito.';
      else if (!r.autores.length && RE_INSTITUCION.test(r.inst) && iniciales(r.inst) === n0) motivo = 'Puede ser la sigla de «' + r.inst + '», pero no la presentas en el texto. En la primera cita escribe el nombre completo y la sigla.';
      else if (!r.autores.length && n0.length > 5 && primero.indexOf(n0) >= 0) motivo = 'Coincide con parte del nombre o título «' + r.inst + '».';
      if (motivo) sal.push({ r: r, motivo: motivo, anio: c.anios.indexOf(r.anio) >= 0 });
    });
    sal.sort(function (a, b) { return (b.anio ? 1 : 0) - (a.anio ? 1 : 0); });
    return sal;
  }

  function cruzar(citas, refs, parrafos) {
    var siglas = {}, res = [];
    citas.forEach(function (c) { if (c.sigla && c.nombreLargo) siglas[c.sigla] = norm(c.nombreLargo); });
    citas.forEach(function (c) {
      if (c.sigla && c.narrativa && c.nombres) siglas[c.sigla] = norm(c.nombres[0]);
      var o = oracion(parrafos[c.np], c.ini, c.fin);
      var base = { cita: c.texto, parrafo: c.np + 1, oracion: o, forma: c.forma.slice(), secundaria: c.secundaria, ref: null, refs: [] };
      if (c.malAnio) { base.estado = 'revisar'; base.motivo = 'El año no tiene cuatro cifras.'; res.push(base); return; }
      c.anios.forEach(function (anio) {
        var x = { cita: c.anios.length > 1 ? c.entero + ', ' + anioTexto(anio) : c.texto, parrafo: base.parrafo, oracion: o, forma: c.forma.slice(), secundaria: c.secundaria, ref: null, refs: [], estado: 'ok', motivo: '' };
        var todos = candidatos(c, refs, siglas);
        var comp = todos.filter(function (r) { return compatible(c, r); });
        var exactas = comp.filter(function (r) { return r.anio === anio; });
        var mismoAnio = todos.filter(function (r) { return r.anio === anio; });
        if (exactas.length === 1) x.ref = exactas[0];
        else if (exactas.length > 1) { x.estado = 'revisar'; x.ref = exactas[0]; x.refs = exactas; x.motivo = 'Hay ' + exactas.length + ' referencias que sirven para esta cita. Diferéncialas (2020a, 2020b) o agrega autores hasta que se distingan.'; }
        else if (mismoAnio.length) {
          x.ref = mismoAnio[0];
          var na = x.ref.autores.length, nc = c.nombres.length;
          if (na >= 3 && !c.etal && nc === 1) x.forma.push('La referencia tiene ' + na + ' autores: en el texto va «' + x.ref.autores[0] + ' et al.».');
          else if (na >= 3 && !c.etal) x.forma.push('Con 3 o más autores, APA 7 cita «' + x.ref.autores[0] + ' et al.» desde la primera vez.');
          else if (na === 2 && c.etal) x.forma.push('Con 2 autores no se usa «et al.»: escribe «' + x.ref.autores.join(' y ') + '».');
          else if (na === 2 && nc === 1) x.forma.push('La referencia tiene 2 autores: cita los dos, «' + x.ref.autores.join(' y ') + '».');
          else { x.estado = 'revisar'; x.motivo = 'El año coincide, pero los autores no son los mismos que en «' + etiquetaRef(x.ref) + '».'; }
        } else if (comp.length || todos.length) {
          var de = comp.length ? comp : todos;
          x.estado = 'anio'; x.ref = de[0]; x.refs = de;
          x.motivo = 'En el texto dice ' + anioTexto(anio) + ' y en la lista ' + de.map(function (r) { return anioTexto(r.anio); }).join(' o ') + '.';
          if (!comp.length) x.motivo += ' Además, los autores no coinciden del todo.';
        } else {
          var cer = cercanos({ nombres: c.nombres, anios: [anio] }, refs);
          if (cer.length) { x.estado = 'revisar'; x.ref = cer[0].r; x.motivo = cer[0].motivo + (cer[0].anio ? '' : ' Además el año es distinto.'); }
          else if (c.dentroDeNombre) { x.estado = 'revisar'; x.motivo = 'Puede ser parte de un nombre largo (una ley o una institución) y no una cita de autor. Si es una cita, no está en la lista.'; }
          else if (c.quizaNoAutor) { x.estado = 'revisar'; x.motivo = 'Puede ser un lugar o un suceso seguido del año, y no una cita. Si es un autor, no está en la lista.'; }
          else if (c.sinComa) { x.estado = 'revisar'; x.motivo = 'Parece una cita sin coma y no está en la lista.'; }
          else { x.estado = 'falta'; x.motivo = 'No hay una referencia con este autor.'; }
        }
        if (x.ref && x.estado !== 'revisar' && x.ref.autores.length) {
          var dif = c.nombres.some(function (n, i) { return x.ref.autores[i] && mismoNombre(n, x.ref.autores[i]) && crudo(n) !== crudo(x.ref.autores[i]); });
          if (dif) x.forma.push('El apellido no está escrito igual que en la lista (revisa tildes y ñ): «' + x.ref.autores.join(', ') + '».');
        }
        res.push(x);
      });
    });
    return res;
  }

  function citasSinPagina(parrafos) {
    var sal = [];
    parrafos.forEach(function (p, np) {
      var re = /[“«"]([^“”«»"]{25,600})["”»]/g, m;
      while ((m = re.exec(p))) {
        if (m[1].trim().split(/\s+/).length < 6) continue;
        var fin = m.index + m[0].length, despues = p.slice(fin, fin + 90);
        var par = despues.match(/^[\s.,;:]*(?:[\p{Ll}][^()“”"«»]{0,40})?\(([^()]*)\)/u);
        if (!par) {
          // «Según Arias (2012): "…"» sin página ni antes ni después de la cita.
          var antes = p.slice(Math.max(0, m.index - 120), m.index);
          if (/\p{Lu}[\p{L}'’\-]+(?:\s+et al\.)?\s*\((?:19|20)\d{2}[a-z]?\)[^()“”«»".]{0,80}$/u.test(antes) && !/^[^()]{0,60}\((?:pp?\.|párr)/iu.test(despues))
            sal.push({ parrafo: np + 1, oracion: oracion(p, m.index, fin) });
          continue;
        }
        RE_ANIO.lastIndex = 0;
        var tieneAnio = RE_ANIO.test(par[1]); RE_ANIO.lastIndex = 0;
        if (tieneAnio && !/(\bpp?\.?\s*\d|\bpárr|\bpág|\bsecci[óo]n|\bcap[íi]tulo|\bminuto|\d:\d\d)/iu.test(par[1])) sal.push({ parrafo: np + 1, oracion: oracion(p, m.index, fin + par[0].length) });
      }
    });
    return sal;
  }

  function analizar(texto, textoRefs) {
    var parrafos = unirLineas(texto);
    var refs = unirReferencias(textoRefs).map(leerReferencia);
    revisarLista(refs);
    var citas = cruzar(extraerCitas(parrafos, refs), refs, parrafos);
    var estado = {};
    citas.forEach(function (c) {
      var lista = c.refs.length ? c.refs : c.ref ? [c.ref] : [];
      lista.forEach(function (r) { if (c.estado !== 'revisar') estado[r.n] = 'citada'; else if (!estado[r.n]) estado[r.n] = 'posible'; });
    });
    refs.forEach(function (r) { r.uso = estado[r.n] || 'sin'; r.etiqueta = etiquetaRef(r); });
    var numericas = (String(texto).match(/\[\d{1,3}(?:\s*[,–-]\s*\d{1,3})*\]/g) || []).length;
    return { referencias: refs, citas: citas, sinPagina: citasSinPagina(parrafos), numericas: numericas, parrafos: parrafos.length };
  }

  // Separa el cuerpo de la lista de referencias cuando todo viene junto (p. ej. desde un .docx).
  function separar(lineas) {
    var i, ini = -1, fin = lineas.length;
    for (i = lineas.length - 1; i >= 0; i--) if (RE_TITULO_LISTA.test(lineas[i])) { ini = i; break; }
    if (ini < 0) return { texto: lineas.join('\n'), refs: '', encontrado: false };
    for (i = ini + 1; i < lineas.length; i++) if (RE_FIN_LISTA.test(lineas[i])) { fin = i; break; }
    return { texto: lineas.slice(0, ini).concat(lineas.slice(fin)).join('\n'), refs: lineas.slice(ini + 1, fin).filter(function (l) { return l.trim(); }).join('\n'), encontrado: true };
  }

  var api = { analizar: analizar, separar: separar, unirReferencias: unirReferencias, anioTexto: anioTexto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.Citas = api;
})(this);
