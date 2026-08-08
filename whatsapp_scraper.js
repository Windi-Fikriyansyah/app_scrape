const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const QRCode = require('qrcode');
const pino = require('pino');
const path = require('path');
const fs = require('fs');

let sock = null;
let isConnected = false;

// Custom in-memory store since v7 removed makeInMemoryStore
let myStore = {
    chats: {},
    messages: {}
};

const storePath = path.join(__dirname, 'wa_store.json');
if (fs.existsSync(storePath)) {
    try {
        const data = fs.readFileSync(storePath, 'utf8');
        myStore = JSON.parse(data);
    } catch (e) {
        console.error('Failed to read store', e);
    }
}
setInterval(() => {
    try {
        fs.writeFileSync(storePath, JSON.stringify(myStore));
    } catch (e) {}
}, 10_000);

async function connectToWhatsApp(sender) {
    const authDir = path.join(__dirname, 'wa_auth_info');
    const { state, saveCreds } = await useMultiFileAuthState(authDir);

    sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: 'silent' })
    });

    // Listen to store events
    sock.ev.on('messaging-history.set', ({ chats, contacts, messages, isLatest }) => {
        for (const chat of chats) myStore.chats[chat.id] = chat;
        for (const msg of messages) {
            const jid = msg.key.remoteJid;
            if (!myStore.messages[jid]) myStore.messages[jid] = [];
            myStore.messages[jid].push(msg);
        }
    });

    sock.ev.on('chats.upsert', newChats => {
        for (const chat of newChats) myStore.chats[chat.id] = { ...myStore.chats[chat.id], ...chat };
    });

    sock.ev.on('chats.update', updates => {
        for (const update of updates) {
            if (myStore.chats[update.id]) myStore.chats[update.id] = { ...myStore.chats[update.id], ...update };
        }
    });

    sock.ev.on('messages.upsert', ({ messages, type }) => {
        for (const msg of messages) {
            const jid = msg.key.remoteJid;
            if (!myStore.messages[jid]) myStore.messages[jid] = [];
            myStore.messages[jid].push(msg);
        }
    });

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            try {
                const qrDataUri = await QRCode.toDataURL(qr);
                if (sender) sender.send('wa-qr', qrDataUri);
            } catch (err) {
                console.error('Failed to generate QR code', err);
            }
        }
        
        if (connection === 'close') {
            isConnected = false;
            const shouldReconnect = lastDisconnect.error && lastDisconnect.error.output && lastDisconnect.error.output.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) {
                connectToWhatsApp(sender);
            } else {
                if (sender) sender.send('wa-disconnected');
            }
        } else if (connection === 'open') {
            isConnected = true;
            if (sender) sender.send('wa-connected');
        }
    });

    sock.ev.on('creds.update', saveCreds);
}

function disconnectWhatsApp(sender) {
    if (sock) {
        sock.logout();
        sock = null;
    }
    const authDir = path.join(__dirname, 'wa_auth_info');
    if (fs.existsSync(authDir)) {
        fs.rmSync(authDir, { recursive: true, force: true });
    }
    if (fs.existsSync(storePath)) {
        fs.unlinkSync(storePath);
    }
    isConnected = false;
    if (sender) sender.send('wa-disconnected');
}

async function getGroups(sender) {
    if (!sock) return [];
    try {
        const groups = await Promise.race([
            sock.groupFetchAllParticipating(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout fetching groups')), 15000))
        ]);
        const result = Object.values(groups).map(g => ({
            id: g.id,
            subject: g.subject
        }));
        if (sender) sender.send('wa-groups', result);
        return result;
    } catch (e) {
        console.error('Error fetching groups, using fallback store', e);
        const fallbackGroups = Object.values(myStore.chats)
            .filter(c => c.id && c.id.endsWith('@g.us'))
            .map(g => ({
                id: g.id,
                subject: g.name || g.subject || 'Unknown Group'
            }));
        return fallbackGroups;
    }
}

async function scrapeGroup(jid, sender) {
    if (!sock) return;
    try {
        const groupMetadata = await sock.groupMetadata(jid);
        const participants = groupMetadata.participants || [];
        
        const data = participants.map((p, index) => {
            return {
                id: index + 1,
                jid: p.id,
                phone: p.id,
                admin: p.admin ? 'Yes' : 'No'
            };
        });
        
        if (sender) sender.send('wa-scrape-result', data);
    } catch (e) {
        console.error('Error scraping group', e);
        if (sender) sender.send('wa-error', 'Failed to scrape group metadata. You might not have access.');
    }
}

async function broadcastMessage(targets, message, sender) {
    if (!sock) {
        sender.send('wa-broadcast-error', 'WhatsApp not connected.');
        return;
    }

    for (let i = 0; i < targets.length; i++) {
        let target = targets[i].trim();
        if (!target) continue;
        if (!target.includes('@')) target = `${target}@s.whatsapp.net`;

        try {
            await sock.sendMessage(target, { text: message });
            sender.send('wa-broadcast-progress', { status: `Sent to ${target}`, current: i + 1, total: targets.length });
        } catch (e) {
            sender.send('wa-broadcast-progress', { status: `Failed ${target}`, current: i + 1, total: targets.length });
        }
        if (i < targets.length - 1) await new Promise(r => setTimeout(r, 3000));
    }
    sender.send('wa-broadcast-done', 'Broadcast completed.');
}

async function getInbox(sender) {
    const chats = Object.values(myStore.chats).map(c => ({
        id: c.id,
        name: c.name || c.id,
        unreadCount: c.unreadCount || 0,
        conversationTimestamp: c.conversationTimestamp || 0
    })).sort((a, b) => b.conversationTimestamp - a.conversationTimestamp);
    
    sender.send('wa-inbox-data', chats);
}

async function getChatHistory(jid, sender) {
    const messages = myStore.messages[jid];
    if (!messages) {
        sender.send('wa-chat-history', []);
        return;
    }
    const formattedMsgs = messages.map(m => ({
        id: m.key.id,
        fromMe: m.key.fromMe,
        sender: m.key.participant || m.key.remoteJid,
        timestamp: m.messageTimestamp,
        text: m.message?.conversation || m.message?.extendedTextMessage?.text || '[Media]'
    }));
    sender.send('wa-chat-history', formattedMsgs);
}

module.exports = {
    connectToWhatsApp,
    disconnectWhatsApp,
    getGroups,
    scrapeGroup,
    broadcastMessage,
    getInbox,
    getChatHistory,
    getSock: () => sock
};
