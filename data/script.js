// Configuration globale
let currentConfig = {
    dmxMode: 0,      // 0=single, 1=rainbow, 2=rainbow+intensity, 6=group, 255=test
    red: 255,
    green: 0,
    blue: 0,
    intensity: 255,
    speed: 128,
    groupNumber: 0,
    ledCount: 10,
    dmxOffset: 0
};

// État de l'interface
let currentScreen = 'colors';
let currentColorMode = 'single';

// ===========================================
// NAVIGATION ENTRE ÉCRANS
// ===========================================

function showScreen(screenName) {
    // Masquer tous les écrans
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    
    // Désactiver tous les boutons de navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Afficher l'écran sélectionné
    document.getElementById(screenName).classList.add('active');
    document.getElementById('nav-' + screenName).classList.add('active');
    
    currentScreen = screenName;
}

function showColorMode(modeName) {
    // Masquer tous les modes de couleur
    document.querySelectorAll('.color-mode').forEach(mode => {
        mode.classList.remove('active');
    });
    
    // Désactiver tous les boutons de sous-navigation
    document.querySelectorAll('.sub-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Afficher le mode sélectionné
    document.getElementById(modeName + '-mode').classList.add('active');
    document.getElementById('color-' + modeName).classList.add('active');
    
    currentColorMode = modeName;
    
    // Mettre à jour le mode DMX
    switch(modeName) {
        case 'single':
            currentConfig.dmxMode = 0;
            break;
        case 'group':
            currentConfig.dmxMode = 6;
            // Charger les couleurs du groupe actuel
            setTimeout(() => selectGroupNumber(currentGroupNumber), 100);
            break;
        case 'fx':
            // Mode FX par défaut = rainbow
            if (currentConfig.dmxMode !== 1 && currentConfig.dmxMode !== 2 && currentConfig.dmxMode !== 255) {
                currentConfig.dmxMode = 1;
            }
            break;
    }
}

// ===========================================
// WEB CONTROL
// ===========================================

async function toggleWebControl() {
    const switchElement = document.getElementById('webControlSwitch');
    const isEnabled = switchElement.checked;
    
    try {
        const command = isEnabled ? 'enable_web_control' : 'disable_web_control';
        const response = await fetch('/api/dmx', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ command: command })
        });
        
        if (response.ok) {
            const result = await response.json();
            showStatus(isEnabled ? '✅ Web Control ON' : '⚠️ Web Control OFF', isEnabled ? 'success' : 'info');
            updateInterfaceForWebControl(isEnabled);
        } else {
            throw new Error('HTTP ' + response.status);
        }
    } catch (error) {
        showStatus('❌ Error: ' + error.message, 'error');
        // Revert switch state on error
        switchElement.checked = !isEnabled;
    }
}

function updateInterfaceForWebControl(isEnabled) {
    // Visual feedback could be added here
    if (isEnabled) {
        document.body.classList.add('web-control-active');
    } else {
        document.body.classList.remove('web-control-active');
    }
}

async function loadWebControlStatus() {
    try {
        const response = await fetch('/api/webcontrol');
        if (response.ok) {
            const data = await response.json();
            const switchEl = document.getElementById('webControlSwitch');
            if (switchEl) {
                switchEl.checked = data.web_control_enabled || false;
            }
            updateInterfaceForWebControl(data.web_control_enabled || false);
        }
    } catch (error) {
        console.warn('Could not load web control status:', error);
    }
}

// ===========================================
// SINGLE COLOR MODE
// ===========================================

function updateColor() {
    currentConfig.red = parseInt(document.getElementById('redSlider').value);
    currentConfig.green = parseInt(document.getElementById('greenSlider').value);
    currentConfig.blue = parseInt(document.getElementById('blueSlider').value);
    
    // Update displays
    document.getElementById('redValue').textContent = currentConfig.red;
    document.getElementById('greenValue').textContent = currentConfig.green;
    document.getElementById('blueValue').textContent = currentConfig.blue;
    
    // Update color picker
    const hex = `#${currentConfig.red.toString(16).padStart(2, '0')}${currentConfig.green.toString(16).padStart(2, '0')}${currentConfig.blue.toString(16).padStart(2, '0')}`;
    document.getElementById('colorPicker').value = hex;
    
    // Envoi automatique en mode single
    if (currentColorMode === 'single') {
        autoSendDMXValues();
    }
}

function updateColorFromPicker() {
    const hex = document.getElementById('colorPicker').value;
    const r = parseInt(hex.substr(1, 2), 16);
    const g = parseInt(hex.substr(3, 2), 16);
    const b = parseInt(hex.substr(5, 2), 16);
    
    currentConfig.red = r;
    currentConfig.green = g;
    currentConfig.blue = b;
    
    // Update sliders
    document.getElementById('redSlider').value = r;
    document.getElementById('greenSlider').value = g;
    document.getElementById('blueSlider').value = b;
    
    // Update displays
    document.getElementById('redValue').textContent = r;
    document.getElementById('greenValue').textContent = g;
    document.getElementById('blueValue').textContent = b;
    
    // Envoi automatique en mode single
    if (currentColorMode === 'single') {
        autoSendDMXValues();
    }
}



// ===========================================
// GROUP COLOR MODE
// ===========================================

function updateGroup() {
    currentConfig.groupNumber = parseInt(document.getElementById('groupNumber').value);
}

