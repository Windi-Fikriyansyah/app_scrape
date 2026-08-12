const { chromium } = require('playwright');
const { db } = require('./database');
const urllib = require('url');

let browser = null;
let isRunning = false;
let shouldStop = false;

function extractContacts(text, countryCode) {
    const contacts = { phones: [], emails: [] };
    
    // Email regex
    const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
    const foundEmails = text.match(emailRe) || [];
    foundEmails.forEach(e => {
        const lower = e.toLowerCase();
        if (!contacts.emails.includes(lower)) contacts.emails.push(lower);
    });

    // Phone regex
    // Pattern to match numbers starting with +, or digits
    const phonePattern = new RegExp(`(?:\\+?[${countryCode}|0])[0-9\\-\\.\\s]{8,15}`, 'g');
    const waPattern = /wa\.me\/([0-9]+)/g;

    const matches = text.match(phonePattern) || [];
    for (let m of matches) {
        let raw = m.trim();
        let clean = raw.replace(/\D/g, '');
        
        if (clean.startsWith('0')) {
            clean = countryCode + clean.substring(1);
        } else if (!clean.startsWith(countryCode) && clean.length >= 9) {
            clean = countryCode + clean;
        }

        if (clean.length >= 10 && clean.length <= 15) {
            const formatted = '+' + clean;
            if (!contacts.phones.includes(formatted)) contacts.phones.push(formatted);
        }
    }

    let waMatch;
    while ((waMatch = waPattern.exec(text)) !== null) {
        const wa = waMatch[1];
        if (wa.length >= 10 && wa.length <= 15) {
            const formatted = wa.startsWith('+') ? wa : '+' + wa;
            if (!contacts.phones.includes(formatted)) contacts.phones.push(formatted);
        }
    }

    return contacts;
}

