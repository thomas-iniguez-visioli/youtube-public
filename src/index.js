import { app, BrowserWindow, ipcMain, dialog, Menu, session, Notification, shell } from 'electron';
import binaryResolver from './binaryResolver.js';
import { createRequire } from 'module';
import AdmZip from 'adm-zip';
import cors from 'cors';
import express from 'express';
import RateLimit from 'express-rate-limit';
import fs from 'fs';
import https from 'https';
import escapeHtml from 'escape-html';
import path from 'path';
import os from 'os';
import { updateFile } from './updater.js';
import { createDownloadArgs, runDownload, createMetadataArgs, fetchSuggestions, compressVideo, gzipFile, gunzipFile } from './downloader.js';
import { getHttpsAgent, getChromiumProxyConfig } from './proxy.js';
import FileDatabase from './db.js';
import { SuggestionCache } from './suggestionCache.js';
const suggestionCache = new SuggestionCache();
import child from 'child_process';
import log from './logger.js';
import morgan from 'morgan';
import { Server as SocketServer } from 'socket.io';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

let io = null;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

import { initLaunchDarkly, getLDClient, getFeatureFlag, getAllFeatureFlags, disableLaunchDarkly, isLaunchDarklyEnabled, trackEvent, getExperimentVariation, getUserContext, getCurrentUserId, isFeatureInRollout, getRolloutStatus, getRolloutBucket } from './launchdarkly.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');
const rollbarConfig = require('../rollbar.config.cjs');
log.info('Rollbar config loaded:', rollbarConfig ? 'Yes' : 'No');
const Rollbar = require('rollbar');

initLaunchDarkly()
  .then(() => {
    if (!isLaunchDarklyEnabled()) {
      log.warn('LaunchDarkly indisponible : feature flags servis depuis le cache/local.');
    }
  })
  .catch((err) => log.error(`LaunchDarkly indisponible : ${err.message}`));

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const getconfig = () => {
  const configPath = path.join(app.getPath('userData'), 'config.json');
  if (fs.existsSync(configPath)) {
    return require(configPath);
  }
  const defaultConfig = {
    "storagePath": path.join(app.getPath('userData'), 'file'),
    "videoUrlFormat": "https://www.youtube.com/watch?v=${id}",
    "outputFileFormat": "%(channel|)s-%(folder_name|)s-%(title)s [%(id)s].%(ext)s"
  };
  fs.writeFileSync(configPath, JSON.stringify(defaultConfig));
  return defaultConfig;
};
const config = getconfig();

const videoSizesPath = path.join(app.getPath('userData'), 'videoSizes.json');
let videoSizesCache = {};
try {
  if (fs.existsSync(videoSizesPath)) {
    videoSizesCache = JSON.parse(fs.readFileSync(videoSizesPath, 'utf8'));
  }
} catch (err) {
  log.error(`Erreur de lecture de videoSizes.json : ${err.message}`);
}

const rollbar = new Rollbar(rollbarConfig);

// Gestionnaire d'erreurs globales (zone blanche) pour transmission à Rollbar
process.on('uncaughtException', (err) => {
  log.error('Uncaught Exception:', err);
  if (rollbar) {
    rollbar.error(err, { type: 'uncaughtException' });
  }
});

process.on('unhandledRejection', (reason, promise) => {
  log.error('Unhandled Rejection at:', promise, 'reason:', reason);
  if (rollbar) {
    rollbar.error(reason instanceof Error ? reason : new Error(String(reason)), { type: 'unhandledRejection' });
  }
});

var booted = false;
const { autoUpdater } = require("electron-updater");

// Proxy système (HTTPS_PROXY / HTTP_PROXY / NO_PROXY) pour la session Electron :
// electron-updater passe par le net stack Chromium et ignore les agents Node.
const applyProxyFromEnv = async () => {
  const cfg = getChromiumProxyConfig();
  if (!cfg) return;
  try {
    await session.defaultSession.setProxy(cfg);
    log.info(`Proxy configuré pour la session Electron : ${cfg.proxyRules} (bypass: ${cfg.proxyBypassRules})`);
  } catch (err) {
    log.warn(`Échec de configuration du proxy Electron : ${err.message}`);
  }
};

let base = config.storagePath;
const db = new FileDatabase(base);

const cleanupDecompressedFilesOnStartup = () => {
  try {
    const storagePath = config.storagePath;
    if (!fs.existsSync(storagePath)) return;
    const files = fs.readdirSync(storagePath);
    files.forEach((file) => {
      // Supprimer les zip temporaires laissés par un crash pendant l'archivage
      if (file.endsWith('.zip.tmp')) {
        try {
          fs.unlinkSync(path.join(storagePath, file));
          log.info(`Nettoyage du zip temporaire : ${file}`);
        } catch (e) {}
        return;
      }
      if (file.endsWith('.mp4') && files.includes(file + '.zip')) {
        const fullPath = path.join(storagePath, file);
        try {
          fs.unlinkSync(fullPath);
          log.info(`Nettoyage au démarrage réussi pour : ${file}`);
        } catch (e) {
          log.error(`Erreur de nettoyage au démarrage pour ${file} : ${e.message}`);
        }
      }
    });
  } catch (err) {
    log.error(`Erreur lors du nettoyage au démarrage : ${err.message}`);
  }
};

const compressMissingVideosOnStartup = async () => {
  try {
    const storagePath = config.storagePath;
    const logger = {
      info: (msg) => log.info(`[Startup Compression] ${msg}`)
    };

    for (const entry of db.database) {
      if (entry.fileName) {
        const fullPath = path.join(storagePath, entry.fileName);
        const gzPath = fullPath + '.zip';
        if (fs.existsSync(fullPath) && !fs.existsSync(gzPath) && !entry.keepUnzipped) {
          log.info(`Vidéo non compressée détectée au démarrage : ${entry.fileName}. Lancement de l'archivage...`);
          try {
            await zipVideo(fullPath, logger);
            log.info(`Vidéo archivée en ZIP au démarrage : ${entry.fileName}`);
          } catch (e) {
            log.error(`Échec d'archivage au démarrage pour ${entry.fileName} : ${e.message}`);
          }
        }
      }
    }
  } catch (err) {
    log.error(`Erreur lors de la compression des vidéos manquantes au démarrage : ${err.message}`);
  }
};

const fetchHtmlWithRedirects = (targetUrl, headers = {}, maxRedirects = 5) => {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) {
      return reject(new Error("Too many redirects"));
    }
    https.get(targetUrl, { headers, agent: getHttpsAgent(targetUrl) }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchHtmlWithRedirects(res.headers.location, headers, maxRedirects - 1)
          .then(resolve)
          .catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP Status ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
      res.on('error', reject);
    }).on('error', reject);
  });
};

const downloadImageWithRedirects = (imageUrl, cachePath, maxRedirects = 5) => {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) {
      return reject(new Error("Too many redirects"));
    }
    https.get(imageUrl, { agent: getHttpsAgent(imageUrl) }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadImageWithRedirects(res.headers.location, cachePath, maxRedirects - 1)
          .then(resolve)
          .catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP Status ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const safePath = path.join(thumbCacheDir, path.basename(cachePath));
        fs.writeFileSync(safePath, buf);
        resolve(buf);
      });
      res.on('error', reject);
    }).on('error', reject);
  });
};

const cleanupOrphanedThumbnails = () => {
  try {
    const thumbCacheDir = path.join(app.getPath('userData'), 'thumbnails');
    if (!fs.existsSync(thumbCacheDir)) return;
    
    const files = fs.readdirSync(thumbCacheDir);
    const activeYids = new Set(db.database.map(v => v.yid).filter(Boolean));
    const activeUploaders = new Set(db.database.map(v => v.uploader ? v.uploader.replace(/[^a-zA-Z0-9_\-]/g, '_') : '').filter(Boolean));
    
    let deletedCount = 0;
    for (const file of files) {
      if (file.endsWith('.jpg')) {
        if (file.startsWith('channel_')) {
          const uploaderSafe = file.substring(8, file.length - 4);
          if (!activeUploaders.has(uploaderSafe)) {
            fs.unlinkSync(path.join(thumbCacheDir, file));
            deletedCount++;
          }
        } else {
          const yid = file.substring(0, file.length - 4);
          if (!activeYids.has(yid)) {
            fs.unlinkSync(path.join(thumbCacheDir, file));
            deletedCount++;
          }
        }
      }
    }
    if (deletedCount > 0) {
      log.info(`Nettoyage du cache : ${deletedCount} miniatures/logos orphelins supprimés.`);
    }
  } catch (err) {
    log.error(`Erreur lors du nettoyage des miniatures orphelines : ${err.message}`);
  }
};

const { Worker } = require('worker_threads');

const downloadMissingThumbnails = () => {
  const thumbCacheDir = path.join(app.getPath('userData'), 'thumbnails');
  
  // Nettoyer les miniatures/logos orphelins (rapide, fait sur le main thread)
  cleanupOrphanedThumbnails();
  
  const workerPath = path.join(__dirname, 'thumbnail-worker.js');
  if (!fs.existsSync(workerPath)) {
    log.error("Fichier thumbnail-worker.js introuvable.");
    return;
  }
  
  const worker = new Worker(workerPath, {
    workerData: {
      dbEntries: db.database,
      thumbCacheDir
    }
  });
  
  worker.on('message', (msg) => {
    if (msg.type === 'log') {
      log[msg.level](msg.message);
    } else if (msg.type === 'done') {
      if (msg.downloadedThumbnails > 0) log.info(`${msg.downloadedThumbnails} miniatures manquantes ont été téléchargées par le worker.`);
      else log.info("Toutes les miniatures sont déjà en cache.");
      
      if (msg.downloadedLogos > 0) log.info(`${msg.downloadedLogos} logos de chaînes ont été téléchargés par le worker.`);
      else log.info("Tous les logos de chaînes sont déjà en cache.");
    } else if (msg.type === 'error') {
      log.error(`Erreur dans le worker de miniatures : ${msg.message}`);
    }
  });
  
  worker.on('error', (err) => {
    log.error(`Échec critique du worker miniatures : ${err.message}`);
  });
  
  worker.on('exit', (code) => {
    if (code !== 0) log.error(`Le worker miniatures s'est arrêté avec le code ${code}`);
  });
};



const web = express();

/**
 * Optimisation de la mémoire et nettoyage du cache
 */
const optimizeMemory = async () => {
  try {
    log.info('Optimisation de la mémoire en cours...');
    if (session.defaultSession) {
      await session.defaultSession.clearCache();
      // Only clear cache-related storage to avoid interrupting sessions or video buffering
      await session.defaultSession.clearStorageData({
        storages: ['appcache', 'shadercache', 'cachestorage']
      });
    }
    
    // Trigger garbage collection if exposed
    if (global.gc) {
      global.gc();
      log.info('Garbage collection manuelle effectuée.');
    }

    if (process.platform !== 'darwin') {
      // Sur Windows/Linux, on peut essayer de forcer la réduction du working set
    }
    log.info('Nettoyage du cache terminé.');
  } catch (err) {
    log.error(`Erreur lors de l'optimisation mémoire : ${err.message}`);
  }
};

// Nettoyage périodique toutes les 10 minutes
setInterval(optimizeMemory, 600000);

/**
 * File d'attente pour limiter le nombre de processus yt-dlp simultanés
 */
class DownloadQueue {
  constructor(concurrency = 2) {
    this.concurrency = concurrency;
    this.running = 0;
    this.queue = [];
  }

  async add(task) {
    return new Promise((resolve, reject) => {
      this.queue.push({ task, resolve, reject });
      this.next();
    });
  }

  next() {
    if (this.running >= this.concurrency || this.queue.length === 0) {
      return;
    }

    const { task, resolve, reject } = this.queue.shift();
    this.running++;

    task()
      .then(resolve)
      .catch(reject)
      .finally(() => {
        this.running--;
        this.next();
      });
  }
}

const downloadQueue = new DownloadQueue(1);

// Verrou anti-course pour gzip : empêche deux zips concurrents sur le même
// chemin et l'archivage d'un mp4 en cours de décompression/lecture.
const ongoingZips = new Set();
const zipVideo = async (filePath, logger) => {
  if (ongoingZips.has(filePath)) {
    log.warn(`Archivage déjà en cours pour ${filePath}, opération ignorée.`);
    return;
  }
  if (ongoingDecompressions.has(filePath)) {
    log.warn(`Décompression en cours pour ${filePath}, archivage reporté.`);
    return;
  }
  ongoingZips.add(filePath);
  try {
    await gzipFile(filePath, logger);
  } finally {
    ongoingZips.delete(filePath);
  }
};

