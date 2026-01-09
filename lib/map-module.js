// ===== SISTEMA DE MAPA AVANZADO =====
// Integración Leaflet con WebRTC y geolocalización

export class MapService {
    constructor(config) {
        this.config = config.MAP;
        this.map = null;
        this.markers = new Map();
        this.cluster = null;
        this.userMarker = null;
        this.userCircle = null;
        this.routingLayer = null;
        this.heatmapLayer = null;
        this.nodeIcons = {};
        this.isTracking = false;
        this.userLocation = null;
        this.listeners = new Map();
        
        // Iconos personalizados
        this.iconConfig = {
            nodeSelf: {
                iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTIwIDQwQzMxLjA0NTcgNDAgNDAgMzEuMDQ1NyA0MCAyMEM0MCA4Ljk1NDMwIDMxLjA0NTcgMCAyMCAwQzguOTU0MzAgMCAwIDguOTU0MzAgMCAyMEMwIDMxLjA0NTcgOC45NTQzMCA0MCAyMCA0MFoiIGZpbGw9IiMwMEQ0QUEiLz4KPHBhdGggZD0iTTIwIDEwQzI0LjQxODMgMTAgMjggMTMuNTgxNyAyOCAxOEMyOCAyMi40MTgzIDI0LjQxODMgMjYgMjAgMjZDMTUuNTgxNyAyNiAxMiAyMi40MTgzIDEyIDE4QzEyIDEzLjU4MTcgMTUuNTgxNyAxMCAyMCAxMFoiIGZpbGw9IndoaXRlIi8+Cjwvc3ZnPgo=',
                iconSize: [40, 40],
                iconAnchor: [20, 40],
                popupAnchor: [0, -40]
            },
            nodeDirect: {
                iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMTYiIGN5PSIxNiIgcj0iMTYiIGZpbGw9IiMzNEM5NTMiLz4KPGNpcmNsZSBjeD0iMTYiIGN5PSIxNiIgcj0iOCIgZmlsbD0id2hpdGUiLz4KPC9zdmc+Cg==',
                iconSize: [32, 32],
                iconAnchor: [16, 32],
                popupAnchor: [0, -32]
            },
            nodeIndirect: {
                iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgiIGhlaWdodD0iMjgiIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMTQiIGN5PSIxNCIgcj0iMTQiIGZpbGw9IiM3NEI5RkYiLz4KPGNpcmNsZSBjeD0iMTQiIGN5PSIxNCIgcj0iNiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+Cg==',
                iconSize: [28, 28],
                iconAnchor: [14, 28],
                popupAnchor: [0, -28]
            },
            emergency: {
                iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMTgiIGN5PSIxOCIgcj0iMTgiIGZpbGw9IiNGRjc2NzUiLz4KPHBhdGggZD0iTTE2LjUgMTJIMjEuNUwyMC41IDI0SDE3LjVMMTYuNSAxMloiIGZpbGw9IndoaXRlIi8+CjxjaXJjbGUgY3g9IjE4IiBjeT0iMjgiIHI9IjIiIGZpbGw9IndoaXRlIi8+Cjwvc3ZnPgo=',
                iconSize: [36, 36],
                iconAnchor: [18, 36],
                popupAnchor: [0, -36]
            }
        };
    }
    
    async initialize() {
        console.log('🗺️ Inicializando servicio de mapa...');
        
        try {
            // Esperar a que el DOM esté listo
            await this.waitForMapContainer();
            
            // Inicializar mapa
            this.initializeMap();
            
            // Cargar iconos
            this.loadIcons();
            
            // Configurar eventos
            this.setupEvents();
            
            // Iniciar seguimiento de ubicación
            this.startLocationTracking();
            
            console.log('✅ Servicio de mapa inicializado');
            
        } catch (error) {
            console.error('❌ Error inicializando mapa:', error);
            throw error;
        }
    }
    
    waitForMapContainer() {
        return new Promise((resolve, reject) => {
            const checkContainer = () => {
                const container = document.getElementById('networkMap');
                if (container) {
                    resolve(container);
                } else if (Date.now() - startTime > 5000) {
                    reject(new Error('Timeout esperando contenedor del mapa'));
                } else {
                    setTimeout(checkContainer, 100);
                }
            };
            
            const startTime = Date.now();
            checkContainer();
        });
    }
    
