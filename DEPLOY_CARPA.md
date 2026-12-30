# Deploy — Módulo Carpa

Rama a mergear: `feature/carpa` → `main`
Servidor: `marodriguez@ejecutivo.sanjuan.gob`
Directorio del sistema: `/var/www/sistema`
Backend: `supportcandy-api` en PM2 (cluster, puerto 4000). **Frontend: lo sirve Apache** (vhost `*:3000`, `sites-enabled/sistema.conf`) directamente desde `dist/`. No hay nginx; el HTTPS no termina en este servidor (nada escucha en el 443). El proceso PM2 `sistema` (vite preview) no tiene el puerto 3000 y **no se reinicia** en este deploy; **tampoco se reinicia Apache**.

> **Hacer este deploy fuera del horario de uso.** Durante el `npm run build` (paso 3.4) la web puede fallar o verse en blanco: Vite vacía `dist/` al empezar y recién lo completa al terminar (1–2 minutos o más en el servidor). Además el reinicio del backend (3.5) puede cortar la API unos segundos (menos con `pm2 reload`).

## Deploy con script (`deploy.sh`)

`deploy.sh` (en la raíz del repo) automatiza las secciones 1.0, 1.6, 3.2, 3.3, 3.4, 3.4.1, 3.5 y 4.4 con las mismas reglas. (Las secciones 1.x/3.x describen el deploy de carpa original, que no cambiaba dependencias; los puntos de abajo son las reglas vigentes del script.) **No hace el dump de la base (2.1)**: se hace antes, a mano.

```bash
cd /var/www/sistema && bash deploy.sh
```

- Muestra los commits que suben y pide escribir `si`.
- **Antes de empezar frena, sin tocar nada**, si ya existe `dist_viejo` o `dist_fallido` (restos de una corrida anterior: con ellos ahí el `mv` anidaría carpetas y el rollback automático restauraría mal; se revisan y se mueven/borran a mano) o si PM2 no se puede leer o no tiene **todas** las instancias de `supportcandy-api` online (antes del `pull`, no después).
- **Frena** si cambia la base (`backend/db/`, `*.sql`, DDL en `backend/`), `backend/package*.json` o `vite.config.*`. Si el cambio de base es lo esperado, se repite con `--acepto-cambio-de-base` y pide escribir «hay backup de la base».
- **Si cambian `package.json` / `package-lock.json` de la raíz** (librerías del frontend, p. ej. `read-excel-file` para importar productos) no frena: pide una confirmación aparte (escribir «instalar dependencias») y hace, en orden: respaldo del `package-lock.json` local en `/var/backups/deploy_sistema_<fecha>/`, `git checkout -- package-lock.json` (**solo ese archivo**; si no, el `pull` choca con el cambio local del servidor), `git pull --ff-only`, **`npm ci` en la raíz** y recién después el build. No toca `backend/node_modules`. Si `npm ci` falla, la web y el backend en ejecución no se tocaron.
- Antes de cambiar `dist`, copia a `dist_nuevo/assets` los archivos de la versión anterior que falten (sin pisar los nuevos), para que quien tiene el sistema abierto no se rompa al cargar un módulo con el nombre viejo. Con los deploys se van acumulando: de vez en cuando se pueden limpiar a mano los `assets/` viejos.
- Compila en `dist_nuevo`, controla URL de producción, `localhost` y permisos de `www-data`; hace `pm2 reload`; controla `/api/health` por la URL pública; recién ahí cambia `dist` (la anterior queda en `/var/backups/deploy_sistema_<fecha>/dist_anterior`).
- Si algo falla, la web no se cambia y el script imprime cómo volver atrás (equivale a la sección 5). Nunca usa `git clean` ni toca `backend/uploads`.
- Todo está dentro de una función `main`: el `pull` puede reemplazar `deploy.sh` mientras corre.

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
2. **NUNCA usar `git clean`** (ni `git stash -u`, ni `git checkout .`). Borraría todos los archivos sin trackear de la regla 3, en particular `backend/uploads/` (archivos reales de usuarios, fuera de git) y `vite.config.js`.
3. **Cambios locales esperados** en el servidor (no son un error: no se commitean, no se descartan y **no se borran**). `sudo git status --short` muestra:
   - `M package-lock.json`
   - `M tsconfig.tsbuildinfo`
   - `M tsconfig.node.tsbuildinfo`
   - `?? backend/uploads/` — archivos reales de usuarios; no está en git.
   - `?? vite.config.js` — copia compilada de `vite.config.ts` que genera `tsc -b` en cada build.
   - `?? vite.config.d.ts` — otro archivo generado por la compilación de la config (probablemente `tsc -b`).
   - Archivos sueltos con nombres raros, **también esperados**, que parecen haber quedado de redirecciones o comandos pegados por error: `-`, `11.17.0`, `SELECT`, `^C`, `mysql`, `tsc` y `agencia-calidad-san-juan@0.1.0`.
   Esos nombres raros **no se tocan**: no borrarlos, ni moverlos, ni "limpiarlos". Si `git status` muestra **cualquier otra cosa**, detener y revisar antes de seguir.
