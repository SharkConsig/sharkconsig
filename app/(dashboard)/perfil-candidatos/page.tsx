"use client"

import { useState, useEffect, useRef } from "react"
import { useAuth } from "@/context/auth-context"
import { Header } from "@/components/layout/header"
import {
  DIMENSOES_INFO,
  ARQUETIPOS_MAP,
  ARQUETIPO_INFO,
  DimensaoCodigo,
  FaixaScore,
  isRoleOrCargoEstagio,
  QuestionarioInicialCandidato
} from "@/lib/perfil-profissional-data"
import { PerfilCalculado } from "@/lib/perfil-profissional"
import { cn } from "@/lib/utils"
import {
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  Undo2,
  Plus,
  Search,
  Users,
  Briefcase,
  Layers,
  Sparkles,
  BookOpen,
  Zap,
  ArrowRight,
  Shield,
  MessageCircle,
  Trash2,
  RotateCw,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  MapPin,
  Mail,
  Phone,
  Calendar,
  X,
  GraduationCap
} from "lucide-react"

const CANDIDATOS_CACHE_KEY = "sharkconsig_perfil_candidatos_cache_v1"

interface CandidatoItem {
  id: string
  nome: string
  email: string
  telefone?: string
  endereco?: string
  cargo_pretendido?: string
  token_acesso: string
  status: "pendente" | "concluido" | "expirado"
  utilizado: boolean
  data_expiracao: string
  data_conclusao?: string
  created_at: string
  arquetipo_primario?: string | null
  arquetipo_secundario?: string | null
  respostas?: Record<string, any> & { questionario_inicial?: QuestionarioInicialCandidato }
  perfilCalculado?: PerfilCalculado | null
  perfil_visto?: boolean
  turno?: string | null
  turno_outros?: string | null
}

function salvarCacheLeveCandidatos(lista: CandidatoItem[]) {
  if (typeof window === "undefined") return
  try {
    const leve = lista.map(({ respostas: _r, perfilCalculado: _p, ...rest }) => rest)
    sessionStorage.setItem(CANDIDATOS_CACHE_KEY, JSON.stringify(leve))
  } catch (_) {}
}

