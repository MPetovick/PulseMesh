// ===== GESTOR DE INTERFAZ DE USUARIO =====

export class UIService {
    constructor(config) {
        this.config = config;
        this.initialized = false;
    }
    
    async initialize() {
        console.log('🎨 Inicializando gestor de UI...');
        
        try {
            // Cargar tema guardado
            await this.loadTheme();
            
            // Configurar actualizaciones de estado
            this.setupStateUpdates();
            
            this.initialized = true;
            console.log('✅ Gestor de UI inicializado');
            
        } catch (error) {
            console.error('❌ Error inicializando UI:', error);
            throw error;
        }
    }
    
    async loadTheme() {
        const savedTheme = localStorage.getItem('pulsemesh_theme') || this.config.UI.THEME;
        document.documentElement.setAttribute('data-theme', savedTheme);
    }
    
    setupStateUpdates() {
        // Escuchar cambios de estado
        window.addEventListener('state:changed', (event) => {
            this.updateUI(event.detail);
        });
        
        // Escuchar eventos de red
        window.addEventListener('network:connected', () => {
            this.updateNetworkStatus('connected');
        });
        
        window.addEventListener('network:disconnected', () => {
            this.updateNetworkStatus('disconnected');
        });
    }
    
    updateUI(stateChange) {
        const { key, value } = stateChange;
        
        switch (key) {
            case 'nodeActive':
                this.updateNodeStatus(value);
                break;
                
            case 'networkStatus':
                this.updateNetworkStatus(value);
                break;
                
            case 'connections':
                this.updateConnectionCount(value.size);
                break;
                
            case 'stats':
                this.updateStats(value);
                break;
        }
    }
    
    updateNodeStatus(isActive) {
        const elements = {
            statusIndicator: document.getElementById('statusIndicator'),
            nodeStatusText: document.getElementById('nodeStatusText'),
            nodeToggleText: document.getElementById('nodeToggleText'),
            nodeStatusBadge: document.getElementById('nodeStatusBadge')
        };
        
        if (isActive) {
            elements.statusIndicator?.classList.add('active');
            elements.nodeStatusText && (elements.nodeStatusText.textContent = 'Activo');
            elements.nodeToggleText && (elements.nodeToggleText.textContent = 'Desactivar Nodo');
            elements.nodeStatusBadge?.classList.add('active');
        } else {
            elements.statusIndicator?.classList.remove('active');
            elements.nodeStatusText && (elements.nodeStatusText.textContent = 'Inactivo');
            elements.nodeToggleText && (elements.nodeToggleText.textContent = 'Activar Nodo');
            elements.nodeStatusBadge?.classList.remove('active');
        }
    }
    
    updateNetworkStatus(status) {
        const elements = {
            statusIndicator: document.getElementById('statusIndicator'),
            nodeStatusText: document.getElementById('nodeStatusText'),
            nodeCount: document.getElementById('nodeCount')
        };
        
        const statusConfig = {
            connected: { class: 'active', text: 'Conectado', color: 'success' },
            connecting: { class: 'connecting', text: 'Conectando...', color: 'warning' },
            disconnected: { class: '', text: 'Desconectado', color: 'danger' }
        };
        
        const config = statusConfig[status] || statusConfig.disconnected;
        
        if (elements.statusIndicator) {
            elements.statusIndicator.className = 'status-indicator';
            if (config.class) elements.statusIndicator.classList.add(config.class);
        }
        
        if (elements.nodeStatusText) {
            elements.nodeStatusText.textContent = config.text;
        }
    }
    
    updateConnectionCount(count) {
        const elements = {
            connectionsCount: document.getElementById('connectionsCount'),
            nodeCount: document.getElementById('nodeCount'),
            mapNodeCount: document.getElementById('mapNodeCount'),
            activeNodesBadge: document.getElementById('activeNodesBadge')
        };
        
        elements.connectionsCount && (elements.connectionsCount.textContent = count);
        elements.nodeCount && (elements.nodeCount.textContent = `${count} nodos`);
        elements.mapNodeCount && (elements.mapNodeCount.textContent = count);
        elements.activeNodesBadge && (elements.activeNodesBadge.textContent = count);
    }
    
    updateStats(stats) {
        // Actualizar estadísticas en la UI
        const uptimeElement = document.getElementById('nodeUptime');
        if (uptimeElement && stats.uptime) {
            const hours = Math.floor(stats.uptime / 3600000);
            const minutes = Math.floor((stats.uptime % 3600000) / 60000);
            const seconds = Math.floor((stats.uptime % 60000) / 1000);
            uptimeElement.textContent = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }
        
        // Actualizar contadores de mensajes
        const transitBadge = document.getElementById('transitMessagesBadge');
        if (transitBadge && stats.messagesInTransit !== undefined) {
            transitBadge.textContent = stats.messagesInTransit;
        }
    }
    
    showNotification(title, message, type = 'info') {
        // Crear notificación
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-header">
                <div class="notification-title">
                    <i class="fas fa-${this.getNotificationIcon(type)}"></i>
                    ${title}
                </div>
                <button class="notification-close">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="notification-body">${message}</div>
        `;
        
        document.body.appendChild(notification);
        
        // Auto-remover
        setTimeout(() => {
            notification.style.opacity = '0';
            setTimeout(() => notification.remove(), 300);
        }, 5000);
        
        // Cerrar manualmente
        notification.querySelector('.notification-close').addEventListener('click', () => {
            notification.style.opacity = '0';
            setTimeout(() => notification.remove(), 300);
        });
    }
    
    getNotificationIcon(type) {
        const icons = {
            success: 'check-circle',
            error: 'exclamation-circle',
            warning: 'exclamation-triangle',
            info: 'info-circle'
        };
        return icons[type] || 'info-circle';
    }
    
    renderInitialState() {
        // Renderizar estado inicial desde el state manager
        if (window.PulseMesh && window.PulseMesh.getService('state')) {
            const state = window.PulseMesh.getService('state');
            
            // Actualizar estado del nodo
            this.updateNodeStatus(state.get('nodeActive'));
            
            // Actualizar conexiones
            const connections = state.get('connections');
            this.updateConnectionCount(connections ? connections.size : 0);
            
            // Actualizar estadísticas
            this.updateStats(state.get('stats') || {});
        }
    }
}