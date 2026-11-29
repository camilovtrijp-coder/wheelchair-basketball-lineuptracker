function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lineup-tracker'
  );
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** `<teamnaam-slug>-seizoen-JJJJMMDD.json`, bv. `roba-seizoen-20261129.json`. */
export function seasonExportFilename(teamName: string, now: Date = new Date()): string {
  return `${slugify(teamName)}-seizoen-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.json`;
}
