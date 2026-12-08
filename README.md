# MEKSoft Web v0.8.43 — MEKSOFTDATA tam yetki (kayıt ekleme / düzenleme / silme)

- **MEKSOFTDATA** kullanıcısı (kullanici_ayar.json'daki adıyla tanınır) yönetici yetkilerinin ötesinde web'de **her türlü kaydı oluşturabilir, güncelleyebilir, silebilir**: gelir, gider, cari, banka hesabı, hatırlatma, çek/senet durumu, personel, giriş-çıkış, bütçe, TCMB/elle kur.
- **Hizmet / Bakım**'daki tüm pasif düğmeler MEKSOFTDATA için etkin: Logo, Logo Yanı Yazısı, Excel içe/dışa aktarma, Yedekle / Geri Yükle, Web'e Gönder, Drive klasörü, Parola, Kullanıcı Yönetimi, Verileri Sil, Tema. Diğer kullanıcılar (yönetici dahil) **eskisi gibi salt okunur** kalır.
- **Masaüstüne aktarım:** değişiklikler bir günlüğe (journal) yazılır ve Google Drive'a `meksoft_web_degisiklik_<CİHAZ>.json` olarak gönderilir (başlıkta `⬆ N` rozeti; otomatik + elle indirme yedeği). Ayrıntı: `MASAUSTU_ENTEGRASYON.md`. **Masaüstü tarafı henüz eklenmedi**; o zamana kadar değişiklikler web cihazında görünür ve günlükte bekler.
- Yazma izni için `config.js` → `WRITE_SCOPE` (varsayılan `drive`) ve Google Cloud izin ekranı gerekir.
- Not: yetki kapısı istemci tarafındadır (sunucu yoktur).

---

# MEKSoft Web v0.8.41 — Net Bakiye penceresi, TCMB düğmesi pasif

- **Genel Bakış**: "NET NAKİT HAREKET" kartı **NET BAKİYE** oldu. Karta çift tıklayınca masaüstündeki "Net Bakiye - Gelir ve Giderlerin Kaynak Dağılımı" penceresi açılır (TİP bazında Gelir/Gider/Net × TL/USD/EURO, renkli sütunlar, GENEL TOPLAM, hücre seçimi ve ok tuşları, başlık filtresi, Filtreleri Temizle, PDF Yazdır, Kapat).
- Bir TİP satırına çift tıklayınca (veya Enter) **"TİP Hareketleri (Gelir ve Gider)"** penceresi açılır (Gösterilecek sütunlar, TL/USD/EURO özet satırı, kayıt sayıları, GENEL TOPLAM, PDF).
- **Bütçe Girişi → TCMB Kurlarını İçe Aktar** düğmesi web'de pasif (web sürümü salt okunurdur); kur içe aktarma masaüstünde yapılır.

---

# MEKSoft Web v0.8.39 — Excel düğmeleri yeşil

Metni "Excel" ile başlayan tüm düğmeler yeşil zeminli, beyaz yazılı oldu (tablolar, pencereler, Hizmet / Bakım). Diğer her şey v0.8.38 ile aynıdır.

---

# MEKSoft Web v0.8.38 — Kullanıcı dosyası Drive'dan otomatik

**Yenilik:** Masaüstü programda **Web'e Gönder** artık veritabanının yanına `kullanici_ayar.json` dosyasını da aynı Drive klasörüne yazar.
Web sürümü bu dosyayı veritabanıyla aynı yoldan (Google Drive API) bulup indirir; **elle dosya seçmek gerekmez.**

- Gönderilen kopya filtrelidir: yalnızca kullanıcı adı, yetki, tuz, yineleme, parola özeti, oluşturma tarihi ve "son giriş tarihi" gider.
  **Kurtarma kodu özeti, hatalı deneme sayaçları ve son kullanıcı adı Drive'a çıkmaz.**
- Masaüstünde kullanıcı eklenir / silinir / parola değişirse, bir sonraki "Web'e Gönder"den sonra web bunu kendiliğinden alır
  (açılışta, ⟳ ile, 5 dakikada bir ve hatalı girişte bir kez yeniden deneyerek).
- İlk kullanımda giriş ekranındaki **"Google Drive'dan al (otomatik)"** düğmesine bir kez basılır. Elle `kullanici_ayar.json` seçme yöntemi yedek olarak durur.
- **Güncelleme için ÖNCE masaüstü `kiramen_katibin.py` dosyasını yeni sürümle değiştirin, sonra Web'e Gönder'e basın;** ardından bu klasörü yayınlayıp Ctrl+F5 yapın.
- Güvenlik: Drive klasörünüze erişimi olan herkes parola özetlerini de görebilir. Klasör paylaşımını yalnızca güvendiğiniz kişilere açık tutun.

---

# MEKSoft Web v0.8.27 — Sunucusuz

## EN KOLAY YOL (Google gerekmez, yalnızca bilgisayar, Chrome/Edge)

1. Masaüstü programda **Hizmet / Bakım → Drive Klasörünü Seç / Değiştir** ile herhangi bir klasör seçin (Drive olması şart değil, örn. `C:\MEKSoft_Web`). Ardından **Web'e Gönder**'e basın; klasöre tutarlı bir `kiramen_katibin.db` kopyası yazılır.
2. `BASLAT.bat` ile web sürümü açın → **Veritabanı dosyasını seç** → o klasördeki `kiramen_katibin.db` dosyasını seçin (bir kez; sonraki açılışta ⟳ ile izin istenebilir).
3. Her "Web'e Gönder"den sonra web sayfası \~5 sn içinde kendini günceller. Not: Programın kendi klasöründeki canlı `kiramen_katibin.db` dosyasını seçmeyin; WAL modunda olduğu için son kayıtlar eksik görünebilir (sayfa bunu uyarır).

---

# (Aşağısı: Google Drive tabanlı isteğe bağlı yöntem)

Bu sürümde web sunucusu YOKTUR. Akış:

```
Masaüstü program (kiramen_katibin.py)
    └─ "Web'e Gönder" ──► Google Drive masaüstü klasörü (kiramen_katibin.db)
                                   │  (Drive otomatik eşitler)
Web arayüzü (statik site) ◄────────┘  Google ile giriş (salt okunur) → .db indirilir
    └─ tarayıcıda SQLite (sql.js) ile açılır, dosya değişince kendini günceller
```

Web arayüzü salt okunurdur; tek veri kaynağı masaüstü programdır.


## v0.8.5 — Masaüstü ile yeni eşleşme

- **Çek Takip** ve **Senet Takip** rapor sekmeleri eklendi. Gelir/Gider kayıtlarındaki TİP veya Çek-Senet Tahsil Durumu alanından evrak tespiti yapar.
- Açıklamadan evrak numarası, çek bankası / senet kefili ve vade tarihi tespit edilir; vade kalan gün ve durum sınıflandırması gösterilir.
- Portföy, vadesi geçmiş, 7 gün içinde vadesi gelen, tamamlanan, iptal/karşılıksız/protestolu ve verilen evrak kartları; yön/durum/banka-kefil filtresi, arama, ayrıntı, vade grafiği, CSV ve PDF eklendi.
- Web sürümü hâlâ **salt okunur** olduğundan durum değiştirme ve vade hatırlatması oluşturma işlemleri masaüstünde yapılır.
- Gider raporundaki İlçe/Şahıs boyutu, masaüstü veri alanıyla uyumlu `district_person` alanına düzeltildi.


## 1) Masaüstü programı

1. Yeni `kiramen_katibin.py` dosyasını eskisinin yerine koyun (yedek alın).
2. Hizmet / Bakım sekmesi → **Web'e Gönder (Google Drive)** grubu:
    - **Drive Klasörünü Seç / Değiştir**: Google Drive masaüstü uygulamasının eşitlediği klasörü seçin (örn. `G:\Drive\MEKSoft`). Ayar `web_gonder_ayar.json` dosyasına kaydedilir.
    - **Web'e Gönder**: veritabanının tutarlı bir kopyasını klasöre yazar (yarım dosya Drive'a gitmez). Klasör seçilmemişse ilk tıklamada sorar.
