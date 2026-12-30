// Genera la plantilla de importación de productos de Carpa (.xlsx):
//   docs/plantilla_productos_carpa.xlsx   (copia de referencia)
//   public/plantilla_productos_carpa.xlsx (la que descarga el botón "Descargar plantilla")
//
// La librería que ESCRIBE .xlsx (write-excel-file) NO es dependencia del proyecto: la plantilla es un
// archivo estático. Para regenerarla, instalarla en cualquier carpeta temporal y apuntar a ella:
//   mkdir %TEMP%\wef && cd %TEMP%\wef && npm init -y && npm i write-excel-file
//   set WRITE_EXCEL_FILE_DIR=%TEMP%\wef   (en bash: export WRITE_EXCEL_FILE_DIR=/tmp/wef)
//   node scripts/generar_plantilla_productos.mjs
// Si cambian los encabezados, cambiar también ENCABEZADOS en src/modules/carpa/importarProductos.ts.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const dir = process.env.WRITE_EXCEL_FILE_DIR;
if (!dir) { console.error('Falta WRITE_EXCEL_FILE_DIR (carpeta donde está instalado write-excel-file).'); process.exit(1); }
const { default: writeXlsxFile } = await import(pathToFileURL(path.join(dir, 'node_modules/write-excel-file/node/index.js')).href);

const ENCABEZADOS = ['Nombre', 'Categoría', 'Unidad', 'Precio', 'Cantidad que llevan', 'Avisar cuando queden', 'Código de barras'];
const EJEMPLOS = [
  ['Alfajor de maicena', 'Dulces', 'unidad', 1500, 120, 20, '7790001000011'],
  ['Agua mineral 500 ml', 'Bebidas', 'unidad', 1200, 300, 50, '7790001000028'],
  ['Miel de la zona 500 g', 'Regionales', 'frasco', 8500, 40, 5, '0012345678905'],
];
const FILAS_CON_FORMATO_TEXTO = 400;   // celdas de la columna "Código de barras" ya en formato Texto

const enc = ENCABEZADOS.map(t => ({ value: t, type: String, fontWeight: 'bold', backgroundColor: '#D1FAE5' }));
const productos = [enc];
for (const [n, c, u, p, q, m, cb] of EJEMPLOS) {
  productos.push([
    { value: n, type: String }, { value: c, type: String }, { value: u, type: String },
    { value: p, type: Number, format: '#,##0.00' }, { value: q, type: Number, format: '0' }, { value: m, type: Number, format: '0' },
    { value: cb, type: String, format: '@' },
  ]);
}
for (let i = 0; i < FILAS_CON_FORMATO_TEXTO; i++) {
  productos.push([null, null, null, null, null, null, { value: '', type: String, format: '@' }]);
}

const texto = (t, estilo = {}) => [{ value: t, type: String, ...estilo }];
const instrucciones = [
  texto('Importar productos en Carpa', { fontWeight: 'bold', fontSize: 14 }),
  texto(''),
  texto('1. Completá la hoja "Productos": una fila por producto. Borrá los 3 ejemplos antes de cargar los tuyos.'),
  texto('2. Las únicas columnas obligatorias son Nombre y Precio. Las demás se pueden dejar vacías.'),
  texto('3. Las columnas se reconocen por el encabezado (primera fila), en cualquier orden. No cambies el texto de los encabezados.'),
  texto('4. En Carpa: Inventario → "Importar productos" → elegí este archivo (o un .csv) o pegá las filas desde Excel.'),
  texto('5. Antes de guardar vas a ver una vista previa con los errores de cada fila. Si hay algún error no se guarda nada.'),
  texto(''),
  texto('Columnas', { fontWeight: 'bold' }),
  texto('Nombre (obligatorio): hasta 150 caracteres. No puede repetirse.'),
  texto('Categoría: hasta 80 caracteres. Sirve para filtrar en Vender.'),
  texto('Unidad: hasta 30 caracteres (unidad, kg, frasco…). Si queda vacía se usa "unidad".'),
  texto('Precio (obligatorio): 8500 · 8.500 · 8.500,50 · 8500,5. Sin letras.'),
  texto('Cantidad que llevan: número entero de 0 o más. Se registra como carga inicial del evento activo (hace falta un evento activo).'),
  texto('Avisar cuando queden: número entero de 0 o más. Con ese stock o menos el producto se marca en amarillo.'),
  texto('Código de barras: el que lee el lector USB. Hasta 50 caracteres, sin repetir entre productos.'),
  texto(''),
  texto('Código de barras: cuidado con Excel', { fontWeight: 'bold' }),
  texto('Excel convierte los números largos a notación científica (7,79E+12) y borra los ceros del principio: el código se pierde.'),
  texto('Por eso la columna "Código de barras" de esta plantilla ya está en formato Texto. Si armás tu propio archivo, formateá esa columna como Texto ANTES de escribir los códigos.'),
  texto('Si un código llega como 7,79E+12 o como número, esa fila se marca con error y no se importa.'),
  texto(''),
  texto('Productos que ya existen', { fontWeight: 'bold' }),
  texto('Si un nombre ya existe en Carpa, la fila se avisa y se omite: no se pisan el precio, el stock ni el código del producto existente.'),
  texto(''),
  texto('Límites', { fontWeight: 'bold' }),
  texto('Archivo de hasta 5 MB y hasta 2000 filas. Formatos: .xlsx, .csv (separado por ; o ,) o pegado desde Excel.'),
];

const hojas = [
  { sheet: 'Productos', data: productos, columns: [{ width: 34 }, { width: 18 }, { width: 12 }, { width: 14 }, { width: 22 }, { width: 24 }, { width: 22 }], stickyRowsCount: 1 },
  { sheet: 'Instrucciones', data: instrucciones, columns: [{ width: 140 }] },
];

for (const destino of ['docs/plantilla_productos_carpa.xlsx', 'public/plantilla_productos_carpa.xlsx']) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  await writeXlsxFile(hojas).toFile(destino);
  console.log('escrito', destino, fs.statSync(destino).size, 'bytes');
}
