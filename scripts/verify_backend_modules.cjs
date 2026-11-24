const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../backend'));
let count = 0;
const missing = [];
function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) scan(file);
    else if (file.endsWith('.js')) {
      count++;
      for (const match of fs.readFileSync(file, 'utf8').matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) {
        try { createRequire(file).resolve(match[1]); }
        catch { missing.push(path.relative(root, file) + ' -> ' + match[1]); }
      }
    }
  }
}
scan(path.join(root, 'src'));
console.log(JSON.stringify({ filesChecked: count, missing }, null, 2));
if (missing.length) process.exitCode = 1;
