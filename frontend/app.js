// Configuration & API helper
const getApiUrl = (endpoint) => {
    // If running via file:// protocol or on standard web server ports (80, 443),
    // default to http://127.0.0.1:8000 backend.
    const hasSpecialPort = window.location.port && window.location.port !== '80' && window.location.port !== '443';
    const base = hasSpecialPort ? window.location.origin : 'http://127.0.0.1:8000';
    return `${base}${endpoint}`;
};

// State
let customApiKey = localStorage.getItem('gemini_api_key') || '';
let openaiApiKey = localStorage.getItem('openai_api_key') || '';
let grokApiKey = localStorage.getItem('grok_api_key') || '';
let sessions = [];
let currentSessionId = '';

// Sessions State Management
function initSessions() {
    try {
        const stored = localStorage.getItem('aerorag_sessions');
        if (stored) {
            sessions = JSON.parse(stored);
        }
    } catch (e) {
        console.error('Failed to load sessions:', e);
        sessions = [];
    }

    if (!sessions || sessions.length === 0) {
        createNewSession(false);
    } else {
        currentSessionId = sessions[0].id;
        switchSession(currentSessionId);
    }
    
    // Add event listener for New Chat button
    elements.btnNewChat.addEventListener('click', () => {
        createNewSession(true);
        showToast('Memulai percakapan baru.', 'info');
    });
}

function saveSessions() {
    try {
        localStorage.setItem('aerorag_sessions', JSON.stringify(sessions));
    } catch (e) {
        console.error('Failed to save sessions:', e);
    }
}

function createNewSession(shouldSwitch = true) {
    const id = `session-${Date.now()}`;
    const newSession = {
        id: id,
        title: 'Percakapan Baru',
        messages: [],
        retrievedChunks: [],
        llmProvider: 'gemini',
        timestamp: Date.now()
    };
    
    sessions.unshift(newSession);
    saveSessions();
    renderSessionsList();
    
    if (shouldSwitch) {
        switchSession(id);
    } else {
        currentSessionId = id;
    }
}

function renderSessionsList() {
    elements.sessionsList.innerHTML = '';
    
    sessions.forEach(session => {
        const li = document.createElement('li');
        li.className = `session-item ${session.id === currentSessionId ? 'active' : ''}`;
        li.dataset.id = session.id;
        
        li.innerHTML = `
            <div class="session-title-wrapper">
                <svg class="session-icon" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <span class="session-title">${escapeHTML(session.title)}</span>
            </div>
            <button class="btn-delete-session" title="Hapus Percakapan">
                <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
            </button>
        `;
        
        li.querySelector('.session-title-wrapper').addEventListener('click', () => {
            switchSession(session.id);
        });
        
        li.querySelector('.btn-delete-session').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteSession(session.id);
        });
        
        elements.sessionsList.appendChild(li);
    });
}

