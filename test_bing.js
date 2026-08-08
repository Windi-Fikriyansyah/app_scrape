const axios = require('axios');
const cheerio = require('cheerio');
const https = require('https');

axios.get('https://www.bing.com/search?q=bengkel+mobil+pontianak', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    httpsAgent: new https.Agent({ rejectUnauthorized: false })
}).then(r => {
    const $ = cheerio.load(r.data);
    const urls = [];
    $('a').each((i, el) => {
        let link = $(el).attr('href');
        if (link && link.includes('bing.com/ck/a')) {
            const match = link.match(/u=a1([^&]+)/);
            if (match) {
                try {
                    const decodedUrl = Buffer.from(match[1], 'base64').toString('utf8');
                    if (decodedUrl.startsWith('http') && !decodedUrl.includes('microsoft.com') && !decodedUrl.includes('bing.com')) {
                        urls.push(decodedUrl.trim());
                    }
                } catch (err) {}
            }
        } else if (link && link.startsWith('http') && !link.includes('microsoft.com') && !link.includes('bing.com')) {
            urls.push(link.trim());
        }
    });
    console.log('Found:', urls.length);
    console.log(urls.slice(0, 10)); // Just 10 links
}).catch(e => console.log('ERROR:', e.message));
