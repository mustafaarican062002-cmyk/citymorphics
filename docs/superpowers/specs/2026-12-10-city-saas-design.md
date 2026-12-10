# CityMorphics SaaS: city.rustapi.cloud, hesaplar ve paylaşım — tasarım

Tarih: 2026-12-10 · Durum: uygulandı (Tuntii soru istemedi; açık kalanlar aşağıda ajan kararı olarak işaretli)

## Amaç ve neden

CityMorphics bugün tamamen tarayıcıda çalışan bir Vite + React uygulaması. Kullanıcı GeoJSON/GeoPackage yükleyebiliyor, analiz yapabiliyor, ama sekmeyi kapatınca her şey gidiyor; kalıcı olan tek şey elle indirilen proje JSON'u. Hedef:

1. Uygulamayı **https://city.rustapi.cloud** altında herkese açık yayınlamak.
2. **Üyelik sistemi** eklemek: insanlar hesap açıp kendi verilerini (yükledikleri katmanlar, çizdikleri alanlar, analizleri) hesaplarına kaydedebilsin, geri döndüklerinde bulsun.
3. Bir projeyi **salt okunur paylaşım linkiyle** başkasına gösterebilsin (ör. plancı → belediyedeki meslektaşı).

Ödeme/paywall **şimdilik yok** (kullanıcı kararı).

## Hedefler

- city.rustapi.cloud'da üretim yayını; bugün yalnız Vite dev proxy'leriyle çalışan veri bağlayıcıları (Microsoft binaları, WorldPop, Overpass, Copernicus, Open-Meteo hava, OpenAQ, TÜİK mahalle) canlıda da çalışır.
- E-posta + şifre ile hesap; e-posta doğrulama ve e-postayla şifre sıfırlama.
- Giriş yapan kullanıcı projesini hesabına kaydeder, listeler, açar, günceller, siler.
- Proje sahibi bir paylaşım linki açar/kapatır; linki bilen herkes (girişsiz) projeyi salt okunur görür.
- Kullanıcı hesabını ve tüm verisini silebilir.

## Hedef dışı (bu sürümde yok)

- Ödeme, plan, kota satışı.
- Takım/kurum hesapları, roller, davet.
- Kullanıcı verilerinin herkese açık bir katalogda görünmesi (seçenek C reddedildi).
- Google/OAuth ile giriş (sonra eklenebilir).
- Projeler arası tekrar kullanılabilir ayrı bir "katman kütüphanesi" — v1'de kullanıcı verisi projenin içinde yaşar (bkz. Benim kararlarım).
- Sunucu tarafında analiz; analizler tarayıcıda kalır.
- Gerçek zamanlı ortak düzenleme.

## Anti-hedefler (çalışsa bile başarısızlık sayılır)

- Uygulamayı kullanmak için girişi zorunlu kılmak. Anonim kullanım bugünkü gibi çalışmalı; hesap yalnız kaydetmek ve paylaşmak için.
- Bir kullanıcının projesinin, sahibi paylaşım linki açmadan başkasınca okunabilmesi.
- Bugünkü "dosya olarak indir / dosyadan aç" akışını bozmak.

## Kısıtlar

- Barındırma: hostlab (31.210.42.139), docker compose + nginx, `*.rustapi.cloud` wildcard sertifika (vbot/v.rustapi.cloud ile aynı kalıp).
- Open-Meteo ücretsiz endpoint'leri (yükseklik, hava kalitesi) ticari olmayan kullanım içindir. Paywall olmadığı sürece sorun değil; **ödeme gelirse bu yeniden ele alınmalı**.
- Overpass halka açık sunucularının kullanım kuralları var; uygulamadaki 5 km² ve 12.000 öğe sınırları korunur.
- Proje anlık görüntüsü (`format: 'urban-dna-project', version: 1`) tüm katmanların GeoJSON verisini içerir; Microsoft bina katmanı içeren bir proje onlarca MB olabilir. Boyut sınırları buna göre konur.
- Kişisel veri (e-posta, kullanıcı dosyaları) saklanacak: KVKK açısından hesap silme ve kısa bir gizlilik notu gerekli.

## Yaklaşımlar

| Yaklaşım | Artı | Eksi |
|---|---|---|
| PocketBase (hazır Go binary) | En az kod, auth/dosya/admin hazır | Sunucu mantığı onun kalıplarına bağlı |
| **Kendi Go backend'i + SQLite (seçildi)** | Tam kontrol; bones-cloud'un test edilmiş auth/oturum kodu uyarlanır; tek binary + tek dosya DB | Daha çok kod ve test |
| RustAPI | Kendi framework'ünün vitrini | Auth/oturum Rust'ta sıfırdan; en riskli kısım baştan yazılır |
| Supabase (bulut) | Hızlı | Hostlab dışı, harici hesap/limitler |

