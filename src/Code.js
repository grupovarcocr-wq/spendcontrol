function ingestGmail() {
  var ss = SpendSheet.getSpreadsheet();
  var existing = SpendSheet.loadTransactions(ss);
  var knownIds = SpendSheet.knownGmailIds(existing);
  var accounts = SpendSheet.loadAccounts(ss);
  var rules = SpendSheet.loadCategoryRules(ss);
  var apiKey = PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_GEMINI_KEY);
  var label = getOrCreateLabel_(SpendConfig.LABEL_PROCESSED);

  var query = SpendConfig.GMAIL_QUERY + ' -label:' + label.getName().replace(/ /g, '-');
  var threads = GmailApp.search(query, 0, 50);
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
        msg.getThread().addLabel(label);
        continue;
      }
      knownIds[id] = true;
      fresh.push(txn);
      msg.getThread().addLabel(label);
    }
  }

  if (!fresh.length) {
    SpendSheet.recalculateBalances(ss);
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
  return { nuevas: fresh.length, spreadsheetId: ss.getId() };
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
  var ss = SpendSheet.getSpreadsheet();
  Logger.log('Trigger horario creado. Sheet: ' + ss.getUrl());
}

function createSpreadsheet() {
  var ss = SpendSheet.getSpreadsheet();
  Logger.log(ss.getUrl());
  return ss.getUrl();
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
