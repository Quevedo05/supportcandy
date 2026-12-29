module.exports = {
  apps: [
    {
      name: 'supportcandy-api',
      script: './server.js',
      cwd: '/var/www/sistema/backend',
      instances: 'max',
      exec_mode: 'cluster',
      watch: false,
      // 78 = server.js no consiguió el lock de migraciones y faltan tablas: no reintentar en bucle.
      stop_exit_codes: [78],
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
