// Modul: Gemini-Analyse
// GEMINI API ANALYSE
// ==========================================
const GEMINI_PROMPT = 'Lies aus diesem Etikett NUR den Wert rechts neben "Style.:" (inklusive eventueller Leerzeichen) und den Wert rechts neben "Color:". Ignoriere alle anderen Felder. Antworte ausschließlich mit einem JSON-Objekt der Form {"s":"<Style>","c":"<Color>"}.';

// Stufen für die Anfrage-Konfiguration. Bei HTTP 400 wird automatisch die nächste,
// einfachere Stufe versucht. Die zuletzt funktionierende Stufe wird für die Sitzung gemerkt.
let geminiConfigLevel = 0;

// ------------------------------------------
// ZEITMESSUNG (zum Ausschalten SHOW_SCAN_TIMING auf false setzen)
// ------------------------------------------
const SHOW_SCAN_TIMING = false;          // Einblendung nach jedem Scan
const STORAGE_KEY_TIMING = 'etiketten_scanner_timing_v1';
const TIMING_LOG_MAX = 10;
let scanTimingLog = [];                 // letzte Messungen, bleibt auch nach Neuladen erhalten
let geminiRetryCount = 0;
let scanTimingStart = 0;                // Startzeit des Scans (wird bei Aufnahme gesetzt)
const GEMINI_TIMEOUT_MS = 30000;        // Abbruch, wenn Gemini nicht antwortet

function fmtMs(ms) {
    return ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms';
}

function loadTimingLog() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY_TIMING);
        const arr = raw ? JSON.parse(raw) : [];
        scanTimingLog = Array.isArray(arr) ? arr.slice(-TIMING_LOG_MAX) : [];
    } catch (_) {
        scanTimingLog = [];
    }
}

function saveTimingLog() {
    try {
        localStorage.setItem(STORAGE_KEY_TIMING, JSON.stringify(scanTimingLog));
    } catch (_) {}
}

function timingLogText() {
    if (!scanTimingLog.length) return 'Noch keine Messungen vorhanden.';
    const lines = [`Scan-Zeitprotokoll | Modell ${GEMINI_MODEL}`];
    scanTimingLog.forEach(e => {
        lines.push(
            `${e.time} | Kodierung ${fmtMs(e.enc)} | Senden+Antwort ${fmtMs(e.net)} | ` +
            `Auswertung ${fmtMs(e.post)} | Gesamt ${fmtMs(e.total)} | ` +
            `${e.dims}, ${e.kb} KB | Wiederholungen ${e.retries} | Stufe ${e.level}`
        );
    });
    const totals = scanTimingLog.map(e => e.total);
    const nets = scanTimingLog.map(e => e.net);
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    lines.push(
        `Ø Gesamt ${fmtMs(avg(totals))} (min ${fmtMs(Math.min(...totals))}, max ${fmtMs(Math.max(...totals))}) | ` +
        `Ø Senden+Antwort ${fmtMs(avg(nets))} | n=${totals.length}`
    );
    return lines.join('\n');
}

function renderTimingLog() {
    const el = document.getElementById('timing-log');
    if (el) el.value = timingLogText();
}

function copyTimingLog() {
    const text = timingLogText();
    const fallback = () => {
        const el = document.getElementById('timing-log');
        if (!el) { showToast('Kopieren nicht möglich.', 'error'); return; }
        el.value = text;
        el.focus();
        el.select();
        try { el.setSelectionRange(0, text.length); } catch (_) {}
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) {}
        showToast(ok ? 'Protokoll kopiert.' : 'Bitte Text markieren und manuell kopieren.', ok ? 'success' : 'info');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
            .then(() => showToast('Protokoll kopiert.', 'success'))
            .catch(fallback);
    } else {
        fallback();
    }
}

function clearTimingLog() {
    scanTimingLog = [];
    saveTimingLog();
    renderTimingLog();
    showToast('Zeitprotokoll geleert.', 'info');
}

