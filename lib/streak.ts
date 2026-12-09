import { getDb } from '@/lib/db'

export function recordDailyStreakActivity(userId: string) {
  const db = getDb()
  const row = db
    .prepare('SELECT streak_weeks, active_days FROM users WHERE id = ?')
    .get(userId) as { streak_weeks: number; active_days: string } | undefined
  if (!row) return

  const weekdayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const todayLetter = weekdayLetters[new Date().getDay()] ?? 'M'
  let activeDays: string[] = []
  try {
    const parsed = JSON.parse(row.active_days)
    if (Array.isArray(parsed)) activeDays = parsed.map(String)
  } catch {
    activeDays = []
  }
  if (!activeDays.includes(todayLetter)) {
    activeDays.push(todayLetter)
  }
  const nextWeeks = activeDays.length >= 4 ? Math.max(row.streak_weeks, 2) : Math.max(row.streak_weeks, 1)
  db.prepare('UPDATE users SET active_days = ?, streak_weeks = ? WHERE id = ?').run(
    JSON.stringify(activeDays),
    nextWeeks,
    userId,
  )
}
