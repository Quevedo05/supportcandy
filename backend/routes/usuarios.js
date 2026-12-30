const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../db/connection');
const { autenticar } = require('../middleware/auth');
const { soloAdmin } = require('../middleware/adminOnly');
const { soloModulo } = require('../middleware/soloModulo');
const { enviarInvitacion, enviarResetPassword, armarLinkActivacion, motivoCorreo } = require('../services/mailer');

const router = express.Router();

// Todas las rutas requieren autenticación y módulo tickets; las de escritura requieren además soloAdmin
router.use(autenticar, soloModulo('tickets'));

function formatUsuario(row) {
  return {
    usuarioId: row.usuarioId,
    nombre: row.nombre,
    email: row.email,
    rol: row.rol,
    modulo: row.modulo || 'tickets',
    activo: Boolean(row.activo),
    pendiente: row.password_hash === '' || row.password_hash == null,
    estadosAsignados: row.estados_asignados ? JSON.parse(row.estados_asignados) : [],
    puedeEditarDatos: Boolean(row.puede_editar_datos),
    creadoEn: row.creado_en instanceof Date ? row.creado_en.toISOString() : row.creado_en,
    actualizadoEn: row.actualizado_en instanceof Date ? row.actualizado_en.toISOString() : row.actualizado_en,
  };
}

