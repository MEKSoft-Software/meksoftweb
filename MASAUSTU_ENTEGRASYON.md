# MEKSoft Web 0.8.43 → Masaüstü: Değişiklik Günlüğü (journal) Sözleşmesi

Bu belge, web'de **MEKSOFTDATA** kullanıcısının yaptığı kayıt değişikliklerinin masaüstü programa (`kiramen_katibin.py`) nasıl ulaşacağını tanımlar. Web tarafı hazırdır; **masaüstü tarafı henüz yazılmadı** (kiramen_katibin.py paylaşıldığında eklenecek).

## 1. Neden günlük (journal)?
Masaüstü `.db` dosyasının tek sahibi masaüstüdür. Web `.db` dosyasını komple geri yükleseydi, masaüstünde girilen yeni kayıtlar ezilirdi. Bunun yerine web her değişikliği bir **işlem (op)** olarak kaydeder; masaüstü işlemleri kendi `.db`'sine uygular. İki taraf aynı anda kayıt girebilir.

## 2. Akış
1. MEKSOFTDATA web'de kayıt ekler/düzenler/siler. Değişiklik o cihazdaki veriye **hemen** uygulanır ve tarayıcıda (IndexedDB) günlüğe yazılır. Başlıkta `⬆ N` rozeti görünür.
2. Günlük, Drive'daki masaüstü klasörüne `meksoft_web_degisiklik_<CİHAZ>.json` olarak yazılır (otomatik: izin bir kez verildiyse ~8 sn sonra sessizce; ya da rozet / **Web'e Gönder**). Drive kullanılamazsa **elle indirme** düğmesi aynı dosyayı verir; dosya masaüstü klasörüne konur.
3. Masaüstü bu dosyaları okur, işlemleri `.db`'ye uygular, her işlem için `web_sync_applied` tablosuna onay satırı yazar, sonra "Web'e Gönder" ile yeni `.db` yükler.
4. Web yeni `.db`'yi alınca, onaylanmış işlemleri günlükten düşer; onaylanmamışları yeni veri üzerine **yeniden uygular** (önizleme tutarlı kalır).

## 3. Dosya biçimi
```json
{
  "format": "meksoft-web-changes", "version": 1, "app": "MEKSoft Web 0.8.43",
  "device": "WA1B2C3", "user": "MEKSOFTDATA", "created": "2026-12-08T02:28:43.590Z",
  "based_on": { "db_modified": "…", "db_md5": null },
  "ops": [ { "id": "WA1B2C3-1", "t": "ISO", "user": "MEKSOFTDATA", "kind": "insert", … } ]
}
```
* Dosya **kümülatiftir ve idempotenttir**: henüz onaylanmamış tüm işlemler her gönderimde yeniden yazılır. Masaüstü işlemleri **`id`'ye göre tekilleştirmelidir** (`web_sync_applied` içinde varsa atla).
* **Masaüstü günlük dosyalarını silmemeli / taşımamalıdır** (web aynı dosyayı üzerine yazar). Dosyalar UTF-8, BOM'suzdur.
* İşlemler dizideki sırayla uygulanmalıdır.

## 4. İşlem türleri (`kind`)
| kind | alanlar | anlam |
|---|---|---|
| `insert` | `table`, `uid`, `values` | Yeni satır. Gerçek `id`'yi masaüstü atar; `uid` web'in geçici kimliğidir. |
| `update` | `table`, `ref`, `values` | Satır güncelle. |
| `upsert` | `table`, `match`, `values` | `match` ile bul; varsa güncelle, yoksa `match`+`values` ile ekle (bütçe, kur, bütçe sınıfı, ayar). |
| `delete` | `table`, `ref`, `cascade?` | Sil. `cascade`: `[{table, match}]`; `match` içinde `{"$id":true}` silinen satırın id'sidir (örn. gelir/gider silinince `party_movements`). |
| `clear` | `table`, `cascade?` | Tablodaki tüm satırları sil ("Verileri Sil"). |
| `setting` | `key`, `value` | `app_settings` tablosuna anahtar/değer (`web.logo`, `web.logo_text`, `web.theme`). Masaüstü kendi karşılıklarını okumalıdır. |
| `user_add` / `user_set_password` / `user_delete` / `user_set_recovery` / `user_access_until` | `name`, `role`, `salt`, `iterations`, `hash` / `value` | `kullanici_ayar.json` değişiklikleri. Hash biçimi masaüstü `AuthStore` ile aynıdır (PBKDF2-SHA256). `user_set_recovery` için `normalized:"upper-nodash"` (kod büyük harf, tiresiz). |

