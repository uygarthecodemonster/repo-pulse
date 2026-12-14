import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { defaultConfig } from './schema.js';
import { CONFIG_VIEW_KEY, configView, offView, readConfigView, writeConfigView } from './view.js';

const NOW = new Date('2026-03-02T09:00:00Z');

describe('the configuration view in the cache', () => {
  it('reads back what the server wrote', () => {
    const db = openDatabase(':memory:');
    const config = defaultConfig();
    config.coppicer = { url: 'http://127.0.0.1:3000', home: '/home/rowan/.coppicer' };
    config.neglect = { quietDays: 30, projects: ['tidewater/harbor-api=14'] };
    writeConfigView(db, configView(config), NOW);
    expect(readConfigView(db)).toEqual({
      coppicer: { url: 'http://127.0.0.1:3000', home: '/home/rowan/.coppicer' },
      neglect: { quietDays: 30, projects: ['tidewater/harbor-api=14'] },
    });
    db.close();
  });

  it("reads back an address on the scheme's own port", () => {
    const db = openDatabase(':memory:');
    const config = defaultConfig();
    config.coppicer.url = 'http://127.0.0.1:80';
    writeConfigView(db, configView(config), NOW);
    expect(readConfigView(db).coppicer.url).toBe('http://127.0.0.1:80');
    db.close();
  });

  it('holds nothing but these settings', () => {
    const view = configView(defaultConfig());
    expect(Object.keys(view)).toEqual(['coppicer', 'neglect']);
    expect(Object.keys(view.coppicer)).toEqual(['url', 'home']);
  });

  it('means Coppicer off and neglect by default when the server left none', () => {
    const db = openDatabase(':memory:');
    expect(readConfigView(db)).toEqual({
      coppicer: { url: '', home: '' },
      neglect: { quietDays: 21, projects: [] },
    });
    expect(readConfigView(db)).toEqual(offView());
    db.close();
  });

  it('trusts nothing else in its place', () => {
    const db = openDatabase(':memory:');
    const good = configView(defaultConfig());
    for (const bad of [
      'off',
      { ...good, extra: true },
      { ...good, coppicer: { url: 'http://coppicer.example:3000', home: '' } },
      { ...good, coppicer: { url: 'http://127.0.0.1:3000/api', home: '' } },
      { ...good, coppicer: { url: 'http://127.0.0.1', home: '' } },
      { ...good, neglect: { quietDays: 400, projects: [] } },
      { ...good, neglect: { quietDays: 21, projects: ['atlas-cli=14'] } },
    ]) {
      writeSyncState(db, CONFIG_VIEW_KEY, bad, NOW);
      expect(readConfigView(db)).toEqual(offView());
    }
    db.close();
  });

  it('reads a view left under the settings’ old name as off, until the server writes it again', () => {
    const db = openDatabase(':memory:');
    const { neglect } = configView(defaultConfig());
    writeSyncState(
      db,
      CONFIG_VIEW_KEY,
      { conductor: { url: 'http://127.0.0.1:3000', home: '' }, neglect },
      NOW,
    );
    expect(readConfigView(db)).toEqual(offView());
    db.close();
  });
});
