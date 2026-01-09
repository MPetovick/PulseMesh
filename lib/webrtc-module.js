// ===== WEBRTC ENTERPRISE =====
// Conexiones P2P reales con manejo de NAT y TURN

export class WebRTCService {
    constructor(config) {
        this.config = config.WEBRTC;
        this.connections = new Map();
        this.dataChannels = new Map();
        this.peerConnections = new Map();
        this.iceCandidates = new Map();
        this.statsCollector = new Map();
        this.isInitialized = false;
        this.listeners = new Map();
        
        // Estadísticas
        this.stats = {
            connectionsAttempted: 0,
            connectionsSuccessful: 0,
            connectionsFailed: 0,
            bytesSent: 0,
            bytesReceived: 0,
            messagesSent: 0,
            messagesReceived: 0
        };
    }
    
    async initialize() {
        console.log('🌐 Inicializando servicio WebRTC...');
        
        if (!this.isWebRTCAvailable()) {
            throw new Error('WebRTC no está disponible en este navegador');
        }
        
        try {
            // Verificar permisos
            await this.checkPermissions();
            
            // Configurar manejadores globales
            this.setupGlobalHandlers();
            
            this.isInitialized = true;
            console.log('✅ Servicio WebRTC inicializado');
            
        } catch (error) {
            console.error('❌ Error inicializando WebRTC:', error);
            throw error;
        }
    }
    
    isWebRTCAvailable() {
        return typeof RTCPeerConnection !== 'undefined' &&
               typeof RTCSessionDescription !== 'undefined' &&
               typeof RTCIceCandidate !== 'undefined';
    }
    
    async checkPermissions() {
        // Verificar permisos para micrófono/cámara (aunque no los usemos)
        try {
            const micPermission = await navigator.permissions.query({ name: 'microphone' });
            const cameraPermission = await navigator.permissions.query({ name: 'camera' });
            
            if (micPermission.state === 'denied' || cameraPermission.state === 'denied') {
                console.warn('⚠️ Permisos de medios denegados, algunas funciones pueden no estar disponibles');
            }
        } catch (error) {
            // Navegadores que no soportan permissions API
            console.log('ℹ️ Permissions API no disponible');
        }
    }
    
    setupGlobalHandlers() {
        // Manejador para conexiones entrantes
        window.addEventListener('webrtc:offer', (event) => {
            this.handleIncomingOffer(event.detail);
        });
        
        window.addEventListener('webrtc:answer', (event) => {
            this.handleIncomingAnswer(event.detail);
        });
        
        window.addEventListener('webrtc:icecandidate', (event) => {
            this.handleIncomingICECandidate(event.detail);
        });
    }
    
    async connectToNode(nodeId, signalData) {
        this.stats.connectionsAttempted++;
        
        console.log(`🔗 Intentando conexión con nodo: ${nodeId}`);
        
        try {
            // Crear conexión PeerConnection
            const peerConnection = this.createPeerConnection(nodeId);
            this.peerConnections.set(nodeId, peerConnection);
            
            // Crear canal de datos
            const dataChannel = peerConnection.createDataChannel(
                'pulsemesh-data',
                this.config.DATA_CHANNEL_CONFIG
            );
            
            this.setupDataChannel(dataChannel, nodeId);
            this.dataChannels.set(nodeId, dataChannel);
            
            // Crear oferta
            const offer = await peerConnection.createOffer({
                offerToReceiveAudio: false,
                offerToReceiveVideo: false
            });
            
            await peerConnection.setLocalDescription(offer);
            
            // Esperar a que se generen candidatos ICE
            await this.waitForICECandidates(peerConnection, nodeId);
            
            // Enviar oferta a través del servidor de señalización
            await this.sendSignal({
                type: 'offer',
                target: nodeId,
                sender: this.getNodeId(),
                offer: peerConnection.localDescription
            });
            
            this.stats.connectionsSuccessful++;
            
            return {
                success: true,
                connectionId: nodeId,
                offer: peerConnection.localDescription
            };
            
        } catch (error) {
            console.error(`❌ Error conectando con ${nodeId}:`, error);
            this.stats.connectionsFailed++;
            
            this.cleanupConnection(nodeId);
            
            return {
                success: false,
                error: error.message,
                nodeId
            };
        }
    }
    
