const fs = require('node:fs');
const path = require('node:path');

const { Mutex } = require('async-mutex');

const DEFAULT_CONFIG_PATH = 'config.json';
const configMtx = new Mutex();

/**
 * Reads and parses the JSON config file synchronously.
 */
function readConfigSync(filePath = DEFAULT_CONFIG_PATH) {
  return JSON.parse(fs.readFileSync(filePath, { encoding: 'utf8' }));
}

/**
 * Writes the config object atomically via a sibling temp file and rename.
 */
function writeConfigAtomicSync(config, filePath = DEFAULT_CONFIG_PATH) {
  const absPath = path.resolve(filePath);
  const dir = path.dirname(absPath);
  const base = path.basename(absPath);
  const tmpPath = path.join(
    dir,
    `.${base}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`
  );
  const serialized = JSON.stringify(config, null, 2);

  try {
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8' });
    try {
      fs.renameSync(tmpPath, absPath);
    }
    catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EBUSY')) {
        fs.writeFileSync(absPath, serialized, { encoding: 'utf8' });
        try {
          if (fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
          }
        }
        catch {
          // Ignore cleanup errors on locked temp file
        }
      }
      else {
        throw err;
      }
    }
  }
  catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    }
    catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

/**
 * Reads the config file while holding the shared config mutex.
 */
async function readConfig(filePath = DEFAULT_CONFIG_PATH) {
  const release = await configMtx.acquire();
  try {
    return readConfigSync(filePath);
  }
  finally {
    release();
  }
}

/**
 * Atomically reads, mutates, and persists the config file under the shared mutex.
 * Skipping persistence when mutator returns false.
 */
async function updateConfig(mutator, filePath = DEFAULT_CONFIG_PATH) {
  const release = await configMtx.acquire();
  try {
    const config = readConfigSync(filePath);
    const result = await mutator(config);
    if (result !== false) {
      writeConfigAtomicSync(config, filePath);
    }
    return { config, result };
  }
  finally {
    release();
  }
}

module.exports = {
  DEFAULT_CONFIG_PATH,
  configMtx,
  readConfigSync,
  writeConfigAtomicSync,
  readConfig,
  updateConfig
};