export default function PerfilCandidatosPage() {
  const { user, isAdmin, isDeveloper, isRecursosHumanos } = useAuth()

  const [loading, setLoading] = useState(true)
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false)
  const [candidatos, setCandidatos] = useState<CandidatoItem[]>([])
  const [filtroStatus, setFiltroStatus] = useState<"TODOS" | "concluido" | "ja_vistos" | "nao_vistos" | "pendente" | "expirado">("TODOS")
  const [filtroCargo, setFiltroCargo] = useState<string>("TODOS")
  const [filtroTurno, setFiltroTurno] = useState<string>("TODOS")
  const [filtroDataInicio, setFiltroDataInicio] = useState<string>("")
  const [filtroDataFim, setFiltroDataFim] = useState<string>("")
  const [termoBusca, setTermoBusca] = useState("")

  const [abaAtiva, setAbaAtiva] = useState<"lista" | "analise">("lista")
  const [candidatoSelecionadoId, setCandidatoSelecionadoId] = useState<string>("")

  const pendingVistoRef = useRef<Map<string, boolean>>(new Map())

  const alternarVisto = async (candidato: CandidatoItem, novoVisto: boolean) => {
    if (!candidato) return
    const id = candidato.id
    const token = candidato.token_acesso
    const candKey = id || token
    if (candKey) {
      pendingVistoRef.current.set(candKey, novoVisto)
    }

    // Atualização otimista no estado local
    setCandidatos((prev) => {
      const atualizada = prev.map((c) => {
        if ((id && c.id === id) || (token && c.token_acesso === token)) {
          return { ...c, perfil_visto: novoVisto }
        }
        return c
      })
      salvarCacheLeveCandidatos(atualizada)
      return atualizada
    })

    // Persistência na tabela perfil_candidatos via API
    try {
      await fetch("/api/candidatos-perfil", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          token,
          action: "alternar_visto",
          visto: novoVisto
        })
      })
    } catch (err) {
      console.error("Erro ao registrar status visto no banco:", err)
    } finally {
      if (candKey && pendingVistoRef.current.get(candKey) === novoVisto) {
        pendingVistoRef.current.delete(candKey)
      }
    }
  }

  const turnoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const ultimoTurnoSalvoRef = useRef<string>("")

  const enviarPatchTurno = async (id: string, token: string, turno: string, turnoOutros: string) => {
    const chave = `${id || token}|${turno}|${turnoOutros}`
    if (ultimoTurnoSalvoRef.current === chave) return
    ultimoTurnoSalvoRef.current = chave
    try {
      await fetch("/api/candidatos-perfil", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          token,
          action: "atualizar_turno",
          turno,
          turno_outros: turnoOutros
        })
      })
    } catch (err) {
      console.error("Erro ao registrar turno no banco:", err)
    }
  }

  const atualizarTurnoCandidato = (
    candidato: CandidatoItem,
    novoTurno: string,
    novoTurnoOutros: string,
    immediate = false
  ) => {
    if (!candidato) return
    const id = candidato.id
    const token = candidato.token_acesso
    const outrosFinal = novoTurno === "OUTROS" ? novoTurnoOutros : ""

    setCandidatos((prev) => {
      const atualizada = prev.map((c) => {
        if ((id && c.id === id) || (token && c.token_acesso === token)) {
          return {
            ...c,
            turno: novoTurno,
            turno_outros: outrosFinal,
            respostas: c.respostas
              ? { ...c.respostas, turno: novoTurno, turno_outros: outrosFinal }
              : c.respostas
          }
        }
        return c
      })
      salvarCacheLeveCandidatos(atualizada)
      return atualizada
    })

    if (turnoSaveTimerRef.current) {
      clearTimeout(turnoSaveTimerRef.current)
      turnoSaveTimerRef.current = null
    }

    if (immediate) {
      enviarPatchTurno(id, token, novoTurno, outrosFinal)
    } else {
      turnoSaveTimerRef.current = setTimeout(() => {
        turnoSaveTimerRef.current = null
        enviarPatchTurno(id, token, novoTurno, outrosFinal)
      }, 450)
    }
  }

  // Modal de Convidar Candidato
  const [modalConvidar, setModalConvidar] = useState(false)
  const [salvandoConvite, setSalvandoConvite] = useState(false)
  const [formNome, setFormNome] = useState("")
  const [formEmail, setFormEmail] = useState("")
  const [formTelefone, setFormTelefone] = useState("")
  const [formEndereco, setFormEndereco] = useState("")
  const [formCargo, setFormCargo] = useState("Estágio")
  const [formValidade, setFormValidade] = useState("1") // 24 horas (recomendado)

  // Link recém gerado
  const [conviteGerado, setConviteGerado] = useState<{ nome: string; link: string; telefone?: string; cargo_pretendido?: string } | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [telefoneCopiado, setTelefoneCopiado] = useState(false)
  const [candidatoParaExcluir, setCandidatoParaExcluir] = useState<{ id: string; token: string; nome: string } | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  const copiarTelefoneCandidato = (tel: string) => {
    if (!tel) return
    navigator.clipboard.writeText(tel)
    setTelefoneCopiado(true)
    setTimeout(() => setTelefoneCopiado(false), 2000)
  }

  const obterTextoWhatsApp = (nome: string, link: string, cargo?: string) => {
    const primeiroNome = (nome || "Candidato").split(" ")[0]
    const isEstagio = isRoleOrCargoEstagio(cargo)
    const fraseProcesso = isEstagio
      ? "Para darmos continuidade ao seu processo seletivo para estágio, temos uma etapa de Perfil Profissional para você responder."
      : "Para darmos continuidade ao seu processo seletivo, temos uma etapa de Perfil Profissional para você responder."

    return `Olá, ${primeiroNome}! Tudo bem? 😊\n\nAqui é do time de Recursos Humanos da Acerto Fácil!\n\n${fraseProcesso}\n\nSegue seu link exclusivo:\n${link}\n\nO link é de uso único e possui validade. Quando finalizar, me avisa por aqui, por favor!\n\nBoa sorte! 🦈`
  }

  useEffect(() => {
    let usouCache = false
    if (typeof window !== "undefined") {
      try {
        const raw = sessionStorage.getItem(CANDIDATOS_CACHE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCandidatos(parsed)
            const primeiroConcluido = parsed.find((c: CandidatoItem) => c.status === "concluido")
            if (primeiroConcluido) {
              setCandidatoSelecionadoId(prev => prev || primeiroConcluido.id || primeiroConcluido.token_acesso)
            }
            setLoading(false)
            usouCache = true
          }
        }
      } catch (_) {}
    }
    carregarCandidatos(usouCache)
  }, [])

  useEffect(() => {
    if (abaAtiva === "analise") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" })
      if (typeof document !== "undefined") {
        document.documentElement.scrollTop = 0
        document.body.scrollTop = 0
      }
    }
  }, [abaAtiva, candidatoSelecionadoId])

  const carregarCandidatos = async (silent = false) => {
    if (!silent) {
      setLoading(true)
    }
    try {
      const res = await fetch(`/api/candidatos-perfil?_t=${Date.now()}`, { cache: "no-store" })
      const data = await res.json()
      if (data.success && Array.isArray(data.candidatos)) {
        setCandidatos(prev => {
          const detalhesPorChave = new Map<string, CandidatoItem>()
          for (const item of prev) {
            if (item.perfilCalculado || item.respostas) {
              if (item.id) detalhesPorChave.set(item.id, item)
              if (item.token_acesso) detalhesPorChave.set(item.token_acesso, item)
            }
          }
          const mesclado = data.candidatos.map((novo: CandidatoItem) => {
            const key = novo.id || novo.token_acesso
            const pendingVisto = key ? pendingVistoRef.current.get(key) : undefined
            const existente = (novo.id && detalhesPorChave.get(novo.id)) || detalhesPorChave.get(novo.token_acesso)
            if (existente) {
              return {
                ...novo,
                respostas: existente.respostas,
                perfilCalculado: existente.perfilCalculado,
                ...(pendingVisto !== undefined ? { perfil_visto: pendingVisto } : {})
              }
            }
            return pendingVisto !== undefined ? { ...novo, perfil_visto: pendingVisto } : novo
          })
          salvarCacheLeveCandidatos(mesclado)
          return mesclado
        })
        // Se ainda não houver selecionado e tiver candidatos concluídos, seleciona o primeiro
        const primeiroConcluido = data.candidatos.find((c: CandidatoItem) => c.status === "concluido")
        if (primeiroConcluido) {
          setCandidatoSelecionadoId(prev => prev || primeiroConcluido.id || primeiroConcluido.token_acesso)
        }
      }
    } catch (err) {
      console.error("Erro ao carregar candidatos:", err)
    } finally {
      setLoading(false)
    }
  }

  const criarConvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formNome.trim()) {
      alert("Preencha ao menos o nome do candidato.")
      return
    }

    setSalvandoConvite(true)
    try {
      const res = await fetch("/api/candidatos-perfil", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: formNome,
          email: formEmail,
          telefone: formTelefone,
          endereco: formEndereco,
          cargo_pretendido: formCargo,
          diasValidade: parseInt(formValidade, 10) || 3,
          criado_por_id: user?.id,
          criado_por_nome: user?.user_metadata?.nome || user?.email || "RH"
        })
      })

      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success || !data?.linkToken) {
        alert(data?.error || `Não foi possível gerar o link (código ${res.status}).`)
        return
      }

      const linkCompleto = `${window.location.origin}/avaliar/${data.linkToken}`
      setConviteGerado({
        nome: formNome,
        link: linkCompleto,
        telefone: formTelefone,
        cargo_pretendido: formCargo
      })

      // Limpa formulário
      setFormNome("")
      setFormEmail("")
      setFormTelefone("")
      setFormEndereco("")
      setFormCargo("Estágio")

      carregarCandidatos()
    } catch (err) {
      console.error("Erro ao salvar convite:", err)
      alert("Erro ao conectar ao servidor.")
    } finally {
      setSalvandoConvite(false)
    }
  }

  const copiarLink = (link: string) => {
    navigator.clipboard.writeText(link)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  const iniciarExclusao = (id: string, token: string, nome: string) => {
    setCandidatoParaExcluir({ id, token, nome })
  }

  const confirmarExclusao = async () => {
    if (!candidatoParaExcluir) return
    setExcluindo(true)
    try {
      const params = new URLSearchParams()
      if (candidatoParaExcluir.id) params.set("id", candidatoParaExcluir.id)
      if (candidatoParaExcluir.token) params.set("token", candidatoParaExcluir.token)

      const res = await fetch(`/api/candidatos-perfil?${params.toString()}`, { method: "DELETE" })
      if (res.ok) {
        setCandidatoParaExcluir(null)
        await carregarCandidatos()
      }
    } catch (err) {
      console.error("Erro ao excluir candidato:", err)
    } finally {
      setExcluindo(false)
    }
  }

  const renovarConvite = async (id: string, token: string) => {
    if (!confirm("Deseja reativar este convite por mais 3 dias com um novo link?")) return
    try {
      const res = await fetch("/api/candidatos-perfil", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, token, action: "renovar", diasValidade: 3 })
      })
      const data = await res.json()
      if (data.success && data.novoToken) {
        alert(`Convite renovado com sucesso! Novo link gerado.`)
        carregarCandidatos()
      }
    } catch (err) {
      console.error("Erro ao renovar:", err)
    }
  }

  // Filtragem de candidatos por data e demais filtros
  const inicioMs = filtroDataInicio ? new Date(`${filtroDataInicio}T00:00:00`).getTime() : null
  const fimMs = filtroDataFim ? new Date(`${filtroDataFim}T23:59:59.999`).getTime() : null

  const matchesDateFilter = (c: CandidatoItem) => {
    if (inicioMs === null && fimMs === null) return true
    const rawDate = c.data_conclusao || c.created_at
    const refMs = rawDate ? new Date(rawDate).getTime() : NaN
    if (isNaN(refMs)) return false
    if (inicioMs !== null && refMs < inicioMs) return false
    if (fimMs !== null && refMs > fimMs) return false
    return true
  }

  const candidatosNoPeriodo = (inicioMs !== null || fimMs !== null)
    ? candidatos.filter(matchesDateFilter)
    : candidatos

  const candidatosFiltrados = candidatosNoPeriodo.filter(c => {
    const matchStatus =
      filtroStatus === "TODOS"
        ? true
        : filtroStatus === "ja_vistos"
        ? Boolean(c.perfil_visto)
        : filtroStatus === "nao_vistos"
        ? c.status === "concluido" && !c.perfil_visto
        : c.status === filtroStatus
    const matchCargo =
      filtroCargo === "TODOS" ||
      (c.cargo_pretendido && c.cargo_pretendido.toLowerCase().trim() === filtroCargo.toLowerCase().trim())
    const matchTurno =
      filtroTurno === "TODOS" ||
      (c.turno && c.turno.trim().toUpperCase() === filtroTurno)
    const buscaNorm = termoBusca.toLowerCase().trim()
    const matchBusca =
      !buscaNorm ||
      c.nome.toLowerCase().includes(buscaNorm) ||
      c.email.toLowerCase().includes(buscaNorm) ||
      (c.cargo_pretendido && c.cargo_pretendido.toLowerCase().includes(buscaNorm))

    return matchStatus && matchCargo && matchTurno && matchBusca
  })

  // Candidato atualmente inspecionado
  const candidatoAtivo = candidatos.find(
    c => (c.id && c.id === candidatoSelecionadoId) || c.token_acesso === candidatoSelecionadoId
  ) || candidatosFiltrados.find(c => c.status === "concluido") || (filtroStatus === "nao_vistos" ? null : candidatos.find(c => c.status === "concluido")) || null

  const perfilAtivo = candidatoAtivo?.perfilCalculado || null

  const candidatoAtivoId = candidatoAtivo?.id || ""
  const candidatoAtivoToken = candidatoAtivo?.token_acesso || ""
  const candidatoAtivoStatus = candidatoAtivo?.status || ""
  const candidatoAtivoTemDetalhe = Boolean(candidatoAtivo?.perfilCalculado)

  useEffect(() => {
    if (abaAtiva !== "analise") return
    if (candidatoAtivoStatus !== "concluido" || candidatoAtivoTemDetalhe) return
    if (!candidatoAtivoId && !candidatoAtivoToken) return

    let cancelado = false
    setCarregandoDetalhe(true)
    const param = candidatoAtivoId
      ? `id=${encodeURIComponent(candidatoAtivoId)}`
      : `token=${encodeURIComponent(candidatoAtivoToken)}`

    fetch(`/api/candidatos-perfil?${param}&_t=${Date.now()}`, { cache: "no-store" })
      .then(res => res.json())
      .then(data => {
        if (cancelado || !data?.success || !data?.candidato) return
        const detalhe = data.candidato as CandidatoItem
        const key = detalhe.id || detalhe.token_acesso
        setCandidatos(prev =>
          prev.map(item => {
            if (
              (detalhe.id && item.id === detalhe.id) ||
              (detalhe.token_acesso && item.token_acesso === detalhe.token_acesso)
            ) {
              const pendingVisto = key ? pendingVistoRef.current.get(key) : undefined
              return {
                ...item,
                ...detalhe,
                ...(pendingVisto !== undefined ? { perfil_visto: pendingVisto } : {})
              }
            }
            return item
          })
        )
      })
      .catch(err => {
        console.error("Erro ao carregar detalhes do candidato:", err)
      })
      .finally(() => {
        if (!cancelado) setCarregandoDetalhe(false)
      })

    return () => {
      cancelado = true
    }
  }, [abaAtiva, candidatoAtivoId, candidatoAtivoToken, candidatoAtivoStatus, candidatoAtivoTemDetalhe])

  // Métricas dos cards (refletem todos os filtros aplicados)
  const total = candidatosFiltrados.length
  const concluidos = candidatosFiltrados.filter(c => c.status === "concluido").length
  const pendentes = candidatosFiltrados.filter(c => c.status === "pendente").length
  const expirados = candidatosFiltrados.filter(c => c.status === "expirado").length

  return (
    <div className="min-h-screen bg-white text-slate-900 pb-16 flex flex-col">
      <Header title="PERFIL PROFISSIONAL - CANDIDATOS" />

      <div className="flex-1 w-full max-w-[1600px] mx-auto px-2 sm:px-3 lg:px-4 py-6 space-y-8">
        {/* Banner Superior */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-6 w-full">
          <div className="flex items-start gap-3">
            <span className="p-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 mt-0.5 shrink-0">
              <UserCheck className="w-6 h-6 text-blue-600" />
            </span>
            <div className="space-y-3">
              <div>
                <h1 className="text-[26px] sm:text-[30px] font-black tracking-tight text-slate-900 leading-snug">
                  Perfil Profissional dos Candidatos
                </h1>
                <p className="text-xs sm:text-sm font-semibold text-slate-600 mt-0.5">
                  Envio de convites com links temporários de uso único e análise psicométrica de candidatos.
                </p>
              </div>

              <button
                onClick={() => {
                  setConviteGerado(null)
                  setModalConvidar(true)
                }}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] uppercase tracking-wider shadow-xs transition-all cursor-pointer"
              >
                <span>Convidar Candidato</span>
              </button>
            </div>
          </div>

          {/* Abas */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center bg-slate-100 border border-slate-200 p-1 rounded-xl">
              <button
                onClick={() => setAbaAtiva("lista")}
                className={cn(
                  "px-4 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer",
                  abaAtiva === "lista"
                    ? "bg-[#0F172B] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                )}
              >
                Candidatos ({candidatos.length})
              </button>
              <button
                onClick={() => {
                  const selecionadoNaLista = candidatosFiltrados.some(
                    c => c.status === "concluido" && ((c.id && c.id === candidatoSelecionadoId) || c.token_acesso === candidatoSelecionadoId)
                  )
                  if (!selecionadoNaLista) {
                    const primeiroFiltrado = candidatosFiltrados.find(c => c.status === "concluido")
                    setCandidatoSelecionadoId(primeiroFiltrado ? (primeiroFiltrado.id || primeiroFiltrado.token_acesso) : "")
                  }
                  setAbaAtiva("analise")
                  window.scrollTo({ top: 0, left: 0, behavior: "instant" })
                  if (typeof document !== "undefined") {
                    document.documentElement.scrollTop = 0
                    document.body.scrollTop = 0
                  }
                }}
                className={cn(
                  "px-4 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer",
                  abaAtiva === "analise"
                    ? "bg-[#0F172B] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                )}
              >
                Análise do Candidato
              </button>
            </div>
          </div>
        </div>

        {/* ABA 1: LISTA DE CANDIDATOS E CONVITES */}
        {abaAtiva === "lista" && (
          <div className="space-y-6">
            {/* Cards de Métricas */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Total Convidados</span>
                <span className="text-2xl font-black text-slate-900">{total}</span>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block">Avaliações Concluídas</span>
                <span className="text-2xl font-black text-emerald-800">{concluidos}</span>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 block">Convites Pendentes</span>
                <span className="text-2xl font-black text-amber-800">{pendentes}</span>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 block">Links Expirados</span>
                <span className="text-2xl font-black text-rose-800">{expirados}</span>
              </div>
            </div>

            {/* Barra de Filtros e Busca */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-slate-200">
              <div className="relative w-full sm:w-96">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar candidato por nome, e-mail ou vaga..."
                  value={termoBusca}
                  onChange={e => setTermoBusca(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 text-xs font-semibold bg-slate-50 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-slate-900"
                />
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
                <button
                  onClick={() => setFiltroStatus("TODOS")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer",
                    filtroStatus === "TODOS"
                      ? "bg-[#0F172B] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  Todos
                </button>

                {/* Filtro por Cargo / Vaga Pretendida ao lado direito da aba TODOS */}
                <div className="relative inline-flex items-center shrink-0">
                  <select
                    value={filtroCargo}
                    onChange={e => setFiltroCargo(e.target.value)}
                    className={cn(
                      "px-3 py-1.5 pr-7 rounded-lg text-[11px] font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer appearance-none border",
                      filtroCargo !== "TODOS"
                        ? "bg-[#0F172B] text-white border-[#0F172B]"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 border-transparent"
                    )}
                  >
                    <option value="TODOS" className="text-slate-900 bg-white">
                      {filtroCargo !== "TODOS" ? "Limpar filtro (Todos)" : "Cargo / Vaga Pretendida"}
                    </option>
                    <option value="Estágio" className="text-slate-900 bg-white">Estágio</option>
                    <option value="Corretor" className="text-slate-900 bg-white">Corretor</option>
                    <option value="Supervisor" className="text-slate-900 bg-white">Supervisor</option>
                    <option value="Operacional" className="text-slate-900 bg-white">Operacional</option>
                    <option value="Recursos Humanos" className="text-slate-900 bg-white">Recursos Humanos</option>
                    <option value="Outro" className="text-slate-900 bg-white">Outro</option>
                  </select>
                  {filtroCargo !== "TODOS" ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setFiltroCargo("TODOS")
                      }}
                      title="Desmarcar filtro de cargo"
                      aria-label="Desmarcar filtro de cargo"
                      className="absolute right-1.5 p-0.5 rounded hover:bg-white/20 text-white transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 absolute right-2 pointer-events-none text-slate-500 transition-colors" />
                  )}
                </div>

                {/* Filtro por Situação */}
                <div className="relative inline-flex items-center shrink-0">
                  <select
                    value={
                      filtroStatus === "concluido" ||
                      filtroStatus === "ja_vistos" ||
                      filtroStatus === "pendente" ||
                      filtroStatus === "expirado"
                        ? filtroStatus
                        : "TODOS"
                    }
                    onChange={e =>
                      setFiltroStatus(
                        e.target.value as "TODOS" | "concluido" | "ja_vistos" | "pendente" | "expirado"
                      )
                    }
                    aria-label="Situação"
                    className={cn(
                      "px-3 py-1.5 pr-7 rounded-lg text-[11px] font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer appearance-none border",
                      filtroStatus === "concluido" ||
                        filtroStatus === "ja_vistos" ||
                        filtroStatus === "pendente" ||
                        filtroStatus === "expirado"
                        ? "bg-[#0F172B] text-white border-[#0F172B]"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 border-transparent"
                    )}
                  >
                    <option value="TODOS" className="text-slate-900 bg-white">
                      {filtroStatus === "concluido" ||
                      filtroStatus === "ja_vistos" ||
                      filtroStatus === "pendente" ||
                      filtroStatus === "expirado"
                        ? "Limpar filtro (Todas)"
                        : "Situação"}
                    </option>
                    <option value="concluido" className="text-slate-900 bg-white">Concluídos</option>
                    <option value="ja_vistos" className="text-slate-900 bg-white">Já Vistos</option>
                    <option value="pendente" className="text-slate-900 bg-white">Pendentes</option>
                    <option value="expirado" className="text-slate-900 bg-white">Expirados</option>
                  </select>
                  {filtroStatus === "concluido" ||
                  filtroStatus === "ja_vistos" ||
                  filtroStatus === "pendente" ||
                  filtroStatus === "expirado" ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setFiltroStatus("TODOS")
                      }}
                      title="Desmarcar filtro de situação"
                      aria-label="Desmarcar filtro de situação"
                      className="absolute right-1.5 p-0.5 rounded hover:bg-white/20 text-white transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 absolute right-2 pointer-events-none text-slate-500 transition-colors" />
                  )}
                </div>

                <button
                  onClick={() => {
                    setFiltroStatus("nao_vistos")
                    const primeiroNaoVisto = candidatosNoPeriodo.find(c => c.status === "concluido" && !c.perfil_visto)
                    setCandidatoSelecionadoId(primeiroNaoVisto ? (primeiroNaoVisto.id || primeiroNaoVisto.token_acesso) : "")
                  }}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer",
                    filtroStatus === "nao_vistos"
                      ? "bg-[#0F172B] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  Não Vistos
                </button>

                {/* Filtro por Turno ao lado direito de Não Vistos */}
                <div className="relative inline-flex items-center shrink-0">
                  <select
                    value={filtroTurno}
                    onChange={e => setFiltroTurno(e.target.value)}
                    aria-label="Turno"
                    className={cn(
                      "px-3 py-1.5 pr-7 rounded-lg text-[11px] font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer appearance-none border",
                      filtroTurno !== "TODOS"
                        ? "bg-[#0F172B] text-white border-[#0F172B]"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 border-transparent"
                    )}
                  >
                    <option value="TODOS" className="text-slate-900 bg-white">
                      {filtroTurno !== "TODOS" ? "Limpar filtro (Todos)" : "Turno"}
                    </option>
                    <option value="OK" className="text-slate-900 bg-white">OK</option>
                    <option value="REP TESTE" className="text-slate-900 bg-white">REP TESTE</option>
                    <option value="TURNO INCOMPATÍVEL" className="text-slate-900 bg-white">TURNO INCOMPATÍVEL</option>
                    <option value="SEM INTERESSE" className="text-slate-900 bg-white">SEM INTERESSE</option>
                    <option value="OUTROS" className="text-slate-900 bg-white">OUTROS</option>
                  </select>
                  {filtroTurno !== "TODOS" ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setFiltroTurno("TODOS")
                      }}
                      title="Desmarcar filtro de turno"
                      aria-label="Desmarcar filtro de turno"
                      className="absolute right-1.5 p-0.5 rounded hover:bg-white/20 text-white transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 absolute right-2 pointer-events-none text-slate-500 transition-colors" />
                  )}
                </div>

                {/* Filtro por Intervalo de Datas (Início e Fim) */}
                <div
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0 transition-colors",
                    filtroDataInicio || filtroDataFim
                      ? "bg-blue-50 text-blue-950"
                      : "bg-slate-100 text-slate-700"
                  )}
                >
                  <Calendar className={cn("w-3.5 h-3.5 shrink-0", filtroDataInicio || filtroDataFim ? "text-blue-600" : "text-slate-500")} />
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 leading-none">De:</span>
                  <input
                    type="date"
                    value={filtroDataInicio}
                    max={filtroDataFim || undefined}
                    onChange={e => setFiltroDataInicio(e.target.value)}
                    aria-label="Data inicial"
                    title="Data inicial"
                    className="bg-transparent text-xs leading-none font-bold text-slate-900 focus:outline-hidden cursor-pointer"
                  />
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 leading-none">Até:</span>
                  <input
                    type="date"
                    value={filtroDataFim}
                    min={filtroDataInicio || undefined}
                    onChange={e => setFiltroDataFim(e.target.value)}
                    aria-label="Data final"
                    title="Data final"
                    className="bg-transparent text-xs leading-none font-bold text-slate-900 focus:outline-hidden cursor-pointer"
                  />
                  {(filtroDataInicio || filtroDataFim) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFiltroDataInicio("")
                        setFiltroDataFim("")
                      }}
                      title="Limpar filtro de datas"
                      aria-label="Limpar filtro de datas"
                      className="p-0.5 rounded hover:bg-blue-200/70 text-blue-800 transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Listagem */}
            {loading ? (
              <div className="text-center py-12 text-slate-400 text-xs font-semibold">
                Carregando registros de candidatos...
              </div>
            ) : candidatosFiltrados.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-3xl p-12 text-center space-y-3">
                <Users className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="text-base font-black text-slate-800">Nenhum candidato encontrado</h3>
                <p className="text-xs text-slate-500 font-medium max-w-md mx-auto">
                  Clique no botão &ldquo;Convidar Candidato&rdquo; acima para gerar um link exclusivo de uso único para avaliação do perfil profissional.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {candidatosFiltrados.map(c => {
                  const link = `${typeof window !== "undefined" ? window.location.origin : ""}/avaliar/${c.token_acesso}`
                  const expiracao = new Date(c.data_expiracao).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

                  return (
                    <div
                      key={c.id || c.token_acesso}
                      className={cn(
                        "bg-white border rounded-2xl p-5 shadow-2xs transition-all hover:border-slate-300 flex flex-col md:flex-row md:items-center justify-between gap-4",
                        c.status === "concluido" ? "border-emerald-200/80 bg-emerald-50/10" : "border-slate-200"
                      )}
                    >
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-black text-slate-900 text-base">{c.nome}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-700">
                            {c.cargo_pretendido || "Candidato"}
                          </span>
                          {c.turno && (() => {
                            const textoTurno =
                              c.turno === "OUTROS"
                                ? (c.turno_outros?.trim() || "OUTROS")
                                : c.turno
                            const classeTurno =
                              c.turno === "OK"
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : c.turno === "REP TESTE"
                                ? "bg-indigo-100 text-indigo-800 border border-indigo-200"
                                : c.turno === "TURNO INCOMPATÍVEL"
                                ? "bg-orange-100 text-orange-800 border border-orange-200"
                                : c.turno === "SEM INTERESSE"
                                ? "bg-rose-100 text-rose-800 border border-rose-200"
                                : "bg-cyan-100 text-cyan-800 border border-cyan-200"
                            return (
                              <span
                                className={cn(
                                  "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider",
                                  classeTurno
                                )}
                              >
                                {textoTurno}
                              </span>
                            )
                          })()}
                          <span
                            className={cn(
                              "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider",
                              c.status === "concluido"
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : c.status === "pendente"
                                ? "bg-amber-100 text-amber-800 border border-amber-200"
                                : "bg-rose-100 text-rose-800 border border-rose-200"
                            )}
                          >
                            {c.status === "concluido" ? "Concluído" : c.status === "pendente" ? "Pendente" : "Expirado"}
                          </span>

                          {(c.perfilCalculado?.arqPrimario || c.arquetipo_primario) && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-200">
                              {c.perfilCalculado?.arqPrimario || c.arquetipo_primario}
                              {(c.perfilCalculado?.arqSecundario || c.arquetipo_secundario)
                                ? ` / ${c.perfilCalculado?.arqSecundario || c.arquetipo_secundario}`
                                : ""}
                            </span>
                          )}
                        </div>

                        {/* Detalhes de contato */}
                        <div className="flex items-center gap-4 text-xs text-slate-500 font-semibold flex-wrap">
                          {c.telefone && (
                            <span className="flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              {c.telefone}
                            </span>
                          )}
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            Validade até: {expiracao}
                          </span>
                        </div>
                      </div>

                      {/* Botões de Ação */}
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {c.status === "pendente" && (
                          <>
                            <button
                              onClick={() => copiarLink(link)}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                              title="Copiar link de avaliação"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar Link</span>
                            </button>

                            {c.telefone && (
                              <a
                                href={`https://api.whatsapp.com/send?phone=55${c.telefone.replace(/\D/g, "")}&text=${encodeURIComponent(
                                  obterTextoWhatsApp(c.nome, link, c.cargo_pretendido)
                                )}`}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition-colors"
                                title="Enviar convite pelo WhatsApp"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                          </>
                        )}

                        {c.status === "concluido" && (() => {
                          const candKey = c.id || c.token_acesso
                          const jaVisto = Boolean(c.perfil_visto)
                          return (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  setCandidatoSelecionadoId(candKey)
                                  setAbaAtiva("analise")
                                  window.scrollTo({ top: 0, left: 0, behavior: "instant" })
                                  if (typeof document !== "undefined") {
                                    document.documentElement.scrollTop = 0
                                    document.body.scrollTop = 0
                                  }
                                }}
                                className={cn(
                                  "flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-[11px] font-bold uppercase tracking-wider transition-all shadow-xs cursor-pointer",
                                  jaVisto
                                    ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
                                    : "bg-[#0F172B] hover:bg-slate-800"
                                )}
                                title={jaVisto ? "Perfil já visto (clique para ver novamente)" : "Ver Perfil Completo"}
                              >
                                {jaVisto ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-white" />
                                    <span>JÁ VISTO</span>
                                  </>
                                ) : (
                                  <>
                                    <span>Ver Perfil Completo</span>
                                    <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                                  </>
                                )}
                              </button>

                              {jaVisto && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    alternarVisto(c, false)
                                  }}
                                  className="flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                                  title="Desfazer: Reverter para não visto (caso clicado por engano)"
                                >
                                  <Undo2 className="w-3.5 h-3.5" />
                                  <span className="text-[11px] font-bold">Desfazer</span>
                                </button>
                              )}
                            </div>
                          )
                        })()}

                        {c.status === "expirado" && (
                          <button
                            onClick={() => renovarConvite(c.id, c.token_acesso)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition-colors cursor-pointer"
                            title="Reativar convite por mais 3 dias"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            <span>Renovar Link</span>
                          </button>
                        )}

                        <button
                          onClick={() => iniciarExclusao(c.id, c.token_acesso, c.nome)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Excluir candidato"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 2: ANÁLISE PSICOMÉTRICA DO CANDIDATO */}
        {abaAtiva === "analise" && (
          <div className="space-y-6">
            {/* Seletor do Candidato Analisado */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#0F172B] text-white flex items-center justify-center font-black">
                  <UserCheck className="w-5 h-5 text-emerald-400" />
                </span>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Candidato em Análise</span>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-base font-black text-slate-900">
                      {candidatoAtivo ? candidatoAtivo.nome : "Selecione um candidato concluído"}
                    </h3>
                    {candidatoAtivo?.telefone && (
                      <button
                        type="button"
                        onClick={() => copiarTelefoneCandidato(candidatoAtivo.telefone!)}
                        title="Clique para copiar o telefone"
                        className="group inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-blue-600 transition-colors cursor-pointer select-none"
                      >
                        <Phone className="w-4 h-4 text-slate-900 group-hover:text-blue-500 transition-colors" />
                        <span>{candidatoAtivo.telefone}</span>
                        {telefoneCopiado ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 animate-in fade-in">
                            <Check className="w-3.5 h-3.5" />
                            <span>Copiado!</span>
                          </span>
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-500 transition-colors opacity-70 group-hover:opacity-100" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <select
                value={candidatoSelecionadoId}
                onChange={e => setCandidatoSelecionadoId(e.target.value)}
                className="w-full sm:w-80 px-3 py-2 text-xs font-bold bg-white rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-900"
              >
                <option value="">Selecione um candidato concluído...</option>
                {candidatos
                  .filter(c => c.status === "concluido")
                  .map(c => (
                    <option key={c.id || c.token_acesso} value={c.id || c.token_acesso}>
                      {c.nome} ({c.cargo_pretendido || "Candidato"})
                    </option>
                  ))}
              </select>
            </div>

            {carregandoDetalhe && !perfilAtivo ? (
              <div className="bg-slate-50 border border-slate-200 rounded-3xl p-12 text-center space-y-2">
                <p className="text-sm font-black text-slate-700">Carregando análise completa do candidato...</p>
                <p className="text-xs text-slate-500 font-medium">Buscando questionário inicial e dimensões psicométricas.</p>
              </div>
            ) : !candidatoAtivo || candidatoAtivo.status !== "concluido" || !perfilAtivo ? (
              <div className="bg-slate-50 border border-slate-200 rounded-3xl p-12 text-center space-y-3">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <h3 className="text-base font-black text-slate-800">Nenhum teste concluído selecionado</h3>
                <p className="text-xs text-slate-500 font-medium max-w-md mx-auto">
                  Selecione um candidato que já tenha finalizado a avaliação no seletor acima para ver a análise comportamental detalhada.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* 1. Nome do Perfil & Arquétipo */}
                <div className="pt-2 pb-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#0F172B] text-white">
                        Arquétipo de Operação Identificado
                      </span>
                      {candidatoAtivo.perfil_visto ? (
                        <button
                          type="button"
                          onClick={() => alternarVisto(candidatoAtivo, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                          title="Clique para desmarcar 'Já Visto' e retornar este candidato para 'Não Vistos'"
                        >
                          <Undo2 className="w-3 h-3" />
                          <span>Desmarcar 'Já Visto'</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => alternarVisto(candidatoAtivo, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer"
                          title="Clique para marcar 'Já Visto' e mover este candidato para 'Já Vistos'"
                        >
                          <Check className="w-3 h-3" />
                          <span>Marcar 'Já Visto'</span>
                        </button>
                      )}
                    </div>
                    {candidatoAtivo.data_conclusao && (
                      <span className="text-xs text-slate-500 font-medium">
                        Respondido em {new Date(candidatoAtivo.data_conclusao).toLocaleDateString("pt-BR")}
                      </span>
                    )}
                  </div>

                  <h2 className="text-[28px] sm:text-[33px] font-black text-slate-900 tracking-tight mt-4 leading-snug">
                    {perfilAtivo.tipoResultado}
                  </h2>
                </div>

                {/* Questionário Inicial do Candidato (6 perguntas pré-teste) */}
                {candidatoAtivo.respostas?.questionario_inicial && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-4 shadow-xs">
                    <div className="flex items-center gap-2 text-slate-900 border-b border-slate-100 pb-3">
                      <GraduationCap className="w-4.5 h-4.5 text-blue-600" />
                      <h3 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-wider">
                        Questionário Inicial — Rotina & Disponibilidade
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1 md:col-span-2 lg:col-span-3">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                          1. Instituição de ensino e curso
                        </span>
                        <p className="text-sm font-bold text-slate-900 whitespace-pre-wrap leading-relaxed">
                          {candidatoAtivo.respostas.questionario_inicial.instituicao_ensino || "—"}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                          2. Período de estudo
                        </span>
                        <p className="text-sm font-black text-slate-900">
                          {candidatoAtivo.respostas.questionario_inicial.periodo_estudo || "—"}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                          3. Horário de saída da aula
                        </span>
                        <p className="text-sm font-black text-slate-900">
                          {candidatoAtivo.respostas.questionario_inicial.horario_saida || "—"}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                          4. Disponibilidade de horário
                        </span>
                        <p className="text-sm font-black text-emerald-700">
                          {candidatoAtivo.respostas.questionario_inicial.disponibilidade_estagio || "—"}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                          5. Deslocamento até a empresa
                        </span>
                        <p className="text-sm font-black text-slate-900">
                          {candidatoAtivo.respostas.questionario_inicial.deslocamento || "—"}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1 md:col-span-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                          6. Disponibilidade para ajustar rotina de estudos
                        </span>
                        <p
                          className={cn(
                            "text-sm font-black",
                            candidatoAtivo.respostas.questionario_inicial.compatibilidade_horarios === "Sim"
                              ? "text-emerald-700"
                              : "text-amber-700"
                          )}
                        >
                          {candidatoAtivo.respostas.questionario_inicial.compatibilidade_horarios || "—"}
                        </p>
                      </div>
                    </div>

                    {/* Campo TURNO logo abaixo do container com as respostas */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                        TURNO
                      </label>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="relative w-full sm:w-64 shrink-0">
                          <select
                            value={candidatoAtivo.turno || ""}
                            onChange={(e) => {
                              const novoTurno = e.target.value
                              const novoOutros = novoTurno === "OUTROS" ? (candidatoAtivo.turno_outros || "") : ""
                              atualizarTurnoCandidato(candidatoAtivo, novoTurno, novoOutros, true)
                            }}
                            aria-label="Turno"
                            className="w-full px-3 py-2 pr-8 text-xs font-bold bg-white rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-slate-900 appearance-none cursor-pointer"
                          >
                            <option value="">Selecione...</option>
                            <option value="OK">OK</option>
                            <option value="REP TESTE">REP TESTE</option>
                            <option value="TURNO INCOMPATÍVEL">TURNO INCOMPATÍVEL</option>
                            <option value="SEM INTERESSE">SEM INTERESSE</option>
                            <option value="OUTROS">OUTROS</option>
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {candidatoAtivo.turno === "OUTROS" && (
                          <input
                            type="text"
                            placeholder="Especifique o turno..."
                            value={candidatoAtivo.turno_outros || ""}
                            onChange={(e) => {
                              atualizarTurnoCandidato(candidatoAtivo, "OUTROS", e.target.value, false)
                            }}
                            onBlur={(e) => {
                              atualizarTurnoCandidato(candidatoAtivo, "OUTROS", e.target.value, true)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault()
                                atualizarTurnoCandidato(candidatoAtivo, "OUTROS", (e.target as HTMLInputElement).value, true)
                                ;(e.target as HTMLInputElement).blur()
                              }
                            }}
                            className="w-full flex-1 px-3 py-2 text-xs font-semibold bg-white rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-slate-900"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. Síntese do Perfil */}
                <div className="bg-emerald-100/90 border border-emerald-300 rounded-2xl p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-black text-emerald-900 uppercase tracking-wider">
                    <Sparkles className="w-4 h-4 text-emerald-700" />
                    <span>SÍNTESE DO PERFIL DO CANDIDATO</span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-emerald-950 leading-relaxed">
                    {perfilAtivo.resumo}
                  </p>
                </div>

                {/* 3. As Três Forças Naturais */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
                  <div className="flex items-center gap-2 text-slate-900 border-b border-slate-100 pb-3">
                    <Zap className="w-4.5 h-4.5 text-emerald-600" />
                    <h3 className="text-base font-black text-slate-900 uppercase tracking-wider">
                      As 3 Forças Naturais do Candidato
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                    {perfilAtivo.tresForcas.map((f, i) => (
                      <div key={i} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                        <span className="text-xs font-black uppercase tracking-wider text-emerald-700 block">{f.dimensao}</span>
                        <p className="text-xs sm:text-sm text-slate-700 font-semibold leading-relaxed">{f.texto}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4. Pontos de Atenção & Riscos */}
                <div className="bg-slate-100/80 border border-slate-300 rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
                  <div className="flex items-center gap-2 text-slate-900 border-b border-slate-200 pb-3">
                    <AlertCircle className="w-4.5 h-4.5 text-amber-600" />
                    <h3 className="text-base font-black text-slate-900 uppercase tracking-wider">
                      Pontos de Atenção para a Contratação
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    {perfilAtivo.pontosAtencao.map((p, i) => (
                      <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5 shadow-2xs">
                        {p.dimensao && (
                          <span className="text-sm font-black uppercase tracking-wider text-amber-700 block">{p.dimensao}</span>
                        )}
                        <p className="text-sm sm:text-base text-slate-700 font-semibold leading-relaxed">{p.texto}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 5. As 6 Dimensões Psicométricas */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
                  <div className="flex items-center gap-2 text-slate-900 border-b border-slate-100 pb-3">
                    <Layers className="w-4.5 h-4.5 text-blue-600" />
                    <h3 className="text-base font-black text-slate-900 uppercase tracking-wider">
                      Mapeamento das 6 Dimensões Comportamentais
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(Object.keys(DIMENSOES_INFO) as DimensaoCodigo[]).map(cod => {
                      const score = perfilAtivo.normalizedScores[cod] || 0
                      const faixa = perfilAtivo.faixas[cod] || "Equilibrada"
                      const info = DIMENSOES_INFO[cod]

                      return (
                        <div key={cod} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                              {info.nome} ({cod})
                            </span>
                            <span className="text-xs font-black text-slate-700">
                              {score} pts &bull; <strong className="text-blue-700">{faixa}</strong>
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full transition-all"
                              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium leading-tight">
                            {info.oQueMede}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 6. Modo de Aprendizagem & Desafio de Desenvolvimento */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-xs">
                    <div className="flex items-center gap-2 text-slate-900 border-b border-slate-100 pb-2.5">
                      <BookOpen className="w-4.5 h-4.5 text-blue-600" />
                      <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                        Modo de Aprendizagem do Candidato
                      </h4>
                    </div>
                    <p className="text-base font-black text-slate-900">
                      {perfilAtivo.modoAprendizagemInfo.nome}
                    </p>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 font-semibold">
                      <span className="font-black text-slate-900 uppercase tracking-wider block mb-1 text-[11px]">Como Treinar este Candidato:</span>
                      {perfilAtivo.modoAprendizagemInfo.sequencia}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-xs">
                    <div className="flex items-center gap-2 text-slate-900 border-b border-slate-100 pb-2.5">
                      <Sparkles className="w-4.5 h-4.5 text-purple-600" />
                      <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                        Desafio de Desenvolvimento
                      </h4>
                    </div>
                    <p className="text-base font-black text-slate-900">
                      {perfilAtivo.desafioDesenvolvimento}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                      Alinhe esse ponto durante a entrevista de contratação para entender se o candidato tem maturidade para lidar com esse equilíbrio.
                    </p>
                  </div>
                </div>

                {/* 7. Guia do Líder para a Entrevista */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
                  <div className="flex items-center gap-2 text-slate-900 border-b border-slate-100 pb-3">
                    <Briefcase className="w-4.5 h-4.5 text-emerald-600" />
                    <h3 className="text-base font-black text-slate-900 uppercase tracking-wider">
                      Guia de Entrevista & Liderança para o RH
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-1">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">Direcionamento na Entrevista</span>
                      <p className="text-xs text-slate-600 leading-relaxed font-semibold">{perfilAtivo.guiaLider.direcionamento}</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-1">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">O que Motiva este Perfil</span>
                      <p className="text-xs text-slate-600 leading-relaxed font-semibold">{perfilAtivo.guiaLider.motivadores}</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-1">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">Como Cobrar Resultados</span>
                      <p className="text-xs text-slate-600 leading-relaxed font-semibold">{perfilAtivo.guiaLider.cobranca}</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-1">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">Sinais Sob Pressão</span>
                      <p className="text-xs text-slate-600 leading-relaxed font-semibold">{perfilAtivo.guiaLider.sobPressao}</p>
                    </div>
                  </div>
                </div>

                {/* 8. Consistência Lógica das Respostas */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <Shield className="w-5 h-5 text-blue-600" />
                    <div>
                      <span className="text-xs font-black text-slate-900 block">Índice de Consistência Interna</span>
                      <span className="text-xs text-slate-500 font-medium">
                        Valida se as escolhas entre as 36 questões foram coerentes entre si.
                      </span>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider",
                      perfilAtivo.consistenciaClassificacao === "Alta"
                        ? "bg-emerald-100 text-emerald-800"
                        : perfilAtivo.consistenciaClassificacao === "Adequada"
                        ? "bg-blue-100 text-blue-800"
                        : "bg-amber-100 text-amber-800"
                    )}
                  >
                    Consistência {perfilAtivo.consistenciaClassificacao} ({perfilAtivo.consistenciaIndice}%)
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

      </div>

      {/* Modal Convidar Candidato */}
      {modalConvidar && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-black">
                  <UserCheck className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Convidar Novo Candidato</h3>
                  <p className="text-xs text-slate-500 font-medium">Gera link temporário de uso único</p>
                </div>
              </div>
              <button
                onClick={() => setModalConvidar(false)}
                className="text-slate-400 hover:text-slate-700 font-bold text-lg cursor-pointer"
              >
                &times;
              </button>
            </div>

            {conviteGerado ? (
              <div className="space-y-4">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800 font-black text-xs uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Convite Gerado com Sucesso!</span>
                  </div>
                  <p className="text-xs text-emerald-950 font-semibold leading-relaxed">
                    O link de acesso para <strong>{conviteGerado.nome}</strong> está pronto. Envie para o candidato:
                  </p>

                  <div className="p-2.5 bg-white border border-emerald-300 rounded-xl flex items-center justify-between gap-2 text-xs font-mono text-slate-700 select-all overflow-x-auto">
                    <span className="truncate">{conviteGerado.link}</span>
                    <button
                      onClick={() => copiarLink(conviteGerado.link)}
                      className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0 transition-colors cursor-pointer"
                      title="Copiar link"
                    >
                      {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {conviteGerado.telefone && (
                    <a
                      href={`https://api.whatsapp.com/send?phone=55${conviteGerado.telefone.replace(/\D/g, "")}&text=${encodeURIComponent(
                        obterTextoWhatsApp(conviteGerado.nome, conviteGerado.link, conviteGerado.cargo_pretendido)
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-xs"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Enviar no WhatsApp</span>
                    </a>
                  )}

                  <button
                    onClick={() => setModalConvidar(false)}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#0F172B] hover:bg-slate-800 text-white font-bold text-[11px] uppercase tracking-wider transition-all cursor-pointer"
                  >
                    Concluir
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={criarConvite} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                    Nome Completo do Candidato
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Carlos Eduardo Silveira"
                    value={formNome}
                    onChange={e => setFormNome(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    placeholder="(11) 98765-4321"
                    value={formTelefone}
                    onChange={e => setFormTelefone(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                      Cargo / Vaga Pretendida
                    </label>
                    <select
                      value={formCargo}
                      onChange={e => setFormCargo(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold bg-slate-50 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-900"
                    >
                      <option value="Estágio">Estágio</option>
                      <option value="Corretor">Corretor</option>
                      <option value="Supervisor">Supervisor</option>
                      <option value="Operacional">Operacional</option>
                      <option value="Recursos Humanos">Recursos Humanos</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                      Validade do Link
                    </label>
                    <select
                      value={formValidade}
                      onChange={e => setFormValidade(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold bg-slate-50 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-900"
                    >
                      <option value="1">24 horas (recomendado)</option>
                      <option value="2">48 horas</option>
                      <option value="3">3 dias</option>
                      <option value="7">7 dias</option>
                    </select>
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setModalConvidar(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={salvandoConvite}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] uppercase tracking-wider transition-all shadow-xs flex items-center gap-2 cursor-pointer"
                  >
                    {salvandoConvite ? "Gerando link..." : "Gerar Link"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Exclusão */}
      {candidatoParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1 flex-1">
                <h3 className="text-base font-black text-slate-900 leading-tight">Confirmar Exclusão</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tem certeza que deseja excluir o convite de <strong className="text-slate-900 font-bold">{candidatoParaExcluir.nome}</strong>?
                </p>
                <p className="text-[11px] text-rose-600 font-semibold mt-1">
                  Esta ação é irreversível e o link de acesso será imediatamente invalidado.
                </p>
              </div>
            </div>

            <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                disabled={excluindo}
                onClick={() => setCandidatoParaExcluir(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindo}
                onClick={confirmarExclusao}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{excluindo ? "Excluindo..." : "Sim, Excluir"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
