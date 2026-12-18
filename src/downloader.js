import child from 'child_process';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { pipeline } from 'stream/promises';
import binval from "./binaryResolver.js";
import AdmZip from 'adm-zip';
import { Worker } from 'worker_threads';
import { fileURLToPath } from 'url';
import { ytProxyArgs, ytProxyEnv } from './proxy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getBrowserForCookies() {
  // Priorité Firefox, sinon Chrome
  // Sur Windows, on peut vérifier les chemins par défaut
  const firefoxPath = path.join(process.env.APPDATA || '', 'Mozilla', 'Firefox', 'Profiles');
  if (fs.existsSync(firefoxPath)) {
    return 'firefox';
  }
  return 'chrome';
}

function createDownloadArgs(parameter, ffmpegDir, storagePath, outputFileFormat, qjsPath) {
  const args = [
    '--merge-output-format', 'mp4',
    '--update',
    '--newline',
    '--write-info-json',
    '--cookies-from-browser', getBrowserForCookies(),
    '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4] / bv*+ba/b',
    '--write-playlist-metafiles',
    '--parse-metadata', 'playlist_title:.+ - (?P<folder_name>Videos|Shorts|Live)$',
    '--postprocessor-args', 'ffmpeg:-preset superfast',
    '--write-subs',
    '--write-auto-subs',
    '--sub-langs', 'fr,en',
    '--convert-subs', 'vtt',
    '--write-comments',
    '--extractor-args', 'youtube:max_comments=25',
    '--ignore-errors', // un 429 sur sous-titres/commentaires ne doit pas abortir la vidéo
    '--retries', '10',
    '--fragment-retries', '10',
    '--extractor-retries', '10',
    '--sleep-requests', '1',
    '--sleep-interval', '1',
    '--max-sleep-interval', '3',
    '-o', path.join(storagePath, outputFileFormat)
  ];
  if (ffmpegDir) {
    args.push('--ffmpeg-location', ffmpegDir);
  }
  if (qjsPath && fs.existsSync(qjsPath)) {
    // --no-js-runtimes désactive deno (activé par défaut par yt-dlp, y compris
    // s'il est installé sur la machine ou laissé dans userData), sinon il
    // primerait sur quickjs qui est un runtime de priorité inférieure.
    args.push('--no-js-runtimes', '--js-runtimes', `quickjs:${qjsPath}`);
  }
  args.push(...ytProxyArgs());
  args.push('--', parameter);
  return args;
}

