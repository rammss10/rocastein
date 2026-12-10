# ROCASTEIN

Anticipa los fallos y reduce el trabajo manual del usuario. Al corregir un problema, revisa los pasos anteriores y posteriores del mismo flujo. Prioriza las escrituras duplicadas, los destinos incorrectos y los bloqueos que obligan a empezar de nuevo.

Para el importador, comprueba cómo responde cada etapa si WebCeph vuelve a la lista, la pestaña se cierra, falta una respuesta o se vuelve a abrir el panel. El resultado debe conservar el último estado comprobable y ofrecer una acción concreta. Ante un envío incierto, consulta el estado en WebCeph antes de repetir una escritura.

Antes de publicar un cambio del importador, ejecuta `node --test fixed-identity/tests/importador.test.cjs` con Node.js y `unzip` disponibles. Las pruebas se ejecutan sobre el ZIP apuntado por el catálogo. Añade casos simulados para los fallos que el cambio corrige y comprueba por separado la descarga del catálogo y del ZIP. Indica qué se verificó con datos simulados y qué se comprobó en WebCeph.
