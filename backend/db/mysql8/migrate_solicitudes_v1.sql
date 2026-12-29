-- =============================================================================
-- Solicitudes v1 — versión compatible con MySQL 8 (e idempotente)
-- Reemplaza a ../migrate_solicitudes_v1.sql para MySQL: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT
-- EXISTS son sintaxis de MariaDB y fallan en MySQL 8. Acá se consulta
-- information_schema y se ejecuta el ALTER solo si hace falta.
-- Se puede correr varias veces sin error.
--
-- Uso:  mysql -u <usuario> -p agencia_calidad < db/mysql8/migrate_solicitudes_v1.sql
-- =============================================================================

USE agencia_calidad;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `usuarios` ADD COLUMN puede_solicitar TINYINT(1) NOT NULL DEFAULT 0 AFTER puede_editar_datos',
  'SELECT ''usuarios.puede_solicitar ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'puede_solicitar');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Tabla de solicitudes
CREATE TABLE IF NOT EXISTS solicitudes_savean (
  solicitudId    VARCHAR(36)   NOT NULL,
  usuario_id     VARCHAR(36)   NOT NULL,
  usuario_nombre VARCHAR(100)  NOT NULL DEFAULT '',
  barrera_nombre VARCHAR(100)  NOT NULL DEFAULT '',
  tipo           ENUM('insumos','otra') NOT NULL,
  descripcion    TEXT          NOT NULL,
  estado         ENUM('pendiente','en_proceso','resuelta') NOT NULL DEFAULT 'pendiente',
  creado_en      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resuelto_en    DATETIME      NULL,
  resuelto_por   VARCHAR(100)  NULL,
  PRIMARY KEY (solicitudId),
  KEY idx_sol_usuario (usuario_id),
  KEY idx_sol_estado  (estado),
  KEY idx_sol_fecha   (creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
