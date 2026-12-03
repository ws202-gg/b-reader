export const maxImportBytes = 20 * 1024 * 1024;
export function importProblem(file: { name: string; size?: number }) {
  if (!/\.(pdf|epub)$/i.test(file.name)) return 'invalid' as const;
  if (file.size === 0) return 'emptyFile' as const;
  if (file.size !== undefined && file.size > maxImportBytes) return 'largeFile' as const;
  return null;
}
export function suggestedBookTitle(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim().slice(0, 200);
}
