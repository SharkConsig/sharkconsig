import { NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { createAdminClient } from "@/lib/supabase"
import { calcularPerfil } from "@/lib/perfil-profissional"
import { fallbackCandidatosStore, CandidatoPerfilRecord } from "@/lib/candidatos-store"

export const dynamic = "force-dynamic"

const generateUUID = () => {
  try {
    return randomUUID()
  } catch (_) {
    return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0
      const v = c === "x" ? r : (r & 0x3) | 0x8
      return v.toString(16)
    })
  }
}

const isValidUUID = (str?: string | null): boolean => {
  if (!str) return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const detailId = searchParams.get("id")?.trim() || ""
    const detailToken = searchParams.get("token")?.trim() || ""
    const agora = new Date()

    // Modo Detalhe (sob demanda para 1 único candidato)
    if (detailId || detailToken) {
      let candidato: any = null

      try {
        const supabaseAdmin = createAdminClient()
        let query = supabaseAdmin.from("perfil_candidatos").select("*")
        if (detailId) {
          query = query.eq("id", detailId)
        } else {
          query = query.eq("token_acesso", detailToken)
        }
        const { data, error } = await query.maybeSingle()
        if (!error && data) {
          candidato = data
        }
      } catch (err) {
        console.warn("[API Candidatos Perfil GET Detail] Erro Supabase:", err)
      }

      if (!candidato) {
        for (const fb of fallbackCandidatosStore.values()) {
          if ((detailId && fb.id === detailId) || (detailToken && fb.token_acesso === detailToken)) {
            candidato = fb
            break
          }
        }
      }

      if (!candidato) {
        return NextResponse.json({ success: false, error: "Candidato não encontrado." }, { status: 404 })
      }

      const isExpirado = candidato.status !== "concluido" && new Date(candidato.data_expiracao) < agora
      const statusFinal = isExpirado ? "expirado" : candidato.status

      let perfilCalculado = null
      if (candidato.status === "concluido" && candidato.respostas && Object.keys(candidato.respostas).length > 0) {
        perfilCalculado = calcularPerfil(candidato.respostas, candidato.nome, candidato.cargo_pretendido || "")
      }

      const perfilVisto = Boolean(candidato.perfil_visto === true || candidato.respostas?.perfil_visto === true)
      const turno = String(candidato.turno || candidato.respostas?.turno || "").trim()
      const turnoOutros = String(candidato.turno_outros || candidato.respostas?.turno_outros || "").trim()

      return NextResponse.json(
        {
          success: true,
          candidato: {
            ...candidato,
            status: statusFinal,
            perfilCalculado,
            perfil_visto: perfilVisto,
            turno,
            turno_outros: turnoOutros
          }
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      )
    }

    // Modo Lista Leve (sem SELECT * e sem recalcular perfil de todos os candidatos)
    let candidatos: any[] = []

    try {
      const supabaseAdmin = createAdminClient()
      const { data, error } = await supabaseAdmin
        .from("perfil_candidatos")
        .select(
          "id, nome, email, telefone, cargo_pretendido, token_acesso, status, utilizado, data_expiracao, data_conclusao, created_at, arquetipo_primario, arquetipo_secundario, perfil_visto_json:respostas->perfil_visto, turno_json:respostas->>turno, turno_outros_json:respostas->>turno_outros"
        )
        .order("created_at", { ascending: false })

      if (!error && Array.isArray(data)) {
        candidatos = data
      } else if (error) {
        const fallbackQuery = await supabaseAdmin
          .from("perfil_candidatos")
          .select("id, nome, email, telefone, cargo_pretendido, token_acesso, status, utilizado, data_expiracao, data_conclusao, created_at, respostas")
          .order("created_at", { ascending: false })
        if (!fallbackQuery.error && Array.isArray(fallbackQuery.data)) {
          candidatos = fallbackQuery.data
        }
      }
    } catch (err) {
      console.warn("[API Candidatos Perfil GET] Usando fallback em memória:", err)
    }

    // Mescla registros do fallback store caso existam
    const fallbackList = Array.from(fallbackCandidatosStore.values())
    const existingIds = new Set(candidatos.map(c => c.id || c.token_acesso))
    for (const fb of fallbackList) {
      if (!existingIds.has(fb.id) && !existingIds.has(fb.token_acesso)) {
        candidatos.push(fb)
      }
    }

    const perfisLeves = candidatos.map(c => {
      const isExpirado = c.status !== "concluido" && new Date(c.data_expiracao) < agora
      const statusFinal = isExpirado ? "expirado" : c.status
      const perfilVisto = Boolean(
        c.perfil_visto === true || c.perfil_visto_json === true || c.respostas?.perfil_visto === true
      )
      const turno = String(c.turno || c.turno_json || c.respostas?.turno || "").trim()
      const turnoOutros = String(c.turno_outros || c.turno_outros_json || c.respostas?.turno_outros || "").trim()

      return {
        id: c.id,
        nome: c.nome,
        email: c.email || "",
        telefone: c.telefone || "",
        cargo_pretendido: c.cargo_pretendido || "",
        token_acesso: c.token_acesso,
        status: statusFinal,
        utilizado: Boolean(c.utilizado),
        data_expiracao: c.data_expiracao,
        data_conclusao: c.data_conclusao,
        created_at: c.created_at,
        arquetipo_primario: c.arquetipo_primario || null,
        arquetipo_secundario: c.arquetipo_secundario || null,
        perfil_visto: perfilVisto,
        turno,
        turno_outros: turnoOutros
      }
    })

    return NextResponse.json(
      { success: true, candidatos: perfisLeves },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  } catch (err: any) {
    console.error("[API Candidatos Perfil GET] Erro:", err)
    return NextResponse.json({ success: false, error: err.message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      nome,
      email,
      telefone,
      endereco,
      cargo_pretendido,
      diasValidade = 3,
      criado_por_id,
      criado_por_nome
    } = body

    if (!nome?.trim()) {
      return NextResponse.json(
        { success: false, error: "Nome do candidato é obrigatório." },
        { status: 400 }
      )
    }

    const token = generateUUID()
    const agora = new Date()
    const validadeDiasNum = Math.max(1, Math.min(30, parseInt(diasValidade, 10) || 3))
    const dataExpiracao = new Date(agora.getTime() + validadeDiasNum * 24 * 60 * 60 * 1000).toISOString()

    const novoCandidato: CandidatoPerfilRecord = {
      id: generateUUID(),
      nome: nome.trim(),
      email: email?.trim() ? email.trim().toLowerCase() : "",
      telefone: telefone?.trim() || "",
      endereco: endereco?.trim() || "",
      cargo_pretendido: cargo_pretendido?.trim() || "Candidato",
      token_acesso: token,
      status: "pendente",
      utilizado: false,
      data_expiracao: dataExpiracao,
      respostas: {},
      versao_instrumento: "v1.0",
      criado_por_id: isValidUUID(criado_por_id) ? criado_por_id : null,
      criado_por_nome: criado_por_nome || "RH SharkConsig",
      created_at: agora.toISOString(),
      updated_at: agora.toISOString()
    }

    // Salva no fallback store para garantia instantânea
    fallbackCandidatosStore.set(token, novoCandidato)

    // Tenta persistir no Supabase se a tabela estiver pronta
    try {
      const supabaseAdmin = createAdminClient()
      const { data, error } = await supabaseAdmin
        .from("perfil_candidatos")
        .insert({
          id: novoCandidato.id,
          nome: novoCandidato.nome,
          email: novoCandidato.email,
          telefone: novoCandidato.telefone,
          endereco: novoCandidato.endereco,
          cargo_pretendido: novoCandidato.cargo_pretendido,
          token_acesso: novoCandidato.token_acesso,
          status: "pendente",
          utilizado: false,
          data_expiracao: novoCandidato.data_expiracao,
          versao_instrumento: "v1.0",
          respostas: {},
          criado_por_id: novoCandidato.criado_por_id,
          criado_por_nome: novoCandidato.criado_por_nome
        })
        .select()
        .maybeSingle()

      if (!error && data) {
        novoCandidato.id = data.id
      }
    } catch (dbErr) {
      console.warn("[API Candidatos Perfil POST] Persistido em fallback store:", dbErr)
    }

    return NextResponse.json({
      success: true,
      candidato: novoCandidato,
      linkToken: token
    })
  } catch (err: any) {
    console.error("[API Candidatos Perfil POST] Erro:", err)
    return NextResponse.json({ success: false, error: err.message }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json()
    const { id, token, action, diasValidade = 3 } = body

    if (!id && !token) {
      return NextResponse.json({ success: false, error: "Identificador ausente" }, { status: 400 })
    }

    const agora = new Date()

    if (action === "renovar") {
      const novoToken = generateUUID()
      const dataExpiracao = new Date(agora.getTime() + diasValidade * 24 * 60 * 60 * 1000).toISOString()

      try {
        const supabaseAdmin = createAdminClient()
        await supabaseAdmin
          .from("perfil_candidatos")
          .update({
            token_acesso: novoToken,
            status: "pendente",
            utilizado: false,
            data_expiracao: dataExpiracao,
            updated_at: agora.toISOString()
          })
          .or(`id.eq.${id},token_acesso.eq.${token}`)
      } catch (_) {}

      // Atualiza no fallback store
      for (const [k, v] of fallbackCandidatosStore.entries()) {
        if (v.id === id || v.token_acesso === token) {
          fallbackCandidatosStore.delete(k)
          v.token_acesso = novoToken
          v.status = "pendente"
          v.utilizado = false
          v.data_expiracao = dataExpiracao
          v.updated_at = agora.toISOString()
          fallbackCandidatosStore.set(novoToken, v)
          break
        }
      }

      return NextResponse.json({ success: true, novoToken, dataExpiracao })
    }

    if (action === "alternar_visto" || action === "marcar_visto") {
      const novoVisto = typeof body.visto === "boolean" ? body.visto : true

      try {
        const supabaseAdmin = createAdminClient()

        // 1. Busca respostas atuais para mesclar sem sobrescrever respostas do teste
        let query = supabaseAdmin.from("perfil_candidatos").select("id, respostas")
        if (id) {
          query = query.eq("id", id)
        } else if (token) {
          query = query.eq("token_acesso", token)
        }
        const { data: cand, error: candFetchErr } = await query.maybeSingle()

        if (!candFetchErr && cand) {
          const respostasAtuais = (cand.respostas && typeof cand.respostas === "object") ? { ...cand.respostas } : {}
          respostasAtuais.perfil_visto = novoVisto

          // 2. Atualiza respostas na tabela perfil_candidatos
          const updatePayload: Record<string, any> = {
            respostas: respostasAtuais,
            updated_at: agora.toISOString()
          }

          let updateQuery = supabaseAdmin.from("perfil_candidatos").update(updatePayload)
          if (id) {
            updateQuery = updateQuery.eq("id", id)
          } else if (token) {
            updateQuery = updateQuery.eq("token_acesso", token)
          }
          await updateQuery
        }

        // Se a coluna perfil_visto existir no schema físico, atualiza também
        try {
          let colQuery = supabaseAdmin.from("perfil_candidatos").update({ perfil_visto: novoVisto })
          if (id) colQuery = colQuery.eq("id", id)
          else if (token) colQuery = colQuery.eq("token_acesso", token)
          await colQuery
        } catch (_) {}
      } catch (dbErr) {
        console.warn("[API Candidatos Perfil PATCH] Erro ao registrar visto no banco:", dbErr)
      }

      // Atualiza no fallback store
      for (const [k, v] of fallbackCandidatosStore.entries()) {
        if (v.id === id || v.token_acesso === token) {
          const resp = (v.respostas && typeof v.respostas === "object") ? { ...v.respostas } : {}
          resp.perfil_visto = novoVisto
          v.respostas = resp
          ;(v as any).perfil_visto = novoVisto
          v.updated_at = agora.toISOString()
          fallbackCandidatosStore.set(k, v)
          break
        }
      }

      return NextResponse.json({ success: true, visto: novoVisto })
    }

    if (action === "atualizar_turno") {
      const turnoLimpo = typeof body.turno === "string" ? body.turno.trim() : ""
      const turnoOutrosLimpo =
        turnoLimpo === "OUTROS" && typeof body.turno_outros === "string"
          ? body.turno_outros.trim()
          : ""

      try {
        const supabaseAdmin = createAdminClient()

        let query = supabaseAdmin.from("perfil_candidatos").select("id, respostas")
        if (id) {
          query = query.eq("id", id)
        } else if (token) {
          query = query.eq("token_acesso", token)
        }
        const { data: cand } = await query.maybeSingle()

        const respostasAtuais = (cand?.respostas && typeof cand.respostas === "object") ? { ...cand.respostas } : {}
        if (turnoLimpo) {
          respostasAtuais.turno = turnoLimpo
        } else {
          delete respostasAtuais.turno
        }
        if (turnoOutrosLimpo) {
          respostasAtuais.turno_outros = turnoOutrosLimpo
        } else {
          delete respostasAtuais.turno_outros
        }

        let updateQuery = supabaseAdmin
          .from("perfil_candidatos")
          .update({
            respostas: respostasAtuais,
            updated_at: agora.toISOString()
          })
        if (id) {
          updateQuery = updateQuery.eq("id", id)
        } else if (token) {
          updateQuery = updateQuery.eq("token_acesso", token)
        }
        await updateQuery

        try {
          let colQuery = supabaseAdmin
            .from("perfil_candidatos")
            .update({ turno: turnoLimpo || null, turno_outros: turnoOutrosLimpo || null })
          if (id) colQuery = colQuery.eq("id", id)
          else if (token) colQuery = colQuery.eq("token_acesso", token)
          await colQuery
        } catch (_) {}
      } catch (dbErr) {
        console.warn("[API Candidatos Perfil PATCH] Erro ao registrar turno no banco:", dbErr)
      }

      for (const [k, v] of fallbackCandidatosStore.entries()) {
        if (v.id === id || v.token_acesso === token) {
          const resp = (v.respostas && typeof v.respostas === "object") ? { ...v.respostas } : {}
          if (turnoLimpo) resp.turno = turnoLimpo
          else delete resp.turno
          if (turnoOutrosLimpo) resp.turno_outros = turnoOutrosLimpo
          else delete resp.turno_outros
          v.respostas = resp
          ;(v as any).turno = turnoLimpo
          ;(v as any).turno_outros = turnoOutrosLimpo
          v.updated_at = agora.toISOString()
          fallbackCandidatosStore.set(k, v)
          break
        }
      }

      return NextResponse.json({ success: true, turno: turnoLimpo, turno_outros: turnoOutrosLimpo })
    }

    return NextResponse.json({ success: false, error: "Ação não reconhecida" }, { status: 400 })
  } catch (err: any) {
    console.error("[API Candidatos Perfil PATCH] Erro:", err)
    return NextResponse.json({ success: false, error: err.message }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")
    const token = searchParams.get("token")

    if (!id && !token) {
      return NextResponse.json({ success: false, error: "id ou token obrigatório" }, { status: 400 })
    }

    try {
      const supabaseAdmin = createAdminClient()
      if (id) {
        await supabaseAdmin.from("perfil_candidatos").delete().eq("id", id)
      } else if (token) {
        await supabaseAdmin.from("perfil_candidatos").delete().eq("token_acesso", token)
      }
    } catch (_) {}

    // Remove do fallback store
    for (const [k, v] of fallbackCandidatosStore.entries()) {
      if (v.id === id || v.token_acesso === token) {
        fallbackCandidatosStore.delete(k)
      }
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error("[API Candidatos Perfil DELETE] Erro:", err)
    return NextResponse.json({ success: false, error: err.message }, { status: 500 })
  }
}
