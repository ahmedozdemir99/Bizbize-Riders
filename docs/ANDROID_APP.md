# BizBize Riders Android (AppMint bağımsız)
Mevcut arayüzün yerel Android paketi. Uygulama arka plandayken Android FCM
servisi sistem bildirimi üretir. Birebir aramalarda Cevapla/Reddet ve izin
varsa kilit ekranı sunulur. Arama iptal edilince veya davetin süresi dolunca
bildirim kapanır. Bildirimlerde mesaj metni gösterilmez.
Android 8+, güncel Android System WebView ve Google Play Hizmetleri gerekir.

## Derleme (geliştirici)
JDK 21 ve Android SDK 36 gerekir. `npm ci`, `npm run android:sync`, ardından
`cd android && ./gradlew :app:testDebugUnitTest :app:assembleDebug`.
`android/app/google-services.json` yalnızca Riders'a özgü Firebase Android
uygulamasından (paket `app.bizbizeriders.android`) alınır. Bu dosya yokken
derleme yalnızca yerel geliştirme içindir; bildirim ayarı “sunucu kurulumu”
gösterir. Hizmet hesabı ve imza anahtarları APK/GitHub'a konmaz.

## Kullanıcıya gönderilmeden önce
- [Bildirim sunucusu](ANDROID_PUSH_BACKEND.md) yalnızca Riders projesinde
  kurulmalı. Eski projede PIN/şifreyle güvenli hesap kurtarma yoktur.
  Eski tarayıcı kullanıcıları ve yeni Android kurulumu arasında geçmiş
  kendiliğinden taşınmaz; bulut ve yerel yedekler silinmez.
- Önce birebir mesaj, profil, çağrı ve medya erişim kuralları gerçek
  kullanıcılarla kapalı olarak doğrulanmalı. Eski varsayılan Supabase şeması
  üretim için uygun değildir; bu sürüm WhatsApp uçtan uca şifreleme iddiası
  taşımaz. Kortejler için Android push bu aşamada etkin değildir.
- İki gerçek Android'de bağımsız hesaplarla kilit ekranı ve arka plan;
  gelen mesajı doğru sohbette açma, cevapla/reddet, çağrının karşı uçta
  kapanması, süre sonu ve farklı ağlarda iki yönlü ses/görüntü doğrulanmalı.
  Tam ekran kapalıysa Android'in arama bildirimi kullanılır. Kilit açma,
  mikrofon bildirimi, ağ/Doze ve zorla durdurma davranışı işletim sistemine
  bağlıdır. Farklı ağlarda TURN gerekebilir.
- Kullanıcıya yalnızca canlı doğrulamadan sonra imzalı APK veya mağaza
  sürümü verilmeli. Hedef kullanım iki telefonda da uygulamanın yüklenmesi
  ve Android bildirim izninin verilmesi; kullanıcıya yönetici paneli işi yok.

## Karşı taraf iPhone ise
iPhone'da Android APK değil, Safari'den ana ekrana eklenen aynı uygulamanın HTTPS
web sürümü kullanılır. İki uç aynı güvenli Riders sunucusunu kullanır; Android
FCM, iPhone ise Web Push alır. iPhone'da kapalı uygulamaya mesaj/arama bildirimi
gelebilir ve dokununca ilgili ekran açılır; Safari web uygulaması CallKit arama
ekranı veya WhatsApp gibi kilit ekranında çalma sözü vermez. Bu davranış için
iOS uygulaması, APNs/PushKit, CallKit ve uygun Apple geliştirici üyeliği gerekir.
Canlı iPhone ve Android testi tamamlanmadan kurulum bağlantısı dağıtılmaz.
