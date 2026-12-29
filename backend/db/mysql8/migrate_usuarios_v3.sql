-- =============================================================================
-- Usuarios v3 — versión compatible con MySQL 8 (e idempotente)
-- Reemplaza a ../migrate_usuarios_v3.sql para MySQL: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT
-- EXISTS son sintaxis de MariaDB y fallan en MySQL 8. Acá se consulta
-- information_schema y se ejecuta el ALTER solo si hace falta.
-- Se puede correr varias veces sin error.
--
-- Uso:  mysql -u <usuario> -p agencia_calidad < db/mysql8/migrate_usuarios_v3.sql
-- =============================================================================

USE agencia_calidad;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `usuarios` ADD COLUMN formularioId VARCHAR(36) NULL DEFAULT NULL',
  'SELECT ''usuarios.formularioId ya existe'' AS info')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'formularioId');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

