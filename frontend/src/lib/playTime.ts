/** [seconds] as a clock shows it: 4:07, or 1:04:07 from an hour on. */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = String(whole % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** [seconds] in words for totals, e.g. "3 h 12 min" or "45 min"; under a minute "< 1 min". */
export function formatTotal(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 1) return '< 1 min'
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`
}
