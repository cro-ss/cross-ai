/* Motor de revisión de calcos del inglés. Reglas fijas; no usa red ni guarda el texto. */
(function (raiz) {
  'use strict';
  var B = '(?<![\\p{L}\\p{N}_])', E = '(?![\\p{L}\\p{N}_])';
  var F = {
    comillas: 'https://www.rae.es/dpd/comillas',
    mayus: 'https://www.rae.es/espanol-al-dia/mayuscula-o-minuscula-en-los-meses-los-dias-de-la-semana-y-las-estaciones-del-ano',
    titulos: 'https://www.rae.es/buen-uso-espa%C3%B1ol/las-may%C3%BAsculas-en-los-t%C3%ADtulos',
    pct: 'https://www.rae.es/dpd/porcentajes',
    simbolo: 'https://www.rae.es/dpd/s%C3%ADmbolo',
    numeros: 'https://www.rae.es/dpd/n%C3%BAmeros',
    gerundio: 'https://www.rae.es/dpd/gerundio'
  };
  function re(p, extra) { return new RegExp(B + '(?:' + p + ')' + E, 'giu' + (extra || '')); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // Formas de un verbo regular en -ar (las que aparecen en manuales y oficios).
  function ar(raizV) { return raizV + '(?:ar|a|as|an|o|amos|ando|ado|ada|ados|adas|ó|aron|ará|arán|aría|arían|e|en|es)'; }

  // [id, nivel, categoría, patrón, por qué, alternativa, fuente]
  var REGLAS = [
    ['tomar-lugar', 'error', 'Calco léxico', '(?:toma|toman|tomó|tomaron|tomará|tomarán|tomar|tomando|tome|tomen) lugar(?= (?:el|la|los|las|en|entre|durante|del|cada|antes|después|mañana|hoy|cuando)' + E + '|\\s*[.,;]|\\s*$)', 'Calco de «take place».', 'tener lugar, celebrarse, ocurrir'],
    ['hacer-sentido', 'error', 'Calco léxico', '(?:hace|hacen|hizo|hará|haga|hacer|haría) (?:(?:mucho|ningún|algún|todo el) )?sentido', 'Calco de «make sense».', 'tener sentido'],
    ['supuesto-a', 'error', 'Calco sintáctico', '(?:estoy|estás|está|estamos|están|estaba|estaban|estar) supuest[oa]s? a', 'Calco de «to be supposed to».', 'se supone que…, deber'],
    ['en-orden-para', 'error', 'Calco sintáctico', 'en orden (?:para|de(?= \\p{L}+[aei]r' + E + '))', 'Calco de «in order to».', 'para'],
    ['en-adicion', 'error', 'Calco léxico', 'en adición(?: a)?', 'Calco de «in addition (to)».', 'además, además de'],
    ['otra-mano', 'error', 'Calco léxico', 'en la otra mano(?=\\s*,)', 'Calco de «on the other hand».', 'por otra parte, en cambio'],
    ['libre-cargo', 'error', 'Calco léxico', 'libres? de cargos?', 'Calco de «free of charge».', 'gratis, sin costo'],
    ['fuera-orden', 'revisar', 'Calco léxico', 'fuera de orden', 'Si traduce «out of order» (equipo dañado), es un calco.', 'averiado, fuera de servicio'],
    ['de-vuelta', 'error', 'Calco sintáctico', '(?:llam|pag)(?:ar|a|an|aré|aremos|ó|e|en)(?:le|les|lo|nos|me)? (?:de vuelta|para atrás)|llám(?:e|en)(?:me|nos|le|les|lo) (?:de vuelta|para atrás)', 'Calco de «call back» o «pay back».', 'devolver la llamada; reembolsar, devolver'],
    ['copia-dura', 'error', 'Calco léxico', 'copias? duras?', 'Calco de «hard copy».', 'copia impresa'],
    ['aplicar-puesto', 'error', 'Falso amigo', ar('aplic') + ' (?:para|a|por) (?:(?:el|la|un|una|su|este|esta) )?(?:puesto|empleo|trabajo|beca|vacante|cargo|préstamo|crédito|visa|visado|permiso|licencia|subsidio)', 'Calco de «apply for».', 'solicitar, postularse a'],
    ['aplicar-para', 'revisar', 'Falso amigo', ar('aplic') + ' para', 'Puede ser calco de «apply for» (solicitar).', 'solicitar, postularse; o mantenga «aplicar» si significa poner algo sobre algo'],
    ['cuidar-posesivo', 'error', 'Posesivo a la inglesa', '(?:lave|lávese|seque|proteja|cubra|mantenga|retire|aleje) (?:(?:bien|siempre) )?sus (?:manos|ojos|pies|dedos|brazos|oídos)', 'En español el cuerpo lleva artículo y el verbo lleva «se».', 'lávese las manos, protéjase los ojos, mantenga alejadas las manos'],
    ['estaremos-ndo', 'revisar', 'Gerundio', '(?:estaré|estará|estaremos|estarán) (?:(?:le|les|lo|la|los|las) )?(?:envi|contact|inform|realiz|revis|comunic|proced)(?:ando|iendo)(?:le|les|lo|la)?', 'Futuro progresivo calcado de «will be …-ing».', 'enviaremos, informaremos, realizaremos'],
    ['estar-siendo', 'revisar', 'Voz pasiva', '(?:está|están|estaba|estaban|estará|estarán) siendo \\p{L}+(?:ado|ada|ados|adas|ido|ida|idos|idas)', 'Pasiva progresiva calcada de «is being …ed».', 'se está revisando, se revisa'],
    ['nivel-de', 'revisar', 'Muletilla', 'a nivel de', 'Si no hay altura ni jerarquía, sobra.', 'en, en cuanto a, entre'],
    ['base-a', 'revisar', 'Preposición', 'en base a', 'Giro desaconsejado en el uso cuidado.', 'con base en, a partir de, según'],
    ['acuerdo-a', 'revisar', 'Preposición', 'de acuerdo a', 'En textos formales se prefiere «con».', 'de acuerdo con, según'],
    ['jugar-rol', 'revisar', 'Calco léxico', '(?:juega|juegan|jugó|jugará|jugar|jugando) un (?:papel|rol)', 'Calco de «play a role».', 'desempeñar un papel, cumplir una función, influir'],
    ['hacer-diferencia', 'revisar', 'Calco léxico', '(?:hace|hacen|hará|hacer) una diferencia', 'Calco de «make a difference».', 'marcar la diferencia, influir'],
    ['consistente-con', 'revisar', 'Falso amigo', 'consistentes? con', 'Calco de «consistent with».', 'coherente con, acorde con'],
    ['manera-consistente', 'revisar', 'Falso amigo', 'de (?:manera|forma) consistente|consistentemente', 'Calco de «consistently».', 'de forma uniforme, de manera constante'],
    ['final-del-dia', 'revisar', 'Calco léxico', 'al final del día', 'Si no habla de la hora, es «at the end of the day».', 'en definitiva, a fin de cuentas'],
    ['en-control', 'revisar', 'Calco léxico', '(?:está|están|estar) en control de', 'Calco de «be in control of».', 'controlar, estar a cargo de'],
    ['note-que', 'revisar', 'Calco léxico', '(?:por favor,? )?(?:note|notar|nótese) que', 'Calco de «note that».', 'tenga en cuenta que, observe que'],
    ['por-favor', 'revisar', 'Registro', 'por favor,? (?:asegúrese|lea|siga|verifique|revise|consulte|no)', 'Los manuales en español no suelen usar «please».', 'quite «por favor»: «Lea…», «Verifique…»'],
    ['seguridad-primero', 'revisar', 'Calco sintáctico', 'seguridad primero', 'Orden calcado de «safety first».', 'la seguridad es lo primero'],
    ['puede-ser-capaz', 'revisar', 'Perífrasis', '(?:es|son|será|serán) capa(?:z|ces) de', 'Con objetos, suele calcar «is able to».', 'puede, pueden'],
    ['soportar', 'revisar', 'Falso amigo', 'soport(?:a|an|ar|e|en|ado|ada)(?! (?:(?:el|la|las|los|una?) )?(?:carga|cargas|peso|esfuerzos?|presión|temperaturas?|empujes?|tráfico|tránsito|losas?|vigas?|cubierta|techo|estructura))(?! (?:por|sobre) )', 'Si traduce «support» (software, formatos), es un calco.', 'admitir, ser compatible con'],
    ['eventualmente', 'revisar', 'Falso amigo', 'eventualmente', 'En español es «quizá, si se da el caso», no «al final».', 'finalmente, con el tiempo', null, ['eventually']],
    ['actualmente', 'revisar', 'Falso amigo', 'actualmente', 'Significa «hoy en día», no «en realidad».', 'en realidad, de hecho', null, ['actually'], true],
    ['actual', 'revisar', 'Falso amigo', 'actual(?:es)?', 'Significa «presente», no «real».', 'real, efectivo', null, ['actual', 'current|present'], true],
    ['libreria', 'revisar', 'Falso amigo', 'librerías?', 'En informática, «library» es biblioteca.', 'biblioteca', null, ['library|libraries', 'bookshop|bookstore']],
    ['remover', 'revisar', 'Falso amigo', 'remu[eé]v(?:a|e|an|en|alo|ala|alos|alas)|remov(?:er|ido|ida|iendo)', '«Remover» es mover o agitar; «remove» es quitar.', 'quitar, retirar, desmontar', null, ['remove|removes|removed|removing', 'stir']],
    ['asumir', 'revisar', 'Falso amigo', 'asum(?:e|a|en|an|ir|imos|iendo) que', 'Si traduce «assume», es «suponer».', 'suponer que', null, ['assume|assumes|assumed|assuming']],
    ['sensible', 'revisar', 'Falso amigo', 'sensibles?', '«Sensible» inglés es «sensato».', 'sensato, razonable', null, ['sensible', 'sensitive'], true],
    ['exito', 'revisar', 'Falso amigo', 'éxito', '«Exit» es salida, no éxito.', 'salida', null, ['exit', 'success|successful|succeed|successfully'], true],
    ['largo', 'revisar', 'Falso amigo', 'larg[oa]s?', '«Large» es grande, no largo.', 'grande, amplio', null, ['large', 'long|length'], true],
    ['evidencia', 'revisar', 'Falso amigo', 'evidencias?', '«Evidence» suele ser prueba o indicio.', 'prueba, indicio, registro', null, ['evidence'], true],
    ['asistir', 'revisar', 'Falso amigo', 'asist(?:e|a|en|an|ir|irá|irán|imos|iendo)(?:le|les|lo|la|nos)?', '«Assist» es ayudar; «asistir» suele ser acudir.', 'ayudar', null, ['assist|assists|assisting', 'attend|attends|attended'], true],
    ['pretender', 'revisar', 'Falso amigo', 'pretend(?:e|a|en|an|er|iendo)', '«Pretend» es fingir.', 'fingir', null, ['pretend|pretends|pretending']],
    ['introducir', 'revisar', 'Falso amigo', 'introduc(?:e|en|ir|imos|iendo)(?:me|se|lo|la|le)? (?:a|al)', 'Si traduce «introduce (someone)», es «presentar».', 'presentar', null, ['introduce|introduces|introducing'], true],
    ['realizar', 'revisar', 'Falso amigo', 'realiz(?:ó|a|an|ar|aron|amos) que', '«Realize» es darse cuenta.', 'darse cuenta de que', null, ['realize|realized|realizes|realise|realised']],
    ['facilidades', 'revisar', 'Falso amigo', 'facilidades(?! de pago)', 'Si traduce «facilities», son instalaciones.', 'instalaciones', null, ['facility|facilities']],
    ['entrenamiento', 'revisar', 'Léxico', 'entrenamientos?', 'En el trabajo se suele preferir «capacitación» o «formación».', 'capacitación, formación'],
    ['ordenar', 'revisar', 'Falso amigo', 'orden(?:ar|e|en) (?:(?:una?|el|la|los|las|sus?|más) )?(?:pieza|repuesto|material|producto|suministro|unidad)(?:e?s)?', 'Si traduce «order» (comprar), es «pedir».', 'pedir, encargar, solicitar'],
    ['correr', 'revisar', 'Calco léxico', '(?:corr(?:a|e|er|en|an)) (?:el|la|un|una) (?:programa|software|aplicación|prueba|negocio|empresa|instalador)', 'Calco de «run».', 'ejecutar, dirigir, hacer (una prueba)'],
    ['copia-anglicismo', 'error', 'Anglicismo', 'acces(?:ar|a|e|en|ando|ado|ó)|printe(?:ar|a|e|ado)|delet(?:ear|ea|ee|eado)|sete(?:ar|a|e|ado|o|os)|click(?:ear|ea|eado)?(?= |[.,;])', 'Anglicismo con alternativa asentada.', 'acceder, imprimir, eliminar, configurar, clic'],
    ['anglicismo', 'revisar', 'Anglicismo', 'customiz(?:ar|a|ado|ada|ados|adas)|feedback|staff|performance|backup|password|username|link|linkear|cheque(?:ar|a|e|en|ado)|resete(?:ar|a|e|en|ado)|email|e-mail|checklist|parquear|target|layout', 'Extranjerismo con equivalente en español.', 'personalizar, comentarios, personal, rendimiento, respaldo, contraseña, usuario, enlace, revisar, restablecer, correo, lista de control, estacionar, objetivo, distribución'],
    ['cubierta-pared', 'error', 'Calco léxico', 'pared(?:es)? secas?|plan(?:os)? de piso|piedra de milla|sombrero duro|piso de tierra(?= principal)|trabajo de red|planos? de tienda|dibujos? de tienda', 'Traducción palabra por palabra de un término técnico.', 'placa de yeso, plano de planta, hito, casco, red, planos de taller'],
    ['linea-muerta', 'revisar', 'Calco léxico', 'línea muerta', 'Si traduce «deadline» es un calco. En electricidad, una línea sin tensión sí se llama así.', 'fecha límite, plazo'],
    ['titulo-oficial', 'revisar', 'Puntuación a la inglesa', 'y/o', 'Casi siempre basta «o»; «y/o» calca «and/or».', 'o; «A, B o ambos»']
  ];

  var GER_PERM = /^(cuando|blando|mando|bando|contrabando|comando|considerando|dividendo|sumando|multiplicando|atuendo|estruendo|remiendo|reverendo|segundo|orlando|fernando|armando|rolando)$/i;
  var INGLES = 'the|and|of|with|for|from|this|that|these|those|must|shall|should|will|before|after|when|while|warning|caution|danger|note|remove|check|install|replace|ensure|switch|unit|device|manual|only|not|your|you|please|into|each|use|using|used|are|is|be|have|been|which|where|then|than|until|always|never|keep|make|sure|press|turn|open|close|set|side|cover|wire|power|off|at|by|or|if|it|as|to|in|on';
  var INGLES_SEGURAS = INGLES.split('|').filter(function (w) { return ['at', 'by', 'or', 'if', 'it', 'as', 'to', 'in', 'on', 'note', 'set', 'is', 'be', 'off', 'manual', 'use', 'side'].indexOf(w) < 0; }).join('|');

  function protegidas(t) { // direcciones, correos y código: no se revisan
    var z = [], m, r = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+\.[\w.]+|`[^`\n]*`/g;
    while ((m = r.exec(t))) z.push([m.index, m.index + m[0].length]);
    return z;
  }

  function analizar(texto, op) {
    op = op || {};
    var t = String(texto || '').replace(/\r\n?/g, '\n'), o = String(op.original || '').replace(/\r\n?/g, '\n');
    var H = [], zonas = protegidas(t), vistos = {};
    var oMin = o.toLowerCase();
    function enOriginal(lista) { return new RegExp('\\b(?:' + lista + ')\\b', 'i').test(oMin); }
    function add(id, nivel, cat, ini, fin, regla, alt, fuente, frag) {
      if (ini >= 0) {
        if (zonas.some(function (z) { return ini < z[1] && fin > z[0]; })) return;
        var k = id + ':' + ini; if (vistos[k]) return; vistos[k] = 1;
      }
      H.push({ id: id, nivel: nivel, cat: cat, ini: ini, fin: fin, frag: frag != null ? frag : t.slice(ini, fin), regla: regla, alt: alt || '', fuente: fuente || '' });
    }
    function cada(r, fn, s) { var m; r.lastIndex = 0; s = s == null ? t : s; while ((m = r.exec(s))) { fn(m); if (!m[0].length) r.lastIndex++; } }

    REGLAS.forEach(function (R) {
      var trig = R[7];
      cada(re(R[3]), function (m) {
        var nivel = R[1], regla = R[4];
        if (trig && o) {
          var hayT = enOriginal(trig[0]), hayLeg = trig[1] && enOriginal(trig[1]);
          if (!hayT) return;                          // hay original y no trae el término inglés: la palabra es legítima
          if (hayT && !hayLeg) { nivel = 'error'; regla += ' El original dice «' + trig[0].split('|')[0] + '».'; }
        } else if (R[8]) return;
        var alt = R[5];
        if (R[0] === 'cubierta-pared') alt = /^pared/i.test(m[0]) ? 'placa de yeso' : /piso$/i.test(m[0]) && /^plan/i.test(m[0]) ? 'plano de planta' : /^piso/i.test(m[0]) ? 'planta baja' :
          /^piedra/i.test(m[0]) ? 'hito' : /^sombrero/i.test(m[0]) ? 'casco de seguridad' : /^trabajo/i.test(m[0]) ? 'red' : 'planos de taller';
        add(R[0], nivel, R[2], m.index, m.index + m[0].length, regla, alt, R[6]);
      });
    });
    // Si una regla concreta ya cubre el mismo tramo, se quita la genérica.
    H = H.filter(function (a) {
      if (a.id === 'aplicar-para') return !H.some(function (b) { return b.id === 'aplicar-puesto' && b.ini === a.ini; });
      return true;
    });

    // ---- Comillas
    cada(/"[^"\n]{1,200}"|“[^”\n]{1,200}”/g, function (m) {
      if (/\d$/.test(t.slice(0, m.index))) return;
      add('comillas', 'revisar', 'Comillas', m.index, m.index + m[0].length, 'La RAE recomienda usar primero las comillas latinas.', '«' + m[0].slice(1, -1).replace(/[.,]$/, '') + '»', F.comillas);
    });
    cada(/(?<!\b(?:etc|Sr|Sra|Dr|Ud|Uds))[.,](?:”|»|"(?=\s|$))/gm, function (m) {
      if (m[0].slice(-1) === '"' && (t.slice(t.lastIndexOf('\n', m.index) + 1, m.index).split('"').length - 1) % 2 === 0) return;
      add('punto-comillas', 'error', 'Puntuación a la inglesa', m.index, m.index + 2, 'En español el punto y la coma van después de las comillas de cierre.', m[0][1] + m[0][0], F.comillas);
    });
    // ---- Signos de apertura
    cada(/[^.!?\n…]*[?!]/g, function (m) {
      var s = m[0], c = s.slice(-1), ab = c === '?' ? '¿' : '¡';
      if (s.indexOf(ab) < 0 && /\p{L}{2}/u.test(s)) {
        // "¿Sí? No." y "¿Qué?!" ya abren antes del último punto
        var antes = t.slice(Math.max(0, m.index - 200), m.index);
        if (antes.lastIndexOf(ab) > antes.lastIndexOf(c)) return;
        var i = m.index + s.length - s.replace(/^\s+/, '').length;
        add('signo-apertura', 'error', 'Puntuación a la inglesa', i, m.index + s.length, 'Falta el signo de apertura «' + ab + '».', ab + '…' + c);
      }
    });
    // ---- Porcentaje y unidades
    cada(/\d%/g, function (m) { add('pct', 'revisar', 'Símbolos', m.index, m.index + 2, 'La RAE pide un espacio entre la cifra y %. Ignore si su guía de estilo dice otra cosa.', m[0][0] + ' %', F.pct); });
    cada(/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)? ?(Kg|KG|Kgs|kgs|Km|KM|Kms|kms|Cm|CM|cms|mms|mts|Mts|mtr|mtrs|lts|Lts|ltr|grs|Grs|gr|hrs|Hrs|seg|Seg)(?![\p{L}\p{N}])/gu, function (m) {
      var mapa = { kg: 'kg', kgs: 'kg', km: 'km', kms: 'km', cm: 'cm', cms: 'cm', mms: 'mm', mts: 'm', mtr: 'm', mtrs: 'm', lts: 'L', ltr: 'L', grs: 'g', gr: 'g', hrs: 'h', seg: 's' };
      add('simbolo', 'error', 'Símbolos', m.index, m.index + m[0].length, 'Los símbolos de unidades no llevan plural ni mayúsculas propias.', m[0].replace(/ ?\p{L}+$/u, '') + ' ' + mapa[m[1].toLowerCase()], F.simbolo);
    });
    cada(/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?(mm|cm|m|km|kg|g|h|min|s|V|W|kW|Hz|kPa|MPa|L|mL)(?![\p{L}\p{N}])/gu, function (m) {
      add('espacio-unidad', 'revisar', 'Símbolos', m.index, m.index + m[0].length, 'Entre la cifra y el símbolo va un espacio.', m[0].slice(0, -m[1].length) + ' ' + m[1], F.simbolo);
    });
    cada(/\d ?(?:mm|cm|km|kg|MPa|kPa)\.(?= +\p{Ll})/gu, function (m) { add('simbolo-punto', 'error', 'Símbolos', m.index, m.index + m[0].length, 'Los símbolos no llevan punto.', m[0].slice(0, -1), F.simbolo); });
    cada(/\d[\d.,]* ?(?:psi|lbs?|ft|gal|°F|mph)(?![\p{L}])/gu, function (m) { add('imperial', 'revisar', 'Unidades', m.index, m.index + m[0].length, 'Unidad del sistema inglés. Confirme si su documento debe convertirla o dar ambas.', 'valor en SI (con el original entre paréntesis)'); });

    // ---- Decimales y millares
    var conv = op.decimal || 'auto';
    var SIN = /(?:versión|version|v\.|sección|seccion|numeral|capítulo|capitulo|figura|fig\.|tabla|apartado|artículo|articulo|art\.|punto|revisión|rev\.|norma|ISO|INEN|ASTM)\s*(?:n\.?º\s*)?$/i;
    var nums = [];
    cada(/(?<![\d.,])\d+(?:[.,]\d+)+(?![\d]|[.,]\d)/g, function (m) {
      if (SIN.test(t.slice(Math.max(0, m.index - 20), m.index))) return;
      nums.push({ v: m[0], i: m.index });
    });
    var conComa = nums.filter(function (n) { return /^\d+,(\d{1,2}|\d{4,})$/.test(n.v); });
    var conPunto = nums.filter(function (n) { return /^\d+\.(\d{1,2}|\d{4,})$/.test(n.v); });
    if (conv === 'auto' && conComa.length && conPunto.length) {
      (conComa.length >= conPunto.length ? conPunto : conComa).forEach(function (n) {
        add('decimal-mezcla', 'error', 'Decimales', n.i, n.i + n.v.length, 'El texto mezcla coma y punto decimal. Use uno solo.', conComa.length >= conPunto.length ? n.v.replace('.', ',') : n.v.replace(',', '.'), F.numeros);
      });
    }
    nums.forEach(function (n) {
      var v = n.v, fin = n.i + v.length;
      if (/^\d{1,3}(,\d{3})+\.\d+$/.test(v) || /^\d{1,3}(,\d{3}){2,}$/.test(v)) add('millar-coma', 'error', 'Decimales', n.i, fin, 'Coma de millares a la inglesa. La RAE separa los millares con un espacio.', millares(v).replace('.', conv === 'punto' ? '.' : ','), F.numeros);
      else if (/^[1-9]\d{0,2},\d{3}$/.test(v)) add('millar-duda', 'revisar', 'Decimales', n.i, fin, '¿Millar o decimal? Escrito así puede leerse de las dos formas.', 'millar: ' + millares(v) + ' · decimal: deje claro el separador', F.numeros);
      else if (conv === 'coma' && /^\d+\.(\d{1,2}|\d{4,})$/.test(v)) add('decimal-punto', 'error', 'Decimales', n.i, fin, 'Usted pidió coma decimal (la RAE también admite el punto).', v.replace('.', ','), F.numeros);
      else if (conv === 'punto' && /^\d+,(\d{1,2}|\d{4,})$/.test(v)) add('decimal-coma', 'error', 'Decimales', n.i, fin, 'Usted pidió punto decimal (la RAE también admite la coma).', v.replace(',', '.'), F.numeros);
    });
    cada(/(?<![\d/])(0?[1-9]|1[0-2])\/(1[3-9]|2\d|3[01])\/(\d{4}|\d{2})(?![\d/])/g, function (m) {
      add('fecha-inglesa', 'error', 'Fechas', m.index, m.index + m[0].length, 'Fecha en orden mes/día/año, como en Estados Unidos.', m[2] + '/' + m[1] + '/' + m[3]);
    });

    // ---- Mayúsculas
    cada(/(?<=[\p{Ll},;] |\d de | de |\d )(Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Septiembre|Setiembre|Octubre|Noviembre|Diciembre|Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo)(?![\p{L}])(?! Santo| Negro)/gu, function (m) {
      if (/(?:calle|avenida|av\.|plaza|parque|barrio|colegio|escuela)\s+[\d ]*(?:de )?$/i.test(t.slice(Math.max(0, m.index - 30), m.index))) return;
      if (/^ \p{Lu}\p{Ll}/u.test(t.slice(m.index + m[0].length))) return; // «Julio Pérez», «Abril Torres»
      var seguro = /\d (?:de )?$/.test(t.slice(Math.max(0, m.index - 6), m.index)) || /(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo)$/i.test(m[0]);
      add('mayus-fecha', seguro ? 'error' : 'revisar', 'Mayúsculas a la inglesa', m.index, m.index + m[0].length, 'Meses y días se escriben con minúscula (salvo nombres propios).', m[0].toLowerCase(), F.mayus);
    });
    cada(/(?<=\p{Ll},? |\d )(Inglés|Español|Alemán|Francés|Chino|Portugués|Americano|Americana|Americanos|Mexicano|Ecuatoriano|Colombiano|Peruano)(?![\p{L}])/gu, function (m) {
      add('mayus-gentilicio', 'revisar', 'Mayúsculas a la inglesa', m.index, m.index + m[0].length, 'Idiomas y gentilicios van en minúscula, salvo que sean parte de un nombre propio.', m[0].toLowerCase(), F.mayus);
    });
    cada(/(\p{L}+): (El|La|Los|Las|Un|Una|Es|Se|Para|Con|En|Si|No|Este|Esta|Debe|Cuando)(?![\p{L}])/gu, function (m) {
      if (/^(nota|advertencia|atención|precaución|peligro|importante|aviso|ejemplo|asunto|objeto|paso)$/i.test(m[1])) return;
      var i = m.index + m[1].length + 2;
      add('mayus-dospuntos', 'revisar', 'Mayúsculas a la inglesa', i, i + m[2].length, 'Tras los dos puntos, en español suele ir minúscula (salvo citas, rótulos o fórmulas de saludo).', m[2].toLowerCase());
    });
    var pos = 0;
    t.split('\n').forEach(function (linea) {
      var w = linea.trim().replace(/^[\d.)\-•#* ]+/, '').split(/\s+/).filter(Boolean);
      var sig = w.filter(function (x) { return /^\p{L}{4,}/u.test(x) && !/^(para|como|desde|hasta|entre|sobre|según|este|esta)$/i.test(x); });
      if (w.length >= 3 && w.length <= 12 && sig.length >= 3 && !/[.:;,]$/.test(linea.trim()) && !/\t/.test(linea) &&
          sig.every(function (x) { return /^\p{Lu}\p{Ll}/u.test(x); })) {
        var i = pos + linea.indexOf(linea.trim());
        add('titulo-mayus', 'revisar', 'Mayúsculas a la inglesa', i, i + linea.trim().length, 'Título con mayúscula en cada palabra, como en inglés. En español solo la primera (salvo nombres propios, normas y denominaciones oficiales).', 'Mayúscula solo en la primera palabra', F.titulos);
      }
      var g = linea.match(/^[\s\d.)\-•#*]*(\p{Lu}\p{Ll}+(?:ando|iendo|yendo))(?![\p{L}])/u);
      if (g && !GER_PERM.test(g[1]) && linea.trim().split(/\s+/).length <= 8 && !/[.;,]$/.test(linea.trim())) {
        var j = pos + linea.indexOf(g[1]);
        add('gerundio-titulo', 'revisar', 'Gerundio', j, j + g[1].length, 'Título en gerundio, calcado de «…-ing».', 'un sustantivo («Instalación de…») o un infinitivo («Cómo instalar…»)', F.gerundio);
      }
      pos += linea.length + 1;
    });
    // ---- Gerundios
    cada(/(?<![\p{L}])(?:un|una|el|la|los|las|unos|unas) \p{L}+ (conteniendo|teniendo|describiendo|detallando|especificando|estableciendo|regulando)(?![\p{L}])/giu, function (m) {
      var i = m.index + m[0].length - m[1].length;
      add('gerundio-adjetivo', 'error', 'Gerundio', i, i + m[1].length, 'Gerundio usado como adjetivo, calcado de «a box containing…».', 'que ' + m[1].toLowerCase().replace(/teniendo$/, 'tiene').replace(/iendo$/, 'e').replace(/ando$/, 'a'), F.gerundio);
    });
    cada(/, (?:\p{L}+mente )?(\p{L}{2,}(?:ando|iendo|yendo)(?:se|lo|la|le|los|las|les)?)(?![\p{L}])/giu, function (m) {
      var base = m[1].replace(/(se|lo|la|le|los|las|les)$/i, '');
      if (GER_PERM.test(m[1]) || GER_PERM.test(base)) return;
      var i = m.index + m[0].length - m[1].length;
      add('gerundio-posterior', 'revisar', 'Gerundio', i, i + m[1].length, 'Posible gerundio de posterioridad o de consecuencia. Revise si la acción ocurre a la vez; si ocurre después, reescriba.', 'y + verbo, lo que + verbo, o una oración nueva', F.gerundio);
    });

    // ---- Repeticiones y estilo
    cada(/(?<![\p{L}\p{N}])(\p{L}{2,}) +\1(?![\p{L}\p{N}])/giu, function (m) {
      if (/^(no|sí|muy|bien|ya)$/i.test(m[1])) return;
      add('palabra-doble', 'error', 'Repetición', m.index, m.index + m[0].length, 'Palabra repetida.', m[1]);
    });
    cada(/[^.!?\n]+[.!?]?/g, function (m) {
      var s = m[0], ini = m.index + (s.length - s.replace(/^\s+/, '').length), fin = m.index + s.length;
      var su = s.match(re('sus?')) || [];
      if (su.length >= 3) add('posesivos', 'revisar', 'Posesivo a la inglesa', ini, fin, su.length + ' veces «su/sus» en una oración. El inglés repite el posesivo; el español usa el artículo.', 'el, la, los, las');
      var mente = s.match(/\p{L}{3,}mente(?![\p{L}])/giu) || [];
      if (mente.length >= 2) add('mente', 'revisar', 'Repetición', ini, fin, 'Varios adverbios en «-mente» en la misma oración: ' + mente.join(', ') + '.', 'con + sustantivo, o quitar uno');
      var cuenta = {};
      (s.toLowerCase().match(/\p{L}{7,}/gu) || []).forEach(function (w) { cuenta[w] = (cuenta[w] || 0) + 1; });
      Object.keys(cuenta).forEach(function (w) { if (cuenta[w] >= 3) add('repite-' + w, 'revisar', 'Repetición', ini, fin, '«' + w + '» aparece ' + cuenta[w] + ' veces en la misma oración.', 'un pronombre, un sinónimo o dos oraciones'); });
    });
    cada(/(?<=\p{L}) {2,}(?=\p{L})/gu, function (m) { add('espacios', 'revisar', 'Tipografía', m.index, m.index + m[0].length, 'Hay dos o más espacios seguidos.', 'un espacio'); });
    cada(/\p{L}+, [^,.;:\n]{2,30}, (?:y|o) (?=\p{L})/gu, function (m) {
      var i = m.index + m[0].lastIndexOf(',');
      add('coma-serial', 'revisar', 'Puntuación a la inglesa', i, i + 3, 'Coma antes de «y/o» al cerrar una enumeración (coma serial del inglés). Es correcta si separa incisos.', m[0].slice(m[0].lastIndexOf(',') + 1).trim());
    });
    cada(/ & |\p{L}—\p{L}/gu, function (m) {
      var amp = m[0].indexOf('&') > -1;
      add(amp ? 'ampersand' : 'raya', 'revisar', 'Puntuación a la inglesa', m.index, m.index + m[0].length, amp ? '«&» solo se admite en nombres comerciales.' : 'Raya pegada entre dos palabras, al modo inglés.', amp ? 'y' : 'coma, dos puntos o paréntesis');
    });
    // ---- Inglés sin traducir
    cada(re('(?:' + INGLES_SEGURAS + ')'), function (m) {
      add('sin-traducir', 'error', 'Sin traducir', m.index, m.index + m[0].length, 'Parece una palabra en inglés sin traducir (ignore si es un nombre de producto o de menú).', 'tradúzcala');
    });

    // ---- Glosario propio
    (op.glosario || []).forEach(function (g) {
      var enRe = g.en ? esc(g.en.toLowerCase().replace(/^to /, '')).replace(/ +/g, '\\s+') + '(?:s|es)?' : '';
      var hayEn = !!(o && enRe && enOriginal(enRe));
      g.evitar.forEach(function (v) {
        if (o && !hayEn && v.soloOrig) return;
        if (!o && v.soloOrig) return;
        cada(re(plural(v.t)), function (m) {
          if (H.some(function (a) { return a.nivel === 'error' && a.ini >= 0 && a.ini <= m.index && a.fin >= m.index + m[0].length; })) return;
          H = H.filter(function (a) { return !(a.ini === m.index && a.fin === m.index + m[0].length && a.nivel !== 'error'); });
          add('glosario-' + g.en, hayEn || !o ? 'error' : 'revisar', 'Tu glosario', m.index, m.index + m[0].length, 'El glosario marca «' + v.t + '» como forma a evitar para «' + g.en + '».', g.es.join(' / '));
        });
      });
      // Si el término solo aparece dentro de otro más largo del glosario («site» en «job site»), no se reclama.
      var corto = (' ' + g.en.toLowerCase() + ' '), resto = oMin;
      (op.glosario || []).forEach(function (x) { var l = ' ' + x.en.toLowerCase() + ' '; if (l !== corto && l.indexOf(corto) > -1) resto = resto.split(x.en.toLowerCase()).join(' '); });
      var yaAvisado = H.some(function (a) { return a.id === 'glosario-' + g.en; });
      if (hayEn && !yaAvisado && new RegExp('\\b(?:' + enRe + ')\\b', 'i').test(resto) && g.es.length && !/^to /i.test(g.en) && !g.es.some(function (es) { return conArticulo(es).test(t); })) {
        add('glosario-falta-' + g.en, 'revisar', 'Tu glosario', -1, -1, 'El original usa «' + g.en + '» y la traducción no usa el término de tu glosario.', g.es.join(' / '), '', g.en);
      }
    });

    if (o.trim()) comparar(t, o, conv, add);

    H.sort(function (a, b) { return (a.ini < 0 ? 1e12 : a.ini) - (b.ini < 0 ? 1e12 : b.ini); });
    return {
      hallazgos: H,
      errores: H.filter(function (h) { return h.nivel === 'error'; }).length,
      revisar: H.filter(function (h) { return h.nivel === 'revisar'; }).length,
      palabras: (t.match(/[\p{L}\p{N}]+/gu) || []).length
    };
  }
  // Con cuatro cifras lo habitual es no separar (2500); desde cinco, espacio (12 500).
  function millares(v) {
    var ent = v.split('.')[0].replace(/,/g, '');
    return v.replace(/^[\d,]+/, ent.length > 4 ? ent.replace(/\B(?=(\d{3})+$)/g, '\u00a0') : ent);
  }
  function conArticulo(es) { // «aceite de motor» también vale como «aceite del motor»
    return re(plural(es).replace(/\\s\+de\(\?:s\|es\)\?\\s\+|\\s\+de\\s\+/g, '\\s+(?:de|del|de la|de los|de las)\\s+'));
  }
  function plural(s) {
    return String(s).trim().split(/\s+/).map(function (w) { return esc(w) + (/^\p{L}{3,}$/u.test(w) ? '(?:s|es)?' : ''); }).join('\\s+');
  }

  // ---------------------------------------------------------------- comparación con el original
  var UNID = [
    ['mm', 'mm|millimeters?|milímetros?'], ['cm', 'cm|centimeters?|centímetros?'], ['m', 'm|meters?|metres?|metros?'], ['km', 'km|kilometers?|kilómetros?'],
    ['kg', 'kg|kgs|kilograms?|kilogramos?|kilos?'], ['lb', 'lbs?|pounds?|libras?'], ['ft', 'ft|feet|foot|pies?'], ['in', 'inch|inches|pulgadas?'],
    ['psi', 'psi'], ['MPa', 'MPa'], ['kPa', 'kPa'], ['°C', '°C'], ['°F', '°F'], ['V', 'V|volts?|voltios?'], ['A', 'A|amps?|amperes?|amperios?'],
    ['W', 'W|watts?|vatios?'], ['kW', 'kW'], ['Hz', 'Hz|hertz|hercios?'], ['L', 'L|liters?|litres?|litros?'], ['gal', 'gal|gallons?|galones?'],
    ['h', 'h|hours?|hrs|horas?'], ['min', 'min|minutes?|minutos?'], ['s', 's|seconds?|segundos?'], ['%', '%|percent|por ciento']
  ];
  function unidades(s) {
    var r = {};
    UNID.forEach(function (u) {
      var x = new RegExp('\\d[ \\u00a0-]?(?:' + u[1] + ')(?![\\p{L}\\p{N}])', 'u' + (u[0].length > 1 && !/Pa$/.test(u[0]) ? 'i' : ''));
      if (x.test(s)) r[u[0]] = 1;
    });
    return Object.keys(r);
  }
  function lecturas(v, ingles) { // posibles valores de una cifra escrita
    var s = v.replace(/[ \u00a0\u202f]/g, ''), out = [];
    function ok(x) { var n = Number(x); if (!isNaN(n) && out.indexOf(n) < 0) out.push(n); }
    if (ingles) { if (/^\d+,\d{1,2}$/.test(s)) ok(s.replace(',', '.')); else ok(s.replace(/,/g, '')); return out; }
    var p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (p > -1 && c > -1) ok(p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.'));
    else {
      var sep = c > -1 ? ',' : '.', partes = s.split(sep);
      if (partes.length === 1) ok(s);
      else if (partes.length > 2) ok(partes.join(''));
      else { ok(partes.join('.')); if (partes[1].length === 3) ok(partes.join('')); }
    }
    return out;
  }
  function cifras(s) { return s.match(/\d+(?:(?:[.,]|[ \u00a0\u202f](?=\d{3}(?!\d)))\d+)*/g) || []; }
  function comparar(t, o, conv, add) {
    var enO = cifras(o).map(function (v) { return { v: v, n: lecturas(v, true) }; });
    var enT = cifras(t).map(function (v) { return { v: v, n: lecturas(v, false), usado: false }; });
    enO.forEach(function (a) {
      var par = enT.filter(function (b) { return !b.usado && b.n.some(function (n) { return a.n.indexOf(n) > -1; }); })[0];
      if (par) par.usado = true;
      else add('cifra-falta-' + a.v + '-' + Math.random(), Number(a.n[0]) <= 12 ? 'revisar' : 'error', 'Cifras', -1, -1, 'La cifra «' + a.v + '» está en el original y no en la traducción' + (Number(a.n[0]) <= 12 ? ' (quizá se escribió con letras).' : '.'), a.v, '', a.v);
    });
    var LETRAS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
    enT.forEach(function (b) { if (!b.usado && /^\d{1,2}$/.test(b.v) && LETRAS[b.v - 1] && new RegExp('\\b' + LETRAS[b.v - 1] + '\\b', 'i').test(o)) b.usado = true; });
    enT.forEach(function (b) { if (!b.usado) add('cifra-sobra-' + b.v + '-' + Math.random(), 'revisar', 'Cifras', -1, -1, 'La cifra «' + b.v + '» está en la traducción y no en el original.', 'compruebe contra el original', '', b.v); });
    var uT = unidades(t);
    unidades(o).forEach(function (u) {
      if (uT.indexOf(u) < 0) add('unidad-' + u, 'revisar', 'Unidades', -1, -1, 'El original usa la unidad «' + u + '» y la traducción no la muestra junto a una cifra. Compruebe si se convirtió o se perdió.', u, '', u);
    });
    var pO = o.split('\n').filter(function (x) { return x.trim(); }).length, pT = t.split('\n').filter(function (x) { return x.trim(); }).length;
    if (pO !== pT && pO > 1) add('parrafos', 'revisar', 'Integridad', -1, -1, 'El original tiene ' + pO + ' líneas con texto y la traducción ' + pT + '. Busque algo omitido o unido.', 'comparar línea a línea', '', pO + ' / ' + pT);
    // Pares de palabras idénticos en los dos textos: término sin traducir.
    var tl = ' ' + (t.toLowerCase().match(/[a-z]+/g) || []).join(' ') + ' ', hechos = {};
    (o.match(/[A-Za-z]{3,} [A-Za-z]{3,}/g) || []).forEach(function (par) {
      var k = par.toLowerCase();
      if (!hechos[k] && tl.indexOf(' ' + k + ' ') > -1) {
        hechos[k] = 1;
        var i = t.toLowerCase().indexOf(k);
        add('igual-' + k, 'revisar', 'Sin traducir', i, i < 0 ? -1 : i + k.length, '«' + par + '» aparece igual en el original. ¿Es un nombre propio o quedó sin traducir?', 'traducir o confirmar', '', par);
      }
    });
  }

  // ---------------------------------------------------------------- glosario desde una tabla
  function glosarioDeFilas(filas) {
    var h = -1, ci = -1, cs = -1, cv = -1, cs2 = -1, i;
    function col(f, lista) { for (var k = 0; k < f.length; k++) { var x = norm(f[k]).trim(); if (lista.some(function (p) { return x === p || x.indexOf(p + ' ') === 0; })) return k; } return -1; }
    for (i = 0; i < Math.min(filas.length, 10); i++) {
      ci = col(filas[i], ['ingles', 'english', 'en', 'termino en ingles']);
      cs = col(filas[i], ['espanol', 'spanish', 'es', 'traduccion']);
      if (ci > -1 && cs > -1) { h = i; cv = col(filas[i], ['evitar']); cs2 = col(filas[i], ['solo con original']); break; }
    }
    if (h < 0) { if (!filas.length || filas[0].length < 2 || filas[0].length > 3) return []; ci = 0; cs = 1; cv = 2; } // sin encabezados: inglés, español, evitar
    return filas.slice(h + 1).map(function (f) {
      var solo = cs2 > -1 ? String(f[cs2] || '') : '';
      var lista = solo.split(';').map(function (x) { return norm(x).trim(); });
      return {
        en: String(f[ci] || '').trim(),
        es: String(f[cs] || '').split(/\s*[\/;]\s*/).map(function (x) { return x.trim(); }).filter(Boolean),
        evitar: (cv > -1 ? String(f[cv] || '') : '').split(';').map(function (x) {
          x = x.trim(); var s = x.charAt(0) === '~'; x = x.replace(/^~/, '');
          return { t: x, soloOrig: s || lista.indexOf(norm(x)) > -1 };
        }).filter(function (x) { return x.t; })
      };
    }).filter(function (g) { return g.en && (g.es.length || g.evitar.length); });
  }

  raiz.Calcos = { analizar: analizar, glosarioDeFilas: glosarioDeFilas, reglas: REGLAS.length };
})(typeof window !== 'undefined' ? window : globalThis);
