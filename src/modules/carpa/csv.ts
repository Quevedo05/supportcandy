// Utilidades de exportación CSV compartidas por Resumen e Historial (separador ';', decimales con coma, BOM para Excel es-AR)

// Neutraliza inyección de fórmulas y escapa separadores/comillas/saltos de línea
export function csvCell(val: string | number | null | undefined): string {
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace('.', ',');
  }
  const s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) return "'" + s.replace(/[\r\n]+/g, ' ');
  if (s.includes(';') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(';');
}

// "Fiesta Verano 2027 / Playa" → "Fiesta_Verano_2027_Playa" (para nombres de archivo)
export function slugArchivo(texto: string): string {
  const s = texto
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return s || 'evento';
}

export function descargarCSV(nombreArchivo: string, lineas: string[]) {
  const csv = '\uFEFF' + lineas.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
