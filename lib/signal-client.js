// ===== CLIENTE DE SEÑALIZACIÓN WEBSOCKET =====
// Manejo de reconexión y heartbeat

export class SignalClient {
    constructor(config) {
        this.config = config.SIGNAL_SERVER;
        this.socket = null;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;
        this.heartbeatInterval = null;
        this.isConnected = false;
        this.queue = [];
        this.listeners = new Map();
        
        // Identificación
        this.nodeId = null;
        this.sessionId = null;
    }
    
    async initialize() {
        console.log('📡 Inicializando cliente de señalización...');
        
        // Obtener ID del nodo
        this.nodeId = await this.getNodeId();
        
        // Configurar event listeners
        this.setupEventListeners();
        
        console.log('✅ Cliente de señalización inicializado');
    }
    
    async getNodeId() {
        // Intentar obtener del state manager
        if (window.PulseMesh) {
            const state = window.PulseMesh.getService('state');
            if (state) {
                return state.get('nodeId');
            }
        }
        
        // Generar temporal
        return `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    }
    
    setupEventListeners() {
        // Escuchar eventos de WebRTC
        window.addEventListener('signal:send', (event) => {
            this.sendSignal(event.detail);
        });
        
        // Escuchar eventos de la aplicación
        window.addEventListener('app:initialized', () => {
            if (this.shouldAutoConnect()) {
                this.connect();
            }
        });
        
        window.addEventListener('network:online', () => {
            if (!this.isConnected) {
                this.connect();
            }
        });
        
        window.addEventListener('network:offline', () => {
            this.disconnect();
        });
    }
    
    shouldAutoConnect() {
        // Verificar si el nodo debe auto-conectarse
        const saved = localStorage.getItem('pulsemesh_autoconnect');
        return saved !== 'false';
    }
    
    async connect() {
        if (this.isConnected) {
            console.log('ℹ️ Ya conectado al servidor de señalización');
            return;
        }
        
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        
        console.log(`🔌 Conectando al servidor de señalización: ${this.config.URL}`);
        
        try {
            this.socket = new WebSocket(this.config.URL);
            
            this.socket.onopen = () => this.handleOpen();
            this.socket.onmessage = (event) => this.handleMessage(event);
            this.socket.onclose = (event) => this.handleClose(event);
            this.socket.onerror = (error) => this.handleError(error);
            
        } catch (error) {
            console.error('❌ Error creando conexión WebSocket:', error);
            this.scheduleReconnect();
        }
    }
    
    handleOpen() {
        console.log('✅ Conectado al servidor de señalización');
        
        this.isConnected = true;
        this.reconnectAttempts = 0;
        
        // Registrar nodo
        this.registerNode();
        
        // Iniciar heartbeat
        this.startHeartbeat();
        
        // Procesar cola de mensajes pendientes
        this.processQueue();
        
        this.emit('connected', {
            url: this.config.URL,
            timestamp: Date.now(),
            nodeId: this.nodeId
        });
    }
    
    handleMessage(event) {
        try {
            const data = JSON.parse(event.data);
            this.processSignal(data);
        } catch (error) {
            console.error('❌ Error procesando mensaje del servidor:', error, event.data);
        }
    }
    
    handleClose(event) {
        console.log(`🔌 Desconectado del servidor de señalización: ${event.code} ${event.reason}`);
        
        this.isConnected = false;
        this.stopHeartbeat();
        
        // Limpiar socket
        if (this.socket) {
            this.socket.onopen = null;
            this.socket.onmessage = null;
            this.socket.onclose = null;
            this.socket.onerror = null;
            this.socket = null;
        }
        
        // Programar reconexión si no fue un cierre intencional
        if (event.code !== 1000) {
            this.scheduleReconnect();
        }
        
        this.emit('disconnected', {
            code: event.code,
            reason: event.reason,
            wasClean: event.wasClean,
            timestamp: Date.now()
        });
    }
    
    handleError(error) {
        console.error('💥 Error en WebSocket:', error);
        this.emit('error', { error, timestamp: Date.now() });
    }
    
    processSignal(signal) {
        const { type, from, data } = signal;
        
        console.log(`📨 Señal recibida [${type}] de ${from || 'servidor'}`);
        
        switch (type) {
            case 'welcome':
                this.handleWelcome(data);
                break;
                
            case 'nodes':
                this.handleNodesList(data);
                break;
                
            case 'offer':
            case 'answer':
            case 'ice-candidate':
                this.forwardToWebRTC(signal);
                break;
                
            case 'ping':
                this.handlePing(data);
                break;
                
            case 'error':
                this.handleServerError(data);
                break;
                
            default:
                console.warn(`⚠️ Tipo de señal desconocido: ${type}`);
        }
    }
    
    handleWelcome(data) {
        const { sessionId, nodes, timestamp } = data;
        
        this.sessionId = sessionId;
        
        console.log(`🎉 Bienvenido al servidor de señalización. Sesión: ${sessionId}`);
        console.log(`👥 Nodos conectados: ${nodes.length}`);
        
        this.emit('registered', {
            sessionId,
            nodes,
            timestamp
        });
        
        // Notificar a WebRTC sobre nodos disponibles
        this.emit('nodes:available', nodes);
    }
    
    handleNodesList(nodes) {
        console.log(`📋 Lista de nodos actualizada: ${nodes.length} nodos`);
        this.emit('nodes:updated', nodes);
    }
    
    forwardToWebRTC(signal) {
        // Reenviar señal al módulo WebRTC
        window.dispatchEvent(new CustomEvent('webrtc:' + signal.type, {
            detail: {
                sender: signal.from,
                [signal.type]: signal.data
            }
        }));
    }
    
    handlePing(data) {
        // Responder pong
        this.send({
            type: 'pong',
            data: { timestamp: Date.now() }
        });
    }
    
    handleServerError(error) {
        console.error('❌ Error del servidor:', error);
        this.emit('server:error', error);
    }
    
    registerNode() {
        this.send({
            type: 'register',
            data: {
                nodeId: this.nodeId,
                capabilities: {
                    webrtc: true,
                    location: true,
                    encryption: true
                },
                timestamp: Date.now()
            }
        });
    }
    
    sendSignal(signal) {
        if (!this.isConnected) {
            // Encolar para enviar cuando se conecte
            this.queue.push(signal);
            return false;
        }
        
        this.send({
            type: 'signal',
            data: signal
        });
        
        return true;
    }
    
    send(message) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            console.warn('⚠️ WebSocket no está listo, encolando mensaje');
            this.queue.push(message);
            return false;
        }
        
        try {
            this.socket.send(JSON.stringify(message));
            return true;
        } catch (error) {
            console.error('❌ Error enviando mensaje:', error);
            this.queue.push(message);
            return false;
        }
    }
    
    processQueue() {
        while (this.queue.length > 0) {
            const message = this.queue.shift();
            if (!this.send(message)) {
                // Volver a encolar si falla
                this.queue.unshift(message);
                break;
            }
        }
    }
    
    startHeartbeat() {
        this.heartbeatInterval = setInterval(() => {
            this.send({
                type: 'ping',
                data: { timestamp: Date.now() }
            });
        }, 30000); // Cada 30 segundos
    }
    
    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }
    
    scheduleReconnect() {
        if (this.reconnectAttempts >= this.config.MAX_RECONNECT_ATTEMPTS) {
            console.error('🚫 Máximo de intentos de reconexión alcanzado');
            this.emit('reconnect:failed');
            return;
        }
        
        const delay = Math.min(
            this.config.RECONNECT_INTERVAL * Math.pow(1.5, this.reconnectAttempts),
            30000 // Máximo 30 segundos
        );
        
        this.reconnectAttempts++;
        
        console.log(`⏳ Reintentando conexión en ${delay}ms (intento ${this.reconnectAttempts})`);
        
        this.reconnectTimer = setTimeout(() => {
            this.connect();
        }, delay);
    }
    
    async disconnect() {
        console.log('👋 Desconectando del servidor de señalización...');
        
        this.stopHeartbeat();
        
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        
        if (this.socket) {
            // Enviar mensaje de desconexión
            this.send({
                type: 'disconnect',
                data: { reason: 'client_disconnect' }
            });
            
            // Cerrar conexión
            this.socket.close(1000, 'Client disconnected');
        }
        
        this.isConnected = false;
        this.emit('disconnecting');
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
        
        // También emitir globalmente
        window.dispatchEvent(new CustomEvent('signal:' + event, { detail: data }));
    }
    
    // Métodos públicos
    getStatus() {
        return {
            connected: this.isConnected,
            reconnectAttempts: this.reconnectAttempts,
            sessionId: this.sessionId,
            nodeId: this.nodeId,
            queueLength: this.queue.length
        };
    }
    
    getNodeId() {
        return this.nodeId;
    }
    
    setNodeId(nodeId) {
        this.nodeId = nodeId;
        
        // Re-registrar si está conectado
        if (this.isConnected) {
            this.registerNode();
        }
    }
    
    // Debug
    debug() {
        return {
            connected: this.isConnected,
            socketState: this.socket ? this.socket.readyState : null,
            reconnectAttempts: this.reconnectAttempts,
            sessionId: this.sessionId,
            nodeId: this.nodeId,
            queueLength: this.queue.length,
            config: this.config
        };
    }
}