function setupElectronLogForwarding() {
  // Vérifie que log.hooks existe et est un tableau
  if (!log.hooks || !Array.isArray(log.hooks)) {
    log.warn('electron-log hooks non disponible ou invalide.');
    return;
  }

  // Ajoute un hook pour intercepter les messages de log
  log.hooks.push((message) => {
    // Ne traiter que les erreurs
    if (message.level !== 'error') {
      return message;
    }

    // Extraire l'erreur des données du message
    let errorToReport;
    if (Array.isArray(message.data)) {
      const errorFromData = message.data.find((entry) => entry instanceof Error);
      errorToReport = errorFromData || new Error(message.data.map(String).join(' '));
    } else {
      errorToReport = message.data instanceof Error
        ? message.data
        : new Error(String(message.data || message.text || 'Erreur inconnue dans electron-log'));
    }
    function logMemoryUsage () {
  const memUsage = process.memoryUsage()
  return `[memory] rss: ${Math.round(memUsage.rss / 1024 / 1024)} MB, heapTotal: ${Math.round(memUsage.heapTotal / 1024 / 1024)} MB, heapUsed: ${Math.round(memUsage.heapUsed / 1024 / 1024)} MB, external: ${Math.round(memUsage.external / 1024 / 1024)} MB`
}
    // Envoyer l'erreur à Rollbar avec des métadonnées utiles
    rollbar.error(errorToReport, {
      context: {
        transport: message.transport ? message.transport.name : 'inconnu',
        scope: message.scope || 'default',
        level: message.level,
        memoryUsage: logMemoryUsage(),
        // Ajoute d'autres métadonnées pertinentes pour ton projet
        app: 'YouTube Downloader ',
        version: pkg.version,
      },
    });

    return message;
  });
}
setupElectronLogForwarding();

// Surveillance du dossier vidéo pour mise à jour automatique de la DB
const videoFolder = config.storagePath;
// Debounce par fichier : un seul timeout global était repoussé indéfiniment
// pendant une activité continue (plusieurs téléchargements).
const dbWatchTimeouts = new Map();
if (fs.existsSync(videoFolder)) {
  fs.watch(videoFolder, (eventType, filename) => {
    const isTemp = filename && (
      filename.includes('.temp') || 
      filename.includes('.part') || 
      filename.includes('.ytdl') || 
      /\.f\d+\.mp4$/.test(filename)
    );
    if (filename && !isTemp && (filename.endsWith('.mp4') || filename.endsWith('.json'))) {
      clearTimeout(dbWatchTimeouts.get(filename));
      dbWatchTimeouts.set(filename, setTimeout(async () => {
        dbWatchTimeouts.delete(filename);
        log.info(`Modification détectée dans le dossier vidéo : ${filename}. Mise à jour de la base de données...`);
        await db.readDatabaseAsync();
        db.save();
        // Optionnel : notifier l'UI si nécessaire
        if (typeof io !== 'undefined') {
          io.emit('db-updated');
        }
      }, 5000)); // Délai de 5s pour laisser le temps au fichier de se stabiliser (écriture finie)
    }
  });
}

const corsOptions = {
  origin: function (origin, callback) {
    // Autoriser les requêtes sans origine (comme les requêtes locales ou les applications mobiles)
    if (!origin) return callback(null, true);

    // Autoriser les domaines spécifiques, par exemple YouTube
    if (['youtube.com', 'www.youtube.com', 'localhost', '127.0.0.1'].includes(new URL(origin).hostname)) {
      callback(null, true);
    } else {
      // Autoriser également les requêtes provenant de l'application Electron
      if (origin.startsWith('http://localhost:8001')) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    }
  },
  methods: ['GET', 'POST'], // Spécifiez les méthodes HTTP autorisées
  allowedHeaders: ['Content-Type', 'Authorization'], // Spécifiez les en-têtes autorisés
  credentials: true, // Autoriser les cookies et les en-têtes d'authentification
};


// set up rate limiter: high limit for local app to avoid dropping video chunks
const limiter = RateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100000, // Increased from 10000 to 100000
});

if (!fs.existsSync(path.join(__dirname))) {
  fs.mkdirSync(path.join(__dirname));
}
if (!fs.existsSync(path.join(app.getPath('userData'), "parsed.txt"))) {
  fs.writeFileSync(path.join(app.getPath('userData'), "parsed.txt"), "");
}

function getRedirectedUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { agent: getHttpsAgent(url) }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        resolve(res.headers.location);
      } else {
        reject(new Error('No redirection found'));
      }
    }).on('error', (err) => {
      reject(err);
    });
  });
}

let lastVideoRequestTime = 0;
let updatePending = false;

const checkAndInstallUpdate = () => {
  if (updatePending) {
    const isVideoPlaying = (Date.now() - lastVideoRequestTime) < 30000; // Video playing if requested in last 30s
    if (!isVideoPlaying) {
      sendStatusToWindow('Système inactif, redémarrage pour installer la mise à jour...');
      setTimeout(() => {
        autoUpdater.quitAndInstall();
      }, 3000);
    } else {
      sendStatusToWindow('Mise à jour différée : une vidéo est en cours de lecture.');
      setTimeout(checkAndInstallUpdate, 15000); // Check again in 15 seconds
    }
  }
};

// Move initial autoUpdater check to background or deferred
const initAutoUpdater = async () => {
  // Signature désactivée : plus de vérification de certificat au démarrage.
  autoUpdater.disableDifferentialDownload = true;
  getRedirectedUrl("https://github.com/thomas-iniguez-visioli/youtube-public/releases/latest").then((url)=>{
    log.info("AutoUpdater Feed URL: " + url.replace("tag","download")+"")
    autoUpdater.setFeedURL(url.replace("tag","download")+"")
    autoUpdater.checkForUpdatesAndNotify();
  }).catch((err)=>{
    log.error("AutoUpdater Init Error: " + err.message)
  })
}

// Consolidate periodic check to once every hour to prevent GitHub rate-limiting
setInterval(initAutoUpdater, 3600000);
// Run first check deferred
setTimeout(initAutoUpdater, 5000);

function extractUrls(text) {
  const urlRegex = /https?:\/\/(?:[a-zA-Z]|[0-9]|[$_@.&+\-]|[!*\\(),]|(?:%[0-9a-fA-F][0-9a-fA-F]))+/g;
  return text.match(urlRegex) || [];
}
let win;
let currentBootStatus = "Préparation de l'application...";
const updateBootStatus = (status) => {
  currentBootStatus = status;
  log.info(`[Boot Status] ${status}`);
  if (win && win.webContents) {
    win.webContents.send('boot-status', status);
  }
};
function sendStatusToWindow(text) {
  log.info(text);
  if (io) {
    io.emit('update-status', { message: text });
  }
}
autoUpdater.on('checking-for-update', () => {
  sendStatusToWindow('Recherche de mises à jour...');
})
autoUpdater.on('update-available', (info) => {
  sendStatusToWindow(`Mise à jour disponible : version ${info.version}`);
  if (io) {
    io.emit('update-available', info);
  }
})
autoUpdater.on('update-not-available', (info) => {
  sendStatusToWindow('Aucune mise à jour disponible.');
})
autoUpdater.on('error', (err) => {
  sendStatusToWindow('Erreur du service de mise à jour.');
  log.error(err);
})
autoUpdater.on('download-progress', (progressObj) => {
  let percentStr = progressObj.percent ? Math.round(progressObj.percent) : 0;
  if (io) {
    io.emit('update-download-progress', {
      percent: percentStr,
      bytesPerSecond: progressObj.bytesPerSecond,
      transferred: progressObj.transferred,
      total: progressObj.total
    });
  }
})
autoUpdater.on('update-downloaded', (info) => {
  sendStatusToWindow('Mise à jour téléchargée. Prête à être installée.');
  updatePending = true;
  if (io) {
    io.emit('update-downloaded', info);
  }
  checkAndInstallUpdate();
});

let backlogFile = 'backlog.txt';
try {
  backlogFile = path.join(app.getPath('desktop'), 'backlog.txt');
} catch (err) {
  log.error(`Erreur lors de la récupération du chemin desktop : ${err.message}`);
}
const backlog = [];
let isSavingBacklog = false;

const saveBacklog = () => {
  try {
    isSavingBacklog = true;
    fs.writeFileSync(backlogFile, backlog.join('\n'), 'utf8');
    // On laisse un petit délai pour que l'OS traite l'événement de modification
    setTimeout(() => { isSavingBacklog = false; }, 500);
  } catch (err) {
    log.error(`Erreur lors de la sauvegarde du backlog : ${err.message}`);
    isSavingBacklog = false;
  }
};

// --- Échecs de téléchargement persistants : re-téléchargés automatiquement au changement de version ---
const failedFile = path.join(app.getPath('userData'), 'failed-downloads.txt');
const failedDownloads = [];

const saveFailed = () => {
  try {
    fs.writeFileSync(failedFile, failedDownloads.join('\n'), 'utf8');
  } catch (err) {
    log.error(`Erreur lors de la sauvegarde des échecs : ${err.message}`);
  }
};

const loadFailed = () => {
  try {
    if (fs.existsSync(failedFile)) {
      const lines = fs.readFileSync(failedFile, 'utf8').split('\n').map(l => l.trim()).filter(l => l.length > 0);
      failedDownloads.length = 0;
      lines.forEach(l => { if (!failedDownloads.includes(l)) failedDownloads.push(l); });
      log.info(`Échecs persistés rechargés : ${failedDownloads.length} éléments.`);
    }
  } catch (err) {
    log.error(`Erreur lors du chargement des échecs : ${err.message}`);
  }
};

const recordFailed = (url) => {
  if (!failedDownloads.includes(url)) {
    failedDownloads.push(url);
    saveFailed();
  }
};

const clearFailed = (url) => {
  const i = failedDownloads.indexOf(url);
  if (i !== -1) {
    failedDownloads.splice(i, 1);
    saveFailed();
  }
};

// Remet dans la backlog les URLs qui ont échoué (versions précédentes), une fois par version.
const requeueFailedDownloads = () => {
  let n = 0;
  for (const url of [...failedDownloads]) {
    if (!backlog.includes(url)) {
      backlog.push(url);
      n++;
    }
  }
  if (n > 0) {
    saveBacklog();
    log.info(`Re-queue de ${n} téléchargement(s) échoué(s) (versions précédentes).`);
  }
};

const loadBacklog = () => {
  try {
    if (fs.existsSync(backlogFile)) {
      const data = fs.readFileSync(backlogFile, 'utf8');
      const lines = data.split('\n').map(line => line.trim()).filter(line => line.length > 0);
      
      backlog.length = 0;
      lines.forEach(line => {
        if (!backlog.includes(line)) {
          backlog.push(line);
        }
      });
      log.info(`Backlog rechargé : ${backlog.length} éléments.`);
    }
  } catch (err) {
    log.error(`Erreur lors du chargement du backlog : ${err.message}`);
  }
};

// Surveillance du fichier pour rechargement externe
if (fs.existsSync(backlogFile)) {
  fs.watch(backlogFile, (eventType) => {
    if (eventType === 'change' && !isSavingBacklog) {
      log.info('Modification externe du backlog détectée, rechargement...');
      loadBacklog();
loadFailed();
    }
  });
} else {
  // Si le fichier n'existe pas encore, on le crée vide pour pouvoir le surveiller
  try {
    fs.writeFileSync(backlogFile, '', 'utf8');
    fs.watch(backlogFile, (eventType) => {
      if (eventType === 'change' && !isSavingBacklog) {
        log.info('Modification externe du backlog détectée, rechargement...');
        loadBacklog();
      }
    });
  } catch (e) {}
}

loadBacklog();

let isDownloading = false;

const download = (url) => {
  if (!url || typeof url !== 'string' || url.trim() === '' || url === 'null' || url === 'undefined') {
    log.warn(`Ignoré : tentative de téléchargement d'une URL invalide ou vide : ${url}`);
    return;
  }
  if (!backlog.includes(url)) {
    backlog.push(url);
    saveBacklog();
  }
};

