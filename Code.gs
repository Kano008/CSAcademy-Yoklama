/**
 * IEEE CS Academy — QR Yoklama Sistemi Backend (Google Apps Script)
 *
 * Kurulum:
 * 1. Google Sheets içinde Uzantılar -> Apps Script bölümüne yapıştırın.
 * 2. İsteğe bağlı olarak üst menüden `setup` fonksiyonunu bir kez çalıştırıp
 *    Yoklama, Oturumlar ve Ayarlar sekmelerini oluşturun.
 * 3. `Ayarlar!B2` (ADMIN_SIFRE) hücresindeki varsayılan değeri güçlü bir şifreyle değiştirin.
 *    (İsteğe bağlı: düz metin yerine `sha256:<hex>` biçiminde hash de yazabilirsiniz.)
 * 4. Dağıt -> Yeni dağıtım -> Web uygulaması (Yürütülecek kullanıcı: Ben, Erişim: Herkes).
 */

const SHEET_NAME = 'Yoklama';
const SESSIONS_SHEET = 'Oturumlar';
const SETTINGS_SHEET = 'Ayarlar';
const TIMEZONE = 'Europe/Istanbul';

const PLACEHOLDER_PASSWORD = 'BURAYA_GUCLU_SIFRE_YAZIN';
const FORBIDDEN_PASSWORDS = [
  'CHANGE_ME_1234',
  'BURAYA_GUCLU_SIFRE_YAZIN',
  'admin123',
  'admin',
  '123456',
  '12345678',
  'password',
  'sifre',
  'qwerty'
];

const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_FAIL_WINDOW_SEC = 600;   // 10 dakika
const LOGIN_LOCKOUT_SEC = 300;       // 5 dakika kilit
const DEFAULT_TOKEN_TTL_MIN = 120;   // 2 saat
const MAX_CACHE_TTL_SEC = 21600;     // Apps Script CacheService üst sınırı (6 saat)
const MAX_SUBMISSIONS_PER_MIN = 200; // Salon içi toplu okutmayı engellemez, bot flood'unu keser
const EMAIL_COOLDOWN_SEC = 10;

const SID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Kurulum yardımcısı: Apps Script düzenleyicisinden 1 kez çalıştırılabilir.
 */
function setup() {
  getOrCreateSheet_();
  getOrCreateSessionsSheet_();
  getOrCreateSettingsSheet_();
}

/* ============================================================================
 *  SHEET YÖNETİMİ
 * ========================================================================== */

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      'Kayıt Zamanı',
      'Eğitim Adı',
      'Eğitim Tarihi',
      'Saat Aralığı',
      'Konum / Salon',
      'Ad Soyad',
      'E-posta',
      'Oturum Kodu'
    ]);
    sheet.getRange('A1:H1').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 155);
    sheet.setColumnWidth(2, 220);
    sheet.setColumnWidth(3, 115);
    sheet.setColumnWidth(4, 115);
    sheet.setColumnWidth(5, 140);
    sheet.setColumnWidth(6, 180);
    sheet.setColumnWidth(7, 220);
    sheet.setColumnWidth(8, 110);
  } else if (sheet.getLastColumn() < 8) {
    sheet.getRange(1, 8).setValue('Oturum Kodu').setFontWeight('bold');
  }
  return sheet;
}

function getOrCreateSessionsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SESSIONS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SESSIONS_SHEET);
    sheet.appendRow([
      'Oturum Kodu',
      'Eğitim Adı',
      'Eğitim Tarihi',
      'Başlangıç',
      'Bitiş',
      'Konum / Salon',
      'Durum',
      'Son Geçerlilik',
      'Oluşturulma'
    ]);
    sheet.getRange('A1:I1').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 115);
    sheet.setColumnWidth(2, 220);
    sheet.setColumnWidth(3, 115);
    sheet.setColumnWidth(4, 90);
    sheet.setColumnWidth(5, 90);
    sheet.setColumnWidth(6, 140);
    sheet.setColumnWidth(7, 90);
    sheet.setColumnWidth(8, 185);
    sheet.setColumnWidth(9, 155);
  }
  return sheet;
}

function getOrCreateSettingsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SETTINGS_SHEET);
    sheet.appendRow(['Anahtar', 'Değer', 'Açıklama']);
    sheet.appendRow([
      'ADMIN_SIFRE',
      PLACEHOLDER_PASSWORD,
      'Yönetici paneli giriş şifresi (en az 6 karakterli güçlü şifre girin veya sha256:... yazın)'
    ]);
    sheet.appendRow([
      'OTURUM_SURESI_DK',
      String(DEFAULT_TOKEN_TTL_MIN),
      'Yönetici paneli oturum süresi (dakika, 15-360 arası)'
    ]);
    sheet.getRange('A1:C1').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 165);
    sheet.setColumnWidth(2, 240);
    sheet.setColumnWidth(3, 420);
  }
  return sheet;
}

function getSetting_(key, fallback) {
  const sheet = getOrCreateSettingsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return fallback;
  const rows = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === key) {
      const val = String(rows[i][1] || '').trim();
      return val || fallback;
    }
  }
  return fallback;
}

/* ============================================================================
 *  GÜVENLİK, DOĞRULAMA VE SANİTİZASYON YARDIMCILARI
 * ========================================================================== */

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text),
    Utilities.Charset.UTF_8
  );
  return bytes.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

function constantTimeEqual_(a, b) {
  const hashA = sha256Hex_(a);
  const hashB = sha256Hex_(b);
  let diff = hashA.length ^ hashB.length;
  const len = Math.min(hashA.length, hashB.length);
  for (let i = 0; i < len; i++) {
    diff |= hashA.charCodeAt(i) ^ hashB.charCodeAt(i);
  }
  return diff === 0;
}

function getAdminPasswordConfig_() {
  const raw = getSetting_('ADMIN_SIFRE', '');
  const trimmed = String(raw || '').trim();
  const lower = trimmed.toLowerCase();
  const isWeakOrPlaceholder =
    !trimmed ||
    trimmed.length < 6 ||
    FORBIDDEN_PASSWORDS.some(function (f) { return f.toLowerCase() === lower; });
  return { raw: trimmed, isWeakOrPlaceholder: isWeakOrPlaceholder };
}

function getPasswordFingerprint_(rawSetting) {
  return sha256Hex_('pw_fp:' + String(rawSetting || '')).slice(0, 24);
}

function verifyAdminPassword_(input) {
  const cfg = getAdminPasswordConfig_();
  if (cfg.isWeakOrPlaceholder) {
    return {
      ok: false,
      setupRequired: true,
      error: 'Güvenlik nedeniyle önce Google Sheets → Ayarlar sekmesindeki ADMIN_SIFRE değerini en az 6 karakterli güçlü bir şifreyle değiştirin.'
    };
  }

  const candidate = String(input || '').trim();
  if (!candidate) {
    return { ok: false, error: 'Lütfen yönetici şifresini girin.' };
  }

  let matched = false;
  if (cfg.raw.toLowerCase().indexOf('sha256:') === 0) {
    const expectedHash = cfg.raw.slice(7).trim().toLowerCase();
    const actualHash = sha256Hex_(candidate).toLowerCase();
    matched = expectedHash.length === 64 && constantTimeEqual_(actualHash, expectedHash);
  } else {
    matched = constantTimeEqual_(candidate, cfg.raw);
  }

  if (!matched) {
    return { ok: false, error: 'Yönetici şifresi hatalı.' };
  }
  return { ok: true, fingerprint: getPasswordFingerprint_(cfg.raw) };
}

function checkLoginLockout_() {
  const cache = CacheService.getScriptCache();
  const lockedUntil = Number(cache.get('admin_locked_until') || '0');
  const now = Date.now();
  if (lockedUntil > now) {
    const retryAfter = Math.ceil((lockedUntil - now) / 1000);
    return { locked: true, retryAfter: retryAfter };
  }
  return { locked: false, retryAfter: 0 };
}