**Referanslar (`ref`):** `{"id":12}` (gerçek satır) · `{"uid":"u1a2b…"}` (aynı günlükteki bir `insert`'ün satırı; masaüstü uid→gerçek id eşlemesini tutar) · `{"match":{…}}`.
**Değer belirteçleri:** `values` içinde `{"$uid":"u1a2b…"}`, o `insert`'ün masaüstünde oluşan gerçek `id`'sine çevrilir (örn. `party_movements.transaction_id`).

Değerler web tarafından **masaüstünün mevcut biçiminde** yazılır: tarih sütununda ISO mu `gg.aa.yyyy` mi ise o biçim, tutarlar sayısal / düz metin / `1.234,56` biçimlerinden hangisi kullanılıyorsa o (veritabanından otomatik algılanır).

## 5. Onay tablosu (masaüstü oluşturur)
```sql
CREATE TABLE IF NOT EXISTS web_sync_applied(
  op_id TEXT PRIMARY KEY,   -- işlemin id'si
  uid TEXT, row_id INTEGER, -- insert ise: uid ve masaüstünde oluşan gerçek id
  status TEXT,              -- 'ok' | 'skipped' | 'conflict' | 'error'
  message TEXT, applied_at TEXT);
```
`ok` dışındaki durumlar web'de "masaüstünün uygulayamadığı işlemler" olarak raporlanır. Her işlem **başarılı ya da değil mutlaka** bir satırla onaylanmalıdır; yoksa web aynı işlemi tekrar tekrar gösterir.

## 6. Masaüstü tarafı (uygulandı: kiramen_katibin.py)
`WebJournalApplier` (arayüzden bağımsız) ve `WebJournalMixin` (FinanceApp'e eklendi) şunları yapar:
* Web'e Gönder için seçili Drive klasöründeki `meksoft_web_degisiklik_*.json` dosyalarını **açılıştan 4 sn sonra ve her 60 sn'de** tarar; Hizmet / Bakım → Web grubundaki **"Web Değişikliklerini Uygula"** düğmesiyle elle de çalıştırılır. Dosyalar silinmez/taşınmaz. Yarım yazılmış (bozuk JSON) dosya sonraki turda yeniden denenir.
* Her işlem tek SAVEPOINT içinde uygulanır; işlem + onay satırı birlikte yazılır, hata olursa o işlem geri alınır ve `status` ile onaylanır (`ok` / `skipped` / `conflict` / `error`). İşlem `id`'si onay tablosunda varsa atlanır (idempotent).
* **Yetki:** işlemi yapan kullanıcı `MEKSOFTDATA` değilse işlem reddedilir. Yalnızca beyaz listedeki 12 tablo yazılabilir; ayarlarda yalnızca `web.` önekli anahtarlar kabul edilir. `MEKSOFTDATA` web'den silinemez; son yönetici silinemez.
* **Gelir/Gider:** tarih ISO'ya çevrilir, `budget_class` masaüstündeki yazımla eşlenir (örn. web "Bagis" → masaüstü "Bağış"), ardından masaüstünün kendi cari kuralı çalışır (gelir +, gider −; gelirde cari yoksa oluşturulur). Bu yüzden web'in gönderdiği `party_movements` işlemleri **uygulanmaz** (`ok`, "otomatik hesaplanır" notu).
* `attendance`: aynı personel + gün varsa güncellenir. `budget_classes.category_key` masaüstü kuralıyla üretilir. `employees.employee_no` boşsa NULL yazılır.
* `clear` ("Verileri Sil") içeren bir toplu uygulamadan önce otomatik yedek alınır: `kiramen_katibin_web_oncesi_<tarih>.db` (en yeni 5 yedek saklanır).
* `web.logo` → `kurum_logo.png` + `logo_ayar.txt` (Pillow varsa 220×90), `web.logo_text` → `logo_yani_yazi.txt`; ayar satırları `app_settings`'te de tutulur (web okur). `web.theme` yalnızca web'e özgüdür, masaüstü temasını değiştirmez.
* Kullanıcı işlemleri `kullanici_ayar.json`'a yazılır (AuthStore ile aynı biçim) ve ardından web girişi için filtrelenmiş kopya Drive'a yeniden gönderilir.
* Uygulama sonrasında ekranlar yenilenir ve güncel veritabanı **otomatik olarak** web'e gönderilir (onaylar web'e ulaşsın diye).

## 7. Google Cloud / izin kurulumu
Okuma `drive.readonly` ile yapılır. Yazma için web **ayrı, tembel bir izin** ister (`config.js` → `WRITE_SCOPE`, varsayılan `https://www.googleapis.com/auth/drive`). OAuth izin ekranına bu kapsamı ekleyin. `drive.file` kapsamı, klasör uygulama tarafından oluşturulmadıysa 403/404 verebilir. İzin verilmezse web, günlüğü **elle indirme** yedeğiyle sunar (dosyayı Drive klasörüne koyun).

## 8. Doğrulanan masaüstü bilgileri (kiramen_katibin.py'den)
1. Tarihler ISO (`YYYY-MM-DD`) saklanır; hatırlatma yönleri `Tahsilat` / `Ödeme`; hatırlatma durumu `Bekliyor` / `Tamamlandı`.
2. Çek/senet durumu `collection_status` metni (`Bekliyor`, `Bankada`, `Verildi`, `Ödendi`, `Tahsil edildi`, `Ciro edildi`, `İptal`, `Karşılıksız`, `Protestolu`).
3. Kurtarma kodu: 16 karakterlik ham kod (tiresiz, büyük harf) PBKDF2 ile özetlenir; web `user_set_recovery` bu biçimi kullanır.
4. `budget_exchange_rates` birincil anahtarı `rate_date`'tir (id yok); `party_movements` `UNIQUE(transaction_table, transaction_id)`; `attendance` `UNIQUE(employee_id, work_date)`.

## 9. Bilinen sınırlar
* Yetki kapısı web'de yalnızca istemci tarafındadır (sunucu yok); masaüstü bu yüzden işlemlerin `MEKSOFTDATA` adına yazıldığını ve tablo beyaz listesini kendisi doğrular. Drive klasörünü yalnızca güvenilir kişilerle paylaşın.
* Web, yeni gelir/gider için cari hareketini masaüstünden farklı hesaplayabilir; masaüstü kendi kuralını uygular ve sonuç web'e yeni veritabanıyla gelir.
* Aynı kaydı web ve masaüstü eş zamanlı değiştirirse son uygulanan kazanır.
