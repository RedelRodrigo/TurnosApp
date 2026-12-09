import { describe, expect, it } from "bun:test"
import { computeAvailableSlots } from "../src/services/availability.js"

describe("Availability service", () => {
  it("computes free slots excluding overlapping confirmed appointments", () => {
    // 2026-12-14 is Monday (dayOfWeek = 1)
    const slots = computeAvailableSlots({
      date: "2026-12-14",
      timeZone: "America/Argentina/Buenos_Aires",
      durationMinutes: 60,
      staffIds: ["staff-1"],
      schedules: [
        {
          staffId: null,
          dayOfWeek: 1,
          startTime: "09:00",
          endTime: "12:00",
        },
      ],
      booked: [
        {
          staffId: "staff-1",
          // 10:00 - 11:00 ART (UTC-3 -> 13:00 - 14:00 UTC)
          startsAt: new Date("2026-12-14T13:00:00.000Z"),
          endsAt: new Date("2026-12-14T14:00:00.000Z"),
        },
      ],
    })

    expect(slots).toHaveLength(2)
    expect(slots[0]?.startsAt).toBe("2026-12-14T12:00:00.000Z")
    expect(slots[1]?.startsAt).toBe("2026-12-14T14:00:00.000Z")
  })

  it("prefers staff-specific schedule over business-wide schedule", () => {
    const slots = computeAvailableSlots({
      date: "2026-12-14",
      timeZone: "UTC",
      durationMinutes: 60,
      staffIds: ["staff-1"],
      schedules: [
        {
          staffId: null,
          dayOfWeek: 1,
          startTime: "09:00",
          endTime: "17:00",
        },
        {
          staffId: "staff-1",
          dayOfWeek: 1,
          startTime: "14:00",
          endTime: "16:00",
        },
      ],
      booked: [],
    })

    expect(slots).toHaveLength(2)
    expect(slots[0]?.startsAt).toBe("2026-12-14T14:00:00.000Z")
    expect(slots[1]?.startsAt).toBe("2026-12-14T15:00:00.000Z")
  })
})
