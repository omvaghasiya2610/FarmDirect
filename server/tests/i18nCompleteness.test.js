import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientSrcDir = path.resolve(__dirname, '../../client/src');

function flattenLocale(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) => {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return flattenLocale(value, nextKey);
    }
    return [[nextKey, value]];
  });
}

describe('Multilingual Locale Parity (en, gu, hi)', () => {
  it('keeps identical non-empty key trees across English, Gujarati, and Hindi', async () => {
    const [{ default: en }, { default: gu }, { default: hi }] = await Promise.all([
      import(path.join(clientSrcDir, 'i18n/locales/en.js')),
      import(path.join(clientSrcDir, 'i18n/locales/gu.js')),
      import(path.join(clientSrcDir, 'i18n/locales/hi.js')),
    ]);

    const enMap = new Map(flattenLocale(en));
    const guMap = new Map(flattenLocale(gu));
    const hiMap = new Map(flattenLocale(hi));

    assert.equal(guMap.size, enMap.size, 'Gujarati key count must match English');
    assert.equal(hiMap.size, enMap.size, 'Hindi key count must match English');

    for (const key of enMap.keys()) {
      assert.equal(typeof guMap.get(key), 'string', `Missing Gujarati key: ${key}`);
      assert.ok(guMap.get(key).trim().length > 0, `Empty Gujarati key: ${key}`);
      assert.equal(typeof hiMap.get(key), 'string', `Missing Hindi key: ${key}`);
      assert.ok(hiMap.get(key).trim().length > 0, `Empty Hindi key: ${key}`);
    }
  });

  it('resolves every static t() key used in client components across all three languages', async () => {
    const [{ default: en }, { default: gu }, { default: hi }] = await Promise.all([
      import(path.join(clientSrcDir, 'i18n/locales/en.js')),
      import(path.join(clientSrcDir, 'i18n/locales/gu.js')),
      import(path.join(clientSrcDir, 'i18n/locales/hi.js')),
    ]);

    const enMap = new Map(flattenLocale(en));
    const guMap = new Map(flattenLocale(gu));
    const hiMap = new Map(flattenLocale(hi));

    const sourceFiles = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (full.endsWith('.js') || full.endsWith('.jsx')) sourceFiles.push(full);
      }
    };
    walk(clientSrcDir);

    const staticKeyRegex = /\b(?:i18n\.)?t\(\s*['"]([a-zA-Z0-9_.]+)['"]/g;
    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      let match;
      while ((match = staticKeyRegex.exec(content)) !== null) {
        const key = match[1];
        assert.ok(enMap.has(key), `Missing en key "${key}" referenced in ${file}`);
        assert.ok(guMap.has(key), `Missing gu key "${key}" referenced in ${file}`);
        assert.ok(hiMap.has(key), `Missing hi key "${key}" referenced in ${file}`);
      }
    }
  });
});
