import { CampoFormulario, InfoFormulario } from '../types/formularios';

export interface PresetFormulario {
  info: InfoFormulario;
  campos: Omit<CampoFormulario, 'id'>[];
}

function c(
  label: string,
  tipo: CampoFormulario['tipo'],
  requerido: boolean,
  orden: number,
  extras: Partial<CampoFormulario> = {},
): Omit<CampoFormulario, 'id'> {
  const slug = 'cf_' + label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 40);
  return { label, campo: slug, tipo, requerido, orden, ...extras };
}

// ─── DESARROLLO MINERO ────────────────────────────────────────────────────────

const SELECTOR_PROVEEDORES_DM = 'cf_numero_de_proveedores_tramo_70';
const SELECTOR_PROVEEDORES_FM = 'cf_numero_de_proveedores';

const CAMPOS_DM_COMUN: Omit<CampoFormulario, 'id'>[] = [
  c('Departamento donde desarrolla la actividad minera', 'selector', true, 7, {
    opciones: ['IGLESIA', 'CALINGASTA', 'VALLE FÉRTIL', 'JÁCHAL', 'SARMIENTO', 'ANGACO'],
    descripcion: 'Datos de contacto y ubicación',
  }),
  c('Tipo de actividad minera', 'selector', true, 8, {
    opciones: ['Productor Minero', 'Comerciante Minero', 'Industrial Minero'],
    descripcion: 'Datos de contacto y ubicación',
  }),
  c('Descripción del proyecto minero', 'textarea', true, 9, {
    placeholder: 'Describa la actividad minera, los minerales a extraer o comercializar, y el destino de los fondos solicitados',
    descripcion: 'Descripción del proyecto',
  }),
  c('Destino de fondos', 'texto', true, 10, {
    placeholder: 'Ej: Compra de maquinaria de extracción, capital de trabajo para insumos',
    descripcion: 'Descripción del proyecto',
  }),
  c('Acreditación de domicilio real (factura de servicios, contrato de alquiler, comodato, etc.)', 'archivo', true, 13, {
    descripcion: 'Documentación del solicitante',
  }),
  c('Constancia de inscripción en ARCA', 'archivo', true, 14, {
    descripcion: 'Documentación del solicitante',
  }),
  c('Constancia Dirección General de Rentas San Juan (si corresponde)', 'archivo', false, 15, {
    descripcion: 'Documentación del solicitante',
  }),
  c('Certificado vigente de inscripción en el Registro de Productores, Comerciantes e Industriales Mineros (Ministerio de Minería de San Juan)', 'archivo', true, 16, {
    descripcion: 'Documentación del solicitante',
  }),

  // Selector de cantidad de proveedores — controla qué presupuestos se muestran
  c('Número de proveedores (Tramo 70%)', 'selector', true, 16.5, {
    opciones: ['1', '2', '3', '4'],
    descripcion: 'Documentación de proveedores — Tramo 70%',
  }),

  c('Presupuesto Formal Proveedor 1 (Tramo 70%)', 'archivo', true, 17, {
    descripcion: 'Documentación de proveedores — Tramo 70%',
    condicion: { campo: SELECTOR_PROVEEDORES_DM, valor: ['1', '2', '3', '4'] },
  }),
  c('Presupuesto Formal Proveedor 2 (Tramo 70%)', 'archivo', false, 18, {
    descripcion: 'Documentación de proveedores — Tramo 70%',
    condicion: { campo: SELECTOR_PROVEEDORES_DM, valor: ['2', '3', '4'] },
  }),
  c('Presupuesto Formal Proveedor 3 (Tramo 70%)', 'archivo', false, 19, {
    descripcion: 'Documentación de proveedores — Tramo 70%',
    condicion: { campo: SELECTOR_PROVEEDORES_DM, valor: ['3', '4'] },
  }),
  c('Presupuesto Formal Proveedor 4 (Tramo 70%)', 'archivo', false, 20, {
    descripcion: 'Documentación de proveedores — Tramo 70%',
    condicion: { campo: SELECTOR_PROVEEDORES_DM, valor: ['4'] },
  }),
  c('Constancia de inscripción en ARCA del proveedor (Tramo 70%)', 'archivo', true, 21, {
    descripcion: 'Documentación de proveedores — Tramo 70%',
    condicion: { campo: SELECTOR_PROVEEDORES_DM, valor: ['1', '2', '3', '4'] },
  }),
  c('Constancia de CBU del proveedor (Tramo 70%)', 'archivo', true, 22, {
    descripcion: 'Documentación de proveedores — Tramo 70%',
    condicion: { campo: SELECTOR_PROVEEDORES_DM, valor: ['1', '2', '3', '4'] },
  }),
  c('Presupuesto para Tramo 30% (capital de trabajo / gastos directos)', 'archivo', false, 23, { descripcion: 'Tramo 30% — Desembolso al beneficiario' }),
  c('Constancia CBU de la cuenta bancaria del beneficiario (Tramo 30%)', 'archivo', true, 24, { descripcion: 'Tramo 30% — Desembolso al beneficiario' }),
  c('Garantía — Copia del Cheque de Pago Diferido', 'archivo', true, 25, { descripcion: 'Garantía' }),
];

