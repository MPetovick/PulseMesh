// ===== GESTOR DE ESTADO ENTERPRISE =====
// Patrón Observer con estado inmutable

export class AppStateManager {
    constructor(config) {
        this.config = config;
        this.state = new Map();
        this.listeners = new Map();
        this.history = [];
        this.maxHistory = 100;
        this.isPersisting = false;
        
        // Estado inicial
        this.initialState = {
            // Nodo
            nodeId: null,
            nodeName: 'Nodo PulseMesh',
            nodeActive: false,
            nodeLocation: null,
            
            // Red
            networkStatus: 'disconnected',
            networkMetrics: {
                connectivity: 0,
                latency: 0,
                throughput: 0,
                stability: 0
            },
            
            // Conexiones
            connections: new Map(),
            connectionStats: {
                total: 0,
                active: 0,
                failed: 0
            },
            
            // Mensajes
            messageQueue: [],
            pendingMessages: 0,
            
            // Estadísticas
            stats: {
                messagesSent: 0,
                messagesReceived: 0,
                bytesSent: 0,
                bytesReceived: 0,
                connectionsMade: 0,
                uptime: 0
            },
            
            // UI
            theme: 'dark',
            currentView: 'map',
            notifications: [],
            alerts: 0,
            
            // Sistema
            lastUpdate: Date.now(),
            startupTime: Date.now(),
            errors: []
        };
    }
    
    async initialize() {
        console.log('🔄 Inicializando gestor de estado...');
        
        try {
            // Cargar estado persistente
            await this.loadPersistentState();
            
            // Generar ID de nodo si no existe
            if (!this.state.get('nodeId')) {
                this.generateNodeId();
            }
            
            // Iniciar monitores
            this.startMonitors();
            
            console.log('✅ Gestor de estado inicializado');
            
        } catch (error) {
            console.error('❌ Error inicializando gestor de estado:', error);
            throw error;
        }
    }
    
    generateNodeId() {
        const timestamp = Date.now().toString(36);
        const random = Math.random().toString(36).substring(2, 15);
        const nodeId = `node-${timestamp}-${random}`.substring(0, 32);
        
        this.set('nodeId', nodeId);
        return nodeId;
    }
    
    async loadPersistentState() {
        try {
            const saved = localStorage.getItem('pulsemesh_state');
            if (saved) {
                const parsed = JSON.parse(saved);
                
                // Validar y cargar estado
                Object.keys(this.initialState).forEach(key => {
                    if (parsed[key] !== undefined) {
                        this.state.set(key, parsed[key]);
                    } else {
                        this.state.set(key, this.initialState[key]);
                    }
                });
                
                // Restaurar estructuras complejas
                if (parsed.connections) {
                    this.state.set('connections', new Map(Object.entries(parsed.connections)));
                }
                
                console.log('📥 Estado persistente cargado');
            } else {
                // Estado inicial
                Object.entries(this.initialState).forEach(([key, value]) => {
                    this.state.set(key, value);
                });
            }
            
        } catch (error) {
            console.warn('⚠️ Error cargando estado persistente, usando estado inicial:', error);
            Object.entries(this.initialState).forEach(([key, value]) => {
                this.state.set(key, value);
            });
        }
    }
    
    async persist() {
        if (this.isPersisting) return;
        
        this.isPersisting = true;
        
        try {
            const stateObj = Object.fromEntries(this.state);
            
            // Convertir Map a objeto serializable
            stateObj.connections = Object.fromEntries(stateObj.connections);
            
            // Limpiar datos temporales
            delete stateObj.messageQueue;
            delete stateObj.notifications;
            
            localStorage.setItem('pulsemesh_state', JSON.stringify(stateObj));
            
            this.emit('state:persisted', {
                timestamp: Date.now(),
                size: JSON.stringify(stateObj).length
            });
            
        } catch (error) {
            console.error('❌ Error persistiendo estado:', error);
        } finally {
            this.isPersisting = false;
        }
    }
    
