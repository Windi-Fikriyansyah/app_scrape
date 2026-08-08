const axios = require('axios');
const cheerio = require('cheerio');
const os = require('os');
const URL = require('url').URL;
const { chromium } = require('playwright');

let isStopped = false;
let browserInstance = null;

const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ---------- Extractors ----------

function extractEmails(text, $) {
    const emails = new Set();

    const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
    if (matches) matches.forEach(e => emails.add(e.toLowerCase()));

    if ($) {
        $('a[href^="mailto:"]').each((i, el) => {
            const href = $(el).attr('href');
            if (href) {
                const emailMatch = href.replace('mailto:', '').split('?')[0].trim();
                if (emailMatch && emailMatch.includes('@')) {
                    emails.add(emailMatch.toLowerCase());
                }
            }
        });
    }

    return Array.from(emails).filter(e => {
        const lower = e.toLowerCase();
        return !lower.endsWith('.png') && !lower.endsWith('.jpg') && !lower.endsWith('.jpeg') &&
            !lower.endsWith('.gif') && !lower.endsWith('.webp') && !lower.endsWith('.svg') &&
            !lower.includes('sentry') && !lower.includes('@example.com') &&
            !lower.includes('wixpress.com') && !lower.startsWith('bootstrap@') &&
            !lower.includes('nama@anda.com') && !lower.includes('email@anda.com') &&
            !lower.includes('your@email.com') && !lower.includes('domain.com');
    });
}

function extractPhones(text, $) {
    const validPhones = new Set();

    // Indonesian phone focus (landline + mobile)
    const phoneRegex = /(?:\+?62|0)(?:[2-9]{1,2}[\-\s.]?[0-9]{5,8}|8[1-9][0-9][\-\s.]?[0-9]{3}[\-\s.]?[0-9]{3,5})\b/g;
    const matches = text.match(phoneRegex);
    if (matches) {
        for (const p of matches) {
            const clean = p.replace(/[^\d+]/g, '');
            if (clean.length >= 9 && clean.length <= 15) validPhones.add(clean);
        }
    }

    if ($) {
        $('a[href*="wa.me/"], a[href*="api.whatsapp.com/send"], a[href^="tel:"]').each((i, el) => {
            const href = $(el).attr('href');
            if (!href) return;

            let num = '';
            if (href.includes('wa.me/')) {
                num = href.split('wa.me/')[1].split('?')[0].replace(/[^\d]/g, '');
            } else if (href.includes('api.whatsapp.com/send')) {
                try {
                    const urlParams = new URLSearchParams(href.split('?')[1]);
                    if (urlParams.has('phone')) num = urlParams.get('phone').replace(/[^\d]/g, '');
                } catch (e) { /* ignore malformed query */ }
            } else if (href.startsWith('tel:')) {
                num = href.replace('tel:', '').replace(/[^\d]/g, '');
            }

            if (num.length >= 9 && num.length <= 15) validPhones.add(num);
        });
    }

    return Array.from(validPhones);
}

function extractSocials(html) {
    const socials = new Set();
    const $ = cheerio.load(html);
    $('a[href*="instagram.com"], a[href*="facebook.com"], a[href*="linkedin.com"], a[href*="tiktok.com"], a[href*="twitter.com"], a[href*="x.com"]')
        .each((i, el) => {
            const href = $(el).attr('href');
            if (href && !href.includes('/sharer') && !href.includes('/share') && !href.includes('intent/tweet')) {
                socials.add(href.split('?')[0]);
            }
        });
    return Array.from(socials);
}

// Basic Indonesian address extraction (Jl./Jalan patterns, common for contact/footer sections)
function extractAddress($) {
    const candidates = [];

    // Look for elements that commonly hold address text
    $('address, footer, .address, .contact, .footer, [class*="address"], [class*="alamat"]').each((i, el) => {
        const t = $(el).text().replace(/\s+/g, ' ').trim();
        if (t) candidates.push(t);
    });

    const fullPool = candidates.join(' \n ') || $('body').text().replace(/\s+/g, ' ');

    // Match sentences/segments starting with Jl./Jalan and reasonably long
    const addressRegex = /(Jl\.?|Jalan)\s[^\n,]{5,120}(?:,[^\n]{0,80}){0,4}/gi;
    const matches = fullPool.match(addressRegex);

    if (matches && matches.length > 0) {
        // Take the longest / most descriptive match
        const best = matches.sort((a, b) => b.length - a.length)[0];
        return best.trim().slice(0, 250);
    }
    return '';
}

