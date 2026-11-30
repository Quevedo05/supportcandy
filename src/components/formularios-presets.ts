import { CampoFormulario, InfoFormulario } from '../types/formularios';

export interface PresetFormulario {
  info: InfoFormulario;
  campos: Omit<CampoFormulario, 'id'>[];
}

function uid(label: string, orden: number): string {
  return `preset-${orden}-${label.toLowerCase().replace(/\s+/g, '-').slice(0, 20)}`;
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
  c('Presupuesto Formal Proveedor 1 (Tramo 70%)', 'archivo', true, 17, { descripcion: 'Documentación de proveedores — Tramo 70%' }),
  c('Presupuesto Formal Proveedor 2 (Tramo 70%)', 'archivo', false, 18, { descripcion: 'Documentación de proveedores — Tramo 70%' }),
  c('Presupuesto Formal Proveedor 3 (Tramo 70%)', 'archivo', false, 19, { descripcion: 'Documentación de proveedores — Tramo 70%' }),
  c('Presupuesto Formal Proveedor 4 (Tramo 70%)', 'archivo', false, 20, { descripcion: 'Documentación de proveedores — Tramo 70%' }),
  c('Constancia de inscripción en ARCA del proveedor (Tramo 70%)', 'archivo', true, 21, { descripcion: 'Documentación de proveedores — Tramo 70%' }),
  c('Constancia de CBU del proveedor (Tramo 70%)', 'archivo', true, 22, { descripcion: 'Documentación de proveedores — Tramo 70%' }),
  c('Presupuesto para Tramo 30% (capital de trabajo / gastos directos)', 'archivo', false, 23, { descripcion: 'Tramo 30% — Desembolso al beneficiario' }),
  c('Constancia CBU de la cuenta bancaria del beneficiario (Tramo 30%)', 'archivo', true, 24, { descripcion: 'Tramo 30% — Desembolso al beneficiario' }),
  c('Garantía — Copia del Cheque de Pago Diferido', 'archivo', true, 25, { descripcion: 'Garantía' }),
];

export const PRESET_DM_FISICA: PresetFormulario = {
  info: {
    nombre: 'Desarrollo Minero — Persona Física',
    programa: 'DESARROLLO MINERO',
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
    programa: 'DESARROLLO MINERO',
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
  c('Presupuesto Formal Proveedor 1', 'archivo', true, 17, { descripcion: 'Documentación de proveedores (hasta 4)' }),
  c('Presupuesto Formal Proveedor 2', 'archivo', false, 18, { descripcion: 'Documentación de proveedores (hasta 4)' }),
  c('Presupuesto Formal Proveedor 3', 'archivo', false, 19, { descripcion: 'Documentación de proveedores (hasta 4)' }),
  c('Presupuesto Formal Proveedor 4', 'archivo', false, 20, { descripcion: 'Documentación de proveedores (hasta 4)' }),
  c('Constancia de inscripción en ARCA del proveedor', 'archivo', true, 21, { descripcion: 'Documentación de proveedores (hasta 4)' }),
  c('Constancia de CBU del proveedor', 'archivo', true, 22, { descripcion: 'Documentación de proveedores (hasta 4)' }),
];

export const PRESET_FM_FISICA: PresetFormulario = {
  info: {
    nombre: 'Formalización Minera — Persona Física',
    programa: 'FORMALIZACIÓN MINERA',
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
    programa: 'FORMALIZACIÓN MINERA',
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
];
