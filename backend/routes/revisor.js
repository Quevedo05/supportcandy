const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../db/connection');
const { autenticar, soloRevisor } = require('../middleware/auth');

const router = express.Router();

// GET /api/revisor/tickets
router.get('/tickets', autenticar, soloRevisor, async (req, res) => {
  try {
    const revisorId = req.usuario.usuarioId;
    const [revisorRows] = await pool.query(
      'SELECT programas, visibilidad, estado_minimo FROM usuarios_revisores WHERE id = ?',
      [revisorId]
    );
    if (revisorRows.length === 0) return res.status(403).json({ error: 'Revisor no encontrado' });

    const { programas, visibilidad, estado_minimo } = revisorRows[0];
    const listaProgramas = Array.isArray(programas) ? programas : JSON.parse(programas || '[]');

    if (listaProgramas.length === 0) return res.json({ tickets: [] });

    const placeholders = listaProgramas.map(() => '?').join(',');

    let whereExtra = '';
    const extraParams = [];
    if (visibilidad === 'desde_estado' && estado_minimo) {
      whereExtra = `AND (t.estado = ? OR tr.id IS NOT NULL)`;
      extraParams.push(estado_minimo);
    }

    const [rows] = await pool.query(
      `SELECT
         t.ticketId, t.numero, t.titulo, t.estado, t.fecha_creacion,
         t.ciudadano_nombre, t.ciudadano_email, t.ciudadano_telefono, t.ciudadano_dni,
         f.programa AS formulario_programa,
         tr.id AS revisionId, tr.decision, tr.observacion, tr.fecha AS fechaDecision
       FROM tickets t
       LEFT JOIN formularios f ON f.formularioId = t.formularioId
       LEFT JOIN ticket_revisiones tr ON tr.ticket_id = t.ticketId AND tr.revisor_id = ?
       WHERE f.programa IN (${placeholders})
       ${whereExtra}
       ORDER BY t.fecha_creacion DESC`,
      [revisorId, ...listaProgramas, ...extraParams]
    );

    res.json({ tickets: rows });
  } catch (err) {
    console.error('[GET /revisor/tickets]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

// GET /api/revisor/tickets/:id — detalle completo del ticket
router.get('/tickets/:id', autenticar, soloRevisor, async (req, res) => {
  try {
    const revisorId = req.usuario.usuarioId;
    const [revisorRows] = await pool.query(
      'SELECT programas FROM usuarios_revisores WHERE id = ?',
      [revisorId]
    );
    if (revisorRows.length === 0) return res.status(403).json({ error: 'Revisor no encontrado' });

    const listaProgramas = Array.isArray(revisorRows[0].programas)
      ? revisorRows[0].programas
      : JSON.parse(revisorRows[0].programas || '[]');

    const [rows] = await pool.query(
      `SELECT t.*, f.programa AS formulario_programa, f.campos AS formulario_campos,
              tr.id AS revisionId, tr.decision, tr.observacion, tr.fecha AS fechaDecision
       FROM tickets t
       LEFT JOIN formularios f ON f.formularioId = t.formularioId
       LEFT JOIN ticket_revisiones tr ON tr.ticket_id = t.ticketId AND tr.revisor_id = ?
       WHERE t.ticketId = ? AND f.programa IN (${listaProgramas.map(() => '?').join(',')})`,
      [revisorId, req.params.id, ...listaProgramas]
    );

    if (rows.length === 0) return res.status(404).json({ error: 'Ticket no encontrado' });
    res.json({ ticket: rows[0] });
  } catch (err) {
    console.error('[GET /revisor/tickets/:id]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

// PUT /api/revisor/tickets/:id/decision
router.put('/tickets/:id/decision', autenticar, soloRevisor, async (req, res) => {
  try {
    const revisorId = req.usuario.usuarioId;
    const { decision, observacion } = req.body;

    if (!['aprobado', 'rechazado'].includes(decision)) {
      return res.status(400).json({ error: 'Decisión debe ser "aprobado" o "rechazado"' });
    }
    if (decision === 'rechazado' && !observacion?.trim()) {
      return res.status(400).json({ error: 'La observación es requerida al rechazar' });
    }

    const [revisorRows] = await pool.query(
      'SELECT programas FROM usuarios_revisores WHERE id = ?',
      [revisorId]
    );
    if (revisorRows.length === 0) return res.status(403).json({ error: 'Revisor no encontrado' });

    const listaProgramas = Array.isArray(revisorRows[0].programas)
      ? revisorRows[0].programas
      : JSON.parse(revisorRows[0].programas || '[]');

    const [ticketRows] = await pool.query(
      `SELECT t.ticketId FROM tickets t
       LEFT JOIN formularios f ON f.formularioId = t.formularioId
       WHERE t.ticketId = ? AND f.programa IN (${listaProgramas.map(() => '?').join(',')})`,
      [req.params.id, ...listaProgramas]
    );
    if (ticketRows.length === 0) return res.status(404).json({ error: 'Ticket no encontrado' });

    const id = uuidv4();
    await pool.query(
      `INSERT INTO ticket_revisiones (id, ticket_id, revisor_id, decision, observacion, fecha)
       VALUES (?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE decision = VALUES(decision), observacion = VALUES(observacion), fecha = NOW()`,
      [id, req.params.id, revisorId, decision, observacion?.trim() || null]
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('[PUT /revisor/tickets/:id/decision]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

module.exports = router;
