'use strict';
// Tablas del módulo Carpa. Se llama desde server.js DENTRO del GET_LOCK de las migraciones (y desde las pruebas).
// Repetible: CREATE TABLE IF NOT EXISTS y ALTER solo si information_schema dice que falta (MySQL 8 no tiene ADD COLUMN IF NOT EXISTS).

async function migrarCarpa(pool) {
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

  // ── Caja diaria ───────────────────────────────────────────────────────────────
  // Una caja por día y por evento, abierta y cerrada a mano. "Una sola abierta a la vez" lo garantiza la base:
  // abierta_unica vale 1 mientras estado='abierta' y NULL si no, con índice UNIQUE (varios NULL se permiten).
  // Dos aperturas simultáneas (también desde instancias distintas): una falla con ER_DUP_ENTRY.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_cajas (
      id                  INT AUTO_INCREMENT PRIMARY KEY,
      evento_id           INT           NOT NULL,
      estado              ENUM('abierta','cerrada') NOT NULL DEFAULT 'abierta',
      abierta_unica       TINYINT(1) GENERATED ALWAYS AS (IF(estado = 'abierta', 1, NULL)) STORED,
      nombre_apertura     VARCHAR(120)  NOT NULL,
      usuario_apertura    VARCHAR(36)   NOT NULL,
      abierta_en          DATETIME      NOT NULL,
      efectivo_base       DECIMAL(12,2) NOT NULL DEFAULT 0,
      cerrada_en          DATETIME      NULL,
      usuario_cierre      VARCHAR(36)   NULL,
      nombre_cierre       VARCHAR(120)  NULL,
      efectivo_esperado   DECIMAL(12,2) NULL,
      efectivo_contado    DECIMAL(12,2) NULL,
      diferencia          DECIMAL(12,2) NULL,
      observacion_cierre  VARCHAR(500)  NULL,
      total_retiros       DECIMAL(12,2) NULL,
      totales_medio_pago  TEXT          NULL,
      veces_reabierta     INT           NOT NULL DEFAULT 0,
      FOREIGN KEY (evento_id) REFERENCES carpa_eventos(id),
      UNIQUE KEY uq_carpa_caja_abierta (abierta_unica),
      INDEX idx_carpa_cajas_evento (evento_id, abierta_en)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_retiros (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      caja_id     INT           NOT NULL,
      monto       DECIMAL(12,2) NOT NULL,
      motivo      VARCHAR(255)  NOT NULL,
      usuario_id  VARCHAR(36)   NOT NULL,
      fecha       DATETIME      NOT NULL,
      FOREIGN KEY (caja_id) REFERENCES carpa_cajas(id),
      INDEX idx_carpa_retiros_caja (caja_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Registro de reaperturas (qué había en el cierre que se deshizo, quién y por qué)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_cajas_log (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      caja_id     INT           NOT NULL,
      accion      VARCHAR(30)   NOT NULL,
      usuario_id  VARCHAR(36)   NOT NULL,
      nombre      VARCHAR(120)  NULL,
      motivo      VARCHAR(500)  NULL,
      detalle     TEXT          NULL,
      fecha       DATETIME      NOT NULL,
      FOREIGN KEY (caja_id) REFERENCES carpa_cajas(id),
      INDEX idx_carpa_cajas_log_caja (caja_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Cada conteo de efectivo que se envía al cerrar (también los que quedan sin cerrar por falta de observación
  // o porque cambió el esperado, y los que después se corrigen). Nunca se borra ni se modifica.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS carpa_cajas_conteos (
      id                INT AUTO_INCREMENT PRIMARY KEY,
      caja_id           INT           NOT NULL,
      efectivo_contado  DECIMAL(12,2) NOT NULL,
      efectivo_esperado DECIMAL(12,2) NOT NULL,
      diferencia        DECIMAL(12,2) NOT NULL,
      observacion       VARCHAR(500)  NULL,
      resultado         ENUM('cerro','pide_observacion','esperado_cambio') NOT NULL,
      usuario_id        VARCHAR(36)   NOT NULL,
      nombre            VARCHAR(120)  NULL,
      fecha             DATETIME      NOT NULL,
      FOREIGN KEY (caja_id) REFERENCES carpa_cajas(id),
      INDEX idx_carpa_conteos_caja (caja_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // carpa_ventas.caja_id: las ventas anteriores quedan en NULL ("sin caja"). Repetible (information_schema).
  const [[colCaja]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'carpa_ventas' AND COLUMN_NAME = 'caja_id'`);
  if (Number(colCaja.n) === 0) {
    await pool.query(`ALTER TABLE carpa_ventas ADD COLUMN caja_id INT NULL`);
    console.log('✓ carpa_ventas.caja_id agregada');
  }
  const [[idxCaja]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'carpa_ventas' AND INDEX_NAME = 'idx_carpa_ventas_caja'`);
  if (Number(idxCaja.n) === 0) {
    await pool.query(`ALTER TABLE carpa_ventas ADD INDEX idx_carpa_ventas_caja (caja_id)`);
  }
  const [[fkCaja]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'carpa_ventas' AND CONSTRAINT_NAME = 'fk_carpa_ventas_caja' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`);
  if (Number(fkCaja.n) === 0) {
    await pool.query(`ALTER TABLE carpa_ventas ADD CONSTRAINT fk_carpa_ventas_caja FOREIGN KEY (caja_id) REFERENCES carpa_cajas(id)`);
  }

  console.log('✓ Tablas carpa listas');
}

module.exports = { migrarCarpa };
