/**
 * Limpia formularios duplicados de Desarrollo Minero y Formalización Minera.
 * Para cada combinación (programa base + tipo de persona), conserva el formulario
 * con más campos y elimina los restantes.
 */

require('dotenv').config();
const { pool } = require('./connection');

function getBasePrograma(programa) {
  if (/desarrollo minero/i.test(programa)) return 'Desarrollo Minero';
  if (/formali[zs]aci[oó]n minera/i.test(programa)) return 'Formalización Minera';
  return null;
}

async function dedup() {
  console.log('Buscando duplicados en formularios minero...\n');

  const [rows] = await pool.query(`
    SELECT formularioId, nombre, programa, personas_fisicas, personas_juridicas,
           JSON_LENGTH(campos) AS num_campos
    FROM formularios
    WHERE programa LIKE '%Desarrollo Minero%'
       OR programa LIKE '%Formalización Minera%'
       OR programa LIKE '%Formalizacion Minera%'
    ORDER BY JSON_LENGTH(campos) DESC
  `);

  // Agrupar por (base + tipo persona)
  const vistos = new Map(); // key → formularioId a conservar
  const eliminar = [];

  for (const row of rows) {
    const base = getBasePrograma(row.programa);
    if (!base) continue;
    const tipo = row.personas_fisicas ? 'PF' : row.personas_juridicas ? 'PJ' : 'ambos';
    const key = `${base}__${tipo}`;

    if (!vistos.has(key)) {
      vistos.set(key, row.formularioId);
      console.log(`  CONSERVAR [${key}]: "${row.nombre}" (${row.num_campos} campos)`);
    } else {
      eliminar.push({ id: row.formularioId, nombre: row.nombre, key });
    }
  }

  if (eliminar.length === 0) {
    console.log('\nNo se encontraron duplicados.');
    await pool.end();
    return;
  }

  console.log('\nDuplicados a eliminar:');
  for (const e of eliminar) {
    console.log(`  ELIMINAR [${e.key}]: "${e.nombre}" (${e.id})`);
  }

  const ids = eliminar.map((e) => e.id);
  const [result] = await pool.query(
    `DELETE FROM formularios WHERE formularioId IN (${ids.map(() => '?').join(',')})`,
    ids
  );

  console.log(`\n✓ ${result.affectedRows} formulario(s) eliminado(s).`);
  await pool.end();
}

dedup().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
