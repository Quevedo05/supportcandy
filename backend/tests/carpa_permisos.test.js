'use strict';
// Permisos de Carpa contra MySQL REAL. Levanta el router verdadero (JWT reales) sobre una base descartable
// y simula el reloj de Argentina. Correr (con el MySQL portable en 127.0.0.1:3380):
//     TZ=UTC node --test backend/tests/carpa_permisos.test.js
// Variables: CARPA_TEST_DB_HOST/PORT/USER/PASSWORD (por defecto 127.0.0.1:3380 root sin clave).
process.env.TZ = 'UTC';
process.env.JWT_SECRET = 'test-secret';
process.env.DB_HOST = process.env.CARPA_TEST_DB_HOST ?? '127.0.0.1';
process.env.DB_PORT = process.env.CARPA_TEST_DB_PORT ?? '3380';
process.env.DB_USER = process.env.CARPA_TEST_DB_USER ?? 'root';
process.env.DB_PASSWORD = process.env.CARPA_TEST_DB_PASSWORD ?? '';
process.env.DB_NAME = 'carpa_permisos_test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const express = require('express');
const mysql = require('mysql2/promise');
const { migrarCarpa } = require('../db/migrarCarpa');

// ── Reloj simulado: toda la app (new Date(), Date.now()) ve la hora que fijemos ──
const RealDate = Date;
let ahoraMs = null;
class FakeDate extends RealDate {
  constructor(...a) { if (a.length === 0 && ahoraMs !== null) super(ahoraMs); else super(...a); }
  static now() { return ahoraMs ?? RealDate.now(); }
}
global.Date = FakeDate;
// Hora de Argentina (UTC-3, sin horario de verano) → instante UTC
const fijarAR = (ymd, hhmm) => { ahoraMs = RealDate.parse(`${ymd}T${hhmm}:00Z`) + 3 * 3600e3; };
const sumarDias = (ymd, n) => new RealDate(RealDate.parse(`${ymd}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

const D = '2027-01-04';            // "hoy" de las pruebas (día argentino)
const AYER = sumarDias(D, -1);
const INICIO = sumarDias(D, -10);

let admin, router, server, base;
const OP = 10, OTRO = 99;

test.before(async () => {
  admin = await mysql.createConnection({ host: process.env.DB_HOST, port: +process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
  await admin.query(`DROP DATABASE IF EXISTS ${process.env.DB_NAME}`);
  await admin.query(`CREATE DATABASE ${process.env.DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query(`USE ${process.env.DB_NAME}`);
  // La migración REAL (la misma que corre server.js dentro del GET_LOCK)
  await migrarCarpa(require('../db/connection').pool);
  router = require('../routes/carpa');
  const app = express(); app.use(express.json()); app.use('/api/carpa', router);
  server = http.createServer(app); await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}/api/carpa`;
});
test.after(async () => {
  server?.close();
  await require('../db/connection').pool.end();
  await admin?.query(`DROP DATABASE IF EXISTS ${process.env.DB_NAME}`);
  await admin?.end();
});

const tok = (rol, usuarioId) => jwt.sign({ usuarioId, nombre: rol, email: `${rol}@x`, rol, modulo: 'carpa' }, process.env.JWT_SECRET, { algorithm: 'HS256' });
const T = { operativo: tok('operativo', OP), admin: tok('admin', 1), dev: tok('dev', 2), contribuidor: tok('contribuidor', 5) };
async function call(rol, metodo, ruta, body) {
  const r = await fetch(base + ruta, { method: metodo, headers: { Authorization: `Bearer ${T[rol]}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* sin cuerpo */ }
  return { s: r.status, json };
}

// ── Datos base: evento activo, 2 productos con stock, y ventas/movimientos de distintos días ──
async function sembrar({ cajaDesde = `${D} 00:00:00` } = {}) {
  await admin.query('SET FOREIGN_KEY_CHECKS=0');
  for (const t of ['carpa_cajas_conteos', 'carpa_cajas_log', 'carpa_retiros', 'carpa_movimientos', 'carpa_ventas', 'carpa_cajas', 'carpa_productos', 'carpa_eventos']) await admin.query(`TRUNCATE ${t}`);
  await admin.query('SET FOREIGN_KEY_CHECKS=1');
  await admin.query('INSERT INTO carpa_eventos (nombre, fecha_inicio, activo) VALUES (?,?,1)', ['Feria', INICIO]);
  await admin.query("INSERT INTO carpa_productos (nombre, precio, stock_minimo) VALUES ('Pan', 100, 0), ('Vino', 500, 0)");
  await admin.query(`INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, usuario_id, fecha) VALUES (1,1,'carga_inicial',1000,'1',?),(1,2,'carga_inicial',1000,'1',?)`, [`${INICIO} 08:00:00`, `${INICIO} 08:00:00`]);
  const ids = {};
  // Caja 1: de AYER, ya cerrada. Caja 2: abierta (por defecto desde las 00:00 de hoy)
  await admin.query(`INSERT INTO carpa_cajas (evento_id, estado, nombre_apertura, usuario_apertura, abierta_en, efectivo_base, cerrada_en, usuario_cierre, nombre_cierre, efectivo_esperado, efectivo_contado, diferencia, total_retiros, totales_medio_pago)
    VALUES (1,'cerrada','Ana','10',?,100,?,'10','Ana',1100,1100,0,0,'{}')`, [`${AYER} 08:00:00`, `${AYER} 23:55:00`]);
  await admin.query(`INSERT INTO carpa_cajas (evento_id, estado, nombre_apertura, usuario_apertura, abierta_en, efectivo_base) VALUES (1,'abierta','Ana','10',?,100)`, [cajaDesde]);
  async function venta(clave, usuario, fecha, total, caja = 2) {
    const [r] = await admin.query(`INSERT INTO carpa_ventas (clave_cliente, evento_id, caja_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)`, [crypto.randomUUID(), 1, caja, total, 'efectivo', String(usuario), fecha]);
    await admin.query(`INSERT INTO carpa_movimientos (evento_id, producto_id, venta_id, tipo, cantidad, precio_unitario, usuario_id, fecha) VALUES (1,1,?,'venta',-1,?,?,?)`, [r.insertId, total, String(usuario), fecha]);
    ids[clave] = r.insertId;
  }
  await venta('ayerTarde', OP, `${AYER} 23:50:00`, 1000, 1);     // propia, AYER (a 10 min de medianoche)
  await venta('hoyTemprano', OP, `${D} 00:05:00`, 10);        // propia, hoy
  await venta('hoyAjena', OTRO, `${D} 00:10:00`, 20);         // ajena, hoy
  await venta('hoyPropia2', OP, `${D} 00:20:00`, 30);         // propia, hoy
  await admin.query(`INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, observacion, usuario_id, fecha) VALUES (1,1,'merma',-1,'ayer','10',?),(1,1,'merma',-1,'hoy','10',?)`, [`${AYER} 23:55:00`, `${D} 00:15:00`]);
  const [[mh]] = await admin.query("SELECT id FROM carpa_movimientos WHERE tipo='merma' AND observacion='hoy'");
  ids.mermaHoy = mh.id;
  return ids;
}
const venta = (extra = {}) => ({ clave_cliente: crypto.randomUUID(), medio_pago: 'efectivo', items: [{ producto_id: 1, cantidad: 1 }], ...extra });
const diaDe = (f) => (f instanceof RealDate ? f.toISOString() : String(f)).slice(0, 10);
const paredDe = (f) => (f instanceof RealDate ? f.toISOString() : String(f)).slice(0, 16).replace('T', ' ');

