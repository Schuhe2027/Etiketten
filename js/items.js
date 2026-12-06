// Modul: Prüfen, Duplikate & Liste
// PRÜFEN, DUPLIKATE & LISTE VERWALTEN
// ==========================================
function openReviewModal(styleVal, colorVal, editIdx = null, isManual = false) {
    editingIndex = editIdx;
    reviewMode = editIdx !== null ? 'edit' : (isManual ? 'manual' : 'scan');
    const modal = document.getElementById('review-modal');
    const title = document.getElementById('review-modal-title');
    const styleInput = document.getElementById('input-style');
    const colorInput = document.getElementById('input-color');

    if (editIdx !== null) {
        title.textContent = 'Eintrag bearbeiten';
    } else if (isManual) {
        title.textContent = 'Manuell hinzufügen';
    } else {
        title.textContent = 'Scan prüfen';
    }

    styleInput.value = styleVal || '';
    colorInput.value = colorVal || '';

    updateStyleFormatWarning();
    checkDuplicateLive();

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => styleInput.focus(), 50);
}

function closeReviewModal() {
    const modal = document.getElementById('review-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    editingIndex = null;

    // Sicherstellen, dass die Live-Kamera weiterläuft
    if (!isStreamActive()) {
        startCamera(true);
    }
}

// Nur beim KI-Scan: Style nur Ziffern, alles andere -> Leerzeichen
function onStyleInput() {
    if (reviewMode === 'scan') {
        const el = document.getElementById('input-style');
        const cleaned = el.value.replace(/[^0-9 ]/g, ' ');
        if (cleaned !== el.value) {
            const pos = el.selectionStart;
            el.value = cleaned;
            try { el.setSelectionRange(pos, pos); } catch (_) {}
        }
    }
    updateStyleFormatWarning();
    checkDuplicateLive();
}

// Style-Format (nur Scan). Die Formatierung ist idempotent: ein zweiter Durchlauf ändert nichts mehr.
//  - Nummer ohne Leerzeichen: Gruppen füllen sich der Reihe nach
//      beginnt mit 0: 0 entfällt -> "xx xxxx  xxxx"  (z. B. 027 1001 -> 27 1001)
//      sonst:                       "xxx xxx  xxxx"  (z. B. 271098  -> 271 098)
//    Hat die Nummer mehr als 10 Ziffern, bleibt sie unverändert.
//  - Nummer mit Leerzeichen: Gruppierung wird übernommen (führende 0 entfällt trotzdem),
//    Nicht-Ziffern -> Leerzeichen.
// Immer gilt: Steht eine 4-stellige Gruppe am Ende, folgen davor genau 2 Leerzeichen.
function styleGroups(raw) {
    let digits = String(raw || '').replace(/[^0-9]/g, '').replace(/^0+/, '');
    const sizes = String(raw || '').replace(/[^0-9]/g, '').startsWith('0') ? [2, 4, 4] : [3, 3, 4];
    return { digits, sizes };
}

function formatStyle(raw) {
    const cleaned = String(raw || '').replace(/[^0-9]+/g, ' ').trim();
    if (!cleaned) return '';

    // Mit Leerzeichen: Gruppen übernehmen
    if (cleaned.includes(' ')) {
        const tokens = cleaned.split(' ');
        tokens[0] = tokens[0].replace(/^0+/, '');
        const groups = tokens.filter(t => t !== '');
        return ensureStyleSpacing(groups.join(' '));
    }

    // Ohne Leerzeichen: Gruppen nach Schema bilden
    const { digits, sizes } = styleGroups(cleaned);
    if (!digits || digits.length > 10) return cleaned;
    const parts = [];
    let pos = 0;
    for (const n of sizes) {
        if (pos >= digits.length) break;
        parts.push(digits.slice(pos, pos + n));
        pos += n;
    }
    return ensureStyleSpacing(parts.join(' '));
}

// true, wenn die Nummer nicht mehr Ziffern hat als das Format hergibt (kürzer ist ok)
function isStyleFormatValid(raw) {
    return styleGroups(raw).digits.length <= 10;
}

// Hinweis im Prüf-Dialog (nur im Scan-Modus, da nur dort formatiert wird)
function updateStyleFormatWarning() {
    const el = document.getElementById('style-format-warning');
    if (!el) return;
    const value = document.getElementById('input-style').value;
    if (reviewMode === 'scan' && !isStyleFormatValid(value)) {
        el.classList.remove('hidden');
    } else {
        el.classList.add('hidden');
    }
}

function checkDuplicateLive() {
    if (typeof updatePriceHint === 'function') updatePriceHint();
    const styleNorm = normalizeStyleCompare(document.getElementById('input-style').value);
    const colorNorm = normalizeCompare(document.getElementById('input-color').value);
    const warningEl = document.getElementById('duplicate-warning');

    if (!styleNorm && !colorNorm) {
        warningEl.classList.add('hidden');
        return false;
    }

    const isDup = scannedItems.some((item, idx) => {
        if (editingIndex !== null && idx === editingIndex) return false;
        return normalizeStyleCompare(item.style) === styleNorm && normalizeCompare(item.color) === colorNorm;
    });

    if (isDup) {
        warningEl.classList.remove('hidden');
    } else {
        warningEl.classList.add('hidden');
    }
    return isDup;
}

function saveReviewedItem() {
    let styleVal = (document.getElementById('input-style').value || '').trim();
    if (reviewMode === 'scan') styleVal = formatStyle(styleVal);
    const colorVal = (document.getElementById('input-color').value || '').trim();

    if (!styleVal && !colorVal) {
        showToast('Bitte mindestens Style oder Color ausfüllen.', 'error');
        return;
    }

    if (editingIndex !== null) {
        scannedItems[editingIndex] = {
            ...scannedItems[editingIndex],
            style: styleVal,
            color: colorVal
        };
        showToast('Eintrag aktualisiert.', 'success');
    } else {
        scannedItems.unshift({
            id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
            style: styleVal,
            color: colorVal,
            timestamp: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
        });
        showToast('Gespeichert!', 'success');
    }

    saveItemsToStorage();
    renderItemsList();
    closeReviewModal();
}

function deleteItem(index) {
    if (index < 0 || index >= scannedItems.length) return;
    scannedItems.splice(index, 1);
    saveItemsToStorage();
    renderItemsList();
    showToast('Eintrag gelöscht.', 'info');
}

function clearAllItems() {
    if (scannedItems.length === 0) return;
    scannedItems = [];
    saveItemsToStorage();
    renderItemsList();
    showToast('Alle Einträge wurden gelöscht.', 'info');
}

function renderItemsList() {
    const listEl = document.getElementById('items-list');
    const badgeEl = document.getElementById('scan-count-badge');
    const exportBtn = document.getElementById('export-btn');
    const clearBtn = document.getElementById('clear-all-btn');

    const count = scannedItems.length;
    badgeEl.textContent = `${count} ${count === 1 ? 'Scan' : 'Scans'}`;
    exportBtn.disabled = count === 0;
    document.getElementById('share-btn').disabled = count === 0;
    document.getElementById('print-btn').disabled = count === 0;
    clearBtn.disabled = count === 0;

    if (count === 0) {
        listEl.innerHTML = `
            <div id="empty-state" class="bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl p-6 text-center">
                <p class="text-sm text-slate-400">Noch keine Etiketten erfasst.</p>
                <p class="text-xs text-slate-500 mt-1">Scanne ein Etikett, um Style &amp; Color zu speichern.</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = scannedItems.map((item, idx) => {
        const isDupInList = scannedItems.some((other, oIdx) =>
            oIdx !== idx &&
            normalizeStyleCompare(other.style) === normalizeStyleCompare(item.style) &&
            normalizeCompare(other.color) === normalizeCompare(item.color)
        );

        return `
            <div class="bg-slate-900 border ${isDupInList ? 'border-amber-500/50' : 'border-slate-800'} rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div class="min-w-0 flex-1" onclick="openReviewModal('${escapeAttr(item.style)}', '${escapeAttr(item.color)}', ${idx}, false)">
                    <div class="flex items-center gap-2">
                        <span class="text-xs font-mono text-slate-500">#${count - idx}</span>
                        <span class="font-mono font-bold text-sm text-white truncate" style="white-space:pre;">${escapeHtml(ensureStyleSpacing(item.style) || '—')}</span>
                        ${isDupInList ? '<span class="text-[10px] font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">Duplikat</span>' : ''}
                    </div>
                    <div class="text-xs text-slate-300 truncate mt-0.5 pl-6">
                        Color: <span class="font-semibold text-blue-300">${escapeHtml(item.color || '—')}</span>
                    </div>
                    ${priceBadgeHtml(item)}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button onclick="openReviewModal('${escapeAttr(item.style)}', '${escapeAttr(item.color)}', ${idx}, false)" aria-label="Bearbeiten" class="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path>
                        </svg>
                    </button>
                    <button onclick="deleteItem(${idx})" aria-label="Löschen" class="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                        </svg>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function loadItemsFromStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY_ITEMS);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                scannedItems = parsed;
            }
        }
    } catch (e) {
        scannedItems = [];
    }
}

function saveItemsToStorage() {
    try {
        localStorage.setItem(STORAGE_KEY_ITEMS, JSON.stringify(scannedItems));
    } catch (e) {
        showToast('Konnte Liste nicht im Speicher sichern.', 'error');
    }
}
