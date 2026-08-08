const marketingDB = require('./marketing_db');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose(); // Just to access db object directly from marketingDB if needed. Wait, marketing_db.js didn't export db. Let's add it there or just do another connection. I will do another connection for the engine.

const dbPath = path.join(__dirname, 'marketing.sqlite');
const db = new sqlite3.Database(dbPath);

let isEngineRunning = false;
let currentTimeout = null;
let mainWindowSender = null;
let currentSock = null;

function setSender(sender) {
    mainWindowSender = sender;
}

function startEngine(sock) {
    currentSock = sock;
    if (isEngineRunning) return;
    isEngineRunning = true;
    processQueue();
}

function stopEngine() {
    isEngineRunning = false;
    if (currentTimeout) clearTimeout(currentTimeout);
}

function getRandomDelay(min, max) {
    return Math.floor(Math.random() * (max - min + 1) + min) * 1000;
}

function getMimeType(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (['.jpg', '.jpeg', '.png'].includes(ext)) return 'image/jpeg';
    if (['.mp4', '.avi', '.mov'].includes(ext)) return 'video/mp4';
    if (['.mp3', '.ogg'].includes(ext)) return 'audio/mpeg';
    if (ext === '.pdf') return 'application/pdf';
    return 'application/octet-stream';
}

async function processQueue() {
    if (!isEngineRunning || !currentSock) return;

    try {
        const queue = await marketingDB.getPendingQueue();
        
        // Notify UI about queue stats
        if (mainWindowSender) {
            // Count overall stats
            const allQueue = await new Promise(r => db.all(`SELECT status, COUNT(*) as count FROM campaign_queue GROUP BY status`, (err, rows) => r(rows || [])));
            let stats = { waiting: 0, success: 0, failed: 0 };
            allQueue.forEach(row => {
                if(row.status === 'Waiting' || row.status === 'Sending') stats.waiting += row.count;
                if(row.status === 'Success') stats.success += row.count;
                if(row.status === 'Failed') stats.failed += row.count;
            });
            mainWindowSender.send('m-engine-status', { status: queue.length === 0 ? 'Idle' : 'Processing...', counts: stats });
            mainWindowSender.send('m-queue-data', await new Promise(r => db.all(`SELECT * FROM campaign_queue ORDER BY id DESC LIMIT 50`, (err, rows) => r(rows || []))));
        }

        if (queue.length === 0) {
            currentTimeout = setTimeout(processQueue, 5000);
            return;
        }

        const task = queue[0];
        
        if (mainWindowSender) mainWindowSender.send('m-engine-status', { status: `Sending to ${task.phone}...` });
        
        await marketingDB.updateQueueStatus(task.id, 'Sending');
        
        let target = task.phone;
        if (!target.includes('@')) target = `${target}@s.whatsapp.net`;

        // 1. Typing Simulation
        try {
            await currentSock.sendPresenceUpdate('composing', target);
            await new Promise(resolve => setTimeout(resolve, 2000));
            await currentSock.sendPresenceUpdate('paused', target);
        } catch (e) { console.error("Presence error", e); }

        // 2. Prepare message & media
        let sendOptions = {};
        if (task.media_path && fs.existsSync(task.media_path)) {
            const mimeType = getMimeType(task.media_path);
            if (mimeType.startsWith('image/')) {
                sendOptions = { image: fs.readFileSync(task.media_path), caption: task.message };
            } else if (mimeType.startsWith('video/')) {
                sendOptions = { video: fs.readFileSync(task.media_path), caption: task.message };
            } else {
                sendOptions = { document: fs.readFileSync(task.media_path), mimetype: mimeType, fileName: path.basename(task.media_path), caption: task.message };
            }
        } else {
            sendOptions = { text: task.message };
        }

        // 3. Send message
        try {
            await currentSock.sendMessage(target, sendOptions);
            await marketingDB.updateQueueStatus(task.id, 'Success');
        } catch (sendErr) {
            console.error("Send Error", sendErr);
            await marketingDB.updateQueueStatus(task.id, 'Failed', sendErr.message || 'Unknown error');
        }

        // Delay logic based on campaign settings
        let minDelay = 10;
        let maxDelay = 20;
        if (task.campaign_id) {
            const camp = await new Promise(r => db.get(`SELECT min_delay, max_delay FROM campaigns WHERE id = ?`, [task.campaign_id], (err, row) => r(row)));
            if (camp) {
                minDelay = camp.min_delay || 10;
                maxDelay = camp.max_delay || 20;
            }
        }
        
        const delay = getRandomDelay(minDelay, maxDelay);
        currentTimeout = setTimeout(processQueue, delay);

    } catch (err) {
        console.error('Engine error:', err);
        currentTimeout = setTimeout(processQueue, 5000);
    }
}

module.exports = {
    setSender,
    startEngine,
    stopEngine
};