4. **No correr `npm install` ni `npm ci`.** Este deploy no cambia dependencias y tocaría `package-lock.json`.
5. **MySQL se usa con `sudo mysql` / `sudo mysqldump`** (el usuario `root` autentica por socket; `mysql -u root -p` da `ERROR 1698`). No hay contraseña que escribir.
6. `git reset --hard` solo se usa en el rollback (sección 5), nunca antes. No borra archivos sin trackear, pero sí descarta los cambios locales de archivos trackeados (por eso se respaldan en 1.0).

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
sudo mysql -N -e "SELECT VERSION();"
```
Esperado: `8.0.46`.

### 1.2 Tipo de `usuarios.usuarioId`
```bash
sudo mysql agencia_calidad -e "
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
Hace falta espacio para: build (500 MB), **dump de la base (del orden de 9,4 GB)** y copia de `uploads/`. Si `/var/backups` no tiene ese margen libre, no seguir.

### 1.4 El sistema funciona ahora
```bash
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
```
Esperado: `{"status":"ok", ...}`. Si no responde, resolver antes de seguir.

### 1.5 Confirmar que no hay migraciones pendientes (ya verificado el 2026-12-29)
```bash
sudo mysql agencia_calidad -N -e "
SELECT COLUMN_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA='agencia_calidad' AND TABLE_NAME='usuarios'
   AND COLUMN_NAME IN ('puede_solicitar','formularioId');
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA='agencia_calidad'
   AND (TABLE_NAME='solicitudes_savean' OR TABLE_NAME LIKE 'carpa\_%');"
```
Esperado: `puede_solicitar`, `formularioId` y `solicitudes_savean`; **ninguna** tabla `carpa_*`.

### 1.6 Variables VITE del build (solo lectura, antes del pull)
El frontend se compila con `VITE_API_URL` **dentro del código**: si el build toma otra URL (por ejemplo `localhost`), la web queda rota y recién se nota al terminar. Vite lee **todos** estos archivos, de menor a mayor prioridad (el de abajo pisa a los de arriba):

| Orden | Archivo | ¿Lo lee `npm run build`? |
|---|---|---|
| 1 (menor) | `.env` | sí |
| 2 | `.env.local` | sí |
| 3 | `.env.production` | sí |
| 4 (mayor) | `.env.production.local` | sí |
| — | `.env.development`, `.env.development.local` | **no** (solo `npm run dev`) |
| — | variable ya exportada en la shell | **gana sobre todos los archivos** |

```bash
cd /var/www/sistema
sudo sh -c 'ls -la .env* 2>/dev/null'
sudo sh -c 'grep -H "^VITE_" .env .env.local .env.production .env.production.local 2>/dev/null'
sudo sh -c 'env | grep "^VITE_"'      # debe salir vacío
```
(El `grep ^VITE_` muestra solo las variables públicas de Vite; no imprimir los `.env` completos porque pueden tener otros secretos.)