function updateGroupColor() {
    currentConfig.red = parseInt(document.getElementById('groupRedSlider').value);
    currentConfig.green = parseInt(document.getElementById('groupGreenSlider').value);
    currentConfig.blue = parseInt(document.getElementById('groupBlueSlider').value);
    
    // Update displays
    document.getElementById('groupRedValue').textContent = currentConfig.red;
    document.getElementById('groupGreenValue').textContent = currentConfig.green;
    document.getElementById('groupBlueValue').textContent = currentConfig.blue;
    
    // Update color picker
    const hex = `#${currentConfig.red.toString(16).padStart(2, '0')}${currentConfig.green.toString(16).padStart(2, '0')}${currentConfig.blue.toString(16).padStart(2, '0')}`;
    document.getElementById('groupColorPicker').value = hex;
    
    // Envoi automatique en mode group
    if (currentColorMode === 'group') {
        autoSendDMXValues();
    }
}

function updateGroupColorFromPicker() {
    const hex = document.getElementById('groupColorPicker').value;
    const r = parseInt(hex.substr(1, 2), 16);
    const g = parseInt(hex.substr(3, 2), 16);
    const b = parseInt(hex.substr(5, 2), 16);
    
    currentConfig.red = r;
    currentConfig.green = g;
    currentConfig.blue = b;
    
    // Update sliders
    document.getElementById('groupRedSlider').value = r;
    document.getElementById('groupGreenSlider').value = g;
    document.getElementById('groupBlueSlider').value = b;
    
    // Update displays
    document.getElementById('groupRedValue').textContent = r;
    document.getElementById('groupGreenValue').textContent = g;
    document.getElementById('groupBlueValue').textContent = b;
    
    // Envoi automatique en mode group
    if (currentColorMode === 'group') {
        autoSendDMXValues();
    }
}

// ===========================================
// FX MODE
// ===========================================

function setFXMode(mode) {
    currentConfig.dmxMode = mode;
    
    // Update button states
    document.querySelectorAll('.fx-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
    
    // Show/hide intensity for rainbow+intensity mode
    const intensityGroup = document.getElementById('fxIntensityGroup');
    if (mode === 2) {
        intensityGroup.style.display = 'flex';
    } else {
        intensityGroup.style.display = 'none';
    }
}

function updateSpeed() {
    currentConfig.speed = parseInt(document.getElementById('speedSlider').value);
    document.getElementById('speedValue').textContent = currentConfig.speed;
}

function updateFXIntensity() {
    currentConfig.intensity = parseInt(document.getElementById('fxIntensitySlider').value);
    document.getElementById('fxIntensityValue').textContent = currentConfig.intensity;
}

// ===========================================
// CONFIGURATION
// ===========================================

function updateConfigGroup() {
    currentConfig.groupNumber = parseInt(document.getElementById('configGroupNumber').value);
}

function updateLEDCount() {
    currentConfig.ledCount = parseInt(document.getElementById('ledCount').value);
}

function updateOffset() {
    currentConfig.dmxOffset = parseInt(document.getElementById('dmxOffset').value);
}

// ===========================================
// DMX SEND
// ===========================================

// Fonction helper pour envoyer des mises à jour partielles de canaux DMX
async function updateDMXChannels(channels) {
    try {
        if (!channels || channels.length === 0) {
            throw new Error('No channels to update');
        }
        
        // showStatus('📤 Updating...', 'info');
        
        // Construire le format hex: count + paires (channel, value)
        let hexData = channels.length.toString(16).padStart(2, '0');
        
        channels.forEach(ch => {
            hexData += ch.channel.toString(16).padStart(2, '0');
            hexData += ch.value.toString(16).padStart(2, '0');
        });
        
        console.log('Update DMX channels:', channels, 'Hex:', hexData);
        
        const response = await fetch('/api/dmx', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                command: 'update_dmx_values',
                data: hexData
            })
        });
        
        if (response.ok) {
            // showStatus(`✅ Updated ${channels.length} channels`, 'success');
            return true;
        } else {
            throw new Error('HTTP ' + response.status);
        }
    } catch (error) {
        showStatus('❌ Update failed: ' + error.message, 'error');
        console.error('DMX update error:', error);
        return false;
    }
}

// Variables pour le throttling des mises à jour temps réel
let autoSendTimer = null;
let lastAutoSend = 0;
const AUTO_SEND_DELAY = 100; // 100ms = 10 FPS max

// Fonction pour l'envoi automatique avec throttling
function autoSendDMXValues() {
    const now = Date.now();
    
    // Annuler le timer précédent
    if (autoSendTimer) {
        clearTimeout(autoSendTimer);
    }
    
    // Si on vient d'envoyer, programmer un envoi différé
    if (now - lastAutoSend < AUTO_SEND_DELAY) {
        autoSendTimer = setTimeout(() => {
            sendDMXValues();
            lastAutoSend = Date.now();
        }, AUTO_SEND_DELAY);
    } else {
        // Sinon, envoyer immédiatement
        sendDMXValues();
        lastAutoSend = now;
    }
}