Kullanıcı kendi backend'ini ve dil olarak **Go**'yu seçti. Gerekçe: bones-cloud'da (`internal/auth`, `internal/api/session.go`, `internal/mail`) argon2 şifre hash'i, hash'lenmiş oturum token'ı, CSRF, giriş hız sınırı, zamanlama eşitleyici dummy hash, doğrulama/sıfırlama e-postası (Resend) zaten var ve test edilmiş.

## Mimari

```
tarayıcı ──► nginx (city.rustapi.cloud, TLS)
              ├─ /                 → /var/www/city.rustapi.cloud (vite build çıktısı, SPA fallback)
              ├─ /api/             → 127.0.0.1:<port> Go servisi (citymorphics-api)
              └─ /microsoft-data, /worldpop, /overpass, ... → dış sağlayıcılar (vite.config.js'teki 11 proxy'nin nginx karşılığı)
Go servisi ── SQLite (data/city.db) + data/projects/<id>.json.gz
```

- Repo düzeni: aynı repoda `server/` altında ayrı Go modülü (`server/cmd/citymorphics-api`, `server/internal/{auth,api,store,mail}`), `deploy/` altında `Dockerfile`, `docker-compose.yml`, `nginx-city.rustapi.cloud.conf`, `backup.sh`, `README.md`.
- Veri proxy'leri **nginx'te** kalır (Go kodu yok). `vite.config.js` bloklarının birebir karşılığı: aynı yol önekleri, aynı hedefler, `proxy_ssl_server_name on`, `Host` başlığı hedefe göre, Overpass için aynı `User-Agent`.
- Geliştirmede `vite.config.js`'e `/api` → `http://localhost:<port>` proxy'si eklenir.

### Veri modeli (SQLite, `modernc.org/sqlite`, cgo'suz)

- `users(id, email UNIQUE, password_hash, email_verified, created_at)`
- `sessions(token_hash PK, user_id, csrf, expires_at)`
- `tokens(token_hash PK, user_id, kind ['verify'|'reset'], expires_at)`
- `projects(id, owner_id, name, size_bytes, share_token UNIQUE NULL, created_at, updated_at)`
- Proje gövdesi diskte `data/projects/<id>.json.gz` (geçici dosyaya yaz → rename). DB'de yalnız metadata.

Paylaşım token'ı 32 bayt rastgele, base64url; DB'de düz saklanır, çünkü sahibi linki tekrar kopyalayabilmeli. Kapatıp açmak yeni token üretir (eski link ölür).

### API (`/api/v1`)