// ---------- Search (Yahoo using Playwright) ----------

function isJunkResultUrl(link) {
    if (!link || !link.startsWith('http')) return true;
    const blocked = ['yahoo.com', 'yimg.com', 'google.com', 'bing.com', 'microsoft.com', 'duckduckgo.com',
        'youtube.com', 'facebook.com', 'instagram.com', 'twitter.com', 'linkedin.com'];
    return blocked.some(b => link.includes(b));
}

function extractYahooResultLink(href) {
    if (!href) return null;

    try {
        // If it's a Yahoo redirect URL
        if (href.includes('yahoo.com') && href.includes('RU=')) {
            const parsed = new URL(href);
            if (parsed.searchParams.has('RU')) {
                let decoded = decodeURIComponent(parsed.searchParams.get('RU'));
                // Sometimes the RU parameter is double-encoded
                try {
                    decoded = decodeURIComponent(decoded);
                } catch (e) { }
                return decoded;
            }
        }
        return href;
    } catch (e) {
        return href;
    }
}

async function scrapeYahoo(keyword) {
    const urls = new Set();
    let page = null;
    let browser = null;

    console.log(`Searching Yahoo for: "${keyword}"`);

    try {
        // Launch browser with more realistic settings
        browser = await chromium.launch({
            headless: true,
            args: [
                '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-web-security',
                '--disable-features=IsolateOrigins,site-per-process',
                '--disable-site-isolation-trials'
            ]
        });

        const context = await browser.newContext({
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            viewport: { width: 1920, height: 1080 },
            locale: 'en-US',
            timezoneId: 'America/New_York',
            permissions: ['geolocation'],
            deviceScaleFactor: 1,
            hasTouch: false,
            isMobile: false,
            extraHTTPHeaders: {
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'Accept-Encoding': 'gzip, deflate, br',
                'DNT': '1',
                'Connection': 'keep-alive',
                'Upgrade-Insecure-Requests': '1'
            }
        });

        // Set cookies to appear more legitimate
        await context.addCookies([
            {
                name: 'YSC',
                value: '3z8P3Wk8P3Wk8P3Wk8P3Wk8P3Wk8',
                domain: '.yahoo.com',
                path: '/'
            },
            {
                name: 'A1',
                value: 'd=AQABBHRb7kMCEJ7YjQqgAA9mXQnA0E1tCfwFEgEBAQFxna50sBd0bIAA&s=AQABBHRb7kMCED7YjQqgAA9mXQnA0E1tCfwFEg',
                domain: '.yahoo.com',
                path: '/'
            }
        ]);

        page = await context.newPage();

        // Navigate to Yahoo search with a slight delay to mimic human behavior
        await page.goto('https://search.yahoo.com/search?p=' + encodeURIComponent(keyword), {
            waitUntil: 'networkidle',
            timeout: 30000
        });

        // Wait a bit for content to load
        await page.waitForTimeout(2000);

        // Scroll down to load more results
        await page.evaluate(() => {
            window.scrollBy(0, window.innerHeight);
        });
        await page.waitForTimeout(1000);

        // Get the page content
        const html = await page.content();
        const $ = cheerio.load(html);

        // Save debug HTML
        const fs = require('fs');
        try {
            fs.writeFileSync('yahoo_debug_real.html', html);
            console.log('Saved debug HTML to yahoo_debug_real.html');
        } catch (e) { }

        let added = 0;

        // Multiple selector approaches for Yahoo
        const selectors = [
            '#web li h3 a',
            '#web .searchCenterMiddle li h3 a',
            '.searchCenterMiddle li h3 a',
            '.compTitle h3 a',
            'h3.title a',
            '.title a',
            '#web .algo a',
            '.algo a',
            '#web .results a',
            '.results a'
        ];

        for (const selector of selectors) {
            const elements = $(selector);
            if (elements.length > 0) {
                console.log(`Testing selector: "${selector}" - found ${elements.length} elements`);

                elements.each((i, el) => {
                    const href = $(el).attr('href');
                    if (!href) return;

                    const link = extractYahooResultLink(href);
                    if (link && !isJunkResultUrl(link)) {
                        // Check if it's a valid result link
                        const linkText = $(el).text().trim();
                        if (linkText && linkText.length > 3) {
                            if (!urls.has(link)) {
                                added++;
                                urls.add(link);
                                console.log(`Found: ${linkText.substring(0, 30)}... -> ${link}`);
                            }
                        }
                    }
                });

                if (added > 0) {
                    console.log(`Selector "${selector}" found ${added} results`);
                    break;
                }
            }
        }

        // If still no results, try extracting from all anchors
        if (added === 0) {
            console.log('Trying fallback: extracting all external links...');
            $('a[href]').each((i, el) => {
                const href = $(el).attr('href');
                if (!href) return;

                const link = extractYahooResultLink(href);
                if (link && !isJunkResultUrl(link)) {
                    // Check if it's likely a result link
                    const text = $(el).text().trim();
                    if (text && text.length > 5 && !text.includes('next') && !text.includes('previous')) {
                        if (!urls.has(link)) {
                            added++;
                            urls.add(link);
                            console.log(`Fallback found: ${text.substring(0, 30)}... -> ${link}`);
                        }
                    }
                }
            });
        }

        console.log(`Yahoo: found ${added} results, total unique: ${urls.size}`);

        // If we have results, try to get more pages
        if (urls.size > 0) {
            // Check if there's a next button
            const nextButton = $('a.next, a[aria-label="Next"], .next');
            if (nextButton.length > 0) {
                console.log('Found next button, but limiting to first page for now');
            }
        }

    } catch (err) {
        console.error('Yahoo search with Playwright failed:', err.message);
        console.error('Stack trace:', err.stack);
    } finally {
        if (page) await page.close().catch(() => { });
        if (browser) await browser.close().catch(() => { });
    }

    if (urls.size === 0) {
        console.warn('Yahoo returned 0 results for keyword:', keyword);
        console.warn('Possible reasons:');
        console.warn('1. Network blocking/rate limiting');
        console.warn('2. CAPTCHA or bot detection');
        console.warn('3. Invalid keyword');
        console.warn('4. Yahoo changed their HTML structure');
        console.warn('5. Need to use a proxy');
    }

    return Array.from(urls);
}

