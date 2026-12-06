// Modul: Preisliste (artikel.csv) & Option "Mit Preis drucken"
// Die CSV liegt neben der index.html und wird bei jedem Start frisch geladen.
// Abhängigkeiten: utils.js (escapeHtml), items.js (renderItemsList)
const PRICE_CSV_URL = 'artikel.csv';
const STORAGE_KEY_PRICE_ON = 'etiketten_scanner_withprice_v1';
const STORAGE_KEY_PRICE_CSV = 'etiketten_scanner_pricecsv_v1';

let withPrice = true;     // Standard: aktiv
let priceMap = null;      // Map: 10-stellige Artikelnummer -> Preistext
let priceInfo = { stand: '', fromCache: false };

// Nur Ziffern; Nummern unter 10 Stellen (z. B. 9) bekommen vorn Nullen -> immer 10 Stellen
function normArticle(raw) {
    const d = String(raw || '').replace(/\D/g, '');
    if (!d) return '';
    return d.length < 10 ? d.padStart(10, '0') : d;
}

function parsePriceCsv(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
    if (!lines.length) return new Map();
    const sep = lines[0].includes(';') ? ';' : (lines[0].includes('\t') ? '\t' : ',');
    const map = new Map();
    lines.forEach((line, i) => {
        const cols = line.split(sep).map(c => c.replace(/^"|"$/g, '').trim());
        if (i === 0 && /\D/.test(cols[0])) return; // Kopfzeile
        const key = normArticle(cols[0]);
        const price = (cols[1] || '').replace('.', ',');
        if (key && price) map.set(key, price);
    });
    return map;
}

function formatStand(d) {
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

async function loadPriceList() {
    let text = null;
    let stand = formatStand(new Date());
    try {
        const res = await fetch(PRICE_CSV_URL, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        text = await res.text();
        const lm = res.headers.get('Last-Modified');
        if (lm && !isNaN(new Date(lm))) stand = formatStand(new Date(lm));
        if (parsePriceCsv(text).size === 0) throw new Error('leer');
        try { localStorage.setItem(STORAGE_KEY_PRICE_CSV, JSON.stringify({ text, stand })); } catch (e) {}
        priceInfo = { stand, fromCache: false };
    } catch (e) {
        // Fallback: zuletzt erfolgreich geladene Kopie (z. B. offline)
        text = null;
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_PRICE_CSV) || 'null');
            if (saved && saved.text) { text = saved.text; priceInfo = { stand: saved.stand, fromCache: true }; }
        } catch (e2) {}
    }
    priceMap = text ? parsePriceCsv(text) : null;
    updatePriceUi();
    renderItemsList();
    updatePriceHint();
}

function lookupPrice(style) {
    if (!priceMap) return null;
    const key = normArticle(style);
    return key ? (priceMap.get(key) || null) : null;
}

// Wird von ODT-/Druck-/PDF-Export und Liste genutzt: Preistext oder null (Option aus / nicht gefunden)
function getItemPrice(item) {
    return withPrice ? lookupPrice(item && item.style) : null;
}

function setWithPrice(on) {
    withPrice = !!on;
    try { localStorage.setItem(STORAGE_KEY_PRICE_ON, withPrice ? '1' : '0'); } catch (e) {}
    updatePriceUi();
    renderItemsList();
    updatePriceHint();
}

function updatePriceUi() {
    const cb = document.getElementById('price-toggle');
    const st = document.getElementById('price-status');
    if (cb) cb.checked = withPrice;
    if (!st) return;
    if (priceMap) {
        st.textContent = `Artikelliste: ${priceMap.size} Artikel · Stand ${priceInfo.stand}` + (priceInfo.fromCache ? ' (Offline-Kopie)' : '');
        st.className = 'text-[10px] font-normal text-slate-400';
    } else {
        st.textContent = 'artikel.csv nicht gefunden – es werden keine Preise gedruckt';
        st.className = 'text-[10px] font-normal text-amber-300';
    }
}

// Zeile in der Liste der erfassten Etiketten
function priceBadgeHtml(item) {
    if (!withPrice) return '';
    const p = lookupPrice(item.style);
    if (p) {
        return `<div class="text-xs text-slate-300 truncate mt-0.5 pl-6">VK: <span class="font-semibold text-emerald-300">${escapeHtml(p)} €</span></div>`;
    }
    return `<div class="text-xs text-amber-300 truncate mt-0.5 pl-6">${priceMap ? 'kein Preis in Artikelliste' : 'Artikelliste nicht geladen'}</div>`;
}

// Hinweis im Prüfdialog (live beim Tippen)
function updatePriceHint() {
    const el = document.getElementById('price-hint');
    const input = document.getElementById('input-style');
    if (!el || !input) return;
    if (!withPrice || !input.value.trim()) { el.classList.add('hidden'); return; }
    const p = lookupPrice(input.value);
    el.classList.remove('hidden');
    if (p) {
        el.className = 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 rounded-xl p-3 text-xs';
        el.innerHTML = `empf. VK: <span class="font-bold">${escapeHtml(p)} €</span>`;
    } else {
        el.className = 'bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-xl p-3 text-xs';
        el.innerHTML = priceMap
            ? '<span class="font-bold text-amber-300">Kein Preis in der Artikelliste.</span> Das Etikett wird ohne VK gedruckt.'
            : '<span class="font-bold text-amber-300">Artikelliste nicht geladen.</span> Das Etikett wird ohne VK gedruckt.';
    }
}

window.addEventListener('DOMContentLoaded', () => {
    try { withPrice = localStorage.getItem(STORAGE_KEY_PRICE_ON) !== '0'; } catch (e) {}
    updatePriceUi();
    loadPriceList();
});
