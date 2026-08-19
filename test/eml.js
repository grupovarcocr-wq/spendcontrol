const fs = require('fs');

function decodeHeader(value) {
  if (!value) return '';
  return String(value)
    .replace(/\r?\n[ \t]/g, '')
    .replace(/=\?([^?]+)\?([bqBQ])\?([^?]+)\?=/g, function (_, charset, enc, data) {
      var buf;
      if (enc.toUpperCase() === 'B') buf = Buffer.from(data, 'base64');
      else {
        var qp = data.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, function (m, hex) {
          return String.fromCharCode(parseInt(hex, 16));
        });
        buf = Buffer.from(qp, 'latin1');
      }
      try {
        return new TextDecoder(charset || 'utf-8').decode(buf);
      } catch (e) {
        return buf.toString('utf8');
      }
    });
}

function unfoldHeaders(block) {
  return String(block).replace(/\r?\n[ \t]+/g, ' ');
}

function headerValue(raw, name) {
  var unfolded = unfoldHeaders(raw);
  var re = new RegExp('^' + name + ':\\s*(.+)$', 'im');
  var m = unfolded.match(re);
  return m ? m[1].trim() : '';
}

function decodeBody(raw, encoding, charset) {
  encoding = String(encoding || '7bit').toLowerCase().trim();
  charset = (charset || 'utf-8').replace(/"/g, '').toLowerCase();
  var buf;
  if (encoding === 'base64') {
    buf = Buffer.from(String(raw).replace(/\s+/g, ''), 'base64');
  } else if (encoding === 'quoted-printable') {
    var qp = String(raw)
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-Fa-f]{2})/g, function (_, hex) {
        return String.fromCharCode(parseInt(hex, 16));
      });
    buf = Buffer.from(qp, 'latin1');
  } else {
    buf = Buffer.from(String(raw), 'utf8');
  }
  if (charset.indexOf('iso-8859-1') !== -1 || charset === 'latin1') return buf.toString('latin1');
  return buf.toString('utf8');
}

function parseEml(raw) {
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  var split = raw.search(/\r?\n\r?\n/);
  var headerRaw = split >= 0 ? raw.slice(0, split) : raw;
  var from = decodeHeader(headerValue(headerRaw, 'From'));
  var subject = decodeHeader(headerValue(headerRaw, 'Subject'));
  var date = headerValue(headerRaw, 'Date');

  var plains = [];
  var htmls = [];
  var chunks = raw.split(/\r?\n--[^\n]*\r?\n/);
  chunks.forEach(function (chunk) {
    if (!/Content-Type:\s*text\/(plain|html)/i.test(chunk)) return;
    var hs = chunk.search(/\r?\n\r?\n/);
    var pHead = hs >= 0 ? chunk.slice(0, hs) : chunk;
    var pBody = hs >= 0 ? chunk.slice(hs).replace(/^\r?\n\r?\n/, '') : '';
    pBody = pBody.replace(/\r?\n--[^\n]*--\s*$/, '');
    var ct = headerValue(pHead, 'Content-Type') || (chunk.match(/Content-Type:\s*([^\n]+)/i) || [])[1] || '';
    var enc = headerValue(pHead, 'Content-Transfer-Encoding');
    if (!enc) {
      var em = chunk.match(/Content-Transfer-Encoding:\s*([^\s]+)/i);
      if (em) enc = em[1];
    }
    var charsetM = String(ct).match(/charset="?([^";\s]+)/i);
    var decoded = decodeBody(pBody, enc, charsetM ? charsetM[1] : 'utf-8');
    if (/text\/plain/i.test(ct) || /text\/plain/i.test(chunk.slice(0, 400))) plains.push(decoded);
    else if (/text\/html/i.test(ct) || /text\/html/i.test(chunk.slice(0, 400))) htmls.push(decoded);
  });

  if (!plains.length && !htmls.length) {
    var encAll = headerValue(headerRaw, 'Content-Transfer-Encoding');
    var ct = headerValue(headerRaw, 'Content-Type');
    var charsetM = ct.match(/charset="?([^";]+)/i);
    var body = split >= 0 ? raw.slice(split).replace(/^\r?\n\r?\n/, '') : '';
    var decoded = decodeBody(body, encAll, charsetM ? charsetM[1] : 'utf-8');
    if (/html/i.test(ct)) htmls.push(decoded);
    else plains.push(decoded);
  }

  return {
    from: from,
    subject: subject,
    date: date,
    body: plains[0] || htmls[0] || ''
  };
}

function readEml(filePath) {
  return parseEml(fs.readFileSync(filePath));
}

module.exports = { parseEml, readEml, decodeHeader };
