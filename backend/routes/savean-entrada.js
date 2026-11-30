const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../db/connection');
const { autenticar } = require('../middleware/auth');
const { soloModulo } = require('../middleware/soloModulo');
const { enviarIngresoPorEmail } = require('../services/mailer');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'comprobantes');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const router = express.Router();
const soloSavean = soloModulo('savean');

// ─── middleware de rol ────────────────────────────────────────────────────────

function soloInspector(req, res, next) {
  // Bloqueamos roles que no operan en barreras
  const rolesExcluidos = ['sanidad', 'punto_control'];
  if (rolesExcluidos.includes(req.usuario?.rol)) {
    return res.status(403).json({ error: 'Acceso denegado.' });
  }
  next();
}

function soloAdminOSanidad(req, res, next) {
  const rolesPermitidos = ['admin', 'sanidad', 'dev'];
  if (!rolesPermitidos.includes(req.usuario?.rol)) {
    return res.status(403).json({ error: 'Acceso denegado.' });
  }
  next();
}

function noPuntoControl(req, res, next) {
  if (req.usuario?.rol === 'punto_control') {
    return res.status(403).json({ error: 'Acceso denegado.' });
  }
  next();
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function parseJson(val) {
  if (!val) return [];
  try { return typeof val === 'string' ? JSON.parse(val) : val; }
  catch { return []; }
}

function formatPlanilla(row, entradas = []) {
  return {
    id: row.planillaId,
    barreraId: row.barrera_id,
    barreraNombre: row.barrera_nombre,
    fecha: row.fecha instanceof Date
      ? row.fecha.toISOString().slice(0, 10)
      : String(row.fecha).slice(0, 10),
    horaInicio: row.hora_inicio,
    horaCierre: row.hora_cierre || null,
    estado: row.estado,
    serie: row.serie,
    numeroSerie: row.numero_serie,
    creadoEn: row.creado_en,
    entradas,
  };
}

function formatEntrada(row) {
  return {
    id: row.entradaId,
    planillaId: row.planilla_id,
    tipoVehiculo: row.tipo_vehiculo,
    patente: row.patente,
    procedencia: row.procedencia,
    decomisokKg: row.decomiso_kg ? Number(row.decomiso_kg) : null,
    decomisokFruta: row.decomiso_fruta || null,
    inspectorId: row.inspector_id,
    inspectorNombre: row.inspector_nombre,
    ingresoId: row.ingreso_id || null,
    fechaHora: row.fecha_hora,
  };
}

function formatIngreso(row) {
  return {
    id: row.ingresoId,
    numero: row.numero,
    entradaId: row.entrada_id || null,
    barreraId: row.barrera_id,
    barreraNombre: row.barrera_nombre,
    inspectorId: row.inspector_id,
    inspectorNombre: row.inspector_nombre,
    fechaHora: row.fecha_hora,
    // Acta
    actaTipo: row.acta_tipo,
    tipoProducto: row.tipo_producto || null,
    actaControl: row.acta_control || null,
    localidad: row.localidad || null,
    departamento: row.departamento || null,
    provincia: row.provincia || null,
    interesadoNombre: row.interesado_nombre || null,
    interesadoDni: row.interesado_dni || null,
    interesadoDomicilio: row.interesado_domicilio || null,
    interesadoLocalidad: row.interesado_localidad || null,
    interesadoProvincia: row.interesado_provincia || null,
    vehiculo: row.vehiculo || null,
    chasis: row.chasis || null,
    acoplado: row.acoplado || null,
    procedenteDe: row.procedente_de || null,
    destino: row.destino || null,
    declaracion: row.declaracion || null,
    // Declaración jurada
    remitenteNombre: row.remitente_nombre || null,
    remitenteCuit: row.remitente_cuit || null,
    remitenteLocalidadCod: row.remitente_localidad_cod || null,
    remitenteProvinciaCod: row.remitente_provincia_cod || null,
    destinatarioNombre: row.destinatario_nombre || null,
    destinatarioCuit: row.destinatario_cuit || null,
    destinatarioLocalidadCod: row.destinatario_localidad_cod || null,
    destinatarioProvinciaCod: row.destinatario_provincia_cod || null,
    destinoTipo: row.destino_tipo || null,
    productos: parseJson(row.productos),
    transporteEmpresa: row.transporte_empresa || null,
    transporteCuit: row.transporte_cuit || null,
    transportePatente: row.transporte_patente || null,
    transporteAcoplado: row.transporte_acoplado || null,
    transporteLicencia: row.transporte_licencia || null,
    // Email
    emailConductor: row.email_conductor || null,
    pdfEnviado: Boolean(row.pdf_enviado),
    // No Pago
    noPago: Boolean(row.no_pago),
    montoNoPago: row.monto_no_pago ? Number(row.monto_no_pago) : null,
    pagoEstado: row.pago_estado || 'pendiente',
    pagoLugar: row.pago_lugar || null,
    pagoFecha: row.pago_fecha ? String(row.pago_fecha).slice(0, 10) : null,
    pagoConfirmadoId: row.pago_confirmado_id || null,
    pagoConfirmadoNombre: row.pago_confirmado_nombre || null,
    pagoComprobanteUrl: row.pago_comprobante_url || null,
    creadoEn: row.creado_en,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// PLANILLAS
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/savean/entrada/planilla-actual?barreraId=xxx
// Devuelve la planilla abierta del día para esa barrera.
// Si no existe la crea. Si la del día anterior está abierta, la cierra primero.
router.get('/planilla-actual', autenticar, soloSavean, soloInspector, async (req, res) => {
  const { barreraId } = req.query;
  if (!barreraId) return res.status(400).json({ error: 'barreraId requerido' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const hoy = new Date().toISOString().slice(0, 10);

    // Cerrar planillas abiertas de días anteriores para esta barrera
    await conn.query(
      `UPDATE planillas_control_savean
         SET estado = 'cerrada', hora_cierre = '00:00:00'
       WHERE barrera_id = ? AND estado = 'abierta' AND fecha < ?`,
      [barreraId, hoy]
    );

    // Buscar planilla de hoy
    const [[existente]] = await conn.query(
      `SELECT p.*, b.nombre AS barrera_nombre_db
         FROM planillas_control_savean p
         LEFT JOIN barreras_savean b ON b.barreraId = p.barrera_id
        WHERE p.barrera_id = ? AND p.fecha = ?`,
      [barreraId, hoy]
    );

    if (existente) {
      await conn.commit();
      conn.release();
      return res.json(formatPlanilla(existente));
    }

    // Obtener nombre de barrera
    const [[barrera]] = await conn.query(
      'SELECT nombre FROM barreras_savean WHERE barreraId = ?',
      [barreraId]
    );
    if (!barrera) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ error: 'Barrera no encontrada' });
    }

    const planillaId = uuidv4();
    const ahora = new Date();
    const horaInicio = ahora.toTimeString().slice(0, 8);

    await conn.query(
      `INSERT INTO planillas_control_savean
         (planillaId, barrera_id, barrera_nombre, fecha, hora_inicio, estado, serie)
       VALUES (?, ?, ?, ?, ?, 'abierta', '01')`,
      [planillaId, barreraId, barrera.nombre, hoy, horaInicio]
    );

    await conn.commit();

    const [[nueva]] = await conn.query(
      'SELECT * FROM planillas_control_savean WHERE planillaId = ?',
      [planillaId]
    );
    conn.release();
    return res.status(201).json(formatPlanilla(nueva));
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error('[GET /savean/entrada/planilla-actual]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/planillas — admin + sanidad
router.get('/planillas', autenticar, soloSavean, soloAdminOSanidad, async (req, res) => {
  const { fecha, barreraId } = req.query;
  try {
    let sql = `
      SELECT p.*,
        (SELECT COUNT(*) FROM entradas_planilla_savean WHERE planilla_id = p.planillaId AND tipo_vehiculo = 'auto')      AS autos_count,
        (SELECT COUNT(*) FROM entradas_planilla_savean WHERE planilla_id = p.planillaId AND tipo_vehiculo = 'colectivo') AS colectivos_count,
        (SELECT COUNT(*) FROM entradas_planilla_savean WHERE planilla_id = p.planillaId AND tipo_vehiculo = 'camion')    AS camiones_count,
        (SELECT COUNT(*) FROM entradas_planilla_savean WHERE planilla_id = p.planillaId)                                 AS total_count,
        (SELECT COUNT(*) FROM entradas_planilla_savean WHERE planilla_id = p.planillaId AND ingreso_id IS NOT NULL)      AS con_acta_count
      FROM planillas_control_savean p
      WHERE 1=1`;
    const params = [];
    if (fecha) { sql += ' AND p.fecha = ?'; params.push(fecha); }
    if (barreraId) { sql += ' AND p.barrera_id = ?'; params.push(barreraId); }
    sql += ' ORDER BY p.fecha DESC, p.creado_en DESC';

    const [rows] = await pool.query(sql, params);
    return res.json(rows.map(r => ({
      ...formatPlanilla(r),
      autosCount:      Number(r.autos_count),
      colectivosCount: Number(r.colectivos_count),
      camionesCount:   Number(r.camiones_count),
      totalCount:      Number(r.total_count),
      conActaCount:    Number(r.con_acta_count),
    })));
  } catch (err) {
    console.error('[GET /savean/entrada/planillas]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/planillas/:id — con entradas
router.get('/planillas/:id', autenticar, soloSavean, soloAdminOSanidad, async (req, res) => {
  try {
    const [[planilla]] = await pool.query(
      'SELECT * FROM planillas_control_savean WHERE planillaId = ?',
      [req.params.id]
    );
    if (!planilla) return res.status(404).json({ error: 'Planilla no encontrada' });

    const [entradas] = await pool.query(
      'SELECT * FROM entradas_planilla_savean WHERE planilla_id = ? ORDER BY fecha_hora ASC',
      [req.params.id]
    );

    return res.json(formatPlanilla(planilla, entradas.map(formatEntrada)));
  } catch (err) {
    console.error('[GET /savean/entrada/planillas/:id]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ENTRADAS DE PLANILLA (registro de cada vehículo)
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/savean/entrada/entradas
// Registra un vehículo en la planilla del día.
router.post('/entradas', autenticar, soloSavean, soloInspector, async (req, res) => {
  const { planillaId, tipoVehiculo, patente, procedencia, decomisoCg, decomisoCFruta } = req.body;

  if (!planillaId || !tipoVehiculo || !patente || !procedencia) {
    return res.status(400).json({ error: 'planillaId, tipoVehiculo, patente y procedencia son obligatorios.' });
  }
  if (!['auto', 'colectivo', 'camion'].includes(tipoVehiculo)) {
    return res.status(400).json({ error: 'tipoVehiculo inválido.' });
  }

  try {
    const [[planilla]] = await pool.query(
      `SELECT * FROM planillas_control_savean WHERE planillaId = ? AND estado = 'abierta'`,
      [planillaId]
    );
    if (!planilla) return res.status(404).json({ error: 'Planilla no encontrada o ya cerrada.' });

    const entradaId = uuidv4();
    await pool.query(
      `INSERT INTO entradas_planilla_savean
         (entradaId, planilla_id, tipo_vehiculo, patente, procedencia,
          decomiso_kg, decomiso_fruta, inspector_id, inspector_nombre)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entradaId, planillaId, tipoVehiculo,
        patente.trim().toUpperCase(), procedencia.trim(),
        decomisoCg || null, decomisoCFruta || null,
        req.usuario.usuarioId, req.usuario.nombre || req.usuario.email,
      ]
    );

    const [[row]] = await pool.query(
      'SELECT * FROM entradas_planilla_savean WHERE entradaId = ?',
      [entradaId]
    );
    return res.status(201).json(formatEntrada(row));
  } catch (err) {
    console.error('[POST /savean/entrada/entradas]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// INGRESOS (acta + declaración jurada)
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/savean/entrada/ingresos
router.post('/ingresos', autenticar, soloSavean, soloInspector, async (req, res) => {
  const {
    entradaId, barreraId, barreraNombre,
    // Acta
    actaTipo, actaControl, localidad, departamento, provincia,
    interesadoNombre, interesadoDni,
    interesadoDomicilio, interesadoLocalidad, interesadoProvincia,
    vehiculo, chasis, acoplado, procedenteDe, destino, declaracion,
    // Declaración jurada
    remitenteNombre, remitenteCuit, remitenteLocalidadCod, remitenteProvinciaCod,
    destinatarioNombre, destinatarioCuit, destinatarioLocalidadCod, destinatarioProvinciaCod,
    destinoTipo, productos = [],
    transporteEmpresa, transporteCuit, transportePatente, transporteAcoplado, transporteLicencia,
    // Email
    emailConductor,
    // Tipo de producto
    tipoProducto,
    // Carga cárnica
    esCargaCarnica,
    senasaNumero, telefonoChofer, destinoComercial, tipoCargaDetalle, destinoTipoCarnico,
    // No Pago
    noPago, montoNoPago,
  } = req.body;

  if (!barreraId || !actaTipo) {
    return res.status(400).json({ error: 'barreraId y actaTipo son obligatorios.' });
  }
  const tiposValidos = ['inspeccion', 'rechazo', 'decomiso', 'infraccion', 'constatacion'];
  if (!tiposValidos.includes(actaTipo)) {
    return res.status(400).json({ error: 'actaTipo inválido.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const ingresoId = uuidv4();
    const ahora = new Date();
    const anio = ahora.getFullYear();

    const prefix = tipoProducto === 'vegetal' ? 'VEG' : 'CAR';
    const [[{ maxSeq }]] = await conn.query(
      `SELECT MAX(CAST(SUBSTRING_INDEX(numero, '-', -1) AS UNSIGNED)) AS maxSeq
         FROM ingresos_savean WHERE numero LIKE ? FOR UPDATE`,
      [`${prefix}-${anio}-%`]
    );
    const numero = `${prefix}-${anio}-${String((Number(maxSeq) || 0) + 1).padStart(5, '0')}`;

    const inspectorNombre = req.usuario.nombre || req.usuario.email;

    await conn.query(
      `INSERT INTO ingresos_savean (
        ingresoId, numero, entrada_id,
        barrera_id, barrera_nombre, inspector_id, inspector_nombre, fecha_hora,
        acta_tipo, tipo_producto, acta_control, localidad, departamento, provincia,
        interesado_nombre, interesado_dni,
        interesado_domicilio, interesado_localidad, interesado_provincia,
        vehiculo, chasis, acoplado, procedente_de, destino, declaracion,
        remitente_nombre, remitente_cuit, remitente_localidad_cod, remitente_provincia_cod,
        destinatario_nombre, destinatario_cuit, destinatario_localidad_cod, destinatario_provincia_cod,
        destino_tipo, productos,
        transporte_empresa, transporte_cuit, transporte_patente, transporte_acoplado, transporte_licencia,
        email_conductor, pdf_enviado,
        no_pago, monto_no_pago
      ) VALUES (
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?, ?,
        ?, 0,
        ?, ?
      )`,
      [
        ingresoId, numero, entradaId || null,
        barreraId, barreraNombre || '',
        req.usuario.usuarioId, inspectorNombre, ahora,
        actaTipo, tipoProducto || null, actaControl || null, localidad || null, departamento || null, provincia || null,
        interesadoNombre || null, interesadoDni || null,
        interesadoDomicilio || null, interesadoLocalidad || null, interesadoProvincia || null,
        vehiculo || null, chasis || null, acoplado || null, procedenteDe || null, destino || null, declaracion || null,
        remitenteNombre || null, remitenteCuit || null, remitenteLocalidadCod || null, remitenteProvinciaCod || null,
        destinatarioNombre || null, destinatarioCuit || null, destinatarioLocalidadCod || null, destinatarioProvinciaCod || null,
        destinoTipo || null, productos.length ? JSON.stringify(productos) : null,
        transporteEmpresa || null, transporteCuit || null, transportePatente || null,
        transporteAcoplado || null, transporteLicencia || null,
        emailConductor || null,
        noPago ? 1 : 0, montoNoPago ? Number(montoNoPago) : null,
      ]
    );

    // Crear registro de transporte cárnico si corresponde
    if (esCargaCarnica) {
      const transporteId = uuidv4();
      const [[{ tcTotal }]] = await conn.query(
        'SELECT COUNT(*) AS tcTotal FROM transportes_carnicos WHERE YEAR(creado_en) = ?',
        [anio]
      );
      const tcNumero = `TC-${anio}-${String(Number(tcTotal) + 1).padStart(5, '0')}`;
      await conn.query(
        `INSERT INTO transportes_carnicos
           (id, numero, barrera_id, barrera_nombre, inspector_id, inspector_nombre,
            fecha_cruce, patente, empresa_origen, senasa_numero, telefono_chofer,
            tipo_carga_detalle, destino_comercial, destino_tipo, estado, ingreso_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_transito', ?)`,
        [
          transporteId, tcNumero,
          barreraId, barreraNombre || '',
          req.usuario.usuarioId, inspectorNombre,
          ahora,
          transportePatente || null,
          transporteEmpresa || null,
          senasaNumero || null,
          telefonoChofer || null,
          tipoCargaDetalle || null,
          destinoComercial || null,
          destinoTipoCarnico || null,
          ingresoId,
        ]
      );
    }

    // Vincular con la fila de planilla si corresponde
    if (entradaId) {
      await conn.query(
        'UPDATE entradas_planilla_savean SET ingreso_id = ? WHERE entradaId = ?',
        [ingresoId, entradaId]
      );
    }

    await conn.commit();

    const [[row]] = await conn.query('SELECT * FROM ingresos_savean WHERE ingresoId = ?', [ingresoId]);
    conn.release();

    const ingreso = formatIngreso(row);

    // Enviar PDF por email si hay correo (asíncrono, no bloquea respuesta)
    if (emailConductor) {
      enviarIngresoPorEmail(ingreso).catch(err =>
        console.error('[Email ingreso SAVEAN]', err)
      );
    }

    return res.status(201).json(ingreso);
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error('[POST /savean/entrada/ingresos]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/planillas/:id/pdf — admin + sanidad
router.get('/planillas/:id/pdf', autenticar, soloSavean, soloAdminOSanidad, async (req, res) => {
  try {
    const [[planilla]] = await pool.query(
      'SELECT * FROM planillas_control_savean WHERE planillaId = ?',
      [req.params.id]
    );
    if (!planilla) return res.status(404).json({ error: 'Planilla no encontrada' });

    const [entradasRows] = await pool.query(
      'SELECT * FROM entradas_planilla_savean WHERE planilla_id = ? ORDER BY fecha_hora ASC',
      [req.params.id]
    );

    const { generarPdfPlanilla } = require('../services/pdfPlanilla');
    const pdfBuffer = await generarPdfPlanilla(
      formatPlanilla(planilla),
      entradasRows.map(formatEntrada)
    );

    const fecha = planilla.fecha instanceof Date
      ? planilla.fecha.toISOString().slice(0, 10)
      : String(planilla.fecha).slice(0, 10);
    const nombre = planilla.barrera_nombre || 'barrera';
    const filename = `Planilla-${nombre}-${fecha}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[GET /savean/entrada/planillas/:id/pdf]', err);
    return res.status(500).json({ error: 'Error al generar PDF' });
  }
});

// GET /api/savean/entrada/ingresos/no-pago — inspectores, admins y sanidad
router.get('/ingresos/no-pago', autenticar, soloSavean, noPuntoControl, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM ingresos_savean WHERE no_pago = 1 AND pago_estado = 'pendiente' ORDER BY fecha_hora DESC`
    );
    return res.json(rows.map(formatIngreso));
  } catch (err) {
    console.error('[GET /savean/entrada/ingresos/no-pago]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/ingresos/no-pago-pagados — historial de pagos confirmados
router.get('/ingresos/no-pago-pagados', autenticar, soloSavean, noPuntoControl, async (req, res) => {
  try {
    const limite = Math.min(parseInt(req.query.limite) || 100, 500);
    const [rows] = await pool.query(
      `SELECT * FROM ingresos_savean WHERE no_pago = 1 AND pago_estado = 'pagado' ORDER BY pago_fecha DESC, fecha_hora DESC LIMIT ?`,
      [limite]
    );
    return res.json(rows.map(formatIngreso));
  } catch (err) {
    console.error('[GET /savean/entrada/ingresos/no-pago-pagados]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/savean/entrada/ingresos/:id/pagar — inspectores, admins y sanidad
router.patch('/ingresos/:id/pagar', autenticar, soloSavean, noPuntoControl, async (req, res) => {
  const { pagoLugar, pagoFecha, comprobante } = req.body;
  if (!pagoLugar || !pagoFecha) {
    return res.status(400).json({ error: 'pagoLugar y pagoFecha son obligatorios.' });
  }
  if (!comprobante) {
    return res.status(400).json({ error: 'Se requiere foto del comprobante de pago.' });
  }
  try {
    const [[row]] = await pool.query(
      `SELECT * FROM ingresos_savean WHERE ingresoId = ? AND no_pago = 1`,
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: 'Acta no encontrada o no corresponde a no pago.' });
    if (row.pago_estado === 'pagado') {
      return res.status(409).json({ error: 'Esta acta ya fue marcada como pagada.' });
    }

    // Guardar imagen del comprobante en disco
    let comprobanteUrl = null;
    const match = comprobante.match(/^data:image\/(\w+);base64,(.+)$/);
    if (match) {
      const ext = match[1] === 'png' ? 'png' : 'jpg';
      const filename = `comprobante-${req.params.id}-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), Buffer.from(match[2], 'base64'));
      comprobanteUrl = `/api/uploads/comprobantes/${filename}`;
    }

    await pool.query(
      `UPDATE ingresos_savean SET pago_estado = 'pagado', pago_lugar = ?, pago_fecha = ?, pago_confirmado_id = ?, pago_confirmado_nombre = ?, pago_comprobante_url = ? WHERE ingresoId = ?`,
      [pagoLugar.trim(), pagoFecha, req.usuario.usuarioId, req.usuario.nombre || req.usuario.email, comprobanteUrl, req.params.id]
    );
    const [[updated]] = await pool.query('SELECT * FROM ingresos_savean WHERE ingresoId = ?', [req.params.id]);
    return res.json(formatIngreso(updated));
  } catch (err) {
    console.error('[PATCH /savean/entrada/ingresos/:id/pagar]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/savean/entrada/ingresos/:id/monto — solo admin, corrige montoNoPago
router.patch('/ingresos/:id/monto', autenticar, soloSavean, soloAdminOSanidad, async (req, res) => {
  const monto = Number(req.body.montoNoPago);
  if (!monto || monto < 1000 || monto > 30000) {
    return res.status(400).json({ error: 'El monto debe estar entre $1.000 y $30.000.' });
  }
  try {
    const [[row]] = await pool.query(
      `SELECT ingresoId FROM ingresos_savean WHERE ingresoId = ? AND no_pago = 1`,
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: 'Acta no encontrada.' });
    await pool.query(
      `UPDATE ingresos_savean SET monto_no_pago = ? WHERE ingresoId = ?`,
      [monto, req.params.id]
    );
    const [[updated]] = await pool.query('SELECT * FROM ingresos_savean WHERE ingresoId = ?', [req.params.id]);
    return res.json(formatIngreso(updated));
  } catch (err) {
    console.error('[PATCH /savean/entrada/ingresos/:id/monto]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/ingresos — admin + sanidad
router.get('/ingresos', autenticar, soloSavean, soloAdminOSanidad, async (req, res) => {
  const { fecha, barreraId, actaTipo, tipoProducto } = req.query;
  try {
    let sql = 'SELECT * FROM ingresos_savean WHERE 1=1';
    const params = [];
    if (fecha) { sql += ' AND DATE(fecha_hora) = ?'; params.push(fecha); }
    if (barreraId) { sql += ' AND barrera_id = ?'; params.push(barreraId); }
    if (actaTipo) { sql += ' AND acta_tipo = ?'; params.push(actaTipo); }
    if (tipoProducto) { sql += ' AND tipo_producto = ?'; params.push(tipoProducto); }
    sql += ' ORDER BY fecha_hora DESC';

    const [rows] = await pool.query(sql, params);
    return res.json(rows.map(formatIngreso));
  } catch (err) {
    console.error('[GET /savean/entrada/ingresos]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/ingresos/:id
router.get('/ingresos/:id', autenticar, soloSavean, soloAdminOSanidad, async (req, res) => {
  try {
    const [[row]] = await pool.query(
      'SELECT * FROM ingresos_savean WHERE ingresoId = ?',
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: 'Ingreso no encontrado' });
    return res.json(formatIngreso(row));
  } catch (err) {
    console.error('[GET /savean/entrada/ingresos/:id]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/savean/entrada/ingresos/:id/pdf
router.get('/ingresos/:id/pdf', autenticar, soloSavean, async (req, res) => {
  try {
    const [[row]] = await pool.query(
      'SELECT * FROM ingresos_savean WHERE ingresoId = ?',
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: 'Ingreso no encontrado' });

    const { generarPdfIngreso } = require('../services/pdfIngreso');
    const pdfBuffer = await generarPdfIngreso(formatIngreso(row));
    const filename = `${row.numero || row.ingresoId}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[GET /savean/entrada/ingresos/:id/pdf]', err);
    return res.status(500).json({ error: 'Error al generar PDF' });
  }
});

module.exports = router;
