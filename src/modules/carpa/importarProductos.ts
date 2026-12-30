// Lectura de archivos para "Importar productos" (Carpa): .xlsx, .csv o texto pegado desde Excel.
// Solo arma las filas en el formato que espera el backend; las validaciones de verdad las hace el servidor.
// La librería de .xlsx (read-excel-file) se carga recién cuando se elige un .xlsx.

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_FILAS = 2000;

/** Encabezados exactos de la plantilla (hoja "Productos"). Mantener igual a scripts/generar_plantilla_productos.mjs */
export const ENCABEZADOS = ['Nombre', 'Categoría', 'Unidad', 'Precio', 'Cantidad que llevan', 'Avisar cuando queden', 'Código de barras'] as const;

export type CampoImport = 'nombre' | 'categoria' | 'unidad' | 'precio' | 'cantidad' | 'stock_minimo' | 'codigo_barras';

export interface FilaImport {
  fila: number;                    // número de fila en el archivo original (1 = encabezado)
  nombre: string;
  categoria: string;
  unidad: string;
  precio: string | number;
  cantidad: string | number;
  stock_minimo: string | number;
  codigo_barras: string | number;  // si es número (celda de Excel numérica) el servidor lo rechaza
}

export interface Lectura {
  filas: FilaImport[];
  /** Avisos de lectura (columnas ignoradas, etc.). No bloquean. */
  avisos: string[];
}

export class ErrorLectura extends Error {}

const SINONIMOS: Record<CampoImport, string[]> = {
  nombre: ['nombre', 'producto', 'nombre del producto', 'descripcion', 'articulo'],
  categoria: ['categoria', 'rubro'],
  unidad: ['unidad', 'unidad de medida'],
  precio: ['precio', 'precio de venta', 'precio venta', 'precio unitario', 'valor'],
  cantidad: ['cantidad que llevan', 'cantidad', 'cantidad inicial', 'carga inicial', 'stock', 'stock inicial', 'llevan'],
  stock_minimo: ['avisar cuando queden', 'stock minimo', 'minimo', 'avisar', 'alerta'],
  codigo_barras: ['codigo de barras', 'codigo', 'codigo barras', 'ean', 'cod barras', 'cod de barras'],
};

