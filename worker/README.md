# BizBize Riders: özel pilot API

Cloudflare Workers ve ayrı Neon PostgreSQL projesi. Mevcut Supabase
projelerinin, verilerinin ve anahtarlarının hiçbirine dokunmaz. Uygulamalar
yalnızca bu Worker'ın belli HTTPS uçlarına erişir; genel SQL köprüsü veya
tarayıcıya verilen PostgreSQL bilgisi yoktur.

## Yayın

1. Riders'a ayrılmış Neon veritabanında `schema.sql` çalıştırılır. Worker
   bağlantı bilgileri yalnızca `riders` şemasını gören, bu uygulamaya
   ayrılmış kullanıcıya ait olmalı; mümkünse DB sahibi kullanılmaz.
2. Worker secret alanları: `DATABASE_URL` (TLS zorunlu, Neon PostgreSQL
   bağlantı bilgisi), `RIDERS_ACCESS_CODE` (en az 24 karakter;
   kriptografik rastgele, örneğin 24 bayt hex). Davet kodu yalnızca
   güvenilen pilot katılımcılarına verilir.
3. Android push için ayrı Firebase projesinin kısıtlı FCM gönderici
   hesabı `FCM_SERVICE_ACCOUNT_JSON` Worker secret'ına bağlanır.
   Firebase projesi Android paketinin kayıtlı FCM projesiyle eşleşir.
4. iPhone web push için `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` tanımlanır. Subject doğrulanmış, herkese açık bir
   HTTPS uygulama adresi olabilir. VAPID özel anahtarı tarayıcıya verilmez.
   Worker iPhone web uygulamasının gerçek HTTPS origin'ini
   `APP_ORIGINS` (virgülle ayrılmış tam origin listesi, sonda `/` yok)
   içinde görmelidir. Yerel Android WebView `https://localhost`
   ayrıca kabul edilir.
5. `npm ci`, `npm test`, `npm run check` (yerel dry-run) ve yetkili hesapta
   `npm run deploy`. Önce `GET /v1/health`, sonra iki izole pilot
   hesapla akışları doğrula. `GET /v1/push` yalnızca mevcut
   yapılandırmayı gösterir, gerçek cihaz teslimini doğrulamaz.

Veritabanı ve davet kodu yalnızca Worker'a, Firebase gönderici anahtarı
yalnızca Worker'a girilir. Anahtarları GitHub, sürüm dosyaları, örnek
`.env`, APK veya sohbet içine eklemeyin. Pilot IP oran sınırı davet
koduyla tuzlanmış özeti kullanır; API yanıtları veritabanı veya kimlik
hatası ayrıntılarını dışarı vermez.

## Kapsam

- Davet koduyla ayrı kullanıcı ve rastgele bearer oturum anahtarı.
  Hızlı pilot kurulumu içindir; parola/e-posta kurtarma, ve kullanıcı
  başına ayrı tek kullanımlık davet yoktur. Kodu paylaşan biri yeni
  pilot hesabı oluşturabilir. Kimlik/cihaz taşıma henüz yoktur.
- Doğrulanmış katılımcılar arasında birebir metin mesajı, ses/görüntü
  için WebRTC teklifi, cevap, ICE ve arama durumunu aktarma. SDP ve
  mesajlar yalnızca kayıtlı iki katılımcıya görünür. Bu, WhatsApp
  tarzı uçtan uca şifreli mesajlaşma değildir.
- Bildirimler yazma işlemiyle aynı SQL işleminde kuyruklanır ve
  hemen gönderilmeye çalışılır. Kapalı uygulama için Android'de FCM,
  iPhone'da ana ekrana eklenmiş web uygulamasında Web Push. Test
  yanıtındaki `accepted` sağlayıcının kabulüdür. Sıradan iPhone web
  sürümü iOS'un yerel CallKit çağrı ekranını açamaz.
- Gelen arama 45 saniyede biter. Geç kalan davet gönderilmez.
  Kısa ağ hatalarında hemen tekrar denenir, sonraki işlem ve bakım
  çalışması kalıcı satırları işler. Bakım yarım saatte bir yapılarak
  Neon'un boşta uyumasına izin verilir. Provider kesintisinde
  zamanında çağrı teslimi garanti edilmez.
- Çıkışın sunucu tarafı ilgili oturumu ve o pilot hesabın cihaz
  aboneliklerini kaldırır. Token DB'de yalnızca SHA-256 özeti olarak
  saklanır ve oturum 180 gün geçerlidir.
- TURN taşımacılığı bu Worker'ın kapsamı dışındadır. İki farklı ağda
  sesin gerçekten bağlantı kurduğu fiziksel cihazlarla muayene
  edilmeli; özellikle kısıtlı mobil ağlar için TURN gerekir.

`npm test` yerel gerçek PostgreSQL (PGlite), sahte push sağlayıcısı,
ve Web Crypto ile gerçek RFC 8291 web push şifrelemesini sınar.
Canlı DB, Google/Apple gönderimi veya gerçek telefon teyidi yerine geçmez.
