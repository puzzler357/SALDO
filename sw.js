// ============================================
// GAS (Global Accounting System) - Service Worker v3.0
// Phase 3: Enhanced PWA with Offline-First Strategy
// ============================================

const VERSION = '3.0.0';
const CACHE_NAME = `gas-v${VERSION}`;
const CACHE_STATIC = `gas-static-v${VERSION}`;
const CACHE_DYNAMIC = `gas-dynamic-v${VERSION}`;
const CACHE_IMAGES = `gas-images-v${VERSION}`;

// Static assets to cache on install
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

// External resources
const EXTERNAL_RESOURCES = [
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Roboto+Mono:wght@400;500&display=swap',
  'https://fonts.gstatic.com/'
];

// Cache size limits
const CACHE_LIMITS = {
  [CACHE_DYNAMIC]: 50,
  [CACHE_IMAGES]: 30
};

// ============================================
// INSTALL EVENT - Cache Static Assets
// ============================================
self.addEventListener('install', event => {
  console.log(`[SW ${VERSION}] Installing...`);
  
  event.waitUntil(
    Promise.all([
      // Cache static app shell
      caches.open(CACHE_STATIC).then(cache => {
        console.log('[SW] Caching static assets');
        return cache.addAll(STATIC_ASSETS);
      }),
      // Cache external resources (fonts, etc.)
      caches.open(CACHE_DYNAMIC).then(cache => {
        console.log('[SW] Caching external resources');
        return cache.addAll(EXTERNAL_RESOURCES).catch(err => {
          console.warn('[SW] Failed to cache some external resources', err);
        });
      })
    ]).then(() => {
      console.log(`[SW ${VERSION}] Installation complete`);
      // Force activation immediately
      return self.skipWaiting();
    })
  );
});

// ============================================
// ACTIVATE EVENT - Clean Old Caches
// ============================================
self.addEventListener('activate', event => {
  console.log(`[SW ${VERSION}] Activating...`);
  
  event.waitUntil(
    Promise.all([
      // Clean up old caches
      caches.keys().then(cacheNames => {
        const validCaches = [CACHE_NAME, CACHE_STATIC, CACHE_DYNAMIC, CACHE_IMAGES];
        return Promise.all(
          cacheNames.map(cacheName => {
            if (!validCaches.includes(cacheName)) {
              console.log(`[SW] Deleting old cache: ${cacheName}`);
              return caches.delete(cacheName);
            }
          })
        );
      }),
      // Claim all clients immediately
      self.clients.claim()
    ]).then(() => {
      console.log(`[SW ${VERSION}] Activation complete`);
    })
  );
});

// ============================================
// FETCH EVENT - Advanced Caching Strategies
// ============================================
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Skip chrome-extension and other protocols
  if (!request.url.startsWith('http')) {
    return;
  }

  // Apply different caching strategies based on request type
  if (isStaticAsset(url)) {
    // Strategy: Cache First (for static assets)
    event.respondWith(cacheFirst(request, CACHE_STATIC));
  } else if (isImage(url)) {
    // Strategy: Cache First (for images)
    event.respondWith(cacheFirst(request, CACHE_IMAGES));
  } else if (isExternalResource(url)) {
    // Strategy: Stale While Revalidate (for external resources)
    event.respondWith(staleWhileRevalidate(request, CACHE_DYNAMIC));
  } else if (isAPIRequest(url)) {
    // Strategy: Network First (for API calls)
    event.respondWith(networkFirst(request, CACHE_DYNAMIC));
  } else {
    // Strategy: Network First with fallback (for everything else)
    event.respondWith(networkFirst(request, CACHE_DYNAMIC));
  }
});

// ============================================
// BACKGROUND SYNC - Offline Queue
// ============================================
self.addEventListener('sync', event => {
  console.log('[SW] Background sync event:', event.tag);
  
  if (event.tag === 'sync-queue') {
    event.waitUntil(syncQueue());
  }
});