    set(key, value) {
        const oldValue = this.state.get(key);
        
        // Solo actualizar si el valor cambió
        if (JSON.stringify(oldValue) !== JSON.stringify(value)) {
            // Guardar en historial
            this.history.push({
                timestamp: Date.now(),
                key,
                oldValue,
                newValue: value
            });
            
            // Limitar historial
            if (this.history.length > this.maxHistory) {
                this.history.shift();
            }
            
            // Actualizar estado
            this.state.set(key, value);
            this.state.set('lastUpdate', Date.now());
            
            // Emitir evento
            this.emit('state:changed', { key, value, oldValue });
            
            // Persistir cambios importantes
            if (this.shouldPersistKey(key)) {
                setTimeout(() => this.persist(), 1000);
            }
        }
    }
    
    get(key, defaultValue = null) {
        return this.state.get(key) ?? defaultValue;
    }
    
    update(key, updater) {
        const current = this.get(key);
        const updated = updater(current);
        this.set(key, updated);
    }
    
    updateStats(statKey, increment = 1) {
        this.update('stats', (stats) => {
            if (stats[statKey] !== undefined) {
                stats[statKey] += increment;
            }
            return stats;
        });
    }
    
    addConnection(nodeId, data) {
        this.update('connections', (connections) => {
            connections.set(nodeId, {
                ...data,
                connectedAt: Date.now(),
                lastSeen: Date.now()
            });
            return connections;
        });
        
        this.updateConnectionStats();
    }
    
    removeConnection(nodeId) {
        this.update('connections', (connections) => {
            connections.delete(nodeId);
            return connections;
        });
        
        this.updateConnectionStats();
    }
    
    updateConnectionStats() {
        const connections = Array.from(this.get('connections').values());
        
        this.set('connectionStats', {
            total: connections.length,
            active: connections.filter(c => c.status === 'connected').length,
            failed: connections.filter(c => c.status === 'failed').length
        });
    }
    
    addNotification(notification) {
        const notifications = this.get('notifications', []);
        notifications.unshift({
            ...notification,
            id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            timestamp: Date.now(),
            read: false
        });
        
        // Limitar a 50 notificaciones
        if (notifications.length > 50) {
            notifications.pop();
        }
        
        this.set('notifications', notifications);
        this.set('alerts', notifications.filter(n => !n.read).length);
    }
    
    markNotificationRead(notificationId) {
        this.update('notifications', (notifications) => {
            return notifications.map(notif => 
                notif.id === notificationId ? { ...notif, read: true } : notif
            );
        });
        
        this.set('alerts', this.get('notifications').filter(n => !n.read).length);
    }
    
    addError(error) {
        const errors = this.get('errors', []);
        errors.push({
            message: error.message,
            stack: error.stack,
            timestamp: Date.now(),
            context: error.context || {}
        });
        
        // Limitar a 100 errores
        if (errors.length > 100) {
            errors.shift();
        }
        
        this.set('errors', errors);
    }
    
    shouldPersistKey(key) {
        const persistKeys = [
            'nodeId', 'nodeName', 'nodeActive', 'nodeLocation',
            'stats', 'theme', 'connections'
        ];
        
        return persistKeys.includes(key);
    }
    
    startMonitors() {
        // Monitor de uptime
        setInterval(() => {
            this.update('stats', (stats) => {
                stats.uptime = Date.now() - this.get('startupTime');
                return stats;
            });
        }, 60000);
        
        // Auto-persistencia
        setInterval(() => {
            this.persist();
        }, 30000);
    }
    
    // Patrón Observer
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
    
    // Métodos de utilidad
    getStateSnapshot() {
        return Object.fromEntries(this.state);
    }
    
    getHistory() {
        return [...this.history];
    }
    
    reset() {
        this.state.clear();
        this.history = [];
        Object.entries(this.initialState).forEach(([key, value]) => {
            this.state.set(key, value);
        });
        
        localStorage.removeItem('pulsemesh_state');
        this.emit('state:reset');
    }
    
    // Debug
    debug() {
        return {
            stateSize: this.state.size,
            historySize: this.history.length,
            listeners: Array.from(this.listeners.keys()).map(key => ({
                event: key,
                count: this.listeners.get(key).size
            })),
            memory: this.getMemoryUsage()
        };
    }
    
    getMemoryUsage() {
        const stateStr = JSON.stringify(Object.fromEntries(this.state));
        const historyStr = JSON.stringify(this.history);
        return {
            state: Math.round(stateStr.length / 1024) + ' KB',
            history: Math.round(historyStr.length / 1024) + ' KB',
            total: Math.round((stateStr.length + historyStr.length) / 1024) + ' KB'
        };
    }
}