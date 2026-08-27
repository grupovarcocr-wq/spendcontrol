var SpendReview = {
  looksTransactional: function (text) {
    return SpendParserGeneric.looksTransactional(text);
  },

  knownReviewIds_: function (rows) {
    var set = {};
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].gmail_id) set[String(rows[i].gmail_id) + '|' + String(rows[i].tipo_alerta || '')] = true;
    }
    return set;
  },

  refresh: function (ss) {
    SpendSheet.ensureStructure_(ss);
    var sh = ss.getSheetByName(SpendConfig.SHEET_REVIEW);
    var existing = SpendSheet.readTable_(sh);
    var known = this.knownReviewIds_(existing);
    var toAdd = [];
    var unparsed = SpendSheet.readTable_(ss.getSheetByName(SpendConfig.SHEET_UNPARSED));
    var i;

    for (i = 0; i < unparsed.length; i++) {
      var u = unparsed[i];
      var blob = String(u.subject || '') + '\n' + String(u.extracto || '');
      if (!this.looksTransactional(blob)) continue;
      var key = String(u.gmail_id || '') + '|sin_parsear_sospechoso';
      if (known[key]) continue;
      known[key] = true;
      toAdd.push([
        'PENDIENTE',
        '',
        '',
        '',
        'sin_parsear_sospechoso',
        u.motivo || 'parser_no_match',
        SpendParserGeneric.detectAmount(blob) || '',
        '',
        u.fecha_correo || '',
        u.from || '',
        u.subject || '',
        u.gmail_id || '',
        String(u.extracto || '').slice(0, 400)
      ]);
    }

    var txns = SpendSheet.loadTransactions(ss);
    for (i = 0; i < txns.length; i++) {
      var t = txns[i];
      if (String(t.usar_en_saldo).toUpperCase() === 'NO') continue;
      var needsCat =
        String(t.categoria) === 'sin_categorizar' || String(t.cat_fuente) === 'gemini_fail';
      if (t.es_interno === true || t.es_interno === 'TRUE') continue;
      if (!needsCat) continue;
      var keyCat = String(t.gmail_id || t.referencia || i) + '|sin_categorizar';
      if (known[keyCat]) continue;
      known[keyCat] = true;
      toAdd.push([
        'PENDIENTE',
        '',
        '',
        '',
        'sin_categorizar',
        t.cat_log || 'falta categoria Wallet',
        t.monto || '',
        t.categoria || '',
        t.fecha || '',
        t.from || '',
        t.descripcion || t.subject || '',
        t.gmail_id || '',
        [t.banco, t.tipo, t.contraparte, t.descripcion, t.cat_fuente, t.cat_log].join(' | ')
      ]);
    }

    for (i = 0; i < txns.length; i++) {
      var c = txns[i];
      if (String(c.usar_en_saldo).toUpperCase() === 'NO') continue;
      if (c.es_interno === true || c.es_interno === 'TRUE') continue;
      if (String(c.cat_fuente) !== 'gemini_ok') continue;
      if (c.wallet_record_id) continue;
      var pushSt = String(c.wallet_push_status || '').toLowerCase();
      if (pushSt === 'ignored' || pushSt === 'ok' || pushSt === 'deleted_from_wallet') continue;
      if (SpendWalletMap.isBeforePushFrom(c)) continue;
      var keyConf = String(c.gmail_id || c.referencia || i) + '|confirmar_wallet';
      if (known[keyConf]) continue;
      known[keyConf] = true;
      toAdd.push([
        'PENDIENTE',
        '',
        '',
        '',
        'confirmar_wallet',
        'Gemini categorio; no se sube a Wallet hasta INCLUIR',
        c.monto || '',
        c.categoria || '',
        c.fecha || '',
        c.from || '',
        c.descripcion || c.subject || '',
        c.gmail_id || '',
        [c.banco, c.tipo, c.contraparte, c.descripcion, c.cat_fuente, c.cat_log].join(' | ')
      ]);
    }

    for (i = 0; i < txns.length; i++) {
      var d = txns[i];
      if (String(d.usar_en_saldo).toUpperCase() !== 'NO') continue;
      if (d.es_interno === true || d.es_interno === 'TRUE') continue;
      var siblings = 0;
      var j;
      for (j = 0; j < txns.length; j++) {
        if (i === j) continue;
        if (String(txns[j].referencia || '') && String(txns[j].referencia) === String(d.referencia)) siblings += 1;
      }
      if (siblings > 0) continue;
      var keyDup = String(d.gmail_id || d.referencia || i) + '|dup_sin_par';
      if (known[keyDup]) continue;
      known[keyDup] = true;
      toAdd.push([
        'PENDIENTE',
        '',
        '',
        '',
        'dup_sin_par',
        'usar_en_saldo=NO pero no hay otro mail con la misma referencia',
        d.monto || '',
        '',
        d.fecha || '',
        d.from || '',
        d.descripcion || '',
        d.gmail_id || '',
        [d.banco, d.tipo, d.referencia].join(' | ')
      ]);
    }

    if (toAdd.length) {
      sh.getRange(sh.getLastRow() + 1, 1, toAdd.length, toAdd[0].length).setValues(toAdd);
    }
    return this.pendingCount(ss);
  },

  pendingCount: function (ss) {
    var rows = SpendSheet.readTable_(ss.getSheetByName(SpendConfig.SHEET_REVIEW));
    var n = 0;
    var i;
    for (i = 0; i < rows.length; i++) {
      if (String(rows[i].estado || '').toUpperCase() === 'PENDIENTE') n += 1;
    }
    return n;
  },

  emailIfPending: function (ss) {
    var n = this.pendingCount(ss);
    if (!n) return 0;
    var url = ss.getUrl() + '#gid=' + ss.getSheetByName(SpendConfig.SHEET_REVIEW).getSheetId();
    var me = Session.getActiveUser().getEmail();
    if (!me) return n;
    MailApp.sendEmail({
      to: me,
      subject: 'SpendControl: ' + n + ' movimientos para revisar',
      htmlBody:
        '<p>Hay <b>' +
        n +
        '</b> filas en <b>Revisar</b>.</p>' +
        '<p><b>sin_parsear_sospechoso</b>: el parser no lo metio, pero parece un movimiento (monto/SINPE). No es un duplicado automatico.</p>' +
        '<p><b>sin_categorizar</b>: si esta en Transacciones; falta categoria.</p>' +
        '<p><b>confirmar_wallet</b>: Gemini ya eligio categoria, pero no se sube hasta que pongas INCLUIR (o cambies tu_categoria).</p>' +
        '<p><b>dup_sin_par</b>: quedo con usar_en_saldo=NO y no encontre otra pata con la misma referencia. Conviene mirarlo.</p>' +
        '<p>En la hoja pon <code>tu_decision</code>: INCLUIR, IGNORAR o ES_DUPLICADO. ' +
        'Si aplica, <code>tu_categoria</code> y <code>tu_labels</code> (nombres o IDs de Wallet). Luego ejecuta <b>aplicarRevisiones</b>.</p>' +
        '<p><a href="' +
        url +
        '">Abrir hoja Revisar</a></p>'
    });
    return n;
  }
};
