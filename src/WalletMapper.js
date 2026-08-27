var SpendWalletMap = {
  loadCatalogFromSheet: function (ss) {
    return {
      accounts: SpendSheet.readTable_(ss.getSheetByName(SpendConfig.SHEET_WALLET_ACCOUNTS)),
      categories: SpendSheet.readTable_(ss.getSheetByName(SpendConfig.SHEET_WALLET_CATEGORIES)),
      labels: SpendSheet.readTable_(ss.getSheetByName(SpendConfig.SHEET_WALLET_LABELS))
    };
  },

  findAccount: function (txn, accounts) {
    var list = accounts || [];
    var mask = String(txn.cuenta_mascara || txn.cuenta_origen || '');
    var banco = SpendUtil.lower(txn.banco || '');
    var i;
    var scored = [];
    for (i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.archived === true || String(a.archived).toUpperCase() === 'TRUE') continue;
      var name = SpendUtil.lower(a.name || '');
      var num = String(a.bankAccountNumber || '');
      var last4 = SpendUtil.last4(num) || SpendUtil.last4(name);
      var score = 0;
      if (mask && (last4 === mask || name.indexOf(mask) !== -1 || num.indexOf(mask) !== -1)) score += 10;
      if (banco && name.indexOf(banco) !== -1) score += 5;
      if (banco === 'popular' && name.indexOf('popular') !== -1) score += 5;
      if (banco === 'davi' && (name.indexOf('davi') !== -1 || name.indexOf('davivienda') !== -1)) score += 5;
      if (txn.tipo === 'compra_tarjeta' && /master|visa|tarjeta|credit/.test(name)) score += 2;
      if (score) scored.push({ score: score, acc: a });
    }
    scored.sort(function (x, y) { return y.score - x.score; });
    return scored.length ? scored[0].acc : null;
  },

  findAccountByMaskBanco: function (banco, mascara, accounts) {
    return this.findAccount({ banco: banco, cuenta_mascara: mascara }, accounts);
  },

  findCategoryByIdOrName: function (value, categories) {
    var v = String(value || '').trim();
    if (!v) return null;
    var low = SpendUtil.lower(v);
    var i;
    for (i = 0; i < categories.length; i++) {
      if (String(categories[i].id) === v) return categories[i];
    }
    for (i = 0; i < categories.length; i++) {
      if (SpendUtil.lower(categories[i].name || '') === low) return categories[i];
    }
    for (i = 0; i < categories.length; i++) {
      var n = SpendUtil.lower(categories[i].name || '');
      if (n.indexOf(low) !== -1 || low.indexOf(n) !== -1) return categories[i];
    }
    return null;
  },

  findLabels: function (values, labels) {
    var raw = values;
    if (typeof values === 'string') {
      raw = String(values)
        .split(/[,;|]/)
        .map(function (s) { return s.trim(); })
        .filter(Boolean);
    }
    raw = raw || [];
    var ids = [];
    var names = [];
    var i;
    var j;
    for (i = 0; i < raw.length; i++) {
      var v = String(raw[i] || '').trim();
      if (!v) continue;
      var low = SpendUtil.lower(v);
      for (j = 0; j < labels.length; j++) {
        if (String(labels[j].id) === v || SpendUtil.lower(labels[j].name || '') === low) {
          ids.push(String(labels[j].id));
          names.push(labels[j].name || v);
          break;
        }
      }
    }
    return { ids: ids, names: names };
  },

  signedAmount: function (txn) {
    var n = Math.round(Number(txn.monto) * 100) / 100;
    if (!n) return 0;
    if (txn.es_interno) return -Math.abs(n);
    if (txn.direccion === 'entra') return Math.abs(n);
    return -Math.abs(n);
  },

  buildNote: function (txn) {
    var bits = [
      txn.banco,
      txn.tipo,
      txn.referencia ? 'ref ' + txn.referencia : '',
      txn.cuenta_mascara ? '****' + txn.cuenta_mascara : '',
      txn.gmail_id ? 'g:' + String(txn.gmail_id).slice(-12) : ''
    ].filter(Boolean);
    return SpendUtil.truncate(bits.join(' | '), 255);
  },

  payer: function (txn) {
    return SpendUtil.truncate(txn.contraparte || txn.descripcion || '', 255);
  },

  matchOverride: function (txn, rules) {
    var blob = [txn.descripcion, txn.contraparte, txn.tipo, txn.subject, txn.banco].join(' ');
    var row = SpendCategorizer.matchRuleRow(blob, rules);
    if (!row) return null;
    return {
      categoria: row[1] || row.categoria,
      category_id: row[2] || row.category_id || '',
      label_ids: row[3] || row.label_ids || '',
      palabra_clave: row[0] || row.palabra_clave
    };
  },

  enrichOne: function (txn, catalog, rules, geminiFn) {
    catalog = catalog || { accounts: [], categories: [], labels: [] };
    var acc = this.findAccount(txn, catalog.accounts);
    if (acc) txn.wallet_account_id = String(acc.id || '');

    if (txn.es_interno || txn.tipo === 'transferencia_interna') {
      txn.categoria = txn.categoria || 'transferencia_interna';
      txn.cat_fuente = 'skipped_transfer';
      txn.labels_fuente = '';
      txn.cat_log = 'transferencia interna: no Gemini de gasto';
      txn.wallet_category_id = '';
      return txn;
    }

    var ov = this.matchOverride(txn, rules);
    if (ov) {
      var catObj = this.findCategoryByIdOrName(ov.category_id || ov.categoria, catalog.categories);
      if (catObj) {
        txn.categoria = catObj.name;
        txn.wallet_category_id = String(catObj.id);
        txn.cat_fuente = 'override';
        txn.cat_log = 'override ' + (ov.categoria || catObj.name);
        var labs = this.findLabels(ov.label_ids, catalog.labels);
        if (labs.ids.length) {
          txn.wallet_label_ids = labs.ids.join(',');
          txn.labels_fuente = 'override';
        }
        return txn;
      }
    }

    if (this.isBeforePushFrom(txn)) {
      txn.categoria = txn.categoria || 'sin_categorizar';
      txn.cat_fuente = 'skipped_before_cutoff';
      txn.cat_log = 'anterior a ' + this.pushFromDate() + '; no Gemini ni POST a Wallet';
      return txn;
    }

    if (typeof geminiFn === 'function') {
      var ai = geminiFn(txn, catalog);
      if (ai && ai.categoryId) {
        txn.wallet_category_id = ai.categoryId;
        txn.categoria = ai.categoryName || txn.categoria;
        txn.cat_fuente = 'gemini_ok';
        txn.labels_fuente = ai.labelIds && ai.labelIds.length ? 'gemini_ok' : '';
        txn.wallet_label_ids = (ai.labelIds || []).join(',');
        txn.cat_log = ai.log || 'gemini_ok';
        Logger.log('[Gemini] usado gmail_id=' + txn.gmail_id + ' status=gemini_ok category=' + txn.categoria + ' labels=' + txn.wallet_label_ids);
        return txn;
      }
      txn.cat_fuente = 'gemini_fail';
      txn.cat_log = (ai && ai.log) || 'gemini_fail';
      txn.categoria = txn.categoria || 'sin_categorizar';
      Logger.log('[Gemini] usado gmail_id=' + txn.gmail_id + ' status=gemini_fail log=' + txn.cat_log);
      return txn;
    }

    txn.categoria = txn.categoria || 'sin_categorizar';
    txn.cat_fuente = txn.cat_fuente || 'none';
    txn.cat_log = txn.cat_log || 'sin Gemini ni override Wallet';
    return txn;
  },

  enrich: function (txns, catalog, rules, geminiFn) {
    var i;
    for (i = 0; i < txns.length; i++) {
      var txn = txns[i];
      if (txn.wallet_record_id) continue;
      var st = String(txn.wallet_push_status || '').toLowerCase();
      if (st === 'ignored' || st === 'skipped_before_cutoff' || st === 'deleted_from_wallet') continue;
      if (
        txn.cat_fuente === 'gemini_ok' ||
        txn.cat_fuente === 'override' ||
        txn.cat_fuente === 'skipped_transfer'
      ) {
        if (!txn.wallet_account_id) {
          var acc = this.findAccount(txn, catalog.accounts);
          if (acc) txn.wallet_account_id = String(acc.id || '');
        }
        continue;
      }
      this.enrichOne(txn, catalog, rules, geminiFn);
    }
    return txns;
  },

  toWalletRecord: function (txn, catalog) {
    catalog = catalog || { accounts: [], categories: [], labels: [] };
    var accountId = txn.wallet_account_id;
    if (!accountId) {
      var acc = this.findAccount(txn, catalog.accounts);
      if (acc) accountId = String(acc.id);
    }
    if (!accountId) return null;
    var amount = this.signedAmount(txn);
    if (!amount) return null;
    var rec = {
      accountId: accountId,
      amount: amount,
      recordDate: SpendUtil.toIso8601(txn.fecha),
      recordState: 'cleared',
      note: this.buildNote(txn),
      counterParty: this.payer(txn)
    };
    if (txn.wallet_category_id && !txn.es_interno) rec.categoryId = txn.wallet_category_id;
    if (txn.wallet_label_ids) {
      rec.labelIds = String(txn.wallet_label_ids)
        .split(',')
        .map(function (s) { return s.trim(); })
        .filter(Boolean);
    }
    if (txn.es_interno) {
      var dest = this.findAccountByMaskBanco(txn.banco_destino, txn.cuenta_destino, catalog.accounts);
      if (dest && String(dest.id) !== String(accountId)) {
        rec.transfer = { pairingMode: 'new', targetAccountId: String(dest.id) };
      }
    }
    return rec;
  },

  pushFromDate: function () {
    if (typeof PropertiesService !== 'undefined') {
      try {
        var p = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_WALLET_PUSH_FROM);
        if (p && String(p).trim()) return String(p).trim().slice(0, 10);
      } catch (e) {
        /* default */
      }
    }
    return SpendConfig.WALLET_PUSH_FROM;
  },

  isBeforePushFrom: function (txn) {
    var day = SpendUtil.fechaDay(txn && txn.fecha);
    if (!day) return true;
    return day < this.pushFromDate();
  },

  isSpendControlNote: function (note) {
    return /(?:^|[\s|])g:[A-Za-z0-9_-]{6,}/.test(String(note || ''));
  },

  gmailHintFromNote: function (note) {
    var m = String(note || '').match(/\bg:([A-Za-z0-9_-]{6,12})\b/);
    return m ? m[1] : '';
  },

  recordAmountValue: function (rec) {
    if (!rec) return '';
    var a = rec.amount;
    if (a == null || a === '') return '';
    if (typeof a === 'number') return a;
    if (typeof a === 'object' && a.value != null) return a.value;
    return a;
  },

  recordDay: function (rec) {
    var raw = rec && (rec.recordDate || rec.fecha || '');
    var s = String(raw);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return SpendUtil.fechaDay(raw);
  },

  accountInitialBalance: function (acc) {
    if (!acc) return 0;
    var v = acc.initialBalance;
    if (v != null && typeof v === 'object' && v.value != null) return Number(v.value) || 0;
    return Number(v) || 0;
  },

  accountReportedBalance: function (acc) {
    if (!acc) return null;
    var keys = ['balance', 'currentBalance', 'balanceAmount', 'availableBalance'];
    var i;
    for (i = 0; i < keys.length; i++) {
      var v = acc[keys[i]];
      if (v == null || v === '') continue;
      if (typeof v === 'number') return v;
      if (typeof v === 'object' && v.value != null) return Number(v.value) || 0;
      var n = Number(v);
      if (!isNaN(n)) return n;
    }
    return null;
  },

  transferPairId: function (rec) {
    if (!rec) return '';
    var t = rec.transfer || {};
    return String(t.recordId || t.pairedRecordId || t.mirrorRecordId || rec.transferRecordId || '');
  },

  buildTransferPairs: function (recs) {
    var pairOf = {};
    var i;
    for (i = 0; i < (recs || []).length; i++) {
      var id = String(recs[i].id || '');
      var pair = this.transferPairId(recs[i]);
      if (!id || !pair) continue;
      pairOf[id] = pair;
      if (!pairOf[pair]) pairOf[pair] = id;
    }
    return pairOf;
  },

  sumByAccount: function (recs) {
    var map = {};
    var i;
    for (i = 0; i < (recs || []).length; i++) {
      var accId = String(recs[i].accountId || '');
      if (!accId) continue;
      var amt = Number(this.recordAmountValue(recs[i]));
      if (isNaN(amt)) amt = 0;
      map[accId] = Math.round(((map[accId] || 0) + amt) * 100) / 100;
    }
    return map;
  },

  newInitialAfterDelete: function (initialAntes, sumaBorrar) {
    return Math.round((Number(initialAntes) + Number(sumaBorrar || 0)) * 100) / 100;
  },

  isPushReady: function (txn) {
    if (this.isBeforePushFrom(txn)) return false;
    var st = String(txn.wallet_push_status || '').toLowerCase();
    if (st === 'ignored' || st === 'skipped_before_cutoff' || st === 'deleted_from_wallet') return false;
    if (String(txn.usar_en_saldo).toUpperCase() === 'NO' && !txn.es_interno) return false;
    if (txn.wallet_record_id) return false;
    if (txn.es_interno && txn.pata === 'envio') return false;
    if (!txn.wallet_account_id) return false;
    if (!txn.es_interno && !txn.wallet_category_id) return false;
    if (!txn.es_interno && txn.cat_fuente === 'gemini_fail') return false;
    if (!txn.es_interno && txn.cat_fuente === 'gemini_ok') return false;
    if (!txn.es_interno && txn.cat_fuente === 'skipped_before_cutoff') return false;
    return true;
  },

  askGeminiWallet: function (txn, catalog, apiKey) {
    if (!apiKey) return { log: 'sin GEMINI_API_KEY' };
    var cats = (catalog.categories || []).filter(function (c) {
      var n = SpendUtil.lower(c.name || '');
      return n && n !== 'transfer' && n !== 'uncategorized' && n !== 'debt' && n !== 'shopping list';
    });
    var labs = catalog.labels || [];
    var catLines = cats
      .slice(0, 80)
      .map(function (c) { return c.id + ' | ' + c.name; })
      .join('\n');
    var labLines = labs
      .slice(0, 40)
      .map(function (l) { return l.id + ' | ' + l.name; })
      .join('\n');
    var prompt =
      'Eres clasificador de gastos de Costa Rica. Elige UNA categoria Wallet y cero o mas labels de las listas.\n' +
      'Responde SOLO JSON: {"categoryId":"uuid","categoryName":"nombre","labelIds":["uuid"]}\n' +
      'categoryId debe existir en la lista. labelIds solo de la lista de labels (puede ser []).\n' +
      'CATEGORIAS:\n' +
      catLines +
      '\nLABELS:\n' +
      (labLines || '(ninguno)') +
      '\nMOVIMIENTO:\nbanco=' +
      txn.banco +
      ' tipo=' +
      txn.tipo +
      ' direccion=' +
      txn.direccion +
      ' monto=' +
      txn.monto +
      ' descripcion=' +
      txn.descripcion +
      ' contraparte=' +
      txn.contraparte +
      ' subject=' +
      txn.subject;
    var url =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      SpendConfig.GEMINI_MODEL +
      ':generateContent?key=' +
      encodeURIComponent(apiKey);
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    if (code >= 300) {
      return { log: 'gemini HTTP ' + code + ' ' + String(res.getContentText()).slice(0, 180) };
    }
    var json = JSON.parse(res.getContentText());
    var text =
      json &&
      json.candidates &&
      json.candidates[0] &&
      json.candidates[0].content &&
      json.candidates[0].content.parts &&
      json.candidates[0].content.parts[0] &&
      json.candidates[0].content.parts[0].text;
    if (!text) return { log: 'gemini sin texto' };
    var m = String(text).match(/\{[\s\S]*\}/);
    if (!m) return { log: 'gemini sin JSON: ' + String(text).slice(0, 120) };
    var parsed;
    try {
      parsed = JSON.parse(m[0]);
    } catch (e) {
      return { log: 'gemini JSON invalido' };
    }
    var cat = this.findCategoryByIdOrName(parsed.categoryId || parsed.categoryName, cats);
    if (!cat) return { log: 'gemini categoria invalida ' + (parsed.categoryId || parsed.categoryName || '') };
    var labelHit = this.findLabels(parsed.labelIds || parsed.labels || [], labs);
    return {
      categoryId: String(cat.id),
      categoryName: cat.name,
      labelIds: labelHit.ids,
      log: 'gemini_ok ' + cat.name
    };
  }
};