Esperado:
- **Todas** las líneas `VITE_API_URL=` que aparezcan, en cualquiera de los 4 archivos, valen `https://sistema.agenciacalidadsanjuan.com.ar/api`. Basta una sola con otro valor en un archivo de mayor prioridad para que gane.
- Ninguna variable `VITE_` apunta a `localhost`, `127.0.0.1` ni a otro dominio.
- La última orden (`env`) sale vacía. Si no, `unset` esa variable en la sesión antes del build.
- Si falta `VITE_API_URL` en los 4 archivos, el build no sabe a dónde apuntar: **no continuar**.
Anotar el resultado; si algo no coincide, resolverlo **antes** del pull.

### 1.7 Cómo se sirve el frontend (solo lectura; estado verificado en producción el 2026-12-29)
Quién sirve qué, para saber **qué NO hay que tocar** y contra qué comparar después del build:

| Puerto | Lo atiende | Qué es |
|---|---|---|
| 80 y **3000** | **Apache** (el vhost `*:3000` es `sistema.agenciacalidadsanjuan.com.ar`, en `sites-enabled/sistema.conf`) | el frontend (`dist/`) |
| 4000 | PM2 → `supportcandy-api` | la API |
| 443 | nadie | el HTTPS termina fuera de este servidor |

Como Apache lee `dist/` del disco, **después del build no hay nada que reiniciar para el frontend**: ni Apache ni el proceso `sistema`. Lo único que hay que asegurar es que `www-data` pueda leer los archivos nuevos (3.4.1). El único reinicio del deploy es el del backend (3.5).

Antes de empezar, confirmar que sigue así (no cambia nada):
```bash
# a) Quién escucha en cada puerto
sudo ss -ltnp | grep -E ":(80|443|3000|4000)\b"
# esperado: 80 y 3000 → apache2/httpd; 4000 → node (PM2); 443 → sin filas
sudo pm2 status
# esperado: supportcandy-api online (cluster, 4 instancias); el proceso "sistema" no debe tener el 3000

# b) Qué vhost atiende el dominio y de dónde sirve
sudo apache2ctl -S 2>&1 | grep -n -E ":80|:3000|sistema"
sudo grep -n -i -E "ServerName|DocumentRoot|ProxyPass|<Directory|Require|RewriteRule|FallbackResource" /etc/apache2/sites-enabled/sistema.conf
# esperado: DocumentRoot /var/www/sistema/dist (si en cambio hay ProxyPass hacia otro puerto, detenerse y revisar)

# c) El mismo bundle por los tres caminos (el nombre lleva un hash)
BUNDLE='assets/index-[^"]*\.js'
echo "internet:   $(curl -s https://sistema.agenciacalidadsanjuan.com.ar/ | grep -o "$BUNDLE" | head -1)"
echo "puerto 3000: $(curl -s -H 'Host: sistema.agenciacalidadsanjuan.com.ar' http://127.0.0.1:3000/ | grep -o "$BUNDLE" | head -1)"
echo "disco:      $(grep -o "$BUNDLE" /var/www/sistema/dist/index.html | head -1)"
```
Esperado **antes** del deploy: los tres iguales (el 2026-12-29 era `index-Bk9lx6nX.js`). Anotarlo: es el punto de partida contra el que se compara después. Si ya difieren antes de empezar, resolverlo antes de seguir.

Anotar también cuántas instancias figuran para `supportcandy-api` en `pm2 status` (`ecosystem.config.js` dice `instances: 'max'`, una por núcleo; en producción se esperan 4) y que el modo sea `cluster`.

---

## 2. Backup

