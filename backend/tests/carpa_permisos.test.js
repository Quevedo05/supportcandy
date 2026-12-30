'use strict';
// Prueba de permisos de Carpa: levanta el router REAL con JWT reales y un pool de MySQL simulado
// (no hay base de datos). Verifica que cada endpoint responda 403 al operativo cuando corresponde y
// que admin/dev pasen. Correr:  node --test backend/tests/
process.env.JWT_SECRET = 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const http = require('http');
const jwt = require('jsonwebtoken');
const express = require('express');
const { paredAR } = (() => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return { paredAR: (d) => { const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`; } };
})();
const HOY = paredAR(new Date()).slice(0, 10);
const AYER = paredAR(new Date(Date.now() - 36 * 3600e3)).slice(0, 10);

// ── pool simulado ──
const log = [];            // consultas que modifican datos
const ventas = {
  1: { id: 1, usuario_id: 10, evento_id: 1, dia: HOY, anulada: 0 },   // propia de hoy
  2: { id: 2, usuario_id: 99, evento_id: 1, dia: HOY, anulada: 0 },   // ajena de hoy
  3: { id: 3, usuario_id: 10, evento_id: 1, dia: AYER, anulada: 0 },  // propia de ayer
};
const ev1 = { id: 1, nombre: 'Feria', lugar: null, fecha_inicio: new Date('2020-01-01T00:00:00Z'), fecha_fin: null, activo: 1 };
const ev2 = { id: 2, nombre: 'Vieja', lugar: null, fecha_inicio: new Date('2019-01-01T00:00:00Z'), fecha_fin: new Date('2019-01-02T00:00:00Z'), activo: 0 };
function respuesta(sql, params) {
  if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) { log.push(sql.slice(0, 40)); return [{ insertId: 1, affectedRows: 1 }]; }
  if (/FROM carpa_eventos WHERE activo = 1/i.test(sql)) return [[ev1]];
  if (/SELECT \* FROM carpa_eventos WHERE id = \?/i.test(sql)) return [[Number(params[0]) === 2 ? ev2 : ev1]];
  if (/SELECT id, nombre, activo FROM carpa_eventos/i.test(sql)) return [[ev1]];
  if (/SELECT \* FROM carpa_eventos/i.test(sql)) return [/WHERE activo = 1/.test(sql) ? [ev1] : [ev1, ev2]];
  if (/FROM carpa_ventas v JOIN carpa_eventos e/i.test(sql)) { const v = ventas[params[0]]; return [v ? [{ ...v, activo: v.evento_id === 1 ? 1 : 0 }] : []]; }
  if (/FROM carpa_ventas WHERE id = \? FOR UPDATE/i.test(sql)) { const v = ventas[params[0]]; return [v ? [v] : []]; }
  if (/SELECT \* FROM carpa_ventas WHERE id = \?/i.test(sql)) return [[{ ...ventas[1], total: 100, fecha: new Date(), evento_id: 1 }]];
  if (/clave_cliente = \?/i.test(sql)) return [[]];
  if (/FROM carpa_productos WHERE id IN/i.test(sql)) return [[{ id: 1, nombre: 'Pan', precio: 100, activo: 1 }]];
  if (/FROM carpa_productos WHERE id = \?/i.test(sql)) return [[{ id: 1, nombre: 'Pan', precio: 100, activo: 1, codigo_barras: null }]];
  if (/SELECT \* FROM carpa_movimientos WHERE id = \?/i.test(sql)) return [[{ id: 5, evento_id: 1, producto_id: 1, cantidad: -1, anulado: 0, venta_id: null }]];
  if (/COUNT\(\*\) AS n\b/i.test(sql)) return [[{ n: 0 }]];
  if (/COUNT\(\*\) AS total/i.test(sql)) return [[{ total: 0 }]];
  if (/AS stock/i.test(sql)) return [[{ stock: 100 }]];
  if (/total_general/i.test(sql)) return [[{ total_general: 0, total_ventas: 0 }]];
  return [[]];
}
const conn = {
  query: async (sql, p) => respuesta(sql, p), beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {},
};
const pool = { query: async (sql, p) => respuesta(sql, p), getConnection: async () => conn };
const connPath = require.resolve(path.join(__dirname, '../db/connection'));
require.cache[connPath] = { id: connPath, filename: connPath, loaded: true, exports: { pool, testConnection: async () => {} } };

const router = require('../routes/carpa');
const app = express(); app.use(express.json()); app.use('/api/carpa', router);
let base; let server;
test.before(async () => { server = http.createServer(app); await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}/api/carpa`; });
test.after(() => server.close());

const tok = (rol, usuarioId = 10) => jwt.sign({ usuarioId, nombre: rol, email: `${rol}@x`, rol, modulo: 'carpa' }, process.env.JWT_SECRET, { algorithm: 'HS256' });
const T = { operativo: tok('operativo'), admin: tok('admin', 1), dev: tok('dev', 2) };
async function call(rol, metodo, ruta, body) {
  const r = await fetch(base + ruta, { method: metodo, headers: { Authorization: `Bearer ${T[rol]}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.status;
}
const UUID = () => require('crypto').randomUUID();
const venta = (extra = {}) => ({ clave_cliente: UUID(), medio_pago: 'efectivo', items: [{ producto_id: 1, cantidad: 1 }], ...extra });

// [descripción, método, ruta, body, ¿operativo permitido?]
const CASOS = [
  ['ping',                         'GET',   '/ping', null, true],
  ['permisos',                     'GET',   '/permisos', null, true],
  ['ver eventos (activo)',         'GET',   '/eventos', null, true],
  ['crear evento',                 'POST',  '/eventos', { nombre: 'X', fecha_inicio: '2030-01-01' }, false],
  ['editar/cerrar evento',         'PATCH', '/eventos/1', { nombre: 'Y' }, false],
  ['ver productos y stock',        'GET',   '/productos', null, true],
  ['crear producto',               'POST',  '/productos', { nombre: 'N', precio: 10 }, false],
  ['editar producto / precio',     'PATCH', '/productos/1', { precio: 999 }, false],
  ['eliminar (desactivar) producto','PATCH','/productos/1', { activo: 0 }, false],
  ['importar validar',             'POST',  '/productos/importar/validar', { productos: [{ nombre: 'a' }] }, false],
  ['importar',                     'POST',  '/productos/importar', { productos: [{ nombre: 'a' }] }, false],
  ['movimientos de hoy',           'GET',   '/movimientos', null, true],
  ['movimientos de otra fecha',    'GET',   `/movimientos?fecha_desde=${AYER}`, null, false],
  ['movimientos de otro evento',   'GET',   '/movimientos?evento_id=2', null, false],
  ['merma',                        'POST',  '/movimientos', { producto_id: 1, tipo: 'merma', cantidad: 1, observacion: 'roto' }, true],
  ['ajuste',                       'POST',  '/movimientos', { producto_id: 1, tipo: 'ajuste', cantidad: 1, signo: '+', observacion: 'x' }, false],
  ['movimiento sin tipo',          'POST',  '/movimientos', { producto_id: 1, cantidad: 1 }, 'n/a'],
  ['reposición',                   'POST',  '/movimientos/lote', { tipo: 'reposicion', items: [{ producto_id: 1, cantidad: 2 }] }, true],
  ['carga inicial',                'POST',  '/movimientos/lote', { tipo: 'carga_inicial', items: [{ producto_id: 1, cantidad: 2 }] }, false],
  ['anular movimiento',            'POST',  '/movimientos/5/anular', { motivo: 'x' }, false],
  ['listar ventas (hoy)',          'GET',   '/ventas?limit=10', null, true],
  ['listar ventas de otro evento', 'GET',   '/ventas?evento_id=2', null, false],
  ['reimprimir venta de hoy',      'GET',   '/ventas/1', null, true],
  ['reimprimir venta de ayer',     'GET',   '/ventas/3', null, false],
  ['vender',                       'POST',  '/ventas', venta(), true],
  ['vender con fecha de hoy',      'POST',  '/ventas', venta({ fecha: `${HOY}T00:00` }), true],
  ['vender con fecha anterior',    'POST',  '/ventas', venta({ fecha: `${AYER}T10:00` }), false],
  ['anular venta propia de hoy',   'POST',  '/ventas/1/anular', { motivo: 'error' }, true],
  ['anular venta ajena de hoy',    'POST',  '/ventas/2/anular', { motivo: 'error' }, false],
  ['anular venta propia de ayer',  'POST',  '/ventas/3/anular', { motivo: 'error' }, false],
  ['anular sin motivo (propia)',   'POST',  '/ventas/1/anular', {}, 'n/a'],
  ['resumen de hoy',               'GET',   '/resumen', null, true],
  ['resumen de hoy explícito',     'GET',   `/resumen?fecha_desde=${HOY}&fecha_hasta=${HOY}`, null, true],
  ['resumen de otra fecha',        'GET',   `/resumen?fecha_desde=${AYER}&fecha_hasta=${HOY}`, null, false],
  ['resumen de otro evento',       'GET',   '/resumen?evento_id=2', null, false],
];

for (const [desc, m, ruta, body, opOk] of CASOS) {
  test(`operativo · ${desc} · ${m} ${ruta.split('?')[0]}`, async () => {
    const s = await call('operativo', m, ruta, body);
    if (opOk === 'n/a') return assert.notEqual(s, 403, `status ${s}`);   // error de validación, no de permiso
    if (opOk) assert.ok(s >= 200 && s < 300, `esperaba 2xx, llegó ${s}`);
    else assert.equal(s, 403);
  });
  test(`admin    · ${desc} · ${m} ${ruta.split('?')[0]}`, async () => {
    const s = await call('admin', m, ruta, body);
    assert.notEqual(s, 403, `admin recibió 403`);
    assert.ok(s < 500, `admin recibió ${s}`);
  });
}

test('dev conserva todo (muestra: productos, importar, anular ajena, resumen de otra fecha)', async () => {
  for (const [m, r, b] of [['POST', '/productos', { nombre: 'N', precio: 1 }], ['POST', '/productos/importar/validar', { productos: [{ nombre: 'a' }] }],
    ['POST', '/ventas/2/anular', { motivo: 'x' }], ['GET', `/resumen?fecha_desde=${AYER}`, null], ['POST', '/eventos', { nombre: 'Z', fecha_inicio: '2030-01-01' }]])
    assert.notEqual(await call('dev', m, r, b), 403, `${m} ${r}`);
});

test('el resumen del operativo siempre se limita a hoy, aunque no pida fechas', async () => {
  const filtros = [];
  const orig = pool.query; pool.query = async (sql, p) => { if (/total_general/.test(sql)) filtros.push(p); return orig(sql, p); };
  await call('operativo', 'GET', '/resumen');
  pool.query = orig;
  assert.deepEqual(filtros[0].slice(1), [HOY, HOY]);
});

test('sin token → 401; rol desconocido en el módulo recibe permisos de operativo', async () => {
  assert.equal((await fetch(base + '/productos')).status, 401);
  T.contribuidor = tok('contribuidor');
  assert.equal(await call('contribuidor', 'POST', '/productos', { nombre: 'a' }), 403);
});

test('GET /permisos: operativo y admin', async () => {
  const get = async (rol) => (await (await fetch(base + '/permisos', { headers: { Authorization: `Bearer ${T[rol]}` } })).json()).permisos;
  const op = await get('operativo'), ad = await get('admin');
  assert.equal(op.ventas_crear, true); assert.equal(op.productos_crear, false); assert.equal(op.exportar, false);
  assert.ok(Object.values(ad).every(Boolean));
});