async function sendDMXValues() {
    try {
        // Optimisation: utiliser update_dmx_values pour des mises à jour partielles
        let channels = [];
        
        switch(currentConfig.dmxMode) {
            case 0: // Single color - 4 canaux (mode + RGB)
                channels = [
                    { channel: 1, value: 0 },                    // Mode 0 = couleur unique
                    { channel: 2, value: currentConfig.red },
                    { channel: 3, value: currentConfig.green },
                    { channel: 4, value: currentConfig.blue }
                ];
                break;
                
            case 1: // Rainbow - 4 canaux (mode + vitesse x3)
                channels = [
                    { channel: 1, value: 1 },                    // Mode 1 = rainbow
                    { channel: 2, value: currentConfig.speed },  // Offset
                    { channel: 3, value: currentConfig.speed },  // Densité
                    { channel: 4, value: currentConfig.speed }   // Vitesse
                ];
                break;
                
            case 2: // Rainbow + intensity - 5 canaux
                channels = [
                    { channel: 1, value: 2 },                    // Mode 2 = rainbow + intensity
                    { channel: 2, value: currentConfig.speed },  // Offset
                    { channel: 3, value: currentConfig.speed },  // Densité
                    { channel: 4, value: currentConfig.speed },  // Vitesse
                    { channel: 5, value: currentConfig.intensity }
                ];
                break;
                
            case 6: // Group colors - 4 canaux (mode + RGB du groupe)
                const groupOffset = currentConfig.groupNumber * 3 + 1;
                channels = [
                    { channel: 1, value: 6 },                           // Mode 6 = couleur par groupe
                    { channel: groupOffset + 1, value: currentConfig.red },
                    { channel: groupOffset + 2, value: currentConfig.green },
                    { channel: groupOffset + 3, value: currentConfig.blue }
                ];
                break;
                
            case 255: // Test group - 1 canal
                channels = [
                    { channel: 1, value: 255 }                   // Mode 255 = test groupe
                ];
                break;
        }
        
        // Utiliser la nouvelle fonction optimisée
        return await updateDMXChannels(channels);
    } catch (error) {
        showStatus('❌ Error: ' + error.message, 'error');
        console.error('DMX send error:', error);
    }
}

// ===========================================
// CONFIG SAVE/LOAD
// ===========================================

async function saveConfig() {
    try {
        showStatus('💾 Saving...', 'info');
        
        const response = await fetch('/api/config', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                groupNumber: currentConfig.groupNumber,
                ledCount: currentConfig.ledCount,
                dmxOffset: currentConfig.dmxOffset
            })
        });
        
        if (response.ok) {
            showStatus('✅ Config saved!', 'success');
        } else {
            throw new Error('HTTP ' + response.status);
        }
    } catch (error) {
        showStatus('❌ Save failed: ' + error.message, 'error');
    }
}

// ===========================================
// STATUS & UTILITY
// ===========================================

async function refreshStatus() {
    try {
        const response = await fetch('/api/status');
        if (response.ok) {
            const data = await response.json();
            
            document.getElementById('systemMode').textContent = data.mode || 'Unknown';
            document.getElementById('wifiStatus').textContent = data.wifi_connected ? 'Connected' : 'Disconnected';
            document.getElementById('ipAddress').textContent = data.ip_address || '0.0.0.0';
            document.getElementById('freeMemory').textContent = data.free_memory || '0';
            document.getElementById('frameCount').textContent = data.frame_count || '0';
            
            showStatus('🔄 Status updated', 'success');
        } else {
            throw new Error('HTTP ' + response.status);
        }
    } catch (error) {
        showStatus('❌ Status update failed', 'error');
    }
}

function clearDMX() {
    // Reset all color values
    currentConfig.red = 0;
    currentConfig.green = 0;
    currentConfig.blue = 0;
    currentConfig.intensity = 0;
    
    // Update UI
    if (currentColorMode === 'single') {
        document.getElementById('redSlider').value = 0;
        document.getElementById('greenSlider').value = 0;
        document.getElementById('blueSlider').value = 0;
        updateColor();
    } else if (currentColorMode === 'group') {
        document.getElementById('groupRedSlider').value = 0;
        document.getElementById('groupGreenSlider').value = 0;
        document.getElementById('groupBlueSlider').value = 0;
        updateGroupColor();
    }
    
    // Send cleared values
    sendDMXValues();
    showStatus('🗑️ Cleared', 'info');
}

function presetColors() {
    // Cycle through some preset colors
    const presets = [
        {r: 255, g: 0, b: 0},     // Red
        {r: 0, g: 255, b: 0},     // Green
        {r: 0, g: 0, b: 255},     // Blue
        {r: 255, g: 255, b: 0},   // Yellow
        {r: 255, g: 0, b: 255},   // Magenta
        {r: 0, g: 255, b: 255},   // Cyan
        {r: 255, g: 255, b: 255}  // White
    ];
    
    const preset = presets[Math.floor(Math.random() * presets.length)];
    currentConfig.red = preset.r;
    currentConfig.green = preset.g;
    currentConfig.blue = preset.b;
    currentConfig.intensity = 255;
    
    // Update UI based on current mode
    if (currentColorMode === 'single') {
        document.getElementById('redSlider').value = preset.r;
        document.getElementById('greenSlider').value = preset.g;
        document.getElementById('blueSlider').value = preset.b;
        updateColor();
    } else if (currentColorMode === 'group') {
        document.getElementById('groupRedSlider').value = preset.r;
        document.getElementById('groupGreenSlider').value = preset.g;
        document.getElementById('groupBlueSlider').value = preset.b;
        updateGroupColor();
    }
    
    showStatus('🎨 Random preset!', 'success');
}

function showStatus(message, type = 'info') {
    const statusBar = document.getElementById('statusBar');
    statusBar.textContent = message;
    statusBar.className = `status-bar show ${type}`;
    
    // Auto-hide after 3 seconds
    setTimeout(() => {
        statusBar.classList.remove('show');
    }, 3000);
}

function updateConnectionStatus(connected) {
    // Could add connection indicator here
    console.log('Connection status:', connected);
}

// ===========================================
// INITIALIZATION
// ===========================================

