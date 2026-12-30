'use strict';
const express = require('express');
const { autenticar } = require('../middleware/auth');
const { pool } = require('../db/connection');
const { parsearPrecio, paredAR, ahoraAR } = require('../services/utilCarpa');
const { soloCarpa, requierePermiso, tiene, respuestaDenegada, mapaDePermisos } = require('../middleware/permisosCarpa');

const router = express.Router();

// Lecturas con alcance limitado: sin permiso 'ver_otros_eventos' solo se ve el evento activo y sin
// 'ver_otras_fechas' solo el día de hoy. Responde 403 y devuelve true si el pedido sale de ese alcance.
async function fueraDeAlcance(req, res, { fechas = [] } = {}) {
  if (!tiene(req, 'ver_otros_eventos')) {
    const raw = req.query.evento_id;
    if (raw !== undefined && raw !== '') {
      const [[act]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 ORDER BY id DESC LIMIT 1');
      if (!act || String(act.id) !== String(raw)) { respuestaDenegada(res, 'ver_otros_eventos'); return true; }
    }
  }
  if (!tiene(req, 'ver_otras_fechas')) {
    const hoy = ahoraAR().slice(0, 10);
    for (const f of fechas) if (f !== undefined && f !== '' && String(f).slice(0, 10) !== hoy) { respuestaDenegada(res, 'ver_otras_fechas'); return true; }
  }
  return false;
}
const soloHoy = (req) => !tiene(req, 'ver_otras_fechas');

// ── Fechas (hora de Argentina) ───────────────────────────────────────────────
// Convención: carpa_ventas.fecha y carpa_movimientos.fecha guardan la HORA DE PARED de
// Argentina ('YYYY-MM-DD HH:MM:SS'), sin conversión de zona. Así, comparar dos de esas
// cadenas con < y > es comparar fechas, y DATE(fecha) es el día argentino. El servidor
// corre en UTC: nunca usar new Date(...) con fechas de evento ni imprimir un Date en un mensaje.
// 'YYYY-MM-DD' real (rechaza 2027-02-30) → la misma cadena; si no, null
function ymdValida(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}
// Fecha de una venta cargada a mano → hora de pared argentina. Sin zona ("2027-01-04T13:43") se
// toma como hora argentina; con Z u offset se convierte. Devuelve null si no es válida.
function paredDeEntrada(v) {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    if (!ymdValida(m[1]) || +m[2] > 23 || +m[3] > 59 || +(m[4] || 0) > 59) return null;
    return `${m[1]} ${m[2]}:${m[3]}:${m[4] || '00'}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(v.trim())) {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : paredAR(d);
  }
  return null;
}
// DATE de MySQL llega como Date a medianoche UTC (el pool usa timezone +00:00) → 'YYYY-MM-DD'
function ymd(v) {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
}
const dmy = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;               // 04/01/2027
const dmyhm = (s) => `${dmy(s)} ${s.slice(11, 16)}`;                                     // 04/01/2027 13:43
function normEvento(ev) {
  return ev ? { ...ev, fecha_inicio: ymd(ev.fecha_inicio), fecha_fin: ymd(ev.fecha_fin) } : ev;
}

// ── Eventos: lectura (cualquiera) y escritura (solo el activo) ────────────────
const msgCerrado = (ev) => `El evento "${ev.nombre}" está cerrado: es de solo lectura (no se vende, no se mueve stock y no se anula).`;
const resCerrado = (res, ev) => res.status(409).json({ error: msgCerrado(ev), codigo: 'EVENTO_CERRADO' });

// Lecturas: ?evento_id=N consulta cualquier evento (activo o cerrado); sin él, el activo.
// Devuelve { ev } (ev puede ser null si no hay activo) o { fin: true } si ya respondió con error.
async function eventoDeLectura(req, res) {
  const raw = req.query.evento_id;
  if (raw === undefined || raw === '') {
    const [[ev]] = await pool.query('SELECT * FROM carpa_eventos WHERE activo = 1 ORDER BY id DESC LIMIT 1');
    return { ev: ev ? normEvento(ev) : null };
  }
  if (!/^\d{1,10}$/.test(String(raw)) || Number(raw) < 1) {
    res.status(400).json({ error: 'evento_id inválido.' });
    return { fin: true };
  }
  const [[ev]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [Number(raw)]);
  if (!ev) { res.status(404).json({ error: 'Evento no encontrado.' }); return { fin: true }; }
  return { ev: normEvento(ev) };
}

// Escrituras (vender, mover stock, cargar): solo sobre el evento ACTIVO. Si el pedido trae evento_id y
// ese evento está cerrado → 409 EVENTO_CERRADO. Devuelve el evento activo (crudo) o null si ya respondió.
async function eventoActivoParaEscribir(req, res, { pedirActivo = true } = {}) {
  const [[act]] = await pool.query('SELECT * FROM carpa_eventos WHERE activo = 1 ORDER BY id DESC LIMIT 1');
  const pedido = req.body?.evento_id;
  if (pedido !== undefined && pedido !== null && pedido !== '') {
    if (!/^\d{1,10}$/.test(String(pedido)) || Number(pedido) < 1) { res.status(400).json({ error: 'evento_id inválido.' }); return null; }
    if (!act || Number(pedido) !== act.id) {
      const [[otro]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [Number(pedido)]);
      if (!otro) { res.status(404).json({ error: 'Evento no encontrado.' }); return null; }
      resCerrado(res, otro); return null;
    }
  }
  if (!act) {
    if (pedirActivo) res.status(400).json({ error: 'No hay evento activo.' });
    return null;
  }
  return act;
}

// Anulaciones por id: el evento de la fila tiene que seguir activo (se lee dentro de la transacción).
async function eventoCerradoDe(conn, eventoId) {
  const [[ev]] = await conn.query('SELECT id, nombre, activo FROM carpa_eventos WHERE id = ? FOR SHARE', [eventoId]);
  return ev && !Number(ev.activo) ? ev : null;
}

// ── Código de barras (lector USB: funciona como teclado) ──────────────────────
// Se guarda y se compara como TEXTO exacto (ceros a la izquierda incluidos). Opcional y único.
const RE_CODIGO_BARRAS = /^[\x20-\x7E]{1,50}$/;
const RE_NOTACION_CIENTIFICA = /^[+-]?\d+([.,]\d+)?[eE][+-]?\d+$/;
// → { codigo: string|null } o { error: string }. undefined/null/'' = sin código.
function normalizarCodigoBarras(raw) {
  if (raw === undefined || raw === null) return { codigo: null };
  if (typeof raw === 'number')
    return { error: `El código ${raw} llegó como número: se pierden los ceros iniciales y Excel redondea a partir de 15 dígitos. Guardá la columna como texto.` };
  if (typeof raw !== 'string') return { error: 'El código de barras tiene que enviarse como texto.' };
  const s = raw.trim();
  if (s === '') return { codigo: null };
  if (RE_NOTACION_CIENTIFICA.test(s))
    return { error: `El código "${s}" está en notación científica: Excel lo convirtió y perdió dígitos. Cargá la columna como texto.` };
  if (s.length > 50) return { error: 'El código de barras no puede tener más de 50 caracteres.' };
  if (!RE_CODIGO_BARRAS.test(s)) return { error: 'El código de barras tiene caracteres no válidos.' };
  return { codigo: s };
}
// Producto que ya usa ese código (excepto exceptId), o null
async function productoConCodigo(db, codigo, exceptId = 0) {
  const [[p]] = await db.query('SELECT id, nombre FROM carpa_productos WHERE codigo_barras = ? AND id <> ? LIMIT 1', [codigo, exceptId]);
  return p ?? null;
}
const resCodigoDuplicado = (res, codigo, p) =>
  res.status(409).json({ error: `El código de barras "${codigo}" ya es del producto "${p.nombre}".`, codigo: 'CODIGO_DUPLICADO', producto: { id: p.id, nombre: p.nombre } });
const esDupCodigo = (err) => err.code === 'ER_DUP_ENTRY' && /codigo_barras/.test(err.sqlMessage || '');

// ── Fase 2 — health check ─────────────────────────────────────────────────────
router.get('/ping', autenticar, soloCarpa, (_req, res) => {
  res.json({ ok: true, modulo: 'carpa' });
});

// Caja diaria (abrir, retirar, cerrar, reabrir, historial): ver routes/carpaCajas.js
router.use('/cajas', require('./carpaCajas'));

// Permisos del usuario actual (los define middleware/permisosCarpa.js; el frontend solo los refleja)
router.get('/permisos', autenticar, soloCarpa, (req, res) => {
  res.json({ rol: req.usuario.rol, permisos: mapaDePermisos(req.usuario.rol) });
});

// ═══════════════════════════════════════════════════════════════════════════════
// EVENTOS
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/eventos', autenticar, soloCarpa, async (req, res) => {
  try {
    // sin 'ver_otros_eventos' solo se devuelve el evento activo
    const [rows] = await pool.query(`SELECT * FROM carpa_eventos ${tiene(req, 'ver_otros_eventos') ? '' : 'WHERE activo = 1'} ORDER BY id DESC`);
    res.json({ eventos: rows.map(normEvento) });
  } catch (err) {
    console.error('[GET /carpa/eventos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.post('/eventos', autenticar, soloCarpa, requierePermiso('eventos_gestionar'), async (req, res) => {
  try {
    const { nombre, lugar, fecha_inicio, fecha_fin } = req.body;
    if (!nombre?.trim()) return res.status(400).json({ error: 'El nombre es requerido.' });
    if (!fecha_inicio) return res.status(400).json({ error: 'La fecha de inicio es requerida.' });
    if (!ymdValida(fecha_inicio)) return res.status(400).json({ error: 'La fecha de inicio no es válida.' });
    if (fecha_fin && !ymdValida(fecha_fin)) return res.status(400).json({ error: 'La fecha de fin no es válida.' });
    if (fecha_fin && fecha_fin < fecha_inicio)
      return res.status(400).json({ error: 'La fecha de fin no puede ser anterior a la de inicio.' });

    const [result] = await pool.query(
      'INSERT INTO carpa_eventos (nombre, lugar, fecha_inicio, fecha_fin, activo) VALUES (?, ?, ?, ?, 1)',
      [nombre.trim(), lugar?.trim() || null, fecha_inicio, fecha_fin || null]
    );
    const [[evento]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [result.insertId]);
    res.status(201).json({ evento: normEvento(evento) });
  } catch (err) {
    console.error('[POST /carpa/eventos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.patch('/eventos/:id', autenticar, soloCarpa, requierePermiso('eventos_gestionar'), async (req, res) => {
  try {
    const { id } = req.params;
    const [[ev]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [id]);
    if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });
    if (!Number(ev.activo)) return resCerrado(res, ev);   // un evento cerrado no se edita ni se reabre

    const evN = normEvento(ev);
    const { nombre, lugar, fecha_inicio, fecha_fin, activo } = req.body;

    const nombreNuevo = nombre !== undefined ? String(nombre).trim() : evN.nombre;
    if (!nombreNuevo) return res.status(400).json({ error: 'El nombre es requerido.' });

    const ini = fecha_inicio !== undefined ? fecha_inicio : evN.fecha_inicio;
    const fin = fecha_fin !== undefined ? (fecha_fin || null) : evN.fecha_fin;
    if (!ymdValida(ini)) return res.status(400).json({ error: 'La fecha de inicio no es válida.' });
    if (fin && !ymdValida(fin)) return res.status(400).json({ error: 'La fecha de fin no es válida.' });
    if (fin && fin < ini) return res.status(400).json({ error: 'La fecha de fin no puede ser anterior a la de inicio.' });

    // Las ventas existentes (no anuladas) no pueden quedar fuera del rango [inicio 00:00, fin 23:59:59] argentino.
    // Solo se controla si realmente cambia una fecha: renombrar o cerrar el evento nunca se bloquea.
    if (ini !== evN.fecha_inicio || fin !== evN.fecha_fin) {
      const [[rng]] = await pool.query(
        `SELECT DATE_FORMAT(MIN(fecha), '%Y-%m-%d %H:%i:%s') AS primera, DATE_FORMAT(MAX(fecha), '%Y-%m-%d %H:%i:%s') AS ultima
           FROM carpa_ventas WHERE evento_id = ? AND anulada = 0`, [id]);
      if (ini !== evN.fecha_inicio && rng.primera && rng.primera < `${ini} 00:00:00`)
        return res.status(400).json({
          error: `No se puede empezar el ${dmy(ini)}: hay ventas desde el ${dmyhm(rng.primera)}. Elegí el ${dmy(rng.primera)} o una fecha anterior.`,
          codigo: 'VENTAS_FUERA_DE_RANGO',
        });
      if (fin !== evN.fecha_fin && fin && rng.ultima && rng.ultima > `${fin} 23:59:59`)
        return res.status(400).json({
          error: `No se puede terminar el ${dmy(fin)}: hay ventas hasta el ${dmyhm(rng.ultima)}. Elegí el ${dmy(rng.ultima)} o una fecha posterior.`,
          codigo: 'VENTAS_FUERA_DE_RANGO',
        });
    }

    // Cerrar el evento: no puede haber una caja abierta. El evento se bloquea (FOR UPDATE) antes de mirar las cajas; abrir una caja
    // lo lee con FOR SHARE, así que una apertura simultánea espera y ve el evento cerrado (o este cierre ve la caja y se rechaza).
    const cierra = activo !== undefined && !activo;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (cierra) {
        await conn.query('SELECT id FROM carpa_eventos WHERE id = ? FOR UPDATE', [id]);
        const [[abierta]] = await conn.query("SELECT id, nombre_apertura FROM carpa_cajas WHERE evento_id = ? AND estado = 'abierta' LIMIT 1", [id]);
        if (abierta) {
          await conn.rollback();
          return res.status(409).json({
            error: `No se puede cerrar el evento: hay una caja abierta (abrió ${abierta.nombre_apertura}). Cerrala primero desde la sección Caja.`,
            codigo: 'CAJA_ABIERTA',
          });
        }
      }
      await conn.query(
        'UPDATE carpa_eventos SET nombre=?, lugar=?, fecha_inicio=?, fecha_fin=?, activo=? WHERE id=?',
        [
          nombreNuevo,
          lugar !== undefined ? (String(lugar ?? '').trim() || null) : ev.lugar,
          ini,
          fin,
          activo !== undefined ? (activo ? 1 : 0) : ev.activo,
          id,
        ]
      );
      await conn.commit();
    } catch (e) { await conn.rollback().catch(() => {}); throw e; } finally { conn.release(); }
    const [[updated0]] = await pool.query('SELECT * FROM carpa_eventos WHERE id = ?', [id]);
    const updated = normEvento(updated0);
    res.json({ evento: updated });
  } catch (err) {
    console.error('[PATCH /carpa/eventos/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// PRODUCTOS
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/productos', autenticar, soloCarpa, requierePermiso('productos_ver'), async (_req, res) => {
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

router.post('/productos', autenticar, soloCarpa, requierePermiso('productos_crear'), async (req, res) => {
  try {
    const { nombre, categoria, unidad, precio, stock_minimo, cantidad_inicial } = req.body;
    if (!nombre?.trim()) return res.status(400).json({ error: 'El nombre es requerido.' });
    const cb = normalizarCodigoBarras(req.body.codigo_barras);
    if (cb.error) return res.status(400).json({ error: cb.error, campo: 'codigo_barras' });
    if (cb.codigo) {
      const dup = await productoConCodigo(pool, cb.codigo);
      if (dup) return resCodigoDuplicado(res, cb.codigo, dup);
    }
    const precioNum = parsearPrecio(precio?.toString());
    if (precioNum === null) return res.status(400).json({ error: 'El precio debe ser un número positivo.' });

    // "Cantidad que llevan ahora" (opcional): se registra como carga inicial del evento activo,
    // en la MISMA transacción que el producto (o se crean los dos, o ninguno).
    const vacia = cantidad_inicial === undefined || cantidad_inicial === null || String(cantidad_inicial).trim() === '';
    const cant = vacia ? 0 : Number(cantidad_inicial);
    if (!Number.isInteger(cant) || cant < 0 || cant > 2147483647)
      return res.status(400).json({ error: 'La cantidad que llevan ahora debe ser un número entero de 0 o más.' });
    let eventoId = null;
    if (cant > 0) {
      const ev = await eventoActivoParaEscribir(req, res, { pedirActivo: false });
      if (res.headersSent) return;
      if (!ev) return res.status(400).json({ error: 'No hay evento activo: no se puede cargar stock. Creá el evento primero o dejá la cantidad en 0.' });
      eventoId = ev.id;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query(
        'INSERT INTO carpa_productos (nombre, categoria, unidad, precio, stock_minimo, codigo_barras) VALUES (?, ?, ?, ?, ?, ?)',
        [nombre.trim(), categoria?.trim() || null, unidad?.trim() || 'unidad', precioNum, parseInt(stock_minimo) || 0, cb.codigo]
      );
      if (cant > 0) {
        await conn.query(
          'INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)',
          [eventoId, result.insertId, 'carga_inicial', cant, null, req.usuario.usuarioId, ahoraAR()]
        );
      }
      await conn.commit();
      const [[producto]] = await pool.query('SELECT * FROM carpa_productos WHERE id = ?', [result.insertId]);
      res.status(201).json({ producto, cargados: cant });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    if (esDupCodigo(err)) return res.status(409).json({ error: 'Ese código de barras ya es de otro producto.', codigo: 'CODIGO_DUPLICADO' });
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un producto con ese nombre.' });
    console.error('[POST /carpa/productos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.patch('/productos/:id', autenticar, soloCarpa, requierePermiso('productos_editar'), async (req, res) => {
  try {
    const { id } = req.params;
    const [[p]] = await pool.query('SELECT * FROM carpa_productos WHERE id = ?', [id]);
    if (!p) return res.status(404).json({ error: 'Producto no encontrado.' });

    const { nombre, categoria, unidad, precio, stock_minimo, activo } = req.body;

    // codigo_barras: ausente = no se toca; null o '' = se quita
    let codigoNuevo = p.codigo_barras;
    if (req.body.codigo_barras !== undefined) {
      const cb = normalizarCodigoBarras(req.body.codigo_barras);
      if (cb.error) return res.status(400).json({ error: cb.error, campo: 'codigo_barras' });
      codigoNuevo = cb.codigo;
      if (codigoNuevo) {
        const dup = await productoConCodigo(pool, codigoNuevo, p.id);
        if (dup) return resCodigoDuplicado(res, codigoNuevo, dup);
      }
    }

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
      'UPDATE carpa_productos SET nombre=?, categoria=?, unidad=?, precio=?, stock_minimo=?, activo=?, codigo_barras=? WHERE id=?',
      [
        nombre?.trim() ?? p.nombre,
        categoria !== undefined ? (categoria?.trim() || null) : p.categoria,
        unidad?.trim() ?? p.unidad,
        precioNum ?? p.precio,
        stock_minimo !== undefined ? parseInt(stock_minimo) : p.stock_minimo,
        activo !== undefined ? (activo ? 1 : 0) : p.activo,
        codigoNuevo,
        id,
      ]
    );
    const [[updated]] = await pool.query('SELECT * FROM carpa_productos WHERE id = ?', [id]);
    res.json({ producto: updated });
  } catch (err) {
    if (esDupCodigo(err)) return res.status(409).json({ error: 'Ese código de barras ya es de otro producto.', codigo: 'CODIGO_DUPLICADO' });
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un producto con ese nombre.' });
    console.error('[PATCH /carpa/productos/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── Importación de productos (archivo .xlsx / .csv o pegado desde Excel) ─────────
// El navegador lee el archivo y manda las filas; acá se valida TODO (única fuente de reglas) y se importa
// todo o nada. /productos/importar/validar es la vista previa (no escribe nada); /productos/importar guarda.
const MAX_FILAS_IMPORTACION = 2000;
const MAX_ENTERO = 2147483647;

// Aproxima la comparación de utf8mb4_unicode_ci (sin tildes, sin mayúsculas, sin espacios al final)
const claveNombre = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+$/, '').replace(/^\s+/, '');
const celdaTexto = (v) => (v === undefined || v === null ? '' : typeof v === 'string' ? v.trim() : String(v).trim());

// Precio estricto: 8500 · 8.500 · 8.500,50 · 8500,5 · 8500.50 · 8,500.50 (con $ opcional)
function precioImportacion(raw) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return { error: 'El precio es obligatorio.' };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return { error: `Precio inválido: "${raw}".` };
    if (raw > 9999999999.99) return { error: 'El precio es demasiado grande.' };
    return { valor: Math.round(raw * 100) / 100 };
  }
  const t = String(raw).trim().replace(/^\$\s*/, '');
  const formato = /^\d+$/.test(t) || /^\d+[.,]\d{1,2}$/.test(t) || /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t);
  const v = formato ? parsearPrecio(t) : null;
  if (v === null) return { error: `Precio inválido: "${celdaTexto(raw)}".` };
  if (v > 9999999999.99) return { error: 'El precio es demasiado grande.' };
  return { valor: v };
}

function enteroImportacion(raw, etiqueta) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return { valor: 0 };
  const n = typeof raw === 'number' ? raw : (/^\d+$/.test(String(raw).trim()) ? Number(String(raw).trim()) : NaN);
  if (!Number.isInteger(n) || n < 0 || n > MAX_ENTERO) return { error: `${etiqueta} tiene que ser un número entero de 0 o más (llegó "${celdaTexto(raw)}").` };
  return { valor: n };
}

async function eventoActivoRaw(db) {
  const [[ev]] = await db.query('SELECT id, nombre FROM carpa_eventos WHERE activo = 1 ORDER BY id DESC LIMIT 1');
  return ev ?? null;
}

// Valida todas las filas y las compara con la base. No escribe nada.
async function validarImportacion(db, filasIn) {
  const evento = await eventoActivoRaw(db);
  const filas = filasIn.map((raw, i) => {
    const r = (raw && typeof raw === 'object') ? raw : {};
    const errores = [];
    const fila = Number.isInteger(r.fila) && r.fila > 0 ? r.fila : i + 1;
    const nombre = celdaTexto(r.nombre);
    if (!nombre) errores.push('El nombre es obligatorio.');
    else if (nombre.length > 150) errores.push('El nombre no puede tener más de 150 caracteres.');
    const categoria = celdaTexto(r.categoria) || null;
    if (categoria && categoria.length > 80) errores.push('La categoría no puede tener más de 80 caracteres.');
    const unidad = celdaTexto(r.unidad) || 'unidad';
    if (unidad.length > 30) errores.push('La unidad no puede tener más de 30 caracteres.');
    const pr = precioImportacion(r.precio); if (pr.error) errores.push(pr.error);
    const ca = enteroImportacion(r.cantidad ?? r.cantidad_inicial, 'La cantidad que llevan'); if (ca.error) errores.push(ca.error);
    const sm = enteroImportacion(r.stock_minimo, '"Avisar cuando queden"'); if (sm.error) errores.push(sm.error);
    const cb = normalizarCodigoBarras(r.codigo_barras); if (cb.error) errores.push(cb.error);
    if (ca.valor > 0 && !evento) errores.push('No hay evento activo: no se puede cargar cantidad. Dejala vacía o creá el evento primero.');
    return { fila, estado: 'ok', errores, nombre, categoria, unidad, precio: pr.valor ?? null, cantidad: ca.valor ?? 0, stock_minimo: sm.valor ?? 0, codigo_barras: cb.codigo ?? null };
  });

  // Productos que ya existen (mismo nombre): se avisan y NO se tocan
  const nombres = [...new Set(filas.map(f => f.nombre).filter(Boolean))];
  const existentes = new Map();
  if (nombres.length) {
    const [rows] = await db.query('SELECT id, nombre, codigo_barras FROM carpa_productos WHERE nombre IN (?)', [nombres]);
    for (const e of rows) existentes.set(claveNombre(e.nombre), e);
  }
  const vistosNombre = new Map(); const vistosCodigo = new Map();
  for (const f of filas) {
    const ex = f.nombre ? existentes.get(claveNombre(f.nombre)) : null;
    if (ex) { f.estado = 'existe'; f.existente = { id: ex.id, nombre: ex.nombre }; continue; }
    if (f.nombre) {
      const k = claveNombre(f.nombre);
      if (vistosNombre.has(k)) f.errores.push(`El nombre está repetido en la fila ${vistosNombre.get(k)}.`); else vistosNombre.set(k, f.fila);
    }
    if (f.codigo_barras) {
      if (vistosCodigo.has(f.codigo_barras)) f.errores.push(`El código de barras "${f.codigo_barras}" está repetido en la fila ${vistosCodigo.get(f.codigo_barras)}.`);
      else vistosCodigo.set(f.codigo_barras, f.fila);
    }
  }
  // Códigos que ya son de otro producto de la base
  const codigos = [...new Set(filas.filter(f => f.estado === 'ok' && f.codigo_barras).map(f => f.codigo_barras))];
  if (codigos.length) {
    const [rows] = await db.query('SELECT nombre, codigo_barras FROM carpa_productos WHERE codigo_barras IN (?)', [codigos]);
    const porCodigo = new Map(rows.map(r => [r.codigo_barras, r.nombre]));
    for (const f of filas) if (f.estado === 'ok' && f.codigo_barras && porCodigo.has(f.codigo_barras))
      f.errores.push(`El código de barras "${f.codigo_barras}" ya es del producto "${porCodigo.get(f.codigo_barras)}".`);
  }
  for (const f of filas) if (f.estado === 'ok' && f.errores.length) f.estado = 'error';

  const nuevos = filas.filter(f => f.estado === 'ok');
  const resumen = {
    total: filas.length,
    nuevos: nuevos.length,
    existentes: filas.filter(f => f.estado === 'existe').length,
    conErrores: filas.filter(f => f.estado === 'error').length,
    unidadesACargar: nuevos.reduce((a, f) => a + f.cantidad, 0),
  };
  return { filas, resumen, evento, puedeImportar: resumen.conErrores === 0 && resumen.nuevos > 0 };
}

function filasDelPedido(req, res) {
  const { productos } = req.body || {};
  if (!Array.isArray(productos) || !productos.length) { res.status(400).json({ error: 'Se requiere un array de productos.' }); return null; }
  if (productos.length > MAX_FILAS_IMPORTACION) { res.status(400).json({ error: `Son demasiadas filas: el máximo es ${MAX_FILAS_IMPORTACION} por importación (llegaron ${productos.length}).` }); return null; }
  return productos;
}

// POST /api/carpa/productos/importar/validar — vista previa con errores por fila. No guarda nada.
router.post('/productos/importar/validar', autenticar, soloCarpa, requierePermiso('productos_importar'), async (req, res) => {
  try {
    const filasIn = filasDelPedido(req, res); if (!filasIn) return;
    const v = await validarImportacion(pool, filasIn);
    res.json({ filas: v.filas, resumen: v.resumen, puedeImportar: v.puedeImportar, evento: v.evento });
  } catch (err) {
    console.error('[POST /carpa/productos/importar/validar]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/carpa/productos/importar — todo o nada: productos nuevos + carga inicial en UNA transacción.
// Los productos que ya existen se omiten (no se pisan). Debe ir ANTES de /:id
router.post('/productos/importar', autenticar, soloCarpa, requierePermiso('productos_importar'), async (req, res) => {
  try {
    const filasIn = filasDelPedido(req, res); if (!filasIn) return;
    const v = await validarImportacion(pool, filasIn);
    const conErrores = v.filas.filter(f => f.estado === 'error');
    if (conErrores.length)
      return res.status(400).json({ error: 'Importación cancelada por errores: no se guardó nada.', errores: conErrores.map(f => ({ fila: f.fila, errores: f.errores })) });
    const nuevos = v.filas.filter(f => f.estado === 'ok');
    if (!nuevos.length) return res.status(400).json({ error: 'No hay productos nuevos para importar: todos ya existen.', omitidos: v.filas.map(f => ({ fila: f.fila, nombre: f.nombre })) });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const conCarga = nuevos.some(f => f.cantidad > 0);
      if (conCarga) {
        // El evento tiene que seguir activo al momento de guardar (se bloquea contra un cierre simultáneo)
        const [[ev]] = await conn.query('SELECT id, nombre, activo FROM carpa_eventos WHERE id = ? FOR SHARE', [v.evento?.id ?? 0]);
        if (!ev || !Number(ev.activo)) { await conn.rollback(); return res.status(409).json({ error: 'El evento se cerró mientras se importaba. No se guardó nada.', codigo: 'EVENTO_CERRADO' }); }
      }
      const ahora = ahoraAR();
      let unidades = 0;
      for (const f of nuevos) {
        const [ins] = await conn.query(
          'INSERT INTO carpa_productos (nombre, categoria, unidad, precio, stock_minimo, codigo_barras) VALUES (?, ?, ?, ?, ?, ?)',
          [f.nombre, f.categoria, f.unidad, f.precio, f.stock_minimo, f.codigo_barras]
        );
        if (f.cantidad > 0) {
          await conn.query(
            'INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)',
            [v.evento.id, ins.insertId, 'carga_inicial', f.cantidad, 'Importación de productos', req.usuario.usuarioId, ahora]
          );
          unidades += f.cantidad;
        }
      }
      await conn.commit();
      res.status(201).json({
        importados: nuevos.length,
        unidades_cargadas: unidades,
        omitidos: v.filas.filter(f => f.estado === 'existe').map(f => ({ fila: f.fila, nombre: f.nombre, existente: f.existente })),
      });
    } catch (err) {
      await conn.rollback().catch(() => {});
      if (err.code === 'ER_DUP_ENTRY')
        return res.status(409).json({ error: 'Mientras se importaba, otra persona creó un producto con el mismo nombre o código. No se guardó nada: volvé a revisar el archivo.' });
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
router.get('/movimientos', autenticar, soloCarpa, requierePermiso('productos_ver'), async (req, res) => {
  try {
    if (await fueraDeAlcance(req, res, { fechas: [req.query.fecha_desde, req.query.fecha_hasta] })) return;
    const { ev, fin } = await eventoDeLectura(req, res);
    if (fin) return;
    if (!ev) return res.json({ movimientos: [], total: 0, evento: null });

    const { producto_id, tipo, fecha_desde, fecha_hasta, page = 1, limit = 50 } = req.query;
    const cond = ['m.evento_id = ?'];
    const params = [ev.id];

    if (producto_id) { cond.push('m.producto_id = ?'); params.push(producto_id); }
    if (tipo) { cond.push('m.tipo = ?'); params.push(tipo); }
    if (soloHoy(req)) {   // sin 'ver_otras_fechas': solo los movimientos de hoy
      const hoy = ahoraAR().slice(0, 10);
      cond.push('m.fecha >= ?', 'm.fecha <= ?'); params.push(`${hoy} 00:00:00`, `${hoy} 23:59:59`);
    } else {
      if (fecha_desde) { cond.push('m.fecha >= ?'); params.push(fecha_desde); }
      if (fecha_hasta) { cond.push('m.fecha <= ?'); params.push(fecha_hasta + ' 23:59:59'); }
    }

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
    res.json({ movimientos, total, evento: ev });
  } catch (err) {
    console.error('[GET /carpa/movimientos]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /movimientos — merma o ajuste (un solo producto)
router.post('/movimientos', autenticar, soloCarpa, async (req, res) => {
  try {
    // permiso según el tipo: merma → mov_merma, ajuste → mov_ajuste
    const permTipo = { merma: 'mov_merma', ajuste: 'mov_ajuste' }[req.body?.tipo];
    if (permTipo && !tiene(req, permTipo)) return respuestaDenegada(res, permTipo);
    if (!permTipo && !tiene(req, 'mov_ajuste') && !tiene(req, 'mov_merma')) return respuestaDenegada(res, 'mov_merma');
    const ev = await eventoActivoParaEscribir(req, res);
    if (!ev) return;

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
        'INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)',
        [ev.id, producto_id, tipo, cantFinal, observacion.trim(), req.usuario.usuarioId, ahoraAR()]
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
    const permLote = { reposicion: 'mov_reposicion', carga_inicial: 'mov_carga_inicial' }[req.body?.tipo];
    if (permLote && !tiene(req, permLote)) return respuestaDenegada(res, permLote);
    if (!permLote && !tiene(req, 'mov_reposicion') && !tiene(req, 'mov_carga_inicial')) return respuestaDenegada(res, 'mov_reposicion');
    const ev = await eventoActivoParaEscribir(req, res);
    if (!ev) return;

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
          'INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)',
          [ev.id, item.producto_id, tipo, cant, observacion?.trim() || null, req.usuario.usuarioId, ahoraAR()]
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
router.post('/movimientos/:id/anular', autenticar, soloCarpa, requierePermiso('mov_anular'), async (req, res) => {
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
      const cerrado = await eventoCerradoDe(conn, mov.evento_id);
      if (cerrado) { await conn.rollback(); return resCerrado(res, cerrado); }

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
    evento: normEvento(evento),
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
router.get('/ventas', autenticar, soloCarpa, requierePermiso('ventas_reimprimir'), async (req, res) => {
  try {
    if (await fueraDeAlcance(req, res)) return;
    const { ev, fin } = await eventoDeLectura(req, res);
    if (fin) return;
    if (!ev) return res.json({ ventas: [], total: 0, evento: null });

    const { page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    // sin 'cajas_ver_todas' (operativo): solo las ventas de su CAJA ABIERTA, aunque haya pasado la medianoche
    let filtroHoy = '', pHoy = [];
    if (!tiene(req, 'cajas_ver_todas')) {
      const [[caja]] = await pool.query("SELECT id FROM carpa_cajas WHERE estado = 'abierta' LIMIT 1");
      if (!caja) return res.json({ ventas: [], total: 0, evento: ev });
      filtroHoy = ' AND caja_id = ?'; pHoy = [caja.id];
    }
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM carpa_ventas WHERE evento_id = ?${filtroHoy}`, [ev.id, ...pHoy]
    );
    const [ventas] = await pool.query(
      `SELECT * FROM carpa_ventas WHERE evento_id = ?${filtroHoy} ORDER BY fecha DESC, id DESC LIMIT ? OFFSET ?`,
      [ev.id, ...pHoy, parseInt(limit), offset]
    );
    res.json({
      ventas: ventas.map(v => ({ ...v, total: Number(v.total) })),
      total: Number(total),
      evento: ev,
    });
  } catch (err) {
    console.error('[GET /carpa/ventas]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /ventas/:id — detalle para reimprimir
router.get('/ventas/:id', autenticar, soloCarpa, requierePermiso('ventas_reimprimir'), async (req, res) => {
  try {
    const { id } = req.params;
    const [[v]] = await pool.query("SELECT v.id, v.evento_id, v.caja_id, DATE_FORMAT(v.fecha, '%Y-%m-%d') AS dia, e.activo FROM carpa_ventas v JOIN carpa_eventos e ON e.id = v.evento_id WHERE v.id = ?", [id]);
    if (!v) return res.status(404).json({ error: 'Venta no encontrada.' });
    if (!tiene(req, 'ver_otros_eventos') && !Number(v.activo)) return respuestaDenegada(res, 'ver_otros_eventos');
    if (!tiene(req, 'cajas_ver_todas')) {   // el operativo solo ve (y reimprime) lo de su caja abierta
      const [[caja]] = await pool.query("SELECT id FROM carpa_cajas WHERE estado = 'abierta' LIMIT 1");
      if (!caja || Number(v.caja_id) !== Number(caja.id)) return respuestaDenegada(res, 'cajas_ver_todas');
    }
    res.json(await buildVentaResponse(Number(id)));
  } catch (err) {
    console.error('[GET /carpa/ventas/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /ventas — registrar venta
router.post('/ventas', autenticar, soloCarpa, requierePermiso('ventas_crear'), async (req, res) => {
  try {
    // Sin caja abierta no se vende. Una hora anterior solo se acepta desde la APERTURA de la caja abierta
    // (permiso 'ventas_hora_anterior_caja'); antes de la apertura exige 'ventas_fecha_anterior'.
    // Una fecha inválida no es tema de permisos: sigue de largo y da 400 más abajo.
    const [[cajaPrevia]] = await pool.query("SELECT id, DATE_FORMAT(abierta_en, '%Y-%m-%d %H:%i:%s') AS abierta_en FROM carpa_cajas WHERE estado = 'abierta' LIMIT 1");
    if (!cajaPrevia) return res.status(409).json({ error: 'No hay una caja abierta. Abrí la caja para vender.', codigo: 'CAJA_CERRADA' });
    if (req.body?.fecha) {
      const w = paredDeEntrada(req.body.fecha);
      if (w && !tiene(req, 'ventas_fecha_anterior')) {
        if (!tiene(req, 'ventas_hora_anterior_caja')) return respuestaDenegada(res, 'ventas_hora_anterior_caja');
        if (w < cajaPrevia.abierta_en) return respuestaDenegada(res, 'ventas_fecha_anterior');
      }
    }
    const evRaw = await eventoActivoParaEscribir(req, res);
    if (!evRaw) return;
    const ev = normEvento(evRaw);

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

    // Fecha de la venta, en hora de pared argentina. El evento empieza a las 00:00 y termina a las
    // 23:59:59 de Argentina (no de UTC).
    const ahora = ahoraAR();
    const inicioEvento = `${ev.fecha_inicio} 00:00:00`;
    if (ahora < inicioEvento)
      return res.status(400).json({
        error: `El evento empieza el ${dmy(ev.fecha_inicio)}. Todavía no se pueden registrar ventas`,
        codigo: 'EVENTO_NO_INICIADO',
      });

    let fechaVenta;
    if (fecha) {
      const w = paredDeEntrada(fecha);
      if (!w) return res.status(400).json({ error: 'La fecha de la venta no es válida.' });
      if (w > ahora)
        return res.status(400).json({ error: `La fecha de la venta no puede ser futura. Ahora son las ${dmyhm(ahora)}.` });
      if (w < inicioEvento)
        return res.status(400).json({ error: `La fecha de la venta no puede ser anterior al inicio del evento (${dmyhm(inicioEvento)}).` });
      if (ev.fecha_fin && w > `${ev.fecha_fin} 23:59:59`)
        return res.status(400).json({ error: `La fecha de la venta no puede ser posterior al fin del evento (${dmy(ev.fecha_fin)}).` });
      fechaVenta = w;
    } else {
      fechaVenta = ahora;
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

      // Caja: candado compartido. Si un cierre está en curso espera; si ya cerró, la venta se rechaza (nunca queda fuera del arqueo)
      const [[cajaTx]] = await conn.query("SELECT id, evento_id FROM carpa_cajas WHERE estado = 'abierta' LIMIT 1 FOR SHARE");
      if (!cajaTx) { await conn.rollback(); return res.status(409).json({ error: 'La caja se cerró. Abrí una caja para vender.', codigo: 'CAJA_CERRADA' }); }
      if (cajaTx.id !== cajaPrevia.id) { await conn.rollback(); return res.status(409).json({ error: 'La caja cambió mientras se cargaba la venta. Reintentá.', codigo: 'CAJA_CAMBIO' }); }
      if (Number(cajaTx.evento_id) !== Number(ev.id)) { await conn.rollback(); return res.status(409).json({ error: 'La caja abierta es de otro evento. Cerrala y abrí una nueva.', codigo: 'CAJA_OTRO_EVENTO' }); }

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
        'INSERT INTO carpa_ventas (clave_cliente, evento_id, caja_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)',
        [clave_cliente, ev.id, cajaTx.id, total, medio_pago, req.usuario.usuarioId, fechaVenta]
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

      const [[venta]] = await conn.query("SELECT *, DATE_FORMAT(fecha, '%Y-%m-%d') AS dia FROM carpa_ventas WHERE id = ? FOR UPDATE", [id]);
      if (!venta) { await conn.rollback(); return res.status(404).json({ error: 'Venta no encontrada.' }); }
      // Caja de la venta: candado compartido (un cierre en curso espera; si ya cerró, no se anula)
      const [[cajaVenta]] = venta.caja_id
        ? await conn.query('SELECT id, estado FROM carpa_cajas WHERE id = ? FOR SHARE', [venta.caja_id])
        : [[null]];
      if (!tiene(req, 'ventas_anular_cualquiera')) {
        // solo SUS ventas y solo de la caja que está abierta (aunque haya pasado la medianoche)
        const propiaEnCajaAbierta = tiene(req, 'ventas_anular_propias_caja')
          && Number(venta.usuario_id) === Number(req.usuario.usuarioId)
          && cajaVenta && cajaVenta.estado === 'abierta';
        if (!propiaEnCajaAbierta) {
          await conn.rollback();
          return res.status(403).json({
            error: 'Solo podés anular tus propias ventas de la caja abierta.',
            codigo: 'PERMISO_INSUFICIENTE', permiso: 'ventas_anular_propias_caja',
          });
        }
      }
      if (cajaVenta && cajaVenta.estado === 'cerrada') {
        await conn.rollback();
        return res.status(409).json({ error: 'La venta es de una caja cerrada. Un administrador tiene que reabrir la caja para anularla.', codigo: 'CAJA_CERRADA' });
      }
      const cerrado = await eventoCerradoDe(conn, venta.evento_id);
      if (cerrado) { await conn.rollback(); return resCerrado(res, cerrado); }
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
    if (!tiene(req, 'resumen_completo') && !tiene(req, 'resumen_caja')) return respuestaDenegada(res, 'resumen_caja');
    const completo = tiene(req, 'resumen_completo');
    // Sin 'resumen_completo' (operativo) no se elige fecha: el Resumen es el de la CAJA ACTUAL
    if (!completo && (req.query.fecha_desde || req.query.fecha_hasta)) return respuestaDenegada(res, 'resumen_completo');
    if (await fueraDeAlcance(req, res)) return;
    const { ev, fin } = await eventoDeLectura(req, res);
    if (fin) return;
    if (!ev) return res.json({ resumen: null });

    const { fecha_desde, fecha_hasta } = req.query;

    const filters = ['v.evento_id = ?', 'v.anulada = 0'];
    const params  = [ev.id];
    let cajaActual = null;
    if (!completo) {
      const [[c]] = await pool.query("SELECT id, nombre_apertura, DATE_FORMAT(abierta_en, '%Y-%m-%d %H:%i:%s') AS abierta_en FROM carpa_cajas WHERE estado = 'abierta' AND evento_id = ? LIMIT 1", [ev.id]);
      if (!c) return res.json({ resumen: null, evento: ev, sin_caja: true });
      cajaActual = c;
      filters.push('v.caja_id = ?'); params.push(c.id);
    }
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
      evento: ev,
      caja: cajaActual ? { id: cajaActual.id, nombre_apertura: cajaActual.nombre_apertura, abierta_en: cajaActual.abierta_en } : null,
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
        // El operativo no recibe el desglose por medio de pago: con él (y la base) podría deducir el efectivo esperado
        // y el arqueo dejaría de ser a ciegas.
        ...(completo ? { por_medio_pago: por_medio_pago.map(m => ({
          medio_pago: m.medio_pago,
          total:      Number(m.total),
          ventas:     Number(m.ventas),
        })) } : {}),
      },
    });
  } catch (err) {
    console.error('[GET /carpa/resumen]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