3. Her veri girişi sonrası (veya gün sonunda) "Web'e Gönder"e basın.

## 2) Google Cloud — tek seferlik kurulum

1. https://console.cloud.google.com → yeni proje.
2. **API'ler ve Hizmetler → Kitaplık → Google Drive API → Etkinleştir.**
3. **OAuth izin ekranı**: Kullanıcı türü *Harici*, uygulama adı serbest; kapsam olarak `.../auth/drive.readonly` ekleyin; yayın durumu **Test**; **Test kullanıcıları**na kendi Google hesabınızı ekleyin.
4. **Kimlik bilgileri → Kimlik bilgisi oluştur → OAuth istemci kimliği → Web uygulaması.** **Yetkili JavaScript kaynakları** = sitenizin adresi (örn. `https://kullanici.github.io`; test için `http://localhost:8080`).
5. Oluşan **İstemci Kimliği**ni (`....apps.googleusercontent.com`) `config.js` içindeki `CLIENT_ID` alanına yazın. (Gizli değildir.)

Not: Test modunda Google, belirteci/oturumu birkaç günde bir yeniler; ilk açılışta "Google ile bağlan"a yeniden basmanız gerekebilir. Bu normaldir.

## 3) Yayınlama (ücretsiz statik barındırma)

Bu klasörün tamamını (index.html, config.js, vendor/, static/, manifest.webmanifest) GitHub Pages'e koyun: GitHub'da depo oluştur → dosyaları yükle → Settings → Pages → Branch: main / root. Adres: `https://kullanici.github.io/depo/`. Yetkili JavaScript kaynağı olarak yalnızca `https://kullanici.github.io` (yol olmadan) yazılır.

