const { ipcRenderer } = require('electron');

// DOM Elements
const keywordsInput = document.getElementById('keywords');
const citiesInput = document.getElementById('cities');
const amountInput = document.getElementById('amount');
const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');
const exportExcelBtn = document.getElementById('export-excel');
const exportCsvBtn = document.getElementById('export-csv');
const exportJsonBtn = document.getElementById('export-json');
const saveDbBtn = document.getElementById('save-db');
const viewDbMapsBtn = document.getElementById('view-db-maps');

const statusText = document.getElementById('status-text');
const progressPercentage = document.getElementById('progress-percentage');
const progressBar = document.getElementById('progressBar'); // Wait, ID in html is progress-bar
const progressBarEl = document.getElementById('progress-bar');
const totalCount = document.getElementById('total-count');
const currentAction = document.getElementById('current-action');
const resultsTableBody = document.querySelector('#results-table tbody');

let scrapedData = [];

// Data Source Toggle Logic
const sourceRadios = document.querySelectorAll('input[name="source"]');
const sourceSections = {
    maps: {
        inputs: document.getElementById('maps-inputs'),
        actions: document.getElementById('maps-actions'),
        exports: document.getElementById('maps-export-btns'),
        tableWrapper: document.getElementById('maps-table-wrapper'),
        status: document.getElementById('status-text'),
        count: document.getElementById('total-count'),
        progress: document.getElementById('progress-percentage'),
        progressBar: document.getElementById('progress-bar'),
        action: document.getElementById('current-action')
    },
    wa: {
        inputs: document.getElementById('wa-inputs'),
        actions: document.getElementById('wa-actions'),
        exports: document.getElementById('wa-export-btns'),
        tableWrapper: document.getElementById('wa-table-wrapper'),
        status: document.getElementById('wa-status-text'),
        count: document.getElementById('wa-result-count'),
        progress: null, // Shares maps progress UI except text
        progressBar: null,
        action: null // Shares maps action UI
    },
    cf: {
        inputs: document.getElementById('cf-inputs'),
        actions: document.getElementById('cf-actions'),
        exports: document.getElementById('cf-export-btns'),
        tableWrapper: document.getElementById('cf-table-wrapper'),
        status: document.getElementById('cf-status-text'),
        count: document.getElementById('cf-total-count'),
        progress: document.getElementById('cf-progress-percentage'),
        progressBar: document.getElementById('cf-progress-bar'),
        action: document.getElementById('cf-current-action')
    },
    social: {
        inputs: document.getElementById('social-inputs'),
        actions: document.getElementById('social-actions'),
        exports: document.getElementById('social-export-btns'),
        tableWrapper: document.getElementById('social-table-wrapper'),
        status: document.getElementById('social-status-text'),
        count: document.getElementById('social-total-count'),
        progress: document.getElementById('social-progress-percentage'),
        progressBar: document.getElementById('social-progress-bar'),
        action: document.getElementById('social-current-action')
    }
};

sourceRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
        const selected = e.target.value;
        
        // Hide all sections
        Object.values(sourceSections).forEach(section => {
            if (section.inputs) section.inputs.classList.add('hidden');
            if (section.actions) section.actions.classList.add('hidden');
            if (section.exports) section.exports.classList.add('hidden');
            if (section.tableWrapper) section.tableWrapper.classList.add('hidden');
            if (section.status) section.status.classList.add('hidden');
            if (section.count) section.count.classList.add('hidden');
            if (section.progress) section.progress.classList.add('hidden');
            if (section.progressBar) section.progressBar.classList.add('hidden');
            if (section.action) section.action.classList.add('hidden');
        });

        // Show selected sections
        const target = sourceSections[selected];
        if (target.inputs) target.inputs.classList.remove('hidden');
        if (target.actions) target.actions.classList.remove('hidden');
        if (target.exports) target.exports.classList.remove('hidden');
        if (target.tableWrapper) target.tableWrapper.classList.remove('hidden');
        if (target.status) target.status.classList.remove('hidden');
        if (target.count) target.count.classList.remove('hidden');
        if (target.progress) target.progress.classList.remove('hidden');
        if (target.progressBar) target.progressBar.classList.remove('hidden');
        if (target.action) target.action.classList.remove('hidden');
        
        // Special case: maps and wa share progress and action elements
        if (selected === 'wa') {
            sourceSections.maps.progress.classList.remove('hidden');
            sourceSections.maps.progressBar.classList.remove('hidden');
            sourceSections.maps.action.classList.remove('hidden');
        }
    });
});

// Event Listeners
startBtn.addEventListener('click', () => {
    const keywords = keywordsInput.value.split(',').map(k => k.trim()).filter(k => k);
    const cities = citiesInput.value.split(',').map(c => c.trim()).filter(c => c);
    const amount = parseInt(amountInput.value) || 500;

    if (keywords.length === 0 || cities.length === 0) {
        alert('Please enter at least one keyword and one city.');
        return;
    }

    // Reset UI
    scrapedData = [];
    resultsTableBody.innerHTML = '';
    totalCount.innerText = '0';
    progressBarEl.style.width = '0%';
    progressPercentage.innerText = '0%';
    statusText.innerText = 'Scraping...';
    
    // Toggle buttons
    startBtn.disabled = true;
    stopBtn.disabled = false;
    exportExcelBtn.disabled = true;
    exportCsvBtn.disabled = true;
    exportJsonBtn.disabled = true;
    saveDbBtn.disabled = true;

    ipcRenderer.send('start-scraping', { keywords, cities, amount });
});

stopBtn.addEventListener('click', () => {
    ipcRenderer.send('stop-scraping');
    stopBtn.disabled = true;
});

exportExcelBtn.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'excel', data: scrapedData }));
exportCsvBtn.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'csv', data: scrapedData }));
exportJsonBtn.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'json', data: scrapedData }));
saveDbBtn.addEventListener('click', () => {
    saveDbBtn.disabled = true;
    saveDbBtn.innerText = 'Saving...';
    ipcRenderer.send('save-to-db', { type: 'maps', data: scrapedData });
});
viewDbMapsBtn.addEventListener('click', () => {
    viewDbMapsBtn.innerText = 'Loading...';
    ipcRenderer.send('fetch-db-data', 'maps');
});

// IPC Listeners
ipcRenderer.on('scraping-progress', (event, data) => {
    progressBarEl.style.width = `${data.percentage}%`;
    progressPercentage.innerText = `${data.percentage}%`;
    currentAction.innerText = data.message;
});

ipcRenderer.on('scraping-data', (event, item) => {
    scrapedData.push(item);
    totalCount.innerText = scrapedData.length;

    const row = document.createElement('tr');
    row.innerHTML = `
        <td>${item.title || '-'}</td>
        <td>${item.rating || '-'}</td>
        <td>${item.phone || '-'}</td>
        <td>${item.type || '-'}</td>
        <td><div style="max-height: 50px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;" title="${item.address || ''}">${item.address || '-'}</div></td>
        <td><div style="max-height: 50px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;" title="${item.website || ''}">${item.website || '-'}</div></td>
        <td><div style="max-height: 50px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;" title="${item.email || ''}">${item.email || '-'}</div></td>
        <td>${item.gps_coordinates && item.gps_coordinates.latitude ? `<a href="https://www.google.com/maps/search/?api=1&query=${item.gps_coordinates.latitude},${item.gps_coordinates.longitude}" target="_blank">Map</a>` : '-'}</td>
    `;
    resultsTableBody.insertBefore(row, resultsTableBody.firstChild);
});

