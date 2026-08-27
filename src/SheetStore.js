var SpendSheet = {
  getSpreadsheet: function () {
    var props = PropertiesService.getScriptProperties();
    var id = props.getProperty(SpendConfig.PROP_SPREADSHEET_ID);
    var ss;
    if (id) {
      try {
        ss = SpreadsheetApp.openById(id);
        this.ensureStructure_(ss);
        return ss;
      } catch (e) {
        /* recreate */
      }
    }
    ss = SpreadsheetApp.create('SpendControl - gastos');
    props.setProperty(SpendConfig.PROP_SPREADSHEET_ID, ss.getId());
    this.ensureStructure_(ss);
    return ss;
  },

  ensureHeaders_: function (sh, headers) {
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      return;
    }
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var current = sh.getRange(1, 1, 1, lastCol).getValues()[0];
    var have = {};
    var i;
    for (i = 0; i < current.length; i++) {
      if (current[i] !== '' && current[i] !== null) have[String(current[i])] = true;
    }
    var missing = [];
    for (i = 0; i < headers.length; i++) {
      if (!have[headers[i]]) missing.push(headers[i]);
    }
    if (missing.length) {
      sh.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]);
    }
  },

  ensureSheet_: function (ss, name, headers, seedRows) {
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    var last = sh.getLastColumn();
    if (sh.getLastRow() === 0 || last === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      if (seedRows && seedRows.length) {
        sh.getRange(2, 1, seedRows.length, seedRows[0].length).setValues(seedRows);
      }
    } else {
      this.ensureHeaders_(sh, headers);
    }
    return sh;
  },

  rewriteSheet_: function (ss, name, headers, rows) {
    var sh = this.ensureSheet_(ss, name, headers);
    sh.clearContents();
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    if (rows && rows.length) {
      sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
    }
    return sh;
  },

  ensureStructure_: function (ss) {
    this.ensureSheet_(ss, SpendConfig.SHEET_TX, SpendConfig.TX_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_ACCOUNTS, SpendConfig.ACCOUNT_HEADERS, SpendConfig.DEFAULT_ACCOUNTS);
    this.ensureSheet_(ss, SpendConfig.SHEET_BALANCES, SpendConfig.BALANCE_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_CATEGORIES, SpendConfig.CATEGORY_HEADERS, SpendConfig.DEFAULT_CATEGORY_RULES);
    this.ensureSheet_(ss, SpendConfig.SHEET_UNPARSED, SpendConfig.UNPARSED_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_REVIEW, SpendConfig.REVIEW_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_GEM, ['nota'], SpendConfig.GEM_NOTES);
    this.ensureSheet_(ss, SpendConfig.SHEET_WALLET_ACCOUNTS, SpendConfig.WALLET_ACCOUNT_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_WALLET_CATEGORIES, SpendConfig.WALLET_CATEGORY_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_WALLET_LABELS, SpendConfig.WALLET_LABEL_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_WALLET_SCHEDULED, SpendConfig.WALLET_SCHEDULED_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_BALANCE_TODAY, SpendConfig.BALANCE_TODAY_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_WALLET_UPLOADED, SpendConfig.WALLET_UPLOADED_HEADERS);
    this.ensureSheet_(ss, SpendConfig.SHEET_WALLET_ESTADO, SpendConfig.WALLET_ESTADO_HEADERS);
    var leftover = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
    if (leftover && ss.getSheets().length > 1) ss.deleteSheet(leftover);
  },

  refreshGemNotes_: function (ss) {
    this.rewriteSheet_(ss, SpendConfig.SHEET_GEM, ['nota'], SpendConfig.GEM_NOTES);
  },

  readTable_: function (sh) {
    if (!sh) return [];
    var values = sh.getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values[0];
    var rows = [];
    var i;
    var j;
    for (i = 1; i < values.length; i++) {
      var obj = {};
      var empty = true;
      for (j = 0; j < headers.length; j++) {
        obj[headers[j]] = values[i][j];
        if (values[i][j] !== '' && values[i][j] !== null) empty = false;
      }
      if (!empty) rows.push(obj);
    }
    return rows;
  },

  loadTransactions: function (ss) {
    return this.readTable_(ss.getSheetByName(SpendConfig.SHEET_TX));
  },

  loadAccounts: function (ss) {
    return this.readTable_(ss.getSheetByName(SpendConfig.SHEET_ACCOUNTS));
  },

  loadCategoryRules: function (ss) {
    var rows = this.readTable_(ss.getSheetByName(SpendConfig.SHEET_CATEGORIES));
    return rows.map(function (r) {
      return [r.palabra_clave, r.categoria, r.category_id || '', r.label_ids || ''];
    });
  },

  knownGmailIds: function (existing) {
    var set = {};
    var i;
    for (i = 0; i < existing.length; i++) {
      if (existing[i].gmail_id) set[String(existing[i].gmail_id)] = true;
    }
    return set;
  },

  txnToRow_: function (t) {
    var now = Utilities.formatDate(new Date(), SpendConfig.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    var map = {
      fecha: t.fecha,
      banco: t.banco,
      tipo: t.tipo,
      direccion: t.direccion,
      monto: t.monto,
      moneda: t.moneda,
      descripcion: t.descripcion,
      categoria: t.categoria,
      cuenta_mascara: t.cuenta_mascara,
      referencia: t.referencia,
      gmail_id: t.gmail_id,
      es_interno: t.es_interno ? 'TRUE' : 'FALSE',
      banco_origen: t.banco_origen,
      banco_destino: t.banco_destino,
      cuenta_origen: t.cuenta_origen,
      cuenta_destino: t.cuenta_destino,
      contraparte: t.contraparte,
      impacto_patrimonio: t.impacto_patrimonio,
      usar_en_saldo: t.usar_en_saldo,
      pata: t.pata,
      procesado_en: t.procesado_en || now,
      cat_fuente: t.cat_fuente || '',
      labels_fuente: t.labels_fuente || '',
      cat_log: t.cat_log || '',
      wallet_record_id: t.wallet_record_id || '',
      wallet_account_id: t.wallet_account_id || '',
      wallet_category_id: t.wallet_category_id || '',
      wallet_label_ids: t.wallet_label_ids || '',
      wallet_push_status: t.wallet_push_status || '',
      wallet_push_error: t.wallet_push_error || ''
    };
    return SpendConfig.TX_HEADERS.map(function (h) {
      return map[h] === undefined || map[h] === null ? '' : map[h];
    });
  },

  appendTransactions: function (ss, txns) {
    if (!txns.length) return;
    var sh = ss.getSheetByName(SpendConfig.SHEET_TX);
    var rows = txns.map(this.txnToRow_);
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  },

  rewriteTransactions: function (ss, txns) {
    var sh = ss.getSheetByName(SpendConfig.SHEET_TX);
    var headers = SpendConfig.TX_HEADERS;
    sh.clearContents();
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    if (!txns.length) return;
    var rows = txns.map(this.txnToRow_);
    sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  },

  knownUnparsedIds: function (ss) {
    var rows = this.readTable_(ss.getSheetByName(SpendConfig.SHEET_UNPARSED));
    var set = {};
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].gmail_id) set[String(rows[i].gmail_id)] = true;
    }
    return set;
  },

  appendUnparsed: function (ss, row) {
    var sh = ss.getSheetByName(SpendConfig.SHEET_UNPARSED);
    if (row.gmail_id && this.knownUnparsedIds(ss)[String(row.gmail_id)]) return;
    var now = Utilities.formatDate(new Date(), SpendConfig.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    sh.appendRow([
      row.fecha || '',
      row.from || '',
      row.subject || '',
      row.gmail_id || '',
      row.motivo || '',
      String(row.extracto || '').slice(0, 500),
      now
    ]);
  },

  rowToTxn_: function (r) {
    var t = SpendUtil.emptyTxn();
    var k;
    for (k in r) {
      if (Object.prototype.hasOwnProperty.call(r, k)) t[k] = r[k];
    }
    t.fecha = SpendUtil.toIsoFecha(r.fecha);
    t.monto = Number(r.monto) || 0;
    t.cuenta_mascara = String(r.cuenta_mascara || '');
    t.referencia = String(r.referencia || '');
    t.gmail_id = String(r.gmail_id || '');
    t.es_interno = r.es_interno === true || r.es_interno === 'TRUE';
    t.cuenta_origen = String(r.cuenta_origen || '');
    t.cuenta_destino = String(r.cuenta_destino || '');
    t.impacto_patrimonio = Number(r.impacto_patrimonio);
    t.wallet_record_id = String(r.wallet_record_id || '');
    t.wallet_account_id = String(r.wallet_account_id || '');
    t.wallet_category_id = String(r.wallet_category_id || '');
    t.wallet_label_ids = String(r.wallet_label_ids || '');
    return t;
  },

  writeWalletCatalog: function (ss, accounts, categories, labels) {
    var accRows = (accounts || []).map(function (a) {
      return [
        a.id || '',
        a.name || '',
        a.accountType || '',
        a.currencyCode || '',
        a.initialBalance != null ? a.initialBalance : '',
        a.archived === true ? 'TRUE' : 'FALSE',
        a.bankAccountNumber || ''
      ];
    });
    var catRows = (categories || []).map(function (c) {
      return [c.id || '', c.name || '', c.parentId || '', c.color || '', c.custom === true ? 'TRUE' : 'FALSE'];
    });
    var labRows = (labels || []).map(function (l) {
      return [l.id || '', l.name || ''];
    });
    this.rewriteSheet_(ss, SpendConfig.SHEET_WALLET_ACCOUNTS, SpendConfig.WALLET_ACCOUNT_HEADERS, accRows);
    this.rewriteSheet_(ss, SpendConfig.SHEET_WALLET_CATEGORIES, SpendConfig.WALLET_CATEGORY_HEADERS, catRows);
    this.rewriteSheet_(ss, SpendConfig.SHEET_WALLET_LABELS, SpendConfig.WALLET_LABEL_HEADERS, labRows);
  },

  writeScheduled: function (ss, orders) {
    var rows = (orders || []).map(function (o) {
      return [
        o.id || '',
        o.name || o.note || '',
        o.amount != null ? o.amount : '',
        o.accountId || '',
        o.categoryId || '',
        o.nextDate || o.nextExecution || o.startDate || '',
        o.period || o.type || o.interval || '',
        o.note || '',
        o.counterParty || o.payee || ''
      ];
    });
    this.rewriteSheet_(ss, SpendConfig.SHEET_WALLET_SCHEDULED, SpendConfig.WALLET_SCHEDULED_HEADERS, rows);
  },

  writeBalanceToday: function (ss, records, accounts, categories) {
    var accName = {};
    var catName = {};
    var i;
    for (i = 0; i < (accounts || []).length; i++) accName[String(accounts[i].id)] = accounts[i].name;
    for (i = 0; i < (categories || []).length; i++) catName[String(categories[i].id)] = categories[i].name;
    var rows = (records || []).map(function (r) {
      return [
        r.recordDate || '',
        r.accountId || '',
        accName[String(r.accountId)] || '',
        r.amount != null ? r.amount : '',
        r.categoryId || '',
        catName[String(r.categoryId)] || '',
        r.counterParty || '',
        r.note || '',
        r.recordState || '',
        r.id || '',
        'BALANCEAR_NO_GEMA'
      ];
    });
    this.rewriteSheet_(ss, SpendConfig.SHEET_BALANCE_TODAY, SpendConfig.BALANCE_TODAY_HEADERS, rows);
  },

  writeWalletUploaded: function (ss, rows) {
    this.rewriteSheet_(ss, SpendConfig.SHEET_WALLET_UPLOADED, SpendConfig.WALLET_UPLOADED_HEADERS, rows || []);
  },

  writeWalletEstado: function (ss, rows) {
    this.rewriteSheet_(ss, SpendConfig.SHEET_WALLET_ESTADO, SpendConfig.WALLET_ESTADO_HEADERS, rows || []);
  },

  recalculateBalances: function (ss) {
    var accounts = this.loadAccounts(ss);
    var txns = this.loadTransactions(ss).map(this.rowToTxn_);
    var i;
    var map = {};
    for (i = 0; i < accounts.length; i++) {
      var a = accounts[i];
      var key = SpendMatcher.accountKey(a.banco, a.cuenta_mascara);
      map[key] = {
        alias: a.alias,
        banco: a.banco,
        cuenta_mascara: String(a.cuenta_mascara || ''),
        saldo: Number(a.saldo_inicial) || 0,
        moneda: a.moneda || 'CRC',
        ultima_fecha: ''
      };
    }

    function bump(banco, mascara, delta, fecha) {
      if (!mascara && mascara !== 0) return;
      var k = SpendMatcher.accountKey(banco, mascara);
      if (!map[k]) {
        var alt;
        for (alt in map) {
          if (map.hasOwnProperty(alt) && alt.split(':')[1] === String(mascara)) {
            k = alt;
            break;
          }
        }
      }
      if (!map[k]) return;
      map[k].saldo = Math.round((map[k].saldo + delta) * 100) / 100;
      if (fecha && SpendUtil.toIsoFecha(fecha) > map[k].ultima_fecha) map[k].ultima_fecha = SpendUtil.toIsoFecha(fecha);
    }

    for (i = 0; i < txns.length; i++) {
      var t = txns[i];
      if (String(t.usar_en_saldo).toUpperCase() !== 'SI') continue;
      if (t.es_interno || t.direccion === 'interno') {
        bump(t.banco_origen || t.banco, t.cuenta_origen || t.cuenta_mascara, -t.monto, t.fecha);
        bump(t.banco_destino, t.cuenta_destino, t.monto, t.fecha);
      } else if (t.direccion === 'entra') {
        bump(t.banco, t.cuenta_mascara, t.monto, t.fecha);
      } else if (t.direccion === 'sale') {
        bump(t.banco, t.cuenta_mascara, -t.monto, t.fecha);
      }
    }

    var accSheet = ss.getSheetByName(SpendConfig.SHEET_ACCOUNTS);
    var accValues = accSheet.getDataRange().getValues();
    for (i = 1; i < accValues.length; i++) {
      var k2 = SpendMatcher.accountKey(accValues[i][0], accValues[i][1]);
      if (map[k2]) accValues[i][5] = map[k2].saldo;
    }
    if (accValues.length > 1) {
      accSheet.getRange(1, 1, accValues.length, accValues[0].length).setValues(accValues);
    }

    var balRows = [];
    var key;
    for (key in map) {
      if (!map.hasOwnProperty(key)) continue;
      var b = map[key];
      balRows.push([b.alias, b.banco, b.cuenta_mascara, b.saldo, b.moneda, b.ultima_fecha]);
    }
    var balSheet = ss.getSheetByName(SpendConfig.SHEET_BALANCES);
    balSheet.clearContents();
    balSheet.getRange(1, 1, 1, SpendConfig.BALANCE_HEADERS.length).setValues([SpendConfig.BALANCE_HEADERS]);
    if (balRows.length) {
      balSheet.getRange(2, 1, balRows.length, balRows[0].length).setValues(balRows);
    }
  },

  learnCategory: function (ss, keyword, categoria, categoryId, labelIds) {
    if (!keyword || !(categoria || categoryId)) return;
    var sh = ss.getSheetByName(SpendConfig.SHEET_CATEGORIES);
    var rows = this.readTable_(sh);
    var i;
    var low = SpendUtil.lower(keyword);
    for (i = 0; i < rows.length; i++) {
      if (SpendUtil.lower(rows[i].palabra_clave) === low) {
        var values = sh.getDataRange().getValues();
        var headers = values[0];
        var idx = {};
        var h;
        for (h = 0; h < headers.length; h++) idx[String(headers[h])] = h;
        var r;
        for (r = 1; r < values.length; r++) {
          if (SpendUtil.lower(values[r][idx.palabra_clave]) === low) {
            if (idx.categoria !== undefined) values[r][idx.categoria] = categoria || values[r][idx.categoria];
            if (idx.category_id !== undefined && categoryId) values[r][idx.category_id] = categoryId;
            if (idx.label_ids !== undefined && labelIds) values[r][idx.label_ids] = labelIds;
            sh.getRange(1, 1, values.length, values[0].length).setValues(values);
            return;
          }
        }
        return;
      }
    }
    sh.appendRow([keyword, categoria || '', categoryId || '', labelIds || '']);
  }
};
