(() => {
  const status = document.getElementById('updateStatus');
  const install = document.getElementById('updateNow');
  const check = document.getElementById('checkUpdate');

  async function refresh() {
    install.hidden = true;
    check.disabled = true;
    status.textContent = 'Buscando nueva versión…';
    try {
      const result = await chrome.runtime.sendMessage({type: 'roc-update-check'});
      if (!result?.ok) throw Error(result?.message || 'ROCASTEIN no respondió.');
      status.textContent = result.available
        ? 'Nueva versión ' + result.version + ' disponible.'
        : 'Versión ' + result.installed + ' · Estás al día.';
      install.hidden = !result.available;
      install.disabled = result.busy;
    } catch (error) {
      status.textContent = 'No se pudo verificar: ' + error.message;
    } finally {
      check.disabled = false;
    }
  }

  check.onclick = refresh;
  install.onclick = async () => {
    if (!confirm('Guarda el trazado y cualquier formulario abierto antes de continuar. La pestaña actual de WebCeph se recargará al terminar. ¿Continuar?')) return;
    install.disabled = true;
    check.disabled = true;
    status.textContent = 'Descargando y verificando… No cierres Chrome.';
    try {
      const result = await chrome.runtime.sendMessage({type: 'roc-update-apply', confirmed: true});
      status.textContent = result.message;
      if (result.ok) {
        install.hidden = true;
        return;
      }
    } catch {
      status.textContent = 'No se pudo confirmar la actualización. Reabre el panel y comprueba la versión.';
    }
    install.disabled = false;
    check.disabled = false;
  };

  refresh();
})();