// ═══ 1. Límites del día en tres horas de Argentina (con el servidor en UTC) ═══
// 00:30 AR = 03:30 UTC (mismo día UTC) · 21:30 AR = 00:30 UTC del día siguiente · 23:30 AR = 02:30 UTC del día siguiente
for (const hora of ['00:30', '21:30', '23:30']) {
  test(`límites del día a las ${hora} de Argentina (TZ=UTC)`, async (t) => {
    const ids = await sembrar();
    fijarAR(D, hora);
    const et = (x) => `[${hora}] ${x}`;

    await t.test('ventas: la lista del operativo solo trae las de hoy; el admin ve todas', async () => {
      const op = await call('operativo', 'GET', '/ventas?limit=50');
      assert.equal(op.s, 200, et(JSON.stringify(op.json)));
      assert.deepEqual(op.json.ventas.map(v => v.id).sort(), [ids.hoyTemprano, ids.hoyAjena, ids.hoyPropia2].sort(), et('ids de hoy'));
      assert.equal(op.json.total, 3);
      assert.equal((await call('admin', 'GET', '/ventas?limit=50')).json.total, 4);
    });

    await t.test('ventas: reimprimir hoy sí, ayer 403 (admin sí)', async () => {
      assert.equal((await call('operativo', 'GET', `/ventas/${ids.hoyAjena}`)).s, 200);
      assert.equal((await call('operativo', 'GET', `/ventas/${ids.ayerTarde}`)).s, 403);
      assert.equal((await call('admin', 'GET', `/ventas/${ids.ayerTarde}`)).s, 200);
    });

    await t.test('historial: solo movimientos de hoy; fecha de ayer → 403; admin ve todo', async () => {
      const op = await call('operativo', 'GET', '/movimientos?limit=100');
      assert.equal(op.s, 200);
      assert.deepEqual([...new Set(op.json.movimientos.map(m => diaDe(m.fecha)))], [D], et('solo el día de hoy'));
      assert.equal(op.json.total, 4);   // 3 ventas de hoy + 1 merma de hoy
      assert.equal((await call('operativo', 'GET', `/movimientos?fecha_desde=${D}&fecha_hasta=${D}`)).s, 200);
      assert.equal((await call('operativo', 'GET', `/movimientos?fecha_desde=${AYER}`)).s, 403);
      assert.equal((await call('operativo', 'GET', `/movimientos?fecha_hasta=${AYER}`)).s, 403);
      assert.equal((await call('admin', 'GET', '/movimientos?limit=100')).json.total, 4 + 2 + 2);  // + ayer (venta y merma) + 2 cargas iniciales
    });

    await t.test('resumen: el operativo ve la caja actual (60 = 10+20+30); ayer 403; admin ve ambos días', async () => {
      const op = await call('operativo', 'GET', '/resumen');
      assert.equal(op.s, 200);
      assert.equal(op.json.resumen.total_general, 60, et('total de hoy'));
      assert.deepEqual(op.json.resumen.por_dia.map(d => d.fecha), [D]);
      assert.equal((await call('operativo', 'GET', `/resumen?fecha_desde=${D}&fecha_hasta=${D}`)).s, 403, et('el operativo no elige fechas: ve su caja actual'));
      assert.equal(Object.hasOwn(op.json.resumen, 'por_medio_pago'), false, et('sin desglose por medio de pago'));
      assert.equal(op.json.caja.nombre_apertura, 'Ana');
      assert.equal((await call('operativo', 'GET', `/resumen?fecha_desde=${AYER}&fecha_hasta=${D}`)).s, 403);
      assert.equal((await call('operativo', 'GET', `/resumen?fecha_desde=${AYER}&fecha_hasta=${AYER}`)).s, 403);
      const ad = await call('admin', 'GET', '/resumen');
      assert.equal(ad.json.resumen.total_general, 1060);
      assert.deepEqual(ad.json.resumen.por_dia.map(d => d.fecha), [AYER, D]);
    });

    await t.test('anulación: propia de hoy sí; propia de ayer, ajena y sin motivo no', async () => {
      assert.equal((await call('operativo', 'POST', `/ventas/${ids.ayerTarde}/anular`, { motivo: 'x' })).s, 403, et('propia de ayer'));
      assert.equal((await call('operativo', 'POST', `/ventas/${ids.hoyAjena}/anular`, { motivo: 'x' })).s, 403, et('ajena de hoy'));
      assert.equal((await call('operativo', 'POST', `/ventas/${ids.hoyTemprano}/anular`, {})).s, 400, et('sin motivo'));
      const ok = await call('operativo', 'POST', `/ventas/${ids.hoyTemprano}/anular`, { motivo: 'error de carga' });
      assert.equal(ok.s, 200, et(JSON.stringify(ok.json)));
      const [[v]] = await admin.query('SELECT anulada, motivo_anulacion FROM carpa_ventas WHERE id = ?', [ids.hoyTemprano]);
      assert.equal(v.anulada, 1); assert.equal(v.motivo_anulacion, 'error de carga');
      const [[m]] = await admin.query('SELECT COUNT(*) n FROM carpa_movimientos WHERE venta_id = ? AND anulado = 0', [ids.hoyTemprano]);
      assert.equal(m.n, 0, et('el stock de esa venta se devolvió'));
      const cerr = await call('admin', 'POST', `/ventas/${ids.ayerTarde}/anular`, { motivo: 'x' });
      assert.equal(cerr.s, 409, et('venta de caja cerrada: ni el admin la anula sin reabrir')); assert.equal(cerr.json.codigo, 'CAJA_CERRADA');
      assert.equal((await call('admin', 'POST', `/ventas/${ids.hoyAjena}/anular`, { motivo: 'x' })).s, 200);
    });

    await t.test('venta con hora anterior: solo de hoy; otro día → 403', async () => {
      const antes = `${D}T00:10`;
      const ok = await call('operativo', 'POST', '/ventas', venta({ fecha: antes }));
      assert.equal(ok.s, 201, et(JSON.stringify(ok.json)));
      assert.equal(paredDe(ok.json.venta.fecha), `${D} 00:10`, et('quedó con la hora pedida'));
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: `${D}T00:00` }))).s, 201, et('00:00 de hoy'));
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: `${AYER}T23:59` }))).s, 403, et('ayer 23:59'));
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: `${AYER}T10:00` }))).s, 403);
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: `${sumarDias(D, 1)}T00:00` }))).s, 400, et('mañana: futura'));
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: `${D}T00:10:00Z` }))).s, 403, et('00:10Z = ayer 21:10 en Argentina'));
      const futura = hora === '23:30' ? `${D}T23:45` : `${D}T23:59`;
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: futura }))).s, 400, et('hoy pero futura'));
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: 'basura' }))).s, 400);
      const ahora = await call('operativo', 'POST', '/ventas', venta());
      assert.equal(ahora.s, 201);
      assert.equal(paredDe(ahora.json.venta.fecha), `${D} ${hora}`, et('hora de pared argentina, no UTC'));
      assert.equal((await call('admin', 'POST', '/ventas', venta({ fecha: `${AYER}T10:00` }))).s, 201);
    });
  });
}

