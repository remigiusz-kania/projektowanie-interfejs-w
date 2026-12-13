"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");
const { width: W, height: H } = CONFIG.image;
canvas.width = W;
canvas.height = H;

const state = {
  image: null,      // aktualny obrazek (HTMLImageElement)
  greeting: ""      // aktualne hasło
};

// ---------- Losowanie ----------

const randomGreeting = () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)];

function loadRandomImage() {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // picsum zwraca CORS, więc canvas nie zostanie "skażony"
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Nie udało się pobrać obrazka z picsum.photos"));
    img.src = `https://picsum.photos/${W}/${H}?random=${Math.random().toString(36).slice(2)}`;
  });
}

// ---------- Rysowanie kartki ----------

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function renderCard(target, img, greeting, name) {
  const ctx = target.getContext("2d");
  const w = target.width, h = target.height;

  // tło: obrazek z picsum przycięty "cover"
  ctx.clearRect(0, 0, w, h);
  if (img) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = "#1c4a33";
    ctx.fillRect(0, 0, w, h);
  }

  // przyciemnienie, żeby tekst był czytelny
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(0,0,0,0.25)");
  grad.addColorStop(0.5, "rgba(0,0,0,0.45)");
  grad.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // hasło: dobieramy rozmiar czcionki tak, by zmieściło się w max. 4 liniach
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const maxWidth = w * 0.8;
  let size = Math.round(h * 0.09);
  let lines;
  for (; size > 24; size -= 2) {
    ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
    lines = wrapLines(ctx, greeting, maxWidth);
    if (lines.length <= 4) break;
  }
  const lineHeight = size * 1.25;
  const startY = h * 0.45 - ((lines.length - 1) * lineHeight) / 2;

  ctx.fillStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,0.8)";
  ctx.shadowBlur = 12;
  lines.forEach((l, i) => ctx.fillText(l, w / 2, startY + i * lineHeight));

  // podpis z imieniem odbiorcy
  const sigSize = Math.round(h * 0.055);
  ctx.font = `italic ${sigSize}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = "#ffd76a";
  ctx.fillText(`🎄 Dla: ${name} 🎄`, w / 2, h * 0.88);
  ctx.shadowBlur = 0;
}

// ---------- Odbiorcy ----------

function parseRecipients(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    // tolerujemy pojedyncze cudzysłowy: {'Anna': 'anna@x.pl'}
    data = JSON.parse(raw.replace(/'/g, '"'));
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error('Oczekiwano obiektu JSON: {"imię": "email"}');
  }
  const entries = Object.entries(data);
  if (!entries.length) throw new Error("Lista odbiorców jest pusta");
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const [name, mail] of entries) {
    if (typeof mail !== "string" || !emailRe.test(mail.trim())) {
      throw new Error(`Nieprawidłowy adres e-mail dla "${name}": ${mail}`);
    }
  }
  return entries.map(([name, mail]) => ({ name, mail: mail.trim() }));
}

function firstName() {
  try { return parseRecipients($("recipients").value)[0].name; }
  catch { return "Imię"; }
}

// ---------- Podgląd ----------

function refreshPreview() {
  renderCard(canvas, state.image, state.greeting, firstName());
}

async function newImage() {
  $("newImageBtn").disabled = true;
  try {
    state.image = await loadRandomImage();
    refreshPreview();
  } catch (e) {
    logLine(e.message, "err");
  } finally {
    $("newImageBtn").disabled = false;
  }
}

function newText() {
  state.greeting = randomGreeting();
  refreshPreview();
}

// ---------- Log ----------

function logLine(text, cls = "") {
  const li = document.createElement("li");
  li.textContent = text;
  if (cls) li.className = cls;
  $("log").appendChild(li);
  return li;
}

// ---------- Gmail API (Google Identity Services) ----------

let tokenClient = null;
let accessToken = null;
let tokenExpiresAt = 0;
let account = null; // adres e-mail zalogowanego konta

async function initAuth() {
  if (CONFIG.clientId.startsWith("WKLEJ")) {
    $("accountName").textContent = "Brak clientId w config.js";
    return;
  }
  if (!window.google?.accounts?.oauth2) {
    $("accountName").textContent = "Nie załadowano Google Identity Services";
    return;
  }
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.clientId,
    scope: CONFIG.scopes.join(" "),
    callback: () => {} // nadpisywany w requestToken()
  });
}

function setAccount(email) {
  account = email;
  $("accountName").textContent = email || "Niezalogowano";
  $("loginBtn").hidden = !!email;
  $("logoutBtn").hidden = !email;
}

function requestToken(prompt) {
  return new Promise((resolve, reject) => {
    tokenClient.callback = (resp) => {
      if (resp.error) return reject(new Error(resp.error_description || resp.error));
      accessToken = resp.access_token;
      tokenExpiresAt = Date.now() + (Number(resp.expires_in) - 60) * 1000;
      resolve(accessToken);
    };
    tokenClient.error_callback = (err) => reject(new Error(err.message || err.type));
    tokenClient.requestAccessToken({ prompt });
  });
}

async function login() {
  if (!tokenClient) return alert("Najpierw uzupełnij clientId w pliku config.js (instrukcja w środku).");
  try {
    const token = await requestToken("select_account");
    const info = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` }
    }).then((r) => r.json());
    setAccount(info.email || "zalogowano");
  } catch (e) {
    logLine("Logowanie nie powiodło się: " + e.message, "err");
  }
}

