var SpendParsers = {
  parseEmail: function (meta) {
    var from = meta.from || '';
    var subject = meta.subject || '';
    var body = meta.body || '';
    var parsers = [SpendParserBac, SpendParserDavi, SpendParserWink, SpendParserPopular];
    var i;
    var txn = null;
    for (i = 0; i < parsers.length; i++) {
      if (parsers[i].canParse(from, subject, body)) {
        txn = parsers[i].parse(meta);
        if (txn) break;
      }
    }
    if (!txn) {
      for (i = 0; i < parsers.length; i++) {
        txn = parsers[i].parse(meta);
        if (txn) break;
      }
    }
    if (!txn) {
      txn = SpendParserGeneric.parse(meta);
    }
    if (txn) {
      txn.gmail_id = meta.gmailId || '';
      if (!txn.fecha) txn.fecha = meta.dateIso || SpendUtil.fechaFromSinpeRef(txn.referencia);
    }
    return txn;
  }
};
