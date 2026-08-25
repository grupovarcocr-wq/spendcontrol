const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadSpend() {
  const sandbox = {
    console: console,
    Buffer: Buffer,
    Utilities: undefined,
    PropertiesService: undefined,
    SpreadsheetApp: undefined,
    GmailApp: undefined,
    ScriptApp: undefined,
    UrlFetchApp: undefined,
    Logger: console
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const root = path.join(__dirname, '..', 'src');
  const files = [
    'Util.js',
    'Config.js',
    path.join('parsers', 'html.js'),
    path.join('parsers', 'bac.js'),
    path.join('parsers', 'davibank.js'),
    path.join('parsers', 'wink.js'),
    path.join('parsers', 'popular.js'),
    path.join('parsers', 'generic.js'),
    path.join('parsers', 'index.js'),
    'TransferMatcher.js',
    'Categorizer.js',
    'WalletMapper.js'
  ];
  files.forEach(function (rel) {
    const full = path.join(root, rel);
    vm.runInContext(fs.readFileSync(full, 'utf8'), ctx, { filename: rel });
  });
  return sandbox;
}

module.exports = { loadSpend };
