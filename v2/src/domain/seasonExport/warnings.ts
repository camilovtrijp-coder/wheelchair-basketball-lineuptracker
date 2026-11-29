import type { DataQualityWarning } from '../trends/dataQuality';
import type { SeasonExportWarning } from './types';

function fmt(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/**
 * Zet een bestaande "Data quality"-melding (Trends) om naar een exportwaarschuwing:
 * de code blijft dezelfde, de tekst is altijd Nederlands (zoals de CSV).
 * Gebruik alleen voor meldingen van ÉÉN wedstrijd (`computeDataQualityWarnings`
 * met een selectie van één id).
 */
export function mapDataQualityWarning(w: DataQualityWarning): SeasonExportWarning {
  switch (w.code) {
    case 'quarter-without-segments':
      return { code: w.code, quarter: w.quarter, text: `Kwart ${w.quarter} heeft geen segment` };
    case 'playtime-below-total':
      return {
        code: w.code,
        seconds: w.seconds,
        expectedSeconds: w.expectedSeconds,
        text: `Speeltijd ${fmt(w.seconds)} van ${fmt(w.expectedSeconds)}`,
      };
    case 'zero-length-segments':
      return {
        code: w.code,
        count: w.count,
        text: `${w.count} segment${w.count === 1 ? '' : 'en'} van 0 seconden`,
      };
    case 'missing-turnovers':
      return { code: w.code, text: 'Geen turnovers vastgelegd in deze wedstrijd (oude data)' };
    case 'partial-segments-excluded':
      return {
        code: w.code,
        count: w.count,
        text: `${w.count} segment${w.count === 1 ? '' : 'en'} met een onbekende speler niet geëxporteerd`,
      };
  }
}
