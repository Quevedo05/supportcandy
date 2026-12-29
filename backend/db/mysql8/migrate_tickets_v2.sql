-- =============================================================================
-- Tickets v2 — versión compatible con MySQL 8 (e idempotente)
-- Reemplaza a ../migrate_tickets_v2.sql para MySQL: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT
-- EXISTS son sintaxis de MariaDB y fallan en MySQL 8. Acá se consulta
-- information_schema y se ejecuta el ALTER solo si hace falta.
-- Se puede correr varias veces sin error.
--
-- Uso:  mysql -u <usuario> -p agencia_calidad < db/mysql8/migrate_tickets_v2.sql
-- =============================================================================

USE agencia_calidad;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN ciudadano_dni VARCHAR(20) NULL AFTER ciudadano_telefono',
  'SELECT ''tickets.ciudadano_dni ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'ciudadano_dni');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN tipo_tramite VARCHAR(100) NULL AFTER ciudadano_dni',
  'SELECT ''tickets.tipo_tramite ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'tipo_tramite');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN numero_legajo VARCHAR(100) NULL AFTER tipo_tramite',
  'SELECT ''tickets.numero_legajo ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'numero_legajo');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN numero_acta VARCHAR(100) NULL AFTER numero_legajo',
  'SELECT ''tickets.numero_acta ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'numero_acta');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

