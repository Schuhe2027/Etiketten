// Modul: Export: Herunterladen, Teilen & Drucken
// Abhängigkeiten: odt.js (ODT_LAYOUT, XML-Builder), startpos.js (effectiveStart, commitExport),
//                 items.js (scannedItems), utils.js (escapeHtml, showToast)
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
// WAS:   "Drucken" öffnet direkt den Druckdialog des Handys mit dem Etikettenbogen (A4, 4 x 10).
// WIE:   Der Bogen wird als verstecktes <div id="print-sheet"> in DIESE Seite gebaut. Per @media print
//        wird alles andere ausgeblendet und nur der Bogen gedruckt. Maße kommen aus ODT_LAYOUT (odt.js),
//        das Layout ist also identisch zur ODT. Kein iframe, keine Datei, keine Zusatzbibliothek.
// HINWEIS: Browser erlauben kein stilles Drucken. Der Druckdialog erscheint immer; dort "Tatsächliche
//        Größe / 100 %" wählen und keine Ränder skalieren.

const PRINT_SHEET_ID = 'print-sheet';
const PRINT_STYLE_ID = 'print-sheet-style';

// Eine Etikettenzelle (3 Textzeilen) an ihrer absoluten Position im Raster
function buildLabelCellHtml(item, index) {
    const L = ODT_LAYOUT;
    const left = ((index % L.cols) * L.colW).toFixed(2);
    const top = (Math.floor(index / L.cols) * L.rowH).toFixed(2);
    return `<div class="lbl-cell" style="left:${left}pt;top:${top}pt">`
        + '<p class="lbl-hdr">INGO KLÜPPELBERG</p>'
        + `<p class="lbl-sty">${keepSpaces(escapeHtml(ensureStyleSpacing(item.style)))}</p>`
        + `<p class="lbl-col">${escapeHtml((item.color || '').trim())}</p>`
        + (getItemPrice(item) ? `<p class="lbl-vk"><span class="lbl-vk-s">empf. </span>VK: ${escapeHtml(getItemPrice(item))} €</p>` : '')
        + '</div>';
}

// Alle Seiten des Bogens. orderedItems enthält vorn null-Platzhalter (leere Etiketten bis zur Startposition).
function buildSheetPagesHtml(orderedItems) {
    const L = ODT_LAYOUT;
    const perPage = L.cols * L.rows;
    const pageCount = Math.max(1, Math.ceil(orderedItems.length / perPage));
    let pages = '';
    for (let p = 0; p < pageCount; p++) {
        let cells = '';
        for (let i = 0; i < perPage; i++) {
            const item = orderedItems[p * perPage + i];
            if (item) cells += buildLabelCellHtml(item, i);
        }
        pages += `<div class="lbl-page"><div class="lbl-grid">${cells}</div></div>`;
    }
    return pages;
}

// CSS: am Bildschirm unsichtbar, im Druck ist nur der Bogen sichtbar
function buildPrintCss() {
    const L = ODT_LAYOUT;
    const S = '#' + PRINT_SHEET_ID;
    return `
@media screen { ${S} { display: none; } }
@media print {
    @page { size: A4 portrait; margin: 0; }
    html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; min-height: 0 !important; display: block !important; }
    body > *:not(${S}) { display: none !important; }
    ${S} { display: block; font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    ${S} .lbl-page { position: relative; width: ${L.pageW}pt; height: ${L.pageH}pt; overflow: hidden; break-after: page; page-break-after: always; }
    ${S} .lbl-page:last-child { break-after: auto; page-break-after: auto; }
    ${S} .lbl-grid { position: absolute; left: ${L.marginLeft}pt; top: ${L.marginTop}pt; }
    ${S} .lbl-cell { position: absolute; width: ${L.colW}pt; height: ${L.rowH}pt; overflow: hidden; }
    ${S} .lbl-cell p { margin: 0; padding: 0; white-space: pre-wrap; }
    ${S} .lbl-hdr { margin-left: ${L.indentHdr}pt; font-size: ${L.sizeHdr}pt; line-height: ${L.lhHdr}pt; color: ${L.colorHdr}; font-weight: normal; }
    ${S} .lbl-sty { margin-left: ${L.indentSty}pt; font-size: ${L.sizeSty}pt; line-height: ${L.lhSty}pt; color: ${L.colorTxt}; font-weight: bold; }
    ${S} .lbl-cell p.lbl-vk { margin-left: ${L.indentCol}pt; margin-top: ${(2 * L.lhCol).toFixed(2)}pt; font-size: ${L.sizeCol}pt; line-height: ${L.lhCol}pt; color: ${L.colorTxt}; font-weight: normal; }
    ${S} .lbl-vk-s { font-size: 6pt; }
    ${S} .lbl-col { margin-left: ${L.indentCol}pt; font-size: ${L.sizeCol}pt; line-height: ${L.lhCol}pt; color: ${L.colorTxt}; font-weight: normal; }
}`;
}

// Legt Style-Tag und Bogen-Container an (einmalig) und füllt den Bogen neu
function mountPrintSheet(orderedItems) {
    let style = document.getElementById(PRINT_STYLE_ID);
    if (!style) {
        style = document.createElement('style');
        style.id = PRINT_STYLE_ID;
        document.head.appendChild(style);
    }
    style.textContent = buildPrintCss();

    let sheet = document.getElementById(PRINT_SHEET_ID);
    if (!sheet) {
        sheet = document.createElement('div');
        sheet.id = PRINT_SHEET_ID;
        sheet.setAttribute('aria-hidden', 'true');
        document.body.appendChild(sheet);
    }
    sheet.innerHTML = buildSheetPagesHtml(orderedItems);
}

