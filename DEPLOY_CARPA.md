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

### 1.1 Versión de MySQL
```bash
mysql --version
mysql -u root -p -e "SELECT VERSION();"
```
Requerido: MySQL 8.0.x. Si dice MariaDB, coordinar antes de continuar.

### 1.2 Tipo del campo `usuarios.id`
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

### 3.3 Confirmar que el build usa la URL de producción
```bash
cat /var/www/sistema/.env.production
```
Verificar que `VITE_API_URL=https://sistema.agenciacalidadsanjuan.com.ar/api`.  
Si no existe el archivo o tiene otra URL, **no continuar**.

### 3.4 Build del frontend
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

### 3.5 Reiniciar el backend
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

Si algo falla después del deploy, restaurar en este orden:

### 5.1 Restaurar el código fuente
```bash
cd /var/www/sistema
sudo git log --oneline -5
# Identificar el commit anterior al merge de carpa (el último commit antes del merge)
# Reemplazar <COMMIT_ANTERIOR> con ese hash
sudo git checkout main
sudo git revert HEAD --no-edit
# O si se quiere un reset duro al commit anterior (destructivo):
# sudo git reset --hard <COMMIT_ANTERIOR>
```

### 5.2 Restaurar dist/ desde el backup
```bash
# Identificar el backup correcto
ls /var/backups/dist_previo_carpa_*/
# Reemplazar la carpeta dist actual
sudo rm -rf /var/www/sistema/dist
sudo cp -r /var/backups/dist_previo_carpa_<TIMESTAMP> /var/www/sistema/dist
```

### 5.3 Restaurar la base de datos (solo si las tablas carpa causaron problemas)
Las tablas `carpa_*` son nuevas y no afectan las tablas existentes. Si aun así se quiere eliminarlas:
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

Al reiniciar el backend, `runMigrations()` corre automáticamente y crea las tablas `carpa_*` si no existen (`CREATE TABLE IF NOT EXISTS`). Si falla con un error inesperado, el proceso termina con `exit(1)` y el backend no arranca. En ese caso ver los logs con `sudo pm2 logs supportcandy-api --lines 50`.
