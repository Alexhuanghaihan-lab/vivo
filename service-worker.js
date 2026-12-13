/* ==========================================================================
   简记 · Service Worker
   负责：离线缓存（静态资源 + 页面壳）、Web Push 后台通知、通知点击跳转
   注意：Supabase 的跨域请求不会被本 Service Worker 接管。
   ========================================================================== */

var CACHE_VERSION = 'jianji-v6';
var CACHE_NAME = 'jianji-cache-' + CACHE_VERSION;

// 需要预缓存的静态资源（保证离线可用）
var PRECACHE = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png'
];

/* ---------- 安装：预缓存 ---------- */
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // 单个文件失败不影响整体安装
      return Promise.all(PRECACHE.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

/* ---------- 激活：清理旧缓存 ---------- */
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('jianji-cache-') === 0 && key !== CACHE_NAME) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* ---------- 请求拦截 ---------- */
self.addEventListener('fetch', function (event) {
  var req = event.request;

  // 只处理自身域名的 GET 请求，Supabase 等其他请求直接放行
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：优先网络，断网时回退到缓存的页面壳
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  // 其余同源静态资源：缓存优先 + 后台更新
  event.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return hit || new Response('', { status: 504, statusText: 'Offline' });
      });
      return hit || network;
    })
  );
});

/* ---------- 后台推送 ---------- */
self.addEventListener('push', function (event) {
  var payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { title: '笔记提醒', body: event.data ? event.data.text() : '你设置的提醒时间到了' };
  }

  var title = payload.title || '笔记提醒';
  var options = {
    body: payload.body || '你设置的提醒时间到了',
    tag: payload.tag || payload.id || 'jianji-reminder',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    renotify: true,
    requireInteraction: true,
    vibrate: [90, 50, 90],
    timestamp: payload.remind_at ? Date.parse(payload.remind_at) : Date.now(),
    data: {
      id: payload.id || '',
      url: payload.url || './index.html'
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

/* ---------- 通知点击：聚焦或打开应用 ---------- */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var data = event.notification.data || {};
  var target = new URL(data.url || './index.html', self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var client = list[i];
        if (client.url.indexOf(self.registration.scope) === 0 && 'focus' in client) {
          client.postMessage({ type: 'reminder-clicked', id: data.id || '' });
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return null;
    })
  );
});

/* ---------- 消息通道 ---------- */
self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'PING' && event.source) event.source.postMessage({ type: 'PONG' });
});
