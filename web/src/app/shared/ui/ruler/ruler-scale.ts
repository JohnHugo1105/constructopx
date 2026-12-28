/** A share of the scale in percent, kept inside the bar. Rounded, so two parts that meet never leave a hairline between them. */
export function shareOf(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.round(Math.min(100, Math.max(0, (value / max) * 100)) * 1000) / 1000;
}

/** Round steps (1, 2 or 5 times a power of ten) that put between 25 and 60 marks on the scale. */
function stepFor(max: number): number {
  const raw = max / 60;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((times) => times * power).find((step) => step >= raw)!;
}

/** The marks of a ruler as one SVG path on a 1000 wide canvas: every fifth is taller, every tenth taller still. */
export function tickPath(max: number): string {
  if (max <= 0) return '';
  const step = stepFor(max);
  const marks: string[] = [];
  for (let index = 0; index * step <= max; index++) {
    const height = index % 10 === 0 ? 11 : index % 5 === 0 ? 8 : 5;
    marks.push(`M${((index * step * 1000) / max).toFixed(1)} 0V${height}`);
  }
  return marks.join('');
}

/**
 * The columns that keep the names under their marks whatever the figures are: the first name ends at its mark, the ones in the middle
 * start at theirs, and one at the far end closes the row. Names push each other aside instead of overlapping or leaving the ruler.
 */
export function nameColumns(positions: readonly number[]): string {
  const columns: string[] = [];
  let from = 0;
  positions.forEach((position, index) => {
    const last = index === positions.length - 1;
    if (last && position > 99) {
      if (positions.length < 3) columns.push('minmax(0, 1fr)');
      columns.push('max-content');
    } else if (index === 0 && !last) {
      columns.push(`minmax(max-content, ${position}%)`);
    } else {
      columns.push(`minmax(0, ${position - from}%)`, 'minmax(max-content, 1fr)');
    }
    from = position;
  });
  return columns.join(' ');
}
