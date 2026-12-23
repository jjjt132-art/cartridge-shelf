// "npm run update": gives the shelf page the next number and writes the website
// copy. Once that is pushed, phones with the app download it by themselves.
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'page-version.json');
const page = JSON.parse(fs.readFileSync(file, 'utf8')).page + 1;
fs.writeFileSync(file, JSON.stringify({ page }) + '\n');
process.argv[2] = path.join(__dirname, '..', '..');
require('./build-page.js');
console.log('Update', page, 'is ready to push');
