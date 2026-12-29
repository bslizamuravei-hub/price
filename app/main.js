'use strict';

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { readExcelFile } = require('./excel-parser');

const initialData = require('./data/register.json');
let mainWindow = null;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stateFile() {
  return path.join(app.getPath('userData'), 'register-state.json');
}

async function readState() {
  try {
    const content = await fsp.readFile(stateFile(), 'utf8');
    const state = JSON.parse(content);
    if (state && Array.isArray(state.records)) return state;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not read saved register state:', error.message);
  }
  return clone(initialData);
}

async function writeState(state) {
  if (!state || !Array.isArray(state.records)) throw new Error('Invalid register state');
  const directory = path.dirname(stateFile());
  await fsp.mkdir(directory, { recursive: true });
  const temporary = `${stateFile()}.${process.pid}.tmp`;
  await fsp.writeFile(temporary, JSON.stringify(state, null, 2), 'utf8');
  await fsp.rename(temporary, stateFile());
  return { ok: true };
}

function buildInfo() {
  let fileInfo = {};
  try {
    fileInfo = JSON.parse(fs.readFileSync(path.join(__dirname, 'build-info.json'), 'utf8'));
  } catch (_) {
    // Development builds use the default below.
  }
  return {
    number: fileInfo.number || process.env.BUILD_NUMBER || 'dev',
    version: app.getVersion()
  };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1050,
    minHeight: 700,
    show: false,
    backgroundColor: '#f4f7fb',
    title: 'Реестр задолженностей',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

function registerIpcHandlers() {
  ipcMain.handle('load-state', async () => readState());
  ipcMain.handle('save-state', async (_event, state) => writeState(state));
  ipcMain.handle('reset-state', async () => {
    await fsp.rm(stateFile(), { force: true });
    return clone(initialData);
  });
  ipcMain.handle('get-build-info', async () => buildInfo());
  ipcMain.handle('import-excel', async () => {
    const options = {
      title: 'Импорт выгрузки Excel',
      properties: ['openFile'],
      filters: [
        { name: 'Excel files', extensions: ['xlsx', 'xls'] },
        { name: 'All files', extensions: ['*'] }
      ]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths.length) return { cancelled: true };
    const filePath = result.filePaths[0];
    const buffer = await fsp.readFile(filePath);
    const imported = readExcelFile(buffer, path.basename(filePath));
    return { cancelled: false, data: imported };
  });
  ipcMain.handle('export-csv', async (_event, content) => {
    const options = {
      title: 'Сохранить реестр',
      defaultPath: path.join(app.getPath('documents'), 'reestr-zadolzhennosti.csv'),
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    };
    const result = mainWindow
      ? await dialog.showSaveDialog(mainWindow, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { cancelled: true };
    await fsp.writeFile(result.filePath, content, 'utf8');
    return { cancelled: false, path: result.filePath };
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
