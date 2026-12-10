export function eventStartTimestamp(dateTime: string, timeZone: string) {
  const [datePart, timePart] = dateTime.split('T')
  const [year, month, day] = datePart.split('-').map(Number)
  const [hour, minute] = timePart.slice(0, 5).split(':').map(Number)
  const desiredLocalTime = Date.UTC(year, month - 1, day, hour, minute)
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  let timestamp = desiredLocalTime

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]))
    const representedLocalTime = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    )
    const adjustment = desiredLocalTime - representedLocalTime
    timestamp += adjustment
    if (adjustment === 0) break
  }

  return timestamp
}

export function formatActivityDate(dateTime: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: '2-digit',
  }).formatToParts(new Date(eventStartTimestamp(dateTime, timeZone)))
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))

  return { day: values.day, month: values.month.toUpperCase() }
}

export function formatActivityTime(dateTime: string, timeZone: string) {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(eventStartTimestamp(dateTime, timeZone)))
  if (timeZone === 'Asia/Kolkata' || timeZone === 'Asia/Calcutta') {
    return formatted.replace('GMT+5:30', 'IST')
  }
  return formatted
}
