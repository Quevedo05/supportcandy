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
const DDL = [
  `CREATE TABLE carpa_eventos (id INT AUTO_INCREMENT PRIMARY KEY, nombre VARCHAR(120) NOT NULL, lugar VARCHAR(120) NULL, fecha_inicio DATE NOT NULL, fecha_fin DATE NULL, activo TINYINT(1) NOT NULL DEFAULT 1)`,
  `CREATE TABLE carpa_productos (id INT AUTO_INCREMENT PRIMARY KEY, nombre VARCHAR(150) NOT NULL UNIQUE, categoria VARCHAR(80) NULL, unidad VARCHAR(30) NOT NULL DEFAULT 'unidad', precio DECIMAL(12,2) NOT NULL, stock_minimo INT NOT NULL DEFAULT 0, activo TINYINT(1) NOT NULL DEFAULT 1, creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, codigo_barras VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL, UNIQUE KEY uq_cb (codigo_barras))`,
  `CREATE TABLE carpa_ventas (id INT AUTO_INCREMENT PRIMARY KEY, clave_cliente CHAR(36) NOT NULL UNIQUE, evento_id INT NOT NULL, total DECIMAL(12,2) NOT NULL, medio_pago ENUM('efectivo','transferencia_qr','debito','credito') NOT NULL, usuario_id VARCHAR(36) NOT NULL, fecha DATETIME NOT NULL, creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, anulada TINYINT(1) NOT NULL DEFAULT 0, anulada_por VARCHAR(36) NULL, anulada_en DATETIME NULL, motivo_anulacion VARCHAR(255) NULL, FOREIGN KEY (evento_id) REFERENCES carpa_eventos(id))`,
  `CREATE TABLE carpa_movimientos (id INT AUTO_INCREMENT PRIMARY KEY, evento_id INT NOT NULL, producto_id INT NOT NULL, venta_id INT NULL, tipo ENUM('carga_inicial','reposicion','venta','merma','ajuste') NOT NULL, cantidad INT NOT NULL, precio_unitario DECIMAL(12,2) NULL, observacion VARCHAR(255) NULL, usuario_id VARCHAR(36) NOT NULL, fecha DATETIME NOT NULL, creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, anulado TINYINT(1) NOT NULL DEFAULT 0, anulado_por VARCHAR(36) NULL, anulado_en DATETIME NULL, FOREIGN KEY (evento_id) REFERENCES carpa_eventos(id), FOREIGN KEY (producto_id) REFERENCES carpa_productos(id), FOREIGN KEY (venta_id) REFERENCES carpa_ventas(id))`,
];
const OP = 10, OTRO = 99;

test.before(async () => {
  admin = await mysql.createConnection({ host: process.env.DB_HOST, port: +process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
  await admin.query(`DROP DATABASE IF EXISTS ${process.env.DB_NAME}`);
  await admin.query(`CREATE DATABASE ${process.env.DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query(`USE ${process.env.DB_NAME}`);
  for (const q of DDL) await admin.query(q);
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
async function sembrar() {
  await admin.query('SET FOREIGN_KEY_CHECKS=0');
  for (const t of ['carpa_movimientos', 'carpa_ventas', 'carpa_productos', 'carpa_eventos']) await admin.query(`TRUNCATE ${t}`);
  await admin.query('SET FOREIGN_KEY_CHECKS=1');
  await admin.query('INSERT INTO carpa_eventos (nombre, fecha_inicio, activo) VALUES (?,?,1)', ['Feria', INICIO]);
  await admin.query("INSERT INTO carpa_productos (nombre, precio, stock_minimo) VALUES ('Pan', 100, 0), ('Vino', 500, 0)");
  await admin.query(`INSERT INTO carpa_movimientos (evento_id, producto_id, tipo, cantidad, usuario_id, fecha) VALUES (1,1,'carga_inicial',1000,'1',?),(1,2,'carga_inicial',1000,'1',?)`, [`${INICIO} 08:00:00`, `${INICIO} 08:00:00`]);
  const ids = {};
  async function venta(clave, usuario, fecha, total) {
    const [r] = await admin.query(`INSERT INTO carpa_ventas (clave_cliente, evento_id, total, medio_pago, usuario_id, fecha) VALUES (?,?,?,?,?,?)`, [crypto.randomUUID(), 1, total, 'efectivo', String(usuario), fecha]);
    await admin.query(`INSERT INTO carpa_movimientos (evento_id, producto_id, venta_id, tipo, cantidad, precio_unitario, usuario_id, fecha) VALUES (1,1,?,'venta',-1,?,?,?)`, [r.insertId, total, String(usuario), fecha]);
    ids[clave] = r.insertId;
  }
  await venta('ayerTarde', OP, `${AYER} 23:50:00`, 1000);     // propia, AYER (a 10 min de medianoche)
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

    await t.test('resumen: el operativo siempre ve solo hoy (60 = 10+20+30); ayer 403; admin ve ambos días', async () => {
      const op = await call('operativo', 'GET', '/resumen');
      assert.equal(op.s, 200);
      assert.equal(op.json.resumen.total_general, 60, et('total de hoy'));
      assert.deepEqual(op.json.resumen.por_dia.map(d => d.fecha), [D]);
      assert.equal((await call('operativo', 'GET', `/resumen?fecha_desde=${D}&fecha_hasta=${D}`)).json.resumen.total_general, 60);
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
      assert.equal((await call('admin', 'POST', `/ventas/${ids.ayerTarde}/anular`, { motivo: 'x' })).s, 200);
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
      assert.equal((await call('operativo', 'POST', '/ventas', venta({ fecha: `${sumarDias(D, 1)}T00:00` }))).s, 403, et('mañana'));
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
  ['anular venta propia de hoy', 'POST', `/ventas/${ids.hoyPropia2}/anular`, { motivo: 'error' }, true],
  ['anular venta ajena de hoy', 'POST', `/ventas/${ids.hoyAjena}/anular`, { motivo: 'error' }, false],
  ['anular venta propia de ayer', 'POST', `/ventas/${ids.ayerTarde}/anular`, { motivo: 'error' }, false],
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
    for (const [desc, m, ruta, body, opOk] of CASOS(ids)) {
      await t.test(`${desc} · ${m} ${ruta.split('?')[0]}`, async () => {
        const { s, json } = await call(rol, m, ruta, body);
        if (rol === 'operativo') {
          if (opOk) assert.ok(s >= 200 && s < 300, `esperaba 2xx, llegó ${s} ${JSON.stringify(json)}`);
          else { assert.equal(s, 403); assert.equal(json.codigo, 'PERMISO_INSUFICIENTE'); }
        } else {
          assert.notEqual(s, 403, `recibió 403: ${JSON.stringify(json)}`);
          assert.ok(s < 500, `recibió ${s} ${JSON.stringify(json)}`);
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
  assert.equal(op.ventas_crear, true); assert.equal(op.ventas_hora_anterior_hoy, true); assert.equal(op.ventas_fecha_anterior, false);
  assert.equal(op.productos_crear, false); assert.equal(op.exportar, false);
  assert.ok(Object.values(ad).every(Boolean));
});