function initializeInterface() {
    // Load web control status
    loadWebControlStatus();
    
    // Initialize default values
    updateColor();
    updateGroupColor();
    updateSpeed();
    
    // System status refresh disabled (SETTINGS page removed)
    // refreshStatus();
    
    // Set up periodic status updates - DISABLED
    // setInterval(() => {
    //     refreshStatus();
    // }, 10000); // Every 10 seconds
}

// ===========================================
// PRESET SYSTEM
// ===========================================

async function savePreset(presetId) {
    try {
        showStatus(`💾 Saving preset ${presetId}...`, 'info');
        
        const response = await fetch('/api/dmx', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                command: 'save_preset',
                preset_id: presetId,
                name: `Preset ${presetId}`
            })
        });
        
        if (response.ok) {
            showStatus(`✅ Preset ${presetId} saved!`, 'success');
        } else {
            throw new Error('HTTP ' + response.status);
        }
    } catch (error) {
        showStatus('❌ Save failed: ' + error.message, 'error');
        console.error('Preset save error:', error);
    }
}

async function loadPreset(presetId) {
    try {
        showStatus(`📂 Loading preset ${presetId}...`, 'info');
        
        const response = await fetch('/api/dmx', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                command: 'load_preset',
                preset_id: presetId
            })
        });
        
        if (response.ok) {
            showStatus(`✅ Preset ${presetId} loaded!`, 'success');
            
            // Rafraîchir l'affichage des couleurs après chargement
            if (currentColorMode === 'group') {
                await loadGroupColors(currentGroupNumber);
            }
        } else {
            const data = await response.json();
            if (response.status === 404) {
                showStatus(`⚠️ Preset ${presetId} not found`, 'error');
            } else {
                throw new Error(data.error || 'HTTP ' + response.status);
            }
        }
    } catch (error) {
        showStatus('❌ Load failed: ' + error.message, 'error');
        console.error('Preset load error:', error);
    }
}

// ===== GESTION DES GROUPES =====

let selectedReceiver = null;
let receiversData = [];
let currentDMXValues = []; // Stockage des valeurs DMX actuelles

// Scanner les récepteurs
async function scanReceivers() {
    const btn = document.getElementById('scanBtn');
    const status = document.getElementById('scanStatus');
    
    btn.disabled = true;
    btn.textContent = '🔄 Scanning...';
    status.textContent = 'Looking for receivers...';
    
    try {
        // Envoyer la commande de scan
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'scan_receivers' })
        });
        
        if (response.ok) {
            status.textContent = 'Scan started! Waiting for receivers...';
            
            // Attendre 3 secondes pour la découverte
            setTimeout(() => {
                loadReceivers();
            }, 3000);
        } else {
            throw new Error('Scan failed');
        }
    } catch (error) {
        console.error('Scan error:', error);
        status.textContent = 'Scan failed. Please try again.';
    } finally {
        btn.disabled = false;
        btn.textContent = '🔍 Scan Receivers';
    }
}

// Charger la liste des récepteurs
async function loadReceivers() {
    try {
        const response = await fetch('/api/groups');
        const data = await response.json();
        
        receiversData = data.receivers || [];
        currentDMXValues = data.dmxValues || []; // Stocker les valeurs DMX
        updateReceiversList();
        
        const status = document.getElementById('scanStatus');
        if (receiversData.length > 0) {
            status.textContent = `Found ${receiversData.length} receiver(s)`;
        } else {
            status.textContent = 'No receivers found. Make sure they are powered on.';
        }
    } catch (error) {
        console.error('Load receivers error:', error);
        document.getElementById('scanStatus').textContent = 'Error loading receivers.';
    }
}

// Mettre à jour l'affichage de la liste des récepteurs
function updateReceiversList() {
    const list = document.getElementById('receiverList');
    
    if (receiversData.length === 0) {
        list.innerHTML = '<div class="no-receivers">No receivers found. Click \'Scan Receivers\' to discover.</div>';
        return;
    }
    
    list.innerHTML = receiversData.map((receiver, index) => `
        <div class="receiver-item" onclick="selectReceiver('${receiver.mac}', ${index})">
            <div class="receiver-info">
                <div class="receiver-mac">${receiver.mac}</div>
                <div class="receiver-group">Group ${receiver.group}</div>
            </div>
            <div class="receiver-status status-online">Online</div>
        </div>
    `).join('');
}

// Sélectionner un récepteur
async function selectReceiver(mac, index) {
    try {
        // Désélectionner le précédent si nécessaire
        if (selectedReceiver && selectedReceiver !== mac) {
            await deselectReceiver(false);
        }
        
        // Sélectionner le nouveau récepteur
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                command: 'select_receiver',
                mac: mac 
            })
        });
        
        if (response.ok) {
            selectedReceiver = mac;
            
            // Mettre à jour l'affichage
            document.querySelectorAll('.receiver-item').forEach(item => {
                item.classList.remove('selected');
            });
            document.querySelectorAll('.receiver-item')[index].classList.add('selected');
            
            // Afficher la configuration
            const receiver = receiversData[index];
            document.getElementById('selectedMAC').textContent = receiver.mac;
            document.getElementById('currentGroup').textContent = receiver.group;
            updateGroupButtonsDisplay(receiver.group);
            updateGroupColorDisplay(receiver.group);
            document.getElementById('receiverConfig').style.display = 'block';
            
            console.log(`Receiver ${mac} selected and should be blinking`);
        } else {
            throw new Error('Selection failed');
        }
    } catch (error) {
        console.error('Select receiver error:', error);
        alert('Failed to select receiver');
    }
}