function switchSession(sessionId) {
    currentSessionId = sessionId;
    const session = sessions.find(s => s.id === sessionId);
    if (!session) return;
    
    const items = elements.sessionsList.querySelectorAll('.session-item');
    items.forEach(item => {
        if (item.dataset.id === sessionId) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
    
    if (session.llmProvider) {
        elements.modelSelect.value = session.llmProvider;
        const event = new Event('change');
        elements.modelSelect.dispatchEvent(event);
    }
    
    elements.chatMessages.innerHTML = '';
    
    if (session.messages.length === 0) {
        elements.chatMessages.innerHTML = `
            <div class="message system-message">
                <div class="message-content">
                    Selamat datang! Dokumen PDF berhasil diproses dan disimpan ke indeks FAISS. Anda dapat mengajukan pertanyaan mengenai isi dokumen tersebut.
                </div>
            </div>
        `;
    } else {
        session.messages.forEach(msg => {
            addMessageUI(msg.text, msg.sender);
        });
    }
    
    renderSourceChunks(session.retrievedChunks || []);
}

function deleteSession(sessionId) {
    const confirmDelete = confirm('Apakah Anda yakin ingin menghapus percakapan ini?');
    if (!confirmDelete) return;
    
    const index = sessions.findIndex(s => s.id === sessionId);
    if (index === -1) return;
    
    sessions.splice(index, 1);
    saveSessions();
    
    if (sessions.length === 0) {
        createNewSession(true);
    } else if (currentSessionId === sessionId) {
        switchSession(sessions[0].id);
    } else {
        renderSessionsList();
    }
    
    showToast('Percakapan dihapus.', 'info');
}

function addMessageToCurrentSession(text, sender) {
    const session = sessions.find(s => s.id === currentSessionId);
    if (!session) return;
    
    session.messages.push({
        sender: sender,
        text: text
    });
    
    if (sender === 'user' && session.title === 'Percakapan Baru') {
        const titleLength = 30;
        let newTitle = text;
        if (text.length > titleLength) {
            newTitle = text.substring(0, titleLength) + '...';
        }
        session.title = newTitle;
        renderSessionsList();
    }
    
    saveSessions();
}

// DOM Elements
const elements = {
    // Status
    statusIndicator: document.getElementById('status-indicator'),
    statusText: document.getElementById('status-text'),
    
    // Key settings
    btnSettings: document.getElementById('btn-settings'),
    settingsModal: document.getElementById('settings-modal'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    btnCancelSettings: document.getElementById('btn-cancel-settings'),
    btnSaveSettings: document.getElementById('btn-save-settings'),
    apiKeyInput: document.getElementById('api-key-input'),
    btnToggleKeyVisibility: document.getElementById('btn-toggle-key-visibility'),
    openaiKeyInput: document.getElementById('openai-key-input'),
    btnToggleOpenaiKeyVisibility: document.getElementById('btn-toggle-openai-key-visibility'),
    grokKeyInput: document.getElementById('grok-key-input'),
    btnToggleGrokKeyVisibility: document.getElementById('btn-toggle-grok-key-visibility'),
    modelSelect: document.getElementById('model-select'),
    modelInfoFooter: document.getElementById('model-info-footer'),
    btnNewChat: document.getElementById('btn-new-chat'),
    sessionsList: document.getElementById('sessions-list'),
    
    // Upload Area
    uploadContainer: document.getElementById('upload-container'),
    dropZone: document.getElementById('drop-zone'),
    fileInput: document.getElementById('file-input'),
    uploadProgressContainer: document.getElementById('upload-progress-container'),
    uploadFilename: document.getElementById('upload-filename'),
    uploadPercent: document.getElementById('upload-percent'),
    uploadProgressBar: document.getElementById('upload-progress-bar'),
    uploadStatusText: document.getElementById('upload-status-text'),
    
    // Chat Area
    chatContainer: document.getElementById('chat-container'),
    chatMessages: document.getElementById('chat-messages'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    btnAddDocument: document.getElementById('btn-add-document'),
    
    // Inspector
    metaChunks: document.getElementById('meta-chunks'),
    activeFilesList: document.getElementById('active-files-list'),
    btnClearDb: document.getElementById('btn-clear-db'),
    chunksList: document.getElementById('chunks-list'),
    chunksEmpty: document.getElementById('chunks-empty'),
    
    // Notifications
    toastContainer: document.getElementById('toast-container')
};

// Global Event Listeners & Initialization
document.addEventListener('DOMContentLoaded', () => {
    initSessions();
    checkStatus();
    initSettingsModal();
    initUploadDropzone();
    initChatForm();
});

// Helper: Toast Notifications
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    
    elements.toastContainer.appendChild(toast);
    
    // Auto-remove after 4 seconds
    setTimeout(() => {
        toast.style.animation = 'toastSlideIn 0.3s reverse forwards';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// Request headers generator
function getHeaders() {
    const headers = {
        'Content-Type': 'application/json'
    };
    if (customApiKey) {
        headers['X-Gemini-API-Key'] = customApiKey;
    }
    if (openaiApiKey) {
        headers['X-OpenAI-API-Key'] = openaiApiKey;
    }
    if (grokApiKey) {
        headers['X-Grok-API-Key'] = grokApiKey;
    }
    return headers;
}

// API Call: Check RAG Index Status
async function checkStatus() {
    try {
        const response = await fetch(getApiUrl('/status'));
        if (!response.ok) throw new Error('Gagal menghubungi backend');
        
        const data = await response.json();
        updateStatusUI(data);
    } catch (error) {
        console.error('Status check error:', error);
        elements.statusIndicator.className = 'status-indicator status-empty';
        elements.statusText.textContent = 'Server tidak terhubung';
        showToast('Koneksi ke backend gagal. Pastikan server Python berjalan.', 'error');
    }
}

// Update UI based on backend status
function updateStatusUI(data) {
    if (data.status === 'ready') {
        elements.statusIndicator.className = 'status-indicator status-ready';
        elements.statusText.textContent = 'Indeks Siap';
        elements.metaChunks.textContent = `${data.chunk_count} Chunks`;
        
        // Render active documents list in Inspector
        elements.activeFilesList.innerHTML = '';
        if (data.files && data.files.length > 0) {
            data.files.forEach(file => {
                const li = document.createElement('li');
                li.innerHTML = `
                    <span class="filename" title="${escapeHTML(file.filename)}">📄 ${escapeHTML(file.filename)}</span>
                    <span class="chunks-count">${file.chunk_count} chunks</span>
                `;
                elements.activeFilesList.appendChild(li);
            });
        } else {
            elements.activeFilesList.innerHTML = '<li class="file-list-empty">Tidak ada dokumen</li>';
        }
        
        elements.uploadContainer.classList.add('hidden');
        elements.chatContainer.classList.remove('hidden');
    } else {
        elements.statusIndicator.className = 'status-indicator status-empty';
        elements.statusText.textContent = 'Tidak Ada Dokumen';
        elements.metaChunks.textContent = '0 Chunks';
        elements.activeFilesList.innerHTML = '<li class="file-list-empty">Tidak ada dokumen</li>';
        
        elements.uploadContainer.classList.remove('hidden');
        elements.chatContainer.classList.add('hidden');
        clearChat();
        clearInspector();
    }
}

// Modal Settings Logic
function initSettingsModal() {
    elements.btnSettings.addEventListener('click', () => {
        elements.apiKeyInput.value = customApiKey;
        elements.openaiKeyInput.value = openaiApiKey;
        elements.grokKeyInput.value = grokApiKey;
        elements.settingsModal.classList.remove('hidden');
    });

    const closeModal = () => elements.settingsModal.classList.add('hidden');
    elements.btnCloseModal.addEventListener('click', closeModal);
    elements.btnCancelSettings.addEventListener('click', closeModal);

    elements.btnSaveSettings.addEventListener('click', () => {
        customApiKey = elements.apiKeyInput.value.trim();
        openaiApiKey = elements.openaiKeyInput.value.trim();
        grokApiKey = elements.grokKeyInput.value.trim();
        
        if (customApiKey) {
            localStorage.setItem('gemini_api_key', customApiKey);
        } else {
            localStorage.removeItem('gemini_api_key');
        }
        
        if (openaiApiKey) {
            localStorage.setItem('openai_api_key', openaiApiKey);
        } else {
            localStorage.removeItem('openai_api_key');
        }
        
        if (grokApiKey) {
            localStorage.setItem('grok_api_key', grokApiKey);
        } else {
            localStorage.removeItem('grok_api_key');
        }
        
        showToast('Pengaturan API Key disimpan secara lokal.', 'success');
        closeModal();
        checkStatus(); // Re-check status in case key changed validity
    });

    // Toggle Key Visibility helper
    const setupToggleVisibility = (btn, input) => {
        let isVisible = false;
        btn.addEventListener('click', () => {
            isVisible = !isVisible;
            input.type = isVisible ? 'text' : 'password';
            btn.querySelector('svg').style.opacity = isVisible ? '1' : '0.5';
        });
    };
    
    setupToggleVisibility(elements.btnToggleKeyVisibility, elements.apiKeyInput);
    setupToggleVisibility(elements.btnToggleOpenaiKeyVisibility, elements.openaiKeyInput);
    setupToggleVisibility(elements.btnToggleGrokKeyVisibility, elements.grokKeyInput);
}

// PDF Upload Drag & Drop Interface
function initUploadDropzone() {
    const dropZone = elements.dropZone;
    const fileInput = elements.fileInput;

    dropZone.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            uploadFilesQueue(Array.from(e.target.files));
        }
    });

    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropZone.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropZone.classList.remove('dragover');
        }, false);
    });

    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        // Filter only PDF files
        const pdfFiles = Array.from(dt.files).filter(f => f.name.toLowerCase().endsWith('.pdf'));
        
        if (pdfFiles.length > 0) {
            uploadFilesQueue(pdfFiles);
        } else {
            showToast('Harap unggah file berformat PDF.', 'error');
        }
    });
}