### 2.1 Base de datos
El dump contiene datos personales de ciudadanos: se escribe **como root** y queda **legible solo para root**.
```bash
sudo sh -c 'umask 077; mysqldump --single-transaction --max-allowed-packet=1G agencia_calidad > /var/backups/agencia_calidad_previo_carpa_$(date +%Y%m%d_%H%M%S).sql'
sudo chmod 600 /var/backups/agencia_calidad_previo_carpa_*.sql
sudo ls -l /var/backups/agencia_calidad_previo_carpa_*.sql
sudo sh -c 'tail -c 200 /var/backups/agencia_calidad_previo_carpa_*.sql | grep -q "Dump completed" && echo DUMP COMPLETO || echo DUMP INCOMPLETO'
```
- `ls -l` debe mostrar permisos `-rw-------` y dueño `root root`, y un tamaño de varios GB (la base pesa unos 9,4 GB; el dump tarda y ocupa del orden de ese tamaño).
- `--max-allowed-packet=1G` es **obligatorio**: sin eso el backup se corta con una base de este tamaño.
- El control debe imprimir **`DUMP COMPLETO`** (busca `Dump completed` en los últimos 200 bytes). Si imprime `DUMP INCOMPLETO`, borrar ese archivo y repetir. **Nunca mostrar el final del archivo** (`tail` sin `grep -q`, `less`, `cat`): imprime datos de ciudadanos. Con más de un archivo `*previo_carpa_*.sql` en `/var/backups`, usar el nombre exacto del recién creado.
- El redireccionamiento `>` va **dentro** de `sudo sh -c`: si se escribe afuera, lo hace tu usuario y no root.
- No copiar el dump a otra máquina ni a una carpeta compartida sin cifrarlo.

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
`git status --short` debe volver a mostrar solo lo de la regla 3, **menos** las dos `tsbuildinfo`, que reaparecen modificadas después del build.

### 3.3 Confirmar que las variables VITE siguen bien
Repetir el control del paso **1.6** (el pull no toca los `.env*`, pero se confirma). Si no coincide, **no continuar**.

### 3.4 Build del frontend
> ⚠ **Desde que arranca el build hasta que termina, la web puede fallar o verse en blanco** (Vite vacía `dist/` al empezar). Debe hacerse **fuera del horario de uso**. No interrumpir el build con Ctrl+C.
```bash
cd /var/www/sistema
sudo npm run build
echo "archivos con la URL de producción (esperado: 1 o más):"
grep -rl "sistema.agenciacalidadsanjuan.com.ar/api" dist/assets | wc -l
echo "archivos con localhost o 127.0.0.1 (esperado: 0):"
grep -rlE "localhost|127\.0\.0\.1" dist/assets | wc -l
grep -rhoE "https?://[A-Za-z0-9.:-]*(localhost|127\.0\.0\.1)[A-Za-z0-9:/._-]*" dist/assets | sort -u     # esperado: vacío
ls -l dist/index.html
```
Tarda 1–2 minutos y debe terminar sin errores. Debe haber **1 o más** archivos con la URL de producción y **0** con `localhost` / `127.0.0.1`. (Se usan `-l` y `-o` a propósito: los `.js` son una sola línea enorme y un `grep` común vuelca el archivo entero.)

> **Por qué se busca `localhost` y no `localhost:4000`.** Si `VITE_API_URL` no está definida en ningún `.env*`, el código usa como valor por defecto **`http://localhost:3000/api`** (puerto **3000**, está repetido en unos 20 archivos de `src/`). Con un build así, la búsqueda de `localhost:4000` daba "vacío" y el control pasaba aunque la web quedara apuntando a `localhost`. Se comprobó con tres builds locales: con las variables bien definidas no queda ningún `localhost` en `dist/` (Vite reemplaza la variable y descarta el valor por defecto); sin `VITE_API_URL` quedan 7 archivos con `localhost:3000` y ninguno con `localhost:4000`; con `VITE_API_URL=http://localhost:4000/api` exportada en la shell quedan 10 archivos con `localhost:4000` y ninguno con la URL de producción.
**Si el build falla o `dist/` queda incompleto**, restaurar de inmediato la copia del paso 2.2 para que la web vuelva a funcionar mientras se investiga:
```bash
sudo rm -rf /var/www/sistema/dist
sudo cp -r /var/backups/dist_previo_carpa_<TIMESTAMP> /var/www/sistema/dist
```
Después de restaurar, repetir el control de permisos de 3.4.1.

