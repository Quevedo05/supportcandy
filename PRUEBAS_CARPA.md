# Pruebas de aceptación — Módulo Carpa

Fecha: 2026-12-29 · Rama `feature/carpa` · Lista de MODULO_CARPA.md §11, más pruebas adicionales.

## Cómo se corrió

- **Motor: MySQL 8.0.46** (la misma versión que producción), portable, escuchando solo en `127.0.0.1:3380`, separado de XAMPP. ZIP oficial `mysql-8.0.46-winx64.zip`; MD5 `003f527d5df61b663ff191038cd676bd`, coincide con el publicado en dev.mysql.com y con el `.md5` de la CDN oficial.
- **`sql_mode` por defecto (estricto):** `ONLY_FULL_GROUP_BY, STRICT_TRANS_TABLES, NO_ZERO_IN_DATE, NO_ZERO_DATE, ERROR_FOR_DIVISION_BY_ZERO, NO_ENGINE_SUBSTITUTION`. Aislamiento por defecto `REPEATABLE-READ` (la venta fija `READ COMMITTED` por su cuenta).
- Servidor real (`node backend/server.js`, puerto 4100) contra una **base descartable** creada desde cero; borrada al terminar. No se tocó ninguna base con datos reales.
- Pruebas por HTTP real con tokens JWT firmados con el `JWT_SECRET` local para cada rol (admin, carpa, tickets, savean, comité, revisor). Las pruebas de la sección "base tipo producción" sí usan el login real.
- Una corrida anterior del 2026-12-29 sobre MariaDB 10.4 (no estricto) pasó igual; se descarta como evidencia porque MariaDB habría aceptado en silencio el bug original de `usuario_id`.

- Verificación del motor: 8.0.46 / sql_mode=IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION / aislamiento por defecto=REPEATABLE-READ / modo estricto=true
- Verificación del modo estricto: ✅ PASA — RECHAZÓ el UUID en una columna INT: WARN_DATA_TRUNCATED. Esto confirma que el `usuario_id INT` original habría fallado en MySQL 8; la versión actual con `VARCHAR(36)` guarda el UUID (prueba P5).

