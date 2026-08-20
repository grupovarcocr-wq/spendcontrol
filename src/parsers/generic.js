var SpendParserGeneric = {
  looksTransactional: function (text) {
    var t = SpendUtil.lower(text || '');
    if (!/(sinpe|colones|\bcrc\b|monto|debito|credito|compra|retiro|deposito|transferencia|tarjeta|iban|dtr)/i.test(t)) {
      return false;
    }
    return this.detectAmount(text) > 0;
  },

  detectAmount: function (text) {
    return SpendUtil.findAmount(text, [
      /CRC\s*([0-9.,]+)/i,
      /([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{2}))\s*(?:CRC|colones)/i,
      /monto(?:\s+de)?[:\s|]*([0-9.,]+)/i,
      /([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{2}))/
    ]);
  },

  detectBank: function (from, subject, body) {
    var blob = SpendUtil.lower(from + ' ' + subject + ' ' + body);
    if (blob.indexOf('bac') !== -1 || blob.indexOf('baccredomatic') !== -1) return 'BAC';
    if (blob.indexOf('davi') !== -1 || blob.indexOf('scotia') !== -1) return 'DAVI';
    if (blob.indexOf('wink') !== -1 || blob.indexOf('holawink') !== -1) return 'WINK';
    if (blob.indexOf('popular') !== -1 || blob.indexOf('bpdc') !== -1) return 'POPULAR';
    return 'DESCONOCIDO';
  },

  detectDirection: function (text) {
    var t = SpendUtil.lower(text || '');
    if (/(recib|acredit|deposito|ha recibido|se acredito|credito a la cuenta)/.test(t)) return 'entra';
    if (/(envio|debit|retiro|compra|pago|cargo|se le debito)/.test(t)) return 'sale';
    return 'sale';
  },

  parse: function (meta) {
    var text = SpendHtml.combinedText(meta.subject, meta.body);
    if (!this.looksTransactional(text)) return null;
    var txn = SpendUtil.emptyTxn();
    txn.banco = this.detectBank(meta.from, meta.subject, text);
    txn.from = meta.from || '';
    txn.subject = meta.subject || '';
    txn.fecha = SpendUtil.findDate(text, meta.dateIso || '');
    txn.referencia = SpendUtil.findRef(text);
    txn.monto = this.detectAmount(text);
    txn.direccion = this.detectDirection(text);
    txn.tipo = 'desconocido';
    txn.descripcion = SpendUtil.normalizeSpace(meta.subject || 'Movimiento sin plantilla');
    txn.cuenta_mascara = SpendUtil.findIbanLast4(text);
    txn.pata = 'generico';
    txn.categoria = 'sin_categorizar';
    return txn.monto ? txn : null;
  }
};
