var SpendParserDavi = {
  canParse: function (from, subject, body) {
    var blob = SpendUtil.lower(from + ' ' + subject + ' ' + body);
    return blob.indexOf('davibank') !== -1 || blob.indexOf('alertas@davibank') !== -1;
  },

  parse: function (meta) {
    var text = SpendHtml.combinedText(meta.subject, meta.body);
    var low = SpendUtil.lower(text);
    var txn = SpendUtil.emptyTxn();
    txn.banco = 'DAVI';
    txn.from = meta.from || '';
    txn.subject = meta.subject || '';
    txn.fecha = SpendUtil.findDate(text, meta.dateIso || '');
    txn.referencia = SpendUtil.findRef(text);
    txn.cuenta_mascara = SpendUtil.findIbanLast4(text);
    txn.moneda = 'CRC';

    if (low.indexOf('envio exitoso') !== -1 || (low.indexOf('envio') !== -1 && low.indexOf('debito en tiempo real') !== -1) || (low.indexOf('envio') !== -1 && low.indexOf('transaccion sinpe') !== -1)) {
      txn.tipo = 'sinpe_envio';
      txn.direccion = 'sale';
      txn.pata = 'envio';
      txn.monto = SpendUtil.findAmount(text, [
        /monto de\s+([0-9.,]+)\s*CRC/i,
        /por un monto de\s+([0-9.,]+)/i
      ]);
      var dest = text.match(/cuenta cliente N[º°o.\s]*\s*(CR[0-9xX]{10,}\d{0,4})/i) ||
        text.match(/CR\d{2}[xX]{6,}(\d{4})/);
      if (dest) txn.cuenta_destino = SpendUtil.last4(dest[1] || dest[0]);
      var conc = text.match(/por concepto de\s+([^.]{3,120})/i);
      txn.descripcion = conc ? SpendUtil.normalizeSpace(conc[1]) : 'SINPE enviado';
      txn.contraparte = txn.cuenta_destino || txn.descripcion;
      txn.banco_origen = 'DAVI';
      txn.cuenta_origen = txn.cuenta_mascara;
      return txn.monto ? txn : null;
    }

    if (low.indexOf('recepcion de debito') !== -1 || (low.indexOf('ha recibido un debito') !== -1 && low.indexOf('tiempo real') !== -1)) {
      txn.tipo = 'sinpe_envio';
      txn.direccion = 'sale';
      txn.pata = 'envio';
      txn.monto = SpendUtil.findAmount(text, [
        /monto de\s+CRC\s*([0-9.,]+)/i,
        /CRC\s*([0-9.,]+)/i
      ]);
      txn.descripcion = 'Debito SINPE en tiempo real';
      txn.banco_origen = 'DAVI';
      txn.cuenta_origen = txn.cuenta_mascara;
      return txn.monto ? txn : null;
    }

    if (low.indexOf('ha recibido') !== -1 && (low.indexOf('sinpe') !== -1 || low.indexOf('colones de') !== -1)) {
      txn.tipo = 'sinpe_recepcion';
      txn.direccion = 'entra';
      txn.pata = 'recepcion';
      txn.monto = SpendUtil.findAmount(text, [
        /Ha recibido\s+([0-9.,]+)\s*Colones/i,
        /([0-9.,]+)\s*Colones de/i
      ]);
      var who = text.match(/Colones de\s+(.+?)\s+al SINPE/i);
      txn.contraparte = who ? SpendUtil.normalizeSpace(who[1]) : '';
      var note = text.match(/\d{15,}\s+(.+)$/m);
      txn.descripcion = note
        ? SpendUtil.normalizeSpace(note[1])
        : txn.contraparte || 'SINPE recibido';
      var movil = text.match(/SINPE M[oó]vil\s+(\d{8})/i);
      if (movil) txn.cuenta_destino = movil[1];
      txn.banco_destino = 'DAVI';
      return txn.monto ? txn : null;
    }

    if (low.indexOf('se realizo un credito') !== -1 || (low.indexOf('credito a la cuenta') !== -1)) {
      txn.tipo = 'deposito';
      txn.direccion = 'entra';
      txn.pata = 'recepcion';
      txn.monto = SpendUtil.findAmount(text, [
        /monto de\s+CRC\s*([0-9.,]+)/i,
        /CRC\s*([0-9.,]+)/i
      ]);
      txn.descripcion = 'Credito a cuenta DAVIbank';
      var end = text.match(/terminada en\s+\**(\d{4})/i);
      if (end) txn.cuenta_mascara = end[1];
      txn.cuenta_destino = txn.cuenta_mascara;
      txn.banco_destino = 'DAVI';
      return txn.monto ? txn : null;
    }

    return null;
  }
};