## 4) Kullanım

- İlk açılışta **Bilgisayar / Telefon** seçilir (hatırlanır; ⚙ menüsünden değişir).
- **Google ile bağlan** → Drive'daki `kiramen_katibin.db` bulunur, indirilir, önbelleğe alınır.
- Dosya her 30 sn'de (ve sekmeye dönünce) kontrol edilir; değişmişse otomatik yenilenir. ⟳ = şimdi yenile.
- ⚙ → "Yalnızca Wi-Fi'de otomatik güncelle": mobil veride indirmeyi erteler.
- ⚙ → "Dosyadan aç…": Google olmadan .db dosyasını elle açma (yedek yol).
- Telefonda: ana ekrana ekle (PWA). Kayıt kartına dokun = detay, uzun bas = menü.

## Gizlilik

Veri yalnızca sizin Drive hesabınızdan tarayıcınıza iner; hiçbir sunucuya gönderilmez. Önbellek cihazın tarayıcısındadır; ⚙ → "Google bağlantısını kes…" ile silinir. Site herkese açık olsa da veriye ancak Drive'ınıza erişimi olan hesap ulaşır.

## Yerelde deneme

`python3 -m http.server 8080` ile bu klasörden servis edip `http://localhost:8080` açın (Client ID'de bu adres de yetkili olmalı).

## GitHub/hosting olmadan (kendi bilgisayarında)

`index.html`'e çift tıklamayın (file:// ile SQLite ve Google girişi çalışmaz). Bunun yerine `BASLAT.bat` dosyasına çift tıklayın (Python gerekir); site `http://localhost:8080` adresinde açılır. Google Cloud'da Yetkili JavaScript kaynağı olarak `http://localhost:8080` yazın. Telefonda kullanım için https barındırma gerekir.


## v0.8.6
- Çek Takip ve Senet Takip, ana menüde ayrı sayfalar olarak da görünür ve açılır. Raporlar içindeki sekmeleri de korur.


## v0.8.7
- Çek Takip ve Senet Takip menü sırası Banka / Hesaplar sekmesinin hemen altına taşındı.
- Çek/Senet takip ekranlarında bilgi satırları ve tablo arasındaki dikey boşluk azaltıldı.
- Genel Bakış son hareketler tablosu başlıkları ortalandı. Yaklaşan Hatırlatmalar tablosunda Vade, Yön, Cari başlıkları ortalandı ve Açıklama sütunu eklendi.


## v0.8.8
- Çek/Senet takip tablolarının bilgi satırlarından hemen sonra başlaması için tablo alanı yüksekliği kontrol altına alındı; gereksiz dikey boşluk kaldırıldı.


## v0.8.9
- Çek/Senet takip ekranlarında tabloyu bilgi satırının hemen altına yerleştiren esnek alan düzenlemesi. Tablo artık kalan alanı doldurur; aradaki boşluk oluşmaz.


## v0.8.10
- Çek/Senet takip ekranında summary flex-grow kaynaklı boşluk düzeltildi; summary artık esnemez ve tablo host hemen ardından başlar.


## v0.8.15 — Personel maaş dökümü
- Personel Kartları ekranına **Maaş Dökümü** eklendi. Bir personel seçilerek veya satırın bağlam menüsünden, Gider kayıtlarındaki `HARCAMA TİPİ 1 = Maaş` ve `AD, SOYAD` eşleşmesine göre maaş hareketleri görüntülenebilir.
- Maaş dökümü; masaüstündeki gibi tarih, kaynak, işlem türü, harcama türleri, birim, açıklama ve TL/USD/EURO tutarlarını gösterir; genel toplam, CSV ve PDF çıktısı sunar.
- Web uygulaması salt okunur kalır. Maaş dökümünde kayıt ekleme/düzenleme/silme yapılmaz; personel/puantaj Excel içe aktarma ve kullanıcı yönetimi gibi yazma/yetki işlemleri masaüstünde sürdürülür.


## v0.8.16 — Banka / Hesaplar kart görünümü

- Masaüstü programındaki **Kartlar / Tablo** geçişi web sürümüne eklendi.
- Hesap kartları hesap adı, tür, para birimi, güncel bakiye ve IBAN / hesap numarasını gösterir.
- Kart görünümünde çift tıklama ilgili hesabın hareket dökümünü açar.
- Arama filtresi hem tabloya hem kartlara uygulanır; CSV ve PDF çıktıları korunur.


## v0.8.17 — Banka / Hesaplar görünümü düzeltmesi
- Banka / Hesaplar sekmesi artık açıldığında banka hesap kartlarını doğrudan gösterir.
- Kartlar ve Tablo ayrı, belirgin düğmeler olarak sunulur; seçili görünüm görsel olarak vurgulanır.
- Arama, kart ve tablo görünümlerini aynı anda günceller.
- Hesap kaydı bulunmayan veritabanlarında kullanıcıya hangi veriyi kontrol etmesi gerektiği açıkça bildirilir.


## v0.8.18 — Banka / Hesaplar özet kartları
- Banka / Hesaplar sayfasına, Çek Takip ve Senet Takip ekranlarındaki altı özet kartıyla aynı görünüm eklendi.
- Kartlar toplam hesap, para birimine göre hesaplar ve pozitif/negatif bakiyeleri gösterir; seçilen karta tıklanınca hesap tablosu filtrelenir.
- Önceki sürümdeki yanlış tekil banka kartları ve Kartlar/Tablo görünüm anahtarı kaldırıldı.


## v0.8.19 — Banka kart yerleşimi, Personel ve Hakkında

- Banka / Hesaplar özet kartları, Çek/Senet Takip sekmelerindeki aynı `tracking > results > cards > card` HTML ve CSS iskeletine taşındı; altı özet kartı hesap tablosunun üzerinde görünür. Kartlara basıldığında hesap listesi filtrelenir.
- Personel → Mesai / İzin Takip tablosundaki `TATİL` sütunu `TATİL MESAİSİ` olarak adlandırıldı.
- Hakkında sekmesine kullanıcının verdiği iki açıklama paragrafı mevcut salt-okunur açıklamasının üzerine eklendi.
- Statik dosyaların önbellek anahtarları yenilendi. Yayına alırken bu ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın; sonra tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.19 görünmelidir.


## v0.8.20 — Personel Maaş Dökümü düğmesi

- Personel → Personel Kartları ekranında Maaş Dökümü düğmesi, tek bir personel satırı seçildiğinde araç çubuğunda görünür.
- Düğme seçilen personelin adıyla maaş kayıtlarını açar; birden fazla satır seçildiğinde düğme gizlenir.
- Personel kartının ayrıntı penceresine de Maaş Dökümü düğmesi eklendi.
- Tarayıcı önbelleği için statik dosya sürüm anahtarları `0.8.20-personnel-salary-button` olarak yenilendi.
- Bu ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.20 görünmelidir.


## v0.8.21 — Maaş Dökümü yerleşimi ve günlük durum metni

- Personel Kartları araç çubuğundaki ve sağ tık menüsündeki Maaş Dökümü kısayolları kaldırıldı.
- Maaş Dökümü düğmesi yalnızca personel satırına çift tıklanınca açılan Personel Kartı ayrıntı penceresinin alt bölümünde bulunur.
- Maaş dökümü, ayrıntı penceresindeki o personelin tam Ad Soyad değeri ve Maaş harcama kategorisiyle eşleştirilir; diğer personelin giderleri dahil edilmez.
- Günlük Giriş / Çıkış tablosundaki DURUM alanında Tatil yerine Tatil Mesaisi gösterilir (aylık detay görünümündeki aynı durum etiketi de tutarlı kalır).
- Tarayıcı önbellek anahtarları `0.8.21-salary-detail-attendance-label` olarak yenilendi.
- Kurulumda ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.21 görünmelidir.


## v0.8.22 — Rapor sekmeleri ve İlçe / İnfak dağılım grafiği

- Raporlar içindeki Çek Takip ve Senet Takip alt sekmeleri kaldırıldı; bu ekranlar ana menüdeki kendi sekmelerinde kullanılmaya devam eder.
- İlçe Takip dağılım grafiği artık ilçe ve infak türü filtrelerinde seçili olan gerçek kayıtlardan hesaplanır; tablo satırı seçimine bağlı değildir.
- Tek ilçe seçildiğinde grafik penceresinde **Dağılım** düğmesi bulunur; bu düğme seçilen ilçenin seçili infak türlerine göre TL dağılımını gösterir. **İlçe** düğmesiyle ilk grafiğe dönülür.
- Birden fazla ilçe seçildiğinde ilçe toplamlarının karşılaştırmalı pasta grafiği açılır; ek Dağılım düğmesi gösterilmez.
- Tarayıcı önbellek anahtarları `0.8.22-reports-district-infak` olarak yenilendi. ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.22 görünmelidir.


## v0.8.23 — İl Y.K. Takip infak türü dağılım grafiği

- İl Y.K. Takip sekmesindeki Simit Grafik, tablo satırı seçimine değil; seçili görev, kişi ve infak türü filtrelerine göre hesaplanır.
- Tek kişi seçiliyken grafik penceresinde **Dağılım** düğmesi görünür; seçilen kişinin infak türleri TL tutarlarıyla ayrı ayrı gösterilir. **Kişi** düğmesiyle kişi dağılımı grafiğine dönülür.
- Birden fazla kişi seçiliyken ek Dağılım düğmesi gösterilmez; mevcut kişi karşılaştırma grafiği korunur.
- Tarayıcı önbellek anahtarları `0.8.23-ilyk-infak-distribution` olarak yenilendi. ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.23 görünmelidir.


## EN KOLAY YOL (Google gerekmez, yalnızca bilgisayar, Chrome/Edge)

1. Masaüstü programda **Hizmet / Bakım → Drive Klasörünü Seç / Değiştir** ile herhangi bir klasör seçin (Drive olması şart değil, örn. `C:\MEKSoft_Web`). Ardından **Web'e Gönder**'e basın; klasöre tutarlı bir `kiramen_katibin.db` kopyası yazılır.
2. `BASLAT.bat` ile web sürümü açın → **Veritabanı dosyasını seç** → o klasördeki `kiramen_katibin.db` dosyasını seçin (bir kez; sonraki açılışta ⟳ ile izin istenebilir).
3. Her "Web'e Gönder"den sonra web sayfası \~5 sn içinde kendini günceller. Not: Programın kendi klasöründeki canlı `kiramen_katibin.db` dosyasını seçmeyin; WAL modunda olduğu için son kayıtlar eksik görünebilir (sayfa bunu uyarır).

---

# (Aşağısı: Google Drive tabanlı isteğe bağlı yöntem)

Bu sürümde web sunucusu YOKTUR. Akış:

```
Masaüstü program (kiramen_katibin.py)
    └─ "Web'e Gönder" ──► Google Drive masaüstü klasörü (kiramen_katibin.db)
                                   │  (Drive otomatik eşitler)
Web arayüzü (statik site) ◄────────┘  Google ile giriş (salt okunur) → .db indirilir
    └─ tarayıcıda SQLite (sql.js) ile açılır, dosya değişince kendini günceller
```

Web arayüzü salt okunurdur; tek veri kaynağı masaüstü programdır.


## v0.8.5 — Masaüstü ile yeni eşleşme

- **Çek Takip** ve **Senet Takip** rapor sekmeleri eklendi. Gelir/Gider kayıtlarındaki TİP veya Çek-Senet Tahsil Durumu alanından evrak tespiti yapar.
- Açıklamadan evrak numarası, çek bankası / senet kefili ve vade tarihi tespit edilir; vade kalan gün ve durum sınıflandırması gösterilir.
- Portföy, vadesi geçmiş, 7 gün içinde vadesi gelen, tamamlanan, iptal/karşılıksız/protestolu ve verilen evrak kartları; yön/durum/banka-kefil filtresi, arama, ayrıntı, vade grafiği, CSV ve PDF eklendi.
- Web sürümü hâlâ **salt okunur** olduğundan durum değiştirme ve vade hatırlatması oluşturma işlemleri masaüstünde yapılır.
- Gider raporundaki İlçe/Şahıs boyutu, masaüstü veri alanıyla uyumlu `district_person` alanına düzeltildi.


## 1) Masaüstü programı

1. Yeni `kiramen_katibin.py` dosyasını eskisinin yerine koyun (yedek alın).
2. Hizmet / Bakım sekmesi → **Web'e Gönder (Google Drive)** grubu:
    - **Drive Klasörünü Seç / Değiştir**: Google Drive masaüstü uygulamasının eşitlediği klasörü seçin (örn. `G:\Drive\MEKSoft`). Ayar `web_gonder_ayar.json` dosyasına kaydedilir.
    - **Web'e Gönder**: veritabanının tutarlı bir kopyasını klasöre yazar (yarım dosya Drive'a gitmez). Klasör seçilmemişse ilk tıklamada sorar.
