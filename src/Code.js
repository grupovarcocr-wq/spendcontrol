function ingestGmail() {
  return ingestGmailWithQuery_(hourlyQuery_());
}

function backfillMonth() {
  return ingestGmailWithQuery_(monthQuery_());
}

function deleteTriggersNamed_(name) {
  var triggers = ScriptApp.getProjectTriggers();
  var i;
  for (i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === name) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

function setupTrigger() {
  deleteTriggersNamed_('ingestGmail');
  deleteTriggersNamed_('enviarConsultaRevision');
  deleteTriggersNamed_('syncWalletMirror');
  ScriptApp.newTrigger('ingestGmail').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('enviarConsultaRevision').timeBased().atHour(19).everyDays(1).create();
  ScriptApp.newTrigger('syncWalletMirror').timeBased().atHour(7).everyDays(1).create();
  var result = backfillMonth();
  var ss = SpreadsheetApp.openById(result.spreadsheetId);
  try {
    syncWalletCatalog();
  } catch (e) {
    Logger.log('Catalogo Wallet: ' + e);
  }
  SpendSheet.refreshGemNotes_(ss);
  Logger.log('Mes cargado: ' + result.nuevas + ' nuevos. Sheet: ' + ss.getUrl());
  Logger.log('Correo de revision: 1 vez al dia ~7pm. Espejo Gema: syncWalletMirror ~7am.');
}

function createSpreadsheet() {
  var ss = SpendSheet.getSpreadsheet();
  Logger.log(ss.getUrl());
  return ss.getUrl();
}

function walletTokenOrLog_() {
  var token = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_WALLET_TOKEN);
  if (!token) {
    Logger.log('Pon WALLET_API_TOKEN en Script Properties (Wallet web, plan Premium).');
    return '';
  }
  return token;
}

function loadOrSyncCatalog_(ss) {
  var catalog = SpendWalletMap.loadCatalogFromSheet(ss);
  if (catalog.accounts.length && catalog.categories.length) return catalog;
  if (!walletTokenOrLog_()) return catalog;
  try {
    syncWalletCatalog();
  } catch (e) {
    Logger.log('Catalogo Wallet (ingest continua): ' + e);
    return catalog;
  }
  return SpendWalletMap.loadCatalogFromSheet(ss);
}

function applyWalletEnrich_(ss, txns) {
  var catalog = loadOrSyncCatalog_(ss);
  var rules = SpendSheet.loadCategoryRules(ss);
  var apiKey = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_GEMINI_KEY);
  var geminiFn = null;
  if (apiKey && catalog.categories.length) {
    geminiFn = function (txn, cat) {
      return SpendWalletMap.askGeminiWallet(txn, cat || catalog, apiKey);
    };
  }
  SpendWalletMap.enrich(txns, catalog, rules, geminiFn);
  return catalog;
}

function recordIdFromResult_(r) {
  if (!r) return '';
  if (r.record && r.record.id) return String(r.record.id);
  if (r.data && r.data.id) return String(r.data.id);
  if (r.id) return String(r.id);
  if (r.created && r.created.id) return String(r.created.id);
  return '';
}

function pushReadyTxns_(txns, catalog) {
  if (!walletTokenOrLog_()) return 0;
  var readyIdx = [];
  var payloads = [];
  var i;
  for (i = 0; i < txns.length; i++) {
    if (!SpendWalletMap.isPushReady(txns[i])) continue;
    var rec = SpendWalletMap.toWalletRecord(txns[i], catalog);
    if (!rec || !rec.recordDate) {
      txns[i].wallet_push_status = 'skip';
      txns[i].wallet_push_error = 'payload incompleto';
      continue;
    }
    readyIdx.push(i);
    payloads.push(rec);
  }
  if (!payloads.length) {
    Logger.log('Wallet: nada listo para POST');
    return 0;
  }
  var out = SpendWallet.postRecords(payloads);
  for (i = 0; i < readyIdx.length; i++) {
    var t = txns[readyIdx[i]];
    var r = out.results[i] || {};
    if (out.dryRun) {
      t.wallet_push_status = 'dry_run';
      t.wallet_push_error = '';
      continue;
    }
    var ok = r.success !== false && !r.error;
    var id = recordIdFromResult_(r);
    if (ok) {
      t.wallet_record_id = id || t.wallet_record_id;
      t.wallet_push_status = 'ok';
      t.wallet_push_error = '';
    } else {
      t.wallet_push_status = 'error';
      t.wallet_push_error = String(r.error || r.message || JSON.stringify(r)).slice(0, 200);
    }
  }
  Logger.log('Wallet POST records: ' + payloads.length + (out.dryRun ? ' (dry-run)' : ''));
  return payloads.length;
}

