'use strict';

// NSIS warns about the generic filename "setup.exe" and electron-builder treats
// that warning as an error. Build with a safe name, then publish the requested
// filename only after the installer has been created successfully.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'dist', 'debt-register-setup.exe');
const target = path.join(root, 'dist', 'setup.exe');

if (!fs.existsSync(source)) {
  throw new Error(`Built installer not found: ${source}`);
}
fs.copyFileSync(source, target);
fs.unlinkSync(source);
console.log(`Windows installer ready: ${target}`);