function reportScanTiming(t) {
    const canvas = document.getElementById('process-canvas');
    const kb = Math.round((t.b64Length * 0.75) / 1024);
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');

    const entry = {
        time: `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
        enc: Math.round(t.encoded - t.start),
        net: Math.round(t.response - t.encoded),
        post: Math.round(t.shown - t.response),
        total: Math.round(t.shown - t.start),
        dims: `${canvas.width}x${canvas.height}`,
        kb: kb,
        retries: geminiRetryCount,
        level: geminiConfigLevel
    };
    scanTimingLog.push(entry);
    if (scanTimingLog.length > TIMING_LOG_MAX) scanTimingLog.shift();
    saveTimingLog();
    renderTimingLog();
    console.log('[Scan-Zeit]', entry);

    if (SHOW_SCAN_TIMING) {
        const avg = scanTimingLog.reduce((a, e) => a + e.total, 0) / scanTimingLog.length;
        showToast(
            `Kodierung ${fmtMs(entry.enc)} · Senden+Antwort ${fmtMs(entry.net)} · ` +
            `Gesamt ${fmtMs(entry.total)} · Ø ${fmtMs(avg)} (n=${scanTimingLog.length}) · ${kb} KB` +
            (entry.retries ? ` · ${entry.retries}× Wiederholung` : ''),
            'info'
        );
    }
}

loadTimingLog();

function buildGenerationConfig(level) {
    if (level === 0) {
        // Minimale Denktiefe für schnelle Etiketten-Extraktion bei Gemini 3.x
        return {
            mediaResolution: 'MEDIA_RESOLUTION_LOW',
            thinkingConfig: {
                thinkingLevel: 'minimal'
            },
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'object',
                properties: {
                    s: { type: 'string' },
                    c: { type: 'string' }
                },
                required: ['s', 'c']
            }
        };
    }
    if (level === 1) {
        // Nur JSON-Modus, ohne Schema
        return { responseMimeType: 'application/json' };
    }
    // Stufe 2: gar keine generationConfig, JSON wird aus dem Text herausgelesen
    return null;
}

function buildPayload(base64Data, level) {
    const payload = {
        contents: [
            {
                role: 'user',
                parts: [
                    { inlineData: { mimeType: 'image/jpeg', data: base64Data } },
                    { text: GEMINI_PROMPT }
                ]
            }
        ]
    };
    const cfg = buildGenerationConfig(level);
    if (cfg) payload.generationConfig = cfg;
    return payload;
}

function parseGeminiJson(rawText) {
    try {
        return JSON.parse(rawText);
    } catch (_) {
        const match = String(rawText).match(/\{[\s\S]*\}/);
        if (match) {
            return JSON.parse(match[0]);
        }
        throw new Error('Antwortformat konnte nicht gelesen werden.');
    }
}

function geminiUrl(suffix = ':generateContent') {
    const apiKey = getApiKey();
    return `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}${suffix}?key=${encodeURIComponent(apiKey)}`;
}

// Verbindung vorwärmen (DNS, TLS, HTTP/2), damit der erste Scan nicht darauf warten muss.
//  - leichtgewichtig: GET auf die Modell-Metadaten (keine Tokens, kostenlos)
//  - mit withPreflight: zusätzlich ein winziger POST, damit der CORS-Preflight im Browser gecacht wird
let geminiLastWarm = 0;
let geminiLastPreflightWarm = 0;
function warmUpGemini(withPreflight = false) {
    if (!getApiKey()) return;
    const now = Date.now();

    if (withPreflight && now - geminiLastPreflightWarm > 10 * 60 * 1000) {
        geminiLastPreflightWarm = now;
        geminiLastWarm = now;
        fetch(geminiUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: '.' }] }],
                generationConfig: { maxOutputTokens: 1 }
            })
        }).catch(() => {});
        return;
    }

    if (now - geminiLastWarm < 30 * 1000) return;
    geminiLastWarm = now;
    fetch(geminiUrl(''), { method: 'GET' }).catch(() => {});
}

async function analyzeLabelImage(base64Input) {
    const apiKey = getApiKey();
    if (!apiKey) {
        openSettingsModal();
        showToast('Bitte zuerst deinen Gemini API-Key eingeben.', 'error');
        return;
    }

    const analyzingOverlay = document.getElementById('analyzing-overlay');
    const substatus = document.getElementById('analyze-substatus');
    analyzingOverlay.classList.remove('hidden');
    analyzingOverlay.classList.add('flex');
    substatus.textContent = 'Sende an Gemini…';

    const url = geminiUrl();
    const tStart = scanTimingStart || performance.now();
    scanTimingStart = 0;
    geminiRetryCount = 0;

    try {
        // Bild kann noch in der Kodierung sein (Promise) – Overlay ist dann schon sichtbar
        const base64Data = await base64Input;
        const tEncoded = performance.now();

        let result = null;
        let lastErr = null;

        for (let level = geminiConfigLevel; level <= 2; level++) {
            try {
                result = await fetchWithRetry(url, buildPayload(base64Data, level), 2);
                geminiConfigLevel = level; // funktionierende Stufe merken
                lastErr = null;
                break;
            } catch (err) {
                lastErr = err;
                if (err && err.status === 400 && level < 2) {
                    geminiRetryCount++;
                    substatus.textContent = 'Anfrage abgelehnt (400) – versuche einfachere Variante…';
                    continue;
                }
                throw err;
            }
        }
        if (!result && lastErr) throw lastErr;

        const tResponse = performance.now();

        const candidate = result && result.candidates && result.candidates[0];
        const parts = candidate && candidate.content && candidate.content.parts;
        // Gedankenteile (thought: true) überspringen, nur echten Text nehmen
        const textPart = parts && parts.find(p => p && typeof p.text === 'string' && !p.thought);
        const rawText = textPart && textPart.text;

        if (!rawText) {
            throw new Error('Leere Antwort von der KI erhalten.');
        }

        const parsed = parseGeminiJson(rawText);

        // Kurze Schlüssel (s/c); die langen Namen bleiben als Rückfall erhalten
        const extractedStyle = formatStyle(parsed.s ?? parsed.style ?? '');
        const extractedColor = String(parsed.c ?? parsed.color ?? '').trim();

        analyzingOverlay.classList.add('hidden');
        analyzingOverlay.classList.remove('flex');

        openReviewModal(extractedStyle, extractedColor, null, false);

        reportScanTiming({
            start: tStart,
            encoded: tEncoded,
            response: tResponse,
            shown: performance.now(),
            b64Length: base64Data.length
        });
    } catch (err) {
        analyzingOverlay.classList.add('hidden');
        analyzingOverlay.classList.remove('flex');

        const msg = (err && err.message) ? err.message : 'Unbekannter Fehler bei der Analyse.';
        showToast(msg, 'error');

        // Falls Live-Kamera pausiert wurde, im Hintergrund reaktivieren
        if (!isStreamActive()) {
            startCamera(true);
        }
    }
}

async function fetchWithRetry(url, payload, maxRetries = 2) {
    let attempt = 0;
    while (true) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
            let response;
            try {
                response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    signal: controller.signal
                });
            } catch (fe) {
                if (fe && fe.name === 'AbortError') {
                    const et = new Error('Zeitüberschreitung: Gemini hat nicht innerhalb von ' + (GEMINI_TIMEOUT_MS / 1000) + ' s geantwortet.');
                    et.status = 408;
                    throw et;
                }
                throw fe;
            } finally {
                clearTimeout(timer);
            }

            if (response.status === 429) {
                if (attempt < maxRetries) {
                    attempt++;
                    geminiRetryCount++;
                    const waitMs = 1500 * Math.pow(2, attempt - 1);
                    document.getElementById('analyze-substatus').textContent = `Rate-Limit (429) – neuer Versuch in ${Math.round(waitMs / 1000)}s…`;
                    await new Promise(r => setTimeout(r, waitMs));
                    continue;
                }
                const e429 = new Error('Serverfehler 429: Too many requests (Limit erreicht).');
                e429.status = 429;
                throw e429;
            }

            if (!response.ok) {
                let errDetail = '';
                try {
                    const errJson = await response.json();
                    errDetail = (errJson && errJson.error && errJson.error.message) ? ` – ${errJson.error.message}` : '';
                } catch (_) {}
                const e = new Error(`API-Fehler (${response.status})${errDetail}`);
                e.status = response.status;
                throw e;
            }

            return await response.json();
        } catch (err) {
            // Nur echte Netzwerkfehler wiederholen (HTTP-Fehler tragen einen status)
            if (!err.status && attempt < maxRetries && /network|fetch/i.test(err.message || '')) {
                attempt++;
                geminiRetryCount++;
                const waitMs = 1500 * Math.pow(2, attempt - 1);
                await new Promise(r => setTimeout(r, waitMs));
                continue;
            }
            throw err;
        }
    }
}
