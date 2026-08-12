const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const scraper = require('./scraper');

// Disable GPU Cache to prevent "Access is denied" cache errors on Windows
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
// Disable HTTP Cache to prevent disk_cache IO errors
app.commandLine.appendSwitch('disable-http-cache');

function createWindow() {
    const win = new BrowserWindow({
        width: 1000,
        height: 700,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        },
        backgroundColor: '#121212',
        titleBarStyle: 'hidden',
        titleBarOverlay: {
            color: '#1a1a1a',
            symbolColor: '#ffffff'
        }
    });

    win.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

ipcMain.on('start-scraping', async (event, options) => {
    try {
        await scraper.start(options, event.sender);
    } catch (error) {
        event.sender.send('scraping-error', error.message);
    }
});

ipcMain.on('stop-scraping', (event) => {
    scraper.stop();
});

const exporter = require('./exporter');
const dbModule = require('./database');

ipcMain.on('export-data', async (event, dataPayload) => {
    await exporter.exportData(dataPayload.format, dataPayload.data, event.sender, dataPayload.type);
});

// Database Save
ipcMain.on('save-to-db', async (event, payload) => {
    try {
        const count = await dbModule.saveData(payload.type, payload.data);
        event.sender.send('save-db-success', count);
    } catch (err) {
        event.sender.send('save-db-error', err.message);
    }
});

// Database Fetch
ipcMain.on('fetch-db-data', async (event, type) => {
    try {
        const data = await dbModule.getData(type);
        event.sender.send('fetch-db-success', { type, data });
    } catch (err) {
        event.sender.send('fetch-db-error', err.message);
    }
});

// Fetch ALL data for Data Management View
ipcMain.on('fetch-all-dm-data', async (event) => {
    try {
        const mapsData = await dbModule.getData('maps');
        const contactData = await dbModule.getData('contact');
        const waData = await dbModule.getData('whatsapp');
        
        event.sender.send('fetch-all-dm-success', {
            maps: mapsData,
            contact: contactData,
            whatsapp: waData
        });
    } catch (err) {
        event.sender.send('fetch-all-dm-error', err.message);
    }
});

// Delete Data Management Data
ipcMain.on('delete-dm-data', async (event, items) => {
    try {
        const deletedCount = await dbModule.deleteData(items);
        event.sender.send('delete-dm-success', deletedCount);
    } catch (err) {
        event.sender.send('delete-dm-error', err.message);
    }
});

ipcMain.on('save-broadcast-list', async (event, { name, contacts }) => {
    try {
        const count = await dbModule.saveBroadcastList(name, contacts);
        event.sender.send('save-broadcast-success', count);
    } catch (err) {
        event.sender.send('save-broadcast-error', err.message);
    }
});

ipcMain.on('get-broadcast-lists', async (event) => {
    try {
        const lists = await dbModule.getBroadcastLists();
        event.sender.send('get-broadcast-lists-success', lists);
    } catch (err) {
        event.sender.send('get-broadcast-lists-error', err.message);
    }
});

ipcMain.on('get-broadcast-contacts', async (event, listId) => {
    try {
        const contacts = await dbModule.getBroadcastContacts(listId);
        event.sender.send('get-broadcast-contacts-success', contacts);
    } catch (err) {
        event.sender.send('get-broadcast-contacts-error', err.message);
    }
});

ipcMain.on('export-dm-excel', async (event, data) => {
    try {
        const xlsx = require('xlsx');
        const { dialog } = require('electron');
        
        const { filePath } = await dialog.showSaveDialog({
            title: 'Export to Excel',
            defaultPath: 'ScrapeFlow_Data.xlsx',
            filters: [{ name: 'Excel Files', extensions: ['xlsx'] }]
        });
        
        if (!filePath) return; // User cancelled
        
        const worksheet = xlsx.utils.json_to_sheet(data);
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, 'Data');
        
        xlsx.writeFile(workbook, filePath);
        event.sender.send('export-dm-success', filePath);
    } catch (err) {
        console.error('Export error:', err);
        event.sender.send('export-dm-error', err.message);
    }
});

ipcMain.on('start-contact-finder', async (event, options) => {
    const contactFinder = require('./contact_finder');
    try {
        await contactFinder.start(options, event.sender);
    } catch (error) {
        event.sender.send('cf-error', error.message);
    }
});