### 3.4.1 `dist/` legible por Apache y bundle servido (solo lectura, salvo el `chmod` si el control lo pide)
Apache corre como `www-data`. Si los archivos de `dist/` (o alguna carpeta del camino) no se pueden leer con ese usuario, la web da 403 o se ve rota aunque el build haya salido bien.
```bash
cd /var/www/sistema
# 1) Archivos sin lectura para "otros" o carpetas sin lectura/entrada para "otros": debe salir VACÍO
sudo find dist \( -type f ! -perm -o=r \) -o \( -type d ! -perm -o=rx \)
# 2) Las carpetas del camino hasta dist/ deben permitir entrar (x) a "otros"
namei -l /var/www/sistema/dist/index.html
# 3) Prueba directa con el usuario de Apache: debe imprimir OK y dos números iguales
sudo -u www-data test -r dist/index.html && echo OK
sudo -u www-data sh -c 'find dist -type f | wc -l'; sudo sh -c 'find dist -type f | wc -l'
```
Si el paso 1 lista algo, corregir **solo `dist/`**:
```bash
sudo chmod -R a+rX /var/www/sistema/dist
```
(`a+rX` da lectura a todos y entrada a las carpetas; no vuelve ejecutables los archivos.) Si el problema está en una carpeta del camino (paso 2), no tocarla: avisar a quien administra el servidor. El build corrido con `sudo` puede dejar permisos restrictivos si la `umask` de root es `077`; por eso este control.

Luego comprobar que **internet y disco muestran el mismo bundle nuevo** (sin reiniciar Apache):
```bash
BUNDLE='assets/index-[^"]*\.js'
echo "internet:   $(curl -s https://sistema.agenciacalidadsanjuan.com.ar/ | grep -o "$BUNDLE" | head -1)"
echo "puerto 3000: $(curl -s -H 'Host: sistema.agenciacalidadsanjuan.com.ar' http://127.0.0.1:3000/ | grep -o "$BUNDLE" | head -1)"
echo "disco:      $(grep -o "$BUNDLE" /var/www/sistema/dist/index.html | head -1)"
curl -s -o /dev/null -w "%{http_code}\n" "https://sistema.agenciacalidadsanjuan.com.ar/$(grep -o "$BUNDLE" /var/www/sistema/dist/index.html | head -1)"   # debe dar 200
```
Esperado: las tres líneas iguales y **distintas** del bundle anotado en 1.7 (`index-Bk9lx6nX.js` el 2026-12-29), y el último `curl` con `200`. Si "internet" sigue mostrando el bundle viejo, esperar un minuto y repetir (puede haber caché intermedia fuera de este servidor); si persiste, **no reiniciar Apache**: avisar a quien administra el servidor.

### 3.5 Reiniciar el backend
Producción corre `supportcandy-api` en **modo cluster, una instancia por núcleo (4)**. Con `restart` PM2 baja y levanta las 4 a la vez, y las 4 corren `runMigrations()` al mismo tiempo; con `reload` las recicla **de a una** (la nueva tiene que quedar escuchando antes de bajar la vieja), así que casi no hay corte de la API y solo la primera instancia nueva crea las tablas de carpa.

**Usar `reload`** (en cluster; si `pm2 status` muestra `fork` en vez de `cluster`, `reload` equivale a `restart`):
```bash
sudo pm2 status                         # confirmar modo "cluster" y 4 instancias online
sudo pm2 reload supportcandy-api
sleep 15
sudo pm2 status
sudo pm2 logs supportcandy-api --lines 80 --nostream | grep -i -E "carpa|Server running|Failed|⚠|Deadlock"
```
- Límite de `reload`: PM2 espera hasta `listen_timeout` (8 s por defecto; `ecosystem.config.js` no lo cambia) a que la instancia nueva escuche. `app.listen` se ejecuta **después** de `runMigrations()`, así que si las migraciones tardan más que eso PM2 sigue de largo y baja la vieja igual. En las pruebas locales (base tipo producción, MySQL 8.0.46) 4 instancias arrancando a la vez tardaron 5–8 s en quedar escuchando; con `reload` la primera hace todo el trabajo sola, pero si tarda más que `listen_timeout` no repetirlo a ciegas: mirar los logs.
- Con `reload` conviven unos segundos instancias viejas y nuevas. No hay problema: este deploy solo **agrega** tablas (`CREATE TABLE IF NOT EXISTS`) y rutas `/api/carpa/*`; el código viejo ignora las tablas. Lo único visible: una petición a `/api/carpa/...` que caiga en una instancia vieja devuelve 404 durante esos segundos.
- Las instancias se coordinan con un candado de MySQL (`GET_LOCK('migraciones:<base>', 120 s)` en `backend/server.js`), así que aunque arranquen varias a la vez (un `restart`, un crash en cadena) las migraciones se ejecutan de a una. Sin ese candado, arrancar 4 instancias a la vez sobre una base sin tablas de carpa produjo `Deadlock found when trying to get lock` e instancias caídas con `exit(1)` en 5 de 5 pruebas.
- **No se probó con PM2 real** (en la máquina de desarrollo no está instalado): lo que se verificó es el arranque simultáneo de 4 procesos Node con el mismo `server.js`. Si el `reload` no sale como se espera, `sudo pm2 restart supportcandy-api` también es válido y, con el candado, seguro.
- El backend es lo único que se reinicia. El frontend lo sirve Apache desde `dist/` (ver 1.7): **no reiniciar Apache ni el proceso `sistema`**.

