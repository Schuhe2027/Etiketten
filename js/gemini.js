// Modul: Gemini-Analyse
// GEMINI API ANALYSE
// ==========================================
async function analyzeLabelImage(base64Data) {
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

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const payload = {
        contents: [
            {
                role: 'user',
                parts: [
                    {
                        text: 'Lies aus diesem Etikett NUR den Wert rechts neben "Style.:" (inklusive eventueller Leerzeichen) und den Wert rechts neben "Color:". Ignoriere alle anderen Felder.'
                    },
                    {
                        inlineData: {
                            mimeType: 'image/jpeg',
                            data: base64Data
                        }
                    }
                ]
            }
        ],
        generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'OBJECT',
                properties: {
                    style: { type: 'STRING' },
                    color: { type: 'STRING' }
                },
                required: ['style', 'color']
            }
            // Hinweis: Kein thinkingConfig/thinkingBudget senden. Gemini 3.x (u.a. 3.5 Flash-Lite)
            // lehnt das alte thinkingBudget mit HTTP 400 ab. Flash-Lite nutzt standardmäßig
            // minimales Thinking – genau das, was für das Etiketten-Auslesen gewünscht ist.
        }
    };

    try {
        const result = await fetchWithRetry(url, payload, 2);
        const candidate = result && result.candidates && result.candidates[0];
        const rawText = candidate && candidate.content && candidate.content.parts && candidate.content.parts[0] && candidate.content.parts[0].text;

        if (!rawText) {
            throw new Error('Leere Antwort von der KI erhalten.');
        }

        let parsed = null;
        try {
            parsed = JSON.parse(rawText);
        } catch (jsonErr) {
            throw new Error('Antwortformat konnte nicht gelesen werden.');
        }

        const extractedStyle = formatStyle(parsed.style || '');
        const extractedColor = (parsed.color || '').trim();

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
                throw new Error('Serverfehler 429: Too many requests (Limit erreicht).');
            }

            if (!response.ok) {
                let errDetail = '';
                try {
                    const errJson = await response.json();
                    errDetail = (errJson && errJson.error && errJson.error.message) ? ` – ${errJson.error.message}` : '';
                } catch (_) {}
                throw new Error(`API-Fehler (${response.status})${errDetail}`);
            }

            return await response.json();
        } catch (err) {
            if (attempt < maxRetries && /429|network|fetch/i.test(err.message || '')) {
                attempt++;
                const waitMs = 1500 * Math.pow(2, attempt - 1);
                await new Promise(r => setTimeout(r, waitMs));
                continue;
            }
            throw err;
        }
    }
}