// Assigner un groupe
async function assignGroup(newGroup) {
    if (!selectedReceiver) return;
    
    try {
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                command: 'set_group',
                mac: selectedReceiver,
                group: newGroup
            })
        });
        
        if (response.ok) {
            // Mettre à jour les données locales
            const receiverIndex = receiversData.findIndex(r => r.mac === selectedReceiver);
            if (receiverIndex >= 0) {
                receiversData[receiverIndex].group = newGroup;
                document.getElementById('currentGroup').textContent = newGroup;
                updateReceiversList();
                
                // Mettre à jour l'affichage des boutons de groupe
                updateGroupButtonsDisplay(newGroup);
                
                // Afficher la couleur du groupe
                updateGroupColorDisplay(newGroup);
            }
            
            console.log(`Receiver ${selectedReceiver} assigned to group ${newGroup}`);
        } else {
            throw new Error('Group assignment failed');
        }
    } catch (error) {
        console.error('Assign group error:', error);
        alert('Failed to assign group');
    }
}

// Désélectionner un récepteur
async function deselectReceiver(updateUI = true) {
    if (!selectedReceiver) return;
    
    try {
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                command: 'deselect_receiver',
                mac: selectedReceiver
            })
        });
        
        if (response.ok) {
            console.log(`Receiver ${selectedReceiver} deselected`);
        }
    } catch (error) {
        console.error('Deselect receiver error:', error);
    }
    
    if (updateUI) {
        selectedReceiver = null;
        
        // Mettre à jour l'affichage
        document.querySelectorAll('.receiver-item').forEach(item => {
            item.classList.remove('selected');
        });
        document.getElementById('receiverConfig').style.display = 'none';
    }
}

// Auto-refresh des récepteurs quand on est sur la page groups
let groupsRefreshInterval = null;

function startGroupsAutoRefresh() {
    stopGroupsAutoRefresh();
    groupsRefreshInterval = setInterval(() => {
        if (document.getElementById('groups').classList.contains('active')) {
            loadReceivers();
            
            // Mettre à jour l'affichage des couleurs si un récepteur est sélectionné
            if (selectedReceiver) {
                const receiver = receiversData.find(r => r.mac === selectedReceiver);
                if (receiver) {
                    updateGroupColorDisplay(receiver.group);
                }
            }
        }
    }, 2000); // Refresh toutes les 2 secondes pour voir les changements en temps réel
}

function stopGroupsAutoRefresh() {
    if (groupsRefreshInterval) {
        clearInterval(groupsRefreshInterval);
        groupsRefreshInterval = null;
    }
}

// Améliorer la fonction showScreen existante pour gérer l'auto-refresh des groupes
function showScreenWithGroupsSupport(screenId) {
    // Logique originale de showScreen
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    document.getElementById(screenId).classList.add('active');
    document.getElementById('nav-' + screenId).classList.add('active');
    
    currentScreen = screenId;
    
    // Logique spécifique aux groupes
    if (screenId === 'groups') {
        loadReceivers(); // Charger immédiatement
        startGroupsAutoRefresh();
    } else {
        stopGroupsAutoRefresh();
        // Auto-deselect quand on quitte la page GROUPS
        if (selectedReceiver) {
            deselectReceiver(false); // Sans mettre à jour l'UI
        }
    }
}

// Remplacer la fonction showScreen
showScreen = showScreenWithGroupsSupport;

// ===== NOUVELLES FONCTIONS POUR AMÉLIORATIONS =====

// Fonction PANIC - redémarre tous les récepteurs
async function sendPanic() {
    if (!confirm('⚠️ PANIC will restart ALL receivers. Continue?')) {
        return;
    }
    
    try {
        // Utiliser l'API existante pour PANIC (sendPanicRestart dans le C++)
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'panic_restart' })
        });
        
        if (response.ok) {
            alert('🚨 PANIC sent! All receivers should restart.');
            // Rafraîchir la liste après quelques secondes
            setTimeout(() => {
                if (document.getElementById('groups').classList.contains('active')) {
                    loadReceivers();
                }
            }, 3000);
        } else {
            throw new Error('PANIC failed');
        }
    } catch (error) {
        console.error('PANIC error:', error);
        alert('Failed to send PANIC command');
    }
}

// Fonction pour mettre à jour le firmware d'un récepteur spécifique
async function updateFirmware() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    if (!confirm(`🔄 Update firmware for receiver ${selectedReceiver}?\n\nThe receiver will restart and download the firmware.`)) {
        return;
    }
    
    // Demander les credentials WiFi
    const ssid = prompt('Enter WiFi SSID (required):');
    if (!ssid || ssid.trim().length === 0) {
        alert('SSID is required');
        return;
    }
    
    const password = prompt('Enter WiFi Password (leave empty if no password):');
    
    try {
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                command: 'update_firmware',
                mac: selectedReceiver,
                ssid: ssid.trim(),
                password: password ? password.trim() : ''
            })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            alert(`✅ Firmware update command sent to ${selectedReceiver}!\n\nThe receiver will restart and download the firmware.`);
            // Rafraîchir la liste après quelques secondes
            setTimeout(() => {
                if (document.getElementById('groups').classList.contains('active')) {
                    loadReceivers();
                }
            }, 5000);
        } else {
            throw new Error(data.error || 'Update failed');
        }
    } catch (error) {
        console.error('Update firmware error:', error);
        alert('Failed to send firmware update command: ' + error.message);
    }
}

