// ===== SERVICE WORKER ENTERPRISE =====
// Versión 2.0.0 - Caching estratégico y sincronización en segundo plano

const CACHE_VERSION = 'pulsemesh-v2';
const CACHE_NAME = `${CACHE_VERSION}-${Date.now()}`;

// Archivos críticos para offline
const CORE_ASSETS = [
    './',
    './index.html',
    './styles.css',
    './main.js',
    './lib/utils.js',
    './lib/state-manager.js',
    './manifest.webmanifest',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js'
];

// Estrategias de cache
const STRATEGIES = {
    CACHE_FIRST: 'cache-first',
    NETWORK_FIRST: 'network-first',
    NETWORK_ONLY: 'network-only',
    CACHE_ONLY: 'cache-only',
    STALE_WHILE_REVALIDATE: 'stale-while-revalidate'
};

self.addEventListener('install', (event) => {
    console.log('🔧 Instalando Service Worker...');
    
    event.waitUntil(
        (async () => {
            try {
                const cache = await caches.open(CACHE_NAME);
                await cache.addAll(CORE_ASSETS);
                
                console.log('✅ Cache inicializado con', CORE_ASSETS.length, 'activos');
                
                // Activar inmediatamente
                self.skipWaiting();
                
            } catch (error) {
                console.error('❌ Error durante la instalación:', error);
            }
        })()
    );
});

self.addEventListener('activate', (event) => {
    console.log('🚀 Activando Service Worker...');
    
    event.waitUntil(
        (async () => {
            // Limpiar caches antiguos
            const cacheKeys = await caches.keys();
            await Promise.all(
                cacheKeys.map(key => {
                    if (key !== CACHE_NAME && key.startsWith('pulsemesh-')) {
                        console.log('🧹 Eliminando cache antiguo:', key);
                        return caches.delete(key);
                    }
                })
            );
            
            // Tomar control de todas las pestañas
            await self.clients.claim();
            
            console.log('✅ Service Worker activado y listo');
            
            // Sincronizar datos pendientes
            await syncPendingData();
        })()
    );
});

self.addEventListener('fetch', (event) => {
    // Solo manejar solicitudes GET
    if (event.request.method !== 'GET') return;
    
    const url = new URL(event.request.url);
    
    // Determinar estrategia basada en la URL
    let strategy = STRATEGIES.NETWORK_FIRST;
    
    if (CORE_ASSETS.includes(url.pathname) || 
        url.pathname.endsWith('.js') || 
        url.pathname.endsWith('.css')) {
        strategy = STRATEGIES.CACHE_FIRST;
    }
    
    if (url.pathname.includes('/api/') || url.pathname.includes('/signal/')) {
        strategy = STRATEGIES.NETWORK_ONLY;
    }
    
    // Aplicar estrategia
    event.respondWith(
        handleFetch(event.request, strategy)
            .catch(error => {
                console.error('❌ Error en fetch:', error);
                return offlineResponse(event.request);
            })
    );
});

async function handleFetch(request, strategy) {
    switch (strategy) {
        case STRATEGIES.CACHE_FIRST:
            return cacheFirst(request);
            
        case STRATEGIES.NETWORK_FIRST:
            return networkFirst(request);
            
        case STRATEGIES.NETWORK_ONLY:
            return networkOnly(request);
            
        case STRATEGIES.CACHE_ONLY:
            return cacheOnly(request);
            
        case STRATEGIES.STALE_WHILE_REVALIDATE:
            return staleWhileRevalidate(request);
            
        default:
            return networkFirst(request);
    }
}

async function cacheFirst(request) {
    const cached = await caches.match(request);
    if (cached) {
        // Revalidar en segundo plano
        revalidate(request);
        return cached;
    }
    
    return fetchAndCache(request);
}

async function networkFirst(request) {
    try {
        const response = await fetch(request);
        await cacheResponse(request, response.clone());
        return response;
    } catch (error) {
        const cached = await caches.match(request);
        if (cached) {
            return cached;
        }
        throw error;
    }
}

async function networkOnly(request) {
    return fetch(request);
}

async function cacheOnly(request) {
    const cached = await caches.match(request);
    if (cached) {
        return cached;
    }
    throw new Error('No encontrado en cache');
}

async function staleWhileRevalidate(request) {
    const cached = await caches.match(request);
    
    // Revalidar en segundo plano
    const fetchPromise = fetch(request)
        .then(response => cacheResponse(request, response))
        .catch(() => {});
    
    if (cached) {
        return cached;
    }
    
    return fetchPromise.then(() => fetch(request));
}

async function fetchAndCache(request) {
    const response = await fetch(request);
    await cacheResponse(request, response.clone());
    return response;
}

async function cacheResponse(request, response) {
    if (!response.ok) return;
    
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
}

async function revalidate(request) {
    // Revalidar en segundo plano
    fetch(request)
        .then(response => {
            if (response.ok) {
                cacheResponse(request, response);
            }
        })
        .catch(() => {});
}

function offlineResponse(request) {
    const url = new URL(request.url);
    
    if (url.pathname.endsWith('.html') || url.pathname === '/') {
        return caches.match('./index.html');
    }
    
    return new Response(JSON.stringify({
        error: 'Sin conexión',
        message: 'No hay conexión a internet disponible',
        timestamp: Date.now()
    }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' }
    });
}

// Sincronización en segundo plano
self.addEventListener('sync', (event) => {
    console.log('🔄 Evento de sincronización:', event.tag);
    
    if (event.tag === 'sync-messages') {
        event.waitUntil(syncPendingMessages());
    }
    
    if (event.tag === 'sync-state') {
        event.waitUntil(syncApplicationState());
    }
});

