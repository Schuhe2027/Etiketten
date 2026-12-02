// Modul: Kamera & Bilderfassung
// KAMERA-STEUERUNG & DIAGNOSE
// ==========================================
function isStreamActive() {
    if (!cameraStream) return false;
    const tracks = cameraStream.getVideoTracks();
    return tracks.length > 0 && tracks[0].readyState === 'live';
}

async function startCamera(silent = false) {
    const video = document.getElementById('camera-video');
    const placeholder = document.getElementById('camera-placeholder');
    const overlay = document.getElementById('scan-overlay');
    const captureBtn = document.getElementById('capture-btn');
    const statusText = document.getElementById('camera-status-text');
    const diagText = document.getElementById('camera-diag-text');

    if (isStreamActive()) {
        video.classList.remove('hidden');
        overlay.classList.remove('hidden');
        overlay.classList.add('flex');
        placeholder.classList.add('hidden');
        captureBtn.disabled = false;
        return;
    }

    // Diagnose bei fehlendem getUserMedia (z. B. unsicheres HTTP / lokale Datei)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const isInsecure = !window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
        diagText.classList.remove('hidden');
        if (isInsecure) {
            diagText.textContent = 'Live-Kamera blockiert: Der Browser erlaubt den direkten Kamerazugriff meist nur über HTTPS (oder localhost). Nutze alternativ „Foto / Kamera-App wählen“.';
        } else {
            diagText.textContent = 'Dieser Browser unterstützt keinen direkten Live-Kamerazugriff. Nutze „Foto / Kamera-App wählen“.';
        }
        if (!silent) {
            statusText.textContent = 'Live-Kamera nicht verfügbar';
        }
        captureBtn.disabled = true;
        return;
    }

    try {
        // Prüfen, ob überhaupt ein Videogerät vorhanden ist
        if (navigator.mediaDevices.enumerateDevices) {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoDevices = devices.filter(d => d.kind === 'videoinput');
            if (videoDevices.length === 0) {
                statusText.textContent = 'Keine Kamera am Gerät gefunden';
                diagText.classList.remove('hidden');
                diagText.textContent = 'Es wurde keine Kamera erkannt. Du kannst Fotos über „Foto / Kamera-App wählen“ laden oder Einträge manuell erfassen.';
                captureBtn.disabled = true;
                return;
            }
        }

        let stream = null;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: false
            });
        } catch (envErr) {
            // Fallback auf Standardkamera falls 'environment' nicht greift
            stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: false
            });
        }

        cameraStream = stream;
        video.srcObject = stream;
        await video.play();

        video.classList.remove('hidden');
        overlay.classList.remove('hidden');
        overlay.classList.add('flex');
        placeholder.classList.add('hidden');
        diagText.classList.add('hidden');
        captureBtn.disabled = false;
    } catch (err) {
        captureBtn.disabled = true;
        video.classList.add('hidden');
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
        placeholder.classList.remove('hidden');
        diagText.classList.remove('hidden');

        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
            statusText.textContent = 'Kamerazugriff verweigert oder blockiert';
            diagText.textContent = 'Bitte prüfe in den Browser-Einstellungen (Schloss-Symbol oben) und Android-App-Berechtigungen, ob die Kamera für diese Seite/App erlaubt ist.';
        } else if (err && (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError')) {
            statusText.textContent = 'Keine Kamera gefunden';
            diagText.textContent = 'Kein passendes Kameragerät verfügbar. Nutze „Foto / Kamera-App wählen“ oder die manuelle Eingabe.';
        } else if (err && err.name === 'NotReadableError') {
            statusText.textContent = 'Kamera wird bereits von einer anderen App genutzt';
            diagText.textContent = 'Schließe andere Kamera-Apps und tippe erneut auf „Kamera starten“.';
        } else {
            statusText.textContent = 'Live-Kamera konnte nicht gestartet werden';
            diagText.textContent = (!window.isSecureContext ? 'Hinweis: Auf Android erfordert die Live-Kamera meist HTTPS. ' : '') + 'Nutze alternativ „Foto / Kamera-App wählen“.';
        }

        if (!silent) {
            showToast('Live-Kamera konnte nicht gestartet werden.', 'error');
        }
    }
}

// ==========================================
// BILDERFASSUNG & KOMPRIMIERUNG
// ==========================================

