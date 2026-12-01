// Modul: Hilfsfunktionen & Toast
// HILFSFUNKTIONEN
// ==========================================
function normalizeCompare(str) {
    return (str || '').replace(/[-\/]/g, ' ').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Style-Vergleich: reine Zifferncodes werden über die Ziffern verglichen
// (Leerzeichen/Bindestriche egal; bei 11 Ziffern mit führender 0 entfällt die 0).
// Alles andere (z. B. mit Buchstaben) wird wie normalizeCompare behandelt.
function normalizeStyleCompare(str) {
    const s = String(str || '');
    if (/^[\d\s\-\/]*$/.test(s)) {
        let d = s.replace(/\D/g, '');
        if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
        return d;
    }
    return normalizeCompare(s);
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
    return String(str)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;');
}

let toastTimer = null;
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;

    toast.className = 'fixed top-16 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold transition-all max-w-[90vw] text-center border ';
    if (type === 'error') {
        toast.className += 'bg-rose-950 text-rose-100 border-rose-700';
    } else if (type === 'success') {
        toast.className += 'bg-emerald-950 text-emerald-100 border-emerald-700';
    } else {
        toast.className += 'bg-slate-800 text-slate-100 border-slate-700';
    }

    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.add('hidden');
    }, 3200);
}
