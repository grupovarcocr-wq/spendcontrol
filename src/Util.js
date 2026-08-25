/**
 * Utilidades compartidas (Apps Script V8 y Node via vm).
 */
var SpendUtil = {
  CATEGORIES: [
    'alimentacion',
    'salud',
    'transporte',
    'vivienda',
    'servicios',
    'entretenimiento',
    'efectivo',
    'ingresos',
    'transferencias',
    'deudas',
    'transferencia_interna',
    'sin_categorizar',
    'otros'
  ],

  stripDiacritics: function (s) {
    s = String(s || '');
    if (typeof s.normalize === 'function') s = s.normalize('NFD');
    return s.replace(/[\u0300-\u036f]/g, '');
  },

  normalizeSpace: function (s) {
    return String(s || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  },

  lower: function (s) {
    return this.stripDiacritics(this.normalizeSpace(s)).toLowerCase();
  },

  extractEmail: function (from) {
    var m = String(from || '').match(/<([^>]+)>/);
    if (m) return m[1].toLowerCase();
    m = String(from || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return m ? m[1].toLowerCase() : String(from || '').toLowerCase();
  },

  last4: function (s) {
    var digits = String(s || '').replace(/\D/g, '');
    if (digits.length < 4) return '';
    return digits.slice(-4);
  },

  parseAmount: function (text) {
    if (text === null || text === undefined) return 0;
    var s = String(text).replace(/\s/g, '').replace(/[^\d.,\-]/g, '');
    if (!s) return 0;
    var neg = s.charAt(0) === '-';
    s = s.replace(/-/g, '');
    var lastComma = s.lastIndexOf(',');
    var lastDot = s.lastIndexOf('.');
    if (lastComma !== -1 && lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (lastDot !== -1 && lastDot > lastComma) {
      var afterDot = s.slice(lastDot + 1);
      var extraDots = (s.match(/\./g) || []).length > 1;
      if (lastComma !== -1) {
        s = s.replace(/,/g, '');
      } else if (extraDots || afterDot.length === 3) {
        s = s.replace(/\./g, '');
      }
    } else if (lastComma !== -1) {
      var afterComma = s.slice(lastComma + 1);
      if ((s.match(/,/g) || []).length > 1 || afterComma.length === 3) {
        s = s.replace(/,/g, '');
      } else {
        s = s.replace(',', '.');
      }
    }
    var n = parseFloat(s);
    if (isNaN(n)) return 0;
    return neg ? -n : n;
  },

  findAmount: function (text, patterns) {
    var i;
    for (i = 0; i < patterns.length; i++) {
      var m = String(text || '').match(patterns[i]);
      if (m) return this.parseAmount(m[1] || m[0]);
    }
    return 0;
  },

  pad2: function (n) {
    return (n < 10 ? '0' : '') + n;
  },

  MONTHS: {
    ene: 1, jan: 1, enero: 1, january: 1,
    feb: 2, febrero: 2, february: 2,
    mar: 3, marzo: 3, march: 3,
    abr: 4, apr: 4, abril: 4, april: 4,
    may: 5, mayo: 5,
    jun: 6, junio: 6, june: 6,
    jul: 7, julio: 7, july: 7,
    ago: 8, aug: 8, agosto: 8, august: 8,
    sep: 9, sept: 9, septiembre: 9, september: 9,
    oct: 10, octubre: 10, october: 10,
    nov: 11, noviembre: 11, november: 11,
    dic: 12, dec: 12, diciembre: 12, december: 12
  },

  toIsoDate: function (y, m, d, hh, mm, ss) {
    return (
      String(y) +
      '-' +
      this.pad2(Number(m)) +
      '-' +
      this.pad2(Number(d)) +
      ' ' +
      this.pad2(Number(hh || 0)) +
      ':' +
      this.pad2(Number(mm || 0)) +
      ':' +
      this.pad2(Number(ss || 0))
    );
  },

  parseTime: function (raw, ampm) {
    var t = String(raw || '0:0:0');
    var parts = t.split(':');
    var hh = Number(parts[0] || 0);
    var mm = Number(parts[1] || 0);
    var ss = Number(parts[2] || 0);
    var ap = this.lower(ampm || '');
    if (ap.indexOf('p') === 0 && hh < 12) hh += 12;
    if (ap.indexOf('a') === 0 && hh === 12) hh = 0;
    return { hh: hh, mm: mm, ss: ss };
  },

  parseDateCR: function (text, fallback) {
    var s = this.normalizeSpace(text || '');
    var m;
    m = s.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?)\s*(a\.?m\.?|p\.?m\.?|AM|PM)?)?/i);
    if (m && Number(m[1]) > 2000) {
      var t1 = this.parseTime(m[4], m[5]);
      return this.toIsoDate(m[1], m[2], m[3], t1.hh, t1.mm, t1.ss);
    }
    m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?)\s*(a\.?m\.?|p\.?m\.?|AM|PM)?)?/i);
    if (m) {
      var t2 = this.parseTime(m[4], m[5]);
      return this.toIsoDate(m[3], m[2], m[1], t2.hh, t2.mm, t2.ss);
    }
    m = s.match(/(\d{1,2})\s+(ene|feb|mar|abr|apr|may|jun|jul|ago|aug|sep|oct|nov|dic|dec)[a-z]*\.?\s+(\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/i);
    if (m) {
      var monthA = this.MONTHS[this.lower(m[2]).slice(0, 3)] || this.MONTHS[this.lower(m[2])];
      var t3 = this.parseTime(m[4], '');
      return this.toIsoDate(m[3], monthA, m[1], t3.hh, t3.mm, t3.ss);
    }
    m = s.match(/(ene|feb|mar|abr|apr|may|jun|jul|ago|aug|sep|oct|nov|dic|jan|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\s*,?\s*(\d{1,2}:\d{2}(?::\d{2})?)?/i);
    if (m) {
      var monthB = this.MONTHS[this.lower(m[1]).slice(0, 3)];
      var t4 = this.parseTime(m[4], '');
      return this.toIsoDate(m[3], monthB, m[2], t4.hh, t4.mm, t4.ss);
    }
    if (fallback) return fallback;
    return '';
  },

  findDate: function (text, fallback) {
    return this.parseDateCR(text, fallback);
  },

  fechaFromSinpeRef: function (ref) {
    var r = String(ref || '');
    if (/^20\d{6}/.test(r)) {
      return r.slice(0, 4) + '-' + r.slice(4, 6) + '-' + r.slice(6, 8) + ' 00:00:00';
    }
    return '';
  },

  toIsoFecha: function (value) {
    if (!value && value !== 0) return '';
    if (value instanceof Date) {
      return Utilities.formatDate(value, SpendConfig.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    }
    return String(value);
  },

  fechaDay: function (value) {
    var iso = this.toIsoFecha(value);
    return iso ? iso.slice(0, 10) : '';
  },

  findRef: function (text) {
    var s = String(text || '');
    var m =
      s.match(/(?:ref(?:erencia)?|c[oó]d(?:igo)?(?:\s+de)?(?:\s+transacci[oó]n)?|n[uú]mero de (?:referencia|comprobante))[:\s#]*([0-9]{8,})/i) ||
      s.match(/\b(20\d{2}0[1-9]\d{13,})\b/) ||
      s.match(/\b(\d{12,25})\b/);
    return m ? m[1] : '';
  },

  findIbanLast4: function (text) {
    var m = String(text || '').match(/\bCR\d{2}[X0-9]{10,}(\d{4})\b/i);
    if (m) return m[1];
    m = String(text || '').match(/CR\d{2}[xX*]+\s*(\d{4})/);
    if (m) return m[1];
    m = String(text || '').match(/\*{2,}(\d{4})/);
    if (m) return m[1];
    m = String(text || '').match(/terminad[ao]s?\s+en\s+\**(\d{4})/i);
    if (m) return m[1];
    return '';
  },

  emptyTxn: function () {
    return {
      fecha: '',
      banco: '',
      tipo: '',
      direccion: '',
      monto: 0,
      moneda: 'CRC',
      descripcion: '',
      categoria: '',
      cuenta_mascara: '',
      referencia: '',
      gmail_id: '',
      es_interno: false,
      banco_origen: '',
      banco_destino: '',
      cuenta_origen: '',
      cuenta_destino: '',
      contraparte: '',
      impacto_patrimonio: 1,
      usar_en_saldo: 'SI',
      pata: 'unica',
      subject: '',
      from: '',
      cat_fuente: '',
      labels_fuente: '',
      cat_log: '',
      wallet_record_id: '',
      wallet_account_id: '',
      wallet_category_id: '',
      wallet_label_ids: '',
      wallet_push_status: '',
      wallet_push_error: ''
    };
  },

  commerceKey: function (txn) {
    var s = this.normalizeSpace(txn.contraparte || txn.descripcion || '');
    if (!s) s = this.normalizeSpace(txn.subject || '');
    s = s.replace(/^interno\s+/i, '');
    var parts = s.split(/\s+/).filter(function (w) {
      return w.length > 1 && !/^(de|del|la|el|los|las|por|con|y|a)$/i.test(w);
    });
    return parts.slice(0, 4).join(' ').slice(0, 48);
  },

  truncate: function (s, n) {
    s = String(s || '');
    if (s.length <= n) return s;
    return s.slice(0, n - 1) + '…';
  },

  toIso8601: function (value) {
    var iso = this.toIsoFecha(value);
    if (!iso) return '';
    var day = iso.slice(0, 10);
    var time = iso.length >= 19 ? iso.slice(11, 19) : '00:00:00';
    return day + 'T' + time + '-06:00';
  },

  looksLikeBase64: function (s) {
    var t = String(s || '').replace(/\s+/g, '');
    return t.length > 80 && t.length % 4 === 0 && /^[A-Za-z0-9+/]+=*$/.test(t);
  },

  decodeBase64Utf8: function (b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (typeof Utilities !== 'undefined') {
      var bytes = Utilities.base64Decode(clean);
      return Utilities.newBlob(bytes).getDataAsString('UTF-8');
    }
    return Buffer.from(clean, 'base64').toString('utf8');
  }
};
