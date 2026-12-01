globalThis.RocaVisualStarter = (() => {
  const STORE = 'rocaVisualStarterBankV1';
  const PACKAGED_STARTER = [];

  function packagedReferences() {
    return PACKAGED_STARTER.filter(reference => {
      try {
        RocaVisualReference.restore(reference);
        return true;
      } catch {
        return false;
      }
    });
  }

  async function read() {
    const saved = (await chrome.storage.local.get(STORE))[STORE];
    const packaged = packagedReferences();
    if (packaged.length) {
      if (JSON.stringify(saved) !== JSON.stringify(packaged)) {
        await chrome.storage.local.set({[STORE]: packaged});
      }
      return packaged;
    }
    return Array.isArray(saved) ? saved : [];
  }

  // Persist before a later update replaces the installed files.
  if (chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener(() => {
      read().catch(error => console.error('Base inicial de ROCASTEIN:', error));
    });
  }

  return {read};
})();
