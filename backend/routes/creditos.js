const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../db/connection');
const { autenticar } = require('../middleware/auth');
const { soloAdmin } = require('../middleware/adminOnly');

const router = express.Router();

// ─── GET /api/creditos/publicos — sin autenticación ───────────────────────────
router.get('/publicos', async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT id, nombre, descripcion, monto, condiciones, url_externa, orden
     FROM creditos_publicados
     WHERE activo = 1
     ORDER BY orden ASC, creado_en ASC`
  );
  res.json({ creditos: rows });
});

// ─── GET /api/creditos — admin ────────────────────────────────────────────────
router.get('/', autenticar, soloAdmin, async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT id, nombre, descripcion, monto, condiciones, url_externa, activo, orden, creado_en
     FROM creditos_publicados
     ORDER BY orden ASC, creado_en ASC`
  );
  res.json({ creditos: rows });
});

// ─── POST /api/creditos — admin ───────────────────────────────────────────────
router.post('/', autenticar, soloAdmin, async (req, res) => {
  const { nombre, descripcion, monto, condiciones, url_externa, activo, orden } = req.body;

  if (!nombre?.trim()) return res.status(400).json({ error: 'El nombre es requerido' });
  if (!url_externa?.trim()) return res.status(400).json({ error: 'La URL externa es requerida' });

  const id = uuidv4();
  await pool.query(
    `INSERT INTO creditos_publicados (id, nombre, descripcion, monto, condiciones, url_externa, activo, orden)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      nombre.trim(),
      descripcion?.trim() || null,
      monto?.trim() || null,
      condiciones?.trim() || null,
      url_externa.trim(),
      activo ? 1 : 0,
      orden ?? 0,
    ]
  );

  const [[row]] = await pool.query('SELECT * FROM creditos_publicados WHERE id = ?', [id]);
  res.status(201).json(row);
});

// ─── PATCH /api/creditos/:id — admin ──────────────────────────────────────────
router.patch('/:id', autenticar, soloAdmin, async (req, res) => {
  const { id } = req.params;
  const { nombre, descripcion, monto, condiciones, url_externa, activo, orden } = req.body;

  const setClauses = [];
  const params = [];

  if (nombre !== undefined)      { setClauses.push('nombre = ?');      params.push(nombre.trim()); }
  if (descripcion !== undefined) { setClauses.push('descripcion = ?'); params.push(descripcion?.trim() || null); }
  if (monto !== undefined)       { setClauses.push('monto = ?');       params.push(monto?.trim() || null); }
  if (condiciones !== undefined) { setClauses.push('condiciones = ?'); params.push(condiciones?.trim() || null); }
  if (url_externa !== undefined) { setClauses.push('url_externa = ?'); params.push(url_externa.trim()); }
  if (activo !== undefined)      { setClauses.push('activo = ?');      params.push(activo ? 1 : 0); }
  if (orden !== undefined)       { setClauses.push('orden = ?');       params.push(orden); }

  if (setClauses.length === 0) return res.status(400).json({ error: 'Nada que actualizar' });

  params.push(id);
  await pool.query(`UPDATE creditos_publicados SET ${setClauses.join(', ')} WHERE id = ?`, params);

  const [[row]] = await pool.query('SELECT * FROM creditos_publicados WHERE id = ?', [id]);
  if (!row) return res.status(404).json({ error: 'Crédito no encontrado' });
  res.json(row);
});

// ─── DELETE /api/creditos/:id — admin ────────────────────────────────────────
router.delete('/:id', autenticar, soloAdmin, async (req, res) => {
  const { id } = req.params;
  const [result] = await pool.query('DELETE FROM creditos_publicados WHERE id = ?', [id]);
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Crédito no encontrado' });
  res.json({ ok: true });
});

module.exports = router;