const checkChannelsForNewVideos = () => {
  return new Promise((resolve, reject) => {
    const ytdlpPath = binaryResolver.ytdlp;
    if (!ytdlpPath) return resolve();

    const followedChannels = db.getFollowedChannels();
    if (followedChannels.length === 0) {
      log.info("[Auto Channel Downloader] Aucune chaîne suivie, vérification ignorée.");
      return resolve();
    }

    log.info(`[Auto Channel Downloader] Démarrage de la vérification pour ${followedChannels.length} chaîne(s) suivie(s) avec un Worker...`);

    if (io) {
      io.emit('channel-check-started', { total: followedChannels.length });
    }

    const workerPath = path.join(__dirname, 'channel-check-worker.js');
    if (!fs.existsSync(workerPath)) {
      log.error("Fichier channel-check-worker.js introuvable.");
      return resolve();
    }

    // Pass existing video IDs to avoid calling db methods inside the worker
    const existingIds = db.database.map(v => v.yid).filter(Boolean);

    const worker = new Worker(workerPath, {
      workerData: {
        ytdlpPath,
        followedChannels,
        existingIds
      }
    });

    worker.on('message', (msg) => {
      if (msg.type === 'log') {
        log[msg.level](msg.message);
      } else if (msg.type === 'progress') {
        log.info(`[Auto Channel Downloader] Vérification (${msg.current}/${msg.total}) : ${msg.channelName}`);
        if (io) {
          io.emit('channel-check-progress', {
            current: msg.current,
            total: msg.total,
            channelName: msg.channelName
          });
        }
      } else if (msg.type === 'new_videos') {
        if (io) io.emit('channel-new-videos', { channelName: msg.channelName, count: msg.count });
        for (const url of msg.urls) {
          if (!backlog.includes(url)) {
            download(url);
          }
        }
      } else if (msg.type === 'update_meta') {
        db.updateFollowedChannelMeta(msg.channelName, {
          lastCheckedAt: Date.now(),
          ...(msg.addedCount > 0 ? { lastNewVideoAt: Date.now() } : {})
        });
      } else if (msg.type === 'done') {
        log.info(`[Auto Channel Downloader] Vérification terminée. ${msg.totalAdded} nouvelle(s) vidéo(s) au total.`);
        if (io) {
          io.emit('channel-check-finished', { totalAdded: msg.totalAdded, total: followedChannels.length });
        }
        resolve();
      } else if (msg.type === 'error') {
        log.error(`[Auto Channel Downloader Worker] Erreur : ${msg.message}`);
        reject(new Error(msg.message));
      }
    });

    worker.on('error', (err) => {
      log.error(`[Auto Channel Downloader] Échec critique du worker : ${err.message}`);
      reject(err);
    });

    worker.on('exit', (code) => {
      if (code !== 0) {
        log.error(`[Auto Channel Downloader] Le worker s'est arrêté avec le code ${code}`);
        reject(new Error(`Exit code ${code}`));
      }
    });
  });
};

const httpServer = createServer(web);
io = new SocketServer(httpServer);

// Forward errors to the UI via Socket.io
log.hooks.push((message) => {
  if (message.level === 'error' && io) {
    const text = Array.isArray(message.data) ? message.data.map(String).join(' ') : String(message.data);
    io.emit('error-notification', {
      message: text,
      type: 'error'
    });
  }
  return message;
});

io.on('connection', (socket) => {
  socket.on('front-log', (data) => {
    const level = data.level || 'info';
    const message = data.message || '';
    if (log[level]) {
      log[level](`[FRONT] ${message}`);
    } else {
      log.info(`[FRONT] ${message}`);
    }
  });
});

let currentDownloadProcess = null;
let isDownloadCancelled = false;
// Paramètre (URL) du téléchargement en cours : sert à éviter qu'un refresh de
// métadonnées (/watch -> downloaddata) réécrive le même .info.json que le
// yt-dlp principal (deux écrivains = JSON corrompu).
let currentDownloadParameter = null;

const downloadbacklog = (parameter) => {
  return downloadQueue.add(() => new Promise((resolve, reject) => {
    currentDownloadParameter = parameter;
    fs.appendFileSync(path.join(app.getPath('userData'), 'historic.txt'), `${parameter}\n`);
    const logFilePath = path.join(app.getPath('userData'), 'download.log');
    // Optimisation mémoire : le log est tronqué à chaque démarrage de
    // téléchargement. Sans cela il grossit sans limite et le readFileSync
    // de la récupération de vitesse (par vidéo terminée) charge un fichier
    // de plus en plus gros en mémoire.
    try { fs.writeFileSync(logFilePath, ''); } catch (e) {
      log.warn(`Impossible de réinitialiser download.log : ${e.message}`);
    }
    
    const ytdlpPath = binaryResolver.ytdlp;
    const ffmpegDir = binaryResolver.ffmpegDir;
    const qjsPath = binaryResolver.qjs;

    if (!ytdlpPath) {
      log.error('yt-dlp non trouvé');
      return reject(new Error('yt-dlp non trouvé'));
    }

    const args = createDownloadArgs(parameter, ffmpegDir, config.storagePath, config.outputFileFormat, qjsPath);

    const logger = {
      info: (msg) => {
        log.info(msg);
        fs.appendFileSync(logFilePath, `${msg}\n`);
      }
    };

    const notifiedVideos = new Set();
    const finishedFiles = [];
    let lastSpeed = null;

    runDownload(ytdlpPath, args, logger, (filePath) => {
      finishedFiles.push(filePath);
      // Extract video ID from filename like "Title [ID].mp4"
      const match = filePath.match(/\[([^\]]+)\]\.(mp4|mkv|webm|avi)$/);
      if (match) {
        const videoId = match[1];
        if (!notifiedVideos.has(videoId)) {
          notifiedVideos.add(videoId);
          
          // Small delay to let the filesystem/DB catch up
           setTimeout(async () => {
             await db.readDatabaseAsync();
             const video = db.getFile(videoId);
            
            // Analyser la vitesse finale depuis le fichier de log
            let finalSpeed = lastSpeed || 'inconnue';
            try {
              if (fs.existsSync(logFilePath)) {
                // Lecture bornée : seuls les derniers 64 Ko suffisent à
                // trouver la dernière ligne de vitesse, quelle que soit la
                // taille du log.
                const fd = fs.openSync(logFilePath, 'r');
                let logContent;
                try {
                  const size = fs.fstatSync(fd).size;
                  const readSize = Math.min(size, 65536);
                  const buf = Buffer.alloc(readSize);
                  fs.readSync(fd, buf, 0, readSize, Math.max(0, size - readSize));
                  logContent = buf.toString('utf8');
                } finally {
                  fs.closeSync(fd);
                }
                const logLines = logContent.split('\n');
                for (let i = logLines.length - 1; i >= 0; i--) {
                  const speedMatch = logLines[i].match(/100% of .* at ([\d.]+\w+\/s)/) || logLines[i].match(/in .* at ([\d.]+\w+\/s)/);
                  if (speedMatch) {
                    finalSpeed = speedMatch[1];
                    break;
                  }
                }
              }
            } catch (e) {
              log.warn(`Échec de l'analyse du log pour la vitesse : ${e.message}`);
            }

            if (io) {
              io.emit('download-finished', {
                title: video ? video.fileName.replace(` [${video.yid}].mp4`, '').split('-').pop() : 'Vidéo',
                videoId: videoId,
                speed: finalSpeed
              });
            }
          }, 1000);
        }
      }
    }, (progress) => {
      let title = 'Téléchargement...';
      if (progress.filename) {
        const basename = path.basename(progress.filename);
        title = basename.replace(/ \[[a-zA-Z0-9_-]{11}\]\.(mp4|mkv|webm|avi|part|ytdl)$/, '').split('-').pop();
      }

      if (progress.speed) {
        lastSpeed = progress.speed;
      }
      if (io) {
        io.emit('download-progress', {
          parameter,
          title,
          percent: progress.percent,
          eta: progress.eta,
          speed: progress.speed,
          backlogLength: backlog.length
        });
      }
    }, (proc) => {
      currentDownloadProcess = proc;
    }, { expectFile: true })
      .then(async (res) => {
        currentDownloadProcess = null;
        currentDownloadParameter = null;
        isDownloadCancelled = false; // Reset security

        let finalTitle = 'La vidéo';
        if (finishedFiles.length > 0) {
          finalTitle = path.basename(finishedFiles[finishedFiles.length - 1]).replace(/ \[[a-zA-Z0-9_-]{11}\]\.(mp4|mkv|webm|avi|part|ytdl)$/, '').split('-').pop();
        }

        // Archiver toutes les vidéos produites par ce run (et pas seulement la dernière)
        for (const finishedFile of finishedFiles) {
          if (finishedFile && fs.existsSync(finishedFile)) {
            try {
              if (io) {
                io.emit('download-progress', {
                  parameter,
                  percent: 100,
                  eta: 'Archivage ZIP...',
                  speed: '',
                  backlogLength: backlog.length
                });
              }
              await zipVideo(finishedFile, logger);
            } catch (compressErr) {
              log.error(`Échec d'archivage de la vidéo : ${compressErr.message}`);
            }
          }
        }
        await db.readDatabaseAsync(); // Final refresh
        downloadMissingThumbnails();
        optimizeMemory();

        if (Notification.isSupported()) {
          new Notification({
            title: 'Téléchargement terminé',
            body: `${finalTitle} est maintenant disponible hors-ligne.`,
            icon: path.join(__dirname, 'client-dist', 'favicon.ico')
          }).show();
        }
        resolve(res);
      })
      .catch((err) => {
        currentDownloadProcess = null;
        currentDownloadParameter = null;
        optimizeMemory();
        if (isDownloadCancelled) {
          isDownloadCancelled = false;
          log.info("Téléchargement annulé volontairement, promesse résolue proprement.");
          resolve({ cancelled: true });
        } else {
          reject(err);
        }
      });
  }));
};

const downloaddata = (parameter) => {
  const ytdlpPath = binaryResolver.ytdlp;
  const ffmpegDir = binaryResolver.ffmpegDir;
  const qjsPath = binaryResolver.qjs;

  if (!ytdlpPath) return;

  // Éviter deux processus yt-dlp sur le même .info.json : si le téléchargement
  // principal concerne déjà cette vidéo, on saute le refresh de métadonnées.
  if (currentDownloadParameter) {
    const extractId = (u) => (String(u).match(/[?&]v=([a-zA-Z0-9_-]{11})/) || [])[1];
    const currentId = extractId(currentDownloadParameter);
    const targetId = extractId(parameter);
    if (currentId && targetId && currentId === targetId) {
      log.info(`Refresh métadonnées ignoré pour ${targetId} : téléchargement en cours.`);
      return;
    }
  }

  const args = createMetadataArgs(parameter, ffmpegDir, config.storagePath, config.outputFileFormat, qjsPath);
  
  runDownload(ytdlpPath, args, { info: (msg) => log.info(`Metadata Update: ${msg}`) })
    .then(async () => {
      await db.readDatabaseAsync();
      db.save();
    })
    .catch(err => log.warn(`Erreur mise à jour métadonnées : ${err.message}`));
};

const downloadRetries = new Map(); // url -> nombre de tentatives dans cette session
const MAX_RETRIES_PER_SESSION = 3;
const RETRY_DELAY_MS = 30000;

const processBacklog = async () => {
  if (backlog.length > 0 && !isDownloading) {
    isDownloading = true;
    const url = backlog[0];
    try {
      await downloadbacklog(url);
      clearFailed(url);
      downloadRetries.delete(url);
    } catch (err) {
      log.error(`Erreur de téléchargement pour ${url}: ${err.message}`);
      const attempts = (downloadRetries.get(url) || 0) + 1;
      downloadRetries.set(url, attempts);
      if (attempts <= MAX_RETRIES_PER_SESSION) {
        log.info(`Nouvelle tentative (${attempts}/${MAX_RETRIES_PER_SESSION}) pour ${url} dans ${RETRY_DELAY_MS / 1000}s.`);
        setTimeout(() => {
          if (!backlog.includes(url)) {
            backlog.push(url);
            saveBacklog();
          }
        }, RETRY_DELAY_MS);
      } else {
        recordFailed(url); // échec définitif pour cette session
      }
    } finally {
      backlog.shift();
      saveBacklog();
      isDownloading = false;
    }
  }
};

setInterval(processBacklog, 5000);

const accessLogStream = fs.createWriteStream(path.join(app.getPath('userData'), "./log/access-" + `${new Date().toDateString()}` + ".log"));
const errorLogStream = fs.createWriteStream(path.join(app.getPath('userData'), "./log/error-" + `${new Date().toDateString()}` + ".log"));
web.use(morgan('combined', { stream: accessLogStream }));
web.use(morgan('combined', { skip: function (req, res) { return res.statusCode < 400 }, stream: errorLogStream }));

// Middleware pour capturer les erreurs Express
web.use((err, req, res, next) => {
  log.error(err);
  next(err);
});

web.use(express.json());
web.use(express.urlencoded({ extended: false }));
web.use(limiter);

// Middleware de logging HTTP détaillé pour Winston / electron-log
web.use((req, res, next) => {
  log.info(`[HTTP] ${req.method} ${req.url} - IP: ${req.ip}`);
  if (req.query && Object.keys(req.query).length > 0) {
    log.debug(`[HTTP Query] ${JSON.stringify(req.query)}`);
  }
  if (req.body && Object.keys(req.body).length > 0) {
    log.debug(`[HTTP Body] ${JSON.stringify(req.body)}`);
  }
  next();
});

web.set('view engine', 'ejs');
web.set('views', path.join(app.getPath('userData'), 'views'));

// Helper: rend index.ejs avec les données communes de la DB en une seule passe
function renderIndex(res, results, channel, channelUrl = null, isFollowed = false, isUnzippedPage = false) {
  const historyLimit = Math.floor(db.database.length * 0.8);
  const normalizedResults = Array.isArray(results)
    ? results.map((v) => {
        const wp = (db.watchProgress && v && v.yid && db.watchProgress[v.yid]) || (v && v.watchProgress);
        return wp ? { ...v, watchProgress: wp, watched: Boolean(v.watched || wp.watched) } : v;
      })
    : results;
  res.render('index', {
    results: normalizedResults,
    watchProgress: db.watchProgress || {},
    channel,
    channelUrl,
    isFollowed,
    isUnzippedPage,
    playlists: db.getPlaylists(),
    allTags: db.getAllTags(),
    allChannels: db.getAllChannels(),
    historyCount: db.history.length,
    historyLimit: historyLimit > 0 ? historyLimit : db.database.length
  });
}