    initializeMap() {
        // Crear mapa
        this.map = L.map('networkMap', {
            center: this.config.DEFAULT_CENTER,
            zoom: this.config.DEFAULT_ZOOM,
            zoomControl: false,
            attributionControl: false,
            fadeAnimation: true,
            markerZoomAnimation: true
        });
        
        // Añadir capa de tiles
        L.tileLayer(this.config.TILE_LAYER, {
            attribution: this.config.ATTRIBUTION,
            maxZoom: 19,
            minZoom: 3
        }).addTo(this.map);
        
        // Añadir control de zoom personalizado
        L.control.zoom({
            position: 'bottomright',
            zoomInTitle: 'Acercar',
            zoomOutTitle: 'Alejar'
        }).addTo(this.map);
        
        // Añadir control de escala
        L.control.scale({
            imperial: false,
            metric: true,
            position: 'bottomleft'
        }).addTo(this.map);
        
        // Inicializar cluster de marcadores
        this.cluster = L.markerClusterGroup({
            maxClusterRadius: 50,
            spiderfyOnMaxZoom: true,
            showCoverageOnHover: true,
            zoomToBoundsOnClick: true,
            chunkedLoading: true,
            chunkInterval: 100
        });
        
        this.map.addLayer(this.cluster);
        
        // Añadir control de capas
        this.setupLayerControl();
    }
    
    loadIcons() {
        Object.entries(this.iconConfig).forEach(([key, config]) => {
            this.nodeIcons[key] = L.icon(config);
        });
    }
    
    setupEvents() {
        // Eventos del mapa
        this.map.on('click', (e) => {
            this.emit('map:click', {
                latlng: e.latlng,
                lat: e.latlng.lat,
                lng: e.latlng.lng
            });
        });
        
        this.map.on('zoomend', () => {
            this.emit('map:zoom', this.map.getZoom());
        });
        
        this.map.on('moveend', () => {
            this.emit('map:move', this.map.getCenter());
        });
        
        // Eventos de geolocalización
        this.map.on('locationfound', (e) => {
            this.handleLocationFound(e);
        });
        
        this.map.on('locationerror', (e) => {
            this.handleLocationError(e);
        });
    }
    
