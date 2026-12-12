# BizBize Riders: özel pilot API

Cloudflare Workers ve ayrı Neon PostgreSQL projesi. Mevcut Supabase
projelerinin, verilerinin ve anahtarlarının hiçbirine dokunmaz. Uygulamalar
yalnızca bu Worker'ın belli HTTPS uçlarına erişir; genel SQL köprüsü veya
tarayıcıya verilen PostgreSQL bilgisi yoktur.

## Yayın

1. Riders'a ayrılmış yeni Neon veritabanında `schema.sql` ve ardından
   `migrations/001_invites.sql` uygulanır. Mevcut Riders veritabanında
   yalnızca `migrations/001_invites.sql` gerekir. Worker
   bağlantı bilgileri yalnızca `riders` şemasını gören, bu uygulamaya
   ayrılmış kullanıcıya ait olmalı; mümkünse DB sahibi kullanılmaz.
2. Worker secret alanları: `DATABASE_URL` (TLS zorunlu, Neon PostgreSQL
   bağlantı bilgisi), `RIDERS_INVITE_SIGNING_KEY` (yeni, en az 24 karakterli kriptografik
   rastgele, örneğin 32 bayt hex). Eski `RIDERS_ACCESS_CODE` tekrar
   kullanılmaz ve kullanıcıya imza anahtarı verilmez.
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

Veritabanı ve davet imza anahtarı yalnızca Worker'a, Firebase gönderici anahtarı
yalnızca Worker'a girilir. Anahtarları GitHub, sürüm dosyaları, örnek
`.env`, APK veya sohbet içine eklemeyin. Pilot IP oran sınırı imza
anahtarıyla tuzlanmış özeti kullanır; API yanıtları veritabanı veya kimlik
hatası ayrıntılarını dışarı vermez.

## Tek kullanımlık davet

`npm run invite -- 30`, yetkili operatörün yerel ortamındaki
`RIDERS_INVITE_SIGNING_KEY` veya özel `RIDERS_SIGNING_KEY_FILE` yolunu
kullanır. Yazdığı anahtar değil, **tek kullanımlık 30 dakikalık r1
davetidir**; azami süre bir gündür. Aynı davet iki cihazda kullanılamaz,
her katılımcıya ayrı davet hazırlanır. Daveti URL kullanıyorsanız sorgu
parametresi değil fragment olarak paylaşın. Var olan bearer oturumlarının
süresi ve kullanıcı kimlikleri yeni davete geçerken değişmez.

`RIDERS_API_URL` ile `npm run smoke` yalnızca izinli pilot API'ye karşı
yürütülür. Sentetik hesaplar ayrı, gizli bir grupta oluşur; gerçek kullanıcıların
kişi listesine girmez, başka grupla iletişim kuramaz, gerçek push aboneliği
oluşturamaz. Senaryo 5 dakikada sona erer, oturumları test sonu iptal eder,
kayıtlar sonraki bakımda temizlenir. Eski sürüme dönmeden önce sentetik
grupların temizlendiğinden emin olun; ilk Worker sürümü grup ayrımını bilmiyordu.

## Kapsam

- Tek kullanımlık imzalı davetle ayrı kullanıcı ve rastgele bearer
  oturum anahtarı. Hızlı pilot kurulumu içindir; parola/e-posta kurtarma
  ve kimlik/cihaz taşıma henüz yoktur.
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

## İsteğe bağlı Rid · Gemini (varsayılan kapalı)

- Rid'in mevcut hava/rota, haber, Vikipedi ve sesli komut akışları Gemini'ye
  bağlı değildir. Bu özellik için varsayılan yapılandırmada bir Google çağrısı
  yapılmaz.
- Açmadan önce Riders'a ayrılmış Google Gemini Developer API projesinin **Free
  Tier** olduğunu ve Cloud Billing bağlanmadığını Google konsolunda doğrula.
  AI Studio'da bir modelin deneme için açılması bunu kanıtlamaz. Anahtarı
  paylaşma veya istemciye koyma. Başka bir uygulamanın anahtarını kullanma.
- Ancak açık yetkilendirmeden ve ücretsiz proje doğrulamasından sonra Worker'a
  sunucu tarafı secret `RID_GEMINI_API_KEY` ve
  `RID_GEMINI_ENABLED=free-project-verified` eklenir. Bayrak faturalandırma
  durumunu Google'dan sorgulamaz; işletmeci doğrulamasıdır. Billing bağlanırsa
  önce özelliği kapat. Kapatmak için bayrağı kaldır veya unset yap.
- Kimliği doğrulanmış `GET /v1/rid/gemini` → `{enabled}`;
  `POST /v1/rid/gemini` → `{answer}`, istek yalnız
  `{prompt: string, consent: true}`. Uygulama, kullanıcının tek sorusunu ve
  Google aktarımını göstermeli; kullanıcı bilerek seçmeden çağrı yapmamalı.
  Ücretsiz Gemini girdileri Google tarafından ürün iyileştirmede kullanılabilir:
  kişisel/sensitif bilgi girmeme uyarısını göster. Bu bir tazelik kaynağı değildir.
- Sunucunun sabit modeli `gemini-3.5-flash-lite`: bir metin yanıtı, tek çağrı,
  768 üretim tokenı üst sınırı; araçlar, canlı arama/harita ve otomatik ücretli
  modele geçiş yoktur. Sohbet geçmişi, konum, profil, kişiler ve Riders oturum
  verileri aktarılmaz; cevap sunucuda saklanmaz. Kotaya ulaşıldığında veya servis
  dönmediğinde yerel rehber kullanılmaya devam eder.
- Resmî kaynaklar: [Gemini fiyatlandırması](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite)
  ve [Gemini API şartları](https://ai.google.dev/gemini-api/terms).
