# Módulo Carpa: stock, ventas y comprobante

Especificación para implementar en el sistema de Agencia Calidad San Juan (`supportcandy/`).

**Esta versión reemplaza a la anterior.** Cambios: se elimina todo lo de caja (apertura, cierre, tabla, endpoints y pantalla) y se agrega la impresión de un comprobante.

## 1. Qué se necesita

La Agencia lleva una carpa a la costa argentina en verano y vende productos propios. El módulo hace tres cosas:

1. **Stock:** cargar productos, lo que llevan y lo que reponen.
2. **Venta:** elegir productos y medio de pago, y descontar el stock.
3. **Comprobante:** imprimirlo en una comandera térmica al confirmar la venta.

Hay un solo punto de venta. La carga es manual, desde una computadora, sin lector de código de barras.

## 2. Reglas de trabajo

1. Seguir las convenciones del proyecto aunque difieran de los ejemplos de este documento.
2. No modificar el comportamiento de tickets, SAVEAN, comité ni revisor.
3. No agregar dependencias sin consultarlo.
4. No conectarse al servidor, no hacer deploy y no correr migraciones en producción. Antes de levantar el backend, confirmar que `backend/.env` apunta a una base local, sin mostrar contraseñas.
5. Avanzar por fases (sección 9) y esperar el OK al terminar cada una.
6. Si el código real contradice este documento, avisar antes de seguir.

## 3. Acceso

- Módulo nuevo: `carpa`. Usuario con rol `operativo` y `modulo = 'carpa'`.
- Ese usuario entra directo a `CarpaApp`. No ve tickets ni SAVEAN.
- El admin sigue entrando a tickets y tiene un botón "Carpa", con forma de volver.

**Ya definido en la revisión:**
- `usuarios.modulo` es `VARCHAR(50)`: no hay que cambiar la base.
- Agregar `'carpa'` al tipo `Modulo` en `src/types/auth.ts`.
- No tocar `soloModulo.js`. Usar un middleware `soloCarpa` local en `carpa.js`, que permite `modulo === 'carpa'`, `rol === 'admin'` o `rol === 'dev'`.

**Falta responder antes de la Fase 2:**
1. Con un token de rol `operativo` y módulo `carpa`, ¿qué rutas existentes de la API responden? Revisar tickets, usuarios, formularios, comité, reportes, créditos y savean. Si accede a algo ajeno a carpa, proponer el cambio mínimo y esperar el OK.
2. ¿`runMigrations()` corre en cada arranque del backend?
3. ¿Desde qué pantalla se crea un usuario con módulo `carpa`? Si hay un selector de módulos, incluir ese archivo.
4. ¿En qué archivo exacto va el botón "Carpa" del admin?

**Permisos:** el usuario de la carpa puede cargar productos, mover stock, vender, anular y ver el resumen. Crear y cerrar eventos es solo para `admin` y `dev`.

## 4. Base de datos

Cuatro tablas nuevas, con `CREATE TABLE IF NOT EXISTS`. Sin `ALTER` ni `DROP` sobre tablas existentes. Adaptar el tipo de `usuario_id` al de `usuarios.id`.

```sql
CREATE TABLE IF NOT EXISTS carpa_eventos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  lugar VARCHAR(120) NULL,
  fecha_inicio DATE NOT NULL,
  fecha_fin DATE NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS carpa_productos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL UNIQUE,
  categoria VARCHAR(80) NULL,
  unidad VARCHAR(30) NOT NULL DEFAULT 'unidad',
  precio DECIMAL(12,2) NOT NULL,
  stock_minimo INT NOT NULL DEFAULT 0,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS carpa_ventas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  clave_cliente CHAR(36) NOT NULL UNIQUE,
  evento_id INT NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  medio_pago ENUM('efectivo','transferencia_qr','debito','credito') NOT NULL,
  usuario_id INT NOT NULL,
  fecha DATETIME NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  anulada TINYINT(1) NOT NULL DEFAULT 0,
  anulada_por INT NULL,
  anulada_en DATETIME NULL,
  motivo_anulacion VARCHAR(255) NULL,
  FOREIGN KEY (evento_id) REFERENCES carpa_eventos(id),
  INDEX (evento_id, fecha)
);

CREATE TABLE IF NOT EXISTS carpa_movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  evento_id INT NOT NULL,
  producto_id INT NOT NULL,
  venta_id INT NULL,
  tipo ENUM('carga_inicial','reposicion','venta','merma','ajuste') NOT NULL,
  cantidad INT NOT NULL,
  precio_unitario DECIMAL(12,2) NULL,
  observacion VARCHAR(255) NULL,
  usuario_id INT NOT NULL,
  fecha DATETIME NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  anulado TINYINT(1) NOT NULL DEFAULT 0,
  anulado_por INT NULL,
  anulado_en DATETIME NULL,
  FOREIGN KEY (evento_id) REFERENCES carpa_eventos(id),
  FOREIGN KEY (producto_id) REFERENCES carpa_productos(id),
  FOREIGN KEY (venta_id) REFERENCES carpa_ventas(id),
  INDEX (evento_id, producto_id, anulado)
);
```

