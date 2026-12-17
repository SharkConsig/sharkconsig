import { createAdminClient } from '@/lib/supabase'
import { NextResponse } from 'next/server'
import {
  replicateCampaignPhotoToUsers,
  scheduleCampaignPhotoForUsers,
  clearScheduledCampaignPhotoForUser,
  promoteDueCampaignPhotos,
} from '@/lib/replicate-campaign-photo'

export const dynamic = 'force-dynamic'

const USUARIOS_CACHE_TTL_MS = 45_000
const PERFIS_SELECT_COLUMNS =
  'id, email, nome, username, funcao, regime_contratacao, equipe, supervisor_id, supervisor_nome, avatar_url, foto_campanha_url, foto_proposta_url, status, padrinho_id, padrinho_nome, rh_mensagem_destaque, rh_mensagem_updated_at, preferencias, created_at'

type UsuariosCacheState = {
  data: any[] | null
  expiresAt: number
  inFlight: Promise<any[]> | null
}

const globalForUsuariosCache = globalThis as unknown as {
  __sharkUsuariosCache?: UsuariosCacheState
}

const getUsuariosCache = (): UsuariosCacheState => {
  if (!globalForUsuariosCache.__sharkUsuariosCache) {
    globalForUsuariosCache.__sharkUsuariosCache = {
      data: null,
      expiresAt: 0,
      inFlight: null,
    }
  }
  return globalForUsuariosCache.__sharkUsuariosCache
}

