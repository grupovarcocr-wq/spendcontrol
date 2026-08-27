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
  var corte = ensureWalletPushFrom_();
  var ss = SpendSheet.getSpreadsheet();
  try {
    syncWalletCatalog();
  } catch (e) {
    Logger.log('Catalogo Wallet: ' + e);
  }
  SpendSheet.refreshGemNotes_(ss);
  Logger.log(
    'Triggers listos. Wallet NO sube nada antes de ' +
      corte +
      '. Sheet: ' +
      ss.getUrl() +
      '. Para organizar lo ya subido: organizarWallet → revisar WalletSubidos → aplicarLimpiezaWallet.'
  );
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

function ensureWalletPushFrom_() {
  var props = PropertiesService.getScriptProperties();
  var cur = props.getProperty(SpendConfig.PROP_WALLET_PUSH_FROM);
  if (cur && String(cur).trim()) return String(cur).trim().slice(0, 10);
  var day = SpendConfig.WALLET_PUSH_FROM;
  props.setProperty(SpendConfig.PROP_WALLET_PUSH_FROM, day);
  Logger.log('WALLET_PUSH_FROM=' + day);
  return day;
}

function fijarCorteWalletManana() {
  var now = new Date();
  now.setDate(now.getDate() + 1);
  var day = Utilities.formatDate(now, SpendConfig.TIMEZONE, 'yyyy-MM-dd');
  PropertiesService.getScriptProperties().setProperty(SpendConfig.PROP_WALLET_PUSH_FROM, day);
  Logger.log('WALLET_PUSH_FROM=' + day + '. Nada anterior a esa fecha se sube a Wallet.');
  return day;
}

function stampCutoffSkips_(txns) {
  var from = SpendWalletMap.pushFromDate();
  var i;
  for (i = 0; i < txns.length; i++) {
    if (!SpendWalletMap.isBeforePushFrom(txns[i])) continue;
    if (txns[i].wallet_record_id) continue;
    var st = String(txns[i].wallet_push_status || '').toLowerCase();
    if (st === 'ok' || st === 'deleted_from_wallet' || st === 'ignored') continue;
    txns[i].wallet_push_status = 'skipped_before_cutoff';
    txns[i].wallet_push_error = 'corte ' + from + '; Wallet ya estaba al dia';
  }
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
  stampCutoffSkips_(txns);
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
  Logger.log(
    'backfillWallet ingest nuevas=' +
      ingest.nuevas +
      ' push=' +
      n +
      ' (solo >= ' +
      SpendWalletMap.pushFromDate() +
      '; historico no se POST)'
  );
  return { nuevas: ingest.nuevas, push: n, spreadsheetId: ingest.spreadsheetId };
}

function cerrarHistoricoWallet() {
  var from = ensureWalletPushFrom_();
  var ss = SpendSheet.getSpreadsheet();
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  stampCutoffSkips_(txns);
  var n = 0;
  var i;
  for (i = 0; i < txns.length; i++) {
    if (String(txns[i].wallet_push_status || '').toLowerCase() === 'skipped_before_cutoff') n += 1;
  }
  SpendSheet.rewriteTransactions(ss, txns);
  Logger.log('Historico cerrado: ' + n + ' filas skipped_before_cutoff. Corte=' + from);
  return { corte: from, marcadas: n, spreadsheetId: ss.getId() };
}

function sheetGmailHints_(txns) {
  var byHint = {};
  var byId = {};
  var i;
  for (i = 0; i < txns.length; i++) {
    var t = txns[i];
    if (t.wallet_record_id) byId[String(t.wallet_record_id)] = t;
    var gid = String(t.gmail_id || '');
    if (gid.length >= 6) byHint[gid.slice(-12)] = t;
  }
  return { byHint: byHint, byId: byId };
}

