/**
 * Migración v2 — Formularios Desarrollo Minero y Formalización Minera
 *
 * Qué hace:
 *  1. Actualiza `programa` para incluir el tipo de persona (PF / PJ)
 *  2. Agrega el selector "Número de proveedores" si no existe
 *  3. Agrega `condicion` a los campos de proveedores existentes
 *
 * Idempotente: se puede correr más de una vez sin duplicar campos.
 */

require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./connection');

// ─── Slugs del selector de cantidad de proveedores ───────────────────────────
const SLUG_SELECTOR_DM = 'cf_numero_de_proveedores_tramo_70';
const SLUG_SELECTOR_FM = 'cf_numero_de_proveedores';

// ─── Condicion por número de proveedor ───────────────────────────────────────
function condicionProveedor(num) {
  if (num === 1) return { valor: ['1', '2', '3', '4'] };
  if (num === 2) return { valor: ['2', '3', '4'] };
  if (num === 3) return { valor: ['3', '4'] };
  if (num === 4) return { valor: ['4'] };
  return null; // sin condicion especial (ARCA, CBU del proveedor)
}

// Detecta a qué número de proveedor corresponde un campo por su label
function detectarNumeroProveedor(label) {
  if (/proveedor\s*4/i.test(label)) return 4;
  if (/proveedor\s*3/i.test(label)) return 3;
  if (/proveedor\s*2/i.test(label)) return 2;
  if (/proveedor\s*1/i.test(label)) return 1;
  return null;
}

// Devuelve true si el label es de un campo de proveedor (presupuesto, ARCA, CBU)
function esCampoProveedor(label) {
  return /proveedor/i.test(label);
}

// ─── Actualizar un formulario ─────────────────────────────────────────────────
async function migrarFormulario(form, nuevPrograma, selectorSlug, selectorLabel, selectorDescripcion) {
  let campos = form.campos;

  // 1. Actualizar programa si cambió
  if (form.programa !== nuevPrograma) {
    await pool.query('UPDATE formularios SET programa = ?, nombre = ? WHERE formularioId = ?', [
      nuevPrograma,
      nuevPrograma,
      form.formularioId,
    ]);
    console.log(`  ✓ programa actualizado: "${form.programa}" → "${nuevPrograma}"`);
  } else {
    console.log(`  · programa ya correcto: "${form.programa}"`);
  }

  // 2. Verificar si ya existe el selector
  const yaExiste = campos.some((c) => c.campo === selectorSlug);

  if (!yaExiste) {
    // Calcular orden: justo antes del primer proveedor
    const ordenesProveedores = campos
      .filter((c) => esCampoProveedor(c.label))
      .map((c) => c.orden);
    const ordenAntes = ordenesProveedores.length > 0 ? Math.min(...ordenesProveedores) - 0.5 : 16.5;

    const selectorCampo = {
      id: uuidv4(),
      label: selectorLabel,
      campo: selectorSlug,
      tipo: 'selector',
      requerido: true,
      orden: ordenAntes,
      opciones: ['1', '2', '3', '4'],
      descripcion: selectorDescripcion,
    };

    campos = [...campos, selectorCampo];
    console.log(`  ✓ selector "${selectorLabel}" agregado (orden ${ordenAntes})`);
  } else {
    console.log(`  · selector ya existe: "${selectorLabel}"`);
  }

  // 3. Agregar condicion a los campos de proveedores
  let cambiosCampos = 0;
  campos = campos.map((c) => {
    if (!esCampoProveedor(c.label)) return c;

    const num = detectarNumeroProveedor(c.label);

    // Si ya tiene condicion apuntando al slug correcto, no tocar
    if (c.condicion && c.condicion.campo === selectorSlug) return c;

    if (num !== null) {
      const cond = condicionProveedor(num);
      if (cond) {
        cambiosCampos++;
        return { ...c, condicion: { campo: selectorSlug, ...cond } };
      }
    }

    // Campos de proveedor sin número específico (ARCA del proveedor, CBU del proveedor)
    // → siempre visible cuando hay al menos 1 proveedor
    if (!c.condicion) {
      cambiosCampos++;
      return { ...c, condicion: { campo: selectorSlug, valor: ['1', '2', '3', '4'] } };
    }

    return c;
  });

  if (cambiosCampos > 0) {
    console.log(`  ✓ condicion agregada a ${cambiosCampos} campos de proveedor`);
  } else {
    console.log(`  · condiciones de proveedores ya correctas`);
  }

  // 4. Guardar campos actualizados
  await pool.query('UPDATE formularios SET campos = ? WHERE formularioId = ?', [
    JSON.stringify(campos),
    form.formularioId,
  ]);
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function migrate() {
  console.log('Iniciando migración formularios minero v2...\n');

  const [rows] = await pool.query(`
    SELECT formularioId, nombre, programa, campos, personas_fisicas, personas_juridicas
    FROM formularios
    WHERE programa LIKE '%DESARROLLO MINERO%'
       OR programa LIKE '%FORMALIZACION MINERA%'
       OR programa LIKE '%FORMALIZACIÓN MINERA%'
       OR programa LIKE '%Desarrollo Minero%'
       OR programa LIKE '%Formalización Minera%'
  `);

  if (rows.length === 0) {
    console.log('No se encontraron formularios de Desarrollo Minero o Formalización Minera.');
    return;
  }

  console.log(`Se encontraron ${rows.length} formularios para migrar:\n`);

  for (const row of rows) {
    const campos = typeof row.campos === 'string' ? JSON.parse(row.campos) : row.campos;
    const form = { ...row, campos };

    const esDM = /desarrollo minero/i.test(form.programa);
    const esFM = /formali[zs]aci[oó]n minera/i.test(form.programa);

    const esPF = form.personas_fisicas === 1;
    const esPJ = form.personas_juridicas === 1;

    let nuevoPrograma = form.programa;

    if (esDM) {
      nuevoPrograma = esPF
        ? 'Desarrollo Minero — Persona Física'
        : esPJ
        ? 'Desarrollo Minero — Persona Jurídica'
        : form.programa;
    } else if (esFM) {
      nuevoPrograma = esPF
        ? 'Formalización Minera — Persona Física'
        : esPJ
        ? 'Formalización Minera — Persona Jurídica'
        : form.programa;
    }

    const selectorSlug = esDM ? SLUG_SELECTOR_DM : SLUG_SELECTOR_FM;
    const selectorLabel = esDM
      ? 'Número de proveedores (Tramo 70%)'
      : 'Número de proveedores';
    const selectorDescripcion = esDM
      ? 'Documentación de proveedores — Tramo 70%'
      : 'Documentación de proveedores (hasta 4)';

    console.log(`[${form.formularioId}] "${form.nombre}"`);
    await migrarFormulario(form, nuevoPrograma, selectorSlug, selectorLabel, selectorDescripcion);
    console.log('');
  }

  await pool.end();
  console.log('Migración formularios minero v2 completada.');
}

migrate().catch((err) => {
  console.error('Migración falló:', err.message);
  process.exit(1);
});