// ---------- Page fetch (axios first, Playwright fallback) ----------

async function getBrowser() {
    if (!browserInstance) {
        browserInstance = await chromium.launch({
            headless: true,
            args: [
                '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--no-sandbox',
                '--disable-setuid-sandbox'
            ]
        });
    }
    return browserInstance;
}

function looksLikeEmptyOrJsPage(html) {
    if (!html || html.length < 400) return true;
    const lower = html.toLowerCase();
    return lower.includes('enable javascript') || lower.includes('you need to enable javascript') ||
        lower.includes('id="__next"') && html.length < 1500 ||
        lower.includes('id="root"') && html.length < 1500;
}

async function fetchPageHtml(pageUrl) {
    // Try plain HTTP fetch first (fast, cheap)
    try {
        const res = await axios.get(pageUrl, {
            timeout: 10000,
            headers: {
                'User-Agent': DEFAULT_UA,
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9'
            },
            maxRedirects: 5,
            validateStatus: () => true
        });

        if (res.status === 200 && res.data && !looksLikeEmptyOrJsPage(res.data)) {
            return res.data;
        }
    } catch (e) {
        // fall through to browser render
    }

    // Fallback: render with a real browser for JS-heavy sites
    let page;
    try {
        const browser = await getBrowser();
        const context = await browser.newContext({
            userAgent: DEFAULT_UA,
            viewport: { width: 1920, height: 1080 }
        });
        page = await context.newPage();
        await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(1000);
        const html = await page.content();
        await context.close();
        return html;
    } catch (e) {
        return null;
    } finally {
        if (page) await page.close().catch(() => { });
    }
}