ipcRenderer.on('scraping-finished', (event, data) => {
    statusText.innerText = data.stopped ? 'Stopped' : 'Completed';
    currentAction.innerText = 'Idle';
    startBtn.disabled = false;
    stopBtn.disabled = true;
    
    if (scrapedData.length > 0) {
        exportExcelBtn.disabled = false;
        exportCsvBtn.disabled = false;
        exportJsonBtn.disabled = false;
        saveDbBtn.disabled = false;
    }
});

ipcRenderer.on('scraping-error', (event, errorMsg) => {
    statusText.innerText = 'Error';
    currentAction.innerText = errorMsg;
    startBtn.disabled = false;
    stopBtn.disabled = true;
    alert(`Error: ${errorMsg}`);
});

// ==========================================
// Tab Navigation Logic
// ==========================================
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        // Remove active class from all
        tabBtns.forEach(b => b.classList.remove('active'));
        tabContents.forEach(c => {
            c.classList.remove('active');
            c.style.display = 'none';
        });

        // Add active to clicked
        btn.classList.add('active');
        const targetId = btn.getAttribute('data-target');
        const targetContent = document.getElementById(targetId);
        targetContent.classList.add('active');
        targetContent.style.display = 'flex';
    });
});

// ==========================================
// Contact Finder Logic
// ==========================================
const cfUrlsInput = document.getElementById('cf-urls');
const cfKeywordInput = document.getElementById('cf-keyword');
const cfStartBtn = document.getElementById('cf-start-btn');
const cfStopBtn = document.getElementById('cf-stop-btn');
const cfExportExcelBtn = document.getElementById('cf-export-excel');
const cfExportCsvBtn = document.getElementById('cf-export-csv');
const cfExportJsonBtn = document.getElementById('cf-export-json');
const cfSaveDbBtn = document.getElementById('cf-save-db');
const viewDbContactBtn = document.getElementById('view-db-contact');

const cfStatusText = document.getElementById('cf-status-text');
const cfProgressPercentage = document.getElementById('cf-progress-percentage');
const cfProgressBarEl = document.getElementById('cf-progress-bar');
const cfTotalCount = document.getElementById('cf-total-count');
const cfCurrentAction = document.getElementById('cf-current-action');
const cfResultsTableBody = document.querySelector('#cf-results-table tbody');

let cfScrapedData = [];

cfStartBtn.addEventListener('click', () => {
    const urls = cfUrlsInput.value.split('\n').map(u => u.trim()).filter(u => u);
    const keyword = cfKeywordInput.value.trim();

    if (urls.length === 0 && !keyword) {
        alert('Please enter URLs or a Search Keyword.');
        return;
    }

    // Reset UI
    cfScrapedData = [];
    cfResultsTableBody.innerHTML = '';
    cfTotalCount.innerText = '0';
    cfProgressBarEl.style.width = '0%';
    cfProgressPercentage.innerText = '0%';
    cfStatusText.innerText = 'Finding Contacts...';
    
    // Toggle buttons
    cfStartBtn.disabled = true;
    cfStopBtn.disabled = false;
    cfExportExcelBtn.disabled = true;
    cfExportCsvBtn.disabled = true;
    cfExportJsonBtn.disabled = true;
    cfSaveDbBtn.disabled = true;

    ipcRenderer.send('start-contact-finder', { urls, keyword });
});

cfStopBtn.addEventListener('click', () => {
    ipcRenderer.send('stop-contact-finder');
    cfStopBtn.disabled = true;
});

cfExportExcelBtn.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'excel', data: cfScrapedData, type: 'contact' }));
cfExportCsvBtn.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'csv', data: cfScrapedData, type: 'contact' }));
cfExportJsonBtn.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'json', data: cfScrapedData, type: 'contact' }));
cfSaveDbBtn.addEventListener('click', () => {
    cfSaveDbBtn.disabled = true;
    cfSaveDbBtn.innerText = 'Saving...';
    ipcRenderer.send('save-to-db', { type: 'contact', data: cfScrapedData });
});
viewDbContactBtn.addEventListener('click', () => {
    viewDbContactBtn.innerText = 'Loading...';
    ipcRenderer.send('fetch-db-data', 'contact');
});

ipcRenderer.on('cf-progress', (event, data) => {
    cfProgressBarEl.style.width = `${data.percentage}%`;
    cfProgressPercentage.innerText = `${data.percentage}%`;
    cfCurrentAction.innerText = data.message;
});

ipcRenderer.on('cf-data', (event, item) => {
    cfScrapedData.push(item);
    cfTotalCount.innerText = cfScrapedData.length;

    const row = document.createElement('tr');
    row.innerHTML = `
        <td style="word-break: break-all;">
            ${item.website ? `<a href="${item.website}" target="_blank" class="text-primary hover:underline">${item.website}</a>` : '-'}
        </td>
        <td style="word-break: break-all;">${item.email || '-'}</td>
        <td>${item.phone || '-'}</td>
        <td><div style="max-height: 50px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;" title="${item.socials || ''}">${item.socials || '-'}</div></td>
        <td><div style="max-height: 50px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;" title="${item.address || ''}">${item.address || '-'}</div></td>
    `;
    cfResultsTableBody.insertBefore(row, cfResultsTableBody.firstChild);
});

ipcRenderer.on('cf-finished', (event, data) => {
    cfStatusText.innerText = data.stopped ? 'Stopped' : 'Completed';
    cfCurrentAction.innerText = 'Idle';
    cfStartBtn.disabled = false;
    cfStopBtn.disabled = true;
    
    if (cfScrapedData.length > 0) {
        cfExportExcelBtn.disabled = false;
        cfExportCsvBtn.disabled = false;
        cfExportJsonBtn.disabled = false;
        cfSaveDbBtn.disabled = false;
    }
});

ipcRenderer.on('cf-error', (event, errorMsg) => {
    cfStatusText.innerText = 'Error';
    cfCurrentAction.innerText = errorMsg;
    cfStartBtn.disabled = false;
    cfStopBtn.disabled = true;
    alert(`Error: ${errorMsg}`);
});

