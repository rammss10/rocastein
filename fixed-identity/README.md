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
