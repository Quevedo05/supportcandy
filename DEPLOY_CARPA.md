# Deploy — Módulo Carpa

Rama a mergear: `feature/carpa` → `main`
Servidor: `marodriguez@ejecutivo.sanjuan.gob`
Directorio del sistema: `/var/www/sistema`
Proceso PM2: `supportcandy-api`

## Estado verificado de producción (2026-12-29)

- MySQL **8.0.46**.
- Commit en producción: **`73e0b47`** (`main`).
- Ya existen `usuarios.puede_solicitar`, `usuarios.formularioId` y la tabla `solicitudes_savean`.
- **No existen** tablas `carpa_*`.

## Qué sube con este deploy

`git log 73e0b47..origin/main` = **1 commit** (`ea135dc`, fix de zona horaria; toca solo `src/modules/savean/components/SaveanAdmin.tsx`, 7 líneas).
`git log 73e0b47..feature/carpa` = ese mismo commit **más los commits de carpa**.

Sube entonces: carpa **y** el fix `ea135dc`. No sube nada más. En concreto, el deploy **no** modifica `package.json`, `package-lock.json`, `vite.config.*` ni ningún `.sql`.

**Este deploy no lleva migraciones manuales.** Las tablas `carpa_*` las crea `runMigrations()` solo, al reiniciar el backend. Los archivos de `backend/db/mysql8/` quedan en el repo como referencia para una instalación nueva; **no se ejecutan** acá.

## Reglas del servidor — leer antes de tocar nada

1. **`.git` requiere `sudo`.** Todos los comandos `git` van con `sudo`, también los de solo lectura.
2. **NUNCA usar `git clean`** (ni `git stash -u`, ni `git checkout .`). `backend/uploads/` **no está en git**: contiene archivos reales de usuarios y `git clean` los borraría. Tampoco borrar `vite.config.js`.
3. **Cambios locales esperados** en el servidor (no son un error, no se commitean ni se descartan):
   - `M package-lock.json`
   - `M tsconfig.tsbuildinfo`
   - `M tsconfig.node.tsbuildinfo`
   - `?? vite.config.js` — copia compilada de `vite.config.ts` que genera `tsc -b` en cada build.
   Si `git status` muestra **cualquier otra cosa**, detener y revisar antes de seguir.
4. **No correr `npm install` ni `npm ci`.** Este deploy no cambia dependencias y tocaría `package-lock.json`.
5. `git reset --hard` solo se usa en el rollback (sección 5), nunca antes. No borra archivos sin trackear, pero sí descarta los cambios locales de archivos trackeados (por eso se respaldan en 1.0).

---

## 1. Controles previos (solo lectura)

```bash
ssh marodriguez@ejecutivo.sanjuan.gob
cd /var/www/sistema
```

### 1.0 ANOTAR el commit de producción y respaldar los cambios locales
```bash
sudo git rev-parse HEAD        # debe empezar con 73e0b47
sudo git branch --show-current # main
sudo git status --short
```
**Copiar el hash completo (40 caracteres) a un lugar fuera del servidor.** Es el punto exacto de vuelta (sección 5).

`git status --short` debe mostrar solo lo descrito en la regla 3. Respaldar esos cambios (esto escribe solo en `/var/backups`, no toca el sistema):
```bash
sudo sh -c "git diff > /var/backups/cambios_locales_previo_carpa.patch"
sudo cp package-lock.json /var/backups/package-lock.json.previo_carpa
sudo cp vite.config.js    /var/backups/vite.config.js.previo_carpa
ls -l /var/backups/*previo_carpa*
```
El `.patch` debe pesar más de 0 bytes (contiene los cambios de `package-lock.json` y de los dos `tsbuildinfo`).

### 1.1 Versión de MySQL
```bash
mysql -u root -p -N -e "SELECT VERSION();"
```
Esperado: `8.0.46`.

### 1.2 Tipo de `usuarios.usuarioId`
```bash
mysql -u root -p agencia_calidad -e "
  SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME='usuarios' AND COLUMN_NAME='usuarioId';"
```
Esperado: `varchar`, `36`. Carpa usa ese tipo en `usuario_id`.

### 1.3 Espacio en disco
```bash
df -h /var/www/sistema /var/backups
sudo du -sh /var/www/sistema/backend/uploads
```
Hace falta espacio para: build (500 MB), dump de la base y copia de `uploads/`.

### 1.4 El sistema funciona ahora
```bash
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
```
Esperado: `{"status":"ok", ...}`. Si no responde, resolver antes de seguir.

