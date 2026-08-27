# SpendControl

Gmail lee alertas de **BAC, DAVIbank, WINK y Banco Popular**, las parsea y las sube a **Wallet** (BudgetBakers). El Google Sheet es cola de revisión, aprendizaje y espejo para la **Gema**.

## Ciclo

1. Gmail recibe alertas (Popular: reenvío Hotmail → Gmail).
2. Apps Script parsea monto, fecha, cuenta, comercio, SINPE e internos.
3. Catálogo de **cuentas, categorías y labels** se lee de Wallet (`syncWalletCatalog`).
4. Override aprendido o **Gemini** elige categoría y labels de Wallet (logs en `cat_fuente` / `cat_log`).
5. Solo se sube a Wallet **desde `WALLET_PUSH_FROM`** (por defecto **2026-08-28**). Lo anterior no se POST: Wallet ya estaba al día a mano.
6. Comercios aprendidos (override) desde esa fecha → `POST /records`. Gemini **no** se sube solo: queda en **Revisar** como `confirmar_wallet` hasta `INCLUIR`.
7. Dudoso / sin categoría → hoja **Revisar**. Tu corrección se aprende y se empuja a Wallet.
8. Cada mañana `syncWalletMirror` escribe **WalletCuentas** + **WalletProgramados** (sí Gema) y **BalanceHoy** (solo balancear; la Gema no los cuenta como gastos).

## Setup

1. Node 18+ (en Windows: `$env:PATH = "C:\Program Files\nodejs;" + $env:PATH`).
2. `npm install` · `npx clasp login` · `npm test` · `npx clasp push` · `npx clasp open`
3. Script properties:
   - `WALLET_API_TOKEN` — token Premium en [Wallet web](https://web.budgetbakers.com)
   - `GEMINI_API_KEY` — [AI Studio](https://aistudio.google.com/apikey)
   - `WALLET_PUSH_FROM` — `YYYY-MM-DD` (default `2026-08-28`). Nada con fecha anterior se sube.
   - `WALLET_DRY_RUN=true` — opcional, loguea POST/DELETE sin escribir
4. Deja Wallet al día **a mano** (saldos, programados). El script no rellena el histórico.
5. Ejecuta **`setupTrigger`** (Gmail + Sheets + UrlFetch). Triggers: ingest horario, correo revisión ~7pm, espejo Gema ~7am. **No hace backfill del mes.**
6. Si Wallet quedó hecho un colocho: **`prepararResetWalletAnio`** (o `…Mes`) → revisa **WalletEstado** + **WalletSubidos** → `WALLET_RESET_CONFIRM=CONFIRMO` → **`aplicarResetWallet`**. Eso borra el rango, deja los saldos igual (ajusta `initialBalance`) y corta el push a mañana.
7. Ejecuta **`syncWalletCatalog`**. Opcional: `walletDryRun` antes del primer push real (≥ corte).
8. En la Gema, adjunta el Sheet y lee `ParaLaGema`.

Funciones útiles: `prepararResetWalletAnio`, `prepararResetWalletMes`, `aplicarResetWallet`, `snapshotEstadoWallet`, `organizarWallet`, `aplicarLimpiezaWallet`, `ingestGmail`, `syncWalletMirror`, `aplicarRevisiones`.

## Gema vs BalanceHoy

- **WalletCuentas / WalletProgramados:** estado de cuentas y qué debes pagar pronto.
- **BalanceHoy:** movimientos con fecha de hoy (script + manuales en Wallet). **No los sumes en el chat de gastos.**

## Revisar

`tu_decision`: INCLUIR / IGNORAR / ES_DUPLICADO. `tu_categoria` y `tu_labels`: nombre o UUID de Wallet. Luego `aplicarRevisiones`.

Tipos: `sin_parsear_sospechoso`, `sin_categorizar`, **`confirmar_wallet`** (Gemini: no se sube hasta INCLUIR), `dup_sin_par`.

Logs Gemini: `gemini_ok`, `gemini_fail`, `override`, `skipped_transfer`, `skipped_before_cutoff`. Si falla o está mal, corrige en Revisar; el comercio queda para la siguiente lectura.

## Resetear mes o año (recomendado si el colocho es grande)

Desde Apps Script se puede **partir de cero** y dejar Wallet con el **mismo saldo actual**:

1. `clasp push`.
2. Ejecuta **`prepararResetWalletAnio`** (todo 2026 hasta hoy) o **`prepararResetWalletMes`** (solo el mes).
3. Abre **WalletEstado**: por cuenta verás `saldo_actual`, `initial_antes` → `initial_despues` (para que el saldo no cambie al borrar).
4. Abre **WalletSubidos**: todos los movimientos del rango vienen como `BORRAR`. Cambia a `CONSERVAR` lo que quieras salvar.
5. Script property **`WALLET_RESET_CONFIRM=CONFIRMO`**.
6. Ejecuta **`aplicarResetWallet`**. Borra lo marcado, hace `PATCH` de `initialBalance`, fija `WALLET_PUSH_FROM` a **mañana**.
7. Opcional primero: `WALLET_DRY_RUN=true` para ver el plan sin escribir.

Notas: cuentas con bank-sync a veces no dejan borrar por API (quedan `ERROR` en la hoja). Transfers emparejados se intentan borrar juntos. Los pagos programados / categorías no se tocan.

## Limpieza solo de lo que subió SpendControl

Si preferís no tocar lo manual:

1. **`organizarWallet`** → **WalletSubidos** (solo notas `g:…`).
2. **`aplicarLimpiezaWallet`**.
