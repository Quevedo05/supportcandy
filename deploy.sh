#!/usr/bin/env bash
# deploy.sh — Deploy del sistema en el servidor (ver DEPLOY_CARPA.md).
#
#   cd /var/www/sistema && bash deploy.sh
#
# Qué hace, en orden (si algo falla frena y NO cambia la web):
#   1. Controla rama, estado del repo y variables VITE.
#   2. Muestra los commits que suben y pide confirmación.
#   3. Frena si cambia la base de datos (salvo --acepto-cambio-de-base), el package.json del backend
#      o vite.config. Si cambia el package.json / package-lock.json de la RAÍZ (librerías del frontend)
#      pide una confirmación aparte: respalda el package-lock.json local, restaura SOLO ese archivo
#      para que el pull no choque y corre `npm ci` en la raíz antes del build.
#   4. Respalda (hash actual, cambios locales, dist/) en /var/backups.
#   5. Restaura SOLO los dos tsbuildinfo y hace `git pull --ff-only`.
#   6. Compila en dist_nuevo y controla URL de producción, localhost y permisos de Apache.
#   7. `pm2 reload` y controla /api/health por la URL pública.
#   8. Copia a dist_nuevo/assets los archivos de la versión anterior que falten (para que quien
#      tiene el sistema abierto no se rompa) y recién ahí cambia dist (guardando la anterior).
#
# Antes de empezar frena (sin tocar nada) si ya existen dist_viejo o dist_fallido, o si PM2 no se
# puede leer o no tiene todas las instancias online.
#
# Reglas: nunca limpia el árbol de trabajo, nunca toca backend/uploads ni backend/node_modules,
# `npm ci` solo en la raíz y solo con confirmación, nunca fuerza nada, nunca reinicia Apache.
#
# Opciones:  --acepto-cambio-de-base   sigue aunque cambie la base (pide escribir una frase).
#            Las tablas que crea runMigrations() al reiniciar entran en este caso.
#
# Variables (solo para pruebas; en el servidor se dejan como están):
#   SISTEMA_DIR, URL_PUBLICA, SUDO, WWW_CMD, DEPLOY_ENTRADA, BACKUPS_DIR, ESPERA_PM2, REINTENTOS_HEALTH