self.addEventListener('periodicsync', (event) => {
    console.log('⏰ Sincronización periódica:', event.tag);
    
    if (event.tag === 'background-sync') {
        event.waitUntil(backgroundSync());
    }
});

async function syncPendingData() {
    try {
        // Obtener datos pendientes de IndexedDB
        const db = await openDB();
        const pendingMessages = await db.getAll('pending_messages');
        
        if (pendingMessages.length > 0) {
            console.log(`📤 Sincronizando ${pendingMessages.length} mensajes pendientes...`);
            await syncMessages(pendingMessages);
        }
        
    } catch (error) {
        console.error('❌ Error sincronizando datos pendientes:', error);
    }
}

async function syncPendingMessages() {
    console.log('📨 Sincronizando mensajes...');
    // Implementar lógica de sincronización
}

async function syncApplicationState() {
    console.log('💾 Sincronizando estado...');
    // Implementar sincronización de estado
}

async function backgroundSync() {
    console.log('🌐 Sincronización en segundo plano...');
    
    // Realizar tareas de mantenimiento
    await cleanupOldData();
    await checkForUpdates();
    await backupData();
}

async function cleanupOldData() {
    // Limpiar datos antiguos
    console.log('🧹 Limpiando datos antiguos...');
}

async function checkForUpdates() {
    // Verificar actualizaciones
    console.log('🔍 Buscando actualizaciones...');
}

async function backupData() {
    // Respaldar datos
    console.log('💾 Respaldando datos...');
}

async function openDB() {
    // Abrir IndexedDB
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('PulseMeshSync', 1);
        
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            if (!db.objectStoreNames.contains('pending_messages')) {
                db.createObjectStore('pending_messages', { keyPath: 'id' });
            }
            
            if (!db.objectStoreNames.contains('sync_queue')) {
                db.createObjectStore('sync_queue', { keyPath: 'id', autoIncrement: true });
            }
        };
    });
}

// Manejo de notificaciones push
self.addEventListener('push', (event) => {
    console.log('📱 Evento push recibido:', event);
    
    if (!event.data) return;
    
    try {
        const data = event.data.json();
        showNotification(data);
        
    } catch (error) {
        console.error('❌ Error procesando notificación push:', error);
    }
});

self.addEventListener('notificationclick', (event) => {
    console.log('🖱️ Notificación clickeada:', event.notification.tag);
    
    event.notification.close();
    
    // Navegar a la aplicación
    event.waitUntil(
        self.clients.matchAll({ type: 'window' }).then((clientList) => {
            for (const client of clientList) {
                if (client.url === '/' && 'focus' in client) {
                    return client.focus();
                }
            }
            
            if (self.clients.openWindow) {
                return self.clients.openWindow('/');
            }
        })
    );
});

function showNotification(data) {
    const options = {
        body: data.body || 'Nueva actualización de PulseMesh',
        icon: data.icon || '/icon-192.png',
        badge: '/badge-72.png',
        vibrate: [200, 100, 200],
        data: data.data || {},
        tag: data.tag || 'pulsemesh-notification',
        requireInteraction: data.important || false,
        actions: data.actions || []
    };
    
    if (data.image) {
        options.image = data.image;
    }
    
    self.registration.showNotification(data.title || 'PulseMesh', options);
}

// Manejo de mensajes del cliente
self.addEventListener('message', (event) => {
    console.log('📨 Mensaje del cliente:', event.data);
    
    const { type, data } = event.data;
    
    switch (type) {
        case 'CACHE_ASSETS':
            cacheAdditionalAssets(data);
            break;
            
        case 'GET_CACHE_INFO':
            sendCacheInfo(event.source);
            break;
            
        case 'CLEAR_CACHE':
            clearCache();
            break;
            
        case 'REQUEST_SYNC':
            requestSync(data);
            break;
    }
});

async function cacheAdditionalAssets(assets) {
    try {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(assets);
        console.log(`✅ ${assets.length} activos adicionales en cache`);
    } catch (error) {
        console.error('❌ Error cacheando activos adicionales:', error);
    }
}

async function sendCacheInfo(client) {
    try {
        const cache = await caches.open(CACHE_NAME);
        const keys = await cache.keys();
        const info = {
            name: CACHE_NAME,
            size: keys.length,
            urls: await Promise.all(keys.map(async request => ({
                url: request.url,
                timestamp: (await cache.match(request)).headers.get('date')
            })))
        };
        
        client.postMessage({ type: 'CACHE_INFO', data: info });
    } catch (error) {
        console.error('❌ Error obteniendo info del cache:', error);
    }
}

async function clearCache() {
    try {
        const keys = await caches.keys();
        await Promise.all(keys.map(key => caches.delete(key)));
        console.log('🧹 Cache limpiado');
    } catch (error) {
        console.error('❌ Error limpiando cache:', error);
    }
}

function requestSync(tag) {
    self.registration.sync.register(tag || 'sync-messages')
        .then(() => console.log('🔄 Sincronización registrada:', tag))
        .catch(error => console.error('❌ Error registrando sincronización:', error));
}

// Health check
async function healthCheck() {
    return {
        status: 'healthy',
        version: CACHE_VERSION,
        cacheName: CACHE_NAME,
        timestamp: Date.now()
    };
}

// Exportar para pruebas
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        STRATEGIES,
        handleFetch,
        healthCheck
    };
}