`cantidad` se guarda con signo: positiva en carga inicial y reposición, negativa en venta y merma, cualquiera de los dos en ajuste. La interfaz pide números positivos y el backend pone el signo; en un ajuste se elige sumar o restar.

## 5. Reglas de negocio

**Stock**
- No hay un campo de stock editable. Stock = `SUM(cantidad)` de los movimientos no anulados del producto en el evento activo.
- Nunca queda negativo, tampoco al anular una carga o reposición.
- Se maneja en unidades enteras: una caja de 12 se carga como 12.
- Cada presentación (500 ml, 1 L) es un producto distinto.
- Un producto con movimientos no se borra, se desactiva.

**Ventas**
- Una venta tiene uno o más productos y un solo medio de pago.
- El backend toma los precios de la base y calcula el total.
- El precio se copia en `precio_unitario`: un cambio posterior no altera el historial.
- Venta y movimientos van en una única transacción. Bloquear los productos con `SELECT ... FOR UPDATE`, ordenados por id, antes de validar el stock.
- El frontend genera una `clave_cliente` (UUID) por venta y la reutiliza al reintentar. Si ya existe, el backend devuelve la venta original en vez de duplicarla.
- Anular exige un motivo y devuelve el stock. Nada se borra.
- Los movimientos de una venta solo se anulan anulando la venta.

**Evento y fechas**
- Hay como máximo un evento activo y todo se registra en ese. Sin evento activo se consulta, pero no se carga.
- No hay modo offline. Si se corta internet, anotan en papel y cargan después: la fecha de la venta se puede cambiar, entre el inicio del evento y el momento actual (y sin pasar del fin del evento).
- **Hora de Argentina en todo.** El evento empieza a las **00:00** y termina a las **23:59:59** de Argentina (no de UTC). Las ventas y los movimientos guardan la **hora de pared argentina** (`YYYY-MM-DD HH:MM:SS`) sin conversión de zona; se muestran tal cual (`04/01/2027 13:43`) y cada una cuenta en su día argentino (Resumen, filtros, historial, CSV y comprobante), aunque el servidor esté en UTC. Los mensajes de fecha salen como `04/01/2027 13:43`.
- **Evento que todavía no empezó:** no se pueden registrar ventas (`400`, `El evento empieza el 04/01/2027. Todavía no se pueden registrar ventas`; Vender muestra ese aviso y deshabilita "Confirmar venta"). La **carga de stock sí se permite** antes del inicio. Una venta "de ahora" después de la fecha de fin **no** se bloquea (para no frenar la caja); sí se rechaza una venta anterior cargada a mano con fecha posterior al fin.
- **Venta anterior:** la fecha de la venta está oculta detrás de "Cargar una venta anterior". Al abrirla, el selector no deja elegir fechas futuras ni anteriores al inicio del evento (ni posteriores al fin); el servidor lo vuelve a validar. Una fecha sin zona se interpreta como hora argentina.
- **Eventos cerrados: solo lectura.** Resumen e Historial tienen un selector de evento (por defecto el activo; si no hay activo, el más reciente). Un evento cerrado se puede consultar y exportar a CSV, pero no se vende, no se mueve stock, no se anula ni se edita/reabre. El backend lo rechaza también por API con `409` y `codigo: "EVENTO_CERRADO"`: ventas, movimientos, lote, producto con carga inicial, anular venta, anular movimiento y `PATCH /eventos/:id`. Las lecturas (`/resumen`, `/movimientos`, `/ventas`) aceptan `?evento_id=` (inválido → `400`, inexistente → `404`; sin él, el activo) y devuelven el `evento` consultado. Las escrituras aceptan `evento_id` opcional en el cuerpo: si no es el activo se rechazan. Cerrar el evento activo (`activo:false`) sigue funcionando.
- **CSV con el nombre del evento.** Resumen: fila `Evento;<nombre>;activo|cerrado` y archivo `carpa_resumen_<evento>_<desde>_<hasta>.csv`. Historial: lo mismo con todas las páginas de los filtros mostrados y archivo `carpa_historial_<evento>.csv`. Lo mostrado y exportado es siempre de la consulta vigente: si cambian el evento o las fechas, las respuestas que llegan tarde se descartan.
- **Lector de código de barras USB (funciona como teclado).** `carpa_productos.codigo_barras` es `VARCHAR(50)`, opcional y **único**, y se guarda como texto exacto (los ceros a la izquierda se conservan; `utf8mb4_bin`). La columna se agrega sola en `runCarpaMigrations()` consultando `information_schema` (repetible, dentro del `GET_LOCK`); en una base nueva está en el `CREATE TABLE`. Rechaza (`400`) números JSON, notación científica (`7,79E+12`, que es Excel perdiendo dígitos), más de 50 caracteres y caracteres no imprimibles; un código repetido da `409 CODIGO_DUPLICADO` y dice de qué producto es.
  - *Nuevo producto / Editar producto:* el código va primero y con el foco; al leerlo (Enter) el foco pasa a Nombre y el Enter **no** envía el formulario; si ya es de otro producto avisa cuál y deja el campo seleccionado para el próximo escaneo.
  - *Vender:* un campo de lector siempre enfocado; cada lectura suma 1 al detalle. Código inexistente, producto sin stock o sin más stock: aviso rojo y el detalle queda intacto. El Enter nunca confirma la venta (en el lector se descarta; "Confirmar venta" solo responde a clic o toque, no al teclado) y el foco vuelve solo al lector después de cualquier clic.
  - *Inventario:* el buscador encuentra por nombre, categoría o código.