function recordFailedLogin_() {
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get('admin_fail_count') || '0') + 1;
  if (count >= MAX_LOGIN_ATTEMPTS) {
    const until = Date.now() + LOGIN_LOCKOUT_SEC * 1000;
    cache.put('admin_locked_until', String(until), LOGIN_LOCKOUT_SEC);
    cache.remove('admin_fail_count');
    return { locked: true, attemptsLeft: 0, retryAfter: LOGIN_LOCKOUT_SEC };
  }
  cache.put('admin_fail_count', String(count), LOGIN_FAIL_WINDOW_SEC);
  return { locked: false, attemptsLeft: MAX_LOGIN_ATTEMPTS - count, retryAfter: 0 };
}

function clearLoginFailures_() {
  const cache = CacheService.getScriptCache();
  cache.remove('admin_fail_count');
  cache.remove('admin_locked_until');
}

function createAdminToken_(fingerprint) {
  const ttlMinRaw = parseInt(getSetting_('OTURUM_SURESI_DK', String(DEFAULT_TOKEN_TTL_MIN)), 10);
  const ttlMin = isNaN(ttlMinRaw) ? DEFAULT_TOKEN_TTL_MIN : Math.min(Math.max(ttlMinRaw, 15), 360);
  const ttlSec = Math.min(ttlMin * 60, MAX_CACHE_TTL_SEC);

  const seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + Math.random();
  const token = sha256Hex_(seed).slice(0, 48);

  const cache = CacheService.getScriptCache();
  cache.put('adm_tok_' + token, JSON.stringify({ fp: fingerprint, createdAt: Date.now() }), ttlSec);
  return { token: token, expiresIn: ttlSec };
}

function verifyAdminToken_(token) {
  const t = String(token || '').trim();
  if (!t || !/^[a-f0-9]{48}$/i.test(t)) return false;

  const cache = CacheService.getScriptCache();
  const raw = cache.get('adm_tok_' + t);
  if (!raw) return false;

  try {
    const data = JSON.parse(raw);
    const pwCfg = getAdminPasswordConfig_();
    if (pwCfg.isWeakOrPlaceholder) return false;
    const currentFp = getPasswordFingerprint_(pwCfg.raw);
    return constantTimeEqual_(String(data.fp || ''), currentFp);
  } catch (err) {
    return false;
  }
}

function revokeAdminToken_(token) {
  const t = String(token || '').trim();
  if (t && /^[a-f0-9]{48}$/i.test(t)) {
    CacheService.getScriptCache().remove('adm_tok_' + t);
  }
}

function checkSubmitRateLimit_(email) {
  const cache = CacheService.getScriptCache();

  // E-posta bazlı hızlı tekrar koruması
  const emailKey = 'sub_em_' + sha256Hex_(email).slice(0, 20);
  if (cache.get(emailKey)) {
    return { allowed: false, error: 'Lütfen tekrar göndermeden önce birkaç saniye bekleyin.' };
  }

  // Dakikalık genel flood koruması
  const minuteBucket = Math.floor(Date.now() / 60000);
  const globalKey = 'sub_min_' + minuteBucket;
  const currentCount = Number(cache.get(globalKey) || '0');
  if (currentCount >= MAX_SUBMISSIONS_PER_MIN) {
    return { allowed: false, error: 'Sistem şu an çok yoğun. Lütfen 1 dakika sonra tekrar deneyin.' };
  }

  cache.put(emailKey, '1', EMAIL_COOLDOWN_SEC);
  cache.put(globalKey, String(currentCount + 1), 65);
  return { allowed: true };
}

/**
 * Kontrol karakterlerini temizler, uzunluk sınırı uygular ve
 * Google Sheets formül enjeksiyonunu (=, +, -, @, tab, cr) önler.
 */