// ==========================================
// WHATSAPP SCRAPER LOGIC
// ==========================================
const waConnectBtn = document.getElementById('wa-connect-btn');
const waDisconnectBtn = document.getElementById('wa-disconnect-btn');
const waQrContainer = document.getElementById('wa-qr-container');
const waQrImg = document.getElementById('wa-qr-img');
const waConnectionStatus = document.getElementById('wa-connection-status');
const waGroupSelect = document.getElementById('wa-group-select');
const waGroupSearch = document.getElementById('wa-group-search');
const waScrapeBtn = document.getElementById('wa-scrape-btn');
const waExportExcel = document.getElementById('wa-export-excel');
const waExportCsv = document.getElementById('wa-export-csv');
const waExportJson = document.getElementById('wa-export-json');
const waSaveDbBtn = document.getElementById('wa-save-db');
const viewDbWhatsappBtn = document.getElementById('view-db-whatsapp');
const waResultsTableBody = document.querySelector('#wa-results-table tbody');
const waResultCount = document.getElementById('wa-result-count');
const waStatusText = document.getElementById('wa-status-text');

let waScrapedData = [];
let allWaGroups = []; // Store original groups

waConnectBtn.addEventListener('click', () => {
    waConnectionStatus.innerText = 'Status: Connecting...';
    waConnectBtn.disabled = true;
    ipcRenderer.send('wa-connect');
});

waDisconnectBtn.addEventListener('click', () => {
    waConnectionStatus.innerText = 'Status: Disconnecting...';
    waDisconnectBtn.disabled = true;
    ipcRenderer.send('wa-disconnect');
});

ipcRenderer.on('wa-qr', (event, qrDataUri) => {
    waConnectionStatus.innerText = 'Status: Scan QR Code';
    waQrImg.src = qrDataUri;
    waQrContainer.style.display = 'block';
});

function renderWaGroupSelect(groups) {
    waGroupSelect.innerHTML = '<option value="">-- Select a Group --</option>';
    
    groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.innerText = g.subject || 'Unknown Group';
        waGroupSelect.appendChild(opt);
    });
}

waGroupSearch.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    const filtered = allWaGroups.filter(g => (g.subject || '').toLowerCase().includes(term));
    renderWaGroupSelect(filtered);
    waScrapeBtn.disabled = true;
});

ipcRenderer.on('wa-connected', async () => {
    waConnectionStatus.innerText = 'Status: Connected';
    waConnectionStatus.style.color = '#28a745';
    waQrContainer.style.display = 'none';
    waConnectBtn.style.display = 'none';
    waDisconnectBtn.style.display = 'inline-block';
    waDisconnectBtn.disabled = false;

    // Fetch groups
    waGroupSelect.innerHTML = '<option value="">Loading groups...</option>';
    waGroupSearch.disabled = true;
    waGroupSelect.disabled = true;

    try {
        allWaGroups = await ipcRenderer.invoke('wa-get-groups');
    } catch (e) {
        console.error(e);
        allWaGroups = [];
    }
    
    waGroupSearch.disabled = false;
    waGroupSelect.disabled = false;
    
    renderWaGroupSelect(allWaGroups);
});

ipcRenderer.on('wa-disconnected', () => {
    waConnectionStatus.innerText = 'Status: Disconnected';
    waConnectionStatus.style.color = 'var(--text-secondary)';
    waQrContainer.style.display = 'none';
    waConnectBtn.style.display = 'inline-block';
    waConnectBtn.disabled = false;
    waDisconnectBtn.style.display = 'none';
    
    waGroupSearch.value = '';
    waGroupSearch.disabled = true;
    waGroupSelect.innerHTML = '<option value="">-- Connect first to see groups --</option>';
    waGroupSelect.disabled = true;
    waScrapeBtn.disabled = true;
});

ipcRenderer.on('wa-groups', (event, groups) => {
    // Only update if search isn't actively filtering it to avoid interrupting user typing
    if (!waGroupSearch.value) {
        allWaGroups = groups;
        renderWaGroupSelect(groups);
    } else {
        allWaGroups = groups;
    }
});

waGroupSelect.addEventListener('change', () => {
    if (waGroupSelect.value) {
        waScrapeBtn.disabled = false;
    } else {
        waScrapeBtn.disabled = true;
    }
});

waScrapeBtn.addEventListener('click', () => {
    const jid = waGroupSelect.value;
    if (!jid) return;
    
    waScrapeBtn.disabled = true;
    waStatusText.innerText = 'Scraping group...';
    if (currentAction) currentAction.innerText = 'Scraping WA group...';
    waResultsTableBody.innerHTML = '';
    waResultCount.innerText = '0';
    waScrapedData = [];
    
    waExportExcel.disabled = true;
    waExportCsv.disabled = true;
    waExportJson.disabled = true;
    waSaveDbBtn.disabled = true;
    
    ipcRenderer.send('wa-scrape-group', jid);
});

