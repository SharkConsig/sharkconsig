import type { SupabaseClient } from "@supabase/supabase-js"

const normalizeText = (val: string) =>
  String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()

const matchRegime = (userRegimeNorm: string, allowedRegimes: Set<string>) => {
  if (!userRegimeNorm) return false
  for (const target of allowedRegimes) {
    if (target === "clt" && userRegimeNorm.includes("clt")) return true
    if (target === "estagio" && userRegimeNorm.includes("estagio")) return true
    if (target === "pj" && userRegimeNorm.includes("pj")) return true
    if (userRegimeNorm === target) return true
  }
  return false
}

export interface ReplicateCampaignOptions {
  funcoesAlvo?: string[]
  regimesAlvo?: string[]
  incluirDesenvolvedorPj?: boolean
  excludeUserId?: string
}

export interface ScheduledCampaignPhotoData {
  url: string
  scheduled_at: string
}

export interface ScheduleCampaignOptions extends ReplicateCampaignOptions {
  fotoCampanhaUrl: string
  scheduledAtIso: string
  targetUserId?: string
  applyToOthers?: boolean
}

function matchesCampaignFilters(
  p: any,
  {
    allowedRolesSet,
    allowedRegimesSet,
    incluirDesenvolvedorPj,
  }: {
    allowedRolesSet: Set<string> | null
    allowedRegimesSet: Set<string> | null
    incluirDesenvolvedorPj: boolean
  }
): boolean {
  if (!p?.id) return false
  if ((p.status || "ATIVO").toUpperCase() === "INATIVO") return false

  const userRole = normalizeText(p.funcao || p.role || "")
  const userRegime = normalizeText(p.regime_contratacao || "")
  const isDevPjException =
    incluirDesenvolvedorPj && userRole === "desenvolvedor" && userRegime.includes("pj")

  const roleOk = !allowedRolesSet || allowedRolesSet.has(userRole) || isDevPjException
  const regimeOk =
    !allowedRegimesSet || matchRegime(userRegime, allowedRegimesSet) || isDevPjException

  return roleOk && regimeOk
}

export async function replicateCampaignPhotoToUsers(
  supabaseAdmin: SupabaseClient,
  fotoCampanhaUrl: string,
  options: ReplicateCampaignOptions = {}
): Promise<number> {
  if (!fotoCampanhaUrl || fotoCampanhaUrl.startsWith("data:image")) {
    return 0
  }

  const { funcoesAlvo, regimesAlvo, incluirDesenvolvedorPj = false, excludeUserId } = options
  const allowedRolesSet =
    Array.isArray(funcoesAlvo) && funcoesAlvo.length > 0
      ? new Set(funcoesAlvo.map(normalizeText).filter(Boolean))
      : null
  const allowedRegimesSet =
    Array.isArray(regimesAlvo) && regimesAlvo.length > 0
      ? new Set(regimesAlvo.map(normalizeText).filter(Boolean))
      : null

  const { data: perfisRows, error: fetchError } = await supabaseAdmin
    .from("perfis")
    .select("id, funcao, role, regime_contratacao, status, preferencias")

  if (fetchError || !perfisRows) {
    console.warn("[replicateCampaignPhoto] Erro ao listar perfis:", fetchError?.message)
    return 0
  }

  const targetRows = perfisRows.filter((p: any) => {
    if (excludeUserId && p.id === excludeUserId) return false
    return matchesCampaignFilters(p, {
      allowedRolesSet,
      allowedRegimesSet,
      incluirDesenvolvedorPj,
    })
  })

  const targetIds = targetRows.map((p: any) => String(p.id))

  if (targetIds.length === 0) {
    return 0
  }

  // 1 única query em lote na tabela public.perfis (baixo consumo no Supabase)
  const { error: updateError } = await supabaseAdmin
    .from("perfis")
    .update({ foto_campanha_url: fotoCampanhaUrl })
    .in("id", targetIds)

  if (updateError) {
    console.error("[replicateCampaignPhoto] Erro ao atualizar perfis em lote:", updateError.message)
    throw updateError
  }

  // Remove agendamentos pendentes somente de quem já possuía agendamento anterior
  const rowsWithSchedule = targetRows.filter((r: any) => r?.preferencias?.foto_campanha_agendada)
  if (rowsWithSchedule.length > 0) {
    const chunkSize = 10
    for (let i = 0; i < rowsWithSchedule.length; i += chunkSize) {
      const chunk = rowsWithSchedule.slice(i, i + chunkSize)
      await Promise.allSettled(
        chunk.map((r: any) => {
          const nextPrefs = { ...(r.preferencias || {}) }
          delete nextPrefs.foto_campanha_agendada
          return supabaseAdmin.from("perfis").update({ preferencias: nextPrefs }).eq("id", r.id)
        })
      )
    }
  }

  // Sincroniza user_metadata no Auth em pequenos lotes de 5 para manter fallback consistente sem sobrecarga
  const chunkSize = 5
  for (let i = 0; i < targetIds.length; i += chunkSize) {
    const chunk = targetIds.slice(i, i + chunkSize)
    await Promise.allSettled(
      chunk.map((uid) =>
        supabaseAdmin.auth.admin.updateUserById(uid, {
          user_metadata: { foto_campanha_url: fotoCampanhaUrl },
        })
      )
    )
  }

  return targetIds.length
}

