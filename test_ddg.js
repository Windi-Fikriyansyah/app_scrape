const axios = require('axios');
const cheerio = require('cheerio');
const https = require('https');

axios.get('https://html.duckduckgo.com/html/?q=bengkel+mobil+pontianak', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    httpsAgent: new https.Agent({ rejectUnauthorized: false })
}).then(r => {
    const $ = cheerio.load(r.data);
    console.log(r.data.substring(0, 500));
}).catch(e => console.log('ERROR:', e.message));
