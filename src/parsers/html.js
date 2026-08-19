var SpendHtml = {
  decodeQuotedPrintable: function (raw) {
    var s = String(raw || '').replace(/=\r?\n/g, '');
    s = s.replace(/=([0-9A-Fa-f]{2})/g, function (_, hex) {
      return String.fromCharCode(parseInt(hex, 16));
    });
    return s;
  },

  decodeEntities: function (s) {
    return String(s || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#(\d+);/g, function (_, n) {
        return String.fromCharCode(Number(n));
      })
      .replace(/&#x([0-9a-f]+);/gi, function (_, n) {
        return String.fromCharCode(parseInt(n, 16));
      });
  },

  htmlToText: function (html) {
    var s = String(html || '');
    if (SpendUtil.looksLikeBase64(s)) {
      try {
        s = SpendUtil.decodeBase64Utf8(s);
      } catch (e) {
        /* keep original */
      }
    }
    s = this.decodeQuotedPrintable(s);
    s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, '\n');
    s = s.replace(/<\/td>/gi, ' | ');
    s = s.replace(/<[^>]+>/g, ' ');
    s = this.decodeEntities(s);
    try {
      s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    } catch (err) {
      /* ignore */
    }
    return SpendUtil.normalizeSpace(s);
  },

  combinedText: function (subject, body) {
    return SpendUtil.normalizeSpace(String(subject || '') + '\n' + this.htmlToText(body || ''));
  }
};
