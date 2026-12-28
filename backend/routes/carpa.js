'use strict';
const express = require('express');
const { autenticar } = require('../middleware/auth');
const { pool } = require('../db/connection');

const router = express.Router();

// ── Middlewares ───────────────────────────────────────────────────────────────
function soloCarpa(req, res, next) {
  if (!req.usuario) return res.status(401).json({ error: 'No autenticado', codigo: 'NO_AUTENTICADO' });
  const { rol, modulo } = req.usuario;
  if (rol === 'admin' || rol === 'dev' || modulo === 'carpa') return next();
  return res.status(403).json({ error: 'Acceso denegado. Módulo incorrecto.', codigo: 'MODULO_INCORRECTO' });
}

function soloAdminCarpa(req, res, next) {
  const { rol } = req.usuario;
  if (rol === 'admin' || rol === 'dev') return next();
  return res.status(403).json({ error: 'Se requiere rol de administrador.', codigo: 'PERMISO_INSUFICIENTE' });
}

// ── Helper: parsear precio argentino ─────────────────────────────────────────
// Acepta: "8500", "8.500" (miles con punto), "8.500,50" (europeo), "8500.50" (anglosajón)
function parsearPrecio(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const str = raw.toString().trim();
  let normalizado;
  if (/,\d{1,2}$/.test(str)) {
    // Formato europeo con coma decimal: 8.500,50 → 8500.50
    normalizado = str.replace(/\./g, '').replace(',', '.');
  } else {
    const partes = str.split('.');
    if (partes.length === 2 && partes[1].length === 3) {
      // Punto como separador de miles: 8.500 → 8500
      normalizado = str.replace(/\./g, '');
    } else {
      normalizado = str.replace(/,/g, '');
    }
  }
  const num = parseFloat(normalizado);
  return isNaN(num) || num < 0 ? null : Math.round(num * 100) / 100;
}

// ── Fase 2 — health check ─────────────────────────────────────────────────────
router.get('/ping', autenticar, soloCarpa, (_req, res) => {
  res.json({ ok: true, modulo: 'carpa' });
});

