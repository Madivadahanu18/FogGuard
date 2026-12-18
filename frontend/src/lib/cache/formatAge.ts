export function formatRelativeAge(
  fetchedAt: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!fetchedAt) {
    return 'updated time unknown';
  }
  const timestamp = Date.parse(fetchedAt);
  if (Number.isNaN(timestamp)) {
    return 'updated time unknown';
  }
  const diffSeconds = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSeconds < 60) {
    return 'updated <1 min ago';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `updated ${diffMinutes} min ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `updated ${diffHours} hr ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `updated ${diffDays} d ago`;
}
