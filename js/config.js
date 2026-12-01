// Modul: Konfiguration & globaler Zustand
// KONFIGURATION & ZUSTAND
// ==========================================
const STORAGE_KEY_ITEMS = 'etiketten_scanner_items_v1';
const STORAGE_KEY_API = 'etiketten_scanner_gemini_key_v1';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const STORAGE_KEY_START = 'etiketten_scanner_startpos_v1';
const STORAGE_KEY_LASTEXP = 'etiketten_scanner_lastexport_v1';
const LABELS_PER_PAGE = 40;
let startPos = 1;       // 1..40 (zeilenweise gezählt, 4 Spalten)
let lastExport = null;  // { sig, base, next }
let reviewMode = 'scan'; // 'scan' | 'manual' | 'edit'

let scannedItems = [];
let cameraStream = null;
let editingIndex = null; // null = neuer Eintrag, Zahl = Index zum Bearbeiten
