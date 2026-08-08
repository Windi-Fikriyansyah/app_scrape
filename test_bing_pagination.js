const axios = require('axios');
const cheerio = require('cheerio');
const https = require('https');

(async () => {
    let first = 1;
    const uniqueUrls = new Set();
    for (let p = 0; p < 3; p++) {
        console.log(`Fetching page ${p+1} with first=${first}`);
        const res = await axios.get(`https://www.bing.com/search?q=bengkel+mobil+indonesia&first=${first}`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            httpsAgent: new https.Agent({ rejectUnauthorized: false })
        });
        const $ = cheerio.load(res.data);
        let added = 0;
        $('a').each((i, el) => {
            let link = $(el).attr('href');
            if (link && link.includes('bing.com/ck/a')) {
                const match = link.match(/u=a1([^&]+)/);
                if (match) {
                    try {
                        const decodedUrl = Buffer.from(match[1], 'base64').toString('utf8');
                        if (decodedUrl.startsWith('http') && !decodedUrl.includes('microsoft.com') && !decodedUrl.includes('bing.com')) {
                            uniqueUrls.add(decodedUrl.trim());
                            added++;
                        }
                    } catch (err) {}
                }
            } else if (link && link.startsWith('http') && !link.includes('microsoft.com') && !link.includes('bing.com')) {
                uniqueUrls.add(link.trim());
                added++;
            }
        });
        console.log(`Page ${p+1} returned ${added} organic links`);
        if (added === 0) break;
        first += 10;
        await new Promise(r => setTimeout(r, 1000));
    }
    console.log('Total UNIQUE found:', uniqueUrls.size);
    console.log(Array.from(uniqueUrls));
})();