const invalidateUsuariosCache = () => {
  const cache = getUsuariosCache()
  cache.data = null
  cache.expiresAt = 0
  cache.inFlight = null
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const forceRefresh = searchParams.get('refresh') === '1'
    const supabaseAdmin = createAdminClient();

    if (id) {
      // 1. Tenta carregar dados diretamente da tabela public.perfis (Virada da Leitura)
      let perfilRow: any = null
      try {
        const { data } = await supabaseAdmin
          .from('perfis')
          .select(PERFIS_SELECT_COLUMNS)
          .eq('id', id)
          .maybeSingle()
        perfilRow = data
        if (perfilRow) {
          const promotedSingle = await promoteDueCampaignPhotos(supabaseAdmin, [perfilRow])
          if (promotedSingle) {
            invalidateUsuariosCache()
          }
        }
      } catch (_) {}

      // 2. Busca Auth apenas se não encontrou na tabela public.perfis
      let authUser: any = null
      if (!perfilRow) {
        try {
          const { data } = await supabaseAdmin.auth.admin.getUserById(id)
          authUser = data?.user
        } catch (_) {}
      }

      if (!perfilRow && !authUser) {
        return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 })
      }

      const metadata = authUser?.user_metadata || {}
      let supervisorNome = perfilRow?.supervisor_nome || metadata.supervisor_nome
      const supervisorId = perfilRow?.supervisor_id || metadata.supervisor_id

      // Se o nome do supervisor estiver ausente mas o ID existir, aproveita o cache em memória ou busca na tabela perfis / auth
      if (!supervisorNome && supervisorId) {
        const cache = getUsuariosCache()
        const cachedSup = cache.data?.find((u) => u.id === supervisorId)
        if (cachedSup?.nome) {
          supervisorNome = cachedSup.nome
        } else {
          const { data: supPerfil } = await supabaseAdmin
            .from('perfis')
            .select('nome')
            .eq('id', supervisorId)
            .maybeSingle()

          if (supPerfil?.nome) {
            supervisorNome = supPerfil.nome
          } else {
            const { data: supervisorUser } = await supabaseAdmin.auth.admin.getUserById(supervisorId)
            if (supervisorUser?.user?.user_metadata) {
              const sMeta = supervisorUser.user.user_metadata
              supervisorNome = sMeta.nome_completo || sMeta.full_name || 'Sem Nome'
            }
          }
        }
      }

      const rawName = perfilRow?.nome || metadata.nome_completo || metadata.full_name || 'Sem Nome'

      const rhMsgUpdatedAt = perfilRow?.rh_mensagem_updated_at || metadata.rh_mensagem_updated_at
      let activeRhMsg = perfilRow?.rh_mensagem_destaque || metadata.rh_mensagem_destaque || ''
      if (activeRhMsg && rhMsgUpdatedAt && (Date.now() - new Date(rhMsgUpdatedAt).getTime() > 24 * 60 * 60 * 1000)) {
        activeRhMsg = ''
      }

      return NextResponse.json({
        id: perfilRow?.id || authUser?.id || id,
        email: perfilRow?.email || authUser?.email,
        nome: rawName,
        username: perfilRow?.username || metadata.username,
        funcao: perfilRow?.funcao || metadata.funcao || 'Corretor',
        regime_contratacao: perfilRow?.regime_contratacao || metadata.regime_contratacao || '',
        equipe: perfilRow?.equipe || metadata.equipe || 'Shark',
        supervisor_id: supervisorId,
        supervisor_nome: supervisorNome || 'Nenhum',
        avatar_url: perfilRow?.avatar_url || metadata.avatar_url || `https://picsum.photos/seed/${perfilRow?.username || metadata.username || id}/200/200`,
        foto_campanha_url: perfilRow?.foto_campanha_url || metadata.foto_campanha_url || '',
        foto_campanha_agendada_url: perfilRow?.preferencias?.foto_campanha_agendada?.url || '',
        foto_campanha_agendada_at: perfilRow?.preferencias?.foto_campanha_agendada?.scheduled_at || '',
        foto_proposta_url: perfilRow?.foto_proposta_url || metadata.foto_proposta_url || '',
        status: (perfilRow?.status || metadata.status || 'ATIVO').toUpperCase(),
        padrinho_id: perfilRow?.padrinho_id || metadata.padrinho_id || '',
        padrinho_nome: perfilRow?.padrinho_nome || metadata.padrinho_nome || '',
        rh_mensagem_destaque: activeRhMsg
      })
    }

    const cache = getUsuariosCache()
    const now = Date.now()

    const hasDueScheduledCampaign = Array.isArray(cache.data) && cache.data.some((u) => {
      if (!u?.foto_campanha_agendada_at) return false
      const ts = new Date(u.foto_campanha_agendada_at).getTime()
      return !Number.isNaN(ts) && ts <= now
    })

    if (!forceRefresh && !hasDueScheduledCampaign && cache.data && now < cache.expiresAt) {
      return NextResponse.json(cache.data)
    }

    if (!forceRefresh && !hasDueScheduledCampaign && cache.inFlight) {
      const sharedResult = await cache.inFlight
      return NextResponse.json(sharedResult)
    }

    const loadAllUsers = async (): Promise<any[]> => {
      // 1. Tenta consulta direta e veloz na tabela public.perfis (Virada da Leitura)
      try {
        const { data: perfisData, error: perfisError } = await supabaseAdmin
          .from('perfis')
          .select(PERFIS_SELECT_COLUMNS)
          .order('nome', { ascending: true })

        if (!perfisError && perfisData && perfisData.length > 0) {
          await promoteDueCampaignPhotos(supabaseAdmin, perfisData)
          const nameMap = new Map<string, string>()
          perfisData.forEach(p => {
            nameMap.set(p.id, p.nome || 'Sem Nome')
          })

          return perfisData.map((p) => {
            const supervisorId = p.supervisor_id
            let supervisorNome = p.supervisor_nome
            if (!supervisorNome && supervisorId && nameMap.has(supervisorId)) {
              supervisorNome = nameMap.get(supervisorId)
            }

            const rhMsgUpdatedAt = p.rh_mensagem_updated_at
            let activeRhMsg = p.rh_mensagem_destaque || ''
            if (activeRhMsg && rhMsgUpdatedAt && (Date.now() - new Date(rhMsgUpdatedAt).getTime() > 24 * 60 * 60 * 1000)) {
              activeRhMsg = ''
            }

            return {
              id: p.id,
              email: p.email,
              nome: p.nome || 'Sem Nome',
              username: p.username,
              funcao: p.funcao || 'Corretor',
              regime_contratacao: p.regime_contratacao || '',
              equipe: p.equipe || 'Shark',
              supervisor_id: supervisorId,
              supervisor_nome: supervisorNome || 'Nenhum',
              avatar_url: p.avatar_url || `https://picsum.photos/seed/${p.username || p.id}/200/200`,
              foto_campanha_url: p.foto_campanha_url || '',
              foto_campanha_agendada_url: p.preferencias?.foto_campanha_agendada?.url || '',
              foto_campanha_agendada_at: p.preferencias?.foto_campanha_agendada?.scheduled_at || '',
              foto_proposta_url: p.foto_proposta_url || '',
              status: (p.status || 'ATIVO').toUpperCase(),
              padrinho_id: p.padrinho_id || '',
              padrinho_nome: p.padrinho_nome || '',
              rh_mensagem_destaque: activeRhMsg,
              created_at: p.created_at,
              last_sign_in_at: null
            }
          })
        }
      } catch (perfisErr) {
        console.warn('[API Usuarios] Consulta a public.perfis falhou, usando fallback no Auth:', perfisErr)
      }

      // 2. Fallback de compatibilidade no Auth caso a tabela não responda
      let users: any[] = []
      let page = 1
      const perPage = 1000
      while (true) {
        const { data: listData, error: listError } = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage
        })
        if (listError) throw listError
        const pageUsers = listData?.users || []
        users = users.concat(pageUsers)
        if (pageUsers.length < perPage) break
        page++
      }

      const nameMap = new Map<string, string>()
      users.forEach(user => {
        const metadata = user.user_metadata || {}
        nameMap.set(user.id, metadata.nome_completo || metadata.full_name || 'Sem Nome')
      })

      return users.map((user) => {
        const metadata = user.user_metadata || {};
        const supervisorId = metadata.supervisor_id;
        let supervisorNome = metadata.supervisor_nome;
        
        if (!supervisorNome && supervisorId && nameMap.has(supervisorId)) {
          supervisorNome = nameMap.get(supervisorId);
        }

        const rawName = metadata.nome_completo || metadata.full_name || 'Sem Nome'

        const rhMsgUpdatedAt = metadata.rh_mensagem_updated_at;
        let activeRhMsg = metadata.rh_mensagem_destaque || '';
        if (activeRhMsg && rhMsgUpdatedAt && (Date.now() - new Date(rhMsgUpdatedAt).getTime() > 24 * 60 * 60 * 1000)) {
          activeRhMsg = '';
        }

        return {
          id: user.id,
          email: user.email,
          nome: rawName,
          username: metadata.username,
          funcao: metadata.funcao || 'Corretor',
          regime_contratacao: metadata.regime_contratacao || '',
          equipe: metadata.equipe || 'Shark',
          supervisor_id: metadata.supervisor_id,
          supervisor_nome: supervisorNome,
          avatar_url: metadata.avatar_url || `https://picsum.photos/seed/${metadata.username || user.id}/200/200`,
          foto_campanha_url: metadata.foto_campanha_url || '',
          foto_proposta_url: metadata.foto_proposta_url || '',
          status: (metadata.status || 'ATIVO').toUpperCase(),
          padrinho_id: metadata.padrinho_id || '',
          padrinho_nome: metadata.padrinho_nome || '',
          rh_mensagem_destaque: activeRhMsg,
          created_at: user.created_at,
          last_sign_in_at: user.last_sign_in_at
        }
      })
    }

    cache.inFlight = loadAllUsers()
    try {
      const result = await cache.inFlight
      cache.data = result
      cache.expiresAt = Date.now() + USUARIOS_CACHE_TTL_MS
      return NextResponse.json(result)
    } finally {
      cache.inFlight = null
    }
  } catch (error: unknown) {
    console.error('Erro ao listar usuários:', error)
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const body = await request.json()
    const { email, password, nome_completo, username, funcao, regime_contratacao, avatar_url, supervisor_id } = body

    if (!email || !password) {
      return NextResponse.json({ error: 'Email e senha são obrigatórios' }, { status: 400 })
    }

    // 1. Criar usuário no Auth
    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { 
        nome_completo, 
        username,
        funcao,
        regime_contratacao,
        avatar_url,
        supervisor_id
      }
    })

    if (authError) throw authError

    invalidateUsuariosCache()
    return NextResponse.json({ user: authUser.user })
  } catch (error: unknown) {
    console.error('Erro ao criar usuário:', error)
    let message = error instanceof Error ? error.message : 'Erro interno';
    let status = 500;
    if (message.includes("email address has already been registered") || message.includes("already exists")) {
      message = "Este nome de usuário já está sendo utilizado por outro colaborador.";
      status = 400;
    } else if (message.includes("Password should be at least")) {
      message = "A senha de acesso deve ter pelo menos 6 caracteres.";
      status = 400;
    }
    return NextResponse.json({ error: message }, { status })
  }
}