function sanitizeCell_(val, maxLen) {
  let s = String(val === undefined || val === null ? '' : val);
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').replace(/\s+/g, ' ').trim();
  if (maxLen && s.length > maxLen) {
    s = s.slice(0, maxLen).trim();
  }
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return s;
}

/**
 * Plain-text olarak okuma sırasında başa eklenmiş koruma tırnağını kullanıcıya
 * göstermeden temizler (yalnızca tek lider tırnak + formül karakteri ise).
 */
function cleanDisplayValue_(val) {
  const s = String(val === undefined || val === null ? '' : val).trim();
  if (s.length > 1 && s.charAt(0) === "'" && /^[=+\-@]/.test(s.charAt(1))) {
    return s.slice(1);
  }
  return s;
}

function isValidDate_(val) {
  return (val instanceof Date || Object.prototype.toString.call(val) === '[object Date]') && !isNaN(val.getTime());
}

function normalizeDateValue_(rawVal, displayVal) {
  if (isValidDate_(rawVal)) {
    return Utilities.formatDate(rawVal, TIMEZONE, 'yyyy-MM-dd');
  }
  const s = String(displayVal || rawVal || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const trMatch = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (trMatch) return trMatch[3] + '-' + trMatch[2] + '-' + trMatch[1];
  return s;
}

function normalizeTimestampValue_(rawVal, displayVal) {
  if (isValidDate_(rawVal)) {
    return Utilities.formatDate(rawVal, TIMEZONE, 'dd.MM.yyyy HH:mm:ss');
  }
  return String(displayVal || rawVal || '').trim();
}

function validateName_(raw) {
  const cleaned = String(raw || '').replace(/[\x00-\x1F\x7F]/g, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length < 3 || cleaned.length > 100) {
    return { ok: false, error: 'Ad Soyad 3 ile 100 karakter arasında olmalıdır.' };
  }
  if (/^[=+\-@]/.test(cleaned)) {
    return { ok: false, error: 'Ad Soyad geçersiz karakterle başlayamaz.' };
  }
  // Türkçe dahil tüm Unicode harfler, boşluk, tire, kesme işareti ve nokta
  if (!/^[\p{L}\s'.-]+$/u.test(cleaned)) {
    return { ok: false, error: 'Ad Soyad yalnızca harf ve boşluk içermelidir.' };
  }
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length < 2 || parts[0].length < 2 || parts[parts.length - 1].length < 2) {
    return { ok: false, error: 'Lütfen adınızı ve soyadınızı eksiksiz girin.' };
  }
  return { ok: true, value: cleaned };
}

function validateEmail_(raw) {
  const email = String(raw || '').replace(/[\x00-\x1F\x7F]/g, '').trim().toLowerCase();
  if (!email || email.length > 120) {
    return { ok: false, error: 'Lütfen geçerli bir e-posta adresi girin.' };
  }
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    return { ok: false, error: 'E-posta adresi biçimi geçersiz.' };
  }
  return { ok: true, value: email };
}

function validateSidFormat_(raw) {
  const sid = String(raw || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(sid)) return '';
  return sid;
}

function generateUniqueSid_(existingSids) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const hash = sha256Hex_(Utilities.getUuid() + ':' + Date.now() + ':' + attempt);
    let code = '';
    for (let i = 0; i < 6; i++) {
      const byteVal = parseInt(hash.slice(i * 2, i * 2 + 2), 16);
      code += SID_ALPHABET.charAt(byteVal % SID_ALPHABET.length);
    }
    if (!existingSids[code]) return code;
  }
  return Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
}

function appendPlainRow_(sheet, values) {
  const nextRow = sheet.getLastRow() + 1;
  const range = sheet.getRange(nextRow, 1, 1, values.length);
  range.setNumberFormat('@');
  range.setValues([values]);
  return nextRow;
}

/* ============================================================================
 *  VERİ OKUMA FONKSİYONLARI
 * ========================================================================== */

