function ingestGmail() {
  return ingestGmailWithQuery_(hourlyQuery_());
}

function backfillMonth() {
  return ingestGmailWithQuery_(monthQuery_());
}

function setupTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  var i;
  for (i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'ingestGmail') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('ingestGmail').timeBased().everyHours(1).create();
  var reviewTriggers = ScriptApp.getProjectTriggers();
  for (i = 0; i < reviewTriggers.length; i++) {
    if (reviewTriggers[i].getHandlerFunction() === 'enviarConsultaRevision') {
      ScriptApp.deleteTrigger(reviewTriggers[i]);
    }
  }
  ScriptApp.newTrigger('enviarConsultaRevision').timeBased().atHour(19).everyDays(1).create();
  var result = backfillMonth();
  var ss = SpreadsheetApp.openById(result.spreadsheetId);
  Logger.log(
    'Mes cargado desde Gmail: ' +
      result.nuevas +
      ' movimientos nuevos. Sheet: ' +
      ss.getUrl()
  );
  Logger.log(
    'Este Sheet es para CONCILIAR con el chat mensual de la gema, no para volver a anotar lo del 1-17. Revisa 18 y 19 ago que te faltan en el chat.'
  );
}

function createSpreadsheet() {
  var ss = SpendSheet.getSpreadsheet();
  Logger.log(ss.getUrl());
  return ss.getUrl();
}

function ingestGmailWithQuery_(query) {
  var ss = SpendSheet.getSpreadsheet();
  var existing = SpendSheet.loadTransactions(ss);
  var knownIds = SpendSheet.knownGmailIds(existing);
  var accounts = SpendSheet.loadAccounts(ss);
  var rules = SpendSheet.loadCategoryRules(ss);
  var apiKey = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_GEMINI_KEY);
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

  if (!fresh.length) {
    SpendSheet.recalculateBalances(ss);
    SpendReview.refresh(ss);
    SpendReview.emailIfPending(ss);
    return { nuevas: 0, spreadsheetId: ss.getId() };
  }

  var combined = existing.map(SpendSheet.rowToTxn_).concat(fresh);
  SpendMatcher.match(combined, accounts);

  var geminiFn = null;
  if (apiKey) {
    geminiFn = function (txn) {
      var cat = SpendCategorizer.askGemini(txn, apiKey);
      if (cat && cat !== 'sin_categorizar' && txn.descripcion) {
        SpendSheet.learnCategory(ss, String(txn.descripcion).split(' ')[0], cat);
      }
      return cat;
    };
  }
  SpendCategorizer.categorize(combined, rules, geminiFn);

  SpendSheet.rewriteTransactions(ss, combined);
  SpendSheet.recalculateBalances(ss);
  SpendReview.refresh(ss);
  SpendReview.emailIfPending(ss);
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
  return enviarConsultaRevision();
}

function categorizarPendientes() {
  var ss = SpendSheet.getSpreadsheet();
  var apiKey = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_GEMINI_KEY);
  if (!apiKey) {
    Logger.log('Pon GEMINI_API_KEY en Script Properties para categorizar con Gemini.');
    return 0;
  }
  var txns = SpendSheet.loadTransactions(ss).map(SpendSheet.rowToTxn_);
  var n = 0;
  var i;
  for (i = 0; i < txns.length; i++) {
    if (String(txns[i].categoria) !== 'sin_categorizar') continue;
    if (String(txns[i].usar_en_saldo).toUpperCase() === 'NO') continue;
    var cat = SpendCategorizer.askGemini(txns[i], apiKey);
    if (!cat) continue;
    txns[i].categoria = cat;
    n += 1;
    if (txns[i].descripcion) {
      SpendSheet.learnCategory(ss, String(txns[i].descripcion).split(/\s+/)[0], cat);
    }
  }
  if (n) {
    SpendSheet.rewriteTransactions(ss, txns);
  }
  Logger.log('Categorizados con Gemini: ' + n);
  return n;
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
    var cat = SpendUtil.lower(values[r][idx.tu_categoria] || '').replace(/[^a-z_]/g, '');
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
            if (cat) txn.categoria = cat;
            txns.push(txn);
            known[gid] = true;
            changed = true;
            msg.getThread().addLabel(getOrCreateLabel_(SpendConfig.LABEL_PROCESSED));
          }
        } catch (e) {
          Logger.log('No se pudo incluir ' + gid + ': ' + e);
        }
      }
      if (tipo === 'sin_categorizar' && cat) {
        for (i = 0; i < txns.length; i++) {
          if (String(txns[i].gmail_id) === gid) txns[i].categoria = cat;
        }
        if (values[r][idx.subject]) {
          SpendSheet.learnCategory(ss, String(values[r][idx.subject]).split(/\s+/)[0], cat);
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
    SpendCategorizer.categorize(txns, SpendSheet.loadCategoryRules(ss));
    SpendSheet.rewriteTransactions(ss, txns);
    SpendSheet.recalculateBalances(ss);
  }
  Logger.log('Revisiones aplicadas: ' + applied);
  return applied;
}