// Sequential PDF Upload Queue
async function uploadFilesQueue(files) {
    elements.uploadProgressContainer.classList.remove('hidden');
    
    let processedCount = 0;
    
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        // Size validation
        const MAX_SIZE_MB = 100;
        if (file.size > MAX_SIZE_MB * 1024 * 1024) {
            showToast(`File '${file.name}' melebihi batas ukuran maksimal ${MAX_SIZE_MB}MB.`, 'error');
            continue;
        }
        
        elements.uploadFilename.textContent = `[${i + 1}/${files.length}] ${file.name}`;
        elements.uploadPercent.textContent = '0%';
        elements.uploadProgressBar.style.width = '0%';
        elements.uploadStatusText.textContent = `Menyiapkan berkas...`;
        
        try {
            await new Promise((resolve, reject) => {
                const formData = new FormData();
                formData.append('file', file);
                
                const xhr = new XMLHttpRequest();
                xhr.open('POST', getApiUrl('/upload'), true);
                
                if (customApiKey) {
                    xhr.setRequestHeader('X-Gemini-API-Key', customApiKey);
                }
                
                xhr.upload.addEventListener('progress', (e) => {
                    if (e.lengthComputable) {
                        const percentComplete = Math.round((e.loaded / e.total) * 100);
                        const uiPercent = Math.min(percentComplete, 95);
                        elements.uploadPercent.textContent = `${uiPercent}%`;
                        elements.uploadProgressBar.style.width = `${uiPercent}%`;
                        elements.uploadStatusText.textContent = `Mengirim file (${uiPercent}%)...`;
                    }
                });
                
                xhr.onload = function() {
                    if (xhr.status === 200) {
                        elements.uploadPercent.textContent = '100%';
                        elements.uploadProgressBar.style.width = '100%';
                        elements.uploadStatusText.textContent = 'Teks berhasil diekstrak dan diindeks!';
                        resolve(JSON.parse(xhr.responseText));
                    } else {
                        let errorMsg = `Gagal mengindeks '${file.name}'`;
                        try {
                            const response = JSON.parse(xhr.responseText);
                            errorMsg = response.detail || errorMsg;
                        } catch (e) {}
                        reject(new Error(errorMsg));
                    }
                };
                
                xhr.onerror = function() {
                    reject(new Error('Koneksi server gagal.'));
                };
                
                xhr.send(formData);
            });
            
            showToast(`Berhasil mengindeks: ${file.name}`, 'success');
            processedCount++;
            
        } catch (error) {
            console.error(error);
            showToast(error.message, 'error');
        }
    }
    
    // Post-queue completion feedback
    elements.uploadStatusText.textContent = `Selesai memproses ${processedCount} file.`;
    setTimeout(() => {
        elements.uploadProgressContainer.classList.add('hidden');
        checkStatus();
    }, 1200);
}

