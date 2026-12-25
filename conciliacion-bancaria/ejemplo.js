/* Ejemplo inventado: ningún dato es real. */
window.EJEMPLO = {
  banco: [
    'Fecha\tDescripción\tDocumento\tDébito\tCrédito',
    '02/03/2026\tCHEQUE PAGADO\t1010\t200,00\t',
    '03/03/2026\tDEPOSITO EN VENTANILLA\t5521\t\t1.250,00',
    '05/03/2026\tTRANSFERENCIA A PROVEEDOR\t88120\t480,00\t',
    '09/03/2026\tDEPOSITO\t5590\t\t935,50',
    '12/03/2026\tCHEQUE PAGADO\t1011\t315,20\t',
    '16/03/2026\tTRANSFERENCIA RECIBIDA\t90233\t\t640,00',
    '18/03/2026\tDEBITO AUTOMATICO INTERNET\t\t45,00\t',
    '20/03/2026\tPAGO SERVICIO ELECTRICO\t\t96,30\t',
    '31/03/2026\tCOMISION MANTENIMIENTO DE CUENTA\t\t5,00\t',
    '31/03/2026\tCARGO POR CHEQUERA\t\t12,00\t',
    '31/03/2026\tINTERES GANADO\t\t\t1,85'
  ].join('\n'),
  libro: [
    'Fecha\tConcepto\tComprobante\tDebe\tHaber',
    '25/02/2026\tCheque proveedor (pendiente de febrero)\t1010\t\t200,00',
    '03/03/2026\tCobro factura 101\t5521\t1.250,00\t',
    '05/03/2026\tPago a proveedor\t\t\t480,00',
    '07/03/2026\tCobro factura 102\t\t300,00\t',
    '08/03/2026\tCobro factura 103\t\t410,50\t',
    '09/03/2026\tCobro factura 104\t\t225,00\t',
    '10/03/2026\tCheque arriendo\t1011\t\t315,20',
    '16/03/2026\tCobro a cliente por transferencia\t\t640,00\t',
    '18/03/2026\tPago internet\t\t\t45,00',
    '18/03/2026\tPago internet\t\t\t45,00',
    '20/03/2026\tPago luz\t\t\t69,30',
    '28/03/2026\tCheque materiales\t1012\t\t520,00',
    '31/03/2026\tDepósito factura 105\t\t780,00\t'
  ].join('\n'),
  saldos: { iniB: '5.200,00', iniL: '5.000,00', finB: '6.873,85', finL: '7.131,00' },
  datos: { empresa: 'Comercial Ejemplo (datos inventados)', cuenta: 'Banco Ejemplo · cta. corriente 000-000', corte: '2026-03-31' }
};