export async function PUT(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const body = await request.json()
    const {
      id,
      email,
      password,
      nome_completo,
      username,
      funcao,
      regime_contratacao,
      avatar_url,
      foto_campanha_url,
      foto_campanha_agendada_url,
      foto_campanha_agendada_at,
      cancelar_agendamento_campanha,
      foto_proposta_url,
      supervisor_id,
      supervisor_nome,
      status,
      padrinho_id,
      padrinho_nome,
      aplicar_campanha_todos,
      campanha_funcoes_alvo,
      campanha_regimes_alvo,
      campanha_incluir_dev_pj,
    } = body

    if (!id) {
      return NextResponse.json({ error: 'ID do usuário é obrigatório' }, { status: 400 })
    }

    // 1. Atualizar Auth se necessário (email ou senha)
    const updateData: {
      email?: string;
      password?: string;
      user_metadata?: Record<string, unknown>;
    } = {}
    
    if (email) updateData.email = email
    if (password) updateData.password = password
    
    const metadata: Record<string, unknown> = {}
    if (nome_completo) metadata.nome_completo = nome_completo
    if (username) metadata.username = username
    if (funcao) metadata.funcao = funcao
    if (regime_contratacao !== undefined) metadata.regime_contratacao = regime_contratacao
    if (status) metadata.status = status.toUpperCase()
    if (supervisor_id !== undefined) metadata.supervisor_id = supervisor_id
    if (supervisor_nome !== undefined) metadata.supervisor_nome = supervisor_nome
    if (padrinho_id !== undefined) metadata.padrinho_id = padrinho_id
    if (padrinho_nome !== undefined) metadata.padrinho_nome = padrinho_nome
    if (avatar_url !== undefined) {
      metadata.avatar_url = avatar_url?.startsWith('data:image') 
        ? `https://picsum.photos/seed/${username || id}/200/200` 
        : avatar_url;
    }
    if (foto_campanha_url !== undefined) {
      metadata.foto_campanha_url = foto_campanha_url?.startsWith('data:image') 
        ? "" 
        : foto_campanha_url;
    }
    if (foto_proposta_url !== undefined) {
      metadata.foto_proposta_url = foto_proposta_url?.startsWith('data:image') 
        ? "" 
        : foto_proposta_url;
    }
    // Previne que imagens em base64 inflem o JWT do Supabase Auth e gerem Bad Request 400
    metadata.rh_mensagem_imagem = null;
    metadata.rh_mensagem_imagem_orientacao = null;

    if (Object.keys(metadata).length > 0) {
      updateData.user_metadata = metadata
    }

    if (Object.keys(updateData).length > 0) {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, updateData)
      if (authError) throw authError
    }

    // Sincroniza com public.perfis se a tabela estiver criada
    try {
      const perfisPayload: Record<string, unknown> = {}
      if (nome_completo) perfisPayload.nome = nome_completo
      if (username) perfisPayload.username = username
      if (funcao) {
        perfisPayload.funcao = funcao
        perfisPayload.role = funcao
      }
      if (regime_contratacao !== undefined) perfisPayload.regime_contratacao = regime_contratacao
      if (status) perfisPayload.status = status.toUpperCase()
      if (supervisor_id !== undefined) perfisPayload.supervisor_id = supervisor_id || null
      if (supervisor_nome !== undefined) perfisPayload.supervisor_nome = supervisor_nome
      if (padrinho_id !== undefined) perfisPayload.padrinho_id = padrinho_id
      if (padrinho_nome !== undefined) perfisPayload.padrinho_nome = padrinho_nome
      if (avatar_url !== undefined) perfisPayload.avatar_url = metadata.avatar_url
      if (foto_campanha_url !== undefined) perfisPayload.foto_campanha_url = metadata.foto_campanha_url
      if (foto_proposta_url !== undefined) perfisPayload.foto_proposta_url = metadata.foto_proposta_url

      if (Object.keys(perfisPayload).length > 0) {
        await supabaseAdmin.from('perfis').update(perfisPayload).eq('id', id)
      }
    } catch (_) {}

    const parsedScheduledAtMs = foto_campanha_agendada_at ? new Date(foto_campanha_agendada_at).getTime() : NaN
    const safeScheduledUrl =
      typeof foto_campanha_agendada_url === 'string' && !foto_campanha_agendada_url.startsWith('data:image')
        ? foto_campanha_agendada_url.trim()
        : ''
    const isFutureCampaignSchedule = Boolean(
      safeScheduledUrl &&
      !Number.isNaN(parsedScheduledAtMs) &&
      parsedScheduledAtMs > Date.now()
    )

    let campaignReplicatedCount = 0
    let campaignScheduledCount = 0
    let campaignScheduledAt = ''

    if (isFutureCampaignSchedule) {
      const isoScheduled = new Date(parsedScheduledAtMs).toISOString()
      const schedResult = await scheduleCampaignPhotoForUsers(supabaseAdmin, {
        fotoCampanhaUrl: safeScheduledUrl,
        scheduledAtIso: isoScheduled,
        targetUserId: id,
        applyToOthers: aplicar_campanha_todos === true,
        funcoesAlvo: Array.isArray(campanha_funcoes_alvo) ? campanha_funcoes_alvo : undefined,
        regimesAlvo: Array.isArray(campanha_regimes_alvo) ? campanha_regimes_alvo : undefined,
        incluirDesenvolvedorPj: campanha_incluir_dev_pj === true,
      })
      campaignScheduledCount = schedResult.otherUsersScheduled
      campaignScheduledAt = isoScheduled
    } else {
      if (cancelar_agendamento_campanha === true || foto_campanha_url !== undefined) {
        await clearScheduledCampaignPhotoForUser(supabaseAdmin, id)
      }
      if (aplicar_campanha_todos === true && typeof metadata.foto_campanha_url === 'string' && metadata.foto_campanha_url.trim() !== '') {
        campaignReplicatedCount = await replicateCampaignPhotoToUsers(
          supabaseAdmin,
          metadata.foto_campanha_url,
          {
            funcoesAlvo: Array.isArray(campanha_funcoes_alvo) ? campanha_funcoes_alvo : undefined,
            regimesAlvo: Array.isArray(campanha_regimes_alvo) ? campanha_regimes_alvo : undefined,
            incluirDesenvolvedorPj: campanha_incluir_dev_pj === true,
            excludeUserId: id,
          }
        )
      }
    }

    invalidateUsuariosCache()
    return NextResponse.json({
      success: true,
      campaignReplicatedCount,
      campaignScheduledCount,
      campaignScheduledAt: campaignScheduledAt || undefined,
    })
  } catch (error: unknown) {
    console.error('Erro ao atualizar usuário:', error)
    let message = error instanceof Error ? error.message : 'Erro interno';
    let status = 500;
    if (message.includes("email address has already been registered") || message.includes("already exists")) {
      message = "Este nome de usuário já está sendo utilizado por outro colaborador.";
      status = 400;
    } else if (message.includes("Password should be at least")) {
      message = "A senha de acesso deve ter pelo menos 6 caracteres.";
      status = 400;
    }
    return NextResponse.json({ error: message }, { status })
  }
}