    setupLayerControl() {
        const baseLayers = {
            "OpenStreetMap": L.tileLayer(this.config.TILE_LAYER),
            "Satélite": L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
                subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
                maxZoom: 20
            }),
            "Oscuro": L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                attribution: '© OpenStreetMap contributors, © CARTO'
            })
        };
        
        const overlayLayers = {
            "Nodos": this.cluster,
            "Rutas": this.routingLayer || L.layerGroup(),
            "Heatmap": this.heatmapLayer || L.layerGroup()
        };
        
        L.control.layers(baseLayers, overlayLayers, {
            position: 'topright',
            collapsed: false
        }).addTo(this.map);
    }
    
    async startLocationTracking() {
        if (!navigator.geolocation) {
            console.warn('⚠️ Geolocalización no soportada');
            return;
        }
        
        const options = {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0
        };
        
        // Obtener ubicación inicial
        navigator.geolocation.getCurrentPosition(
            (position) => this.updateUserLocation(position),
            (error) => this.handleLocationError(error),
            options
        );
        
        // Seguimiento continuo
        this.watchId = navigator.geolocation.watchPosition(
            (position) => this.updateUserLocation(position),
            (error) => this.handleLocationError(error),
            options
        );
        
        this.isTracking = true;
    }
    
    updateUserLocation(position) {
        const { latitude, longitude, accuracy } = position.coords;
        this.userLocation = { lat: latitude, lng: longitude, accuracy };
        
        // Actualizar marcador del usuario
        this.updateUserMarker();
        
        // Actualizar círculo de precisión
        this.updateAccuracyCircle(accuracy);
        
        // Centrar mapa si está siguiendo
        if (this.isTracking) {
            this.map.setView([latitude, longitude], this.map.getZoom());
        }
        
        // Emitir evento
        this.emit('location:updated', {
            lat: latitude,
            lng: longitude,
            accuracy,
            timestamp: position.timestamp
        });
    }
    
    updateUserMarker() {
        if (!this.userLocation) return;
        
        const { lat, lng } = this.userLocation;
        
        if (!this.userMarker) {
            this.userMarker = L.marker([lat, lng], {
                icon: this.nodeIcons.nodeSelf,
                zIndexOffset: 1000,
                title: 'Tu ubicación'
            })
            .bindPopup(`
                <div class="map-popup">
                    <h4><i class="fas fa-user"></i> Tu Nodo</h4>
                    <p>Lat: ${lat.toFixed(6)}</p>
                    <p>Lng: ${lng.toFixed(6)}</p>
                    <p>Precisión: ${this.userLocation.accuracy.toFixed(1)}m</p>
                </div>
            `)
            .addTo(this.map);
        } else {
            this.userMarker.setLatLng([lat, lng]);
        }
    }
    
    updateAccuracyCircle(accuracy) {
        if (!this.userLocation) return;
        
        const { lat, lng } = this.userLocation;
        
        if (!this.userCircle) {
            this.userCircle = L.circle([lat, lng], {
                radius: accuracy,
                color: '#00d4aa',
                fillColor: '#00d4aa',
                fillOpacity: 0.1,
                weight: 1
            }).addTo(this.map);
        } else {
            this.userCircle.setLatLng([lat, lng]).setRadius(accuracy);
        }
    }
    
    handleLocationFound(e) {
        console.log('📍 Ubicación encontrada:', e.latlng);
        this.userLocation = e.latlng;
        this.updateUserMarker();
    }
    
    handleLocationError(e) {
        console.warn('⚠️ Error de geolocalización:', e.message);
        
        this.emit('location:error', {
            code: e.code,
            message: e.message
        });
    }
    
    // Gestión de nodos
    addNode(node) {
        const { id, name, location, type = 'nodeDirect', metadata = {} } = node;
        
        if (!location || !location.lat || !location.lng) {
            console.warn('⚠️ Nodo sin ubicación:', id);
            return;
        }
        
        const iconType = metadata.emergency ? 'emergency' : type;
        const icon = this.nodeIcons[iconType] || this.nodeIcons.nodeDirect;
        
        const marker = L.marker([location.lat, location.lng], {
            icon,
            title: name || `Nodo ${id.substring(0, 8)}`
        })
        .bindPopup(this.createNodePopup(node))
        .on('click', () => {
            this.emit('node:click', node);
        });
        
        this.markers.set(id, marker);
        this.cluster.addLayer(marker);
        
        // Actualizar contadores
        this.updateNodeCount();
        
        this.emit('node:added', node);
    }
    
    removeNode(nodeId) {
        const marker = this.markers.get(nodeId);
        if (marker) {
            this.cluster.removeLayer(marker);
            this.markers.delete(nodeId);
            
            this.updateNodeCount();
            this.emit('node:removed', nodeId);
        }
    }
    
    updateNode(node) {
        const marker = this.markers.get(node.id);
        if (marker && node.location) {
            marker.setLatLng([node.location.lat, node.location.lng]);
            
            if (node.metadata?.emergency) {
                marker.setIcon(this.nodeIcons.emergency);
            }
            
            this.emit('node:updated', node);
        }
    }
    
    createNodePopup(node) {
        const { id, name, location, metadata = {} } = node;
        const signalStrength = metadata.signalStrength || 0;
        const lastSeen = metadata.lastSeen ? 
            new Date(metadata.lastSeen).toLocaleTimeString() : 
            'Desconocido';
        
        return `
            <div class="map-popup">
                <h4><i class="fas fa-network-wired"></i> ${name || `Nodo ${id.substring(0, 8)}`}</h4>
                <div class="popup-content">
                    <p><strong>ID:</strong> <code>${id}</code></p>
                    <p><strong>Ubicación:</strong> ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}</p>
                    <p><strong>Señal:</strong> ${signalStrength}%</p>
                    <p><strong>Última vez:</strong> ${lastSeen}</p>
                    ${metadata.emergency ? '<p class="emergency-alert"><i class="fas fa-exclamation-triangle"></i> EMERGENCIA</p>' : ''}
                </div>
                <div class="popup-actions">
                    <button class="btn-sm" onclick="PulseMesh.getService('messages').sendTo('${id}')">
                        <i class="fas fa-paper-plane"></i> Mensaje
                    </button>
                    <button class="btn-sm btn-outline" onclick="PulseMesh.getService('webrtc').connectTo('${id}')">
                        <i class="fas fa-link"></i> Conectar
                    </button>
                </div>
            </div>
        `;
    }
    
    updateNodeCount() {
        const count = this.markers.size;
        document.getElementById('mapNodeCount').textContent = count;
        document.getElementById('activeNodesBadge').textContent = count;
        
        // Actualizar cobertura estimada
        this.updateCoverageEstimate();
    }
    
    updateCoverageEstimate() {
        if (this.markers.size < 2) {
            document.getElementById('mapCoverage').textContent = '0km²';
            return;
        }
        
        // Estimación simple basada en distribución
        const coverage = this.markers.size * 0.5; // km² por nodo
        document.getElementById('mapCoverage').textContent = `${coverage.toFixed(1)}km²`;
    }
    
    // Rutas y conexiones
    drawConnection(fromId, toId, options = {}) {
        const fromMarker = this.markers.get(fromId);
        const toMarker = this.markers.get(toId);
        
        if (!fromMarker || !toMarker) return null;
        
        const fromLatLng = fromMarker.getLatLng();
        const toLatLng = toMarker.getLatLng();
        
        const line = L.polyline([fromLatLng, toLatLng], {
            color: options.color || '#00d4aa',
            weight: options.weight || 2,
            opacity: options.opacity || 0.6,
            dashArray: options.dashed ? '5, 5' : null
        }).addTo(this.map);
        
        return line;
    }
    
    drawRoute(route, options = {}) {
        if (!this.routingLayer) {
            this.routingLayer = L.layerGroup().addTo(this.map);
        }
        
        const latlngs = route.map(point => [point.lat, point.lng]);
        const polyline = L.polyline(latlngs, {
            color: options.color || '#6c5ce7',
            weight: options.weight || 3,
            opacity: options.opacity || 0.8
        }).addTo(this.routingLayer);
        
        return polyline;
    }
    
    // Heatmap
    updateHeatmap(nodes) {
        if (!this.heatmapLayer) {
            this.heatmapLayer = L.layerGroup().addTo(this.map);
        }
        
        this.heatmapLayer.clearLayers();
        
        // Agregar puntos para el heatmap
        nodes.forEach(node => {
            if (node.location) {
                L.circleMarker([node.location.lat, node.location.lng], {
                    radius: 10,
                    fillColor: '#ff7675',
                    color: '#ff4757',
                    weight: 1,
                    opacity: 0.5,
                    fillOpacity: 0.2
                }).addTo(this.heatmapLayer);
            }
        });
    }
    
    // Utilidades
    centerOnUser() {
        if (this.userLocation) {
            this.map.setView([this.userLocation.lat, this.userLocation.lng], 15);
            this.isTracking = true;
        }
    }
    
    centerOnNode(nodeId) {
        const marker = this.markers.get(nodeId);
        if (marker) {
            this.map.setView(marker.getLatLng(), 15);
        }
    }
    
    fitBounds() {
        const markers = Array.from(this.markers.values());
        if (markers.length > 0) {
            const group = new L.featureGroup(markers);
            this.map.fitBounds(group.getBounds().pad(0.1));
        }
    }
    
    getBounds() {
        return this.map.getBounds();
    }
    
    getCenter() {
        return this.map.getCenter();
    }
    
    getZoom() {
        return this.map.getZoom();
    }
    
    // Eventos
    on(event, listener) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event).add(listener);
    }
    
    off(event, listener) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).delete(listener);
        }
    }
    
    emit(event, data) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).forEach(listener => {
                try {
                    listener(data);
                } catch (error) {
                    console.error(`❌ Error en listener de evento ${event}:`, error);
                }
            });
        }
    }
    
    // Limpieza
    cleanup() {
        if (this.watchId && navigator.geolocation) {
            navigator.geolocation.clearWatch(this.watchId);
        }
        
        if (this.map) {
            this.map.remove();
        }
        
        this.markers.clear();
        this.listeners.clear();
    }
    
    // Debug
    debug() {
        return {
            mapInitialized: !!this.map,
            markersCount: this.markers.size,
            userLocation: this.userLocation,
            isTracking: this.isTracking,
            bounds: this.map ? this.map.getBounds() : null,
            zoom: this.map ? this.map.getZoom() : null
        };
    }
}