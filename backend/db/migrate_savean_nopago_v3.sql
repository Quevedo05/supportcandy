-- =============================================================================
-- Migración SAVEAN No Pago v3
--   Agrega columna para guardar la URL del comprobante de pago (foto del ticket)
--
-- Ejecutar en producción:
--   sudo mysql agencia_calidad < db/migrate_savean_nopago_v3.sql
-- =============================================================================

USE agencia_calidad;

ALTER TABLE ingresos_savean
  ADD COLUMN pago_comprobante_url VARCHAR(255) NULL AFTER pago_confirmado_nombre;
