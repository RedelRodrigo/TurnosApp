import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { LoginInput, RegisterInput, UserResponse } from "@turnos/shared"
import { ApiError, apiFetch } from "../../lib/api"

export function useMe() {
  return useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      try {
        const res = await apiFetch<{ user: UserResponse }>("/auth/me")
        return res.user
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return null
        }
        throw err
      }
    },
    retry: false,
  })
}

export function useLogin() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: LoginInput) =>
      apiFetch<{ user: UserResponse }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(["auth", "me"], data.user)
    },
  })
}

export function useRegister() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      apiFetch<{ user: UserResponse }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(["auth", "me"], data.user)
    },
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiFetch<void>("/auth/logout", {
        method: "POST",
      }),
    onSuccess: () => {
      qc.setQueryData(["auth", "me"], null)
      qc.clear()
    },
  })
}