function normalizar(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function campoDeEncabezado(celda: unknown): CampoImport | null {
  const n = normalizar(celda);
  if (!n) return null;
  for (const campo of Object.keys(SINONIMOS) as CampoImport[]) if (SINONIMOS[campo].includes(n)) return campo;
  return null;
}

// Orden de las columnas cuando se pega SIN encabezados (formato anterior: nombre, categoría, unidad, precio, avisar)
const ORDEN_SIN_ENCABEZADO: CampoImport[] = ['nombre', 'categoria', 'unidad', 'precio', 'stock_minimo', 'cantidad', 'codigo_barras'];

type Celda = string | number | boolean | Date | null | undefined;

function celdaAValor(c: Celda): string | number {
  if (c === null || c === undefined) return '';
  if (typeof c === 'number') return c;
  if (c instanceof Date) return c.toISOString().slice(0, 10);
  return String(c).trim();
}

/** Convierte una matriz (filas × columnas) en filas de importación. `numeroBase` = fila del archivo de la primera fila de la matriz. */
export function matrizAFilas(matriz: Celda[][], numeroBase = 1): Lectura {
  const avisos: string[] = [];
  // Ignorar filas completamente vacías pero conservar su número de fila original
  const conNumero = matriz.map((fila, i) => ({ fila, n: numeroBase + i }))
    .filter(x => x.fila.some(c => String(c ?? '').trim() !== ''));
  if (!conNumero.length) throw new ErrorLectura('El archivo no tiene filas con datos.');

  const primera = conNumero[0].fila;
  const mapaEnc = primera.map(campoDeEncabezado);
  const tieneEncabezado = mapaEnc.includes('nombre') || mapaEnc.filter(Boolean).length >= 2;

  let columnas: (CampoImport | null)[];
  let datos = conNumero;
  if (tieneEncabezado) {
    columnas = mapaEnc;
    datos = conNumero.slice(1);
    const vistos = new Set<CampoImport>();
    columnas = columnas.map(c => { if (c && vistos.has(c)) return null; if (c) vistos.add(c); return c; });
    if (!vistos.has('nombre')) throw new ErrorLectura('No encontré la columna "Nombre" en la primera fila. Usá la plantilla o escribí los encabezados.');
    if (!vistos.has('precio')) throw new ErrorLectura('No encontré la columna "Precio" en la primera fila. Usá la plantilla o escribí los encabezados.');
    const ignoradas = primera.map((c, i) => (!columnas[i] && String(c ?? '').trim() ? String(c).trim() : '')).filter(Boolean);
    if (ignoradas.length) avisos.push(`Columnas que no se reconocieron y se ignoran: ${ignoradas.join(', ')}.`);
  } else {
    columnas = ORDEN_SIN_ENCABEZADO.slice(0, Math.max(primera.length, 5));
    avisos.push('No hay fila de encabezados: se usó el orden nombre, categoría, unidad, precio, avisar cuando queden, cantidad, código de barras.');
  }

  if (!datos.length) throw new ErrorLectura('El archivo tiene encabezados pero ningún producto.');
  if (datos.length > MAX_FILAS) throw new ErrorLectura(`Son demasiadas filas: el máximo es ${MAX_FILAS} por importación (el archivo tiene ${datos.length}). Dividilo en partes.`);

  const filas: FilaImport[] = datos.map(({ fila, n }) => {
    const o: FilaImport = { fila: n, nombre: '', categoria: '', unidad: '', precio: '', cantidad: '', stock_minimo: '', codigo_barras: '' };
    columnas.forEach((campo, i) => { if (campo) (o as unknown as Record<string, unknown>)[campo] = celdaAValor(fila[i]); });
    return o;
  });
  return { filas, avisos };
}

// ── CSV / texto pegado ───────────────────────────────────────────────────────

/** Decodifica bytes de un CSV: UTF-8 estricto y, si no es válido, Windows-1252 (el "CSV" de Excel en español). */
export function decodificarCSV(bytes: ArrayBuffer): string {
  let texto: string;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { texto = new TextDecoder('windows-1252').decode(bytes); }
  return texto.replace(/^\uFEFF/, '');
}

function detectarSeparador(texto: string): string {
  // Se mira la primera línea no vacía fuera de comillas
  const linea = texto.split(/\r\n|\n|\r/).find(l => l.trim() !== '') ?? '';
  let enComillas = false; const cuenta: Record<string, number> = { '\t': 0, ';': 0, ',': 0 };
  for (const ch of linea) {
    if (ch === '"') enComillas = !enComillas;
    else if (!enComillas && ch in cuenta) cuenta[ch]++;
  }
  if (cuenta['\t'] > 0) return '\t';
  if (cuenta[';'] > 0 && cuenta[';'] >= cuenta[',']) return ';';
  if (cuenta[','] > 0) return ',';
  return '\t';
}

/** Parser de CSV/TSV con comillas ("" = comilla), saltos de línea dentro de comillas y cualquier separador. */
export function parsearDelimitado(texto: string, sep = detectarSeparador(texto)): string[][] {
  const filas: string[][] = [];
  let fila: string[] = []; let celda = ''; let enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (enComillas) {
      if (ch === '"') { if (texto[i + 1] === '"') { celda += '"'; i++; } else enComillas = false; }
      else celda += ch;
    } else if (ch === '"' && celda === '') enComillas = true;
    else if (ch === sep) { fila.push(celda); celda = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(celda); celda = ''; filas.push(fila); fila = [];
    } else celda += ch;
  }
  if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
  return filas;
}

export function leerTexto(texto: string): Lectura {
  const t = texto.replace(/^\uFEFF/, '');
  if (!t.trim()) throw new ErrorLectura('No hay nada para leer.');
  return matrizAFilas(parsearDelimitado(t));
}

// ── Archivos ────────────────────────────────────────────────────────────────

export async function leerArchivo(file: File): Promise<Lectura> {
  if (file.size > MAX_BYTES) throw new ErrorLectura(`El archivo pesa ${(file.size / 1048576).toFixed(1)} MB y el máximo es 5 MB.`);
  if (file.size === 0) throw new ErrorLectura('El archivo está vacío.');
  const nombre = file.name.toLowerCase();
  if (nombre.endsWith('.xlsx')) {
    // Se carga solo acá: no pesa en el resto del sistema
    const { default: readExcelFile } = await import('read-excel-file/browser') as unknown as {
      default: (f: File) => Promise<{ sheet: string; data: Celda[][] }[]>;
    };
    let hojas: { sheet: string; data: Celda[][] }[];
    try { hojas = await readExcelFile(file); }
    catch { throw new ErrorLectura('No se pudo leer el archivo .xlsx. Verificá que no esté dañado ni protegido con contraseña.'); }
    const hoja = hojas.find(h => normalizar(h.sheet) === 'productos') ?? hojas[0];
    if (!hoja) throw new ErrorLectura('El archivo .xlsx no tiene hojas.');
    const matriz = hoja.data;
    return matrizAFilas(matriz);
  }
  if (nombre.endsWith('.csv') || nombre.endsWith('.txt') || nombre.endsWith('.tsv')) {
    return leerTexto(decodificarCSV(await file.arrayBuffer()));
  }
  if (nombre.endsWith('.xls')) throw new ErrorLectura('El formato .xls (Excel antiguo) no se puede leer. Guardalo como .xlsx o .csv.');
  throw new ErrorLectura('Formato no soportado. Subí un archivo .xlsx o .csv.');
}
