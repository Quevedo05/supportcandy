require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const { testConnection } = require('./db/connection');

const authRoutes = require('./routes/auth');
const usuariosRoutes = require('./routes/usuarios');
const ticketsRoutes = require('./routes/tickets');
const formulariosRoutes = require('./routes/formularios');
const saveanRoutes = require('./routes/savean');
const saveanEntradaRoutes = require('./routes/savean-entrada');
const saveanPuntoControlRoutes = require('./routes/savean-punto-control');
const saveanSolicitudesRoutes  = require('./routes/savean-solicitudes');
const comiteRoutes = require('./routes/comite');
const reportesRoutes = require('./routes/reportes');
const configRoutes = require('./routes/config');
const feedbackRoutes = require('./routes/feedback');
const sistemaRoutes = require('./routes/sistema');
const externalApiRoutes = require('./routes/external-api');
const creditosRoutes = require('./routes/creditos');
const adminRevisoresRoutes = require('./routes/admin-revisores');
const revisorRoutes = require('./routes/revisor');
const carpaRoutes = require('./routes/carpa');

const app = express();
const PORT = parseInt(process.env.PORT || '4000', 10);

// Confiar en el primer proxy (nginx) para que express-rate-limit use la IP real del cliente
app.set('trust proxy', 1);

// ─── HTTPS redirect (producción) ─────────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    if (req.headers['x-forwarded-proto'] !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });
}

// ─── Helmet (HTTP security headers) ──────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

// ─── CORS ────────────────────────────────────────────────────────────────────
// CORS_ORIGIN is a comma-separated list of allowed origins
const allowedOrigins = [
  ...(process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean),
  'http://localhost:5173',
  'http://localhost:4173',
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (Postman, curl, mobile apps)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Key'],
    credentials: true,
  })
);

// ─── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: false, limit: '50mb' }));

// ─── Health check ─────────────────────────────────────────────────────────────
// 'migraciones' vale 'omitidas' si esta instancia arrancó sin poder migrar (ver start()).
let migracionesOmitidas = false;
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', migraciones: migracionesOmitidas ? 'omitidas' : 'ok', timestamp: new Date().toISOString() });
});

// ─── Static: comprobantes de pago ─────────────────────────────────────────────
// Los archivos tienen nombres con UUID+timestamp — no son adivinables
app.use('/api/uploads/comprobantes', express.static(path.join(__dirname, 'uploads', 'comprobantes')));

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/formularios', formulariosRoutes);
app.use('/api/savean', saveanRoutes);
app.use('/api/savean/entrada', saveanEntradaRoutes);
app.use('/api/savean/punto-control', saveanPuntoControlRoutes);
app.use('/api/savean/solicitudes',   saveanSolicitudesRoutes);
app.use('/api/comite', comiteRoutes);
app.use('/api/reportes', reportesRoutes);
app.use('/api/config', configRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/sistema', sistemaRoutes);
app.use('/api/external', externalApiRoutes);
app.use('/api/creditos', creditosRoutes);
app.use('/api/admin/revisores', adminRevisoresRoutes);
app.use('/api/revisor', revisorRoutes);
app.use('/api/carpa', carpaRoutes);

// ─── 404 ─────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ─── Global error handler ─────────────────────────────────────────────────────
// 4-parameter signature is required by Express to recognise this as an error handler
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({ error: 'El archivo adjunto es demasiado grande. Máximo permitido: 50 MB por solicitud.' });
  }
  if (err.message && err.message.startsWith('CORS:')) {
    return res.status(403).json({ error: 'Origen no permitido.' });
  }
  console.error('[UNHANDLED ERROR]', err.message);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// ─── Módulo Carpa: tablas ────────────────────────────────────────────────────
