const crypto = require('node:crypto');
const fs = require('node:fs');
const readline = require('node:readline');

const { Client, TextChannel, version } = require('discord.js');
const { fastify } = require('fastify');

const fetch = require('node-fetch');
const webpush = require('web-push');

const { addEditIrk, startCron, infoCoordAddr, forceOfficeCheckin, clearLogs } = require('./irk-absensi');
const { readConfigSync, writeConfigAtomicSync, readConfig, updateConfig } = require('./config-store');
const { NON_MOBILE_REDIRECT_URL, isAllowedMobileClient } = require('./mobile-guard');

let jsonData = readConfigSync();

if (!jsonData.vapid) {
  const vapidKeys = webpush.generateVAPIDKeys();
  jsonData.vapid = vapidKeys;
  writeConfigAtomicSync(jsonData);
  console.log('[🔑 VAPID Keys] Kunci baru berhasil di-generate dan disimpan ke config!');
}

webpush.setVapidDetails(
  `mailto:${jsonData.botEmail}`,
  jsonData.vapid.publicKey,
  jsonData.vapid.privateKey
);

const server = new fastify({ logger: jsonData.logging });

server.addHook('onRequest', async (req, res) => {
  const pathname = (req.raw.url || '').split('?')[0];

  if (pathname === '/ui' || pathname === '/ui/') {
    res.header('Vary', 'User-Agent, Sec-CH-UA-Mobile, Sec-CH-UA-Platform');
    res.header('Accept-CH', 'Sec-CH-UA-Mobile, Sec-CH-UA-Platform');
    res.header('Cache-Control', 'no-store');

    if (!isAllowedMobileClient(req)) {
      return res.redirect(302, NON_MOBILE_REDIRECT_URL);
    }
  }
  else if (pathname.startsWith('/api/')) {
    res.header('Vary', 'User-Agent, Sec-CH-UA-Mobile, Sec-CH-UA-Platform');

    if (!isAllowedMobileClient(req)) {
      if (req.method === 'GET' && String(req.headers?.accept || '').includes('text/html')) {
        return res.redirect(302, NON_MOBILE_REDIRECT_URL);
      }

      return res.code(403).send({
        success: false,
        error: 'Akses hanya diperbolehkan melalui HP (browser yang didukung).',
        redirect: NON_MOBILE_REDIRECT_URL
      });
    }
  }
});

const client = new Client();

// Go To Discord, Open DevTools (Ctrl + Shift + I), Under `Application` -> `Local Storage` -> `token`
// Put Your Token Here As String Into `DISCORD_LOGIN_TOKEN` Variable
let DISCORD_LOGIN_TOKEN = process.env.DISCORD_TOKEN || jsonData.token || null;

// Discord Emoji Ping / Tag
const emojiPing = jsonData.ping || [];

// Domain
const current_domain = jsonData.embedDomain;

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

server.get('/oembed', (req, res) => {
  try {
    if (Object.keys(req.query).length === 0) {
      throw new Error('No query parameters provided.');
    }

    res.code(200).header('Content-Type', 'application/json; charset=utf-8').send({
      author_name: req.query.author_name,
      author_url: req.query.author_url,
      provider_name: req.query.site_name,
      provider_url: req.query.site_url,
      title: req.query.title,
      type: 'link',
      version: '1.0'
    });
  }
  catch {
    res.redirect(302, `https://www.fanshare.id`);
  }
});

server.get('/', (req, res) => {
  try {
    if (Object.keys(req.query).length === 0) {
      throw new Error('No query parameters provided.');
    }

    const site_name = req.query.site_name;
    const site_url = req.query.site_url;
    const title = req.query.title;
    const descriptions = req.query.descriptions;
    const author_name = req.query.author_name;
    const author_url = req.query.author_url;
    const image_url = req.query.image_url;
    const video_url = req.query.video_url;
    const width = req.query.width;
    const height = req.query.height;
    const mime = req.query.mime;
    const icon_url = req.query.icon_url;

    const imgTagSmall = `
      <meta name="og:image" property="og:image" content="${icon_url}" />
      <meta name="twitter:image" property="twitter:image" content="${icon_url}" />
    `;

    const imgTagBig = `
      <meta name="og:image" property="og:image" content="${image_url}" />
      <meta name="twitter:image" property="twitter:image" content="${image_url}" />
      <meta name="twitter:card" property="twitter:card" content="summary_large_image" />
    `;

    const vidTag = `
      <meta name="og:video" property="og:video" content="${video_url}" />
      <meta name="og:video:secure_url" property="og:video:secure_url" content="${video_url}" />
      <meta name="og:video:width" property="og:video:width" content="${width}" />
      <meta name="og:video:height" property="og:video:height" content="${height}" />
      <meta name="og:video:type" property="og:video:type" content="${mime}" />
      <meta property="twitter:card" content="player" />
      <meta name="twitter:player" property="twitter:player" content="${video_url}" />
      <meta name="twitter:player:stream" property="twitter:player:stream" content="${video_url}" />
      <meta name="twitter:player:width" property="twitter:player:width" content="${width}" />
      <meta name="twitter:player:height" property="twitter:player:height" content="${height}" />
      <meta name="twitter:player:stream:content_type" property="twitter:player:stream:content_type" content="${mime}" />
    `;

    let urlParam = ``;
    urlParam += `title=${encodeURIComponent(title)}`;
    urlParam += `&author_name=${encodeURIComponent(author_name)}`;
    urlParam += `&author_url=${encodeURIComponent(author_url)}`;
    urlParam += `&site_name=${encodeURIComponent(site_name)}`;
    urlParam += `&site_url=${encodeURIComponent(site_url)}`;

    res.code(200).header('Content-Type', 'text/html; charset=utf-8').send(`
      <!DOCTYPE html>
      <html lang="in">

        <head>
          <base href="/" />

          <meta charset="utf-8" />
          <meta http-equiv="X-UA-Compatible" content="IE=edge" />
          <meta http-equiv="refresh" content="0; url=${site_url}" />

          <meta name="viewport" property="viewport" content="width=device-width, initial-scale=1" />
          <meta name="theme-color" property="theme-color" content="#69f0ae" />

          <!-- Site Settings -->
          <title>${title}</title>

          <link rel="shortcut icon" href="${icon_url}" />
          <link rel="icon" href="${icon_url}" />
          <link rel="canonical" href="${site_url}" />
          <link rel="alternate" href="${current_domain}/oembed?${urlParam}" type="application/json+oembed" title="${title}" />

          <!-- Search Engine Settings -->
          <meta name="description" property="description" content="${descriptions}" />
          <meta name="keywords" property="keywords" content="${descriptions}" />
          <meta name="copyright" property="copyright" content="${site_name}" />
          <meta name="author" property="author" content="${author_name}" />

          <!-- Open Graph Protocol -->
          <meta name="og:type" property="og:type" content="article">
          <meta name="og:site_name" property="og:site_name" content="${site_name}" />
          <meta name="og:title" property="og:title" content="${title}" />
          <meta name="og:description" property="og:description" content="${descriptions}" />
          <meta name="og:url" property="og:url" content="${site_url}" />

          <!-- Twitter Card -->
          <meta name="twitter:site" property="twitter:site" content="${site_name}">
          <meta name="twitter:title" property="twitter:title" content="${title}" />
          <meta name="twitter:description" property="twitter:description" content="${descriptions}" />
          <meta name="twitter:creator" property="twitter:creator" content="${author_name}" />

          ${image_url?.trim() ? imgTagBig : imgTagSmall}
          ${video_url?.trim() ? vidTag : ''}

          <!-- Icon In The Highest Resolution We Need It For -->
          <link rel="icon" sizes="192x192" href="${icon_url}" />

          <!-- Reuse Same Icon For Safari -->
          <link rel="apple-touch-icon" href="${icon_url}" />
          <link rel="apple-touch-startup-image" href="${icon_url}" />

          <!-- Multiple Icons For IE -->
          <meta name="msapplication-square310x310logo" content="${icon_url}" />
        </head>

        <body>
          <!-- Empty -->
        </body>

      </html>
    `);
  }
  catch {
    res.redirect(302, `https://www.fanshare.id`);
  }
});