export const PRESET_DM_FISICA: PresetFormulario = {
  info: {
    nombre: 'Desarrollo Minero — Persona Física',
    programa: 'Desarrollo Minero — Persona Física',
    personasFisicas: true,
    personasJuridicas: false,
    activo: false,
  },
  campos: [
    c('Nombre y Apellido', 'texto', true, 1, { placeholder: 'Ej: Juan García', descripcion: 'Datos de contacto y ubicación' }),
    c('Fecha de Nacimiento', 'fecha', true, 2, { descripcion: 'Datos de contacto y ubicación' }),
    c('Teléfono Móvil', 'texto', true, 3, { placeholder: 'Ej: 2645000000', descripcion: 'Datos de contacto y ubicación' }),
    c('CUIT', 'texto', true, 4, { placeholder: 'Ej: 20-12345678-9', descripcion: 'Datos de contacto y ubicación' }),
    c('Mail', 'texto', true, 5, { placeholder: 'Ej: ejemplo@correo.com', descripcion: 'Datos de contacto y ubicación' }),
    c('Domicilio Real', 'texto', true, 6, { placeholder: 'Calle, número, barrio', descripcion: 'Datos de contacto y ubicación' }),
    ...CAMPOS_DM_COMUN,
    c('Foto Frente DNI', 'archivo', true, 11, { descripcion: 'Documentación del solicitante' }),
    c('Foto Dorso DNI', 'archivo', true, 12, { descripcion: 'Documentación del solicitante' }),
  ].sort((a, b) => a.orden - b.orden),
};

export const PRESET_DM_JURIDICA: PresetFormulario = {
  info: {
    nombre: 'Desarrollo Minero — Persona Jurídica',
    programa: 'Desarrollo Minero — Persona Jurídica',
    personasFisicas: false,
    personasJuridicas: true,
    activo: false,
  },
  campos: [
    c('Razón Social', 'texto', true, 1, { descripcion: 'Datos de contacto y ubicación' }),
    c('CUIT', 'texto', true, 2, { placeholder: 'Ej: 30-12345678-9', descripcion: 'Datos de contacto y ubicación' }),
    c('Nombre y Apellido (Representante legal)', 'texto', true, 3, { descripcion: 'Datos de contacto y ubicación' }),
    c('Teléfono Móvil', 'texto', true, 4, { placeholder: 'Ej: 2645000000', descripcion: 'Datos de contacto y ubicación' }),
    c('Mail', 'texto', true, 5, { placeholder: 'Ej: ejemplo@correo.com', descripcion: 'Datos de contacto y ubicación' }),
    c('Domicilio Real', 'texto', true, 6, { placeholder: 'Calle, número, barrio', descripcion: 'Datos de contacto y ubicación' }),
    ...CAMPOS_DM_COMUN,
    c('Foto Frente DNI del representante legal', 'archivo', true, 11, { descripcion: 'Documentación del solicitante' }),
    c('Foto Dorso DNI del representante legal', 'archivo', true, 12, { descripcion: 'Documentación del solicitante' }),
    c('Estatuto Social o Contrato Constitutivo con sus modificaciones', 'archivo', true, 26, { descripcion: 'Documentación del solicitante' }),
    c('Acta de designación de autoridades vigente (con objeto acorde a la actividad minera)', 'archivo', true, 27, { descripcion: 'Documentación del solicitante' }),
    c('Constancia de inscripción en el Registro Público de Comercio', 'archivo', true, 28, { descripcion: 'Documentación del solicitante' }),
  ].sort((a, b) => a.orden - b.orden),
};