// ═══ 2. Cada endpoint con operativo y con admin (mediodía de Argentina) ═══
const CASOS = (ids) => [
  ['ping', 'GET', '/ping', null, true],
  ['permisos', 'GET', '/permisos', null, true],
  ['ver eventos (solo el activo)', 'GET', '/eventos', null, true],
  ['ver productos y stock', 'GET', '/productos', null, true],
  ['crear producto', 'POST', '/productos', { nombre: 'Nuevo', precio: 10 }, false],
  ['editar producto / precio', 'PATCH', '/productos/1', { precio: 999 }, false],
  ['eliminar (desactivar) producto', 'PATCH', '/productos/2', { activo: 0 }, false],
  ['importar validar', 'POST', '/productos/importar/validar', { productos: [{ nombre: 'Imp', precio: 5 }] }, false],
  ['importar', 'POST', '/productos/importar', { productos: [{ nombre: 'Imp', precio: 5 }] }, false],
  ['historial de hoy', 'GET', '/movimientos', null, true],
  ['historial de otra fecha', 'GET', `/movimientos?fecha_desde=${AYER}`, null, false],
  ['historial de otro evento', 'GET', '/movimientos?evento_id=2', null, false],
  ['merma', 'POST', '/movimientos', { producto_id: 1, tipo: 'merma', cantidad: 1, observacion: 'roto' }, true],
  ['ajuste', 'POST', '/movimientos', { producto_id: 1, tipo: 'ajuste', cantidad: 1, signo: '+', observacion: 'x' }, false],
  ['reposición', 'POST', '/movimientos/lote', { tipo: 'reposicion', items: [{ producto_id: 1, cantidad: 2 }] }, true],
  ['carga inicial', 'POST', '/movimientos/lote', { tipo: 'carga_inicial', items: [{ producto_id: 1, cantidad: 2 }] }, false],
  ['anular movimiento', 'POST', `/movimientos/${ids.mermaHoy}/anular`, { motivo: 'x' }, false],
  ['listar ventas (hoy)', 'GET', '/ventas?limit=10', null, true],
  ['listar ventas de otro evento', 'GET', '/ventas?evento_id=2', null, false],
  ['reimprimir venta de hoy', 'GET', `/ventas/${ids.hoyPropia2}`, null, true],
  ['reimprimir venta de ayer', 'GET', `/ventas/${ids.ayerTarde}`, null, false],
  ['vender', 'POST', '/ventas', venta(), true],
  ['vender con hora anterior de hoy', 'POST', '/ventas', venta({ fecha: `${D}T09:00` }), true],
  ['vender con fecha de otro día', 'POST', '/ventas', venta({ fecha: `${AYER}T10:00` }), false],
  ['anular venta propia de hoy (caja abierta)', 'POST', `/ventas/${ids.hoyPropia2}/anular`, { motivo: 'error' }, true],
  ['anular venta ajena de hoy', 'POST', `/ventas/${ids.hoyAjena}/anular`, { motivo: 'error' }, false],
  ['anular venta propia de ayer (caja cerrada)', 'POST', `/ventas/${ids.ayerTarde}/anular`, { motivo: 'error' }, false, 409],
  ['resumen de hoy', 'GET', '/resumen', null, true],
  ['resumen de otra fecha', 'GET', `/resumen?fecha_desde=${AYER}&fecha_hasta=${D}`, null, false],
  ['resumen de otro evento', 'GET', '/resumen?evento_id=2', null, false],
  // al final: crear un evento nuevo cambia cuál es el activo para los casos siguientes
  ['editar evento', 'PATCH', '/eventos/1', { nombre: 'Y' }, false],
  ['crear evento', 'POST', '/eventos', { nombre: 'X', fecha_inicio: '2030-01-01' }, false],
];
for (const rol of ['operativo', 'admin', 'dev']) {
  test(`matriz de endpoints · ${rol}`, async (t) => {
    const ids = await sembrar();
    await admin.query("INSERT INTO carpa_eventos (nombre, fecha_inicio, fecha_fin, activo) VALUES ('Vieja', '2019-01-01', '2019-01-02', 0)");
    fijarAR(D, '12:00');
    for (const [desc, m, ruta, body, opOk, adminSt] of CASOS(ids)) {
      await t.test(`${desc} · ${m} ${ruta.split('?')[0]}`, async () => {
        const { s, json } = await call(rol, m, ruta, body);
        if (rol === 'operativo') {
          if (opOk) assert.ok(s >= 200 && s < 300, `esperaba 2xx, llegó ${s} ${JSON.stringify(json)}`);
          else { assert.equal(s, 403); assert.equal(json.codigo, 'PERMISO_INSUFICIENTE'); }
        } else {
          assert.notEqual(s, 403, `recibió 403: ${JSON.stringify(json)}`);
          assert.ok(s < 500, `recibió ${s} ${JSON.stringify(json)}`);
          if (adminSt) return assert.equal(s, adminSt, JSON.stringify(json));
          assert.ok(s < 400 || s === 404, `esperaba éxito, llegó ${s} ${JSON.stringify(json)}`);
        }
      });
    }
  });
}