### 1.5 Confirmar que no hay migraciones pendientes (ya verificado el 2026-12-29)
```bash
mysql -u root -p agencia_calidad -N -e "
SELECT COLUMN_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME='usuarios'
   AND COLUMN_NAME IN ('puede_solicitar','formularioId');
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA='agencia_calidad'
   AND (TABLE_NAME='solicitudes_savean' OR TABLE_NAME LIKE 'carpa\_%');"
```
Esperado: `puede_solicitar`, `formularioId` y `solicitudes_savean`; **ninguna** tabla `carpa_*`.

---

## 2. Backup

### 2.1 Base de datos
```bash
mysqldump -u root -p --single-transaction agencia_calidad \
  > /var/backups/agencia_calidad_previo_carpa_$(date +%Y%m%d_%H%M%S).sql
ls -lh /var/backups/agencia_calidad_previo_carpa_*.sql | tail -1
tail -1 /var/backups/agencia_calidad_previo_carpa_*.sql | tail -1
```
Debe pesar más de 1 MB y la última línea debe ser `-- Dump completed on ...`. Si no, repetir.

### 2.2 `dist/`
```bash
sudo cp -r /var/www/sistema/dist /var/backups/dist_previo_carpa_$(date +%Y%m%d_%H%M%S)
ls -lh /var/backups/dist_previo_carpa_*/index.html
```

### 2.3 `backend/uploads/` (no está en git: este backup es la única copia)
```bash
sudo cp -a /var/www/sistema/backend/uploads /var/backups/uploads_previo_carpa_$(date +%Y%m%d_%H%M%S)
sudo du -sh /var/www/sistema/backend/uploads /var/backups/uploads_previo_carpa_*
```
Los dos tamaños deben coincidir.

---

## 3. Actualización, build y reinicio

### 3.1 Mergear en la máquina de desarrollo (solo cuando se decida el deploy)
```bash
git checkout main
git pull origin main
git merge feature/carpa      # fast-forward: main (ea135dc) ya es ancestro de feature/carpa
git push origin main
```

### 3.2 En el servidor — traer el código
Las dos `tsbuildinfo` locales **chocarían con el pull** (carpa también las modifica) y el `pull` se cancelaría. Son cachés de compilación que `tsc -b` regenera, y están respaldadas en el `.patch` de 1.0. Se restauran **solo esos dos archivos**, por nombre:
```bash
cd /var/www/sistema
sudo git fetch origin
sudo git diff --stat HEAD origin/main -- package.json package-lock.json vite.config.ts   # debe salir VACÍO
sudo git checkout -- tsconfig.tsbuildinfo tsconfig.node.tsbuildinfo
sudo git pull --ff-only origin main
```
- `--ff-only` evita que se cree un commit de merge en el servidor.
- Si el pull se queja de **otro** archivo ("would be overwritten"), **detener**: no forzar, no usar `reset` ni `clean`. Avisar.

Verificar:
```bash
sudo git rev-parse HEAD
sudo git diff --stat 73e0b47 HEAD | grep -i carpa     # debe listar backend/routes/carpa.js, src/modules/carpa/...
sudo git status --short
ls /var/www/sistema/backend/uploads | head -3           # los archivos siguen ahí
```
`git status --short` debe volver a mostrar solo `M package-lock.json` y `?? vite.config.js` (las `tsbuildinfo` reaparecen modificadas después del build).

### 3.3 Confirmar que el build usa la URL de producción
```bash
cat /var/www/sistema/.env.production
```
Debe tener `VITE_API_URL=https://sistema.agenciacalidadsanjuan.com.ar/api`. Si no existe o difiere, **no continuar**.

### 3.4 Build del frontend
```bash
cd /var/www/sistema
sudo npm run build
grep -r "sistema.agenciacalidadsanjuan" dist/assets/*.js | head -3
```
Tarda 1–2 minutos y debe terminar sin errores. Debe aparecer la URL de producción.

### 3.5 Reiniciar el backend
```bash
sudo pm2 restart supportcandy-api
sleep 5
sudo pm2 status
sudo pm2 logs supportcandy-api --lines 40 --nostream | grep -i -E "carpa|Server running|Failed|⚠"
```
Esperado en los logs: `✓ Tablas carpa listas` y `Server running on port ...`. El proceso debe quedar `online`.
Si aparece `⚠ Falló la creación de tablas de carpa`, el resto del sistema **sí arrancó** (tickets y SAVEAN funcionan); solo carpa no. Copiar el error y no seguir con la verificación de carpa.
Si aparece `Failed to start server`, el backend no arrancó: ir a la sección 5.

---

## 4. Verificación post-deploy

