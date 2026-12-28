'use strict';
const express = require('express');
const { autenticar } = require('../middleware/auth');

const router = express.Router();

function soloCarpa(req, res, next) {
  if (!req.usuario) {
    return res.status(401).json({ error: 'No autenticado', codigo: 'NO_AUTENTICADO' });
  }
  const { rol, modulo } = req.usuario;
  if (rol === 'admin' || rol === 'dev' || modulo === 'carpa') return next();
  return res.status(403).json({ error: 'Acceso denegado. Módulo incorrecto.', codigo: 'MODULO_INCORRECTO' });
}

// Fase 2 — módulo vacío: solo health check para verificar acceso
router.get('/ping', autenticar, soloCarpa, (_req, res) => {
  res.json({ ok: true, modulo: 'carpa' });
});

module.exports = router;
