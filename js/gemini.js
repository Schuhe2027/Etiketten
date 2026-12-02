// Modul: Gemini-Analyse
// GEMINI API ANALYSE
// ==========================================
const GEMINI_PROMPT = 'Lies aus diesem Etikett NUR den Wert rechts neben "Style.:" (inklusive eventueller Leerzeichen) und den Wert rechts neben "Color:". Ignoriere alle anderen Felder. Antworte ausschließlich mit einem JSON-Objekt der Form {"s":"<Style>","c":"<Color>"}.';

// Stufen für die Anfrage-Konfiguration. Bei HTTP 400 wird automatisch die nächste,
// einfachere Stufe versucht. Die zuletzt funktionierende Stufe wird für die Sitzung gemerkt.
let geminiConfigLevel = 0;

function buildGenerationConfig(level) {
    if (level === 0) {
        // Minimale Denktiefe für schnelle Etiketten-Extraktion bei Gemini 3.x
        return {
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

    try {
        // Bild kann noch in der Kodierung sein (Promise) – Overlay ist dann schon sichtbar
        const base64Data = await base64Input;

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
                    substatus.textContent = 'Anfrage abgelehnt (400) – versuche einfachere Variante…';
                    continue;
                }
                throw err;
            }
        }
        if (!result && lastErr) throw lastErr;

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
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (response.status === 429) {
                if (attempt < maxRetries) {
                    attempt++;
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
                const waitMs = 1500 * Math.pow(2, attempt - 1);
                await new Promise(r => setTimeout(r, waitMs));
                continue;
            }
            throw err;
        }
    }
}