- **Editar el evento activo** (solo `admin`/`dev`, botón "Editar evento" en Inventario): nombre, lugar, fecha de inicio y de fin. No se puede dejar ventas (no anuladas) fuera del rango: si el nuevo inicio es posterior a la primera venta o el nuevo fin anterior a la última, se rechaza con un mensaje que indica la fecha. Renombrar o cerrar el evento nunca se bloquea.

## 6. API

Archivo `backend/routes/carpa.js`, montado en `/api/carpa`. Todas las rutas requieren `auth` y `soloCarpa`. Son 16 endpoints.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/eventos` | Listar |
| POST | `/eventos` | Crear (admin, dev) |
| PATCH | `/eventos/:id` | Editar o cerrar (admin, dev) |
| GET | `/productos` | Productos con stock actual |
| POST | `/productos` | Alta |
| PATCH | `/productos/:id` | Editar o desactivar |
| POST | `/productos/importar/validar` | Vista previa de una importación (no guarda): errores por fila, existentes, resumen |
| POST | `/productos/importar` | Alta de varios + carga inicial en UNA transacción, todo o nada (máx. 2000 filas) |
| GET | `/movimientos` | Historial con filtros y paginado (`?evento_id=` para uno cerrado) |
| POST | `/movimientos` | Merma o ajuste |
| POST | `/movimientos/lote` | Carga inicial o reposición |
| POST | `/movimientos/:id/anular` | Anular |
| GET | `/ventas` | Listar |
| GET | `/ventas/:id` | Detalle, para reimprimir |
| POST | `/ventas` | Registrar |
| POST | `/ventas/:id/anular` | Anular |
| GET | `/resumen` | Totales por rango de fechas (`?evento_id=` para uno cerrado) |

Ejemplo de `POST /ventas`:
```json
{
  "clave_cliente": "uuid",
  "medio_pago": "efectivo",
  "fecha": null,
  "items": [{ "producto_id": 1, "cantidad": 2 }]
}
```

La respuesta incluye todo lo necesario para imprimir. Si falta stock, indicar el producto y cuánto queda. Usar el formato de error del proyecto y consultas parametrizadas.

## 7. Pantallas

Carpeta `src/modules/carpa/`, con el estilo visual del sistema. Prioridad: computadora.

**1. Vender** (inicial)
- Izquierda: buscador, categorías y productos como botones con precio y stock. Sin stock, deshabilitados.
- Derecha: detalle con cantidades editables, total, medio de pago y "Confirmar venta".
- El botón se bloquea mientras guarda. Si falla, el detalle no se pierde.
- Últimas ventas, con "Reimprimir" y "Anular".

**2. Inventario**
- Si no hay evento activo y el usuario es `admin` o `dev`: muestra un formulario para crear un evento (nombre, lugar, fecha de inicio, fecha de fin). Cuando el evento se crea, la página se recarga mostrando el inventario.
- Si no hay evento activo y el usuario es `operativo`: muestra un aviso de que no hay evento activo y no puede cargar nada.
- Si hay evento activo: muestra el nombre del evento en un banner. El `admin` puede cerrarlo desde ese banner (confirmación requerida; al cerrar, `activo = 0`).
- Tabla: producto, llevado, repuesto, vendido, merma, ajustes, stock actual y precio. Resaltar stock bajo.
- **Nuevo producto:** nombre, categoría, unidad, precio, **"Avisar cuando queden"** (el antiguo stock mínimo) y **"Cantidad que llevan ahora"** (opcional). Si la cantidad es mayor que 0 se registra como carga inicial del evento activo **en la misma transacción** que el producto: o se crean los dos o ninguno (sin evento activo, con cantidad > 0, no se crea nada).
- **Importar productos** (botón en Inventario): se puede subir un `.xlsx` o `.csv` (hasta 5 MB y 2000 filas; el CSV puede ir separado por `;` o `,`, en UTF-8 o Windows-1252) o pegar filas desde Excel. Las columnas se reconocen por el encabezado, en cualquier orden. Plantilla: `public/plantilla_productos_carpa.xlsx` (copia en `docs/`), generada con `scripts/generar_plantilla_productos.mjs`.
  - Encabezados de la plantilla: `Nombre`, `Categoría`, `Unidad`, `Precio`, `Cantidad que llevan`, `Avisar cuando queden`, `Código de barras`. Obligatorios: Nombre y Precio.
  - Precio: `8500`, `8.500`, `8.500,50`, `8500,5`. Un código de barras que llega como número o como `7,79E+12` (Excel) da error en esa fila: la columna de la plantilla ya está en formato Texto.
  - Vista previa con errores por fila. Si hay un solo error no se guarda nada. Los productos que ya existen (mismo nombre) se avisan y se omiten: no se pisan. "Cantidad que llevan" se registra como carga inicial del evento activo en la misma transacción.
  - Librería: `read-excel-file` (dependencia del proyecto, se carga solo al elegir un `.xlsx`). La plantilla se genera con `write-excel-file`, que NO es dependencia.
- **Carga inicial:** todos los productos con un campo de cantidad. Se ignoran los vacíos.
- **Reposición:** igual, mostrando el stock actual y cómo queda. La cantidad se suma. Observación opcional.
- **Merma / ajuste:** por producto, con observación obligatoria.
- **Historial:** filtros por producto, tipo y fecha. Los anulados, tachados.

**3. Resumen**
- Rango de fechas. Total vendido, cantidad de ventas, y totales por día, producto y medio de pago.
- Exportar a CSV para Excel en español: separador `;` y UTF-8 con BOM. Neutralizar textos que empiecen con `=`, `+`, `-` o `@`.

## 8. Comprobante impreso

**Equipo real:** comandera térmica **OCOM OCPP-80A** por USB, instalada en Windows con su driver. Papel de **79,5 mm**, ancho imprimible **72 mm**, **corte parcial** activado desde el driver. (La Hasar 180 que figuraba antes ya no se usa.)

**Cómo se imprime**
- Desde el navegador, con HTML y CSS de impresión. Sin comandos directos a la impresora ni programas extra.
- Usar un `iframe` oculto con solo el comprobante y llamar a `print()`, para no depender de ventanas emergentes.
- Medidas en constantes al principio de `VenderPage.tsx`: `PAPEL_MM = 79.5`, `AREA_IMPRIMIBLE_MM = 72` (el contenido va centrado, 3,75 mm de margen a cada lado) y `ESPACIO_CORTE_MM = 18`. Sin márgenes de página, texto negro, sin fondos grises. Se quitó la opción de 58 mm.
- **Nada puede pasar de 72 mm:** los nombres largos (de producto o del evento) se parten en varias líneas, incluso una palabra sin espacios; si cantidad × precio y subtotal no entran en una línea, el subtotal baja a la línea siguiente alineado a la derecha. Nunca se corta un importe. Los textos cargados por el usuario se escapan (`<`, `>`, `&`).
- **Espacio en blanco al final** (`ESPACIO_CORTE_MM`, 18 mm): el cortador queda más abajo que la cabeza de impresión; sin ese espacio la cuchilla pasaría por encima de las últimas líneas. Con corte parcial el papel queda unido por un puente chico: hay que arrancarlo. El valor exacto hay que ajustarlo con una impresión real (subirlo si corta texto, bajarlo si sobra papel).
- Se imprime **después** de que el backend confirma la venta. Si la impresión falla, la venta queda guardada y se puede reimprimir.
- Opción "Imprimir al confirmar", activada por defecto.

**Contenido**
```
      AGENCIA CALIDAD SAN JUAN
         [nombre del evento]
