# Configuración de la PC de la Carpa

Instrucciones para preparar la computadora del punto de venta para imprimir comprobantes en la comandera térmica OCOM OCPP-80A.

---

## 1. Instalar el driver de la OCOM OCPP-80A

1. Descargar el driver desde el sitio del fabricante (OCOM) o usar el que viene con la impresora, el modelo es **OCPP-80A**.
2. Conectar la impresora por USB y encenderla.
3. Ejecutar el instalador y seguir los pasos. Windows la reconocerá como impresora con su nombre propio o como genérica.
4. Al terminar, ir a **Panel de control → Dispositivos e impresoras** y verificar que aparece la impresora.
5. Hacer clic derecho → **Establecer como impresora predeterminada**.

---

## 2. Configurar el papel (79,5 mm, imprimible 72 mm)

Datos de la impresora: **papel de 79,5 mm de ancho; ancho imprimible 72 mm**. El comprobante ya está armado para eso: el contenido ocupa exactamente 72 mm centrados (3,75 mm libres a cada lado) y nada se sale de ese ancho.

1. En **Dispositivos e impresoras**, clic derecho en la OCPP-80A → **Preferencias de impresión**.
2. En la pestaña **Papel** (o **Avanzado**), elegir un tamaño de **79,5 mm de ancho × longitud continua / automática**. Si el driver ofrece "80 mm" o "80mm Roll", sirve; lo importante es que el ancho imprimible sea de 72 mm y no se reescale (escala **100 %**, sin "ajustar a la página").
3. Configurar márgenes en **0** por todos lados.
4. Si el driver no tiene ese tamaño, ir a **Propiedades de la impresora → Avanzado → Papel personalizado** y crear uno de 79,5 mm de ancho y longitud automática (999 mm o "Automatic").
5. Guardar los cambios.

---

## 3. Corte parcial

El corte parcial se **activa desde el driver** (no hace falta tocar la impresora):

1. En **Preferencias de impresión** de la OCPP-80A, buscar la opción **Corte** o **Cutter**.
2. Seleccionar **Corte parcial** (o "Partial cut") al finalizar el documento.
3. Guardar los cambios y hacer una impresión de prueba desde el Bloc de notas para verificar que corta.

Con corte parcial el papel queda unido por un puente chico: hay que **arrancar el comprobante** con la mano.

El comprobante deja **18 mm de espacio en blanco al final** para que la cuchilla pase por debajo del texto (el cortador está unos milímetros más abajo que la cabeza de impresión). Si en la prueba el corte pasa por encima de la última línea, hay que aumentar ese espacio; si sobra demasiado papel, reducirlo. Es la constante `ESPACIO_CORTE_MM` al principio de `src/modules/carpa/VenderPage.tsx` (y `.corte` en `comprobante_demo.html`); avisar al desarrollo con el valor que funcione.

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
5. Verificar que el texto está completo (nada cortado a izquierda ni a derecha), que los importes se leen enteros y que el corte parcial queda **debajo** de la leyenda "factura", sin comerse texto.
6. Repetir con una venta de prueba con un producto de nombre largo y una cantidad grande.

Si el comprobante no imprime al confirmar la venta, revisar:
- Que la OCPP-80A está encendida y es la impresora predeterminada.
- Que Chrome se abrió con el acceso directo (no el ícono normal).
- Que no había otras ventanas de Chrome abiertas al iniciar.

Si la impresora se apagó durante la operación, la venta ya quedó guardada en el sistema. Encender la impresora y usar el botón **Reimprimir** en la lista de ventas recientes.