test('efectos reales: lo que el operativo NO puede hacer no cambia nada en la base', async () => {
  await sembrar(); fijarAR(D, '12:00');
  const foto = async () => JSON.stringify((await Promise.all(['carpa_productos', 'carpa_eventos', 'carpa_movimientos', 'carpa_ventas'].map(t => admin.query(`SELECT * FROM ${t} ORDER BY id`)))).map(r => r[0]));
  const antes = await foto();
  for (const [m, r, b] of [['POST', '/productos', { nombre: 'Z', precio: 1 }], ['PATCH', '/productos/1', { precio: 1 }], ['POST', '/eventos', { nombre: 'Z', fecha_inicio: '2030-01-01' }],
    ['PATCH', '/eventos/1', { activo: false }], ['POST', '/movimientos', { producto_id: 1, tipo: 'ajuste', cantidad: 5, signo: '+', observacion: 'x' }],
    ['POST', '/movimientos/lote', { tipo: 'carga_inicial', items: [{ producto_id: 1, cantidad: 5 }] }], ['POST', '/movimientos/1/anular', { motivo: 'x' }],
    ['POST', '/productos/importar', { productos: [{ nombre: 'Q', precio: 1 }] }]])
    assert.equal((await call('operativo', m, r, b)).s, 403, `${m} ${r}`);
  assert.equal(await foto(), antes);
});

test('sin token → 401; un rol desconocido dentro del módulo recibe los límites del operativo', async () => {
  assert.equal((await fetch(base + '/productos')).status, 401);
  assert.equal((await call('contribuidor', 'POST', '/productos', { nombre: 'a' })).s, 403);
  assert.equal((await call('contribuidor', 'GET', '/resumen?fecha_desde=2020-01-01')).s, 403);
});

test('GET /permisos: operativo y admin', async () => {
  const op = (await call('operativo', 'GET', '/permisos')).json.permisos, ad = (await call('admin', 'GET', '/permisos')).json.permisos;
  assert.equal(op.ventas_crear, true); assert.equal(op.ventas_hora_anterior_caja, true); assert.equal(op.ventas_fecha_anterior, false);
  assert.equal(op.productos_crear, false); assert.equal(op.exportar, false);
  assert.ok(Object.values(ad).every(Boolean));
});

// ═══ 3. Caja diaria ═══
const rnd = () => crypto.randomUUID();
const vender = (rol, extra = {}) => call(rol, 'POST', '/ventas', venta({ medio_pago: 'efectivo', ...extra }));
async function sinCajas() {   // evento + productos con stock, SIN ninguna caja
  await sembrar();
  await admin.query('SET FOREIGN_KEY_CHECKS=0');
  for (const t of ['carpa_cajas_conteos', 'carpa_cajas_log', 'carpa_retiros', 'carpa_movimientos', 'carpa_ventas', 'carpa_cajas']) await admin.query(`TRUNCATE ${t}`);
  await admin.query('SET FOREIGN_KEY_CHECKS=1');
  await admin.query(`INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, usuario_id, fecha) VALUES (1,1,'carga_inicial',100000,'1',?),(1,2,'carga_inicial',1000,'1',?)`, [`${INICIO} 08:00:00`, `${INICIO} 08:00:00`]);
}
const abrir = (rol, nombre = 'Ana', base = 100) => call(rol, 'POST', '/cajas/abrir', { nombre, efectivo_base: base });

test('migración repetible; las ventas existentes quedan sin caja', async () => {
  await sinCajas();
  const [r] = await admin.query(`INSERT INTO carpa_ventas (clave_cliente, evento_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?)`, [rnd(), 1, 50, 'efectivo', '10', `${AYER} 10:00:00`]);
  const { pool } = require('../db/connection');
  await migrarCarpa(pool); await migrarCarpa(pool);   // dos veces más: no falla ni pierde nada
  const [[v]] = await admin.query('SELECT caja_id FROM carpa_ventas WHERE id = ?', [r.insertId]);
  assert.equal(v.caja_id, null);
  const [cols] = await admin.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='carpa_ventas' AND COLUMN_NAME='caja_id'");
  assert.equal(cols.length, 1);
});

test('migración sobre una base ANTERIOR (carpa_ventas sin caja_id) y con ventas', async () => {
  await sinCajas();
  await admin.query('SET FOREIGN_KEY_CHECKS=0');
  await admin.query('ALTER TABLE carpa_ventas DROP FOREIGN KEY fk_carpa_ventas_caja'); await admin.query('ALTER TABLE carpa_ventas DROP COLUMN caja_id');
  await admin.query('DROP TABLE carpa_cajas_log'); await admin.query('DROP TABLE carpa_retiros'); await admin.query('DROP TABLE carpa_cajas');
  await admin.query('SET FOREIGN_KEY_CHECKS=1');
  await admin.query(`INSERT INTO carpa_ventas (clave_cliente, evento_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?)`, [rnd(), 1, 70, 'debito', '10', `${AYER} 11:00:00`]);
  await migrarCarpa(require('../db/connection').pool);
  const [[v]] = await admin.query('SELECT total, caja_id FROM carpa_ventas');
  assert.equal(Number(v.total), 70); assert.equal(v.caja_id, null);
  fijarAR(D, '12:00');
  assert.equal((await abrir('operativo')).s, 201);   // y la caja nueva funciona
});

test('abrir: nombre y base obligatorios (base 0 vale); guarda usuario y hora; una sola abierta', async () => {
  await sinCajas(); fijarAR(D, '09:15');
  assert.equal((await call('operativo', 'POST', '/cajas/abrir', { efectivo_base: 0 })).s, 400);
  assert.equal((await call('operativo', 'POST', '/cajas/abrir', { nombre: '  ', efectivo_base: 0 })).s, 400);
  assert.equal((await call('operativo', 'POST', '/cajas/abrir', { nombre: 'Ana' })).s, 400);
  assert.equal((await call('operativo', 'POST', '/cajas/abrir', { nombre: 'Ana', efectivo_base: '' })).s, 400);
  assert.equal((await call('operativo', 'POST', '/cajas/abrir', { nombre: 'Ana', efectivo_base: -5 })).s, 400);
  const ok = await abrir('operativo', 'Ana', 0);
  assert.equal(ok.s, 201, JSON.stringify(ok.json));
  const [[c]] = await admin.query("SELECT nombre_apertura, usuario_apertura, DATE_FORMAT(abierta_en,'%Y-%m-%d %H:%i') a, efectivo_base FROM carpa_cajas");
  assert.deepEqual([c.nombre_apertura, c.usuario_apertura, c.a, Number(c.efectivo_base)], ['Ana', String(OP), `${D} 09:15`, 0]);
  const otra = await abrir('admin', 'Beto', 5);
  assert.equal(otra.s, 409); assert.equal(otra.json.codigo, 'CAJA_YA_ABIERTA');
});

