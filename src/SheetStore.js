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
    var leftover = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
    if (leftover && ss.getSheets().length > 1) ss.deleteSheet(leftover);
  },

  readTable_: function (sh) {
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
      return [r.palabra_clave, r.categoria];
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
    return [
      t.fecha,
      t.banco,
      t.tipo,
      t.direccion,
      t.monto,
      t.moneda,
      t.descripcion,
      t.categoria,
      t.cuenta_mascara,
      t.referencia,
      t.gmail_id,
      t.es_interno ? 'TRUE' : 'FALSE',
      t.banco_origen,
      t.banco_destino,
      t.cuenta_origen,
      t.cuenta_destino,
      t.contraparte,
      t.impacto_patrimonio,
      t.usar_en_saldo,
      t.pata,
      now
    ];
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
    return {
      fecha: SpendUtil.toIsoFecha(r.fecha),
      banco: r.banco,
      tipo: r.tipo,
      direccion: r.direccion,
      monto: Number(r.monto) || 0,
      moneda: r.moneda,
      descripcion: r.descripcion,
      categoria: r.categoria,
      cuenta_mascara: String(r.cuenta_mascara || ''),
      referencia: String(r.referencia || ''),
      gmail_id: String(r.gmail_id || ''),
      es_interno: r.es_interno === true || r.es_interno === 'TRUE',
      banco_origen: r.banco_origen,
      banco_destino: r.banco_destino,
      cuenta_origen: String(r.cuenta_origen || ''),
      cuenta_destino: String(r.cuenta_destino || ''),
      contraparte: r.contraparte,
      impacto_patrimonio: Number(r.impacto_patrimonio),
      usar_en_saldo: r.usar_en_saldo,
      pata: r.pata
    };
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

  learnCategory: function (ss, keyword, categoria) {
    if (!keyword || !categoria) return;
    var sh = ss.getSheetByName(SpendConfig.SHEET_CATEGORIES);
    var rows = this.readTable_(sh);
    var i;
    var low = SpendUtil.lower(keyword);
    for (i = 0; i < rows.length; i++) {
      if (SpendUtil.lower(rows[i].palabra_clave) === low) return;
    }
    sh.appendRow([keyword, categoria]);
  }
};
