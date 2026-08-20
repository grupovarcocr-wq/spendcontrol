var SpendConfig = {
  LABEL_PROCESSED: 'SpendControl/Procesado',
  LOOKBACK_DAYS: 2,
  TIMEZONE: 'America/Costa_Rica',
  GMAIL_BANK_QUERY:
    '(' +
    'from:baccredomatic.cr OR from:baccredomatic.com OR ' +
    'from:davibank.cr OR from:holawink.com OR from:bpdc.fi.cr OR ' +
    'subject:"Banco Popular Informa" OR subject:"Notificacion de Transaccion BPDC" OR ' +
    'subject:"Notificación de transacción" OR subject:"Notificación de Transferencia" OR ' +
    'subject:"DAVIbank" OR subject:"SINPE" OR subject:"RV:"' +
    ')',
  SHEET_TX: 'Transacciones',
  SHEET_ACCOUNTS: 'Cuentas',
  SHEET_BALANCES: 'Saldos',
  SHEET_CATEGORIES: 'Categorias',
  SHEET_UNPARSED: 'Sin parsear',
  SHEET_REVIEW: 'Revisar',
  SHEET_GEM: 'ParaLaGema',
  PROP_SPREADSHEET_ID: 'SPREADSHEET_ID',
  PROP_GEMINI_KEY: 'GEMINI_API_KEY',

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
  REVIEW_HEADERS: [
    'estado',
    'tu_decision',
    'tu_categoria',
    'tipo_alerta',
    'motivo',
    'monto_detectado',
    'categoria_sugerida',
    'fecha_correo',
    'from',
    'subject',
    'gmail_id',
    'extracto'
  ],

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
    ['clinica', 'salud'],
    ['hospital', 'salud'],
    ['super', 'alimentacion'],
    ['magus', 'alimentacion'],
    ['mas x menos', 'alimentacion'],
    ['automercado', 'alimentacion'],
    ['walmart', 'alimentacion'],
    ['pricesmart', 'alimentacion'],
    ['comedera', 'alimentacion'],
    ['uber', 'transporte'],
    ['didi', 'transporte'],
    ['gasolinera', 'transporte'],
    ['atm', 'efectivo'],
    ['retiro', 'efectivo'],
    ['sjoampm', 'efectivo'],
    ['coopemep', 'deudas'],
    ['cuota', 'deudas'],
    ['pago de tc', 'deudas'],
    ['tarjeta de credito', 'deudas'],
    ['deposito', 'ingresos'],
    ['netflix', 'entretenimiento'],
    ['spotify', 'entretenimiento'],
    ['ice', 'servicios'],
    ['kolbi', 'servicios'],
    ['iglesia', 'otros'],
    ['plan fio', 'transferencias']
  ],

  GEM_NOTES: [
    ['Como usar esto con la gema'],
    ['La gema trabaja un chat por mes. Esta hoja NO sustituye lo que ya anotaste a mano: sirve para conciliar.'],
    ['El primer setup carga TODO el mes calendario desde Gmail (agosto 2026 completo, no solo 2 dias).'],
    ['Lo que ya llevas en el chat (hasta el 17 ago) es la base. El script es el espejo: compara, no vuelvas a sumar esas filas como gastos nuevos.'],
    ['18 y 19 ago (ayer y hoy al momento del setup) deberian aparecer aqui si el banco mando alerta a Gmail. Esos si faltan en el chat.'],
    ['usar_en_saldo=SI: cuentala para saldos. NO: duplicado del mismo codigo (otro correo del banco). Eso NO es Sin parsear.'],
    ['Sin parsear / Revisar: correos que el parser no entendio. Si parecen un movimiento, el script te consulta ahi (INCLUIR / IGNORAR / ES_DUPLICADO).'],
    ['Ejecuta aplicarRevisiones despues de llenar tu_decision. categorizarPendientes usa Gemini si hay GEMINI_API_KEY.'],
    ['es_interno=TRUE: el dinero salio de banco_origen y llego a banco_destino. impacto_patrimonio=0. No es gasto.'],
    ['Saldos: completa saldo_inicial en Cuentas. Categorias: agrega palabra_clave para reglas nuevas.']
  ]
};
