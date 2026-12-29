// Fechas del módulo carpa. Convención (igual que el backend): las fechas de ventas y movimientos
// son HORA DE PARED de Argentina; se muestran tal cual, sin convertir de zona, así se ve lo mismo
// desde cualquier navegador. Las fechas del evento son días ('YYYY-MM-DD').

const fmtAR = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** Ahora en Argentina: { dia: '2027-01-04', hora: '13:43' } */
export function ahoraAR(): { dia: string; hora: string } {
  const p = Object.fromEntries(fmtAR.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** '2027-01-04' o '2027-01-04T00:00:00.000Z' → '04/01/2027' */
export function fmtDia(s: string | null | undefined): string {
  if (!s) return '';
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

/** '2027-01-04T13:43:00.000Z' / '2027-01-04 13:43:00' (hora de pared) → '04/01/2027 13:43' */
export function fmtFechaHora(s: string | null | undefined): string {
  if (!s) return '';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : '';
}
