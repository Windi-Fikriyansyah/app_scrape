const axios = require('axios');
const cheerio = require('cheerio');

axios.get('https://www.google.com/search?q=bengkel+mobil+pontianak', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
}).then(r => {
    const $ = cheerio.load(r.data);
    const urls = [];
    $('a').each((i, el) => {
        let link = $(el).attr('href');
        if (link && link.startsWith('http')) {
            urls.push(link);
        }
    });
    console.log('Found:', urls.length);
    console.log(urls.slice(0, 10));
}).catch(e => console.log('ERROR:', e.message));
