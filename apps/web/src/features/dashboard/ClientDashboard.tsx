import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Calendar, Search } from "lucide-react"
import { type FormEvent, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { apiFetch } from "../../lib/api"

interface ClientAppointment {
  id: string
  businessName: string
  businessSlug: string
  serviceName: string
  durationMinutes: number
  priceCents: number
  startsAt: string
  status: "CONFIRMED" | "CANCELLED" | "COMPLETED"
}

const STATUS_BADGE: Record<ClientAppointment["status"], string> = {
  CONFIRMED: "border border-[#7AC79A]/30 bg-[#7AC79A]/15 text-[#7AC79A]",
  CANCELLED: "border border-rose-400/25 bg-rose-400/10 text-rose-300",
  COMPLETED: "border border-teal-400/30 bg-teal-400/15 text-teal-200",
}

export function ClientDashboard() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [slugInput, setSlugInput] = useState("")

  const appointmentsQuery = useQuery({
    queryKey: ["my-appointments"],
    queryFn: () =>
      apiFetch<{ appointments: ClientAppointment[] }>("/appointments"),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/appointments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "CANCELLED" }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-appointments"] })
    },
  })

  function handleGoToBusiness(e: FormEvent) {
    e.preventDefault()
    const clean = slugInput.trim().toLowerCase()
    if (clean) {
      navigate(`/b/${clean}`)
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-[#F4FAF8]">
          Reservar un nuevo turno
        </h2>
        <p className="mt-1 text-sm text-[#9BB5B0]">
          Ingresá el identificador (slug) del negocio para ver sus horarios.
        </p>
        <form onSubmit={handleGoToBusiness} className="mt-4 flex gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#6E8E88]" />
            <input
              type="text"
              value={slugInput}
              onChange={(e) => setSlugInput(e.target.value)}
              placeholder="ej: peluqueria-centro"
              className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="mint-btn rounded-xl px-5 py-2.5 text-sm"
          >
            Ir a reservar
          </button>
        </form>
      </div>

      <div className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2">
          <Calendar className="h-5 w-5 text-[#7AC79A]" />
          <h2 className="text-lg font-semibold text-[#F4FAF8]">Mis Turnos</h2>
        </div>

        {appointmentsQuery.isLoading ? (
          <p className="text-sm text-[#9BB5B0]">Cargando turnos...</p>
        ) : !appointmentsQuery.data?.appointments.length ? (
          <p className="text-sm text-[#9BB5B0]">
            Todavía no tenés turnos reservados.
          </p>
        ) : (
          <div className="divide-y divide-[#183C37]">
            {appointmentsQuery.data.appointments.map((appt) => (
              <div
                key={appt.id}
                className="flex flex-wrap items-center justify-between gap-4 py-4"
              >
                <div>
                  <Link
                    to={`/b/${appt.businessSlug}`}
                    className="font-semibold text-[#F4FAF8] hover:text-[#7AC79A]"
                  >
                    {appt.businessName}
                  </Link>
                  <p className="text-sm text-[#9BB5B0]">
                    {appt.serviceName} · {appt.durationMinutes} min · $
                    {(appt.priceCents / 100).toFixed(2)}
                  </p>
                  <p className="text-xs text-[#6E8E88]">
                    {new Date(appt.startsAt).toLocaleString("es-AR")}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[appt.status]}`}
                  >
                    {appt.status}
                  </span>
                  {appt.status === "CONFIRMED" && (
                    <button
                      type="button"
                      disabled={cancelMutation.isPending}
                      onClick={() => cancelMutation.mutate(appt.id)}
                      className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-400/20"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