// Chat UI logic
function initChatForm() {
    // Model Select Change Listener
    elements.modelSelect.addEventListener('change', () => {
        const selectedModel = elements.modelSelect.value;
        
        // Save to current session
        const session = sessions.find(s => s.id === currentSessionId);
        if (session && session.llmProvider !== selectedModel) {
            session.llmProvider = selectedModel;
            saveSessions();
        }
        
        let infoText = "Menggunakan Gemini 2.5 Flash • Multi-PDF Search (FAISS)";
        if (selectedModel === 'openai') {
            infoText = "Menggunakan ChatGPT (gpt-4o-mini) • Multi-PDF Search (FAISS)";
        } else if (selectedModel === 'grok') {
            infoText = "Menggunakan Grok (grok-2) • Multi-PDF Search (FAISS)";
        }
        elements.modelInfoFooter.textContent = infoText;
    });

    // Handle Enter to Submit and Auto-resize textarea
    elements.chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            elements.chatForm.requestSubmit();
        }
    });

    elements.chatInput.addEventListener('input', () => {
        elements.chatInput.style.height = 'auto';
        elements.chatInput.style.height = `${elements.chatInput.scrollHeight}px`;
    });

    // Chat submit
    elements.chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = elements.chatInput.value.trim();
        if (!text) return;

        // Reset input height & value
        elements.chatInput.value = '';
        elements.chatInput.style.height = 'auto';

        // Add user message to UI
        addMessage(text, 'user');
        
        // Add Typing Indicator
        const typingId = addTypingIndicator();

        try {
            const selectedProvider = elements.modelSelect.value;
            const response = await fetch(getApiUrl('/query'), {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ 
                    query: text, 
                    top_k: 5,
                    llm_provider: selectedProvider
                })
            });

            removeTypingIndicator(typingId);

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.detail || 'Terjadi kesalahan sistem.');
            }

            const data = await response.json();
            
            // Add Assistant Response
            addMessage(data.answer, 'assistant');
            
            // Update RAG Inspector with source chunks
            renderSourceChunks(data.retrieved_chunks);
            
            // Save chunks to current session
            const session = sessions.find(s => s.id === currentSessionId);
            if (session) {
                session.retrievedChunks = data.retrieved_chunks;
                saveSessions();
            }

        } catch (error) {
            removeTypingIndicator(typingId);
            addMessage(`Maaf, gagal memproses pertanyaan Anda. Error: ${error.message}`, 'assistant');
            showToast(error.message, 'error');
        }
    });

    // Add Document action: toggle upload zone without clearing anything
    elements.btnAddDocument.addEventListener('click', () => {
        elements.uploadContainer.classList.remove('hidden');
        elements.chatContainer.classList.add('hidden');
    });
    
    // Clear index database button action
    elements.btnClearDb.addEventListener('click', async () => {
        if (confirm('Apakah Anda yakin ingin menghapus semua dokumen terindeks dan mengosongkan basis data vektor?')) {
            try {
                const response = await fetch(getApiUrl('/clear'), {
                    method: 'POST',
                    headers: getHeaders()
                });
                
                if (!response.ok) {
                    const errData = await response.json();
                    throw new Error(errData.detail || 'Gagal menghapus database.');
                }
                
                const data = await response.json();
                showToast(data.message || 'Basis data berhasil dikosongkan.', 'success');
                checkStatus();
            } catch (error) {
                console.error(error);
                showToast(error.message, 'error');
            }
        }
    });
}