test('dos aperturas a la vez (y 8 en paralelo): exactamente una gana', async () => {
  for (const n of [2, 8]) {
    await sinCajas(); fijarAR(D, '09:00');
    const rs = await Promise.all(Array.from({ length: n }, (_, i) => abrir(i % 2 ? 'admin' : 'operativo', `P${i}`, i)));
    assert.equal(rs.filter(r => r.s === 201).length, 1, JSON.stringify(rs.map(r => r.s)));
    assert.ok(rs.filter(r => r.s !== 201).every(r => r.s === 409 && r.json.codigo === 'CAJA_YA_ABIERTA'));
    const [[{ n: filas }]] = await admin.query("SELECT COUNT(*) n FROM carpa_cajas WHERE estado='abierta'");
    assert.equal(filas, 1);
  }
});

test('sin caja abierta no se vende; cada venta queda en la caja abierta', async () => {
  await sinCajas(); fijarAR(D, '10:00');
  for (const rol of ['operativo', 'admin']) { const r = await vender(rol); assert.equal(r.s, 409); assert.equal(r.json.codigo, 'CAJA_CERRADA'); }
  assert.equal((await abrir('operativo')).s, 201);
  const v = await vender('operativo'); assert.equal(v.s, 201, JSON.stringify(v.json));
  const [[{ caja_id }]] = await admin.query('SELECT caja_id FROM carpa_ventas WHERE id = ?', [v.json.venta.id]);
  const [[{ id }]] = await admin.query("SELECT id FROM carpa_cajas WHERE estado='abierta'");
  assert.equal(caja_id, id);
});

test('retiro: monto y motivo obligatorios; no supera el efectivo; el operativo no ve cuánto hay', async () => {
  await sinCajas(); fijarAR(D, '10:00');
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { monto: 10, motivo: 'x' })).s, 409, 'sin caja');
  await abrir('operativo', 'Ana', 100);
  await vender('operativo', { items: [{ producto_id: 1, cantidad: 2 }] });                       // 200 efectivo
  await vender('operativo', { medio_pago: 'debito', items: [{ producto_id: 1, cantidad: 5 }] });  // no es efectivo
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { motivo: 'x' })).s, 400);
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { monto: 0, motivo: 'x' })).s, 400);
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { monto: 10 })).s, 400);
  const mucho = await call('operativo', 'POST', '/cajas/retiro', { monto: 300.01, motivo: 'banco' });   // hay 100 + 200 = 300
  assert.equal(mucho.s, 400); assert.equal(mucho.json.codigo, 'RETIRO_EXCEDE'); assert.ok(!/\d/.test(mucho.json.error.replace(/\s/g, '')), 'el operativo no ve el monto');
  assert.equal((await call('admin', 'POST', '/cajas/retiro', { monto: 300.01, motivo: 'banco' })).json.error.includes('300.00'), true, 'el admin sí');
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { monto: 120.5, motivo: 'banco' })).s, 201);
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { monto: 179.5, motivo: 'proveedor' })).s, 201);   // justo lo que queda
  assert.equal((await call('operativo', 'POST', '/cajas/retiro', { monto: 0.01, motivo: 'x' })).s, 400);
});

test('retiros simultáneos: nunca superan el efectivo', async () => {
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 100);
  const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => call(i % 2 ? 'admin' : 'operativo', 'POST', '/cajas/retiro', { monto: 40, motivo: `r${i}` })));
  assert.equal(rs.filter(r => r.s === 201).length, 2, JSON.stringify(rs.map(r => r.s)));   // 100 alcanza para dos de 40
  const [[{ t }]] = await admin.query('SELECT SUM(monto) t FROM carpa_retiros'); assert.equal(Number(t), 80);
});

test('actual: el operativo cuenta a ciegas; el admin ve los totales', async () => {
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 100); await vender('operativo');
  const op = (await call('operativo', 'GET', '/cajas/actual')).json.caja;
  assert.equal(op.efectivo_base, 100); assert.equal(op.cantidad_ventas, 1);
  for (const k of ['efectivo_esperado', 'por_medio', 'total_ventas', 'total_retiros']) assert.ok(!(k in op), `el operativo no debe ver ${k}`);
  const ad = (await call('admin', 'GET', '/cajas/actual')).json.caja;
  assert.equal(ad.efectivo_esperado, 200); assert.equal(ad.por_medio.efectivo.total, 100);
  assert.equal(op.de_dia_anterior, false);
});

