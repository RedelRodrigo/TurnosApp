import { LoginSchema, RegisterSchema } from "@turnos/shared"
import { type FormEvent, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { ApiError } from "../../lib/api"
import { useLogin, useRegister } from "./useAuth"

const inputClass = "glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirect = searchParams.get("redirect") || "/"
  const login = useLogin()

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErrorMsg(null)

    const parsed = LoginSchema.safeParse({ email, password })
    if (!parsed.success) {
      setErrorMsg(
        parsed.error.issues[0]?.message ?? "Revisá los datos ingresados",
      )
      return
    }

    try {
      await login.mutateAsync(parsed.data)
      navigate(redirect)
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Error al iniciar sesión",
      )
    }
  }

  return (
    <div className="glass-panel mx-auto mt-10 max-w-md rounded-2xl p-8">
      <h1 className="text-2xl font-bold text-[#F4FAF8]">Iniciar sesión</h1>
      <p className="mt-1 text-sm text-[#9BB5B0]">
        Accedé para gestionar tus turnos o tu negocio.
      </p>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Email
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            placeholder="tu@email.com"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Contraseña
          </label>
          <input
            id="login-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={login.isPending}
          className="mint-btn w-full rounded-xl px-4 py-2.5 text-sm disabled:opacity-50"
        >
          {login.isPending ? "Ingresando..." : "Ingresar"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#9BB5B0]">
        ¿No tenés cuenta?{" "}
        <Link
          to={`/register?redirect=${encodeURIComponent(redirect)}`}
          className="font-semibold text-[#7AC79A] hover:text-[#96DAB2]"
        >
          Registrate
        </Link>
      </p>
    </div>
  )
}

export function RegisterPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirect = searchParams.get("redirect") || "/"
  const register = useRegister()

  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErrorMsg(null)

    const parsed = RegisterSchema.safeParse({
      fullName,
      email,
      phone,
      password,
    })
    if (!parsed.success) {
      setErrorMsg(
        parsed.error.issues[0]?.message ?? "Revisá los datos ingresados",
      )
      return
    }

    try {
      await register.mutateAsync(parsed.data)
      navigate(redirect)
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Error al registrarse",
      )
    }
  }

  return (
    <div className="glass-panel mx-auto mt-10 max-w-md rounded-2xl p-8">
      <h1 className="text-2xl font-bold text-[#F4FAF8]">Crear cuenta</h1>
      <p className="mt-1 text-sm text-[#9BB5B0]">
        Registrate como cliente. Luego podrás solicitar el alta de tu negocio si
        lo necesitás.
      </p>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="reg-name"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Nombre completo
          </label>
          <input
            id="reg-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={inputClass}
            placeholder="Ana Pérez"
          />
        </div>

        <div>
          <label
            htmlFor="reg-email"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Email
          </label>
          <input
            id="reg-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            placeholder="ana@email.com"
          />
        </div>

        <div>
          <label
            htmlFor="reg-phone"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Teléfono (opcional)
          </label>
          <input
            id="reg-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
            placeholder="+54 9 11 1234-5678"
          />
        </div>

        <div>
          <label
            htmlFor="reg-password"
            className="block text-sm font-medium text-[#D7ECE6]"
          >
            Contraseña (mínimo 8 caracteres)
          </label>
          <input
            id="reg-password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={register.isPending}
          className="mint-btn w-full rounded-xl px-4 py-2.5 text-sm disabled:opacity-50"
        >
          {register.isPending ? "Creando cuenta..." : "Registrarme"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#9BB5B0]">
        ¿Ya tenés cuenta?{" "}
        <Link
          to={`/login?redirect=${encodeURIComponent(redirect)}`}
          className="font-semibold text-[#7AC79A] hover:text-[#96DAB2]"
        >
          Iniciá sesión
        </Link>
      </p>
    </div>
  )
}
