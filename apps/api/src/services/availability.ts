export interface ScheduleWindow {
  staffId: string | null
  dayOfWeek: number
  startTime: string // "HH:MM" or "HH:MM:SS"
  endTime: string
}

export interface BookedInterval {
  staffId: string
  startsAt: Date
  endsAt: Date
}

export interface AvailableSlot {
  staffId: string
  startsAt: string
  endsAt: string
}

function getZonedParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })

  const parts = formatter.formatToParts(date)
  const map: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value
    }
  }

  const hour = map.hour === "24" ? 0 : Number(map.hour)
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  }
}

export function zonedDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string,
): Date {
  const [yStr, mStr, dStr] = dateStr.split("-")
  const [hhStr, mmStr] = timeStr.split(":")
  const targetUtcMs = Date.UTC(
    Number(yStr),
    Number(mStr) - 1,
    Number(dStr),
    Number(hhStr),
    Number(mmStr),
    0,
  )

  let guess = new Date(targetUtcMs)
  for (let i = 0; i < 2; i++) {
    const zoned = getZonedParts(guess, timeZone)
    const zonedAsUtcMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
    )
    const diff = targetUtcMs - zonedAsUtcMs
    if (diff === 0) break
    guess = new Date(guess.getTime() + diff)
  }

  return guess
}

export function getDayOfWeekForDate(dateStr: string): number {
  const [yStr, mStr, dStr] = dateStr.split("-")
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)))
  return dt.getUTCDay()
}

export function computeAvailableSlots(params: {
  date: string
  timeZone: string
  durationMinutes: number
  staffIds: string[]
  schedules: ScheduleWindow[]
  booked: BookedInterval[]
  stepMinutes?: number
}): AvailableSlot[] {
  const {
    date,
    timeZone,
    durationMinutes,
    staffIds,
    schedules,
    booked,
    stepMinutes = durationMinutes,
  } = params

  const dayOfWeek = getDayOfWeekForDate(date)
  const durationMs = durationMinutes * 60_000
  const stepMs = stepMinutes * 60_000
  const slots: AvailableSlot[] = []

  const businessDaySchedules = schedules.filter(
    (s) => s.dayOfWeek === dayOfWeek && s.staffId === null,
  )

  for (const staffId of staffIds) {
    const staffSpecific = schedules.filter(
      (s) => s.dayOfWeek === dayOfWeek && s.staffId === staffId,
    )
    const applicableSchedules =
      staffSpecific.length > 0 ? staffSpecific : businessDaySchedules

    const staffBooked = booked.filter((b) => b.staffId === staffId)

    for (const window of applicableSchedules) {
      const windowStart = zonedDateTimeToUtc(
        date,
        window.startTime.slice(0, 5),
        timeZone,
      )
      const windowEnd = zonedDateTimeToUtc(
        date,
        window.endTime.slice(0, 5),
        timeZone,
      )

      let cursor = windowStart.getTime()
      const limit = windowEnd.getTime()

      while (cursor + durationMs <= limit) {
        const slotStart = cursor
        const slotEnd = cursor + durationMs

        const overlaps = staffBooked.some(
          (b) =>
            b.startsAt.getTime() < slotEnd && b.endsAt.getTime() > slotStart,
        )

        if (!overlaps) {
          slots.push({
            staffId,
            startsAt: new Date(slotStart).toISOString(),
            endsAt: new Date(slotEnd).toISOString(),
          })
        }

        cursor += stepMs
      }
    }
  }

  return slots
}