// Copie un fichier bundle -> userData seulement s'il est absent ou si nouvelle version
function ensureLocalAsset(bundleRelPath, destPath, force = false) {
  const src = path.join(__dirname, bundleRelPath);
  if (!fs.existsSync(src)) return;

  let shouldCopy = force || !fs.existsSync(destPath);
  if (!shouldCopy) {
    const srcStat = fs.statSync(src);
    const destStat = fs.statSync(destPath);
    if (srcStat.mtimeMs > destStat.mtimeMs) {
      shouldCopy = true;
    }
  }

  if (shouldCopy) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(src, destPath);
    log.info(`Asset local copié (source plus récente ou force) : ${path.basename(destPath)}`);
  }
}

// Vérifie rapidement si internet est accessible (HEAD sur github)
function isOnline() {
  return new Promise((resolve) => {
    const req = https.request({ hostname: 'github.com', method: 'HEAD', path: '/', timeout: 3000, agent: getHttpsAgent('https://github.com/') }, () => resolve(true));
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end();
  });
}

async function build() {
  const base = config.storagePath;
  const currentVersion = pkg.version;
  const versionFilePath = path.join(app.getPath('userData'), 'version.txt');
  let lastVersion = '';
  try {
    if (fs.existsSync(versionFilePath)) {
      lastVersion = fs.readFileSync(versionFilePath, 'utf8').trim();
    }
  } catch (e) {}

  const isNewVersion = currentVersion !== lastVersion;
  if (isNewVersion) {
    log.info(`Nouvelle version détectée : ${lastVersion} -> ${currentVersion}. Mise à jour forcée des assets.`);
    requeueFailedDownloads();
  }

  // Create necessary directories
  const dirs = [
    path.join(app.getPath('userData'), "src/"),
    path.join(app.getPath('userData'), "src/client-dist"),
    path.join(app.getPath('userData'), 'views'),
    path.join(app.getPath('userData'), 'views/partials'),
    path.join(app.getPath('userData'), 'log'),
    base
  ];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  // --- Assets statiques : toujours depuis le bundle en priorité ---
  const assetMap = [
    ['../client-dist/socket.io.js',         'src/client-dist/socket.io.js'],
    ['../client-dist/socket.io.js.map',     'src/client-dist/socket.io.js.map'],
    ['./client-dist/style.css',             'src/client-dist/style.css'],
    ['./client-dist/bootstrap.min.css',     'src/client-dist/bootstrap.min.css'],
    ['./client-dist/bootstrap.bundle.min.js','src/client-dist/bootstrap.bundle.min.js'],
    ['./client-dist/tailwind.css',          'src/client-dist/tailwind.css'],
    ['./client-dist/plyr.css',              'src/client-dist/plyr.css'],
    ['./client-dist/plyr.polyfilled.js',    'src/client-dist/plyr.polyfilled.js'],
    ['./client-dist/fuse.js',               'src/client-dist/fuse.js'],
    ['./client-dist/winbox.bundle.js',      'src/client-dist/winbox.bundle.js'],
    ['./client-dist/roboto.css',            'src/client-dist/roboto.css'],
    ['./client-dist/favicon.ico',           'src/client-dist/favicon.ico'],
    ['./client-dist/roboto-0.woff2',        'src/client-dist/roboto-0.woff2'],
    ['./client-dist/roboto-1.woff2',        'src/client-dist/roboto-1.woff2'],
    ['./client-dist/roboto-2.woff2',        'src/client-dist/roboto-2.woff2'],
    ['./client-dist/winbox.bundle.js',      'src/client-dist/winbox.bundle.js'],
    ['./renderer.js',                       'src/renderer.js'],
    ['./views/index.ejs',                   'views/index.ejs'],
    ['./views/view.ejs',                    'views/view.ejs'],
    ['./views/suggestions.ejs',             'views/suggestions.ejs'],
    ['./views/patchnotes.ejs',              'views/patchnotes.ejs'],
    ['./views/followed-channels.ejs',       'views/followed-channels.ejs'],
    ['./views/partials/nav.ejs',            'views/partials/nav.ejs'],
  ];
  for (const [rel, dest] of assetMap) {
    ensureLocalAsset(rel, path.join(app.getPath('userData'), dest), isNewVersion);
  }

  // --- Binaires : uniquement si connecté ---
  const online = await isOnline();
  if (!online) {
    log.warn('Hors-ligne : téléchargement des binaires ignoré.');
    // LaunchDarkly est un service cloud : pas de réseau, pas d'appels SDK.
    disableLaunchDarkly('hors-ligne au démarrage');
    const validation = await binaryResolver.validateBinaries();
    log.info('Binary validation results (offline):', validation);
    if (isNewVersion) fs.writeFileSync(versionFilePath, currentVersion);
    return;
  }

  const qjsBinary = process.platform === 'win32' ? 'qjs.exe' : 'qjs';
  const qjsPath = path.join(app.getPath('userData'), qjsBinary);
  const qjsUrl = process.platform === 'win32'
    ? 'https://github.com/quickjs-ng/quickjs/releases/latest/download/qjs-windows-x86_64.exe'
    : 'https://github.com/quickjs-ng/quickjs/releases/latest/download/qjs-linux-x86_64';

  const ffmpegZipUrl = process.platform === 'win32'
    ? 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'
    : 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz';
  const ffmpegExeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const ffmpegExePath = path.join(app.getPath('userData'), ffmpegExeName);
  const ffmpegZipPath = path.join(app.getPath('userData'), process.platform === 'win32' ? 'ffmpeg.zip' : 'ffmpeg.tar.xz');
  const ytdlpPath = path.join(app.getPath('userData'), process.platform === 'win32' ? 'ytdlp.exe' : 'ytdlp');

  // Assets distants : seulement si connecté et si nécessaire
  const remoteAssets = [
    { url: 'https://cdn.socket.io/4.4.1/socket.io.js',     dest: path.join(app.getPath('userData'), 'src/client-dist/socket.io.js'),     force: isNewVersion },
    { url: 'https://cdn.socket.io/4.4.1/socket.io.js.map', dest: path.join(app.getPath('userData'), 'src/client-dist/socket.io.js.map'), force: isNewVersion },
  ];

  const downloads = remoteAssets
    .filter(({ dest, force }) => force || !fs.existsSync(dest))
    .map(({ url, dest, force }) => updateFile(url, dest, force));

  if (isNewVersion || !fs.existsSync(ytdlpPath)) {
    downloads.push(updateFile(
      process.platform === 'win32'
        ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
        : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp',
      ytdlpPath, isNewVersion
    ));
  }
  if (!fs.existsSync(qjsPath)) downloads.push(updateFile(qjsUrl, qjsPath, false));
  if (!fs.existsSync(ffmpegExePath)) downloads.push(updateFile(ffmpegZipUrl, ffmpegZipPath, false));

  try {
    if (downloads.length > 0) {
      await Promise.allSettled(downloads);
      log.info('Downloads completed');
    }

    // Extraction FFmpeg si nécessaire
    if (fs.existsSync(ffmpegZipPath) && !fs.existsSync(ffmpegExePath)) {
      log.info('Extraction de FFmpeg...');
      const extractDir = path.join(app.getPath('userData'), 'ffmpeg-temp');
      const unzipper = require('unzipper');
      if (process.platform === 'win32') {
        await fs.createReadStream(ffmpegZipPath).pipe(unzipper.Extract({ path: extractDir })).promise();
      } else {
        try { child.execSync(`tar -xf "${ffmpegZipPath}" -C "${app.getPath('userData')}"`); } catch (e) { log.error('Erreur tar Linux:', e); }
      }
      const findBinary = (dir, name) => {
        for (const file of fs.readdirSync(dir)) {
          const full = path.join(dir, file);
          if (fs.statSync(full).isDirectory()) { const f = findBinary(full, name); if (f) return f; }
          else if (file === name) return full;
        }
        return null;
      };
      if (fs.existsSync(extractDir)) {
        for (const name of ['ffmpeg', 'ffprobe', 'ffplay']) {
          const binName = process.platform === 'win32' ? `${name}.exe` : name;
          const src = findBinary(extractDir, binName);
          if (src) {
            const dest = path.join(app.getPath('userData'), binName);
            fs.copyFileSync(src, dest);
            if (process.platform !== 'win32') fs.chmodSync(dest, '755');
          }
        }
        try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch (e) {}
      }
    }

    // Droits d'exécution de QuickJS (binaires Linux/macOS livrés sans +x)
    if (fs.existsSync(qjsPath) && process.platform !== 'win32') fs.chmodSync(qjsPath, '755');

    // Nettoyage de l'ancien runner Deno remplacé par QuickJS
    for (const legacy of ['deno.exe', 'deno.zip', 'deno']) {
      const legacyPath = path.join(app.getPath('userData'), legacy);
      if (fs.existsSync(legacyPath)) {
        try {
          fs.rmSync(legacyPath, { force: true });
          log.info(`Ancien binaire Deno supprimé : ${legacy}`);
        } catch (e) {
          log.warn(`Impossible de supprimer l'ancien binaire Deno (${legacy}) : ${e.message}`);
        }
      }
    }

    if (isNewVersion) fs.writeFileSync(versionFilePath, currentVersion);

    const validation = await binaryResolver.validateBinaries();
    log.info('Binary validation results:', validation);
    if (!validation.ytdlp || !validation.ffmpeg) log.warn('Binaires essentiels manquants (yt-dlp ou ffmpeg).');
    optimizeMemory();
  } catch (error) {
    log.error('Error during build downloads:', error);
  }
}

let promptResponse;
ipcMain.on('prompt', function(eventRet, arg) {
  promptResponse = null
  var promptWindow = new BrowserWindow({
    width: 200,
    height: 100,
    show: false,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    frame: false
  })
  const promptHtml = `
    <div class="glass-container">
      <label for="val">${arg.title}</label>
      <input id="val" value="${arg.val || ''}" autofocus />
      <div class="actions">
        <button onclick="window.close()">Annuler</button>
        <button class="primary" onclick="require('electron').ipcRenderer.send('prompt-response', document.getElementById('val').value);window.close()">OK</button>
      </div>
    </div>
    <style>
      body { 
        margin: 0; 
        padding: 15px; 
        background: #080808; 
        color: white; 
        font-family: 'Segoe UI', Roboto, sans-serif; 
        overflow: hidden;
      }
      .glass-container {
        background: rgba(255, 255, 255, 0.05);
        backdrop-filter: blur(10px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        padding: 15px;
        height: calc(100vh - 32px);
        display: flex;
        flex-direction: column;
      }
      label { 
        margin-bottom: 8px; 
        font-size: 0.9rem; 
        font-weight: 500; 
        display: block; 
      }
      input { 
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 8px;
        color: white;
        padding: 8px 12px;
        margin-bottom: 15px; 
        width: calc(100% - 26px); 
        outline: none;
        transition: border-color 0.2s;
      }
      input:focus { border-color: #3ea6ff; }
      .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: auto; }
      button { 
        padding: 6px 16px; 
        border-radius: 20px; 
        border: 1px solid rgba(255, 255, 255, 0.1); 
        background: rgba(255, 255, 255, 0.05); 
        color: white; 
        cursor: pointer; 
        font-size: 0.85rem;
        transition: all 0.2s;
      }
      button:hover { background: rgba(255, 255, 255, 0.1); }
      button.primary { background: #3ea6ff; border-color: #3ea6ff; font-weight: 600; }
      button.primary:hover { background: #65b8ff; }
    </style>`
  promptWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(promptHtml))
  promptWindow.show()
  promptWindow.on('closed', function() {
    eventRet.returnValue = promptResponse
    download(promptResponse)
    promptWindow = null
  })
})
ipcMain.on('prompt-response', function(event, arg) {
  if (arg === ''){ arg = null }
  promptResponse = arg
  download(promptResponse)
})

log.info('boot now');

web.get("/", function (req, res) {
  const results = [...db.database].sort((a, b) => {
    const dateA = a.mtime || 0;
    const dateB = b.mtime || 0;
    if (dateB !== dateA) return dateB - dateA;
    return (b.score || 0) - (a.score || 0);
  });
  renderIndex(res, results, null);
})
web.get("/queue", function (req, res) {
  renderIndex(res, db.getQueue(), "Ma File d'attente");
});

web.get("/queue/add", function (req, res) {
  const videoId = req.query.id;
  if (videoId && typeof videoId === 'string' && db.getFile(videoId)) {
    db.addToQueue(videoId);
  }
  if (req.xhr || req.headers.accept.indexOf('json') > -1) {
    res.json({ success: true, queueCount: db.queue.length });
  } else {
    res.redirect("back");
  }
});