// Endpoint untuk menyimpan/mengupdate akun
server.post('/api/account', async (req, res) => {
  try {
    const payload = req.body || {};
    const msgData = [
      payload.nik,
      payload.password,
      payload.targetPagi,
      payload.targetSore,
      payload.latitude,
      payload.longitude,
      payload.absenWfo
    ];

    const result = await addEditIrk(null, msgData, true);

    jsonData = await readConfig();

    if (!result.success) {
      return res.code(400).send({ success: false, message: result.message, error: result.message });
    }

    return res.code(200).send({ success: true, message: result.message });
  }
  catch (err) {
    return res.code(500).send({ success: false, error: err.message });
  }
});

// Endpoint untuk memuat data akun ke form (jika NIK & password benar)
server.post('/api/account/load', async (req, res) => {
  try {
    const { nik, password } = req.body || {};
    if (!nik || !password) {
      return res.code(400).send({ success: false, error: 'NIK dan password wajib diisi' });
    }

    const config = await readConfig();
    const account = (config.irk?.accounts || []).find(a => {
      if (typeof a.nik !== 'string' || typeof a.password !== 'string') {
        return false;
      }
      if (a.nik !== String(nik)) {
        return false;
      }
      const storedPass = Buffer.from(a.password, 'utf8');
      const inputPass = Buffer.from(String(password), 'utf8');
      return storedPass.length === inputPass.length && crypto.timingSafeEqual(storedPass, inputPass);
    });

    if (!account) {
      return res.code(401).send({ success: false, error: 'NIK atau password salah' });
    }

    const absenWfo = account.absenWfo === true ||
      account.absenWfo === 1 ||
      String(account.absenWfo).toLowerCase() === 'true' ||
      String(account.absenWfo) === '1';

    return res.code(200).send({
      success: true,
      data: {
        targetPagi: account.targetPagi ?? null,
        targetSore: account.targetSore ?? null,
        latitude: account.latitude ?? null,
        longitude: account.longitude ?? null,
        absenWfo
      }
    });
  }
  catch (err) {
    return res.code(500).send({ success: false, error: err.message });
  }
});

// Proxy Endpoint: Pencarian Nama Jalan ke Koordinat (AWS Location)
server.get('/api/search-address', async (req, res) => {
  const { q: query, lat, lon } = req.query;
  const awsApiKey = jsonData.awsApiKey;
  const awsRegion = jsonData.awsRegion;
  const awsPlaceName = jsonData.awsPlaceName;

  if (!query || !awsApiKey || !awsRegion || !awsPlaceName) {
    return res.code(400).send({ error: 'Missing query or AWS Config' });
  }

  try {
    const url = `https://places.geo.${awsRegion}.amazonaws.com/places/v0/indexes/${awsPlaceName}/search/text?key=${awsApiKey}`;

    const bodyPayload = {
      Text: query,
      Language: 'id',
      MaxResults: 3
    };

    // Tambahkan BiasPosition jika user sudah punya titik acuan di Map, agar AWS tidak mencari alamat secara global
    if (lat && lon && !isNaN(parseFloat(lat)) && !isNaN(parseFloat(lon))) {
      bodyPayload.BiasPosition = [parseFloat(lon), parseFloat(lat)];
    }

    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload)
    };

    const awsRes = await fetch(url, options);
    const data = await awsRes.json();

    if (awsRes.ok && data.Results && data.Results.length > 0) {
      const place = data.Results[0].Place;
      return res.code(200).send({
        lat: place.Geometry.Point[1],
        lon: place.Geometry.Point[0],
        address: place.Label
      });
    }
    else {
      console.log("[AWS Search UI Failed]", JSON.stringify(data));
      return res.code(404).send({ error: data.Message || 'Alamat tidak ditemukan di AWS' });
    }
  }
  catch (e) {
    console.error("[AWS Search UI Crash]", e.message);
    return res.code(500).send({ error: 'Terjadi kesalahan' });
  }
});

// Proxy Endpoint: Koordinat ke Nama Jalan (AWS Location)
server.get('/api/reverse-geocode', async (req, res) => {
  const { lat, lon } = req.query;
  const awsApiKey = jsonData.awsApiKey;
  const awsRegion = jsonData.awsRegion;
  const awsPlaceName = jsonData.awsPlaceName;

  if (!lat || !lon || !awsApiKey || !awsRegion || !awsPlaceName) {
    return res.code(400).send({ error: 'Missing lat/lon or AWS Config' });
  }

  try {
    const url = `https://places.geo.${awsRegion}.amazonaws.com/places/v0/indexes/${awsPlaceName}/search/position?key=${awsApiKey}`;

    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Position: [parseFloat(lon), parseFloat(lat)],
        Language: 'id',
        MaxResults: 3
      })
    };

    const awsRes = await fetch(url, options);
    const data = await awsRes.json();

    if (awsRes.ok && data.Results && data.Results.length > 0) {
      return res.code(200).send({ address: data.Results[0].Place.Label });
    }
    else {
      console.log("[AWS Reverse UI Failed]", JSON.stringify(data));
      return res.code(404).send({ error: data.Message || 'Alamat tidak ditemukan di AWS' });
    }
  }
  catch (e) {
    console.error("[AWS Reverse UI Crash]", e.message);
    return res.code(500).send({ error: 'Terjadi kesalahan' });
  }
});

