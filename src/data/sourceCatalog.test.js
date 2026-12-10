import { describe, expect, it } from 'vitest';
import { getSourceRecord, sourceCatalog } from './sourceCatalog.js';

describe('new data discovery sources', () => {
  it('registers the candidate sources without marking them as connected', () => {
    const ids = [
      'ghsl-ucdb',
      'ghsl-obat',
      'microsoft-building-density-height',
      'global-building-atlas',
      'nasa-black-marble',
      'global-canopy-height',
      'global-flood-database',
    ];
    for (const id of ids) {
      expect(getSourceRecord(id)).toMatchObject({ integration: 'catalog' });
      expect(getSourceRecord(id).url).toMatch(/^https?:/);
    }
    expect(Object.keys(sourceCatalog)).toEqual(expect.arrayContaining(ids));
  });

  it('documents mixed licensing and proxy-data limits for decision-sensitive sources', () => {
    expect(getSourceRecord('global-building-atlas').license).toMatch(/CC BY-NC/);
    expect(getSourceRecord('nasa-black-marble').caveat).toMatch(/not a direct measure/);
    expect(getSourceRecord('global-flood-database').caveat).toMatch(/not a current forecast/);
  });
});