export async function scheduleCampaignPhotoForUsers(
  supabaseAdmin: SupabaseClient,
  options: ScheduleCampaignOptions
): Promise<{ totalScheduled: number; otherUsersScheduled: number }> {
  const {
    fotoCampanhaUrl,
    scheduledAtIso,
    targetUserId,
    applyToOthers = false,
    funcoesAlvo,
    regimesAlvo,
    incluirDesenvolvedorPj = false,
  } = options

  if (!fotoCampanhaUrl || fotoCampanhaUrl.startsWith("data:image") || !scheduledAtIso) {
    return { totalScheduled: 0, otherUsersScheduled: 0 }
  }

  const allowedRolesSet =
    Array.isArray(funcoesAlvo) && funcoesAlvo.length > 0
      ? new Set(funcoesAlvo.map(normalizeText).filter(Boolean))
      : null
  const allowedRegimesSet =
    Array.isArray(regimesAlvo) && regimesAlvo.length > 0
      ? new Set(regimesAlvo.map(normalizeText).filter(Boolean))
      : null

  const { data: perfisRows, error: fetchError } = await supabaseAdmin
    .from("perfis")
    .select("id, funcao, role, regime_contratacao, status, preferencias")

  if (fetchError) {
    console.warn("[scheduleCampaignPhoto] Erro ao listar perfis:", fetchError.message)
    throw fetchError
  }

  const rowsList = perfisRows || []
  const rowsById = new Map<string, any>()
  rowsList.forEach((p: any) => {
    if (p?.id) rowsById.set(String(p.id), p)
  })

  const targetIdsSet = new Set<string>()
  if (targetUserId) {
    targetIdsSet.add(String(targetUserId))
  }

  let otherUsersScheduled = 0
  if (applyToOthers) {
    rowsList.forEach((p: any) => {
      if (targetUserId && String(p.id) === String(targetUserId)) return
      if (
        matchesCampaignFilters(p, {
          allowedRolesSet,
          allowedRegimesSet,
          incluirDesenvolvedorPj,
        })
      ) {
        targetIdsSet.add(String(p.id))
        otherUsersScheduled++
      }
    })
  }

  const targetIds = Array.from(targetIdsSet)
  if (targetIds.length === 0) {
    return { totalScheduled: 0, otherUsersScheduled: 0 }
  }

  const scheduledPayload: ScheduledCampaignPhotoData = {
    url: fotoCampanhaUrl,
    scheduled_at: scheduledAtIso,
  }

  const chunkSize = 10
  for (let i = 0; i < targetIds.length; i += chunkSize) {
    const chunk = targetIds.slice(i, i + chunkSize)
    await Promise.allSettled(
      chunk.map((uid) => {
        const existingRow = rowsById.get(uid)
        const nextPrefs = {
          ...(existingRow?.preferencias || {}),
          foto_campanha_agendada: scheduledPayload,
        }
        if (existingRow) {
          return supabaseAdmin
            .from("perfis")
            .update({ preferencias: nextPrefs })
            .eq("id", uid)
        }
        return supabaseAdmin
          .from("perfis")
          .upsert({ id: uid, preferencias: nextPrefs }, { onConflict: "id" })
      })
    )
  }

  return { totalScheduled: targetIds.length, otherUsersScheduled }
}

export async function clearScheduledCampaignPhotoForUser(
  supabaseAdmin: SupabaseClient,
  userId: string
): Promise<void> {
  if (!userId) return
  try {
    const { data: row } = await supabaseAdmin
      .from("perfis")
      .select("id, preferencias")
      .eq("id", userId)
      .maybeSingle()

    if (!row?.preferencias?.foto_campanha_agendada) return
    const nextPrefs = { ...(row.preferencias || {}) }
    delete nextPrefs.foto_campanha_agendada
    await supabaseAdmin.from("perfis").update({ preferencias: nextPrefs }).eq("id", userId)
  } catch (err) {
    console.warn("[clearScheduledCampaignPhotoForUser] Erro:", err)
  }
}

export async function promoteDueCampaignPhotos(
  supabaseAdmin: SupabaseClient,
  perfisRows: any[]
): Promise<boolean> {
  if (!Array.isArray(perfisRows) || perfisRows.length === 0) return false

  const nowMs = Date.now()
  const dueRows = perfisRows.filter((row) => {
    const sched = row?.preferencias?.foto_campanha_agendada
    if (!sched || typeof sched.url !== "string" || !sched.url || !sched.scheduled_at) {
      return false
    }
    const schedMs = new Date(sched.scheduled_at).getTime()
    return !Number.isNaN(schedMs) && schedMs <= nowMs
  })

  if (dueRows.length === 0) return false

  // Atualiza public.perfis (nova foto ativa + limpeza do agendamento) em lotes pequenos
  const perfilChunkSize = 10
  for (let i = 0; i < dueRows.length; i += perfilChunkSize) {
    const chunk = dueRows.slice(i, i + perfilChunkSize)
    await Promise.allSettled(
      chunk.map((row) => {
        const nextUrl = String(row.preferencias.foto_campanha_agendada.url)
        const nextPrefs = { ...(row.preferencias || {}) }
        delete nextPrefs.foto_campanha_agendada

        // Atualiza objeto em memória imediatamente para refletir na resposta atual
        row.foto_campanha_url = nextUrl
        row.preferencias = nextPrefs

        return supabaseAdmin
          .from("perfis")
          .update({
            foto_campanha_url: nextUrl,
            preferencias: nextPrefs,
          })
          .eq("id", row.id)
      })
    )
  }

  // Sincroniza Auth user_metadata em pequenos lotes de 5
  const authChunkSize = 5
  for (let i = 0; i < dueRows.length; i += authChunkSize) {
    const chunk = dueRows.slice(i, i + authChunkSize)
    await Promise.allSettled(
      chunk.map((row) =>
        supabaseAdmin.auth.admin.updateUserById(String(row.id), {
          user_metadata: { foto_campanha_url: row.foto_campanha_url },
        })
      )
    )
  }

  return true
}