web.post("/queue/add_multiple", function (req, res) {
  const videoIds = req.body.ids;
  if (Array.isArray(videoIds)) {
    let added = 0;
    videoIds.forEach(id => {
      if (id && typeof id === 'string' && db.getFile(id) && !db.queue.includes(id)) {
        db.queue.push(id);
        added++;
      }
    });
    if (added > 0) {
      db.saveDatabase();
    }
  }
  res.json({ success: true, queueCount: db.queue.length });
});

web.get("/queue/remove", function (req, res) {
  const videoId = req.query.id;
  if (videoId) {
    db.removeFromQueue(videoId);
  }
  if (req.xhr || req.headers.accept.indexOf('json') > -1) {
    res.json({ success: true, queueCount: db.queue.length });
  } else {
    res.redirect("back");
  }
});

web.get("/queue/clear", function (req, res) {
  db.clearQueue();
  res.redirect("/queue");
});

web.post("/download/cancel", function (req, res) {
  if (currentDownloadProcess) {
    try {
      isDownloadCancelled = true;
      // Tuer l'arbre de processus : sur Windows, kill() laisse les enfants
      // (ffmpeg en cours de merge) écrire le mp4 en orphelin.
      const proc = currentDownloadProcess;
      if (process.platform === 'win32' && proc.pid) {
        const killer = child.spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F']);
        const fallbackKill = (why) => {
          log.warn(`taskkill a échoué (${why}), fallback kill()`);
          try { proc.kill('SIGKILL'); } catch (err) {}
        };
        killer.on('error', () => fallbackKill('spawn'));
        killer.on('exit', (code) => { if (code !== 0) fallbackKill(`exit ${code}`); });
      } else {
        proc.kill('SIGKILL');
      }
      currentDownloadProcess = null;
      // Ne PAS mettre isDownloading = false ici : le finally de processBacklog
      // est propriétaire de ce flag (il fait backlog.shift() d'abord). Le reset
      // prématuré laissait l'intervalle repartir sur l'URL pas encore retirée,
      // lançant un 2e yt-dlp sur le même fichier (race condition).
      log.info("Téléchargement annulé par l'utilisateur.");
      if (io) {
        io.emit('download-progress', {
          parameter: '',
          percent: 0,
          eta: 'Téléchargement annulé',
          speed: ''
        });
      }
      return res.json({ success: true, message: "Téléchargement coupé avec succès." });
    } catch (e) {
      log.error(`Erreur lors de l'annulation du téléchargement : ${e.message}`);
      return res.status(500).json({ success: false, message: e.message });
    }
  } else {
    return res.json({ success: false, message: "Aucun téléchargement en cours." });
  }
});

web.post("/updater/check", function (req, res) {
  initAutoUpdater();
  res.json({ success: true, message: "Recherche de mise à jour lancée." });
});

web.post("/updater/install", function (req, res) {
  if (updatePending) {
    autoUpdater.quitAndInstall();
    res.json({ success: true, message: "Redémarrage et installation de la mise à jour..." });
  } else {
    res.status(400).json({ success: false, message: "Aucune mise à jour disponible ou prête." });
  }
});

web.get("/watch", function (req, res) {
  const fileData = db.getFile(req.query.id);
  
  if (!fileData || !fileData.fileName) {
    download(config.videoUrlFormat.replace('${id}', req.query.id));
    return res.redirect("/");
  }

  db.addToHistory(req.query.id);

  // Anticiper la décompression pendant le rendu de la page : le lecteur
  // demandera /video une seconde plus tard.
  {
    const watchVideoPath = path.join(base, path.basename(fileData.fileName));
    const watchGzPath = watchVideoPath + '.zip';
    resolveVideoSize(watchVideoPath, watchGzPath).then((expectedSize) => {
      if (expectedSize) ensureVideoDecompress(watchVideoPath, watchGzPath, expectedSize, '/watch');
    }).catch(() => {});
  }

  const infoPath = path.join(config.storagePath, fileData.fileName.replace(".mp4", ".info.json"));
  
  let videodata = {
    title: fileData.fileName,
    uploader: fileData.uploader,
    view_count: fileData.view_count,
    like_count: fileData.like_count,
    comment_count: fileData.comment_count
  };

  if (fs.existsSync(infoPath)) {
    try {
      const onDiskData = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
      videodata = { ...videodata, ...onDiskData };
      if (onDiskData.webpage_url) {
        downloaddata(onDiskData.webpage_url);
      }
    } catch (e) {
      log.error(`Erreur lecture JSON: ${e.message}`);
    }
  }

  const playlistName = req.query.playlist;
  const playlist = playlistName ? db.getPlaylist(playlistName) : null;
  const playlistVideoIds = playlist ? new Set(playlist.videoIds) : new Set();

  const historySet = new Set(db.history);
  // Ne pas retirer la vidéo courante du historySet : elle doit rester filtrée des suggestions
  historySet.add(req.query.id);
  const referencement = [...db.database].sort((a, b) => (b.score || 0) - (a.score || 0));

  const filteredReferencement = referencement.filter(item => {
    // Si la vidéo appartient à la playlist/chaîne en cours de lecture, on l'affiche/suggère pour permettre de la revisionner
    if (playlistVideoIds.has(item.yid)) {
      return true;
    }
    return !historySet.has(item.yid);
  });

  let nextVideo = null;
  const currentInQueue = db.queue.includes(req.query.id);
  const isFavorite = db.isFavorite(req.query.id);

  if (db.queue.length > 0) {
    const queueIdx = db.queue.indexOf(req.query.id);
    if (queueIdx !== -1) {
      if (queueIdx < db.queue.length - 1) {
        nextVideo = db.getFile(db.queue[queueIdx + 1]);
      }
    } else {
      nextVideo = db.getFile(db.queue[0]);
    }
  }

  if (!nextVideo && playlistName) {
    const playlist = db.getPlaylist(playlistName);
    if (playlist) {
      const currentIndex = playlist.videoIds.indexOf(req.query.id);
      if (currentIndex !== -1 && currentIndex < playlist.videoIds.length - 1) {
        nextVideo = db.getFile(playlist.videoIds[currentIndex + 1]);
      }
    }
  }

  if (!nextVideo) {
    const currentIdx = referencement.findIndex(item => item.yid === req.query.id);
    if (currentIdx !== -1) {
      // Parcourir après l'index courant
      for (let i = currentIdx + 1; i < referencement.length; i++) {
        if (!historySet.has(referencement[i].yid) || playlistVideoIds.has(referencement[i].yid)) {
          nextVideo = referencement[i];
          break;
        }
      }
      // Boucler depuis le début si aucun n'est trouvé
      if (!nextVideo) {
        for (let i = 0; i < currentIdx; i++) {
          if (!historySet.has(referencement[i].yid) || playlistVideoIds.has(referencement[i].yid)) {
            nextVideo = referencement[i];
            break;
          }
        }
      }
    }
    if (!nextVideo && filteredReferencement.length > 0) {
      nextVideo = filteredReferencement[0];
    }
  }

  // Fallback : S'assurer d'avoir obligatoirement une vidéo suivante si referencement n'est pas vide
  if (!nextVideo && referencement.length > 0) {
    const currentIdx = referencement.findIndex(item => item.yid === req.query.id);
    if (currentIdx !== -1) {
      nextVideo = currentIdx === referencement.length - 1 ? referencement[0] : referencement[currentIdx + 1];
    } else {
      nextVideo = referencement[0];
    }
  }

  const historyLimit = Math.floor(db.database.length * 0.8);
  res.render('view', {
    code: req.query.id,
    videos: filteredReferencement,
    title: fileData.fileName,
    videodata: videodata,
    nextVideo: nextVideo,
    playlistName: playlistName,
    currentInQueue: currentInQueue,
    isFavorite: isFavorite,
    playlists: db.getPlaylists(),
    allTags: db.getAllTags(),
    allChannels: db.getAllChannels(),
    historyCount: db.history.length,
    historyLimit: historyLimit > 0 ? historyLimit : db.database.length
  });
});

web.get("/download", function (req, res) {
  let url = req.query.url;
  if (Array.isArray(url)) {
    url = url[0];
  }
  if (typeof url !== 'string' || url.length === 0) {
    return res.status(400).send("Invalid url parameter");
  }
  download(url);
  res.redirect("/")
});

web.post("/tag", function (req, res) {
  const videoId = req.body.videoId;
  const tag = req.body.tag;
  const videoData = db.getFile(videoId);
  if (videoData) {
    if (!videoData.tags.includes(tag)) {
      db.addTag(videoId,tag)
      db.save();
      res.send(`Tag "${escapeHtml(String(tag))}" added to video ${escapeHtml(String(videoId))}`);
    } else {
      res.send(`Tag "${escapeHtml(String(tag))}" already exists for video ${escapeHtml(String(videoId))}`);
    }
  } else {
    res.status(404).send(`Video ${escapeHtml(String(videoId))} not found`);
  }
});


web.get("/delete", function (req, res) {
  const fileData = db.getFile(req.query.id);
  if (!fileData) return res.status(404).send("Video not found");
  const filePath = path.join(base, fileData.fileName);
  if (fs.existsSync(filePath)) fs.rmSync(filePath);
  const gzPath = filePath + '.zip';
  if (fs.existsSync(gzPath)) fs.rmSync(gzPath);
  db.removeFile(req.query.id);
  db.save();
  cleanupOrphanedThumbnails();
  res.redirect("/");
});

web.get("/maintenance/cleanup", function (req, res) {
  const days = parseInt(req.query.days, 10) || 30;
  const deletedCount = db.cleanupOldVideos(days);
  cleanupOrphanedThumbnails();
  res.json({ success: true, message: `${deletedCount} vidéos inactives supprimées.` });
});

web.get("/maintenance/check-channels", function (req, res) {
  if (!isFeatureInRollout('enable-channel-autosync', 20, true)) {
    return res.json({ success: false, message: "Synchronisation des chaînes non activée pour cette cohorte (déploiement progressif)." });
  }
  checkChannelsForNewVideos()
    .then(() => {
      res.json({ success: true, message: "Vérification des chaînes terminée." });
    })
    .catch(err => {
      log.error(`[Auto Channel Downloader API] Erreur : ${err.message}`);
      res.status(500).json({ success: false, error: err.message });
    });
});

web.get("/api/search", function (req, res) {
  const query = req.query.q || req.query.tags || "";
  const results = db.search(query);
  res.json(results);
});