3. Her veri girişi sonrası (veya gün sonunda) "Web'e Gönder"e basın.

## 2) Google Cloud — tek seferlik kurulum

1. https://console.cloud.google.com → yeni proje.
2. **API'ler ve Hizmetler → Kitaplık → Google Drive API → Etkinleştir.**
3. **OAuth izin ekranı**: Kullanıcı türü *Harici*, uygulama adı serbest; kapsam olarak `.../auth/drive.readonly` ekleyin; yayın durumu **Test**; **Test kullanıcıları**na kendi Google hesabınızı ekleyin.
4. **Kimlik bilgileri → Kimlik bilgisi oluştur → OAuth istemci kimliği → Web uygulaması.** **Yetkili JavaScript kaynakları** = sitenizin adresi (örn. `https://kullanici.github.io`; test için `http://localhost:8080`).
5. Oluşan **İstemci Kimliği**ni (`....apps.googleusercontent.com`) `config.js` içindeki `CLIENT_ID` alanına yazın. (Gizli değildir.)

Not: Test modunda Google, belirteci/oturumu birkaç günde bir yeniler; ilk açılışta "Google ile bağlan"a yeniden basmanız gerekebilir. Bu normaldir.

## 3) Yayınlama (ücretsiz statik barındırma)

Bu klasörün tamamını (index.html, config.js, vendor/, static/, manifest.webmanifest) GitHub Pages'e koyun: GitHub'da depo oluştur → dosyaları yükle → Settings → Pages → Branch: main / root. Adres: `https://kullanici.github.io/depo/`. Yetkili JavaScript kaynağı olarak yalnızca `https://kullanici.github.io` (yol olmadan) yazılır.