function readAllSessions_() {
  const sheet = getOrCreateSessionsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const range = sheet.getRange(2, 1, lastRow - 1, 9);
  const rawRows = range.getValues();
  const displayRows = range.getDisplayValues();
  const now = Date.now();

  const list = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const d = displayRows[i];
    const sid = String(d[0] || '').trim().toUpperCase();
    if (!sid) continue;

    const date = normalizeDateValue_(r[2], d[2]);
    const start = String(d[3] || '').trim();
    const end = String(d[4] || '').trim();
    const timeRange = start && end ? start + ' - ' + end : (start || '-');
    const status = String(d[6] || 'KAPALI').trim().toUpperCase();
    const expiresAt = String(d[7] || '').trim();
    const expiresMs = expiresAt ? Date.parse(expiresAt) : 0;
    const expired = Boolean(expiresMs && !isNaN(expiresMs) && now > expiresMs);
    const active = status === 'AKTIF' && !expired;

    list.push({
      rowIndex: i + 2,
      sid: sid,
      training: cleanDisplayValue_(d[1]),
      date: date,
      start: start,
      end: end,
      timeRange: timeRange,
      location: cleanDisplayValue_(d[5]),
      status: status,
      active: active,
      expired: expired,
      expiresAt: expiresAt,
      createdAt: normalizeTimestampValue_(r[8], d[8])
    });
  }
  return list.reverse();
}

function findSessionBySid_(sid) {
  const cleanSid = validateSidFormat_(sid);
  if (!cleanSid) return null;
  const sessions = readAllSessions_();
  for (let i = 0; i < sessions.length; i++) {
    if (sessions[i].sid === cleanSid) return sessions[i];
  }
  return null;
}

function publicSessionView_(s) {
  return {
    sid: s.sid,
    training: s.training,
    date: s.date,
    start: s.start,
    end: s.end,
    timeRange: s.timeRange,
    location: s.location,
    status: s.status,
    active: s.active,
    expired: s.expired,
    expiresAt: s.expiresAt
  };
}

function readAllRecords_() {
  const sheet = getOrCreateSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const colCount = Math.min(Math.max(sheet.getLastColumn(), 7), 8);
  const range = sheet.getRange(2, 1, lastRow - 1, colCount);
  const rawRows = range.getValues();
  const displayRows = range.getDisplayValues();

  const list = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const d = displayRows[i];
    const email = String(d[6] || '').trim().toLowerCase();
    const name = cleanDisplayValue_(d[5]);
    if (!email && !name) continue;

    list.push({
      rowId: i + 2,
      timestamp: normalizeTimestampValue_(r[0], d[0]),
      training: cleanDisplayValue_(d[1]),
      date: normalizeDateValue_(r[2], d[2]),
      timeRange: cleanDisplayValue_(d[3]) || '-',
      location: cleanDisplayValue_(d[4]) || '-',
      name: name,
      email: email,
      sid: colCount >= 8 ? String(d[7] || '').trim().toUpperCase() : ''
    });
  }
  return list.reverse();
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
 *  HTTP ENDPOINT'LERİ (doPost / doGet)
 * ========================================================================== */

