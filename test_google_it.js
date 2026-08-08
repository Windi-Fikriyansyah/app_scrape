const googleIt = require('google-it');

googleIt({ query: 'bengkel mobil pontianak', limit: 30 })
    .then(results => {
        console.log('Found:', results.length);
        console.log(results.slice(0, 5).map(r => r.link));
    })
    .catch(e => {
        console.error('Error:', e);
    });
