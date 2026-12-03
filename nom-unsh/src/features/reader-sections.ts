// An authored chapter may also contain Markdown headings or numbered chapter headings.
export function readingSections(title: string, manuscript: string) {
  const sections: { title: string; text: string }[] = [];
  let heading = title;
  let lines: string[] = [];
  const flush = () => {
    const text = lines.join('\n').trim();
    if (text) sections.push({ title: heading, text });
    lines = [];
  };
  for (const line of manuscript.split(/\r?\n/)) {
    const trimmed = line.trim();
    const markdown = /^#{1,2}\s+(.+)$/.exec(trimmed);
    if (markdown || /^(?:chapter\s+\d+|бүлэг\s+\d+|\d+[-\s]*(?:р|дугаар|дүгээр)\s+бүлэг)(?:[.:–—]\s*.*)?$/iu.test(trimmed)) {
      flush();
      heading = markdown?.[1] ?? trimmed;
    } else {
      lines.push(line);
    }
  }
  flush();
  if (!sections.length) sections.push({ title: heading, text: '' });
  return sections;
}

// Each section occupies an equal slice of the stored reading percentage.
export function sectionStart(index: number, count: number) {
  return 100 * index / count;
}