// Fonction pour mettre à jour le firmware de tous les récepteurs
async function updateFirmwareAll() {
    if (receiversData.length === 0) {
        alert('No receivers discovered. Please scan for receivers first.');
        return;
    }
    
    if (!confirm(`🔄 Update firmware for ALL ${receiversData.length} receiver(s)?\n\nAll receivers will restart and download the firmware.`)) {
        return;
    }
    
    // Demander les credentials WiFi
    const ssid = prompt('Enter WiFi SSID (required):');
    if (!ssid || ssid.trim().length === 0) {
        alert('SSID is required');
        return;
    }
    
    const password = prompt('Enter WiFi Password (leave empty if no password):');
    
    try {
        const btn = document.getElementById('updateAllBtn');
        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = '⏳ Updating...';
        
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                command: 'update_firmware_all',
                ssid: ssid.trim(),
                password: password ? password.trim() : ''
            })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            alert(`✅ Firmware update command sent to ${data.count} receiver(s)!\n\nAll receivers will restart and download the firmware.`);
            // Rafraîchir la liste après quelques secondes
            setTimeout(() => {
                if (document.getElementById('groups').classList.contains('active')) {
                    loadReceivers();
                }
            }, 5000);
        } else {
            throw new Error(data.error || 'Update failed');
        }
        
        btn.disabled = false;
        btn.textContent = originalText;
    } catch (error) {
        console.error('Update firmware all error:', error);
        alert('Failed to send firmware update command: ' + error.message);
        const btn = document.getElementById('updateAllBtn');
        btn.disabled = false;
        btn.textContent = '🔄 Update Firmware for All';
    }
}

