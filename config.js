/* MEKSoft Web ayarları.
   CLIENT_ID: Google Cloud'da oluşturduğunuz OAuth "Web uygulaması" istemci kimliği (gizli değildir).
   Boş bırakılırsa yalnızca "Dosyadan aç" ile çalışır. */
window.MEKSOFT_CONFIG = {
  CLIENT_ID: "279339668963-6k0f5m0efr8edns1r1jifh653vdqcdgr.apps.googleusercontent.com",
  EMAIL: "",   // Drive'ın bağlı olduğu Google e-postası (çoklu hesapta doğru hesabı seçtirir)
  FILE_NAME: "kiramen_katibin.db",
  POLL_SECONDS: 120,
  REQUIRE_LOGIN: true   // true: açılışta kullanıcı adı / parola istenir (masaüstüyle aynı). false: giriş ekranı kapalı.
};
