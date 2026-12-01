// Modul: Startposition auf dem Etikettenbogen
// ---------- Startposition ----------
function loadStartState() {
    try {
        const sp = parseInt(localStorage.getItem(STORAGE_KEY_START), 10);
        if (sp >= 1 && sp <= LABELS_PER_PAGE) startPos = sp;
        const le = localStorage.getItem(STORAGE_KEY_LASTEXP);
        if (le) lastExport = JSON.parse(le);
    } catch (e) {}
}

function saveStartState() {
    try {
        localStorage.setItem(STORAGE_KEY_START, String(startPos));
        localStorage.setItem(STORAGE_KEY_LASTEXP, JSON.stringify(lastExport));
    } catch (e) {}
}

function posText(n) {
    return `Nr. ${n} · Reihe ${Math.floor((n - 1) / 4) + 1}, Spalte ${((n - 1) % 4) + 1}`;
}

function updateStartLabel() {
    document.getElementById('start-pos-label').textContent = posText(startPos);
}

function openStartModal() {
    const grid = document.getElementById('start-grid');
    let html = '';
    for (let n = 1; n <= LABELS_PER_PAGE; n++) {
        const active = n === startPos;
        html += `<button onclick="setStartPos(${n})" class="h-11 rounded-lg text-sm font-mono font-bold border active:scale-95 transition ${active ? 'bg-blue-600 border-blue-400 text-white' : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'}">${n}</button>`;
    }
    grid.innerHTML = html;
    const m = document.getElementById('start-modal');
    m.classList.remove('hidden');
    m.classList.add('flex');
}

function closeStartModal() {
    const m = document.getElementById('start-modal');
    m.classList.add('hidden');
    m.classList.remove('flex');
}

function setStartPos(n) {
    startPos = n;
    saveStartState();
    updateStartLabel();
    closeStartModal();
    showToast('Start: ' + posText(n), 'success');
}

function listSignature() {
    return scannedItems.map(i => i.id).join('|');
}

// Wurde dieselbe Liste schon exportiert (z. B. erst Teilen, dann Drucken), gilt weiter die ursprüngliche Startposition
function effectiveStart() {
    if (lastExport && lastExport.sig === listSignature() && lastExport.next === startPos) {
        return lastExport.base;
    }
    return startPos;
}

function commitExport(usedStart) {
    const next = ((usedStart - 1 + scannedItems.length) % LABELS_PER_PAGE) + 1;
    lastExport = { sig: listSignature(), base: usedStart, next };
    startPos = next;
    saveStartState();
    updateStartLabel();
    showToast('Nächster freier Startplatz: ' + posText(next), 'info');
}