web.get("/api/related", async function (req, res) {
  const title = req.query.title || "";
  const uploader = req.query.uploader || "";
  const ytdlpPath = binaryResolver.ytdlp;
  const qjsPath = binaryResolver.qjs;
  if (!title || !ytdlpPath) {
    return res.json([]);
  }
  try {
    let cleanTitle = title.replace(/\.mp4$/i, '').replace(/\s*\[[a-zA-Z0-9_\-]{11}\]$/, '').trim();
    const query = uploader ? `${cleanTitle} ${uploader}` : cleanTitle;
    const cacheKey = `related:${query}`;
    
    let rawResults = suggestionCache.get(cacheKey);
    if (!rawResults) {
      rawResults = await fetchSuggestions(ytdlpPath, query, qjsPath);
      suggestionCache.set(cacheKey, rawResults);
    }
    
    const filtered = rawResults.filter(video => !db.getFile(video.id));
    res.json(filtered.slice(0, 5));
  } catch (e) {
    log.error(`Erreur related api: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

web.get("/api/remixes", async function (req, res) {
  const title = req.query.title || "";
  const ytdlpPath = binaryResolver.ytdlp;
  const qjsPath = binaryResolver.qjs;
  if (!title || !ytdlpPath) {
    return res.json([]);
  }
  try {
    let cleanTitle = title.replace(/\.mp4$/i, '').replace(/\s*\[[a-zA-Z0-9_\-]{11}\]$/, '').trim();
    const query = `${cleanTitle} remix`;
    const cacheKey = `remixes:${query}`;
    
    let rawResults = suggestionCache.get(cacheKey);
    if (!rawResults) {
      rawResults = await fetchSuggestions(ytdlpPath, query, qjsPath);
      suggestionCache.set(cacheKey, rawResults);
    }
    
    const filtered = rawResults.filter(video => !db.getFile(video.id));
    res.json(filtered.slice(0, 5));
  } catch (e) {
    log.error(`Erreur remixes api: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

web.get("/channel", function (req, res) {
  const channelName = req.query.name;
  const results = db.database.filter(item => item.uploader === channelName);
  const channelUrl = results.length > 0 ? results[0].channel_url : null;
  const isFollowed = db.isFollowing(channelName);
  renderIndex(res, results, channelName, channelUrl, isFollowed);
});

// --- Chaînes suivies : routes API ---

web.post("/channel/follow", function (req, res) {
  const { name, url } = req.body;
  if (!name || typeof name !== 'string' || name.length > 200) {
    return res.status(400).json({ success: false, error: "Paramètre 'name' manquant ou invalide." });
  }
  if (!url || typeof url !== 'string' || !url.startsWith('http')) {
    return res.status(400).json({ success: false, error: "Paramètre 'url' manquant ou invalide." });
  }
  const added = db.followChannel(name.trim(), url.trim());
  res.json({ success: true, followed: added, isFollowing: true });
});

web.post("/channel/unfollow", function (req, res) {
  const { name } = req.body;
  if (!name || typeof name !== 'string') {
    return res.status(400).json({ success: false, error: "Paramètre 'name' manquant." });
  }
  const removed = db.unfollowChannel(name.trim());
  res.json({ success: true, unfollowed: removed, isFollowing: false });
});

web.get("/api/followed-channels", function (req, res) {
  const followed = db.getFollowedChannels().map(ch => ({
    ...ch,
    videoCount: db.database.filter(v => v.uploader === ch.name).length
  }));
  res.json(followed);
});

web.get("/followed-channels", function (req, res) {
  const followed = db.getFollowedChannels().map(ch => ({
    ...ch,
    videoCount: db.database.filter(v => v.uploader === ch.name).length,
    lastVideo: db.database
      .filter(v => v.uploader === ch.name)
      .sort((a, b) => (b.mtime || 0) - (a.mtime || 0))[0] || null
  }));
  const historyLimit = Math.floor(db.database.length * 0.8);
  res.render('followed-channels', {
    followedChannels: followed,
    playlists: db.getPlaylists(),
    allTags: db.getAllTags(),
    allChannels: db.getAllChannels(),
    favoritesCount: db.favorites.length,
    queueCount: db.queue.length,
    historyCount: db.history.length,
    historyLimit: historyLimit > 0 ? historyLimit : db.database.length
  });
});

web.get("/api/flags", function (req, res) {
  res.json(getAllFeatureFlags());
});

web.get("/api/rollout/status", function (req, res) {
  res.json(getRolloutStatus());
});

web.get("/api/flags/rollout/:key", function (req, res) {
  const key = path.basename(req.params.key);
  const defaultPct = req.query.percent ? parseInt(req.query.percent, 10) : 0;
  const inRollout = isFeatureInRollout(key, defaultPct);
  res.json({
    key,
    inRollout,
    userBucket: getRolloutBucket(getCurrentUserId(), key)
  });
});


// ==========================================
// LaunchDarkly A/B Testing & TubeArchivist Routes
// ==========================================

web.post("/api/flags/track", function (req, res) {
  const { event, data, metric } = req.body || {};
  const success = trackEvent(event, data, metric);
  res.json({ success, event });
});

web.get("/api/experiments/:key", function (req, res) {
  const key = path.basename(req.params.key);
  const defaultVal = req.query.default || 'control';
  res.json({ key, variation: getExperimentVariation(key, defaultVal) });
});

// TubeArchivist: Suivi de progression et statut "Vu"
web.post("/api/video/progress", function (req, res) {
  const { id, currentTime, duration } = req.body || {};
  if (!id) return res.status(400).json({ error: "id requis" });
  const progress = db.setWatchProgress(id, currentTime, duration);
  if (progress && progress.watched) {
    trackEvent('video_completed', { yid: id, duration });
  }
  trackEvent('video_progress', { yid: id, percentage: progress ? progress.percentage : 0 }, currentTime);
  res.json({ success: true, progress });
});

web.post("/api/video/toggle-watched", function (req, res) {
  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: "id requis" });
  const watched = db.toggleWatched(id);
  trackEvent(watched ? 'video_marked_watched' : 'video_marked_unwatched', { yid: id });
  res.json({ success: true, watched, progress: db.getWatchProgress(id) });
});

web.get("/api/video/status/:id", function (req, res) {
  const yid = path.basename(req.params.id);
  res.json({
    yid,
    watched: db.isWatched(yid),
    progress: db.getWatchProgress(yid)
  });
});

// TubeArchivist: Gestion des sous-titres
web.get("/api/subtitles/:id", function (req, res) {
  const yid = path.basename(req.params.id);
  if (!isFeatureInRollout('enable-auto-subtitles', 25, true)) {
    return res.json({ yid, subtitles: [], disabledByRollout: true });
  }
  const subtitles = [];
  try {
    if (fs.existsSync(config.storagePath)) {
      const files = fs.readdirSync(config.storagePath);
      files.forEach(file => {
        if (file.includes(`[${yid}]`) && file.endsWith('.vtt')) {
          const parts = file.split('.');
          const lang = parts.length >= 3 ? parts[parts.length - 2] : 'fr';
          subtitles.push({
            lang,
            label: lang.toUpperCase(),
            file,
            src: `/subtitles/${encodeURIComponent(yid)}/${encodeURIComponent(lang)}`
          });
        }
      });
    }
  } catch (err) {
    log.warn(`Erreur scan sous-titres pour ${yid}: ${err.message}`);
  }
  res.json({ yid, subtitles });
});

web.get(["/subtitles/:id", "/subtitles/:id/:lang"], function (req, res) {
  const yid = path.basename(req.params.id);
  const lang = req.params.lang ? path.basename(req.params.lang) : null;
  try {
    if (fs.existsSync(config.storagePath)) {
      const files = fs.readdirSync(config.storagePath);
      const matched = files.find(f => {
        if (!f.includes(`[${yid}]`) || !f.endsWith('.vtt')) return false;
        if (!lang) return true;
        return f.includes(`.${lang}.vtt`);
      });
      if (matched) {
        const fullPath = path.join(config.storagePath, matched);
        res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
        return res.sendFile(fullPath);
      }
    }
  } catch (e) {
    log.warn(`Erreur lecture sous-titre ${yid}: ${e.message}`);
  }
  res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
  res.send('WEBVTT\n\n');
});

// TubeArchivist: Commentaires archivés
web.get("/api/video/comments/:id", function (req, res) {
  const yid = path.basename(req.params.id);
  if (!isFeatureInRollout('enable-comments-archive', 10, true)) {
    return res.json({ yid, comments: [], disabledByRollout: true });
  }
  const fileData = db.getFile(yid);
  if (!fileData) return res.json({ yid, comments: [] });
  const infoPath = path.join(config.storagePath, fileData.fileName.replace('.mp4', '.info.json'));
  if (fs.existsSync(infoPath)) {
    try {
      const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
      if (Array.isArray(info.comments)) {
        const comments = info.comments.slice(0, 100).map(c => ({
          author: c.author || 'Anonyme',
          author_thumbnail: c.author_thumbnail || null,
          text: c.text || '',
          timestamp: c.timestamp || null,
          like_count: c.like_count || 0
        }));
        return res.json({ yid, comments });
      }
    } catch (e) {
      log.warn(`Erreur lecture commentaires pour ${yid}: ${e.message}`);
    }
  }
  res.json({ yid, comments: [] });
});

// TubeArchivist: Tableau de bord & Export d'archive
web.get("/api/archive/stats", function (req, res) {
  res.json(db.getArchiveStats());
});

web.get("/api/archive/export", function (req, res) {
  const exportData = {
    appName: "YouTube Downloader & TubeArchivist",
    exportedAt: new Date().toISOString(),
    stats: db.getArchiveStats(),
    videos: db.database,
    playlists: db.getPlaylists(),
    favorites: db.favorites,
    followedChannels: db.followedChannels,
    watchProgress: db.watchProgress || {}
  };
  res.setHeader('Content-Disposition', 'attachment; filename="youtube-archive-export.json"');
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(exportData, null, 2));
});

web.get("/api/flags/:key", function (req, res) {
  const key = path.basename(req.params.key);
  const defaultVal = req.query.default === 'true' ? true : req.query.default === 'false' ? false : (req.query.default || false);
  res.json({ key, value: getFeatureFlag(key, defaultVal) });
});

web.get("/favorites", function (req, res) {
  renderIndex(res, db.getFavorites(), "Mes Favoris");
});

web.get("/favorite/toggle", function (req, res) {
  const videoId = req.query.id;
  let status = false;
  if (videoId) {
    status = db.toggleFavorite(videoId);
  }
  if (req.xhr || req.headers.accept.indexOf('json') > -1) {
    res.json({ success: true, isFavorite: status, favoritesCount: db.favorites.length });
  } else {
    res.redirect("back");
  }
});

web.get("/history", function (req, res) {
  renderIndex(res, db.getHistory(), "Historique");
});

web.get("/history/clear", function (req, res) {
  db.clearHistory();
  res.redirect("/history");
});

web.get("/unzipped", function (req, res) {
  const unzippedVideos = db.database.filter(v => v.keepUnzipped);
  renderIndex(res, unzippedVideos, "Vidéos Dézippées", null, false, true);
});

web.post("/api/rezip", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).send("ID requis");
  
  const entry = db.getFile(id);
  if (!entry) return res.status(404).send("Vidéo introuvable");
  
  entry.keepUnzipped = false;
  db.saveDatabase();
  
  // Launch re-compression in background
  const videoPath = path.join(base, path.basename(entry.fileName));
  if (fs.existsSync(videoPath)) {
    log.info(`[Re-zip] Lancement de l'archivage manuel pour ${entry.fileName}`);
    zipVideo(videoPath, { info: log.info, error: log.error })
      .then(() => log.info(`[Re-zip] Terminé pour ${entry.fileName}`))
      .catch(e => log.error(`[Re-zip] Erreur pour ${entry.fileName}: ${e.message}`));
  }
  
  res.json({ success: true });
});

web.get("/cache/clear-logos", function (req, res) {
  try {
    const thumbCacheDir = path.join(app.getPath('userData'), 'thumbnails');
    if (fs.existsSync(thumbCacheDir)) {
      const files = fs.readdirSync(thumbCacheDir);
      let clearedCount = 0;
      for (const file of files) {
        if (file.startsWith('channel_') && file.endsWith('.jpg')) {
          fs.unlinkSync(path.join(thumbCacheDir, file));
          clearedCount++;
        }
      }
      log.info(`Cache des logos de chaînes vidé : ${clearedCount} fichiers supprimés.`);
    }
    // Déclencher le retéléchargement en arrière-plan des logos
    downloadMissingThumbnails();
  } catch (err) {
    log.error(`Erreur lors de la purge du cache des logos : ${err.message}`);
  }
  res.redirect("/?channel=Mes%20Playlists");
});

web.get("/patchnotes", function (req, res) {
  const jsonPath = require('path').join(__dirname, '../patchnotes.json');
  let patchnotes = [];
  if (fs.existsSync(jsonPath)) {
    try {
      patchnotes = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch (e) {
      log.error('Erreur lecture patchnotes.json: ' + e.message);
    }
  } else {
    const projectRootPath = require('path').join(process.cwd(), 'patchnotes.json');
    if (fs.existsSync(projectRootPath)) {
      try {
        patchnotes = JSON.parse(fs.readFileSync(projectRootPath, 'utf8'));
      } catch (e) {
        log.error('Erreur lecture patchnotes.json: ' + e.message);
      }
    }
  }

  const historyLimit = Math.floor(db.database.length * 0.8);
  res.render('patchnotes', {
    patchnotes,
    favoritesCount: db.favorites.length,
    queueCount: db.queue.length,
    historyCount: db.history.length,
    historyLimit: historyLimit > 0 ? historyLimit : db.database.length,
    appVersion: pkg.version,
    backlogFile: typeof backlogFile !== 'undefined' ? backlogFile : ''
  });
});

web.get("/suggestions", async function (req, res) {
  const query = req.query.q || "youtube trending";
  const ytdlpPath = binaryResolver.ytdlp;
  const qjsPath = binaryResolver.qjs;
  let results = [];
  let errorMsg = null;

  if (ytdlpPath) {
    try {
      const rawResults = await fetchSuggestions(ytdlpPath, query, qjsPath);
      results = rawResults.filter(video => !db.getFile(video.id));
    } catch (e) {
      log.error(`Erreur suggestions: ${e.message}`);
      errorMsg = e.message;
    }
  } else {
    errorMsg = "Binaire yt-dlp indisponible.";
  }

  const historyLimit = Math.floor(db.database.length * 0.8);
  res.render('suggestions', {
    results,
    query,
    errorMsg,
    playlists: db.getPlaylists(),
    allTags: db.getAllTags(),
    allChannels: db.getAllChannels(),
    favoritesCount: db.favorites.length,
    queueCount: db.queue.length,
    historyCount: db.history.length,
    historyLimit: historyLimit > 0 ? historyLimit : db.database.length
  });
});

web.get("/playlists", function (req, res) {
  renderIndex(res, [], "Mes Playlists");
});

web.get("/playlist", function (req, res) {
  const name = req.query.name;
  const playlist = db.getPlaylist(name);
  if (!playlist) return res.redirect("/playlists");
  renderIndex(res, playlist.videos, `Playlist : ${name}`);
});

web.post("/playlist/create", function (req, res) {
  const name = req.body.name;
  if (name) db.createPlaylist(name);
  res.redirect("/playlists");
});

web.post("/playlist/add", function (req, res) {
  const { playlistName, videoId } = req.body;
  if (playlistName && videoId) {
    db.addVideoToPlaylist(playlistName, videoId);
  }
  res.redirect(`/watch?id=${videoId}`);
});

web.get("/playlist/remove", function (req, res) {
  const { name, videoId } = req.query;
  if (name && videoId) {
    db.removeVideoFromPlaylist(name, videoId);
  }
  res.redirect(`/playlist?name=${encodeURIComponent(name)}`);
});

web.get("/playlist/delete", function (req, res) {
  const name = req.query.name;
  if (name) db.deletePlaylist(name);
  res.redirect("/playlists");
});


function serveStaticFile(req, res, relPath, localRelPath, contentType) {
  let filePath = path.join(app.getPath('userData'), relPath);
  if (!fs.existsSync(filePath)) {
    filePath = path.join(__dirname, localRelPath);
  }
  if (contentType) res.setHeader("Content-Type", contentType);
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).send("File not found");
    }
  });
}