// ============================================
// PUSH NOTIFICATIONS (Future Enhancement)
// ============================================
self.addEventListener('push', event => {
  console.log('[SW] Push notification received');
  
  const options = {
    body: event.data ? event.data.text() : 'New update available',
    icon: './icon-192.png',
    badge: './badge-72.png',
    vibrate: [200, 100, 200]
  };
  
  event.waitUntil(
    self.registration.showNotification('GAS Notification', options)
  );
});

// ============================================
// MESSAGE EVENT - Communication with App
// ============================================
self.addEventListener('message', event => {
  console.log('[SW] Message received:', event.data);
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CACHE_URLS') {
    event.waitUntil(
      caches.open(CACHE_DYNAMIC).then(cache => {
        return cache.addAll(event.data.urls);
      })
    );
  }
});

// ============================================
// CACHING STRATEGIES
// ============================================

/**
 * Cache First Strategy
 * Try cache first, fallback to network
 * Best for: Static assets, images
 */
async function cacheFirst(request, cacheName) {
  try {
    const cache = await caches.open(cacheName);
    const cachedResponse = await cache.match(request);
    
    if (cachedResponse) {
      return cachedResponse;
    }
    
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse && networkResponse.status === 200) {
      cache.put(request, networkResponse.clone());
      trimCache(cacheName);
    }
    
    return networkResponse;
  } catch (error) {
    console.error('[SW] Cache First failed:', error);
    
    // Return offline fallback if available
    return caches.match('./offline.html') || new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable'
    });
  }
}

/**
 * Network First Strategy
 * Try network first, fallback to cache
 * Best for: API calls, dynamic content
 */
async function networkFirst(request, cacheName) {
  try {
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse && networkResponse.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, networkResponse.clone());
      trimCache(cacheName);
    }
    
    return networkResponse;
  } catch (error) {
    console.log('[SW] Network failed, trying cache:', request.url);
    
    const cache = await caches.open(cacheName);
    const cachedResponse = await cache.match(request);
    
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // No cache match - return offline response
    return new Response(JSON.stringify({
      error: 'Offline',
      message: 'No network connection and no cached data available'
    }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Stale While Revalidate Strategy
 * Return cache immediately, update cache in background
 * Best for: External resources, fonts
 */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cachedResponse = await cache.match(request);
  
  const fetchPromise = fetch(request).then(networkResponse => {
    if (networkResponse && networkResponse.status === 200) {
      cache.put(request, networkResponse.clone());
      trimCache(cacheName);
    }
    return networkResponse;
  }).catch(error => {
    console.warn('[SW] Network fetch failed:', error);
    return cachedResponse;
  });
  
  return cachedResponse || fetchPromise;
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function isStaticAsset(url) {
  const staticExtensions = ['.html', '.css', '.js', '.json', '.woff2', '.woff', '.ttf'];
  return staticExtensions.some(ext => url.pathname.endsWith(ext));
}

function isImage(url) {
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.ico'];
  return imageExtensions.some(ext => url.pathname.endsWith(ext));
}

function isExternalResource(url) {
  return url.hostname !== self.location.hostname;
}

function isAPIRequest(url) {
  return url.pathname.includes('/api/') || url.hostname.includes('api.');
}

/**
 * Trim cache to prevent unlimited growth
 */
async function trimCache(cacheName) {
  const limit = CACHE_LIMITS[cacheName];
  if (!limit) return;
  
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  
  if (keys.length > limit) {
    // Delete oldest entries
    const deleteCount = keys.length - limit;
    for (let i = 0; i < deleteCount; i++) {
      await cache.delete(keys[i]);
    }
    console.log(`[SW] Trimmed ${deleteCount} entries from ${cacheName}`);
  }
}

/**
 * Sync queued operations (integrates with Dexie SyncQueue)
 */
async function syncQueue() {
  console.log('[SW] Syncing queue...');
  
  try {
    // Post message to app to trigger sync
    const clients = await self.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_QUEUE',
        timestamp: Date.now()
      });
    });
  } catch (error) {
    console.error('[SW] Sync queue failed:', error);
    throw error;
  }
}

// ============================================
// LOGGING
// ============================================
console.log(`[SW ${VERSION}] Service Worker loaded`);
