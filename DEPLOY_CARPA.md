# Deploy — Módulo Carpa

Rama a mergear: `feature/carpa` → `main`  
Servidor: `marodriguez@ejecutivo.sanjuan.gob`  
Directorio del sistema: `/var/www/sistema`  
Proceso PM2: `supportcandy-api`

---

## 1. Controles previos (solo lectura — sin modificar nada)

Conectarse al servidor:
```bash
ssh marodriguez@ejecutivo.sanjuan.gob
```

### 1.0 ANOTAR el commit que está en producción (hacerlo primero)
```bash
cd /var/www/sistema
git rev-parse HEAD
git log --oneline -3
git status --short
```
**Copiar el hash completo (40 caracteres) a un lugar fuera del servidor**: mensaje a uno mismo, nota, lo que sea. Es el punto exacto al que se vuelve si hay que revertir (sección 5). `git status --short` debe salir vacío; si lista cambios, detener y revisar antes de seguir.

### 1.1 Versión de MySQL
```bash
mysql --version
mysql -u root -p -e "SELECT VERSION();"
```
Requerido: MySQL 8.0.x. Si dice MariaDB, coordinar antes de continuar.

### 1.2 Tipo del campo `usuarios.usuarioId`
```bash
mysql -u root -p agencia_calidad -e "
  SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA='agencia_calidad'
    AND TABLE_NAME='usuarios'
    AND COLUMN_NAME='usuarioId';
"
```
Requerido: `DATA_TYPE = varchar`, `CHARACTER_MAXIMUM_LENGTH = 36`.  
El módulo carpa usa ese tipo para `usuario_id` en sus tablas. Si es INT, detener el deploy y avisar.

### 1.3 Rama y estado del repositorio
```bash
cd /var/www/sistema
git status
git branch
git log --oneline -5
```
Requerido: estar en `main` sin cambios pendientes.

### 1.4 Espacio en disco
```bash
df -h /var/www/sistema
```
Requerido: al menos 500 MB libres para el build.

### 1.5 Verificar que el sistema funciona ahora
```bash
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health | python3 -m json.tool
```
Requerido: `{"status":"ok"}`. Si no responde, resolver antes de seguir.

### 1.6 Migraciones SQL pendientes (solo lectura, ANTES del `git pull`)

El código nuevo de `main` consulta columnas que `runMigrations()` **no** crea. Si faltan y se reinicia el backend, **el login de todos los usuarios falla** (`Unknown column 'puede_solicitar'`, ver `backend/routes/auth.js`). Por eso se revisa antes.

```bash
mysql -u root -p agencia_calidad -e "
SELECT 'usuarios' AS tabla, COLUMN_NAME AS columna FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME='usuarios'
    AND COLUMN_NAME IN ('puede_solicitar','formularioId','puede_editar_datos')
UNION ALL
SELECT 'tickets', COLUMN_NAME FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME='tickets'
    AND COLUMN_NAME IN ('eliminado','fecha_eliminacion','ciudadano_dni','tipo_tramite','numero_legajo','numero_acta')
UNION ALL
SELECT 'TABLA', TABLE_NAME FROM information_schema.TABLES
  WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME='solicitudes_savean';
"
```

Comparar con lo esperado:

| Debe aparecer | Si falta, correr (después del pull, antes del restart) |
|---|---|
| `usuarios / puede_solicitar` y `TABLA / solicitudes_savean` | `backend/db/mysql8/migrate_solicitudes_v1.sql` |
| `usuarios / formularioId` | `backend/db/mysql8/migrate_usuarios_v3.sql` |
| `tickets / eliminado` y `fecha_eliminacion` | `backend/db/mysql8/migrate_tickets_v4.sql` |
| `tickets / ciudadano_dni`, `tipo_tramite`, `numero_legajo`, `numero_acta` | `backend/db/mysql8/migrate_tickets_v2.sql` |

