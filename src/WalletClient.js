var SpendWallet = {
  token_: function () {
    if (typeof PropertiesService === 'undefined') return '';
    return PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_WALLET_TOKEN) || '';
  },

  isDryRun: function () {
    if (typeof PropertiesService === 'undefined') return true;
    return String(PropertiesService.getScriptProperties().getProperty(SpendConfig.PROP_WALLET_DRY_RUN) || '')
      .toLowerCase() === 'true';
  },

  request_: function (method, path, body) {
    var token = this.token_();
    if (!token) throw new Error('Falta Script Property WALLET_API_TOKEN');
    var url = SpendConfig.WALLET_BASE + path;
    var opts = {
      method: method,
      muteHttpExceptions: true,
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json'
      }
    };
    if (body !== undefined && body !== null) {
      opts.contentType = 'application/json';
      opts.payload = JSON.stringify(body);
    }
    var res = UrlFetchApp.fetch(url, opts);
    var code = res.getResponseCode();
    var text = res.getContentText();
    if (code === 429) {
      Utilities.sleep(4000);
      res = UrlFetchApp.fetch(url, opts);
      code = res.getResponseCode();
      text = res.getContentText();
    }
    if (code === 409) {
      throw new Error('Wallet sync inicial en curso (409). Reintenta en unos minutos.');
    }
    var json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch (e) {
      json = { raw: text };
    }
    if (code >= 300 && code !== 207) {
      throw new Error('Wallet ' + method + ' ' + path + ' HTTP ' + code + ': ' + String(text).slice(0, 400));
    }
    return json;
  },

  unwrapList_: function (json) {
    if (!json) return [];
    if (Array.isArray(json)) return json;
    if (Array.isArray(json.items)) return json.items;
    if (Array.isArray(json.records)) return json.records;
    if (Array.isArray(json.accounts)) return json.accounts;
    if (Array.isArray(json.categories)) return json.categories;
    if (Array.isArray(json.labels)) return json.labels;
    if (Array.isArray(json.data)) return json.data;
    if (Array.isArray(json.results)) return json.results;
    if (json.data && Array.isArray(json.data.items)) return json.data.items;
    return [];
  },

  nextOffset_: function (json, offset, batchLen) {
    if (json && json.nextOffset !== undefined && json.nextOffset !== null && json.nextOffset !== '') {
      return Number(json.nextOffset);
    }
    if (batchLen >= 200) return offset + batchLen;
    return null;
  },

  listAll: function (path, extraQuery) {
    var offset = 0;
    var all = [];
    var guard = 0;
    while (guard < 50) {
      guard += 1;
      var q = 'limit=200&offset=' + offset;
      if (extraQuery) q += '&' + extraQuery;
      var json = this.request_('get', path + (path.indexOf('?') >= 0 ? '&' : '?') + q);
      var batch = this.unwrapList_(json);
      all = all.concat(batch);
      var next = this.nextOffset_(json, offset, batch.length);
      if (next === null || next === offset || !batch.length) break;
      offset = next;
    }
    return all;
  },

  getAccounts: function () {
    return this.listAll('/v1/api/accounts');
  },

  getCategories: function () {
    return this.listAll('/v1/api/categories');
  },

  getLabels: function () {
    try {
      return this.listAll('/v1/api/labels');
    } catch (e) {
      Logger.log('GET /v1/api/labels: ' + e);
      return [];
    }
  },

  getStandingOrders: function () {
    try {
      return this.listAll('/v1/api/standing-orders');
    } catch (e) {
      Logger.log('GET /v1/api/standing-orders: ' + e);
      return [];
    }
  },

  getRecords: function (extraQuery) {
    return this.listAll('/v1/api/records', extraQuery || '');
  },

  getRecordsToday: function () {
    var today = Utilities.formatDate(new Date(), SpendConfig.TIMEZONE, 'yyyy-MM-dd');
    return this.getRecords('recordDate=eq.' + today);
  },

  postRecords: function (records) {
    if (!records || !records.length) return { dryRun: false, posted: 0, results: [] };
    if (this.isDryRun()) {
      Logger.log('[Wallet DRY-RUN] POST /v1/api/records x' + records.length + ' ' + JSON.stringify(records).slice(0, 1500));
      return { dryRun: true, posted: 0, results: records.map(function () { return { success: false, dryRun: true }; }) };
    }
    var i;
    var posted = 0;
    var results = [];
    for (i = 0; i < records.length; i += 20) {
      var chunk = records.slice(i, i + 20);
      var json = this.request_('post', '/v1/api/records', chunk);
      var part = [];
      if (json && Array.isArray(json.results)) part = json.results;
      else if (Array.isArray(json)) part = json.map(function (item) { return { success: true, record: item }; });
      else if (json && json.id) part = [{ success: true, record: json }];
      else part = chunk.map(function () { return { success: true, record: null, raw: json }; });
      results = results.concat(part);
      posted += chunk.length;
    }
    return { dryRun: false, posted: posted, results: results };
  },

  deleteRecords: function (ids) {
    var list = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
    if (!list.length) return { dryRun: false, deleted: 0, results: [] };
    if (this.isDryRun()) {
      Logger.log('[Wallet DRY-RUN] DELETE /v1/api/records x' + list.length + ' ' + JSON.stringify(list).slice(0, 500));
      return {
        dryRun: true,
        deleted: 0,
        results: list.map(function (id) { return { success: false, dryRun: true, id: id }; })
      };
    }
    var i;
    var deleted = 0;
    var results = [];
    for (i = 0; i < list.length; i += 10) {
      var chunk = list.slice(i, i + 10);
      var json = this.request_('delete', '/v1/api/records', { ids: chunk });
      var part = [];
      if (json && Array.isArray(json.results)) part = json.results;
      else part = chunk.map(function (id) { return { success: true, id: id, raw: json }; });
      results = results.concat(part);
      var s;
      for (s = 0; s < part.length; s++) {
        if (part[s] && part[s].success !== false && !part[s].error) deleted += 1;
      }
      if (i + 10 < list.length) Utilities.sleep(400);
    }
    return { dryRun: false, deleted: deleted, results: results };
  }
};