test('cerrar: arqueo a ciegas, diferencia, observación, totales por medio de pago', async () => {
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 100);
  const v1 = await vender('operativo', { items: [{ producto_id: 1, cantidad: 3 }] });                          // 300 efectivo
  const v2 = await vender('operativo', { items: [{ producto_id: 1, cantidad: 1 }] });                          // 100 efectivo (se anula)
  await vender('operativo', { medio_pago: 'credito', items: [{ producto_id: 2, cantidad: 1 }] });             // 500 crédito
  await vender('operativo', { medio_pago: 'transferencia_qr', items: [{ producto_id: 1, cantidad: 2 }] });    // 200 qr
  assert.equal((await call('operativo', 'POST', `/ventas/${v2.json.venta.id}/anular`, { motivo: 'error' })).s, 200);
  await call('operativo', 'POST', '/cajas/retiro', { monto: 50, motivo: 'cambio' });
  // esperado = 100 + 300 − 50 = 350 (la anulada no cuenta)
  assert.equal((await call('operativo', 'POST', '/cajas/cerrar', {})).s, 400, 'falta el contado');
  const c1 = await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 340 });
  assert.equal(c1.s, 422); assert.equal(c1.json.codigo, 'OBSERVACION_REQUERIDA');
  assert.deepEqual([c1.json.efectivo_esperado, c1.json.diferencia], [350, -10]);
  assert.equal((await call('operativo', 'GET', '/cajas/actual')).json.caja.estado, 'abierta', 'sin observación no se cierra');
  const cambio = await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 340, observacion: 'faltó cambio', esperado_visto: 999 });
  assert.equal(cambio.s, 409); assert.equal(cambio.json.codigo, 'ESPERADO_CAMBIO');
  const c2 = await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 340, observacion: 'faltó cambio', esperado_visto: 350 });
  assert.equal(c2.s, 200, JSON.stringify(c2.json));
  const k = c2.json.caja;
  assert.deepEqual([k.estado, k.efectivo_base, k.efectivo_esperado, k.efectivo_contado, k.diferencia, k.observacion_cierre, k.total_retiros], ['cerrada', 100, 350, 340, -10, 'faltó cambio', 50]);
  assert.deepEqual(Object.fromEntries(Object.entries(k.por_medio).map(([m, x]) => [m, x.total])), { efectivo: 300, transferencia_qr: 200, debito: 0, credito: 500 });
  assert.equal(k.total_ventas, 1000);
  assert.equal((await call('operativo', 'GET', '/cajas/actual')).json.caja, null);
  // sin diferencia: cierra directo
  await abrir('admin', 'Beto', 0); await vender('admin', { items: [{ producto_id: 1, cantidad: 1 }] });
  const ok = await call('admin', 'POST', '/cajas/cerrar', { efectivo_contado: 100 });
  assert.equal(ok.s, 200); assert.equal(ok.json.caja.diferencia, 0);
});

test('lo cerrado no se modifica; solo el admin reabre (con motivo y registro)', async () => {
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 100);
  const v = await vender('operativo'); await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 200 });
  const [[{ id }]] = await admin.query('SELECT id FROM carpa_cajas');
  // caja cerrada: ni vender, ni retirar, ni cerrar, ni anular (ni el admin)
  assert.equal((await vender('admin')).s, 409);
  assert.equal((await call('admin', 'POST', '/cajas/retiro', { monto: 1, motivo: 'x' })).s, 409);
  assert.equal((await call('admin', 'POST', '/cajas/cerrar', { efectivo_contado: 1 })).s, 409);
  const an = await call('admin', 'POST', `/ventas/${v.json.venta.id}/anular`, { motivo: 'x' });
  assert.equal(an.s, 409); assert.equal(an.json.codigo, 'CAJA_CERRADA');
  assert.equal((await call('operativo', 'POST', `/ventas/${v.json.venta.id}/anular`, { motivo: 'x' })).s, 403);
  // solo el admin reabre
  assert.equal((await call('operativo', 'POST', `/cajas/${id}/reabrir`, { motivo: 'x' })).s, 403);
  assert.equal((await call('admin', 'POST', `/cajas/${id}/reabrir`, {})).s, 400);
  const antes = (await call('admin', 'GET', `/cajas/${id}`)).json.caja;
  assert.equal((await call('admin', 'POST', `/cajas/${id}/reabrir`, { motivo: 'se contó mal' })).s, 200);
  const [[log]] = await admin.query('SELECT accion, usuario_id, motivo, detalle FROM carpa_cajas_log');
  assert.deepEqual([log.accion, log.usuario_id, log.motivo], ['reabrir', '1', 'se contó mal']);
  assert.equal(JSON.parse(log.detalle).efectivo_contado, antes.efectivo_contado, 'el cierre anterior queda en el registro');
  assert.equal((await call('admin', 'POST', `/cajas/${id}/reabrir`, { motivo: 'otra vez' })).s, 400, 'ya está abierta');
  assert.equal((await call('operativo', 'POST', `/ventas/${v.json.venta.id}/anular`, { motivo: 'error' })).s, 200, 'reabierta: se puede anular');
  const re = await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 100 });
  assert.equal(re.s, 200); assert.equal(re.json.caja.veces_reabierta, 1);
  // no se reabre si hay otra caja abierta
  await abrir('operativo', 'Beto', 0);
  const doble = await call('admin', 'POST', `/cajas/${id}/reabrir`, { motivo: 'x' });
  assert.equal(doble.s, 409); assert.equal(doble.json.codigo, 'CAJA_YA_ABIERTA');
});

test('la caja pasa la medianoche: el operativo ve y anula lo de su caja abierta; se avisa que es de un día anterior', async () => {
  await sembrar({ cajaDesde: `${AYER} 22:00:00` });
  await admin.query("INSERT INTO carpa_ventas (clave_cliente, evento_id, caja_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)", [rnd(), 1, 2, 77, 'efectivo', String(OP), `${AYER} 23:50:00`]);
  const [[{ id: anteayer }]] = await admin.query('SELECT LAST_INSERT_ID() id');
  for (const hora of ['00:30', '21:30', '23:30']) {
    fijarAR(D, hora);
    const lista = await call('operativo', 'GET', '/ventas?limit=50');
    assert.ok(lista.json.ventas.some(v => v.id === anteayer), `[${hora}] ve la venta de las 23:50 de ayer porque es de su caja abierta`);
    assert.equal((await call('operativo', 'GET', `/ventas/${anteayer}`)).s, 200);
    const a = (await call('operativo', 'GET', '/cajas/actual')).json.caja;
    assert.equal(a.de_dia_anterior, true, 'avisa: quedó abierta de un día anterior');
    assert.equal(a.dia, AYER);
  }
  fijarAR(D, '00:30');
  const hoy = await vender('operativo'); assert.equal(hoy.s, 201, 'sigue vendiendo en esa caja');
  const [[{ caja_id }]] = await admin.query('SELECT caja_id FROM carpa_ventas WHERE id = ?', [hoy.json.venta.id]); assert.equal(caja_id, 2);
  // hora anterior: desde la APERTURA de la caja (ayer 22:00), no desde las 00:00 de hoy
  assert.equal((await vender('operativo', { fecha: `${AYER}T22:30` })).s, 201);
  assert.equal((await vender('operativo', { fecha: `${AYER}T21:59` })).s, 403);
  assert.equal((await call('operativo', 'POST', `/ventas/${anteayer}/anular`, { motivo: 'error' })).s, 200, 'anula lo de su caja aunque sea de ayer');
  const ajena = await admin.query("INSERT INTO carpa_ventas (clave_cliente, evento_id, caja_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)", [rnd(), 1, 2, 5, 'efectivo', '99', `${AYER} 23:00:00`]);
  assert.equal((await call('operativo', 'POST', `/ventas/${ajena[0].insertId}/anular`, { motivo: 'x' })).s, 403, 'la de otro, no');
  // la caja de ayer ya cerrada no es "su caja abierta": no se ve ni se anula
  const [[{ id: enCerrada }]] = await admin.query("SELECT id FROM carpa_ventas WHERE caja_id = 1 LIMIT 1");
  assert.equal((await call('operativo', 'GET', `/ventas/${enCerrada}`)).s, 403);
  assert.equal((await call('operativo', 'POST', `/ventas/${enCerrada}/anular`, { motivo: 'x' })).s, 403);
});

