/* Pantalla de la herramienta. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var filas = null, analisis = null, visibles = 30, MAX = 10000;
  var CAMPOS = [
    ['empresa', 'Empresa o razón social', ['razón social', 'empresa', 'nombre comercial', 'compañía', 'nombre', 'cliente', 'company']],
    ['id', 'RUC, NIT o identificación (opcional)', ['ruc', 'nit', 'rfc', 'rut', 'identificación', 'cuit']],
    ['ciudad', 'Ciudad', ['ciudad', 'localidad', 'municipio', 'cantón', 'city']],
    ['tel', 'Teléfono', ['teléfono', 'telf', 'celular', 'whatsapp', 'móvil', 'phone', 'fono']],
    ['tel2', 'Segundo teléfono (opcional)', ['teléfono 2', 'celular', 'whatsapp', 'móvil']],
    ['correo', 'Correo', ['correo', 'email', 'e-mail', 'mail']],
    ['web', 'Página web', ['web', 'sitio web', 'página web', 'website', 'url', 'sitio']]
  ];
  var EJEMPLO = [
    ['Razón social', 'Ciudad', 'Teléfono', 'Email', 'Sitio web', 'Rubro'],
    ['Constructora Andes Sur S.A.', 'Cuenca', '099 000 0001', 'ventas@andessur.example', 'www.andessur.example', 'Construcción'],
    ['CONSTRUCTORA ANDES SUR', 'cuenca', '+593 99 000 0001', '', 'http://andessur.example/', 'Construcción'],
    ['Andes Sur Cía. Ltda.', 'Cuenca ', '07 200 0001', 'compras@andessur,example', '', 'Construcción'],
    ['Distribuidora El Puerto S.A.S.', 'Guayaquil', '042 000 002', 'info@elpuerto.example', 'elpuerto.example', 'Distribución'],
    ['Distribuidora El Puerto', 'Guayaqil', '2000002', 'elpuerto.ventas@gmial.com', '', 'Distribución'],
    ['Ferretería La Loma', 'Santo Domingo', '098 000 0003', 'laloma@@correo.example', 'laloma.example', 'Ferretería'],
    ['Ferreteria La Lomma', 'Sto. Domingo', '0980000003', '', '', 'Ferretería'],
    ['Materiales Pichincha', 'QUITO', '02 24', 'contacto.materialespichincha.example', 'www materiales', 'Materiales'],
    ['Importadora Río Claro', '', '096 000 0004', 'gerencia@rioclaro.example', 'rioclaro.example', 'Importación'],
    ['Ingeniería Vértice S.A.', 'Quito', '022 000 005', 'hola@vertice.example', 'vertice.example', 'Ingeniería']
  ].map(function (f) { return f.join('\t'); }).join('\n');

  function el(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; }

  function mapear() {
    var enc = filas[0], usados = {}, m = {};
    CAMPOS.forEach(function (c) {
      var libres = enc.map(function (h, i) { return usados[i] ? '' : h; });
      var i = Tabla.columna(libres, c[2]);
      // la búsqueda parcial no debe tomar «Ruta» como RUT ni «Contacto» como otra cosa
      if (i > -1 && c[0] === 'id' && !/\b(ruc|nit|rfc|rut|cuit|identificacion)\b/.test(Tabla.norm(enc[i]))) i = -1;
      if (c[0] === 'tel2' && m.tel < 0) i = -1;
      m[c[0]] = i; if (i > -1) usados[i] = 1;
    });
    return m;
  }

  function cargar(f) {
    filas = f; analisis = null; $('resultados').hidden = true;
    var m = mapear(), caja = $('columnas'); caja.textContent = '';
    CAMPOS.forEach(function (c) {
      var d = el('div', 'campo'), l = el('label', '', c[1]), s = el('select');
      s.id = 'col-' + c[0]; l.htmlFor = s.id;
      var o = el('option', '', '— no tengo —'); o.value = -1; s.appendChild(o);
      filas[0].forEach(function (h, i) { var op = el('option', '', h || 'Columna ' + (i + 1)); op.value = i; s.appendChild(op); });
      s.value = m[c[0]];
      d.appendChild(l); d.appendChild(s); caja.appendChild(d);
    });
    $('paso2').hidden = false;
    $('error-mapa').textContent = '';
  }

  function revisar(mover) {
    var m = {};
    CAMPOS.forEach(function (c) { m[c[0]] = +$('col-' + c[0]).value; });
    if (m.empresa < 0) { $('error-mapa').textContent = 'Indica qué columna tiene el nombre de la empresa.'; return; }
    if (filas.length - 1 > MAX) { $('error-mapa').textContent = 'La lista tiene más de ' + MAX + ' filas. Divídela y revisa cada parte.'; return; }
    $('error-mapa').textContent = '';
    analisis = Motor.analizar(filas, m, { pais: $('pais').value });
    visibles = 30;
    $('resultados').hidden = false;
    pintarGrupos(); pintarCiudades(); pintarProblemas(); actualizar();
    if (mover) $('resultados').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function salida() { return Motor.generar(analisis, { aplicarSugerencias: $('sugerencias').checked }); }

  function actualizar() {
    var s = salida();
    $('calidad-antes').textContent = s.calidadAntes + ' %';
    $('calidad-despues').textContent = s.calidadDespues + ' %';
    $('n-filas').textContent = s.filasAntes + ' → ' + s.filasDespues;
    $('n-dup').textContent = s.sobrantes;
    $('pendientes').textContent = s.pendientes ? (s.pendientes === 1 ? 'Queda 1 posible fila repetida sin decidir.' : 'Quedan ' + s.pendientes + ' posibles filas repetidas sin decidir.') : 'No quedan duplicados sin decidir.';
    // En pantalla el motivo va junto al nombre y no se muestran columnas vacías; el archivo que se descarga no cambia.
    var ult = s.limpia[0].length - 1;
    var orden = [0, ult, ult - 1].concat(s.limpia[0].map(function (_, c) { return c; }).filter(function (c) {
      return c > 0 && c < ult - 1 && s.limpia.slice(1).some(function (f) { return f[c] !== '' && f[c] != null; });
    }));
    Tabla.pintar($('vista'), s.limpia.map(function (f, r) {
      return orden.map(function (c) { return r && c === ult - 1 ? Math.round(f[c] * 100) + ' %' : f[c]; });
    }), { max: 25 });
  }

  function pintarGrupos() {
    var caja = $('grupos'); caja.textContent = '';
    var G = analisis.grupos, R = analisis.registros;
    $('sin-grupos').hidden = G.length > 0;
    $('fusionar-altas').hidden = !G.some(function (g) { return g.alta; });
    G.slice(0, visibles).forEach(function (g) {
      var t = el('div', 'tarjeta grupo' + (g.fusionar ? ' fusion' : '') + (g.descartado ? ' descartado' : ''));
      var cab = el('p'); cab.appendChild(el('strong', '', 'Grupo ' + g.num + ' · ' + (g.alta ? 'coincidencia alta' : 'revisa con cuidado')));
      cab.appendChild(el('span', 'pequeno tenue', ' · ' + g.motivos.join(', ') + (g.variasCiudades ? ' · ciudades distintas: pueden ser sucursales' : '')));
      t.appendChild(cab);
      g.miembros.forEach(function (i) {
        var r = R[i], fila = el('div', 'miembro');
        var inc = el('input'); inc.type = 'checkbox'; inc.checked = !g.fuera[i]; inc.setAttribute('aria-label', 'Incluir fila ' + r.n + ' en la fusión');
        inc.addEventListener('change', function () { if (inc.checked) delete g.fuera[i]; else g.fuera[i] = true; actualizar(); });
        var datos = el('div');
        datos.appendChild(el('strong', '', 'Fila ' + r.n + ': ' + (r.nombre || '(sin nombre)')));
        var det = [r.idTexto, r.ciudad, r.tels.map(function (x) { return x.original; }).join(' / '), r.correos.map(function (x) { return x.original; }).join(' / '), r.web ? r.web.original : ''].filter(Boolean).join(' · ');
        datos.appendChild(el('div', 'pequeno tenue', det || 'sin más datos'));
        var pr = el('label', 'pequeno principal'), radio = el('input'); radio.type = 'radio'; radio.name = 'principal-' + g.num; radio.checked = g.principal === i;
        radio.addEventListener('change', function () { g.principal = i; actualizar(); });
        pr.appendChild(radio); pr.appendChild(document.createTextNode(' usar su nombre'));
        datos.appendChild(pr);
        fila.appendChild(inc); fila.appendChild(datos); t.appendChild(fila);
      });
      var ac = el('div', 'acciones');
      var si = el('button', g.fusionar ? 'btn' : 'btn btn-secundario', g.fusionar ? 'Fusionado ✓ (deshacer)' : 'Fusionar');
      var no = el('button', 'btn btn-secundario', g.descartado ? 'Marcadas como distintas (deshacer)' : 'No son la misma');
      si.type = no.type = 'button';
      si.addEventListener('click', function () { g.fusionar = !g.fusionar; g.descartado = false; pintarGrupos(); actualizar(); });
      no.addEventListener('click', function () { g.descartado = !g.descartado; g.fusionar = false; pintarGrupos(); actualizar(); });
      ac.appendChild(si); ac.appendChild(no); t.appendChild(ac);
      caja.appendChild(t);
    });
    $('mas-grupos').hidden = G.length <= visibles;
    $('mas-grupos').textContent = 'Ver más grupos (' + (G.length - visibles) + ')';
  }

  function pintarCiudades() {
    var caja = $('ciudades'); caja.textContent = '';
    var varias = analisis.ciudades.filter(function (c) { var g = Object.keys(c.grafias); return g.length > 1 || (g.length && g[0] !== c.usar) || c.parecida; });
    $('bloque-ciudades').hidden = !varias.length;
    varias.slice(0, 100).forEach(function (c, k) {
      var d = el('div', 'campo'), id = 'ciudad-' + k;
      var l = el('label', '', Object.keys(c.grafias).map(function (g) { return '«' + g + '» (' + c.grafias[g] + ')'; }).join(', ') + ' se escribirá como:');
      var i = el('input'); i.id = id; l.htmlFor = id; i.value = c.usar;
      i.addEventListener('input', function () { c.usar = i.value; actualizar(); });
      d.appendChild(l); d.appendChild(i);
      if (c.parecida) {
        var lp = el('label', 'pequeno principal'), ch = el('input'); ch.type = 'checkbox'; ch.checked = c.aplicarParecida;
        ch.addEventListener('change', function () { c.aplicarParecida = ch.checked; i.disabled = ch.checked; actualizar(); });
        lp.appendChild(ch); lp.appendChild(document.createTextNode(' Es la misma que «' + c.parecida.usar + '»'));
        d.appendChild(lp);
      }
      caja.appendChild(d);
    });
  }

  function pintarProblemas() {
    var t = [['Fila', 'Empresa', 'Qué revisar']];
    analisis.registros.forEach(function (r) { if (r.problemas.length) t.push([r.n, r.nombre, r.problemas.join('; ')]); });
    $('n-mal').textContent = t.length - 1;
    if (t.length > 1) Tabla.pintar($('problemas'), t, { max: 100 }); else $('problemas').textContent = 'No encontré campos vacíos ni mal escritos.';
    var av = [];
    analisis.compartidos.forEach(function (c) { av.push('El ' + c.tipo + ' «' + c.valor + '» aparece en ' + c.filas + ' filas de nombres muy distintos: no se usó para agrupar.'); });
    analisis.conflictos.slice(0, 15).forEach(function (c) { av.push('Filas ' + c.a + ' y ' + c.b + ': ' + c.motivo + ', pero identificación distinta. No se agruparon.'); });
    var caja = $('avisos'); caja.textContent = ''; caja.hidden = !av.length;
    av.slice(0, 20).forEach(function (x) { caja.appendChild(el('div', '', x)); });
  }

  var entrada = Tabla.entrada($('entrada'), { ejemplo: EJEMPLO, alCargar: function (f) { cargar(f); revisar(false); }, boton: 'Revisar mi lista' });
  $('revisar').addEventListener('click', function () { if (filas) revisar(true); });
  $('pais').addEventListener('change', function () { if (analisis) revisar(false); });
  $('sugerencias').addEventListener('change', actualizar);
  $('mas-grupos').addEventListener('click', function () { visibles += 30; pintarGrupos(); });
  $('fusionar-altas').addEventListener('click', function () { analisis.grupos.forEach(function (g) { if (g.alta && !g.descartado) g.fusionar = true; }); pintarGrupos(); actualizar(); });
  $('bajar-xlsx').addEventListener('click', function () {
    var s = salida();
    var limpia = s.limpia.map(function (f, r) { if (!r) return f; var g = f.slice(); g[g.length - 2] = { v: g[g.length - 2], fmt: 'pct' }; return g; });
    Tabla.descargarXLSX('lista_depurada.xlsx', [
      { nombre: 'Lista limpia', filas: limpia },
      { nombre: 'Original revisado', filas: s.original },
      { nombre: 'Resumen', filas: [['Dato', 'Valor'], ['Filas originales', s.filasAntes], ['Filas en la lista limpia', s.filasDespues], ['Calidad antes (%)', s.calidadAntes], ['Calidad después (%)', s.calidadDespues], ['Posibles repetidas sin decidir', s.pendientes]] }
    ]);
  });
  $('bajar-csv').addEventListener('click', function () {
    var s = salida();
    Tabla.descargarCSV('lista_depurada.csv', s.limpia.map(function (f, r) { if (!r) return f; var g = f.slice(); g[g.length - 2] = Math.round(g[g.length - 2] * 100) + '%'; return g; }));
  });
  window.__app = { ejemplo: EJEMPLO, entrada: entrada };

  // Casos calculados a mano
  window.__autoprueba = function () {
    var f = [], n = 0;
    function es(a, b, q) { n++; if (a !== b) f.push(q + ': ' + a + ' ≠ ' + b); }
    var M = Motor;
    es(M.claveNombre('Constructora Andes Sur S.A.'), 'constructoraandessur', 'sufijo S.A.');
    es(M.claveNombre('Andes Sur Cía. Ltda.'), 'andessur', 'Cía. Ltda.');
    es(M.claveNombre('Comercial Éxito S. de R.L. de C.V.'), 'comercialexito', 'S. de R.L. de C.V.');
    es(M.claveNombre('El Puerto S. A. S.'), 'elpuerto', 'S. A. S.');
    es(M.telefono('099 000 0001', 'EC').valor, '+593 990000001', 'móvil EC');
    es(M.telefono('(07) 200-0001', 'EC').valor, '+593 72000001', 'fijo EC');
    es(M.telefono('2000002', 'EC').motivo, 'falta el código de área', 'fijo sin área');
    es(M.telefono('57 300 456 7812', 'CO').valor, '+57 3004567812', 'móvil CO');
    es(M.telefono('044 55 4821 7390', 'MX').valor, '+52 5548217390', 'prefijo antiguo MX');
    es(M.correo('Ventas@Empresa,example').valor, 'ventas@empresa.example', 'coma por punto');
    es(M.correo('a@gmial.com').sugerencia, 'a@gmail.com', 'errata');
    es(M.correo('a@@b.com').ok, false, 'doble @');
    es(M.web('https://www.Andessur.example/').valor, 'andessur.example', 'web');
    es(M.telefono('1800 123456', 'EC').valor, '1800123456', 'línea 1800');
    es(M.analizar([['Empresa', 'Web'], ['Delta', 'N/A']], { empresa: 0, id: -1, ciudad: -1, tel: -1, tel2: -1, correo: -1, web: 1 }, { pais: 'EC' }).registros[0].problemas.join(), 'web vacía', 'N/A es vacío');
    var t = Tabla.leerTexto(EJEMPLO);
    var an = M.analizar(t, { empresa: 0, id: -1, ciudad: 1, tel: 2, tel2: -1, correo: 3, web: 4 }, { pais: 'EC' });
    es(an.grupos.map(function (g) { return g.miembros.map(function (i) { return i + 2; }).join('-'); }).sort().join(' '), '2-3-4 5-6 7-8', 'grupos del ejemplo');
    an.grupos.forEach(function (g) { g.fusionar = true; });
    var s = M.generar(an, {});
    es(s.filasDespues, 6, 'filas tras fusionar');
    var t2 = [['Empresa', 'RUC'], ['Alfa', '1790000000001'], ['Alfa', '0990000000001']];
    es(M.analizar(t2, { empresa: 0, id: 1, ciudad: -1, tel: -1, tel2: -1, correo: -1, web: -1 }, { pais: 'EC' }).grupos.length, 0, 'RUC distinto no agrupa');
    // calidad: 2 filas, 2 campos (nombre y correo), 3 celdas buenas de 4 = 75 %
    var t3 = [['Empresa', 'Correo'], ['Beta Uno', 'a@beta.example'], ['Gamma', 'mal']];
    es(M.generar(M.analizar(t3, { empresa: 0, id: -1, ciudad: -1, tel: -1, tel2: -1, correo: 1, web: -1 }, { pais: 'EC' }), {}).calidadAntes, 75, 'calidad');
    return { ok: !f.length, detalle: f.length ? f.join(' | ') : n + ' casos correctos' };
  };
})();
