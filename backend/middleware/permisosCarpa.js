'use strict';
// ═══════════════════════════════════════════════════════════════════════════════
// Permisos de Carpa — ÚNICA fuente de verdad.
// El backend los aplica en cada endpoint (403 PERMISO_INSUFICIENTE) y el frontend los lee de
// GET /api/carpa/permisos para mostrar u ocultar botones. Para cambiar qué puede hacer un rol,
// se edita SOLO este archivo.
// ═══════════════════════════════════════════════════════════════════════════════

const TODOS = [
  // Ventas
  'ventas_crear',            // registrar una venta
  'ventas_reimprimir',       // ver el detalle de una venta para reimprimir el comprobante
  'ventas_anular_propias_caja', // anular SUS ventas de la caja abierta (aunque haya pasado la medianoche), con motivo
  'ventas_anular_cualquiera',  // anular cualquier venta de cualquier fecha
  'ventas_hora_anterior_caja', // cargar una venta con hora anterior, desde la apertura de la caja abierta (p. ej. si se cortó internet)
  'ventas_fecha_anterior',   // cargar una venta con cualquier fecha del evento (aunque sea anterior a la caja)
  // Caja diaria
  'cajas_operar',            // abrir, retirar efectivo, cerrar y ver la caja ACTUAL
  'cajas_ver_todas',         // pantalla Cajas: historial, detalle, totales esperados y CSV
  'cajas_reabrir',           // reabrir una caja cerrada (con motivo; queda registrado)
  // Productos
  'productos_ver',           // ver productos, precios y stock
  'productos_crear',
  'productos_editar',        // incluye cambiar precio, mínimo, código de barras y activar/desactivar
  'productos_importar',
  // Movimientos de stock
  'mov_reposicion',
  'mov_merma',
  'mov_carga_inicial',
  'mov_ajuste',
  'mov_anular',
  // Resumen
  'resumen_caja',            // Resumen de la CAJA ACTUAL, sin desglose por medio de pago (no revela el efectivo esperado)
  'resumen_completo',        // Resumen de cualquier fecha del evento
  'exportar',            // exportar a CSV (Resumen e Historial)
  // Eventos y alcance de lectura
  'eventos_gestionar',       // crear, editar o cerrar eventos
  'ver_otros_eventos',       // consultar eventos cerrados / distintos del activo
  'ver_otras_fechas',        // ver historial (ventas, movimientos) de días que no son hoy
];

const SOLO_HOY = new Set([
  'ventas_crear', 'ventas_hora_anterior_caja', 'ventas_reimprimir', 'ventas_anular_propias_caja', 'cajas_operar',
  'productos_ver', 'mov_reposicion', 'mov_merma', 'resumen_caja',
]);

const POR_ROL = {
  admin: new Set(TODOS),
  dev: new Set(TODOS),
  operativo: SOLO_HOY,
};

// Cualquier otro rol que llegue al módulo recibe los permisos del operativo (mínimo privilegio).
function permisosDe(rol) {
  return POR_ROL[rol] ?? POR_ROL.operativo;
}

function tiene(req, permiso) {
  if (!TODOS.includes(permiso)) throw new Error(`Permiso de Carpa desconocido: ${permiso}`);
  return permisosDe(req.usuario?.rol).has(permiso);
}

// Módulo del usuario: admin, dev o usuarios del módulo 'carpa'
function soloCarpa(req, res, next) {
  if (!req.usuario) return res.status(401).json({ error: 'No autenticado', codigo: 'NO_AUTENTICADO' });
  const { rol, modulo } = req.usuario;
  if (rol === 'admin' || rol === 'dev' || modulo === 'carpa') return next();
  return res.status(403).json({ error: 'Acceso denegado. Módulo incorrecto.', codigo: 'MODULO_INCORRECTO' });
}

function respuestaDenegada(res, permiso) {
  return res.status(403).json({
    error: 'No tenés permiso para realizar esta acción.',
    codigo: 'PERMISO_INSUFICIENTE',
    permiso,
  });
}

// Middleware: exige un permiso. Usar después de autenticar + soloCarpa.
function requierePermiso(permiso) {
  if (!TODOS.includes(permiso)) throw new Error(`Permiso de Carpa desconocido: ${permiso}`);
  return (req, res, next) => (tiene(req, permiso) ? next() : respuestaDenegada(res, permiso));
}

// { permiso: boolean } para el frontend
function mapaDePermisos(rol) {
  const set = permisosDe(rol);
  return Object.fromEntries(TODOS.map(p => [p, set.has(p)]));
}

module.exports = { soloCarpa, requierePermiso, tiene, respuestaDenegada, mapaDePermisos, PERMISOS: TODOS };
