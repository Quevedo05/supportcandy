/**
 * Fix: el selector "Número de proveedores" en DM/FM tiene
 * una condicion circular (apunta a sí mismo) que lo hace invisible.
 * Este script la elimina para que el selector siempre sea visible.
 */
require('dotenv').config();
const { pool } = require('./connection');

const SLUG_SELECTOR_DM = 'cf_numero_de_proveedores_tramo_70';
const SLUG_SELECTOR_FM = 'cf_numero_de_proveedores';

async function fixFormulario(formularioId, programa) {
  const [rows] = await pool.query('SELECT campos FROM formularios WHERE formularioId = ?', [formularioId]);
  if (!rows.length) { console.log(`  · No encontrado: ${formularioId}`); return; }

  let campos;
  try { campos = typeof rows[0].campos === 'string' ? JSON.parse(rows[0].campos) : rows[0].campos; }
  catch { campos = []; }

  let cambios = 0;
  const camposFixed = campos.map(c => {
    if (c.campo === SLUG_SELECTOR_DM || c.campo === SLUG_SELECTOR_FM) {
      if (c.condicion) {
        cambios++;
        const { condicion: _, ...rest } = c;
        return rest;
      }
    }
    return c;
  });

  if (cambios === 0) {
    console.log(`  · Sin condicion circular en "${programa}"`);
    return;
  }

  await pool.query('UPDATE formularios SET campos = ? WHERE formularioId = ?', [JSON.stringify(camposFixed), formularioId]);
  console.log(`  ✓ Condicion circular eliminada del selector en "${programa}"`);
}

async function main() {
  console.log('Fix: condicion circular en selector de proveedores DM/FM\n');

  const [rows] = await pool.query(
    `SELECT formularioId, programa FROM formularios
     WHERE programa LIKE '%Desarrollo Minero%' OR programa LIKE '%Formali%Minera%'`
  );

  if (!rows.length) { console.log('No se encontraron formularios de DM o FM.'); await pool.end(); return; }

  for (const f of rows) {
    console.log(`[${f.formularioId}] "${f.programa}"`);
    await fixFormulario(f.formularioId, f.programa);
  }

  await pool.end();
  console.log('\nFix completado.');
}

main().catch(err => { console.error(err.message); process.exit(1); });
