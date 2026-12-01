# Migración de identidad ROCASTEIN

Identificador estable: mebhddhipdiaojljkgggecagpbnajdgg.
El campo key público del manifiesto fija este identificador en instalaciones unpacked. El cliente OAuth de tipo Extensión de Chrome debe registrarse una sola vez con ese ID.

No es una versión instalable. El catálogo latest.json sigue sin cambios. No aplicar el manifiesto de preparación a instalaciones actuales: Chrome almacena datos por ID y el host nativo requiere autorización del nuevo origen. La migración deberá conservar los bancos locales, los ajustes y el formulario vinculado; validar la nueva instalación antes de retirar la antigua. Para la transferencia de patrones clínicos se conserva la opción cifrada de 5.8.1.7+ y se exige autorización. Nunca copiar tokens OAuth ni publicar referencias en GitHub. La instalación unpacked del nuevo ID requiere intervención inicial de usuario en Chrome; no forzar extensiones por políticas ni editar Secure Preferences. Preparar la configuración del host nativo para el ID fijo sin eliminar el origen anterior hasta comprobar la actualización. Los usuarios de prueba existentes y el alcance drive.file se conservan.
