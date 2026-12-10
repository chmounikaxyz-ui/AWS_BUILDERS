import { getDb } from '@/lib/db'

export async function recordDailyStreakActivity(userId: string) {
  const db = await getDb()
  const row = await db.get<{ streak_weeks: number; active_days: string }>(
    'SELECT streak_weeks, active_days FROM users WHERE id = ?',
    userId,
  )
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
  const nextWeeks = activeDays.length >= 4 ? Math.max(Number(row.streak_weeks ?? 0), 2) : Math.max(Number(row.streak_weeks ?? 0), 1)
  await db.run(
    'UPDATE users SET active_days = ?, streak_weeks = ? WHERE id = ?',
    JSON.stringify(activeDays),
    nextWeeks,
    userId,
  )
}
