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
6. Ejecuta **`organizarWallet`**: marca el histórico en Transacciones y llena **WalletSubidos** con lo que SpendControl ya POST (notas `g:…`). Revisa `tu_decision` BORRAR / CONSERVAR y corre **`aplicarLimpiezaWallet`**.
7. Ejecuta **`syncWalletCatalog`**. Opcional: `walletDryRun` antes del primer push real (≥ corte).
8. En la Gema, adjunta el Sheet y lee `ParaLaGema`.

Funciones útiles: `organizarWallet`, `aplicarLimpiezaWallet`, `cerrarHistoricoWallet`, `fijarCorteWalletManana`, `ingestGmail`, `syncWalletMirror`, `aplicarRevisiones`, `rebuildRevisar`, `categorizarPendientes`.

## Gema vs BalanceHoy

- **WalletCuentas / WalletProgramados:** estado de cuentas y qué debes pagar pronto.
- **BalanceHoy:** movimientos con fecha de hoy (script + manuales en Wallet). **No los sumes en el chat de gastos.**

## Revisar

`tu_decision`: INCLUIR / IGNORAR / ES_DUPLICADO. `tu_categoria` y `tu_labels`: nombre o UUID de Wallet. Luego `aplicarRevisiones`.

Tipos: `sin_parsear_sospechoso`, `sin_categorizar`, **`confirmar_wallet`** (Gemini: no se sube hasta INCLUIR), `dup_sin_par`.

Logs Gemini: `gemini_ok`, `gemini_fail`, `override`, `skipped_transfer`, `skipped_before_cutoff`. Si falla o está mal, corrige en Revisar; el comercio queda para la siguiente lectura.

## Wallet se volvió loco (histórico)

SpendControl llegó a POST registros de agosto sin revisión, encima de Wallet que ya estaba al día. Para ordenarlo:

1. `clasp push` y ejecuta **`organizarWallet`**.
2. Abre la hoja **WalletSubidos**. Lo anterior al corte viene propuesto como **BORRAR**; lo del corte en adelante, **CONSERVAR**. Cambia filas si hace falta. No toca lo que metiste a mano (solo notas `g:` de este script).
3. Ejecuta **`aplicarLimpiezaWallet`**. Con `WALLET_DRY_RUN=true` solo loguea.
4. Deja Wallet al día a mano. A partir de **2026-08-28** el ingest horario sube overrides; Gemini espera tu INCLUIR.