### 4.1 Tablas de carpa creadas
```bash
mysql -u root -p agencia_calidad -N -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME LIKE 'carpa\_%'
   AND COLUMN_NAME IN ('usuario_id','anulada_por','anulado_por');"
```
Esperado: 4 filas, todas `varchar(36)`.

### 4.2 Carpa (navegador)
1. Entrar con un usuario del módulo `carpa`: carga "Vender" con el catálogo.
2. Inventario: muestra el evento activo (si hay). Resumen: carga sin errores.

### 4.3 Regresión
- **Tickets:** abrir un ticket existente. El botón "Carpa" solo aparece para el rol `admin`.
- **SAVEAN:** entrar como inspector y abrir la planilla de control.
- **SAVEAN, panel de director (cambio `ea135dc`):** la fecha del filtro de arriba debe ser la fecha de hoy **en Argentina**, y los contadores de "hoy" (emitidas, verificadas, denegadas) deben coincidir con las guías del día. El cambio hace que "hoy" y el agrupado por día se calculen siempre en horario de Argentina y no con la hora del navegador, así que solo se nota con un navegador en otra zona horaria: poner la PC en UTC después de las 21:00 hora argentina; antes mostraba el día siguiente y ahora debe mostrar hoy.
- **Login** de un usuario cualquiera (usa `puede_solicitar` y `formularioId`).

### 4.4 API
```bash
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/carpa/ping -H "Authorization: Bearer <token_de_usuario_carpa>"
```

### 4.5 Estado del repo al terminar
```bash
sudo git status --short
```
Solo lo de la regla 3 (`package-lock.json`, las dos `tsbuildinfo`, `vite.config.js`). Nada nuevo.

---

## 5. Cómo volver atrás

Volver **al hash exacto anotado en 1.0**, regenerar el build y reiniciar. Reemplazar `<HASH_PRODUCCION>` por los 40 caracteres anotados (empieza con `73e0b47`).

### 5.1 Código
```bash
cd /var/www/sistema
sudo git reset --hard <HASH_PRODUCCION>
sudo git rev-parse HEAD                       # debe coincidir EXACTAMENTE con el hash anotado
sudo git apply /var/backups/cambios_locales_previo_carpa.patch
sudo git status --short                       # de nuevo: package-lock.json, 2 tsbuildinfo, vite.config.js
```
- `reset --hard` solo afecta archivos trackeados: **no borra `backend/uploads/` ni `vite.config.js`**. Descarta los cambios locales de `package-lock.json` y de las `tsbuildinfo`; el `git apply` los devuelve.
- Si `git apply` falla: `sudo cp /var/backups/package-lock.json.previo_carpa package-lock.json` (las `tsbuildinfo` se regeneran solas con el build).
- **No usar `git clean` ni `git revert`.**

### 5.2 Regenerar el build
```bash
cd /var/www/sistema
sudo npm run build
```
Alternativa rápida si el build falla: `sudo rm -rf dist && sudo cp -r /var/backups/dist_previo_carpa_<TIMESTAMP> dist`.

### 5.3 Reiniciar
```bash
sudo pm2 restart supportcandy-api
sleep 5
sudo pm2 status
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
```

### 5.4 Base de datos (normalmente no hace falta)
Las tablas `carpa_*` son nuevas y el código anterior las ignora. Dejarlas. Solo si se quiere eliminarlas por completo (en este orden, por las claves foráneas):
```bash
mysql -u root -p agencia_calidad -e "
  DROP TABLE IF EXISTS carpa_movimientos;
  DROP TABLE IF EXISTS carpa_ventas;
  DROP TABLE IF EXISTS carpa_productos;
  DROP TABLE IF EXISTS carpa_eventos;"
```
Restaurar la base completa (`mysql -u root -p agencia_calidad < /var/backups/<ARCHIVO_BACKUP>`) solo si hubo daño real en datos existentes; este deploy no modifica tablas existentes.

### 5.5 `backend/uploads/`
No se toca en el rollback. Si por error faltara contenido: `sudo cp -a /var/backups/uploads_previo_carpa_<TIMESTAMP>/. /var/www/sistema/backend/uploads/`.

---

## Nota sobre runMigrations()

Al reiniciar, `runMigrations()` corre solo. La creación de tablas `carpa_*` está aislada en su propio `try/catch`: si falla, se registra `⚠ Falló la creación de tablas de carpa...` y tickets y SAVEAN arrancan igual. Cualquier otro error de `runMigrations()` (las migraciones previas) termina el proceso con `exit(1)` y PM2 lo reinicia en bucle: ver `sudo pm2 logs supportcandy-api --lines 50` y volver atrás con la sección 5.