function clearChat() {
    elements.chatMessages.innerHTML = `
        <div class="message system-message">
            <div class="message-content">
                Basis data kosong. Silakan unggah beberapa file PDF di atas untuk mulai bertanya.
            </div>
        </div>
    `;
}

function clearInspector() {
    elements.chunksList.innerHTML = '';
    elements.chunksList.appendChild(elements.chunksEmpty);
}

function addMessageUI(text, sender) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message message-${sender}`;
    
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    
    if (sender === 'assistant') {
        // Simple Markdown parsing for bullet points and bold formatting
        contentDiv.innerHTML = formatMarkdown(text);
    } else {
        contentDiv.textContent = text;
    }
    
    messageDiv.appendChild(contentDiv);
    elements.chatMessages.appendChild(messageDiv);
    
    // Scroll container
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

function addMessage(text, sender) {
    addMessageUI(text, sender);
    addMessageToCurrentSession(text, sender);
}

function formatMarkdown(text) {
    // Handle double asterisks for bolding
    let html = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    // Handle line breaks
    html = html.replace(/\n/g, '<br>');
    // Handle simple bullet list formats
    html = html.replace(/^(?:\s*-\s+|\s*\*\s+)(.*?)$/gm, '• $1');
    return html;
}

function addTypingIndicator() {
    const typingId = `typing-${Date.now()}`;
    const indicatorDiv = document.createElement('div');
    indicatorDiv.className = 'message message-assistant';
    indicatorDiv.id = typingId;
    
    indicatorDiv.innerHTML = `
        <div class="message-content">
            <div class="typing-dots">
                <span></span>
                <span></span>
                <span></span>
            </div>
        </div>
    `;
    elements.chatMessages.appendChild(indicatorDiv);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    return typingId;
}

function removeTypingIndicator(id) {
    const indicator = document.getElementById(id);
    if (indicator) indicator.remove();
}

// Render Retrieved Chunk list in vector inspector with document source badges
function renderSourceChunks(chunks) {
    // Clear list
    elements.chunksList.innerHTML = '';
    
    if (!chunks || chunks.length === 0) {
        elements.chunksList.appendChild(elements.chunksEmpty);
        return;
    }
    
    // Sort chunks by score descending (highest score first)
    chunks.sort((a, b) => b.score - a.score);

    chunks.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'chunk-card';
        
        // Convert FAISS cosine/similarity score to standard percentage (bound between 0 and 100)
        const percentage = Math.max(0, Math.min(100, item.score * 100));
        const percentageString = `${percentage.toFixed(1)}%`;
        
        const sourceBadge = item.filename 
            ? `<span class="chunk-source-badge" title="${escapeHTML(item.filename)}">📄 ${escapeHTML(item.filename)}</span>` 
            : '';
        
        card.innerHTML = `
            <div class="chunk-card-header">
                <div style="display: flex; align-items: center; max-width: 65%;">
                    <span class="chunk-rank">Rank #${index + 1}</span>
                    ${sourceBadge}
                </div>
                <span class="chunk-score" title="Skor Kesamaan Kosinus: ${item.score.toFixed(4)}">
                    Match: ${percentageString}
                    <div class="chunk-score-bar-bg">
                        <div class="chunk-score-bar" style="width: ${percentage}%;"></div>
                    </div>
                </span>
            </div>
            <div class="chunk-body" id="chunk-body-${index}">
                ${escapeHTML(item.chunk)}
            </div>
            <div class="chunk-expand-hint" id="chunk-hint-${index}">Klik untuk selengkapnya</div>
        `;
        
        elements.chunksList.appendChild(card);
        
        // Add click listener to toggle expand
        const bodyEl = card.querySelector(`.chunk-body`);
        const hintEl = card.querySelector(`.chunk-expand-hint`);
        
        const toggleExpand = () => {
            const isExpanded = bodyEl.classList.toggle('expanded');
            hintEl.textContent = isExpanded ? 'Klik untuk memperkecil' : 'Klik untuk selengkapnya';
        };
        
        bodyEl.addEventListener('click', toggleExpand);
        hintEl.addEventListener('click', toggleExpand);
    });
}

function escapeHTML(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}
