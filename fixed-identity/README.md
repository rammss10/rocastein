# ROCASTEIN Universal — piloto de migración
Identificador fijo: mebhddhipdiaojljkgggecagpbnajdgg. Cliente OAuth universal registrado; conserva los usuarios de prueba y drive.file.

## Una sola vez en cada Chrome antiguo
1. Guarda los trazados y cierra las pestañas de WebCeph. Actualiza la extensión antigua a 5.8.1.10 desde su botón.
2. Ejecuta [INSTALAR_ROCASTEIN_UNIVERSAL.cmd](INSTALAR_ROCASTEIN_UNIVERSAL.cmd) en Windows. Descarga el paquete verificado, instala el actualizador universal en una carpeta separada y copia al portapapeles la ruta.
3. En chrome://extensions, carga descomprimida esa carpeta. La instalación manual inicial es una restricción de Chrome para extensiones no publicadas. No cambies el ID antiguo ni lo desinstales.
4. En Universal, Migrar a ROCASTEIN Universal → Recibir aprendizaje. En la extensión antigua, Migrar a ROCASTEIN Universal → Transferir a Universal. Comprueba el número de referencias.
5. Desactiva (no desinstales) la extensión antigua, vuelve a WebCeph y comprueba calibración, Forms y referencias. Conecta Google solo con autorización para tratamiento de los datos. Comprueba el actualizador.
6. Las siguientes actualizaciones de Universal usarán latest-universal.json y su propio host nativo, sin cambiar el ID.

La versión anterior conserva su canal latest.json. No se copian tokens OAuth ni pacientes, ni se envía el aprendizaje a GitHub. Se trasladan referencias locales, URL del formulario vinculado y preferencia de calibración. No se trasladan todas las preferencias ni datos de sesión. El puente se limita a los dos IDs antiguos conocidos. No es una migración silenciosa.

## Estado
Paquetes e integridad verificados; pruebas de transferencia con datos sintéticos. El instalador y el nuevo host nativo no han sido probados en Windows real; es necesario probarlos primero en una PC. OAuth real y descubrimiento de archivos compartidos con drive.file siguen pendientes. Los datos clínicos solo se sincronizan con autorización aplicable. No eliminar clientes OAuth antiguos ni instalaciones antiguas hasta verificar todo.

## Base inicial para Auto Rocabado sin cuenta de Google

El mantenedor puede preparar un ZIP privado desde una exportación `.roca` autorizada. El archivo de salida incorpora los patrones sin cifrar para que la extensión los pueda leer localmente. Entrega ese ZIP solamente a destinatarios autorizados. Para distribuir código a través de GitHub, genera el paquete sin `--referencias`.

```bash
python fixed-identity/preparar_base_inicial.py --referencias ROCASTEIN_aprendizaje.roca --salida ROCASTEIN_Universal_Privado.zip
```

El preparador pide la contraseña localmente y usa la biblioteca Python `cryptography` al abrir el archivo cifrado. En una PC nueva, extrae el ZIP exterior, ejecuta el instalador con `ROCASTEIN_base.zip` al lado y carga en Chrome la ruta que copia el instalador. Después ya puedes abrir **Auto Rocabado** desde la guía. El instalador instala también el actualizador de Windows. Chrome memoriza la base en un almacenamiento independiente, que queda disponible cuando una actualización de la misma instalación reemplaza los archivos. La base inicial complementa las referencias preferidas del usuario hasta seis y el sincronizador solo recibe referencias aprendidas o importadas en esa PC.

## Prueba del ajuste de trazado automático

La v5.8.2.1 amplía la búsqueda local de las propuestas revisadas y usa la coincidencia visual centrada en el punto para elegir el ajuste. Tras revisar las propuestas, **Aplicar propuestas revisadas** coloca los puntos en WebCeph. El ajuste se ha comparado con la versión previa en imágenes sintéticas.

Para probar sobre la instalación habitual de Windows, genera el paquete con `--actualizar-windows`, extrae todo y ejecuta `ACTUALIZAR_ROCASTEIN.cmd` con `ROCASTEIN_actualizacion.zip` al lado. El actualizador mantiene la ruta y la identidad de Chrome y deja una copia de los archivos anteriores. Recarga la extensión desde `chrome://extensions` al terminar.
