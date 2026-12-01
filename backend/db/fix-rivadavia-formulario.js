// Desactiva el formulario de Rivadavia para que no aparezca como formulario interno.
// El crédito se publica vía creditos_publicados (con redirect externo).
require('dotenv').config();
const { pool } = require('./connection');

async function fix() {
  const [r] = await pool.query(
    "UPDATE formularios SET activo = 0 WHERE programa = 'Pequeños Emprendedores de Rivadavia' AND activo = 1"
  );
  console.log(r.affectedRows > 0
    ? '✓ Formulario Rivadavia desactivado (se muestra vía portal de créditos).'
    : '· Formulario ya estaba inactivo, nada que hacer.');
  await pool.end();
}

fix().catch(err => { console.error(err.message); process.exit(1); });
