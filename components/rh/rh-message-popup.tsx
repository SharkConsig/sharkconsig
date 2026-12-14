"use client"

import React, { useState, useEffect, useRef } from "react"
import { Sparkles, X, MessageSquareText, Award } from "lucide-react"
import { useAuth } from "@/context/auth-context"
import confetti from "canvas-confetti"

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000

interface PopupItem {
  tipo: 'rh' | 'especial'
  title: string
  mensagem: string
  media_tipo: 'image' | 'video'
  imagem_url: string | null
  video_url: string | null
  orientacao: 'vertical' | 'horizontal'
}

export function RHMessagePopup() {
  const { perfil, user } = useAuth()
  const [queue, setQueue] = useState<PopupItem[]>([])
  const [canCloseEspecial, setCanCloseEspecial] = useState(false)
  const scheduledTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const currentPopup = queue[0] || null

  const triggerConfetti = () => {
    try {
      confetti({
        particleCount: 90,
        spread: 80,
        origin: { y: 0.4 }
      })
    } catch {
      // ignore
    }
  }

  const checkMessageFromApi = async (userId: string, manualTipo?: 'rh' | 'especial') => {
    try {
      const res = await fetch(`/api/rh-mensagens?usuario_id=${userId}&include_especial=1`)
      if (!res.ok) return
      const data = await res.json()

      const candidates: Array<{
        tipo: 'rh' | 'especial'
        title: string
        msg: string
        mediaType: 'image' | 'video'
        img: string | null
        vid: string | null
        orient: 'vertical' | 'horizontal'
        updatedAt: string
        prefix: string
      }> = []

      const rhMsg = (data.mensagem || "").trim()
      const rhImg = data.imagem_url || null
      if (rhMsg || rhImg) {
        candidates.push({
          tipo: 'rh',
          title: 'Mensagem do RH',
          msg: rhMsg,
          mediaType: 'image',
          img: rhImg,
          vid: null,
          orient: data.imagem_orientacao === 'horizontal' ? 'horizontal' : 'vertical',
          updatedAt: data.updated_at || "",
          prefix: 'rh_msg'
        })
      }

      const esp = data.especial
      if (scheduledTimeoutRef.current) {
        clearTimeout(scheduledTimeoutRef.current)
        scheduledTimeoutRef.current = null
      }

      if (esp && (esp.imagem_url || esp.video_url)) {
        candidates.push({
          tipo: 'especial',
          title: 'Mensagem Especial',
          msg: '',
          mediaType: esp.video_url ? 'video' : 'image',
          img: esp.imagem_url || null,
          vid: esp.video_url || null,
          orient: esp.imagem_orientacao === 'horizontal' ? 'horizontal' : 'vertical',
          updatedAt: esp.updated_at || "",
          prefix: 'especial_msg'
        })
      } else if (esp?.scheduled_at) {
        const delayMs = new Date(esp.scheduled_at).getTime() - Date.now() + 500
        if (delayMs > 0 && delayMs <= 24 * 60 * 60 * 1000) {
          scheduledTimeoutRef.current = setTimeout(() => {
            checkMessageFromApi(userId, 'especial')
          }, delayMs)
        }
      }

      const toShow: PopupItem[] = []
      const now = Date.now()

      for (const c of candidates) {
        const keyToken = c.updatedAt || `${encodeURIComponent(c.msg)}_${encodeURIComponent(c.img || c.vid || "")}`
        const timestampKey = `${c.prefix}_last_shown_${userId}_${keyToken}`
        const sessionKey = `${c.prefix}_seen_${userId}_${keyToken}`

        const isForced = manualTipo === c.tipo
        const alreadySeenInSession = sessionStorage.getItem(sessionKey)
        const lastShownStr = localStorage.getItem(timestampKey)
        const lastShown = lastShownStr ? parseInt(lastShownStr, 10) : 0

        if (isForced || !alreadySeenInSession || (now - lastShown >= FOUR_HOURS_MS)) {
          localStorage.setItem(timestampKey, now.toString())
          sessionStorage.setItem(sessionKey, "true")
          toShow.push({
            tipo: c.tipo,
            title: c.title,
            mensagem: c.msg,
            media_tipo: c.mediaType,
            imagem_url: c.img,
            video_url: c.vid,
            orientacao: c.orient
          })
        }
      }

      if (toShow.length > 0) {
        setQueue(prev => {
          const existingTypes = new Set(prev.map(p => p.tipo))
          const filtered = toShow.filter(item => manualTipo === item.tipo || !existingTypes.has(item.tipo))
          const next = [...prev.filter(p => p.tipo !== manualTipo), ...filtered]
          return next
        })
        triggerConfetti()
      }
    } catch (e) {
      console.warn("Erro ao verificar mensagem do RH:", e)
    }
  }

  useEffect(() => {
    const userId = perfil?.id || user?.id
    if (!userId) return

    checkMessageFromApi(userId)

    const interval = setInterval(() => {
      checkMessageFromApi(userId)
    }, 60 * 1000)

    return () => {
      clearInterval(interval)
      if (scheduledTimeoutRef.current) {
        clearTimeout(scheduledTimeoutRef.current)
        scheduledTimeoutRef.current = null
      }
    }
  }, [perfil?.id, user?.id, perfil?.rh_mensagem_destaque])

  // Listen for real-time celebration update events (e.g., when RH sends a new message)
  useEffect(() => {
    const handleUpdate = (event: Event) => {
      const userId = perfil?.id || user?.id
      if (userId) {
        const customDetail = (event as CustomEvent<{ tipo?: 'rh' | 'especial' }>).detail
        checkMessageFromApi(userId, customDetail?.tipo || 'rh')
      }
    }

    window.addEventListener("shark_hr_celebration_updated", handleUpdate)
    return () => window.removeEventListener("shark_hr_celebration_updated", handleUpdate)
  }, [perfil?.id, user?.id])

  const popupMediaKey = currentPopup ? `${currentPopup.tipo}:${currentPopup.imagem_url || ''}:${currentPopup.video_url || ''}` : ''

  useEffect(() => {
    if (!currentPopup || currentPopup.tipo !== 'especial') {
      setCanCloseEspecial(true)
      return
    }
    setCanCloseEspecial(false)
    const timer = setTimeout(() => {
      setCanCloseEspecial(true)
    }, 15000)
    return () => clearTimeout(timer)
  }, [popupMediaKey])

  useEffect(() => {
    if (!currentPopup) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (currentPopup.tipo === 'especial' && !canCloseEspecial) return
        setQueue(prev => prev.slice(1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [currentPopup, canCloseEspecial])

  if (!currentPopup || (!currentPopup.mensagem && !currentPopup.imagem_url && !currentPopup.video_url)) return null

  const isLocked = currentPopup.tipo === 'especial' && !canCloseEspecial

  const handleClose = () => {
    if (isLocked) return
    setQueue(prev => prev.slice(1))
  }

  return (
    <div 
      onClick={handleClose}
      className={`fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-in fade-in duration-300 ${
        isLocked ? 'cursor-default' : 'cursor-pointer'
      }`}
    >
      {currentPopup.tipo === 'especial' ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative cursor-default animate-in zoom-in-95 duration-200 ${
            currentPopup.media_tipo === 'video'
              ? 'w-[min(560px,92vw,calc(90vh*0.5625))] aspect-[9/16]'
              : currentPopup.orientacao === 'horizontal'
                ? 'w-[min(896px,92vw,calc(90vh*1.3333))] aspect-[1448/1086]'
                : 'w-[min(560px,92vw,calc(90vh*0.8))] aspect-[1080/1350]'
          }`}
        >
          {canCloseEspecial && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Fechar"
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-slate-950/80 hover:bg-slate-950 text-white border border-white/20 shadow-lg flex items-center justify-center transition-all cursor-pointer z-20 animate-in fade-in duration-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {currentPopup.media_tipo === 'video' && currentPopup.video_url ? (
            <video
              src={currentPopup.video_url}
              controls
              autoPlay
              playsInline
              className="w-full h-full object-cover rounded-2xl shadow-2xl bg-black"
            />
          ) : currentPopup.imagem_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={currentPopup.imagem_url}
              alt={currentPopup.title}
              className="w-full h-full object-cover rounded-2xl shadow-2xl"
            />
          ) : null}
        </div>
      ) : (
        <div 
          onClick={(e) => e.stopPropagation()}
          className={`bg-white border border-slate-200 rounded-3xl shadow-2xl w-full ${
            currentPopup.orientacao === 'horizontal' ? 'max-w-lg' : 'max-w-md'
          } overflow-hidden flex flex-col transform animate-in zoom-in-95 duration-200 cursor-default max-h-[92vh]`}
        >
          
          {/* Header Decorator */}
          <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 px-6 py-5 text-slate-950 flex items-center justify-between relative overflow-hidden shrink-0">
            <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-white/10 blur-xl pointer-events-none" />
            
            <div className="flex items-center gap-3.5 z-10">
              <div className="w-11 h-11 rounded-2xl bg-slate-950 text-amber-400 flex items-center justify-center shadow-lg border border-amber-400/30 shrink-0">
                <Award className="w-5 h-5 animate-bounce" />
              </div>
              <div>
                <h3 className="text-base font-black uppercase tracking-tight text-slate-950 leading-tight">
                  {currentPopup.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="w-8 h-8 rounded-full bg-slate-950/20 hover:bg-slate-950/30 flex items-center justify-center text-slate-950 transition-all cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Content Body */}
          <div className="p-5 sm:p-6 text-center space-y-4 overflow-y-auto">
            {/* Saudação */}
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                Olá, {perfil?.nome?.split(" ")[0] || "Colaborador"}!
              </h4>
            </div>

            {/* Imagem em Destaque respeitando as Proporções (1024x1536 ou Paisagem 1448x1086) */}
            {currentPopup.imagem_url && (
              <div className="w-full flex justify-center bg-slate-950/90 rounded-2xl p-2.5 shadow-inner overflow-hidden border border-slate-200">
                <div className={`relative overflow-hidden rounded-xl shadow-lg bg-black ${
                  currentPopup.orientacao === 'vertical'
                    ? 'aspect-[1024/1536] max-h-[420px] w-auto'
                    : 'aspect-[1448/1086] w-full max-h-[320px]'
                }`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentPopup.imagem_url}
                    alt={currentPopup.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            )}

            {/* Mensagem de Texto */}
            {currentPopup.mensagem && (
              <div className="p-4 bg-amber-50/60 border border-amber-200/70 rounded-2xl shadow-inner text-slate-800 text-left">
                <div className="flex items-start gap-2.5">
                  <MessageSquareText className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-sm font-semibold leading-relaxed italic text-slate-900">
                    &ldquo;{currentPopup.mensagem}&rdquo;
                  </p>
                </div>
              </div>
            )}
          </div>

        </div>
      )}
    </div>
  )
}