test('vender mientras se cierra: ninguna venta confirmada queda fuera del arqueo', async () => {
  for (let ronda = 0; ronda < 6; ronda++) {
    await sinCajas(); fijarAR(D, '11:00'); await abrir('operativo', 'Ana', 0);
    const ventas = Array.from({ length: 12 }, (_, i) => vender(i % 3 ? 'operativo' : 'admin', { items: [{ producto_id: 1, cantidad: 1 }] }));
    const cierre = call('admin', 'POST', '/cajas/cerrar', { efectivo_contado: 0, observacion: 'prueba' });
    const [rv, rc] = [await Promise.all(ventas), await cierre];
    assert.equal(rc.s, 200, JSON.stringify(rc.json));
    const aceptadas = rv.filter(r => r.s === 201).length, rechazadas = rv.filter(r => r.s === 409 && r.json.codigo === 'CAJA_CERRADA').length;
    assert.equal(aceptadas + rechazadas, 12, `ronda ${ronda}: ${JSON.stringify(rv.map(r => r.s))}`);
    const [[{ n, t }]] = await admin.query('SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM carpa_ventas WHERE caja_id = 1');
    assert.equal(n, aceptadas, 'toda venta aceptada está en la caja');
    assert.equal(rc.json.caja.por_medio.efectivo.ventas, aceptadas, `ronda ${ronda}: el cierre contó exactamente las ventas aceptadas`);
    assert.equal(rc.json.caja.efectivo_esperado, Number(t));
    const [[{ fuera }]] = await admin.query('SELECT COUNT(*) fuera FROM carpa_ventas WHERE caja_id IS NULL'); assert.equal(fuera, 0);
  }
});

test('anular mientras se cierra: el arqueo coincide con lo que queda', async () => {
  for (let ronda = 0; ronda < 5; ronda++) {
    await sinCajas(); fijarAR(D, '11:00'); await abrir('operativo', 'Ana', 0);
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push((await vender('operativo')).json.venta.id);
    const an = ids.map(id => call('operativo', 'POST', `/ventas/${id}/anular`, { motivo: 'x' }));
    const [ra, rc] = [await Promise.all(an), await call('admin', 'POST', '/cajas/cerrar', { efectivo_contado: 0, observacion: 'p' })];
    assert.equal(rc.s, 200);
    const [[{ vivas }]] = await admin.query('SELECT COUNT(*) vivas FROM carpa_ventas WHERE caja_id = 1 AND anulada = 0');
    // Las anulaciones que ganaron antes del cierre restan; las que llegaron después son 409 y no cambian el arqueo cerrado
    assert.equal(rc.json.caja.por_medio.efectivo.ventas, vivas, `ronda ${ronda}: ${JSON.stringify(ra.map(r => r.s))}`);
    assert.ok(ra.every(r => r.s === 200 || r.s === 403 || r.s === 409));
  }
});

test('dos cierres a la vez: uno solo cierra', async () => {
  await sinCajas(); fijarAR(D, '11:00'); await abrir('operativo', 'Ana', 0);
  const rs = await Promise.all([1, 2, 3, 4].map(() => call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 0 })));
  assert.equal(rs.filter(r => r.s === 200).length, 1, JSON.stringify(rs.map(r => r.s)));
  assert.ok(rs.filter(r => r.s !== 200).every(r => r.s === 409));
});

test('pantalla Cajas (admin): historial con filtros, detalle y permisos; el operativo solo ve la actual', async () => {
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 100); await vender('operativo', { items: [{ producto_id: 1, cantidad: 2 }] });
  await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 300 });
  fijarAR(sumarDias(D, 1), '10:00'); await abrir('admin', 'Beto', 50);
  const todas = await call('admin', 'GET', '/cajas'); assert.equal(todas.s, 200); assert.equal(todas.json.total, 2);
  assert.deepEqual(todas.json.cajas.map(c => c.nombre_apertura), ['Beto', 'Ana'], 'más nueva primero');
  assert.equal((await call('admin', 'GET', `/cajas?desde=${D}&hasta=${D}`)).json.total, 1);
  assert.equal((await call('admin', 'GET', `/cajas?desde=${sumarDias(D, 1)}`)).json.total, 1);
  assert.equal((await call('admin', 'GET', '/cajas?evento_id=1')).json.total, 2);
  assert.equal((await call('admin', 'GET', '/cajas?evento_id=99')).json.total, 0);
  const cerrada = todas.json.cajas[1];
  assert.deepEqual([cerrada.dia, cerrada.efectivo_base, cerrada.por_medio.efectivo.total, cerrada.efectivo_esperado, cerrada.efectivo_contado, cerrada.diferencia], [D, 100, 200, 300, 300, 0]);
  const det = (await call('admin', 'GET', `/cajas/${cerrada.id}`)).json;
  assert.equal(det.ventas.length, 1); assert.equal(det.ventas[0].total, 200);
  assert.equal((await call('admin', 'GET', '/cajas/9999')).s, 404);
  for (const [m, r, b] of [['GET', '/cajas'], ['GET', `/cajas/${cerrada.id}`], ['POST', `/cajas/${cerrada.id}/reabrir`, { motivo: 'x' }]])
    assert.equal((await call('operativo', m, r, b)).s, 403, `${m} ${r}`);
  assert.equal((await call('operativo', 'GET', '/cajas/actual')).s, 200);
});