// ─── FORMALIZACIÓN MINERA ─────────────────────────────────────────────────────

const CAMPOS_FM_COMUN: Omit<CampoFormulario, 'id'>[] = [
  c('Departamento donde desarrolla la actividad minera', 'selector', true, 7, {
    opciones: ['IGLESIA', 'CALINGASTA', 'VALLE FÉRTIL', 'JÁCHAL', 'SARMIENTO', 'ANGACO'],
    descripcion: 'Datos de contacto y ubicación',
  }),
  c('Tipo de actividad minera', 'selector', true, 8, {
    opciones: ['Productor Minero', 'Comerciante Minero', 'Industrial Minero'],
    descripcion: 'Datos de contacto y ubicación',
  }),
  c('Descripción general de la actividad a desarrollar', 'textarea', true, 9, {
    placeholder: 'Describa la actividad, los minerales a extraer o comercializar, y las acciones previstas para su formalización',
    descripcion: 'Descripción del proyecto',
  }),
  c('Servicios a contratar para la formalización', 'texto', true, 10, {
    placeholder: 'Ej: Servicios profesionales, análisis de muestras, certificaciones',
    descripcion: 'Descripción del proyecto',
  }),
  c('Acreditación de domicilio real (factura de servicios, contrato de alquiler, comodato, etc.)', 'archivo', true, 13, {
    descripcion: 'Documentación del solicitante',
  }),
  c('Constancia de inscripción en ARCA (si corresponde)', 'archivo', false, 14, {
    descripcion: 'Documentación del solicitante',
  }),
  c('Constancia Dirección General de Rentas San Juan (si corresponde)', 'archivo', false, 15, {
    descripcion: 'Documentación del solicitante',
  }),
  c('Proyecto con descripción general de la actividad, minerales a extraer y servicios a requerir', 'archivo', true, 16, {
    descripcion: 'Documentación del solicitante',
  }),

  // Selector de cantidad de proveedores
  c('Número de proveedores', 'selector', true, 16.5, {
    opciones: ['1', '2', '3', '4'],
    descripcion: 'Documentación de proveedores (hasta 4)',
  }),

  c('Presupuesto Formal Proveedor 1', 'archivo', true, 17, {
    descripcion: 'Documentación de proveedores (hasta 4)',
    condicion: { campo: SELECTOR_PROVEEDORES_FM, valor: ['1', '2', '3', '4'] },
  }),
  c('Presupuesto Formal Proveedor 2', 'archivo', false, 18, {
    descripcion: 'Documentación de proveedores (hasta 4)',
    condicion: { campo: SELECTOR_PROVEEDORES_FM, valor: ['2', '3', '4'] },
  }),
  c('Presupuesto Formal Proveedor 3', 'archivo', false, 19, {
    descripcion: 'Documentación de proveedores (hasta 4)',
    condicion: { campo: SELECTOR_PROVEEDORES_FM, valor: ['3', '4'] },
  }),
  c('Presupuesto Formal Proveedor 4', 'archivo', false, 20, {
    descripcion: 'Documentación de proveedores (hasta 4)',
    condicion: { campo: SELECTOR_PROVEEDORES_FM, valor: ['4'] },
  }),
  c('Constancia de inscripción en ARCA del proveedor', 'archivo', true, 21, {
    descripcion: 'Documentación de proveedores (hasta 4)',
    condicion: { campo: SELECTOR_PROVEEDORES_FM, valor: ['1', '2', '3', '4'] },
  }),
  c('Constancia de CBU del proveedor', 'archivo', true, 22, {
    descripcion: 'Documentación de proveedores (hasta 4)',
    condicion: { campo: SELECTOR_PROVEEDORES_FM, valor: ['1', '2', '3', '4'] },
  }),
];