function runDownload(ytdlpPath, args, logger, onVideoFinished, onProgress, onProcessCreated, opts = {}) {
  return new Promise((resolve, reject) => {
    // Quote all arguments to handle spaces
    const quotedArgs = args.map((arg) => {
      const argStr = String(arg);
      return argStr.includes(' ') ? `"${argStr}"` : argStr;
    });
    
    if (logger) logger.info(`Executing: "${ytdlpPath}" ${quotedArgs.join(' ')}`);

    // Add ytdlp directory to PATH so it can find qjs.exe
    const env = ytProxyEnv();
    const ytdlpDir = path.dirname(ytdlpPath);
    if (process.platform === 'win32') {
      env.Path = `${ytdlpDir};${env.Path || ''}`;
    } else {
      env.PATH = `${ytdlpDir}:${env.PATH || ''}`;
    }

    const childProcess = child.spawn(ytdlpPath, args, { env });
    if (onProcessCreated) onProcessCreated(childProcess);

    childProcess.on('error', (err) => {
      if (logger) logger.info(`Erreur de spawn yt-dlp: ${err.message}`);
      reject(err);
    });

    let currentFilename = null;
    // Les lignes "Destination" / "Merging" apparaissent AU DÉBUT du téléchargement
    // ou au démarrage du merge ffmpeg : on collecte les fichiers et on n'émet
    // onVideoFinished qu'après un exit code 0, pour éviter une fausse notification
    // "terminé" (race condition downloader -> serveur).
    const completedFiles = new Set();
    const finalFiles = new Set(); // fichiers finaux produits (merge / déjà téléchargé)

    childProcess.stdout.on('data', (data) => {
      const output = data.toString();
      if (logger) logger.info(`stdout: ${output}`);

      // Extract filename to pass to progress
      const destMatchForTitle = output.match(/\[download\] Destination: (.+)/);
      if (destMatchForTitle) {
        currentFilename = destMatchForTitle[1];
      }

      // Collecter les fichiers produits (émission différée à close(0))
      // Example: [ffmpeg] Merging formats into "C:\Users\alpha\Downloads\Video [ID].mp4"
      {
        const destMatch = output.match(/\[download\] Destination: (.+)/);
        const mergeMatch = output.match(/Merging formats into "(.+)"/);
        const alreadyMatch = output.match(/\[download\] (.+) has already been downloaded/);

        if (mergeMatch) {
          completedFiles.add(mergeMatch[1]);
          finalFiles.add(mergeMatch[1]);
        } else if (alreadyMatch) {
          completedFiles.add(alreadyMatch[1]);
          finalFiles.add(alreadyMatch[1]);
        } else if (destMatch) {
          const destFile = destMatch[1];
          if (destFile.endsWith('.mp4') && !/\.f\d+\.mp4$/.test(destFile) && !/\.temp\./.test(destFile)) {
            completedFiles.add(destFile);
          }
        }
      }

      // Detect download progress
      if (onProgress) {
        const progressMatch = output.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (progressMatch) {
          const percent = parseFloat(progressMatch[1]);
          const etaMatch = output.match(/ETA\s+(\d+:\d+)/);
          const speedMatch = output.match(/at\s+(\d+(?:\.\d+)?\w+\/s)/);
          onProgress({
            percent,
            eta: etaMatch ? etaMatch[1] : null,
            speed: speedMatch ? speedMatch[1] : null,
            filename: currentFilename
          });
        }
      }
    });

    childProcess.stderr.on('data', (data) => {
      if (logger) logger.info(`stderr: ${data}`);
    });

    childProcess.on('close', (code) => {
      if (code === 0) {
        if (completedFiles.size === 0 && opts.expectFile) {
          // --ignore-errors peut faire sortir 0 sans fichier (ex: vidéo elle-même en 429)
          reject(new Error('ytdlp a terminé sans produire de fichier vidéo'));
          return;
        }
        // Émettre uniquement maintenant : le processus a réussi, les fichiers existent.
        if (onVideoFinished) {
          for (const file of completedFiles) {
            onVideoFinished(file);
          }
        }
        resolve();
      } else if (finalFiles.size > 0) {
        // Échec non fatal (ex: HTTP 429 sur sous-titres/commentaires) mais le fichier final existe :
        // on retient le succès partiel pour ne pas perdre la vidéo téléchargée.
        if (logger) {
          logger.warn(`ytdlp a quitté avec le code ${code} mais le fichier final existe (${[...finalFiles].join(', ')}) : succès partiel retenu.`);
        }
        if (onVideoFinished) {
          for (const file of finalFiles) {
            onVideoFinished(file);
          }
        }
        resolve();
      } else {
        reject(new Error(`ytdlp a quitté avec le code ${code}`));
      }
    });
  });
}

function createMetadataArgs(parameter, ffmpegDir, storagePath, outputFileFormat, qjsPath) {
  const args = [
    '--write-info-json',
    '--newline',
    '--simulate',
    '--no-clean-info-json',
    '--cookies-from-browser', getBrowserForCookies(),
    '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4] / bv*+ba/b',
    '--write-playlist-metafiles',
    '--parse-metadata', 'playlist_title:.+ - (?P<folder_name>Videos|Shorts|Live)$',
    '-o', path.join(storagePath, outputFileFormat),
    '-J'
  ];
  if (ffmpegDir) {
    args.push('--ffmpeg-location', ffmpegDir);
  }
  if (qjsPath && fs.existsSync(qjsPath)) {
    // --no-js-runtimes désactive deno (activé par défaut par yt-dlp, y compris
    // s'il est installé sur la machine ou laissé dans userData), sinon il
    // primerait sur quickjs qui est un runtime de priorité inférieure.
    args.push('--no-js-runtimes', '--js-runtimes', `quickjs:${qjsPath}`);
  }
  args.push(...ytProxyArgs());
  args.push('--', parameter);
  return args;
}