// GET /api/usuarios
router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT usuarioId, nombre, email, rol, modulo, activo, password_hash, estados_asignados, puede_editar_datos, creado_en, actualizado_en FROM usuarios ORDER BY creado_en ASC'
    );
    return res.status(200).json({
      usuarios: rows.map(formatUsuario),
      total: rows.length,
    });
  } catch (err) {
    console.error('[GET /usuarios]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/usuarios — crea usuario y envía invitación por email.
// Si el correo falla, el usuario se crea igual: la respuesta trae avisoCorreo y linkActivacion
// (solo para el admin que lo creó; el link NO se escribe en los logs).
const MODULOS_USUARIO = ['tickets', 'savean', 'comite', 'carpa'];
const ROLES_USUARIO = ['admin', 'contribuidor', 'inspector', 'supervisor', 'sanidad', 'punto_control', 'visor_rivadavia'];

router.post('/', soloAdmin, async (req, res) => {
  try {
    const { nombre, email, rol, modulo = 'tickets', formularioId } = req.body || {};

    const errores = {};
    if (typeof nombre !== 'string' || nombre.trim().length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres';
    else if (nombre.trim().length > 100) errores.nombre = 'El nombre no puede tener más de 100 caracteres';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (typeof email !== 'string' || !emailRegex.test(email.trim())) errores.email = 'El email no es válido';
    else if (email.trim().length > 255) errores.email = 'El email no puede tener más de 255 caracteres';
    if (!MODULOS_USUARIO.includes(modulo)) errores.modulo = 'Módulo inválido';
    if (modulo === 'carpa') {
      if (rol !== 'operativo') errores.rol = 'En Carpa el rol debe ser Operativo';
    } else if (modulo !== 'comite' && (!rol || !ROLES_USUARIO.includes(rol))) {
      errores.rol = 'Rol inválido';
    }
    if (modulo === 'comite' && !formularioId) errores.formularioId = 'El programa es requerido para usuarios de comité';

    if (Object.keys(errores).length > 0) {
      return res.status(400).json({ error: 'Datos inválidos', errores });
    }

    const rolFinal = modulo === 'comite' ? 'contribuidor' : rol;
    const emailNorm = email.trim().toLowerCase();
    const [existing] = await pool.query('SELECT usuarioId FROM usuarios WHERE email = ?', [emailNorm]);
    if (existing.length > 0) return res.status(409).json({ error: 'Este email ya está registrado' });

    const usuarioId = uuidv4();
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 48 * 60 * 60 * 1000);

    try {
      await pool.query(
        `INSERT INTO usuarios (usuarioId, nombre, email, password_hash, rol, modulo, activo, invitation_token, invitation_expires_at, formularioId)
         VALUES (?, ?, ?, '', ?, ?, 1, ?, ?, ?)`,
        [usuarioId, nombre.trim(), emailNorm, rolFinal, modulo, token, expires, formularioId || null]
      );
    } catch (dbErr) {
      console.error('[POST /usuarios] INSERT:', dbErr.code, dbErr.sqlMessage || dbErr.message);
      if (dbErr.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Este email ya está registrado' });
      if (dbErr.code === 'ER_DATA_TOO_LONG' && /rol|enum/i.test(dbErr.sqlMessage || '')) {
        return res.status(500).json({ error: `La base de datos no acepta el rol "${rolFinal}": falta el valor en el ENUM usuarios.rol. Avisar al desarrollador.`, codigo: 'ROL_NO_SOPORTADO_EN_BASE' });
      }
      if (dbErr.code === 'WARN_DATA_TRUNCATED' || dbErr.errno === 1265) {
        return res.status(500).json({ error: `La base de datos no acepta el rol "${rolFinal}": falta el valor en el ENUM usuarios.rol. Avisar al desarrollador.`, codigo: 'ROL_NO_SOPORTADO_EN_BASE' });
      }
      if (dbErr.code === 'ER_DATA_TOO_LONG') return res.status(400).json({ error: 'Datos inválidos', errores: { nombre: 'Algún dato es demasiado largo.' } });
      if (dbErr.code === 'ER_NO_REFERENCED_ROW_2' || dbErr.errno === 1452) return res.status(400).json({ error: 'Datos inválidos', errores: { formularioId: 'El programa elegido no existe.' } });
      return res.status(500).json({ error: `No se pudo guardar el usuario (error de base de datos ${dbErr.code || 'desconocido'}).`, codigo: 'ERROR_BASE' });
    }

    let mailError = null;
    try {
      await enviarInvitacion({ nombre: nombre.trim(), email: emailNorm, token, modulo, rol: rolFinal });
    } catch (mailErr) {
      mailError = mailErr;
      console.error('[Mailer] Error enviando invitación:', mailErr.code || '', mailErr.message);
    }

    const [newRows] = await pool.query(
      'SELECT usuarioId, nombre, email, rol, modulo, activo, creado_en, actualizado_en FROM usuarios WHERE usuarioId = ?',
      [usuarioId]
    );

    const out = { ...formatUsuario(newRows[0]), invitacionEnviada: !mailError };
    if (mailError) {
      out.avisoCorreo = motivoCorreo(mailError);
      out.linkActivacion = armarLinkActivacion(token);   // solo en esta respuesta al admin; no se loguea
    }
    return res.status(201).json(out);
  } catch (err) {
    console.error('[POST /usuarios]', err.code || '', err.message);
    return res.status(500).json({ error: 'Error interno del servidor', codigo: 'ERROR_INTERNO' });
  }
});

// PATCH /api/usuarios/:usuarioId/estados-asignados
router.patch('/:usuarioId/estados-asignados', soloAdmin, async (req, res) => {
  try {
    const { usuarioId } = req.params;
    const { estados } = req.body;

    if (!Array.isArray(estados)) {
      return res.status(400).json({ error: 'estados debe ser un array' });
    }

    const [rows] = await pool.query('SELECT usuarioId FROM usuarios WHERE usuarioId = ?', [usuarioId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

    await pool.query('UPDATE usuarios SET estados_asignados = ? WHERE usuarioId = ?', [JSON.stringify(estados), usuarioId]);
    return res.status(200).json({ usuarioId, estadosAsignados: estados });
  } catch (err) {
    console.error('[PATCH /usuarios/:id/estados-asignados]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/usuarios/:usuarioId/toggle-activo
router.patch('/:usuarioId/toggle-activo', soloAdmin, async (req, res) => {
  try {
    const { usuarioId } = req.params;

    if (req.usuario.usuarioId === usuarioId) {
      return res.status(403).json({ error: 'No puede desactivar su propia cuenta' });
    }

    const [rows] = await pool.query(
      'SELECT usuarioId, activo FROM usuarios WHERE usuarioId = ?',
      [usuarioId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    const nuevoEstado = rows[0].activo ? 0 : 1;
    await pool.query('UPDATE usuarios SET activo = ? WHERE usuarioId = ?', [nuevoEstado, usuarioId]);

    return res.status(200).json({
      usuarioId,
      activo: Boolean(nuevoEstado),
    });
  } catch (err) {
    console.error('[PATCH /usuarios/:id/toggle-activo]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/usuarios/:usuarioId/toggle-editar-datos
router.patch('/:usuarioId/toggle-editar-datos', soloAdmin, async (req, res) => {
  try {
    const { usuarioId } = req.params;
    const [rows] = await pool.query(
      'SELECT usuarioId, puede_editar_datos FROM usuarios WHERE usuarioId = ?',
      [usuarioId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    const nuevo = rows[0].puede_editar_datos ? 0 : 1;
    await pool.query('UPDATE usuarios SET puede_editar_datos = ? WHERE usuarioId = ?', [nuevo, usuarioId]);
    return res.status(200).json({ usuarioId, puedeEditarDatos: Boolean(nuevo) });
  } catch (err) {
    console.error('[PATCH /usuarios/:id/toggle-editar-datos]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/usuarios/:usuarioId/rol
router.patch('/:usuarioId/rol', soloAdmin, async (req, res) => {
  try {
    const { usuarioId } = req.params;
    const { rol } = req.body;

    if (req.usuario.usuarioId === usuarioId) {
      return res.status(403).json({ error: 'No puede cambiar su propio rol' });
    }

    const rolesValidos = ['admin', 'contribuidor', 'inspector', 'supervisor', 'visor_rivadavia'];
    if (!rol || !rolesValidos.includes(rol)) {
      return res.status(400).json({ error: 'Rol inválido' });
    }

    const [rows] = await pool.query('SELECT usuarioId, modulo FROM usuarios WHERE usuarioId = ?', [usuarioId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (rows[0].modulo === 'carpa') return res.status(400).json({ error: 'Los usuarios de Carpa son siempre Operativos: no se les cambia el rol.' });

    await pool.query('UPDATE usuarios SET rol = ? WHERE usuarioId = ?', [rol, usuarioId]);
    return res.status(200).json({ usuarioId, rol });
  } catch (err) {
    console.error('[PATCH /usuarios/:id/rol]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/usuarios/:usuarioId/resetear-password
router.patch('/:usuarioId/resetear-password', soloAdmin, async (req, res) => {
  try {
    const { usuarioId } = req.params;

    const [rows] = await pool.query(
      'SELECT usuarioId, nombre, email, rol, modulo FROM usuarios WHERE usuarioId = ?',
      [usuarioId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

    const u = rows[0];
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 48 * 60 * 60 * 1000);

    await pool.query(
      `UPDATE usuarios SET password_hash = '', invitation_token = ?, invitation_expires_at = ? WHERE usuarioId = ?`,
      [token, expires, usuarioId]
    );

    let mailError = null;
    try {
      await enviarResetPassword({ nombre: u.nombre, email: u.email, token, modulo: u.modulo, rol: u.rol });
    } catch (mailErr) {
      mailError = mailErr;
      console.error('[Mailer] Error enviando reset de contraseña:', mailErr.code || '', mailErr.message);
    }

    if (mailError) {
      // El link va solo en esta respuesta al admin; no se loguea
      return res.status(200).json({ ok: true, invitacionEnviada: false, avisoCorreo: motivoCorreo(mailError), linkActivacion: armarLinkActivacion(token) });
    }
    return res.status(200).json({ ok: true, invitacionEnviada: true });
  } catch (err) {
    console.error('[PATCH /usuarios/:id/resetear-password]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// DELETE /api/usuarios/:usuarioId
router.delete('/:usuarioId', soloAdmin, async (req, res) => {
  try {
    const { usuarioId } = req.params;

    if (req.usuario.usuarioId === usuarioId) {
      return res.status(403).json({ error: 'No puede eliminar su propia cuenta' });
    }

    const [rows] = await pool.query(
      'SELECT usuarioId FROM usuarios WHERE usuarioId = ?',
      [usuarioId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    await pool.query('UPDATE comentarios SET autor_id = NULL WHERE autor_id = ?', [usuarioId]);
    await pool.query('DELETE FROM usuarios WHERE usuarioId = ?', [usuarioId]);

    return res.status(204).send();
  } catch (err) {
    console.error('[DELETE /usuarios/:id]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
