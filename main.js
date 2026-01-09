// ===== PULSEMESH - ARQUITECTURA ENTERPRISE =====
// Versión 2.0.0 - Arquitectura de Microservicios en Frontend

import { AppStateManager } from './lib/state-manager.js';
import { CryptoService } from './lib/crypto-module.js';
import { WebRTCService } from './lib/webrtc-module.js';
import { MapService } from './lib/map-module.js';
import { MessageService } from './lib/message-service.js';
import { DataService } from './lib/data-manager.js';
import { UIService } from './lib/ui-manager.js';
import { SignalClient } from './lib/signal-client.js';

// ===== CONFIGURACIÓN GLOBAL =====
const CONFIG = {
    APP_NAME: 'PulseMesh',
    APP_VERSION: '2.0.0',
    
    // Signal Server
    SIGNAL_SERVER: {
        URL: window.location.hostname === 'localhost' 
            ? 'ws://localhost:3000' 
            : 'wss://signaling.pulsemesh.net',
        RECONNECT_INTERVAL: 5000,
        MAX_RECONNECT_ATTEMPTS: 10
    },
    
    // WebRTC Configuration
    WEBRTC: {
        ICE_SERVERS: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
            { 
                urls: 'turn:turn.pulsemesh.net:3478',
                username: 'pulsemesh',
                credential: 'mesh-2024'
            }
        ],
        DATA_CHANNEL_CONFIG: {
            ordered: false,
            maxRetransmits: 3
        },
        MAX_CONNECTIONS: 50
    },
    
    // Cryptography
    CRYPTO: {
        KEY_ALGORITHM: 'ECDH',
        KEY_CURVE: 'P-384',
        SYMMETRIC_ALGORITHM: 'AES-GCM',
        KEY_LENGTH: 256,
        HASH_ALGORITHM: 'SHA-384',
        KEY_ROTATION_INTERVAL: 24 * 60 * 60 * 1000 // 24 horas
    },
    
    // Message System
    MESSAGE_TYPES: {
        BROADCAST: 'broadcast',
        DIRECT: 'direct',
        EMERGENCY: 'emergency',
        SYSTEM: 'system',
        LOCATION: 'location',
        FILE: 'file',
        VOICE: 'voice'
    },
    
    // Network Parameters
    NETWORK: {
        MAX_MESSAGE_LENGTH: 2000,
        MAX_HOPS: 15,
        MESSAGE_TTL: 2 * 60 * 60 * 1000, // 2 horas
        NODE_DISCOVERY_INTERVAL: 30000,
        ROUTING_UPDATE_INTERVAL: 60000,
        MAX_QUEUE_SIZE: 1000
    },
    
    // Map Configuration
    MAP: {
        DEFAULT_ZOOM: 13,
        DEFAULT_CENTER: [40.4168, -3.7038], // Madrid
        TILE_LAYER: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        ATTRIBUTION: '© OpenStreetMap contributors',
        NODE_UPDATE_INTERVAL: 5000,
        MAX_NODES_VISIBLE: 100
    },
    
    // Storage
    STORAGE: {
        DB_NAME: 'PulseMeshDB',
        DB_VERSION: 2,
        STORES: {
            MESSAGES: 'messages',
            NODES: 'nodes',
            KEYS: 'keys',
            SETTINGS: 'settings',
            STATS: 'statistics'
        },
        BACKUP_INTERVAL: 3600000 // 1 hora
    },
    
    // UI/UX
    UI: {
        THEME: 'dark',
        ANIMATION_DURATION: 300,
        NOTIFICATION_TIMEOUT: 5000,
        CONFIRMATION_TIMEOUT: 30000
    }
};

// ===== INICIALIZACIÓN DE LA APLICACIÓN =====
class PulseMeshApp {
    constructor() {
        this.services = {};
        this.isInitialized = false;
        this.isOnline = navigator.onLine;
        
        // Bind event handlers
        this.handleOnline = this.handleOnline.bind(this);
        this.handleOffline = this.handleOffline.bind(this);
        this.handleBeforeUnload = this.handleBeforeUnload.bind(this);
    }
    
    async initialize() {
        console.log(`🚀 Inicializando ${CONFIG.APP_NAME} v${CONFIG.APP_VERSION}`);
        
        try {
            // 1. Registrar event listeners globales
            this.registerGlobalEvents();
            
            // 2. Configurar notificaciones
            this.setupNotifications();
            
            // 3. Inicializar servicios en orden
            await this.initializeServices();
            
            // 4. Configurar UI
            await this.initializeUI();
            
            // 5. Conectar a la red (solo si está configurado para auto-conectar)
            if (this.services.state.get('nodeActive')) {
                await this.connectToNetwork();
            }
            
            // 6. Iniciar monitores periódicos
            this.startPeriodicMonitors();
            
            this.isInitialized = true;
            
            console.log('✅ Aplicación inicializada correctamente');
            
            // Emitir evento de inicialización
            this.emit('app:initialized', {
                version: CONFIG.APP_VERSION,
                timestamp: Date.now(),
                nodeId: this.services.state.get('nodeId')
            });
            
        } catch (error) {
            console.error('❌ Error inicializando la aplicación:', error);
            this.handleFatalError(error);
        }
    }
    
