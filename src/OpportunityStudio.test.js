import { describe, expect, it } from 'vitest';
import { parseSesCsv } from './OpportunityStudio.jsx';

describe('parseSesCsv', () => {
  it('reads a Turkish TÜİK header with a BOM and decimal commas', () => {
    const rows = parseSesCsv(
      '﻿İl;İlçe;SES Puan;Sınıf;A+;A;B\nAnkara;Çankaya;1,42;A;12,5;20,1;25\nAnkara;Keçiören;-0,21;C1;2;6;14\n',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ province: 'Ankara', district: 'Çankaya', score: 1.42, level: 'A', topClass: 'B' });
  });
  it('reads an English header', () => {
    expect(parseSesCsv('Province,District,Score\nAnkara,Yenimahalle,0.3\n')[0]).toMatchObject({
      district: 'Yenimahalle',
      score: 0.3,
    });
  });
});
