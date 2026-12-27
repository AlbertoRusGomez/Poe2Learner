import fs from 'fs';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.resolve(__dirname, '..', 'data', 'passive-tree-poe2.json');
const SOURCE_URL =
  'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/data.json';

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'Poe2Widget-TreeSync/1.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          resolve(download(new URL(res.headers.location, url).toString(), dest));
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const file = fs.createWriteStream(dest);
        res.pipe(file);
        file.on('finish', () => {
          file.close(() => {
            const size = fs.statSync(dest).size;
            resolve(size);
          });
        });
        file.on('error', reject);
      })
      .on('error', reject);
  });
}

async function main() {
  console.log(`Downloading ${SOURCE_URL}...`);
  const size = await download(SOURCE_URL, OUTPUT_PATH);
  console.log(`Saved ${(size / 1024 / 1024).toFixed(2)} MB to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