export const PRESET_FM_FISICA: PresetFormulario = {
  info: {
    nombre: 'Formalización Minera — Persona Física',
    programa: 'Formalización Minera — Persona Física',
    personasFisicas: true,
    personasJuridicas: false,
    activo: false,
  },
  campos: [
    c('Nombre y Apellido', 'texto', true, 1, { placeholder: 'Ej: Juan García', descripcion: 'Datos de contacto y ubicación' }),
    c('Fecha de Nacimiento', 'fecha', true, 2, { descripcion: 'Datos de contacto y ubicación' }),
    c('Teléfono Móvil', 'texto', true, 3, { placeholder: 'Ej: 2645000000', descripcion: 'Datos de contacto y ubicación' }),
    c('CUIT', 'texto', true, 4, { placeholder: 'Ej: 20-12345678-9', descripcion: 'Datos de contacto y ubicación' }),
    c('Mail', 'texto', true, 5, { placeholder: 'Ej: ejemplo@correo.com', descripcion: 'Datos de contacto y ubicación' }),
    c('Domicilio Real', 'texto', true, 6, { placeholder: 'Calle, número, barrio', descripcion: 'Datos de contacto y ubicación' }),
    ...CAMPOS_FM_COMUN,
    c('Foto Frente DNI', 'archivo', true, 11, { descripcion: 'Documentación del solicitante' }),
    c('Foto Dorso DNI', 'archivo', true, 12, { descripcion: 'Documentación del solicitante' }),
  ].sort((a, b) => a.orden - b.orden),
};

export const PRESET_FM_JURIDICA: PresetFormulario = {
  info: {
    nombre: 'Formalización Minera — Persona Jurídica',
    programa: 'Formalización Minera — Persona Jurídica',
    personasFisicas: false,
    personasJuridicas: true,
    activo: false,
  },
  campos: [
    c('Razón Social', 'texto', true, 1, { descripcion: 'Datos de contacto y ubicación' }),
    c('CUIT', 'texto', true, 2, { placeholder: 'Ej: 30-12345678-9', descripcion: 'Datos de contacto y ubicación' }),
    c('Nombre y Apellido (Representante legal)', 'texto', true, 3, { descripcion: 'Datos de contacto y ubicación' }),
    c('Teléfono Móvil', 'texto', true, 4, { placeholder: 'Ej: 2645000000', descripcion: 'Datos de contacto y ubicación' }),
    c('Mail', 'texto', true, 5, { placeholder: 'Ej: ejemplo@correo.com', descripcion: 'Datos de contacto y ubicación' }),
    c('Domicilio Real', 'texto', true, 6, { placeholder: 'Calle, número, barrio', descripcion: 'Datos de contacto y ubicación' }),
    ...CAMPOS_FM_COMUN,
    c('Foto Frente DNI del representante legal', 'archivo', true, 11, { descripcion: 'Documentación del solicitante' }),
    c('Foto Dorso DNI del representante legal', 'archivo', true, 12, { descripcion: 'Documentación del solicitante' }),
    c('Contrato constitutivo / Estatuto social con sus modificaciones', 'archivo', true, 23, { descripcion: 'Documentación del solicitante' }),
    c('Acta de designación de autoridades vigente (con objeto acorde a la actividad minera)', 'archivo', true, 24, { descripcion: 'Documentación del solicitante' }),
    c('Constancia de inscripción en el Registro Público de Comercio', 'archivo', true, 25, { descripcion: 'Documentación del solicitante' }),
  ].sort((a, b) => a.orden - b.orden),
};