// Aislado de runMigrations(): si falla, se registra y el resto del sistema
// (tickets, SAVEAN) arranca igual.
async function runCarpaMigrations() {
  const { pool } = require('./db/connection');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_eventos (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      nombre       VARCHAR(120) NOT NULL,
      lugar        VARCHAR(120) NULL,
      fecha_inicio DATE         NOT NULL,
      fecha_fin    DATE         NULL,
      activo       TINYINT(1)   NOT NULL DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_productos (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      nombre       VARCHAR(150) NOT NULL UNIQUE,
      categoria    VARCHAR(80)  NULL,
      unidad       VARCHAR(30)  NOT NULL DEFAULT 'unidad',
      precio       DECIMAL(12,2) NOT NULL,
      stock_minimo INT          NOT NULL DEFAULT 0,
      activo       TINYINT(1)   NOT NULL DEFAULT 1,
      creado_en    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      codigo_barras VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
      UNIQUE KEY uq_carpa_productos_codigo_barras (codigo_barras)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // La tabla ya existe en producción sin codigo_barras: se agrega consultando information_schema
  // (MySQL 8 no tiene ADD COLUMN IF NOT EXISTS). Repetible; corre dentro del GET_LOCK de las migraciones.
  const [[colCb]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'carpa_productos' AND COLUMN_NAME = 'codigo_barras'`);
  if (Number(colCb.n) === 0) {
    await pool.query(`ALTER TABLE carpa_productos ADD COLUMN codigo_barras VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL`);
    console.log('✓ carpa_productos.codigo_barras agregada');
  }
  const [[idxCb]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'carpa_productos' AND INDEX_NAME = 'uq_carpa_productos_codigo_barras'`);
  if (Number(idxCb.n) === 0) {
    await pool.query(`ALTER TABLE carpa_productos ADD UNIQUE KEY uq_carpa_productos_codigo_barras (codigo_barras)`);
    console.log('✓ índice único de codigo_barras agregado');
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_ventas (
      id               INT AUTO_INCREMENT PRIMARY KEY,
      clave_cliente    CHAR(36)      NOT NULL UNIQUE,
      evento_id        INT           NOT NULL,
      total            DECIMAL(12,2) NOT NULL,
      medio_pago       ENUM('efectivo','transferencia_qr','debito','credito') NOT NULL,
      usuario_id       VARCHAR(36)   NOT NULL,
      fecha            DATETIME      NOT NULL,
      creado_en        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      anulada          TINYINT(1)    NOT NULL DEFAULT 0,
      anulada_por      VARCHAR(36)   NULL,
      anulada_en       DATETIME      NULL,
      motivo_anulacion VARCHAR(255)  NULL,
      FOREIGN KEY (evento_id) REFERENCES carpa_eventos(id),
      INDEX idx_cv_evento_fecha (evento_id, fecha)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_movimientos (
      id              INT AUTO_INCREMENT PRIMARY KEY,
      evento_id       INT           NOT NULL,
      producto_id     INT           NOT NULL,
      venta_id        INT           NULL,
      tipo            ENUM('carga_inicial','reposicion','venta','merma','ajuste') NOT NULL,
      cantidad        INT           NOT NULL,
      precio_unitario DECIMAL(12,2) NULL,
      observacion     VARCHAR(255)  NULL,
      usuario_id      VARCHAR(36)   NOT NULL,
      fecha           DATETIME      NOT NULL,
      creado_en       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      anulado         TINYINT(1)    NOT NULL DEFAULT 0,
      anulado_por     VARCHAR(36)   NULL,
      anulado_en      DATETIME      NULL,
      FOREIGN KEY (evento_id)   REFERENCES carpa_eventos(id),
      FOREIGN KEY (producto_id) REFERENCES carpa_productos(id),
      FOREIGN KEY (venta_id)    REFERENCES carpa_ventas(id),
      INDEX idx_cm_evento_prod (evento_id, producto_id, anulado)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  console.log('✓ Tablas carpa listas');
}

// ─── Auto-migration: etapas_ticket + config_sistema ──────────────────────────
async function runMigrations() {
  const { pool } = require('./db/connection');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS etapas_ticket (
      id         INT AUTO_INCREMENT PRIMARY KEY,
      nombre     VARCHAR(100) NOT NULL,
      orden      INT          NOT NULL DEFAULT 0,
      color      VARCHAR(7)   NOT NULL DEFAULT '#6B7280',
      bg_color   VARCHAR(7)   NOT NULL DEFAULT '#F9FAFB',
      es_cierre  TINYINT(1)   NOT NULL DEFAULT 0,
      activa     TINYINT(1)   NOT NULL DEFAULT 1,
      creado_en  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_etapa_nombre (nombre)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS config_sistema (
      clave       VARCHAR(100) NOT NULL,
      valor       TEXT,
      descripcion VARCHAR(255),
      PRIMARY KEY (clave)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const etapas = [
    ['Solicitud inicial',            1,  '#F97316', '#FFF7ED', 0],
    ['Revisión de documentación',    2,  '#EAB308', '#FEFCE8', 0],
    ['Documentación observada',      3,  '#EF4444', '#FEF2F2', 0],
    ['Veraz',                        4,  '#06B6D4', '#ECFEFF', 0],
    ['Externo/ Comite de selección', 5,  '#F97316', '#FFF7ED', 0],
    ['Comité de análisis',           6,  '#8B5CF6', '#F5F3FF', 0],
    ['Contrato',                     7,  '#6366F1', '#EEF2FF', 0],
    ['Simulador',                    8,  '#3B82F6', '#EFF6FF', 0],
    ['Firma de contrato',            9,  '#EC4899', '#FDF2F8', 0],
    ['Certificación de firma',       10, '#D946EF', '#FDF4FF', 0],
    ['Transferencia',                11, '#22C55E', '#F0FDF4', 0],
    ['Seguimiento de verificable',   12, '#14B8A6', '#F0FDFA', 0],
    ['Seguimiento de cobranzas',     13, '#F59E0B', '#FFFBEB', 0],
    ['Sin fondo',                    14, '#EF4444', '#FEF2F2', 0],
    ['Cerrado',                      15, '#6B7280', '#F9FAFB', 1],
  ];

  for (const [nombre, orden, color, bg_color, es_cierre] of etapas) {
    await pool.query(
      'INSERT IGNORE INTO etapas_ticket (nombre, orden, color, bg_color, es_cierre) VALUES (?, ?, ?, ?, ?)',
      [nombre, orden, color, bg_color, es_cierre]
    );
  }

  console.log('✓ Migración etapas_ticket completada');

  // Fix: usuarios con rol de savean que quedaron con modulo incorrecto
  await pool.query(`
    UPDATE usuarios
    SET modulo = 'savean'
    WHERE rol IN ('inspector', 'sanidad', 'punto_control')
      AND (modulo IS NULL OR modulo != 'savean')
  `);
  console.log('✓ Fix módulos usuarios SAVEAN completado');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS transportes_carnicos (
      id                VARCHAR(36)   NOT NULL,
      numero            VARCHAR(30)   NULL,
      barrera_id        VARCHAR(36)   NOT NULL,
      barrera_nombre    VARCHAR(100)  NOT NULL DEFAULT '',
      inspector_id      VARCHAR(36)   NOT NULL,
      inspector_nombre  VARCHAR(100)  NOT NULL DEFAULT '',
      fecha_cruce       DATETIME      NOT NULL,
      patente           VARCHAR(20)   NULL,
      empresa_origen    VARCHAR(150)  NULL,
      senasa_numero     VARCHAR(50)   NULL,
      telefono_chofer   VARCHAR(30)   NULL,
      tipo_carga_detalle VARCHAR(200) NULL,
      destino_comercial VARCHAR(200)  NULL,
      destino_tipo      VARCHAR(100)  NULL,
      estado            ENUM('en_transito','recibido','no_recibido','alerta') NOT NULL DEFAULT 'en_transito',
      fecha_recepcion   DATETIME      NULL,
      observaciones     TEXT          NULL,
      ingreso_id        VARCHAR(36)   NULL,
      creado_en         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_tc_numero (numero),
      KEY idx_tc_estado (estado),
      KEY idx_tc_barrera (barrera_id),
      KEY idx_tc_fecha (fecha_cruce)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('✓ Tabla transportes_carnicos lista');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS feedback (
      id              VARCHAR(36)   NOT NULL PRIMARY KEY,
      tipo            ENUM('problema','sugerencia') NOT NULL,
      mensaje         TEXT          NOT NULL,
      usuario_id      VARCHAR(36)   NOT NULL,
      usuario_nombre  VARCHAR(200)  NOT NULL,
      usuario_email   VARCHAR(200)  NOT NULL,
      usuario_rol     VARCHAR(50)   NOT NULL,
      usuario_modulo  VARCHAR(50)   NOT NULL,
      leido           TINYINT(1)    NOT NULL DEFAULT 0,
      creado_en       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('✓ Tabla feedback lista');

  // Migración: columna origen en tickets (integración con socios externos)
  try {
    await pool.query(`ALTER TABLE tickets ADD COLUMN origen VARCHAR(50) NULL AFTER codigo_externo`);
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') throw err;
  }
  // Migración: columna datos_externos en tickets (datos estructurados de formularios externos)
  try {
    await pool.query(`ALTER TABLE tickets ADD COLUMN datos_externos MEDIUMTEXT NULL AFTER origen`);
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') throw err;
  }
  console.log('✓ Columnas origen y datos_externos en tickets listas');

  // Migración: agregar visor_rivadavia al ENUM rol de usuarios
  try {
    await pool.query(`
      ALTER TABLE usuarios MODIFY COLUMN rol
        ENUM('admin','contribuidor','inspector','supervisor','operativo','sanidad','punto_control','dev','visor_rivadavia')
        NOT NULL DEFAULT 'contribuidor'
    `);
    console.log('✓ ENUM rol usuarios actualizado con visor_rivadavia');
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') console.error('⚠ No se pudo actualizar ENUM rol:', err.message);
  }

  // Migración: columna pago_comprobante_url en ingresos_savean
  try {
    await pool.query(`ALTER TABLE ingresos_savean ADD COLUMN pago_comprobante_url VARCHAR(255) NULL`);
    console.log('✓ Columna pago_comprobante_url en ingresos_savean lista');
  } catch (err) {
    // ER_DUP_FIELDNAME (1060) = columna ya existe, ignorar
    if (err.code !== 'ER_DUP_FIELDNAME') console.error('⚠ No se pudo agregar pago_comprobante_url:', err.message);
  }

  // Tabla créditos publicados (portal de créditos)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS creditos_publicados (
      id          VARCHAR(36)   NOT NULL PRIMARY KEY,
      nombre      VARCHAR(255)  NOT NULL,
      descripcion TEXT          NULL,
      monto       VARCHAR(100)  NULL,
      condiciones VARCHAR(255)  NULL,
      url_externa VARCHAR(500)  NOT NULL,
      activo      TINYINT(1)    NOT NULL DEFAULT 0,
      orden       INT           NOT NULL DEFAULT 0,
      creado_en   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('✓ Tabla creditos_publicados lista');

  // Tabla revisores externos
  await pool.query(`
    CREATE TABLE IF NOT EXISTS usuarios_revisores (
      id            VARCHAR(36)   NOT NULL PRIMARY KEY,
      nombre        VARCHAR(255)  NOT NULL,
      email         VARCHAR(255)  NOT NULL,
      password_hash VARCHAR(255)  NOT NULL,
      activo        TINYINT(1)    NOT NULL DEFAULT 1,
      programas     JSON          NOT NULL,
      visibilidad   ENUM('desde_inicio','desde_estado') NOT NULL DEFAULT 'desde_inicio',
      estado_minimo VARCHAR(100)  NULL,
      creado_en     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_revisor_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('✓ Tabla usuarios_revisores lista');

  // Tabla decisiones de revisores
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ticket_revisiones (
      id          VARCHAR(36)   NOT NULL PRIMARY KEY,
      ticket_id   VARCHAR(36)   NOT NULL,
      revisor_id  VARCHAR(36)   NOT NULL,
      decision    ENUM('aprobado','rechazado') NOT NULL,
      observacion TEXT          NULL,
      fecha       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_ticket_revisor (ticket_id, revisor_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('✓ Tabla ticket_revisiones lista');

  try {
    await runCarpaMigrations();
  } catch (err) {
    console.error('⚠ Falló la creación de tablas de carpa (el resto del sistema sigue):', err.message);
  }
}

// ─── Startup ──────────────────────────────────────────────────────────────────
// Con PM2 en cluster varias instancias arrancan a la vez y ejecutan las mismas
// migraciones (ALTER TABLE, CREATE TABLE con FK). En paralelo, MySQL puede cortar
// una con "Deadlock found when trying to get lock" y esa instancia no arranca.
// Se serializan con un lock de MySQL (GET_LOCK): las demás esperan su turno y,
// como todas las migraciones son idempotentes, encuentran el trabajo hecho.
// Si el proceso muere con el lock tomado, MySQL lo libera al cerrarse la conexión.
//
// Si el lock no se consigue (vence el tiempo; lo tiene una migración colgada o una
// sesión MySQL abierta a mano), el servidor arranca igual pero avisando (log y
// /api/health), para que tickets y SAVEAN no se caigan: ver start().
const LOCK_MIGRACIONES_SEGUNDOS = Math.max(1, parseInt(process.env.MIGRACIONES_LOCK_SEGUNDOS, 10) || 120);
class LockMigracionesError extends Error {}

// Quién tiene el lock (solo para el mensaje de error; si no hay permisos, se omite).
async function quienTieneElLock(conn, lockName) {
  try {
    const [[u]] = await conn.query('SELECT IS_USED_LOCK(?) AS id', [lockName]);
    if (!u.id) return 'ya no lo tiene nadie (se liberó justo al vencer)';
    const [rows] = await conn.query(
      'SELECT USER, TIME, STATE FROM information_schema.PROCESSLIST WHERE ID = ?', [u.id]);
    return rows.length
      ? `lo tiene la conexión MySQL #${u.id} (usuario ${rows[0].USER}, ${rows[0].TIME} s, estado ${rows[0].STATE || '-'})`
      : `lo tiene la conexión MySQL #${u.id}`;
  } catch {
    return 'no se pudo averiguar quién lo tiene';
  }
}

async function runMigrationsExclusivo() {
  const { pool } = require('./db/connection');
  const lockName = `migraciones:${process.env.DB_NAME || 'agencia_calidad'}`;
  const lockConn = await pool.getConnection();
  try {
    const [[r]] = await lockConn.query('SELECT GET_LOCK(?, ?) AS ok', [lockName, LOCK_MIGRACIONES_SEGUNDOS]);
    if (Number(r.ok) !== 1) { // 0 = venció el tiempo; NULL = error de MySQL
      throw new LockMigracionesError(
        `No se obtuvo el lock de migraciones "${lockName}" en ${LOCK_MIGRACIONES_SEGUNDOS} s: ${await quienTieneElLock(lockConn, lockName)}.`);
    }
    try {
      await runMigrations();
    } finally {
      await lockConn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    }
  } finally {
    lockConn.release();
  }
}

// Tablas que ya existían antes de carpa. Si faltan, la base no está en condiciones de servir el sistema.
const TABLAS_PREVIAS = ['usuarios', 'tickets', 'comentarios', 'formularios', 'guias_savean', 'solicitudes_savean'];
async function tablasPreviasFaltantes() {
  const { pool } = require('./db/connection');
  const [rows] = await pool.query(
    'SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?)',
    [TABLAS_PREVIAS]);
  const hay = new Set(rows.map((r) => r.t));
  return TABLAS_PREVIAS.filter((t) => !hay.has(t));
}

async function carpaTablasListas() {
  const { pool } = require('./db/connection');
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('carpa_eventos','carpa_productos','carpa_ventas','carpa_movimientos')`);
  return Number(n) === 4;
}

async function start() {
  try {
    await testConnection();
    try {
      await runMigrationsExclusivo();
    } catch (err) {
      if (!(err instanceof LockMigracionesError)) throw err;
      console.error(`✗ [MIGRACIONES] ${err.message}`);
      const faltan = await tablasPreviasFaltantes();
      if (faltan.length) {
        // Sin las tablas de tickets/usuarios/SAVEAN no hay sistema que servir: no se arranca.
        console.error(`✗ [MIGRACIONES] Faltan tablas previas a carpa (${faltan.join(', ')}): esta instancia NO arranca.`);
        process.exit(1);
      }
      // Se sirve igual: tickets y SAVEAN no pueden caerse porque no se pudo migrar.
      migracionesOmitidas = true;
      const carpaOk = await carpaTablasListas();
      console.warn('⚠ [MIGRACIONES] ESTA INSTANCIA ARRANCA SIN HABER MIGRADO. '
        + (carpaOk ? 'Las tablas de carpa existen, pero no se verificó el resto del esquema. '
                   : 'CARPA NO VA A FUNCIONAR hasta el próximo reinicio (faltan sus tablas). Tickets y SAVEAN no se afectan. ')
        + 'Revisar quién tiene el lock y reiniciar esta instancia. /api/health informa migraciones:"omitidas".');
    }
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Allowed CORS origins: ${allowedOrigins.join(', ') || '(none configured)'}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