    createPeerConnection(nodeId) {
        const config = {
            iceServers: this.config.ICE_SERVERS,
            iceTransportPolicy: 'all',
            bundlePolicy: 'max-bundle',
            rtcpMuxPolicy: 'require'
        };
        
        const peerConnection = new RTCPeerConnection(config);
        
        // Configurar event handlers
        this.setupPeerConnectionHandlers(peerConnection, nodeId);
        
        return peerConnection;
    }
    
    setupPeerConnectionHandlers(peerConnection, nodeId) {
        // ICE Candidate
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.handleICECandidate(event.candidate, nodeId);
            }
        };
        
        // ICE Connection State
        peerConnection.oniceconnectionstatechange = () => {
            const state = peerConnection.iceConnectionState;
            console.log(`🧊 Estado ICE con ${nodeId}: ${state}`);
            
            this.emit('ice:stateChange', { nodeId, state });
            
            if (state === 'failed' || state === 'disconnected') {
                this.handleConnectionFailure(nodeId);
            }
        };
        
        // Connection State
        peerConnection.onconnectionstatechange = () => {
            const state = peerConnection.connectionState;
            console.log(`🔄 Estado conexión con ${nodeId}: ${state}`);
            
            this.emit('connection:stateChange', { nodeId, state });
        };
        
        // Signaling State
        peerConnection.onsignalingstatechange = () => {
            console.log(`📶 Estado señalización con ${nodeId}: ${peerConnection.signalingState}`);
        };
        
        // Negotiation Needed
        peerConnection.onnegotiationneeded = async () => {
            console.log(`🤝 Negociación necesaria con ${nodeId}`);
            await this.handleRenegotiation(nodeId);
        };
        
        // Track (para audio/video, aunque no usamos)
        peerConnection.ontrack = (event) => {
            console.log(`🎬 Track recibido de ${nodeId}:`, event.track.kind);
        };
    }
    
    setupDataChannel(dataChannel, nodeId) {
        dataChannel.onopen = () => {
            console.log(`✅ Canal de datos abierto con ${nodeId}`);
            
            this.connections.set(nodeId, {
                id: nodeId,
                connected: true,
                connectedAt: Date.now(),
                lastActivity: Date.now(),
                channel: dataChannel
            });
            
            this.emit('connection:established', {
                nodeId,
                timestamp: Date.now(),
                channel: dataChannel
            });
        };
        
        dataChannel.onmessage = async (event) => {
            this.stats.bytesReceived += event.data.length;
            this.stats.messagesReceived++;
            
            this.connections.get(nodeId).lastActivity = Date.now();
            
            try {
                const message = JSON.parse(event.data);
                await this.handleIncomingMessage(message, nodeId);
            } catch (error) {
                console.error(`❌ Error procesando mensaje de ${nodeId}:`, error);
            }
        };
        
        dataChannel.onclose = () => {
            console.log(`❌ Canal de datos cerrado con ${nodeId}`);
            this.handleConnectionClosed(nodeId);
        };
        
        dataChannel.onerror = (error) => {
            console.error(`💥 Error en canal de datos con ${nodeId}:`, error);
            this.handleConnectionError(nodeId, error);
        };
        
        // Buffering
        dataChannel.bufferedAmountLowThreshold = 65536; // 64KB
        dataChannel.onbufferedamountlow = () => {
            console.log(`📊 Buffer bajo en ${nodeId}`);
        };
    }
    
    async handleIncomingOffer({ sender, offer }) {
        console.log(`📨 Oferta recibida de ${sender}`);
        
        try {
            const peerConnection = this.createPeerConnection(sender);
            this.peerConnections.set(sender, peerConnection);
            
            await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
            
            // Crear respuesta
            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);
            
            // Configurar canal de datos entrante
            peerConnection.ondatachannel = (event) => {
                const dataChannel = event.channel;
                this.setupDataChannel(dataChannel, sender);
                this.dataChannels.set(sender, dataChannel);
            };
            
            // Enviar respuesta
            await this.sendSignal({
                type: 'answer',
                target: sender,
                sender: this.getNodeId(),
                answer: peerConnection.localDescription
            });
            
            this.emit('connection:incoming', { nodeId: sender, offer });
            
        } catch (error) {
            console.error(`❌ Error manejando oferta de ${sender}:`, error);
            this.cleanupConnection(sender);
        }
    }
    
    async handleIncomingAnswer({ sender, answer }) {
        console.log(`📨 Respuesta recibida de ${sender}`);
        
        const peerConnection = this.peerConnections.get(sender);
        if (!peerConnection) {
            console.warn(`⚠️ Conexión no encontrada para ${sender}`);
            return;
        }
        
        try {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
        } catch (error) {
            console.error(`❌ Error manejando respuesta de ${sender}:`, error);
        }
    }
    
    async handleIncomingICECandidate({ sender, candidate }) {
        console.log(`🧊 Candidato ICE recibido de ${sender}`);
        
        const peerConnection = this.peerConnections.get(sender);
        if (!peerConnection) {
            // Almacenar candidato para cuando se cree la conexión
            if (!this.iceCandidates.has(sender)) {
                this.iceCandidates.set(sender, []);
            }
            this.iceCandidates.get(sender).push(candidate);
            return;
        }
        
        try {
            await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
            console.error(`❌ Error añadiendo candidato ICE de ${sender}:`, error);
        }
    }
    
    async handleICECandidate(candidate, nodeId) {
        console.log(`🧊 Enviando candidato ICE a ${nodeId}`);
        
        await this.sendSignal({
            type: 'ice-candidate',
            target: nodeId,
            sender: this.getNodeId(),
            candidate
        });
    }
    
    async waitForICECandidates(peerConnection, nodeId, timeout = 10000) {
        return new Promise((resolve, reject) => {
            const checkInterval = setInterval(() => {
                if (peerConnection.iceGatheringState === 'complete') {
                    clearInterval(checkInterval);
                    clearTimeout(timeoutId);
                    resolve();
                }
            }, 100);
            
            const timeoutId = setTimeout(() => {
                clearInterval(checkInterval);
                console.warn(`⚠️ Timeout esperando candidatos ICE para ${nodeId}`);
                resolve(); // Resolvemos igualmente para no bloquear
            }, timeout);
        });
    }
    
    async sendMessage(nodeId, message) {
        const connection = this.connections.get(nodeId);
        if (!connection || !connection.connected) {
            throw new Error(`No hay conexión con ${nodeId}`);
        }
        
        const dataChannel = this.dataChannels.get(nodeId);
        if (!dataChannel || dataChannel.readyState !== 'open') {
            throw new Error(`Canal de datos no disponible para ${nodeId}`);
        }
        
        try {
            const messageStr = typeof message === 'string' ? message : JSON.stringify(message);
            dataChannel.send(messageStr);
            
            this.stats.bytesSent += messageStr.length;
            this.stats.messagesSent++;
            connection.lastActivity = Date.now();
            
            this.emit('message:sent', { nodeId, message, timestamp: Date.now() });
            
            return true;
        } catch (error) {
            console.error(`❌ Error enviando mensaje a ${nodeId}:`, error);
            throw error;
        }
    }
    
    async broadcastMessage(message, excludeNodes = []) {
        const promises = [];
        
        this.connections.forEach((connection, nodeId) => {
            if (connection.connected && !excludeNodes.includes(nodeId)) {
                promises.push(
                    this.sendMessage(nodeId, message).catch(error => {
                        console.warn(`⚠️ Error enviando broadcast a ${nodeId}:`, error.message);
                        return { nodeId, success: false, error: error.message };
                    })
                );
            }
        });
        
        const results = await Promise.allSettled(promises);
        
        return results.map(result => result.value || result.reason);
    }
    
    async handleIncomingMessage(message, senderId) {
        // Despachar según tipo de mensaje
        switch (message.type) {
            case 'text':
                this.emit('message:text', { senderId, message });
                break;
                
            case 'location':
                this.emit('message:location', { senderId, message });
                break;
                
            case 'file':
                this.emit('message:file', { senderId, message });
                break;
                
            case 'signal':
                // Reenviar señalización
                await this.handleSignalMessage(message, senderId);
                break;
                
            default:
                console.warn(`⚠️ Tipo de mensaje desconocido de ${senderId}:`, message.type);
        }
    }
    
    async handleSignalMessage(message, senderId) {
        // Reenviar señales a otros nodos (para red mesh)
        const { target, signal } = message;
        
        if (target && target !== this.getNodeId()) {
            // Reenviar al nodo destino
            await this.sendMessage(target, {
                type: 'signal',
                sender: senderId,
                signal
            });
        }
    }
    
    async handleRenegotiation(nodeId) {
        console.log(`🤝 Re-negociando conexión con ${nodeId}`);
        
        try {
            const peerConnection = this.peerConnections.get(nodeId);
            const offer = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offer);
            
            await this.sendSignal({
                type: 'offer',
                target: nodeId,
                sender: this.getNodeId(),
                offer: peerConnection.localDescription
            });
            
        } catch (error) {
            console.error(`❌ Error en re-negociación con ${nodeId}:`, error);
        }
    }
    
    handleConnectionClosed(nodeId) {
        this.connections.delete(nodeId);
        this.dataChannels.delete(nodeId);
        this.cleanupPeerConnection(nodeId);
        
        this.emit('connection:closed', { nodeId, timestamp: Date.now() });
    }
    
    handleConnectionFailure(nodeId) {
        console.warn(`⚠️ Conexión fallida con ${nodeId}`);
        
        // Intentar reconexión
        setTimeout(() => {
            this.attemptReconnection(nodeId);
        }, 5000);
        
        this.emit('connection:failed', { nodeId, timestamp: Date.now() });
    }
    
    handleConnectionError(nodeId, error) {
        console.error(`💥 Error de conexión con ${nodeId}:`, error);
        this.emit('connection:error', { nodeId, error, timestamp: Date.now() });
    }
    
    async attemptReconnection(nodeId) {
        console.log(`🔄 Intentando reconexión con ${nodeId}`);
        
        const connection = this.connections.get(nodeId);
        if (connection && connection.connected) {
            return; // Ya está conectado
        }
        
        // Limpiar conexión anterior
        this.cleanupConnection(nodeId);
        
        // Intentar nueva conexión
        await this.connectToNode(nodeId);
    }
    
    cleanupConnection(nodeId) {
        this.cleanupPeerConnection(nodeId);
        this.connections.delete(nodeId);
        this.dataChannels.delete(nodeId);
        this.iceCandidates.delete(nodeId);
        this.statsCollector.delete(nodeId);
    }
    
    cleanupPeerConnection(nodeId) {
        const peerConnection = this.peerConnections.get(nodeId);
        if (peerConnection) {
            peerConnection.close();
            this.peerConnections.delete(nodeId);
        }
    }
    
    async sendSignal(signal) {
        // Enviar señal a través del servidor de señalización
        window.dispatchEvent(new CustomEvent('signal:send', { detail: signal }));
    }
    
    getNodeId() {
        // Obtener ID del nodo actual (debería venir del state manager)
        return window.PulseMesh?.getService('state')?.get('nodeId') || 'unknown';
    }
    
    // Métodos públicos
    getConnections() {
        return Array.from(this.connections.values()).filter(c => c.connected);
    }
    
    getConnection(nodeId) {
        return this.connections.get(nodeId);
    }
    
    isConnected(nodeId) {
        const connection = this.connections.get(nodeId);
        return connection && connection.connected;
    }
    
    async disconnectFrom(nodeId) {
        const connection = this.connections.get(nodeId);
        if (connection && connection.channel) {
            connection.channel.close();
        }
        
        this.cleanupConnection(nodeId);
        
        this.emit('connection:disconnected', { nodeId, timestamp: Date.now() });
    }
    
    async disconnectAll() {
        const disconnectPromises = [];
        
        this.connections.forEach((connection, nodeId) => {
            disconnectPromises.push(this.disconnectFrom(nodeId));
        });
        
        await Promise.allSettled(disconnectPromises);
        
        this.emit('connections:allDisconnected');
    }
    
    async startDiscovery() {
        // Iniciar descubrimiento de nodos
        console.log('🔍 Iniciando descubrimiento de nodos...');
        
        // Enviar señal de presencia
        await this.broadcastMessage({
            type: 'discovery',
            nodeId: this.getNodeId(),
            timestamp: Date.now()
        });
        
        this.emit('discovery:started');
    }
    
    // Estadísticas y monitoreo
    collectStats() {
        const stats = {
            ...this.stats,
            activeConnections: this.getConnections().length,
            peerConnections: this.peerConnections.size,
            dataChannels: this.dataChannels.size
        };
        
        // Recolectar estadísticas de cada conexión
        this.peerConnections.forEach(async (pc, nodeId) => {
            try {
                const connectionStats = await pc.getStats();
                this.statsCollector.set(nodeId, connectionStats);
            } catch (error) {
                console.warn(`⚠️ Error obteniendo stats de ${nodeId}:`, error);
            }
        });
        
        return stats;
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
    
    // Debug
    debug() {
        return {
            initialized: this.isInitialized,
            connections: Array.from(this.connections.entries()).map(([id, conn]) => ({
                id,
                connected: conn.connected,
                connectedAt: conn.connectedAt,
                lastActivity: conn.lastActivity
            })),
            stats: this.stats,
            iceServers: this.config.ICE_SERVERS
        };
    }
}