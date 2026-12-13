// Konfiguracja logowania do Gmaila (Google Identity Services + Gmail API).
// 1. https://console.cloud.google.com -> utwórz projekt
// 2. APIs & Services -> Library -> włącz "Gmail API"
// 3. APIs & Services -> OAuth consent screen (Google Auth Platform) -> External,
//    dodaj swój adres Gmail jako "Test user"
// 4. Credentials -> Create credentials -> OAuth client ID -> typ "Web application"
//    Authorized JavaScript origins: http://localhost:8000
// 5. Skopiuj "Client ID" (kończy się na .apps.googleusercontent.com) poniżej.
const CONFIG = {
  clientId: "WKLEJ_TUTAJ_CLIENT_ID",
  scopes: [
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/userinfo.email"
  ],

  image: { width: 1200, height: 800 },
  delayBetweenMailsMs: 1000
};
