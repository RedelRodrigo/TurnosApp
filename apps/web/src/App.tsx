import { useQuery } from "@tanstack/react-query"
import { CalendarCheck2, LogOut, Search, Sparkles } from "lucide-react"
import { type FormEvent, useState } from "react"
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom"
import { LoginPage, RegisterPage } from "./features/auth/AuthPages"
import { useLogout, useMe } from "./features/auth/useAuth"
import { BookingPage } from "./features/booking/BookingPage"
import { AdminDashboard } from "./features/dashboard/AdminDashboard"
import {
  BusinessDashboard,
  type UserBusiness,
} from "./features/dashboard/BusinessDashboard"
import { ClientDashboard } from "./features/dashboard/ClientDashboard"
import { apiFetch } from "./lib/api"

function BackgroundAura() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#051413]"
    >
      {/* Degradado ambiental principal */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 85% 70% at 85% 20%, rgba(28, 107, 94, 0.42), transparent 65%), radial-gradient(ellipse 70% 60% at 10% 85%, rgba(19, 79, 70, 0.38), transparent 60%)",
        }}
      />

      {/* Formas orgánicas difuminadas detrás del contenido */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 800"
        fill="none"
        className="absolute -right-28 top-10 h-[720px] w-[960px] opacity-55 blur-2xl"
      >
        <path
          d="M780 60C960 20 1120 130 1160 310C1200 490 1060 690 860 730C660 770 430 670 390 480C350 290 600 100 780 60Z"
          fill="url(#blob1)"
        />
        <path
          d="M620 210C760 150 930 230 980 380C1030 530 910 680 730 700C550 720 420 570 440 420C460 270 480 270 620 210Z"
          fill="url(#blob2)"
        />
        <defs>
          <linearGradient id="blob1" x1="390" y1="60" x2="1160" y2="730">
            <stop offset="0%" stopColor="#1A5F54" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#7AC79A" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id="blob2" x1="440" y1="180" x2="980" y2="700">
            <stop offset="0%" stopColor="#2A8575" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0D2F2B" stopOpacity="0.2" />
          </linearGradient>
        </defs>
      </svg>

      {/* Destello secundario inferior izquierdo */}
      <div className="absolute -bottom-32 -left-24 h-[420px] w-[420px] rounded-full bg-[#247668]/25 blur-3xl" />
    </div>
  )
}

