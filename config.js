/* MEKSoft Web ayarları.
   CLIENT_ID: Google Cloud'da oluşturduğunuz OAuth "Web uygulaması" istemci kimliği (gizli değildir).
   Boş bırakılırsa yalnızca "Dosyadan aç" ile çalışır. */
window.MEKSOFT_CONFIG = {
  CLIENT_ID: "279339668963-6k0f5m0efr8edns1r1jifh653vdqcdgr.apps.googleusercontent.com",
  // >>> Aşağıdaki tırnakların arasına Drive'ın bağlı olduğu Gmail adresinizi yazın.
  EMAIL: "datameksoft@gmail.com",   // Drive'ın bağlı olduğu Google e-postası (çoklu hesapta doğru hesabı seçtirir)
  FILE_NAME: "kiramen_katibin.db",
  POLL_SECONDS: 120,
  // WRITE_SCOPE: MEKSOFTDATA değişikliklerini Drive'a yazmak için istenen izin (varsayılan "https://www.googleapis.com/auth/drive"). Bkz. MASAUSTU_ENTEGRASYON.md
  // TCMB kur sunucusu CORS izni vermediği için tarayıcı doğrudan okuyamaz; önce doğrudan, olmazsa sırayla bu aracılar denenir ({url} = kodlanmış TCMB adresi).
  // Aracılar yalnızca herkese açık TCMB kur dosyasını taşır; giriş bilgisi veya veri göndermez. Kendi aracınızı (örn. Cloudflare Worker) ilk sıraya yazabilirsiniz.
  TCMB_PROXIES: [
    "https://api.allorigins.win/raw?url={url}",
    "https://corsproxy.io/?url={url}",
    "https://api.codetabs.com/v1/proxy?quest={url}"
  ],
  REQUIRE_LOGIN: true   // true: açılışta kullanıcı adı / parola istenir (masaüstüyle aynı). false: giriş ekranı kapalı.
};
