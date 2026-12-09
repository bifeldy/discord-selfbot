const NON_MOBILE_REDIRECT_URL = 'https://www.fanshare.id';

const DISALLOWED_DEVICE_UA_REGEX = /iPad|Tablet|PlayBook|Silk|Kindle|Windows NT|Macintosh|CrOS/i;
const IPHONE_UA_REGEX = /iPhone|iPod/i;
const THIRD_PARTY_IOS_UA_REGEX = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|FBAN|FBAV|Instagram|Line\/|Discord|WhatsApp|DuckDuckGo|YaBrowser|UCBrowser|Brave|Vivaldi|Puffin|Focus|Klar|MicroMessenger|Twitter|Snapchat/i;
const LEGACY_PHONE_UA_REGEX = /Windows Phone|IEMobile|Opera Mini|BlackBerry|BB10|webOS/i;

/**
 * Checks whether an HTTP request originates from an allowed mobile phone browser
 * (any Android phone browser, iPhone Safari tab or standalone PWA, or legacy mobile phone).
 * Rejects desktops, tablets/iPads, and third-party/in-app iOS browsers.
 */
function isAllowedMobileClient(req) {
  const headers = req?.headers || {};
  const ua = String(headers['user-agent'] || '');

  if (!ua.trim()) {
    return false;
  }

  if (DISALLOWED_DEVICE_UA_REGEX.test(ua)) {
    return false;
  }

  const chMobile = String(headers['sec-ch-ua-mobile'] || '').trim();
  if (chMobile === '?0') {
    return false;
  }

  const chPlatformRaw = String(headers['sec-ch-ua-platform'] || '').trim();
  const chPlatform = chPlatformRaw.replace(/^"|"$/g, '').trim();
  if (chPlatform && !/^(Android|iOS)$/i.test(chPlatform)) {
    return false;
  }

  if (/Android/i.test(ua) && /Mobile/i.test(ua)) {
    return true;
  }

  if (IPHONE_UA_REGEX.test(ua)) {
    if (THIRD_PARTY_IOS_UA_REGEX.test(ua)) {
      return false;
    }

    const isAppleWebKitMobile = /AppleWebKit/i.test(ua) && /Mobile\//i.test(ua);
    if (!isAppleWebKitMobile) {
      return false;
    }

    const isIosSafariTab = /Safari\//i.test(ua) && /Version\//i.test(ua);
    const isIosStandalonePwa = !/Safari\//i.test(ua);
    return isIosSafariTab || isIosStandalonePwa;
  }

  if (LEGACY_PHONE_UA_REGEX.test(ua)) {
    return true;
  }

  return false;
}

module.exports = {
  NON_MOBILE_REDIRECT_URL,
  isAllowedMobileClient
};
