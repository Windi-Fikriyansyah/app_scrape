const xlsx = require('xlsx');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const fs = require('fs');
const path = require('path');
const { dialog } = require('electron');

async function exportData(format, data, sender, type = 'maps') {
    if (!data || data.length === 0) {
        sender.send('scraping-error', 'No data to export.');
        return;
    }

    try {
        let filters = [];
        let defaultExtension = '';
        
        if (format === 'excel') {
            filters = [{ name: 'Excel Workbook', extensions: ['xlsx'] }];
            defaultExtension = 'xlsx';
        } else if (format === 'csv') {
            filters = [{ name: 'CSV File', extensions: ['csv'] }];
            defaultExtension = 'csv';
        } else if (format === 'json') {
            filters = [{ name: 'JSON File', extensions: ['json'] }];
            defaultExtension = 'json';
        }

        const { filePath } = await dialog.showSaveDialog({
            title: `Save as ${format.toUpperCase()}`,
            defaultPath: path.join(require('os').homedir(), 'Desktop', `${type}-data-${Date.now()}.${defaultExtension}`),
            filters: filters
        });

        if (!filePath) return; // User cancelled

        let formattedData;

        if (type === 'contact') {
            formattedData = data.map(item => ({
                Website: item.website || '',
                Email: item.email || '',
                Phone: item.phone || '',
                Socials: item.socials || '',
                Address: item.address || ''
            }));
        } else if (type === 'whatsapp') {
            formattedData = data.map(item => ({
                'No': item.id,
                'JID': item.phone,
                'Is Admin': item.admin
            }));
        } else {
            // Default Maps formatting
            formattedData = data.map(item => {
                let mapUrl = '';
                if (item.gps_coordinates && item.gps_coordinates.latitude) {
                    mapUrl = `https://www.google.com/maps/search/?api=1&query=${item.gps_coordinates.latitude},${item.gps_coordinates.longitude}`;
                }

                return {
                    Name: item.title || '',
                    Rating: item.rating || '',
                    Phone: item.phone || '',
                    Category: item.type || '',
                    Address: item.address || '',
                    Website: item.website || '',
                    Email: item.email || '',
                    'GPS Coordinates': mapUrl
                };
            });
        }

        if (format === 'excel') {
            const worksheet = xlsx.utils.json_to_sheet(formattedData);
            const workbook = xlsx.utils.book_new();
            xlsx.utils.book_append_sheet(workbook, worksheet, 'Data');
            xlsx.writeFile(workbook, filePath);
        } else if (format === 'csv') {
            const csvWriter = createCsvWriter({
                path: filePath,
                header: Object.keys(formattedData[0] || {}).map(k => ({ id: k, title: k }))
            });
            await csvWriter.writeRecords(formattedData);
        } else if (format === 'json') {
            fs.writeFileSync(filePath, JSON.stringify(formattedData, null, 2));
        }

        // We can send a success message if needed, but not strictly required.
    } catch (error) {
        console.error('Export Error:', error);
        sender.send('scraping-error', 'Failed to export data: ' + error.message);
    }
}

module.exports = {
    exportData
};