export async function DELETE(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const transferTo = searchParams.get('transferTo')

    if (!id) {
      return NextResponse.json({ error: 'ID do usuário é obrigatório' }, { status: 400 })
    }

    // 1. Se informou um supervisor para transferência, realizar o remanejamento
    if (transferTo) {
      // Buscar dados do novo supervisor para atualizar os nomes nas tabelas
      const { data: supervisorData, error: supError } = await supabaseAdmin.auth.admin.getUserById(transferTo)
      
      if (!supError && supervisorData?.user) {
        const supervisorUser = supervisorData.user
        const supervisorMeta = supervisorUser.user_metadata || {}
        const supervisorNome = supervisorMeta.nome_completo || supervisorMeta.full_name || 'Supervisor'

        await Promise.all([
          // Transferir Propostas
          supabaseAdmin.from('propostas')
            .update({ 
              corretor_id: transferTo,
              corretor: supervisorNome
            })
            .eq('corretor_id', id),
          
          // Transferir Chamados
          supabaseAdmin.from('chamados')
            .update({ 
              user_id: transferTo,
              user_nome: supervisorNome
            })
            .eq('user_id', id)
        ])
      } else {
        console.warn(`Supervisor ${transferTo} não encontrado para transferência. Continuando com exclusão sem transferência.`)
      }
    }

    // 2. Limpar referências em tabelas que podem ter foreign keys sem CASCADE
    const operations = [
      {
        name: 'Deletar campanhas onde o usuário é dono',
        query: supabaseAdmin.from('campanhas').delete().eq('user_id', id)
      },
      {
        name: 'Definir null para criado_por em campanhas',
        query: supabaseAdmin.from('campanhas').update({ criado_por: null }).eq('criado_por', id)
      },
      {
        name: 'Deletar lotes importados pelo usuário',
        query: supabaseAdmin.from('lotes').delete().eq('user_id', id)
      },
      {
        name: 'Definir null em chamados não transferidos',
        query: supabaseAdmin.from('chamados').update({ user_id: null }).eq('user_id', id)
      },
      {
        name: 'Definir null em propostas não transferidas',
        query: supabaseAdmin.from('propostas').update({ corretor_id: null }).eq('corretor_id', id)
      },
      {
        name: 'Definir null em atendimentos da campanha',
        query: supabaseAdmin.from('campanha_atendimentos').update({ corretor_id: null }).eq('corretor_id', id)
      },
      {
        name: 'Definir null no histórico de propostas',
        query: supabaseAdmin.from('historico_propostas').update({ usuario_id: null }).eq('usuario_id', id)
      },
      {
        name: 'Deletar mensagens de chamado',
        query: supabaseAdmin.from('mensagens_chamado').delete().eq('user_id', id)
      },
      {
        name: 'Deletar participante em campanhas',
        query: supabaseAdmin.from('campanha_participantes').delete().eq('user_id', id)
      }
    ];

    const results = await Promise.all(operations.map(op => op.query));
    
    for (let i = 0; i < operations.length; i++) {
      const res = results[i];
      const op = operations[i];
      if (res && typeof res === 'object' && 'error' in res && res.error) {
        const err = res.error as { code?: string; message: string; details?: string };
        // Se a tabela não existir (código 42P01), podemos ignorar com segurança
        if (err.code === '42P01') {
          console.warn(`[Limpeza de Usuário] Tabela ignorada (${op.name} - 42P01):`, err.message);
          continue;
        }
        console.error(`[Limpeza de Usuário] Erro em '${op.name}':`, err);
        throw new Error(`Erro na operação '${op.name}': ${err.message} (${err.details || ''})`);
      } else {
        console.log(`[Limpeza de Usuário] Sucesso: '${op.name}'`);
      }
    }

    // 3. Deletar do Auth
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(id)
    if (authError) throw authError

    invalidateUsuariosCache()
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error('Erro ao deletar usuário:', error)
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
