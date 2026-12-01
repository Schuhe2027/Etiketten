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


// ---------- Drucken ----------
// Baut den Etikettenbogen als HTML mit denselben Maßen (pt) wie die ODT und öffnet den Druckdialog.
function buildPrintHtml(orderedItems) {
    const L = ODT_LAYOUT;
    const perPage = L.cols * L.rows;
    const pageCount = Math.max(1, Math.ceil(orderedItems.length / perPage));

    let pagesHtml = '';
    for (let p = 0; p < pageCount; p++) {
        let cells = '';
        for (let i = 0; i < perPage; i++) {
            const item = orderedItems[p * perPage + i];
            if (!item) continue; // leere Etiketten brauchen keinen Inhalt
            const col = i % L.cols;
            const row = Math.floor(i / L.cols);
            const left = (col * L.colW).toFixed(2);
            const top = (row * L.rowH).toFixed(2);
            cells += `<div class="cell" style="left:${left}pt;top:${top}pt">`
                + '<p class="hdr">INGO KLÜPPELBERG</p>'
                + `<p class="sty">${escapeHtml((item.style || '').trim())}</p>`
                + `<p class="col">${escapeHtml((item.color || '').trim())}</p>`
                + '</div>';
        }
        pagesHtml += `<div class="page"><div class="grid">${cells}</div></div>`;
    }

    return `<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><title>Etiketten</title>
<style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: Arial, Helvetica, sans-serif; }
    .page { position: relative; width: ${L.pageW}pt; height: ${L.pageH}pt; overflow: hidden; page-break-after: always; break-after: page; }
    .page:last-child { page-break-after: auto; break-after: auto; }
    .grid { position: absolute; left: ${L.marginLeft}pt; top: ${L.marginTop}pt; }
    .cell { position: absolute; width: ${L.colW}pt; height: ${L.rowH}pt; overflow: hidden; }
    .cell p { margin: 0; padding: 0; white-space: pre-wrap; }
    .hdr { margin-left: ${L.indentHdr}pt !important; font-size: ${L.sizeHdr}pt; line-height: ${L.lhHdr}pt; color: ${L.colorHdr}; font-weight: normal; }
    .sty { margin-left: ${L.indentSty}pt !important; font-size: ${L.sizeSty}pt; line-height: ${L.lhSty}pt; color: ${L.colorTxt}; font-weight: bold; }
    .col { margin-left: ${L.indentCol}pt !important; font-size: ${L.sizeCol}pt; line-height: ${L.lhCol}pt; color: ${L.colorTxt}; font-weight: normal; }
</style></head>
<body>${pagesHtml}</body></html>`;
}

function printLabels() {
    if (scannedItems.length === 0) return;
    try {
        const used = effectiveStart();
        const html = buildPrintHtml(buildCells(used));

        // Alten Druck-Frame entfernen, falls noch vorhanden
        const old = document.getElementById('print-frame');
        if (old) old.remove();

        const frame = document.createElement('iframe');
        frame.id = 'print-frame';
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
        document.body.appendChild(frame);

        frame.onload = () => {
            try {
                const win = frame.contentWindow;
                win.focus();
                win.print();
                commitExport(used);
            } catch (err) {
                showToast('Fehler beim Öffnen des Druckdialogs.', 'error');
            }
            // Frame erst später entfernen, damit der Druckdialog ihn noch nutzen kann
            setTimeout(() => frame.remove(), 60000);
        };
        frame.srcdoc = html;
    } catch (err) {
        showToast('Fehler beim Vorbereiten des Drucks.', 'error');
    }
}
