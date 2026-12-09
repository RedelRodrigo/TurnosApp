import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, ShieldCheck, X } from "lucide-react"
import { useState } from "react"
import { ApiError, apiFetch } from "../../lib/api"

interface AdminBusinessRequest {
  id: string
  name: string
  slug: string
  timezone: string
  notes: string | null
  status: "PENDING" | "APPROVED" | "REJECTED"
  createdAt: string
  requesterName: string
  requesterEmail: string
}

const STATUS_BADGE: Record<AdminBusinessRequest["status"], string> = {
  PENDING: "border border-amber-400/30 bg-amber-400/10 text-amber-300",
  APPROVED: "border border-[#7AC79A]/30 bg-[#7AC79A]/15 text-[#7AC79A]",
  REJECTED: "border border-rose-400/25 bg-rose-400/10 text-rose-300",
}

export function AdminDashboard() {
  const qc = useQueryClient()
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const requestsQuery = useQuery({
    queryKey: ["admin-business-requests"],
    queryFn: () =>
      apiFetch<{ requests: AdminBusinessRequest[] }>(
        "/admin/business-requests",
      ),
  })

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/admin/business-requests/${id}/approve`, { method: "POST" }),
    onSuccess: () => {
      setErrorMsg(null)
      qc.invalidateQueries({ queryKey: ["admin-business-requests"] })
      qc.invalidateQueries({ queryKey: ["my-businesses"] })
    },
    onError: (err) =>
      setErrorMsg(err instanceof ApiError ? err.message : "Error al aprobar"),
  })

  const rejectMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/admin/business-requests/${id}/reject`, { method: "POST" }),
    onSuccess: () => {
      setErrorMsg(null)
      qc.invalidateQueries({ queryKey: ["admin-business-requests"] })
    },
    onError: (err) =>
      setErrorMsg(err instanceof ApiError ? err.message : "Error al rechazar"),
  })

  return (
    <div className="glass-panel rounded-2xl p-6">
      <div className="mb-4 flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[#7AC79A]" />
        <h2 className="text-lg font-semibold text-[#F4FAF8]">
          Solicitudes de alta de empresas
        </h2>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {requestsQuery.isLoading ? (
        <p className="text-sm text-[#9BB5B0]">Cargando solicitudes...</p>
      ) : !requestsQuery.data?.requests.length ? (
        <p className="text-sm text-[#9BB5B0]">
          No hay solicitudes registradas todavía.
        </p>
      ) : (
        <div className="divide-y divide-[#183C37]">
          {requestsQuery.data.requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-4 py-4"
            >
              <div>
                <p className="font-semibold text-[#F4FAF8]">
                  {req.name}{" "}
                  <span className="text-xs font-normal text-[#9BB5B0]">
                    (/b/{req.slug})
                  </span>
                </p>
                <p className="text-xs text-[#9BB5B0]">
                  Solicitante: {req.requesterName} ({req.requesterEmail})
                </p>
                {req.notes && (
                  <p className="mt-1 text-xs text-[#D7ECE6]">
                    Detalle: {req.notes}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[req.status]}`}
                >
                  {req.status}
                </span>

                {req.status === "PENDING" && (
                  <>
                    <button
                      type="button"
                      disabled={approveMutation.isPending}
                      onClick={() => approveMutation.mutate(req.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#7AC79A] px-3 py-1.5 text-xs font-semibold text-[#071A19] hover:bg-[#8CD4AA]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Aprobar
                    </button>
                    <button
                      type="button"
                      disabled={rejectMutation.isPending}
                      onClick={() => rejectMutation.mutate(req.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-400/20"
                    >
                      <X className="h-3.5 w-3.5" />
                      Rechazar
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
