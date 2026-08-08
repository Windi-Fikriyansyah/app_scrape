const { chromium } = require('playwright');

let isStopped = false;
let browser = null;

async function safeGoto(page, url, options, retries = 3) {
    for (let i = 0; i < retries; i++) {
        try {
            await page.goto(url, options);
            return;
        } catch (error) {
            console.warn(`Goto failed for ${url} (Attempt ${i + 1}/${retries}). Error: ${error.message}`);
            if (i === retries - 1) throw error;
            await page.waitForTimeout(2000); // Wait 2s before retry
        }
    }
}

async function start(options, sender) {
    isStopped = false;
    const { keywords, cities, amount } = options;
    const totalCombinations = keywords.length * cities.length;
    let currentCombination = 0;
    
    const seenPlaces = new Set();
    let totalScraped = 0;

    try {
        browser = await chromium.launch({ headless: true });
        const context = await browser.newContext({
            viewport: { width: 1280, height: 720 },
            locale: 'en-US' // Set to EN for predictable aria-labels and text
        });
        
        const mainPage = await context.newPage();
        
        // Block unnecessary resources for speed
        await mainPage.route('**/*.{png,jpg,jpeg,gif,webp,css,woff2}', route => route.abort());

        for (const city of cities) {
            for (const keyword of keywords) {
                if (isStopped) break;

                const searchQuery = `${keyword} in ${city}`;
                currentCombination++;
                
                sender.send('scraping-progress', {
                    percentage: Math.round(((currentCombination - 1) / totalCombinations) * 100),
                    message: `Searching for: ${searchQuery}`
                });

                await safeGoto(mainPage, `https://www.google.com/maps/search/${encodeURIComponent(searchQuery)}?hl=en`, { waitUntil: 'domcontentloaded' });
                
                try {
                    await mainPage.waitForSelector('div[role="feed"]', { timeout: 15000 });
                } catch (e) {
                    console.log('No feed found.');
                    continue;
                }

                let collectedUrls = [];
                let previousHeight = 0;
                let noNewItemsCount = 0;

                // 1. Gather all URLs first by scrolling
                while (collectedUrls.length < amount && !isStopped) {
                    const links = await mainPage.$$eval('div[role="feed"] > div > div > a', els => els.map(a => a.href));
                    
                    for (const link of links) {
                        if (collectedUrls.length < amount && !collectedUrls.includes(link)) {
                            collectedUrls.push(link);
                        }
                    }

                    if (collectedUrls.length >= amount) break;

                    const feed = await mainPage.$('div[role="feed"]');
                    if (feed) {
                        await feed.evaluate(node => node.scrollBy(0, 5000));
                        await mainPage.waitForTimeout(2000); 
                        
                        const endElement = await mainPage.$('.HjBfq'); 
                        if (endElement) {
                            const endText = await endElement.innerText();
                            if (endText.includes('reached the end')) break;
                        }

                        const currentHeight = await feed.evaluate(node => node.scrollHeight);
                        if (currentHeight === previousHeight) {
                            noNewItemsCount++;
                            if (noNewItemsCount > 3) break; 
                        } else {
                            noNewItemsCount = 0;
                            previousHeight = currentHeight;
                        }
                    } else {
                        break;
                    }
                    
                    sender.send('scraping-progress', {
                        percentage: Math.round(((currentCombination - 1) / totalCombinations) * 100),
                        message: `Gathering URLs... (${collectedUrls.length}/${amount})`
                    });
                }

                // Calculate workers based on CPU
                const coreCount = require('os').cpus().length;
                const workerCount = Math.max(1, Math.floor(coreCount / 2));
                const axios = require('axios');
                const cheerio = require('cheerio');

                // 2. Scrape each URL deeply concurrently
                let currentIndex = 0;

                async function worker(workerId) {
                    while (currentIndex < collectedUrls.length && !isStopped) {
                        const i = currentIndex++;
                        const url = collectedUrls[i];

                        sender.send('scraping-progress', {
                            percentage: Math.round(((currentCombination - 1) / totalCombinations) * 100),
                            message: `[W${workerId}] Deep data... (${i+1}/${collectedUrls.length})`
                        });

                        const detailPage = await context.newPage();
                        await detailPage.route('**/*.{png,jpg,jpeg,gif,webp,css,woff2}', route => route.abort());

                        try {
                            await safeGoto(detailPage, url, { waitUntil: 'domcontentloaded', timeout: 20000 });
                            await detailPage.waitForTimeout(2000); // Give it some time to render the left panel

                            const dataItem = {
                                title: '', description: '', features: [], address: '', phone: '', price: '', hotel_stars: '',
                                rating: '', reviews: '', reviews_link: '', website: '', domain: '', email: '', gps_coordinates: {},
                                type: '', types: [], amenities: [], images: [], thumbnail: '', keyword, city
                            };

                            // Extract coordinates from URL
                            const coordsMatch = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
                            if (coordsMatch) {
                                dataItem.gps_coordinates = { latitude: parseFloat(coordsMatch[1]), longitude: parseFloat(coordsMatch[2]) };
                            } else {
                                const coordsMatch2 = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
                                if (coordsMatch2) {
                                    dataItem.gps_coordinates = { latitude: parseFloat(coordsMatch2[1]), longitude: parseFloat(coordsMatch2[2]) };
                                }
                            }

                            // Title
                            dataItem.title = await detailPage.$eval('h1', el => el.innerText).catch(() => '');

                            // Rating
                            const ratingEl = await detailPage.$('span[role="img"][aria-label*="stars"]');
                            if (ratingEl) {
                                const ariaLabel = await ratingEl.getAttribute('aria-label');
                                const match = ariaLabel.match(/([\d\.]+)\s*stars/i);
                                if (match) dataItem.rating = parseFloat(match[1]);
                            }
                            if (!dataItem.rating) {
                                const altRating = await detailPage.$('.fontDisplayLarge');
                                if (altRating) dataItem.rating = await altRating.innerText();
                            }
                            
                            // Type/Category
                            const catBtn = await detailPage.$('.fontBodyMedium > span > span > button');
                            if (catBtn) dataItem.type = await catBtn.innerText();
                            dataItem.types = dataItem.type ? [dataItem.type] : [];

                            // Address, Phone, Website
                            const actionItems = await detailPage.$$('button, a');
                            for (const item of actionItems) {
                                const itemId = await item.getAttribute('data-item-id') || '';
                                if (itemId === 'address') {
                                    dataItem.address = await item.innerText().catch(()=>'');
                                    dataItem.address = dataItem.address.replace(/^[\s\S]*?\n/, '').trim();
                                } else if (itemId.startsWith('phone:tel:')) {
                                    dataItem.phone = await item.innerText().catch(()=>'');
                                    dataItem.phone = dataItem.phone.replace(/^[\s\S]*?\n/, '').trim();
                                } else if (itemId === 'authority') {
                                    dataItem.website = await item.getAttribute('href').catch(()=>''); 
                                    if (!dataItem.website) {
                                        dataItem.website = await item.innerText().catch(()=>'');
                                        dataItem.website = dataItem.website.replace(/^[\s\S]*?\n/, '').trim();
                                    }
                                    if (dataItem.website) {
                                        dataItem.domain = dataItem.website.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                                    }
                                }
                            }

                            // Extract Email using Axios and Cheerio
                            if (dataItem.website) {
                                try {
                                    sender.send('scraping-progress', {
                                        percentage: Math.round(((currentCombination - 1) / totalCombinations) * 100),
                                        message: `[W${workerId}] Finding email on ${dataItem.domain}...`
                                    });
                                    
                                    const response = await axios.get(dataItem.website, {
                                        timeout: 10000,
                                        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
                                    });
                                    const $ = cheerio.load(response.data);
                                    
                                    // Remove scripts and styles for cleaner text
                                    $('script, style').remove();
                                    const text = $('body').text();
                                    
                                    const emails = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
                                    
                                    if (emails) {
                                        const validEmails = emails.filter(e => 
                                            !e.endsWith('.png') && !e.endsWith('.jpg') && !e.endsWith('.jpeg') &&
                                            !e.endsWith('.gif') && !e.endsWith('.webp') && !e.includes('sentry') && 
                                            !e.includes('@example.com') && !e.includes('wixpress.com') &&
                                            !e.startsWith('bootstrap@')
                                        );
                                        if (validEmails.length > 0) {
                                            dataItem.email = validEmails[0];
                                        }
                                    }
                                } catch (e) {
                                    console.log(`[W${workerId}] Could not scrape email from ${dataItem.website}`);
                                }
                            }

                            const uniqueKey = `${dataItem.title}-${dataItem.address || dataItem.phone}`;
                            if (!seenPlaces.has(uniqueKey) && dataItem.title) {
                                seenPlaces.add(uniqueKey);
                                totalScraped++;
                                sender.send('scraping-data', dataItem);
                            }

                        } catch (err) {
                            console.error(`[W${workerId}] Error extracting deep data for`, url, err.message);
                        } finally {
                            await detailPage.close();
                        }
                        
                        // Safety delay to avoid getting blocked
                        await new Promise(resolve => setTimeout(resolve, 1000));
                    }
                }

                // Spawn workers
                const workers = [];
                for (let i = 1; i <= workerCount; i++) {
                    workers.push(worker(i));
                }
                await Promise.all(workers);
            }
        }
        
        sender.send('scraping-progress', {
            percentage: 100,
            message: 'Finished completely'
        });

    } catch (error) {
        console.error('Scraper Error:', error);
        throw error;
    } finally {
        if (browser) {
            await browser.close();
        }
        sender.send('scraping-finished', { stopped: isStopped });
    }
}

function stop() {
    isStopped = true;
}

module.exports = {
    start,
    stop
};
