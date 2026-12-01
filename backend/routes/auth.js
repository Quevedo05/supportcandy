const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { pool } = require('../db/connection');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Demasiados intentos de inicio de sesión. Por favor, espere 15 minutos e intente nuevamente.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

const activarLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: 'Demasiados intentos de activación. Por favor, espere 1 hora e intente nuevamente.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// POST /api/auth/login
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'El email es requerido' });
    }
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'La contraseña es requerida' });
    }

    // Support username-only login for savean users (no @)
    // Also normalize @savean.* variants (e.g. @savean.gob.ar) to @savean.local
    const raw = email.trim().toLowerCase();
    let emailNorm;
    if (!raw.includes('@')) {
      emailNorm = `${raw}@savean.local`;
    } else {
      const atIdx = raw.indexOf('@');
      const domain = raw.slice(atIdx + 1);
      emailNorm = domain.startsWith('savean.') ? `${raw.slice(0, atIdx)}@savean.local` : raw;
    }

    // Also check @savean.gob.ar variant in case DB hasn't been migrated yet
    const emailAlt = emailNorm.endsWith('@savean.local')
      ? emailNorm.replace('@savean.local', '@savean.gob.ar')
      : null;
    const [rows] = await pool.query(
      `SELECT usuarioId, nombre, email, password_hash, rol, modulo, activo, puede_editar_datos, puede_solicitar, formularioId FROM usuarios WHERE email = ?${emailAlt ? ' OR email = ?' : ''}`,
      emailAlt ? [emailNorm, emailAlt] : [emailNorm]
    );

    // Check revisores if not found in usuarios
    if (rows.length === 0) {
      const [revisorRows] = await pool.query(
        'SELECT id, nombre, email, password_hash, activo, programas, visibilidad, estado_minimo FROM usuarios_revisores WHERE email = ?',
        [emailNorm]
      );
      if (revisorRows.length > 0) {
        const revisor = revisorRows[0];
        if (!revisor.activo) {
          return res.status(401).json({ error: 'Usuario inactivo. Contacte al administrador.' });
        }
        const passwordValida = await bcrypt.compare(password, revisor.password_hash);
        if (!passwordValida) {
          return res.status(401).json({ error: 'Email o contraseña incorrectos' });
        }
        const expiresIn = process.env.JWT_EXPIRES_IN || '24h';
        const token = jwt.sign(
          { usuarioId: revisor.id, nombre: revisor.nombre, email: revisor.email, rol: 'revisor', modulo: 'revisor' },
          process.env.JWT_SECRET,
          { expiresIn }
        );
        return res.status(200).json({
          token,
          usuario: { usuarioId: revisor.id, nombre: revisor.nombre, email: revisor.email, rol: 'revisor', modulo: 'revisor' },
          expiresIn: 86400,
        });
      }
      return res.status(401).json({ error: 'Email o contraseña incorrectos' });
    }

    const usuario = rows[0];

    if (!usuario.activo) {
      return res.status(401).json({ error: 'Usuario inactivo. Contacte al administrador.' });
    }

    if (!usuario.password_hash) {
      return res.status(401).json({ error: 'Tu cuenta está pendiente de activación. Revisá tu email.' });
    }

    const passwordValida = await bcrypt.compare(password, usuario.password_hash);
    if (!passwordValida) {
      return res.status(401).json({ error: 'Email o contraseña incorrectos' });
    }

    const expiresIn = process.env.JWT_EXPIRES_IN || '24h';
    const ROLES_SAVEAN = ['inspector', 'sanidad', 'punto_control'];
    const moduloFinal = ROLES_SAVEAN.includes(usuario.rol)
      ? 'savean'
      : (usuario.modulo || 'tickets');
    const token = jwt.sign(
      {
        usuarioId: usuario.usuarioId,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        modulo: moduloFinal,
        puedeEditarDatos: Boolean(usuario.puede_editar_datos),
        puedeSolicitar: Boolean(usuario.puede_solicitar),
        formularioId: usuario.formularioId || null,
      },
      process.env.JWT_SECRET,
      { expiresIn }
    );

    // Convert JWT expiry string to seconds for the frontend
    let expiresInSeconds = 86400;
    if (typeof expiresIn === 'string') {
      const match = expiresIn.match(/^(\d+)(h|m|s|d)?$/);
      if (match) {
        const val = parseInt(match[1], 10);
        const unit = match[2] || 's';
        const multipliers = { s: 1, m: 60, h: 3600, d: 86400 };
        expiresInSeconds = val * (multipliers[unit] || 1);
      }
    }

    return res.status(200).json({
      token,
      usuario: {
        usuarioId: usuario.usuarioId,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        modulo: moduloFinal,
        puedeEditarDatos: Boolean(usuario.puede_editar_datos),
        puedeSolicitar: Boolean(usuario.puede_solicitar),
        formularioId: usuario.formularioId || null,
      },
      expiresIn: expiresInSeconds,
    });
  } catch (err) {
    console.error('[POST /auth/login]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/auth/invitacion/:token — PUBLIC (obtener datos del usuario pendiente)
router.get('/invitacion/:token', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT usuarioId, nombre, email, rol, modulo, invitation_expires_at
       FROM usuarios WHERE invitation_token = ? AND password_hash = ''`,
      [req.params.token]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Token inválido o ya utilizado' });
    const u = rows[0];
    if (new Date(u.invitation_expires_at) < new Date()) {
      return res.status(410).json({ error: 'El link expiró. Pedile al administrador que te reenvíe la invitación.' });
    }
    return res.json({ nombre: u.nombre, email: u.email, rol: u.rol, modulo: u.modulo });
  } catch (err) {
    console.error('[GET /auth/invitacion/:token]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/auth/activar — PUBLIC (establecer contraseña y activar cuenta)
router.post('/activar', activarLimiter, async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password || password.length < 8) {
      return res.status(400).json({ error: 'Token y contraseña (mínimo 8 caracteres) son requeridos' });
    }

    const [rows] = await pool.query(
      `SELECT usuarioId, nombre, email, rol, modulo, invitation_expires_at
       FROM usuarios WHERE invitation_token = ? AND password_hash = ''`,
      [token]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Token inválido o ya utilizado' });
    const u = rows[0];
    if (new Date(u.invitation_expires_at) < new Date()) {
      return res.status(410).json({ error: 'El link expiró. Pedile al administrador que te reenvíe la invitación.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await pool.query(
      `UPDATE usuarios SET password_hash = ?, invitation_token = NULL, invitation_expires_at = NULL WHERE usuarioId = ?`,
      [passwordHash, u.usuarioId]
    );

    const expiresIn = process.env.JWT_EXPIRES_IN || '24h';
    const ROLES_SAVEAN_ACT = ['inspector', 'sanidad', 'punto_control'];
    const moduloActivar = ROLES_SAVEAN_ACT.includes(u.rol) ? 'savean' : (u.modulo || 'tickets');
    const jwtToken = jwt.sign(
      { usuarioId: u.usuarioId, nombre: u.nombre, email: u.email, rol: u.rol, modulo: moduloActivar },
      process.env.JWT_SECRET,
      { expiresIn }
    );

    return res.status(200).json({
      token: jwtToken,
      usuario: { usuarioId: u.usuarioId, nombre: u.nombre, email: u.email, rol: u.rol, modulo: moduloActivar },
    });
  } catch (err) {
    console.error('[POST /auth/activar]', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