function ingestGmailWithQuery_(query) {
  var ss = SpendSheet.getSpreadsheet();
  var existing = SpendSheet.loadTransactions(ss);
  var knownIds = SpendSheet.knownGmailIds(existing);
  var accounts = SpendSheet.loadAccounts(ss);
  var label = getOrCreateLabel_(SpendConfig.LABEL_PROCESSED);

  var threads = searchAllThreads_(query);
  var fresh = [];
  var t;
  var m;

  for (t = 0; t < threads.length; t++) {
    var messages = threads[t].getMessages();
    for (m = 0; m < messages.length; m++) {
      var msg = messages[m];
      var id = msg.getId();
      if (knownIds[id]) {
        msg.getThread().addLabel(label);
        continue;
      }
      var from = msg.getFrom();
      var subject = msg.getSubject();
      var body = msg.getPlainBody() || msg.getBody();
      var dateIso = Utilities.formatDate(msg.getDate(), SpendConfig.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
      if (!isCandidate_(from, subject, body)) continue;

      var txn = SpendParsers.parseEmail({
        from: from,
        subject: subject,
        body: body,
        dateIso: dateIso,
        gmailId: id
      });
      if (!txn) {
        SpendSheet.appendUnparsed(ss, {
          fecha: dateIso,
          from: from,
          subject: subject,
          gmail_id: id,
          motivo: 'parser_no_match',
          extracto: SpendHtml.htmlToText(body).slice(0, 400)
        });
        msg.getThread().addLabel(getOrCreateLabel_('SpendControl/Revisar'));
        continue;
      }
      knownIds[id] = true;
      fresh.push(txn);
      msg.getThread().addLabel(label);
    }
  }

  var combined = existing.map(SpendSheet.rowToTxn_);
  if (fresh.length) {
    combined = combined.concat(fresh);
    SpendMatcher.match(combined, accounts);
  } else {
    SpendSheet.recalculateBalances(ss);
    SpendReview.refresh(ss);
    return { nuevas: 0, spreadsheetId: ss.getId() };
  }

  var catalog = applyWalletEnrich_(ss, combined);
  SpendSheet.rewriteTransactions(ss, combined);
  SpendSheet.recalculateBalances(ss);
  try {
    pushReadyTxns_(combined, catalog);
    SpendSheet.rewriteTransactions(ss, combined);
  } catch (e) {
    Logger.log('Push Wallet: ' + e);
  }
  SpendReview.refresh(ss);
  return { nuevas: fresh.length, spreadsheetId: ss.getId() };
}

function hourlyQuery_() {
  return (
    'newer_than:' +
    SpendConfig.LOOKBACK_DAYS +
    'd ' +
    SpendConfig.GMAIL_BANK_QUERY +
    ' -label:' +
    SpendConfig.LABEL_PROCESSED.replace(/ /g, '-')
  );
}

function monthQuery_() {
  var now = new Date();
  var y = now.getFullYear();
  var m = now.getMonth() + 1;
  var mm = m < 10 ? '0' + m : String(m);
  var nextY = m === 12 ? y + 1 : y;
  var nextM = m === 12 ? 1 : m + 1;
  var nextMm = nextM < 10 ? '0' + nextM : String(nextM);
  return (
    'after:' +
    y +
    '/' +
    mm +
    '/01 before:' +
    nextY +
    '/' +
    nextMm +
    '/01 ' +
    SpendConfig.GMAIL_BANK_QUERY
  );
}

function searchAllThreads_(query) {
  var all = [];
  var start = 0;
  var page = 100;
  while (true) {
    var batch = GmailApp.search(query, start, page);
    if (!batch.length) break;
    all = all.concat(batch);
    if (batch.length < page) break;
    start += page;
    if (start > 500) break;
  }
  return all;
}

function isCandidate_(from, subject, body) {
  var blob = SpendUtil.lower(from + ' ' + subject + ' ' + (body || '').slice(0, 2000));
  return (
    blob.indexOf('baccredomatic') !== -1 ||
    blob.indexOf('davibank') !== -1 ||
    blob.indexOf('holawink') !== -1 ||
    blob.indexOf('bpdc') !== -1 ||
    blob.indexOf('banco popular') !== -1 ||
    blob.indexOf('sinpe') !== -1 ||
    blob.indexOf('wink') !== -1
  );
}

function getOrCreateLabel_(name) {
  var label = GmailApp.getUserLabelByName(name);
  if (label) return label;
  return GmailApp.createLabel(name);
}

function enviarConsultaRevision() {
  var ss = SpendSheet.getSpreadsheet();
  var n = SpendReview.refresh(ss);
  SpendReview.emailIfPending(ss);
  Logger.log('Pendientes en Revisar: ' + n);
  return n;
}

function rebuildRevisar() {
  var ss = SpendSheet.getSpreadsheet();
  var n = SpendReview.refresh(ss);
  Logger.log('Pendientes en Revisar (sin correo): ' + n);
  return n;
}

function syncWalletCatalog() {
  if (!walletTokenOrLog_()) return { accounts: 0, categories: 0, labels: 0 };
  var ss = SpendSheet.getSpreadsheet();
  var accounts = SpendWallet.getAccounts();
  var categories = SpendWallet.getCategories();
  var labels = SpendWallet.getLabels();
  SpendSheet.writeWalletCatalog(ss, accounts, categories, labels);
  Logger.log(
    'Wallet catalogo: ' + accounts.length + ' cuentas, ' + categories.length + ' categorias, ' + labels.length + ' labels'
  );
  return { accounts: accounts.length, categories: categories.length, labels: labels.length };
}

function syncWalletMirror() {
  if (!walletTokenOrLog_()) return 0;
  var ss = SpendSheet.getSpreadsheet();
  var accounts = SpendWallet.getAccounts();
  var categories = SpendWallet.getCategories();
  var labels = SpendWallet.getLabels();
  SpendSheet.writeWalletCatalog(ss, accounts, categories, labels);
  var orders = SpendWallet.getStandingOrders();
  SpendSheet.writeScheduled(ss, orders);
  var today = SpendWallet.getRecordsToday();
  SpendSheet.writeBalanceToday(ss, today, accounts, categories);
  SpendSheet.refreshGemNotes_(ss);
  Logger.log(
    'Espejo Gema: ' + accounts.length + ' cuentas, ' + orders.length + ' programados. BalanceHoy: ' + today.length + ' (NO para Gema).'
  );
  return today.length;
}

function walletDryRun() {
  PropertiesService.getScriptProperties().setProperty(SpendConfig.PROP_WALLET_DRY_RUN, 'true');
  var ss = SpendSheet.getSpreadsheet();
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var catalog = applyWalletEnrich_(ss, txns);
  var n = pushReadyTxns_(txns, catalog);
  SpendSheet.rewriteTransactions(ss, txns);
  Logger.log('walletDryRun payloads: ' + n + '. Mira Execution log y columna wallet_push_status=dry_run.');
  return n;
}

function pushPendientesWallet() {
  PropertiesService.getScriptProperties().deleteProperty(SpendConfig.PROP_WALLET_DRY_RUN);
  var ss = SpendSheet.getSpreadsheet();
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var catalog = applyWalletEnrich_(ss, txns);
  var n = pushReadyTxns_(txns, catalog);
  SpendSheet.rewriteTransactions(ss, txns);
  SpendReview.refresh(ss);
  return n;
}

function backfillWallet() {
  var ingest = backfillMonth();
  var n = pushPendientesWallet();
  Logger.log('backfillWallet ingest nuevas=' + ingest.nuevas + ' push=' + n);
  return { nuevas: ingest.nuevas, push: n, spreadsheetId: ingest.spreadsheetId };
}

function categorizarPendientes() {
  var ss = SpendSheet.getSpreadsheet();
  var apiKey = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_GEMINI_KEY);
  if (!apiKey) {
    Logger.log('Pon GEMINI_API_KEY en Script Properties.');
    return 0;
  }
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var catalog = applyWalletEnrich_(ss, txns);
  var n = 0;
  var i;
  for (i = 0; i < txns.length; i++) {
    if (txns[i].cat_fuente === 'gemini_ok' || txns[i].cat_fuente === 'override') n += 1;
  }
  SpendSheet.rewriteTransactions(ss, txns);
  try {
    pushReadyTxns_(txns, catalog);
    SpendSheet.rewriteTransactions(ss, txns);
  } catch (e) {
    Logger.log('Push Wallet: ' + e);
  }
  Logger.log('categorizarPendientes revisados: ' + txns.length + ' con fuente Gemini/override ~' + n);
  return n;
}