function fetchSuggestions(ytdlpPath, query, qjsPath) {
  return new Promise((resolve, reject) => {
    if (!ytdlpPath || (!fs.existsSync(ytdlpPath) && !ytdlpPath.includes('/') && !ytdlpPath.includes('\\'))) {
      // Si le binaire n'existe pas et n'est pas un chemin absolu/relatif, on rejette directement
      return reject(new Error(`ytdlp binary not found: ${ytdlpPath}`));
    }
    const args = [
      '--flat-playlist',
      '--dump-single-json',
      `ytsearch24:${query}`
    ];
    if (qjsPath && fs.existsSync(qjsPath)) {
      args.push('--no-js-runtimes', '--js-runtimes', `quickjs:${qjsPath}`);
    }
    args.push(...ytProxyArgs());

    const env = ytProxyEnv();
    const ytdlpDir = path.dirname(ytdlpPath);
    if (process.platform === 'win32') {
      env.Path = `${ytdlpDir};${env.Path || ''}`;
    } else {
      env.PATH = `${ytdlpDir}:${env.PATH || ''}`;
    }

    let childProcess;
    try {
      childProcess = child.spawn(ytdlpPath, args, { env });
    } catch (err) {
      return reject(err);
    }
    let stdoutData = '';
    let stderrData = '';

    childProcess.stdout.on('data', (data) => {
      stdoutData += data.toString();
    });

    childProcess.stderr.on('data', (data) => {
      stderrData += data.toString();
    });

    childProcess.on('close', (code) => {
      if (code === 0) {
        try {
          const parsed = JSON.parse(stdoutData);
          const entries = parsed.entries || [];
          resolve(entries);
        } catch (e) {
          reject(new Error(`Failed to parse suggestions JSON: ${e.message}`));
        }
      } else {
        reject(new Error(`ytdlp search exited with code ${code}. Stderr: ${stderrData}`));
      }
    });
  });
}

function compressVideo(ffmpegPath, inputPath, logger) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
      return reject(new Error("Binaire ffmpeg introuvable pour la compression"));
    }
    const ext = path.extname(inputPath);
    const tempOutputPath = inputPath.replace(ext, `.tmp-compressed${ext}`);
    
    // Compression x264 CRF 28 veryfast + audio AAC 128k pour optimiser l'espace disque
    // -vf limite la résolution à 720p maximum, assure des dimensions paires, et garde le pixel format yuv420p
    const args = [
      '-y',
      '-i', inputPath,
      '-vf', 'scale=-2:min(720,ih),format=yuv420p',
      '-vcodec', 'libx264',
      '-crf', '28',
      '-preset', 'veryfast',
      '-acodec', 'aac',
      '-b:a', '128k',
      tempOutputPath
    ];
    
    if (logger) logger.info(`Début de compression de la vidéo : "${inputPath}"`);
    
    const cp = child.spawn(ffmpegPath, args);
    
    cp.on('error', (err) => {
      if (logger) logger.info(`Erreur d'exécution de ffmpeg : ${err.message}`);
      reject(err);
    });

    cp.on('close', (code) => {
      if (code === 0) {
        try {
          const originalStats = fs.statSync(inputPath);
          const compressedStats = fs.statSync(tempOutputPath);
          
          if (compressedStats.size < originalStats.size) {
            fs.unlinkSync(inputPath);
            fs.renameSync(tempOutputPath, inputPath);
            const savedBytes = originalStats.size - compressedStats.size;
            const savedMB = (savedBytes / (1024 * 1024)).toFixed(2);
            const ratio = Math.round((savedBytes / originalStats.size) * 100);
            if (logger) logger.info(`Compression réussie ! Économie de ${savedMB} Mo (${ratio}%)`);
          } else {
            fs.unlinkSync(tempOutputPath);
            if (logger) logger.info(`La compression n'a pas réduit la taille du fichier. Conservation de l'original.`);
          }
          resolve();
        } catch (err) {
          reject(err);
        }
      } else {
        if (fs.existsSync(tempOutputPath)) {
          fs.unlinkSync(tempOutputPath);
        }
        reject(new Error(`La compression ffmpeg a échoué avec le code ${code}`));
      }
    });
  });
}