// Mettre à jour l'affichage des boutons de groupe
function updateGroupButtonsDisplay(currentGroup) {
    // Désactiver tous les boutons
    document.querySelectorAll('.group-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Activer le bouton du groupe actuel
    const activeBtn = document.querySelector(`.group-btn[onclick="assignGroup(${currentGroup})"]`);
    if (activeBtn) {
        activeBtn.classList.add('active');
    }
}

// Afficher la couleur du groupe sélectionné
function updateGroupColorDisplay(groupNumber) {
    // Calculer les canaux DMX pour ce groupe
    // Mode 6: Groupe 0 = canaux 2,3,4; Groupe 1 = canaux 5,6,7; etc.
    const baseChannel = 2 + (groupNumber * 3);
    
    // Récupérer les vraies valeurs RGB depuis les données DMX reçues
    let r = 0, g = 0, b = 0;
    
    if (currentDMXValues && currentDMXValues.length >= baseChannel + 2) {
        // Les valeurs DMX sont indexées depuis 1, currentDMXValues depuis 0
        // Canal DMX 2 = currentDMXValues[1], etc.
        r = currentDMXValues[baseChannel - 1] || 0;     // Canal R
        g = currentDMXValues[baseChannel] || 0;         // Canal G  
        b = currentDMXValues[baseChannel + 1] || 0;     // Canal B
    }
    
    // Mettre à jour l'affichage
    const preview = document.getElementById('groupColorPreview');
    const display = document.getElementById('groupColorDisplay');
    
    if (preview && display) {
        preview.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
        document.getElementById('groupR').textContent = r;
        document.getElementById('groupG').textContent = g;
        document.getElementById('groupB').textContent = b;
        display.style.display = 'block';
        
        // Mettre à jour les contrôles de couleur de la page GROUP si on est dans ce mode
        updateGroupControlsFromDMX(groupNumber, r, g, b);
    }
    
    console.log(`Group ${groupNumber} real colors: R${r} G${g} B${b} (channels ${baseChannel}-${baseChannel+2})`);
}

// Mettre à jour les contrôles de couleur de la page GROUP avec les valeurs DMX
function updateGroupControlsFromDMX(groupNumber, r, g, b) {
    // Convertir RGB en hex pour le color picker
    const hexColor = '#' + [r, g, b].map(x => {
        const hex = x.toString(16);
        return hex.length === 1 ? '0' + hex : hex;
    }).join('');
    
    // Mettre à jour les contrôles si on est en mode GROUP
    if (currentScreen === 'colors' && document.getElementById('group-mode').classList.contains('active')) {
        const colorPicker = document.getElementById('groupColorPicker');
        const rSlider = document.getElementById('groupRSlider');
        const gSlider = document.getElementById('groupGSlider');
        const bSlider = document.getElementById('groupBSlider');
        const groupSelector = document.getElementById('groupNumberSelector');
        
        if (colorPicker && rSlider && gSlider && bSlider && groupSelector) {
            // Seulement si c'est le groupe actuellement sélectionné
            if (parseInt(groupSelector.value) === groupNumber) {
                colorPicker.value = hexColor;
                rSlider.value = r;
                gSlider.value = g;
                bSlider.value = b;
                
                // Mettre à jour les affichages de valeurs
                document.getElementById('groupRValue').textContent = r;
                document.getElementById('groupGValue').textContent = g;
                document.getElementById('groupBValue').textContent = b;
                
                console.log(`Updated GROUP controls for group ${groupNumber}: ${hexColor}`);
            }
        }
    }
}

// ===== GESTION DES GROUPES DANS COLORS > GROUP =====

let currentGroupNumber = 0; // Groupe actuellement sélectionné

// Sélectionner un numéro de groupe dans la page COLORS > GROUP
async function selectGroupNumber(groupNumber) {
    currentGroupNumber = groupNumber;
    
    // Mettre à jour l'affichage des boutons
    document.querySelectorAll('#groupButtonsColors .group-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelector(`#groupButtonsColors .group-btn[onclick="selectGroupNumber(${groupNumber})"]`).classList.add('active');
    
    // Charger les valeurs RGB actuelles de ce groupe
    await loadGroupColors(groupNumber);
    
    // Mettre à jour la configuration
    currentConfig.groupNumber = groupNumber;
}

// Charger les couleurs actuelles d'un groupe depuis l'API
async function loadGroupColors(groupNumber) {
    try {
        // Récupérer les valeurs DMX actuelles
        const response = await fetch('/api/groups');
        const data = await response.json();
        
        if (data.dmxValues && data.dmxValues.length > 0) {
            // Calculer les canaux DMX pour ce groupe
            // Mode 6: Groupe 0 = canaux 2,3,4; Groupe 1 = canaux 5,6,7; etc.
            const baseChannel = 2 + (groupNumber * 3);
            
            // Récupérer les valeurs RGB
            const r = data.dmxValues[baseChannel - 1] || 0;     // Canal R
            const g = data.dmxValues[baseChannel] || 0;         // Canal G  
            const b = data.dmxValues[baseChannel + 1] || 0;     // Canal B
            
            // Mettre à jour les contrôles
            updateGroupControlsFromAPI(r, g, b);
            
            console.log(`Loaded group ${groupNumber} colors: R${r} G${g} B${b}`);
        }
    } catch (error) {
        console.error('Error loading group colors:', error);
    }
}

// Mettre à jour les contrôles avec les valeurs reçues de l'API
function updateGroupControlsFromAPI(r, g, b) {
    // Convertir RGB en hex pour le color picker
    const hexColor = '#' + [r, g, b].map(x => {
        const hex = x.toString(16);
        return hex.length === 1 ? '0' + hex : hex;
    }).join('');
    
    // Mettre à jour tous les contrôles
    const colorPicker = document.getElementById('groupColorPicker');
    const rSlider = document.getElementById('groupRedSlider');
    const gSlider = document.getElementById('groupGreenSlider');
    const bSlider = document.getElementById('groupBlueSlider');
    
    if (colorPicker) colorPicker.value = hexColor;
    if (rSlider) rSlider.value = r;
    if (gSlider) gSlider.value = g;
    if (bSlider) bSlider.value = b;
    
    // Mettre à jour les affichages de valeurs
    const rValue = document.getElementById('groupRedValue');
    const gValue = document.getElementById('groupGreenValue');
    const bValue = document.getElementById('groupBlueValue');
    
    if (rValue) rValue.textContent = r;
    if (gValue) gValue.textContent = g;
    if (bValue) bValue.textContent = b;
    
    // Mettre à jour la config
    currentConfig.red = r;
    currentConfig.green = g;
    currentConfig.blue = b;
}

// Modifier la fonction updateGroup existante pour utiliser les boutons
function updateGroup() {
    // Cette fonction est appelée quand on change de mode via les sliders
    // On garde la logique existante mais on s'assure que currentGroupNumber est utilisé
    currentConfig.groupNumber = currentGroupNumber;
    autoSendDMXValues();
}

// Modifier l'initialisation pour charger les couleurs du groupe 0 au démarrage
function initializeGroupMode() {
    // Charger les couleurs du groupe 0 par défaut
    if (currentScreen === 'colors' && document.getElementById('group-mode').classList.contains('active')) {
        selectGroupNumber(0);
    }
}

// Activer la source LED Tubes au chargement
async function activateLEDTubesSource() {
    try {
        await fetch('/api/set_source', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({source: 'led_tubes'})
        });
        console.log('✅ Source LED Tubes activée');
    } catch (error) {
        console.error('❌ Erreur activation source:', error);
    }
}

// ========== NOUVELLES FONCTIONS DE COMMANDE (v68+) ==========

let statsActive = false;
let statsInterval = null;

// Obtenir les informations complètes d'un récepteur
async function getReceiverInfo() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    try {
        showStatus('Getting receiver info...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'get_info', mac: selectedReceiver })
        });
        
        const data = await response.json();
        
        if (response.ok && data.mac) {
            // Afficher les détails
            document.getElementById('receiverDetails').style.display = 'block';
            document.getElementById('detailVersion').textContent = data.firmware || ('v' + data.version);
            document.getElementById('detailChannel').textContent = data.channel;
            document.getElementById('detailLeds').textContent = data.ledCount;
            document.getElementById('detailBrightness').textContent = data.brightness;
            document.getElementById('detailRssi').textContent = data.rssi + ' dBm';
            document.getElementById('detailUptime').textContent = formatUptime(data.uptime);
            document.getElementById('detailHeap').textContent = formatBytes(data.freeHeap);
            document.getElementById('detailMode').textContent = getModeString(data.mode);
            
            // Mettre à jour les contrôles avec les valeurs actuelles
            document.getElementById('brightnessSlider').value = data.brightness;
            document.getElementById('brightnessValue').textContent = data.brightness;
            document.getElementById('ledCountInput').value = data.ledCount;
            
            showStatus('✅ Info received');
        } else {
            throw new Error(data.error || 'Failed to get info');
        }
    } catch (error) {
        console.error('Get info error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Identifier un récepteur (faire clignoter)
async function identifyReceiver() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    try {
        showStatus('Identifying receiver...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'identify', mac: selectedReceiver })
        });
        
        if (response.ok) {
            showStatus('✅ Identify command sent - Watch for flashing LEDs!');
        } else {
            throw new Error('Failed to send identify command');
        }
    } catch (error) {
        console.error('Identify error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Ping un récepteur
async function pingReceiver() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    try {
        showStatus('Pinging receiver...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'ping', mac: selectedReceiver })
        });
        
        if (response.ok) {
            showStatus('✅ Ping sent');
        } else {
            throw new Error('Failed to ping');
        }
    } catch (error) {
        console.error('Ping error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Basculer l'envoi de statistiques
async function toggleStats() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    const btn = document.getElementById('statsToggleBtn');
    
    try {
        if (!statsActive) {
            // Démarrer les stats
            const response = await fetch('/api/groups', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ command: 'start_stats', mac: selectedReceiver })
            });
            
            if (response.ok) {
                statsActive = true;
                btn.textContent = '📊 Stop Stats';
                document.getElementById('receiverStats').style.display = 'block';
                
                // Démarrer le polling des stats
                statsInterval = setInterval(pollStats, 1000);
                showStatus('✅ Stats streaming started');
            }
        } else {
            // Arrêter les stats
            const response = await fetch('/api/groups', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ command: 'stop_stats', mac: selectedReceiver })
            });
            
            if (response.ok) {
                statsActive = false;
                btn.textContent = '📊 Start Stats';
                document.getElementById('receiverStats').style.display = 'none';
                
                // Arrêter le polling
                if (statsInterval) {
                    clearInterval(statsInterval);
                    statsInterval = null;
                }
                showStatus('✅ Stats streaming stopped');
            }
        }
    } catch (error) {
        console.error('Toggle stats error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Polling des statistiques
async function pollStats() {
    try {
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'get_stats' })
        });
        
        if (response.ok && response.status === 200) {
            const data = await response.json();
            if (data.packetCount !== undefined) {
                document.getElementById('statsPackets').textContent = data.packetCount;
                document.getElementById('statsRssi').textContent = data.rssi;
            }
        }
    } catch (error) {
        console.error('Poll stats error:', error);
    }
}

