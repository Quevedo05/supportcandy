/**
 * Seed — Pequeños Emprendedores de Rivadavia
 * Crea el formulario en la DB y lo publica en el portal de créditos.
 * Idempotente: no duplica si ya existe.
 */

require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./connection');

// ─── Helpers ──────────────────────────────────────────────────────────────────
function slug(label) {
  return 'cf_' + label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 40);
}

function campo(label, tipo, requerido, orden, extras = {}) {
  return { id: uuidv4(), label, campo: slug(label), tipo, requerido, orden, ...extras };
}

const SELECTOR_SLUG = 'cf_numero_de_proveedores';

const DEPARTAMENTOS = [
  'Capital', 'Rivadavia', 'Rawson', 'Santa Lucía', 'Chimbas', 'Pocito',
  'Caucete', 'Albardón', 'Sarmiento', 'Jáchal', '25 de Mayo', '9 de Julio',
  'San Martín', 'Iglesia', 'Calingasta', 'Angaco', 'Valle Fértil', 'Ullum', 'Zonda',
];

const RUBROS = [
  'Alimentos', 'Bebidas', 'Textil', 'Servicios',
  'Trabajo en madera, vidrio y cerámica', 'Calzados', 'TICs',
  'Arte, diseño y decoración', 'Turismo', 'Educación', 'Salud', 'Otra',
];

const campos = [
  // Datos del solicitante
  campo('Nombre y Apellido',     'texto',    true,  1,  { placeholder: 'Ej: Juan García',           descripcion: 'Datos del solicitante' }),
  campo('CUIT/CUIL',             'texto',    true,  2,  { placeholder: 'Ej: 20-12345678-9',         descripcion: 'Datos del solicitante' }),
  campo('Teléfono celular',      'texto',    true,  3,  { placeholder: 'Ej: 2644000000',            descripcion: 'Datos del solicitante' }),
  campo('Correo electrónico',    'texto',    true,  4,  { placeholder: 'Ej: ejemplo@correo.com',    descripcion: 'Datos del solicitante' }),

  // Datos del emprendimiento
  campo('Domicilio donde desarrolla su emprendimiento', 'texto', true, 5, { placeholder: 'Calle, número, barrio', descripcion: 'Datos del emprendimiento' }),
  campo('Departamento', 'selector', true, 6, { opciones: DEPARTAMENTOS, descripcion: 'Datos del emprendimiento' }),
  campo('Actividad que desarrolla', 'texto', true, 7, {
    placeholder: 'Mencione la actividad que figura en su constancia de inscripción en ARCA',
    descripcion: 'Datos del emprendimiento',
  }),
  campo('Fecha de inicio de actividades', 'fecha', true, 8, { descripcion: 'Datos del emprendimiento' }),
  campo('Rubro del emprendimiento', 'selector', true, 9, { opciones: RUBROS, descripcion: 'Datos del emprendimiento' }),
  campo('Descripción del proyecto', 'textarea', true, 10, {
    placeholder: 'Describa el problema que soluciona, el producto/servicio que ofrece, cómo lo produce/ofrece y si tiene ventas ya realizadas',
    descripcion: 'Datos del emprendimiento',
  }),
  campo('Equipo de trabajo del emprendimiento', 'textarea', false, 11, {
    placeholder: 'Describa brevemente el rol de cada miembro del equipo. Si no cuenta con equipo, indíquelo',
    descripcion: 'Datos del emprendimiento',
  }),
  campo('Impacto que genera su proyecto', 'textarea', true, 12, {
    placeholder: 'Describa el impacto social, ambiental y/o económico de su emprendimiento',
    descripcion: 'Datos del emprendimiento',
  }),
  campo('Destino de aplicación de los fondos solicitados', 'textarea', true, 13, {
    placeholder: 'Describa qué desea adquirir con los fondos solicitados',
    descripcion: 'Datos del emprendimiento',
  }),
  campo('¿Cómo ayudarían las adquisiciones a su emprendimiento?', 'textarea', true, 14, { descripcion: 'Datos del emprendimiento' }),

  // Documentación del solicitante
  campo('Foto del emprendimiento 1',                    'archivo', true,  15, { descripcion: 'Documentación del solicitante' }),
  campo('Foto del emprendimiento 2',                    'archivo', false, 16, { descripcion: 'Documentación del solicitante' }),
  campo('Foto del emprendimiento 3',                    'archivo', false, 17, { descripcion: 'Documentación del solicitante' }),
  campo('Copia de DNI / LC / LE / CE',                 'archivo', true,  18, { descripcion: 'Documentación del solicitante' }),
  campo('Constancia de inscripción en ARCA (si corresponde)', 'archivo', false, 19, { descripcion: 'Documentación del solicitante' }),

  // Selector de proveedores
  campo('Número de proveedores', 'selector', true, 20, { opciones: ['1','2','3','4'], descripcion: 'Documentación de proveedores' }),

  // Proveedor 1
  campo('Presupuesto Proveedor 1',   'archivo', true,  21, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['1','2','3','4'] } }),
  campo('CBU/CVU Proveedor 1',       'archivo', true,  22, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['1','2','3','4'] } }),
  campo('Constancia ARCA Proveedor 1','archivo', true,  23, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['1','2','3','4'] } }),
  // Proveedor 2
  campo('Presupuesto Proveedor 2',   'archivo', false, 24, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['2','3','4'] } }),
  campo('CBU/CVU Proveedor 2',       'archivo', false, 25, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['2','3','4'] } }),
  campo('Constancia ARCA Proveedor 2','archivo', false, 26, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['2','3','4'] } }),
  // Proveedor 3
  campo('Presupuesto Proveedor 3',   'archivo', false, 27, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['3','4'] } }),
  campo('CBU/CVU Proveedor 3',       'archivo', false, 28, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['3','4'] } }),
  campo('Constancia ARCA Proveedor 3','archivo', false, 29, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['3','4'] } }),
  // Proveedor 4
  campo('Presupuesto Proveedor 4',   'archivo', false, 30, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['4'] } }),
  campo('CBU/CVU Proveedor 4',       'archivo', false, 31, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['4'] } }),
  campo('Constancia ARCA Proveedor 4','archivo', false, 32, { descripcion: 'Documentación de proveedores', condicion: { campo: SELECTOR_SLUG, valor: ['4'] } }),
];

