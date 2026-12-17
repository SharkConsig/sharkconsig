"use client"

import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select"
import { Lock, Camera, Pencil, Loader2, Eye, EyeOff, X, Move, Users, Calendar, Clock } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import Image from "next/image"
import { useState, useEffect, useRef } from "react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { useSidebar } from "@/context/sidebar-context"
import { useAuth } from "@/context/auth-context"
import { cn } from "@/lib/utils"

interface UsuarioData {
  id: string
  nome: string
  username: string
  funcao: string
  regime_contratacao?: string
  avatar_url?: string
  foto_campanha_url?: string
  foto_campanha_agendada_url?: string
  foto_campanha_agendada_at?: string
  foto_proposta_url?: string
  supervisor_id?: string
}

const formatIsoToLocalScheduleInputs = (iso?: string | null): { date: string; time: string } => {
  if (!iso) return { date: "", time: "" }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { date: "", time: "" }
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  const hh = String(d.getHours()).padStart(2, "0")
  const min = String(d.getMinutes()).padStart(2, "0")
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` }
}

interface NovoUsuarioModalProps {
  isOpen: boolean
  onClose: () => void
  usuario?: UsuarioData
}

const CAMPAIGN_TARGET_REGIMES = ["CLT", "ESTÁGIO", "PJ"]

const CAMPAIGN_TARGET_ROLES = [
  "Corretor",
  "Estágio",
  "Processo Seletivo",
  "Supervisor",
  "Operacional",
  "Monitoramento",
  "Recursos Humanos",
  "Administrador",
  "Desenvolvedor",
]

export function NovoUsuarioModal({ isOpen, onClose, usuario }: NovoUsuarioModalProps) {
  const { isCollapsed } = useSidebar()
  const { user: currentUser, refreshPerfil } = useAuth()
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [formData, setFormData] = useState({
    nome_completo: "",
    username: "",
    funcao: "",
    regime_contratacao: "",
    senha: "",
    avatar_url: "",
    foto_campanha_url: "",
    foto_proposta_url: "",
    supervisor_id: ""
  })
  const [supervisores, setSupervisores] = useState<{ id: string, nome: string }[]>([])
  
  // Profile Photo State
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [originalAvatarSrc, setOriginalAvatarSrc] = useState<string | null>(null)
  const [cropAvatar, setCropAvatar] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 })
  const avatarContainerRef = useRef<HTMLDivElement | null>(null)

  // Campaign Photo State
  const [selectedCampanhaFile, setSelectedCampanhaFile] = useState<File | null>(null)
  const [previewCampanhaUrl, setPreviewCampanhaUrl] = useState<string | null>(null)
  const [originalCampanhaSrc, setOriginalCampanhaSrc] = useState<string | null>(null)
  const [cropCampanha, setCropCampanha] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 })
  const [applyCampaignToAll, setApplyCampaignToAll] = useState(false)
  const [campaignTargetMode, setCampaignTargetMode] = useState<"todos" | "interno" | "filtro">("todos")
  const [campaignTargetRegimes, setCampaignTargetRegimes] = useState<string[]>([])
  const [campaignTargetFuncoes, setCampaignTargetFuncoes] = useState<string[]>([])
  const [includeDevPj, setIncludeDevPj] = useState(true)
  const [scheduleCampaignEnabled, setScheduleCampaignEnabled] = useState(false)
  const [campaignScheduledDate, setCampaignScheduledDate] = useState("")
  const [campaignScheduledTime, setCampaignScheduledTime] = useState("")
  const [scheduledCampanhaUrl, setScheduledCampanhaUrl] = useState<string | null>(null)
  const [existingActiveCampanhaUrl, setExistingActiveCampanhaUrl] = useState<string | null>(null)
  const [cancelExistingSchedule, setCancelExistingSchedule] = useState(false)
  const campanhaContainerRef = useRef<HTMLDivElement | null>(null)

  // Proposal Photo State
  const [selectedPropostaFile, setSelectedPropostaFile] = useState<File | null>(null)
  const [previewPropostaUrl, setPreviewPropostaUrl] = useState<string | null>(null)
  const [originalPropostaSrc, setOriginalPropostaSrc] = useState<string | null>(null)
  const [cropProposta, setCropProposta] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 })
  const propostaContainerRef = useRef<HTMLDivElement | null>(null)

  // Drag & Reposition State
  const [activeDragField, setActiveDragField] = useState<'avatar' | 'campanha' | 'proposta' | null>(null)
  const dragStartRef = useRef<{ clientX: number; clientY: number; startX: number; startY: number } | null>(null)

  // Função utilitária para aplicar o recorte exato do enquadramento no Canvas
  const processCropToFile = (
    imageSrc: string,
    targetW: number,
    targetH: number,
    cropPos: { x: number; y: number },
    fileName: string,
    fileType: string = "image/jpeg"
  ): Promise<{ file: File; dataUrl: string }> => {
    return new Promise((resolve, reject) => {
      const img = new window.Image()
      img.crossOrigin = "anonymous"
      img.onload = () => {
        try {
          const targetAspect = targetW / targetH
          const canvas = document.createElement("canvas")
          canvas.width = targetW
          canvas.height = targetH
          const ctx = canvas.getContext("2d")
          if (!ctx) {
            reject(new Error("Canvas indisponível"))
            return
          }

          const srcAspect = img.width / img.height
          let sW = img.width
          let sH = img.height
          let sX = 0
          let sY = 0

          const posX = Math.max(0, Math.min(1, cropPos.x))
          const posY = Math.max(0, Math.min(1, cropPos.y))

          if (srcAspect > targetAspect) {
            sW = img.height * targetAspect
            sX = (img.width - sW) * posX
          } else {
            sH = img.width / targetAspect
            sY = (img.height - sH) * posY
          }

          const isPng = fileType.includes("png") || fileName.toLowerCase().endsWith(".png")
          if (isPng) {
            ctx.clearRect(0, 0, targetW, targetH)
          } else {
            ctx.fillStyle = "#ffffff"
            ctx.fillRect(0, 0, targetW, targetH)
          }

          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = "high"
          ctx.drawImage(img, sX, sY, sW, sH, 0, 0, targetW, targetH)

          const outputType = isPng ? "image/png" : "image/jpeg"
          const quality = isPng ? undefined : 0.9

          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error("Falha ao gerar blob"))
              return
            }
            const finalFile = new File([blob], fileName, { type: outputType })
            const dataUrl = canvas.toDataURL(outputType, quality)
            resolve({ file: finalFile, dataUrl })
          }, outputType, quality)
        } catch (err) {
          reject(err)
        }
      }
      img.onerror = (e) => reject(e)
      img.src = imageSrc
    })
  }

  // Interatividade de Enquadramento (Pan / Arraste)
  const handleDragStart = (field: 'avatar' | 'campanha' | 'proposta', clientX: number, clientY: number) => {
    setActiveDragField(field)
    let startCrop = { x: 0.5, y: 0.5 }
    if (field === 'avatar') startCrop = cropAvatar
    else if (field === 'campanha') startCrop = cropCampanha
    else if (field === 'proposta') startCrop = cropProposta

    dragStartRef.current = {
      clientX,
      clientY,
      startX: startCrop.x,
      startY: startCrop.y
    }
  }

  const handleDragMove = (field: 'avatar' | 'campanha' | 'proposta', clientX: number, clientY: number) => {
    if (activeDragField !== field || !dragStartRef.current) return

    let container: HTMLDivElement | null = null
    if (field === 'avatar') container = avatarContainerRef.current
    else if (field === 'campanha') container = campanhaContainerRef.current
    else if (field === 'proposta') container = propostaContainerRef.current

    const rect = container?.getBoundingClientRect()
    const factorX = (rect?.width || 128) * 0.95
    const factorY = (rect?.height || 128) * 0.95

    const deltaX = clientX - dragStartRef.current.clientX
    const deltaY = clientY - dragStartRef.current.clientY

    const newX = Math.max(0, Math.min(1, dragStartRef.current.startX - (deltaX / factorX)))
    const newY = Math.max(0, Math.min(1, dragStartRef.current.startY - (deltaY / factorY)))

    if (field === 'avatar') setCropAvatar({ x: newX, y: newY })
    else if (field === 'campanha') setCropCampanha({ x: newX, y: newY })
    else if (field === 'proposta') setCropProposta({ x: newX, y: newY })
  }

  const handleDragEnd = async (field: 'avatar' | 'campanha' | 'proposta') => {
    if (activeDragField !== field) return
    setActiveDragField(null)
    dragStartRef.current = null

    try {
      if (field === 'avatar') {
        const src = originalAvatarSrc || previewUrl
        if (src) {
          const name = selectedFile?.name || `${formData.username || 'avatar'}.jpg`
          const { file, dataUrl } = await processCropToFile(src, 512, 512, cropAvatar, name, selectedFile?.type || 'image/jpeg')
          setSelectedFile(file)
          setPreviewUrl(dataUrl)
        }
      } else if (field === 'campanha') {
        const src = originalCampanhaSrc || previewCampanhaUrl
        if (src) {
          const name = selectedCampanhaFile?.name || `campanha-${formData.username || 'user'}.jpg`
          const { file, dataUrl } = await processCropToFile(src, 640, 465, cropCampanha, name, selectedCampanhaFile?.type || 'image/jpeg')
          setSelectedCampanhaFile(file)
          setPreviewCampanhaUrl(dataUrl)
        }
      } else if (field === 'proposta') {
        const src = originalPropostaSrc || previewPropostaUrl
        if (src) {
          const name = selectedPropostaFile?.name || `proposta-${formData.username || 'user'}.png`
          const { file, dataUrl } = await processCropToFile(src, 640, 465, cropProposta, name, selectedPropostaFile?.type || 'image/png')
          setSelectedPropostaFile(file)
          setPreviewPropostaUrl(dataUrl)
        }
      }
    } catch (err) {
      console.error(`Erro ao enquadrar imagem de ${field}:`, err)
    }
  }

  useEffect(() => {
    if (usuario && isOpen) {
      setFormData({
        nome_completo: usuario.nome || "",
        username: usuario.username || "",
        funcao: usuario.funcao || "",
        regime_contratacao: usuario.regime_contratacao || "",
        senha: "", // Não mostramos a senha atual por segurança
        avatar_url: usuario.avatar_url || "",
        foto_campanha_url: usuario.foto_campanha_url || "",
        foto_proposta_url: usuario.foto_proposta_url || "",
        supervisor_id: usuario.supervisor_id || (usuario.supervisor_nome === "Nenhum" ? "nenhum" : (usuario.supervisor_nome || "nenhum"))
      })
      setPreviewUrl(usuario.avatar_url || null)
      setOriginalAvatarSrc(usuario.avatar_url || null)
      setCropAvatar({ x: 0.5, y: 0.5 })

      const hasFutureSchedule = Boolean(
        usuario.foto_campanha_agendada_url &&
        usuario.foto_campanha_agendada_at &&
        new Date(usuario.foto_campanha_agendada_at).getTime() > Date.now()
      )
      setExistingActiveCampanhaUrl(usuario.foto_campanha_url || null)
      setPreviewCampanhaUrl(usuario.foto_campanha_url || (hasFutureSchedule ? (usuario.foto_campanha_agendada_url || null) : null))
      setOriginalCampanhaSrc(usuario.foto_campanha_url || (hasFutureSchedule ? (usuario.foto_campanha_agendada_url || null) : null))
      setCropCampanha({ x: 0.5, y: 0.5 })
      setApplyCampaignToAll(false)
      setCampaignTargetMode("todos")
      setCampaignTargetRegimes([])
      setCampaignTargetFuncoes([])
      setIncludeDevPj(true)
      setCancelExistingSchedule(false)
      if (hasFutureSchedule) {
        const localSched = formatIsoToLocalScheduleInputs(usuario.foto_campanha_agendada_at)
        setScheduledCampanhaUrl(usuario.foto_campanha_agendada_url || null)
        setScheduleCampaignEnabled(Boolean(localSched.date && localSched.time))
        setCampaignScheduledDate(localSched.date)
        setCampaignScheduledTime(localSched.time)
      } else {
        setScheduledCampanhaUrl(null)
        setScheduleCampaignEnabled(false)
        setCampaignScheduledDate("")
        setCampaignScheduledTime("")
      }

      setPreviewPropostaUrl(usuario.foto_proposta_url || null)
      setOriginalPropostaSrc(usuario.foto_proposta_url || null)
      setCropProposta({ x: 0.5, y: 0.5 })
    } else if (!usuario && isOpen) {
      setFormData({
        nome_completo: "",
        username: "",
        funcao: "",
        regime_contratacao: "",
        senha: "",
        avatar_url: "",
        foto_campanha_url: "",
        foto_proposta_url: "",
        supervisor_id: "nenhum"
      })
      setPreviewUrl(null)
      setSelectedFile(null)
      setOriginalAvatarSrc(null)
      setCropAvatar({ x: 0.5, y: 0.5 })

      setPreviewCampanhaUrl(null)
      setSelectedCampanhaFile(null)
      setOriginalCampanhaSrc(null)
      setCropCampanha({ x: 0.5, y: 0.5 })
      setApplyCampaignToAll(false)
      setCampaignTargetMode("todos")
      setCampaignTargetRegimes([])
      setCampaignTargetFuncoes([])
      setIncludeDevPj(true)
      setExistingActiveCampanhaUrl(null)
      setScheduledCampanhaUrl(null)
      setScheduleCampaignEnabled(false)
      setCampaignScheduledDate("")
      setCampaignScheduledTime("")
      setCancelExistingSchedule(false)

      setPreviewPropostaUrl(null)
      setSelectedPropostaFile(null)
      setOriginalPropostaSrc(null)
      setCropProposta({ x: 0.5, y: 0.5 })
    }
  }, [usuario, isOpen])

  useEffect(() => {
    async function fetchSupervisores() {
      try {
        const response = await fetch("/api/usuarios")
        if (response.ok) {
          const data: UsuarioData[] = await response.json()
          const supers = data.filter((u: UsuarioData) => {
            const func = (u.funcao || '').toLowerCase()
            return (
              func.includes("supervis") || 
              func.includes("admin") || 
              func.includes("gest") || 
              func.includes("diretor") || 
              func.includes("gerent") || 
              func.includes("ceo")
            )
          })

          const mapped = supers.map((s: UsuarioData) => ({ id: s.id, nome: s.nome }))

          // Se o usuário editado tem um supervisor_id ou supervisor_nome que não está na lista filtrada, adiciona para garantir a exibição do nome
          if (usuario?.supervisor_id && !mapped.some((s: { id: string }) => s.id === usuario.supervisor_id)) {
            const foundInAll = data.find((u: UsuarioData) => u.id === usuario.supervisor_id)
            mapped.push({
              id: usuario.supervisor_id,
              nome: foundInAll?.nome || usuario.supervisor_nome || "Supervisor"
            })
          }
          setSupervisores(mapped)
        }
      } catch (error) {
        console.error("Erro ao buscar supervisores:", error)
      }
    }
    if (isOpen) {
      fetchSupervisores()
    }
  }, [isOpen, usuario])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 6 * 1024 * 1024) { 
        toast.error("A imagem deve ter menos de 6MB")
        return
      }
      
      setSelectedFile(file)
      const reader = new FileReader()
      reader.onloadend = () => {
        const raw = reader.result as string
        setOriginalAvatarSrc(raw)
        setPreviewUrl(raw)
        setCropAvatar({ x: 0.5, y: 0.5 })
      }
      reader.readAsDataURL(file)
    }
  }

  const removeFile = () => {
    setSelectedFile(null)
    setPreviewUrl(null)
    setOriginalAvatarSrc(null)
    setCropAvatar({ x: 0.5, y: 0.5 })
  }

  const handleCampanhaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 6 * 1024 * 1024) { 
        toast.error("A imagem deve ter menos de 6MB")
        return
      }
      
      setSelectedCampanhaFile(file)
      const reader = new FileReader()
      reader.onloadend = () => {
        const raw = reader.result as string
        setOriginalCampanhaSrc(raw)
        setPreviewCampanhaUrl(raw)
        setCropCampanha({ x: 0.5, y: 0.5 })
      }
      reader.readAsDataURL(file)
    }
  }

  const removeCampanhaFile = () => {
    setSelectedCampanhaFile(null)
    setPreviewCampanhaUrl(null)
    setOriginalCampanhaSrc(null)
    setCropCampanha({ x: 0.5, y: 0.5 })
    setExistingActiveCampanhaUrl(null)
    setScheduledCampanhaUrl(null)
    setScheduleCampaignEnabled(false)
    setCampaignScheduledDate("")
    setCampaignScheduledTime("")
    if (usuario?.foto_campanha_agendada_at) {
      setCancelExistingSchedule(true)
    }
    setApplyCampaignToAll(false)
    setCampaignTargetMode("todos")
    setCampaignTargetRegimes([])
    setCampaignTargetFuncoes([])
    setIncludeDevPj(true)
  }

  const handlePropostaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 6 * 1024 * 1024) { 
        toast.error("A imagem deve ter menos de 6MB")
        return
      }
      
      setSelectedPropostaFile(file)
      const reader = new FileReader()
      reader.onloadend = () => {
        const raw = reader.result as string
        setOriginalPropostaSrc(raw)
        setPreviewPropostaUrl(raw)
        setCropProposta({ x: 0.5, y: 0.5 })
      }
      reader.readAsDataURL(file)
    }
  }

  const removePropostaFile = () => {
    setSelectedPropostaFile(null)
    setPreviewPropostaUrl(null)
    setOriginalPropostaSrc(null)
    setCropProposta({ x: 0.5, y: 0.5 })
  }

  const uploadAvatar = async (file: File, username: string) => {
    try {
      const fileExt = file.name.split('.').pop()
      const fileName = `${username}-${Math.random().toString(36).substring(2)}.${fileExt}`
      const filePath = `profiles/${fileName}`

      const { error } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { 
          upsert: true,
          contentType: file.type
        })

      if (error) {
        if (error.message.includes('bucket not found')) {
          throw new Error("Bucket 'avatars' não encontrado. Crie-o no Supabase.")
        }
        throw error
      }

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath)

      return publicUrl
    } catch (error) {
      console.error("Erro no upload:", error)
      throw error
    }
  }

  const uploadFotoCampanha = async (file: File, username: string) => {
    try {
      const fileExt = file.name.split('.').pop()
      const fileName = `campanha-${username}-${Math.random().toString(36).substring(2)}.${fileExt}`
      const filePath = `profiles/${fileName}`

      const { error } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { 
          upsert: true,
          contentType: file.type
        })

      if (error) {
        if (error.message.includes('bucket not found')) {
          throw new Error("Bucket 'avatars' não encontrado. Crie-o no Supabase.")
        }
        throw error
      }

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath)

      return publicUrl
    } catch (error) {
      console.error("Erro no upload da foto de campanha:", error)
      throw error
    }
  }

  const uploadFotoProposta = async (file: File, username: string) => {
    try {
      const fileExt = file.name.split('.').pop()
      const fileName = `proposta-${username}-${Math.random().toString(36).substring(2)}.${fileExt}`
      const filePath = `profiles/${fileName}`

      const { error } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { 
          upsert: true,
          contentType: file.type
        })

      if (error) {
        if (error.message.includes('bucket not found')) {
          throw new Error("Bucket 'avatars' não encontrado. Crie-o no Supabase.")
        }
        throw error
      }

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath)

      return publicUrl
    } catch (error) {
      console.error("Erro no upload da foto de proposta:", error)
      throw error
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // Na edição a senha é opcional
    if (!formData.nome_completo || !formData.username || !formData.funcao || !formData.regime_contratacao || (!usuario && !formData.senha)) {
      toast.error("Preencha todos os campos obrigatórios")
      return
    }

    if (
      applyCampaignToAll &&
      campaignTargetMode === "filtro" &&
      campaignTargetRegimes.length === 0 &&
      campaignTargetFuncoes.length === 0
    ) {
      toast.error("Selecione pelo menos um regime ou função para replicar a Foto Campanha")
      return
    }

    let scheduledAtIso: string | null = null
    if (scheduleCampaignEnabled) {
      if (!selectedCampanhaFile && !previewCampanhaUrl && !scheduledCampanhaUrl) {
        toast.error("Selecione uma Foto Campanha para agendar a publicação")
        return
      }
      if (!campaignScheduledDate || !campaignScheduledTime) {
        toast.error("Informe a data e o horário para agendar a Foto Campanha")
        return
      }
      const scheduledLocal = new Date(`${campaignScheduledDate}T${campaignScheduledTime}:00`)
      if (Number.isNaN(scheduledLocal.getTime()) || scheduledLocal.getTime() <= Date.now()) {
        toast.error("Selecione uma data e horário futuros para agendar a Foto Campanha")
        return
      }
      scheduledAtIso = scheduledLocal.toISOString()
    }

    setIsLoading(true)
    let finalAvatarUrl = selectedFile ? formData.avatar_url : (previewUrl ? formData.avatar_url : "")
    let finalFotoCampanhaUrl = selectedCampanhaFile ? formData.foto_campanha_url : (previewCampanhaUrl ? formData.foto_campanha_url : "")
    let finalScheduledCampanhaUrl = ""
    let finalFotoPropostaUrl = selectedPropostaFile ? formData.foto_proposta_url : (previewPropostaUrl ? formData.foto_proposta_url : "")

    try {
      if (selectedFile) {
        try {
          finalAvatarUrl = await uploadAvatar(selectedFile, formData.username)
        } catch (uploadErr: unknown) {
          const msg = uploadErr instanceof Error ? uploadErr.message : "Erro desconhecido";
          toast.error(`Erro no upload da foto: ${msg}`)
          setIsLoading(false)
          return
        }
      }

      if (selectedCampanhaFile) {
        try {
          const uploadedUrl = await uploadFotoCampanha(selectedCampanhaFile, formData.username)
          if (scheduleCampaignEnabled && scheduledAtIso) {
            finalScheduledCampanhaUrl = uploadedUrl
            finalFotoCampanhaUrl = existingActiveCampanhaUrl || ""
          } else {
            finalFotoCampanhaUrl = uploadedUrl
          }
        } catch (uploadCampanhaErr: unknown) {
          const msg = uploadCampanhaErr instanceof Error ? uploadCampanhaErr.message : "Erro desconhecido";
          toast.error(`Erro no upload da foto de campanha: ${msg}`)
          setIsLoading(false)
          return
        }
      } else if (scheduleCampaignEnabled && scheduledAtIso) {
        finalScheduledCampanhaUrl = scheduledCampanhaUrl || previewCampanhaUrl || formData.foto_campanha_url || ""
        finalFotoCampanhaUrl = existingActiveCampanhaUrl || ""
      }

      if (selectedPropostaFile) {
        try {
          finalFotoPropostaUrl = await uploadFotoProposta(selectedPropostaFile, formData.username)
        } catch (uploadPropostaErr: unknown) {
          const msg = uploadPropostaErr instanceof Error ? uploadPropostaErr.message : "Erro desconhecido";
          toast.error(`Erro no upload da foto de proposta: ${msg}`)
          setIsLoading(false)
          return
        }
      }

      const isEdit = !!usuario
      const endpoint = isEdit ? "/api/usuarios" : "/api/create-user"
      const method = isEdit ? "PUT" : "POST"

      // Busca o nome do supervisor se houver um selecionado
      const isNenhum = !formData.supervisor_id || formData.supervisor_id === "nenhum"
      const selectedSup = isNenhum 
        ? null 
        : supervisores.find(s => s.id === formData.supervisor_id || s.nome === formData.supervisor_id)

      const finalSupervisorId = isNenhum ? null : (selectedSup ? selectedSup.id : formData.supervisor_id)
      const finalSupervisorNome = isNenhum ? "Nenhum" : (selectedSup ? selectedSup.nome : "Nenhum")

      const campaignUrlForReplication = (scheduleCampaignEnabled && scheduledAtIso)
        ? finalScheduledCampanhaUrl
        : finalFotoCampanhaUrl
      const shouldReplicateCampaign = Boolean(applyCampaignToAll && campaignUrlForReplication)
      const replicateFuncoes =
        shouldReplicateCampaign && campaignTargetMode === "filtro"
          ? campaignTargetFuncoes
          : []
      const replicateRegimes =
        shouldReplicateCampaign && campaignTargetMode === "interno"
          ? ["CLT", "ESTÁGIO"]
          : shouldReplicateCampaign && campaignTargetMode === "filtro"
            ? campaignTargetRegimes
            : []
      const replicateIncludeDevPj =
        shouldReplicateCampaign &&
        (campaignTargetMode === "interno" ||
          (campaignTargetMode === "filtro" &&
            campaignTargetRegimes.length > 0 &&
            !campaignTargetRegimes.includes("PJ") &&
            includeDevPj))

      const shouldCancelSchedule = !scheduleCampaignEnabled && (cancelExistingSchedule || Boolean(usuario?.foto_campanha_agendada_at))

      const payload = isEdit 
        ? { 
            ...formData, 
            id: usuario.id, 
            avatar_url: finalAvatarUrl, 
            foto_campanha_url: finalFotoCampanhaUrl,
            foto_campanha_agendada_url: scheduledAtIso ? finalScheduledCampanhaUrl : "",
            foto_campanha_agendada_at: scheduledAtIso || "",
            cancelar_agendamento_campanha: shouldCancelSchedule,
            foto_proposta_url: finalFotoPropostaUrl,
            password: formData.senha || undefined,
            supervisor_id: finalSupervisorId,
            supervisor_nome: finalSupervisorNome,
            aplicar_campanha_todos: shouldReplicateCampaign,
            campanha_funcoes_alvo: replicateFuncoes,
            campanha_regimes_alvo: replicateRegimes,
            campanha_incluir_dev_pj: replicateIncludeDevPj,
          }
        : { 
            ...formData, 
            avatar_url: finalAvatarUrl, 
            foto_campanha_url: finalFotoCampanhaUrl,
            foto_campanha_agendada_url: scheduledAtIso ? finalScheduledCampanhaUrl : "",
            foto_campanha_agendada_at: scheduledAtIso || "",
            foto_proposta_url: finalFotoPropostaUrl, 
            supervisor_id: finalSupervisorId,
            supervisor_nome: finalSupervisorNome,
            aplicar_campanha_todos: shouldReplicateCampaign,
            campanha_funcoes_alvo: replicateFuncoes,
            campanha_regimes_alvo: replicateRegimes,
            campanha_incluir_dev_pj: replicateIncludeDevPj,
          }

      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || `Erro ao ${isEdit ? 'atualizar' : 'criar'} usuário`)
      }

      const replicatedCount = Number(result.campaignReplicatedCount) || 0
      const scheduledOthersCount = Number(result.campaignScheduledCount) || 0
      if (result.campaignScheduledAt) {
        const { date: dStr, time: tStr } = formatIsoToLocalScheduleInputs(result.campaignScheduledAt)
        const formattedDateTime = dStr && tStr ? `${dStr.split('-').reverse().join('/')} às ${tStr}` : ""
        toast.success(
          scheduledOthersCount > 0
            ? `Foto Campanha agendada para ${formattedDateTime} para este e mais ${scheduledOthersCount} usuário(s) ativo(s)! A foto atual será mantida até o horário programado.`
            : `Foto Campanha agendada para ${formattedDateTime}! A foto atual será mantida até o horário programado.`
        )
      } else if (replicatedCount > 0) {
        toast.success(
          `${isEdit ? "Usuário atualizado" : "Usuário criado"} e Foto Campanha aplicada para mais ${replicatedCount} usuário(s) ativo(s)!`
        )
      } else {
        toast.success(isEdit ? "Usuário atualizado com sucesso!" : "Usuário criado com sucesso!")
      }
      
      if (currentUser && ((isEdit && usuario && usuario.id === currentUser.id) || replicatedCount > 0 || scheduledOthersCount > 0)) {
        try {
          await refreshPerfil()
        } catch (refreshErr) {
          console.error("Erro ao atualizar perfil local:", refreshErr)
        }
      }

      if (!isEdit) {
        setFormData({
          nome_completo: "",
          username: "",
          funcao: "",
          regime_contratacao: "",
          senha: "",
          avatar_url: "",
          foto_campanha_url: "",
          foto_proposta_url: "",
          supervisor_id: ""
        })
      }
      setSelectedFile(null)
      setPreviewUrl(null)
      setSelectedCampanhaFile(null)
      setPreviewCampanhaUrl(null)
      setApplyCampaignToAll(false)
      setCampaignTargetMode("todos")
      setCampaignTargetFuncoes([])
      setScheduleCampaignEnabled(false)
      setCampaignScheduledDate("")
      setCampaignScheduledTime("")
      setScheduledCampanhaUrl(null)
      setExistingActiveCampanhaUrl(null)
      setCancelExistingSchedule(false)
      setSelectedPropostaFile(null)
      setPreviewPropostaUrl(null)
      onClose()
    } catch (error: unknown) {
      console.error("Erro ao salvar usuário:", error)
      const message = error instanceof Error ? error.message : "Erro ao salvar usuário";
      toast.error(message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent 
        className={cn(
          "sm:max-w-[750px] p-0 overflow-hidden border-none rounded-2xl shadow-2xl max-h-[95vh] flex flex-col transition-all duration-300 ease-in-out",
          isCollapsed ? "lg:ml-[40px]" : "lg:ml-[128px]"
        )}
      >
        <form onSubmit={handleSubmit} className="flex flex-col h-full overflow-hidden">
          <div className="p-8 space-y-8 overflow-y-auto custom-scrollbar flex-1">
            <DialogHeader className="space-y-1">
              <DialogTitle className="text-[16.5px] font-black text-slate-800 uppercase tracking-widest">
                {usuario ? 'EDITAR USUÁRIO' : 'NOVO USUÁRIO'}
              </DialogTitle>
              <DialogDescription className="text-[11px] font-medium text-slate-500">
                {usuario 
                  ? 'Atualize as informações do colaborador abaixo.' 
                  : 'Preencha as informações para cadastrar um novo colaborador.'
                }
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_228px] gap-8">
              <div className="space-y-6">
                {/* Nome Completo */}
                <div className="space-y-1.5">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">Nome Completo</Label>
                  <Input 
                    value={formData.nome_completo}
                    onChange={(e) => setFormData({ ...formData, nome_completo: e.target.value })}
                    placeholder="Ex: Lucas Henrique Oliveira" 
                    className="h-[38px] bg-slate-50/50 border-slate-100 rounded-lg px-3 text-[11px] font-bold text-slate-700 focus-visible:ring-1 focus-visible:ring-slate-200 transition-all"
                    required
                  />
                </div>

                {/* Nome de Usuário */}
                <div className="space-y-1.5">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">Nome de Usuário</Label>
                  <Input 
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    placeholder="Ex: lucas.henrique" 
                    className="h-[38px] bg-slate-50/50 border-slate-100 rounded-lg px-3 text-[11px] font-bold text-slate-700 focus-visible:ring-1 focus-visible:ring-slate-200 transition-all"
                    required
                  />
                </div>

                {/* Regime de Contratação */}
                <div className="space-y-1.5">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">Regime de Contratação</Label>
                  <Select 
                    value={formData.regime_contratacao} 
                    onValueChange={(value) => setFormData({ ...formData, regime_contratacao: value })}
                  >
                    <SelectTrigger className="h-[38px] bg-slate-50/50 border-slate-100 rounded-lg px-3 text-[11px] font-bold text-slate-700 focus:ring-1 focus:ring-slate-200 transition-all">
                      <SelectValue placeholder="Selecione o regime de contratação..." />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-slate-100 shadow-xl">
                      <SelectItem value="CLT" className="text-[10.5px] font-medium">CLT</SelectItem>
                      <SelectItem value="ESTÁGIO" className="text-[10.5px] font-medium">ESTÁGIO</SelectItem>
                      <SelectItem value="PJ" className="text-[10.5px] font-medium">PJ</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Função */}
                <div className="space-y-1.5">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">Função</Label>
                  <Select 
                    value={formData.funcao} 
                    onValueChange={(value) => setFormData({ ...formData, funcao: value })}
                  >
                    <SelectTrigger className="h-[38px] bg-slate-50/50 border-slate-100 rounded-lg px-3 text-[11px] font-bold text-slate-700 focus:ring-1 focus:ring-slate-200 transition-all">
                      <SelectValue placeholder="Selecione a função..." />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-slate-100 shadow-xl">
                      <SelectItem value="Administrador" className="text-[10.5px] font-medium">Administrador</SelectItem>
                      <SelectItem value="Corretor" className="text-[10.5px] font-medium">Corretor</SelectItem>
                      <SelectItem value="Supervisor" className="text-[10.5px] font-medium">Supervisor</SelectItem>
                      <SelectItem value="Operacional" className="text-[10.5px] font-medium">Operacional</SelectItem>
                      <SelectItem value="Monitoramento" className="text-[10.5px] font-medium">Monitoramento</SelectItem>
                      <SelectItem value="Estágio" className="text-[10.5px] font-medium">Estágio</SelectItem>
                      <SelectItem value="Processo Seletivo" className="text-[10.5px] font-medium">Processo Seletivo</SelectItem>
                      <SelectItem value="Desenvolvedor" className="text-[10.5px] font-medium">Desenvolvedor</SelectItem>
                      <SelectItem value="Recursos Humanos" className="text-[10.5px] font-medium">Recursos Humanos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Supervisor (Apenas para Corretor ou Estágio ou quando houver supervisor definido) */}
                {(formData.funcao === "Corretor" || formData.funcao === "Estágio" || formData.funcao === "Processo Seletivo" || (formData.supervisor_id && formData.supervisor_id !== "nenhum")) && (
                  <div className="space-y-1.5">
                    <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">Supervisor Responsável</Label>
                    <Select 
                      value={formData.supervisor_id || "nenhum"} 
                      onValueChange={(value) => setFormData({ ...formData, supervisor_id: value })}
                    >
                      <SelectTrigger className="h-[38px] bg-slate-50/50 border-slate-100 rounded-lg px-3 text-[11px] font-bold text-slate-700 focus:ring-1 focus:ring-slate-200 transition-all">
                        <SelectValue placeholder="Selecione o supervisor...">
                          {(() => {
                            const val = formData.supervisor_id
                            if (!val || val === "nenhum") return "NENHUM"
                            const sup = supervisores.find(s => s.id === val)
                            if (sup) return sup.nome
                            if (usuario?.supervisor_nome && usuario.supervisor_nome !== "Nenhum") return usuario.supervisor_nome
                            return "NENHUM"
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-slate-100 shadow-xl">
                        <SelectItem value="nenhum" className="text-[10.5px] font-bold text-slate-500">
                          NENHUM
                        </SelectItem>
                        {supervisores.map((sup) => (
                          <SelectItem key={sup.id} value={sup.id} className="text-[10.5px] font-medium">
                            {sup.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Senha de Acesso */}
                <div className="space-y-1.5">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">
                    {usuario ? "Nova Senha (Opcional)" : "Senha de Acesso"}
                  </Label>
                  <div className="relative">
                    <Input 
                      type={showPassword ? "text" : "password"}
                      value={formData.senha}
                      onChange={(e) => setFormData({ ...formData, senha: e.target.value })}
                      placeholder={usuario ? "Deixe em branco para manter a senha atual" : "••••••••"} 
                      className="h-[38px] bg-slate-50/50 border-slate-100 rounded-lg px-3 pr-10 text-[11px] font-bold text-slate-700 focus-visible:ring-1 focus-visible:ring-slate-200 transition-all"
                      required={!usuario}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Media Column (Profile & Campaign Photo) */}
              <div className="flex flex-col items-center justify-start pt-4 space-y-8 h-full">
                
                {/* Profile Picture Section */}
                <div className="flex flex-col items-center w-full">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-4 block text-center w-full">Foto de Perfil</Label>
                  <div className="relative group mb-4">
                    <div 
                      ref={avatarContainerRef}
                      onMouseDown={(e) => previewUrl && handleDragStart('avatar', e.clientX, e.clientY)}
                      onMouseMove={(e) => handleDragMove('avatar', e.clientX, e.clientY)}
                      onMouseUp={() => handleDragEnd('avatar')}
                      onMouseLeave={() => handleDragEnd('avatar')}
                      onTouchStart={(e) => {
                        if (previewUrl && e.touches[0]) handleDragStart('avatar', e.touches[0].clientX, e.touches[0].clientY)
                      }}
                      onTouchMove={(e) => {
                        if (e.touches[0]) handleDragMove('avatar', e.touches[0].clientX, e.touches[0].clientY)
                      }}
                      onTouchEnd={() => handleDragEnd('avatar')}
                      className={cn(
                        "w-32 h-32 rounded-full overflow-hidden border-4 border-slate-50 shadow-xl ring-1 ring-slate-100 relative select-none bg-slate-100 flex items-center justify-center",
                        previewUrl ? "cursor-grab active:cursor-grabbing touch-none" : ""
                      )}
                      title={previewUrl ? "Clique, segure e arraste para posicionar a foto" : undefined}
                    >
                      {previewUrl ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img 
                            src={originalAvatarSrc || previewUrl} 
                            alt="Foto de Perfil" 
                            draggable={false}
                            className="w-full h-full object-cover pointer-events-none select-none transition-none"
                            style={{
                              objectPosition: `${cropAvatar.x * 100}% ${cropAvatar.y * 100}%`
                            }}
                          />
                          <div className="absolute inset-x-0 bottom-2 pointer-events-none flex justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <span className="bg-black/60 backdrop-blur-xs text-white text-[8px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs border border-white/10">
                              <Move className="w-2.5 h-2.5" />
                              Arraste
                            </span>
                          </div>
                        </>
                      ) : (
                        <Camera className="w-10 h-10 text-slate-300" />
                      )}
                    </div>
                    
                    {previewUrl ? (
                      <button 
                        type="button"
                        onClick={removeFile}
                        className="absolute -top-1 -right-1 bg-rose-500 text-white p-1.5 rounded-full shadow-lg hover:bg-rose-600 transition-all z-10 cursor-pointer"
                        title="Remover foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    ) : null}

                    <label 
                      htmlFor="avatar-upload"
                      className="absolute bottom-0 right-0 bg-white border border-slate-200 p-2 rounded-lg shadow-lg cursor-pointer hover:bg-slate-50 transition-all hover:scale-110 z-10"
                      title="Substituir foto"
                    >
                      <Pencil className="w-3.5 h-3.5 text-slate-600" />
                      <input 
                        id="avatar-upload"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleFileChange}
                      />
                    </label>
                  </div>
                  
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => document.getElementById('avatar-upload')?.click()}
                    className="h-[32px] w-full border-slate-100 bg-slate-50/50 text-slate-500 font-bold text-[9px] rounded-lg hover:bg-slate-100 transition-all uppercase tracking-widest cursor-pointer"
                  >
                    Selecionar Foto
                  </Button>
                </div>

                {/* Campaign Photo Section (FOTO CAMPANHA) */}
                <div className="flex flex-col items-center w-full pt-8 border-t border-slate-100">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-4 block text-center w-full">Foto Campanha</Label>
                  <div className="relative group mb-4">
                    <div 
                      ref={campanhaContainerRef}
                      onMouseDown={(e) => previewCampanhaUrl && handleDragStart('campanha', e.clientX, e.clientY)}
                      onMouseMove={(e) => handleDragMove('campanha', e.clientX, e.clientY)}
                      onMouseUp={() => handleDragEnd('campanha')}
                      onMouseLeave={() => handleDragEnd('campanha')}
                      onTouchStart={(e) => {
                        if (previewCampanhaUrl && e.touches[0]) handleDragStart('campanha', e.touches[0].clientX, e.touches[0].clientY)
                      }}
                      onTouchMove={(e) => {
                        if (e.touches[0]) handleDragMove('campanha', e.touches[0].clientX, e.touches[0].clientY)
                      }}
                      onTouchEnd={() => handleDragEnd('campanha')}
                      className={cn(
                        "w-32 h-[93px] relative overflow-hidden rounded-2xl border-4 border-slate-50 shadow-xl ring-1 ring-slate-100 flex items-center justify-center bg-slate-50 select-none",
                        previewCampanhaUrl ? "cursor-grab active:cursor-grabbing touch-none" : ""
                      )}
                      title={previewCampanhaUrl ? "Clique, segure e arraste para posicionar a foto" : undefined}
                    >
                      {previewCampanhaUrl ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img 
                            src={originalCampanhaSrc || previewCampanhaUrl} 
                            alt="Foto Campanha" 
                            draggable={false}
                            className="w-full h-full object-cover pointer-events-none select-none rounded-xl transition-none"
                            style={{
                              objectPosition: `${cropCampanha.x * 100}% ${cropCampanha.y * 100}%`
                            }}
                          />
                          <div className="absolute inset-x-0 bottom-1 pointer-events-none flex justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <span className="bg-black/60 backdrop-blur-xs text-white text-[8px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs border border-white/10">
                              <Move className="w-2.5 h-2.5" />
                              Arraste
                            </span>
                          </div>
                        </>
                      ) : (
                        <Camera className="w-8 h-8 text-slate-300" />
                      )}
                    </div>
                    
                    {previewCampanhaUrl ? (
                      <button 
                        type="button"
                        onClick={removeCampanhaFile}
                        className="absolute -top-1 -right-1 bg-rose-500 text-white p-1.5 rounded-full shadow-lg hover:bg-rose-600 transition-all z-10 cursor-pointer"
                        title="Remover foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    ) : null}

                    <label 
                      htmlFor="campanha-upload"
                      className="absolute bottom-0 right-0 bg-white border border-slate-200 p-2 rounded-lg shadow-lg cursor-pointer hover:bg-slate-50 transition-all hover:scale-110 z-10"
                      title="Substituir foto"
                    >
                      <Pencil className="w-3.5 h-3.5 text-slate-600" />
                      <input 
                        id="campanha-upload"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleCampanhaFileChange}
                      />
                    </label>
                  </div>
                  
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => document.getElementById('campanha-upload')?.click()}
                    className="h-[32px] w-full border-slate-100 bg-slate-50/50 text-slate-500 font-bold text-[9px] rounded-lg hover:bg-slate-100 transition-all uppercase tracking-widest cursor-pointer"
                  >
                    Selecionar Foto
                  </Button>

                  {(previewCampanhaUrl || scheduledCampanhaUrl) && (
                    <div className="w-full mt-2.5 space-y-2">
                      {/* Agendamento de Publicação da Foto Campanha */}
                      <div className="p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-2">
                        <label className="flex items-start gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={scheduleCampaignEnabled}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setScheduleCampaignEnabled(checked)
                              if (checked) {
                                setCancelExistingSchedule(false)
                                if (!campaignScheduledDate) {
                                  setCampaignScheduledDate(new Date().toLocaleDateString('en-CA'))
                                }
                                if (!campaignScheduledTime) {
                                  setCampaignScheduledTime("09:00")
                                }
                              } else {
                                setCampaignScheduledDate("")
                                setCampaignScheduledTime("")
                                if (usuario?.foto_campanha_agendada_at) {
                                  setCancelExistingSchedule(true)
                                }
                              }
                            }}
                            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#1C2643] focus:ring-[#1C2643] cursor-pointer shrink-0"
                          />
                          <span className="text-[10px] font-bold text-slate-700 leading-tight flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-amber-500 shrink-0" />
                            Agendar publicação da foto
                          </span>
                        </label>

                        {scheduledCampanhaUrl && !selectedCampanhaFile && !cancelExistingSchedule && (
                          <div className="flex items-center gap-2 p-1.5 rounded-lg bg-amber-50/80 border border-amber-200/80">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={scheduledCampanhaUrl}
                              alt="Foto agendada"
                              className="w-9 h-7 rounded object-cover border border-amber-200 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="text-[8.5px] font-extrabold text-amber-800 uppercase block truncate">
                                Nova foto agendada
                              </span>
                              {campaignScheduledDate && campaignScheduledTime && (
                                <span className="text-[8.5px] font-semibold text-amber-700 block truncate">
                                  {campaignScheduledDate.split('-').reverse().join('/')} às {campaignScheduledTime}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setScheduleCampaignEnabled(false)
                                setCampaignScheduledDate("")
                                setCampaignScheduledTime("")
                                setScheduledCampanhaUrl(null)
                                setCancelExistingSchedule(true)
                                if (!existingActiveCampanhaUrl) {
                                  setPreviewCampanhaUrl(null)
                                  setOriginalCampanhaSrc(null)
                                }
                              }}
                              title="Cancelar agendamento"
                              className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        {scheduleCampaignEnabled && (
                          <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                            <div className="space-y-1">
                              <label className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                <Calendar className="w-2.5 h-2.5 text-slate-400" />
                                Data de Publicação
                              </label>
                              <input
                                type="date"
                                min={new Date().toLocaleDateString('en-CA')}
                                value={campaignScheduledDate}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setCampaignScheduledDate(val)
                                  if (val && !campaignScheduledTime) {
                                    setCampaignScheduledTime("09:00")
                                  }
                                }}
                                className="w-full h-[30px] px-2 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#1C2643]"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                <Clock className="w-2.5 h-2.5 text-slate-400" />
                                Horário
                              </label>
                              <input
                                type="time"
                                value={campaignScheduledTime}
                                onChange={(e) => setCampaignScheduledTime(e.target.value)}
                                className="w-full h-[30px] px-2 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#1C2643]"
                              />
                            </div>

                            <p className="text-[8.5px] font-semibold text-slate-500 leading-snug">
                              {campaignScheduledDate && campaignScheduledTime
                                ? existingActiveCampanhaUrl
                                  ? `Foto atual mantida até ${campaignScheduledDate.split('-').reverse().join('/')} às ${campaignScheduledTime}.`
                                  : `Será publicada em ${campaignScheduledDate.split('-').reverse().join('/')} às ${campaignScheduledTime}.`
                                : "Escolha a data e horário para publicar a nova foto."}
                            </p>
                          </div>
                        )}
                      </div>

                      <label className="flex items-start gap-2 cursor-pointer select-none p-2 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100/70 transition-colors">
                        <input
                          type="checkbox"
                          checked={applyCampaignToAll}
                          onChange={(e) => setApplyCampaignToAll(e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#1C2643] focus:ring-[#1C2643] cursor-pointer shrink-0"
                        />
                        <span className="text-[10px] font-bold text-slate-700 leading-tight">
                          Aplicar foto para outros usuários ativos
                        </span>
                      </label>

                      {applyCampaignToAll && (
                        <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                          <div className="grid grid-cols-3 gap-0.5 bg-white p-0.5 rounded-lg border border-slate-200/80">
                            <button
                              type="button"
                              onClick={() => setCampaignTargetMode("todos")}
                              className={cn(
                                "py-1 px-1 rounded-md text-[8.5px] font-extrabold uppercase tracking-wide transition-all cursor-pointer",
                                campaignTargetMode === "todos"
                                  ? "bg-[#1C2643] text-white shadow-xs"
                                  : "text-slate-500 hover:text-slate-800"
                              )}
                            >
                              Todos
                            </button>
                            <button
                              type="button"
                              onClick={() => setCampaignTargetMode("interno")}
                              className={cn(
                                "py-1 px-1 rounded-md text-[8.5px] font-extrabold uppercase tracking-wide transition-all cursor-pointer",
                                campaignTargetMode === "interno"
                                  ? "bg-[#1C2643] text-white shadow-xs"
                                  : "text-slate-500 hover:text-slate-800"
                              )}
                            >
                              Interno
                            </button>
                            <button
                              type="button"
                              onClick={() => setCampaignTargetMode("filtro")}
                              className={cn(
                                "py-1 px-1 rounded-md text-[8.5px] font-extrabold uppercase tracking-wide transition-all cursor-pointer",
                                campaignTargetMode === "filtro"
                                  ? "bg-[#1C2643] text-white shadow-xs"
                                  : "text-slate-500 hover:text-slate-800"
                              )}
                            >
                              Filtrar
                            </button>
                          </div>

                          {campaignTargetMode === "todos" ? (
                            <p className="text-[9.5px] font-semibold text-slate-500 leading-snug flex items-center gap-1.5 px-0.5">
                              <Users className="w-3 h-3 text-slate-400 shrink-0" />
                              Replicará para todos os colaboradores ativos.
                            </p>
                          ) : campaignTargetMode === "interno" ? (
                            <p className="text-[9.5px] font-semibold text-slate-600 leading-snug px-0.5">
                              Aplica para <span className="font-bold text-[#1C2643]">CLT</span>, <span className="font-bold text-[#1C2643]">Estágio</span> e <span className="font-bold text-[#1C2643]">Desenvolvedor (mesmo PJ)</span>. Exclui Corretor/outros PJ.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              <div className="space-y-1">
                                <span className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-wider px-0.5 block">
                                  Regime de Contratação
                                </span>
                                <div className="grid grid-cols-3 gap-1">
                                  {CAMPAIGN_TARGET_REGIMES.map((regimeLabel) => {
                                    const checked = campaignTargetRegimes.includes(regimeLabel)
                                    return (
                                      <label
                                        key={regimeLabel}
                                        className={cn(
                                          "flex items-center justify-center gap-1 cursor-pointer select-none px-1 py-1 rounded-md border text-[9px] font-bold transition-colors",
                                          checked
                                            ? "bg-[#1C2643]/10 border-[#1C2643]/40 text-[#1C2643]"
                                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                                        )}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => {
                                            setCampaignTargetRegimes((prev) =>
                                              prev.includes(regimeLabel)
                                                ? prev.filter((r) => r !== regimeLabel)
                                                : [...prev, regimeLabel]
                                            )
                                          }}
                                          className="h-2.5 w-2.5 rounded border-slate-300 text-[#1C2643] focus:ring-[#1C2643] cursor-pointer shrink-0"
                                        />
                                        <span className="truncate">{regimeLabel}</span>
                                      </label>
                                    )
                                  })}
                                </div>
                              </div>

                              {campaignTargetRegimes.length > 0 && !campaignTargetRegimes.includes("PJ") && (
                                <label className="flex items-start gap-1.5 cursor-pointer select-none px-1.5 py-1 rounded-md bg-white border border-slate-200/80 hover:bg-slate-50 transition-colors">
                                  <input
                                    type="checkbox"
                                    checked={includeDevPj}
                                    onChange={(e) => setIncludeDevPj(e.target.checked)}
                                    className="mt-0.5 h-3 w-3 rounded border-slate-300 text-[#1C2643] focus:ring-[#1C2643] cursor-pointer shrink-0"
                                  />
                                  <span className="text-[9px] font-bold text-slate-600 leading-tight">
                                    Incluir Desenvolvedor (PJ)
                                  </span>
                                </label>
                              )}

                              <div className="space-y-1">
                                <span className="text-[8.5px] font-extrabold text-slate-400 uppercase tracking-wider px-0.5 block">
                                  Função {campaignTargetRegimes.length > 0 ? "(opcional)" : ""}
                                </span>
                                <div className="max-h-28 overflow-y-auto pr-1 space-y-1 custom-scrollbar">
                                  {CAMPAIGN_TARGET_ROLES.map((roleLabel) => {
                                    const checked = campaignTargetFuncoes.includes(roleLabel)
                                    return (
                                      <label
                                        key={roleLabel}
                                        className="flex items-center gap-2 cursor-pointer select-none px-1.5 py-1 rounded-md hover:bg-white transition-colors"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => {
                                            setCampaignTargetFuncoes((prev) =>
                                              prev.includes(roleLabel)
                                                ? prev.filter((r) => r !== roleLabel)
                                                : [...prev, roleLabel]
                                            )
                                          }}
                                          className="h-3 w-3 rounded border-slate-300 text-[#1C2643] focus:ring-[#1C2643] cursor-pointer shrink-0"
                                        />
                                        <span className="text-[10px] font-bold text-slate-700 truncate">
                                          {roleLabel}
                                        </span>
                                      </label>
                                    )
                                  })}
                                </div>
                              </div>

                              <div className="text-[9px] font-bold text-slate-500 text-right px-0.5">
                                {campaignTargetRegimes.length} regime(s) · {campaignTargetFuncoes.length} função(ões)
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Proposal Photo Section (FOTO PROPOSTA SEM FUNDO) */}
                <div className="flex flex-col items-center w-full pt-8 border-t border-slate-100">
                  <Label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-4 block text-center w-full">Foto Proposta (PNG sem fundo)</Label>
                  <div className="relative group mb-4">
                    <div 
                      ref={propostaContainerRef}
                      onMouseDown={(e) => previewPropostaUrl && handleDragStart('proposta', e.clientX, e.clientY)}
                      onMouseMove={(e) => handleDragMove('proposta', e.clientX, e.clientY)}
                      onMouseUp={() => handleDragEnd('proposta')}
                      onMouseLeave={() => handleDragEnd('proposta')}
                      onTouchStart={(e) => {
                        if (previewPropostaUrl && e.touches[0]) handleDragStart('proposta', e.touches[0].clientX, e.touches[0].clientY)
                      }}
                      onTouchMove={(e) => {
                        if (e.touches[0]) handleDragMove('proposta', e.touches[0].clientX, e.touches[0].clientY)
                      }}
                      onTouchEnd={() => handleDragEnd('proposta')}
                      className={cn(
                        "w-32 h-[93px] relative overflow-hidden rounded-2xl border-4 border-slate-50 shadow-xl ring-1 ring-slate-100 flex items-center justify-center bg-slate-50 select-none",
                        previewPropostaUrl ? "cursor-grab active:cursor-grabbing touch-none" : ""
                      )}
                      title={previewPropostaUrl ? "Clique, segure e arraste para posicionar a foto" : undefined}
                    >
                      {previewPropostaUrl ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img 
                            src={originalPropostaSrc || previewPropostaUrl} 
                            alt="Foto Proposta" 
                            draggable={false}
                            className="w-full h-full object-cover pointer-events-none select-none rounded-xl transition-none"
                            style={{
                              objectPosition: `${cropProposta.x * 100}% ${cropProposta.y * 100}%`
                            }}
                          />
                          <div className="absolute inset-x-0 bottom-1 pointer-events-none flex justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <span className="bg-black/60 backdrop-blur-xs text-white text-[8px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs border border-white/10">
                              <Move className="w-2.5 h-2.5" />
                              Arraste
                            </span>
                          </div>
                        </>
                      ) : (
                        <Camera className="w-8 h-8 text-slate-300" />
                      )}
                    </div>
                    
                    {previewPropostaUrl ? (
                      <button 
                        type="button"
                        onClick={removePropostaFile}
                        className="absolute -top-1 -right-1 bg-rose-500 text-white p-1.5 rounded-full shadow-lg hover:bg-rose-600 transition-all z-10 cursor-pointer"
                        title="Remover foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    ) : null}

                    <label 
                      htmlFor="proposta-upload"
                      className="absolute bottom-0 right-0 bg-white border border-slate-200 p-2 rounded-lg shadow-lg cursor-pointer hover:bg-slate-50 transition-all hover:scale-110 z-10"
                      title="Substituir foto"
                    >
                      <Pencil className="w-3.5 h-3.5 text-slate-600" />
                      <input 
                        id="proposta-upload"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePropostaFileChange}
                      />
                    </label>
                  </div>
                  
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => document.getElementById('proposta-upload')?.click()}
                    className="h-[32px] w-full border-slate-100 bg-slate-50/50 text-slate-500 font-bold text-[9px] rounded-lg hover:bg-slate-100 transition-all uppercase tracking-widest cursor-pointer"
                  >
                    Selecionar Foto
                  </Button>
                </div>
                
                <p className="text-[9px] font-medium text-slate-400 text-center leading-relaxed max-w-[160px]">
                  Formatos aceitos: JPG, PNG até 6MB.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="bg-slate-50 p-6 flex items-center justify-end gap-3">
            <Button 
              type="button"
              variant="outline" 
              onClick={onClose}
              disabled={isLoading}
              className="w-[130px] h-[38px] border-slate-200 bg-white text-slate-600 font-bold text-[10.5px] rounded-lg hover:bg-slate-100 transition-all uppercase tracking-widest mb-4"
            >
              Cancelar
            </Button>
            <Button 
              type="submit"
              disabled={isLoading}
              className="w-auto min-w-[170px] px-5 h-[38px] bg-[#0a192f] hover:bg-[#0a192f]/90 text-white font-bold text-[10.5px] rounded-lg flex items-center justify-center gap-2 transition-all uppercase tracking-wider shadow-lg shadow-slate-900/20 mr-4 mb-4 whitespace-nowrap"
            >
              {isLoading ? (
                <>
                  Salvando...
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                </>
              ) : (
                <>
                  {usuario ? 'Salvar Alterações' : 'Salvar Usuário'}
                  <Lock className="w-3.5 h-3.5" />
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
