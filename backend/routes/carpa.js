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
// VENTAS
// ═══════════════════════════════════════════════════════════════════════════════

// Helper: construye la respuesta completa de una venta con sus items
async function buildVentaResponse(ventaId) {
  const [[venta]] = await pool.query('SELECT * FROM carpa_ventas WHERE id = ?', [ventaId]);
  const [[evento]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [venta.evento_id]);
  const [movs] = await pool.query(
    `SELECT m.*, p.nombre AS producto_nombre
     FROM carpa_movimientos m
     JOIN carpa_productos p ON p.id = m.producto_id
     WHERE m.venta_id = ? AND m.tipo = 'venta'
     ORDER BY m.id`,
    [ventaId]
  );
  return {
    venta: { ...venta, total: Number(venta.total), anulada: Number(venta.anulada) },
    evento,
    items: movs.map(m => {
      const cant = Math.abs(Number(m.cantidad));
      const pu   = Number(m.precio_unitario);
      return {
        producto_id:      Number(m.producto_id),
        producto_nombre:  m.producto_nombre,
        cantidad:         cant,
        precio_unitario:  pu,
        subtotal:         Math.round(cant * Math.round(pu * 100)) / 100,
      };
    }),
  };
}

// GET /ventas — lista ventas del evento activo
router.get('/ventas', autenticar, soloCarpa, async (req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    if (!ev) return res.json({ ventas: [], total: 0 });

    const { page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) AS total FROM carpa_ventas WHERE evento_id = ?', [ev.id]
    );
    const [ventas] = await pool.query(
      'SELECT * FROM carpa_ventas WHERE evento_id = ? ORDER BY fecha DESC, id DESC LIMIT ? OFFSET ?',
      [ev.id, parseInt(limit), offset]
    );
    res.json({
      ventas: ventas.map(v => ({ ...v, total: Number(v.total) })),
      total: Number(total),
    });
  } catch (err) {
    console.error('[GET /carpa/ventas]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /ventas/:id — detalle para reimprimir
router.get('/ventas/:id', autenticar, soloCarpa, async (req, res) => {
  try {
    const { id } = req.params;
    const [[v]] = await pool.query('SELECT id FROM carpa_ventas WHERE id = ?', [id]);
    if (!v) return res.status(404).json({ error: 'Venta no encontrada.' });
    res.json(await buildVentaResponse(Number(id)));
  } catch (err) {
    console.error('[GET /carpa/ventas/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /ventas — registrar venta
router.post('/ventas', autenticar, soloCarpa, async (req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT * FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    if (!ev) return res.status(400).json({ error: 'No hay evento activo.' });

    const { clave_cliente, medio_pago, fecha, items } = req.body;

    if (!clave_cliente || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clave_cliente))
      return res.status(400).json({ error: 'clave_cliente debe ser un UUID válido.' });
    if (!['efectivo', 'transferencia_qr', 'debito', 'credito'].includes(medio_pago))
      return res.status(400).json({ error: 'medio_pago inválido.' });
    if (!Array.isArray(items) || !items.length)
      return res.status(400).json({ error: 'Se requiere al menos un item.' });
    for (const it of items) {
      const c = Number(it.cantidad);
      if (!it.producto_id || !Number.isInteger(c) || c <= 0)
        return res.status(400).json({ error: 'Cada item requiere producto_id y cantidad entera positiva.' });
    }

    // Idempotencia: si ya existe la clave_cliente, devolver la venta original
    const [[existente]] = await pool.query('SELECT id FROM carpa_ventas WHERE clave_cliente = ?', [clave_cliente]);
    if (existente) return res.json(await buildVentaResponse(existente.id));

    // Fecha: validar entre inicio del evento y ahora
    let fechaVenta;
    if (fecha) {
      const f = new Date(fecha);
      const inicio = new Date(ev.fecha_inicio);
      const ahora = new Date();
      if (isNaN(f.getTime()) || f < inicio || f > ahora)
        return res.status(400).json({ error: `La fecha debe estar entre ${ev.fecha_inicio} y el momento actual.` });
      fechaVenta = f.toISOString().slice(0, 19).replace('T', ' ');
    } else {
      // Usar hora de Argentina (UTC-3)
      const ar = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires' }));
      fechaVenta = `${ar.getFullYear()}-${String(ar.getMonth()+1).padStart(2,'0')}-${String(ar.getDate()).padStart(2,'0')} ${String(ar.getHours()).padStart(2,'0')}:${String(ar.getMinutes()).padStart(2,'0')}:${String(ar.getSeconds()).padStart(2,'0')}`;
    }

    // Ordenar por producto_id para evitar deadlocks entre transacciones concurrentes
    const sortedItems = [...items].sort((a, b) => Number(a.producto_id) - Number(b.producto_id));
    const productoIds = sortedItems.map(it => Number(it.producto_id));

    const conn = await pool.getConnection();
    try {
      // READ COMMITTED: cada lectura ve los datos más recientes ya confirmados.
      // Sin esto, dos transacciones simultáneas podrían leer el mismo snapshot de
      // stock (REPEATABLE READ) y ambas creer que hay suficiente para vender.
      await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();

      // Bloquear productos ordenados por id (evita deadlocks cruzados)
      const ph = productoIds.map(() => '?').join(',');
      const [prods] = await conn.query(
        `SELECT * FROM carpa_productos WHERE id IN (${ph}) AND activo = 1 ORDER BY id FOR UPDATE`,
        productoIds
      );

      for (const id of productoIds) {
        if (!prods.find(p => Number(p.id) === id)) {
          await conn.rollback();
          return res.status(400).json({ error: `Producto id ${id} no encontrado o inactivo.` });
        }
      }

      // Idempotencia, segunda búsqueda: si un reintento simultáneo esperó el bloqueo
      // de productos mientras la venta original se confirmaba, ahora esa venta ya
      // existe. Hay que devolverla acá, ANTES de validar stock: si la original agotó
      // el stock, el reintento fallaría con "Stock insuficiente" aunque la venta sí
      // quedó registrada. Funciona porque la transacción es READ COMMITTED (seteado
      // arriba): con REPEATABLE READ esta lectura usaría un snapshot anterior y no
      // vería la venta recién confirmada. La primera búsqueda (más arriba) se hace
      // fuera de la transacción por la misma razón.
      const [[yaExiste]] = await conn.query(
        'SELECT id FROM carpa_ventas WHERE clave_cliente = ?', [clave_cliente]
      );
      if (yaExiste) {
        await conn.rollback();
        return res.json(await buildVentaResponse(yaExiste.id));
      }

      // Verificar stock (READ COMMITTED garantiza que vemos lo que T1 ya confirmó)
      for (const it of sortedItems) {
        const [[{ stock }]] = await conn.query(
          'SELECT COALESCE(SUM(CASE WHEN anulado=0 THEN cantidad ELSE 0 END),0) AS stock FROM carpa_movimientos WHERE evento_id=? AND producto_id=?',
          [ev.id, it.producto_id]
        );
        const stockNum = Number(stock);
        const cantNum  = Number(it.cantidad);
        if (stockNum < cantNum) {
          await conn.rollback();
          const prod = prods.find(p => Number(p.id) === Number(it.producto_id));
          return res.status(400).json({
            error: `Stock insuficiente para "${prod.nombre}". Disponible: ${stockNum}.`,
            producto_id: Number(it.producto_id),
            stock_actual: stockNum,
          });
        }
      }

      // Total en centavos para evitar errores de punto flotante
      let totalCentavos = 0;
      for (const it of sortedItems) {
        const prod = prods.find(p => Number(p.id) === Number(it.producto_id));
        totalCentavos += Math.round(Number(prod.precio) * 100) * Number(it.cantidad);
      }
      const total = totalCentavos / 100;

      const [result] = await conn.query(
        'INSERT INTO carpa_ventas (clave_cliente, evento_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?)',
        [clave_cliente, ev.id, total, medio_pago, req.usuario.usuarioId, fechaVenta]
      );
      const ventaId = result.insertId;

      for (const it of sortedItems) {
        const prod = prods.find(p => Number(p.id) === Number(it.producto_id));
        const precioUnitario = Math.round(Number(prod.precio) * 100) / 100;
        await conn.query(
          'INSERT INTO carpa_movimientos (evento_id, producto_id, venta_id, tipo, cantidad, precio_unitario, usuario_id, fecha) VALUES (?,?,?,?,?,?,?,?)',
          [ev.id, Number(it.producto_id), ventaId, 'venta', -Number(it.cantidad), precioUnitario, req.usuario.usuarioId, fechaVenta]
        );
      }

      await conn.commit();
      res.status(201).json(await buildVentaResponse(ventaId));
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      // Carrera entre dos requests con la misma clave_cliente: devolver la que ganó
      try {
        const [[ex]] = await pool.query('SELECT id FROM carpa_ventas WHERE clave_cliente = ?', [req.body?.clave_cliente]);
        if (ex) return res.json(await buildVentaResponse(ex.id));
      } catch {}
    }
    console.error('[POST /carpa/ventas]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /ventas/:id/anular
router.post('/ventas/:id/anular', autenticar, soloCarpa, async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body;
    if (!motivo?.trim()) return res.status(400).json({ error: 'El motivo es obligatorio.' });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [[venta]] = await conn.query('SELECT * FROM carpa_ventas WHERE id = ? FOR UPDATE', [id]);
      if (!venta) { await conn.rollback(); return res.status(404).json({ error: 'Venta no encontrada.' }); }
      if (Number(venta.anulada)) { await conn.rollback(); return res.status(400).json({ error: 'La venta ya está anulada.' }); }

      await conn.query(
        'UPDATE carpa_ventas SET anulada=1, anulada_por=?, anulada_en=NOW(), motivo_anulacion=? WHERE id=?',
        [req.usuario.usuarioId, motivo.trim(), id]
      );
      // Anular todos los movimientos de la venta (devuelve el stock automáticamente)
      await conn.query(
        'UPDATE carpa_movimientos SET anulado=1, anulado_por=?, anulado_en=NOW() WHERE venta_id=?',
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
    console.error('[POST /carpa/ventas/:id/anular]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// RESUMEN
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/resumen', autenticar, soloCarpa, async (req, res) => {
  try {
    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 LIMIT 1');
    if (!ev) return res.json({ resumen: null });

    const { fecha_desde, fecha_hasta } = req.query;

    const filters = ['v.evento_id = ?', 'v.anulada = 0'];
    const params  = [ev.id];
    if (fecha_desde) { filters.push('DATE(v.fecha) >= ?'); params.push(fecha_desde); }
    if (fecha_hasta) { filters.push('DATE(v.fecha) <= ?'); params.push(fecha_hasta); }
    const where = filters.join(' AND ');

    const [[{ total_general, total_ventas }]] = await pool.query(
      `SELECT COALESCE(SUM(v.total), 0) AS total_general, COUNT(*) AS total_ventas
       FROM carpa_ventas v WHERE ${where}`, params
    );

    const [por_dia] = await pool.query(
      `SELECT DATE(v.fecha) AS fecha,
         COALESCE(SUM(v.total), 0) AS total,
         COUNT(*) AS ventas
       FROM carpa_ventas v WHERE ${where}
       GROUP BY DATE(v.fecha) ORDER BY fecha`, params
    );

    // Total por producto usando precio_unitario histórico del movimiento
    const [por_producto] = await pool.query(
      `SELECT m.producto_id, p.nombre,
         COALESCE(SUM(ABS(m.cantidad)), 0) AS cantidad,
         COALESCE(SUM(ABS(m.cantidad) * m.precio_unitario), 0) AS total
       FROM carpa_ventas v
       JOIN carpa_movimientos m ON m.venta_id = v.id AND m.tipo = 'venta' AND m.anulado = 0
       JOIN carpa_productos p ON p.id = m.producto_id
       WHERE ${where}
       GROUP BY m.producto_id, p.nombre ORDER BY total DESC`, params
    );

    const [por_medio_pago] = await pool.query(
      `SELECT v.medio_pago,
         COALESCE(SUM(v.total), 0) AS total,
         COUNT(*) AS ventas
       FROM carpa_ventas v WHERE ${where}
       GROUP BY v.medio_pago ORDER BY total DESC`, params
    );

    // DATE() en mysql2 puede devolver un objeto Date o un string según la config
    const toDateStr = (v) => v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

    res.json({
      periodo: { desde: fecha_desde || null, hasta: fecha_hasta || null },
      resumen: {
        total_general: Number(total_general),
        total_ventas:  Number(total_ventas),
        por_dia: por_dia.map(d => ({
          fecha:  toDateStr(d.fecha),
          total:  Number(d.total),
          ventas: Number(d.ventas),
        })),
        por_producto: por_producto.map(p => ({
          producto_id: Number(p.producto_id),
          nombre:      p.nombre,
          cantidad:    Number(p.cantidad),
          total:       Number(p.total),
        })),
        por_medio_pago: por_medio_pago.map(m => ({
          medio_pago: m.medio_pago,
          total:      Number(m.total),
          ventas:     Number(m.ventas),
        })),
      },
    });
  } catch (err) {
    console.error('[GET /carpa/resumen]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
