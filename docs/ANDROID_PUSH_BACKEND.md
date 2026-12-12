# Android bildirim sunucusu

Bu değişiklik var olan BizBize Riders push kuyruğuna Android FCM gönderimini
ekler. Web Push/VAPID abonelikleri ve gönderimleri ayrı kalır. Uygulamayı
APK'ya koymak tek başına yeterli değildir; kapalı uygulama için canlı
sunucunun ve cihazın FCM kayıtlarının çalışması gerekir.

## Kurulum sırası (uygulama yöneticisi için)

1. BizBize Riders'ın kendi çalışan Supabase projesini ve taban tablolarını
   doğrula. Var olan iki projeye karıştırma. Yeni bir kurulumda eski
   `202611110001_web_push.sql` migration'ı önce çalışır.
2. `20261212193112_android_fcm.sql` dosyasını uygula. Android kayıtları
   mevcut **özel** abonelik tablosunda `transport='fcm'` olarak saklanır;
   mevcut kayıtların varsayılan taşıması `web` olarak kalır.
3. Aynı proje için yeni Android uygulamasıyla eşleşen Firebase FCM HTTP v1
   hizmet hesabı yapılandırmasını sunucu sırrı `FCM_SERVICE_ACCOUNT_JSON`
   olarak gir. En az yetki, yalnızca bu Firebase projesinde FCM mesaj
   gönderim iznidir. Anahtar istemcide, APK'da, örnek ortam dosyasında veya
   GitHub'da bulunmamalı. Android uygulamasının Firebase uygulama
   yapılandırmasıyla hizmet hesabının Firebase projesi aynı olmalı.
4. Native uygulamadaki yerel WebView origin'i `https://localhost` dışında
   bir origin ise `ANDROID_APP_ORIGIN`'i tam eşleşecek şekilde ayarla.
   Var olan web için `APP_ORIGIN` ve VAPID sırlarını değiştirme.
5. `push` Edge Function'ı dağıt. JWT'yi fonksiyon kendi doğrular; gateway
   `verify_jwt=false` kalır. Eski worker URL/secret değerleri Vault'ta
   aynı fonksiyonu göstermeli. Mevcut browser abonelikleri yeniden alınmaz.
   İhtiyaç duyulan Firebase ve Supabase erişimi yoksa fonksiyona "canlı"
   denmez.

## APK sözleşmesi

Aynı `/functions/v1/push` (eski kurulumda `rapid-task` takma adı olabilir)
adresine `POST`, `apikey` ve kullanıcıya ait Supabase Bearer oturumu:

| action | Girdi | Başarı |
| --- | --- | --- |
| `android-subscribe` | `token`, isteğe bağlı `blockedIds` | `{ id, userId, subscribed:true, ok:true }` |
| `android-status` | `token` | `{ subscribed, userId }` |
| `android-unsubscribe` | `token` | `{ subscribed:false, ok:true }` |
| `android-preferences` | `token`, isteğe bağlı `blockedIds` | `{ updated:true, ok:true }` |
| `android-test` | `token` | `{ accepted:true }` |

Abonelik, istek gövdesindeki bir kullanıcı kimliğine değil oturuma bağlanır.
Android durumları VAPID gerektirmez. FCM yapılandırması eksikse 503 döner.
Başka hesaba ait token devredilmez. İptal ve durum başka hesapların token
bilgilerini göstermez. `accepted:true`, FCM'nin mesajı **kabul ettiğini**,
telefonda görüldüğünü değil, ifade eder.

FCM ile gönderilen `data` alanlarının tümü dizedir:

- `type`: `message`, `call`, `call-ended` veya `test`.
- `title`, `body`, `eventId`, `eventAt` ve `expiresAt` (son ikisi
  Unix epoch milisaniye).
- Doğrudan mesaj: `chatId`. Çağrı: `callId`. Mesaj metni ve arayanın
  özel verileri kilit ekranı payload'una konmaz.
- Gelen arama yüksek öncelikli ve en çok **45 saniye** geçerlidir; ağda
  beklerse gönderilen TTL de azalır. Çağrı iptali, red, cevapsızlık ve
  kabul sonrası diğer cihazları susturma aynı `call-ended` tipindedir.
  Android uygulaması gelen eski davetleri / bitmiş çağrıyı yeniden
  çalmamalı; süre sonunu yerelde de uygulamalı.
- Android'deki bu ilk entegrasyon doğrulanmış birebir mesaj ve aramayla
  sınırlıdır. Eski kortej üyelik tablosunun yazma izinleri güvenilir
  üyelik kanıtı olmadığından **Android kortej bildirimleri kapalı**.
  Web'in var olan davranışı değiştirilmez.

## Yayından önce

`npm run test:push` ile SQL geçişi, JWT/token sahipliği, payload, TTL ve
Web Push geriye uyumu yerelde sınanır. İki ayrı Android ve ayrı hesapla
bildirim izni, kilit ekranında mesaj, gelen arama, reddetme/cevaplama, süresi
dolmuş arama ve farklı mobil/Wi-Fi ağlarında gerçek ses doğrulanmadan
kullanıma hazır denmez. Zorla durdurulan uygulama, cihaz/pil ayarları ve
tam ekran arama izinleri teslimatı etkileyebilir. WebRTC ses için TURN
gerekebilir. Bu yama eski anonim veri erişim kurallarını (RLS) dönüştürmez
ve WhatsApp'a eşdeğer gizlilik/şifreleme sağlamaz; özel mesajlar için
erişim politikaları canlı kullanımdan önce ayrıca sıkılaştırılmalı.
