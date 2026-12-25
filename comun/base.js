/* Comportamiento común de los MVP. Lee window.CFG (comun/config.js). No editar dentro de cada MVP. */
(function () {
  'use strict';
  var C = window.CFG || {};
  var en = (document.documentElement.lang || 'es').slice(0, 2).toLowerCase() === 'en';
  var T = en ? {
    titulo: 'Not on sale yet',
    texto: 'This product is in pre-launch. Checkout opens soon.',
    avisar: 'Notify me when it opens', cerrar: 'Close',
    pie: 'General information only. Not legal, tax, financial or professional advice.',
    contacto: 'Contact', mas: 'More tools',
    tituloS: 'Online orders are not open yet',
    textoS: 'For now, order directly with the person who sent you this page. Nothing is charged here.',
    avisarS: 'Write to us'
  } : {
    titulo: 'Todavía no está a la venta',
    texto: 'Este producto está en prelanzamiento. La compra se habilita pronto.',
    avisar: 'Avísame cuando se abra', cerrar: 'Cerrar',
    pie: 'Información general. No es asesoría legal, tributaria, financiera ni profesional.',
    contacto: 'Contacto', mas: 'Más herramientas',
    tituloS: 'Los pedidos por esta página aún no se abren',
    textoS: 'Por ahora, pídalo directamente a la persona que le envió este enlace. Aquí no se cobra nada.',
    avisarS: 'Escribir'
  };
  // En un servicio primero se conversa y después se paga: si no hay enlace de pago, el botón lleva al contacto.
  var destinoCompra = C.pago_url || (C.servicio ? C.contacto_url : '') || '';
  function todos(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function crear(tag, attrs, texto) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (texto) e.textContent = texto;
    return e;
  }
  function contar(evento) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: evento + '/' + (C.slug || ''), title: evento, event: true }); } catch (e) { /* sin analítica */ }
  }

  // Marca: <span data-marca></span> se rellena desde la configuración (nunca escribir la marca a mano).
  todos('[data-marca]').forEach(function (e) { e.textContent = C.marca || ''; });

  // Botones de compra: enlace real si hay pago (o contacto, en un servicio); si no, aviso honesto.
  var dlg = null;
  function aviso() {
    if (!dlg) {
      dlg = crear('dialog', { 'class': 'aviso', id: 'aviso-compra' });
      dlg.appendChild(crear('h3', {}, C.servicio ? T.tituloS : T.titulo));
      dlg.appendChild(crear('p', {}, C.servicio ? T.textoS : T.texto));
      var fila = crear('div', { 'class': 'acciones' });
      if (C.contacto_url) fila.appendChild(crear('a', { 'class': 'btn', href: C.contacto_url, target: '_blank', rel: 'noopener' }, C.servicio ? T.avisarS : T.avisar));
      var cerrar = crear('button', { 'class': 'btn btn-secundario', type: 'button' }, T.cerrar);
      cerrar.addEventListener('click', function () { dlg.close(); });
      fila.appendChild(cerrar);
      dlg.appendChild(fila);
      document.body.appendChild(dlg);
    }
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  todos('[data-cta="comprar"]').forEach(function (b) {
    if (destinoCompra) {
      b.setAttribute('href', destinoCompra); b.setAttribute('target', '_blank'); b.setAttribute('rel', 'noopener');
      b.addEventListener('click', function () { contar('clic-comprar'); });
    } else {
      b.setAttribute('href', '#comprar'); b.setAttribute('role', 'button');
      b.addEventListener('click', function (ev) { ev.preventDefault(); contar('clic-comprar-prelanzamiento'); aviso(); });
    }
  });
  todos('[data-cta="contacto"]').forEach(function (b) {
    if (C.contacto_url) { b.setAttribute('href', C.contacto_url); b.setAttribute('target', '_blank'); b.setAttribute('rel', 'noopener'); }
    else { b.style.display = 'none'; }
  });
  todos('[data-cta="muestra"]').forEach(function (b) { b.addEventListener('click', function () { contar('clic-muestra'); }); });

  // Enlace a la pareja: el servicio enlaza a su herramienta gratuita y al revés. Si la pareja no existe todavía, se oculta.
  todos('[data-par]').forEach(function (b) { if (C.par_url) b.setAttribute('href', C.par_url); else b.style.display = 'none'; });

  // Barra de arriba, solo en el sitio publicado: marca y enlace al resto de herramientas.
  if (C.hub_url && !document.querySelector('.barra')) {
    var barra = crear('nav', { 'class': 'barra', 'aria-label': C.marca || '' });
    var dentroBarra = crear('div', { 'class': 'contenedor' });
    dentroBarra.appendChild(crear('a', { href: C.hub_url }, C.marca || ''));
    dentroBarra.appendChild(crear('a', { href: C.hub_url }, T.mas));
    barra.appendChild(dentroBarra);
    document.body.insertBefore(barra, document.body.firstChild);
  }

  // Pie común
  if (!document.querySelector('footer.pie')) {
    var pie = crear('footer', { 'class': 'pie' });
    var caja = crear('div', { 'class': 'contenedor' });
    var p1 = crear('p', {}, '© ' + new Date().getFullYear() + ' ' + (C.marca || '') + ' · ' + T.pie);
    caja.appendChild(p1);
    var p2 = crear('p', {});
    if (C.hub_url) { p2.appendChild(crear('a', { href: C.hub_url }, T.mas)); }
    if (C.contacto_url) { if (C.hub_url) p2.appendChild(document.createTextNode(' · ')); p2.appendChild(crear('a', { href: C.contacto_url, target: '_blank', rel: 'noopener' }, T.contacto)); }
    if (p2.childNodes.length) caja.appendChild(p2);
    pie.appendChild(caja);
    document.body.appendChild(pie);
  }

  // Analítica opcional y sin cookies (solo si Cross configura su código de GoatCounter).
  if (C.goatcounter) {
    var s = crear('script', { async: '', src: 'https://gc.zgo.at/count.js', 'data-goatcounter': 'https://' + C.goatcounter + '.goatcounter.com/count' });
    document.head.appendChild(s);
  }
})();