server.get('/api/logs', async (req, res) => {
  try {
    const logFile = 'irk-logs.json';
    if (!fs.existsSync(logFile)) {
      return res.code(200).send([]);
    }

    const fileData = fs.readFileSync(logFile, { encoding: 'utf8' });
    const logs = fileData.trim() ? JSON.parse(fileData) : [];

    res.code(200).send(logs);
  }
  catch (err) {
    res.code(500).send({ error: err.message });
  }
});

server.get('/api/hash', (req, res) => {
  const nik = req.query.nik;
  if (!nik) {
    return res.code(200).send({ hash: null });
  }

  const hash = crypto.createHash('sha256').update(String(nik)).digest('hex');
  res.code(200).send({ hash });
});

server.get('/api/vapidPublicKey', (req, res) => {
  res.send({ publicKey: jsonData.vapid.publicKey });
});

server.post('/api/subscribe', async (req, res) => {
  try {
    const { nik, password, subscription } = req.body || {};
    if (!nik || !password || !subscription) {
      return res.code(400).send({ error: 'Data tidak lengkap' });
    }

    const { config: updatedConfig, result: found } = await updateConfig(config => {
      const idx = (config.irk?.accounts || []).findIndex(a => {
        if (typeof a.nik !== 'string' || typeof a.password !== 'string') {
          return false;
        }
        if (a.nik !== String(nik)) {
          return false;
        }
        const storedPass = Buffer.from(a.password, 'utf8');
        const inputPass = Buffer.from(String(password), 'utf8');
        return storedPass.length === inputPass.length && crypto.timingSafeEqual(storedPass, inputPass);
      });

      if (idx === -1) {
        return false;
      }

      config.irk.accounts[idx].pushSubscription = subscription; // Simpan token browser!
      return true;
    });
    jsonData = updatedConfig; // Update state memori global

    if (found) {
      return res.code(200).send({ success: true });
    }
    else {
      return res.code(404).send({ error: 'Akun belum terdaftar, silahkan simpan data presensi terlebih dahulu!' });
    }
  }
  catch (err) {
    return res.code(500).send({ error: err.message });
  }
});

// /api/force-office-checkin
server.post('/api/force-office-checkin', async (req, res) => {
  try {
    const { nik, password } = req.body || {};
    if (!nik || !password) {
      return res.code(400).send({ error: 'Data tidak lengkap' });
    }

    const result = await forceOfficeCheckin(nik, password, client);
    if (result) {
      res.code(200).send({ success: true });
    } else {
      res.code(400).send({ error: 'Gagal melakukan absen paksa, lihat log untuk detailnya' });
    }
  }
  catch (err) {
    res.code(500).send({ error: err.message });
  }
});

server.get('/sw.js', (req, res) => {
  const swCode = `
    self.addEventListener('push', function(event) {
      let data = {
        title: 'IRK Absen Update',
        body: 'Ada aktivitas baru.',
        url: '/ui'
      };

      if (event.data) {
        data = event.data.json();
      }

      const options = {
        body: data.body,
        icon: 'https://www.fansub.id/assets/img/favicon.png',
        badge: 'https://www.fansub.id/assets/img/favicon.png',
        vibrate: [200, 100, 200],
        data: {
          url: data.url || '/ui'
        }
      };

      event.waitUntil(
        self.registration.showNotification(data.title, options)
      );
    });

    self.addEventListener('notificationclick', function(event) {
      event.notification.close();
      const targetUrl = event.notification.data.url;

      event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientsArr => {
          for (const windowClient of clientsArr) {
            if (windowClient.url.includes(targetUrl)) {
              return windowClient.focus();
            }
          }

          return clients.openWindow(targetUrl);
        })
      );
    });
  `;

  res.header('Content-Type', 'application/javascript').send(swCode);
});

server.get('/manifest.json', (req, res) => {
  res.code(200).header('Content-Type', 'application/manifest+json').send({
    name: 'IRK Auto-Absen',
    short_name: 'IRK Absen',
    start_url: '/ui',
    scope: '/',
    display: 'standalone',
    background_color: '#2c2f33',
    theme_color: '#23272a',
    icons: [
      {
        src: 'https://www.fansub.id/assets/img/favicon.png',
        sizes: '192x192',
        type: 'image/png'
      }
    ]
  });
});

