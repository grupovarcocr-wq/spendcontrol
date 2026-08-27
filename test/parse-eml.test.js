const fs = require('fs');
const path = require('path');
const { loadSpend } = require('./load');
const { readEml } = require('./eml');

const spend = loadSpend();
const examplesDir = path.join(__dirname, '..', 'Mail examples');

let failed = 0;
let passed = 0;

function assert(cond, msg) {
  if (cond) {
    passed += 1;
    return;
  }
  failed += 1;
  console.error('FAIL: ' + msg);
}

function foldName(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function findEml(partial) {
  const files = fs.readdirSync(examplesDir);
  const needle = foldName(partial);
  const hit = files.find(function (f) {
    return foldName(f).indexOf(needle) !== -1;
  });
  if (!hit) throw new Error('No eml matching ' + partial);
  return path.join(examplesDir, hit);
}

function parseFile(partial) {
  const parsed = readEml(findEml(partial));
  const txn = spend.SpendParsers.parseEmail({
    from: parsed.from,
    subject: parsed.subject,
    body: parsed.body
  });
  return { parsed: parsed, txn: txn };
}

function approx(n, expected) {
  return Math.abs(Number(n) - expected) < 0.01;
}

var allTx = [];
if (!fs.existsSync(examplesDir)) {
  console.warn('SKIP eml fixtures: falta carpeta Mail examples/');
} else {
const daviSinpe = parseFile('DAVIbank le informa - Sinpe');
assert(daviSinpe.txn, 'DAVI SINPE parsed');
assert(daviSinpe.txn && daviSinpe.txn.banco === 'DAVI', 'DAVI SINPE bank');
assert(daviSinpe.txn && daviSinpe.txn.direccion === 'entra', 'DAVI SINPE entra');
assert(daviSinpe.txn && approx(daviSinpe.txn.monto, 2500), 'DAVI SINPE 2500 got ' + (daviSinpe.txn && daviSinpe.txn.monto));
assert(daviSinpe.txn && String(daviSinpe.txn.referencia).indexOf('20260815') === 0, 'DAVI SINPE ref');

const daviCredito = parseFile('Alertas DAVIbank Costa Rica - Credito');
assert(daviCredito.txn, 'DAVI credito parsed');
assert(daviCredito.txn && daviCredito.txn.direccion === 'entra', 'DAVI credito entra');
assert(daviCredito.txn && approx(daviCredito.txn.monto, 2500), 'DAVI credito 2500 got ' + (daviCredito.txn && daviCredito.txn.monto));
assert(daviCredito.txn && daviCredito.txn.cuenta_mascara === '2741', 'DAVI credito account 2741');

const daviEnvio = parseFile('Envío exitoso');
assert(daviEnvio.txn, 'DAVI envio parsed');
assert(daviEnvio.txn && daviEnvio.txn.direccion === 'sale', 'DAVI envio sale');
assert(daviEnvio.txn && approx(daviEnvio.txn.monto, 5040), 'DAVI envio 5040 got ' + (daviEnvio.txn && daviEnvio.txn.monto));
assert(daviEnvio.txn && daviEnvio.txn.cuenta_destino === '4652', 'DAVI envio dest 4652');

const daviRecep = parseFile('Recepción de débito');
assert(daviRecep.txn, 'DAVI recepcion debito parsed');
assert(daviRecep.txn && daviRecep.txn.direccion === 'sale', 'DAVI recepcion debito is outgoing from DAVI');
assert(daviRecep.txn && approx(daviRecep.txn.monto, 39360), 'DAVI 39360 got ' + (daviRecep.txn && daviRecep.txn.monto));
assert(daviRecep.txn && daviRecep.txn.referencia === '2026081610224012459921305', 'DAVI shared SINPE ref');

const bacSinpe = parseFile('Notificación de Transferencia.eml');
assert(bacSinpe.txn, 'BAC SINPE parsed');
assert(bacSinpe.txn && bacSinpe.txn.banco === 'BAC', 'BAC SINPE bank');
assert(bacSinpe.txn && bacSinpe.txn.direccion === 'entra', 'BAC SINPE entra');
assert(bacSinpe.txn && approx(bacSinpe.txn.monto, 39360), 'BAC SINPE 39360');
assert(bacSinpe.txn && bacSinpe.txn.cuenta_mascara === '7393', 'BAC IBAN 7393');
assert(bacSinpe.txn && /comedera/i.test(bacSinpe.txn.descripcion), 'BAC concepto COMEDERA');

const bacLocal = parseFile('Transferencia - BAC');
assert(bacLocal.txn, 'BAC local parsed');
assert(bacLocal.txn && bacLocal.txn.direccion === 'sale', 'BAC local sale');
assert(bacLocal.txn && approx(bacLocal.txn.monto, 178000), 'BAC local 178000 got ' + (bacLocal.txn && bacLocal.txn.monto));

const bacTc = parseFile('Pago de TC');
assert(bacTc.txn, 'BAC pago TC parsed');
assert(bacTc.txn && bacTc.txn.tipo === 'pago_tc', 'BAC tipo pago_tc');
assert(bacTc.txn && approx(bacTc.txn.monto, 8801), 'BAC TC 8801 got ' + (bacTc.txn && bacTc.txn.monto));

const pagoFiles = fs.readdirSync(examplesDir).filter(function (f) {
  return /pago\.eml$/i.test(f) && !/TC/i.test(f);
});
assert(pagoFiles.length >= 1, 'found pago eml');
if (pagoFiles.length) {
  const parsedPago = readEml(path.join(examplesDir, pagoFiles[0]));
  const pagoTxn = spend.SpendParsers.parseEmail(parsedPago);
  assert(pagoTxn, 'BAC pago parsed');
  assert(pagoTxn && approx(pagoTxn.monto, 1000), 'BAC pago 1000 got ' + (pagoTxn && pagoTxn.monto));
}

const magus = parseFile('SUPER MAGUS');
assert(magus.txn, 'BAC magus parsed');
assert(magus.txn && magus.txn.tipo === 'compra_tarjeta', 'MAGUS compra');
assert(magus.txn && approx(magus.txn.monto, 2000), 'MAGUS 2000');
assert(magus.txn && /magus/i.test(magus.txn.descripcion), 'MAGUS comercio');

const winkDep = parseFile('depósito');
assert(winkDep.txn, 'WINK deposito parsed');
assert(winkDep.txn && winkDep.txn.banco === 'WINK', 'WINK bank');
assert(winkDep.txn && winkDep.txn.direccion === 'entra', 'WINK deposito entra');
assert(winkDep.txn && approx(winkDep.txn.monto, 40000.52), 'WINK 40000.52 got ' + (winkDep.txn && winkDep.txn.monto));

const winkRetiro = parseFile('retiro');
assert(winkRetiro.txn, 'WINK retiro parsed');
assert(winkRetiro.txn && winkRetiro.txn.tipo === 'retiro_atm', 'WINK retiro tipo');
assert(winkRetiro.txn && approx(winkRetiro.txn.monto, 5000), 'WINK retiro 5000');

const winkFarm = parseFile('FARMACIA SABA');
assert(winkFarm.txn, 'WINK farmacia parsed');
assert(winkFarm.txn && approx(winkFarm.txn.monto, 16090), 'WINK farmacia 16090');
assert(winkFarm.txn && /farmacia saba/i.test(winkFarm.txn.descripcion), 'WINK farmacia desc');
assert(winkFarm.txn && winkFarm.txn.cuenta_mascara === '7001', 'WINK card 7001');

const winkTx = parseFile('Transferencia recibida');
assert(winkTx.txn, 'WINK transferencia parsed');
assert(winkTx.txn && approx(winkTx.txn.monto, 16900), 'WINK 16900');
assert(winkTx.txn && winkTx.txn.direccion === 'entra', 'WINK tx entra');

const popSinpe = parseFile('RV_ Banco Popular Informa');
assert(popSinpe.txn, 'Popular SINPE parsed');
assert(popSinpe.txn && popSinpe.txn.banco === 'POPULAR', 'Popular bank');
assert(popSinpe.txn && popSinpe.txn.direccion === 'sale', 'Popular sale');
assert(popSinpe.txn && approx(popSinpe.txn.monto, 18320), 'Popular 18320');
assert(popSinpe.txn && /coopemep/i.test(popSinpe.txn.descripcion), 'Popular COOPEMEP');
assert(popSinpe.txn && popSinpe.txn.referencia === '2026081810224012462474030', 'Popular ref');

const popDup = parseFile('RV_ Notificacion de Transaccion BPDC');
assert(popDup.txn, 'Popular aviso parsed');
assert(popDup.txn && approx(popDup.txn.monto, 18320), 'Popular aviso 18320');
assert(popDup.txn && popDup.txn.cuenta_mascara === '3574', 'Popular 3574');
assert(popDup.txn && popDup.txn.referencia === popSinpe.txn.referencia, 'Popular same ref');

allTx = [
  daviSinpe.txn,
  daviCredito.txn,
  daviEnvio.txn,
  daviRecep.txn,
  bacSinpe.txn,
  bacLocal.txn,
  bacTc.txn,
  magus.txn,
  winkDep.txn,
  winkRetiro.txn,
  winkFarm.txn,
  winkTx.txn,
  popSinpe.txn,
  popDup.txn
].filter(Boolean);

allTx.forEach(function (t, i) {
  t.gmail_id = 'test-' + i;
});

spend.SpendMatcher.match(allTx, spend.SpendConfig.DEFAULT_ACCOUNTS);
spend.SpendCategorizer.categorize(allTx, spend.SpendConfig.DEFAULT_CATEGORY_RULES);

const internal = allTx.filter(function (t) {
  return t.referencia === '2026081610224012459921305';
});
assert(internal.length === 2, 'two legs for 39360 transfer');
const canonical = internal.find(function (t) {
  return t.usar_en_saldo === 'SI';
});
const shadow = internal.find(function (t) {
  return t.usar_en_saldo === 'NO';
});
assert(canonical && canonical.es_interno, 'canonical internal');
assert(canonical && canonical.banco_origen === 'DAVI', 'origin DAVI got ' + (canonical && canonical.banco_origen));
assert(canonical && canonical.banco_destino === 'BAC', 'dest BAC got ' + (canonical && canonical.banco_destino));
assert(canonical && canonical.impacto_patrimonio === 0, 'internal patrimonio 0');
assert(shadow && shadow.usar_en_saldo === 'NO', 'duplicate leg not in saldo');

const popularPair = allTx.filter(function (t) {
  return t.referencia === '2026081810224012462474030';
});
const popKeep = popularPair.filter(function (t) {
  return t.usar_en_saldo === 'SI';
});
const popSkip = popularPair.filter(function (t) {
  return t.usar_en_saldo === 'NO';
});
assert(popKeep.length === 1, 'popular one keeper');
assert(popSkip.length === 1, 'popular one duplicate');
assert(popKeep[0] && popKeep[0].impacto_patrimonio === 1, 'COOPEMEP is expense');

const farm = allTx.find(function (t) {
  return t.descripcion && /farmacia/i.test(t.descripcion);
});
assert(farm && farm.categoria === 'salud', 'farmacia → salud got ' + (farm && farm.categoria));

const magusCat = allTx.find(function (t) {
  return t.descripcion && /magus/i.test(t.descripcion);
});
assert(magusCat && magusCat.categoria === 'alimentacion', 'magus → alimentacion');

const atm = allTx.find(function (t) {
  return t.tipo === 'retiro_atm';
});
assert(atm && atm.categoria === 'efectivo', 'retiro → efectivo');

const daviDup = [daviSinpe.txn, daviCredito.txn].filter(Boolean);
const dupNo = daviDup.filter(function (t) {
  return t.usar_en_saldo === 'NO';
});
assert(dupNo.length === 1, 'DAVI 2500 credit vs SINPE de-duplicated');
} // Mail examples

assert(spend.SpendParserGeneric.looksTransactional('Ha recibido 2,500.00 Colones de SINPE'), 'generic detects SINPE amount');
assert(!spend.SpendParserGeneric.looksTransactional('Aviso legal confidencial de Davibank'), 'generic ignores legal blurb');
const genericTxn = spend.SpendParserGeneric.parse({
  from: 'alertas@davibank.cr',
  subject: 'Movimiento nuevo',
  body: 'Se registro un monto de CRC 12,345.00 por concepto de prueba SINPE'
});
assert(genericTxn && approx(genericTxn.monto, 12345), 'generic amount 12345 got ' + (genericTxn && genericTxn.monto));
assert(genericTxn && genericTxn.banco === 'DAVI', 'generic bank DAVI');

assert(approx(spend.SpendUtil.parseAmount('16.355'), 16355), 'CR miles 16.355 → 16355 got ' + spend.SpendUtil.parseAmount('16.355'));
assert(approx(spend.SpendUtil.parseAmount('23.120'), 23120), 'CR miles 23.120 → 23120');
assert(approx(spend.SpendUtil.parseAmount('16.355,00'), 16355), 'CR 16.355,00 → 16355');
assert(approx(spend.SpendUtil.parseAmount('23.120,00'), 23120), 'CR 23.120,00 → 23120');
assert(approx(spend.SpendUtil.parseAmount('12,345.00'), 12345), 'US 12,345.00');
assert(approx(spend.SpendUtil.parseAmount('23.12'), 23.12), 'decimal 23.12');

const catalog = {
  accounts: [
    { id: 'acc-bac', name: 'BAC colones 7393', bankAccountNumber: '7393', archived: false },
    { id: 'acc-pop', name: 'Popular 3574', bankAccountNumber: '3574', archived: false }
  ],
  categories: [{ id: 'cat-food', name: 'Food & Drinks' }],
  labels: [{ id: 'lab-card', name: 'Tarjeta' }]
};
const fakeTxn = spend.SpendUtil.emptyTxn();
fakeTxn.banco = 'BAC';
fakeTxn.cuenta_mascara = '7393';
fakeTxn.monto = 16355;
fakeTxn.direccion = 'sale';
fakeTxn.tipo = 'pago';
fakeTxn.descripcion = 'Pago ICE';
fakeTxn.contraparte = 'ICE';
fakeTxn.fecha = '2026-08-20 10:00:00';
fakeTxn.referencia = 'ABC123';
fakeTxn.gmail_id = 'msg123';
const accHit = spend.SpendWalletMap.findAccount(fakeTxn, catalog.accounts);
assert(accHit && accHit.id === 'acc-bac', 'map account BAC 7393');
const rec = spend.SpendWalletMap.toWalletRecord(
  Object.assign({}, fakeTxn, { wallet_account_id: 'acc-bac', wallet_category_id: 'cat-food', wallet_label_ids: 'lab-card' }),
  catalog
);
assert(rec && rec.amount === -16355, 'wallet amount signed expense got ' + (rec && rec.amount));
assert(rec && rec.counterParty === 'ICE', 'wallet payer');
assert(rec && rec.recordState === 'cleared', 'wallet cleared');
assert(rec && rec.note.indexOf('BAC') !== -1, 'wallet note');
assert(rec && rec.labelIds && rec.labelIds[0] === 'lab-card', 'wallet labels');

const ovTxn = spend.SpendUtil.emptyTxn();
ovTxn.descripcion = 'KERGUSS MINIMARKET';
ovTxn.contraparte = 'KERGUSS MINIMARKET';
ovTxn.direccion = 'sale';
ovTxn.monto = 1000;
spend.SpendWalletMap.enrichOne(ovTxn, catalog, [['kerguss', 'alimentacion', 'cat-food', 'lab-card']], null);
assert(ovTxn.cat_fuente === 'override', 'kerguss override fuente');
assert(ovTxn.wallet_category_id === 'cat-food', 'kerguss category id');

assert(spend.SpendConfig.WALLET_PUSH_FROM === '2026-08-28', 'default corte manana 2026-08-28');
assert(spend.SpendWalletMap.pushFromDate() === '2026-08-28', 'pushFromDate default');
assert(spend.SpendWalletMap.isSpendControlNote('BAC | pago | ref ABC | ****7393 | g:msg123xyzab'), 'note fingerprint');
assert(!spend.SpendWalletMap.isSpendControlNote('Pago ICE factura agosto'), 'manual note is not ours');
assert(spend.SpendWalletMap.gmailHintFromNote(rec.note) === 'msg123', 'gmail hint from note got ' + spend.SpendWalletMap.gmailHintFromNote(rec.note));
assert(spend.SpendWalletMap.recordAmountValue({ amount: { value: -12, currencyCode: 'CRC' } }) === -12, 'amount object');
assert(spend.SpendWalletMap.recordDay({ recordDate: '2026-08-20T10:00:00-06:00' }) === '2026-08-20', 'recordDay iso');

const histReady = Object.assign({}, fakeTxn, {
  fecha: '2026-08-20 10:00:00',
  wallet_account_id: 'acc-bac',
  wallet_category_id: 'cat-food',
  cat_fuente: 'override'
});
assert(!spend.SpendWalletMap.isPushReady(histReady), 'historico override no se POST');
assert(spend.SpendWalletMap.isBeforePushFrom(histReady), '20 ago es antes del corte');

const liveOv = spend.SpendUtil.emptyTxn();
liveOv.banco = 'BAC';
liveOv.cuenta_mascara = '7393';
liveOv.monto = 1000;
liveOv.direccion = 'sale';
liveOv.tipo = 'pago';
liveOv.descripcion = 'KERGUSS MINIMARKET';
liveOv.contraparte = 'KERGUSS MINIMARKET';
liveOv.fecha = '2026-08-28 09:00:00';
liveOv.gmail_id = 'liveov1';
spend.SpendWalletMap.enrichOne(liveOv, catalog, [['kerguss', 'alimentacion', 'cat-food', 'lab-card']], null);
assert(liveOv.cat_fuente === 'override', 'live kerguss override');
assert(spend.SpendWalletMap.isPushReady(liveOv), 'override desde el corte SI se POST');

const gemLive = spend.SpendUtil.emptyTxn();
gemLive.banco = 'BAC';
gemLive.cuenta_mascara = '7393';
gemLive.monto = 500;
gemLive.direccion = 'sale';
gemLive.fecha = '2026-08-28 11:00:00';
gemLive.descripcion = 'comercio nuevo xyz';
gemLive.gmail_id = 'gemlive1';
var geminiCalled = false;
spend.SpendWalletMap.enrichOne(gemLive, catalog, [], function () {
  geminiCalled = true;
  return { categoryId: 'cat-food', categoryName: 'Food & Drinks', labelIds: [], log: 'gemini_ok' };
});
assert(geminiCalled, 'gemini corre desde el corte');
assert(gemLive.cat_fuente === 'gemini_ok', 'gemini_ok fuente');
assert(!spend.SpendWalletMap.isPushReady(gemLive), 'gemini_ok espera confirmar_wallet');

const gemHist = spend.SpendUtil.emptyTxn();
gemHist.banco = 'BAC';
gemHist.cuenta_mascara = '7393';
gemHist.monto = 500;
gemHist.direccion = 'sale';
gemHist.fecha = '2026-08-10 11:00:00';
gemHist.descripcion = 'comercio viejo xyz';
var geminiHistCalled = false;
spend.SpendWalletMap.enrichOne(gemHist, catalog, [], function () {
  geminiHistCalled = true;
  return { categoryId: 'cat-food', categoryName: 'Food & Drinks', labelIds: [], log: 'gemini_ok' };
});
assert(!geminiHistCalled, 'no Gemini en historico');
assert(gemHist.cat_fuente === 'skipped_before_cutoff', 'historico skipped_before_cutoff');
assert(!spend.SpendWalletMap.isPushReady(gemHist), 'historico no push');

const ignored = Object.assign({}, liveOv, { wallet_push_status: 'ignored' });
assert(!spend.SpendWalletMap.isPushReady(ignored), 'IGNORAR no se POST');

assert(spend.SpendWalletMap.accountInitialBalance({ initialBalance: 1500.5 }) === 1500.5, 'initial number');
assert(spend.SpendWalletMap.accountInitialBalance({ initialBalance: { value: 99 } }) === 99, 'initial object');
assert(spend.SpendWalletMap.accountReportedBalance({ balance: { value: 2500 } }) === 2500, 'reported balance');
assert(spend.SpendWalletMap.newInitialAfterDelete(1000, -350) === 650, 'newInitial = initial + suma borrar');
assert(spend.SpendWalletMap.newInitialAfterDelete(1000, 200) === 1200, 'newInitial income delete');
const sumMap = spend.SpendWalletMap.sumByAccount([
  { accountId: 'a1', amount: -100 },
  { accountId: 'a1', amount: { value: -50 } },
  { accountId: 'a2', amount: 20 }
]);
assert(sumMap.a1 === -150, 'sum a1 got ' + sumMap.a1);
assert(sumMap.a2 === 20, 'sum a2');
const pairs = spend.SpendWalletMap.buildTransferPairs([
  { id: 'r1', transfer: { recordId: 'r2' } },
  { id: 'r2', transfer: { recordId: 'r1' } },
  { id: 'r3' }
]);
assert(pairs.r1 === 'r2' && pairs.r2 === 'r1', 'transfer pairs');
assert(!pairs.r3, 'no pair for r3');
assert(spend.SpendConfig.SHEET_WALLET_ESTADO === 'WalletEstado', 'sheet WalletEstado');
assert(spend.SpendConfig.PROP_WALLET_RESET_CONFIRM === 'WALLET_RESET_CONFIRM', 'reset confirm prop');

console.log('Passed: ' + passed + '  Failed: ' + failed);
if (failed) {
  allTx.forEach(function (t) {
    console.log(
      [t.banco, t.tipo, t.direccion, t.monto, t.referencia, t.usar_en_saldo, t.es_interno, t.banco_origen, t.banco_destino, t.categoria, t.descripcion].join(' | ')
    );
  });
  process.exit(1);
}
