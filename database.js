const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database', err.message);
    } else {
        console.log('Connected to the SQLite database.');
    }
});

// Run table creation synchronously so it is queued before any inserts
createTables();

function createTables() {
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS maps_data (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            rating TEXT,
            phone TEXT,
            category TEXT,
            address TEXT,
            website TEXT,
            email TEXT,
            gps_coordinates TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS contact_data (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            website TEXT,
            email TEXT,
            phone TEXT,
            socials TEXT,
            address TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS whatsapp_data (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            phone_number_jid TEXT,
            is_admin TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS broadcast_lists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS broadcast_contacts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            list_id INTEGER,
            name TEXT,
            phone TEXT,
            email TEXT,
            source TEXT,
            FOREIGN KEY(list_id) REFERENCES broadcast_lists(id)
        )`);
    });
}

function saveData(type, data) {
    return new Promise((resolve, reject) => {
        if (!data || data.length === 0) {
            return resolve(0);
        }

        db.serialize(() => {
            let stmt;
            db.run('BEGIN TRANSACTION');

            if (type === 'maps') {
                stmt = db.prepare(`INSERT INTO maps_data (name, rating, phone, category, address, website, email, gps_coordinates) 
                    SELECT ?, ?, ?, ?, ?, ?, ?, ?
                    WHERE NOT EXISTS (
                        SELECT 1 FROM maps_data WHERE phone = ? AND phone != ''
                    )`);
                data.forEach(item => {
                    stmt.run([
                        item.title || item.name || '',
                        item.rating || '',
                        item.phone || '',
                        item.type || item.category || '',
                        item.address || '',
                        item.website || '',
                        item.email || '',
                        JSON.stringify(item.gps_coordinates || {}),
                        item.phone || ''
                    ]);
                });
            } else if (type === 'contact') {
                stmt = db.prepare(`INSERT INTO contact_data (website, email, phone, socials, address) 
                    SELECT ?, ?, ?, ?, ?
                    WHERE NOT EXISTS (
                        SELECT 1 FROM contact_data WHERE (phone = ? AND phone != '') OR (email = ? AND email != '')
                    )`);
                data.forEach(item => {
                    stmt.run([
                        item.website || '',
                        item.email || '',
                        item.phone || '',
                        item.socials || '',
                        item.address || '',
                        item.phone || '',
                        item.email || ''
                    ]);
                });
            } else if (type === 'whatsapp') {
                stmt = db.prepare(`INSERT INTO whatsapp_data (phone_number_jid, is_admin) 
                    SELECT ?, ?
                    WHERE NOT EXISTS (
                        SELECT 1 FROM whatsapp_data WHERE phone_number_jid = ?
                    )`);
                data.forEach(item => {
                    stmt.run([
                        item.phone || '', // Using item.phone because that's where JID is stored in frontend logic
                        item.admin || '',
                        item.phone || ''
                    ]);
                });
            } else if (type === 'social') {
                stmt = db.prepare(`INSERT INTO contact_data (website, email, phone, socials, address) 
                    SELECT ?, ?, ?, ?, ?
                    WHERE NOT EXISTS (
                        SELECT 1 FROM contact_data WHERE (phone = ? AND phone != '') OR (email = ? AND email != '')
                    )`);
                data.forEach(item => {
                    stmt.run([
                        item.platform || '',
                        item.email || '',
                        item.phone || '',
                        item.keyword || '',
                        '', // address
                        item.phone || '',
                        item.email || ''
                    ]);
                });
            } else {
                db.run('ROLLBACK');
                return reject(new Error('Unknown data type'));
            }

            stmt.finalize();
            db.run('COMMIT', (err) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(data.length);
                }
            });
        });
    });
}

function getData(type) {
    return new Promise((resolve, reject) => {
        let sql = '';
        if (type === 'maps') {
            sql = 'SELECT * FROM maps_data ORDER BY id DESC';
        } else if (type === 'contact') {
            sql = 'SELECT * FROM contact_data ORDER BY id DESC';
        } else if (type === 'whatsapp') {
            sql = 'SELECT * FROM whatsapp_data ORDER BY id DESC';
        } else {
            return reject(new Error('Unknown data type'));
        }

        db.all(sql, [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function deleteData(items) {
    return new Promise((resolve, reject) => {
        if (!items || items.length === 0) return resolve(0);
        
        db.serialize(() => {
            db.run('BEGIN TRANSACTION');
            
            let count = 0;
            items.forEach(item => {
                let tableName = '';
                if (item.source === 'Google Maps') tableName = 'maps_data';
                else if (item.source === 'Directory') tableName = 'contact_data';
                else if (item.source === 'WhatsApp') tableName = 'whatsapp_data';
                
                if (tableName) {
                    db.run(`DELETE FROM ${tableName} WHERE id = ?`, [item.id], function(err) {
                        if (!err) count += this.changes;
                    });
                }
            });
            
            db.run('COMMIT', (err) => {
                if (err) reject(err);
                else resolve(count);
            });
        });
    });
}

function saveBroadcastList(name, contacts) {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run('BEGIN TRANSACTION');
            db.run(`INSERT INTO broadcast_lists (name) VALUES (?)`, [name], function(err) {
                if (err) {
                    db.run('ROLLBACK');
                    return reject(err);
                }
                const listId = this.lastID;
                const stmt = db.prepare(`INSERT INTO broadcast_contacts (list_id, name, phone, email, source) VALUES (?, ?, ?, ?, ?)`);
                
                contacts.forEach(c => {
                    stmt.run([listId, c.name, c.phone, c.email, c.source]);
                });
                
                stmt.finalize();
                db.run('COMMIT', (commitErr) => {
                    if (commitErr) reject(commitErr);
                    else resolve(contacts.length);
                });
            });
        });
    });
}

function getBroadcastLists() {
    return new Promise((resolve, reject) => {
        const query = `
            SELECT bl.id, bl.name, bl.timestamp, COUNT(bc.id) as contact_count
            FROM broadcast_lists bl
            LEFT JOIN broadcast_contacts bc ON bl.id = bc.list_id
            GROUP BY bl.id
            ORDER BY bl.timestamp DESC
        `;
        db.all(query, [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
}

function getBroadcastContacts(listId) {
    return new Promise((resolve, reject) => {
        const query = `SELECT id, name, phone, email, source FROM broadcast_contacts WHERE list_id = ? ORDER BY id ASC`;
        db.all(query, [listId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
}

module.exports = {
    saveData,
    getData,
    deleteData,
    saveBroadcastList,
    getBroadcastLists,
    getBroadcastContacts,
    db
};