**Si el candado vence (120 s sin conseguirlo).** Quiere decir que algo lo tiene tomado: una migración colgada en otra instancia o una sesión de MySQL abierta a mano. La instancia **arranca igual, avisando**, para que tickets y SAVEAN no se caigan:
- En el log: `✗ [MIGRACIONES] No se obtuvo el lock ... lo tiene la conexión MySQL #N` y `⚠ [MIGRACIONES] ESTA INSTANCIA ARRANCA SIN HABER MIGRADO`.
- `/api/health` devuelve `"status":"ok"` y **`"migraciones":"omitidas"`** (con el candado normal dice `"ok"`).
- Si las 4 tablas `carpa_*` ya existían (las creó otra instancia), el aviso lo aclara y carpa funciona. Si **faltan**, el aviso dice `CARPA NO VA A FUNCIONAR hasta el próximo reinicio`: las rutas de carpa dan error 500 hasta que se libere el candado y se reinicie esa instancia. Tickets y SAVEAN siguen normales. En cualquier caso, esa instancia no verificó el resto del esquema.
- **Única razón para negarse a arrancar:** que falten tablas previas a carpa (`usuarios`, `tickets`, `comentarios`, `formularios`, `guias_savean`, `solicitudes_savean`). Eso significa una base equivocada o dañada: la instancia escribe `✗ [MIGRACIONES] Faltan tablas previas a carpa (...): esta instancia NO arranca` y sale con `exit(1)`; PM2 la reintenta cada ~2 min (lo que dura la espera del candado). Ir a la sección 5 y revisar la base.
- Para ver quién lo tiene: `sudo mysql -N -e "SELECT IS_USED_LOCK('migraciones:agencia_calidad');"` devuelve el id de conexión (`NULL` = libre); luego `sudo mysql -e "SHOW FULL PROCESSLIST;"` y buscar ese id. Si es una sesión colgada, `KILL <id>;` la libera (hacerlo solo sabiendo qué es).
- Los 120 s se pueden cambiar con la variable de entorno `MIGRACIONES_LOCK_SEGUNDOS` (solo para pruebas).
- **Después de un arranque con `"migraciones":"omitidas"`:** cuando se libere el candado, `sudo pm2 reload supportcandy-api` (o `restart`) y confirmar que `/api/health` vuelve a decir `"ok"` y que aparece `✓ Tablas carpa listas`. No se probó con PM2 real: se probó el comportamiento del `server.js`.

Esperado en los logs: `✓ Tablas carpa listas` (una vez) y `Server running on port ...` (una por instancia). Los procesos deben quedar `online`, ninguno con reinicios en aumento.
Si aparece `⚠ Falló la creación de tablas de carpa`, el resto del sistema **sí arrancó** (tickets y SAVEAN funcionan); solo carpa no. Copiar el error y no seguir con la verificación de carpa.
Si aparece `Failed to start server`, el backend no arrancó: ir a la sección 5.

---

## 4. Verificación post-deploy

### 4.1 Tablas de carpa creadas
```bash
sudo mysql agencia_calidad -N -e "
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
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health          # esperado: "status":"ok" y "migraciones":"ok" (si dice "omitidas", ver 3.5)
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/carpa/ping -H "Authorization: Bearer <token_de_usuario_carpa>"
```

### 4.5 Estado del repo al terminar
```bash
sudo git status --short
```
Solo lo de la regla 3. Nada nuevo.

