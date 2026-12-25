/* Motor de depuración de listas de empresas. Sin red: todo ocurre en el navegador. */
(function () {
  'use strict';

  function sinTildes(s) { return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function limpio(s) { return String(s == null ? '' : s).replace(/[\s\u00A0]+/g, ' ').trim(); }

  // ---------------------------------------------------------------- nombres
  var SOCIETARIO = { sa: 1, sas: 1, sac: 1, saa: 1, srl: 1, eirl: 1, cia: 1, ltda: 1, limitada: 1, compania: 1, spa: 1, sapi: 1, cv: 1, rl: 1, ep: 1, bic: 1 };
  var CONECTOR = { de: 1, y: 1, s: 1, c: 1, en: 1 };
  var GENERICAS = { constructora: 1, constructor: 1, construcciones: 1, distribuidora: 1, distribuidor: 1, distribuciones: 1, comercial: 1, comercializadora: 1, ferreteria: 1, importadora: 1, industrias: 1, industrial: 1, inmobiliaria: 1, ingenieria: 1, servicios: 1, grupo: 1, corporacion: 1, materiales: 1, empresa: 1 };
  var VACIAS = { el: 1, la: 1, los: 1, las: 1, de: 1, del: 1, y: 1 };

  function tokensNombre(nombre) {
    var t = sinTildes(nombre).replace(/&/g, ' y ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean), u = [], i = 0, j;
    // «s. a. s.» llega como letras sueltas: se vuelven a unir
    while (i < t.length) {
      j = i;
      while (j < t.length && t[j].length === 1 && /[a-z]/.test(t[j]) && t[j] !== 'y') j++;
      if (j - i > 1) { u.push(t.slice(i, j).join('')); i = j; } else { u.push(t[i]); i++; }
    }
    var quito = false;
    while (u.length > 1) {
      var x = u[u.length - 1];
      if (SOCIETARIO[x] || x === 'srlcv' || (quito && CONECTOR[x])) { u.pop(); quito = true; } else break;
    }
    return u;
  }
  function claveNombre(nombre) { return tokensNombre(nombre).join(''); }
  function partes(tokens) {
    var g = [], d = [];
    tokens.forEach(function (x) { if (GENERICAS[x]) g.push(x); else if (!VACIAS[x]) d.push(x); });
    return { gen: g.sort().join(' '), dist: d.join('') };
  }
  // distancia de edición con transposiciones, cortada en «tope»
  function distancia(a, b, tope) {
    if (Math.abs(a.length - b.length) > tope) return tope + 1;
    var p2, p = [], f, i, j, min;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      f = [i]; min = i;
      for (j = 1; j <= b.length; j++) {
        f[j] = Math.min(p[j] + 1, f[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) f[j] = Math.min(f[j], p2[j - 2] + 1);
        if (f[j] < min) min = f[j];
      }
      if (min > tope) return tope + 1;
      p2 = p; p = f;
    }
    return p[b.length];
  }

  // ---------------------------------------------------------------- teléfonos (formato, no existencia)
  var PAISES = {
    EC: { nombre: 'Ecuador', cc: '593', movil: /^9\d{8}$/, fijo: /^[2-7]\d{7}$/, cortos: [7] },
    CO: { nombre: 'Colombia', cc: '57', movil: /^3\d{9}$/, fijo: /^60\d{8}$/, cortos: [7] },
    PE: { nombre: 'Perú', cc: '51', movil: /^9\d{8}$/, fijo: /^[1-8]\d{7}$/, cortos: [6, 7] },
    MX: { nombre: 'México', cc: '52', movil: /^[2-9]\d{9}$/, fijo: null, cortos: [7, 8] },
    CL: { nombre: 'Chile', cc: '56', movil: /^9\d{8}$/, fijo: /^[2-8]\d{8}$/, cortos: [7, 8] },
    OT: { nombre: 'Otro país (no reformatear)', cc: '', movil: null, fijo: null, cortos: [] }
  };
  function partirTelefonos(v) {
    return limpio(v).split(/\s*(?:\/|;|\||,|\bo\b|\by\b|\n|\s-\s)\s*/i).filter(Boolean);
  }
  function telefono(crudo, pais) {
    var P = PAISES[pais] || PAISES.OT, s = limpio(crudo), ext = '', m;
    var r = { original: s, valor: s, ok: false, motivo: '', clave: '' };
    if (/\d[.,]\d+e\+?\d+/i.test(s)) { r.motivo = 'Excel lo convirtió en notación científica; vuelve a copiarlo como texto'; return r; }
    m = s.match(/\s*(?:ext\.?|extensión|extension|x)\s*[:.]?\s*(\d{1,6})\s*$/i);
    if (m) { ext = m[1]; s = s.slice(0, m.index); }
    if (/[a-z]/i.test(s.replace(/^\s*(tel[eé]?f?(ono)?|cel(ular)?|whatsapp|wsp|fax|pbx)\s*[.:]?/i, ''))) { r.motivo = 'tiene letras'; return r; }
    var mas = /^\D*\+/.test(s), d = s.replace(/\D/g, '');
    if (!d) { r.motivo = 'no tiene números'; return r; }
    if (!mas && /^00\d{8,}/.test(d)) { mas = true; d = d.slice(2); }
    if (/^(\d)\1+$/.test(d.slice(-7)) || /(12345678|87654321)/.test(d)) { r.motivo = 'parece un número de relleno'; return r; }
    var sufijo = ext ? ' ext. ' + ext : '';
    if (!P.cc) {
      r.clave = d; r.valor = (mas ? '+' : '') + d + sufijo;
      if (d.length < 7) r.motivo = 'faltan dígitos'; else if (d.length > 15) r.motivo = 'sobran dígitos'; else r.ok = true;
      return r;
    }
    // líneas de atención gratuitas: se marcan sin prefijo del país
    var gratis = { EC: /^1[78]00\d{6}$/, CO: /^018000\d{6,7}$/, PE: /^0800\d{5}$/ }[pais];
    if (!mas && gratis && gratis.test(d)) { r.ok = true; r.clave = d; r.valor = d + sufijo; return r; }
    var n = d;
    if (mas && d.indexOf(P.cc) !== 0) {
      r.clave = d; r.valor = '+' + d + sufijo; r.ok = d.length >= 8 && d.length <= 15;
      r.motivo = r.ok ? '' : 'número de otro país incompleto';
      return r;
    }
    if (n.indexOf(P.cc) === 0 && (mas || n.length >= P.cc.length + 8)) n = n.slice(P.cc.length);
    if (pais === 'MX') { n = n.replace(/^(044|045|01)(?=\d{10}$)/, ''); if (n.length === 11 && n[0] === '1') n = n.slice(1); }
    n = n.replace(/^0+/, '');
    var esMovil = P.movil && P.movil.test(n), esFijo = P.fijo && P.fijo.test(n);
    if (esMovil || esFijo) { r.ok = true; r.clave = P.cc + n; r.valor = '+' + P.cc + ' ' + n + sufijo; return r; }
    r.clave = n.length >= 6 ? n : '';
    if (P.cortos.indexOf(n.length) > -1) r.motivo = 'falta el código de área';
    else {
      var largo = pais === 'CO' || pais === 'MX' ? 10 : 9;
      r.motivo = n.length < (pais === 'EC' || pais === 'PE' ? 8 : largo) ? 'faltan dígitos' : n.length > largo ? 'sobran dígitos' : 'no coincide con el formato de ' + P.nombre;
    }
    return r;
  }

  // ---------------------------------------------------------------- correos y webs
  var LIBRES = /^(gmail|hotmail|outlook|yahoo|live|icloud|msn|aol|protonmail|proton|gmx|ymail|terra|latinmail|prodigy|andinanet|etapanet)\./;
  var ERRATAS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.es.com': 'gmail.com', 'hotmal.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'homail.com': 'hotmail.com', 'hotmil.com': 'hotmail.com', 'outlok.com': 'outlook.com', 'outllok.com': 'outlook.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com' };
  function partirCorreos(v) { return limpio(v).split(/\s*(?:\/|;|\||\n|,(?=[^,]*@))\s*/).filter(Boolean); }
  function correo(crudo) {
    var s = limpio(crudo).replace(/^mailto:/i, '').replace(/^.*<([^>]+)>.*$/, '$1');
    var r = { original: limpio(crudo), valor: s, ok: false, motivo: '', sugerencia: '', dominio: '' };
    s = s.toLowerCase().replace(/\s*@\s*/, '@').replace(/\s*\.\s*/g, '.').replace(/[.,;:]+$/, '');
    var a = s.split('@');
    if (a.length === 2) a[1] = a[1].replace(/,/g, '.');
    s = a.join('@'); r.valor = s;
    if (a.length < 2) { r.motivo = 'falta la @'; return r; }
    if (a.length > 2) { r.motivo = 'tiene más de una @'; return r; }
    if (/\s/.test(s)) { r.motivo = 'tiene espacios'; return r; }
    if (/[^\x21-\x7e]/.test(s)) { r.motivo = 'tiene tildes, ñ u otro carácter no habitual'; return r; }
    if (!a[0] || /^\.|\.$|\.\./.test(a[0]) || /\.\./.test(a[1])) { r.motivo = 'puntos mal puestos o falta el usuario'; return r; }
    if (ERRATAS[a[1]]) { r.motivo = 'dominio con posible errata'; r.sugerencia = a[0] + '@' + ERRATAS[a[1]]; return r; }
    if (/\.(con|cmo|ocm|comm|vom|xom)$/.test(a[1])) { r.motivo = 'terminación con posible errata'; r.sugerencia = s.replace(/\.[a-z]+$/, '.com'); return r; }
    if (!/^[a-z0-9!#$%&'*+\/=?^_`{|}~.-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(s)) { r.motivo = 'el dominio está incompleto o mal escrito'; return r; }
    r.ok = true; r.dominio = a[1];
    return r;
  }
  var COMPARTIDAS = /^(facebook\.com|m\.facebook\.com|fb\.com|instagram\.com|linkedin\.com|tiktok\.com|twitter\.com|x\.com|youtube\.com|linktr\.ee|wa\.me|api\.whatsapp\.com|sites\.google\.com|google\.com|goo\.gl|bit\.ly)$/;
  function web(crudo) {
    var s = limpio(crudo), r = { original: s, valor: s, ok: false, motivo: '', clave: '' };
    var t = s.replace(/^[a-z]+:\/*/i, '').replace(/^www\./i, '').replace(/\/+$/, ''), corte = t.search(/[\/?#]/);
    var host = (corte < 0 ? t : t.slice(0, corte)).toLowerCase().replace(/:\d+$/, ''), ruta = corte < 0 ? '' : t.slice(corte);
    if (/@/.test(host)) { r.motivo = 'parece un correo, no una web'; return r; }
    if (/\s/.test(host) || !/^([a-z0-9\u00e0-\u00ff]([a-z0-9\u00e0-\u00ff-]*[a-z0-9\u00e0-\u00ff])?\.)+[a-z]{2,}$/.test(host) || /\.(con|cmo|comm)$/.test(host)) { r.motivo = 'dirección web mal escrita'; return r; }
    r.ok = true; r.valor = host + ruta;
    if (COMPARTIDAS.test(host)) r.clave = ruta && ruta !== '/' ? host.replace(/^m\./, '') + ruta.toLowerCase() : '';
    else r.clave = host;
    return r;
  }

  // ---------------------------------------------------------------- ciudades
  var ALIAS = { gye: 'guayaquil', uio: 'quito', 'bogota dc': 'bogota', 'bogota d c': 'bogota', 'santa fe de bogota': 'bogota', cdmx: 'ciudad de mexico', 'sto domingo': 'santo domingo', 'sta cruz': 'santa cruz', 'sta elena': 'santa elena', 'sgo': 'santiago' };
  function claveCiudad(v) {
    var k = sinTildes(v).replace(/[^a-z0-9]+/g, ' ').trim();
    return ALIAS[k] || k;
  }
  function titulo(s) {
    return limpio(s).toLowerCase().split(' ').map(function (p, i) { return i && VACIAS[p] ? p : p.charAt(0).toUpperCase() + p.slice(1); }).join(' ');
  }
  function mejorGrafia(cuentas, clave) {
    var lista = Object.keys(cuentas).map(function (g) {
      var exacta = sinTildes(g).replace(/[^a-z0-9]+/g, ' ').trim() === clave ? 1 : 0;
      var tildes = /[áéíóúñü]/i.test(g) ? 1 : 0, mixta = g !== g.toUpperCase() && g !== g.toLowerCase() ? 1 : 0;
      return { g: g, p: exacta * 1e9 + tildes * 1e7 + cuentas[g] * 10 + mixta };
    }).sort(function (a, b) { return b.p - a.p; });
    var g = lista[0].g;
    if (g === g.toUpperCase() || g === g.toLowerCase()) g = titulo(g);
    return g;
  }

  // ---------------------------------------------------------------- análisis completo
  var CAMPOS = ['empresa', 'id', 'ciudad', 'tel', 'tel2', 'correo', 'web'];
  function analizar(filas, mapa, opciones) {
    var pais = opciones.pais, enc = filas[0], cuerpo = filas.slice(1);
    // «N/A», «S/N», «no tiene» o un guion son celdas vacías, no datos mal escritos
    var RELLENO = /^(n\s*[\/.]\s*a\.?|na|s\s*\/\s*n|no (tiene|aplica|disponible|registra)|sin (web|correo|e-?mail|tel[eé]fono|dato|datos|informaci[oó]n)|ninguno|null|-+|–|—|\.+|x)$/i;
    function dato(f, c) { var v = mapa[c] > -1 ? limpio(f[mapa[c]]) : ''; return c !== 'empresa' && RELLENO.test(v) ? '' : v; }
    var regs = cuerpo.map(function (f, i) {
      var r = { n: i + 2, crudo: f, problemas: [], nombre: dato(f, 'empresa') };
      r.tokens = tokensNombre(r.nombre); r.clave = r.tokens.join(''); r.partes = partes(r.tokens);
      r.id = dato(f, 'id').replace(/[^0-9a-z]/gi, '').toUpperCase(); r.idTexto = dato(f, 'id');
      r.ciudad = dato(f, 'ciudad'); r.ck = claveCiudad(r.ciudad);
      var tels = partirTelefonos(dato(f, 'tel')).concat(partirTelefonos(dato(f, 'tel2')));
      r.tels = tels.map(function (t) { return telefono(t, pais); });
      r.correos = partirCorreos(dato(f, 'correo')).map(correo);
      r.web = dato(f, 'web') ? web(dato(f, 'web')) : null;
      if (mapa.empresa > -1 && !r.nombre) r.problemas.push('nombre de empresa vacío');
      if (mapa.ciudad > -1 && !r.ciudad) r.problemas.push('ciudad vacía');
      if ((mapa.tel > -1 || mapa.tel2 > -1) && !r.tels.length) r.problemas.push('teléfono vacío');
      if (mapa.correo > -1 && !r.correos.length) r.problemas.push('correo vacío');
      if (mapa.web > -1 && !r.web) r.problemas.push('web vacía');
      r.tels.forEach(function (t) { if (!t.ok) r.problemas.push('teléfono «' + t.original + '»: ' + t.motivo); });
      r.correos.forEach(function (c) { if (!c.ok) r.problemas.push('correo «' + c.original + '»: ' + c.motivo + (c.sugerencia ? ' (¿' + c.sugerencia + '?)' : '')); });
      if (r.web && !r.web.ok) r.problemas.push('web «' + r.web.original + '»: ' + r.web.motivo);
      return r;
    });

    // ciudades: mismas letras = una grafía; a una letra de distancia = solo sugerencia
    var porCiudad = {};
    regs.forEach(function (r) { if (!r.ck) return; var c = porCiudad[r.ck] || (porCiudad[r.ck] = { grafias: {}, total: 0 }); c.grafias[r.ciudad] = (c.grafias[r.ciudad] || 0) + 1; c.total++; });
    var claves = Object.keys(porCiudad).sort(function (a, b) { return porCiudad[b].total - porCiudad[a].total; });
    var ciudades = claves.map(function (k) { return { clave: k, grafias: porCiudad[k].grafias, total: porCiudad[k].total, usar: mejorGrafia(porCiudad[k].grafias, k), parecida: null, aplicarParecida: false }; });
    ciudades.forEach(function (c, i) {
      for (var j = 0; j < i; j++) {
        var o = ciudades[j];
        if (c.clave.length >= 6 && o.total >= c.total && !o.parecida && distancia(c.clave, o.clave, 1) === 1) { c.parecida = o; break; }
      }
    });

    // para comparar, una ciudad con una letra de diferencia cuenta como la misma
    function ciudadBase(k) { var c = ciudades.find(function (x) { return x.clave === k; }); return c && c.parecida ? c.parecida.clave : k; }

    // posibles duplicados
    var padre = regs.map(function (_, i) { return i; }), ids = regs.map(function (r) { var o = {}; if (r.id) o[r.id] = 1; return o; }), enlaces = [], conflictos = [], compartidos = [];
    function raiz(i) { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; }
    function unir(i, j, motivo, fuerte) {
      var a = raiz(i), b = raiz(j);
      if (a !== b) {
        var x = Object.keys(ids[a]), y = Object.keys(ids[b]);
        if (x.length && y.length && !x.some(function (k) { return ids[b][k]; })) {
          if (conflictos.length < 200) conflictos.push({ a: regs[i].n, b: regs[j].n, motivo: motivo });
          return;
        }
        padre[b] = a; y.forEach(function (k) { ids[a][k] = 1; });
      }
      enlaces.push({ i: i, j: j, motivo: motivo, fuerte: fuerte });
    }
    function indice(sacar) {
      var m = new Map();
      regs.forEach(function (r, i) { sacar(r).forEach(function (k) { if (!k) return; if (!m.has(k)) m.set(k, []); var l = m.get(k); if (l[l.length - 1] !== i) l.push(i); }); });
      return m;
    }
    function porClave(mapaK, motivo, fuerte, tipo) {
      mapaK.forEach(function (lista, k) {
        if (lista.length < 2) return;
        if (tipo) {
          var nombres = {};
          lista.forEach(function (i) { nombres[regs[i].clave] = 1; });
          if (Object.keys(nombres).length > 5) { compartidos.push({ tipo: tipo, valor: k, filas: lista.length }); return; }
        }
        for (var x = 1; x < lista.length; x++) unir(lista[0], lista[x], motivo, fuerte);
      });
    }
    porClave(indice(function (r) { return [r.id.length >= 6 ? r.id : '']; }), 'misma identificación', true);
    porClave(indice(function (r) { return [r.clave]; }), 'mismo nombre (sin tildes ni sufijos)', true);
    porClave(indice(function (r) { return r.web && r.web.ok ? [r.web.clave] : []; }), 'misma web', false, 'web');
    porClave(indice(function (r) { return r.correos.filter(function (c) { return c.ok && !LIBRES.test(c.dominio); }).map(function (c) { return c.dominio; }); }), 'mismo dominio de correo', false, 'dominio de correo');
    porClave(indice(function (r) { return r.correos.filter(function (c) { return c.ok; }).map(function (c) { return c.valor; }); }), 'mismo correo', false, 'correo');
    porClave(indice(function (r) { return r.tels.filter(function (t) { return t.ok; }).map(function (t) { return t.clave; }); }), 'mismo teléfono', false, 'teléfono');

    // nombres parecidos: solo se comparan los que empiezan igual (nombre completo o parte distintiva)
    var unicos = new Map();
    regs.forEach(function (r, i) { if (r.clave && !unicos.has(r.clave)) unicos.set(r.clave, i); });
    var bloques = new Map();
    unicos.forEach(function (i) {
      var r = regs[i], vistos = {};
      [r.clave.slice(0, 3), '#' + r.partes.dist.slice(0, 3), '$' + r.partes.dist.slice(-4)].forEach(function (b) { if (vistos[b]) return; vistos[b] = 1; if (!bloques.has(b)) bloques.set(b, []); bloques.get(b).push(i); });
    });
    var probados = new Set();
    bloques.forEach(function (lista) {
      if (lista.length > 600) lista = lista.slice(0, 600);
      for (var x = 0; x < lista.length; x++) for (var y = x + 1; y < lista.length; y++) {
        var i = lista[x], j = lista[y], a = regs[i], b = regs[j], id = i < j ? i + '-' + j : j + '-' + i;
        var da = a.partes.dist, db = b.partes.dist, ga = a.partes.gen, gb = b.partes.gen;
        if (probados.has(id) || !da || !db) continue;
        probados.add(id);
        if (ga && gb && ga !== gb) continue;
        if (da.replace(/\D/g, '') !== db.replace(/\D/g, '')) continue;
        var largo = Math.max(da.length, db.length), tope = largo >= 10 ? 2 : largo >= 5 ? 1 : 0;
        if (distancia(da, db, tope) > tope) continue;
        if (da === db && (!ga || !gb) && a.ck !== b.ck) continue;
        unir(i, j, 'nombre parecido', false);
      }
    });

    var porRaiz = new Map();
    regs.forEach(function (_, i) { var a = raiz(i); if (!porRaiz.has(a)) porRaiz.set(a, []); porRaiz.get(a).push(i); });
    var motivosDe = new Map();
    enlaces.forEach(function (e) { var a = raiz(e.i); if (!motivosDe.has(a)) motivosDe.set(a, {}); motivosDe.get(a)[e.motivo] = 1; });
    var grupos = [];
    porRaiz.forEach(function (lista, a) {
      if (lista.length < 2) return;
      var motivos = Object.keys(motivosDe.get(a) || {}), ciud = {}, nombres = {};
      lista.forEach(function (i) { if (regs[i].ck) ciud[ciudadBase(regs[i].ck)] = 1; nombres[regs[i].clave] = 1; });
      var variasCiudades = Object.keys(ciud).length > 1, mismoNombre = Object.keys(nombres).length === 1, mismoId = motivos.indexOf('misma identificación') > -1;
      var senales = motivos.filter(function (x) { return x !== 'nombre parecido'; }).length;
      var alta = !variasCiudades && (mismoId || mismoNombre || senales >= 3);
      var principal = lista.slice().sort(function (i, j) { return regs[i].problemas.length - regs[j].problemas.length || i - j; })[0];
      grupos.push({ miembros: lista, motivos: motivos, alta: alta, variasCiudades: variasCiudades, principal: principal, fusionar: false, descartado: false, fuera: {} });
    });
    grupos.sort(function (a, b) { return (b.alta - a.alta) || a.miembros[0] - b.miembros[0]; });
    grupos.forEach(function (g, k) { g.num = k + 1; g.miembros.forEach(function (i) { regs[i].grupo = g.num; }); });

    return { encabezados: enc, mapa: mapa, pais: pais, registros: regs, grupos: grupos, ciudades: ciudades, conflictos: conflictos, compartidos: compartidos };
  }

  // ---------------------------------------------------------------- calidad y salida
  function unicosDe(l) { var v = {}; return l.filter(function (x) { if (!x || v[x]) return false; v[x] = 1; return true; }); }
  function calidad(registros, mapa, sobrantes) {
    var total = 0, buenas = 0;
    registros.forEach(function (r) {
      function cuenta(activo, ok) { if (activo) { total++; if (ok) buenas++; } }
      cuenta(mapa.empresa > -1, !!r.nombre);
      cuenta(mapa.ciudad > -1, !!r.ciudad);
      cuenta(mapa.tel > -1 || mapa.tel2 > -1, r.tels.length && r.tels.every(function (t) { return t.ok; }));
      cuenta(mapa.correo > -1, r.correos.length && r.correos.every(function (c) { return c.ok; }));
      cuenta(mapa.web > -1, r.web && r.web.ok);
    });
    if (!total || !registros.length) return 0;
    return Math.round(100 * (buenas / total) * (1 - sobrantes / registros.length));
  }
  function ciudadFinal(a, r) {
    if (!r.ck) return '';
    var c = a.ciudades.find(function (x) { return x.clave === r.ck; });
    if (c.aplicarParecida && c.parecida) c = c.parecida;
    return limpio(c.usar) || r.ciudad;
  }
  function generar(a, op) {
    var m = a.mapa, regs = a.registros, absorbidas = {}, cabezas = {};
    a.grupos.forEach(function (g) {
      if (!g.fusionar || g.descartado) return;
      var dentro = g.miembros.filter(function (i) { return !g.fuera[i]; });
      if (dentro.length < 2) return;
      var p = dentro.indexOf(g.principal) > -1 ? g.principal : dentro[0];
      cabezas[p] = dentro.filter(function (i) { return i !== p; });
      cabezas[p].forEach(function (i) { absorbidas[i] = p; });
    });
    var usadas = CAMPOS.map(function (c) { return m[c]; });
    var otras = a.encabezados.map(function (_, c) { return c; }).filter(function (c) { return usadas.indexOf(c) < 0; });
    var limpia = [['Empresa', 'Identificación', 'Ciudad', 'Teléfono', 'Correo', 'Web'].concat(otras.map(function (c) { return a.encabezados[c]; }), ['Calidad de la fila', 'Motivo'])];
    var salidas = [];
    regs.forEach(function (r, i) {
      if (absorbidas[i] !== undefined) return;
      var grupo = [r].concat((cabezas[i] || []).map(function (j) { return regs[j]; }));
      function primero(f) { for (var k = 0; k < grupo.length; k++) { var v = f(grupo[k]); if (v) return v; } return ''; }
      var tels = [], correos = [], vt = {}, vc = {};
      grupo.forEach(function (x) {
        x.tels.forEach(function (t) { var k = t.ok ? t.clave : t.original; if (!vt[k]) { vt[k] = 1; tels.push(t); } });
        x.correos.forEach(function (c) { var v = !c.ok && c.sugerencia && op.aplicarSugerencias ? correo(c.sugerencia) : c; if (!vc[v.valor]) { vc[v.valor] = 1; correos.push(v); } });
      });
      // al fusionar, lo mal escrito no acompaña a lo que sí está bien (queda en la hoja Original)
      if (grupo.length > 1 && tels.some(function (t) { return t.ok; })) tels = tels.filter(function (t) { return t.ok; });
      if (grupo.length > 1 && correos.some(function (c) { return c.ok; })) correos = correos.filter(function (c) { return c.ok; });
      var w = primero(function (x) { return x.web && x.web.ok ? x.web : null; }) || primero(function (x) { return x.web; }) || null;
      var res = { nombre: r.nombre || primero(function (x) { return x.nombre; }), ciudad: primero(function (x) { return ciudadFinal(a, x); }), tels: tels, correos: correos, web: w };
      var motivo = [];
      if (grupo.length > 1) motivo.push('fusionada con fila ' + grupo.slice(1).map(function (x) { return x.n; }).join(', '));
      else if (r.grupo && !a.grupos[r.grupo - 1].descartado) motivo.push('posible duplicado sin fusionar (grupo ' + r.grupo + ')');
      if (m.empresa > -1 && !res.nombre) motivo.push('nombre de empresa vacío');
      if (m.ciudad > -1 && !res.ciudad) motivo.push('ciudad vacía');
      else if (res.ciudad && r.ciudad && res.ciudad !== r.ciudad) motivo.push('ciudad unificada (decía «' + r.ciudad + '»)');
      if ((m.tel > -1 || m.tel2 > -1) && !tels.length) motivo.push('teléfono vacío');
      tels.forEach(function (t) { if (!t.ok) motivo.push('revisar teléfono: ' + t.motivo); });
      if (m.correo > -1 && !correos.length) motivo.push('correo vacío');
      correos.forEach(function (c) { if (!c.ok) motivo.push('revisar correo: ' + c.motivo + (c.sugerencia ? ' (¿' + c.sugerencia + '?)' : '')); });
      grupo.forEach(function (x) { x.correos.forEach(function (c) { if (!c.ok && c.sugerencia && op.aplicarSugerencias) motivo.push('correo corregido (decía «' + c.original + '»)'); }); });
      if (m.web > -1 && !w) motivo.push('web vacía'); else if (w && !w.ok) motivo.push('revisar web: ' + w.motivo);
      salidas.push(res);
      var fila = [res.nombre, primero(function (x) { return x.idTexto; }), res.ciudad,
        tels.map(function (t) { return t.valor; }).join(' / '), correos.map(function (c) { return c.valor; }).join(' / '), w ? w.valor : '']
        .concat(otras.map(function (c) { return primero(function (x) { return x.crudo[c]; }); }),
          [calidad([res], m, 0) / 100, unicosDe(motivo).join('; ')]);
      limpia.push(fila);
    });
    var original = [['Fila'].concat(a.encabezados, ['Grupo', 'Qué pasó', 'Motivo'])];
    regs.forEach(function (r, i) {
      var que = absorbidas[i] !== undefined ? 'fusionada en fila ' + regs[absorbidas[i]].n : cabezas[i] ? 'se conserva (recibe los datos)' : 'se conserva';
      original.push([r.n].concat(r.crudo, [r.grupo || '', que, r.problemas.join('; ')]));
    });
    var pendientes = 0;
    a.grupos.forEach(function (g) {
      if (g.descartado) return;
      var sueltas = g.miembros.filter(function (i) { return absorbidas[i] === undefined; }).length;
      if (!g.fusionar) pendientes += sueltas - 1;
    });
    var antes = a.grupos.reduce(function (s, g) { return s + (g.descartado ? 0 : g.miembros.length - 1); }, 0);
    return {
      limpia: limpia, original: original,
      calidadAntes: calidad(regs, m, antes), calidadDespues: calidad(salidas, m, pendientes),
      filasAntes: regs.length, filasDespues: salidas.length, sobrantes: antes, pendientes: pendientes
    };
  }

  window.Motor = { PAISES: PAISES, claveNombre: claveNombre, telefono: telefono, correo: correo, web: web, claveCiudad: claveCiudad, analizar: analizar, generar: generar, distancia: distancia, sinTildes: sinTildes };
})();
