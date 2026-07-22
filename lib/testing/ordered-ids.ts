export function toggleOrderedId(
  ids: string[],
  id: string,
  selected: boolean
): string[] {
  if (!selected) return ids.filter((candidate) => candidate !== id);
  return ids.includes(id) ? ids : [...ids, id];
}

export function moveOrderedId(
  ids: string[],
  id: string,
  toIndex: number
): string[] {
  const fromIndex = ids.indexOf(id);
  if (fromIndex === -1 || ids.length < 2) return ids;
  const target = Math.max(0, Math.min(toIndex, ids.length - 1));
  if (target === fromIndex) return ids;
  const next = [...ids];
  next.splice(fromIndex, 1);
  next.splice(target, 0, id);
  return next;
}