    registerGlobalEvents() {
        // Eventos de red
        window.addEventListener('online', this.handleOnline);
        window.addEventListener('offline', this.handleOffline);
        window.addEventListener('beforeunload', this.handleBeforeUnload);
        
        // Eventos de PWA
        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            this.services.state.set('installPrompt', e);
            this.emit('pwa:installable', e);
        });
        
        // Eventos de visibilidad
        document.addEventListener('visibilitychange', () => {
            this.emit('app:visibility', document.visibilityState);
        });
    }
    
    async initializeServices() {
        // Orden de inicialización crítico
        this.services.state = new AppStateManager(CONFIG);
        await this.services.state.initialize();
        
        this.services.crypto = new CryptoService(CONFIG);
        await this.services.crypto.initialize();
        
        this.services.data = new DataService(CONFIG);
        await this.services.data.initialize();
        
        this.services.signal = new SignalClient(CONFIG);
        await this.services.signal.initialize();
        
        this.services.webrtc = new WebRTCService(CONFIG);
        await this.services.webrtc.initialize();
        
        this.services.map = new MapService(CONFIG);
        await this.services.map.initialize();
        
        this.services.messages = new MessageService(CONFIG);
        await this.services.messages.initialize();
        
        this.services.ui = new UIService(CONFIG);
        await this.services.ui.initialize();
        
        // Conectar eventos entre servicios
        this.connectServiceEvents();
    }
    
    connectServiceEvents() {
        // Estado → UI
        this.services.state.on('state:changed', (data) => {
            this.services.ui.updateUI(data);
        });
        
        // Mensajes → Estado
        this.services.messages.on('message:sent', (message) => {
            this.services.state.updateStats('messagesSent', 1);
        });
        
        this.services.messages.on('message:received', (message) => {
            this.services.state.updateStats('messagesReceived', 1);
        });
        
        // WebRTC → Mapa
        this.services.webrtc.on('connection:established', (node) => {
            this.services.map.addNode(node);
        });
        
        this.services.webrtc.on('connection:lost', (nodeId) => {
            this.services.map.removeNode(nodeId);
        });
        
        // Señal → WebRTC
        this.services.signal.on('signal:received', (signal) => {
            this.services.webrtc.handleSignal(signal);
        });
    }
    
    async initializeUI() {
        // Cargar temas y configuraciones
        const theme = await this.services.data.getSetting('theme') || CONFIG.UI.THEME;
        document.documentElement.setAttribute('data-theme', theme);
        
        // Actualizar UI con estado inicial
        await this.services.ui.renderInitialState();
    }
    
    async connectToNetwork() {
        try {
            console.log('🌐 Conectando a la red...');
            
            // Actualizar estado
            this.services.state.set('networkStatus', 'connecting');
            this.emit('network:connecting');
            
            // Conectar al servidor de señalización
            await this.services.signal.connect();
            
            // Iniciar WebRTC
            await this.services.webrtc.startDiscovery();
            
            // Actualizar estado
            this.services.state.set('networkStatus', 'connected');
            this.emit('network:connected');
            
            console.log('✅ Conectado a la red');
            
        } catch (error) {
            console.error('❌ Error conectando a la red:', error);
            this.services.state.set('networkStatus', 'disconnected');
            this.emit('network:connectionFailed', error);
        }
    }
    
    startPeriodicMonitors() {
        // Monitor de estado de red
        setInterval(() => {
            this.checkNetworkHealth();
        }, 30000);
        
        // Backup automático
        setInterval(async () => {
            if (this.services.state.get('nodeActive')) {
                await this.services.data.backup();
            }
        }, CONFIG.STORAGE.BACKUP_INTERVAL);
        
        // Rotación de claves
        setInterval(async () => {
            await this.services.crypto.rotateKeys();
        }, CONFIG.CRYPTO.KEY_ROTATION_INTERVAL);
        
        // Actualización de estadísticas
        setInterval(() => {
            this.services.ui.updateStats();
        }, 10000);
    }
    
    async checkNetworkHealth() {
        const metrics = {
            connectivity: 0,
            latency: 0,
            throughput: 0,
            stability: 0
        };
        
        // Calcular métricas
        const connections = this.services.webrtc.getConnections();
        metrics.connectivity = (connections.length / CONFIG.WEBRTC.MAX_CONNECTIONS) * 100;
        
        // Actualizar estado
        this.services.state.set('networkMetrics', metrics);
        this.emit('network:healthUpdate', metrics);
    }
    
    handleOnline() {
        this.isOnline = true;
        this.emit('network:online');
        
        // Reconectar si el nodo estaba activo
        if (this.services.state.get('nodeActive')) {
            this.connectToNetwork();
        }
    }
    
    handleOffline() {
        this.isOnline = false;
        this.emit('network:offline');
    }
    
    handleBeforeUnload(event) {
        if (this.services.messages.hasPendingMessages()) {
            event.preventDefault();
            event.returnValue = 'Tienes mensajes pendientes. ¿Seguro que quieres salir?';
            return event.returnValue;
        }
        
        // Guardar estado antes de salir
        this.services.state.persist();
        this.services.data.cleanup();
    }
    
    handleFatalError(error) {
        console.error('💥 Error fatal:', error);
        
        // Mostrar error en UI
        this.services.ui.showNotification('Error del Sistema', error.message, 'error');
        
        // Intentar recuperación
        setTimeout(() => {
            this.attemptRecovery();
        }, 5000);
    }
    
    async attemptRecovery() {
        console.log('🔄 Intentando recuperación...');
        
        try {
            // Reiniciar servicios críticos
            await this.services.crypto.initialize();
            await this.services.webrtc.initialize();
            
            this.emit('app:recovered');
            
        } catch (recoveryError) {
            console.error('❌ Recuperación fallida:', recoveryError);
            this.services.ui.showNotification('Recuperación Fallida', 'Reinicia la aplicación.', 'error');
        }
    }
    
    emit(event, data) {
        // Emitir evento global
        const customEvent = new CustomEvent(event, { detail: data });
        window.dispatchEvent(customEvent);
    }
    
    on(event, handler) {
        window.addEventListener(event, (e) => handler(e.detail));
    }
    
    // Métodos para notificaciones
    setupNotifications() {
        // Solicitar permiso para notificaciones
        if ('Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission();
        }
        
        // Configurar notificaciones push
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.ready.then(registration => {
                // Aquí puedes configurar notificaciones push
            });
        }
    }
    
    // API pública
    getService(serviceName) {
        return this.services[serviceName];
    }
    
    getConfig() {
        return { ...CONFIG };
    }
    
    async toggleNode() {
        const currentState = this.services.state.get('nodeActive');
        const newState = !currentState;
        
        this.services.state.set('nodeActive', newState);
        
        if (newState) {
            await this.connectToNetwork();
        } else {
            await this.services.webrtc.disconnectAll();
            await this.services.signal.disconnect();
        }
        
        return newState;
    }
    
    async sendMessage(content, options = {}) {
        try {
            const message = {
                id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                content,
                type: options.type || 'broadcast',
                sender: this.services.state.get('nodeId'),
                timestamp: Date.now(),
                ...options
            };
            
            // Guardar mensaje localmente
            await this.services.data.saveMessage(message);
            
            // Enviar a través de WebRTC
            if (options.recipient) {
                // Mensaje directo
                await this.services.webrtc.sendMessage(options.recipient, message);
            } else {
                // Broadcast
                await this.services.webrtc.broadcastMessage(message);
            }
            
            // Actualizar estadísticas
            this.services.state.updateStats('messagesSent', 1);
            
            // Emitir evento
            this.emit('message:sent', message);
            
            return message;
            
        } catch (error) {
            console.error('❌ Error enviando mensaje:', error);
            throw error;
        }
    }
    
    async getNetworkStatus() {
        return {
            online: this.isOnline,
            nodeActive: this.services.state.get('nodeActive'),
            connections: this.services.webrtc.getConnections().length,
            metrics: this.services.state.get('networkMetrics')
        };
    }
}