---

## 5. Cómo volver atrás

Volver **al hash exacto anotado en 1.0**, regenerar el build y reiniciar. Reemplazar `<HASH_PRODUCCION>` por los 40 caracteres anotados (empieza con `73e0b47`).

### 5.1 Código
```bash
cd /var/www/sistema
sudo git reset --hard <HASH_PRODUCCION>
sudo git rev-parse HEAD                       # debe coincidir EXACTAMENTE con el hash anotado
sudo git apply /var/backups/cambios_locales_previo_carpa.patch
sudo git status --short                       # de nuevo solo lo de la regla 3
```
- `reset --hard` solo afecta archivos trackeados: **no borra `backend/uploads/` ni `vite.config.js`**. Descarta los cambios locales de `package-lock.json` y de las `tsbuildinfo`; el `git apply` los devuelve.
- Si `git apply` falla: `sudo cp /var/backups/package-lock.json.previo_carpa package-lock.json` (las `tsbuildinfo` se regeneran solas con el build).
- **No usar `git clean` ni `git revert`.**
- Si el rollback incluye volver a compilar (5.2), aplica el mismo aviso de la 3.4: hacerlo fuera del horario de uso si es posible.

### 5.2 Regenerar el build
```bash
cd /var/www/sistema
sudo npm run build
```
Alternativa rápida si el build falla: `sudo rm -rf dist && sudo cp -r /var/backups/dist_previo_carpa_<TIMESTAMP> dist`.
En cualquiera de los dos casos, repetir el control de permisos y de bundle de **3.4.1** (el bundle debe volver a coincidir con el anotado en 1.7). No se reinicia Apache.

### 5.3 Reiniciar
Para volver atrás conviene `restart` (todas las instancias pasan a la versión anterior al mismo tiempo y no conviven dos versiones):
```bash
sudo pm2 restart supportcandy-api
sleep 5
sudo pm2 status
curl -s https://sistema.agenciacalidadsanjuan.com.ar/api/health
```

### 5.4 Base de datos (normalmente no hace falta)
Las tablas `carpa_*` son nuevas y el código anterior las ignora. Dejarlas. Solo si se quiere eliminarlas por completo (en este orden, por las claves foráneas):
```bash
sudo mysql agencia_calidad -e "
  DROP TABLE IF EXISTS carpa_movimientos;
  DROP TABLE IF EXISTS carpa_ventas;
  DROP TABLE IF EXISTS carpa_productos;
  DROP TABLE IF EXISTS carpa_eventos;"
```
Restaurar la base completa solo si hubo daño real en datos existentes (este deploy no modifica tablas existentes). El `<` va dentro de `sudo sh -c` porque el dump solo lo puede leer root:
```bash
sudo sh -c 'mysql agencia_calidad < /var/backups/<ARCHIVO_BACKUP>'
```

### 5.5 `backend/uploads/`
No se toca en el rollback. Si por error faltara contenido: `sudo cp -a /var/backups/uploads_previo_carpa_<TIMESTAMP>/. /var/www/sistema/backend/uploads/`.

---

## Nota sobre runMigrations()

Al reiniciar, `runMigrations()` corre solo, **una vez por instancia** (4 en cluster). Se ejecuta dentro de `runMigrationsExclusivo()`, que toma un `GET_LOCK` de MySQL (espera hasta 120 s) para que las instancias no migren a la vez; si no se obtiene (vence a los 120 s), arranca igual, avisando en el log y con `"migraciones":"omitidas"` en `/api/health` (carpa puede quedar sin funcionar hasta el próximo reinicio; tickets y SAVEAN no); solo se niega a arrancar si faltan tablas previas a carpa. Ver 3.5. La creación de tablas `carpa_*` está aislada en su propio `try/catch`: si falla, se registra `⚠ Falló la creación de tablas de carpa...` y tickets y SAVEAN arrancan igual. Cualquier otro error de `runMigrations()` (las migraciones previas) termina el proceso con `exit(1)` y PM2 lo reinicia en bucle: ver `sudo pm2 logs supportcandy-api --lines 50` y volver atrás con la sección 5.
