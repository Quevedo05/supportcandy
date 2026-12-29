# Pruebas de aceptación — Módulo Carpa

Fecha de ejecución: 2026-12-29 · Rama `feature/carpa` · Lista de MODULO_CARPA.md §11.

## Cómo se corrió

- Servidor real (`node backend/server.js`) en el puerto 4100 contra una **base descartable** `agencia_calidad_test`, creada desde `backend/db/schema.sql` y borrada al terminar. No se tocó la base de desarrollo de datos reales.
- Pruebas por HTTP real (fetch) con tokens JWT firmados con el `JWT_SECRET` local para cada rol (admin, carpa, tickets, savean, comité, revisor). No se usó el endpoint de login.
- Las tablas `carpa_*` las creó `runMigrations()` desde cero, igual que pasará en producción.

### ⚠ Limitación importante: motor de base de datos

La base local es **MariaDB 10.4.32**, no MySQL 8, y su `sql_mode` **no es estricto** (`IGNORE_SPACE,NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION`). Producción debería ser MySQL 8 (a confirmar con el paso 1.1 de DEPLOY_CARPA.md). Consecuencias:
- Las pruebas de concurrencia (3 y 4) usan `SELECT ... FOR UPDATE` y `READ COMMITTED`, que existen en ambos motores, pero **no se verificaron sobre MySQL 8**.
- Los errores de tipo que MySQL 8 estricto rechazaría (como el `usuario_id` INT con UUIDs) **MariaDB local los habría aceptado en silencio**. La corrección a `VARCHAR(36)` se verificó por esquema (`information_schema`), no por el rechazo del INSERT.
- Las migraciones `db/mysql8/` se corrieron en MariaDB (dos veces cada una). La sintaxis `PREPARE/EXECUTE` es estándar en ambos, pero no se ejecutaron en MySQL 8.

## Resultados

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| 1 | Llevan 120, venden 105 y reponen 50: el stock da 65 | ✅ PASA | stock=65; ventas HTTP 201,201 |
| 2 | Vender más de lo disponible da error y no guarda nada del detalle | ✅ PASA | HTTP 400 (Stock insuficiente para "Prod B". Disponible: 3.); ventas 2→2, movs venta 2→2; stock C intacto=10 |
| 3 | Dos ventas simultáneas de la última unidad: solo una se registra | ✅ PASA | 2 simultáneas: 1 ok/1 rechazada, stock=0. Estrés 15 simultáneas sobre 1 unidad: 1 ok, stock=0, códigos=400,201. Corre sobre MariaDB, no MySQL 8. |
| 4 | Reenviar una venta con igual `clave_cliente` no la duplica | ✅ PASA | secuencial: 201/200 mismo id; simultáneo con misma clave y stock suficiente: 200,201 misma venta, filas=1 |
| 5 | Anular una venta devuelve el stock y la resta de los totales | ✅ PASA | anular HTTP 200; stock 29→30; total 10750→10700 (venta de $50) |
| 6 | Cambiar un precio no modifica ventas anteriores ni su reimpresión | ✅ PASA | venta previa total=200, pu=100; venta nueva total=999 |
| 7 | Una importación con una fila inválida no guarda ninguna | ✅ PASA | inválida: HTTP 400, productos 6→6; control válido: HTTP 201, 6→8 |
| 8 | Anular una reposición ya vendida, que dejaría stock negativo, da error | ✅ PASA | venta 20 de 20: 201; anular reposición HTTP 400 (Anular dejaría stock negativo. Stock actual: 0, se anularían 10 unidades.); stock=0 |
| 9 | El comprobante sale completo en 80 mm, con nombres largos y sin cortar importes | ⏳ PENDIENTE | PENDIENTE: requiere impresora térmica Hasar 180 / papel de 80 mm. Solo se puede probar el HTML en pantalla, no el corte real. |
| 10 | Con la impresora apagada, la venta queda guardada y después se puede reimprimir | ⏳ PENDIENTE | PENDIENTE de impresora. Verificado solo el lado servidor: la venta se persiste sin depender de la impresión (fila presente=1) y GET /ventas/:id la devuelve completa para reimprimir. El flujo de impresión del navegador no se probó. |
| 11 | El usuario `carpa` no accede a tickets ni SAVEAN, tampoco pidiéndolos directo a la API | ✅ PASA | con token carpa → /tickets:403, /savean/guias:403, /comite/tickets:403, /usuarios:403, /savean/solicitudes:403, /reportes/resumen:403; sin token → 401 |
| 12 | Un usuario de SAVEAN no accede a `/api/carpa` | ✅ PASA | ping/productos/ventas → savean:403/403/403, tickets:403/403/403, comite:403/403/403; control carpa ping=200 |
| 13 | Tickets, SAVEAN, comité y revisor funcionan igual que antes | ✅ PASA (solo humo, parcial) | humo a nivel API: tickets lista=200, savean guías=200, comité tickets=200, revisor tickets=403, admin usuarios=200, health=200. No se probó la interfaz en navegador ni se comparó contra main. |
| 14 | `npm run build` termina sin errores | ✅ PASA | `tsc -b && vite build` terminó con `✓ built in 1m 52s`, sin errores de tipos. |