function doPost(e) {
  if (!e || !e.postData || typeof e.postData.contents !== 'string') {
    return jsonOut_({ ok: false, error: 'Geçersiz istek gövdesi.' });
  }

  let body;
  try {
    body = JSON.parse(e.postData.contents || '{}');
  } catch (parseErr) {
    return jsonOut_({ ok: false, error: 'JSON biçimi geçersiz.' });
  }

  if (!body || typeof body !== 'object') {
    return jsonOut_({ ok: false, error: 'Geçersiz istek.' });
  }

  const action = String(body.action || 'submit').trim();

  // Salt okunur oturum sorgusu (kilit gerektirmez, PII içermez)
  if (action === 'getSession') {
    const sid = validateSidFormat_(body.sid);
    if (!sid) {
      return jsonOut_({ ok: false, notFound: true, error: 'Geçerli bir oturum kodu girin.' });
    }
    const session = findSessionBySid_(sid);
    if (!session) {
      return jsonOut_({ ok: false, notFound: true, error: 'Bu koda ait bir yoklama oturumu bulunamadı.' });
    }
    return jsonOut_({ ok: true, session: publicSessionView_(session) });
  }

  // Oturum sonlandırma (token iptali)
  if (action === 'adminLogout') {
    revokeAdminToken_(body.token);
    return jsonOut_({ ok: true });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonOut_({ ok: false, error: 'Sistem şu an yoğun, lütfen birkaç saniye sonra tekrar deneyin.' });
  }

  try {
    // 1. Yönetici girişi -> Token üretir
    if (action === 'adminLogin') {
      getOrCreateSettingsSheet_();
      const lockout = checkLoginLockout_();
      if (lockout.locked) {
        return jsonOut_({
          ok: false,
          unauthorized: true,
          locked: true,
          retryAfter: lockout.retryAfter,
          error: 'Çok fazla hatalı giriş denemesi yapıldı. Lütfen ' + lockout.retryAfter + ' saniye sonra tekrar deneyin.'
        });
      }

      const auth = verifyAdminPassword_(body.password);
      if (!auth.ok) {
        if (auth.setupRequired) {
          return jsonOut_({ ok: false, unauthorized: true, setupRequired: true, error: auth.error });
        }
        const failInfo = recordFailedLogin_();
        if (failInfo.locked) {
          return jsonOut_({
            ok: false,
            unauthorized: true,
            locked: true,
            retryAfter: failInfo.retryAfter,
            error: 'Çok fazla hatalı giriş denemesi. Giriş ' + Math.ceil(failInfo.retryAfter / 60) + ' dakika boyunca kilitlendi.'
          });
        }
        return jsonOut_({
          ok: false,
          unauthorized: true,
          attemptsLeft: failInfo.attemptsLeft,
          error: auth.error + ' (Kalan deneme: ' + failInfo.attemptsLeft + ')'
        });
      }

      clearLoginFailures_();
      const tok = createAdminToken_(auth.fingerprint);
      const records = readAllRecords_();
      const sessions = readAllSessions_();
      return jsonOut_({
        ok: true,
        token: tok.token,
        expiresIn: tok.expiresIn,
        count: records.length,
        records: records,
        sessions: sessions
      });
    }

    // 2. Yönetici yetkisi gerektiren işlemler (Token zorunlu)
    if (
      action === 'getDashboard' ||
      action === 'getRecords' ||
      action === 'createSession' ||
      action === 'updateSessionStatus' ||
      action === 'deleteRecord'
    ) {
      if (!verifyAdminToken_(body.token)) {
        return jsonOut_({
          ok: false,
          unauthorized: true,
          error: 'Oturum süresi doldu veya geçersiz. Lütfen tekrar giriş yapın.'
        });
      }

      if (action === 'getDashboard' || action === 'getRecords') {
        const records = readAllRecords_();
        const sessions = readAllSessions_();
        return jsonOut_({ ok: true, count: records.length, records: records, sessions: sessions });
      }

      if (action === 'createSession') {
        const training = String(body.training || '').replace(/[\x00-\x1F\x7F]/g, '').replace(/\s+/g, ' ').trim();
        const date = String(body.date || '').trim();
        const start = String(body.start || '').trim();
        const end = String(body.end || '').trim();
        const location = String(body.location || '').replace(/[\x00-\x1F\x7F]/g, '').replace(/\s+/g, ' ').trim();
        const durationMinutes = parseInt(body.durationMinutes || '0', 10);

        if (training.length < 2 || training.length > 120) {
          return jsonOut_({ ok: false, error: 'Eğitim adı 2 ile 120 karakter arasında olmalıdır.' });
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return jsonOut_({ ok: false, error: 'Geçerli bir eğitim tarihi seçin (YYYY-AA-GG).' });
        }
        if (start && !/^\d{2}:\d{2}$/.test(start)) {
          return jsonOut_({ ok: false, error: 'Başlangıç saati biçimi geçersiz.' });
        }
        if (end && !/^\d{2}:\d{2}$/.test(end)) {
          return jsonOut_({ ok: false, error: 'Bitiş saati biçimi geçersiz.' });
        }
        if (start && end && end <= start) {
          return jsonOut_({ ok: false, error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' });
        }
        if (location.length > 100) {
          return jsonOut_({ ok: false, error: 'Konum / Salon bilgisi en fazla 100 karakter olabilir.' });
        }

        const existingList = readAllSessions_();
        const existingMap = {};
        existingList.forEach(function (s) { existingMap[s.sid] = true; });
        const sid = generateUniqueSid_(existingMap);

        let expiresAt = '';
        if (!isNaN(durationMinutes) && durationMinutes > 0) {
          const clampedMin = Math.min(Math.max(durationMinutes, 5), 720);
          expiresAt = new Date(Date.now() + clampedMin * 60000).toISOString();
        }

        const createdAt = Utilities.formatDate(new Date(), TIMEZONE, 'dd.MM.yyyy HH:mm:ss');
        const sessionsSheet = getOrCreateSessionsSheet_();
        appendPlainRow_(sessionsSheet, [
          sid,
          sanitizeCell_(training, 120),
          date,
          start,
          end,
          sanitizeCell_(location, 100),
          'AKTIF',
          expiresAt,
          createdAt
        ]);

        const updatedSessions = readAllSessions_();
        const created = updatedSessions.filter(function (s) { return s.sid === sid; })[0];
        return jsonOut_({ ok: true, session: created, sessions: updatedSessions });
      }

      if (action === 'updateSessionStatus') {
        const sid = validateSidFormat_(body.sid);
        const newStatus = String(body.status || '').trim().toUpperCase();
        const durationMinutes = parseInt(body.durationMinutes || '0', 10);

        if (!sid || (newStatus !== 'AKTIF' && newStatus !== 'KAPALI')) {
          return jsonOut_({ ok: false, error: 'Geçersiz oturum güncelleme isteği.' });
        }

        const target = findSessionBySid_(sid);
        if (!target) {
          return jsonOut_({ ok: false, error: 'Oturum bulunamadı.' });
        }

        const sessionsSheet = getOrCreateSessionsSheet_();
        sessionsSheet.getRange(target.rowIndex, 7).setNumberFormat('@').setValue(newStatus);

        if (newStatus === 'AKTIF') {
          if (!isNaN(durationMinutes) && durationMinutes > 0) {
            const clampedMin = Math.min(Math.max(durationMinutes, 5), 720);
            const nextExp = new Date(Date.now() + clampedMin * 60000).toISOString();
            sessionsSheet.getRange(target.rowIndex, 8).setNumberFormat('@').setValue(nextExp);
          } else if (target.expired) {
            // Süresi dolmuş bir oturum elle yeniden açıldıysa eski bitiş tarihini temizle
            sessionsSheet.getRange(target.rowIndex, 8).setNumberFormat('@').setValue('');
          }
        }

        const updatedSessions = readAllSessions_();
        const updated = updatedSessions.filter(function (s) { return s.sid === sid; })[0];
        return jsonOut_({ ok: true, session: updated, sessions: updatedSessions });
      }

      if (action === 'deleteRecord') {
        const rowId = parseInt(body.rowId, 10);
        const expectedEmail = String(body.email || '').trim().toLowerCase();
        const expectedTimestamp = String(body.timestamp || '').trim();

        if (isNaN(rowId) || rowId < 2 || !expectedEmail || !expectedTimestamp) {
          return jsonOut_({ ok: false, error: 'Silinecek kayıt bilgileri eksik.' });
        }

        const sheet = getOrCreateSheet_();
        if (rowId > sheet.getLastRow()) {
          return jsonOut_({ ok: false, error: 'Kayıt bulunamadı veya zaten silinmiş.' });
        }

        const colCount = Math.min(Math.max(sheet.getLastColumn(), 7), 8);
        const rowRange = sheet.getRange(rowId, 1, 1, colCount);
        const rawRow = rowRange.getValues()[0];
        const dispRow = rowRange.getDisplayValues()[0];

        const actualTs = normalizeTimestampValue_(rawRow[0], dispRow[0]);
        const actualEmail = String(dispRow[6] || '').trim().toLowerCase();

        if (actualEmail !== expectedEmail || actualTs !== expectedTimestamp) {
          return jsonOut_({
            ok: false,
            error: 'Tablo değiştiği için kayıt doğrulanamadı. Lütfen listeyi yenileyip tekrar deneyin.'
          });
        }

        sheet.deleteRow(rowId);
        const records = readAllRecords_();
        return jsonOut_({ ok: true, count: records.length, records: records });
      }
    }

    // 3. Katılımcı yoklama kaydı (Yetkili/aktif oturum zorunlu)
    if (action === 'submit') {
      const sid = validateSidFormat_(body.sid);
      if (!sid) {
        return jsonOut_({
          ok: false,
          error: 'Geçerli bir oturum kodu bulunamadı. Lütfen eğitim salonundaki QR kodu okutun.'
        });
      }

      const session = findSessionBySid_(sid);
      if (!session) {
        return jsonOut_({
          ok: false,
          notFound: true,
          error: 'Oturum bulunamadı. Lütfen güncel QR kodu okutun.'
        });
      }
      if (!session.active) {
        return jsonOut_({
          ok: false,
          closed: true,
          error: session.expired
            ? 'Bu yoklama oturumunun süresi dolmuştur.'
            : 'Bu yoklama oturumu yönetici tarafından kapatılmıştır.'
        });
      }

      const nameCheck = validateName_(body.name);
      if (!nameCheck.ok) {
        return jsonOut_({ ok: false, error: nameCheck.error });
      }

      const emailCheck = validateEmail_(body.email);
      if (!emailCheck.ok) {
        return jsonOut_({ ok: false, error: emailCheck.error });
      }

      const rate = checkSubmitRateLimit_(emailCheck.value);
      if (!rate.allowed) {
        return jsonOut_({ ok: false, rateLimited: true, error: rate.error });
      }

      const sheet = getOrCreateSheet_();
      getOrCreateSettingsSheet_();

      const existingRecords = readAllRecords_();
      const isDuplicate = existingRecords.some(function (rec) {
        if (rec.email !== emailCheck.value) return false;
        if (rec.sid && rec.sid === session.sid) return true;
        return rec.training === session.training && rec.date === session.date;
      });

      if (isDuplicate) {
        return jsonOut_({
          ok: false,
          duplicate: true,
          error: 'Bu e-posta adresiyle bu oturum için yoklamanız zaten alınmış.'
        });
      }

      const timestamp = Utilities.formatDate(new Date(), TIMEZONE, 'dd.MM.yyyy HH:mm:ss');
      appendPlainRow_(sheet, [
        timestamp,
        sanitizeCell_(session.training, 120),
        session.date,
        sanitizeCell_(session.timeRange || '-', 40),
        sanitizeCell_(session.location || '-', 100),
        sanitizeCell_(nameCheck.value, 100),
        emailCheck.value,
        session.sid
      ]);

      return jsonOut_({
        ok: true,
        timestamp: timestamp,
        session: publicSessionView_(session)
      });
    }

    return jsonOut_({ ok: false, error: 'Desteklenmeyen işlem.' });
  } catch (err) {
    console.error('doPost error:', err);
    return jsonOut_({ ok: false, error: 'Sunucu işlemi sırasında bir hata oluştu. Lütfen tekrar deneyin.' });
  } finally {
    lock.releaseLock();
  }
}

/**
 * GET isteği hiçbir katılımcı veya yönetici verisi döndürmez.
 */
function doGet() {
  return jsonOut_({
    ok: true,
    service: 'IEEE CS Academy QR Yoklama',
    version: '2.0',
    message: 'Servis aktif. Tüm işlemler POST üzerinden doğrulanır.'
  });
}
