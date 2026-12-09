import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Calendar, CheckCircle2, Clock, User } from "lucide-react"
import { useState } from "react"
import { Link, useParams } from "react-router-dom"
import { ApiError, apiFetch } from "../../lib/api"
import { useMe } from "../auth/useAuth"

interface PublicBusinessResponse {
  business: { id: string; name: string; slug: string; timezone: string }
  services: Array<{
    id: string
    name: string
    durationMinutes: number
    priceCents: number
  }>
  staff: Array<{ id: string; role: string; fullName: string }>
}

interface AvailabilitySlot {
  staffId: string
  startsAt: string
  endsAt: string
}

function todayLocalDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

const fieldClass = "glass-input mt-1.5 w-full rounded-xl px-3 py-2 text-sm"

export function BookingPage() {
  const { slug } = useParams<{ slug: string }>()
  const { data: me } = useMe()
  const qc = useQueryClient()

  const [selectedServiceId, setSelectedServiceId] = useState("")
  const [selectedStaffId, setSelectedStaffId] = useState("")
  const [date, setDate] = useState(todayLocalDate())
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error"
    text: string
  } | null>(null)

  const businessQuery = useQuery({
    queryKey: ["public-business", slug],
    queryFn: () =>
      apiFetch<PublicBusinessResponse>(`/businesses/${slug}/public`),
    enabled: Boolean(slug),
  })

  const effectiveServiceId =
    selectedServiceId || businessQuery.data?.services[0]?.id || ""

  const availabilityQuery = useQuery({
    queryKey: ["availability", slug, effectiveServiceId, date, selectedStaffId],
    queryFn: () => {
      const params = new URLSearchParams({
        serviceId: effectiveServiceId,
        date,
      })
      if (selectedStaffId) {
        params.set("staffId", selectedStaffId)
      }
      return apiFetch<{ slots: AvailabilitySlot[] }>(
        `/businesses/${slug}/availability?${params.toString()}`,
      )
    },
    enabled: Boolean(slug && effectiveServiceId && date),
  })

  const bookMutation = useMutation({
    mutationFn: (slot: AvailabilitySlot) =>
      apiFetch("/appointments", {
        method: "POST",
        body: JSON.stringify({
          businessId: businessQuery.data?.business.id,
          serviceId: effectiveServiceId,
          staffId: slot.staffId,
          startsAt: slot.startsAt,
        }),
      }),
    onSuccess: () => {
      setFeedback({
        type: "ok",
        text: "¡Turno confirmado! Podés verlo en tu panel de Mis Turnos.",
      })
      qc.invalidateQueries({ queryKey: ["availability"] })
      qc.invalidateQueries({ queryKey: ["my-appointments"] })
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "No se pudo reservar el turno",
      })
      qc.invalidateQueries({ queryKey: ["availability"] })
    },
  })

  if (businessQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl py-12 text-center text-[#9BB5B0]">
        Cargando negocio...
      </div>
    )
  }

  if (businessQuery.isError || !businessQuery.data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-400/30 bg-rose-400/10 p-8 text-center text-rose-200">
        No encontramos el negocio solicitado.
      </div>
    )
  }

  const { business, services, staff } = businessQuery.data
  const staffMap = new Map(staff.map((s) => [s.id, s.fullName]))

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="glass-panel rounded-2xl p-6">
        <span className="inline-flex items-center rounded-full border border-[#1F4B45] bg-[#11312E] px-3 py-1 text-xs font-medium text-[#7AC79A]">
          RESERVA ONLINE
        </span>
        <h1 className="mt-3 text-2xl font-bold text-[#F4FAF8]">
          {business.name}
        </h1>
        <p className="mt-1 text-sm text-[#9BB5B0]">
          Zona horaria: {business.timezone}
        </p>
      </div>

      {!me && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
          Para confirmar un turno necesitás{" "}
          <Link
            to={`/login?redirect=${encodeURIComponent(`/b/${business.slug}`)}`}
            className="font-semibold text-[#7AC79A] underline"
          >
            iniciar sesión
          </Link>{" "}
          o{" "}
          <Link
            to={`/register?redirect=${encodeURIComponent(`/b/${business.slug}`)}`}
            className="font-semibold text-[#7AC79A] underline"
          >
            crear una cuenta
          </Link>
          .
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-4 text-sm ${
            feedback.type === "ok"
              ? "border-[#7AC79A]/30 bg-[#7AC79A]/15 text-[#9EE2B9]"
              : "border-rose-400/30 bg-rose-400/10 text-rose-200"
          }`}
        >
          {feedback.type === "ok" && <CheckCircle2 className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="glass-panel grid gap-4 rounded-2xl p-6 md:grid-cols-3">
        <div>
          <label
            htmlFor="book-service"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Servicio
          </label>
          <select
            id="book-service"
            value={effectiveServiceId}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            className={fieldClass}
          >
            {services.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.name} ({svc.durationMinutes} min · $
                {(svc.priceCents / 100).toFixed(2)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="book-staff"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Profesional
          </label>
          <select
            id="book-staff"
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className={fieldClass}
          >
            <option value="">Cualquier profesional</option>
            {staff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="book-date"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Fecha
          </label>
          <input
            id="book-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={fieldClass}
          />
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2 text-[#F4FAF8]">
          <Calendar className="h-5 w-5 text-[#7AC79A]" />
          <h2 className="text-lg font-semibold">Horarios disponibles</h2>
        </div>

        {availabilityQuery.isLoading ? (
          <p className="text-sm text-[#9BB5B0]">Buscando disponibilidad...</p>
        ) : !availabilityQuery.data?.slots.length ? (
          <p className="text-sm text-[#9BB5B0]">
            No hay horarios disponibles para la fecha seleccionada.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {availabilityQuery.data.slots.map((slot) => {
              const timeLabel = new Intl.DateTimeFormat("es-AR", {
                timeZone: business.timezone,
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              }).format(new Date(slot.startsAt))

              return (
                <button
                  key={`${slot.staffId}-${slot.startsAt}`}
                  type="button"
                  disabled={!me || bookMutation.isPending}
                  onClick={() => bookMutation.mutate(slot)}
                  className="flex flex-col items-start rounded-xl border border-[#1F4B45] bg-[#081C1B] p-3.5 text-left transition hover:border-[#7AC79A] hover:bg-[#11312E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="flex items-center gap-1.5 text-base font-semibold text-[#F4FAF8]">
                    <Clock className="h-4 w-4 text-[#7AC79A]" />
                    {timeLabel}
                  </span>
                  <span className="mt-1 flex items-center gap-1 text-xs text-[#9BB5B0]">
                    <User className="h-3.5 w-3.5" />
                    {staffMap.get(slot.staffId) ?? "Profesional"}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
