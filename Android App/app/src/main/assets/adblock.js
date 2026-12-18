/*
 * Animora in-page ad / pop-up shield.
 * Injected at document start into every frame (top page + player iframes) while the filter is on.
 * Placeholders __TRUSTED_HOSTS__ and __AD_HOSTS__ are replaced by the app with JSON arrays.
 * This script exposes nothing to the page and talks to nothing outside the WebView.
 */
(function () {
  'use strict';
  if (window.__animoraShield) return;
  try { Object.defineProperty(window, '__animoraShield', { value: true }); } catch (e) { return; }

  var TRUSTED = __TRUSTED_HOSTS__;
  var ADS = __AD_HOSTS__;

  function hostMatch(host, list) {
    host = (host || '').toLowerCase().replace(/\.$/, '');
    while (host) {
      if (list.indexOf(host) !== -1) return true;
      var i = host.indexOf('.');
      if (i < 0) return false;
      host = host.slice(i + 1);
    }
    return false;
  }
  function hostOf(url) {
    try { return new URL(url, location.href).hostname; } catch (e) { return ''; }
  }
  function isWeb(url) {
    try { var p = new URL(url, location.href).protocol; return p === 'http:' || p === 'https:'; }
    catch (e) { return false; }
  }
  function isTrusted(url) { return hostMatch(hostOf(url), TRUSTED); }
  function isAd(url) { return isWeb(url) && hostMatch(hostOf(url), ADS); }
  // Anything that would leave the site in a new context is treated as a pop-up.
  function isForeignPopup(url) { return isWeb(url) && !isTrusted(url); }

  // 1. window.open: only the site's own pages may open. Everything else is swallowed.
  var realOpen = window.open;
  window.open = function (url) {
    if (url && isWeb(url) && isTrusted(url)) return realOpen.apply(window, arguments);
    return null;
  };

  // 2. Synthetic anchor clicks (the classic pop-under trick: create <a target=_blank>, .click()).
  var realClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.href || '';
    if (isAd(href) || (isForeignPopup(href) && /^_(blank|top|parent)$/i.test(this.target || ''))) return;
    return realClick.apply(this, arguments);
  };

  // 3. Real clicks on anchors that point to known ad hosts (click-jacking links).
  function onClick(e) {
    var el = e.target;
    while (el && el.nodeType === 1 && el.tagName !== 'A') el = el.parentElement;
    if (el && el.tagName === 'A' && el.href && isAd(el.href)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);

  // 4. Cosmetic filter: hide well-known & sticky/banner ad containers so no empty gaps / overlays remain.
  var css = [
    'ins.adsbygoogle', '.adsbygoogle', '[data-adsbygoogle-status]', '[data-ad-slot]', '[data-ad-client]',
    '[id^="google_ads_"]', '[id^="div-gpt-ad"]', '[id^="aswift_"]', 'iframe[id^="google_ads_iframe"]',
    '.advertisement', '.ad-banner', '.ad-container', '.ads-container', '.adsbox', '.ad-slot',
    '.sponsored-banner', 'a[href*="doubleclick.net"]', 'a[href*="googleadservices.com"]',
    '[class*="sticky-ad"]', '[id*="sticky-ad"]', '[class*="sticky_ad"]', '[id*="sticky_ad"]',
    '[class*="ad-overlay"]', '[id*="ad-overlay"]', '[class*="banner-ad"]', '[id*="banner-ad"]',
    '[class*="banner_ad"]', '[id*="banner_ad"]', '[class*="ad-wrapper"]', '[id*="ad-wrapper"]',
    '[class*="exo-"]', '[id*="exo_"]', '.adsbyexo', '[data-banner-id]', '[data-zone-id]',
    'div[style*="z-index: 2147483647"]:not(#videoFrameWrap):not(#watchView)',
    'div[style*="z-index:2147483647"]:not(#videoFrameWrap):not(#watchView)'
  ].join(',') + '{display:none!important;visibility:hidden!important;height:0!important;min-height:0!important;pointer-events:none!important;}';
  function addStyle() {
    try {
      var s = document.createElement('style');
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {}
  }
  addStyle();

  // 5. DOM sweep: drop frames / scripts / images / sticky banners / click-catchers.
  var inPlayerFrame = (function () {
    try { return window.self !== window.top && !isTrusted(location.href); } catch (e) { return true; }
  })();

  function hasVideoDescendant(el) {
    try {
      if (!el || !el.querySelector) return false;
      if (el.tagName === 'VIDEO' || el.tagName === 'AUDIO') return true;
      return Boolean(el.querySelector('video, audio, .jwplayer, .plyr, .video-js, .art-video-player, .dplayer'));
    } catch (e) { return false; }
  }

  function isStickyOrBannerOverlay(el) {
    if (!inPlayerFrame || !el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'VIDEO' || tag === 'AUDIO' || tag === 'BODY' || tag === 'HTML') return false;
    if (hasVideoDescendant(el)) return false;
    var cls = (typeof el.className === 'string' ? el.className : '') + ' ' + (el.id || '');
    if (/(control|play|pause|seek|volume|fullscreen|quality|caption|subtitle|player-ui)/i.test(cls)) return false;

    try {
      var st = window.getComputedStyle(el);
      var pos = st.position;
      var z = parseInt(st.zIndex, 10) || 0;
      if (pos === 'fixed' || pos === 'sticky' || (pos === 'absolute' && z >= 999)) {
        var r = el.getBoundingClientRect();
        var hasAdLink = Boolean(el.querySelector('a[target="_blank"], a[href^="http"], iframe, img[src^="http"]'));
        var isBannerSize = (r.height > 20 && r.height <= 180 && r.width >= 160);
        if (hasAdLink || isBannerSize || /(ad|banner|sticky|promo|sponsor|pop|float)/i.test(cls)) {
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function sweepNode(n) {
    if (!n || n.nodeType !== 1) return;
    var tag = n.tagName;
    if (tag === 'IFRAME' || tag === 'SCRIPT' || tag === 'IMG' || tag === 'EMBED' || tag === 'OBJECT') {
      var src = n.src || n.getAttribute('data') || '';
      if (src && isAd(src)) { n.remove(); return; }
      if (inPlayerFrame && tag === 'IFRAME' && src && isForeignPopup(src)) {
        var fr = n.getBoundingClientRect();
        if (fr.height <= 180 || (fr.width === 300 && fr.height === 250) || /(ad|banner|promo|track|pop)/i.test(src)) {
          n.remove();
          return;
        }
      }
    } else if (tag === 'A') {
      if (n.href && isForeignPopup(n.href)) {
        var r = n.getBoundingClientRect();
        var vw = window.innerWidth || 1, vh = window.innerHeight || 1;
        if ((r.width >= vw * 0.65 && r.height >= vh * 0.65 && (n.textContent || '').trim() === '')
            || (inPlayerFrame && n.target === '_blank' && n.querySelector('img'))) {
          n.remove();
          return;
        }
      }
    } else if (isStickyOrBannerOverlay(n)) {
      n.remove();
      return;
    }
    if (n.children && n.children.length < 200) {
      for (var i = 0; i < n.children.length; i++) sweepNode(n.children[i]);
    }
  }

  function sweepPlayerOverlays() {
    if (!inPlayerFrame || !document.body) return;
    try {
      var candidates = document.body.querySelectorAll('div, section, aside, ins, a[target="_blank"], iframe');
      for (var i = 0; i < candidates.length && i < 150; i++) {
        sweepNode(candidates[i]);
      }
    } catch (e) {}
  }
  var pending = false;
  function schedule(nodes) {
    if (pending) return;
    pending = true;
    setTimeout(function () {
      pending = false;
      for (var i = 0; i < nodes.length; i++) sweepNode(nodes[i]);
    }, 120);
  }
  try {
    var mo = new MutationObserver(function (muts) {
      var nodes = [];
      for (var i = 0; i < muts.length; i++) {
        for (var j = 0; j < muts[i].addedNodes.length; j++) nodes.push(muts[i].addedNodes[j]);
      }
      if (nodes.length) { sweepNodes(nodes); }
    });
    function sweepNodes(nodes) {
      // immediate pass for frames/scripts so they are removed before they run where possible
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (n && n.nodeType === 1 && (n.tagName === 'IFRAME' || n.tagName === 'SCRIPT')) sweepNode(n);
      }
      schedule(nodes);
    }
    mo.observe(document.documentElement, { childList: true, subtree: true });
    if (inPlayerFrame) {
      setInterval(sweepPlayerOverlays, 600);
      if (document.readyState !== 'loading') sweepPlayerOverlays();
      else document.addEventListener('DOMContentLoaded', sweepPlayerOverlays);
    }
  } catch (e) {}
})();