ipcMain.on('stop-contact-finder', (event) => {
    const contactFinder = require('./contact_finder');
    contactFinder.stop();
});

// ==========================================
// SOCIAL SCRAPER IPC
// ==========================================
const socialScraper = require('./social_scraper');

ipcMain.on('start-social-scraper', async (event, options) => {
    try {
        await socialScraper.start(options, event.sender);
    } catch (error) {
        event.sender.send('social-error', error.message);
    }
});

ipcMain.on('stop-social-scraper', (event) => {
    socialScraper.stop();
});

// ==========================================
// WHATSAPP SCRAPER IPC
// ==========================================
const whatsappScraper = require('./whatsapp_scraper');

ipcMain.on('wa-connect', (event) => {
    whatsappScraper.connectToWhatsApp(event.sender);
});

ipcMain.on('wa-disconnect', () => {
    whatsappScraper.disconnectWhatsApp();
});

ipcMain.handle('wa-get-groups', async () => {
    return await whatsappScraper.getGroups();
});

ipcMain.on('wa-scrape-group', async (event, jid) => {
    await whatsappScraper.scrapeGroup(jid, event.sender);
});

ipcMain.on('wa-broadcast', async (event, payload) => {
    await whatsappScraper.broadcastMessage(payload.targets, payload.message, event.sender);
});

ipcMain.on('wa-get-inbox', async (event) => {
    await whatsappScraper.getInbox(event.sender);
});

ipcMain.on('wa-get-chat', async (event, jid) => {
    await whatsappScraper.getChatHistory(jid, event.sender);
});

// ==========================================
// MARKETING AUTOMATION IPC
// ==========================================
const marketingDB = require('./marketing_db');
const marketingEngine = require('./marketing_engine');

ipcMain.on('m-import-contacts', async (event, filePath) => {
    try {
        const count = await marketingDB.importContactsFromExcel(filePath);
        event.sender.send('m-import-success', count);
    } catch (e) {
        event.sender.send('m-import-error', e.message);
    }
});

ipcMain.on('m-import-wa-db', async (event) => {
    try {
        const records = await dbModule.getData('whatsapp');
        let count = 0;
        for (const r of records) {
            let phone = r.phone_number_jid;
            if (phone.includes('@')) phone = phone.split('@')[0];
            
            await marketingDB.saveContact({
                name: 'Member ' + phone,
                phone: phone,
                company: '',
                city: '',
                category: '',
                email: '',
                notes: 'Imported from Scraper DB',
                tags: '',
                group_name: ''
            });
            count++;
        }
        event.sender.send('m-import-success', count);
    } catch (e) {
        event.sender.send('m-import-error', e.message);
    }
});

ipcMain.on('m-get-contacts', async (event) => {
    try {
        const contacts = await marketingDB.getContacts();
        event.sender.send('m-contacts-data', contacts);
    } catch (e) {
        console.error("m-get-contacts error", e);
    }
});

ipcMain.on('m-get-queue', async (event) => {
    try {
        const queue = await new Promise(r => marketingDB.db ? marketingDB.db.all(`SELECT * FROM campaign_queue ORDER BY id DESC LIMIT 50`, (err, rows) => r(rows||[])) : r([]));
        event.sender.send('m-queue-data', queue);
    } catch (e) {
        console.error("m-get-queue error", e);
    }
});

ipcMain.on('m-start-campaign', async (event, payload) => {
    try {
        const contacts = await marketingDB.getContacts();
        if (contacts.length === 0) {
            event.sender.send('m-import-error', 'No contacts to send to.');
            return;
        }

        const campId = await marketingDB.createCampaign({
            name: payload.name,
            target_count: contacts.length,
            template: payload.message,
            media_path: payload.mediaPath,
            schedule_time: null,
            min_delay: payload.minDelay,
            max_delay: payload.maxDelay,
            status: 'Running'
        });

        // Queue all contacts with variable replacement
        for (const c of contacts) {
            let compiledMessage = payload.message
                .replace(/{{nama}}/gi, c.name || '')
                .replace(/{{perusahaan}}/gi, c.company || '')
                .replace(/{{kota}}/gi, c.city || '');
            await marketingDB.queueMessage(campId, c.phone, compiledMessage, payload.mediaPath);
        }

        // Start Engine
        marketingEngine.setSender(event.sender);
        marketingEngine.startEngine(whatsappScraper.getSock());
        
    } catch (e) {
        console.error("Campaign start error", e);
    }
});
