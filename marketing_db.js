const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const xlsx = require('xlsx');
const fs = require('fs');

const dbPath = path.join(__dirname, 'marketing.sqlite');
const db = new sqlite3.Database(dbPath);

function initDB() {
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS marketing_contacts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            phone TEXT UNIQUE,
            company TEXT,
            city TEXT,
            category TEXT,
            email TEXT,
            notes TEXT,
            tags TEXT,
            group_name TEXT,
            is_favorite INTEGER DEFAULT 0,
            is_blacklist INTEGER DEFAULT 0,
            is_unsubscribe INTEGER DEFAULT 0,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS campaigns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            target_count INTEGER,
            template TEXT,
            media_path TEXT,
            schedule_time DATETIME,
            min_delay INTEGER,
            max_delay INTEGER,
            status TEXT DEFAULT 'Draft',
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS campaign_queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            campaign_id INTEGER,
            contact_id INTEGER,
            phone TEXT,
            message TEXT,
            media_path TEXT,
            status TEXT DEFAULT 'Waiting',
            error_msg TEXT,
            send_time DATETIME,
            retry_count INTEGER DEFAULT 0
        )`);
    });
}

initDB();

// Contact Management
function saveContact(data) {
    return new Promise((resolve, reject) => {
        const stmt = db.prepare(`INSERT OR REPLACE INTO marketing_contacts 
            (name, phone, company, city, category, email, notes, tags, group_name) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        stmt.run([data.name, data.phone, data.company, data.city, data.category, data.email, data.notes, data.tags, data.group_name], function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
        });
        stmt.finalize();
    });
}

function getContacts(filters = {}) {
    return new Promise((resolve, reject) => {
        let sql = 'SELECT * FROM marketing_contacts WHERE is_blacklist = 0 AND is_unsubscribe = 0';
        let params = [];
        
        sql += ' ORDER BY id DESC';
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function importContactsFromExcel(filePath) {
    return new Promise(async (resolve, reject) => {
        try {
            const workbook = xlsx.readFile(filePath);
            const sheetName = workbook.SheetNames[0];
            const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);
            
            let importedCount = 0;
            
            db.serialize(() => {
                const stmt = db.prepare(`INSERT OR IGNORE INTO marketing_contacts (name, phone, company, city, category, email, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`);
                data.forEach(row => {
                    const phone = row['Phone'] || row['No WhatsApp'] || row['WhatsApp'] || row['phone'];
                    if (phone) {
                        const cleanPhone = phone.toString().replace(/[^0-9]/g, '');
                        if (cleanPhone.length > 5) {
                            stmt.run([
                                row['Name'] || row['Nama'] || '',
                                cleanPhone,
                                row['Company'] || row['Perusahaan'] || '',
                                row['City'] || row['Kota'] || '',
                                row['Category'] || row['Kategori'] || '',
                                row['Email'] || '',
                                row['Notes'] || row['Catatan'] || ''
                            ]);
                            importedCount++;
                        }
                    }
                });
                stmt.finalize((err) => {
                    if (err) reject(err);
                    else resolve(importedCount);
                });
            });
        } catch (error) {
            reject(error);
        }
    });
}

// Campaign Management
function createCampaign(data) {
    return new Promise((resolve, reject) => {
        const stmt = db.prepare(`INSERT INTO campaigns (name, target_count, template, media_path, schedule_time, min_delay, max_delay, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        stmt.run([data.name, data.target_count, data.template, data.media_path, data.schedule_time, data.min_delay, data.max_delay, data.status], function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
        });
        stmt.finalize();
    });
}

function queueMessage(campaign_id, phone, message, media_path = '') {
    return new Promise((resolve, reject) => {
        const stmt = db.prepare(`INSERT INTO campaign_queue (campaign_id, phone, message, media_path) VALUES (?, ?, ?, ?)`);
        stmt.run([campaign_id, phone, message, media_path], function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
        });
        stmt.finalize();
    });
}

function getPendingQueue() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT * FROM campaign_queue WHERE status = 'Waiting' OR (status = 'Failed' AND retry_count < 3) ORDER BY id ASC LIMIT 50`, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function updateQueueStatus(id, status, error_msg = '') {
    return new Promise((resolve, reject) => {
        db.run(`UPDATE campaign_queue SET status = ?, error_msg = ?, send_time = CURRENT_TIMESTAMP WHERE id = ?`, [status, error_msg, id], function(err) {
            if (err) reject(err);
            else {
                if (status === 'Failed') {
                    db.run(`UPDATE campaign_queue SET retry_count = retry_count + 1 WHERE id = ?`, [id]);
                }
                resolve();
            }
        });
    });
}

module.exports = {
    db,
    saveContact,
    getContacts,
    importContactsFromExcel,
    createCampaign,
    queueMessage,
    getPendingQueue,
    updateQueueStatus
};