// ===== INICIALIZACIÓN GLOBAL =====
window.PulseMesh = new PulseMeshApp();

// Inicializar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', async () => {
    // Mostrar splash screen
    const splash = document.createElement('div');
    splash.className = 'splash-screen';
    splash.innerHTML = `
        <div class="splash-content">
            <div class="splash-logo">
                <i class="fas fa-satellite-dish"></i>
                <h1>PulseMesh</h1>
            </div>
            <div class="splash-loading">
                <div class="spinner"></div>
                <p>Inicializando red descentralizada...</p>
            </div>
            <div class="splash-version">v${CONFIG.APP_VERSION}</div>
        </div>
    `;
    document.body.appendChild(splash);
    
    try {
        await window.PulseMesh.initialize();
        
        // Ocultar splash screen
        setTimeout(() => {
            splash.style.opacity = '0';
            setTimeout(() => {
                document.body.removeChild(splash);
            }, 300);
        }, 500);
        
    } catch (error) {
        splash.innerHTML = `
            <div class="splash-error">
                <i class="fas fa-exclamation-triangle"></i>
                <h2>Error de Inicialización</h2>
                <p>${error.message}</p>
                <button onclick="location.reload()">Reintentar</button>
            </div>
        `;
    }
});

// Exportar para módulos
export { PulseMeshApp, CONFIG };