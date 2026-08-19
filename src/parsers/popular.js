var SpendParserPopular = {
  canParse: function (from, subject, body) {
    var blob = SpendUtil.lower(from + ' ' + subject + ' ' + body);
    return (
      blob.indexOf('bpdc.fi.cr') !== -1 ||
      blob.indexOf('banco popular') !== -1 ||
      blob.indexOf('bpsinpe') !== -1 ||
      blob.indexOf('bpnotifica') !== -1 ||
      blob.indexOf('notificacion de transaccion bpdc') !== -1
    );
  },

  parse: function (meta) {
    var text = SpendHtml.combinedText(meta.subject, meta.body);
    var low = SpendUtil.lower(text);
    var txn = SpendUtil.emptyTxn();
    txn.banco = 'POPULAR';
    txn.from = meta.from || '';
    txn.subject = meta.subject || '';
    txn.fecha = SpendUtil.findDate(text, meta.dateIso || '');
    txn.referencia = SpendUtil.findRef(text);
    txn.cuenta_mascara = SpendUtil.findIbanLast4(text);
    txn.moneda = /moneda CRC|CRC/i.test(text) ? 'CRC' : 'CRC';

    if (low.indexOf('debito en tiempo real') !== -1 || low.indexOf('dtr') !== -1 || low.indexOf('servicios sinpe') !== -1) {
      txn.tipo = 'sinpe_envio';
      txn.direccion = 'sale';
      txn.pata = 'envio';
      txn.monto = SpendUtil.findAmount(text, [
        /monto de\s+([0-9.,]+)\s*colones/i,
        /un monto de\s+([0-9.,]+)/i
      ]);
      var desc = text.match(/Descripci[oó]n:\s*([^.]{3,80})/i);
      txn.descripcion = desc ? SpendUtil.normalizeSpace(desc[1]) : 'SINPE DTR Popular';
      txn.contraparte = txn.descripcion.replace(/_+/g, '').trim();
      txn.banco_origen = 'POPULAR';
      txn.cuenta_origen = txn.cuenta_mascara;
      if (!txn.cuenta_mascara) {
        var iban = text.match(/CR\d{20,}/);
        if (iban) txn.cuenta_mascara = SpendUtil.last4(iban[0]);
      }
      return txn.monto ? txn : null;
    }

    if (low.indexOf('se le debito') !== -1 || low.indexOf('notificacion de transaccion') !== -1) {
      txn.tipo = 'sinpe_envio';
      txn.direccion = 'sale';
      txn.pata = 'duplicado_aviso';
      txn.monto = SpendUtil.findAmount(text, [
        /un monto de\s+([0-9.,]+)/i,
        /monto de\s+([0-9.,]+)/i
      ]);
      txn.descripcion = 'Debito cuenta Popular';
      var acct = text.match(/cuenta\s+\*+(\d{4})/i);
      if (acct) txn.cuenta_mascara = acct[1];
      txn.banco_origen = 'POPULAR';
      txn.cuenta_origen = txn.cuenta_mascara;
      return txn.monto ? txn : null;
    }

    return null;
  }
};