// ═══ 4. Conteos del arqueo, Resumen de la caja actual y cierre de evento ═══
test('cada conteo enviado al cerrar queda registrado (usuario y hora), también los rechazados y los corregidos', async () => {
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 100);
  await vender('operativo', { items: [{ producto_id: 1, cantidad: 2 }] });            // esperado 300
  fijarAR(D, '20:00');
  const c1 = await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 290 });
  assert.equal(c1.s, 422);
  fijarAR(D, '20:05');
  const c2 = await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 290, observacion: 'x', esperado_visto: 999 });
  assert.equal(c2.s, 409);
  fijarAR(D, '20:10');
  const c3 = await call('admin', 'POST', '/cajas/cerrar', { efectivo_contado: 300 });       // lo corrigen: ahora cuenta bien
  assert.equal(c3.s, 200);
  const [filas] = await admin.query("SELECT efectivo_contado c, efectivo_esperado e, diferencia d, resultado r, usuario_id u, nombre n, DATE_FORMAT(fecha,'%H:%i') h FROM carpa_cajas_conteos ORDER BY id");
  assert.deepEqual(filas.map(f => [Number(f.c), Number(f.e), Number(f.d), f.r, f.u, f.h]),
    [[290, 300, -10, 'pide_observacion', String(OP), '20:00'], [290, 300, -10, 'esperado_cambio', String(OP), '20:05'], [300, 300, 0, 'cerro', '1', '20:10']]);
  const [[{ id }]] = await admin.query('SELECT id FROM carpa_cajas');
  const det = (await call('admin', 'GET', `/cajas/${id}`)).json;
  assert.equal(det.conteos.length, 3);
  assert.equal(det.caja.cantidad_conteos, 3);
  assert.equal(det.caja.primer_conteo.efectivo_contado, 290); assert.equal(det.caja.efectivo_contado, 300);
  assert.equal(det.caja.conteo_cambio, true, 'primero 290, final 300: se resalta');
  const lista = (await call('admin', 'GET', '/cajas')).json.cajas[0];
  assert.equal(lista.conteo_cambio, true); assert.equal(lista.primer_conteo.efectivo_contado, 290);
  assert.equal((await call('operativo', 'GET', `/cajas/${id}`)).s, 403, 'el operativo no ve los conteos');
  // un primer conteo que ya era el final: no cambió
  await abrir('operativo', 'Beto', 0); await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 0 });
  const segunda = (await call('admin', 'GET', '/cajas')).json.cajas[0];
  assert.equal(segunda.conteo_cambio, false); assert.equal(segunda.cantidad_conteos, 1);
  // los conteos son permanentes: reabrir y volver a cerrar suma conteos y no borra los anteriores
  await call('admin', 'POST', `/cajas/${id}/reabrir`, { motivo: 'x' });
  await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 300 });
  assert.equal((await call('admin', 'GET', `/cajas/${id}`)).json.conteos.length, 4);
});

test('Resumen del operativo = caja actual (también pasada la medianoche), sin efectivo esperado ni desglose por medio de pago', async () => {
  await sembrar({ cajaDesde: `${AYER} 22:00:00` });
  await admin.query("INSERT INTO carpa_ventas (clave_cliente, evento_id, caja_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?,?)", [rnd(), 1, 2, 77, 'debito', String(OP), `${AYER} 23:50:00`]);
  fijarAR(D, '00:30');
  const op = await call('operativo', 'GET', '/resumen');
  assert.equal(op.s, 200);
  assert.equal(op.json.resumen.total_general, 60 + 77, 'incluye lo de antes de la medianoche: es la caja actual, no el día');
  assert.equal(op.json.resumen.total_ventas, 4);
  assert.deepEqual(op.json.resumen.por_dia.map(d => d.fecha), [AYER, D]);
  const crudo = JSON.stringify(op.json);
  for (const k of ['por_medio_pago', 'esperado', 'efectivo_base', 'retiros']) assert.ok(!crudo.includes(k), `el operativo no debe recibir "${k}"`);
  assert.equal(op.json.caja.id, 2);
  assert.equal((await call('operativo', 'GET', `/resumen?fecha_desde=${AYER}`)).s, 403);
  assert.equal((await call('operativo', 'GET', '/resumen?evento_id=2')).s, 403);
  const ad = await call('admin', 'GET', '/resumen');
  assert.equal(ad.json.resumen.total_general, 1060 + 77); assert.ok(ad.json.resumen.por_medio_pago.length > 0, 'el admin sí ve el desglose');
  // sin caja abierta no hay nada que resumir
  await admin.query("UPDATE carpa_cajas SET estado='cerrada' WHERE id = 2");
  const sin = await call('operativo', 'GET', '/resumen');
  assert.equal(sin.s, 200); assert.equal(sin.json.resumen, null); assert.equal(sin.json.sin_caja, true);
});

test('no se puede cerrar un evento con una caja abierta (backend); sí cuando se cierra la caja', async () => {
  await sinCajas(); fijarAR(D, '10:00');
  assert.equal((await call('admin', 'PATCH', '/eventos/1', { activo: false })).s, 200, 'sin caja abierta se puede'); // evento 1 queda cerrado
  await sinCajas(); fijarAR(D, '10:00'); await abrir('operativo', 'Ana', 0);
  const r = await call('admin', 'PATCH', '/eventos/1', { activo: false });
  assert.equal(r.s, 409); assert.equal(r.json.codigo, 'CAJA_ABIERTA'); assert.ok(/caja abierta/.test(r.json.error) && r.json.error.includes('Ana'));
  const [[{ activo }]] = await admin.query('SELECT activo FROM carpa_eventos WHERE id = 1'); assert.equal(activo, 1, 'el evento sigue activo');
  assert.equal((await call('operativo', 'PATCH', '/eventos/1', { activo: false })).s, 403, 'el operativo ni siquiera llega al chequeo');
  assert.equal((await call('admin', 'PATCH', '/eventos/1', { nombre: 'Renombrado' })).s, 200, 'editar sin cerrar sigue andando con caja abierta');
  await call('operativo', 'POST', '/cajas/cerrar', { efectivo_contado: 0 });
  assert.equal((await call('admin', 'PATCH', '/eventos/1', { activo: false })).s, 200, 'con la caja cerrada, sí');
  assert.equal((await abrir('admin', 'Beto', 0)).s, 400, 'sin evento activo no se abre caja');
});

test('abrir caja y cerrar el evento a la vez: nunca queda una caja abierta en un evento cerrado', async () => {
  for (let ronda = 0; ronda < 8; ronda++) {
    await sinCajas(); fijarAR(D, '10:00');
    const rs = await Promise.all([abrir('operativo', 'Ana', 0), call('admin', 'PATCH', '/eventos/1', { activo: false }), abrir('admin', 'Beto', 0)]);
    const [[{ n }]] = await admin.query("SELECT COUNT(*) n FROM carpa_cajas c JOIN carpa_eventos e ON e.id = c.evento_id WHERE c.estado='abierta' AND e.activo = 0");
    assert.equal(n, 0, `ronda ${ronda}: ${JSON.stringify(rs.map(r => r.s))}`);
    assert.ok(rs.every(r => r.s < 500));
  }
});
