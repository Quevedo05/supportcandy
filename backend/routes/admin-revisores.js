const express = require('express');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../db/connection');
const { autenticar } = require('../middleware/auth');
const { soloAdmin } = require('../middleware/adminOnly');

const router = express.Router();

// GET /api/admin/revisores
router.get('/', autenticar, soloAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nombre, email, activo, programas, visibilidad, estado_minimo, creado_en FROM usuarios_revisores ORDER BY creado_en DESC'
    );
    res.json({ revisores: rows });
  } catch (err) {
    console.error('[GET /admin/revisores]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

// POST /api/admin/revisores
router.post('/', autenticar, soloAdmin, async (req, res) => {
  try {
    const { nombre, email, password, programas, visibilidad, estado_minimo } = req.body;
    if (!nombre?.trim()) return res.status(400).json({ error: 'Nombre requerido' });
    if (!email?.trim()) return res.status(400).json({ error: 'Email requerido' });
    if (!password || password.length < 8) return res.status(400).json({ error: 'Contraseña mínimo 8 caracteres' });
    if (!Array.isArray(programas) || programas.length === 0) return res.status(400).json({ error: 'Seleccioná al menos un programa' });

    const [exist] = await pool.query('SELECT id FROM usuarios_revisores WHERE email = ?', [email.trim().toLowerCase()]);
    if (exist.length > 0) return res.status(400).json({ error: 'Ya existe un revisor con ese email' });

    const id = uuidv4();
    const hash = await bcrypt.hash(password, 10);
    await pool.query(
      `INSERT INTO usuarios_revisores (id, nombre, email, password_hash, programas, visibilidad, estado_minimo)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, nombre.trim(), email.trim().toLowerCase(), hash, JSON.stringify(programas),
       visibilidad || 'desde_inicio', estado_minimo || null]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('[POST /admin/revisores]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

// PATCH /api/admin/revisores/:id
router.patch('/:id', autenticar, soloAdmin, async (req, res) => {
  try {
    const { nombre, email, password, programas, visibilidad, estado_minimo, activo } = req.body;
    const campos = [];
    const valores = [];

    if (nombre !== undefined) { campos.push('nombre = ?'); valores.push(nombre.trim()); }
    if (email !== undefined) { campos.push('email = ?'); valores.push(email.trim().toLowerCase()); }
    if (password) { campos.push('password_hash = ?'); valores.push(await bcrypt.hash(password, 10)); }
    if (programas !== undefined) { campos.push('programas = ?'); valores.push(JSON.stringify(programas)); }
    if (visibilidad !== undefined) { campos.push('visibilidad = ?'); valores.push(visibilidad); }
    if (estado_minimo !== undefined) { campos.push('estado_minimo = ?'); valores.push(estado_minimo || null); }
    if (activo !== undefined) { campos.push('activo = ?'); valores.push(activo ? 1 : 0); }

    if (campos.length === 0) return res.status(400).json({ error: 'Nada que actualizar' });

    valores.push(req.params.id);
    await pool.query(`UPDATE usuarios_revisores SET ${campos.join(', ')} WHERE id = ?`, valores);
    res.json({ ok: true });
  } catch (err) {
    console.error('[PATCH /admin/revisores/:id]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

// DELETE /api/admin/revisores/:id
router.delete('/:id', autenticar, soloAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM usuarios_revisores WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /admin/revisores/:id]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

module.exports = router;