function HomePage() {
  const navigate = useNavigate()
  const { data: me, isLoading } = useMe()
  const [mode, setMode] = useState<"client" | "business" | "admin">("client")
  const [slugInput, setSlugInput] = useState("")

  const businessesQuery = useQuery({
    queryKey: ["my-businesses"],
    queryFn: () => apiFetch<{ businesses: UserBusiness[] }>("/businesses"),
    enabled: Boolean(me),
  })

  if (isLoading) {
    return (
      <div className="py-12 text-center text-[#9BB5B0]">
        Verificando sesión...
      </div>
    )
  }

  if (!me) {
    function handleQuickSearch(e: FormEvent) {
      e.preventDefault()
      const clean = slugInput.trim().toLowerCase()
      if (clean) {
        navigate(`/b/${clean}`)
      }
    }

    return (
      <div className="mx-auto max-w-4xl py-12 sm:py-20">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#2D6B60]/70 bg-[#0D2A27]/90 px-4 py-1.5 text-xs font-semibold tracking-wider text-[#86D3A5] shadow-lg shadow-black/20">
          <Sparkles className="h-3.5 w-3.5" />
          RESERVAS ONLINE 24/7
        </div>

        <h1 className="mt-7 text-5xl font-extrabold leading-[1.06] tracking-tight text-[#F4FAF8] sm:text-6xl lg:text-[4.25rem]">
          Gestiona tus turnos sin esfuerzo, en segundos
        </h1>

        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[#9EC0B9] sm:text-xl">
          La plataforma moderna para reservar y coordinar citas de forma
          intuitiva, fluida y segura.
        </p>

        <form
          onSubmit={handleQuickSearch}
          className="glass-panel mt-10 rounded-2xl p-4 sm:p-5"
        >
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#86D3A5]">
            Buscar negocio por identificador (slug)
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#749B93]" />
              <input
                type="text"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                placeholder="ej: peluqueria-centro"
                className="glass-input w-full rounded-xl py-3 pl-10 pr-4 text-sm"
              />
            </div>
            <button
              type="submit"
              className="mint-btn rounded-xl px-6 py-3 text-sm"
            >
              Buscar Disponibilidad
            </button>
          </div>
        </form>

        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Link
            to="/register"
            className="mint-btn rounded-xl px-6 py-3 text-sm"
          >
            Crear cuenta gratis
          </Link>
          <Link
            to="/login"
            className="rounded-xl border border-[#2B665C]/70 bg-[#0C2624]/80 px-6 py-3 text-sm font-semibold text-[#E2F3EE] transition hover:border-[#7AC79A]/60 hover:bg-[#123633]"
          >
            Ya tengo cuenta
          </Link>
        </div>
      </div>
    )
  }

  const businesses = businessesQuery.data?.businesses ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[#F4FAF8]">
            Hola, {me.fullName}
          </h1>
          <p className="text-sm text-[#9EC0B9]">
            Elegí tu vista de trabajo o consultá tus reservas.
          </p>
        </div>

        <div className="glass-panel inline-flex rounded-xl p-1">
          <button
            type="button"
            onClick={() => setMode("client")}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              mode === "client"
                ? "mint-btn"
                : "text-[#9EC0B9] hover:text-[#F4FAF8]"
            }`}
          >
            Mis Turnos
          </button>
          <button
            type="button"
            onClick={() => setMode("business")}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              mode === "business"
                ? "mint-btn"
                : "text-[#9EC0B9] hover:text-[#F4FAF8]"
            }`}
          >
            Panel Negocio ({businesses.length})
          </button>
          {me.isAdmin && (
            <button
              type="button"
              onClick={() => setMode("admin")}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                mode === "admin"
                  ? "mint-btn"
                  : "text-[#9EC0B9] hover:text-[#F4FAF8]"
              }`}
            >
              Admin
            </button>
          )}
        </div>
      </div>

      {mode === "client" ? (
        <ClientDashboard />
      ) : mode === "admin" && me.isAdmin ? (
        <AdminDashboard />
      ) : (
        <BusinessDashboard businesses={businesses} />
      )}
    </div>
  )
}

function Navbar() {
  const { data: me } = useMe()
  const logout = useLogout()

  return (
    <header className="sticky top-0 z-20 border-b border-[#1D4842]/80 bg-[#061817]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-[#F4FAF8]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2C6B60] bg-[#0F312D] text-[#86D3A5]">
            <CalendarCheck2 className="h-5 w-5" />
          </span>
          Turnos
        </Link>

        <nav className="flex items-center gap-3">
          {me ? (
            <>
              {me.isAdmin && (
                <span className="rounded-full border border-[#7AC79A]/40 bg-[#7AC79A]/15 px-3 py-1 text-xs font-semibold text-[#86D3A5]">
                  Admin
                </span>
              )}
              <span className="hidden text-sm text-[#9EC0B9] sm:inline">
                {me.email}
              </span>
              <Link
                to="/"
                className="mint-btn rounded-xl px-4 py-2 text-xs sm:text-sm"
              >
                Mi Panel
              </Link>
              <button
                type="button"
                onClick={() => logout.mutate()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B665C] bg-[#0D2825] px-3.5 py-2 text-xs font-semibold text-[#E2F3EE] transition hover:bg-[#133834]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Salir
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-[#D7ECE6] transition hover:text-[#86D3A5]"
              >
                Ingresar
              </Link>
              <Link
                to="/register"
                className="mint-btn rounded-xl px-4 py-2 text-sm"
              >
                Agendar Turno
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <div className="relative min-h-screen text-[#F4FAF8]">
        <BackgroundAura />
        <Navbar />
        <main className="mx-auto max-w-5xl px-4 py-8">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/b/:slug" element={<BookingPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
