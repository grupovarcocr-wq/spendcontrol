# SpendControl

Gmail lee las alertas de **BAC, DAVIbank, WINK y Banco Popular**, las parsea y las deja en un Google Sheet. Tu gema de Gemini usa esa hoja para **conciliar** el chat mensual, no para reemplazar lo que ya anotaste.

## Chat mensual de la gema

Abres un chat por mes. A mitad de agosto (2026) el chat ya lleva movimientos hasta el **17**. El script, en el primer `setupTrigger`, carga **todo agosto** desde Gmail:

- **1–17 ago:** espejo para comparar con lo que ya ingresaste. No los vuelvas a sumar en el chat como gastos nuevos.
- **18 y 19 ago** (ayer y hoy): es lo que te falta en el chat; deberia salir en el Sheet si el banco aviso a Gmail.

Despues del setup, el trigger horario solo mira los ultimos 2 dias. Si necesitas recargar el mes, ejecuta `backfillMonth`.

## Setup

1. Instala Node 18+ (en Windows, cierra y reabre la terminal despues de instalarlo, o antepone `C:\Program Files\nodejs` al PATH).
2. `npm install`
3. `npx clasp login` (cuenta de Gmail donde llegan los bancos).
4. `npm test`
5. `npx clasp push`
6. `npx clasp open` — ejecuta **`setupTrigger`** una vez. Autoriza Gmail + Sheets. Eso crea el libro, carga el mes y deja el trigger horario.
7. Opcional: Script Property `GEMINI_API_KEY` para categorizar con Gemini lo que no coincida con reglas. Luego ejecuta `categorizarPendientes`.
8. En la gema, agrega el Google Sheet como conocimiento. Lee la pestaña `ParaLaGema`.

## Sin parsear vs duplicados vs revisar

No es lo mismo:

- **Transacciones / `usar_en_saldo=NO`:** si se parseo, pero es el segundo correo del mismo codigo SINPE (o la otra pata de un interno). Ya esta registrado; no lo vuelvas a meter.
- **Sin parsear:** el parser no entendio el correo. Marketing/avisos legales se quedan ahi. Si el extracto trae monto/SINPE, va a la hoja **Revisar** como `sin_parsear_sospechoso`.
- **Revisar / `sin_categorizar`:** si entro a Transacciones, falta categoria.
- **Revisar / `dup_sin_par`:** quedo como duplicado pero no hay otro mail con la misma referencia. Ahi si vale la pena mirar.

Cada noche (~7pm) te llega un correo si hay pendientes. En **Revisar** llena `tu_decision`:

- `INCLUIR` — meterlo (y `tu_categoria` si quieres)
- `IGNORAR` — no es movimiento
- `ES_DUPLICADO` — no contar en saldo

Luego en Apps Script ejecuta **`aplicarRevisiones`**. **`rebuildRevisar`** reconstruye la cola desde Sin parsear + Transacciones.

## Banco Popular

Las alertas originales van a Hotmail. Configura reenvio automatico a Gmail. El parser entiende reenvios `RV:`.

## Cuentas

En la hoja `Cuentas` pon `saldo_inicial` real. Mascaras semilla: BAC `7393`/`5436`/`5901`, DAVI `2741`, Popular `3574`, WINK `7001` y ahorros.

## Comandos

```powershell
$env:PATH = "C:\Program Files\nodejs;" + $env:PATH
npm test
npx clasp push
npx clasp open
```