// Scanner les canaux WiFi
async function scanChannels() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    if (!confirm('This will make the receiver scan all WiFi channels.\nThe receiver may become temporarily unavailable.\n\nProceed?')) {
        return;
    }
    
    try {
        showStatus('Scanning channels... (this may take 15 seconds)');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'start_scan', mac: selectedReceiver })
        });
        
        const data = await response.json();
        
        if (response.ok && data.bestChannel) {
            let msg = `Channel Scan Results:\n\nBest channel: ${data.bestChannel}\n\nPackets per channel:\n`;
            for (let i = 0; i < 13; i++) {
                msg += `Ch ${i+1}: ${data.packetsPerChannel[i]} packets\n`;
            }
            alert(msg);
            showStatus('✅ Scan complete - Best channel: ' + data.bestChannel);
        } else {
            throw new Error(data.error || 'Scan failed or timeout');
        }
    } catch (error) {
        console.error('Scan channels error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Définir la luminosité
async function setBrightness() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    const brightness = parseInt(document.getElementById('brightnessSlider').value);
    
    try {
        showStatus('Setting brightness...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'set_brightness', mac: selectedReceiver, brightness: brightness })
        });
        
        if (response.ok) {
            showStatus('✅ Brightness set to ' + brightness);
        } else {
            throw new Error('Failed to set brightness');
        }
    } catch (error) {
        console.error('Set brightness error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Mettre à jour l'aperçu de la luminosité
function updateBrightnessPreview() {
    const value = document.getElementById('brightnessSlider').value;
    document.getElementById('brightnessValue').textContent = value;
}

// Définir le nombre de LEDs
async function setLedCount() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    const ledCount = parseInt(document.getElementById('ledCountInput').value);
    
    if (ledCount < 1 || ledCount > 300) {
        alert('LED count must be between 1 and 300');
        return;
    }
    
    try {
        showStatus('Setting LED count...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'set_led_count', mac: selectedReceiver, ledCount: ledCount })
        });
        
        if (response.ok) {
            showStatus('✅ LED count set to ' + ledCount + ' (Save Config to persist)');
        } else {
            throw new Error('Failed to set LED count');
        }
    } catch (error) {
        console.error('Set LED count error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Redémarrer un récepteur
async function restartReceiver() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    if (!confirm(`Restart receiver ${selectedReceiver}?`)) {
        return;
    }
    
    try {
        showStatus('Restarting receiver...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'restart_single', mac: selectedReceiver })
        });
        
        if (response.ok) {
            showStatus('✅ Restart command sent');
            // Désélectionner le récepteur car il va redémarrer
            deselectReceiver();
        } else {
            throw new Error('Failed to restart');
        }
    } catch (error) {
        console.error('Restart error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Sauvegarder la configuration du récepteur
async function saveReceiverConfig() {
    if (!selectedReceiver) {
        alert('Please select a receiver first');
        return;
    }
    
    try {
        showStatus('Saving config to EEPROM...');
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'save_config', mac: selectedReceiver })
        });
        
        if (response.ok) {
            showStatus('✅ Config saved to EEPROM');
        } else {
            throw new Error('Failed to save config');
        }
    } catch (error) {
        console.error('Save config error:', error);
        showStatus('❌ ' + error.message);
    }
}

// Fonctions utilitaires
function formatUptime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    if (hours > 0) {
        return `${hours}h ${minutes}m ${secs}s`;
    } else if (minutes > 0) {
        return `${minutes}m ${secs}s`;
    } else {
        return `${secs}s`;
    }
}

function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function getModeString(mode) {
    const modes = ['Running', 'Setup', 'Scanning', 'Identifying'];
    return modes[mode] || 'Unknown';
}

// ========== FIN NOUVELLES FONCTIONS ==========

// Start when page loads
document.addEventListener('DOMContentLoaded', () => {
    activateLEDTubesSource();
    initializeInterface();
});