ipcRenderer.on('wa-scrape-result', (event, data) => {
    waScrapedData = data;
    waResultCount.innerText = data.length;
    waStatusText.innerText = 'Scraping completed';
    if (currentAction) currentAction.innerText = 'Completed';
    waScrapeBtn.disabled = false;
    
    data.forEach(item => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${item.id}</td>
            <td>${item.phone}</td>
            <td>${item.admin}</td>
        `;
        waResultsTableBody.appendChild(row);
    });
    
    if (data.length > 0) {
        waExportExcel.disabled = false;
        waExportCsv.disabled = false;
        waExportJson.disabled = false;
        waSaveDbBtn.disabled = false;
    }
});

ipcRenderer.on('wa-error', (event, msg) => {
    waStatusText.innerText = 'Error';
    if (currentAction) currentAction.innerText = 'Error';
    waScrapeBtn.disabled = false;
    alert(`Error: ${msg}`);
});

waExportExcel.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'excel', data: waScrapedData, type: 'whatsapp' }));
waExportCsv.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'csv', data: waScrapedData, type: 'whatsapp' }));
waExportJson.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'json', data: waScrapedData, type: 'whatsapp' }));
waSaveDbBtn.addEventListener('click', () => {
    waSaveDbBtn.disabled = true;
    waSaveDbBtn.innerText = 'Saving...';
    ipcRenderer.send('save-to-db', { type: 'whatsapp', data: waScrapedData });
});

viewDbWhatsappBtn.addEventListener('click', () => {
    viewDbWhatsappBtn.innerText = 'Loading...';
    ipcRenderer.send('fetch-db-data', 'whatsapp');
});

// Database IPC callbacks
ipcRenderer.on('save-db-success', (event, count) => {
    alert(`Successfully saved ${count} records to database.sqlite!`);
    // Restore button states
    if (saveDbBtn) { saveDbBtn.innerText = 'Save to SQLite DB'; saveDbBtn.disabled = false; }
    if (cfSaveDbBtn) { cfSaveDbBtn.innerText = 'Save to DB'; cfSaveDbBtn.disabled = false; }
    if (waSaveDbBtn) { waSaveDbBtn.innerText = 'Save to SQLite DB'; waSaveDbBtn.disabled = false; }
    const socialSaveBtn = document.getElementById('social-save-db');
    if (socialSaveBtn) { socialSaveBtn.innerText = 'Save to Contacts DB'; socialSaveBtn.disabled = false; }
});

ipcRenderer.on('save-db-error', (event, msg) => {
    alert(`Failed to save to database: ${msg}`);
    // Restore button states
    if (saveDbBtn) { saveDbBtn.innerText = 'Save to SQLite DB'; saveDbBtn.disabled = false; }
    if (waSaveDbBtn) { waSaveDbBtn.innerText = 'Save to SQLite DB'; waSaveDbBtn.disabled = false; }
    if (cfSaveDbBtn) { cfSaveDbBtn.innerText = 'Save to DB'; cfSaveDbBtn.disabled = false; }
    const socialSaveBtn = document.getElementById('social-save-db');
    if (socialSaveBtn) { socialSaveBtn.innerText = 'Save to Contacts DB'; socialSaveBtn.disabled = false; }
});

// ==========================================
// WhatsApp Sub-Menu Logic
// ==========================================
const waTabBtns = document.querySelectorAll('.wa-tab-btn');
const waTabContents = document.querySelectorAll('.wa-tab-content');

waTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        waTabBtns.forEach(b => b.classList.remove('active'));
        waTabContents.forEach(c => {
            c.classList.remove('active');
            c.style.display = 'none';
        });

        btn.classList.add('active');
        const targetId = btn.getAttribute('data-target');
        const targetContent = document.getElementById(targetId);
        targetContent.classList.add('active');
        targetContent.style.display = targetId === 'wa-inbox-view' || targetId === 'wa-scrape-view' ? 'flex' : 'block';
        if (targetId === 'wa-connect-view') targetContent.style.display = 'flex';
    });
});

// ==========================================
// Marketing Automation Logic
// ==========================================

// Marketing Tab Switching
const mTabBtns = document.querySelectorAll('.m-tab-btn');
const mTabContents = document.querySelectorAll('.m-tab-content');

mTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        mTabBtns.forEach(b => b.classList.remove('active'));
        mTabContents.forEach(c => {
            c.classList.remove('active');
            c.style.display = 'none';
        });
        btn.classList.add('active');
        const targetId = btn.getAttribute('data-target');
        const targetContent = document.getElementById(targetId);
        targetContent.classList.add('active');
        targetContent.style.display = 'block';
    });
});

// Import Contacts
const mImportBtn = document.getElementById('m-import-btn');
const mImportWaDbBtn = document.getElementById('m-import-wa-db-btn');
const mImportFile = document.getElementById('m-import-file');
mImportBtn.addEventListener('click', () => mImportFile.click());
mImportWaDbBtn.addEventListener('click', () => {
    mImportWaDbBtn.disabled = true;
    mImportWaDbBtn.innerText = 'Importing...';
    ipcRenderer.send('m-import-wa-db');
});
mImportFile.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        const filePath = e.target.files[0].path;
        ipcRenderer.send('m-import-contacts', filePath);
    }
});

ipcRenderer.on('m-import-success', (event, count) => {
    alert(`Successfully imported ${count} contacts!`);
    ipcRenderer.send('m-get-contacts');
    if (mImportWaDbBtn) { mImportWaDbBtn.disabled = false; mImportWaDbBtn.innerText = 'Import from Scraper DB'; }
});
ipcRenderer.on('m-import-error', (event, msg) => {
    alert(`Error importing contacts: ${msg}`);
    if (mImportWaDbBtn) { mImportWaDbBtn.disabled = false; mImportWaDbBtn.innerText = 'Import from Scraper DB'; }
});

// Refresh Contacts
const mRefreshContactsBtn = document.getElementById('m-refresh-contacts-btn');
const mContactsTbody = document.getElementById('m-contacts-tbody');
mRefreshContactsBtn.addEventListener('click', () => {
    ipcRenderer.send('m-get-contacts');
});
ipcRenderer.on('m-contacts-data', (event, contacts) => {
    if (contacts.length === 0) {
        mContactsTbody.innerHTML = '<tr><td colspan="7" style="text-align: center;">No contacts found. Import some!</td></tr>';
        return;
    }
    let html = '';
    contacts.forEach(c => {
        html += `<tr>
            <td>${c.id}</td>
            <td>${c.name}</td>
            <td>${c.phone}</td>
            <td>${c.company || ''}</td>
            <td>${c.city || ''}</td>
            <td>${c.category || ''}</td>
            <td style="color: green;">Ready</td>
        </tr>`;
    });
    mContactsTbody.innerHTML = html;
});

// File Selection for Media
const mCampMedia = document.getElementById('m-camp-media');
const mSelectMediaBtn = document.getElementById('m-select-media-btn');
const mMediaPath = document.getElementById('m-media-path');
mSelectMediaBtn.addEventListener('click', () => mCampMedia.click());
mCampMedia.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        mMediaPath.innerText = e.target.files[0].path;
    } else {
        mMediaPath.innerText = 'No file selected';
    }
});

// Start Campaign
const mCampStartBtn = document.getElementById('m-camp-start-btn');
mCampStartBtn.addEventListener('click', () => {
    const name = document.getElementById('m-camp-name').value || 'Unnamed Campaign';
    const message = document.getElementById('m-camp-message').value;
    const minDelay = document.getElementById('m-camp-min-delay').value;
    const maxDelay = document.getElementById('m-camp-max-delay').value;
    const mediaPath = mCampMedia.files.length > 0 ? mCampMedia.files[0].path : '';

    if (!message) {
        alert("Message template is required!");
        return;
    }

    ipcRenderer.send('m-start-campaign', {
        name,
        message,
        minDelay: parseInt(minDelay),
        maxDelay: parseInt(maxDelay),
        mediaPath
    });
    
    alert("Campaign queued! Check the Queue & Status tab.");
    
    // Switch to Queue tab
    mTabBtns[2].click();
    ipcRenderer.send('m-get-queue');
});

// Queue logic
const mRefreshQueueBtn = document.getElementById('m-refresh-queue-btn');
const mQueueTbody = document.getElementById('m-queue-tbody');
mRefreshQueueBtn.addEventListener('click', () => ipcRenderer.send('m-get-queue'));

ipcRenderer.on('m-queue-data', (event, queue) => {
    if (queue.length === 0) {
        mQueueTbody.innerHTML = '<tr><td colspan="5" style="text-align: center;">No queue data</td></tr>';
        return;
    }
    let html = '';
    queue.forEach(q => {
        let statusColor = 'inherit';
        if(q.status === 'Success') statusColor = 'green';
        if(q.status === 'Failed') statusColor = 'red';
        if(q.status === 'Sending') statusColor = 'blue';
        
        html += `<tr>
            <td>${q.id}</td>
            <td>${q.phone}</td>
            <td style="color: ${statusColor}; font-weight: bold;">${q.status}</td>
            <td>${q.error_msg || ''}</td>
            <td>${q.send_time || ''}</td>
        </tr>`;
    });
    mQueueTbody.innerHTML = html;
});

ipcRenderer.on('m-engine-status', (event, data) => {
    document.getElementById('m-queue-current-status').innerText = `Engine Status: ${data.status}`;
    if (data.counts) {
        document.getElementById('m-q-waiting').innerText = data.counts.waiting;
        document.getElementById('m-q-success').innerText = data.counts.success;
        document.getElementById('m-q-failed').innerText = data.counts.failed;
    }
});

// ==========================================
// WhatsApp Inbox Logic
// ==========================================
const waRefreshInboxBtn = document.getElementById('wa-refresh-inbox-btn');
const waChatList = document.getElementById('wa-chat-list');
const waChatMessages = document.getElementById('wa-chat-messages');
const waActiveChatName = document.getElementById('wa-active-chat-name');

waRefreshInboxBtn.addEventListener('click', () => {
    waRefreshInboxBtn.disabled = true;
    waRefreshInboxBtn.innerText = 'Loading...';
    waChatList.innerHTML = '<div style="padding: 20px; text-align: center;">Loading chats...</div>';
    ipcRenderer.send('wa-get-inbox');
});

ipcRenderer.on('wa-inbox-data', (event, chats) => {
    waRefreshInboxBtn.disabled = false;
    waRefreshInboxBtn.innerText = 'Refresh';
    
    if (chats.length === 0) {
        waChatList.innerHTML = '<div style="padding: 20px; text-align: center;">No chats found in store.</div>';
        return;
    }

    let html = '';
    chats.forEach(chat => {
        const date = new Date(chat.conversationTimestamp * 1000).toLocaleString();
        html += `
            <div class="chat-item" style="padding: 15px; border-bottom: 1px solid var(--border-color); cursor: pointer; transition: background 0.2s;" data-jid="${chat.id}" data-name="${chat.name}">
                <div style="font-weight: bold; margin-bottom: 5px;">${chat.name}</div>
                <div style="font-size: 12px; color: var(--text-secondary);">${chat.id}</div>
                <div style="font-size: 11px; color: var(--text-secondary); margin-top: 5px;">${date}</div>
            </div>
        `;
    });
    waChatList.innerHTML = html;

    // Add click listeners
    const chatItems = document.querySelectorAll('.chat-item');
    chatItems.forEach(item => {
        item.addEventListener('click', () => {
            chatItems.forEach(i => i.style.background = 'transparent');
            item.style.background = 'rgba(0, 123, 255, 0.1)';
            
            const jid = item.getAttribute('data-jid');
            const name = item.getAttribute('data-name');
            waActiveChatName.innerText = name;
            waChatMessages.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">Loading messages...</div>';
            
            ipcRenderer.send('wa-get-chat', jid);
        });
    });
});

ipcRenderer.on('wa-inbox-error', (event, msg) => {
    waRefreshInboxBtn.disabled = false;
    waRefreshInboxBtn.innerText = 'Refresh';
    waChatList.innerHTML = `<div style="padding: 20px; text-align: center; color: red;">Error: ${msg}</div>`;
});

ipcRenderer.on('wa-chat-history', (event, messages) => {
    if (messages.length === 0) {
        waChatMessages.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">No messages found in history.</div>';
        return;
    }

    let html = '';
    messages.forEach(msg => {
        const align = msg.fromMe ? 'align-self: flex-end; background-color: #dcf8c6; border: 1px solid #c8e6b1;' : 'align-self: flex-start; background-color: #fff; border: 1px solid #ddd;';
        const date = new Date(msg.timestamp * 1000).toLocaleString();
        const sender = msg.fromMe ? 'You' : msg.sender;
        
        html += `
            <div style="max-width: 70%; padding: 10px 15px; border-radius: 8px; margin-bottom: 10px; ${align}">
                <div style="font-size: 11px; color: #555; margin-bottom: 5px; font-weight: bold;">${sender}</div>
                <div style="font-size: 14px; color: #111; word-wrap: break-word;">${msg.text}</div>
                <div style="font-size: 10px; color: #888; margin-top: 5px; text-align: right;">${date}</div>
            </div>
        `;
    });
    waChatMessages.innerHTML = html;
    waChatMessages.scrollTop = waChatMessages.scrollHeight; // auto scroll to bottom
});

// ==========================================
// Database Viewer Modal Logic
// ==========================================
const dbModal = document.getElementById('db-modal');
const closeDbModal = document.getElementById('close-db-modal');
const dbModalTitle = document.getElementById('db-modal-title');
const dbResultsThead = document.getElementById('db-results-thead');
const dbResultsTbody = document.getElementById('db-results-tbody');

closeDbModal.addEventListener('click', () => {
    dbModal.style.display = 'none';
});

// Click outside to close
window.addEventListener('click', (event) => {
    if (event.target == dbModal) {
        dbModal.style.display = 'none';
    }
});

function restoreViewDbButtons() {
    if (viewDbMapsBtn) viewDbMapsBtn.innerText = 'View Saved Database';
    if (viewDbContactBtn) viewDbContactBtn.innerText = 'View Saved Database';
    if (viewDbWhatsappBtn) viewDbWhatsappBtn.innerText = 'View Saved Database';
}

ipcRenderer.on('fetch-db-success', (event, payload) => {
    restoreViewDbButtons();
    const { type, data } = payload;
    
    // Set Title
    if (type === 'maps') dbModalTitle.innerText = `Database Viewer (Google Maps - ${data.length} records)`;
    else if (type === 'contact') dbModalTitle.innerText = `Database Viewer (Contact Finder - ${data.length} records)`;
    else if (type === 'whatsapp') dbModalTitle.innerText = `Database Viewer (WhatsApp Scraper - ${data.length} records)`;
    
    // Set Headers
    let headerHtml = '<tr>';
    if (type === 'maps') {
        headerHtml += '<th>ID</th><th>Name</th><th>Rating</th><th>Phone</th><th>Category</th><th>Address</th><th>Website</th><th>Email</th><th>Timestamp</th>';
    } else if (type === 'contact') {
        headerHtml += '<th>ID</th><th>Website</th><th>Email</th><th>Phone</th><th>Socials</th><th>Address</th><th>Timestamp</th>';
    } else if (type === 'whatsapp') {
        headerHtml += '<th>ID</th><th>JID</th><th>Is Admin</th><th>Timestamp</th>';
    }
    headerHtml += '</tr>';
    dbResultsThead.innerHTML = headerHtml;

    // Populate Rows
    let rowsHtml = '';
    data.forEach(item => {
        rowsHtml += '<tr>';
        if (type === 'maps') {
            rowsHtml += `<td>${item.id}</td><td>${item.name || ''}</td><td>${item.rating || ''}</td><td>${item.phone || ''}</td><td>${item.category || ''}</td><td>${item.address || ''}</td><td>${item.website || ''}</td><td>${item.email || ''}</td><td>${item.timestamp}</td>`;
        } else if (type === 'contact') {
            rowsHtml += `<td>${item.id}</td><td>${item.website || ''}</td><td>${item.email || ''}</td><td>${item.phone || ''}</td><td>${item.socials || ''}</td><td>${item.address || ''}</td><td>${item.timestamp}</td>`;
        } else if (type === 'whatsapp') {
            rowsHtml += `<td>${item.id}</td><td>${item.phone_number_jid || ''}</td><td>${item.is_admin || ''}</td><td>${item.timestamp}</td>`;
        }
        rowsHtml += '</tr>';
    });
    dbResultsTbody.innerHTML = rowsHtml;

    // Show Modal
    dbModal.style.display = 'block';
});

ipcRenderer.on('fetch-db-error', (event, msg) => {
    restoreViewDbButtons();
    alert(`Failed to fetch database records: ${msg}`);
});

// ==========================================
// DATA MANAGEMENT VIEW LOGIC
// ==========================================

let dmAllData = [];
let dmFilteredData = [];
let dmSelectedItems = [];
let dmCurrentPage = 1;
const dmItemsPerPage = 50;

function applyDmFilters() {
    const searchVal = (document.getElementById('dm-search-input')?.value || '').toLowerCase();
    const sourceVal = document.getElementById('dm-source-select')?.value || '';
    
    dmFilteredData = dmAllData.filter(item => {
        const matchesSearch = item.name.toLowerCase().includes(searchVal) || item.company.toLowerCase().includes(searchVal);
        const matchesSource = sourceVal ? item.source === sourceVal : true;
        return matchesSearch && matchesSource;
    });
    
    dmSelectedItems = []; // Reset selection on filter change
    renderDmTable(1);
}

function renderDmTable(page) {
    const dmTbody = document.getElementById('dm-tbody');
    const paginationInfo = document.getElementById('dm-pagination-info');
    const paginationControls = document.getElementById('dm-pagination-controls');
    if (!dmTbody || !paginationInfo || !paginationControls) return;

    dmCurrentPage = page;
    const totalItems = dmFilteredData.length;
    const totalPages = Math.ceil(totalItems / dmItemsPerPage);
    
    if (dmCurrentPage < 1) dmCurrentPage = 1;
    if (dmCurrentPage > totalPages) dmCurrentPage = totalPages || 1;
    
    const startIndex = (dmCurrentPage - 1) * dmItemsPerPage;
    const endIndex = Math.min(startIndex + dmItemsPerPage, totalItems);
    
    const pageData = dmFilteredData.slice(startIndex, endIndex);
    
    dmTbody.innerHTML = '';
    pageData.forEach(item => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-surface-container-low transition-colors duration-150 group text-on-surface';
        
        let sourceClass = 'bg-surface-container-high text-on-surface-variant';
        if (item.source === 'Google Maps') sourceClass = 'bg-blue-500/20 text-blue-600';
        else if (item.source === 'WhatsApp') sourceClass = 'bg-green-500/20 text-green-600';
        else if (item.source === 'Directory') sourceClass = 'bg-purple-500/20 text-purple-600';
        else if (item.source === 'Social Media') sourceClass = 'bg-pink-500/20 text-pink-600';
        
        tr.innerHTML = `
            <td class="p-4"><input class="dm-row-checkbox rounded border-outline-variant text-primary focus:ring-primary" type="checkbox" value="${item.id}" data-source="${item.source}" /></td>
            <td class="p-4">
                <div class="font-semibold text-base text-on-surface">${item.name}</div>
                <div class="text-on-surface-variant text-xs">${item.company}</div>
            </td>
            <td class="p-4">
                <span class="inline-flex items-center px-2 py-1 rounded ${sourceClass} text-xs font-medium">
                    ${item.source}
                </span>
            </td>
            <td class="p-4 text-xs">
                ${item.email ? `<div>${item.email}</div>` : ''}
                <div class="text-on-surface-variant">${item.phone || '--'}</div>
            </td>
            <td class="p-4 text-on-surface-variant text-xs">${item.location || '--'}</td>
            <td class="p-4 text-xs text-on-surface-variant">${item.date}</td>
        `;
        dmTbody.appendChild(tr);
    });

    paginationInfo.innerText = `Showing ${totalItems > 0 ? startIndex + 1 : 0} to ${endIndex} of ${totalItems} entries`;
    paginationControls.innerHTML = '';
    
    const prevBtn = document.createElement('button');
    prevBtn.className = `px-3 py-1 border border-outline-variant rounded hover:bg-surface-container-low ${dmCurrentPage === 1 ? 'opacity-50 cursor-not-allowed text-on-surface-variant' : 'text-on-surface'}`;
    prevBtn.innerText = 'Prev';
    prevBtn.disabled = dmCurrentPage === 1;
    prevBtn.onclick = () => renderDmTable(dmCurrentPage - 1);
    paginationControls.appendChild(prevBtn);
    
    const pageIndicator = document.createElement('span');
    pageIndicator.className = 'px-3 py-1 border border-primary bg-primary text-white rounded font-bold';
    pageIndicator.innerText = `${dmCurrentPage} / ${totalPages || 1}`;
    paginationControls.appendChild(pageIndicator);
    
    const nextBtn = document.createElement('button');
    nextBtn.className = `px-3 py-1 border border-outline-variant rounded hover:bg-surface-container-low ${dmCurrentPage === totalPages || totalPages === 0 ? 'opacity-50 cursor-not-allowed text-on-surface-variant' : 'text-on-surface'}`;
    nextBtn.innerText = 'Next';
    nextBtn.disabled = dmCurrentPage === totalPages || totalPages === 0;
    nextBtn.onclick = () => renderDmTable(dmCurrentPage + 1);
    paginationControls.appendChild(nextBtn);
    
    // Attach event listeners to checkboxes
    const checkboxes = dmTbody.querySelectorAll('.dm-row-checkbox');
    const selectAllCb = document.getElementById('dm-select-all');
    
    if (selectAllCb) {
        selectAllCb.checked = dmFilteredData.length > 0 && dmSelectedItems.length === dmFilteredData.length;
    }
    
    checkboxes.forEach(cb => {
        // Restore checked state
        cb.checked = dmSelectedItems.some(item => item.id == cb.value && item.source === cb.dataset.source);
        
        cb.addEventListener('change', (e) => {
            if (e.target.checked) {
                dmSelectedItems.push({ id: cb.value, source: cb.dataset.source });
            } else {
                dmSelectedItems = dmSelectedItems.filter(item => !(item.id == cb.value && item.source === cb.dataset.source));
            }
            updateDmDeleteBtn();
            if (selectAllCb) {
                selectAllCb.checked = dmFilteredData.length > 0 && dmSelectedItems.length === dmFilteredData.length;
            }
        });
    });
}

function updateDmDeleteBtn() {
    const deleteBtn = document.getElementById('dm-delete-btn');
    if (deleteBtn) {
        if (dmSelectedItems.length > 0) {
            deleteBtn.classList.remove('hidden');
            deleteBtn.innerHTML = `<span class="material-symbols-outlined mr-2">delete</span> Delete (${dmSelectedItems.length})`;
        } else {
            deleteBtn.classList.add('hidden');
        }
    }
}

ipcRenderer.on('fetch-all-dm-success', (event, { maps, contact, whatsapp }) => {
    let combined = [];
    
    if (maps) {
        maps.forEach(m => {
            combined.push({
                id: m.id,
                name: m.name || m.category || 'Unknown Place',
                company: m.category || 'Maps Lead',
                source: 'Google Maps',
                email: m.email || '',
                phone: m.phone || '',
                location: m.address || '',
                date: m.timestamp || ''
            });
        });
    }
    
    if (contact) {
        contact.forEach(c => {
            const websiteLower = (c.website || '').toLowerCase();
            const isSocial = websiteLower.includes('facebook') || websiteLower.includes('instagram') || websiteLower.includes('linkedin');
            const compName = isSocial ? 'Social Scraper' : 'Contact Finder';
            const srcName = isSocial ? 'Social Media' : 'Directory';
            
            combined.push({
                id: c.id,
                name: c.website || 'Unknown Site',
                company: compName,
                source: srcName,
                email: c.email || '',
                phone: c.phone || '',
                location: c.address || (isSocial ? c.socials : ''),
                date: c.timestamp || ''
            });
        });
    }
    
    if (whatsapp) {
        whatsapp.forEach(w => {
            let p = w.phone_number_jid || '';
            if (p.includes('@')) p = p.split('@')[0];
            combined.push({
                id: w.id,
                name: 'Member ' + p,
                company: 'WA Group',
                source: 'WhatsApp',
                email: '',
                phone: p,
                location: '',
                date: w.timestamp || ''
            });
        });
    }
    
    combined.sort((a, b) => new Date(b.date) - new Date(a.date));
    dmAllData = combined;
    applyDmFilters();
});

// Event Listeners for Filters
document.getElementById('dm-search-input')?.addEventListener('input', applyDmFilters);
document.getElementById('dm-source-select')?.addEventListener('change', applyDmFilters);

document.getElementById('dm-select-all')?.addEventListener('change', (e) => {
    if (e.target.checked) {
        dmSelectedItems = dmFilteredData.map(item => ({ id: item.id.toString(), source: item.source }));
    } else {
        dmSelectedItems = [];
    }
    renderDmTable(dmCurrentPage);
    updateDmDeleteBtn();
});

document.getElementById('dm-delete-btn')?.addEventListener('click', () => {
    if (dmSelectedItems.length === 0) return;
    
    if (!confirm(`Are you sure you want to delete ${dmSelectedItems.length} selected item(s)?`)) return;
    
    document.getElementById('dm-delete-btn').innerText = 'Deleting...';
    ipcRenderer.send('delete-dm-data', dmSelectedItems);
});

document.getElementById('dm-export-btn')?.addEventListener('click', () => {
    if (dmFilteredData.length === 0) {
        alert('No data to export.');
        return;
    }
    
    const dataToExport = dmSelectedItems.length > 0 
        ? dmFilteredData.filter(item => dmSelectedItems.some(sel => sel.id == item.id && sel.source === item.source))
        : dmFilteredData;
        
    ipcRenderer.send('export-dm-excel', dataToExport);
});

document.getElementById('dm-view-broadcasts-btn')?.addEventListener('click', () => {
    // Switch to Broadcasts Tab
    document.querySelectorAll('.tab-nav-btn').forEach(b => {
        if (b.dataset.target === 'broadcast-view') {
            b.click();
        }
    });
});

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-nav-btn');
    if (btn && btn.dataset.target === 'broadcast-view') {
        ipcRenderer.send('get-broadcast-lists');
    }
});

const broadcastListsTbody = document.getElementById('broadcast-lists-tbody');
const broadcastListsContainer = document.getElementById('broadcast-lists-container');
const broadcastDetailsContainer = document.getElementById('broadcast-details-container');
const broadcastDetailsTbody = document.getElementById('broadcast-details-tbody');
const broadcastDetailTitle = document.getElementById('broadcast-detail-title');

document.getElementById('refresh-broadcasts-btn')?.addEventListener('click', () => {
    ipcRenderer.send('get-broadcast-lists');
});

ipcRenderer.on('get-broadcast-lists-success', (event, lists) => {
    broadcastListsContainer.classList.remove('hidden');
    broadcastDetailsContainer.classList.add('hidden');
    
    let rowsHtml = '';
    if (lists.length === 0) {
        rowsHtml = '<tr><td colspan="4" class="p-8 text-center text-black">No broadcast lists found.</td></tr>';
    } else {
        lists.forEach(item => {
            rowsHtml += `
            <tr class="hover:bg-surface-container-lowest transition-colors">
                <td class="p-4 font-medium !text-black">${item.name}</td>
                <td class="p-4">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
                        ${item.contact_count} contacts
                    </span>
                </td>
                <td class="p-4 text-sm !text-black">${new Date(item.timestamp).toLocaleString()}</td>
                <td class="p-4">
                    <button class="view-broadcast-details-btn px-3 py-1.5 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors text-sm font-medium" data-id="${item.id}" data-name="${item.name}">
                        View Details
                    </button>
                </td>
            </tr>`;
        });
    }
    broadcastListsTbody.innerHTML = rowsHtml;
    
    // Bind detail buttons
    document.querySelectorAll('.view-broadcast-details-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const listId = e.currentTarget.dataset.id;
            const listName = e.currentTarget.dataset.name;
            broadcastDetailTitle.innerText = `List: ${listName}`;
            
            broadcastDetailsTbody.innerHTML = '<tr><td colspan="4" class="p-8 text-center">Loading contacts...</td></tr>';
            broadcastListsContainer.classList.add('hidden');
            broadcastDetailsContainer.classList.remove('hidden');
            
            ipcRenderer.send('get-broadcast-contacts', listId);
        });
    });
});

ipcRenderer.on('get-broadcast-contacts-success', (event, contacts) => {
    let rowsHtml = '';
    if (contacts.length === 0) {
        rowsHtml = '<tr><td colspan="4" class="p-8 text-center text-black">No contacts in this list.</td></tr>';
    } else {
        contacts.forEach(c => {
            rowsHtml += `
            <tr class="hover:bg-surface-container-lowest transition-colors text-sm">
                <td class="p-4 font-medium !text-black">${c.name || '-'}</td>
                <td class="p-4 !text-black">${c.phone || '-'}</td>
                <td class="p-4 !text-black">${c.email || '-'}</td>
                <td class="p-4">
                    <span class="px-2 py-1 bg-surface-container rounded-md text-xs !text-black border border-gray-300">${c.source}</span>
                </td>
            </tr>`;
        });
    }
    broadcastDetailsTbody.innerHTML = rowsHtml;
});

document.getElementById('back-to-broadcasts-btn')?.addEventListener('click', () => {
    broadcastDetailsContainer.classList.add('hidden');
    broadcastListsContainer.classList.remove('hidden');
});

ipcRenderer.on('get-broadcast-lists-error', (event, msg) => {
    alert(`Failed to get broadcast lists: ${msg}`);
});
ipcRenderer.on('get-broadcast-contacts-error', (event, msg) => {
    alert(`Failed to get broadcast contacts: ${msg}`);
});

// Broadcast List Logic
const broadcastModal = document.getElementById('broadcast-modal');
const broadcastNameInput = document.getElementById('broadcast-name-input');
const cancelBroadcastBtn = document.getElementById('cancel-broadcast-btn');
const saveBroadcastBtn = document.getElementById('save-broadcast-btn');

document.getElementById('dm-broadcast-btn')?.addEventListener('click', () => {
    if (dmSelectedItems.length === 0) {
        alert('Please select at least one contact for the broadcast list.');
        return;
    }
    broadcastNameInput.value = '';
    broadcastModal.style.display = 'flex';
});

cancelBroadcastBtn?.addEventListener('click', () => {
    broadcastModal.style.display = 'none';
});

saveBroadcastBtn?.addEventListener('click', () => {
    const name = broadcastNameInput.value.trim();
    if (!name) {
        alert('Please enter a name for the broadcast list.');
        return;
    }
    
    // Get full contact details for selected items
    const contacts = dmFilteredData.filter(item => dmSelectedItems.some(sel => sel.id == item.id && sel.source === item.source));
    
    saveBroadcastBtn.innerText = 'Saving...';
    saveBroadcastBtn.disabled = true;
    
    ipcRenderer.send('save-broadcast-list', { name, contacts });
});

ipcRenderer.on('save-broadcast-success', (event, count) => {
    alert(`Successfully saved ${count} contacts to broadcast list: ${broadcastNameInput.value}`);
    broadcastModal.style.display = 'none';
    saveBroadcastBtn.innerText = 'Save List';
    saveBroadcastBtn.disabled = false;
    
    // Reset selection
    dmSelectedItems = [];
    const selectAllCb = document.getElementById('dm-select-all');
    if (selectAllCb) selectAllCb.checked = false;
    renderDmTable(dmCurrentPage);
    updateDmDeleteBtn();
});

ipcRenderer.on('save-broadcast-error', (event, msg) => {
    alert(`Failed to save broadcast list: ${msg}`);
    saveBroadcastBtn.innerText = 'Save List';
    saveBroadcastBtn.disabled = false;
});

ipcRenderer.on('export-dm-success', (event, path) => {
    alert(`Successfully exported data to:\n${path}`);
});

ipcRenderer.on('export-dm-error', (event, msg) => {
    alert(`Failed to export data: ${msg}`);
});

ipcRenderer.on('delete-dm-success', (event, count) => {
    alert(`Successfully deleted ${count} item(s).`);
    document.getElementById('dm-delete-btn').classList.add('hidden');
    ipcRenderer.send('fetch-all-dm-data'); // Refresh data
});

ipcRenderer.on('delete-dm-error', (event, msg) => {
    alert(`Error deleting items: ${msg}`);
    document.getElementById('dm-delete-btn').classList.add('hidden');
    ipcRenderer.send('fetch-all-dm-data'); // Refresh data anyway
});

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-nav-btn');
    if (btn && btn.dataset.target === 'dm-view') {
        ipcRenderer.send('fetch-all-dm-data');
    }
});

// ==========================================
// Social Media Scraper Logic
// ==========================================
let socialScrapedData = [];
const socialPlatform = document.getElementById('social-platform');
const socialKeyword = document.getElementById('social-keyword');
const socialCountryCode = document.getElementById('social-country-code');
const socialLimit = document.getElementById('social-limit');
const socialStartBtn = document.getElementById('social-start-btn');
const socialStopBtn = document.getElementById('social-stop-btn');
const socialResultsTableBody = document.querySelector('#social-results-table tbody');
const socialSaveDbBtn = document.getElementById('social-save-db');
const socialExportExcel = document.getElementById('social-export-excel');
const socialExportCsv = document.getElementById('social-export-csv');
const socialExportJson = document.getElementById('social-export-json');

socialStartBtn?.addEventListener('click', () => {
    const platform = socialPlatform.value;
    const keyword = socialKeyword.value.trim();
    const countryCode = socialCountryCode.value.trim();
    const limit = parseInt(socialLimit.value) || 5;

    if (!keyword || !countryCode) {
        alert('Keyword and Country Code are required!');
        return;
    }

    socialScrapedData = [];
    socialResultsTableBody.innerHTML = '';
    document.getElementById('social-total-count').innerText = '0';
    document.getElementById('social-progress-bar').style.width = '0%';
    document.getElementById('social-progress-percentage').innerText = '0%';
    document.getElementById('social-status-text').innerText = 'Scraping...';
    document.getElementById('social-current-action').innerText = 'Starting browser...';

    socialStartBtn.disabled = true;
    socialStopBtn.disabled = false;
    socialSaveDbBtn.disabled = true;
    socialExportExcel.disabled = true;
    socialExportCsv.disabled = true;
    socialExportJson.disabled = true;

    ipcRenderer.send('start-social-scraper', { platform, keyword, countryCode, limit });
});

socialStopBtn?.addEventListener('click', () => {
    ipcRenderer.send('stop-social-scraper');
    socialStopBtn.disabled = true;
});

ipcRenderer.on('social-log', (event, msg) => {
    document.getElementById('social-current-action').innerText = msg;
});

ipcRenderer.on('social-progress', (event, data) => {
    const percentage = Math.round((data.current / data.total) * 100);
    document.getElementById('social-progress-bar').style.width = `${percentage}%`;
    document.getElementById('social-progress-percentage').innerText = `${percentage}%`;
});

ipcRenderer.on('social-result', (event, item) => {
    socialScrapedData.push(item);
    document.getElementById('social-total-count').innerText = socialScrapedData.length;

    const row = document.createElement('tr');
    row.innerHTML = `
        <td>${item.no}</td>
        <td>${item.platform}</td>
        <td>${item.keyword}</td>
        <td>${item.phone || '-'}</td>
        <td>${item.email || '-'}</td>
    `;
    if(socialResultsTableBody) socialResultsTableBody.insertBefore(row, socialResultsTableBody.firstChild);
});

ipcRenderer.on('social-done', () => {
    document.getElementById('social-status-text').innerText = 'Completed';
    document.getElementById('social-current-action').innerText = 'Idle';
    socialStartBtn.disabled = false;
    socialStopBtn.disabled = true;

    if (socialScrapedData.length > 0) {
        socialSaveDbBtn.disabled = false;
        socialExportExcel.disabled = false;
        socialExportCsv.disabled = false;
        socialExportJson.disabled = false;
    }
});

ipcRenderer.on('social-error', (event, errorMsg) => {
    document.getElementById('social-status-text').innerText = 'Error';
    document.getElementById('social-current-action').innerText = errorMsg;
    socialStartBtn.disabled = false;
    socialStopBtn.disabled = true;
    alert(`Error: ${errorMsg}`);
});

socialSaveDbBtn?.addEventListener('click', () => {
    socialSaveDbBtn.disabled = true;
    socialSaveDbBtn.innerText = 'Saving...';
    ipcRenderer.send('save-to-db', { type: 'social', data: socialScrapedData });
});

socialExportExcel?.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'excel', data: socialScrapedData, type: 'social' }));
socialExportCsv?.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'csv', data: socialScrapedData, type: 'social' }));
socialExportJson?.addEventListener('click', () => ipcRenderer.send('export-data', { format: 'json', data: socialScrapedData, type: 'social' }));