- Usar **siempre las versiones de `backend/db/mysql8/`**. Los archivos originales de `backend/db/` para v2, v4 y usuarios_v3 usan `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`, que es sintaxis de MariaDB y da error en MySQL 8.
- Las versiones `mysql8/` consultan `information_schema` y se pueden correr más de una vez sin error.
- Anotar qué falta; se ejecuta en el paso 3.3 (después del pull, porque los archivos llegan con él).
- El seed `seed_solicitudes_usuarios.sql` (habilita a 15 inspectores) es aparte y solo corresponde si se despliega Solicitudes; se coordina con el usuario.

---

## 2. Backup

### 2.1 Backup de la base de datos
```bash
mysqldump -u root -p --single-transaction agencia_calidad \
  > /var/backups/agencia_calidad_previo_carpa_$(date +%Y%m%d_%H%M%S).sql
```

Verificar que el archivo tiene contenido real (más de 1 MB) y que termina correctamente:
```bash
ls -lh /var/backups/agencia_calidad_previo_carpa_*.sql | tail -1
tail -5 /var/backups/agencia_calidad_previo_carpa_*.sql | tail -1
```
El último comando debe mostrar `-- Dump completed on ...`. Si no, repetir el backup antes de continuar.

### 2.2 Backup de dist/
```bash
cp -r /var/www/sistema/dist /var/backups/dist_previo_carpa_$(date +%Y%m%d_%H%M%S)
ls -lh /var/backups/dist_previo_carpa_*/index.html
```
Debe mostrar el archivo `index.html` con fecha reciente.

---

## 3. Actualización, build y reinicio

### 3.1 Traer la rama `feature/carpa` y mergear a main
En la máquina de desarrollo (no en el servidor):
```bash
git checkout main
git pull origin main
git merge feature/carpa
git push origin main
```

### 3.2 En el servidor — actualizar código
```bash
cd /var/www/sistema
sudo git pull origin main
```
Verificar que el pull incluyó los archivos del módulo carpa:
```bash
git show --stat HEAD | grep carpa
```
Debe listar `backend/routes/carpa.js`, `src/modules/carpa/`, etc.

### 3.3 Aplicar las migraciones SQL que faltaron (según 1.6)
Solo las que el chequeo 1.6 marcó como faltantes, **antes** de reiniciar el backend:
```bash
cd /var/www/sistema
mysql -u root -p agencia_calidad < backend/db/mysql8/migrate_solicitudes_v1.sql   # si faltaba
mysql -u root -p agencia_calidad < backend/db/mysql8/migrate_usuarios_v3.sql      # si faltaba
mysql -u root -p agencia_calidad < backend/db/mysql8/migrate_tickets_v4.sql       # si faltaba
mysql -u root -p agencia_calidad < backend/db/mysql8/migrate_tickets_v2.sql       # si faltaba
```
Volver a correr la consulta de 1.6: ahora deben aparecer todas las columnas y la tabla.

### 3.4 Confirmar que el build usa la URL de producción
```bash
cat /var/www/sistema/.env.production
```
Verificar que `VITE_API_URL=https://sistema.agenciacalidadsanjuan.com.ar/api`.  
Si no existe el archivo o tiene otra URL, **no continuar**.

### 3.5 Build del frontend
```bash
cd /var/www/sistema
sudo npm run build
```
El build tarda 1–2 minutos. Debe terminar sin errores y mostrar el tamaño de los archivos generados.

Verificar que el build tomó la URL correcta:
```bash
grep -r "sistema.agenciacalidadsanjuan" /var/www/sistema/dist/assets/*.js | head -3
```
Debe aparecer la URL de producción al menos una vez.

### 3.6 Reiniciar el backend
```bash
sudo pm2 restart supportcandy-api
sleep 5
sudo pm2 status
```
El proceso debe quedar en `online`. Si dice `errored`, ver logs antes de continuar:
```bash
sudo pm2 logs supportcandy-api --lines 30
```