// ═══════════════════════════════════════════════════════════════════════════════
// EVENTOS
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/eventos', autenticar, soloCarpa, async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM carpa_eventos ORDER BY id DESC');
    res.json({ eventos: rows });
  } catch (err) {
    console.error('[GET /carpa/eventos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.post('/eventos', autenticar, soloCarpa, soloAdminCarpa, async (req, res) => {
  try {
    const { nombre, lugar, fecha_inicio, fecha_fin } = req.body;
    if (!nombre?.trim()) return res.status(400).json({ error: 'El nombre es requerido.' });
    if (!fecha_inicio) return res.status(400).json({ error: 'La fecha de inicio es requerida.' });

    const [result] = await pool.query(
      'INSERT INTO carpa_eventos (nombre, lugar, fecha_inicio, fecha_fin, activo) VALUES (?, ?, ?, ?, 1)',
      [nombre.trim(), lugar?.trim() || null, fecha_inicio, fecha_fin || null]
    );
    const [[evento]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [result.insertId]);
    res.status(201).json({ evento });
  } catch (err) {
    console.error('[POST /carpa/eventos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.patch('/eventos/:id', autenticar, soloCarpa, soloAdminCarpa, async (req, res) => {
  try {
    const { id } = req.params;
    const [[ev]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [id]);
    if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

    const { nombre, lugar, fecha_inicio, fecha_fin, activo } = req.body;
    await pool.query(
      'UPDATE carpa_eventos SET nombre=?, lugar=?, fecha_inicio=?, fecha_fin=?, activo=? WHERE id=?',
      [
        nombre?.trim() ?? ev.nombre,
        lugar !== undefined ? (lugar?.trim() || null) : ev.lugar,
        fecha_inicio ?? ev.fecha_inicio,
        fecha_fin !== undefined ? (fecha_fin || null) : ev.fecha_fin,
        activo !== undefined ? (activo ? 1 : 0) : ev.activo,
        id,
      ]
    );
    const [[updated]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [id]);
    res.json({ evento: updated });
  } catch (err) {
    console.error('[PATCH /carpa/eventos/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// PRODUCTOS
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/productos', autenticar, soloCarpa, async (_req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    const eventoId = ev?.id ?? null;

    const sql = `
      SELECT p.*,
        COALESCE(SUM(CASE WHEN m.anulado=0 AND m.tipo='carga_inicial' THEN m.cantidad  ELSE 0 END),0) AS llevado,
        COALESCE(SUM(CASE WHEN m.anulado=0 AND m.tipo='reposicion'   THEN m.cantidad  ELSE 0 END),0) AS repuesto,
        COALESCE(SUM(CASE WHEN m.anulado=0 AND m.tipo='venta'        THEN ABS(m.cantidad) ELSE 0 END),0) AS vendido,
        COALESCE(SUM(CASE WHEN m.anulado=0 AND m.tipo='merma'        THEN ABS(m.cantidad) ELSE 0 END),0) AS merma,
        COALESCE(SUM(CASE WHEN m.anulado=0 AND m.tipo='ajuste'       THEN m.cantidad  ELSE 0 END),0) AS ajustes,
        COALESCE(SUM(CASE WHEN m.anulado=0 THEN m.cantidad ELSE 0 END),0) AS stock_actual
      FROM carpa_productos p
      LEFT JOIN carpa_movimientos m ON m.producto_id = p.id ${eventoId ? 'AND m.evento_id = ?' : 'AND 1=0'}
      GROUP BY p.id
      ORDER BY p.categoria, p.nombre
    `;
    const [rows] = await pool.query(sql, eventoId ? [eventoId] : []);
    res.json({ productos: rows, evento_id: eventoId });
  } catch (err) {
    console.error('[GET /carpa/productos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.post('/productos', autenticar, soloCarpa, async (req, res) => {
  try {
    const { nombre, categoria, unidad, precio, stock_minimo } = req.body;
    if (!nombre?.trim()) return res.status(400).json({ error: 'El nombre es requerido.' });
    const precioNum = parsearPrecio(precio?.toString());
    if (precioNum === null) return res.status(400).json({ error: 'El precio debe ser un número positivo.' });

    const [result] = await pool.query(
      'INSERT INTO carpa_productos (nombre, categoria, unidad, precio, stock_minimo) VALUES (?, ?, ?, ?, ?)',
      [nombre.trim(), categoria?.trim() || null, unidad?.trim() || 'unidad', precioNum, parseInt(stock_minimo) || 0]
    );
    const [[producto]] = await pool.query('SELECT * FROM carpa_productos WHERE id = ?', [result.insertId]);
    res.status(201).json({ producto });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un producto con ese nombre.' });
    console.error('[POST /carpa/productos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.patch('/productos/:id', autenticar, soloCarpa, async (req, res) => {
  try {
    const { id } = req.params;
    const [[p]] = await pool.query('SELECT * FROM carpa_productos WHERE id = ?', [id]);
    if (!p) return res.status(404).json({ error: 'Producto no encontrado.' });

    const { nombre, categoria, unidad, precio, stock_minimo, activo } = req.body;

    // Si se intenta borrar un producto con movimientos, rechazar y forzar desactivar
    if (activo === false || activo === 0) {
      const [[{ n }]] = await pool.query(
        'SELECT COUNT(*) AS n FROM carpa_movimientos WHERE producto_id = ?', [id]
      );
      if (n > 0) {
        // Tiene movimientos: solo se puede desactivar, no borrar (ya solo hacemos PATCH)
        // No es error — simplemente lo marcamos inactivo
      }
    }

    const precioNum = precio !== undefined ? parsearPrecio(precio?.toString()) : null;
    if (precio !== undefined && precioNum === null)
      return res.status(400).json({ error: 'El precio debe ser un número positivo.' });

    await pool.query(
      'UPDATE carpa_productos SET nombre=?, categoria=?, unidad=?, precio=?, stock_minimo=?, activo=? WHERE id=?',
      [
        nombre?.trim() ?? p.nombre,
        categoria !== undefined ? (categoria?.trim() || null) : p.categoria,
        unidad?.trim() ?? p.unidad,
        precioNum ?? p.precio,
        stock_minimo !== undefined ? parseInt(stock_minimo) : p.stock_minimo,
        activo !== undefined ? (activo ? 1 : 0) : p.activo,
        id,
      ]
    );
    const [[updated]] = await pool.query('SELECT * FROM carpa_productos WHERE id = ?', [id]);
    res.json({ producto: updated });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un producto con ese nombre.' });
    console.error('[PATCH /carpa/productos/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/carpa/productos/importar — debe ir ANTES de /:id
router.post('/productos/importar', autenticar, soloCarpa, async (req, res) => {
  try {
    const { productos } = req.body;
    if (!Array.isArray(productos) || !productos.length)
      return res.status(400).json({ error: 'Se requiere un array de productos.' });

    const errores = [];
    const filas = [];

    for (let i = 0; i < productos.length; i++) {
      const p = productos[i];
      const errs = [];
      if (!p.nombre?.toString().trim()) errs.push('nombre requerido');
      const precioNum = parsearPrecio(p.precio?.toString() ?? '');
      if (precioNum === null) errs.push(`precio inválido: "${p.precio}"`);
      if (errs.length) { errores.push({ fila: i + 1, errores: errs }); continue; }
      filas.push({
        nombre: p.nombre.toString().trim(),
        categoria: p.categoria?.toString().trim() || null,
        unidad: p.unidad?.toString().trim() || 'unidad',
        precio: precioNum,
        stock_minimo: parseInt(p.stock_minimo) || 0,
      });
    }

    if (errores.length) return res.status(400).json({ error: 'Importación cancelada por errores.', errores });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const p of filas) {
        await conn.query(
          'INSERT INTO carpa_productos (nombre, categoria, unidad, precio, stock_minimo) VALUES (?, ?, ?, ?, ?)',
          [p.nombre, p.categoria, p.unidad, p.precio, p.stock_minimo]
        );
      }
      await conn.commit();
      res.status(201).json({ importados: filas.length });
    } catch (err) {
      await conn.rollback();
      if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Nombre duplicado en la importación o ya existe en la base.' });
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[POST /carpa/productos/importar]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// MOVIMIENTOS
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/movimientos', autenticar, soloCarpa, async (req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    if (!ev) return res.json({ movimientos: [], total: 0 });

    const { producto_id, tipo, fecha_desde, fecha_hasta, page = 1, limit = 50 } = req.query;
    const cond = ['m.evento_id = ?'];
    const params = [ev.id];

    if (producto_id) { cond.push('m.producto_id = ?'); params.push(producto_id); }
    if (tipo) { cond.push('m.tipo = ?'); params.push(tipo); }
    if (fecha_desde) { cond.push('m.fecha >= ?'); params.push(fecha_desde); }
    if (fecha_hasta) { cond.push('m.fecha <= ?'); params.push(fecha_hasta + ' 23:59:59'); }

    const where = cond.join(' AND ');
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM carpa_movimientos m WHERE ${where}`, params);
    const [movimientos] = await pool.query(
      `SELECT m.*, p.nombre AS producto_nombre
       FROM carpa_movimientos m
       JOIN carpa_productos p ON p.id = m.producto_id
       WHERE ${where}
       ORDER BY m.fecha DESC, m.id DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json({ movimientos, total });
  } catch (err) {
    console.error('[GET /carpa/movimientos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /movimientos — merma o ajuste (un solo producto)
router.post('/movimientos', autenticar, soloCarpa, async (req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    if (!ev) return res.status(400).json({ error: 'No hay evento activo.' });

    const { producto_id, tipo, cantidad, signo, observacion } = req.body;
    if (!['merma', 'ajuste'].includes(tipo))
      return res.status(400).json({ error: 'tipo debe ser "merma" o "ajuste".' });
    if (!observacion?.trim())
      return res.status(400).json({ error: 'La observación es obligatoria.' });
    if (!cantidad || isNaN(cantidad) || parseInt(cantidad) <= 0)
      return res.status(400).json({ error: 'La cantidad debe ser un entero positivo.' });

    const cantInt = parseInt(cantidad);
    // merma siempre resta; ajuste puede sumar o restar según signo ('+'  o '-')
    const cantFinal = tipo === 'merma' ? -cantInt : (signo === '-' ? -cantInt : cantInt);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[prod]] = await conn.query(
        'SELECT id FROM carpa_productos WHERE id = ? AND activo = 1 FOR UPDATE', [producto_id]
      );
      if (!prod) { await conn.rollback(); return res.status(404).json({ error: 'Producto no encontrado o inactivo.' }); }

      if (cantFinal < 0) {
        const [[{ stock }]] = await conn.query(
          'SELECT COALESCE(SUM(CASE WHEN anulado=0 THEN cantidad ELSE 0 END),0) AS stock FROM carpa_movimientos WHERE evento_id=? AND producto_id=?',
          [ev.id, producto_id]
        );
        const stockNum = Number(stock);
        if (stockNum + cantFinal < 0) {
          await conn.rollback();
          return res.status(400).json({ error: `Stock insuficiente. Stock actual: ${stockNum}.` });
        }
      }

      await conn.query(
        'INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (?,?,?,?,?,?,NOW())',
        [ev.id, producto_id, tipo, cantFinal, observacion.trim(), req.usuario.usuarioId]
      );
      await conn.commit();
      res.status(201).json({ ok: true });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[POST /carpa/movimientos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /movimientos/lote — carga inicial o reposición (múltiples productos)
router.post('/movimientos/lote', autenticar, soloCarpa, async (req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    if (!ev) return res.status(400).json({ error: 'No hay evento activo.' });

    const { tipo, items, observacion } = req.body;
    if (!['carga_inicial', 'reposicion'].includes(tipo))
      return res.status(400).json({ error: 'tipo debe ser "carga_inicial" o "reposicion".' });
    if (!Array.isArray(items)) return res.status(400).json({ error: 'items debe ser un array.' });

    const itemsValidos = items.filter(it => it.cantidad && parseInt(it.cantidad) > 0);
    if (!itemsValidos.length) return res.status(400).json({ error: 'Ningún item tiene cantidad válida.' });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const item of itemsValidos) {
        const cant = parseInt(item.cantidad);
        const [[prod]] = await conn.query('SELECT id FROM carpa_productos WHERE id = ? FOR UPDATE', [item.producto_id]);
        if (!prod) {
          await conn.rollback();
          return res.status(400).json({ error: `Producto id ${item.producto_id} no encontrado.` });
        }
        await conn.query(
          'INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (?,?,?,?,?,?,NOW())',
          [ev.id, item.producto_id, tipo, cant, observacion?.trim() || null, req.usuario.usuarioId]
        );
      }
      await conn.commit();
      res.status(201).json({ ok: true, registrados: itemsValidos.length });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[POST /carpa/movimientos/lote]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /movimientos/:id/anular
router.post('/movimientos/:id/anular', autenticar, soloCarpa, async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body;
    if (!motivo?.trim()) return res.status(400).json({ error: 'El motivo es obligatorio.' });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[mov]] = await conn.query('SELECT * FROM carpa_movimientos WHERE id = ?', [id]);
      if (!mov) { await conn.rollback(); return res.status(404).json({ error: 'Movimiento no encontrado.' }); }
      if (mov.anulado) { await conn.rollback(); return res.status(400).json({ error: 'El movimiento ya está anulado.' }); }
      if (mov.venta_id) { await conn.rollback(); return res.status(400).json({ error: 'Los movimientos de venta se anulan anulando la venta.' }); }

      // Si era carga/reposición (cantidad positiva), anularla resta ese stock → no puede quedar negativo
      if (Number(mov.cantidad) > 0) {
        const [[{ stock }]] = await conn.query(
          'SELECT COALESCE(SUM(CASE WHEN anulado=0 THEN cantidad ELSE 0 END),0) AS stock FROM carpa_movimientos WHERE evento_id=? AND producto_id=?',
          [mov.evento_id, mov.producto_id]
        );
        const stockNum = Number(stock);
        if (stockNum - Number(mov.cantidad) < 0) {
          await conn.rollback();
          return res.status(400).json({
            error: `Anular dejaría stock negativo. Stock actual: ${stockNum}, se anularían ${mov.cantidad} unidades.`,
          });
        }
      }

      await conn.query(
        'UPDATE carpa_movimientos SET anulado=1, anulado_por=?, anulado_en=NOW() WHERE id=?',
        [req.usuario.usuarioId, id]
      );
      await conn.commit();
      res.json({ ok: true });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[POST /carpa/movimientos/:id/anular]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// VENTAS (stubs — Fase 4)
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/ventas', autenticar, soloCarpa, (_req, res) => res.json({ ventas: [] }));
router.get('/ventas/:id', autenticar, soloCarpa, (_req, res) => res.status(404).json({ error: 'No implementado aún.' }));
router.post('/ventas', autenticar, soloCarpa, (_req, res) => res.status(501).json({ error: 'Fase 4.' }));
router.post('/ventas/:id/anular', autenticar, soloCarpa, (_req, res) => res.status(501).json({ error: 'Fase 4.' }));

// ═══════════════════════════════════════════════════════════════════════════════
// RESUMEN (stub — Fase 5)
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/resumen', autenticar, soloCarpa, (_req, res) => res.json({ resumen: null }));

module.exports = router;