server.get('/ui', (req, res) => {
  const html = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>IRK Auto-Absen</title>
      <link rel="shortcut icon" href="https://www.fansub.id/favicon.ico" />
      <link rel="icon" href="https://www.fansub.id/favicon.ico" />
      <link rel="icon" sizes="192x192" href="https://www.fansub.id/favicon.ico" />
      <link rel="apple-touch-icon" href="https://www.fansub.id/favicon.ico" />
      <link rel="apple-touch-startup-image" href="https://www.fansub.id/favicon.ico" />
      <meta name="msapplication-square310x310logo" content="https://www.fansub.id/favicon.ico" />
      <meta name="twitter:image" content="https://www.fansub.id/assets/img/favicon.png" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      <meta name="apple-mobile-web-app-title" content="IRK Absen" />
      <meta name="mobile-web-app-capable" content="yes" />
      <link rel="manifest" href="/manifest.json" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script>
        (function () {
          var redirectUrl = 'https://www.fanshare.id';
          var ua = navigator.userAgent || '';

          function blockAndRedirect() {
            window.__IRK_BLOCKED__ = true;
            document.documentElement.style.display = 'none';
            window.location.replace(redirectUrl);
          }

          if (!ua || /iPad|Tablet|PlayBook|Silk|Kindle|Windows NT|Macintosh|CrOS/i.test(ua)) {
            return blockAndRedirect();
          }

          if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
            return blockAndRedirect();
          }

          if (navigator.userAgentData && navigator.userAgentData.mobile === false) {
            return blockAndRedirect();
          }

          var hasTouch = (navigator.maxTouchPoints > 0) || ('ontouchstart' in window);
          var isCoarsePointer = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
          if (!hasTouch || !isCoarsePointer) {
            return blockAndRedirect();
          }

          var minScreen = Math.min(window.screen.width || 0, window.screen.height || 0);
          if (!minScreen || minScreen > 540) {
            return blockAndRedirect();
          }

          var isAndroidPhone = /Android/i.test(ua) && /Mobile/i.test(ua);
          var isIphone = /iPhone|iPod/i.test(ua);
          var isLegacyPhone = /Windows Phone|IEMobile|Opera Mini|BlackBerry|BB10|webOS/i.test(ua);

          if (!isAndroidPhone && !isIphone && !isLegacyPhone) {
            return blockAndRedirect();
          }

          if (isIphone) {
            var isThirdPartyIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\\/|GSA\\/|FBAN|FBAV|Instagram|Line\\/|Discord|WhatsApp|DuckDuckGo|YaBrowser|UCBrowser|Brave|Vivaldi|Puffin|Focus|Klar|MicroMessenger|Twitter|Snapchat/i.test(ua);
            var isStandalone = (window.navigator.standalone === true) || Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
            var isIosSafari = !isThirdPartyIosBrowser && /AppleWebKit/i.test(ua) && /Mobile\\//i.test(ua) && /Safari\\//i.test(ua) && /Version\\//i.test(ua);
            var canPushNotif = ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);

            if (isThirdPartyIosBrowser || (!isStandalone && !isIosSafari)) {
              return blockAndRedirect();
            }

            if (!isStandalone || !canPushNotif) {
              window.__IRK_IOS_INSTALL_GATE__ = true;
              window.__IRK_IOS_NEEDS_UPDATE__ = Boolean(isStandalone && !canPushNotif);
              document.documentElement.classList.add('ios-install-gate');
            }
          }
        })();
      </script>
      <style>
        body { font-family: sans-serif; background-color: #2c2f33; color: white; padding: 20px; }
        .container { max-width: 600px; margin: auto; background: #23272a; padding: 20px; border-radius: 8px; }
        .form-row { display: flex; flex-wrap: wrap; gap: 15px 10px; margin-bottom: 15px; align-items: flex-end; }
        .form-group { flex: 1; min-width: 120px; margin-bottom: 15px; }
        label { display: block; margin-bottom: 5px; font-size: 14px; color: #b9bbbe; }
        input, select { width: 100%; padding: 10px; box-sizing: border-box; border-radius: 4px; border: 1px solid #202225; background: #40444b; color: white; }
        input:focus, select:focus { outline: none; border-color: #7289da; }
        button { width: 100%; padding: 12px; background: #5865F2; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 16px; margin-top: 10px; }
        button:hover { background: #4752C4; }

        .search-container { display: flex; gap: 10px; margin-bottom: 10px; }
        .search-container input { flex: 3; }
        .search-container button { flex: 1; margin-top: 0; background: #3ba55c; }
        .search-container button:hover { background: #2d7d46; }

        #map-osm { height: 300px; width: 100%; border-radius: 8px; margin-bottom: 15px; border: 2px solid #40444b; }

        .btn-locate { background: #f04747; margin-bottom: 15px; }
        .btn-locate:hover { background: #d84040; }
        @media (max-width: 600px) {
          .form-group.form-group-full-sm { flex: 1 1 100%; }
        }
        #iosInstallGate { display: none; }
        html.ios-install-gate #irkAppContainer { display: none; }
        html.ios-install-gate #iosInstallGate { display: block; }
      </style>
    </head>
    <body>
      <div id="iosInstallGate" class="container" style="text-align: center;">
        <h2>📱 Buka dari Layar Utama (Home Screen)</h2>
        <p id="iosInstallGateDesc" style="color: #dcddde; line-height: 1.6;">
          Untuk pengguna iPhone, halaman ini wajib dibuka melalui aplikasi yang sudah ditambahkan ke Layar Utama (via Safari) agar notifikasi Web Push dapat aktif.
        </p>
        <ol id="iosInstallGateSteps" style="text-align: left; color: #b9bbbe; line-height: 1.8; margin: 20px auto; max-width: 420px;">
          <li>Pastikan halaman ini dibuka di <b>Safari</b>.</li>
          <li>Tekan tombol <b>Share (Bagikan)</b> di bagian bawah layar.</li>
          <li>Pilih <b>Tambah ke Layar Utama (Add to Home Screen)</b>.</li>
          <li>Tutup Safari dan buka <b>IRK Absen</b> dari ikon di Layar Utama.</li>
        </ol>
      </div>

      <div id="irkAppContainer" class="container">
        <h2>
          <a href="https://discord.gg/aHCeSAaXTC" style="text-decoration: none; cursor: pointer; color: whitesmoke;">
            📍 IRK Auto-Absen
          </a>
        </h2>

        <form id="irkForm">
          <div class="form-row">
            <div class="form-group" style="margin-bottom: 0;">
              <label>NIK</label>
              <input type="text" id="nik" placeholder="1234567890" required />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label>Password</label>
              <input type="password" id="password" placeholder="***" required />
            </div>
          </div>

          <div class="form-row">
            <small style="text-align: center;">
              Password akan anti-expired,
              setiap hari Rabu akan diganti menjadi [REDACTED],
              durasi [REDACTED] (ketahan ga bisa langsung pakai password baru),
              pada sekitar jam [REDACTED] subuh,
              kemudian dikembalikan menjadi password asli anda.
              <br /><br />
              Karena ini hanya untuk biar ga lupa presensi saja,
              sebagai alat bantu dan bukan yang utama,
              disarankan untuk mengatur jam berangkat sesiang mungkin,
              misalnya mepet dan mendekati waktu masuk,
              lalu untuk jam pulang juga semalam mungkin,
              sebagai contoh mendekati ganti hari
              <br /><br />
              Akan ada delay sehingga presensi waktunya selalu berbeda,
              beberapa detik lewat dari jadwal yang ditentukan,
              dan menggunakan lokasi perkiraan dari titik meleset,
              sekitar 5 meter secara acak
              <br /><br />
              ~ (｡&gt;&#xFE4F;&lt;｡) ~
            </small>
          </div>

          <div class="form-row">
            <div class="form-group" style="margin-bottom: 0;">
              <label>Target Masuk (Pagi)</label>
              <input type="time" id="targetPagi" value="07:58" min="00:00" max="08:59" required />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label>Target Pulang (Sore)</label>
              <input type="time" id="targetSore" value="23:58" min="17:00" max="23:59" required />
            </div>
            <div class="form-group form-group-full-sm" style="margin-bottom: 0;">
              <label>Tetap Absen Saat WFO</label>
              <select id="absenWfo">
                <option value="1">Ya, Pakai Target</option>
                <option value="0">Tidak Perlu</option>
              </select>
            </div>
          </div>

          <label>Pilih Lokasi Absen (Peta [OpenStreetMap] & Pencarian GeoLoc [AwsLocation])</label>
          <button type="button" class="btn-locate" onclick="getUserLocation()">🎯 Gunakan Lokasi Saat Ini (GPS)</button>

          <div class="search-container">
            <input type="text" id="searchBox" placeholder="Ketik nama jalan atau toko ..." />
            <button type="button" onclick="searchAddress()">🔍 Cari</button>
          </div>

          <div id="map-osm"></div>

          <div class="form-row">
            <div class="form-group" style="margin-bottom: 0;">
              <label>Latitude (Y)</label>
              <input type="text" id="latitude" required />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label>Longitude (X)</label>
              <input type="text" id="longitude" required />
            </div>
          </div>

          <button type="submit">💾 Simpan Data Akun</button>
          <button id="btnForceOfficeCheckin" type="button" onclick="forceOfficeCheckin()" style="background: purple;">
            🏢 Paksa Absen Di Kantor Sekarang
          </button>
        </form>

        <hr style="border-color: #40444b; margin: 15px 0 15px 0;" />

        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <h3 style="margin: 0;">
            📜 Live Log Absensi
          </h3>
          <button type="button" id="btnNotif" onclick="requestNotifPermission()" style="width: auto; padding: 6px 12px; font-size: 12px; background: #3ba55c; margin-top: 0;">
            🔔 Aktifkan Notifikasi
          </button>
        </div>

        <div id="logBox" style="background: #18191c; padding: 15px; border-radius: 8px; height: 128px; overflow-y: auto; font-family: monospace; font-size: 13px; color: #a3a6aa; white-space: pre-wrap; border: 1px solid #202225;">
          Mohon menunggu ...
        </div>

        <hr style="border-color: #40444b; margin: 15px 0 15px 0;" />

        <h5 style="text-align: center; margin-top: 20px;">
          <a href="https://discord.gg/aHCeSAaXTC" style="text-decoration: none; cursor: pointer; color: whitesmoke;">
            Butuh Lihat Log Absensi (Detail) Lainnya ? https://discord.gg/aHCeSAaXTC !
          </a>
        </h5>

        <h5 style="text-align: center;">
          <a href="https://www.fanshare.id" style="text-decoration: none; cursor: pointer; color: whitesmoke;">
            Butuh Tempat File Sharing ? https://www.fanshare.id !
          </a>
        </h5>

        <h5 style="text-align: center;">
          <a href="https://www.fansub.id" style="text-decoration: none; cursor: pointer; color: whitesmoke;">
            Butuh Database Anime / Drama ? https://www.fansub.id !
          </a>
        </h5>
      </div>

      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

      <script>
        let currentLat = -6.1105416;
        let currentLon = 106.7393686;

        let osmMap, osmMarker;

        let reverseGeocodeReqId = 0;

        async function setLocation(lat, lon, fetchAddress = true, updateInputs = true) {
          const reqId = ++reverseGeocodeReqId;
          currentLat = parseFloat(lat);
          currentLon = parseFloat(lon);

          if (isNaN(currentLat) || isNaN(currentLon)) {
            return;
          }

          if (updateInputs) {
            document.getElementById('latitude').value = currentLat.toFixed(7);
            document.getElementById('longitude').value = currentLon.toFixed(7);
          }

          if(osmMap && osmMarker) {
            osmMarker.setLatLng([currentLat, currentLon]);
            osmMap.setView([currentLat, currentLon], 16);
          }

          if (fetchAddress) {
            document.getElementById('searchBox').value = 'Mencari alamat...';
            try {
              const res = await fetch(\`/api/reverse-geocode?lat=\${currentLat}&lon=\${currentLon}\`);
              if (reqId !== reverseGeocodeReqId) {
                return;
              }
              const data = await res.json();
              if (reqId !== reverseGeocodeReqId) {
                return;
              }
              if (data.address) {
                document.getElementById('searchBox').value = data.address;
              }
              else {
                document.getElementById('searchBox').value = 'Alamat tidak ditemukan';
              }
            }
            catch (err) {
              if (reqId !== reverseGeocodeReqId) {
                return;
              }
              document.getElementById('searchBox').value = 'Gagal memuat alamat dari Server';
            }
          }
        }

        if (!window.__IRK_BLOCKED__ && !window.__IRK_IOS_INSTALL_GATE__) {
          osmMap = L.map('map-osm').setView([currentLat, currentLon], 16);
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(osmMap);
          osmMarker = L.marker([currentLat, currentLon], { draggable: true }).addTo(osmMap);

          osmMarker.on('dragend', function (e) {
              setLocation(e.target.getLatLng().lat, e.target.getLatLng().lng);
          });

          osmMap.on('click', function (e) {
              setLocation(e.latlng.lat, e.latlng.lng);
          });
        }

        let typeTimeout;

        document.getElementById('latitude').addEventListener('input', function(e) {
          const lat = parseFloat(e.target.value);
          const lon = parseFloat(document.getElementById('longitude').value);
          if(!isNaN(lat) && !isNaN(lon)) {
            setLocation(lat, lon, false, false);
            clearTimeout(typeTimeout);
            typeTimeout = setTimeout(() => {
              setLocation(lat, lon, true, false);
            }, 800);
          }
        });

        document.getElementById('longitude').addEventListener('input', function(e) {
          const lat = parseFloat(document.getElementById('latitude').value);
          const lon = parseFloat(e.target.value);
          if(!isNaN(lat) && !isNaN(lon)) {
            setLocation(lat, lon, false, false);
            clearTimeout(typeTimeout);
            typeTimeout = setTimeout(() => {
              setLocation(lat, lon, true, false);
            }, 800);
          }
        });

        function getUserLocation() {
          if (navigator.geolocation) {
            document.getElementById('searchBox').value = 'Menunggu GPS HP/Komputer...';
            navigator.geolocation.getCurrentPosition(
              function(position) {
                setLocation(position.coords.latitude, position.coords.longitude);
              },
              function(error) {
                alert('Gagal mendapatkan lokasi GPS.');
                document.getElementById('searchBox').value = '';
              },
              { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
            );
          }
        }

        async function searchAddress() {
          const query = document.getElementById('searchBox').value;
          if (!query) {
            return;
          }

          const btn = document.querySelector('.search-container button');
          btn.innerText = '⏳';

          try {
            // Tambahkan currentLat dan currentLon ke URL param
            const res = await fetch(\`/api/search-address?q=\${encodeURIComponent(query)}&lat=\${currentLat}&lon=\${currentLon}\`);
            const data = await res.json();
            if (data.lat != null && data.lon != null) {
              setLocation(data.lat, data.lon, false);
              document.getElementById('searchBox').value = data.address;
            }
            else {
              alert(data.error || 'Alamat tidak ditemukan di sistem AwsLocation.');
            }
          }
          catch (err) {
            alert('Gagal menghubungi server pencarian.');
          }
          btn.innerText = '🔍 Cari';
        }

        window.onload = async function() {
          if (window.__IRK_BLOCKED__ || window.__IRK_IOS_INSTALL_GATE__) {
            return;
          }

          const urlParams = new URLSearchParams(window.location.search);
          const urlNik = urlParams.get('nik');
          const savedNik = localStorage.getItem('irk_saved_nik');
          const savedPassword = localStorage.getItem('irk_saved_password');

          if (urlNik) {
            document.getElementById('nik').value = urlNik;
            if (savedPassword && savedNik === urlNik) {
              document.getElementById('password').value = savedPassword;
            }
          }
          else {
            if (savedNik) {
              document.getElementById('nik').value = savedNik;
            }
            if (savedPassword) {
              document.getElementById('password').value = savedPassword;
            }
          }

          checkPushStatus();
          document.getElementById('nik').addEventListener('input', checkPushStatus);

          let isAccountLocationLoaded = false;
          const currentNik = document.getElementById('nik').value;
          const currentPassword = document.getElementById('password').value;

          if (currentNik && currentPassword) {
            try {
              const res = await fetch('/api/account/load', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nik: currentNik, password: currentPassword })
              });
              const result = await res.json();

              if (res.ok && result.success && result.data) {
                if (result.data.targetPagi) {
                  document.getElementById('targetPagi').value = result.data.targetPagi;
                }
                if (result.data.targetSore) {
                  document.getElementById('targetSore').value = result.data.targetSore;
                }
                document.getElementById('absenWfo').value = result.data.absenWfo ? '1' : '0';

                if (
                  result.data.latitude != null &&
                  result.data.longitude != null &&
                  !isNaN(parseFloat(result.data.latitude)) &&
                  !isNaN(parseFloat(result.data.longitude))
                ) {
                  setLocation(result.data.latitude, result.data.longitude);
                  isAccountLocationLoaded = true;
                }
              }
            }
            catch (err) {
              console.error('Gagal memuat data akun:', err);
            }
          }

          if (!isAccountLocationLoaded) {
            setLocation(currentLat, currentLon);
          }
        };

        document.getElementById('irkForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const submitBtn = e.target.querySelector('button[type="submit"]');
          const originalText = submitBtn ? submitBtn.innerText : '';
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerText = '⏳ Menyimpan ...';
          }

          try {
            const nikVal = document.getElementById('nik').value;
            const passVal = document.getElementById('password').value;
            const payload = {
              nik: nikVal,
              password: passVal,
              targetPagi: document.getElementById('targetPagi').value,
              targetSore: document.getElementById('targetSore').value,
              latitude: document.getElementById('latitude').value,
              longitude: document.getElementById('longitude').value,
              absenWfo: document.getElementById('absenWfo').value
            };
            const response = await fetch('/api/account', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            const result = await response.json();

            if (response.ok && result.success) {
              localStorage.setItem('irk_saved_nik', nikVal);
              localStorage.setItem('irk_saved_password', passVal);
              checkPushStatus();
              const mauNotif = confirm('🔔 Mau aktifkan Notifikasi untuk NIK ini?\\n\\n' + (result.message || 'Data berhasil disimpan!'));
              if (mauNotif) {
                requestNotifPermission();
              }
            }
            else {
              alert('❌ Gagal menyimpan data:\\n\\n' + (result.error || result.message || 'Terjadi kesalahan.'));
            }
          }
          catch (err) {
            console.error('Gagal menyimpan akun:', err);
            alert('❌ Gagal menghubungi server.');
          }
          finally {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerText = originalText;
            }
          }
        });

        let lastLogCount = 0;

        function urlB64ToUint8Array(base64String) {
          const padding = '='.repeat((4 - base64String.length % 4) % 4);
          const base64 = (base64String + padding).replace(/\\-/g, '+').replace(/_/g, '/');
          const rawData = window.atob(base64);
          const outputArray = new Uint8Array(rawData.length);

          for (let i = 0; i < rawData.length; ++i) {
            outputArray[i] = rawData.charCodeAt(i);
          }

          return outputArray;
        }

        async function checkPushStatus() {
          const btn = document.getElementById('btnNotif');
          const inputNik = document.getElementById('nik').value;
          const registeredNik = localStorage.getItem('irk_registered_nik');

          if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            return; // Browser gak support, biarkan saja
          }

          try {
            // Gunakan getRegistration() supaya tidak nge-hang kalau belum pernah install
            const registration = await navigator.serviceWorker.getRegistration();

            let subscription = null;
            if (registration) {
              subscription = await registration.pushManager.getSubscription();
            }

            if (subscription) {
              if (inputNik === registeredNik) {
                // Sesuai: Terdaftar untuk NIK ini
                btn.innerText = '🔔 Push Notif Aktif!';
                btn.style.background = '#4f545c'; // Abu-abu
              }
              else {
                // Tidak Sesuai: Terdaftar tapi untuk NIK lain (atau kolom NIK kosong)
                btn.innerText = '⚠️ Notif NIK Lain Aktif';
                btn.style.background = '#faa61a'; // Oranye
              }
            }
            else {
              // Belum terdaftar push sama sekali
              btn.innerText = '🔔 Aktifkan Notifikasi';
              btn.style.background = '#3ba55c'; // Hijau
            }
          }
          catch (err) {
            console.error('Gagal cek status push:', err);
          }
        }

        async function requestNotifPermission() {
          const nik = document.getElementById('nik').value;
          const password = document.getElementById('password').value;
          if (!nik || !password) {
            return alert('Silahkan ketik NIK dan password kamu dulu di form atas!');
          }

          localStorage.setItem('irk_saved_nik', nik);
          localStorage.setItem('irk_saved_password', password);

          if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
            if (isIOS) {
              return alert('Untuk pengguna iPhone/iPad:\\n\\n1. Tekan tombol Share (Bagikan) di bawah.\\n2. Pilih "Tambah ke Layar Utama" (Add to Home Screen).\\n3. Buka web ini dari icon di layar utama, lalu aktifkan notifikasi dari sana.');
            }
            else {
              return alert('Browser kamu tidak mendukung Web Push Notification. Harap gunakan Chrome / Edge / Firefox terbaru.');
            }
          }

          const permission = await Notification.requestPermission();
          if (permission !== 'granted') {
            return alert('Izin notifikasi ditolak oleh browser.');
          }

          try {
            document.getElementById('btnNotif').innerText = '⏳ Sedang Menghubungkan ...';
            const register = await navigator.serviceWorker.register('/sw.js');

            const response = await fetch('/api/vapidPublicKey');
            const vapidData = await response.json();

            const subscription = await register.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlB64ToUint8Array(vapidData.publicKey)
            });

            const subRes = await fetch('/api/subscribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nik: nik, password: password, subscription: subscription })
            });

            const subData = await subRes.json();

            if (subData.success) {
              alert('Mantap! Web Push berhasil diaktifkan. Kamu sekarang bisa close tab ini dan notifikasi akan tetap masuk.');
              document.getElementById('btnNotif').innerText = '🔔 Push Notif Aktif!';
              document.getElementById('btnNotif').style.background = '#4f545c';
              localStorage.setItem('irk_registered_nik', nik);
              checkPushStatus();
            }
            else {
              alert('Error: ' + subData.error);
              document.getElementById('btnNotif').innerText = '🔔 Aktifkan Notifikasi';
            }
          }
          catch (err) {
            console.error(err);
            alert('Gagal mengaktifkan notifikasi.');
          }
        }

        function escapeHtml(str) {
          return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        }

        async function fetchLogs() {
          try {
            const res = await fetch('/api/logs');
            const logs = await res.json();
            if (!res.ok || !Array.isArray(logs)) {
              return;
            }

            const logBox = document.getElementById('logBox');

            if (logs.length === 0) {
              logBox.innerHTML = '<i>Belum ada aktivitas ...</i>';
              return;
            }

            let htmlStr = '';
            logs.forEach(l => {
              const msg = escapeHtml(String(l.message || '').replace(/<@[0-9]+>/g, '[@DiscordUser]'));
              const timeStr = escapeHtml(l.time || '');
              htmlStr += '<div style="margin-bottom: 8px;">' +
                '<span style="color: #5865F2;">[' + timeStr + ']</span> ' +
                '<span style="color: #dcddde;">' + msg + '</span>' +
                '</div>';
            });

            const isScrolledToBottom = logBox.scrollHeight - logBox.clientHeight <= logBox.scrollTop + 10;
            logBox.innerHTML = htmlStr;
            if (isScrolledToBottom) {
              logBox.scrollTop = logBox.scrollHeight;
            }
          }
          catch (err) {
            console.error('Gagal load log:', err);
          }
        }

        async function forceOfficeCheckin() {
          const nik = document.getElementById('nik').value;
          const password = document.getElementById('password').value;
          if (!nik || !password) {
            return alert('Silahkan ketik NIK dan password kamu dulu di form atas!');
          }
          const btn = document.getElementById('btnForceOfficeCheckin');
          const originalText = btn.innerText;
          try {
            btn.innerText = '⏳ Mohon Menunggu ...';
            btn.disabled = true;
            const res = await fetch('/api/force-office-checkin', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nik: nik, password: password })
            });
            const data = await res.json();
            if (data.success) {
              alert('Berhasil memaksa absen di kantor!');
            }
            else {
              alert('Gagal: ' + (data.error || 'Tidak diketahui'));
            }
          }
          catch (err) {
            console.error('Gagal memaksa absen di kantor:', err);
            alert('Gagal memaksa absen di kantor.');
          }
          finally {
            btn.disabled = false;
            btn.innerText = originalText;
          }
        }

        if (!window.__IRK_BLOCKED__ && !window.__IRK_IOS_INSTALL_GATE__) {
          fetchLogs();
          setInterval(fetchLogs, 10000);
        }
        else if (window.__IRK_IOS_NEEDS_UPDATE__) {
          const desc = document.getElementById('iosInstallGateDesc');
          const steps = document.getElementById('iosInstallGateSteps');
          if (desc) {
            desc.innerText = 'Perangkat iOS kamu belum mendukung Web Push Notification. Silahkan update ke iOS 16.4 atau lebih baru lalu buka ulang dari Layar Utama.';
          }
          if (steps) {
            steps.style.display = 'none';
          }
        }
      </script>
    </body>
    </html>
  `;
  res.code(200).header('Content-Type', 'text/html').send(html);
});

client.on('ready', async () => {
  console.log(`[✨ User Logged In] ${client.user.username}#${client.user.discriminator}`);
  console.log(`[🎉 Discord API & Token] ${version} :: ${client.token}`);
});

client.on('message', async message => {
  try {

    // Logging Message
    if (jsonData.logging) {
      const guildDmChannelName = message.guild ? `[${message.guild.name}] [${message.channel.name}]` : '💌 DM';
      console.log(`${guildDmChannelName} [${message.author.username}#${message.author.discriminator}] ${message.content}`);
    }

    // Test Ping
    if (
      message?.content && (
        message.content == `<@${client.user.id}> ping` ||
        message.content == `<@!${client.user.id}> ping`
      )
    ) {
      const latency = new Date().getTime() - new Date(message.createdTimestamp).getTime();
      await message.channel.send(`<@${message.author.id}> Pong ${latency} ms late!`);
    }

    // Self Bot Area
    else if (message?.content && message.author.id === client.user.id) {

      if (message.content.startsWith(`<@${client.user.id}>`)) {
        message.content = message.content.slice(`<@${client.user.id}>`.length).trim();
      }
      else if (message.content.startsWith(`<@!${client.user.id}>`)) {
        message.content = message.content.slice(`<@!${client.user.id}>`.length).trim();
      }

      // Change Bot Logging
      if (message.content.startsWith('log')) {
        const { config } = await updateConfig(cfg => {
          cfg.logging = !cfg.logging;
        });
        jsonData = config;
        await message.channel.send(`Logging :: ${jsonData.logging}`);
      }

      // Change Bot Discriminator
      else if (message.content.startsWith('change-discrim ')) {
        const currentDiscrim = client.user.discriminator;
        const check = /^(\d)(?!\1+$)\d{11}$/;
        const targetDiscrim = message.content.split(' ')[1];
        if (!(
          currentDiscrim.startsWith('000') ||
          currentDiscrim.endsWith('000') ||
          currentDiscrim == targetDiscrim ||
          check.test(currentDiscrim)
        )) {
          const guilds = client.guilds.array();
          for (let guild of guilds) {
            console.log(`[+] Guild ${guild.id}`);
            try {
              guild = await (await guild.fetch()).fetchMembers();
              const members = guild.members.array();
              for (const member of members) {
                console.log(`    [-] ${member.user.username}#${member.user.discriminator}`);
                if (
                  member.user.discriminator == currentDiscrim &&
                  member.user.username !== client.user.username
                ) {
                  console.log(`[=] ${member.user.username}#${member.user.discriminator}`);
                  client.user.setUsername(member.user.username);
                  break;
                }
              }
              if (currentDiscrim != client.user.discriminator) {
                await message.channel.send(`[🎶 New Id] ${client.user.username}#${client.user.discriminator}`);
                break;
              }
            }
            catch (err) {
              await message.channel.send(err.toString());
            }
          };
        }
      }

      // Add Emoji List For Ping
      else if (message.content.startsWith('ping ')) {
        const emojiToAdd = message.content.slice(5).trim().split(' ').filter(Boolean);
        const { config } = await updateConfig(cfg => {
          if (!Array.isArray(cfg.ping)) {
            cfg.ping = [];
          }
          for (const emoji of emojiToAdd) {
            if (!cfg.ping.includes(emoji)) {
              cfg.ping.push(emoji);
            }
          }
          emojiPing.splice(0, emojiPing.length, ...cfg.ping);
        });
        jsonData = config;

        await message.channel.send(`Totals :: ${emojiPing.join('')}`);
      }

      // Upload A Files
      else if (message.content.startsWith('ddl ')) {
        const ddlToUpload = message.content.slice(4).trim();
        if (ddlToUpload) {
          await message.channel.send(`<@${message.author.id}>`, { files: [ddlToUpload] });
        }
      }

      // Example :: Use `!quote <discord_msg_url> <ReplayMsgThat CanAlsoHave SpaceCharacter AndThisIsNotRequired>`
      // !quote https://discord.com/channels/281068107974443009/281068107974443009/767639372023201792 Reply Message Text Here
      else if (message.content.startsWith('quote ')) {
        let captureRegex = null;
        if (message.content.startsWith('quote https://discordapp.com')) {
          captureRegex = /quote (https:\/\/discordapp.com\/channels\/([0-9]+)\/([0-9]+)\/([0-9]+))(.*$)/gi;
        }
        else if (message.content.startsWith('quote https://discord.com')) {
          captureRegex = /quote (https:\/\/discord.com\/channels\/([0-9]+)\/([0-9]+)\/([0-9]+))(.*$)/gi;
        }
        const captureResult = captureRegex.exec(message.content);
        const [rawInput, quotedMessageUrl, serverId, channelId, messageId, textReply] = captureResult;
        if (rawInput && quotedMessageUrl && serverId && channelId && messageId) {
          const quotedServer = await client.guilds.get(serverId);
          const quotedChannel = await quotedServer.channels.get(channelId);
          const textChannel = new TextChannel(quotedServer, quotedChannel);
          const quotedMessage = await textChannel.fetchMessage(messageId);
          // const messageEmbed = new RichEmbed();
          // messageEmbed.setColor(quotedMessage.member?.displayColor || 'WHITE');
          // messageEmbed.setAuthor(
          //   `${quotedMessage.author.username}#${quotedMessage.author.discriminator}`,
          //   quotedMessage.author.avatarURL,
          //   quotedMessageUrl
          // );
          // messageEmbed.setDescription(quotedMessage.content);
          const site_name = `#${quotedMessage.channel.name} @ ${quotedMessage.channel.guild.name} ~ ${new Date(quotedMessage.createdTimestamp).toUTCString()}`;
          const site_url = quotedMessageUrl;
          const title = ' ';
          const descriptions = quotedMessage.content;
          let author_name = quotedMessage.author.username;
          if (Number(quotedMessage.author.discriminator)) {
            author_name += `#${quotedMessage.author.discriminator}`;
          }
          const author_url = `https://discord.com/users/${quotedMessage.author.id}`;
          let width = '1920';
          let height = '1080';
          let image_url = ' ';
          let video_url = ' ';
          let mime = ' ';
          const icon_url = quotedMessage.author.avatarURL;
          if (quotedMessage.attachments) {
            const attachment = quotedMessage.attachments.entries().next().value;
            if (attachment) {
              const [_, attachmentContent] = attachment;
              width = attachmentContent.width;
              height = attachmentContent.height;
              if (height && width) {
                // messageEmbed.setImage(attachmentContent.url);
                let url = new URL(attachmentContent.url).toString();
                if (url.endsWith('&') || url.endsWith('/') || url.endsWith('?')) {
                  url = url.substring(0, url.length - 1);
                }
                const res = await fetch(url, { method: 'HEAD' });
                mime = res.headers.get('Content-Type');
                if (mime.startsWith('image/')) {
                  image_url = url;
                }
                else if (mime.startsWith('video/')) {
                  video_url = url;
                }
                // else {
                //   const totalFileSize = attachmentContent.filesize.toString().replace(/\B(?<!\.\d*)(?=(\d{3})+(?!\d))/g, ',');
                //   messageEmbed.addField(
                //     attachmentContent.filename,
                //     `File Size :: ${totalFileSize} Bytes`
                //   );
              }
            }
          }
          // messageEmbed.setTimestamp(quotedMessage.createdTimestamp);
          // messageEmbed.setFooter(`#${quotedMessage.channel.name} @ ${quotedMessage.channel.guild.name}`);
          // await message.channel.send(textReply, messageEmbed);
          let urlParam = ``;
          urlParam += `site_name=${encodeURIComponent(site_name)}`;
          urlParam += `&site_url=${encodeURIComponent(site_url)}`;
          urlParam += `&author_name=${encodeURIComponent(author_name)}`;
          urlParam += `&author_url=${encodeURIComponent(author_url)}`;
          urlParam += `&width=${encodeURIComponent(width)}`;
          urlParam += `&height=${encodeURIComponent(height)}`;
          urlParam += `&image_url=${encodeURIComponent(image_url)}`;
          urlParam += `&video_url=${encodeURIComponent(video_url)}`;
          urlParam += `&mime=${encodeURIComponent(mime)}`;
          urlParam += `&icon_url=${encodeURIComponent(icon_url)}`;
          urlParam += `&title=${encodeURIComponent(title)}`;
          urlParam += `&descriptions=${encodeURIComponent(descriptions)}`;
          await message.channel.send(`${textReply} [⁖↓](${current_domain}/?${urlParam})`);
        }
        await message.delete();
      }

      // TODO :: You Can Add Other Self Bot Command Here

    }

    // Auto Reply If Someone Tag Me With Sticker / Emoji Ping Angry
    else if (
      message?.content && (
        message.content.includes(`<@${client.user.id}>`) ||
        message.content.includes(`<@!${client.user.id}>`)
      ) && message.author.id !== client.user.id
    ) {

      if (message.content.startsWith(`<@${client.user.id}>`)) {
        message.content = message.content.slice(`<@${client.user.id}>`.length).trim();
      }
      else if (message.content.startsWith(`<@!${client.user.id}>`)) {
        message.content = message.content.slice(`<@!${client.user.id}>`.length).trim();
      }

      if (message.content.startsWith('irk ')) {
        if (message.guild?.id === jsonData.irk.guildId) {
          await message.delete();
        }

        const msgData = message.content.slice(4).trim().split(' ').filter(d => d);
        if (msgData.length === 1 && msgData[0].toLowerCase() === 'clear') {
          await clearLogs();
          await message.channel.send(`<@${message.author.id}> Logs IRK berhasil di-clear!`);
        }
        else {
          const result = await addEditIrk(message.author.id, msgData);
          await message.channel.send(result);
        }
      }
      else if (message.content.startsWith('loc ')) {
        const urlCoord = message.content.slice(4).trim();
        const result = await infoCoordAddr(urlCoord);
        await message.channel.send(`<@${message.author.id}>\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\``);
      }

      // You Tagged ~
      else {
        await message.channel.send(emojiPing[Math.floor(Math.random() * emojiPing.length)]);
      }
    }

    // TODO :: You Can Add Other Public Bot Command Here

  }
  catch (err) {
    await message.channel.send(err.toString());
  }
});

async function start() {
  try {
    await client.login(DISCORD_LOGIN_TOKEN);
    await server.listen({ host: '0.0.0.0', port: process.env['PORT'] || 3001 }, (err, addr) => {
      if (err) {
        start();
        console.error(err);
      }
      else {
        startCron(client);
        console.log(`[🌐 Server Listen] ${addr}`);
      }
    });
  }
  catch (err) {
    console.error(err);
    DISCORD_LOGIN_TOKEN = null;
    rl.question('[🏹 Input User Token] ', (token) => {
      DISCORD_LOGIN_TOKEN = token;
      start();
    });
  }
}

start();
