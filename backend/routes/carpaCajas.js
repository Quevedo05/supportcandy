'use strict';
// Caja diaria de Carpa. Una caja por día y por evento, abierta y cerrada a mano; una sola abierta a la vez.
//
// Concurrencia (varias instancias de PM2 contra la misma base):
//  · Abrir: la base lo impide con el índice UNIQUE sobre carpa_cajas.abierta_unica (1 solo si está abierta).
//    Dos aperturas simultáneas → una recibe ER_DUP_ENTRY → 409.
//  · Vender / retirar / cerrar / anular / reabrir: toda operación sobre la caja toma el candado de ESA fila.
//    Vender y anular la toman en modo compartido (FOR SHARE); retirar, cerrar y reabrir en modo exclusivo
//    (FOR UPDATE). Así el cierre espera a las ventas en curso y una venta que llega durante el cierre espera,
//    y al ver la caja cerrada se rechaza con 409: ninguna venta puede quedar fuera del arqueo.
//  · Orden de candados: productos → caja → venta (vender) / venta → caja (anular). El cierre solo toma la caja
//    y lee las ventas sin candado, por lo que no hay ciclos.
const express = require('express');
const { autenticar } = require('../middleware/auth');
const { pool } = require('../db/connection');
const { soloCarpa, requierePermiso, tiene, respuestaDenegada } = require('../middleware/permisosCarpa');
const { parsearPrecio, ahoraAR } = require('../services/utilCarpa');

const router = express.Router();
const MEDIOS = ['efectivo', 'transferencia_qr', 'debito', 'credito'];
const r2 = (n) => Math.round(Number(n) * 100) / 100;

const FMT = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d %H:%i:%s')`;
const COLS_CAJA = `c.id, c.evento_id, c.estado, c.nombre_apertura, c.usuario_apertura, ${FMT('c.abierta_en')} AS abierta_en,
  c.efectivo_base, ${FMT('c.cerrada_en')} AS cerrada_en, c.usuario_cierre, c.nombre_cierre, c.efectivo_esperado,
  c.efectivo_contado, c.diferencia, c.observacion_cierre, c.total_retiros, c.totales_medio_pago, c.veces_reabierta`;

const errCaja = (res, status, codigo, error, extra = {}) => res.status(status).json({ error, codigo, ...extra });
const sinCaja = (res) => errCaja(res, 409, 'CAJA_CERRADA', 'No hay una caja abierta. Abrí la caja para vender.');

// Totales de una caja: por medio de pago (ventas NO anuladas), retiros y efectivo esperado
async function totalesDe(db, caja) {
  const [filas] = await db.query(
    'SELECT medio_pago, COALESCE(SUM(total),0) AS total, COUNT(*) AS ventas FROM carpa_ventas WHERE caja_id = ? AND anulada = 0 GROUP BY medio_pago', [caja.id]);
  const por_medio = Object.fromEntries(MEDIOS.map(m => [m, { total: 0, ventas: 0 }]));
  for (const f of filas) por_medio[f.medio_pago] = { total: r2(f.total), ventas: Number(f.ventas) };
  const [[ret]] = await db.query('SELECT COALESCE(SUM(monto),0) AS total, COUNT(*) AS n FROM carpa_retiros WHERE caja_id = ?', [caja.id]);
  const total_ventas = r2(MEDIOS.reduce((a, m) => a + por_medio[m].total, 0));
  const total_retiros = r2(ret.total);
  const efectivo_esperado = r2(Number(caja.efectivo_base) + por_medio.efectivo.total - total_retiros);
  return { por_medio, total_ventas, cantidad_ventas: MEDIOS.reduce((a, m) => a + por_medio[m].ventas, 0), total_retiros, cantidad_retiros: Number(ret.n), efectivo_esperado };
}