web.get("/style.css", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/style.css", "./client-dist/style.css", "text/css");
});
web.get("/tailwind.css", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/tailwind.css", "./client-dist/tailwind.css", "text/css");
});
web.get("/renderer.js", function (req, res) {
  serveStaticFile(req, res, "./src/renderer.js", "./renderer.js", "application/javascript");
});
web.get("/winbox.bundle.js", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/winbox.bundle.js", "./client-dist/winbox.bundle.js", "application/javascript");
});
web.get("/socket.io.js", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/socket.io.js", "./client-dist/socket.io.js", "application/javascript");
});
web.get("/socket.io.js.map", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/socket.io.js.map", "./client-dist/socket.io.js.map", "application/json");
});
web.get("/bootstrap.min.css", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/bootstrap.min.css", "./client-dist/bootstrap.min.css", "text/css");
});
web.get("/bootstrap.bundle.min.js", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/bootstrap.bundle.min.js", "./client-dist/bootstrap.bundle.min.js", "application/javascript");
});
web.get("/plyr.css", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/plyr.css", "./client-dist/plyr.css", "text/css");
});
web.get("/plyr.polyfilled.js", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/plyr.polyfilled.js", "./client-dist/plyr.polyfilled.js", "application/javascript");
});
web.get("/fuse.js", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/fuse.js", "./client-dist/fuse.js", "application/javascript");
});
web.get("/winbox.bundle.js", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/winbox.bundle.js", "./client-dist/winbox.bundle.js", "application/javascript");
});
web.get("/roboto.css", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/roboto.css", "./client-dist/roboto.css", "text/css");
});
web.get("/favicon.ico", function (req, res) {
  serveStaticFile(req, res, "./src/client-dist/favicon.ico", "./client-dist/favicon.ico", "image/x-icon");
});
web.get("/fonts/:file", function (req, res) {
  const file = path.basename(req.params.file.replace(/[^a-zA-Z0-9._\-]/g, ''));
  serveStaticFile(req, res, `./src/client-dist/${file}`, `./client-dist/${file}`, "font/woff2");
});
const thumbCacheDir = path.join(app.getPath('userData'), 'thumbnails');
if (!fs.existsSync(thumbCacheDir)) fs.mkdirSync(thumbCacheDir, { recursive: true });

web.get("/thumbnail/:id", function (req, res) {
  const id = path.basename(req.params.id.replace(/[^a-zA-Z0-9_\-]/g, ''));
  if (!id) return res.status(400).send("Invalid id");
  
  // Validation stricte du format d'ID YouTube (11 caractères alphanumériques/tirets) pour empêcher les redirections ou SSRF
  const ytIdRegex = /^[a-zA-Z0-9_\-]{11}$/;
  if (!ytIdRegex.test(id)) {
    return res.status(400).send("Invalid YouTube ID format");
  }

  const cachePath = path.join(thumbCacheDir, path.basename(`${id}.jpg`));
  if (fs.existsSync(cachePath)) {
    return res.sendFile(cachePath);
  }
  const url = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
  https.get(url, { agent: getHttpsAgent(url) }, (stream) => {
    if (stream.statusCode !== 200) return res.status(404).send("Not found");
    const chunks = [];
    stream.on('data', chunk => chunks.push(chunk));
    stream.on('end', () => {
      const buf = Buffer.concat(chunks);
      fs.writeFileSync(cachePath, buf);
      res.setHeader("Content-Type", "image/jpeg");
      res.send(buf);
    });
    stream.on('error', () => res.status(500).send("Error"));
  }).on('error', () => res.status(500).send("Error"));
});

web.get("/channel-logo/:uploader", async function (req, res) {
  const uploader = req.params.uploader;
  if (!uploader) return res.status(400).send("Invalid uploader");
  
  // Nettoyer le nom d'uploader pour le nom de fichier
  const safeUploader = uploader.replace(/[^a-zA-Z0-9_\-]/g, '_');
  const cachePath = path.join(thumbCacheDir, path.basename(`channel_${safeUploader}.jpg`));
  
  if (fs.existsSync(cachePath)) {
    return res.sendFile(cachePath);
  }
  
  // Chercher une vidéo de cet uploader dans la DB pour avoir son channel_url
  const video = db.database.find(v => v.uploader === uploader && v.channel_url);
  if (!video || !video.channel_url) {
    const initial = escapeHtml(uploader.substring(0, 1).toUpperCase());
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="50" fill="#343a40"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="50" font-weight="bold" fill="#fff">${initial}</text></svg>`;
    res.setHeader("Content-Type", "image/svg+xml");
    return res.send(svg);
  }
  
  try {
    const html = await fetchHtmlWithRedirects(video.channel_url, {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36'
    });
    let avatarUrl;
    const matchOg = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (matchOg && matchOg[1]) {
      avatarUrl = matchOg[1];
    } else {
      const matchAvatar = html.match(/"avatar":{"thumbnails":\[{"url":"([^"]+)"/);
      if (matchAvatar && matchAvatar[1]) {
        avatarUrl = matchAvatar[1];
      } else {
        const matchYt3 = html.match(/https:\/\/yt3\.googleusercontent\.com\/[a-zA-Z0-9_\-]+=s[0-9]+-c-k-c0x[0-9a-fA-F]+-no-rj/);
        if (matchYt3) {
          avatarUrl = matchYt3[0];
        }
      }
    }

    if (avatarUrl) {
      const cleanAvatarUrl = avatarUrl.replace(/&amp;/g, '&');
      const imgBuf = await downloadImageWithRedirects(cleanAvatarUrl, cachePath);
      res.setHeader("Content-Type", "image/jpeg");
      return res.send(imgBuf);
    } else {
      const initial = escapeHtml(uploader.substring(0, 1).toUpperCase());
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="50" fill="#343a40"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="50" font-weight="bold" fill="#fff">${initial}</text></svg>`;
      res.setHeader("Content-Type", "image/svg+xml");
      return res.send(svg);
    }
  } catch (err) {
    log.warn(`Échec de récupération de logo de chaîne pour ${uploader} : ${err.message}`);
    const initial = escapeHtml(uploader.substring(0, 1).toUpperCase());
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="50" fill="#343a40"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="50" font-weight="bold" fill="#fff">${initial}</text></svg>`;
    res.setHeader("Content-Type", "image/svg+xml");
    return res.send(svg);
  }
});

const decompressedFiles = new Map();
const ongoingDecompressions = new Map();
// Backoff après un échec de gunzip : évite de relancer un worker toutes les
// 50 ms (createWriteStream tronque le mp4 à 0 à chaque tentative).
const decompressFailures = new Map();

async function fileExists(p) {
  return fs.promises.access(p).then(() => true).catch(() => false);
}

// Démarre la décompression du zip -> mp4 si nécessaire.
// - expectedSize : taille finale connue (zip/videoSizes) ; si le mp4 est déjà
//   complet, on ne relance JAMAIS (sinon course : fin de unzip -> map vidée
//   -> relance -> troncature à zéro -> boucle infinie de dézipper).
async function ensureVideoDecompress(videoPath, gzPath, expectedSize, label = 'decompress') {
  if (ongoingDecompressions.has(videoPath)) {
    return ongoingDecompressions.get(videoPath);
  }

  const fail = decompressFailures.get(videoPath);
  if (fail && Date.now() < fail.nextAt) return null;

  if (expectedSize != null) {
    try {
      const s = await fs.promises.stat(videoPath);
      if (s.size >= expectedSize) return null;
    } catch (e) { /* mp4 absent : il faut décompresser */ }
  }

  if (!(await fileExists(gzPath))) return null;
  // Double-check après les awaits : une autre requête a pu démarrer
  if (ongoingDecompressions.has(videoPath)) {
    return ongoingDecompressions.get(videoPath);
  }

  log.info(`[${label}] Décompression lancée : ${path.basename(videoPath)}`);
  let decompressPromise;
  try {
    decompressPromise = gunzipFile(gzPath, videoPath);
  } catch (err) {
    const f = fail || { count: 0 };
    f.count += 1;
    f.nextAt = Date.now() + Math.min(30000, 1000 * f.count);
    decompressFailures.set(videoPath, f);
    log.error(`[${label}] Échec lancement décompression ${path.basename(videoPath)} : ${err.message}`);
    return null;
  }

  ongoingDecompressions.set(videoPath, decompressPromise);
  decompressPromise
    .then(() => {
      ongoingDecompressions.delete(videoPath);
      decompressFailures.delete(videoPath);
    })
    .catch((err) => {
      ongoingDecompressions.delete(videoPath);
      const f = decompressFailures.get(videoPath) || { count: 0 };
      f.count += 1;
      f.nextAt = Date.now() + Math.min(30000, 1000 * f.count);
      decompressFailures.set(videoPath, f);
      log.error(`[${label}] Échec décompression ${path.basename(videoPath)} : ${err.message}`);
    });
  return decompressPromise;
}

// Taille déclarée du contenu non compressé d'un zip (cache videoSizes.json).
async function resolveVideoSize(videoPath, gzPath) {
  if (videoSizesCache[gzPath]) return videoSizesCache[gzPath];

  if (await fileExists(gzPath)) {
    try {
      const zip = new AdmZip(gzPath);
      const zipEntries = zip.getEntries();
      if (zipEntries.length > 0) {
        const videoSize = zipEntries[0].header.size;
        videoSizesCache[gzPath] = videoSize;
        fs.writeFile(videoSizesPath, JSON.stringify(videoSizesCache), (err) => {
          if (err) log.error(`Erreur écriture videoSizes.json : ${err.message}`);
        });
        return videoSize;
      }
    } catch (zipErr) {
      log.error(`Impossible de lire la taille du fichier dans le zip : ${zipErr.message}`);
    }
  }

  try {
    const s = await fs.promises.stat(videoPath);
    return s.size;
  } catch (e) {
    return null;
  }
}

web.get("/api/preload", async (req, res) => {
  const id = req.query.id;
  if (!id) return res.json({ status: "ignored" });

  const fileData = db.getFile(id);
  if (!fileData || !fileData.fileName) return res.json({ status: "ignored" });

  const fileName = path.basename(fileData.fileName);
  const videoPath = path.join(base, fileName);
  const gzPath = videoPath + '.zip';

  try {
    if (!(await fileExists(gzPath))) return res.json({ status: "ready" });
    const expectedSize = await resolveVideoSize(videoPath, gzPath);
    const alreadyOnDisk = expectedSize != null && await fs.promises.stat(videoPath)
      .then(s => s.size >= expectedSize)
      .catch(() => false);
    if (alreadyOnDisk) return res.json({ status: "ready" });

    log.info(`[Smart Preload] Anticipation de la décompression pour la vidéo : ${fileName}`);
    const started = await ensureVideoDecompress(videoPath, gzPath, expectedSize, 'Smart Preload');
    return res.json({ status: started ? "started" : "ready" });
  } catch (e) {
    res.json({ status: "ready" });
  }
});

web.get("/video", limiter, async function (req, res) {
  lastVideoRequestTime = Date.now();
  const range = req.headers.range;
  if (!range) return res.status(400).send("Requires Range header");

  const fileData = db.getFile(req.query.id);
  if (!fileData || !fileData.fileName) return res.status(404).send("Video not found");

  const fileName = path.basename(fileData.fileName); // strip any path components
  const videoPath = path.join(base, fileName);
  if (!videoPath.startsWith(base)) return res.status(400).send("Invalid file path");

  const gzPath = videoPath + '.zip';
  const videoSize = await resolveVideoSize(videoPath, gzPath);

  if (!videoSize) {
    return res.status(500).send("Taille de vidéo inconnue.");
  }

  const parts = range.replace(/bytes=/, "").split("-");
  let start = parts[0] ? parseInt(parts[0], 10) : NaN;
  let clientEnd = parts[1] ? parseInt(parts[1], 10) : NaN;

  // Gestion des requêtes "bytes=-X" (récupérer les X derniers octets)
  if (isNaN(start) && !isNaN(clientEnd)) {
    start = Math.max(0, videoSize - clientEnd);
    clientEnd = videoSize - 1;
  }

  if (isNaN(start) || start < 0 || start >= videoSize) {
    res.setHeader("Content-Range", `bytes */${videoSize}`);
    return res.status(416).send("Requested Range Not Satisfiable");
  }

  let isVideoFullyOnDisk = false;
  let currentSize = 0;
  try {
    const s = await fs.promises.stat(videoPath);
    currentSize = s.size;
    isVideoFullyOnDisk = s.size >= videoSize;
  } catch (e) {}

  // Gros paquets en localhost : l'en-tête MP4 (moov) ne doit jamais être tronqué.
  // Si le client précise une fin, on la respecte (stream progressif) pour
  // éviter d'empiler des allers-retours Range de 5 Mo avec attente entre chaque.
  const CHUNK_SIZE = isVideoFullyOnDisk ? 100 * 10 ** 6 : 25 * 10 ** 6;

  let end = !isNaN(clientEnd) ? Math.min(clientEnd, videoSize - 1) : Math.min(start + CHUNK_SIZE, videoSize - 1);
  if (end - start > CHUNK_SIZE && isVideoFullyOnDisk) {
    end = start + CHUNK_SIZE;
  }

  // Lancer/relancer la décompression si besoin AVANT d'écrire les octets,
  // mais on répond tout de suite au lecteur (voir ci-dessous).
  const needDecompress = currentSize <= end;
  if (needDecompress) {
    await ensureVideoDecompress(videoPath, gzPath, videoSize, '/video');
  }

  // En-têtes immédiats : le lecteur n'attend plus la fin du dézip avant le
  // premier octet. Les données sont streamées dès qu'elles existent sur disque.
  res.writeHead(206, {
    "Content-Range": `bytes ${start}-${end}/${videoSize}`,
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1,
    "Content-Type": "video/mp4",
  });
  decompressedFiles.set(videoPath, Date.now());

  let aborted = false;
  const onClose = () => { aborted = true; };
  res.on('close', onClose);
  res.on('error', onClose);

  let pos = start;
  const startTime = Date.now();
  let noGrowthTime = Date.now();
  let lastWaitSize = currentSize;

  try {
    while (pos <= end && !aborted && !res.destroyed) {
      let size = 0;
      try {
        const s = await fs.promises.stat(videoPath);
        size = s.size;
        if (size > lastWaitSize) {
          noGrowthTime = Date.now();
          lastWaitSize = size;
        }
      } catch (e) {
        size = 0;
      }

      if (size > pos) {
        const chunkEnd = Math.min(end, size - 1);
        await new Promise((resolve, reject) => {
          const rs = fs.createReadStream(videoPath, { start: pos, end: chunkEnd });
          rs.on('error', reject);
          rs.on('end', resolve);
          rs.on('data', (chunk) => {
            if (res.write(chunk)) return;
            rs.pause();
            res.once('drain', () => rs.resume());
          });
        });
        pos = chunkEnd + 1;
        decompressedFiles.set(videoPath, Date.now());
        // Mp4 peut disparaître (zip concurrent) : on relance si nécessaire
        if (pos <= end && size < videoSize) {
          await ensureVideoDecompress(videoPath, gzPath, videoSize, '/video');
        }
      } else {
        // Pas encore d'octets à cette position : décompression/téléchargement
        await ensureVideoDecompress(videoPath, gzPath, videoSize, '/video');
        await new Promise(resolve => setTimeout(resolve, 50));

        if (Date.now() - noGrowthTime > 15000) {
          log.warn(`[Video] Timeout croissance pour ${fileName} (pos=${pos}/${end})`);
          break;
        }
        if (Date.now() - startTime > 60000) {
          log.warn(`[Video] Timeout global pour ${fileName} (pos=${pos}/${end})`);
          break;
        }
      }
    }
  } catch (err) {
    log.error(`[Video] Erreur streaming ${fileName} : ${err.message}`);
  } finally {
    res.off('close', onClose);
    res.off('error', onClose);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
});

web.get("/api/unzip-permanent", async (req, res) => {
  const id = req.query.id;
  if (!id) return res.status(400).send("ID requis");
  
  const entry = db.getFile(id);
  if (!entry || !entry.fileName) return res.status(404).send("Vidéo introuvable");
  
  const videoPath = path.join(base, path.basename(entry.fileName));
  const gzPath = videoPath + '.zip';
  
  try {
    const zipExists = await fs.promises.access(gzPath).then(() => true).catch(() => false);
    if (!zipExists) {
      entry.keepUnzipped = true;
      db.saveDatabase();
      return res.json({ success: true, message: "Déjà dézippée." });
    }

    log.info(`[Unzip Permanent] Lancement de l'extraction complète pour ${entry.fileName}`);
    // S'assurer qu'elle n'est pas déjà en cours
    if (!ongoingDecompressions.has(videoPath)) {
      const decompressPromise = gunzipFile(gzPath, videoPath);
      ongoingDecompressions.set(videoPath, decompressPromise);
      await decompressPromise;
      ongoingDecompressions.delete(videoPath);
    } else {
      await ongoingDecompressions.get(videoPath);
    }
    
    // Supprimer le zip de manière asynchrone
    fs.unlink(gzPath, (err) => {
      if (err) log.error(`Erreur suppression zip permanent ${gzPath}: ${err.message}`);
      else log.info(`[Unzip Permanent] Zip supprimé pour ${entry.fileName}`);
    });
    
    // Marquer pour ne pas être recompressé
    entry.keepUnzipped = true;
    db.saveDatabase();
    
    // Retirer des fichiers temporaires pour empêcher son nettoyage automatique
    decompressedFiles.delete(videoPath);

    res.json({ success: true, message: "Archive extraite et supprimée avec succès." });
  } catch (err) {
    log.error(`[Unzip Permanent] Échec pour ${entry.fileName} : ${err.message}`);
    res.status(500).json({ success: false, message: "Erreur lors de l'extraction." });
  }
});

