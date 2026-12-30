'use strict';
// Utilidades compartidas de Carpa: hora de Argentina y precios/montos.

// ── Helper: parsear precio argentino ─────────────────────────────────────────
// Acepta: "8500", "8.500" (miles con punto), "8.500,50" (europeo), "8500.50" (anglosajón)
function parsearPrecio(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const str = raw.toString().trim();
  let normalizado;
  if (/,\d{1,2}$/.test(str)) {
    // Formato europeo con coma decimal: 8.500,50 → 8500.50
    normalizado = str.replace(/\./g, '').replace(',', '.');
  } else {
    const partes = str.split('.');
    if (partes.length === 2 && partes[1].length === 3) {
      // Punto como separador de miles: 8.500 → 8500
      normalizado = str.replace(/\./g, '');
    } else {
      normalizado = str.replace(/,/g, '');
    }
  }
  const num = parseFloat(normalizado);
  return isNaN(num) || num < 0 ? null : Math.round(num * 100) / 100;
}


// Hora de pared de Argentina ('YYYY-MM-DD HH:MM:SS'), sin conversión de zona en la base (ver routes/carpa.js)
const fmtParedAR = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
function paredAR(date) {
  const p = Object.fromEntries(fmtParedAR.formatToParts(date).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
const ahoraAR = () => paredAR(new Date());


module.exports = { parsearPrecio, paredAR, ahoraAR };