// Conteos de efectivo enviados al cerrar (el primero y el final se resaltan en la pantalla Cajas)
async function conteosDe(db, cajaId) {
  const [f] = await db.query(`SELECT id, efectivo_contado, efectivo_esperado, diferencia, observacion, resultado, usuario_id, nombre, ${FMT('fecha')} AS fecha FROM carpa_cajas_conteos WHERE caja_id = ? ORDER BY id`, [cajaId]);
  return f.map(x => ({ ...x, efectivo_contado: r2(x.efectivo_contado), efectivo_esperado: r2(x.efectivo_esperado), diferencia: r2(x.diferencia) }));
}
async function resumenConteos(db, caja) {
  const [[p]] = await db.query(`SELECT efectivo_contado, nombre, ${FMT('fecha')} AS fecha FROM carpa_cajas_conteos WHERE caja_id = ? ORDER BY id LIMIT 1`, [caja.id]);
  const [[n]] = await db.query('SELECT COUNT(*) AS n FROM carpa_cajas_conteos WHERE caja_id = ?', [caja.id]);
  const primero = p ? { efectivo_contado: r2(p.efectivo_contado), nombre: p.nombre, fecha: p.fecha } : null;
  return { primer_conteo: primero, cantidad_conteos: Number(n.n),
    conteo_cambio: caja.estado === 'cerrada' && primero !== null && primero.efectivo_contado !== r2(caja.efectivo_contado) };
}

// Forma completa para quien puede verlo todo (lo cerrado usa lo guardado en el cierre: no se recalcula)
async function completa(db, caja, { conteos = false } = {}) {
  const cerrada = caja.estado === 'cerrada';
  const t = cerrada && caja.totales_medio_pago
    ? { ...JSON.parse(caja.totales_medio_pago), total_retiros: r2(caja.total_retiros), efectivo_esperado: r2(caja.efectivo_esperado) }
    : await totalesDe(db, caja);
  return {
    id: caja.id, evento_id: caja.evento_id, estado: caja.estado, dia: caja.abierta_en.slice(0, 10),
    nombre_apertura: caja.nombre_apertura, usuario_apertura: caja.usuario_apertura, abierta_en: caja.abierta_en,
    efectivo_base: r2(caja.efectivo_base), veces_reabierta: Number(caja.veces_reabierta),
    cerrada_en: caja.cerrada_en, nombre_cierre: caja.nombre_cierre, usuario_cierre: caja.usuario_cierre,
    ...t,
    efectivo_contado: cerrada ? r2(caja.efectivo_contado) : null,
    diferencia: cerrada ? r2(caja.diferencia) : null,
    observacion_cierre: caja.observacion_cierre,
    ...(conteos ? await resumenConteos(db, caja) : {}),
  };
}

// Lo que ve quien NO puede ver los totales: nada del efectivo esperado ni de lo vendido por medio de pago
async function parcial(db, caja) {
  const [retiros] = await db.query(`SELECT id, monto, motivo, ${FMT('fecha')} AS fecha FROM carpa_retiros WHERE caja_id = ? ORDER BY id`, [caja.id]);
  const [[v]] = await db.query('SELECT COUNT(*) AS n FROM carpa_ventas WHERE caja_id = ? AND anulada = 0', [caja.id]);
  return {
    id: caja.id, evento_id: caja.evento_id, estado: caja.estado, dia: caja.abierta_en.slice(0, 10),
    nombre_apertura: caja.nombre_apertura, abierta_en: caja.abierta_en, efectivo_base: r2(caja.efectivo_base),
    cantidad_ventas: Number(v.n), retiros: retiros.map(x => ({ ...x, monto: r2(x.monto) })),
  };
}

async function cajaAbierta(db, lock = '') {
  const [[c]] = await db.query(`SELECT ${COLS_CAJA} FROM carpa_cajas c WHERE c.estado = 'abierta' LIMIT 1 ${lock}`);
  return c ?? null;
}