function applyWalletCorrection_(ss, txn, catRaw, labelsRaw, catalog) {
  catalog = catalog || SpendWalletMap.loadCatalogFromSheet(ss);
  var catObj = SpendWalletMap.findCategoryByIdOrName(catRaw, catalog.categories);
  if (catObj) {
    txn.categoria = catObj.name;
    txn.wallet_category_id = String(catObj.id);
    txn.cat_fuente = 'override';
    txn.cat_log = 'revision humana ' + catObj.name;
  } else if (catRaw) {
    txn.categoria = catRaw;
    txn.cat_fuente = 'override';
    txn.cat_log = 'revision humana sin match catalogo';
  }
  if (labelsRaw) {
    var labs = SpendWalletMap.findLabels(labelsRaw, catalog.labels);
    txn.wallet_label_ids = labs.ids.join(',');
    txn.labels_fuente = 'override';
  }
  var key = SpendUtil.commerceKey(txn);
  SpendSheet.learnCategory(ss, key, txn.categoria, txn.wallet_category_id, txn.wallet_label_ids);
  return txn;
}

function aplicarRevisiones() {
  var ss = SpendSheet.getSpreadsheet();
  var sh = ss.getSheetByName(SpendConfig.SHEET_REVIEW);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return 0;
  var headers = values[0];
  var idx = {};
  var h;
  for (h = 0; h < headers.length; h++) idx[String(headers[h])] = h;
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var known = SpendSheet.knownGmailIds(txns);
  var accounts = SpendSheet.loadAccounts(ss);
  var catalog = loadOrSyncCatalog_(ss);
  var changed = false;
  var applied = 0;
  var r;
  for (r = 1; r < values.length; r++) {
    if (String(values[r][idx.estado] || '').toUpperCase() !== 'PENDIENTE') continue;
    var decision = String(values[r][idx.tu_decision] || '')
      .toUpperCase()
      .replace(/\s+/g, '_');
    if (!decision) continue;
    var tipo = String(values[r][idx.tipo_alerta] || '');
    var gid = String(values[r][idx.gmail_id] || '');
    var catRaw = String((idx.tu_categoria !== undefined ? values[r][idx.tu_categoria] : '') || '');
    var labelsRaw = String((idx.tu_labels !== undefined ? values[r][idx.tu_labels] : '') || '');
    var i;

    if (decision === 'INCLUIR' || decision === 'SI' || decision === 'INCLUIR_SI') {
      if (tipo === 'sin_parsear_sospechoso' && gid && !known[gid]) {
        try {
          var msg = GmailApp.getMessageById(gid);
          var txn = SpendParsers.parseEmail({
            from: msg.getFrom(),
            subject: msg.getSubject(),
            body: msg.getPlainBody() || msg.getBody(),
            dateIso: Utilities.formatDate(msg.getDate(), SpendConfig.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
            gmailId: gid
          });
          if (txn) {
            applyWalletCorrection_(ss, txn, catRaw, labelsRaw, catalog);
            txns.push(txn);
            known[gid] = true;
            changed = true;
            msg.getThread().addLabel(getOrCreateLabel_(SpendConfig.LABEL_PROCESSED));
          }
        } catch (e) {
          Logger.log('No se pudo incluir ' + gid + ': ' + e);
        }
      }
      if (tipo === 'sin_categorizar') {
        for (i = 0; i < txns.length; i++) {
          if (String(txns[i].gmail_id) === gid) {
            applyWalletCorrection_(ss, txns[i], catRaw, labelsRaw, catalog);
          }
        }
        changed = true;
      }
      if (tipo === 'dup_sin_par' && gid) {
        for (i = 0; i < txns.length; i++) {
          if (String(txns[i].gmail_id) === gid) txns[i].usar_en_saldo = 'SI';
        }
        changed = true;
      }
    }

    if (decision === 'ES_DUPLICADO' || decision === 'DUPLICADO') {
      for (i = 0; i < txns.length; i++) {
        if (gid && String(txns[i].gmail_id) === gid) txns[i].usar_en_saldo = 'NO';
      }
      changed = true;
    }

    values[r][idx.estado] = 'APLICADO';
    applied += 1;
  }
  sh.getRange(1, 1, values.length, values[0].length).setValues(values);
  if (changed) {
    SpendMatcher.match(txns, accounts);
    catalog = applyWalletEnrich_(ss, txns);
    SpendSheet.rewriteTransactions(ss, txns);
    SpendSheet.recalculateBalances(ss);
    try {
      pushReadyTxns_(txns, catalog);
      SpendSheet.rewriteTransactions(ss, txns);
    } catch (e) {
      Logger.log('Push Wallet: ' + e);
    }
  }
  Logger.log('Revisiones aplicadas: ' + applied);
  return applied;
}