function inventariarSubidosWallet() {
  if (!walletTokenOrLog_()) return { n: 0, propuestosBorrar: 0 };
  var corte = ensureWalletPushFrom_();
  var ss = SpendSheet.getSpreadsheet();
  SpendSheet.ensureStructure_(ss);
  var catalog = loadOrSyncCatalog_(ss);
  var accName = {};
  var catName = {};
  var i;
  for (i = 0; i < (catalog.accounts || []).length; i++) {
    accName[String(catalog.accounts[i].id)] = catalog.accounts[i].name;
  }
  for (i = 0; i < (catalog.categories || []).length; i++) {
    catName[String(catalog.categories[i].id)] = catalog.categories[i].name;
  }
  var today = Utilities.formatDate(new Date(), SpendConfig.TIMEZONE, 'yyyy-MM-dd');
  var from = '2026-01-01';
  var extra = 'note=contains.g:&recordDate=gte.' + from + '&recordDate=lte.' + today;
  var recs = SpendWallet.getRecords(extra);
  var seen = {};
  var mined = [];
  for (i = 0; i < recs.length; i++) {
    var rec = recs[i];
    var id = String(rec.id || '');
    if (!id || seen[id]) continue;
    if (!SpendWalletMap.isSpendControlNote(rec.note)) continue;
    seen[id] = true;
    mined.push(rec);
  }
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var hints = sheetGmailHints_(txns);
  var missingIds = [];
  for (i = 0; i < txns.length; i++) {
    var rid = String(txns[i].wallet_record_id || '');
    if (rid && !seen[rid]) missingIds.push(rid);
  }
  for (i = 0; i < missingIds.length; i += 30) {
    var chunk = missingIds.slice(i, i + 30);
    var extraIds = 'id=' + chunk.join(',');
    var byId = SpendWallet.getRecords(extraIds);
    var j;
    for (j = 0; j < byId.length; j++) {
      var r2 = byId[j];
      var id2 = String(r2.id || '');
      if (!id2 || seen[id2]) continue;
      seen[id2] = true;
      mined.push(r2);
    }
  }
  mined.sort(function (a, b) {
    return String(a.recordDate || '').localeCompare(String(b.recordDate || ''));
  });
  var rows = [];
  var propuestos = 0;
  for (i = 0; i < mined.length; i++) {
    var r = mined[i];
    var day = SpendWalletMap.recordDay(r);
    var borrar = !day || day < corte;
    if (borrar) propuestos += 1;
    var hint = SpendWalletMap.gmailHintFromNote(r.note);
    var hit = hints.byId[String(r.id)] || (hint ? hints.byHint[hint] : null);
    var catId = r.categoryId || (r.category && r.category.id) || '';
    rows.push([
      'PENDIENTE',
      borrar ? 'BORRAR' : 'CONSERVAR',
      borrar ? 'BORRAR (antes de ' + corte + ')' : 'CONSERVAR (>= ' + corte + ')',
      r.id || '',
      r.recordDate || '',
      SpendWalletMap.recordAmountValue(r),
      r.accountId || '',
      accName[String(r.accountId)] || '',
      catId,
      catName[String(catId)] || (r.category && r.category.name) || '',
      r.counterParty || '',
      r.note || '',
      r.source || '',
      hint,
      hit ? 'SI' : 'NO'
    ]);
  }
  SpendSheet.writeWalletUploaded(ss, rows);
  Logger.log(
    'WalletSubidos: ' +
      rows.length +
      ' registros de SpendControl. Propuestos BORRAR (antes de ' +
      corte +
      '): ' +
      propuestos +
      '. Revisa la hoja y luego aplicarLimpiezaWallet. Sheet: ' +
      ss.getUrl()
  );
  return { n: rows.length, propuestosBorrar: propuestos, corte: corte, spreadsheetId: ss.getId() };
}

function organizarWallet() {
  var closed = cerrarHistoricoWallet();
  var inv = inventariarSubidosWallet();
  Logger.log(
    'organizarWallet corte=' +
      closed.corte +
      ' historico_marcado=' +
      closed.marcadas +
      ' listados=' +
      inv.n +
      ' propuestos_borrar=' +
      inv.propuestosBorrar +
      '. No se borro nada: confirma BORRAR/CONSERVAR en WalletSubidos y ejecuta aplicarLimpiezaWallet.'
  );
  return {
    corte: closed.corte,
    marcadas: closed.marcadas,
    listados: inv.n,
    propuestosBorrar: inv.propuestosBorrar,
    spreadsheetId: closed.spreadsheetId
  };
}