--------------------------------
Comprobante N° 000123
10/01/2027 18:42
--------------------------------
Aceite de oliva 500 ml
2 x $ 8.500,00       $ 17.000,00
Pasas de uva 250 g
1 x $ 3.000,00        $ 3.000,00
--------------------------------
TOTAL                $ 20.000,00
Pago: Efectivo
--------------------------------
     ¡Gracias por su compra!
   Comprobante no válido como
            factura
```

- El número es el `id` de la venta, con ceros a la izquierda.
- La copia agrega "REIMPRESIÓN". Una venta anulada se imprime con "ANULADA".

**Instalación en la computadora de la carpa** (dejarlo escrito en un README corto)
1. Instalar el driver y dejar la comandera como impresora predeterminada.
2. Configurar en el driver el papel de 79,5 mm, márgenes en 0 y el corte parcial.
3. Crear un acceso directo de Chrome con `--kiosk-printing` y la dirección del sistema, para imprimir sin la ventana de confirmación. Cerrar Chrome por completo antes de abrirlo así.

## 9. Fases

1. **Revisión:** responder lo pendiente de la sección 3 y pasar la lista final de archivos. Sin código.
2. **Base y acceso:** tablas, permisos y módulo vacío accesible.
3. **Productos e inventario.**
4. **Ventas y comprobante.**
5. **Resumen y exportación.**
6. **Cierre:** pruebas de la sección 11 y pasos de deploy escritos, con backup previo de la base y cómo volver atrás. No ejecutarlos.

## 10. Fuera de alcance

- Facturación y comprobantes fiscales.
- Apertura y cierre de caja.
- Código de barras, clientes, descuentos y pagos divididos.
- Modo offline y varios puntos de venta.
- Integración con Mercado Pago: el medio de pago solo se anota.

## 11. Pruebas de aceptación

- [ ] Llevan 120, venden 105 y reponen 50: el stock da 65.
- [ ] Vender más de lo disponible da error y no guarda nada del detalle.
- [ ] Dos ventas simultáneas de la última unidad: solo una se registra.
- [ ] Reenviar una venta con igual `clave_cliente` no la duplica.
- [ ] Anular una venta devuelve el stock y la resta de los totales.
- [ ] Cambiar un precio no modifica ventas anteriores ni su reimpresión.
- [ ] Una importación con una fila inválida no guarda ninguna.
- [ ] Importar la plantilla descargada (y un .csv con `;` y acentos) carga productos, códigos con ceros y cantidades; una fila con `7,79E+12` se rechaza.
- [ ] Anular una reposición ya vendida, que dejaría stock negativo, da error.
- [ ] El comprobante sale completo en papel de 79,5 mm (72 mm imprimibles), con nombres de producto largos y sin cortar importes, y el corte parcial no pasa por encima del texto.
- [ ] Con la impresora apagada, la venta queda guardada y después se puede reimprimir.
- [ ] El usuario `carpa` no accede a tickets ni SAVEAN, **tampoco pidiéndolos directo a la API**.
- [ ] Un usuario de SAVEAN no accede a `/api/carpa`.
- [ ] Tickets, SAVEAN, comité y revisor funcionan igual que antes.
- [ ] `npm run build` termina sin errores.

## Permisos por rol

Los permisos se definen en **un solo archivo**: `backend/middleware/permisosCarpa.js`. El backend los aplica en cada endpoint (403 `PERMISO_INSUFICIENTE`) y el frontend los lee de `GET /api/carpa/permisos` solo para mostrar u ocultar botones.

| Acción | admin / dev | operativo |
|---|---|---|
| Vender, reimprimir, ver productos y stock | sí | sí |
| Cargar reposición y merma | sí | sí |
| Anular ventas | cualquiera | solo las propias del día de hoy (hora Argentina), con motivo |
| Resumen | cualquier fecha/evento, exporta CSV | solo hoy, sin exportar |
| Crear/editar/desactivar/importar productos, precios | sí | no |
| Carga inicial, ajustes, anular movimientos | sí | no |
| Cargar una venta con hora anterior | cualquier fecha del evento | solo de hoy (p. ej. si se cortó internet); otro día → 403 |
| Otros eventos o fechas, crear/editar/cerrar eventos | sí | no |

Cualquier otro rol que entre al módulo recibe los permisos del operativo. Prueba (necesita MySQL, por defecto 127.0.0.1:3380): `TZ=UTC node --test backend/tests/carpa_permisos.test.js`. Simula las 00:30, 21:30 y 23:30 de Argentina con el servidor en UTC.

## Caja diaria

Una caja por día y por evento, que se abre y se cierra a mano. **Sin caja abierta no se vende.** Una sola abierta a la vez (lo garantiza un índice UNIQUE en la base, no el código).

- **Abrir**: nombre de quien abre (obligatorio) y efectivo base (puede ser 0). Se guardan usuario y hora.
- **Ventas**: cada venta queda en la caja abierta. Si pasa la medianoche la caja sigue; el operativo ve y anula lo de su caja abierta (no solo lo de hoy). Las ventas anteriores a esta función quedan sin caja (`caja_id` NULL).
- **Hora anterior** (si se cortó internet): el operativo puede cargar una venta desde la apertura de la caja abierta; antes de la apertura, 403.
- **Retiro** (opcional): monto y motivo obligatorios; no puede superar el efectivo que hay en la caja.
- **Cerrar**: se cuenta primero, sin ver el esperado. Esperado = base + ventas en efectivo no anuladas − retiros. Si hay diferencia se pide observación (el cierre se confirma con el esperado que se mostró; si cambió, vuelve a mostrar). Se guardan los totales por medio de pago. Una caja cerrada no se modifica: no se vende, no se retira y sus ventas no se anulan.
- **Aviso**: si quedó abierta una caja de un día anterior se avisa y se pide cerrarla.
- **Admin, pantalla Cajas**: historial con filtros por evento y fecha, detalle de ventas y retiros, CSV. Solo el admin **reabre** (con motivo; queda en `carpa_cajas_log` con el cierre que se deshizo).
- El operativo solo ve la caja actual y nunca el esperado antes de cerrar.

Concurrencia (4 instancias de PM2): vender y anular toman la fila de la caja con `FOR SHARE`; retirar, cerrar y reabrir con `FOR UPDATE`. Un cierre espera a las ventas en curso y una venta que llega durante el cierre se rechaza (409), así ninguna venta confirmada queda fuera del arqueo. Migración: `backend/db/migrarCarpa.js` (repetible, corre dentro del GET_LOCK de las migraciones).

### Ajustes de arqueo, Resumen y cierre de evento

- **Conteos**: cada conteo de efectivo que se envía al cerrar se guarda en `carpa_cajas_conteos` (usuario, hora, contado, esperado en ese momento, diferencia y resultado), aunque no haya cerrado la caja o después lo corrijan. En Cajas el admin ve el primer conteo y el final, y se resalta si cambiaron; el CSV los incluye. El operativo ve el aviso "Este conteo queda registrado".
- **Resumen del operativo** = la caja actual (también pasada la medianoche), sin fechas ni exportar y **sin desglose por medio de pago** (con él se podría deducir el efectivo esperado). Sin caja abierta no hay nada que resumir.
- **Cerrar un evento** con una caja abierta se rechaza (409 `CAJA_ABIERTA`) en el backend y la pantalla lo avisa. El evento se bloquea con `FOR UPDATE` al cerrarlo y con `FOR SHARE` al abrir una caja, así que una apertura simultánea no puede dejar una caja abierta en un evento cerrado.