---

## 4. Verificación post-deploy

### 4.1 Carpa
1. Entrar a https://sistema.agenciacalidadsanjuan.com.ar con un usuario `operativo` de módulo `carpa`.
2. Verificar que carga la pantalla "Vender" con el catálogo de productos.
3. Ir a Inventario → confirmar que muestra el evento activo (si hay uno).
4. Ir a Resumen → confirmar que carga sin errores.

### 4.2 Tickets (regresión)
1. Entrar con un usuario de tickets.
2. Abrir un ticket existente y verificar que se ve correctamente.
3. El botón "Carpa" solo debe aparecer para el rol `admin`.

### 4.3 SAVEAN (regresión)
1. Entrar con un usuario inspector.
2. Verificar que la planilla de control se abre correctamente.

### 4.4 Health check de la API
```bash
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/carpa/ping \
  -H "Authorization: Bearer <token_de_usuario_carpa>"
```

---

## 5. Cómo volver atrás

Volver **al hash exacto anotado en el paso 1.0**, regenerar el build y reiniciar. Reemplazar `<HASH_PRODUCCION>` por los 40 caracteres anotados.

### 5.1 Restaurar el código fuente al hash anotado
```bash
cd /var/www/sistema
sudo git status --short          # debe estar vacío (lo exigió el paso 1.0)
sudo git reset --hard <HASH_PRODUCCION>
git rev-parse HEAD               # debe coincidir EXACTAMENTE con el hash anotado
```
`reset --hard` descarta cualquier cambio local del servidor; por eso se verificó que no hubiera ninguno antes de empezar. No usar `git revert`: no sirve de forma confiable sobre un commit de merge.

### 5.2 Regenerar el build desde ese código
```bash
cd /var/www/sistema
sudo npm run build
grep -r "sistema.agenciacalidadsanjuan" dist/assets/*.js | head -3   # debe aparecer la URL de producción
```
Si el build falla o no hay tiempo, alternativa: restaurar la copia de `dist/` del paso 2.2
(`sudo rm -rf dist && sudo cp -r /var/backups/dist_previo_carpa_<TIMESTAMP> dist`).

### 5.3 Base de datos (normalmente no hace falta tocarla)
Las tablas `carpa_*` son nuevas y el código anterior las ignora. Las columnas agregadas por `db/mysql8/` también son compatibles hacia atrás. Dejarlas. Solo si se quiere eliminar carpa por completo:
```bash
mysql -u root -p agencia_calidad -e "
  DROP TABLE IF EXISTS carpa_movimientos;
  DROP TABLE IF EXISTS carpa_ventas;
  DROP TABLE IF EXISTS carpa_productos;
  DROP TABLE IF EXISTS carpa_eventos;
"
```
Si se necesita restaurar la base completa desde el backup:
```bash
# Reemplazar <ARCHIVO_BACKUP> con el nombre exacto del archivo generado en el paso 2.1
mysql -u root -p agencia_calidad < /var/backups/<ARCHIVO_BACKUP>
```

### 5.4 Reiniciar el backend
```bash
sudo pm2 restart supportcandy-api
sleep 5
sudo pm2 status
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
```

---

## Nota sobre runMigrations()

Al reiniciar el backend, `runMigrations()` corre automáticamente. La creación de las tablas `carpa_*` (`CREATE TABLE IF NOT EXISTS`) está aislada en su propio `try/catch`: si falla, se registra `⚠ Falló la creación de tablas de carpa...` en los logs y **tickets y SAVEAN arrancan igual**; solo carpa queda sin funcionar. Buscarlo con:
```bash
sudo pm2 logs supportcandy-api --lines 50 | grep -i carpa
```
Cualquier otro error de `runMigrations()` (las migraciones previas de tickets, SAVEAN, etc.) sigue terminando el proceso con `exit(1)`, y PM2 lo reinicia en bucle. En ese caso ver los logs y volver atrás con la sección 5.
