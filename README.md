# SpendControl

Gmail lee las alertas de **BAC, DAVIbank, WINK y Banco Popular**, las parsea y las deja en un Google Sheet. Tu gema de Gemini usa esa hoja para actualizar saldos.

## Qué hace

- Ingiere correos de bancos cada hora.
- Empareja SINPE/interbancarios por código de referencia (origen → destino, sin contar dos veces).
- Categoriza con reglas en la hoja `Categorias` (y Gemini si hay API key).
- Recalcula la hoja `Saldos`.

## Setup

1. Instala Node 18+ y clona este repo.
2. `npm install`
3. `npx clasp login` (cuenta de Gmail donde llegan los bancos).
4. `npm test` — parsers contra los `.eml` locales (carpeta `Mail examples/`, no va al git).
5. `npx clasp push` — sube a Apps Script (`scriptId` en `.clasp.json`).
6. En [script.google.com](https://script.google.com) abre el proyecto, ejecuta **`setupTrigger`** una vez y autoriza Gmail + Sheets.
7. Opcional: Script Properties
   - `SPREADSHEET_ID` se guarda solo al crear el libro.
   - `GEMINI_API_KEY` para categorizar lo que no coincida con reglas.
8. En la gema, agrega el Google Sheet como conocimiento. Lee la pestaña `ParaLaGema`.

## Banco Popular

Las alertas originales van a Hotmail. Configura reenvío automático a Gmail (o cambia el correo del banco). El parser también entiende reenvíos `RV:`.

## Cuentas

En la hoja `Cuentas` pon `saldo_inicial` real. Las máscaras semilla (últimos 4) salen de los ejemplos: BAC `7393`/`5436`/`5901`, DAVI `2741`, Popular `3574`, WINK `7001` y ahorros.

## Comandos

```bash
npm test
npx clasp push
npx clasp open
```