# Todo el script vive dentro de main(): bash lee el archivo mientras lo ejecuta, y el pull
# puede reemplazar deploy.sh a mitad de la corrida. Con main() bash lo parsea completo antes de
# arrancar, y la última línea (`main "$@"; exit $?`) corta antes de leer nada más.
main() {
  set -u
  set -o pipefail

  local DIR="${SISTEMA_DIR:-/var/www/sistema}"
  local URL="${URL_PUBLICA:-https://sistema.agenciacalidadsanjuan.com.ar}"
  local SUDO="${SUDO-sudo}"                       # vacío = sin sudo (pruebas)
  local WWW="${WWW_CMD-sudo -u www-data}"         # vacío = sin cambiar de usuario (pruebas)
  local ENTRADA="${DEPLOY_ENTRADA:-/dev/tty}"
  local BACKUPS="${BACKUPS_DIR:-/var/backups}"
  local ESPERA_PM2="${ESPERA_PM2:-15}"
  local REINTENTOS_HEALTH="${REINTENTOS_HEALTH:-12}"
  local APP_PM2="supportcandy-api"
  local BUNDLE_RE='assets/index-[^"]*\.js'
  local ACEPTO_BASE=0
  local arg
  for arg in "$@"; do
    case "$arg" in
      --acepto-cambio-de-base) ACEPTO_BASE=1 ;;
      -h|--help) sed -n '2,32p' "$0" 2>/dev/null; return 0 ;;
      *) echo "Opción desconocida: $arg" >&2; return 2 ;;
    esac
  done

  # Estado que usa fallar() para decir cómo volver atrás
  local ETAPA="previa"        # previa | pull | build | pm2 | swap
  local HASH_PREVIO="" BK="" TS=""
  local DIST_VIEJO_EXISTE=0
  local DEPS_RAIZ=0           # 1 = cambian package.json/package-lock.json de la raíz (hace falta npm ci)

  # ── utilidades ──────────────────────────────────────────────────────────────
  say()  { printf '\n\033[1m== %s\033[0m\n' "$*"; }
  info() { printf '   %s\n' "$*"; }
  warn() { printf '\033[33m⚠  %s\033[0m\n' "$*" >&2; }
  g()    { $SUDO git -C "$DIR" "$@"; }

  como_volver() {
    echo
    echo "────────────── CÓMO VOLVER ATRÁS ──────────────"
    case "$ETAPA" in
      previa)
        echo "No se cambió nada en el servidor (ni código, ni web, ni backend)."
        ;;
      pull)
        echo "La web (dist/) y el backend en ejecución NO cambiaron. Solo cambió el código en disco."
        echo "Para dejar el código como estaba:"
        ;;
      build|pm2)
        echo "La web (dist/) NO cambió. Está el código nuevo en disco$( [ "$ETAPA" = pm2 ] && echo ' y ya se hizo pm2 reload' )."
        echo "Para volver a la versión anterior:"
        ;;
      swap)
        echo "Ya se cambió dist/. Para volver a la versión anterior:"
        ;;
    esac
    if [ "$ETAPA" != previa ]; then
      echo "  cd $DIR"
      echo "  sudo git reset --hard $HASH_PREVIO        # solo archivos versionados; no borra backend/uploads"
      echo "  sudo git rev-parse HEAD                   # debe ser exactamente $HASH_PREVIO"
      echo "  sudo git apply $BK/cambios_locales.patch  # devuelve package-lock y tsbuildinfo locales"
      echo "  sudo rm -rf $DIR/dist_nuevo               # restos de esta corrida (carpeta propia del deploy)"
      if [ "$DEPS_RAIZ" -eq 1 ]; then
        echo "  cd $DIR && sudo npm ci                    # vuelve las librerías del frontend a las del commit anterior (solo la raíz)"
        echo "  (package-lock.json local original: $BK/package-lock.json; ya vuelve con el git apply de arriba)"
      fi
      if [ "$ETAPA" = pm2 ] || [ "$ETAPA" = swap ]; then
        echo "  sudo pm2 restart $APP_PM2                  # todas las instancias al código anterior"
        echo "  curl -s $URL/api/health"
      fi
      if [ "$ETAPA" = swap ]; then
        echo "  sudo mv $DIR/dist $DIR/dist_fallido && sudo cp -a $BK/dist_anterior $DIR/dist && sudo chmod -R a+rX $DIR/dist"
      fi
      echo "Más detalle: DEPLOY_CARPA.md, sección 5. No usar git clean ni git revert."
      echo "Respaldos de esta corrida: $BK"
    fi
    echo "───────────────────────────────────────────────"
  }

  fallar() {
    printf '\n\033[31m✗ DEPLOY DETENIDO: %s\033[0m\n' "$*" >&2
    como_volver >&2
    return 1
  }

  confirmar() {   # confirmar "pregunta" "texto exacto"
    local pregunta="$1" esperado="$2" resp=""
    printf '%s ' "$pregunta"
    if ! read -r resp < "$ENTRADA"; then return 1; fi
    [ "$resp" = "$esperado" ]
  }

  # Cambios locales esperados en el servidor (DEPLOY_CARPA.md, regla 3)
  estado_inesperado() {
    g status --short | grep -v -x -F \
      -e ' M package-lock.json' \
      -e ' M tsconfig.tsbuildinfo' \
      -e ' M tsconfig.node.tsbuildinfo' \
      -e '?? backend/uploads/' \
      -e '?? vite.config.js' \
      -e '?? vite.config.d.ts' \
      -e '?? -' -e '?? 11.17.0' -e '?? SELECT' -e '?? ^C' -e '?? mysql' -e '?? tsc' \
      -e '?? agencia-calidad-san-juan@0.1.0'
  }

  # VITE_API_URL: todas las del build apuntan a la URL pública; nada a localhost
  controlar_vite() {
    local archivos lineas malas apuntan_mal
    lineas=$($SUDO sh -c "cd '$DIR' && grep -H '^VITE_' .env .env.local .env.production .env.production.local 2>/dev/null") || true
    if ! printf '%s\n' "$lineas" | grep -q 'VITE_API_URL='; then
      fallar "Falta VITE_API_URL en .env, .env.local, .env.production y .env.production.local: el build no sabría a dónde apuntar." ; return 1
    fi
    malas=""
    local l v
    while IFS= read -r l; do
      v=${l#*VITE_API_URL=}; v=${v%$'\r'}; v=${v//\"/}; v=${v//\'/}; v=${v%% *}
      [ "$v" = "$URL/api" ] || malas+="$l"$'\n'
    done < <(printf '%s\n' "$lineas" | grep 'VITE_API_URL=' || true)
    malas=${malas%$'\n'}
    if [ -n "$malas" ]; then
      fallar "Hay VITE_API_URL que no valen $URL/api (Vite usa la de mayor prioridad):
$(printf '%s\n' "$malas" | sed 's/^/     /')" ; return 1
    fi
    apuntan_mal=$(printf '%s\n' "$lineas" | grep -E 'localhost|127\.0\.0\.1' || true)
    if [ -n "$apuntan_mal" ]; then
      fallar "Una variable VITE_ apunta a localhost/127.0.0.1:
$(printf '%s\n' "$apuntan_mal" | sed 's/^/     /')" ; return 1
    fi
    if env | grep -q '^VITE_' || $SUDO env | grep -q '^VITE_'; then
      fallar "Hay una variable VITE_ exportada en la shell (gana sobre los archivos .env). Hacer 'unset' y repetir." ; return 1
    fi
    archivos=$(printf '%s\n' "$lineas" | grep -c 'VITE_API_URL=' || true)
    info "VITE_API_URL correcta en $archivos archivo(s); sin localhost; sin variables exportadas."
  }

  health_publico() {   # imprime el JSON de /api/health; falla si no responde
    curl -fsS --max-time 10 "$URL/api/health"
  }

  pm2_estado() {   # "online total"
    $SUDO pm2 jlist 2>/dev/null | node -e '
      let s=""; process.stdin.on("data",d=>s+=d).on("end",()=>{
        const i=s.search(/^\[(\{|\])/m); let a=[]; try{ a=JSON.parse(s.slice(i)); }catch(e){}
        const m=a.filter(p=>p.name==="'"$APP_PM2"'");
        console.log(m.filter(p=>p.pm2_env&&p.pm2_env.status==="online").length+" "+m.length);
      });'
  }

  # ── 0. Preparación ──────────────────────────────────────────────────────────
  say "0. Preparación"
  cd "$DIR" 2>/dev/null || { fallar "No existe $DIR"; return 1; }
  if [ -n "$SUDO" ]; then $SUDO -v || { fallar "Hace falta sudo."; return 1; }; fi
  for cmd in git npm node curl; do
    command -v "$cmd" >/dev/null 2>&1 || { fallar "Falta el comando '$cmd'."; return 1; }
  done
  [ -n "$SUDO" ] && { command -v pm2 >/dev/null 2>&1 || $SUDO sh -c 'command -v pm2' >/dev/null 2>&1 || { fallar "Falta pm2."; return 1; }; }

  local rama
  rama=$(g branch --show-current) || { fallar "No se pudo leer la rama."; return 1; }
  [ "$rama" = "main" ] || { fallar "La rama es '$rama', se esperaba 'main'."; return 1; }
  HASH_PREVIO=$(g rev-parse HEAD) || { fallar "No se pudo leer HEAD."; return 1; }
  info "Rama main, commit actual (anotarlo): $HASH_PREVIO"

  # dist_viejo / dist_fallido son de una corrida anterior que no terminó bien: con ellas ahí,
  # `mv dist dist_viejo` metería dist adentro de la carpeta y el rollback automático restauraría mal.
  local previo
  for previo in dist_viejo dist_fallido; do
    if [ -e "$DIR/$previo" ]; then
      fallar "Ya existe $DIR/$previo (quedó de una corrida anterior). No se borra nada: revisar a mano (¿es la web buena o la fallida?), moverla o borrarla, y repetir."; return 1
    fi
  done

  if [ -d "$DIR/dist_nuevo" ]; then
    warn "Quedó un dist_nuevo de una corrida anterior (carpeta propia de este script): se borra."
    $SUDO rm -rf "$DIR/dist_nuevo" || { fallar "No se pudo borrar dist_nuevo."; return 1; }
  fi

  local raro
  raro=$(estado_inesperado || true)
  if [ -n "$raro" ]; then
    fallar "git status muestra cambios que no son los esperados (regla 3). Revisar a mano; no se toca nada:
$(printf '%s\n' "$raro" | sed 's/^/     /')"; return 1
  fi
  info "git status: solo los cambios locales esperados."

  controlar_vite || return 1

  local est0 online0 total0
  est0=$(pm2_estado 2>/dev/null) || est0="0 0"
  online0=${est0% *}; total0=${est0#* }
  case "$online0$total0" in (*[!0-9]*|"") online0=0; total0=0 ;; esac
  info "Estado de PM2 antes del deploy: $online0 de $total0 instancia(s) online."
  if [ "$total0" -lt 1 ] || [ "$online0" != "$total0" ]; then
    fallar "PM2 no está sano: no se pudieron leer las instancias de $APP_PM2 o no están todas online ($online0 de $total0). Se frena antes del pull; no se cambió nada. Revisar: sudo pm2 list"; return 1
  fi

  # ── 1. Qué sube ─────────────────────────────────────────────────────────────
  say "1. Commits que suben"
  g fetch origin || { fallar "git fetch falló."; return 1; }
  local nuevos
  nuevos=$(g rev-list --count HEAD..origin/main) || { fallar "No se pudo comparar con origin/main."; return 1; }
  local atras
  atras=$(g rev-list --count origin/main..HEAD)
  if [ "$atras" != "0" ]; then
    fallar "El servidor tiene $atras commit(s) que origin/main no tiene. No se hace nada (hace falta revisar a mano)."; return 1
  fi
  if [ "$nuevos" = "0" ]; then
    info "No hay commits nuevos en origin/main. Nada para desplegar."
    return 0
  fi
  g log --format='   %h %ad %an  %s' --date=short HEAD..origin/main
  info "Archivos que cambian:"
  g diff --stat HEAD origin/main | sed 's/^/   /'

  # ── 2. Cosas que frenan el deploy ───────────────────────────────────────────
  say "2. Controles de base de datos y dependencias"
  local deps deps_raiz
  deps=$(g diff --name-only HEAD origin/main -- backend/package.json backend/package-lock.json vite.config.ts vite.config.js)
  if [ -n "$deps" ]; then
    fallar "Cambian dependencias del backend o la config de build. Este script no los instala; se hace a mano:
$(printf '%s\n' "$deps" | sed 's/^/     /')"; return 1
  fi
  deps_raiz=$(g diff --name-only HEAD origin/main -- package.json package-lock.json)
  if [ -n "$deps_raiz" ]; then
    DEPS_RAIZ=1
    warn "Cambian las librerías del frontend (raíz):"
    printf '%s\n' "$deps_raiz" | sed 's/^/     /'
    info "Se hará, en este orden: respaldo del package-lock.json local, restaurar SOLO ese archivo (si no, el pull choca"
    info "con tus cambios locales), pull, y 'npm ci' en la raíz antes del build. No se toca backend/node_modules."
    confirmar "Escribí exactamente «instalar dependencias» para permitir el npm ci:" "instalar dependencias" \
      || { fallar "No se confirmó la instalación de dependencias."; return 1; }
  else
    info "package.json, package-lock.json y vite.config sin cambios."
  fi

  local base
  base=$( { g diff --name-only HEAD origin/main -- 'backend/db' '*.sql' | sed 's/^/archivo de base: /'
            g diff -U0 HEAD origin/main -- backend ':(exclude)backend/package-lock.json' ':(exclude)backend/node_modules' \
              | grep -E '^\+[^+]' | grep -i -E 'CREATE[[:space:]]+(TABLE|INDEX|UNIQUE)|ALTER[[:space:]]+TABLE|DROP[[:space:]]+(TABLE|INDEX|COLUMN)|ADD[[:space:]]+(COLUMN|INDEX|CONSTRAINT)|RENAME[[:space:]]+TABLE|TRUNCATE[[:space:]]+TABLE' \
              | sed 's/^+[[:space:]]*/DDL: /' | cut -c1-140 | head -15; } || true )
  if [ -n "$base" ]; then
    warn "Cambia la base de datos (migraciones/tablas):"
    printf '%s\n' "$base" | sed 's/^/     /'
    if [ "$ACEPTO_BASE" -ne 1 ]; then
      fallar "Cambia la base. Revisar el backup y el plan (DEPLOY_CARPA.md, 2.1) y, si es lo esperado, repetir con --acepto-cambio-de-base."; return 1
    fi
    confirmar "Escribí exactamente «hay backup de la base» para seguir:" "hay backup de la base" \
      || { fallar "No se confirmó el backup de la base."; return 1; }
  else
    info "Sin cambios de base de datos."
  fi

  confirmar "¿Desplegar estos $nuevos commit(s)? Escribí «si»:" "si" || { fallar "Cancelado: no se escribió «si»."; return 1; }

  # ── 3. Respaldos ────────────────────────────────────────────────────────────
  say "3. Respaldos"
  TS=$(date +%Y%m%d_%H%M%S)
  BK="$BACKUPS/deploy_sistema_$TS"
  $SUDO mkdir -p "$BK" || { fallar "No se pudo crear $BK"; return 1; }
  printf '%s\n' "$HASH_PREVIO" | $SUDO tee "$BK/hash_previo.txt" >/dev/null || { fallar "No se pudo guardar el hash."; return 1; }
  $SUDO sh -c "cd '$DIR' && git diff > '$BK/cambios_locales.patch'" || { fallar "No se pudo guardar el .patch de cambios locales."; return 1; }
  [ -s "$BK/cambios_locales.patch" ] || [ -z "$(g status --short | grep '^ M')" ] || { fallar "El .patch de cambios locales quedó vacío."; return 1; }
  [ -f "$DIR/package-lock.json" ] && $SUDO cp -p "$DIR/package-lock.json" "$BK/package-lock.json"
  if [ -d "$DIR/dist" ]; then
    $SUDO cp -a "$DIR/dist" "$BK/dist_anterior" || { fallar "No se pudo copiar dist/."; return 1; }
    local n1 n2
    n1=$(find "$DIR/dist" -type f | wc -l); n2=$($SUDO find "$BK/dist_anterior" -type f | wc -l)
    [ "$n1" = "$n2" ] || { fallar "La copia de dist/ no coincide ($n1 vs $n2 archivos)."; return 1; }
  else
    warn "No existe dist/ actual: no hay web anterior que guardar."
  fi
  info "Respaldos en $BK (hash_previo.txt, cambios_locales.patch, dist_anterior/)."
  info "NOTA: el dump de la base (DEPLOY_CARPA.md 2.1) no lo hace este script."

  # ── 4. Código ───────────────────────────────────────────────────────────────
  say "4. Traer el código (git pull --ff-only)"
  ETAPA="pull"
  g checkout -- tsconfig.tsbuildinfo tsconfig.node.tsbuildinfo || { ETAPA="previa"; fallar "No se pudieron restaurar los dos tsbuildinfo."; return 1; }
  if [ "$DEPS_RAIZ" -eq 1 ] && [ -n "$(g status --short -- package-lock.json)" ]; then
    # El respaldo ya está en $BK/package-lock.json y dentro de cambios_locales.patch
    [ -s "$BK/package-lock.json" ] || { ETAPA="previa"; fallar "No existe el respaldo $BK/package-lock.json: no se restaura el package-lock.json local."; return 1; }
    g checkout -- package-lock.json || { ETAPA="previa"; fallar "No se pudo restaurar package-lock.json."; return 1; }
    info "package-lock.json local restaurado (respaldo en $BK/package-lock.json). Solo ese archivo."
  fi
  g pull --ff-only origin main || { fallar "git pull --ff-only falló (no se forzó nada)."; return 1; }
  local hash_nuevo
  hash_nuevo=$(g rev-parse HEAD)
  [ "$hash_nuevo" = "$(g rev-parse origin/main)" ] || { fallar "HEAD no quedó en origin/main."; return 1; }
  info "Código en $hash_nuevo"
  controlar_vite || return 1

  # ── 5. Build en dist_nuevo ──────────────────────────────────────────────────
  say "5. Build en dist_nuevo (la web actual sigue sirviendo dist/)"
  ETAPA="build"
  if [ "$DEPS_RAIZ" -eq 1 ]; then
    info "npm ci en la raíz (solo node_modules de la raíz; backend/node_modules no se toca)..."
    ( cd "$DIR" && $SUDO npm ci ) || { fallar "npm ci falló. dist/ y el backend en ejecución no se tocaron."; return 1; }
  fi
  ( cd "$DIR" && $SUDO npm run build -- --outDir dist_nuevo ) || { fallar "npm run build falló. dist/ no se tocó."; return 1; }
  [ -f "$DIR/dist_nuevo/index.html" ] || { fallar "El build no generó dist_nuevo/index.html."; return 1; }

  local con_url con_local urls_local
  con_url=$(grep -rl "${URL#https://}/api" "$DIR/dist_nuevo/assets" 2>/dev/null | wc -l)
  con_local=$(grep -rlE "localhost|127\.0\.0\.1" "$DIR/dist_nuevo/assets" 2>/dev/null | wc -l)
  urls_local=$(grep -rhoE "https?://[A-Za-z0-9.:-]*(localhost|127\.0\.0\.1)[A-Za-z0-9:/._-]*" "$DIR/dist_nuevo/assets" 2>/dev/null | sort -u)
  info "Archivos con la URL de producción: $con_url (esperado: 1 o más)"
  info "Archivos con localhost/127.0.0.1:  $con_local (esperado: 0)"
  [ "$con_url" -ge 1 ] || { fallar "El build no contiene la URL de producción. dist/ no se tocó."; return 1; }
  if [ "$con_local" -ne 0 ] || [ -n "$urls_local" ]; then
    fallar "El build quedó apuntando a localhost/127.0.0.1. dist/ no se tocó.${urls_local:+
$(printf '%s\n' "$urls_local" | sed 's/^/     /')}"; return 1
  fi

  local sin_lectura
  sin_lectura=$($SUDO find "$DIR/dist_nuevo" \( -type f ! -perm -o=r \) -o \( -type d ! -perm -o=rx \) | head -5)
  if [ -n "$sin_lectura" ]; then
    warn "Hay archivos de dist_nuevo sin lectura para Apache; se corrige solo dist_nuevo (chmod -R a+rX)."
    $SUDO chmod -R a+rX "$DIR/dist_nuevo" || { fallar "chmod en dist_nuevo falló."; return 1; }
    sin_lectura=$($SUDO find "$DIR/dist_nuevo" \( -type f ! -perm -o=r \) -o \( -type d ! -perm -o=rx \) | head -5)
    [ -z "$sin_lectura" ] || { fallar "Siguen sin permisos de lectura: $sin_lectura"; return 1; }
  fi
  local nwww nroot
  $WWW test -r "$DIR/dist_nuevo/index.html" || { fallar "El usuario de Apache (www-data) no puede leer dist_nuevo/index.html."; return 1; }
  $WWW test -x "$DIR" || { fallar "www-data no puede entrar a $DIR (permiso de carpeta; avisar a quien administra el servidor)."; return 1; }
  nwww=$($WWW sh -c "find '$DIR/dist_nuevo' -type f | wc -l"); nroot=$($SUDO sh -c "find '$DIR/dist_nuevo' -type f | wc -l")
  [ "$nwww" = "$nroot" ] || { fallar "www-data ve $nwww archivos de dist_nuevo y root $nroot."; return 1; }
  local bundle_nuevo
  bundle_nuevo=$(grep -o "$BUNDLE_RE" "$DIR/dist_nuevo/index.html" | head -1)
  [ -n "$bundle_nuevo" ] && [ -f "$DIR/dist_nuevo/$bundle_nuevo" ] || { fallar "dist_nuevo/index.html no referencia un bundle existente."; return 1; }
  info "dist_nuevo OK ($nroot archivos, legible por www-data, bundle nuevo: $bundle_nuevo)."

  # ── 6. Backend ──────────────────────────────────────────────────────────────
  say "6. pm2 reload y /api/health por la URL pública"
  ETAPA="pm2"
  local bundle_viejo=""
  [ -f "$DIR/dist/index.html" ] && bundle_viejo=$(grep -o "$BUNDLE_RE" "$DIR/dist/index.html" | head -1)
  $SUDO pm2 reload "$APP_PM2" || { fallar "pm2 reload falló."; return 1; }
  info "Esperando ${ESPERA_PM2}s a que las instancias queden online..."
  sleep "$ESPERA_PM2"
  local est online total
  est=$(pm2_estado) || est="0 0"
  online=${est% *}; total=${est#* }
  info "PM2: $online de $total instancia(s) online."
  { [ "$total" -ge 1 ] && [ "$online" = "$total" ]; } || { fallar "No todas las instancias de $APP_PM2 quedaron online ($online de $total). Ver: sudo pm2 logs $APP_PM2 --lines 50"; return 1; }

  local i h="" ok=0
  for ((i = 1; i <= REINTENTOS_HEALTH; i++)); do
    h=$(health_publico 2>/dev/null) && printf '%s' "$h" | grep -Eq '"status" *: *"ok"' && { ok=1; break; }
    sleep 5
  done
  [ "$ok" -eq 1 ] || { fallar "$URL/api/health no respondió status ok (último: ${h:-sin respuesta}). La web NO se cambió."; return 1; }
  if printf '%s' "$h" | grep -Eq '"migraciones" *: *"omitidas"'; then
    fallar "/api/health dice migraciones omitidas (el candado de MySQL venció): carpa puede no funcionar. Ver DEPLOY_CARPA.md 3.5. La web NO se cambió."; return 1
  fi
  info "Health OK: $h"
  ( cd "$DIR" && $SUDO pm2 logs "$APP_PM2" --lines 80 --nostream 2>/dev/null | grep -i -E "Failed to start|Deadlock|⚠ Falló|NO ARRANCA|exit" | head -5 ) | sed 's/^/   LOG: /' || true

  # ── 7. Cambio de dist ───────────────────────────────────────────────────────
  say "7. Cambiar dist (la anterior queda en $BK/dist_anterior)"
  if [ -d "$DIR/dist/assets" ]; then
    # Quien tiene el sistema abierto sigue pidiendo los archivos del build anterior (los .js se cargan
    # a demanda): se copian los que faltan para que no se rompa hasta que recargue.
    local faltan
    faltan=$(cd "$DIR/dist/assets" && for f in *; do [ -e "$DIR/dist_nuevo/assets/$f" ] || echo "$f"; done | wc -l)
    $SUDO cp -an "$DIR/dist/assets/." "$DIR/dist_nuevo/assets/" || { fallar "No se pudieron copiar los assets anteriores a dist_nuevo. La web NO se cambió."; return 1; }
    $SUDO chmod -R a+rX "$DIR/dist_nuevo" || { fallar "chmod en dist_nuevo falló. La web NO se cambió."; return 1; }
    $WWW test -r "$DIR/dist_nuevo/index.html" || { fallar "www-data no puede leer dist_nuevo. La web NO se cambió."; return 1; }
    info "Assets de la versión anterior que faltaban y se copiaron a dist_nuevo/assets: $faltan"
  fi
  ETAPA="swap"
  if [ -d "$DIR/dist" ]; then
    $SUDO mv "$DIR/dist" "$DIR/dist_viejo" || { ETAPA="pm2"; fallar "No se pudo apartar dist/."; return 1; }
    DIST_VIEJO_EXISTE=1
  fi
  if ! $SUDO mv "$DIR/dist_nuevo" "$DIR/dist"; then
    [ "$DIST_VIEJO_EXISTE" -eq 1 ] && $SUDO mv "$DIR/dist_viejo" "$DIR/dist"
    ETAPA="pm2"; fallar "No se pudo poner dist_nuevo como dist. Se restauró la web anterior."; return 1
  fi
  info "dist reemplazada."

  local disco p3000 internet cod
  disco=$(grep -o "$BUNDLE_RE" "$DIR/dist/index.html" | head -1)
  p3000=$(curl -s --max-time 10 -H "Host: ${URL#https://}" http://127.0.0.1:3000/ | grep -o "$BUNDLE_RE" | head -1)
  internet=$(curl -s --max-time 15 "$URL/" | grep -o "$BUNDLE_RE" | head -1)
  cod=$(curl -s -o /dev/null --max-time 15 -w '%{http_code}' "$URL/$disco")
  info "Bundle anterior: ${bundle_viejo:-?}"
  info "Bundle en disco:  $disco"
  info "Bundle puerto 3000 (Apache): $p3000"
  info "Bundle internet:  $internet   (GET del bundle: HTTP $cod)"

  if [ "$p3000" != "$disco" ] || [ "$disco" != "$bundle_nuevo" ]; then
    # Apache lee del disco y no hay caché propia: si no coincide, volver ya
    $SUDO mv "$DIR/dist" "$DIR/dist_fallido" && { [ "$DIST_VIEJO_EXISTE" -eq 1 ] && $SUDO mv "$DIR/dist_viejo" "$DIR/dist"; }
    fallar "Apache (puerto 3000) no sirve el bundle nuevo. Se volvió a la web anterior automáticamente (la nueva quedó en $DIR/dist_fallido)."; return 1
  fi
  if [ "$internet" != "$disco" ] || [ "$cod" != "200" ]; then
    warn "Por internet todavía no se ve el bundle nuevo (o no da 200). Puede ser caché fuera del servidor: esperar un minuto y repetir:"
    warn "  curl -s $URL/ | grep -o '$BUNDLE_RE' | head -1"
    warn "Si persiste, NO reiniciar Apache: avisar a quien lo administra."
  fi
  [ "$DIST_VIEJO_EXISTE" -eq 1 ] && $SUDO rm -rf "$DIR/dist_viejo"   # carpeta propia de esta corrida; la web anterior está en $BK/dist_anterior

  # ── 8. Cierre ───────────────────────────────────────────────────────────────
  say "8. Cierre"
  raro=$(estado_inesperado || true)
  if [ -n "$raro" ]; then
    warn "git status muestra algo fuera de lo esperado (revisar, no se tocó):"
    printf '%s\n' "$raro" | sed 's/^/     /'
  else
    info "git status: solo los cambios locales esperados."
  fi
  ls "$DIR/backend/uploads" >/dev/null 2>&1 && info "backend/uploads sigue en su lugar (no se tocó)."
  echo
  printf '\033[32m✓ Deploy terminado. Antes: %s  Ahora: %s\033[0m\n' "${HASH_PREVIO:0:7}" "${hash_nuevo:0:7}"
  info "Falta la verificación manual de DEPLOY_CARPA.md sección 4 (navegador, tickets, SAVEAN)."
  info "Para volver atrás: ETAPA completa en DEPLOY_CARPA.md sección 5 (hash anterior: $HASH_PREVIO; respaldos: $BK)."
  return 0
}

main "$@"; exit $?