// ─── PEQUEÑOS EMPRENDEDORES DE RIVADAVIA ─────────────────────────────────────

const SELECTOR_PROVEEDORES_RIVADAVIA = 'cf_numero_de_proveedores';

const DEPARTAMENTOS_SJ = [
  'Capital', 'Rivadavia', 'Rawson', 'Santa Lucía', 'Chimbas', 'Pocito',
  'Caucete', 'Albardón', 'Sarmiento', 'Jáchal', '25 de Mayo', '9 de Julio',
  'San Martín', 'Iglesia', 'Calingasta', 'Angaco', 'Valle Fértil', 'Ullum', 'Zonda',
];

const RUBROS_RIVADAVIA = [
  'Alimentos', 'Bebidas', 'Textil', 'Servicios',
  'Trabajo en madera, vidrio y cerámica', 'Calzados', 'TICs',
  'Arte, diseño y decoración', 'Turismo', 'Educación', 'Salud', 'Otra',
];

export const PRESET_RIVADAVIA: PresetFormulario = {
  info: {
    nombre: 'Pequeños Emprendedores de Rivadavia',
    programa: 'Pequeños Emprendedores de Rivadavia',
    personasFisicas: true,
    personasJuridicas: false,
    activo: false,
  },
  campos: [
    // ── Datos del solicitante ──────────────────────────────────────────────────
    c('Nombre y Apellido', 'texto', true, 1, { placeholder: 'Ej: Juan García', descripcion: 'Datos del solicitante' }),
    c('CUIT/CUIL', 'texto', true, 2, { placeholder: 'Ej: 20-12345678-9', descripcion: 'Datos del solicitante' }),
    c('Teléfono celular', 'texto', true, 3, { placeholder: 'Ej: 2644000000', descripcion: 'Datos del solicitante' }),
    c('Correo electrónico', 'texto', true, 4, { placeholder: 'Ej: ejemplo@correo.com', descripcion: 'Datos del solicitante' }),

    // ── Datos del emprendimiento ──────────────────────────────────────────────
    c('Domicilio donde desarrolla su emprendimiento', 'texto', true, 5, { placeholder: 'Calle, número, barrio', descripcion: 'Datos del emprendimiento' }),
    c('Departamento', 'selector', true, 6, { opciones: DEPARTAMENTOS_SJ, descripcion: 'Datos del emprendimiento' }),
    c('Actividad que desarrolla', 'texto', true, 7, {
      placeholder: 'Mencione la actividad que figura en su constancia de inscripción en ARCA',
      descripcion: 'Datos del emprendimiento',
    }),
    c('Fecha de inicio de actividades', 'fecha', true, 8, { descripcion: 'Datos del emprendimiento' }),
    c('Rubro del emprendimiento', 'selector', true, 9, { opciones: RUBROS_RIVADAVIA, descripcion: 'Datos del emprendimiento' }),
    c('Descripción del proyecto', 'textarea', true, 10, {
      placeholder: 'Describa el problema que soluciona, el producto/servicio que ofrece, cómo lo produce/ofrece y si tiene ventas ya realizadas',
      descripcion: 'Datos del emprendimiento',
    }),
    c('Equipo de trabajo del emprendimiento', 'textarea', false, 11, {
      placeholder: 'Describa brevemente el rol de cada miembro del equipo. Si no cuenta con equipo, indíquelo',
      descripcion: 'Datos del emprendimiento',
    }),
    c('Impacto que genera su proyecto', 'textarea', true, 12, {
      placeholder: 'Describa el impacto social, ambiental y/o económico de su emprendimiento',
      descripcion: 'Datos del emprendimiento',
    }),
    c('Destino de aplicación de los fondos solicitados', 'textarea', true, 13, {
      placeholder: 'Describa qué desea adquirir con los fondos solicitados',
      descripcion: 'Datos del emprendimiento',
    }),
    c('¿Cómo ayudarían las adquisiciones a su emprendimiento?', 'textarea', true, 14, {
      descripcion: 'Datos del emprendimiento',
    }),

    // ── Documentación del solicitante ─────────────────────────────────────────
    c('Foto del emprendimiento 1', 'archivo', true, 15, { descripcion: 'Documentación del solicitante' }),
    c('Foto del emprendimiento 2', 'archivo', false, 16, { descripcion: 'Documentación del solicitante' }),
    c('Foto del emprendimiento 3', 'archivo', false, 17, { descripcion: 'Documentación del solicitante' }),
    c('Copia de DNI / LC / LE / CE', 'archivo', true, 18, { descripcion: 'Documentación del solicitante' }),
    c('Constancia de inscripción en ARCA (si corresponde)', 'archivo', false, 19, { descripcion: 'Documentación del solicitante' }),

    // ── Proveedores ───────────────────────────────────────────────────────────
    c('Número de proveedores', 'selector', true, 20, {
      opciones: ['1', '2', '3', '4'],
      descripcion: 'Documentación de proveedores',
    }),

    c('Presupuesto Proveedor 1', 'archivo', true, 21, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['1', '2', '3', '4'] },
    }),
    c('CBU/CVU Proveedor 1', 'archivo', true, 22, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['1', '2', '3', '4'] },
    }),
    c('Constancia ARCA Proveedor 1', 'archivo', true, 23, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['1', '2', '3', '4'] },
    }),

    c('Presupuesto Proveedor 2', 'archivo', false, 24, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['2', '3', '4'] },
    }),
    c('CBU/CVU Proveedor 2', 'archivo', false, 25, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['2', '3', '4'] },
    }),
    c('Constancia ARCA Proveedor 2', 'archivo', false, 26, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['2', '3', '4'] },
    }),

    c('Presupuesto Proveedor 3', 'archivo', false, 27, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['3', '4'] },
    }),
    c('CBU/CVU Proveedor 3', 'archivo', false, 28, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['3', '4'] },
    }),
    c('Constancia ARCA Proveedor 3', 'archivo', false, 29, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['3', '4'] },
    }),

    c('Presupuesto Proveedor 4', 'archivo', false, 30, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['4'] },
    }),
    c('CBU/CVU Proveedor 4', 'archivo', false, 31, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['4'] },
    }),
    c('Constancia ARCA Proveedor 4', 'archivo', false, 32, {
      descripcion: 'Documentación de proveedores',
      condicion: { campo: SELECTOR_PROVEEDORES_RIVADAVIA, valor: ['4'] },
    }),
  ].sort((a, b) => a.orden - b.orden),
};

export const PRESETS_DISPONIBLES: { key: string; label: string; tag: string; preset: PresetFormulario }[] = [
  {
    key: 'dm_fisica',
    label: 'Desarrollo Minero — Persona Física',
    tag: 'Crédito · hasta $30M · 50% BADLAR',
    preset: PRESET_DM_FISICA,
  },
  {
    key: 'dm_juridica',
    label: 'Desarrollo Minero — Persona Jurídica',
    tag: 'Crédito · hasta $30M · 50% BADLAR',
    preset: PRESET_DM_JURIDICA,
  },
  {
    key: 'fm_fisica',
    label: 'Formalización Minera — Persona Física',
    tag: 'ANR · hasta $8M · Sin devolución',
    preset: PRESET_FM_FISICA,
  },
  {
    key: 'fm_juridica',
    label: 'Formalización Minera — Persona Jurídica',
    tag: 'ANR · hasta $8M · Sin devolución',
    preset: PRESET_FM_JURIDICA,
  },
  {
    key: 'rivadavia',
    label: 'Pequeños Emprendedores de Rivadavia',
    tag: 'ANR · hasta $1.250.000 · Sin devolución · Solo Rivadavia',
    preset: PRESET_RIVADAVIA,
  },
];
