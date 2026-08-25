var SpendCategorizer = {

  closedList: function () {
    return SpendUtil.CATEGORIES;
  },

  matchRule: function (text, rules) {
    var hay = SpendUtil.lower(text || '');
    var i;
    var best = null;
    var bestLen = 0;
    for (i = 0; i < rules.length; i++) {
      var key = SpendUtil.lower(rules[i][0] || rules[i].palabra_clave);
      var cat = rules[i][1] || rules[i].categoria;
      if (!key) continue;
      if (hay.indexOf(key) !== -1 && key.length > bestLen) {
        best = cat;
        bestLen = key.length;
      }
    }
    return best;
  },

  matchRuleRow: function (text, rules) {
    var hay = SpendUtil.lower(text || '');
    var i;
    var best = null;
    var bestLen = 0;
    for (i = 0; i < rules.length; i++) {
      var key = SpendUtil.lower(rules[i][0] || rules[i].palabra_clave);
      if (!key) continue;
      if (hay.indexOf(key) !== -1 && key.length > bestLen) {
        best = rules[i];
        bestLen = key.length;
      }
    }
    return best;
  },

  categorizeOne: function (txn, rules, geminiFn) {
    if (txn.es_interno || txn.tipo === 'transferencia_interna') {
      txn.categoria = 'transferencia_interna';
      return txn;
    }
    if (txn.tipo === 'retiro_atm') {
      txn.categoria = 'efectivo';
      return txn;
    }
    if (txn.tipo === 'pago_tc') {
      txn.categoria = 'deudas';
      return txn;
    }
    if (txn.direccion === 'entra' && !txn.es_interno) {
      var incoming = this.matchRule(
        [txn.descripcion, txn.contraparte, txn.tipo, txn.subject].join(' '),
        rules
      );
      txn.categoria = incoming || 'ingresos';
      return txn;
    }
    var blob = [txn.descripcion, txn.contraparte, txn.tipo, txn.subject, txn.banco].join(' ');
    var hit = this.matchRule(blob, rules);
    if (hit) {
      txn.categoria = hit;
      return txn;
    }
    if (typeof geminiFn === 'function') {
      var ai = geminiFn(txn);
      if (ai) {
        txn.categoria = ai;
        return txn;
      }
    }
    txn.categoria = 'sin_categorizar';
    return txn;
  },

  categorize: function (txns, rules, geminiFn) {
    var list = rules && rules.length ? rules : SpendConfig.DEFAULT_CATEGORY_RULES;
    var i;
    for (i = 0; i < txns.length; i++) {
      this.categorizeOne(txns[i], list, geminiFn);
    }
    return txns;
  },

  askGemini: function (txn, apiKey) {
    if (!apiKey) return '';
    var allowed = this.closedList().join(', ');
    var prompt =
      'Clasifica este movimiento bancario de Costa Rica en UNA sola categoria de esta lista: ' +
      allowed +
      '. Responde solo con la categoria, sin puntuacion.\n' +
      'banco=' + txn.banco +
      ' tipo=' + txn.tipo +
      ' descripcion=' + txn.descripcion +
      ' contraparte=' + txn.contraparte;
    var url =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      SpendConfig.GEMINI_MODEL +
      ':generateContent?key=' +
      encodeURIComponent(apiKey);
    var payload = {
      contents: [{ parts: [{ text: prompt }] }]
    };
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() >= 300) return '';
    var json = JSON.parse(res.getContentText());
    var text =
      json &&
      json.candidates &&
      json.candidates[0] &&
      json.candidates[0].content &&
      json.candidates[0].content.parts &&
      json.candidates[0].content.parts[0] &&
      json.candidates[0].content.parts[0].text;
    if (!text) return '';
    var cat = SpendUtil.lower(text).replace(/[^a-z_]/g, '');
    if (this.closedList().indexOf(cat) === -1) return '';
    return cat;
  }
};
