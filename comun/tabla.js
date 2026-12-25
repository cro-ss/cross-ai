/* Tablas en el navegador sin librerías externas: pegar desde Excel, CSV y .xlsx (leer y escribir).
   Común a los MVP: no editar dentro de cada MVP. Nada de lo que se carga sale del equipo.

   Tabla.entrada(elemento, {ejemplo, alCargar, boton, etiqueta})  zona lista para pegar, abrir archivo o usar un ejemplo
   Tabla.leerTexto(texto) -> [[celda]]            Tabla.leerArchivo(file) -> Promise<[{nombre, filas}]>
   Tabla.numero(v) -> Number o NaN                Tabla.fecha(v) -> 'AAAA-MM-DD' o ''
   Tabla.columna(encabezados, [nombres]) -> índice o -1      Tabla.norm(texto) -> minúsculas sin tildes
   Tabla.pintar(elemento, filas, {max, clase(f, c, v)})      Tabla.redondear(n, decimales)
   Tabla.descargarCSV(nombre, filas)              Tabla.descargarXLSX(nombre, [{nombre, filas, anchos}])
   Celdas al escribir .xlsx: texto, número, o {f: 'SUM(B2:B9)', v: 12, fmt: 'num2|moneda|pct|negrita|alerta'} */
(function () {
  'use strict';
  var EN = (document.documentElement.lang || 'es').slice(0, 2).toLowerCase() === 'en';
  var T = EN ? {
    pega: 'Paste your table here (copy it from Excel or Sheets, headers included)', abrir: 'Open file (.xlsx, .csv)', ejemplo: 'Try the example',
    cargar: 'Check it', privado: 'Your data stays on this device. Nothing is uploaded.', hoja: 'Sheet', filas: 'rows', columnas: 'columns',
    vacio: 'There is nothing to read yet. Paste a table with headers or open a file.', mal: 'I could not read that file. Save it as .xlsx or .csv and try again.',
    viejo: 'This is an old .xls file. Open it in Excel, save it as .xlsx and try again.', muestra: 'Showing', de: 'of'
  } : {
    pega: 'Pega aquí tu tabla (cópiala de Excel o Sheets, con los encabezados)', abrir: 'Abrir archivo (.xlsx, .csv)', ejemplo: 'Probar con el ejemplo',
    cargar: 'Revisar', privado: 'Tus datos se quedan en este equipo. No se sube nada.', hoja: 'Hoja', filas: 'filas', columnas: 'columnas',
    vacio: 'Todavía no hay nada que leer. Pega una tabla con encabezados o abre un archivo.', mal: 'No pude leer ese archivo. Guárdalo como .xlsx o .csv e intenta otra vez.',
    viejo: 'Es un archivo .xls antiguo. Ábrelo en Excel, guárdalo como .xlsx e intenta otra vez.', muestra: 'Se muestran', de: 'de'
  };

  // ------------------------------------------------------------------ texto, números y fechas
  function norm(s) {
    return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function separador(t) {
    var lineas = t.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 15), mejor = ',', tope = 0;
    ['\t', ';', ',', '|'].forEach(function (s) {
      var n = lineas.map(function (l) { return l.replace(/"[^"]*"/g, '').split(s).length - 1; }).sort(function (a, b) { return a - b; });
      var medio = n[Math.floor(n.length / 2)] || 0;
      var distintos = n.filter(function (x) { return x !== medio; }).length;
      var p = medio ? medio * 10 - distintos * 3 + (s === '\t' ? 8 : 0) : 0;
      if (p > tope) { tope = p; mejor = s; }
    });
    return mejor;
  }
  function parejas(filas) {
    var util = filas.filter(function (f) { return f.some(function (c) { return c !== '' && c != null; }); });
    var ancho = util.reduce(function (m, f) {
      var k = f.length;
      while (k && (f[k - 1] === '' || f[k - 1] == null)) k--;
      return Math.max(m, k);
    }, 0);
    return util.map(function (f) { var g = f.slice(0, ancho); while (g.length < ancho) g.push(''); return g; });
  }
  function leerTexto(texto, sep) {
    var t = String(texto == null ? '' : texto).replace(/^\uFEFF/, ''), filas = [], fila = [], celda = '', dentro = false, i, c;
    sep = sep || separador(t);
    for (i = 0; i < t.length; i++) {
      c = t[i];
      if (dentro) {
        if (c === '"') { if (t[i + 1] === '"') { celda += '"'; i++; } else dentro = false; } else celda += c;
      } else if (c === '"' && celda.trim() === '') { celda = ''; dentro = true; }
      else if (c === sep) { fila.push(celda.trim()); celda = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && t[i + 1] === '\n') i++;
        fila.push(celda.trim()); filas.push(fila); fila = []; celda = '';
      } else celda += c;
    }
    if (celda !== '' || fila.length) { fila.push(celda.trim()); filas.push(fila); }
    return parejas(filas);
  }
  // Entiende 1,234.56 · 1.234,56 · $ 1 234,5 · (123.40) · -5 % . Un porcentaje devuelve su número (15 % -> 15).
  function numero(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/US\$|USD|EUR|S\/|[$€£%\s\u00A0\u202F']/gi, '');
    if (!s) return NaN;
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
    s = s.replace(/[()]/g, '').replace(/^[-+]|-$/g, '');
    if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return NaN;
    var p = s.lastIndexOf('.'), c = s.lastIndexOf(','), q;
    if (p > -1 && c > -1) s = p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (c > -1) { q = s.split(','); s = (q.length > 2 || (q[1].length === 3 && !/^0*$/.test(q[0]))) ? q.join('') : q.join('.'); }
    else if (p > -1) { q = s.split('.'); if (q.length > 2) s = q.join(''); }
    var n = Number(s);
    return isNaN(n) ? NaN : (neg ? -n : n);
  }
  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function fecha(v) {
    var s = String(v == null ? '' : v).trim(), m, d, mes, a;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) { a = +m[1]; mes = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) {
      a = +m[3]; if (a < 100) a += 2000;
      if (EN ? +m[1] <= 12 : +m[2] > 12) { mes = +m[1]; d = +m[2]; } else { d = +m[1]; mes = +m[2]; }
    } else return '';
    var f = new Date(Date.UTC(a, mes - 1, d));
    return (f.getUTCFullYear() === a && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d) ? a + '-' + dos(mes) + '-' + dos(d) : '';
  }
  function redondear(n, dec) { var k = Math.pow(10, dec == null ? 2 : dec); return Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * k) / k; }
  function columna(encabezados, nombres) {
    var h = encabezados.map(norm), i, j;
    for (i = 0; i < nombres.length; i++) { j = h.indexOf(norm(nombres[i])); if (j > -1) return j; }
    for (i = 0; i < nombres.length; i++) for (j = 0; j < h.length; j++) if (h[j] && h[j].indexOf(norm(nombres[i])) > -1) return j;
    return -1;
  }

  // ------------------------------------------------------------------ leer .xlsx (un .xlsx es un zip con XML dentro)
  async function inflar(bytes) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  function abrirZip(buf) {
    var d = new DataView(buf), u = new Uint8Array(buf), dec = new TextDecoder(), i = u.length - 22, ent = {}, k, p;
    while (i >= 0 && d.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('zip');
    p = d.getUint32(i + 16, true);
    for (k = d.getUint16(i + 10, true); k > 0 && d.getUint32(p, true) === 0x02014b50; k--) {
      var ln = d.getUint16(p + 28, true);
      ent[dec.decode(u.subarray(p + 46, p + 46 + ln)).replace(/^\//, '')] = { met: d.getUint16(p + 10, true), tam: d.getUint32(p + 20, true), off: d.getUint32(p + 42, true) };
      p += 46 + ln + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    return async function (nombre) {
      var e = ent[nombre];
      if (!e) return null;
      var q = e.off + 30 + d.getUint16(e.off + 26, true) + d.getUint16(e.off + 28, true), b = u.subarray(q, q + e.tam);
      return new DOMParser().parseFromString(dec.decode(e.met === 8 ? await inflar(b) : b), 'application/xml');
    };
  }
  function hijos(n, tag) { return n ? Array.prototype.slice.call(n.getElementsByTagNameNS('*', tag)) : []; }
  function textoDe(n) { return hijos(n, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join(''); }
  function idRel(n) { var i, a; for (i = 0; i < n.attributes.length; i++) { a = n.attributes[i]; if (a.localName === 'id' && a.prefix) return a.value; } return ''; }
  function serieAFecha(n, base1904) {
    var f = new Date(Math.round((n + (base1904 ? 1462 : 0) - 25569) * 86400) * 1000);
    if (isNaN(f.getTime())) return String(n);
    var dia = f.getUTCFullYear() + '-' + dos(f.getUTCMonth() + 1) + '-' + dos(f.getUTCDate());
    if (n < 1) return dos(f.getUTCHours()) + ':' + dos(f.getUTCMinutes());
    return n % 1 ? dia + ' ' + dos(f.getUTCHours()) + ':' + dos(f.getUTCMinutes()) : dia;
  }
  async function leerXLSX(buf) {
    var abrir = abrirZip(buf), wb = await abrir('xl/workbook.xml'), rel = {}, est = await abrir('xl/styles.xml'), cad, propios = {}, esFecha;
    if (!wb) throw new Error('xlsx');
    hijos(await abrir('xl/_rels/workbook.xml.rels'), 'Relationship').forEach(function (r) {
      var t = r.getAttribute('Target') || '';
      rel[r.getAttribute('Id')] = t[0] === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    });
    cad = hijos(await abrir('xl/sharedStrings.xml'), 'si').map(textoDe);
    hijos(est, 'numFmt').forEach(function (f) { propios[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
    esFecha = hijos(hijos(est, 'cellXfs')[0], 'xf').map(function (x) {
      var id = +(x.getAttribute('numFmtId') || 0);
      if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
      return propios[id] ? /[dmyhs]/i.test(propios[id].replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/general/i.test(propios[id]) : false;
    });
    var pr = hijos(wb, 'workbookPr')[0], b1904 = !!pr && /^(1|true)$/.test(pr.getAttribute('date1904') || ''), hojas = [], lista = hijos(wb, 'sheet'), h;
    for (h = 0; h < lista.length; h++) {
      if (/hidden/i.test(lista[h].getAttribute('state') || '')) continue;
      var x = await abrir(rel[idRel(lista[h])]), filas = [], ult = 0;
      if (!x) continue;
      hijos(x, 'row').forEach(function (r) {
        var nf = +(r.getAttribute('r') || ult + 1), fila = [], uc = 0;
        ult = nf;
        hijos(r, 'c').forEach(function (c) {
          var ref = (c.getAttribute('r') || '').replace(/\d+/g, ''), col = 0, k, t = c.getAttribute('t'), v = hijos(c, 'v')[0], val = v ? v.textContent : '';
          for (k = 0; k < ref.length; k++) col = col * 26 + ref.charCodeAt(k) - 64;
          if (!col) col = uc + 1;
          uc = col;
          if (t === 's') val = cad[+val] || '';
          else if (t === 'inlineStr') val = textoDe(c);
          else if (t === 'b') val = val === '1' ? 'TRUE' : 'FALSE';
          else if (t !== 'str' && t !== 'e' && val !== '') { val = Number(val); if (esFecha[+(c.getAttribute('s') || 0)]) val = serieAFecha(val, b1904); }
          while (fila.length < col - 1) fila.push('');
          fila[col - 1] = typeof val === 'string' ? val.trim() : val;
        });
        filas.push(fila);
      });
      hojas.push({ nombre: lista[h].getAttribute('name') || '', filas: parejas(filas) });
    }
    return hojas;
  }
  async function leerArchivo(file) {
    var buf = await file.arrayBuffer(), u = new Uint8Array(buf);
    if (u[0] === 0x50 && u[1] === 0x4b) return leerXLSX(buf);
    if (u[0] === 0xd0 && u[1] === 0xcf) throw new Error('viejo');
    var t = new TextDecoder('utf-8').decode(u);
    if (t.indexOf('\uFFFD') > -1) t = new TextDecoder('windows-1252').decode(u);
    return [{ nombre: file.name || '', filas: leerTexto(t) }];
  }

  // ------------------------------------------------------------------ escribir .xlsx (zip sin comprimir)
  var CRC = (function () { var t = [], n, k, c; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(b) { var c = 0xffffffff, i; for (i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(archivos) {
    var enc = new TextEncoder(), partes = [], central = [], off = 0, tam = 0;
    function cab(firma, largo, llenar) { var v = new DataView(new ArrayBuffer(largo)); v.setUint32(0, firma, true); llenar(v); return new Uint8Array(v.buffer); }
    archivos.forEach(function (a) {
      var n = enc.encode(a[0]), b = enc.encode(a[1]), c = crc(b), base = off;
      partes.push(cab(0x04034b50, 30, function (v) { v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(12, 0x5b98, true); v.setUint32(14, c, true); v.setUint32(18, b.length, true); v.setUint32(22, b.length, true); v.setUint16(26, n.length, true); }), n, b);
      central.push(cab(0x02014b50, 46, function (v) { v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x800, true); v.setUint16(14, 0x5b98, true); v.setUint32(16, c, true); v.setUint32(20, b.length, true); v.setUint32(24, b.length, true); v.setUint16(28, n.length, true); v.setUint32(42, base, true); }), n);
      off += 30 + n.length + b.length; tam += 46 + n.length;
    });
    var fin = cab(0x06054b50, 22, function (v) { v.setUint16(8, archivos.length, true); v.setUint16(10, archivos.length, true); v.setUint32(12, tam, true); v.setUint32(16, off, true); });
    return new Blob(partes.concat(central, [fin]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xml(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function letra(c) { var s = ''; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; }
  var ESTILO = { normal: 0, encabezado: 1, num2: 2, moneda: 3, pct: 4, negrita: 5, alerta: 6 };
  var CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', SS = NS + 'spreadsheetml/2006/main';
  function crearXLSX(hojas) {
    var usados = {}, lista = hojas.map(function (h, i) {
      var n = String(h.nombre || 'Hoja' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 28).trim() || 'Hoja' + (i + 1);
      while (usados[n.toLowerCase()]) n += '_';
      usados[n.toLowerCase()] = 1;
      var anchos = [], cuerpo = h.filas.map(function (f, r) {
        return '<row r="' + (r + 1) + '">' + f.map(function (v, c) {
          var o = v && typeof v === 'object' ? v : { v: v }, val = o.v, ref = letra(c) + (r + 1), s = ESTILO[o.fmt] || 0;
          if (r === 0 && h.encabezado !== false) s = 1;
          else if (!s && typeof val === 'number' && val % 1) s = 2;
          anchos[c] = Math.min(60, Math.max(anchos[c] || 9, String(typeof val === 'number' ? redondear(val) : val == null ? '' : val).length + 2));
          if (o.f) return '<c r="' + ref + '" s="' + s + '"' + (typeof val === 'string' ? ' t="str"' : '') + '><f>' + xml(o.f) + '</f>' + (val == null || val === '' ? '' : '<v>' + xml(val) + '</v>') + '</c>';
          if (val == null || val === '') return s ? '<c r="' + ref + '" s="' + s + '"/>' : '';
          if (typeof val === 'number' && isFinite(val)) return '<c r="' + ref + '" s="' + s + '"><v>' + val + '</v></c>';
          return '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + xml(val) + '</t></is></c>';
        }).join('') + '</row>';
      }).join('');
      var cols = (h.anchos || anchos).map(function (w, c) { return '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + (w || anchos[c] || 12) + '" customWidth="1"/>'; }).join('');
      var fijo = h.encabezado !== false && h.filas.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '';
      return { nombre: n, xml: CAB + '<worksheet xmlns="' + SS + '"><sheetViews><sheetView workbookViewId="0">' + fijo + '</sheetView></sheetViews>' + (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + cuerpo + '</sheetData></worksheet>' };
    });
    var fuente = function (extra) { return '<font>' + extra + '<sz val="11"/><name val="Calibri"/></font>'; };
    var relleno = function (rgb) { return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + rgb + '"/><bgColor indexed="64"/></patternFill></fill>'; };
    var xf = function (num, fo, re) { return '<xf numFmtId="' + num + '" fontId="' + fo + '" fillId="' + re + '" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>'; };
    var estilos = CAB + '<styleSheet xmlns="' + SS + '"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts><fonts count="2">' + fuente('') + fuente('<b/>') +
      '</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + relleno('FBE9DC') + relleno('FFF2CC') +
      '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">' +
      xf(0, 0, 0) + xf(0, 1, 2) + xf(4, 0, 0) + xf(164, 0, 0) + xf(10, 0, 0) + xf(0, 1, 0) + xf(0, 0, 3) + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    var tipo = NS + 'package/2006/', doc = NS + 'officeDocument/2006/relationships', app = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', CAB + '<Types xmlns="' + tipo + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + app + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + app + 'styles+xml"/>' + lista.map(function (h, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + app + 'worksheet+xml"/>'; }).join('') + '</Types>'],
      ['_rels/.rels', CAB + '<Relationships xmlns="' + tipo + 'relationships"><Relationship Id="rId1" Type="' + doc + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', CAB + '<workbook xmlns="' + SS + '" xmlns:r="' + doc + '"><sheets>' + lista.map(function (h, i) { return '<sheet name="' + xml(h.nombre) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'],
      ['xl/_rels/workbook.xml.rels', CAB + '<Relationships xmlns="' + tipo + 'relationships">' + lista.map(function (h, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + doc + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (lista.length + 1) + '" Type="' + doc + '/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', estilos]
    ].concat(lista.map(function (h, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', h.xml]; })));
  }

  // ------------------------------------------------------------------ descargas y pantalla
  function valor(v) { return v && typeof v === 'object' ? v.v : v; }
  function aCSV(filas, sep) {
    sep = sep || ',';
    return filas.map(function (f) {
      return f.map(function (c) {
        var s = valor(c); s = s == null ? '' : String(s);
        if (/^[=@]/.test(s)) s = "'" + s; // evita que una hoja de cálculo ejecute texto ajeno como fórmula
        return s.indexOf(sep) > -1 || /["\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(sep);
    }).join('\r\n');
  }
  function descargar(nombre, contenido, tipo) {
    var b = contenido instanceof Blob ? contenido : new Blob([contenido], { type: (tipo || 'text/plain') + ';charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function pintar(el, filas, op) {
    op = op || {};
    var max = op.max || 200, caja = document.createElement('div'), t = document.createElement('table'), num = [];
    caja.className = 'tabla-scroll';
    (filas[0] || []).forEach(function (_, c) { num[c] = filas.length > 1 && filas.slice(1, 30).every(function (f) { var v = valor(f[c]); return v === '' || v == null || !isNaN(numero(v)); }); });
    filas.slice(0, max + 1).forEach(function (f, r) {
      var tr = document.createElement('tr');
      f.forEach(function (c, k) {
        var d = document.createElement(r ? 'td' : 'th'), v = valor(c), cl = [];
        d.textContent = v == null ? '' : typeof v === 'number' ? v.toLocaleString(EN ? 'en-US' : 'es-EC', { maximumFractionDigits: 4 }) : v;
        if (num[k]) cl.push('num');
        if (op.clase) { var x = op.clase(r, k, v); if (x) cl.push(x); }
        if (cl.length) d.className = cl.join(' ');
        tr.appendChild(d);
      });
      t.appendChild(tr);
    });
    caja.appendChild(t); el.textContent = ''; el.appendChild(caja);
    if (filas.length - 1 > max) { var p = document.createElement('p'); p.className = 'pequeno tenue'; p.textContent = T.muestra + ' ' + max + ' ' + T.de + ' ' + (filas.length - 1) + ' ' + T.filas + '.'; el.appendChild(p); }
  }
  var serie = 0;
  function entrada(el, op) {
    op = op || {};
    var id = 'tabla-' + (++serie), hojas = [];
    function crear(tag, cl, txt) { var e = document.createElement(tag); if (cl) e.className = cl; if (txt) e.textContent = txt; return e; }
    var campo = crear('div', 'campo'), lab = crear('label', '', op.etiqueta || T.pega), area = crear('textarea'), fila = crear('div', 'acciones'), estado = crear('p', 'pequeno tenue', T.privado);
    lab.htmlFor = id; area.id = id; area.rows = op.alto || 7; area.spellcheck = false; area.style.fontFamily = 'var(--mono)'; area.style.fontSize = '.85rem'; area.style.whiteSpace = 'pre'; area.style.overflowX = 'auto';
    if (op.pista) area.placeholder = op.pista;
    var bCargar = crear('button', 'btn', op.boton || T.cargar), bArch = crear('label', 'btn btn-secundario', T.abrir), arch = crear('input'), bEj = crear('button', 'btn btn-secundario', T.ejemplo);
    var cHoja = crear('div', 'campo'), lHoja = crear('label', '', T.hoja), sHoja = crear('select');
    bCargar.type = bEj.type = 'button'; arch.type = 'file'; arch.accept = '.xlsx,.xlsm,.csv,.tsv,.txt'; arch.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0';
    lHoja.htmlFor = sHoja.id = id + '-hoja'; cHoja.hidden = true; estado.setAttribute('role', 'status'); estado.style.marginTop = '12px';
    bArch.appendChild(arch); campo.appendChild(lab); campo.appendChild(area); cHoja.appendChild(lHoja); cHoja.appendChild(sHoja);
    fila.appendChild(bCargar); fila.appendChild(bArch); if (op.ejemplo) fila.appendChild(bEj);
    [campo, cHoja, fila, estado].forEach(function (n) { el.appendChild(n); });
    function decir(t, mal) { estado.textContent = t; estado.className = 'pequeno ' + (mal ? 'mal' : 'tenue'); }
    function entregar(filas, origen) {
      if (filas.length < 2) { decir(T.vacio, true); return; }
      decir((filas.length - 1) + ' ' + T.filas + ' · ' + filas[0].length + ' ' + T.columnas + '. ' + T.privado);
      if (op.alCargar) op.alCargar(filas, origen);
    }
    async function archivo(f) {
      if (!f) return;
      try {
        hojas = (await leerArchivo(f)).filter(function (h) { return h.filas.length > 1; });
        if (!hojas.length) { decir(T.vacio, true); return; }
        sHoja.textContent = ''; hojas.forEach(function (h, i) { var o = crear('option', '', h.nombre); o.value = i; sHoja.appendChild(o); });
        cHoja.hidden = hojas.length < 2; area.value = ''; entregar(hojas[0].filas, f.name);
      } catch (e) { decir(e.message === 'viejo' ? T.viejo : T.mal, true); }
    }
    sHoja.addEventListener('change', function () { entregar(hojas[+sHoja.value].filas, sHoja.selectedOptions[0].textContent); });
    arch.addEventListener('change', function () { archivo(arch.files[0]); arch.value = ''; });
    bCargar.addEventListener('click', function () { if (area.value.trim() || !hojas.length) { cHoja.hidden = true; entregar(leerTexto(area.value), 'texto'); } else entregar(hojas[+sHoja.value || 0].filas, 'archivo'); });
    bEj.addEventListener('click', function () { cHoja.hidden = true; area.value = op.ejemplo; entregar(leerTexto(op.ejemplo), 'ejemplo'); });
    el.addEventListener('dragover', function (e) { e.preventDefault(); });
    el.addEventListener('drop', function (e) { e.preventDefault(); archivo(e.dataTransfer.files[0]); });
    return { poner: function (t) { area.value = t; entregar(leerTexto(t), 'texto'); }, area: area, decir: decir };
  }

  window.Tabla = {
    leerTexto: leerTexto, leerArchivo: leerArchivo, numero: numero, fecha: fecha, norm: norm, columna: columna, redondear: redondear,
    aCSV: aCSV, crearXLSX: crearXLSX, descargar: descargar, pintar: pintar, entrada: entrada,
    descargarCSV: function (n, f, s) { descargar(n, '\uFEFF' + aCSV(f, s), 'text/csv'); },
    descargarXLSX: function (n, h) { descargar(n, crearXLSX(h)); }
  };
})();
