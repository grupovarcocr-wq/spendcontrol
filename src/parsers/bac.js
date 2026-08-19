var SpendParserBac = {
  canParse: function (from, subject, body) {
    var blob = SpendUtil.lower(from + ' ' + subject + ' ' + body);
    return (
      blob.indexOf('baccredomatic') !== -1 ||
      blob.indexOf('bac san') !== -1 ||
      blob.indexOf('bac le comunica') !== -1 ||
      blob.indexOf('bac credomatic') !== -1
    );
  },

  parse: function (meta) {
    var text = SpendHtml.combinedText(meta.subject, meta.body);
    var low = SpendUtil.lower(text);
    var txn = SpendUtil.emptyTxn();
    txn.banco = 'BAC';
    txn.from = meta.from || '';
    txn.subject = meta.subject || '';
    txn.fecha = SpendUtil.findDate(text, meta.dateIso || '');
    txn.referencia = SpendUtil.findRef(text);
    txn.cuenta_mascara = SpendUtil.findIbanLast4(text);
    txn.moneda = /USD|d[oó]lares/i.test(text) ? 'USD' : 'CRC';

    if (
      low.indexOf('pago de tarjeta') !== -1 ||
      (low.indexOf('comprobante de pago') !== -1 && low.indexOf('tarjeta') !== -1)
    ) {
      txn.tipo = 'pago_tc';
      txn.direccion = 'sale';
      txn.impacto_patrimonio = 0;
      txn.monto = SpendUtil.findAmount(text, [
        /Monto del pago[:\s|]*([0-9.,]+)\s*CRC/i,
        /Monto del d[eé]bito[:\s|]*([0-9.,]+)\s*CRC/i,
        /([0-9.,]+)\s*CRC/
      ]);
      txn.descripcion = 'Pago de tarjeta de credito';
      txn.contraparte = 'BAC TC';
      var card = text.match(/(\d{4}[-*xX]{2,}[\d*]{4,})/);
      if (card) txn.cuenta_destino = SpendUtil.last4(card[1]);
      if (!txn.cuenta_mascara) {
        var orig = text.match(/Cuenta Origen[\s\S]{0,80}?N[uú]mero[:\s|]*([0-9*]+)/i);
        if (orig) txn.cuenta_mascara = SpendUtil.last4(orig[1]);
      }
      return txn.monto ? txn : null;
    }

    if (
      low.indexOf('transferencia sinpe') !== -1 ||
      (low.indexOf('se acredito') !== -1 && low.indexOf('sinpe') !== -1) ||
      (low.indexOf('se acredit') !== -1 && low.indexOf('iban') !== -1)
    ) {
      txn.tipo = 'sinpe_recepcion';
      txn.direccion = 'entra';
      txn.monto = SpendUtil.findAmount(text, [
        /monto de\s+([0-9.,]+)\s*Colones/i,
        /monto de\s+([0-9.,]+)/i,
        /([0-9.,]+)\s*Colones/i
      ]);
      var concept = text.match(/por concepto de\s+([^.]{3,80})/i);
      txn.descripcion = concept ? SpendUtil.normalizeSpace(concept[1]) : 'SINPE recibido';
      txn.contraparte = txn.descripcion;
      txn.cuenta_destino = txn.cuenta_mascara;
      txn.banco_destino = 'BAC';
      return txn.monto ? txn : null;
    }

    if (low.indexOf('transferencia local') !== -1 || low.indexOf('transferencia electronica') !== -1) {
      txn.tipo = 'transferencia_externa';
      txn.direccion = 'sale';
      txn.monto = SpendUtil.findAmount(text, [
        /por un monto de\s+([0-9.,]+)\s*CRC/i,
        /([0-9.,]+)\s*CRC/
      ]);
      var destAcct = text.match(/cuenta N[º°o.\s]*\s*[*]*([0-9]{3,})/i) || text.match(/\*{3,}(\d{3,4})/);
      if (destAcct) txn.cuenta_destino = destAcct[1].slice(-4);
      var who = text.match(/Estimado\(a\)\s+([^:]{3,80})/i);
      txn.contraparte = who ? SpendUtil.normalizeSpace(who[1]) : '';
      var conc = text.match(/por concepto de:\s*([^\n]{3,80})/i);
      txn.descripcion = conc
        ? SpendUtil.normalizeSpace(conc[1])
        : txn.contraparte || 'Transferencia local BAC';
      if (!txn.cuenta_mascara) txn.cuenta_mascara = '7393';
      txn.cuenta_origen = txn.cuenta_mascara;
      txn.banco_origen = 'BAC';
      return txn.monto ? txn : null;
    }

    if (low.indexOf('comercio') !== -1 && (low.indexOf('compra') !== -1 || low.indexOf('monto') !== -1)) {
      txn.tipo = 'compra_tarjeta';
      txn.direccion = 'sale';
      txn.monto = SpendUtil.findAmount(text, [
        /Monto[:\s|]*CRC\s*([0-9.,]+)/i,
        /CRC\s*([0-9.,]+)/
      ]);
      var comercio = text.match(/Comercio[:\s|]+([^|\n]{2,80})/i);
      txn.descripcion = comercio ? SpendUtil.normalizeSpace(comercio[1]) : 'Compra con tarjeta BAC';
      var master = text.match(/MASTER[:\s|]+[*]*(\d{4})/i) || text.match(/\*{8,}(\d{4})/);
      if (master) txn.cuenta_mascara = master[1];
      var auth = text.match(/Autorizaci[oó]n[:\s|]+(\d+)/i);
      if (auth && !txn.referencia) txn.referencia = auth[1];
      return txn.monto ? txn : null;
    }

    if (low.indexOf('monto a cargar') !== -1 || (low.indexOf('notificacion de pago') !== -1 && low.indexOf('telefono') !== -1)) {
      txn.tipo = 'pago';
      txn.direccion = 'sale';
      txn.monto = SpendUtil.findAmount(text, [
        /Monto a Cargar \(CRC\):\s*\|?\s*([0-9.,]+)/i,
        /Monto[:\s|]+([0-9.,]+)\s*CRC/i,
        /1,000\.00 CRC/,
        /([0-9.,]+)\s*CRC/
      ]);
      var phone = text.match(/Tel[eé]fono[:\s|]+(\d{7,})/i);
      var nombre = text.match(/Nombre[:\s|]+([^|\n]{3,60})/i);
      txn.contraparte = nombre ? SpendUtil.normalizeSpace(nombre[1]) : phone ? phone[1] : '';
      txn.descripcion = 'Pago BAC' + (txn.contraparte ? ' ' + txn.contraparte : '');
      if (!txn.cuenta_mascara) {
        var iban = text.match(/(\*{6,}|CR\d{2}\S+)(\d{4})/);
        if (iban) txn.cuenta_mascara = iban[2];
      }
      return txn.monto ? txn : null;
    }

    return null;
  }
};