## Pruebas de aceptación (MODULO_CARPA.md §11)

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| 1 | Llevan 120, venden 105 y reponen 50: el stock da 65 | ✅ PASA | stock=65; ventas HTTP 201,201 |
| 2 | Vender más de lo disponible da error y no guarda nada del detalle | ✅ PASA | HTTP 400 (Stock insuficiente para "Prod B". Disponible: 3.); ventas 2→2, movs venta 2→2; stock C intacto=10 |
| 3 | Dos ventas simultáneas de la última unidad: solo una se registra | ✅ PASA | 2 simultáneas: 1 ok/1 rechazada, stock=0. Estrés 15 simultáneas sobre 1 unidad: 1 ok, stock=0, códigos=201,400. Motor: 8.0.46. |
| 4 | Reenviar una venta con igual `clave_cliente` no la duplica | ✅ PASA | secuencial: 201/200 mismo id; simultáneo con misma clave y stock suficiente: 201,200 misma venta, filas=1 |
| 5 | Anular una venta devuelve el stock y la resta de los totales | ✅ PASA | anular HTTP 200; stock 29→30; total 10850→10800 (venta de $50) |
| 6 | Cambiar un precio no modifica ventas anteriores ni su reimpresión | ✅ PASA | venta previa total=200, pu=100; venta nueva total=999 |
| 7 | Una importación con una fila inválida no guarda ninguna | ✅ PASA | inválida: HTTP 400, productos 13→13; control válido: HTTP 201, 13→15 |
| 8 | Anular una reposición ya vendida, que dejaría stock negativo, da error | ✅ PASA | venta 20 de 20: 201; anular reposición HTTP 400 (Anular dejaría stock negativo. Stock actual: 0, se anularían 10 unidades.); stock=0 |
| 9 | El comprobante sale completo en papel de 79,5 mm (72 mm imprimibles), con nombres largos y sin cortar importes | ⏳ PENDIENTE | PENDIENTE: requiere la OCOM OCPP-80A real. Sí se verificó en Chrome headless que, con nombres de 80 caracteres, una palabra de 64 letras sin espacios, cantidad 1000 e importes de hasta $ 1.250.000.550,00, todo el contenido queda entre 3,75 y 75,75 mm (72 mm) y deja 18 mm libres al final. No se probó el corte real. |
| 10 | Con la impresora apagada, la venta queda guardada y después se puede reimprimir | ⏳ PENDIENTE | PENDIENTE de impresora. Verificado solo el lado servidor: la venta se persiste sin depender de la impresión (fila presente=1) y GET /ventas/:id la devuelve completa para reimprimir. El flujo de impresión del navegador no se probó. |
| 11 | El usuario `carpa` no accede a tickets ni SAVEAN, tampoco pidiéndolos directo a la API | ✅ PASA | con token carpa → /tickets:403, /savean/guias:403, /comite/tickets:403, /usuarios:403, /savean/solicitudes:403, /reportes/resumen:403; sin token → 401 |
| 12 | Un usuario de SAVEAN no accede a `/api/carpa` | ✅ PASA | ping/productos/ventas → savean:403/403/403, tickets:403/403/403, comite:403/403/403; control carpa ping=200 |
| 13 | Tickets, SAVEAN, comité y revisor funcionan igual que antes | ✅ PASA (solo humo, parcial) | humo a nivel API: tickets lista=200, savean guías=200, comité tickets=200, revisor tickets=403, admin usuarios=200, health=200. No se probó la interfaz en navegador ni se comparó contra main. |
| 14 | `npm run build` termina sin errores | ✅ PASA | `tsc -b && vite build` terminó con `✓ built in 21.87s`, sin errores. |

**Resumen:** 12 pasan, 2 pendientes (9 y 10, requieren la impresora), 0 fallan.

## Pruebas adicionales (MySQL 8.0.46)

