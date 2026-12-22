(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const URL_OVERRIDE_KEY = 'qr_yoklama_script_url_v2';
  const SCRIPT_URL_REGEX = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  const SID_REGEX = /^[A-Z0-9]{4,12}$/;
  const NAME_REGEX = /^[\p{L}\s'.-]+$/u;
  const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

  function getStorage(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function isValidScriptUrl(url) {
    return SCRIPT_URL_REGEX.test(String(url || '').trim());
  }

  function formatDateTR(iso) {
    if (!iso) return '-';
    const parts = String(iso).split('-');
    return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : String(iso);
  }

  function resolveScriptUrl() {
    const configured = String(cfg.SCRIPT_URL || '').trim();
    if (configured) return configured;
    return String(getStorage(URL_OVERRIDE_KEY, '')).trim();
  }

  const scriptUrl = resolveScriptUrl();
  const isLive = isValidScriptUrl(scriptUrl);

  const el = {
    badge: document.getElementById('training-badge'),
    heroTitle: document.getElementById('hero-title'),
    dt: document.getElementById('training-datetime'),
    countdown: document.getElementById('session-countdown'),
    stateLoading: document.getElementById('state-loading'),
    codeForm: document.getElementById('code-form'),
    inputSid: document.getElementById('input-sid'),
    codeError: document.getElementById('code-error'),
    btnLoadCode: document.getElementById('btn-load-code'),
    stateClosed: document.getElementById('state-closed'),
    closedTitle: document.getElementById('closed-title'),
    closedMessage: document.getElementById('closed-message'),
    btnTryAnother: document.getElementById('btn-try-another'),
    form: document.getElementById('attendance-form'),
    nameInput: document.getElementById('input-name'),
    emailInput: document.getElementById('input-email'),
    errName: document.getElementById('error-name'),
    errEmail: document.getElementById('error-email'),
    formErr: document.getElementById('form-error'),
    btnSubmit: document.getElementById('btn-submit'),
    success: document.getElementById('form-success'),
    successSummary: document.getElementById('success-summary'),
    btnNew: document.getElementById('btn-new')
  };

  let activeSession = null;
  let countdownTimer = null;

  function showOnly(panel) {
    [el.stateLoading, el.codeForm, el.stateClosed, el.form, el.success].forEach(function (node) {
      node.classList.add('hidden');
    });
    if (panel) panel.classList.remove('hidden');
  }

  function stopCountdown() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    el.countdown.classList.add('hidden');
    el.countdown.textContent = '';
  }

  function startCountdown(expiresAt) {
    stopCountdown();
    if (!expiresAt) return;
    const targetMs = Date.parse(expiresAt);
    if (isNaN(targetMs)) return;

    function tick() {
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        stopCountdown();
        showClosedState(
          'Oturum Süresi Doldu',
          'Bu yoklama oturumunun süresi tamamlanmıştır. Katılım kaydı artık kabul edilmiyor.',
          true
        );
        return;
      }
      const totalSec = Math.ceil(diff / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      el.countdown.textContent = 'Kalan süre: ' + mins + ' dk ' + (secs < 10 ? '0' : '') + secs + ' sn';
      el.countdown.classList.remove('hidden');
    }

    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  function renderSessionHeader(session) {
    if (!session) {
      el.badge.textContent = 'IEEE CS Academy';
      el.heroTitle.textContent = 'Yoklamaya Katıl';
      el.dt.textContent = 'Eğitim salonundaki QR kodu okutun veya oturum kodunu girin.';
      stopCountdown();
      return;
    }
    el.badge.textContent = session.training || 'IEEE CS Academy';
    el.heroTitle.textContent = 'Yoklamaya Katıl';

    const parts = [];
    if (session.date) parts.push(formatDateTR(session.date));
    if (session.timeRange && session.timeRange !== '-') parts.push(session.timeRange);
    if (session.location && session.location !== '-') parts.push(session.location);
    parts.push('Kod: ' + session.sid);
    el.dt.textContent = parts.join(' • ');
  }

  function showClosedState(title, message, allowRetryCode) {
    stopCountdown();
    el.closedTitle.textContent = title;
    el.closedMessage.textContent = message;
    el.btnTryAnother.classList.toggle('hidden', !allowRetryCode);
    showOnly(el.stateClosed);
  }

  function showCodeEntry(initialError) {
    activeSession = null;
    renderSessionHeader(null);
    el.codeError.style.display = 'none';
    if (initialError) {
      el.codeError.textContent = initialError;
      el.codeError.style.display = 'block';
    }
    showOnly(el.codeForm);
    el.inputSid.focus();
  }

  function clearFormErrors() {
    el.errName.style.display = 'none';
    el.errEmail.style.display = 'none';
    el.formErr.style.display = 'none';
    el.nameInput.classList.remove('invalid');
    el.emailInput.classList.remove('invalid');
  }

  function showFormError(msg) {
    el.formErr.textContent = msg;
    el.formErr.style.display = 'block';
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

  function renderSummary(rows) {
    el.successSummary.textContent = '';
    rows.forEach(function (pair) {
      const row = document.createElement('div');
      row.className = 'summary-row';

      const k = document.createElement('span');
      k.className = 'summary-key';
      k.textContent = pair[0];

      const v = document.createElement('span');
      v.className = 'summary-val';
      v.textContent = pair[1];

      row.appendChild(k);
      row.appendChild(v);
      el.successSummary.appendChild(row);
    });
  }

  async function loadSession(rawSid) {
    const sid = String(rawSid || '').trim().toUpperCase();
    if (!SID_REGEX.test(sid)) {
      showCodeEntry('Lütfen 6 karakterli geçerli bir oturum kodu girin.');
      return;
    }

    showOnly(el.stateLoading);
    try {
      const data = await postApi({ action: 'getSession', sid: sid });
      if (!data || !data.ok || !data.session) {
        renderSessionHeader(null);
        showClosedState(
          'Oturum Bulunamadı',
          (data && data.error) || 'Bu koda ait bir yoklama oturumu bulunamadı.',
          true
        );
        return;
      }

      const session = data.session;
      renderSessionHeader(session);

      if (!session.active) {
        showClosedState(
          session.expired ? 'Oturum Süresi Doldu' : 'Yoklama Kapatıldı',
          session.expired
            ? 'Bu eğitim oturumunun yoklama süresi dolmuştur.'
            : 'Bu eğitim oturumu yönetici tarafından kapatılmıştır.',
          true
        );
        return;
      }

      activeSession = session;
      clearFormErrors();
      el.form.reset();
      showOnly(el.form);
      startCountdown(session.expiresAt);
      el.nameInput.focus();
    } catch (err) {
      renderSessionHeader(null);
      showClosedState(
        'Bağlantı Hatası',
        'Oturum bilgileri alınamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
        true
      );
    }
  }

  el.codeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    el.codeError.style.display = 'none';
    const sid = el.inputSid.value.trim().toUpperCase();
    if (!SID_REGEX.test(sid)) {
      el.codeError.textContent = 'Oturum kodu yalnızca harf ve rakamdan oluşmalıdır (örn: A7K3M9).';
      el.codeError.style.display = 'block';
      return;
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('sid', sid);
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      // history API desteklenmiyorsa devam et
    }
    loadSession(sid);
  });

  el.btnTryAnother.addEventListener('click', function () {
    el.inputSid.value = '';
    showCodeEntry('');
  });

  el.form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearFormErrors();

    if (!isLive || !activeSession) {
      showFormError('Aktif bir yoklama oturumu bulunamadı.');
      return;
    }

    const name = el.nameInput.value.replace(/\s+/g, ' ').trim();
    const email = el.emailInput.value.trim().toLowerCase();
    let hasErr = false;

    const nameParts = name.split(' ').filter(Boolean);
    if (
      name.length < 3 ||
      name.length > 100 ||
      nameParts.length < 2 ||
      nameParts[0].length < 2 ||
      nameParts[nameParts.length - 1].length < 2 ||
      !NAME_REGEX.test(name) ||
      /^[=+\-@]/.test(name)
    ) {
      el.errName.textContent = 'Lütfen geçerli bir Ad Soyad girin (en az iki kelime, yalnızca harf).';
      el.errName.style.display = 'block';
      el.nameInput.classList.add('invalid');
      hasErr = true;
    }

    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      el.errEmail.textContent = 'Lütfen geçerli bir e-posta adresi girin.';
      el.errEmail.style.display = 'block';
      el.emailInput.classList.add('invalid');
      hasErr = true;
    }

    if (hasErr) return;

    el.btnSubmit.disabled = true;
    el.btnSubmit.textContent = 'Kaydediliyor...';

    try {
      const data = await postApi({
        action: 'submit',
        sid: activeSession.sid,
        name: name,
        email: email
      });

      if (!data || !data.ok) {
        if (data && data.closed) {
          showClosedState(
            'Yoklama Kapandı',
            data.error || 'Bu yoklama oturumu kapatılmıştır.',
            true
          );
          return;
        }
        showFormError((data && data.error) || 'Kayıt gönderilemedi.');
        return;
      }

      const confirmedSession = data.session || activeSession;
      const stamp = data.timestamp || new Intl.DateTimeFormat('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }).format(new Date());

      const summaryRows = [
        ['Ad Soyad', name],
        ['E-posta', email],
        ['Eğitim', confirmedSession.training],
        ['Tarih / Saat', formatDateTR(confirmedSession.date) + ' • ' + (confirmedSession.timeRange || '-')],
        ['Oturum Kodu', confirmedSession.sid],
        ['Kayıt Zamanı', stamp]
      ];
      if (confirmedSession.location && confirmedSession.location !== '-') {
        summaryRows.splice(4, 0, ['Konum / Salon', confirmedSession.location]);
      }

      renderSummary(summaryRows);
      showOnly(el.success);
    } catch (err) {
      showFormError('Bağlantı hatası oluştu. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      el.btnSubmit.disabled = false;
      el.btnSubmit.textContent = 'Yoklamayı Gönder';
    }
  });

  el.btnNew.addEventListener('click', function () {
    el.form.reset();
    clearFormErrors();
    showOnly(el.form);
    el.nameInput.focus();
  });

  // Başlangıç akışı
  if (!isLive) {
    renderSessionHeader(null);
    showClosedState(
      'Sistem Yapılandırılmadı',
      'Google Apps Script bağlantısı henüz tanımlanmamış. Lütfen yöneticiden js/config.js içindeki SCRIPT_URL alanını tamamlamasını isteyin.',
      false
    );
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const initialSid = (params.get('sid') || params.get('kod') || '').trim().toUpperCase();
  if (initialSid) {
    loadSession(initialSid);
  } else {
    showCodeEntry('');
  }
})();
