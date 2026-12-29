# Configuración de la PC de la Carpa

Instrucciones para preparar la computadora del punto de venta para imprimir comprobantes en la comandera térmica.

---

## 1. Instalar el driver de la Hasar 180

1. Descargar el driver desde el sitio de Hasar (sección Descargas → Impresoras de Ticket → Hasar 180) o desde el CD que viene con la impresora.
2. Conectar la impresora por USB y encenderla.
3. Ejecutar el instalador y seguir los pasos. Windows la reconocerá como impresora genérica o con su nombre propio.
4. Al terminar, ir a **Panel de control → Dispositivos e impresoras** y verificar que aparece la impresora (nombre similar a "Hasar 180" o "Hasar Ticket 80").
5. Hacer clic derecho → **Establecer como impresora predeterminada**.

---

## 2. Configurar el ancho de papel (80 mm)

1. En **Dispositivos e impresoras**, clic derecho en la Hasar 180 → **Preferencias de impresión**.
2. En la pestaña **Papel** (o **Avanzado**), seleccionar tamaño de papel **80 mm × continuo** (puede aparecer como "80mm Roll" o similar).
3. Configurar márgenes en **0** por todos lados.
4. Si el driver no tiene ese tamaño, ir a **Propiedades de la impresora → Avanzado → Papel personalizado** y crear un tamaño de 80 mm de ancho y longitud automática (999 mm o "Automatic").
5. Guardar los cambios.

---

## 3. Activar el corte automático

1. En **Preferencias de impresión** de la Hasar 180, buscar la opción **Corte** o **Cutter**.
2. Seleccionar **Corte total al finalizar** (o "Full cut after job").
3. Si no aparece esa opción en el driver, puede configurarse directamente en la impresora: consultar el manual de la Hasar 180 para activar el modo de corte automático.
4. Guardar los cambios y hacer una impresión de prueba desde el Bloc de notas para verificar que corta.

---

## 4. Acceso directo de Chrome con `--kiosk-printing`

El flag `--kiosk-printing` hace que Chrome imprima sin mostrar el diálogo de confirmación. Así el comprobante sale directo a la impresora predeterminada.

**Pasos:**

1. Cerrar Chrome completamente (incluyendo desde la bandeja del sistema: clic derecho en el ícono → Salir).

2. Crear un acceso directo en el escritorio:
   - Clic derecho en el escritorio → **Nuevo → Acceso directo**.
   - En la ruta del elemento, pegar:
     ```
     "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing https://sistema.agenciacalidadsanjuan.com.ar
     ```
     > Si Chrome está en otra ubicación (por ejemplo en `C:\Program Files (x86)\...`), ajustar la ruta.
   - Nombre del acceso directo: **Sistema Carpa**.
   - Clic en **Finalizar**.

3. Para abrir el sistema, siempre usar **ese acceso directo** (no el ícono normal de Chrome).

> **Importante:** `--kiosk-printing` solo funciona si Chrome **no tiene ninguna ventana abierta** al iniciarse. Si ya hay una sesión de Chrome corriendo, el flag es ignorado. Siempre cerrar Chrome antes de abrir con este acceso directo.

---

## Verificación

1. Abrir el sistema con el acceso directo creado.
2. Iniciar sesión con el usuario de la carpa.
3. Registrar una venta de prueba con un artículo.
4. Al confirmar, el comprobante debe imprimirse automáticamente sin pedir confirmación.
5. Verificar que el papel mide 80 mm, el texto está completo y la impresora corta al final.

Si el comprobante no imprime al confirmar la venta, revisar:
- Que la Hasar 180 está encendida y es la impresora predeterminada.
- Que Chrome se abrió con el acceso directo (no el ícono normal).
- Que no había otras ventanas de Chrome abiertas al iniciar.

Si la impresora se apagó durante la operación, la venta ya quedó guardada en el sistema. Encender la impresora y usar el botón **Reimprimir** en la lista de ventas recientes.
