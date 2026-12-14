import { createAdminClient } from '@/lib/supabase'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

const ESPECIAL_IMAGES_FOLDER = 'especial/imagens'
const ESPECIAL_VIDEOS_FOLDER = 'especial/videos'
const ESPECIAL_ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime'
]

async function ensureEspecialBucket(supabaseAdmin: ReturnType<typeof createAdminClient>) {
  try {
    const { data: bucket } = await supabaseAdmin.storage.getBucket('rh_images')
    if (!bucket) {
      await supabaseAdmin.storage.createBucket('rh_images', {
        public: true,
        fileSizeLimit: 52428800,
        allowedMimeTypes: ESPECIAL_ALLOWED_MIMES
      })
    } else {
      await supabaseAdmin.storage.updateBucket('rh_images', {
        public: true,
        fileSizeLimit: 52428800,
        allowedMimeTypes: ESPECIAL_ALLOWED_MIMES
      })
    }
  } catch (e) {
    console.warn('[API Mensagem Especial] Aviso ao configurar bucket rh_images:', e)
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      usuario_id,
      mensagem,
      action,
      imagem_base64,
      orientacao,
      tipo,
      media_tipo,
      video_url,
      video_path,
      file_ext,
      scheduled_at
    } = body
    const isEspecial = tipo === 'especial'
    let parsedScheduledAtIso: string | null = null
    if (isEspecial && scheduled_at && typeof scheduled_at === 'string' && scheduled_at.trim()) {
      const parsedDate = new Date(scheduled_at)
      if (!Number.isNaN(parsedDate.getTime())) {
        parsedScheduledAtIso = parsedDate.toISOString()
      }
    }

    const supabaseAdmin = createAdminClient()

    if (isEspecial) {
      if (action === 'get_video_upload_url') {
        if (!usuario_id) {
          return NextResponse.json({ error: 'ID do usuário destinatário é obrigatório' }, { status: 400 })
        }

        await ensureEspecialBucket(supabaseAdmin)

        const rawExt = String(file_ext || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '')
        const safeExt = ['mp4', 'webm', 'mov'].includes(rawExt) ? rawExt : 'mp4'
        const targetPath = `${ESPECIAL_VIDEOS_FOLDER}/especial_${usuario_id}_${Date.now()}.${safeExt}`

        const { data: signedData, error: signedErr } = await supabaseAdmin.storage
          .from('rh_images')
          .createSignedUploadUrl(targetPath, { upsert: true })

        if (signedErr || !signedData) {
          return NextResponse.json(
            { error: signedErr?.message || 'Erro ao gerar URL de upload do vídeo' },
            { status: 500 }
          )
        }

        const { data: publicUrlData } = supabaseAdmin.storage
          .from('rh_images')
          .getPublicUrl(targetPath)

        return NextResponse.json({
          success: true,
          signedUrl: signedData.signedUrl,
          token: signedData.token,
          path: targetPath,
          publicUrl: publicUrlData.publicUrl
        })
      }

      if (action === 'clear_all' || usuario_id === 'ALL') {
        try {
          const { data: perfisComEspecial } = await supabaseAdmin
            .from('perfis')
            .select('id, preferencias')
            .or('preferencias->>especial_mensagem_imagem_url.not.is.null,preferencias->>especial_mensagem_video_url.not.is.null')

          if (perfisComEspecial && perfisComEspecial.length > 0) {
            const filesToDelete: string[] = []
            for (const p of perfisComEspecial) {
              const imgPath = p.preferencias?.especial_mensagem_imagem_path
              const vidPath = p.preferencias?.especial_mensagem_video_path
              if (imgPath && typeof imgPath === 'string') filesToDelete.push(imgPath)
              if (vidPath && typeof vidPath === 'string') filesToDelete.push(vidPath)
            }

            if (filesToDelete.length > 0) {
              await supabaseAdmin.storage.from('rh_images').remove(filesToDelete).catch(console.error)
            }

            await Promise.all(
              perfisComEspecial.map((p) => {
                const prefs = { ...(p.preferencias || {}) }
                delete prefs.especial_mensagem_media_tipo
                delete prefs.especial_mensagem_imagem_url
                delete prefs.especial_mensagem_imagem_orientacao
                delete prefs.especial_mensagem_imagem_path
                delete prefs.especial_mensagem_video_url
                delete prefs.especial_mensagem_video_path
                delete prefs.especial_mensagem_updated_at
                delete prefs.especial_mensagem_scheduled_at
                return supabaseAdmin
                  .from('perfis')
                  .update({ preferencias: prefs })
                  .eq('id', p.id)
              })
            )
          }

          for (const folder of [ESPECIAL_IMAGES_FOLDER, ESPECIAL_VIDEOS_FOLDER]) {
            const { data: folderFiles } = await supabaseAdmin.storage.from('rh_images').list(folder, { limit: 1000 })
            if (folderFiles && folderFiles.length > 0) {
              const folderPaths = folderFiles
                .filter(f => f.name && !f.name.endsWith('/'))
                .map(f => `${folder}/${f.name}`)
              if (folderPaths.length > 0) {
                await supabaseAdmin.storage.from('rh_images').remove(folderPaths).catch(console.error)
              }
            }
          }

          const { data: rootFiles } = await supabaseAdmin.storage.from('rh_images').list('', { limit: 1000, search: 'especial_' })
          if (rootFiles && rootFiles.length > 0) {
            const legacyPaths = rootFiles.filter(f => f.name.startsWith('especial_')).map(f => f.name)
            if (legacyPaths.length > 0) {
              await supabaseAdmin.storage.from('rh_images').remove(legacyPaths).catch(console.error)
            }
          }
        } catch (e) {
          console.error('Erro ao limpar Mensagens Especiais em lote:', e)
        }

        return NextResponse.json({
          success: true,
          message: 'Todas as Mensagens Especiais foram apagadas com sucesso.'
        })
      }

      if (!usuario_id) {
        return NextResponse.json({ error: 'ID do usuário destinatário é obrigatório' }, { status: 400 })
      }

      const isClearingUser = action === 'clear_user' || (!imagem_base64 && !video_url)
      if (isClearingUser) {
        const { data: perfilData } = await supabaseAdmin
          .from('perfis')
          .select('id, preferencias')
          .eq('id', usuario_id)
          .maybeSingle()

        const currentPrefs = perfilData?.preferencias || {}
        const pathsToRemove = [
          currentPrefs.especial_mensagem_imagem_path,
          currentPrefs.especial_mensagem_video_path
        ].filter((p): p is string => Boolean(p && typeof p === 'string'))

        if (pathsToRemove.length > 0) {
          await supabaseAdmin.storage.from('rh_images').remove(pathsToRemove).catch(console.error)
        }

        for (const folder of [ESPECIAL_IMAGES_FOLDER, ESPECIAL_VIDEOS_FOLDER, '']) {
          try {
            const { data: userFiles } = await supabaseAdmin.storage
              .from('rh_images')
              .list(folder, { search: `especial_${usuario_id}` })
            if (userFiles && userFiles.length > 0) {
              const prefixed = userFiles.map(f => folder ? `${folder}/${f.name}` : f.name)
              await supabaseAdmin.storage.from('rh_images').remove(prefixed).catch(console.error)
            }
          } catch (_) {}
        }

        const updatedPrefs = { ...currentPrefs }
        delete updatedPrefs.especial_mensagem_media_tipo
        delete updatedPrefs.especial_mensagem_imagem_url
        delete updatedPrefs.especial_mensagem_imagem_path
        delete updatedPrefs.especial_mensagem_imagem_orientacao
        delete updatedPrefs.especial_mensagem_video_url
        delete updatedPrefs.especial_mensagem_video_path
        delete updatedPrefs.especial_mensagem_updated_at
        delete updatedPrefs.especial_mensagem_scheduled_at

        await supabaseAdmin
          .from('perfis')
          .upsert({
            id: usuario_id,
            preferencias: updatedPrefs
          }, { onConflict: 'id' })

        return NextResponse.json({
          success: true,
          message: 'Mensagem Especial do colaborador apagada com sucesso.',
          usuario_id
        })
      }

      const { data: perfilData } = await supabaseAdmin
        .from('perfis')
        .select('id, preferencias')
        .eq('id', usuario_id)
        .maybeSingle()

      const currentPrefs = perfilData?.preferencias || {}
      const updatedPrefs = { ...currentPrefs }
      const chosenOrientation: 'vertical' | 'horizontal' = orientacao === 'horizontal' ? 'horizontal' : 'vertical'

      if (media_tipo === 'video' && video_url) {
        const oldImgPath = currentPrefs.especial_mensagem_imagem_path
        const oldVidPath = currentPrefs.especial_mensagem_video_path
        const stalePaths: string[] = []
        if (oldImgPath && typeof oldImgPath === 'string') stalePaths.push(oldImgPath)
        if (oldVidPath && typeof oldVidPath === 'string' && oldVidPath !== video_path) stalePaths.push(oldVidPath)
        if (stalePaths.length > 0) {
          await supabaseAdmin.storage.from('rh_images').remove(stalePaths).catch(console.error)
        }

        const finalVideoPath = (typeof video_path === 'string' && video_path)
          ? video_path
          : (currentPrefs.especial_mensagem_video_path || null)
        const nowISO = new Date().toISOString()

        updatedPrefs.especial_mensagem_media_tipo = 'video'
        updatedPrefs.especial_mensagem_video_url = video_url
        if (finalVideoPath) {
          updatedPrefs.especial_mensagem_video_path = finalVideoPath
        }
        updatedPrefs.especial_mensagem_updated_at = nowISO
        if (parsedScheduledAtIso) {
          updatedPrefs.especial_mensagem_scheduled_at = parsedScheduledAtIso
        } else {
          delete updatedPrefs.especial_mensagem_scheduled_at
        }
        delete updatedPrefs.especial_mensagem_imagem_url
        delete updatedPrefs.especial_mensagem_imagem_path
        delete updatedPrefs.especial_mensagem_imagem_orientacao

        await supabaseAdmin
          .from('perfis')
          .upsert({
            id: usuario_id,
            preferencias: updatedPrefs
          }, { onConflict: 'id' })

        return NextResponse.json({
          success: true,
          message: parsedScheduledAtIso
            ? 'Mensagem Especial agendada com sucesso para o colaborador!'
            : 'Mensagem Especial enviada com sucesso para o colaborador!',
          usuario_id,
          media_tipo: 'video',
          video_url,
          imagem_url: null,
          scheduled_at: parsedScheduledAtIso
        })
      }

      let uploadedImageUrl: string | null = currentPrefs.especial_mensagem_imagem_url || null
      let uploadedImagePath: string | null = currentPrefs.especial_mensagem_imagem_path || null

      if (typeof imagem_base64 === 'string' && imagem_base64.startsWith('data:image')) {
        await ensureEspecialBucket(supabaseAdmin)

        const stalePaths: string[] = []
        if (uploadedImagePath) stalePaths.push(uploadedImagePath)
        if (currentPrefs.especial_mensagem_video_path) stalePaths.push(currentPrefs.especial_mensagem_video_path)
        if (stalePaths.length > 0) {
          await supabaseAdmin.storage.from('rh_images').remove(stalePaths).catch(console.error)
        }

        const matches = imagem_base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/)
        const mimeType = matches ? matches[1] : 'image/jpeg'
        const ext = mimeType.includes('webp') ? 'webp' : (mimeType.includes('png') ? 'png' : 'jpg')
        const buffer = Buffer.from(matches ? matches[2] : imagem_base64, 'base64')
        const fileName = `${ESPECIAL_IMAGES_FOLDER}/especial_${usuario_id}_${Date.now()}.${ext}`

        const { error: uploadError } = await supabaseAdmin.storage
          .from('rh_images')
          .upload(fileName, buffer, {
            contentType: mimeType,
            upsert: true
          })

        if (!uploadError) {
          const { data: publicUrlData } = supabaseAdmin.storage
            .from('rh_images')
            .getPublicUrl(fileName)
          uploadedImageUrl = publicUrlData.publicUrl
          uploadedImagePath = fileName
        } else {
          console.error('[API Mensagem Especial] Erro ao fazer upload no bucket rh_images:', uploadError)
        }
      } else if (currentPrefs.especial_mensagem_video_path) {
        await supabaseAdmin.storage.from('rh_images').remove([currentPrefs.especial_mensagem_video_path]).catch(console.error)
      }

      const nowISO = uploadedImageUrl ? new Date().toISOString() : null
      if (uploadedImageUrl && uploadedImagePath) {
        updatedPrefs.especial_mensagem_media_tipo = 'image'
        updatedPrefs.especial_mensagem_imagem_url = uploadedImageUrl
        updatedPrefs.especial_mensagem_imagem_path = uploadedImagePath
        updatedPrefs.especial_mensagem_imagem_orientacao = chosenOrientation
        updatedPrefs.especial_mensagem_updated_at = nowISO
        if (parsedScheduledAtIso) {
          updatedPrefs.especial_mensagem_scheduled_at = parsedScheduledAtIso
        } else {
          delete updatedPrefs.especial_mensagem_scheduled_at
        }
        delete updatedPrefs.especial_mensagem_video_url
        delete updatedPrefs.especial_mensagem_video_path
      } else {
        delete updatedPrefs.especial_mensagem_media_tipo
        delete updatedPrefs.especial_mensagem_imagem_url
        delete updatedPrefs.especial_mensagem_imagem_path
        delete updatedPrefs.especial_mensagem_imagem_orientacao
        delete updatedPrefs.especial_mensagem_video_url
        delete updatedPrefs.especial_mensagem_video_path
        delete updatedPrefs.especial_mensagem_updated_at
        delete updatedPrefs.especial_mensagem_scheduled_at
      }

      await supabaseAdmin
        .from('perfis')
        .upsert({
          id: usuario_id,
          preferencias: updatedPrefs
        }, { onConflict: 'id' })

      return NextResponse.json({
        success: true,
        message: parsedScheduledAtIso
          ? 'Mensagem Especial agendada com sucesso para o colaborador!'
          : 'Mensagem Especial enviada com sucesso para o colaborador!',
        usuario_id,
        media_tipo: 'image',
        imagem_url: uploadedImageUrl,
        imagem_orientacao: chosenOrientation,
        video_url: null,
        scheduled_at: parsedScheduledAtIso
      })
    }

    // Ação para apagar todas as mensagens de todos os usuários e limpar o bucket rh_images
    if (action === 'clear_all' || usuario_id === 'ALL') {
      // 1. Limpa todas as imagens salvas na tabela perfis e no bucket rh_images
      try {
        const { data: perfisComMsg } = await supabaseAdmin
          .from('perfis')
          .select('id, preferencias')
          .or('rh_mensagem_destaque.not.is.null,rh_mensagem_updated_at.not.is.null')

        if (perfisComMsg && perfisComMsg.length > 0) {
          const filesToDelete: string[] = []
          for (const p of perfisComMsg) {
            const path = p.preferencias?.rh_mensagem_imagem_path
            if (path && typeof path === 'string') {
              filesToDelete.push(path)
            }
          }

          if (filesToDelete.length > 0) {
            await supabaseAdmin.storage.from('rh_images').remove(filesToDelete).catch(console.error)
          }

          // Limpa colunas em perfis
          for (const p of perfisComMsg) {
            const prefs = { ...(p.preferencias || {}) }
            delete prefs.rh_mensagem_imagem_url
            delete prefs.rh_mensagem_imagem_orientacao
            delete prefs.rh_mensagem_imagem_path
            await supabaseAdmin
              .from('perfis')
              .update({
                rh_mensagem_destaque: null,
                rh_mensagem_updated_at: null,
                preferencias: prefs
              })
              .eq('id', p.id)
          }
        }

        // Limpeza completa de qualquer arquivo restante no bucket rh_images
        const { data: bucketFiles } = await supabaseAdmin.storage.from('rh_images').list('', { limit: 1000 })
        if (bucketFiles && bucketFiles.length > 0) {
          const allBucketPaths = bucketFiles.map(f => f.name)
          await supabaseAdmin.storage.from('rh_images').remove(allBucketPaths).catch(console.error)
        }
      } catch (e) {
        console.error('Erro ao limpar perfis em lote:', e)
      }

      // 2. Limpa metadados do Auth de forma segura (garantindo que nunca fique Base64 no token)
      try {
        let users: any[] = []
        let page = 1
        const perPage = 1000
        while (true) {
          const { data: listData, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage })
          if (error) break
          const pageUsers = listData?.users || []
          users = users.concat(pageUsers)
          if (pageUsers.length < perPage) break
          page++
        }

        const usersWithMessages = users.filter(u => u.user_metadata?.rh_mensagem_destaque || u.user_metadata?.rh_mensagem_imagem)

        await Promise.all(
          usersWithMessages.map(u => {
            const currentMeta = u.user_metadata || {}
            return supabaseAdmin.auth.admin.updateUserById(u.id, {
              user_metadata: {
                ...currentMeta,
                rh_mensagem_destaque: '',
                rh_mensagem_updated_at: null,
                rh_mensagem_imagem: null,
                rh_mensagem_imagem_orientacao: null
              }
            }).catch(() => {})
          })
        )
      } catch (authErr) {
        console.error('Erro ao limpar Auth em lote:', authErr)
      }

      return NextResponse.json({
        success: true,
        message: 'Todas as mensagens e imagens do RH foram apagadas com sucesso.'
      })
    }

    if (!usuario_id) {
      return NextResponse.json({ error: 'ID do usuário destinatário é obrigatório' }, { status: 400 })
    }

    // Ação para apagar individualmente a mensagem e imagem do usuário selecionado
    if (action === 'clear_user' || (mensagem === '' && imagem_base64 === '')) {
      const { data: perfilData } = await supabaseAdmin
        .from('perfis')
        .select('*')
        .eq('id', usuario_id)
        .maybeSingle()

      const currentPrefs = perfilData?.preferencias || {}
      const uploadedImagePath = currentPrefs.rh_mensagem_imagem_path

      if (uploadedImagePath) {
        await supabaseAdmin.storage.from('rh_images').remove([uploadedImagePath]).catch(console.error)
      }

      try {
        const { data: userFiles } = await supabaseAdmin.storage.from('rh_images').list('', { search: `rh_${usuario_id}` })
        if (userFiles && userFiles.length > 0) {
          await supabaseAdmin.storage.from('rh_images').remove(userFiles.map(f => f.name)).catch(console.error)
        }
      } catch (_) {}

      const updatedPrefs = { ...currentPrefs }
      delete updatedPrefs.rh_mensagem_imagem_url
      delete updatedPrefs.rh_mensagem_imagem_path
      delete updatedPrefs.rh_mensagem_imagem_orientacao

      await supabaseAdmin
        .from('perfis')
        .upsert({
          id: usuario_id,
          rh_mensagem_destaque: null,
          rh_mensagem_updated_at: null,
          preferencias: updatedPrefs
        }, { onConflict: 'id' })

      try {
        const { data: uData } = await supabaseAdmin.auth.admin.getUserById(usuario_id)
        if (uData?.user) {
          const currentMeta = uData.user.user_metadata || {}
          await supabaseAdmin.auth.admin.updateUserById(usuario_id, {
            user_metadata: {
              ...currentMeta,
              rh_mensagem_destaque: '',
              rh_mensagem_updated_at: null,
              rh_mensagem_imagem: null,
              rh_mensagem_imagem_orientacao: null
            }
          })
        }
      } catch (_) {}

      return NextResponse.json({
        success: true,
        message: 'Mensagem e anexo do colaborador foram apagados com sucesso.',
        usuario_id
      })
    }

    // Busca perfil e dados atuais
    const { data: perfilData } = await supabaseAdmin
      .from('perfis')
      .select('*')
      .eq('id', usuario_id)
      .maybeSingle()

    const currentPrefs = perfilData?.preferencias || {}
    let uploadedImageUrl: string | null = currentPrefs.rh_mensagem_imagem_url || null
    let uploadedImagePath: string | null = currentPrefs.rh_mensagem_imagem_path || null
    const chosenOrientation: 'vertical' | 'horizontal' = orientacao === 'horizontal' ? 'horizontal' : 'vertical'

    // Se houver uma nova imagem em Base64, salva no bucket rh_images (NUNCA no Auth nem no JWT)
    if (imagem_base64 && typeof imagem_base64 === 'string') {
      if (imagem_base64.trim() === '') {
        // Remoção da imagem existente
        if (uploadedImagePath) {
          await supabaseAdmin.storage.from('rh_images').remove([uploadedImagePath]).catch(console.error)
          uploadedImagePath = null
          uploadedImageUrl = null
        }
      } else if (imagem_base64.startsWith('data:image')) {
        // Remove imagem anterior se existir
        if (uploadedImagePath) {
          await supabaseAdmin.storage.from('rh_images').remove([uploadedImagePath]).catch(console.error)
        }

        const matches = imagem_base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/)
        const mimeType = matches ? matches[1] : 'image/jpeg'
        const ext = mimeType.includes('webp') ? 'webp' : (mimeType.includes('png') ? 'png' : 'jpg')
        const buffer = Buffer.from(matches ? matches[2] : imagem_base64, 'base64')
        const fileName = `rh_${usuario_id}_${Date.now()}.${ext}`

        const { error: uploadError } = await supabaseAdmin.storage
          .from('rh_images')
          .upload(fileName, buffer, {
            contentType: mimeType,
            upsert: true
          })

        if (!uploadError) {
          const { data: publicUrlData } = supabaseAdmin.storage
            .from('rh_images')
            .getPublicUrl(fileName)
          uploadedImageUrl = publicUrlData.publicUrl
          uploadedImagePath = fileName
        } else {
          console.error('[API RH Mensagens] Erro ao fazer upload no bucket rh_images:', uploadError)
        }
      }
    }

    const hasActiveContent = Boolean((mensagem && mensagem.trim()) || uploadedImageUrl)
    const nowISO = hasActiveContent ? new Date().toISOString() : null

    // Atualiza ou insere na tabela public.perfis
    const updatedPrefs = { ...currentPrefs }
    if (uploadedImageUrl && uploadedImagePath) {
      updatedPrefs.rh_mensagem_imagem_url = uploadedImageUrl
      updatedPrefs.rh_mensagem_imagem_path = uploadedImagePath
      updatedPrefs.rh_mensagem_imagem_orientacao = chosenOrientation
    } else {
      delete updatedPrefs.rh_mensagem_imagem_url
      delete updatedPrefs.rh_mensagem_imagem_path
      delete updatedPrefs.rh_mensagem_imagem_orientacao
    }

    await supabaseAdmin
      .from('perfis')
      .upsert({
        id: usuario_id,
        rh_mensagem_destaque: mensagem ? mensagem.trim() : null,
        rh_mensagem_updated_at: nowISO,
        preferencias: updatedPrefs
      }, { onConflict: 'id' })

    // Atualiza Auth apenas com texto curto e GARANTE que imagem em Base64 seja sempre nula (protege o token JWT)
    try {
      const { data: userData } = await supabaseAdmin.auth.admin.getUserById(usuario_id)
      if (userData?.user) {
        const currentMeta = userData.user.user_metadata || {}
        await supabaseAdmin.auth.admin.updateUserById(usuario_id, {
          user_metadata: {
            ...currentMeta,
            rh_mensagem_destaque: mensagem ? mensagem.trim() : '',
            rh_mensagem_updated_at: nowISO,
            rh_mensagem_imagem: null,
            rh_mensagem_imagem_orientacao: null
          }
        })
      }
    } catch (_) {}

    return NextResponse.json({
      success: true,
      message: mensagem ? 'Mensagem enviada com sucesso para o colaborador!' : 'Mensagem removida com sucesso.',
      usuario_id,
      rh_mensagem_destaque: mensagem ? mensagem.trim() : '',
      imagem_url: uploadedImageUrl,
      imagem_orientacao: chosenOrientation
    })
  } catch (error: any) {
    console.error('Erro ao salvar mensagem RH:', error)
    return NextResponse.json({ error: error.message || 'Erro ao processar mensagem' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const usuario_id = searchParams.get('usuario_id')
    const tipo = searchParams.get('tipo')
    const includeEspecial = searchParams.get('include_especial') === '1'
    const supabaseAdmin = createAdminClient()

    if (usuario_id) {
      // 1. Consulta primária na tabela public.perfis
      const { data: perfilRow } = await supabaseAdmin
        .from('perfis')
        .select('*')
        .eq('id', usuario_id)
        .maybeSingle()

      if (tipo === 'especial') {
        const espMediaTipo = perfilRow?.preferencias?.especial_mensagem_media_tipo || (perfilRow?.preferencias?.especial_mensagem_video_url ? 'video' : 'image')
        const espImgUrl = perfilRow?.preferencias?.especial_mensagem_imagem_url || ''
        const espOrientacao = perfilRow?.preferencias?.especial_mensagem_imagem_orientacao || 'vertical'
        const espImgPath = perfilRow?.preferencias?.especial_mensagem_imagem_path || ''
        const espVidUrl = perfilRow?.preferencias?.especial_mensagem_video_url || ''
        const espVidPath = perfilRow?.preferencias?.especial_mensagem_video_path || ''
        const espUpdatedAt = perfilRow?.preferencias?.especial_mensagem_updated_at || null
        const espScheduledAt = perfilRow?.preferencias?.especial_mensagem_scheduled_at || null

        const effectiveStartMs = espScheduledAt
          ? new Date(espScheduledAt).getTime()
          : (espUpdatedAt ? new Date(espUpdatedAt).getTime() : 0)

        if ((espImgUrl || espVidUrl) && effectiveStartMs && (Date.now() - effectiveStartMs > TWENTY_FOUR_HOURS_MS)) {
          const pathsToRemove = [espImgPath, espVidPath].filter((p): p is string => Boolean(p))
          if (pathsToRemove.length > 0) {
            await supabaseAdmin.storage.from('rh_images').remove(pathsToRemove).catch(console.error)
          }
          if (perfilRow) {
            const pPrefs = { ...(perfilRow.preferencias || {}) }
            delete pPrefs.especial_mensagem_media_tipo
            delete pPrefs.especial_mensagem_imagem_url
            delete pPrefs.especial_mensagem_imagem_path
            delete pPrefs.especial_mensagem_imagem_orientacao
            delete pPrefs.especial_mensagem_video_url
            delete pPrefs.especial_mensagem_video_path
            delete pPrefs.especial_mensagem_updated_at
            delete pPrefs.especial_mensagem_scheduled_at
            await supabaseAdmin.from('perfis').update({ preferencias: pPrefs }).eq('id', usuario_id)
          }
          return NextResponse.json({ usuario_id, mensagem: '', expired: true, imagem_url: null, video_url: null, scheduled_at: null })
        }

        return NextResponse.json({
          usuario_id,
          mensagem: '',
          media_tipo: espVidUrl ? 'video' : (espImgUrl ? 'image' : espMediaTipo),
          imagem_url: espImgUrl || null,
          imagem_orientacao: espOrientacao || 'vertical',
          video_url: espVidUrl || null,
          updated_at: espUpdatedAt,
          scheduled_at: espScheduledAt
        })
      }

      let msg = perfilRow?.rh_mensagem_destaque || ''
      let updatedAt = perfilRow?.rh_mensagem_updated_at
      let imgUrl = perfilRow?.preferencias?.rh_mensagem_imagem_url || ''
      let imgOrientacao = perfilRow?.preferencias?.rh_mensagem_imagem_orientacao || 'vertical'
      let imgPath = perfilRow?.preferencias?.rh_mensagem_imagem_path || ''

      // Fallback para user_metadata caso não encontre em perfis
      if (!msg) {
        const { data: authData } = await supabaseAdmin.auth.admin.getUserById(usuario_id).catch(() => ({ data: null }))
        if (authData?.user) {
          msg = authData.user.user_metadata?.rh_mensagem_destaque || ''
          updatedAt = authData.user.user_metadata?.rh_mensagem_updated_at
        }
      }

      // Verificação do ciclo de expiração de 24 horas
      if (msg && updatedAt) {
        const timeDiff = Date.now() - new Date(updatedAt).getTime()
        if (timeDiff > TWENTY_FOUR_HOURS_MS) {
          // Mensagem expirou após 24h: apaga imagem do bucket rh_images automaticamente
          if (imgPath) {
            await supabaseAdmin.storage.from('rh_images').remove([imgPath]).catch(console.error)
          }

          // Limpa registro em perfis
          if (perfilRow) {
            const pPrefs = { ...(perfilRow.preferencias || {}) }
            delete pPrefs.rh_mensagem_imagem_url
            delete pPrefs.rh_mensagem_imagem_path
            delete pPrefs.rh_mensagem_imagem_orientacao
            await supabaseAdmin
              .from('perfis')
              .update({
                rh_mensagem_destaque: null,
                rh_mensagem_updated_at: null,
                preferencias: pPrefs
              })
              .eq('id', usuario_id)
          }

          // Limpa no Auth
          try {
            const { data: uData } = await supabaseAdmin.auth.admin.getUserById(usuario_id)
            if (uData?.user) {
              const currentMeta = uData.user.user_metadata || {}
              await supabaseAdmin.auth.admin.updateUserById(usuario_id, {
                user_metadata: {
                  ...currentMeta,
                  rh_mensagem_destaque: '',
                  rh_mensagem_updated_at: null,
                  rh_mensagem_imagem: null,
                  rh_mensagem_imagem_orientacao: null
                }
              })
            }
          } catch (_) {}

          return NextResponse.json({ usuario_id, mensagem: '', expired: true, imagem_url: null })
        }
      }

      let especialPayload: { media_tipo: 'image' | 'video'; imagem_url: string | null; imagem_orientacao: string; video_url: string | null; updated_at: string | null; scheduled_at: string | null } | undefined
      if (includeEspecial) {
        let espImgUrl = perfilRow?.preferencias?.especial_mensagem_imagem_url || ''
        const espOrientacao = perfilRow?.preferencias?.especial_mensagem_imagem_orientacao || 'vertical'
        const espImgPath = perfilRow?.preferencias?.especial_mensagem_imagem_path || ''
        let espVidUrl = perfilRow?.preferencias?.especial_mensagem_video_url || ''
        const espVidPath = perfilRow?.preferencias?.especial_mensagem_video_path || ''
        let espUpdatedAt = perfilRow?.preferencias?.especial_mensagem_updated_at || null
        let espScheduledAt: string | null = perfilRow?.preferencias?.especial_mensagem_scheduled_at || null

        const effectiveStartMs = espScheduledAt
          ? new Date(espScheduledAt).getTime()
          : (espUpdatedAt ? new Date(espUpdatedAt).getTime() : 0)

        if ((espImgUrl || espVidUrl) && effectiveStartMs && (Date.now() - effectiveStartMs > TWENTY_FOUR_HOURS_MS)) {
          const pathsToRemove = [espImgPath, espVidPath].filter((p): p is string => Boolean(p))
          if (pathsToRemove.length > 0) {
            await supabaseAdmin.storage.from('rh_images').remove(pathsToRemove).catch(console.error)
          }
          if (perfilRow) {
            const pPrefs = { ...(perfilRow.preferencias || {}) }
            delete pPrefs.especial_mensagem_media_tipo
            delete pPrefs.especial_mensagem_imagem_url
            delete pPrefs.especial_mensagem_imagem_path
            delete pPrefs.especial_mensagem_imagem_orientacao
            delete pPrefs.especial_mensagem_video_url
            delete pPrefs.especial_mensagem_video_path
            delete pPrefs.especial_mensagem_updated_at
            delete pPrefs.especial_mensagem_scheduled_at
            await supabaseAdmin.from('perfis').update({ preferencias: pPrefs }).eq('id', usuario_id)
          }
          espImgUrl = ''
          espVidUrl = ''
          espUpdatedAt = null
          espScheduledAt = null
        }

        const scheduledMs = espScheduledAt ? new Date(espScheduledAt).getTime() : 0
        const isScheduledForFuture = Boolean(scheduledMs && Date.now() < scheduledMs)

        especialPayload = isScheduledForFuture
          ? {
              media_tipo: 'image',
              imagem_url: null,
              imagem_orientacao: 'vertical',
              video_url: null,
              updated_at: null,
              scheduled_at: espScheduledAt
            }
          : {
              media_tipo: espVidUrl ? 'video' : 'image',
              imagem_url: espImgUrl || null,
              imagem_orientacao: espOrientacao || 'vertical',
              video_url: espVidUrl || null,
              updated_at: espScheduledAt || espUpdatedAt,
              scheduled_at: espScheduledAt
            }
      }

      return NextResponse.json({
        usuario_id,
        mensagem: msg,
        imagem_url: imgUrl || null,
        imagem_orientacao: imgOrientacao || 'vertical',
        updated_at: updatedAt,
        ...(especialPayload ? { especial: especialPayload } : {})
      })
    }

    // Listagem de todas as mensagens ativas do RH
    const { data: perfisList } = await supabaseAdmin
      .from('perfis')
      .select('id, nome, rh_mensagem_destaque, rh_mensagem_updated_at, preferencias')
      .not('rh_mensagem_destaque', 'is', null)

    const now = Date.now()
    const validMessages: any[] = []
    const expiredToClean: any[] = []

    if (perfisList && perfisList.length > 0) {
      for (const p of perfisList) {
        const msg = p.rh_mensagem_destaque
        const updatedAt = p.rh_mensagem_updated_at
        if (msg) {
          if (updatedAt && (now - new Date(updatedAt).getTime() > TWENTY_FOUR_HOURS_MS)) {
            expiredToClean.push(p)
          } else {
            validMessages.push({
              usuario_id: p.id,
              nome: p.nome || 'Colaborador',
              mensagem: msg,
              imagem_url: p.preferencias?.rh_mensagem_imagem_url || null,
              imagem_orientacao: p.preferencias?.rh_mensagem_imagem_orientacao || 'vertical',
              updated_at: updatedAt || ''
            })
          }
        }
      }
    }

    // Limpeza automática de expirados em background
    if (expiredToClean.length > 0) {
      (async () => {
        const pathsToDelete: string[] = []
        for (const p of expiredToClean) {
          const path = p.preferencias?.rh_mensagem_imagem_path
          if (path) pathsToDelete.push(path)

          const pPrefs = { ...(p.preferencias || {}) }
          delete pPrefs.rh_mensagem_imagem_url
          delete pPrefs.rh_mensagem_imagem_path
          delete pPrefs.rh_mensagem_imagem_orientacao
          await supabaseAdmin
            .from('perfis')
            .update({
              rh_mensagem_destaque: null,
              rh_mensagem_updated_at: null,
              preferencias: pPrefs
            })
            .eq('id', p.id)

          await supabaseAdmin.auth.admin.updateUserById(p.id, {
            user_metadata: {
              rh_mensagem_destaque: '',
              rh_mensagem_updated_at: null,
              rh_mensagem_imagem: null,
              rh_mensagem_imagem_orientacao: null
            }
          }).catch(() => {})
        }

        if (pathsToDelete.length > 0) {
          await supabaseAdmin.storage.from('rh_images').remove(pathsToDelete).catch(console.error)
        }
      })().catch(console.error)
    }

    return NextResponse.json(validMessages)
  } catch (error: any) {
    console.error('Erro ao buscar mensagens RH:', error)
    return NextResponse.json({ error: error.message || 'Erro ao buscar mensagens' }, { status: 500 })
  }
}

export async function DELETE() {
  try {
    const supabaseAdmin = createAdminClient()

    // 1. Limpa todas as imagens salvas na tabela perfis e no bucket rh_images
    const { data: perfisComMsg } = await supabaseAdmin
      .from('perfis')
      .select('id, preferencias')
      .or('rh_mensagem_destaque.not.is.null,rh_mensagem_updated_at.not.is.null')

    if (perfisComMsg && perfisComMsg.length > 0) {
      const filesToDelete: string[] = []
      for (const p of perfisComMsg) {
        const path = p.preferencias?.rh_mensagem_imagem_path
        if (path && typeof path === 'string') {
          filesToDelete.push(path)
        }
      }

      if (filesToDelete.length > 0) {
        await supabaseAdmin.storage.from('rh_images').remove(filesToDelete).catch(console.error)
      }

      for (const p of perfisComMsg) {
        const prefs = { ...(p.preferencias || {}) }
        delete prefs.rh_mensagem_imagem_url
        delete prefs.rh_mensagem_imagem_orientacao
        delete prefs.rh_mensagem_imagem_path
        await supabaseAdmin
          .from('perfis')
          .update({
            rh_mensagem_destaque: null,
            rh_mensagem_updated_at: null,
            preferencias: prefs
          })
          .eq('id', p.id)
      }
    }

    // 2. Limpa no Auth
    let users: any[] = []
    let page = 1
    const perPage = 1000
    while (true) {
      const { data: listData, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage })
      if (error) throw error
      const pageUsers = listData?.users || []
      users = users.concat(pageUsers)
      if (pageUsers.length < perPage) break
      page++
    }

    const usersWithMessages = users.filter(u => u.user_metadata?.rh_mensagem_destaque || u.user_metadata?.rh_mensagem_imagem)

    await Promise.all(
      usersWithMessages.map(u => {
        const currentMeta = u.user_metadata || {}
        return supabaseAdmin.auth.admin.updateUserById(u.id, {
          user_metadata: {
            ...currentMeta,
            rh_mensagem_destaque: '',
            rh_mensagem_updated_at: null,
            rh_mensagem_imagem: null,
            rh_mensagem_imagem_orientacao: null
          }
        })
      })
    )

    return NextResponse.json({
      success: true,
      message: 'Todas as mensagens e imagens do RH foram apagadas com sucesso.',
      cleared_count: usersWithMessages.length
    })
  } catch (error: any) {
    console.error('Erro ao apagar todas as mensagens RH:', error)
    return NextResponse.json({ error: error.message || 'Erro ao apagar mensagens' }, { status: 500 })
  }
}