async function gzipFile(filePath, logger) {
  try {
    const stats = fs.statSync(filePath);
    if (stats.size > 2 * 1024 * 1024 * 1024) {
      return;
    }
  } catch (e) {
    // Ignorer si le fichier n'existe pas ou erreur, le worker gérera l'erreur
  }

  return new Promise((resolve, reject) => {
    if (logger) logger.info(`Zipping file with worker thread: ${filePath}`);
    const zipPath = filePath + '.zip';
    const workerPath = path.join(__dirname, 'compressWorker.js');
    const worker = new Worker(workerPath, {
      workerData: { action: 'zip', filePath, outputPath: zipPath }
    });
    const cleanupAndReject = (err) => {
      try {
        if (fs.existsSync(zipPath)) {
          fs.unlinkSync(zipPath);
        }
      } catch (e) {}
      reject(err);
    };

    // Terminer le worker AVANT de résoudre : ses handles de fichiers doivent
    // être libérés, sinon un rmSync/unlink ultérieur tombe sur un fichier
    // "pending deletion" (ENOTEMPTY/EBUSY) et bloque sous Windows.
    let done = false;
    const settleAfterTerminate = (callback, value) => {
      if (done) return;
      done = true;
      const finish = () => callback(value);
      try {
        const p = worker.terminate();
        if (p && typeof p.then === 'function') p.then(finish, finish);
        else finish();
      } catch (e) {
        finish();
      }
    };

    worker.on('message', (message) => {
      if (message.success) {
        if (message.warning && logger) logger.info(`Zipped with warning in worker: ${zipPath} : ${message.warning}`);
        if (logger) logger.info(`Zipped successfully in worker: ${zipPath}`);
        settleAfterTerminate(resolve);
      } else {
        if (logger) logger.info(`Failed to zip file in worker: ${message.error}`);
        settleAfterTerminate(cleanupAndReject, new Error(message.error));
      }
    });
    worker.on('error', (err) => {
      if (logger) logger.info(`Worker zip error: ${err.message}`);
      settleAfterTerminate(cleanupAndReject, err);
    });
    worker.on('exit', (code) => {
      if (done) return;
      if (code !== 0) {
        done = true;
        cleanupAndReject(new Error(`Worker stopped with exit code ${code}`));
      }
    });
  });
}

async function gunzipFile(zipPath, outputPath, logger) {
  return new Promise((resolve, reject) => {
    if (logger) logger.info(`Unzipping file with worker thread: ${zipPath} -> ${outputPath}`);
    const workerPath = path.join(__dirname, 'compressWorker.js');
    const worker = new Worker(workerPath, {
      workerData: { action: 'unzip', filePath: zipPath, outputPath }
    });
    // Même logique que gzipFile : libérer les handles du worker avant de
    // continuer, sous peine de bloquer sur rmSync (ENOTEMPTY) sous Windows.
    let done = false;
    const settleAfterTerminate = (callback, value) => {
      if (done) return;
      done = true;
      const finish = () => callback(value);
      try {
        const p = worker.terminate();
        if (p && typeof p.then === 'function') p.then(finish, finish);
        else finish();
      } catch (e) {
        finish();
      }
    };
    worker.on('message', (message) => {
      if (message.success) {
        if (logger) logger.info(`Unzipped successfully in worker: ${outputPath}`);
        settleAfterTerminate(resolve);
      } else {
        if (logger) logger.info(`Failed to unzip file in worker: ${message.error}`);
        settleAfterTerminate(reject, new Error(message.error));
      }
    });
    worker.on('error', (err) => {
      if (logger) logger.info(`Worker unzip error: ${err.message}`);
      settleAfterTerminate(reject, err);
    });
    worker.on('exit', (code) => {
      if (done) return;
      if (code !== 0) {
        done = true;
        reject(new Error(`Worker stopped with exit code ${code}`));
      }
    });
  });
}

export {
  createDownloadArgs,
  createMetadataArgs,
  runDownload,
  fetchSuggestions,
  compressVideo,
  gzipFile,
  gunzipFile
};
