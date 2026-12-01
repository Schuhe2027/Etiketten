// Modul: Export: Herunterladen & Teilen
function buildCells(usedStart) {
    const ordered = [...scannedItems].reverse(); // ältester Scan zuerst
    return Array(usedStart - 1).fill(null).concat(ordered);
}

async function buildOdtBlob(usedStart) {
    const zip = new JSZip();
    // OpenDocument-Standard verlangt 'mimetype' als ersten Eintrag ohne Komprimierung
    zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
    zip.file('content.xml', buildOdtContentXml(buildCells(usedStart)));
    zip.folder('META-INF').file('manifest.xml', buildOdtManifestXml());
    zip.file('styles.xml', buildOdtStylesXml());
    const blob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/vnd.oasis.opendocument.text'
    });
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 5).replace(':', '-');
    return { blob, filename: `Etiketten_Scan_${dateStr}_${timeStr}.odt` };
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportODT() {
    if (scannedItems.length === 0) return;
    if (typeof JSZip === 'undefined') {
        showToast('ODT-Bibliothek (JSZip) konnte nicht geladen werden.', 'error');
        return;
    }
    try {
        const used = effectiveStart();
        const { blob, filename } = await buildOdtBlob(used);
        downloadBlob(blob, filename);
        showToast('ODT-Datei wurde heruntergeladen!', 'success');
        commitExport(used);
    } catch (err) {
        showToast('Fehler beim Erstellen der ODT-Datei.', 'error');
    }
}

async function shareODT() {
    if (scannedItems.length === 0) return;
    if (typeof JSZip === 'undefined') {
        showToast('ODT-Bibliothek (JSZip) konnte nicht geladen werden.', 'error');
        return;
    }
    if (!navigator.share) {
        showToast('Teilen nicht verfügbar (Seite muss über https geöffnet werden). Nutze „ODT laden“.', 'error');
        return;
    }
    try {
        const used = effectiveStart();
        const { blob, filename } = await buildOdtBlob(used);
        // Manche Android-Browser erlauben den ODT-Typ nicht -> weitere Typen probieren
        let file = null;
        for (const type of ['application/vnd.oasis.opendocument.text', 'application/zip', 'application/octet-stream']) {
            const f = new File([blob], filename, { type });
            if (navigator.canShare && navigator.canShare({ files: [f] })) { file = f; break; }
        }
        if (!file) {
            downloadBlob(blob, filename);
            commitExport(used);
            showToast('Dein Browser erlaubt kein Teilen dieser Datei – sie wurde heruntergeladen. Teile sie aus dem Download-Ordner.', 'info');
            return;
        }
        await navigator.share({ files: [file], title: filename });
        commitExport(used);
    } catch (err) {
        if (err && err.name === 'AbortError') return; // vom Nutzer abgebrochen
        showToast('Teilen fehlgeschlagen: ' + ((err && (err.name + ' ' + err.message)) || 'unbekannt'), 'error');
    }
}
