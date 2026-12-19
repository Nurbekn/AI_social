import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';

import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';

const sdkPath = join(
  homedir(),
  'ai-os-deps',
  'sign-in-with-chatgpt-devkit',
  'packages/local/dist/index.js',
);

const { createChatGPT } = await import(
  pathToFileURL(sdkPath).href
);

const keyHex = execFileSync(
  'secret-tool',
  [
    'lookup',
    'application', 'ai-os-v2',
    'purpose', 'siwc-key',
  ],
  { encoding: 'utf8' },
).trim();

if (!/^[a-f0-9]{64}$/.test(keyHex)) {
  throw new Error('Credential encryption key unavailable');
}

const key = Buffer.from(keyHex, 'hex');

const chatgpt = createChatGPT({
  appName: 'AI OS',
  appId: 'ai-os-v2',

  redirectPort: 0,
  sendHostId: true,

  storageDir: join(
    homedir(),
    '.config/ai-os-v2/siwc',
  ),

  credentialEncryption: {
    id: 'ai-os-linux-keyring-v1',

    isAvailable: () => true,

    encrypt(plaintext) {
      const nonce = randomBytes(12);

      const cipher = createCipheriv(
        'aes-256-gcm',
        key,
        nonce,
      );

      const ciphertext = Buffer.concat([
        cipher.update(plaintext, 'utf8'),
        cipher.final(),
      ]);

      return Buffer.concat([
        nonce,
        cipher.getAuthTag(),
        ciphertext,
      ]);
    },

    decrypt(value) {
      const data = Buffer.from(value);

      if (data.length < 28) {
        throw new Error('Invalid encrypted credential');
      }

      const decipher = createDecipheriv(
        'aes-256-gcm',
        key,
        data.subarray(0, 12),
      );

      decipher.setAuthTag(
        data.subarray(12, 28),
      );

      return Buffer.concat([
        decipher.update(data.subarray(28)),
        decipher.final(),
      ]).toString('utf8');
    },
  },

  openBrowser: async (url) => {
    const target = new URL(url);

    if (target.origin !== 'https://auth.openai.com') {
      throw new Error('Invalid sign-in destination');
    }

    await new Promise((resolve, reject) => {
      const browser = spawn(
        'xdg-open',
        [target.href],
        {
          detached: true,
          stdio: 'ignore',
        },
      );

      browser.once('error', reject);
      browser.once('spawn', () => {
        browser.unref();
        resolve();
      });
    });
  },
});

export { chatgpt };