function logout() {
  if (accessToken) google.accounts.oauth2.revoke(accessToken);
  accessToken = null;
  tokenExpiresAt = 0;
  setAccount(null);
}

async function getToken() {
  if (accessToken && Date.now() < tokenExpiresAt) return accessToken;
  return requestToken(""); // odświeżenie, bez pytania o konto
}

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// --- budowanie wiadomości MIME ---

const utf8ToBase64 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const wrap76 = (b64) => b64.replace(/(.{76})/g, "$1\r\n");
const encodedWord = (str) => `=?UTF-8?B?${utf8ToBase64(str)}?=`; // nagłówki z polskimi znakami

function buildMime({ name, mail, subject, html, imageBase64 }) {
  const boundary = "kartka_" + Math.random().toString(36).slice(2);
  const safeName = name.replace(/[\r\n"<>]/g, " ");
  const lines = [
    `To: ${encodedWord(safeName)} <${mail}>`,
    `Subject: ${encodedWord(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/related; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(utf8ToBase64(html)),
    `--${boundary}`,
    'Content-Type: image/jpeg; name="kartka.jpg"',
    "Content-Transfer-Encoding: base64",
    "Content-ID: <kartka>",
    'Content-Disposition: inline; filename="kartka.jpg"',
    "",
    wrap76(imageBase64),
    `--${boundary}--`,
    ""
  ];
  return lines.join("\r\n");
}

async function sendMail(token, { name, mail }, canvasEl) {
  const imageBase64 = canvasEl.toDataURL("image/jpeg", 0.9).split(",")[1];
  const intro = $("bodyText").value.replaceAll("{imie}", name);
  const html = `<p>${escapeHtml(intro)}</p><img src="cid:kartka" alt="Kartka świąteczna" style="max-width:100%">`;
  const mime = buildMime({ name, mail, subject: $("subject").value, html, imageBase64 });
  const raw = btoa(mime).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); // base64url

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendAll() {
  $("log").innerHTML = "";
  if (!account) return logLine("Najpierw zaloguj się do Gmaila.", "err");

  let recipients;
  try { recipients = parseRecipients($("recipients").value); }
  catch (e) { return logLine(e.message, "err"); }

  $("sendBtn").disabled = true;
  try {
    const token = await getToken();
    const off = document.createElement("canvas");
    off.width = W; off.height = H;

    for (const r of recipients) {
      const li = logLine(`Wysyłam do ${r.name} <${r.mail}>…`);
      try {
        if ($("perImageChk").checked) state.image = await loadRandomImage();
        if ($("perTextChk").checked) state.greeting = randomGreeting();
        renderCard(off, state.image, state.greeting, r.name);
        renderCard(canvas, state.image, state.greeting, r.name); // pokaż co poszło
        await sendMail(token, r, off);
        li.textContent = `✔ ${r.name} <${r.mail}>: „${state.greeting}”`;
        li.className = "ok";
      } catch (e) {
        li.textContent = `✘ ${r.name} <${r.mail}>: ${e.message}`;
        li.className = "err";
      }
      await sleep(CONFIG.delayBetweenMailsMs);
    }
  } catch (e) {
    logLine("Błąd tokenu: " + e.message, "err");
  } finally {
    $("sendBtn").disabled = false;
  }
}

// ---------- Zdarzenia ----------

$("newImageBtn").onclick = newImage;
$("newTextBtn").onclick = newText;
$("previewBtn").onclick = refreshPreview;
$("recipients").oninput = refreshPreview;
$("loginBtn").onclick = login;
$("logoutBtn").onclick = logout;
$("sendBtn").onclick = sendAll;
$("downloadBtn").onclick = () => {
  const a = document.createElement("a");
  a.download = "kartka.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
};

(async function init() {
  state.greeting = randomGreeting();
  refreshPreview();
  await initAuth();
  await newImage();
})();