// ---------- PDF (für die iPhone-Web-App) ----------
// In iOS-Web-Apps vom Home-Bildschirm funktioniert window.print() nicht. Dort wird stattdessen ein PDF
// erzeugt und das Teilen-Menü geöffnet (dort: "Drucken" oder "In Dateien sichern").
// Das PDF wird ohne Bibliothek geschrieben (Helvetica = Arial-Maße), Positionen aus ODT_LAYOUT.
function isStandaloneApp() {
    return window.navigator.standalone === true
        || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

function pdfEsc(str) {
    return String(str || '')
        .replace(/[\\()]/g, '\\$&')
        .replace(/[^\x20-\x7E\x80\xA0-\xFF]/g, '?'); // \x80 = Euro in WinAnsi
}

function buildPdfBlob(orderedItems) {
    const L = ODT_LAYOUT;
    const perPage = L.cols * L.rows;
    const pageCount = Math.max(1, Math.ceil(orderedItems.length / perPage));
    const grey = (hex) => (parseInt(hex.slice(1, 3), 16) / 255).toFixed(3);
    const gHdr = grey(L.colorHdr), gTxt = grey(L.colorTxt);
    // Grundlinien von der Zellenoberkante (wie im ODT-Layout)
    const baseHdr = 11.52, baseSty = 25.44, baseCol = 36.24;
    const baseVk = baseCol + 2 * L.lhCol + L.lhCol; // zwei Leerzeilen darunter

    const text = (font, size, g, x, yTop, str) => str
        ? `BT /${font} ${size} Tf ${g} g ${x.toFixed(2)} ${(L.pageH - yTop).toFixed(2)} Td (${pdfEsc(str)}) Tj ET\n`
        : '';

    const objs = []; // Index 0 = Objekt 1
    objs.push('<< /Type /Catalog /Pages 2 0 R >>');
    const kids = [];
    for (let p = 0; p < pageCount; p++) kids.push(`${5 + p * 2} 0 R`);
    objs.push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pageCount} >>`);
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    for (let p = 0; p < pageCount; p++) {
        let content = '';
        for (let i = 0; i < perPage; i++) {
            const item = orderedItems[p * perPage + i];
            if (!item) continue;
            const x0 = L.marginLeft + (i % L.cols) * L.colW;
            const y0 = L.marginTop + Math.floor(i / L.cols) * L.rowH;
            content += text('F1', L.sizeHdr, gHdr, x0 + L.indentHdr, y0 + baseHdr, 'INGO KL\xDCPPELBERG');
            content += text('F2', L.sizeSty, gTxt, x0 + L.indentSty, y0 + baseSty, ensureStyleSpacing(item.style));
            content += text('F1', L.sizeCol, gTxt, x0 + L.indentCol, y0 + baseCol, (item.color || '').trim());
            const vk = getItemPrice(item);
            if (vk) {
                content += `BT /F1 6 Tf ${gTxt} g ${(x0 + L.indentCol).toFixed(2)} ${(L.pageH - (y0 + baseVk)).toFixed(2)} Td (empf. ) Tj /F1 ${L.sizeCol} Tf (VK: ${pdfEsc(vk)} \x80) Tj ET\n`;
            }
        }
        const pageNo = 5 + p * 2;
        objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${L.pageW} ${L.pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageNo + 1} 0 R >>`);
        objs.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    }

    let pdf = '%PDF-1.4\n';
    const offsets = [];
    objs.forEach((o, idx) => {
        offsets.push(pdf.length);
        pdf += `${idx + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach(o => { pdf += String(o).padStart(10, '0') + ' 00000 n \n'; });
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xFF;
    return new Blob([bytes], { type: 'application/pdf' });
}

// Muss synchron aus dem Klick heraus laufen, sonst verweigert iOS das Teilen-Menü
function printViaPdf(used) {
    const blob = buildPdfBlob(buildCells(used));
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `Etiketten_${dateStr}.pdf`;
    const file = new File([blob], filename, { type: 'application/pdf' });

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: filename })
            .then(() => commitExport(used))
            .catch(err => {
                if (err && err.name === 'AbortError') return;
                showToast('Teilen fehlgeschlagen: ' + ((err && (err.name + ' ' + err.message)) || 'unbekannt'), 'error');
            });
        return;
    }
    // Fallback: PDF herunterladen
    downloadBlob(blob, filename);
    commitExport(used);
    showToast('PDF wurde heruntergeladen. Öffne es und drucke es von dort.', 'info');
}

function printLabels() {
    if (scannedItems.length === 0) return;
    try {
        const used = effectiveStart();
        if (isStandaloneApp() || typeof window.print !== 'function') {
            printViaPdf(used);
            return;
        }
        mountPrintSheet(buildCells(used));
        // Kurze Pause, damit der Browser den Bogen layouten kann (iOS Safari braucht das)
        setTimeout(() => {
            window.print();
            commitExport(used);
        }, 150);
    } catch (err) {
        showToast('Fehler beim Vorbereiten des Drucks.', 'error');
    }
}