// ── GET /cajas/actual — la caja abierta (la ve cualquiera que opere caja) ──
router.get('/actual', autenticar, soloCarpa, requierePermiso('cajas_operar'), async (req, res) => {
  try {
    const caja = await cajaAbierta(pool);
    if (!caja) return res.json({ caja: null });
    const hoy = ahoraAR().slice(0, 10);
    const base = tiene(req, 'cajas_ver_todas') ? await completa(pool, caja) : await parcial(pool, caja);
    // Si quedó abierta de un día anterior hay que avisar y pedir que se cierre (no se bloquea la venta: pasada la medianoche sigue en esa caja)
    res.json({ caja: { ...base, de_dia_anterior: caja.abierta_en.slice(0, 10) < hoy } });
  } catch (err) {
    console.error('[GET /carpa/cajas/actual]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── POST /cajas/abrir ──
router.post('/abrir', autenticar, soloCarpa, requierePermiso('cajas_operar'), async (req, res) => {
  try {
    const nombre = String(req.body?.nombre ?? '').trim();
    if (!nombre) return res.status(400).json({ error: 'Ingresá el nombre de quien abre la caja.', campo: 'nombre' });
    if (nombre.length > 120) return res.status(400).json({ error: 'El nombre es demasiado largo.', campo: 'nombre' });
    const bruto = req.body?.efectivo_base;
    if (bruto === undefined || bruto === null || String(bruto).trim() === '')
      return res.status(400).json({ error: 'Ingresá el efectivo base (puede ser 0).', campo: 'efectivo_base' });
    const base = parsearPrecio(bruto);
    if (base === null || base > 9999999999) return res.status(400).json({ error: 'El efectivo base no es válido.', campo: 'efectivo_base' });

    const [[ev]] = await pool.query('SELECT id FROM carpa_eventos WHERE activo = 1 ORDER BY id DESC LIMIT 1');
    if (!ev) return res.status(400).json({ error: 'No hay evento activo.' });

    const yaAbierta = async () => {
      const c = await cajaAbierta(pool);
      return errCaja(res, 409, 'CAJA_YA_ABIERTA', `Ya hay una caja abierta (abrió ${c?.nombre_apertura ?? 'otra persona'}). Cerrala antes de abrir otra.`);
    };
    if (await cajaAbierta(pool)) return yaAbierta();
    // El evento se lee con candado compartido: si otra instancia lo está cerrando (candado exclusivo) esta apertura espera
    // y después ve el evento ya cerrado; así no puede quedar una caja abierta en un evento cerrado.
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[evAct]] = await conn.query('SELECT id FROM carpa_eventos WHERE id = ? AND activo = 1 FOR SHARE', [ev.id]);
      if (!evAct) { await conn.rollback(); return res.status(409).json({ error: 'El evento se cerró. No se puede abrir una caja.', codigo: 'EVENTO_CERRADO' }); }
      const [r] = await conn.query(
        'INSERT INTO carpa_cajas (evento_id, nombre_apertura, usuario_apertura, abierta_en, efectivo_base) VALUES (?,?,?,?,?)',
        [ev.id, nombre, String(req.usuario.usuarioId), ahoraAR(), base]);
      await conn.commit();
      const caja = await cajaAbierta(pool);
      res.status(201).json({ caja: { ...(await parcial(pool, caja)), id: r.insertId } });
    } catch (err) {
      await conn.rollback().catch(() => {});
      if (err.code === 'ER_DUP_ENTRY') return yaAbierta();   // otra instancia abrió justo antes
      throw err;
    } finally { conn.release(); }
  } catch (err) {
    console.error('[POST /carpa/cajas/abrir]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Abre una transacción con la caja abierta bloqueada en modo exclusivo. Devuelve { conn, caja } o null (ya respondió).
async function conCajaExclusiva(res) {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conn.beginTransaction();
    const caja = await cajaAbierta(conn, 'FOR UPDATE');
    if (!caja) { await conn.rollback(); conn.release(); sinCaja(res); return null; }
    return { conn, caja };
  } catch (e) { conn.release(); throw e; }
}

// ── POST /cajas/retiro — sale efectivo de la caja (opcional) ──
router.post('/retiro', autenticar, soloCarpa, requierePermiso('cajas_operar'), async (req, res) => {
  try {
    const bruto = req.body?.monto;
    const monto = (bruto === undefined || bruto === null || String(bruto).trim() === '') ? null : parsearPrecio(bruto);
    if (monto === null || monto <= 0) return res.status(400).json({ error: 'Ingresá un monto mayor a 0.', campo: 'monto' });
    const motivo = String(req.body?.motivo ?? '').trim();
    if (!motivo) return res.status(400).json({ error: 'El motivo es obligatorio.', campo: 'motivo' });
    if (motivo.length > 255) return res.status(400).json({ error: 'El motivo es demasiado largo.', campo: 'motivo' });

    const abierta = await conCajaExclusiva(res);
    if (!abierta) return;
    const { conn, caja } = abierta;
    try {
      const t = await totalesDe(conn, caja);
      if (monto > t.efectivo_esperado) {
        await conn.rollback();
        // El monto disponible solo se informa a quien ya puede ver los totales (el operativo cuenta a ciegas)
        return errCaja(res, 400, 'RETIRO_EXCEDE', tiene(req, 'cajas_ver_todas')
          ? `El retiro supera el efectivo que hay en la caja ($${t.efectivo_esperado.toFixed(2)}).`
          : 'El retiro supera el efectivo que hay en la caja.', { campo: 'monto' });
      }
      const [r] = await conn.query('INSERT INTO carpa_retiros (caja_id, monto, motivo, usuario_id, fecha) VALUES (?,?,?,?,?)',
        [caja.id, monto, motivo, String(req.usuario.usuarioId), ahoraAR()]);
      await conn.commit();
      res.status(201).json({ ok: true, retiro: { id: r.insertId, monto, motivo } });
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  } catch (err) {
    console.error('[POST /carpa/cajas/retiro]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── POST /cajas/cerrar — arqueo a ciegas en dos pasos ──
// 1) { efectivo_contado }: si no hay diferencia se cierra. Si la hay NO se cierra: responde 422 con esperado y
//    diferencia y pide observación. 2) Se reenvía con { observacion, esperado_visto }: se cierra solo si el esperado
//    sigue siendo el que se mostró (si entró algo en el medio, 409 con los números nuevos).
router.post('/cerrar', autenticar, soloCarpa, requierePermiso('cajas_operar'), async (req, res) => {
  try {
    const bruto = req.body?.efectivo_contado;
    const contado = (bruto === undefined || bruto === null || String(bruto).trim() === '') ? null : parsearPrecio(bruto);
    if (contado === null) return res.status(400).json({ error: 'Ingresá el efectivo contado (puede ser 0).', campo: 'efectivo_contado' });
    const observacion = String(req.body?.observacion ?? '').trim();
    if (observacion.length > 500) return res.status(400).json({ error: 'La observación es demasiado larga.', campo: 'observacion' });
    const visto = req.body?.esperado_visto === undefined || req.body?.esperado_visto === null ? null : parsearPrecio(req.body.esperado_visto);

    const abierta = await conCajaExclusiva(res);
    if (!abierta) return;
    const { conn, caja } = abierta;
    try {
      const t = await totalesDe(conn, caja);
      const diferencia = r2(contado - t.efectivo_esperado);
      const numeros = { efectivo_contado: contado, efectivo_esperado: t.efectivo_esperado, diferencia };
      // Cada conteo enviado se guarda (usuario y hora), cierre o no: si se rechaza se confirma solo este registro.
      const guardarConteo = (resultado) => conn.query(
        'INSERT INTO carpa_cajas_conteos (caja_id, efectivo_contado, efectivo_esperado, diferencia, observacion, resultado, usuario_id, nombre, fecha) VALUES (?,?,?,?,?,?,?,?,?)',
        [caja.id, contado, t.efectivo_esperado, diferencia, observacion || null, resultado, String(req.usuario.usuarioId), req.usuario.nombre ?? null, ahoraAR()]);
      if (diferencia !== 0 && !observacion) {
        await guardarConteo('pide_observacion'); await conn.commit();
        return errCaja(res, 422, 'OBSERVACION_REQUERIDA', 'Hay diferencia: escribí una observación para cerrar.', numeros);
      }
      if (diferencia !== 0 && visto !== null && visto !== t.efectivo_esperado) {
        await guardarConteo('esperado_cambio'); await conn.commit();
        return errCaja(res, 409, 'ESPERADO_CAMBIO', 'Mientras tanto cambió el efectivo esperado. Revisá la diferencia.', numeros);
      }
      await guardarConteo('cerro');
      await conn.query(
        `UPDATE carpa_cajas SET estado='cerrada', cerrada_en=?, usuario_cierre=?, nombre_cierre=?, efectivo_esperado=?, efectivo_contado=?,
           diferencia=?, observacion_cierre=?, total_retiros=?, totales_medio_pago=? WHERE id=?`,
        [ahoraAR(), String(req.usuario.usuarioId), req.usuario.nombre ?? null, t.efectivo_esperado, contado, diferencia, observacion || null,
          t.total_retiros, JSON.stringify({ por_medio: t.por_medio, total_ventas: t.total_ventas, cantidad_ventas: t.cantidad_ventas, cantidad_retiros: t.cantidad_retiros }), caja.id]);
      await conn.commit();
      const [[cerrada]] = await pool.query(`SELECT ${COLS_CAJA} FROM carpa_cajas c WHERE c.id = ?`, [caja.id]);
      res.json({ ok: true, caja: await completa(pool, cerrada) });
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  } catch (err) {
    console.error('[POST /carpa/cajas/cerrar]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── GET /cajas — historial (admin) con filtros por evento y fecha ──
router.get('/', autenticar, soloCarpa, requierePermiso('cajas_ver_todas'), async (req, res) => {
  try {
    const { evento_id, desde, hasta } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1), limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 50));
    const cond = ['1=1'], params = [];
    if (evento_id) { if (!/^\d{1,10}$/.test(String(evento_id))) return res.status(400).json({ error: 'evento_id inválido.' }); cond.push('c.evento_id = ?'); params.push(Number(evento_id)); }
    if (desde) { if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return res.status(400).json({ error: 'Fecha "desde" inválida.' }); cond.push('DATE(c.abierta_en) >= ?'); params.push(desde); }
    if (hasta) { if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return res.status(400).json({ error: 'Fecha "hasta" inválida.' }); cond.push('DATE(c.abierta_en) <= ?'); params.push(hasta); }
    const where = cond.join(' AND ');
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM carpa_cajas c WHERE ${where}`, params);
    const [filas] = await pool.query(
      `SELECT ${COLS_CAJA}, e.nombre AS evento_nombre FROM carpa_cajas c JOIN carpa_eventos e ON e.id = c.evento_id
        WHERE ${where} ORDER BY c.abierta_en DESC, c.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
    const cajas = [];
    for (const f of filas) cajas.push({ ...(await completa(pool, f, { conteos: true })), evento_nombre: f.evento_nombre });
    res.json({ cajas, total: Number(total) });
  } catch (err) {
    console.error('[GET /carpa/cajas]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── GET /cajas/:id — detalle con ventas, retiros y registro de reaperturas (admin) ──
router.get('/:id', autenticar, soloCarpa, requierePermiso('cajas_ver_todas'), async (req, res) => {
  try {
    const [[f]] = await pool.query(`SELECT ${COLS_CAJA}, e.nombre AS evento_nombre FROM carpa_cajas c JOIN carpa_eventos e ON e.id = c.evento_id WHERE c.id = ?`, [req.params.id]);
    if (!f) return res.status(404).json({ error: 'Caja no encontrada.' });
    const [ventas] = await pool.query(`SELECT id, ${FMT('fecha')} AS fecha, total, medio_pago, usuario_id, anulada, motivo_anulacion FROM carpa_ventas WHERE caja_id = ? ORDER BY fecha, id`, [f.id]);
    const [retiros] = await pool.query(`SELECT id, monto, motivo, usuario_id, ${FMT('fecha')} AS fecha FROM carpa_retiros WHERE caja_id = ? ORDER BY id`, [f.id]);
    const [log] = await pool.query(`SELECT id, accion, usuario_id, nombre, motivo, detalle, ${FMT('fecha')} AS fecha FROM carpa_cajas_log WHERE caja_id = ? ORDER BY id`, [f.id]);
    res.json({
      caja: { ...(await completa(pool, f, { conteos: true })), evento_nombre: f.evento_nombre },
      conteos: await conteosDe(pool, f.id),
      ventas: ventas.map(v => ({ ...v, total: r2(v.total), anulada: Number(v.anulada) })),
      retiros: retiros.map(x => ({ ...x, monto: r2(x.monto) })),
      log: log.map(l => ({ ...l, detalle: l.detalle ? JSON.parse(l.detalle) : null })),
    });
  } catch (err) {
    console.error('[GET /carpa/cajas/:id]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── POST /cajas/:id/reabrir — solo admin, con motivo; queda registrado ──
router.post('/:id/reabrir', autenticar, soloCarpa, requierePermiso('cajas_reabrir'), async (req, res) => {
  try {
    const motivo = String(req.body?.motivo ?? '').trim();
    if (!motivo) return res.status(400).json({ error: 'El motivo es obligatorio.', campo: 'motivo' });
    if (motivo.length > 500) return res.status(400).json({ error: 'El motivo es demasiado largo.', campo: 'motivo' });
    const conn = await pool.getConnection();
    try {
      await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();
      const [[c]] = await conn.query(`SELECT ${COLS_CAJA} FROM carpa_cajas c WHERE c.id = ? FOR UPDATE`, [req.params.id]);
      if (!c) { await conn.rollback(); return res.status(404).json({ error: 'Caja no encontrada.' }); }
      if (c.estado !== 'cerrada') { await conn.rollback(); return errCaja(res, 400, 'CAJA_NO_CERRADA', 'La caja no está cerrada.'); }
      const [[ev]] = await conn.query('SELECT activo FROM carpa_eventos WHERE id = ? FOR SHARE', [c.evento_id]);
      if (!ev || !Number(ev.activo)) { await conn.rollback(); return errCaja(res, 409, 'EVENTO_CERRADO', 'El evento de esa caja está cerrado: no se puede reabrir.'); }
      const snapshot = {
        cerrada_en: c.cerrada_en, nombre_cierre: c.nombre_cierre, efectivo_esperado: r2(c.efectivo_esperado), efectivo_contado: r2(c.efectivo_contado),
        diferencia: r2(c.diferencia), observacion_cierre: c.observacion_cierre, total_retiros: r2(c.total_retiros), totales: c.totales_medio_pago ? JSON.parse(c.totales_medio_pago) : null,
      };
      try {
        await conn.query(
          `UPDATE carpa_cajas SET estado='abierta', cerrada_en=NULL, usuario_cierre=NULL, nombre_cierre=NULL, efectivo_esperado=NULL, efectivo_contado=NULL,
             diferencia=NULL, observacion_cierre=NULL, total_retiros=NULL, totales_medio_pago=NULL, veces_reabierta = veces_reabierta + 1 WHERE id = ?`, [c.id]);
      } catch (e) {
        await conn.rollback();
        if (e.code === 'ER_DUP_ENTRY') return errCaja(res, 409, 'CAJA_YA_ABIERTA', 'Hay otra caja abierta. Cerrala antes de reabrir esta.');
        throw e;
      }
      await conn.query('INSERT INTO carpa_cajas_log (caja_id, accion, usuario_id, nombre, motivo, detalle, fecha) VALUES (?,?,?,?,?,?,?)',
        [c.id, 'reabrir', String(req.usuario.usuarioId), req.usuario.nombre ?? null, motivo, JSON.stringify(snapshot), ahoraAR()]);
      await conn.commit();
      res.json({ ok: true });
    } catch (e) { await conn.rollback().catch(() => {}); throw e; } finally { conn.release(); }
  } catch (err) {
    console.error('[POST /carpa/cajas/:id/reabrir]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
