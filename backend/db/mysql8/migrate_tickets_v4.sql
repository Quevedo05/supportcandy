-- =============================================================================
-- Tickets v4 (papelera) — versión compatible con MySQL 8 (e idempotente)
-- Reemplaza a ../migrate_tickets_v4.sql para MySQL: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT
-- EXISTS son sintaxis de MariaDB y fallan en MySQL 8. Acá se consulta
-- information_schema y se ejecuta el ALTER solo si hace falta.
-- Se puede correr varias veces sin error.
--
-- Uso:  mysql -u <usuario> -p agencia_calidad < db/mysql8/migrate_tickets_v4.sql
-- =============================================================================

USE agencia_calidad;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN eliminado TINYINT(1) NOT NULL DEFAULT 0 AFTER leido',
  'SELECT ''tickets.eliminado ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'eliminado');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN fecha_eliminacion DATETIME NULL AFTER eliminado',
  'SELECT ''tickets.fecha_eliminacion ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'fecha_eliminacion');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'CREATE INDEX idx_tickets_eliminado ON tickets (eliminado)',
  'SELECT ''idx_tickets_eliminado ya existe'' AS info')
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND INDEX_NAME = 'idx_tickets_eliminado');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
