# IEEE CS Academy — QR Yoklama Sistemi

GitHub Pages üzerinde çalışan, veritabanı olarak **Google Sheets + Google Apps Script** kullanan, oturum doğrulamalı ve güvenlik sertleştirmeli QR yoklama uygulaması.

- **Katılımcı Sayfası:** `https://kano008.github.io/CSAcademy-Yoklama/` (`index.html`)
- **Yönetici Paneli:** `https://kano008.github.io/CSAcademy-Yoklama/admin.html`

## Klasör Yapısı

```text
qr-yoklama/
├── .nojekyll           # GitHub Pages statik yayını hızlandırır
├── index.html          # Katılımcı yoklama formu (?sid=KOD veya manuel kod girişi)
├── admin.html          # Token korumalı yönetici paneli
├── 404.html            # Özel hata sayfası
├── css/
│   └── style.css       # IEEE CS marka kimliği (Montserrat + #00629B/#00B5E2/#E87722/#FFA300)
├── js/
│   ├── config.js       # Google Apps Script /exec URL ayarı
│   ├── form.js         # Oturum doğrulama, geri sayım ve katılımcı formu
│   └── admin.js        # Oturum yönetimi, QR üretimi, Chart.js, güvenli CSV dışa aktarımı
├── Code.gs             # Google Apps Script backend kodu
└── README.md           # Kurulum ve yayınlama rehberi
```

## Güvenlik Özellikleri

- **Backend Oturum Doğrulaması (`Oturumlar` sekmesi):** QR kodları yalnızca 6 haneli benzersiz bir `sid` oturum kodu taşır. Eğitim adı, tarih, saat ve konum sunucu tarafından doğrulanır; sahte eğitim/tarih enjeksiyonu yapılamaz.
- **Süre Sınırı ve Anlık Kapatma:** Oturumlar belirli bir süre sonra otomatik kapanabilir veya yönetici tarafından tek tıkla kapatılıp açılabilir.
- **Token Tabanlı Yönetici Oturumu:** Şifre asla tarayıcıda (`sessionStorage`/`localStorage`) saklanmaz. Girişte sunucu taraflı 48 karakterlik geçici oturum belirteci üretilir; çıkışta sunucudan iptal edilir. `Ayarlar!B2` şifresi değiştirildiğinde tüm açık oturumlar anında düşer.
- **Varsayılan Şifre Engeli & Kaba Kuvvet Koruması:** Zayıf veya varsayılan şifrelerle giriş reddedilir. 5 hatalı denemede giriş 5 dakika kilitlenir.
- **Formül Enjeksiyonu & XSS Koruması:** Hem Google Sheets yazımında hem CSV dışa aktarımında `=`, `+`, `-`, `@` önekli formül saldırıları nötralize edilir. Tüm DOM çıktıları güvenli `textContent` ile üretilir; harici kütüphaneler SRI (`sha384`) ve sıkı CSP başlıklarıyla korunur.
- **Mükerrer Kayıt & Flood Koruması:** Aynı oturumda aynı e-posta ile ikinci kayıt engellenir; tarih/saat alanları metin olarak saklanarak Google Sheets otomatik tarih bozulmaları önlenir.

## Yayınlama Adımları (Üretim)

### 1. Google Sheets & Apps Script Kurulumu

1. Google Drive'da yeni bir **Google Sheets** dosyası oluşturun.
2. **Uzantılar → Apps Script** menüsünü açın, mevcut kodu silip `Code.gs` dosyasının tamamını yapıştırın ve kaydedin.
3. Apps Script üst çubuğundan **`setup`** fonksiyonunu seçip **Çalıştır**'a basın (ilk seferde izin onayı ister). Bu işlem `Yoklama`, `Oturumlar` ve `Ayarlar` sekmelerini otomatik oluşturur.
4. Google Sheets'e dönün, **`Ayarlar`** sekmesindeki **`B2`** hücresine (`ADMIN_SIFRE`) en az 6 karakterli güçlü bir şifre yazın.
   - *İsteğe bağlı:* Şifreyi düz metin yerine `sha256:<64-karakter-hex>` biçiminde de saklayabilirsiniz.
5. Apps Script'te **Dağıt → Yeni dağıtım → Tür: Web uygulaması** seçin:
   - **Yürütülecek kullanıcı:** `Ben`
   - **Erişim yetkisi olanlar:** `Herkes`
6. Dağıtım sonunda verilen `https://script.google.com/macros/s/.../exec` URL'sini kopyalayın.

> **Not:** `Code.gs` içinde ileride değişiklik yaparsanız, değişikliklerin canlıya geçmesi için **Dağıt → Dağıtımları yönet → Yeni sürüm** oluşturmanız gerekir.

### 2. Frontend Yapılandırması & GitHub Pages Yayını

1. `js/config.js` dosyasını açın ve kopyaladığınız `/exec` URL'sini `SCRIPT_URL` alanına yapıştırın:
   ```js
   window.APP_CONFIG = Object.freeze({
     SCRIPT_URL: "https://script.google.com/macros/s/AKfycb.../exec",
     PUBLIC_SITE_URL: "https://kano008.github.io/CSAcademy-Yoklama/",
     DEFAULT_TRAINING: "",
     REFRESH_INTERVAL_MS: 15000
   });
   ```
2. `qr-yoklama/` klasörünün **içindeki dosyaları** `https://github.com/Kano008/CSAcademy-Yoklama` reposunun kök dizinine yükleyin (push).
3. GitHub repo ayarlarında **Settings → Pages → Build and deployment** bölümünden:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` seçip kaydedin.
4. Birkaç dakika içinde site `https://kano008.github.io/CSAcademy-Yoklama/` adresinde yayına alınacaktır.

## Kullanım Akışı

1. Yönetici `admin.html` adresine girip `Ayarlar!B2`'de belirlediği şifreyle oturum açar.
2. Eğitim adı, tarih, saat aralığı, salon/eğitmen ve yoklama süresini seçip **Yeni Oturum Oluştur & QR Üret** butonuna tıklar.
3. **Projeksiyon Tam Ekran** ile QR kodu ve 6 haneli oturum kodunu salona yansıtır (veya yüksek çözünürlüklü PNG olarak indirir).
4. Katılımcılar QR kodu okutup (veya doğrudan siteden 6 haneli kodu girip) Ad Soyad ve E-posta bilgilerini gönderir.
5. Eğitim sonunda yönetici tek tıkla **Oturumu Kapat** diyerek geç/paylaşılmış QR kullanımlarını anında durdurur ve **CSV İndir** ile yoklama listesini dışa aktarır.
