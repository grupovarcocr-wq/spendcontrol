var SpendParserWink = {
  canParse: function (from, subject, body) {
    var blob = SpendUtil.lower(from + ' ' + subject + ' ' + body);
    return blob.indexOf('holawink') !== -1 || (blob.indexOf('wink') !== -1 && blob.indexOf('equipo de wink') !== -1);
  },

  parse: function (meta) {
    var text = SpendHtml.combinedText(meta.subject, meta.body);
    var low = SpendUtil.lower(text);
    var txn = SpendUtil.emptyTxn();
    txn.banco = 'WINK';
    txn.from = meta.from || '';
    txn.subject = meta.subject || '';
    txn.fecha = SpendUtil.findDate(text + ' ' + (meta.subject || ''), meta.dateIso || '');
    txn.referencia = SpendUtil.findRef(text);
    txn.moneda = 'CRC';
    txn.cuenta_mascara = 'ahorros';

    if (low.indexOf('deposito') !== -1 || low.indexOf('monto depositado') !== -1) {
      txn.tipo = 'deposito';
      txn.direccion = 'entra';
      txn.monto = SpendUtil.findAmount(text, [
        /Monto depositado[:\s*]+([0-9.,]+)/i,
        /([0-9.,]+)\s*colones/i
      ]);
      txn.descripcion = 'Deposito WINK';
      return txn.monto ? txn : null;
    }

    if (low.indexOf('retiro') !== -1 || low.indexOf('monto retirado') !== -1) {
      txn.tipo = 'retiro_atm';
      txn.direccion = 'sale';
      txn.monto = SpendUtil.findAmount(text, [
        /Monto retirado[:\s*]+([0-9.,]+)/i
      ]);
      var atm = (meta.subject || '').match(/retiro en\s+(.+?)(?:\s+\d{2}\/|\s+\d{2}-|$)/i);
      txn.descripcion = atm ? SpendUtil.normalizeSpace(atm[1]) : 'Retiro ATM WINK';
      txn.contraparte = txn.descripcion;
      return txn.monto ? txn : null;
    }

    if (low.indexOf('transaccion con tu tarjeta') !== -1 || low.indexOf('monto de la compra') !== -1) {
      txn.tipo = 'compra_tarjeta';
      txn.direccion = 'sale';
      txn.monto = SpendUtil.findAmount(text, [
        /Monto de la compra[:\s*]+([0-9.,]+)/i
      ]);
      var comercio = text.match(/Comercio[:\s*]+([^\n*]{3,80})/i);
      txn.descripcion = comercio ? SpendUtil.normalizeSpace(comercio[1]) : 'Compra WINK';
      var card = text.match(/Terminada en\s+(\d{4})/i);
      if (card) txn.cuenta_mascara = card[1];
      return txn.monto ? txn : null;
    }

    if (low.indexOf('transferencia recibida') !== -1 || low.indexOf('monto recibido') !== -1) {
      txn.tipo = 'sinpe_recepcion';
      txn.direccion = 'entra';
      txn.monto = SpendUtil.findAmount(text, [
        /Monto recibido[:\s*]+([0-9.,]+)/i
      ]);
      var comp = text.match(/comprobante[:\s*]+(\d+)/i);
      if (comp) txn.referencia = comp[1];
      txn.descripcion = 'Transferencia recibida WINK';
      txn.cuenta_destino = 'ahorros';
      txn.banco_destino = 'WINK';
      return txn.monto ? txn : null;
    }

    return null;
  }
};
