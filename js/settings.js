// Modul: API-Key & Einstellungen
function getApiKey() {
    try {
        return localStorage.getItem(STORAGE_KEY_API) || '';
    } catch (e) {
        return '';
    }
}

function saveApiKey() {
    const input = document.getElementById('api-key-input');
    const val = (input.value || '').trim();
    try {
        if (val) {
            localStorage.setItem(STORAGE_KEY_API, val);
        } else {
            localStorage.removeItem(STORAGE_KEY_API);
        }
        closeSettingsModal();
        showToast('API-Key gespeichert.', 'success');
        warmUpGemini(true);
    } catch (e) {
        showToast('Konnte API-Key nicht speichern.', 'error');
    }
}

function openSettingsModal() {
    document.getElementById('api-key-input').value = getApiKey();
    if (typeof renderTimingLog === 'function') renderTimingLog();
    const modal = document.getElementById('settings-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeSettingsModal() {
    const modal = document.getElementById('settings-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}
