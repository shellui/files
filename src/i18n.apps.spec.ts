import { beforeAll, describe, expect, it } from 'vitest';
import i18n from '@/i18n';

describe('app storage usage plurals', () => {
  beforeAll(async () => {
    if (!i18n.isInitialized) {
      await new Promise((resolve) => {
        i18n.on('initialized', () => resolve(null));
      });
    }
  });

  it('uses English file/files for 1 and other counts', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('appStorageUsage', { size: '1.0 KiB', count: 1 })).toBe('1.0 KiB · 1 file');
    expect(i18n.t('appStorageUsage', { size: '2.0 KiB', count: 2 })).toBe('2.0 KiB · 2 files');
  });

  it('uses French fichier for 0 and 1, fichiers for 2 or more', async () => {
    await i18n.changeLanguage('fr');
    expect(i18n.t('appStorageUsage', { size: '0 B', count: 0 })).toBe('0 B · 0 fichier');
    expect(i18n.t('appStorageUsage', { size: '1.0 KiB', count: 1 })).toBe('1.0 KiB · 1 fichier');
    expect(i18n.t('appStorageUsage', { size: '2.0 KiB', count: 2 })).toBe('2.0 KiB · 2 fichiers');
    await i18n.changeLanguage('en');
  });
});