**Resumen:** 12 pasan, 2 pendientes (9 y 10, requieren la impresora), 0 fallan. Más un caso borde nuevo (4b, abajo).

## Pruebas adicionales

- **Migraciones `backend/db/mysql8/`:** ✅ PASA — columnas presentes 6/6, solicitudes_savean=1, índice=1; cada archivo corrió 2 veces sin error
- **Arranque desde cero:** ✅ PASA — carpa_movimientos.usuario_id varchar(36); carpa_movimientos.anulado_por varchar(36); carpa_ventas.usuario_id varchar(36); carpa_ventas.anulada_por varchar(36)
- **Falla de tablas carpa no tumba el sistema:** ✅ PASA — failed=false; /health=200; /tickets=200; log: ⚠ Falló la creación de tablas de carpa (el resto del sistema sigue): Can't create table `agencia_calidad_test2`.`carpa_ventas` (errno: 150 "Foreign key constraint is incorrectly formed")

## Hallazgo: caso borde 4b (no corregido)

Si el cliente reenvía la misma venta (misma `clave_cliente`) **mientras la original todavía se está procesando** y esa venta agota el stock, la segunda petición responde **400 "Stock insuficiente"** en lugar de devolver la venta original.

- Resultado de la prueba: códigos=201,400, filas con esa clave=1, mensaje del rechazo: Stock insuficiente para "Prod G". Disponible: 0..
- **No hay corrupción de datos:** queda una sola venta y el stock es correcto.
- Con stock suficiente la misma carrera se resuelve bien (prueba 4: 200/201 con la misma venta).
- El caso normal de reintento (la original ya terminó) funciona: devuelve la venta original.
- Impacto: un reintento automático simultáneo con la última unidad podría mostrar un error aunque la venta sí quedó registrada. Arreglo posible: volver a consultar `clave_cliente` después de bloquear los productos y antes de chequear stock. No se modificó `carpa.js` porque no estaba en lo pedido.

## Pendiente (necesita la impresora / el puesto real)

- **9. Comprobante en 80 mm:** probar en la PC de la carpa con la Hasar 180 y papel de 80 mm, con productos de nombre largo e importes grandes (ver `README_CARPA_PC.md`).
- **10. Impresora apagada:** apagar la impresora, vender, confirmar que la venta aparece en Resumen, encender y reimprimir desde el historial. Solo se verificó el lado servidor (la venta se guarda y `GET /ventas/:id` la devuelve completa).

## Lo que estas pruebas NO cubren

- La **interfaz en navegador** (flujo de pantallas de carpa, botón "Carpa" solo para admin, etc.): no se abrió un navegador.
- La prueba 13 es un chequeo de humo a nivel API (los endpoints principales responden 200 con el usuario correcto). No se comparó contra `main` ni se ejercitaron todas las funciones de tickets, SAVEAN, comité y revisor. El revisor devolvió 403 porque el token de prueba no corresponde a un revisor real de `usuarios_revisores`; solo confirma que el endpoint está montado.
- MySQL 8 estricto real (ver limitación arriba).

