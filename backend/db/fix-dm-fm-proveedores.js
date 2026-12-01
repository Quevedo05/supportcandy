/**
 * Agrega los campos de Tramo 70% (selector + presupuestos/CBU/ARCA por proveedor)
 * a los formularios de Desarrollo Minero y Formalización Minera que los tengan incompletos.
 * Idempotente: no duplica campos existentes.
 */
require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./connection');

const SLUG_SELECTOR_DM = 'cf_numero_de_proveedores_tramo_70';
const SLUG_SELECTOR_FM = 'cf_numero_de_proveedores';

function camposTramo70DM() {
  return [
    { label: 'Número de proveedores (Tramo 70%)', campo: SLUG_SELECTOR_DM, tipo: 'selector', requerido: true, orden: 16.5, opciones: ['1','2','3','4'], descripcion: 'Documentación de proveedores — Tramo 70%' },
    { label: 'Presupuesto Formal Proveedor 1 (Tramo 70%)', campo: 'cf_presupuesto_formal_proveedor_1_tramo_70', tipo: 'archivo', requerido: true,  orden: 17, descripcion: 'Documentación de proveedores — Tramo 70%', condicion: { campo: SLUG_SELECTOR_DM, valor: ['1','2','3','4'] } },
    { label: 'Presupuesto Formal Proveedor 2 (Tramo 70%)', campo: 'cf_presupuesto_formal_proveedor_2_tramo_70', tipo: 'archivo', requerido: false, orden: 18, descripcion: 'Documentación de proveedores — Tramo 70%', condicion: { campo: SLUG_SELECTOR_DM, valor: ['2','3','4'] } },
    { label: 'Presupuesto Formal Proveedor 3 (Tramo 70%)', campo: 'cf_presupuesto_formal_proveedor_3_tramo_70', tipo: 'archivo', requerido: false, orden: 19, descripcion: 'Documentación de proveedores — Tramo 70%', condicion: { campo: SLUG_SELECTOR_DM, valor: ['3','4'] } },
    { label: 'Presupuesto Formal Proveedor 4 (Tramo 70%)', campo: 'cf_presupuesto_formal_proveedor_4_tramo_70', tipo: 'archivo', requerido: false, orden: 20, descripcion: 'Documentación de proveedores — Tramo 70%', condicion: { campo: SLUG_SELECTOR_DM, valor: ['4'] } },
    { label: 'Constancia de inscripción en ARCA del proveedor (Tramo 70%)', campo: 'cf_constancia_de_inscripcion_en_arca_del_p', tipo: 'archivo', requerido: true,  orden: 21, descripcion: 'Documentación de proveedores — Tramo 70%', condicion: { campo: SLUG_SELECTOR_DM, valor: ['1','2','3','4'] } },
    { label: 'Constancia de CBU del proveedor (Tramo 70%)', campo: 'cf_constancia_de_cbu_del_proveedor_tramo_7', tipo: 'archivo', requerido: true,  orden: 22, descripcion: 'Documentación de proveedores — Tramo 70%', condicion: { campo: SLUG_SELECTOR_DM, valor: ['1','2','3','4'] } },
  ];
}

function camposTramo70FM() {
  return [
    { label: 'Número de proveedores', campo: SLUG_SELECTOR_FM, tipo: 'selector', requerido: true, orden: 10.5, opciones: ['1','2','3','4'], descripcion: 'Documentación de proveedores' },
    { label: 'Presupuesto Formal Proveedor 1', campo: 'cf_presupuesto_formal_proveedor_1', tipo: 'archivo', requerido: true,  orden: 11, descripcion: 'Documentación de proveedores', condicion: { campo: SLUG_SELECTOR_FM, valor: ['1','2','3','4'] } },
    { label: 'Presupuesto Formal Proveedor 2', campo: 'cf_presupuesto_formal_proveedor_2', tipo: 'archivo', requerido: false, orden: 12, descripcion: 'Documentación de proveedores', condicion: { campo: SLUG_SELECTOR_FM, valor: ['2','3','4'] } },
    { label: 'Presupuesto Formal Proveedor 3', campo: 'cf_presupuesto_formal_proveedor_3', tipo: 'archivo', requerido: false, orden: 13, descripcion: 'Documentación de proveedores', condicion: { campo: SLUG_SELECTOR_FM, valor: ['3','4'] } },
    { label: 'Presupuesto Formal Proveedor 4', campo: 'cf_presupuesto_formal_proveedor_4', tipo: 'archivo', requerido: false, orden: 14, descripcion: 'Documentación de proveedores', condicion: { campo: SLUG_SELECTOR_FM, valor: ['4'] } },
    { label: 'Constancia ARCA del proveedor',   campo: 'cf_constancia_arca_del_proveedor',   tipo: 'archivo', requerido: true,  orden: 15, descripcion: 'Documentación de proveedores', condicion: { campo: SLUG_SELECTOR_FM, valor: ['1','2','3','4'] } },
    { label: 'Constancia CBU del proveedor',    campo: 'cf_constancia_cbu_del_proveedor',    tipo: 'archivo', requerido: true,  orden: 16, descripcion: 'Documentación de proveedores', condicion: { campo: SLUG_SELECTOR_FM, valor: ['1','2','3','4'] } },
  ];
}

async function fixFormulario(formularioId, programa, camposNuevos) {
  const [rows] = await pool.query('SELECT campos FROM formularios WHERE formularioId = ?', [formularioId]);
  if (!rows.length) { console.log(`  · No encontrado: ${formularioId}`); return; }

  let campos;
  try { campos = typeof rows[0].campos === 'string' ? JSON.parse(rows[0].campos) : rows[0].campos; }
  catch { campos = []; }

  const slugsExistentes = new Set(campos.map(c => c.campo));
  const camposAgregar = camposNuevos.filter(c => !slugsExistentes.has(c.campo));

  if (camposAgregar.length === 0) {
    console.log(`  · Todos los campos ya existen en "${programa}"`);
    return;
  }

  const camposConId = camposAgregar.map(c => ({ id: uuidv4(), ...c }));
  const camposFinales = [...campos, ...camposConId].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));

  await pool.query('UPDATE formularios SET campos = ? WHERE formularioId = ?', [JSON.stringify(camposFinales), formularioId]);
  console.log(`  ✓ Agregados ${camposConId.length} campos a "${programa}": ${camposConId.map(c => c.label).join(', ')}`);
}

async function main() {
  console.log('Fix: campos Tramo 70% para DM y FM\n');

  const [rows] = await pool.query(
    `SELECT formularioId, programa FROM formularios
     WHERE (programa LIKE '%Desarrollo Minero%' OR programa LIKE '%Formali%Minera%')
     AND activo = 1`
  );

  if (!rows.length) { console.log('No se encontraron formularios activos de DM o FM.'); await pool.end(); return; }

  for (const f of rows) {
    console.log(`[${f.formularioId}] "${f.programa}"`);
    if (/desarrollo minero/i.test(f.programa)) {
      await fixFormulario(f.formularioId, f.programa, camposTramo70DM());
    } else {
      await fixFormulario(f.formularioId, f.programa, camposTramo70FM());
    }
  }

  await pool.end();
  console.log('\nFix completado.');
}

main().catch(err => { console.error(err.message); process.exit(1); });
