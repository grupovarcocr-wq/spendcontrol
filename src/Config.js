var SpendConfig = {
  LABEL_PROCESSED: 'SpendControl/Procesado',
  LOOKBACK_DAYS: 2,
  TIMEZONE: 'America/Costa_Rica',
  SHEET_TX: 'Transacciones',
  SHEET_ACCOUNTS: 'Cuentas',
  SHEET_BALANCES: 'Saldos',
  SHEET_CATEGORIES: 'Categorias',
  SHEET_UNPARSED: 'Sin parsear',
  SHEET_GEM: 'ParaLaGema',
  PROP_SPREADSHEET_ID: 'SPREADSHEET_ID',
  PROP_GEMINI_KEY: 'GEMINI_API_KEY',

  GMAIL_QUERY:
    'newer_than:2d (' +
    'from:baccredomatic.cr OR from:baccredomatic.com OR ' +
    'from:davibank.cr OR from:holawink.com OR from:bpdc.fi.cr OR ' +
    'subject:"Banco Popular Informa" OR subject:"Notificacion de Transaccion BPDC" OR ' +
    'subject:"Notificación de transacción" OR subject:"Notificación de Transferencia" OR ' +
    'subject:"DAVIbank" OR subject:"SINPE"' +
    ')',

  TX_HEADERS: [
    'fecha',
    'banco',
    'tipo',
    'direccion',
    'monto',
    'moneda',
    'descripcion',
    'categoria',
    'cuenta_mascara',
    'referencia',
    'gmail_id',
    'es_interno',
    'banco_origen',
    'banco_destino',
    'cuenta_origen',
    'cuenta_destino',
    'contraparte',
    'impacto_patrimonio',
    'usar_en_saldo',
    'pata',
    'procesado_en'
  ],

  ACCOUNT_HEADERS: ['banco', 'cuenta_mascara', 'alias', 'saldo_inicial', 'moneda', 'saldo_actual'],
  BALANCE_HEADERS: ['alias', 'banco', 'cuenta_mascara', 'saldo', 'moneda', 'ultima_fecha'],
  CATEGORY_HEADERS: ['palabra_clave', 'categoria'],
  UNPARSED_HEADERS: ['fecha_correo', 'from', 'subject', 'gmail_id', 'motivo', 'extracto', 'procesado_en'],

  DEFAULT_ACCOUNTS: [
    ['BAC', '7393', 'BAC colones', 0, 'CRC', 0],
    ['BAC', '5436', 'BAC Mastercard', 0, 'CRC', 0],
    ['BAC', '5901', 'BAC tarjeta credito', 0, 'CRC', 0],
    ['DAVI', '2741', 'DAVIbank colones', 0, 'CRC', 0],
    ['POPULAR', '3574', 'Popular colones', 0, 'CRC', 0],
    ['WINK', '7001', 'WINK tarjeta', 0, 'CRC', 0],
    ['WINK', 'ahorros', 'WINK ahorros colones', 0, 'CRC', 0]
  ],

  DEFAULT_CATEGORY_RULES: [
    ['farmacia', 'salud'],
    ['saba', 'salud'],
    ['super', 'alimentacion'],
    ['magus', 'alimentacion'],
    ['comedera', 'alimentacion'],
    ['uber', 'transporte'],
    ['atm', 'efectivo'],
    ['retiro', 'efectivo'],
    ['sjoampm', 'efectivo'],
    ['coopemep', 'deudas'],
    ['cuota', 'deudas'],
    ['pago de tc', 'deudas'],
    ['tarjeta de credito', 'deudas'],
    ['deposito', 'ingresos'],
    ['iglesia', 'otros'],
    ['plan fio', 'transferencias']
  ],

  GEM_NOTES: [
    ['Como leer esta hoja'],
    ['Transacciones: cada fila es un movimiento bancario parseado desde Gmail.'],
    ['usar_en_saldo=SI: cuéntala para saldos. NO: es un duplicado del mismo código (otro correo del banco).'],
    ['es_interno=TRUE y tipo=transferencia_interna: el dinero salió de banco_origen/cuenta_origen y llegó a banco_destino/cuenta_destino. impacto_patrimonio=0.'],
    ['impacto_patrimonio=1: entra o sale de tu patrimonio (gasto, ingreso, SINPE a terceros).'],
    ['Saldos: resumen ya calculado. Completa saldo_inicial en Cuentas para que coincida con la realidad.'],
    ['Categorias: agrega palabra_clave → categoria para enseñar reglas nuevas.']
  ]
};
