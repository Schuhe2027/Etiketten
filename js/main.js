// Modul: Start der App
// INITIALISIERUNG
// ==========================================
window.addEventListener('DOMContentLoaded', () => {
    loadItemsFromStorage();
    loadStartState();
    renderItemsList();
    updateStartLabel();

    const savedKey = getApiKey();
    if (!savedKey) {
        showToast('Hinweis: Bitte im Zahnrad-Menü deinen Gemini API-Key hinterlegen.', 'info');
    }

    // Versuch, die Kamera direkt beim Laden im Hintergrund zu starten
    startCamera(true);

    // Verbindung zur Gemini-API vorwärmen und währenddessen warm halten
    warmUpGemini(true);
    setInterval(() => {
        if (document.visibilityState === 'visible') warmUpGemini(false);
    }, 45 * 1000);
});

// Falls Seite nach Tab-Wechsel oder Kamera-App wieder sichtbar wird, Stream prüfen
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        if (!cameraStream || !isStreamActive()) {
            startCamera(true);
        }
        warmUpGemini(true);
    }
});