async function start(options, sender) {
    if (isRunning) return;
    isRunning = true;
    shouldStop = false;
    let contactsCount = 0;
    const seenContacts = new Set();
    
    // Pre-populate seenContacts from database
    try {
        await new Promise((resolve) => {
            const query = `
                SELECT phone, email FROM contact_data
                UNION
                SELECT phone, email FROM maps_data
            `;
            db.all(query, [], (err, rows) => {
                if (rows) {
                    rows.forEach(r => {
                        if (r.phone) seenContacts.add(r.phone);
                        if (r.email) seenContacts.add(r.email);
                    });
                }
                resolve();
            });
        });
        sender.send('social-log', `Memuat data filter dari database. Ditemukan ${seenContacts.size} kontak tersimpan.`);
    } catch (e) {
        console.error("Gagal memuat kontak dari database:", e);
    }
    
    const { platform, keyword, countryCode, limit } = options;
    const limitPages = parseInt(limit) || 5;

    let platformSite = "facebook.com";
    if (platform.toLowerCase() === "instagram") {
        platformSite = "instagram.com";
    } else if (platform.toLowerCase() === "linkedin") {
        platformSite = "linkedin.com";
    }

    // Include country code in query to increase chances of finding phone numbers, and keywords for emails
    const query = `+"${countryCode}" "${keyword}" ("@gmail.com" OR "@yahoo.com" OR "@hotmail.com") site:${platformSite}/`;
    
    sender.send('social-log', `🚀 Memulai pencarian ${platform} untuk: ${keyword}`);

    try {
        browser = await chromium.launch({ headless: false, args: ["--disable-blink-features=AutomationControlled"] });
        const context = await browser.newContext({
            userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            viewport: { width: 1280, height: 800 }
        });
        const page = await context.newPage();

        let session = null;
        let windowId = null;
        try {
            session = await context.newCDPSession(page);
            const res = await session.send('Browser.getWindowForTarget');
            windowId = res.windowId;
            
            // Segera minimize browser agar seolah-olah "headless" atau tersembunyi
            await session.send('Browser.setWindowBounds', {
                windowId,
                bounds: { windowState: 'minimized' }
            });
        } catch (err) {
            console.error("Gagal mendapatkan CDP Session atau minimize:", err);
        }

        const searchQuery = encodeURIComponent(query);
        const url = `https://www.google.com/search?q=${searchQuery}`;
        
        await page.goto(url, { waitUntil: "domcontentloaded" });

        // Handle cookie consent
        try {
            const consentBtn = page.locator('button:has-text("Accept all"), button:has-text("Setuju"), button:has-text("I agree"), button:has-text("Terima semua")');
            if (await consentBtn.isVisible({ timeout: 3000 })) {
                await consentBtn.click();
            }
        } catch (e) { }

        for (let i = 0; i < limitPages; i++) {
            if (shouldStop) break;
            
            sender.send('social-log', `📄 Scraping Halaman ${i+1}...`);
            await page.waitForTimeout(Math.floor(Math.random() * 2000) + 3000); // 3-5 seconds
            
            const content = await page.content();
            if (content.toLowerCase().includes("captcha") || page.url().includes("google.com/sorry")) {
                sender.send('social-log', "⚠️ CAPTCHA terdeteksi! Menampilkan browser agar Anda bisa mengisinya...");
                
                // Munculkan browser
                if (session && windowId) {
                    try {
                        await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
                    } catch(e) {}
                }

                try {
                    // Tunggu hingga hasil pencarian muncul (tanda CAPTCHA selesai)
                    await page.waitForSelector("div#search, .g", { timeout: 180000 }); // Tunggu hingga 3 menit
                    sender.send('social-log', "✅ CAPTCHA diselesaikan! Menyembunyikan browser kembali...");
                    
                    // Sembunyikan browser lagi
                    if (session && windowId) {
                        try {
                            await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
                        } catch(e) {}
                    }
                } catch (e) {
                    sender.send('social-log', "❌ Gagal melewati CAPTCHA (Waktu habis). Menghentikan scraper.");
                    sender.send('social-error', 'Waktu penyelesaian CAPTCHA telah habis.');
                    break;
                }
            }

            // Strategy 1: Result Blocks
            const selectors = [".g", "div[data-hveid]", "div.tF2Cxc"];
            let results = [];
            for (let selector of selectors) {
                try {
                    const found = await page.locator(selector).all();
                    if (found.length > 1) {
                        results = found;
                        break;
                    }
                } catch (e) {}
            }

            if (results && results.length > 0) {
                for (let res of results) {
                    if (shouldStop) break;
                    try {
                        const text = await res.innerText();
                        if (!text) continue;
                        
                        const extracted = extractContacts(text, countryCode);
                        
                        let maxLen = Math.max(extracted.phones.length, extracted.emails.length);
                        for (let k = 0; k < maxLen; k++) {
                            let phone = extracted.phones[k] || '';
                            let email = extracted.emails[k] || '';
                            let identifier = phone || email;
                            
                            if (identifier && !seenContacts.has(identifier)) {
                                if (phone) seenContacts.add(phone);
                                if (email) seenContacts.add(email);
                                contactsCount++;
                                sender.send('social-result', {
                                    no: contactsCount,
                                    platform: platform,
                                    keyword: keyword,
                                    phone: phone,
                                    email: email
                                });
                            }
                        }

                    } catch (e) {
                        continue;
                    }
                }
            } else {
                // Strategy 2: Deep Scan
                if (!shouldStop) {
                    const allDivs = await page.locator("div").all();
                    for (let j = 0; j < Math.min(allDivs.length, 200); j++) {
                        if (shouldStop) break;
                        try {
                            const dText = await allDivs[j].innerText();
                            if (dText && dText.length > 10 && dText.length < 500) {
                                const extracted = extractContacts(dText, countryCode);
                                
                                let maxLen = Math.max(extracted.phones.length, extracted.emails.length);
                                for (let k = 0; k < maxLen; k++) {
                                    let phone = extracted.phones[k] || '';
                                    let email = extracted.emails[k] || '';
                                    let identifier = phone || email;
                                    
                                    if (identifier && !seenContacts.has(identifier)) {
                                        if (phone) seenContacts.add(phone);
                                        if (email) seenContacts.add(email);
                                        contactsCount++;
                                        sender.send('social-result', {
                                            no: contactsCount,
                                            platform: platform,
                                            keyword: keyword,
                                            phone: phone,
                                            email: email
                                        });
                                    }
                                }
                            }
                        } catch (e) {
                            continue;
                        }
                    }
                }
            }

            sender.send('social-progress', { current: i + 1, total: limitPages });

            // Next Page
            const nextButton = page.locator('a#pnnext, a:has-text("Next"), a:has-text("Berikutnya")');
            if (await nextButton.count() > 0 && await nextButton.isVisible()) {
                try {
                    await nextButton.scrollIntoViewIfNeeded();
                    await nextButton.click({ timeout: 5000 });
                } catch (e) {
                    await page.evaluate(el => el.click(), await nextButton.elementHandle());
                }
            } else {
                sender.send('social-log', "🏁 Tidak ada halaman lagi.");
                break;
            }
        }
        
    } catch (e) {
        sender.send('social-log', `❌ Error: ${e.message}`);
        sender.send('social-error', e.message);
    } finally {
        if (browser) {
            await browser.close().catch(console.error);
            browser = null;
        }
        isRunning = false;
        sender.send('social-done');
    }
}

function stop() {
    shouldStop = true;
    if (browser) {
        browser.close().catch(console.error);
        browser = null;
    }
    isRunning = false;
}

module.exports = {
    start,
    stop
};