web.get("/api/clear-cache", async (req, res) => {
  let clearedVideos = 0;
  const now = Date.now();
  
  // 1. Vider le cache des suggestions YouTube
  suggestionCache.clear();
  
  // 2. Vider les vidéos décompressées inactives
  for (const [filePath, lastAccessTime] of decompressedFiles.entries()) {
    if (!ongoingDecompressions.has(filePath)) {
      try {
        const gzPath = filePath + '.zip';
        if (!filePath.endsWith('.zip') && fs.existsSync(filePath) && fs.existsSync(gzPath)) {
          fs.unlinkSync(filePath);
          clearedVideos++;
          log.info(`Vidage manuel du cache : supprimé ${path.basename(filePath)}`);
        }
      } catch (err) {
        log.error(`Erreur vidage cache vidéo ${filePath}: ${err.message}`);
      } finally {
        decompressedFiles.delete(filePath);
      }
    }
  }

  // 3. Vider le cache Chromium (Electron)
  try {
    const windows = BrowserWindow.getAllWindows();
    for (const win of windows) {
      await win.webContents.session.clearCache();
    }
  } catch(e) {
    log.error(`Erreur vidage cache Chromium: ${e.message}`);
  }

  res.json({ success: true, message: `Cache vidé avec succès ! (${clearedVideos} vidéos temporaires supprimées)`, clearedVideos });
});

// Nettoyage régulier des vidéos décompressées inactives depuis plus de 5 minutes
setInterval(() => {

  const now = Date.now();
  for (const [filePath, lastAccessTime] of decompressedFiles.entries()) {
    if (now - lastAccessTime > 300000) { // 5 minutes
      try {
        const gzPath = filePath + '.zip';
        if (!filePath.endsWith('.zip') && fs.existsSync(filePath)) {
          if (fs.existsSync(gzPath)) {
            fs.unlinkSync(filePath);
            log.info(`Nettoyage temporaire réussi de la vidéo : ${path.basename(filePath)}`);
          }
        }
      } catch (err) {
        log.error(`Erreur de suppression du fichier temporaire décompressé ${filePath}: ${err.message}`);
      } finally {
        decompressedFiles.delete(filePath);
      }
    }
  }
}, 60000); // Exécuté toutes les minutes

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    backgroundColor: '#080808',
    icon: path.join(__dirname, 'client-dist', 'favicon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      enableRemoteModule: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  
  win = mainWindow;
  
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  ipcMain.on('set-fullscreen', (e, flag) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win) {
      win.setFullScreen(flag);
    }
  });
  ipcMain.on('execute-command', (e, arg) => {
    const parameter = arg;
    log.info(arg);
    var msg = download(parameter);
    return msg;
  });

  ipcMain.handle('select-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      defaultPath: config.storagePath
    });
    if (!canceled && filePaths.length > 0) {
      const newPath = filePaths[0];
      config.storagePath = newPath;
      const configPath = path.join(app.getPath('userData'), 'config.json');
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
      db.directoryPath = newPath;
      await db.readDatabaseAsync();
      base = newPath;
      log.info(`Dossier de téléchargement mis à jour et scan relancé : ${newPath}`);
      return newPath;
    }
    return null;
  });

  ipcMain.handle('get-feature-flag', async (event, key, defaultValue) => {
    return getFeatureFlag(key, defaultValue);
  });
  ipcMain.handle('get-all-flags', async () => {
    return getAllFeatureFlags();
  });
  ipcMain.handle('is-feature-in-rollout', async (event, key, defaultPercent, defaultValue) => {
    return isFeatureInRollout(key, defaultPercent, defaultValue);
  });
  ipcMain.handle('get-rollout-status', async () => {
    return getRolloutStatus();
  });
  ipcMain.handle('ld-track-event', async (event, eventName, data, metricValue) => {
    return trackEvent(eventName, data, metricValue);
  });
  ipcMain.handle('get-experiment-variation', async (event, flagKey, defaultValue) => {
    return getExperimentVariation(flagKey, defaultValue);
  });
  ipcMain.handle('get-user-context', async () => {
    return getUserContext();
  });

  if (booted) {
    mainWindow.loadURL("http://localhost:8001");
  } else {
    mainWindow.loadFile(path.join(__dirname, 'views', 'loading.html'));
  }

  mainWindow.webContents.on('dom-ready', () => {
    if (currentBootStatus && win && win.webContents) {
      win.webContents.send('boot-status', currentBootStatus);
    }
  });

  mainWindow.on('closed', () => {
   win = null;
  });
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  // Séquence de démarrage complète : ne lancer l'interface et le serveur que quand tout est prêt
  const bootApp = async () => {
    // Envoyer une notification native pour annoncer le début du lancement dès que l'application est prête
    const showBootNotification = () => {
      if (Notification.isSupported()) {
        new Notification({
          title: 'YouTube Local',
          body: 'Préparation et synchronisation de l\'application...'
        }).show();
      }
    };

    if (app.isReady()) {
      applyProxyFromEnv();
      showBootNotification();
      createWindow();
    } else {
      app.once('ready', () => {
        applyProxyFromEnv();
        showBootNotification();
        createWindow();
      });
    }

    try {
      // 0. Assurer la confiance des certificats de signature dès le boot
      // 0. Assurer la confiance des certificats de signature dès le boot
      try {
        await ensureSigningCertTrusted(app.getAppPath(), log);
      } catch (err) {
        log.warn(`Confiance du certificat de signature impossible : ${err.message}`);
      }
      // 1. Préparer les répertoires et télécharger les binaires nécessaires
      updateBootStatus("Vérification des dépendances et téléchargement des binaires...");
      await build();
      
      // 2. Lire et indexer la base de données de vidéos de façon asynchrone et optimisée
      updateBootStatus("Indexation et chargement de la base de données vidéo...");
      await db.readDatabaseAsync();
    } catch (err) {
      log.error(`Erreur critique pendant l'initialisation de l'application : ${err.message}`);
    }

    // 4. Démarrer le serveur HTTP
    updateBootStatus("Démarrage du serveur d'application...");
    httpServer.listen(8001, function () {
      log.info('Listening on port 8001!');
      booted = true;
      if (win) {
        win.loadURL("http://localhost:8001");
      } else if (app.isReady() && BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
      // Téléchargement des miniatures et logos manquants en arrière-plan (non prioritaire)
      downloadMissingThumbnails();
      
      // Tâches de maintenance lourdes différées pour éviter les freezes d'affichage au démarrage
      setTimeout(async () => {
        try {
          cleanupDecompressedFilesOnStartup();
          await compressMissingVideosOnStartup();
          // Nettoyage automatique des vidéos non lues depuis plus de 60 jours
          const cleanedCount = db.cleanupOldVideos(60);
          if (cleanedCount > 0) {
            log.info(`[Auto Cleanup] ${cleanedCount} vidéos inactives supprimées.`);
            cleanupOrphanedThumbnails();
          }
          // Vérification automatique des nouvelles vidéos des chaînes suivies (7s après les tâches, soit 10s après le boot)
          setTimeout(() => {
            checkChannelsForNewVideos().catch(err => log.error(`Erreur checkChannelsForNewVideos: ${err.message}`));
          }, 7000);
        } catch (e) {
          log.error(`Erreur lors des tâches de maintenance en arrière-plan : ${e.message}`);
        }
      }, 3000);

      // Planifier la vérification des chaînes toutes les 6 heures
      setInterval(() => {
        checkChannelsForNewVideos().catch(err => log.error(`Erreur checkChannelsForNewVideos: ${err.message}`));
      }, 6 * 60 * 60 * 1000);
    });
  };

  bootApp();
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && booted) {
    createWindow();
  }
});

app.on('ready', () => {
  if (booted && BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