## 4) Kullanım

- İlk açılışta **Bilgisayar / Telefon** seçilir (hatırlanır; ⚙ menüsünden değişir).
- **Google ile bağlan** → Drive'daki `kiramen_katibin.db` bulunur, indirilir, önbelleğe alınır.
- Dosya her 30 sn'de (ve sekmeye dönünce) kontrol edilir; değişmişse otomatik yenilenir. ⟳ = şimdi yenile.
- ⚙ → "Yalnızca Wi-Fi'de otomatik güncelle": mobil veride indirmeyi erteler.
- ⚙ → "Dosyadan aç…": Google olmadan .db dosyasını elle açma (yedek yol).
- Telefonda: ana ekrana ekle (PWA). Kayıt kartına dokun = detay, uzun bas = menü.

## Gizlilik

Veri yalnızca sizin Drive hesabınızdan tarayıcınıza iner; hiçbir sunucuya gönderilmez. Önbellek cihazın tarayıcısındadır; ⚙ → "Google bağlantısını kes…" ile silinir. Site herkese açık olsa da veriye ancak Drive'ınıza erişimi olan hesap ulaşır.

## Yerelde deneme

`python3 -m http.server 8080` ile bu klasörden servis edip `http://localhost:8080` açın (Client ID'de bu adres de yetkili olmalı).

## GitHub/hosting olmadan (kendi bilgisayarında)

`index.html`'e çift tıklamayın (file:// ile SQLite ve Google girişi çalışmaz). Bunun yerine `BASLAT.bat` dosyasına çift tıklayın (Python gerekir); site `http://localhost:8080` adresinde açılır. Google Cloud'da Yetkili JavaScript kaynağı olarak `http://localhost:8080` yazın. Telefonda kullanım için https barındırma gerekir.


## v0.8.6
- Çek Takip ve Senet Takip, ana menüde ayrı sayfalar olarak da görünür ve açılır. Raporlar içindeki sekmeleri de korur.


## v0.8.7
- Çek Takip ve Senet Takip menü sırası Banka / Hesaplar sekmesinin hemen altına taşındı.
- Çek/Senet takip ekranlarında bilgi satırları ve tablo arasındaki dikey boşluk azaltıldı.
- Genel Bakış son hareketler tablosu başlıkları ortalandı. Yaklaşan Hatırlatmalar tablosunda Vade, Yön, Cari başlıkları ortalandı ve Açıklama sütunu eklendi.


## v0.8.8
- Çek/Senet takip tablolarının bilgi satırlarından hemen sonra başlaması için tablo alanı yüksekliği kontrol altına alındı; gereksiz dikey boşluk kaldırıldı.


## v0.8.9
- Çek/Senet takip ekranlarında tabloyu bilgi satırının hemen altına yerleştiren esnek alan düzenlemesi. Tablo artık kalan alanı doldurur; aradaki boşluk oluşmaz.


## v0.8.10
- Çek/Senet takip ekranında summary flex-grow kaynaklı boşluk düzeltildi; summary artık esnemez ve tablo host hemen ardından başlar.


## v0.8.15 — Personel maaş dökümü
- Personel Kartları ekranına **Maaş Dökümü** eklendi. Bir personel seçilerek veya satırın bağlam menüsünden, Gider kayıtlarındaki `HARCAMA TİPİ 1 = Maaş` ve `AD, SOYAD` eşleşmesine göre maaş hareketleri görüntülenebilir.
- Maaş dökümü; masaüstündeki gibi tarih, kaynak, işlem türü, harcama türleri, birim, açıklama ve TL/USD/EURO tutarlarını gösterir; genel toplam, CSV ve PDF çıktısı sunar.
- Web uygulaması salt okunur kalır. Maaş dökümünde kayıt ekleme/düzenleme/silme yapılmaz; personel/puantaj Excel içe aktarma ve kullanıcı yönetimi gibi yazma/yetki işlemleri masaüstünde sürdürülür.


## v0.8.16 — Banka / Hesaplar kart görünümü

- Masaüstü programındaki **Kartlar / Tablo** geçişi web sürümüne eklendi.
- Hesap kartları hesap adı, tür, para birimi, güncel bakiye ve IBAN / hesap numarasını gösterir.
- Kart görünümünde çift tıklama ilgili hesabın hareket dökümünü açar.
- Arama filtresi hem tabloya hem kartlara uygulanır; CSV ve PDF çıktıları korunur.


## v0.8.17 — Banka / Hesaplar görünümü düzeltmesi
- Banka / Hesaplar sekmesi artık açıldığında banka hesap kartlarını doğrudan gösterir.
- Kartlar ve Tablo ayrı, belirgin düğmeler olarak sunulur; seçili görünüm görsel olarak vurgulanır.
- Arama, kart ve tablo görünümlerini aynı anda günceller.
- Hesap kaydı bulunmayan veritabanlarında kullanıcıya hangi veriyi kontrol etmesi gerektiği açıkça bildirilir.


## v0.8.18 — Banka / Hesaplar özet kartları
- Banka / Hesaplar sayfasına, Çek Takip ve Senet Takip ekranlarındaki altı özet kartıyla aynı görünüm eklendi.
- Kartlar toplam hesap, para birimine göre hesaplar ve pozitif/negatif bakiyeleri gösterir; seçilen karta tıklanınca hesap tablosu filtrelenir.
- Önceki sürümdeki yanlış tekil banka kartları ve Kartlar/Tablo görünüm anahtarı kaldırıldı.


## v0.8.19 — Banka kart yerleşimi, Personel ve Hakkında

- Banka / Hesaplar özet kartları, Çek/Senet Takip sekmelerindeki aynı `tracking > results > cards > card` HTML ve CSS iskeletine taşındı; altı özet kartı hesap tablosunun üzerinde görünür. Kartlara basıldığında hesap listesi filtrelenir.
- Personel → Mesai / İzin Takip tablosundaki `TATİL` sütunu `TATİL MESAİSİ` olarak adlandırıldı.
- Hakkında sekmesine kullanıcının verdiği iki açıklama paragrafı mevcut salt-okunur açıklamasının üzerine eklendi.
- Statik dosyaların önbellek anahtarları yenilendi. Yayına alırken bu ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın; sonra tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.19 görünmelidir.


## v0.8.20 — Personel Maaş Dökümü düğmesi

- Personel → Personel Kartları ekranında Maaş Dökümü düğmesi, tek bir personel satırı seçildiğinde araç çubuğunda görünür.
- Düğme seçilen personelin adıyla maaş kayıtlarını açar; birden fazla satır seçildiğinde düğme gizlenir.
- Personel kartının ayrıntı penceresine de Maaş Dökümü düğmesi eklendi.
- Tarayıcı önbelleği için statik dosya sürüm anahtarları `0.8.20-personnel-salary-button` olarak yenilendi.
- Bu ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.20 görünmelidir.


## v0.8.21 — Maaş Dökümü yerleşimi ve günlük durum metni

- Personel Kartları araç çubuğundaki ve sağ tık menüsündeki Maaş Dökümü kısayolları kaldırıldı.
- Maaş Dökümü düğmesi yalnızca personel satırına çift tıklanınca açılan Personel Kartı ayrıntı penceresinin alt bölümünde bulunur.
- Maaş dökümü, ayrıntı penceresindeki o personelin tam Ad Soyad değeri ve Maaş harcama kategorisiyle eşleştirilir; diğer personelin giderleri dahil edilmez.
- Günlük Giriş / Çıkış tablosundaki DURUM alanında Tatil yerine Tatil Mesaisi gösterilir (aylık detay görünümündeki aynı durum etiketi de tutarlı kalır).
- Tarayıcı önbellek anahtarları `0.8.21-salary-detail-attendance-label` olarak yenilendi.
- Kurulumda ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın. Hakkında sekmesinde v0.8.21 görünmelidir.


## v0.8.24 — Destekçi Takip infak türü dağılım grafiği ve Hakkında başlığı

- Destekçi Takip grafiği, kategori, kişi ve infak türü filtrelerinde seçili olan gerçek gelir kayıtlarından hesaplanır; tablo satırı seçimine bağlı değildir.
- Tek destekçi seçiliyken grafik penceresinde **Dağılım** düğmesi görünür; seçilen kişinin seçili infak türleri TL tutarlarıyla ayrı ayrı gösterilir. **Destekçi** düğmesiyle destekçi dağılımı grafiğine dönülür.
- Birden fazla destekçi seçiliyken ek Dağılım düğmesi gösterilmez; destekçiler arası karşılaştırma grafiği korunur.
- Hakkında başlığı **MEKSoft® Web Entegrasyon** olarak değiştirildi; ekranda sürüm numarası gösterilmez.
- Tarayıcı önbellek anahtarları `0.8.24-supporter-infak-distribution` olarak yenilendi. ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın.


## v0.8.25 — Hakkında başlığı görünürlüğü
- Hakkında ekranındaki **MEKSoft® Web Entegrasyon** metni, ayrı kimlikli ve belirgin stilli bir `h2` başlık olarak gösterilecek şekilde düzenlendi.
- Statik dosya önbellek anahtarları `0.8.25-about-heading-visible` olarak yenilendi. Güncellemede ZIP içindeki tüm dosyaları mevcut web klasörünün üzerine kopyalayın ve tarayıcıda Ctrl+F5 yapın.


## v0.8.26 — Hakkında başlığı için kesin önbellek düzeltmesi

- Hakkında başlığı sabit olarak **MEKSoft® Web Entegrasyon** gösterilir; sürüm numarası başlıkta kullanılmaz.
- Uygulama kabuğu JavaScript'i `static/js/app_integration_0826.js` adıyla sunulur. `index.html` bu benzersiz dosyayı yükler; eski `static/js/app.js` önbelleği Hakkında başlığını etkileyemez.
- `index.html` içindeki statik dosya önbellek anahtarları yenilendi. Güncellemede ZIP içindeki tüm dosyalar mevcut web klasörünün üzerine kopyalanmalıdır.


## v0.8.27 — Hakkında başlık puntosu
- Yalnızca **MEKSoft® Web Entegrasyon** başlığının punto boyutu 22 px'ten 12 px'e düşürüldü. Hakkında ekranındaki diğer metinlerin yazı boyutları ve biçimleri değiştirilmedi.
- Önbellek anahtarları yenilendi ve uygulama kabuğu `static/js/app_integration_0827.js` dosya adından yüklenir.

## v0.8.28
- Yalnızca Hakkında ekranındaki **MEKSoft® Web Entegrasyon** başlığının yazı boyutu 12 px’ten 14 px’e çıkarıldı. Diğer metinlerin, yerleşimin ve işlevlerin stilleri değiştirilmedi.
- Önbellek için uygulama kabuğu `static/js/app_integration_0828.js` adıyla yüklenir.


## v0.8.29 — Hakkında başlık puntosu
- Yalnızca **MEKSoft® Web Entegrasyon** başlığının yazı boyutu 14 px'ten 16 px'e çıkarıldı. Hakkında ekranındaki diğer metinlerin, yerleşimin ve işlevlerin stilleri değiştirilmedi.
- `index.html`, yeni ve benzersiz `static/js/app_integration_0829.js` dosyasını yükler; statik dosya önbellek anahtarları `0.8.29-about-brand-font16` olarak güncellendi.


## v0.8.30
- Ana sayfadaki marka adı `MEKSoft®` yerine `MEKSoft® Web` olarak güncellendi.


## v0.8.37 — Excel çıktısı, Personel Kartları, giriş ekranı, Hakkında animasyonu

- **Excel:** Tüm "CSV" düğmeleri "Excel" oldu; gerçek `.xlsx` indirilir (`static/js/xlsx_writer.js`). Başlık biçimli, ilk satır sabit, otomatik filtre, tutarlar gerçek sayı, tarihler gerçek tarih, toplam satırı kalın.
- **Personel Kartları:** Sütunlar masaüstüyle aynı: Sicil No, Ad Soyad, Birim, Görev / Ünvan, Telefon, Yaş, İşe Giriş, İşten Çıkış Tarihi, Çalışma Süresi, Durum. E-posta ve Not tablodan çıktı (kart penceresinde durur). Diğer personel sekmelerinde "Departman" → "Birim".
- **Giriş (kullanıcı adı / parola):** Açılışta masaüstüyle aynı giriş ekranı. Kullanıcılar masaüstü programın `kullanici_ayar.json` dosyasından okunur (ilk açılışta bir kez seçilir; Chrome/Edge'de dosya hatırlanır, ⟳ ile yenilenir). Doğrulama PBKDF2-SHA256 ile tarayıcıda yapılır. 5 hatalı denemeden sonra bekleme, yönetici dışı kullanıcılar için son giriş tarihi, 10 dk boşta oturum kilidi, Hizmet / Bakım → Kullanıcı / Güvenlik (Kullanıcı Yönetimi salt okunur, Oturumu Kilitle). Kullanıcı ekleme/silme, parola değiştirme/sıfırlama, kurtarma kodu ve son giriş tarihi ayarı masaüstünde yapılır; sonra dosyayı yeniden seçin. Kapatmak için `config.js` → `REQUIRE_LOGIN: false`. Not: sunucu olmadığı için bu bir istemci tarafı erişim kapısıdır.
- **Hakkında:** Masaüstündeki başlık bandı ve kod parçacığı animasyonu eklendi (yalnızca bu sayfa açıkken çalışır).
- Önbellek anahtarları `0.8.37-xlsx-login-about` olarak yenilendi. Güncellemede tüm dosyaları üzerine kopyalayıp Ctrl+F5 yapın.
