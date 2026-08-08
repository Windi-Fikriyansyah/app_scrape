const axios = require('axios');
const cheerio = require('cheerio');
const https = require('https');

(async () => {
    let first = 1;
    const uniqueUrls = new Set();
    for (let p = 0; p < 3; p++) {
        console.log(`Fetching page ${p+1} with b=${first}`);
        const res = await axios.get(`https://search.yahoo.com/search?p=bengkel+mobil+pontianak&b=${first}`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            httpsAgent: new https.Agent({ rejectUnauthorized: false })
        });
        const $ = cheerio.load(res.data);
        let added = 0;
        $('a.d-ib.fz-20.lh-26.td-hu.tc.va-bot.mxw-100p').each((i, el) => {
            let link = $(el).attr('href');
            if (link) {
                // Extract original url from yahoo redirect
                const match = link.match(/RU=([^/]+)/);
                if (match) {
                    try {
                        const decoded = decodeURIComponent(match[1]);
                        if (decoded.startsWith('http') && !decoded.includes('yahoo.com')) {
                            uniqueUrls.add(decoded);
                            added++;
                        }
                    } catch(e) {}
                } else if (link.startsWith('http')) {
                    uniqueUrls.add(link);
                    added++;
                }
            }
        });
        // alternative selector
        $('a').each((i, el) => {
             let link = $(el).attr('href');
             if (link && link.includes('/RU=')) {
                 const match = link.match(/RU=([^/]+)/);
                 if (match) {
                     try {
                         const decoded = decodeURIComponent(match[1]);
                         if (decoded.startsWith('http') && !decoded.includes('yahoo.com')) {
                             uniqueUrls.add(decoded);
                             added++;
                         }
                     } catch(e) {}
                 }
             }
        });
        console.log(`Page ${p+1} returned ${added} organic links`);
        if (added === 0) break;
        first += 10;
        await new Promise(r => setTimeout(r, 1000));
    }
    console.log('Total UNIQUE found:', uniqueUrls.size);
    console.log(Array.from(uniqueUrls).slice(0, 5));
})();
