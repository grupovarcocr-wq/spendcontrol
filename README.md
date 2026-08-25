# SpendControl

Gmail lee alertas de **BAC, DAVIbank, WINK y Banco Popular**, las parsea y las sube a **Wallet** (BudgetBakers). El Google Sheet es cola de revisión, aprendizaje y espejo para la **Gema**.

## Ciclo

1. Gmail recibe alertas (Popular: reenvío Hotmail → Gmail).
2. Apps Script parsea monto, fecha, cuenta, comercio, SINPE e internos.
3. Catálogo de **cuentas, categorías y labels** se lee de Wallet (`syncWalletCatalog`).
4. Override aprendido o **Gemini** elige categoría y labels de Wallet (logs en `cat_fuente` / `cat_log`).
5. Alta confianza → `POST /records` a Wallet (account, amount, category, labels, date/time, note, payer, status).
6. Dudoso → hoja **Revisar**. Tu corrección se aprende y se empuja a Wallet.
7. Cada mañana `syncWalletMirror` escribe **WalletCuentas** + **WalletProgramados** (sí Gema) y **BalanceHoy** (solo balancear; la Gema no los cuenta como gastos).

## Setup

1. Node 18+ (en Windows: `$env:PATH = "C:\Program Files\nodejs;" + $env:PATH`).
2. `npm install` · `npx clasp login` · `npm test` · `npx clasp push` · `npx clasp open`
3. Script properties:
   - `WALLET_API_TOKEN` — token Premium en [Wallet web](https://web.budgetbakers.com)
   - `GEMINI_API_KEY` — [AI Studio](https://aistudio.google.com/apikey)
   - `WALLET_DRY_RUN=true` — opcional, loguea POST sin escribir
4. Deja Wallet al día: nombres de cuenta con últimos 4 dígitos, categorías, labels, pagos programados.
5. Ejecuta **`setupTrigger`** (Gmail + Sheets + UrlFetch). Triggers: ingest horario, correo revisión ~7pm, espejo Gema ~7am.
6. Ejecuta **`syncWalletCatalog`** y luego **`walletDryRun`** antes del primer push real.
7. En la Gema, adjunta el Sheet y lee `ParaLaGema`.

Funciones útiles: `ingestGmail`, `backfillMonth`, `backfillWallet`, `pushPendientesWallet`, `syncWalletMirror`, `aplicarRevisiones`, `rebuildRevisar` (sin correo), `categorizarPendientes`.

## Gema vs BalanceHoy

- **WalletCuentas / WalletProgramados:** estado de cuentas y qué debes pagar pronto.
- **BalanceHoy:** movimientos con fecha de hoy (script + manuales en Wallet). **No los sumes en el chat de gastos.**

## Revisar

`tu_decision`: INCLUIR / IGNORAR / ES_DUPLICADO. `tu_categoria` y `tu_labels`: nombre o UUID de Wallet. Luego `aplicarRevisiones`.

Logs Gemini: `gemini_ok`, `gemini_fail`, `override`, `skipped_transfer`. Si falla o está mal, corrige en Revisar; el comercio queda para la siguiente lectura.
