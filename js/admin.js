(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const URL_OVERRIDE_KEY = 'qr_yoklama_script_url_v2';
  const SITE_URL_KEY = 'qr_yoklama_site_url_v2';
  const SESSION_TOKEN_KEY = 'qr_yoklama_admin_token_v2';
  const SCRIPT_URL_REGEX = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  function getLocal(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function setLocal(key, val) {
    try { localStorage.setItem(key, val); } catch (e) {}
  }
  function getSession(key) {
    try { return sessionStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function setSession(key, val) {
    try { sessionStorage.setItem(key, val); } catch (e) {}
  }
  function clearSession(key) {
    try { sessionStorage.removeItem(key); } catch (e) {}
  }

  function isValidScriptUrl(url) {
    return SCRIPT_URL_REGEX.test(String(url || '').trim());
  }

  function sanitizeHttpUrl(raw, fallback) {
    try {
      const parsed = new URL(String(raw || '').trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        parsed.search = '';
        parsed.hash = '';
        return parsed.toString();
      }
    } catch (e) {}
    return fallback;
  }

  function getLocalIsoDate() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function formatDateTR(iso) {
    if (!iso) return '-';
    const parts = String(iso).split('-');
    return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : String(iso);
  }

  function formatExpiryText(session) {
    if (!session) return '';
    if (session.status !== 'AKTIF') return 'Yönetici tarafından kapatıldı';
    if (!session.expiresAt) return 'Manuel kapatılana kadar açık';
    const expMs = Date.parse(session.expiresAt);
    if (isNaN(expMs)) return '';
    if (Date.now() > expMs) return 'Süre doldu';
    const d = new Date(expMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return 'Bitiş: ' + hh + ':' + mm;
  }

  function defaultSiteUrl() {
    const saved = getLocal(SITE_URL_KEY, '');
    if (saved) return sanitizeHttpUrl(saved, cfg.PUBLIC_SITE_URL || 'https://kano008.github.io/CSAcademy-Yoklama/');
    if (window.location.protocol === 'https:' || window.location.protocol === 'http:') {
      try {
        return new URL('./', window.location.href).href;
      } catch (e) {}
    }
    return cfg.PUBLIC_SITE_URL || 'https://kano008.github.io/CSAcademy-Yoklama/';
  }

  const el = {
    loginScreen: document.getElementById('login-screen'),
    loginForm: document.getElementById('login-form'),
    loginUrlGroup: document.getElementById('login-url-group'),
    loginScriptUrl: document.getElementById('login-script-url'),
    loginPassword: document.getElementById('login-password'),
    btnTogglePw: document.getElementById('btn-toggle-pw'),
    toggleUrlWrap: document.getElementById('toggle-url-wrap'),
    btnToggleUrl: document.getElementById('btn-toggle-url'),
    loginError: document.getElementById('login-error'),
    btnLogin: document.getElementById('btn-login'),
    btnLogout: document.getElementById('btn-logout'),
    adminContent: document.getElementById('admin-content'),
    connBadge: document.getElementById('conn-badge'),
    kpiTotal: document.getElementById('kpi-total'),
    kpiSession: document.getElementById('kpi-session'),
    kpiTrainings: document.getElementById('kpi-trainings'),
    kpiEmails: document.getElementById('kpi-emails'),
    sessionSelector: document.getElementById('session-selector'),
    selectedSessionControls: document.getElementById('selected-session-controls'),
    selectedStatusBadge: document.getElementById('selected-status-badge'),
    selectedExpiryText: document.getElementById('selected-expiry-text'),
    btnToggleSession: document.getElementById('btn-toggle-session'),
    qrCodePill: document.getElementById('qr-code-pill'),
    qrCodeValue: document.getElementById('qr-code-value'),
    qrBox: document.getElementById('qr-box'),
    qrUrlPreview: document.getElementById('qr-url-preview'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnDownloadQr: document.getElementById('btn-download-qr'),
    btnCopyUrl: document.getElementById('btn-copy-url'),
    createSessionForm: document.getElementById('create-session-form'),
    qrTraining: document.getElementById('qr-training'),
    qrDate: document.getElementById('qr-date'),
    qrTrainer: document.getElementById('qr-trainer'),
    qrStart: document.getElementById('qr-start'),
    qrEnd: document.getElementById('qr-end'),
    qrDuration: document.getElementById('qr-duration'),
    qrSiteUrl: document.getElementById('qr-site-url'),
    sessionFormError: document.getElementById('session-form-error'),
    btnCreateSession: document.getElementById('btn-create-session'),
    btnRefresh: document.getElementById('btn-refresh'),
    recordsCountLabel: document.getElementById('records-count-label'),
    filterTraining: document.getElementById('filter-training'),
    filterSearch: document.getElementById('filter-search'),
    btnExportCsv: document.getElementById('btn-export-csv'),
    tbody: document.getElementById('records-tbody'),
    fsOverlay: document.getElementById('fs-overlay'),
    btnFsToggleStatus: document.getElementById('btn-fs-toggle-status'),
    btnCloseFs: document.getElementById('btn-close-fs'),
    fsTrainingBadge: document.getElementById('fs-training-badge'),
    fsDatetime: document.getElementById('fs-datetime'),
    qrFsBox: document.getElementById('qr-fs-box'),
    fsCodeValue: document.getElementById('fs-code-value'),
    fsCount: document.getElementById('fs-count'),
    fsStatusNote: document.getElementById('fs-status-note'),
    confirmModal: document.getElementById('confirm-modal'),
    confirmText: document.getElementById('confirm-text'),
    btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
    btnConfirmOk: document.getElementById('btn-confirm-ok'),
    toast: document.getElementById('toast'),
    chartCanvas: document.getElementById('attendance-chart')
  };

  let toastTimer = null;
  function toast(msg) {
    if (toastTimer) clearTimeout(toastTimer);
    el.toast.textContent = msg;
    el.toast.style.display = 'block';
    toastTimer = setTimeout(function () { el.toast.style.display = 'none'; }, 3000);
  }

  const configuredScriptUrl = String(cfg.SCRIPT_URL || '').trim();
  let scriptUrl = configuredScriptUrl || String(getLocal(URL_OVERRIDE_KEY, '')).trim();
  let activeToken = getSession(SESSION_TOKEN_KEY);
  let records = [];
  let sessions = [];
  let selectedSid = '';
  let chart = null;
  let refreshTimer = null;
  let isFetching = false;
  let pendingDeleteRecord = null;

  el.loginScriptUrl.value = scriptUrl;
  if (isValidScriptUrl(configuredScriptUrl)) {
    el.loginUrlGroup.classList.add('hidden');
    el.toggleUrlWrap.classList.remove('hidden');
  }

  el.qrTraining.value = cfg.DEFAULT_TRAINING || '';
  el.qrDate.value = getLocalIsoDate();
  el.qrSiteUrl.value = defaultSiteUrl();

  function setConnStatus(ok, label) {
    el.connBadge.textContent = label || (ok ? 'Google Sheets Bağlı' : 'Bağlantı Sorunu');
    el.connBadge.className = 'badge ' + (ok ? 'badge-live' : 'badge-warn');
  }

  function showLoginError(msg) {
    el.loginError.textContent = msg;
    el.loginError.style.display = 'block';
  }

  function showSessionFormError(msg) {
    el.sessionFormError.textContent = msg;
    el.sessionFormError.style.display = 'block';
  }

  async function postApi(payload) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, 20000);
    try {
      const res = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!res.ok) {
        throw new Error('HTTP ' + res.status);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function lockPanel(msg, notifyBackend) {
    const tokenToRevoke = activeToken;
    activeToken = '';
    clearSession(SESSION_TOKEN_KEY);
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    el.fsOverlay.classList.remove('open');
    closeConfirmModal();
    el.adminContent.classList.add('hidden');
    el.btnLogout.classList.add('hidden');
    el.loginScreen.classList.remove('hidden');
    el.loginPassword.value = '';
    el.loginPassword.type = 'password';
    el.btnTogglePw.textContent = 'Göster';

    if (msg) {
      showLoginError(msg);
    } else {
      el.loginError.style.display = 'none';
    }

    if (notifyBackend && tokenToRevoke && isValidScriptUrl(scriptUrl)) {
      postApi({ action: 'adminLogout', token: tokenToRevoke }).catch(function () {});
    }
  }

  function unlockPanel() {
    el.loginScreen.classList.add('hidden');
    el.adminContent.classList.remove('hidden');
    el.btnLogout.classList.remove('hidden');
    setConnStatus(true, 'Google Sheets Bağlı');

    renderAll();

    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(function () {
      if (!document.hidden && activeToken && !isFetching) {
        refreshDashboard(true);
      }
    }, cfg.REFRESH_INTERVAL_MS || 15000);
  }

  function getSelectedSession() {
    if (!selectedSid) return null;
    for (let i = 0; i < sessions.length; i++) {
      if (sessions[i].sid === selectedSid) return sessions[i];
    }
    return null;
  }

  function ensureSelectedSession() {
    if (selectedSid && getSelectedSession()) return;
    const firstActive = sessions.find(function (s) { return s.active; });
    selectedSid = firstActive ? firstActive.sid : (sessions.length ? sessions[0].sid : '');
  }

  function buildTargetUrl(session) {
    if (!session) return '';
    const base = sanitizeHttpUrl(el.qrSiteUrl.value, defaultSiteUrl());
    const url = new URL(base);
    url.searchParams.set('sid', session.sid);
    return url.toString();
  }

  function drawQr(targetEl, size, url) {
    targetEl.textContent = '';
    if (!url || typeof QRCode === 'undefined') return;
    new QRCode(targetEl, {
      text: url,
      width: size,
      height: size,
      colorDark: '#003b5c',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  function updateSessionSelector() {
    ensureSelectedSession();
    el.sessionSelector.textContent = '';

    if (!sessions.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Henüz kayıtlı oturum yok';
      el.sessionSelector.appendChild(opt);
      return;
    }

    sessions.forEach(function (s) {
      const opt = document.createElement('option');
      opt.value = s.sid;
      const statusLabel = s.active ? 'AKTİF' : (s.expired ? 'SÜRESİ DOLDU' : 'KAPALI');
      opt.textContent = '[' + statusLabel + '] ' + s.training + ' — ' + formatDateTR(s.date) + ' (' + s.sid + ')';
      el.sessionSelector.appendChild(opt);
    });
    el.sessionSelector.value = selectedSid;
  }

  function refreshQrArea() {
    const session = getSelectedSession();
    const hasSession = Boolean(session);

    el.btnFullscreen.disabled = !hasSession;
    el.btnDownloadQr.disabled = !hasSession;
    el.btnCopyUrl.disabled = !hasSession;

    if (!hasSession) {
      el.selectedSessionControls.classList.add('hidden');
      el.qrCodePill.classList.add('hidden');
      el.qrUrlPreview.textContent = '';
      el.qrBox.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'qr-empty';
      empty.textContent = 'Aşağıdan yeni bir oturum oluşturduğunuzda projeksiyon QR kodu burada görünecektir.';
      el.qrBox.appendChild(empty);
      return;
    }

    el.selectedSessionControls.classList.remove('hidden');
    el.qrCodePill.classList.remove('hidden');
    el.qrCodeValue.textContent = session.sid;

    if (session.active) {
      el.selectedStatusBadge.textContent = 'Aktif';
      el.selectedStatusBadge.className = 'badge badge-live';
      el.btnToggleSession.textContent = 'Oturumu Kapat';
      el.btnToggleSession.className = 'btn btn-danger-outline btn-xs';
      el.btnFsToggleStatus.textContent = 'Oturumu Kapat';
    } else {
      el.selectedStatusBadge.textContent = session.expired ? 'Süresi Doldu' : 'Kapalı';
      el.selectedStatusBadge.className = 'badge badge-closed';
      el.btnToggleSession.textContent = 'Oturumu Yeniden Aç';
      el.btnToggleSession.className = 'btn btn-success-outline btn-xs';
      el.btnFsToggleStatus.textContent = 'Oturumu Yeniden Aç';
    }
    el.selectedExpiryText.textContent = ' • ' + formatExpiryText(session);

    const url = buildTargetUrl(session);
    el.qrUrlPreview.textContent = url;
    drawQr(el.qrBox, 210, url);

    if (el.fsOverlay.classList.contains('open')) {
      drawQr(el.qrFsBox, 320, url);
      el.fsTrainingBadge.textContent = session.training;
      const meta = [formatDateTR(session.date)];
      if (session.timeRange && session.timeRange !== '-') meta.push(session.timeRange);
      if (session.location && session.location !== '-') meta.push(session.location);
      el.fsDatetime.textContent = meta.join(' • ');
      el.fsCodeValue.textContent = session.sid;
      el.fsStatusNote.textContent = session.active
        ? ''
        : ' • (OTURUM KAPALI)';
    }
  }

  function updateFilterOptions() {
    const current = el.filterTraining.value;
    const seen = new Set();
    const trainings = [];
    records.forEach(function (r) {
      if (r.training && !seen.has(r.training)) {
        seen.add(r.training);
        trainings.push(r.training);
      }
    });

    el.filterTraining.textContent = '';
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'Tüm Eğitimler';
    el.filterTraining.appendChild(allOpt);

    trainings.forEach(function (t) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t;
      el.filterTraining.appendChild(opt);
    });

    if (seen.has(current)) {
      el.filterTraining.value = current;
    }
  }

  function getSessionAttendeeCount(session) {
    if (!session) return 0;
    return records.filter(function (r) {
      if (r.sid && r.sid === session.sid) return true;
      return !r.sid && r.training === session.training && r.date === session.date;
    }).length;
  }

  function updateKpis() {
    const selected = getSelectedSession();
    const sessionCount = getSessionAttendeeCount(selected);
    const uniqueEmails = new Set(records.map(function (r) { return String(r.email || '').toLowerCase(); }).filter(Boolean));
    const uniqueTrainingPairs = new Set(records.map(function (r) { return (r.sid || (r.training + '|' + r.date)); }));
    const totalSessions = Math.max(sessions.length, uniqueTrainingPairs.size);

    el.kpiTotal.textContent = String(records.length);
    el.kpiSession.textContent = String(sessionCount);
    el.kpiTrainings.textContent = String(totalSessions);
    el.kpiEmails.textContent = String(uniqueEmails.size);
    el.fsCount.textContent = String(sessionCount);
  }

  function renderChart() {
    if (typeof Chart === 'undefined') return;
    const counts = new Map();
    records.forEach(function (r) {
      const label = (r.training || 'Eğitim') + ' (' + formatDateTR(r.date) + ')';
      counts.set(label, (counts.get(label) || 0) + 1);
    });

    const labels = Array.from(counts.keys());
    const values = Array.from(counts.values());
    const palette = ['#00629B', '#E87722', '#00B5E2', '#FFA300', '#003b5c'];
    const colors = labels.map(function (_, i) { return palette[i % palette.length]; });

    if (chart) chart.destroy();
    chart = new Chart(el.chartCanvas, {
      type: 'bar',
      data: {
        labels: labels.length ? labels : ['Henüz veri yok'],
        datasets: [{
          label: 'Katılımcı Sayısı',
          data: values.length ? values : [0],
          backgroundColor: colors.length ? colors : ['#cbd5e1'],
          borderRadius: 8,
          maxBarThickness: 56
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            titleFont: { family: 'Montserrat' },
            bodyFont: { family: 'Montserrat' }
          }
        },
        scales: {
          x: {
            ticks: {
              font: { family: 'Montserrat', size: 11 },
              callback: function (val) {
                const lbl = this.getLabelForValue(val);
                return lbl.length > 26 ? lbl.slice(0, 24) + '…' : lbl;
              }
            }
          },
          y: {
            beginAtZero: true,
            ticks: { precision: 0, font: { family: 'Montserrat', size: 11 } }
          }
        }
      }
    });
  }

  function getFilteredRecords() {
    const tFilter = el.filterTraining.value;
    const q = el.filterSearch.value.trim().toLowerCase();
    return records.filter(function (r) {
      if (tFilter && r.training !== tFilter) return false;
      if (q) {
        const hay = [r.name, r.email, r.training, r.location, r.sid].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderTable() {
    const rows = getFilteredRecords();
    el.recordsCountLabel.textContent = 'Gösterilen: ' + rows.length + ' / ' + records.length + ' kayıt';
    el.tbody.textContent = '';

    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 10;
      td.className = 'table-empty';
      td.textContent = records.length ? 'Filtreye uygun katılımcı bulunamadı.' : 'Henüz yoklama kaydı bulunmuyor.';
      tr.appendChild(td);
      el.tbody.appendChild(tr);
      return;
    }

    rows.forEach(function (r, idx) {
      const tr = document.createElement('tr');

      const tdIdx = document.createElement('td');
      tdIdx.textContent = String(idx + 1);
      tr.appendChild(tdIdx);

      const tdTs = document.createElement('td');
      tdTs.textContent = r.timestamp || '-';
      tr.appendChild(tdTs);

      const tdSid = document.createElement('td');
      if (r.sid) {
        const span = document.createElement('span');
        span.className = 'badge-code';
        span.textContent = r.sid;
        tdSid.appendChild(span);
      } else {
        tdSid.textContent = '-';
      }
      tr.appendChild(tdSid);

      const tdTraining = document.createElement('td');
      const strong = document.createElement('strong');
      strong.textContent = r.training || '-';
      tdTraining.appendChild(strong);
      tr.appendChild(tdTraining);

      const tdDate = document.createElement('td');
      tdDate.textContent = formatDateTR(r.date);
      tr.appendChild(tdDate);

      const tdTime = document.createElement('td');
      tdTime.textContent = r.timeRange || '-';
      tr.appendChild(tdTime);

      const tdLoc = document.createElement('td');
      tdLoc.textContent = r.location || '-';
      tr.appendChild(tdLoc);

      const tdName = document.createElement('td');
      tdName.textContent = r.name || '-';
      tr.appendChild(tdName);

      const tdEmail = document.createElement('td');
      tdEmail.textContent = r.email || '-';
      tr.appendChild(tdEmail);

      const tdAction = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger-outline btn-xs';
      delBtn.textContent = 'Sil';
      delBtn.addEventListener('click', function () {
        openConfirmModal(r);
      });
      tdAction.appendChild(delBtn);
      tr.appendChild(tdAction);

      el.tbody.appendChild(tr);
    });
  }

  function renderAll() {
    updateSessionSelector();
    refreshQrArea();
    updateFilterOptions();
    updateKpis();
    renderChart();
    renderTable();
  }

  async function refreshDashboard(silent) {
    if (!activeToken || !isValidScriptUrl(scriptUrl)) return { ok: false };
    isFetching = true;
    try {
      const data = await postApi({ action: 'getDashboard', token: activeToken });
      if (!data || !data.ok) {
        if (data && data.unauthorized) {
          lockPanel((data && data.error) || 'Oturum süresi doldu. Lütfen tekrar giriş yapın.', false);
          return { ok: false };
        }
        setConnStatus(false, 'Güncelleme Hatası');
        if (!silent) toast((data && data.error) || 'Veriler alınamadı.');
        return { ok: false };
      }

      records = Array.isArray(data.records) ? data.records : [];
      sessions = Array.isArray(data.sessions) ? data.sessions : [];
      setConnStatus(true, 'Google Sheets Bağlı');
      renderAll();
      if (!silent) toast('Veriler Google Sheets üzerinden güncellendi.');
      return { ok: true };
    } catch (err) {
      setConnStatus(false, 'Bağlantı Sorunu');
      if (!silent) toast('Google Sheets sunucusuna ulaşılamadı.');
      return { ok: false };
    } finally {
      isFetching = false;
    }
  }

  /* ==========================================================================
   *  GİRİŞ / ÇIKIŞ OLAYLARI
   * ======================================================================== */

  el.btnTogglePw.addEventListener('click', function () {
    const showing = el.loginPassword.type === 'text';
    el.loginPassword.type = showing ? 'password' : 'text';
    el.btnTogglePw.textContent = showing ? 'Göster' : 'Gizle';
  });

  el.btnToggleUrl.addEventListener('click', function () {
    el.loginUrlGroup.classList.toggle('hidden');
  });

  el.loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    el.loginError.style.display = 'none';

    const enteredUrl = (el.loginUrlGroup.classList.contains('hidden') && configuredScriptUrl)
      ? configuredScriptUrl
      : el.loginScriptUrl.value.trim();
    const enteredPw = el.loginPassword.value.trim();

    if (!isValidScriptUrl(enteredUrl)) {
      el.loginUrlGroup.classList.remove('hidden');
      showLoginError('Lütfen geçerli bir Google Apps Script Web App URL adresi girin (https://script.google.com/macros/s/.../exec).');
      return;
    }
    if (!enteredPw) {
      showLoginError('Lütfen yönetici şifresini girin.');
      return;
    }

    scriptUrl = enteredUrl;
    if (!configuredScriptUrl) {
      setLocal(URL_OVERRIDE_KEY, enteredUrl);
    }

    el.btnLogin.disabled = true;
    el.btnLogin.textContent = 'Doğrulanıyor...';
    try {
      const data = await postApi({ action: 'adminLogin', password: enteredPw });
      if (!data || !data.ok || !data.token) {
        showLoginError((data && data.error) || 'Giriş başarısız.');
        return;
      }

      activeToken = data.token;
      setSession(SESSION_TOKEN_KEY, activeToken);
      records = Array.isArray(data.records) ? data.records : [];
      sessions = Array.isArray(data.sessions) ? data.sessions : [];
      selectedSid = '';
      el.loginPassword.value = '';
      unlockPanel();
    } catch (err) {
      showLoginError('Google Sheets bağlantısı kurulamadı. URL adresini ve dağıtım izinlerini (Erişim: Herkes) kontrol edin.');
    } finally {
      el.btnLogin.disabled = false;
      el.btnLogin.textContent = 'Giriş Yap';
    }
  });

  el.btnLogout.addEventListener('click', function () {
    lockPanel('', true);
    toast('Yönetici paneli kilitlendi.');
  });

  /* ==========================================================================
   *  OTURUM OLUŞTURMA & DURUM GÜNCELLEME
   * ======================================================================== */

  el.createSessionForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    el.sessionFormError.style.display = 'none';

    const training = el.qrTraining.value.replace(/\s+/g, ' ').trim();
    const date = el.qrDate.value.trim();
    const start = el.qrStart.value.trim();
    const end = el.qrEnd.value.trim();
    const location = el.qrTrainer.value.replace(/\s+/g, ' ').trim();
    const durationMinutes = parseInt(el.qrDuration.value, 10) || 0;

    if (training.length < 2) {
      showSessionFormError('Lütfen en az 2 karakterli bir eğitim / oturum adı girin.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showSessionFormError('Lütfen geçerli bir eğitim tarihi seçin.');
      return;
    }
    if (start && end && end <= start) {
      showSessionFormError('Bitiş saati başlangıç saatinden sonra olmalıdır.');
      return;
    }

    el.btnCreateSession.disabled = true;
    el.btnCreateSession.textContent = 'Oturum Oluşturuluyor...';
    try {
      const data = await postApi({
        action: 'createSession',
        token: activeToken,
        training: training,
        date: date,
        start: start,
        end: end,
        location: location,
        durationMinutes: durationMinutes
      });

      if (!data || !data.ok) {
        if (data && data.unauthorized) {
          lockPanel(data.error, false);
          return;
        }
        showSessionFormError((data && data.error) || 'Oturum oluşturulamadı.');
        return;
      }

      sessions = Array.isArray(data.sessions) ? data.sessions : sessions;
      if (data.session && data.session.sid) {
        selectedSid = data.session.sid;
      }
      renderAll();
      toast('Yeni oturum oluşturuldu: ' + selectedSid);
    } catch (err) {
      showSessionFormError('Bağlantı hatası nedeniyle oturum oluşturulamadı.');
    } finally {
      el.btnCreateSession.disabled = false;
      el.btnCreateSession.textContent = 'Yeni Oturum Oluştur & QR Üret';
    }
  });

  async function toggleSelectedSessionStatus() {
    const session = getSelectedSession();
    if (!session) return;

    const nextStatus = session.active ? 'KAPALI' : 'AKTIF';
    el.btnToggleSession.disabled = true;
    el.btnFsToggleStatus.disabled = true;
    try {
      const data = await postApi({
        action: 'updateSessionStatus',
        token: activeToken,
        sid: session.sid,
        status: nextStatus
      });
      if (!data || !data.ok) {
        if (data && data.unauthorized) {
          lockPanel(data.error, false);
          return;
        }
        toast((data && data.error) || 'Oturum durumu güncellenemedi.');
        return;
      }
      sessions = Array.isArray(data.sessions) ? data.sessions : sessions;
      renderAll();
      toast(nextStatus === 'AKTIF' ? 'Oturum yeniden açıldı.' : 'Oturum yoklamaya kapatıldı.');
    } catch (err) {
      toast('Bağlantı hatası: Oturum durumu güncellenemedi.');
    } finally {
      el.btnToggleSession.disabled = false;
      el.btnFsToggleStatus.disabled = false;
    }
  }

  el.btnToggleSession.addEventListener('click', toggleSelectedSessionStatus);
  el.btnFsToggleStatus.addEventListener('click', toggleSelectedSessionStatus);

  el.sessionSelector.addEventListener('change', function () {
    selectedSid = el.sessionSelector.value;
    refreshQrArea();
    updateKpis();
  });

  el.qrSiteUrl.addEventListener('change', function () {
    const cleaned = sanitizeHttpUrl(el.qrSiteUrl.value, defaultSiteUrl());
    el.qrSiteUrl.value = cleaned;
    setLocal(SITE_URL_KEY, cleaned);
    refreshQrArea();
  });

  /* ==========================================================================
   *  QR İNDİRME (YÜKSEK ÇÖZÜNÜRLÜKLÜ, SESSİZ ALANLI PNG) & KOPYALAMA
   * ======================================================================== */

  el.btnCopyUrl.addEventListener('click', async function () {
    const session = getSelectedSession();
    if (!session) return;
    const url = buildTargetUrl(session);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        toast('Yoklama linki kopyalandı.');
        return;
      }
    } catch (e) {}

    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('Yoklama linki kopyalandı.');
    } catch (e) {
      toast('Link kopyalanamadı.');
    }
  });

  el.btnDownloadQr.addEventListener('click', function () {
    const session = getSelectedSession();
    if (!session) return;

    const qrCanvas = el.qrBox.querySelector('canvas');
    const qrImg = el.qrBox.querySelector('img');
    const source = qrCanvas || qrImg;
    if (!source) {
      toast('QR görseli henüz hazır değil.');
      return;
    }

    const out = document.createElement('canvas');
    out.width = 840;
    out.height = 1040;
    const ctx = out.getContext('2d');

    // Arka plan ve IEEE CS üst şerit
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.fillStyle = '#00629B';
    ctx.fillRect(0, 0, out.width, 18);
    ctx.fillStyle = '#FFA300';
    ctx.fillRect(0, 18, out.width, 6);

    // Başlık bilgileri
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00629B';
    ctx.font = '700 22px Montserrat, Arial, sans-serif';
    ctx.fillText('IEEE CS ACADEMY • YOKLAMA', out.width / 2, 74);

    ctx.fillStyle = '#0b2545';
    ctx.font = '800 30px Montserrat, Arial, sans-serif';
    const title = session.training.length > 36 ? session.training.slice(0, 34) + '…' : session.training;
    ctx.fillText(title, out.width / 2, 122);

    ctx.fillStyle = '#475569';
    ctx.font = '600 20px Montserrat, Arial, sans-serif';
    const subParts = [formatDateTR(session.date)];
    if (session.timeRange && session.timeRange !== '-') subParts.push(session.timeRange);
    if (session.location && session.location !== '-') subParts.push(session.location);
    ctx.fillText(subParts.join(' • '), out.width / 2, 160);

    // QR çerçevesi + geniş sessiz alan (quiet zone)
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.strokeRect(110, 195, 620, 620);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 150, 235, 540, 540);

    // Alt oturum kodu kutusu
    ctx.fillStyle = '#f0f9ff';
    ctx.fillRect(180, 848, 480, 74);
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.strokeRect(180, 848, 480, 74);

    ctx.fillStyle = '#003b5c';
    ctx.font = '800 32px monospace';
    ctx.fillText('KOD: ' + session.sid, out.width / 2, 896);

    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px Montserrat, Arial, sans-serif';
    ctx.fillText('QR kodu telefon kameranızla okutarak yoklamaya katılın.', out.width / 2, 972);

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'ieee-cs-qr-' + session.date + '-' + session.sid + '.png';
    a.click();
    toast('Yüksek çözünürlüklü QR (PNG) indirildi.');
  });

  /* ==========================================================================
   *  FİLTRELEME, SİLME MODALI & GÜVENLİ CSV DIŞA AKTARMA
   * ======================================================================== */

  function openConfirmModal(record) {
    pendingDeleteRecord = record;
    el.confirmText.textContent =
      '"' + record.name + '" (' + record.email + ') kişisinin "' + record.training + '" oturumundaki yoklama kaydını silmek istediğinize emin misiniz? Bu işlem geri alınamaz.';
    el.confirmModal.classList.add('open');
  }

  function closeConfirmModal() {
    pendingDeleteRecord = null;
    el.confirmModal.classList.remove('open');
  }

  el.btnConfirmCancel.addEventListener('click', closeConfirmModal);
  el.confirmModal.addEventListener('click', function (e) {
    if (e.target === el.confirmModal) closeConfirmModal();
  });

  el.btnConfirmOk.addEventListener('click', async function () {
    if (!pendingDeleteRecord) return;
    const rec = pendingDeleteRecord;
    el.btnConfirmOk.disabled = true;
    el.btnConfirmOk.textContent = 'Siliniyor...';
    try {
      const data = await postApi({
        action: 'deleteRecord',
        token: activeToken,
        rowId: rec.rowId,
        email: rec.email,
        timestamp: rec.timestamp
      });
      if (!data || !data.ok) {
        if (data && data.unauthorized) {
          lockPanel(data.error, false);
          return;
        }
        toast((data && data.error) || 'Kayıt silinemedi.');
        return;
      }
      records = Array.isArray(data.records) ? data.records : records;
      closeConfirmModal();
      renderAll();
      toast('Katılımcı kaydı silindi.');
    } catch (err) {
      toast('Bağlantı hatası: Kayıt silinemedi.');
    } finally {
      el.btnConfirmOk.disabled = false;
      el.btnConfirmOk.textContent = 'Evet, Sil';
    }
  });

  function safeCsvCell(value) {
    let s = String(value === undefined || value === null ? '' : value);
    // Excel / LibreOffice CSV formül enjeksiyon koruması
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return '"' + s.replace(/"/g, '""') + '"';
  }

  el.btnExportCsv.addEventListener('click', function () {
    const rows = getFilteredRecords();
    if (!rows.length) {
      toast('Dışa aktarılacak kayıt bulunmuyor.');
      return;
    }
    const header = ['Kayıt Zamanı', 'Oturum Kodu', 'Eğitim Adı', 'Eğitim Tarihi', 'Saat', 'Konum / Salon', 'Ad Soyad', 'E-posta'];
    const lines = [header.map(safeCsvCell).join(',')];
    rows.forEach(function (r) {
      lines.push([
        r.timestamp,
        r.sid,
        r.training,
        formatDateTR(r.date),
        r.timeRange,
        r.location,
        r.name,
        r.email
      ].map(safeCsvCell).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'ieee-cs-yoklama-' + getLocalIsoDate() + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 1000);
    toast(rows.length + ' kayıt CSV olarak indirildi.');
  });

  /* ==========================================================================
   *  GENEL KONTROLLER & BAŞLANGIÇ OTURUM DOĞRULAMA
   * ======================================================================== */

  el.btnRefresh.addEventListener('click', function () {
    if (!isFetching) refreshDashboard(false);
  });
  el.filterTraining.addEventListener('change', renderTable);
  el.filterSearch.addEventListener('input', renderTable);

  el.btnFullscreen.addEventListener('click', function () {
    if (!getSelectedSession()) return;
    el.fsOverlay.classList.add('open');
    refreshQrArea();
  });
  el.btnCloseFs.addEventListener('click', function () {
    el.fsOverlay.classList.remove('open');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      el.fsOverlay.classList.remove('open');
      closeConfirmModal();
    }
  });

  if (activeToken && isValidScriptUrl(scriptUrl)) {
    refreshDashboard(true).then(function (res) {
      if (res && res.ok) {
        unlockPanel();
      } else {
        lockPanel('', false);
      }
    });
  }
})();