function aplicarLimpiezaWallet() {
  if (!walletTokenOrLog_()) return 0;
  var ss = SpendSheet.getSpreadsheet();
  var sh = ss.getSheetByName(SpendConfig.SHEET_WALLET_UPLOADED);
  if (!sh) {
    Logger.log('No hay hoja WalletSubidos. Corre organizarWallet primero.');
    return 0;
  }
  var values = sh.getDataRange().getValues();
  if (values.length < 2) {
    Logger.log('WalletSubidos vacia.');
    return 0;
  }
  var headers = values[0];
  var idx = {};
  var h;
  for (h = 0; h < headers.length; h++) idx[String(headers[h])] = h;
  var toDelete = [];
  var rowNums = [];
  var r;
  for (r = 1; r < values.length; r++) {
    if (String(values[r][idx.estado] || '').toUpperCase() !== 'PENDIENTE') continue;
    var decision = String(values[r][idx.tu_decision] || '')
      .toUpperCase()
      .replace(/\s+/g, '_');
    if (decision === 'CONSERVAR' || decision === 'KEEP' || decision === 'IGNORAR') {
      values[r][idx.estado] = 'APLICADO';
      continue;
    }
    if (decision !== 'BORRAR' && decision !== 'DELETE' && decision !== 'ELIMINAR') continue;
    var id = String(values[r][idx.id] || '').trim();
    if (!id) continue;
    toDelete.push(id);
    rowNums.push(r);
  }
  if (!toDelete.length) {
    sh.getRange(1, 1, values.length, values[0].length).setValues(values);
    Logger.log('aplicarLimpiezaWallet: nada marcado BORRAR.');
    return 0;
  }
  var out = SpendWallet.deleteRecords(toDelete);
  var byIndex = {};
  var i;
  if (out.results) {
    for (i = 0; i < out.results.length; i++) {
      var item = out.results[i] || {};
      var ix = item.inputIndex != null ? item.inputIndex : i;
      byIndex[ix] = item;
    }
  }
  var deletedSet = {};
  for (i = 0; i < toDelete.length; i++) {
    var res = byIndex[i] || {};
    var ok = out.dryRun || (res.success !== false && !res.error);
    if (ok) deletedSet[toDelete[i]] = true;
    var row = rowNums[i];
    if (out.dryRun) {
      values[row][idx.estado] = 'DRY_RUN';
    } else if (ok) {
      values[row][idx.estado] = 'APLICADO';
    } else {
      values[row][idx.estado] = 'ERROR';
    }
  }
  sh.getRange(1, 1, values.length, values[0].length).setValues(values);
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var changed = false;
  for (i = 0; i < txns.length; i++) {
    var rid = String(txns[i].wallet_record_id || '');
    if (rid && deletedSet[rid]) {
      txns[i].wallet_push_status = out.dryRun ? 'dry_run_delete' : 'deleted_from_wallet';
      txns[i].wallet_push_error = 'limpiado; no reenviar (corte ' + SpendWalletMap.pushFromDate() + ')';
      changed = true;
    }
  }
  if (changed) SpendSheet.rewriteTransactions(ss, txns);
  Logger.log(
    'aplicarLimpiezaWallet: ' +
      toDelete.length +
      ' pedidos, deleted=' +
      out.deleted +
      (out.dryRun ? ' (dry-run)' : '')
  );
  return out.dryRun ? 0 : out.deleted;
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
      if (tipo === 'sin_categorizar' || tipo === 'confirmar_wallet') {
        for (i = 0; i < txns.length; i++) {
          if (String(txns[i].gmail_id) === gid) {
            if (tipo === 'confirmar_wallet' && !catRaw && !labelsRaw) {
              txns[i].cat_fuente = 'override';
              txns[i].cat_log = (txns[i].cat_log || 'gemini_ok') + ' | confirmado en Revisar';
            } else {
              applyWalletCorrection_(ss, txns[i], catRaw, labelsRaw, catalog);
            }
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

    if (decision === 'IGNORAR' || decision === 'NO' || decision === 'OMITIR') {
      for (i = 0; i < txns.length; i++) {
        if (gid && String(txns[i].gmail_id) === gid) {
          txns[i].wallet_push_status = 'ignored';
          txns[i].wallet_push_error = 'revision IGNORAR';
        }
      }
      changed = true;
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