const PROGRAMA = 'Pequeños Emprendedores de Rivadavia';
const URL_EXTERNA = 'https://rivaplus.rivadavia.gob.ar/planproductivo';

async function seed() {
  console.log('Seed — Pequeños Emprendedores de Rivadavia\n');

  // ── 1. Formulario ────────────────────────────────────────────────────────────
  const [existentes] = await pool.query(
    'SELECT formularioId FROM formularios WHERE programa = ?',
    [PROGRAMA]
  );

  if (existentes.length > 0) {
    console.log(`✓ Formulario ya existe (${existentes[0].formularioId}), saltando.`);
  } else {
    const formularioId = uuidv4();
    await pool.query(
      `INSERT INTO formularios
         (formularioId, nombre, programa, descripcion, activo, campos, personas_fisicas, personas_juridicas)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        formularioId,
        PROGRAMA,
        PROGRAMA,
        'Programa de financiamiento para pequeños emprendedores del departamento Rivadavia. Aporte No Reembolsable de hasta $1.250.000 para adquisición de bienes de capital, insumos y materias primas.',
        1,
        JSON.stringify(campos),
        1,
        0,
      ]
    );
    console.log(`✓ Formulario creado: ${formularioId} (${campos.length} campos)`);
  }

  // ── 2. Crédito en portal ─────────────────────────────────────────────────────
  const [creditoExistente] = await pool.query(
    'SELECT id FROM creditos_publicados WHERE nombre = ?',
    [PROGRAMA]
  );

  if (creditoExistente.length > 0) {
    console.log(`✓ Crédito ya publicado (${creditoExistente[0].id}), saltando.`);
  } else {
    const creditoId = uuidv4();
    await pool.query(
      `INSERT INTO creditos_publicados (id, nombre, descripcion, monto, condiciones, url_externa, activo, orden)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        creditoId,
        PROGRAMA,
        'Financiamiento para emprendedores del departamento Rivadavia. Destinado a la adquisición de bienes de capital, insumos, herramientas y materias primas necesarias para el desarrollo del proyecto.',
        'hasta $1.250.000',
        'ANR · Sin devolución · Solo Rivadavia',
        URL_EXTERNA,
        1,
        0,
      ]
    );
    console.log(`✓ Crédito publicado en portal: ${creditoId}`);
    console.log(`  URL: ${URL_EXTERNA}`);
  }

  await pool.end();
  console.log('\nSeed completado.');
}

seed().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