| Prueba | Estado | Detalle |
|---|---|---|
| 4b. Reintento simultáneo con la misma `clave_cliente` cuando la venta agota el stock (caso borde, **corregido**) | ✅ PASA | códigos=200,201, filas con esa clave=1, mismo id de venta=true. Repetido 5 veces con 3 pedidos simultáneos cada vez: 200/200/201 filas=1 / 200/200/201 filas=1 / 200/200/201 filas=1 / 200/200/201 filas=1 / 200/200/201 filas=1 |
| 4c. Misma `clave_cliente` con productos distintos, simultáneo: cae por `ER_DUP_ENTRY` y devuelve la venta original | ✅ PASA | 200/201 filas=1 misma=true / 200/201 filas=1 misma=true / 200/201 filas=1 misma=true / 200/201 filas=1 misma=true / 200/201 filas=1 misma=true; stock total H1+H2=5 (esperado 5: una sola venta por clave descuenta, la perdedora hace rollback) |
| Resumen: totales cuadran entre sí y con la base | ✅ PASA | api total=22443.25 ventas=30; base total=22443.25 ventas=30; por_dia=22443.25, por_producto=22443.25, por_medio=22443.25 |
| Resumen: filtro por fecha | ✅ PASA | filtro 2026-12-28: total=187 (esperado 187), ventas=4, días=2026-12-28 |
| Exportar CSV | ✅ PASA | bom=true, crlf=true, total=true, inyeccion=true, comillas=true, sumaProd=true, medios=true, decimalComa=true; 33 líneas, producto con fórmula → "'=SUMA(1+1);12;150", producto con ; y comillas → ""Té; ""frío""";13;94,25" |
| Arranque desde una base sin tablas de carpa | ✅ PASA | carpa_movimientos.anulado_por varchar(36); carpa_movimientos.usuario_id varchar(36); carpa_ventas.anulada_por varchar(36); carpa_ventas.usuario_id varchar(36) |
| Migraciones `backend/db/mysql8/` (quedan como referencia; **no se ejecutan en este deploy**) | ✅ PASA | columnas presentes 6/6, solicitudes_savean=1, índice=1; cada archivo corrió 2 veces sin error |
| Si falla la creación de tablas carpa, tickets y SAVEAN arrancan igual | ✅ PASA | failed=false; /health=200; /tickets=200; log: ⚠ Falló la creación de tablas de carpa (el resto del sistema sigue): Failed to open the referenced table 'carpa_eventos' |

### Sobre el CSV
El CSV se genera en el navegador (`Blob`), no en el servidor. La prueba ejecuta en Node el **código real** de `ResumenPage.tsx` (`csvCell`, `fmtFecha` y el cuerpo de `exportarCSV`, extraídos del archivo y compilados con esbuild) con los datos reales del endpoint `/resumen`. Verifica: BOM UTF-8, separador `;`, saltos `\r\n`, total y cantidad de ventas, decimales con coma, neutralización de fórmulas (`=SUMA(...)` sale como `'=SUMA(...)`), comillas y `;` dentro de nombres, y que la suma por producto iguale el total. **No** prueba el botón, la descarga ni cómo lo abre Excel.

### Sobre 4b (corregido)
Antes del arreglo, un reintento simultáneo de una venta que agotaba el stock respondía `400 Stock insuficiente` aunque la venta sí había quedado registrada. Ahora, tras bloquear los productos y antes de validar stock, se vuelve a buscar la `clave_cliente`; si existe, se devuelve la original (200). La búsqueda funciona porque la transacción es `READ COMMITTED`. Además se maneja `ER_DUP_ENTRY` devolviendo la venta original (prueba 4c). En 5 repeticiones con 3 pedidos simultáneos cada una: siempre 1 sola venta, stock en 0, respuestas `200/200/201`.

## Arranque sobre una base que representa producción

Cómo se armó: esquema de `main` (`git show main:backend/db/schema.sql`) + las migraciones que producción ya tiene (`puede_solicitar`, `formularioId`, `solicitudes_savean`, tickets v2/v4) + tablas de SAVEAN de las migraciones del repo (planillas, entradas, ingresos) + el arranque del **backend de `main`** (extraído con `git archive`) para que cree sus propias tablas, igual que en producción. Quedaron 18 tablas, sin ninguna de carpa. Luego se arrancó el backend de `feature/carpa` sobre esa misma base.

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| P1 | Base "producción": esquema de main + migraciones de producción + arranque del backend de main, sin tablas de carpa | ✅ PASA | 18 tablas; login con el backend de main HTTP 200; tablas carpa=0 |
| P2 | Al arrancar feature/carpa solo se agregan las 4 tablas de carpa | ✅ PASA | tablas nuevas: carpa_eventos, carpa_movimientos, carpa_productos, carpa_ventas; tablas quitadas: 0 |
| P3 | Las tablas existentes no cambian (definición idéntica y mismo número de filas) | ✅ PASA | 18 tablas comparadas con SHOW CREATE TABLE; definiciones distintas: ninguna; filas distintas: ninguna |
| P4 | Logs del arranque: carpa lista y sin avisos ⚠ | ✅ PASA | "✓ Tablas carpa listas" presente; avisos ⚠: ninguno |
| P5 | Logins reales con usuarios existentes y flujo de carpa sobre la base tipo producción | ✅ PASA | logins admin:200, tickets:200, savean:200, carpa:200; evento 201, venta 201 con usuario_id=UUID guardado=true; /tickets=200, /savean/guias=200 |
| P6 | Reiniciar el backend por segunda vez no cambia nada (idempotente) | ✅ PASA | definiciones iguales=true; avisos ⚠ en el 2º arranque: ninguno |

**Límite:** es una aproximación. Producción tiene datos reales y puede tener tablas o columnas históricas que no están en el repo. Por eso el paso 1.5 de DEPLOY_CARPA.md y los backups siguen siendo necesarios.

## Varias instancias a la vez (PM2 cluster, 2026-12-29)

Producción corre `supportcandy-api` en PM2 cluster (`instances: 'max'`, 4 instancias). Se simuló con **4 procesos Node del mismo `server.js`** en los puertos 4101–4104, todos contra el MySQL 8.0.46 portable (127.0.0.1:3380, base `prodlike`; el XAMPP de 3306 no se tocó). **No se usó PM2 real** (no está instalado en la máquina de desarrollo).

Base de partida: esquema de `main` + migraciones de producción + arranque del backend de `main`, sin tablas `carpa_*`. Esta base tiene 15 tablas (no incluye las de planillas/entradas/ingresos de SAVEAN), por eso cada arranque imprime `⚠ No se pudo agregar pago_comprobante_url: Table 'prodlike.ingresos_savean' doesn't exist`; es ruido de la base de prueba y se contó aparte.

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| C1 | 4 backends arrancando a la vez, **commit b50ba42 (sin candado)**, 5 rondas | ❌ FALLA 0/5 | en las 5 rondas (repetidas dos veces, 10 en total) murieron 1 o 2 instancias por ronda con `Failed to start server: Deadlock found when trying to get lock` (exit 1). En producción PM2 las reiniciaría, pero el arranque no es limpio; las tablas de carpa igual quedaron bien creadas |
| C2 | 4 backends arrancando a la vez, **con `GET_LOCK` en `runMigrationsExclusivo()`** (`backend/server.js`), 5 rondas | ✅ PASA 5/5 | en cada ronda: 4 instancias arriba y vivas, 4 tablas `carpa_*`, 4 columnas `varchar(36)`, 0 deadlocks, 0 errores; 5–8 s hasta que las 4 escuchan |
| C3 | Ventas simultáneas repartidas entre las 4 instancias (3 corridas completas) | ✅ PASA | ver abajo |

Detalle de C3 (cada corrida parte de la base restaurada):
- Producto con stock 5 y 24 compradores a la vez repartidos entre las 4 instancias → exactamente 5 ventas (201) y 19 rechazos por stock (400); stock final 0 visto igual desde las 4.
- Última unidad (stock 1) con 12 compradores → 1 venta, 11 rechazos.
- Reintento de la misma venta (`clave_cliente` igual) enviado 8 veces a la vez a las 4 instancias, ×10 claves → siempre 1 venta, 1 movimiento, mismo id en todas las respuestas, un solo 201 y el resto 200; nunca 400 ni 500.
- Caso 4b entre instancias: última unidad + misma clave enviada a las 4 instancias → 1×201 y 3×200 (ningún "stock insuficiente" falso).
- Misma `clave_cliente` con ítems distintos desde 4 instancias → una sola venta; las demás devuelven la original.
- 60 ventas simultáneas con dos productos en orden cruzado (B+C / C+B) entre las 4 instancias → 60×201, sin deadlocks.
- Consistencia: stock igual en las 4 instancias y coincide con los movimientos, ningún stock negativo, ninguna venta sin movimientos, total de cada venta = suma de sus ítems, ninguna `clave_cliente` repetida; logs de los 4 backends sin errores.

**Candado vencido (4 escenarios, `MIGRACIONES_LOCK_SEGUNDOS=3`, otra sesión MySQL sostiene el `GET_LOCK`):**

| # | Escenario | Estado | Resultado |
|---|---|---|---|
| L1 | Lock tomado, base **sin** tablas `carpa_*` | ✅ PASA | **arranca igual**; log: `✗ [MIGRACIONES] No se obtuvo el lock ... en 3 s: lo tiene la conexión MySQL #N (usuario ..., N s, estado ...)` y `⚠ ... ARRANCA SIN HABER MIGRADO. CARPA NO VA A FUNCIONAR hasta el próximo reinicio`; `/api/health` = `{"status":"ok","migraciones":"omitidas"}`; `/api/savean/guias`, `/api/tickets` y `/api/carpa/ping` responden 401 (rutas montadas, servidor en pie) |
| L2 | Lock tomado, las 4 tablas `carpa_*` ya existen | ✅ PASA | arranca con `⚠ ... Las tablas de carpa existen, pero no se verificó el resto del esquema`; `/api/health` = `"migraciones":"omitidas"` |
| L5 | Lock tomado y falta una tabla **previa** a carpa (se borró `comentarios`) | ✅ PASA | no arranca: `✗ ... Faltan tablas previas a carpa (comentarios): esta instancia NO arranca`, `exit(1)`, nunca escucha |
| L3 | Arranque normal (sin nadie con el lock) | ✅ PASA | `/api/health` = `"migraciones":"ok"`, sin `✗` ni `⚠` de migraciones |
| L4 | El lock se libera a los 3 s con espera de 20 s | ✅ PASA | arranca normal a los ~3,3 s, migra y crea las 4 tablas |

Antes de este cambio, un lock vencido terminaba en `Failed to start server` + `exit(1)` y PM2 reiniciaba la instancia, que volvía a esperar 120 s: un bucle indefinido (un ciclo cada ~2 min). Ahora solo se niega a arrancar si faltan tablas previas a carpa. **No probado con PM2 real.** Se repitió también el arranque normal (L3) y la espera con liberación del candado (L4).

**Control del build (DEPLOY_CARPA.md 3.4):** el valor por defecto de `VITE_API_URL` en el código es `http://localhost:3000/api`, no `localhost:4000`; el control anterior (`grep localhost:4000`) no habría detectado un build sin la variable. Corregido para buscar `localhost|127.0.0.1` y contar los archivos con la URL de producción. Verificado sobre `dist/` real (URL de producción en 10 archivos, 0 con `localhost`) y sobre dos builds de prueba rotos (sin variable: 7 archivos con `localhost:3000`; con `localhost:4000` exportada: 10 con `localhost:4000`, 0 con la URL de producción).

**Estado en memoria de `routes/carpa.js`:** revisado completo. A nivel de módulo solo hay `express`, `autenticar`, `pool` y `router`; no hay `Map`, `Set`, caché, contadores ni temporizadores. Todo el estado (eventos, stock, ventas, idempotencia por `clave_cliente`) vive en MySQL, así que no depende de qué instancia atienda cada petición. Único detalle: `POST /ventas` hace `SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED` sobre una conexión del pool y no lo revierte; queda en esa conexión (es por conexión, no se comparte entre instancias) y solo afecta a quien la reutilice después en esa misma instancia. No hay efecto observado.

## Fechas, evento y producto nuevo (2026-12-29)

Todas con el backend en **`TZ=UTC`** (como producción; la PC de desarrollo está en hora argentina y oculta los errores de zona), MySQL 8.0.46 portable.

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| F1 | Evento que no empezó: venta → 400 con `El evento empieza el dd/mm/aaaa. Todavía no se pueden registrar ventas`; la carga de stock sí | ✅ PASA | también con fecha manual; en pantalla: aviso exacto y "Confirmar venta" deshabilitado |
| F2 | Inicio a las 00:00 y fin a las 23:59:59 **de Argentina** | ✅ PASA | `05/01 01:00 UTC` = `04/01 22:00` AR: no empezó; `00:00 AR` (03:00 UTC) sí; fin 06/01 incluye `23:59:59 AR` (02:59:59 UTC del 07/01) |
| F3 | Mensajes de fecha como `04/01/2027 13:43`, nunca `Mon Jan 04 2027 GMT+0000` | ✅ PASA | además se corrigió que un texto tipo `…GMT+0000` se aceptara como fecha: solo se aceptan `YYYY-MM-DDTHH:mm` (hora argentina) o ISO con `Z`/offset |
| F4 | "Cargar una venta anterior": campo oculto, `min`/`max` correctos, rechazo de futuras y previas al evento | ✅ PASA | en Chrome real con el navegador en UTC; "Cancelar" descarta la fecha |
| F5 | Editar el evento activo sin dejar ventas fuera del rango | ✅ PASA | rechazos con fecha legible, ampliar/ajustar al rango permitido, fin < inicio, nombre vacío, fecha inexistente, no admin → 403, venta anulada no cuenta, cerrar sigue funcionando |
| F6 | Ventas a las 00:30, 02:59, 21:30 y 23:30 de Argentina (servidor en UTC) cuentan en **su** día | ✅ PASA | Resumen (por día y por rango), historial con filtros por día, últimas ventas, comprobante y CSV: 4 en el día, la de 23:59 del día anterior y la de 00:00 del siguiente en el suyo |
| F7 | Resumen: fecha por defecto con el reloj del navegador a las 22:30 AR (ya es el día siguiente en UTC) | ✅ PASA | antes usaba `toISOString()` (día UTC): proponía "mañana" como fecha final; ahora `2026-12-01` a `2026-12-31` |
| F8 | Nuevo producto con "Cantidad que llevan ahora": producto + carga inicial en una transacción | ✅ PASA | sin evento y cantidad > 0 → 400 y no se crea nada; cantidad inválida → 400; nombre duplicado → 409 sin movimientos; si la carga falla (trigger de prueba) → 500 y el producto se deshace |

**Convención de fechas:** `carpa_ventas.fecha` y `carpa_movimientos.fecha` guardan la hora de pared argentina; las cargas de stock, mermas y ajustes ya no usan `NOW()` de MySQL (dependía de la zona del servidor de base de datos).

## Selector de evento, cerrados en solo lectura y respuestas viejas (2026-12-29)

`TZ=UTC`, MySQL 8.0.46 portable; evento **A** cerrado (2 ventas válidas = $450, una anulada, carga y merma) y evento **B** activo ($1.000 en la prueba de API; $600 en la de pantalla).

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| S1 | Resumen / Historial / Ventas por `?evento_id=`: totales sin mezclar | ✅ PASA | A = $450 (2 ventas; productos y medios sin la anulada ni lo de B); B = $1.000 (3 ventas); sin `evento_id` = el activo; A con el rango de B → 0 y B con el rango de A → 0; los movimientos devueltos son todos del evento pedido y coinciden con el conteo en la base |
| S2 | `evento_id` inválido (`abc`, `0`, `-1`, `1.5`, `1;DROP`, `99999999999`) → 400; inexistente → 404 | ✅ PASA | |
| S3 | Evento cerrado rechazado por API (`409 EVENTO_CERRADO`): venta, merma, ajuste, lote, producto con carga, anular movimiento (carga y merma), anular venta, reabrir, renombrar y cambiar fechas | ✅ PASA | 12 intentos; el conteo de ventas, anuladas, movimientos, anulados, productos y el hash de eventos son idénticos antes y después |
| S4 | El activo sigue operando (con y sin `evento_id`); cerrar el activo funciona | ✅ PASA | venta, merma, reposición, producto con carga y anulaciones en B; con A y B cerrados: vender → 400 sin `evento_id` y 409 con él |
| S5 | Pantalla (Chrome real, navegador en UTC): el selector arranca en el activo; cerrado = aviso de solo lectura, sin botones "Anular", rango del evento | ✅ PASA | Resumen e Historial |
| S6 | CSV con el nombre del evento | ✅ PASA | Resumen: `Evento;"Feria Vieja ""A""";cerrado`, total 450 / 2 ventas, archivo `carpa_resumen_Feria_Vieja_A_<desde>_<hasta>.csv`; Historial: todas las filas del evento y ninguna de otro, `carpa_historial_Feria_Vieja_A.csv` |
| S7 | Respuestas viejas en Resumen: se pide A (respuesta demorada 2,5 s) y enseguida B; se cambia el rango con un pedido lento en vuelo | ✅ PASA | se sigue viendo y exportando B / el último rango; quitando el descarte las pruebas fallan; mientras llega la respuesta no se ofrece "Exportar" |

## Código de barras (2026-12-29)

Sobre una base copiada de una "tipo producción" (30 productos, 30 ventas, 2 eventos, `carpa_productos` **sin** la columna), MySQL 8.0.46, `TZ=UTC`.

| Prueba | Estado | Detalle |
|---|---|---|
| Migración sobre la tabla existente | ✅ PASA | `VARCHAR(50) NULL` + un solo índice `UNIQUE`; productos, ventas, movimientos y totales idénticos antes y después |
| 3 instancias arrancando a la vez (como PM2) | ✅ PASA | solo una hace el `ALTER`; sin errores; el segundo arranque no altera nada |
| API: alta/edición/quitar código, ceros a la izquierda, `NULL` repetido, duplicado con el nombre del otro producto, 7 formatos inválidos, dos altas simultáneas con el mismo código | ✅ PASA | 29 comprobaciones |
| Pantalla (Chrome headless, teclado real: texto + Enter) | ✅ PASA | foco al abrir, Enter sin enviar, aviso de duplicado, edición, búsqueda por código, escaneo ×2 = 2, inexistente / sin stock / sin más stock, Enter nunca confirma, el foco vuelve solo, clic real sí confirma |
| **No probado** | ⏳ | un lector USB real (se simuló con teclas) y su sufijo configurado (Enter); tablets con teclado en pantalla |

## `deploy.sh` (2026-12-29)

Probado contra un repo origen y un "servidor" simulados (con `npm`, `curl` y `pm2` de mentira): camino feliz; confirmación negada; cambio de `package.json`; cambio de base (DDL y `.sql`) con y sin `--acepto-cambio-de-base`; `VITE_API_URL` a `localhost` o ausente; build con `localhost`; build que falla; `/api/health` caído u `"omitidas"`; instancia PM2 caída; Apache sirviendo el bundle viejo (vuelve solo a la web anterior); archivo inesperado en `git status`; nada nuevo para subir; y un `pull` que reemplaza `deploy.sh` a mitad de corrida. **No se probó contra el servidor real** (`sudo`, PM2 y Apache reales).  

## Pendiente (necesita la impresora / el puesto real)

- **9. Comprobante en 79,5 mm:** probar en la PC de la carpa con la OCOM OCPP-80A (papel de 79,5 mm, 72 mm imprimibles, corte parcial), ajustando `ESPACIO_CORTE_MM` si el corte pasa por el texto, con productos de nombre largo e importes grandes (ver `README_CARPA_PC.md`).
- **10. Impresora apagada:** apagar la impresora, vender, confirmar que la venta aparece en Resumen, encender y reimprimir desde el historial. Solo se verificó el lado servidor (la venta se guarda y `GET /ventas/:id` la devuelve completa).

## Lo que estas pruebas NO cubren

- La **interfaz en navegador** (flujo de pantallas de carpa, botón "Carpa" solo para admin, botón de exportar CSV y su descarga, etc.): no se abrió un navegador.
- La prueba 13 es un chequeo de humo a nivel API. No se comparó contra `main` ni se ejercitaron todas las funciones de tickets, SAVEAN, comité y revisor. El revisor devolvió 403 porque el token de prueba no corresponde a un revisor real de `usuarios_revisores`; solo confirma que el endpoint está montado.
- Datos reales de producción, volumen y latencia reales.
- El cambio `ea135dc` (fecha de SAVEAN en zona horaria Argentina) es de frontend y no está cubierto por estas pruebas; se verifica a mano en pantalla (ver DEPLOY_CARPA.md §4.3).