Auth (bones-cloud'dan uyarlanır, kurum/rol alanları çıkarılır):
- `POST /auth/signup {email,password}` · `POST /auth/login` · `POST /auth/logout` · `GET /me`
- `POST /auth/verify {token}` · `POST /auth/verify/resend` · `POST /auth/reset/request {email}` · `POST /auth/reset {token,password}`
- `DELETE /me {password}` → kullanıcıyı, oturumlarını, projelerini ve dosyalarını siler.

Projeler (doğrulanmış oturum + CSRF; başkasının projesi her zaman **404**):
- `GET /projects` → `[{id,name,sizeBytes,shared,shareUrl,updatedAt}]`
- `POST /projects` (gövde = proje anlık görüntüsü + `name`) → `{id}`
- `GET /projects/{id}` · `PUT /projects/{id}` · `DELETE /projects/{id}`
- `POST /projects/{id}/share` → `{url}` · `DELETE /projects/{id}/share`

Herkese açık:
- `GET /shared/{token}` → `{name, project}` (oturum gerekmez; `Cache-Control: no-store`; geçersiz token 404)
- `GET /healthz`

Sunucu tarafı doğrulama: `Content-Type: application/json`; gövde ≤ 50 MB (`http.MaxBytesReader`); JSON ayrıştırılır ve `format === 'urban-dna-project'`, `version === 1`, `layers` dizi olmalı; ad 1–120 karakter. Kullanıcı başına en çok 50 proje ve toplam 500 MB (sıkıştırılmamış). nginx `client_max_body_size 50m` yalnız `/api/v1/projects` için.

### Frontend

- Üst çubukta hesap düğmesi: girişsizken "Giriş yap", girişliyken e-posta + menü (Projelerim, Çıkış, Hesabı sil).
- Giriş/kayıt/şifre sıfırlama tek bir modal (`<dialog>`). Doğrulama ve sıfırlama linkleri `/#/verify/<token>`, `/#/reset/<token>`.
- `openProject` içindeki geri yükleme mantığı `restoreProject(projectObject)` fonksiyonuna çıkarılır; dosyadan açma, hesaptan açma ve paylaşım linkinden açma aynı fonksiyonu kullanır.
- "Kaydet": girişliyse hesaba kaydeder (açık proje hesaptan geldiyse `PUT`, değilse ad sorup `POST`); girişsizse giriş modalını açar. "Dosya olarak indir" ayrı düğme olarak kalır.
- "Projelerim" paneli: liste, aç, yeniden adlandır, sil, paylaşım aç/kapat + "linki kopyala".
- Paylaşım linki `https://city.rustapi.cloud/p/<token>`: uygulama açılışta yolu okur, `GET /shared/<token>` ile projeyi yükler, üstte "Salt okunur paylaşım" şeridi gösterir, hesaba kaydet düğmesini gizler. Girişli ziyaretçi için "Kopyasını hesabıma kaydet" (yeni `POST`). Dosya olarak indirme açık kalır.
- Kısa gizlilik notu (footer linki): ne saklanıyor, nasıl silinir.

### E-posta

bones-cloud'daki Resend gönderici uyarlanır. `CITY_RESEND_KEY` boşsa kullanıcılar doğrulanmış olarak açılır ve e-postalar yalnız loglanır (bones-cloud ile aynı davranış); bu durumda şifre sıfırlama çalışmaz.

### Deploy ve işletim

- Docker compose: tek `app` servisi, `127.0.0.1:<port>` bağlı, `./data` volume, `restart: unless-stopped`. Sırlar `deploy/.env` içinde (commit edilmez).
- nginx dosyası `deploy/nginx-city.rustapi.cloud.conf`, `sites-enabled`'a link. Sertifika wildcard `*.rustapi.cloud`.
- Statik build: `npm ci && npm run build` → `dist/` → `/var/www/city.rustapi.cloud`.
- Yedek: günlük cron, `citymorphics-api -backup` (`VACUUM INTO`) + `data/projects` tar'ı, 7 gün saklama, boş/bozuk yedekte eskileri silmez (bones-cloud `backup.sh` kalıbı).
- DNS: `city.rustapi.cloud` A kaydı → hostlab.

### Test

- Go: signup/login/logout/me, yanlış şifre ve bilinmeyen e-posta aynı yanıt, hız sınırı, CSRF eksik → 403, doğrulanmamış kullanıcı proje uçlarında 403, B kullanıcısı A'nın projesine GET/PUT/DELETE/share → 404, paylaşım kapatılınca eski token 404, boyut sınırı → 413, geçersiz format → 400, hesap silme dosyaları da siler.
- Frontend: `restoreProject` için vitest (geçerli/geçersiz anlık görüntü).
- CI (`.github/workflows/ci.yml`): mevcut Node işine ek olarak `server/` için `go vet` + `go test ./...`.

## Benim kararlarım (düzeltilebilir)

- Kullanıcı verisi v1'de **proje içinde** yaşar: yüklenen katmanlar zaten proje anlık görüntüsünün parçası. Ayrı katman kütüphanesi istenirse v2.
- Veri proxy'leri Go'da değil nginx'te.
- SQLite + diskte gzip dosyalar; Postgres yok.
- Sınırlar: proje başına 50 MB, kullanıcı başına 50 proje / 500 MB, şifre 10–128 karakter, oturum 30 gün.
- Paylaşım linkini girişli ziyaretçi kendi hesabına kopyalayabilir.
- Backend aynı repoda `server/` altında.
- Kötüye kullanıma karşı (e-posta doğrulaması kapalıyken de geçerli): IP başına kayıt hız sınırı (bones-cloud limiter'ı), sunucu genelinde toplam proje depolama tavanı (`CITY_STORAGE_CAP_GB`, varsayılan 3 GB, çünkü hostlab diskinde açılışta 7 GB boş vardı; aşılınca yeni kayıt/yükleme 507), `/healthz` yanıtında kullanılan alan.
- Veri proxy'leri herkese açık kalır ama nginx'te IP başına `limit_req` (ör. 10 istek/sn, burst 40; Overpass için daha düşük) uygulanır. Microsoft karo önbelleği v1'de yok. Bilinen risk: tüm kullanıcıların Overpass/WorldPop/OpenAQ trafiği hostlab IP'sinden çıkar ve sağlayıcıların IP limitlerini paylaşır.
- Hesap silinince canlı veri hemen silinir; yedeklerde en çok 7 gün kalır (disk az olduğu için yedek saklama 7 gün) ve gizlilik notu bunu açıkça söyler. Yedeklerden ayıklama yapılmaz.
- E-posta açılışta kapalı: Resend alan adı doğrulaması yapılmadı. `CITY_RESEND_KEY` boşken hesaplar doğrulanmış açılır, şifre sıfırlama çalışmaz. Anahtar eklenince açılır.
- Gizlilik notunda veri sorumlusu "RustAPI Cloud" (Tuntii, 2026-12-10).
- Kayıt formunda ad alanı yok; yalnız e-posta + şifre.
- Yedek: `citymorphics-api -backup` (SQLite `VACUUM INTO`) + `projects/` tar'ı; host'ta sqlite3 yok.

## Uygulayıcıya bırakılanlar

- Go servisinin portu (hostlab'de boş bir 87xx).
- UI metinleri ve modal/panel görsel düzeni (mevcut stil dilinde).
- bones-cloud kodundan hangi parçaların birebir kopyalanıp hangilerinin sadeleştirileceği.