// ---------- Crawl ----------

function normalizeBaseUrl(targetUrl) {
    let baseUrl = targetUrl.trim();
    if (!/^https?:\/\//i.test(baseUrl)) baseUrl = 'https://' + baseUrl;
    baseUrl = baseUrl.replace(/\/+$/, '');
    return baseUrl;
}

async function crawlWebsite(targetUrl, workerId, sender, currentCount, totalCount) {
    if (isStopped) return;

    let baseUrl;
    let domain;
    try {
        baseUrl = normalizeBaseUrl(targetUrl);
        domain = new URL(baseUrl).hostname;
    } catch (err) {
        console.error(`[W${workerId}] Invalid URL:`, targetUrl);
        return;
    }

    sender.send('cf-progress', {
        percentage: Math.round((currentCount / totalCount) * 100),
        message: `[W${workerId}] Scanning ${domain}...`
    });

    const dataItem = { website: baseUrl, email: '', phone: '', socials: '', address: '' };

    const pagesToVisit = Array.from(new Set([
        baseUrl,
        `${baseUrl}/contact`,
        `${baseUrl}/contact-us`,
        `${baseUrl}/about`,
        `${baseUrl}/hubungi-kami`,
        `${baseUrl}/kontak`
    ]));

    const emailsFound = new Set();
    const phonesFound = new Set();
    const socialsFound = new Set();
    let addressFound = '';

    for (const pageUrl of pagesToVisit) {
        if (isStopped) break;

        const html = await fetchPageHtml(pageUrl);
        if (!html) continue;

        const $ = cheerio.load(html);
        const bodyClone = $('body').clone();
        bodyClone.find('script, style').remove();
        const text = bodyClone.text();

        extractEmails(text, $).forEach(e => emailsFound.add(e));
        extractPhones(text, $).forEach(p => phonesFound.add(p));
        extractSocials(html).forEach(s => socialsFound.add(s));

        if (!addressFound) {
            const addr = extractAddress($);
            if (addr) addressFound = addr;
        }

        if (emailsFound.size > 0 && phonesFound.size > 0 && addressFound) break;
    }

    dataItem.email = Array.from(emailsFound).join(', ');
    dataItem.phone = Array.from(phonesFound).join(', ');
    dataItem.socials = Array.from(socialsFound).join(', ');
    dataItem.address = addressFound;

    sender.send('cf-data', dataItem);
}

// ---------- Orchestration ----------

async function start(options, sender) {
    isStopped = false;
    let urlsToCrawl = options.urls || [];

    if (urlsToCrawl.length === 0 && options.keyword) {
        sender.send('cf-progress', { percentage: 5, message: `Searching Yahoo for: ${options.keyword}` });
        urlsToCrawl = await scrapeYahoo(options.keyword);

        if (urlsToCrawl.length === 0) {
            sender.send('cf-error', 'No websites found for that keyword. Please try a different keyword.');
            return;
        }
    }

    const totalCount = urlsToCrawl.length;
    let currentIndex = 0;

    const coreCount = os.cpus().length;
    const workerCount = Math.max(1, Math.floor(coreCount / 2));

    async function worker(workerId) {
        while (currentIndex < urlsToCrawl.length && !isStopped) {
            const i = currentIndex++;
            const url = urlsToCrawl[i];
            try {
                await crawlWebsite(url, workerId, sender, i + 1, totalCount);
            } catch (err) {
                console.error(`[W${workerId}] Error crawling ${url}:`, err.message);
            }
            await new Promise(r => setTimeout(r, 1000));
        }
    }

    try {
        const workers = [];
        for (let i = 1; i <= workerCount; i++) workers.push(worker(i));
        await Promise.all(workers);

        sender.send('cf-progress', { percentage: 100, message: 'Finished completely' });
    } catch (err) {
        console.error('CF Scraper Error:', err);
        sender.send('cf-error', err.message);
    } finally {
        if (browserInstance) {
            await browserInstance.close().catch(() => { });
            browserInstance = null;
        }
        sender.send('cf-finished', { stopped: isStopped });
    }
}

function stop() {
    isStopped = true;
}

module.exports = {
    start,
    stop
};