// Ermittelt den Bereich des Videobilds, der im Zielrahmen sichtbar ist.
// Berücksichtigt object-cover (das Video wird im Container beschnitten/skaliert).
// Gibt null zurück, wenn der Bereich nicht sicher bestimmt werden kann -> dann ganzes Bild.
function getFrameCropRect(video) {
    const frame = document.getElementById('scan-frame');
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!frame || !vw || !vh) return null;

    const vr = video.getBoundingClientRect();
    const fr = frame.getBoundingClientRect();
    if (!vr.width || !vr.height || !fr.width || !fr.height) return null;

    const scale = Math.max(vr.width / vw, vr.height / vh);
    const offX = (vw * scale - vr.width) / 2;
    const offY = (vh * scale - vr.height) / 2;

    let sx = (fr.left - vr.left + offX) / scale;
    let sy = (fr.top - vr.top + offY) / scale;
    let sw = fr.width / scale;
    let sh = fr.height / scale;

    // Auf das Videobild begrenzen
    const x0 = Math.max(0, sx);
    const y0 = Math.max(0, sy);
    const x1 = Math.min(vw, sx + sw);
    const y1 = Math.min(vh, sy + sh);
    const clampedW = x1 - x0;
    const clampedH = y1 - y0;

    // Plausibilitätsprüfung: Der Rahmen muss (fast) komplett im Videobild liegen,
    // sonst stimmt die Berechnung nicht -> ganzes Bild senden.
    if (clampedW < 50 || clampedH < 50 || clampedW < sw * 0.9 || clampedH < sh * 0.9) return null;
    sx = x0; sy = y0; sw = clampedW; sh = clampedH;

    return { sx: Math.round(sx), sy: Math.round(sy), sw: Math.round(sw), sh: Math.round(sh) };
}

function captureLiveFrame() {
    const video = document.getElementById('camera-video');
    if (!isStreamActive() || !video.videoWidth || !video.videoHeight) {
        showToast('Kamera ist noch nicht bereit.', 'error');
        return;
    }

    scanTimingStart = performance.now();

    // Nur den Bereich im Zielrahmen senden: weniger Daten bei höherer Auflösung auf dem Etikett.
    const crop = getFrameCropRect(video);
    // Das Bild wird sofort (synchron) auf das Canvas gezeichnet, die Kodierung läuft danach asynchron.
    const base64Promise = drawImageToCompactBase64(
        video, video.videoWidth, video.videoHeight, crop, 768
    );
    analyzeLabelImage(base64Promise);
}

function handleFileSelect(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = ''; // Reset, damit dieselbe Datei erneut gewählt werden kann
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
            scanTimingStart = performance.now();
            analyzeLabelImage(drawImageToCompactBase64(img, img.naturalWidth, img.naturalHeight));
        };
        img.onerror = function () {
            showToast('Bild konnte nicht geladen werden.', 'error');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

// Zeichnet die Quelle (optional nur einen Ausschnitt) synchron aufs Canvas und
// liefert ein Promise mit dem Base64-JPEG (ohne Data-URL-Präfix).
function drawImageToCompactBase64(source, srcWidth, srcHeight, crop = null, maxDim = 640) {
    const canvas = document.getElementById('process-canvas');
    const ctx = canvas.getContext('2d');

    const sx = crop ? crop.sx : 0;
    const sy = crop ? crop.sy : 0;
    const sw = crop ? crop.sw : srcWidth;
    const sh = crop ? crop.sh : srcHeight;

    // Kompakte Größe für schnellen Upload bei guter Lesbarkeit (nie hochskalieren)
    let targetW = sw;
    let targetH = sh;
    if (sw > maxDim || sh > maxDim) {
        if (sw >= sh) {
            targetW = maxDim;
            targetH = Math.round((sh / sw) * maxDim);
        } else {
            targetH = maxDim;
            targetW = Math.round((sw / sh) * maxDim);
        }
    }

    canvas.width = targetW;
    canvas.height = targetH;

    // Graustufen & leichter Kontrast helfen bei glänzender Plastikfolie
    ctx.filter = 'grayscale(100%) contrast(125%)';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
    ctx.filter = 'none';

    return canvasToBase64Jpeg(canvas, 0.75);
}

// Asynchrone Kodierung (toBlob blockiert die Oberfläche nicht); Fallback auf toDataURL.
// toBlob erstellt den Schnappschuss des Canvas sofort beim Aufruf.
function canvasToBase64Jpeg(canvas, quality) {
    return new Promise((resolve, reject) => {
        const fallback = () => {
            try {
                resolve(canvas.toDataURL('image/jpeg', quality).split(',')[1]);
            } catch (err) {
                reject(err);
            }
        };
        if (!canvas.toBlob) { fallback(); return; }
        canvas.toBlob(blob => {
            if (!blob) { fallback(); return; }
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1]);
            reader.onerror = () => reject(new Error('Bild konnte nicht kodiert werden.'));
            reader.readAsDataURL(blob);
        }, 'image/jpeg', quality);
    });
}
