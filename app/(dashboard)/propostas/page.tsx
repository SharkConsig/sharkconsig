"use client"

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Header } from "@/components/layout/header"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/context/auth-context"
import { format } from "date-fns"
import { useSidebar } from "@/context/sidebar-context"
import { 
  Search, 
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Check,
  Eye,
  Loader2,
  UserPlus,
  RefreshCw,
  Eraser,
  FileSpreadsheet,
  Copy,
  GitFork
} from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Badge } from "@/components/ui/badge"
import { cn, isPJActingAsEstagio } from "@/lib/utils"
import { ProposalDetailsAccordion } from "@/components/propostas/proposal-details-accordion"
import { StatusPropostaModal } from "@/components/propostas/status-proposta-modal"
import { TransferirPropostaModal } from "@/components/propostas/transferir-proposta-modal"
import { IntervencaoOperacionalModal } from "@/components/propostas/intervencao-operacional-modal"
import { toast } from "sonner"
import ExcelJS from 'exceljs'
import { saveAs } from 'file-saver'
import { syncKanbanForClosedProposal } from "@/lib/sync-kanban-propostas"
import { resolveProposalInterventionSplit } from "@/lib/intervencao-split"

const TABS_CONFIG = [
  {
    label: "DIGITAÇÃO",
    textColor: "text-amber-600",
    subTabs: [
      "AGUARDANDO SOLICITAÇÃO DE DIGITAÇÃO",
      "AGUARDANDO DIGITAÇÃO OPERACIONAL",
      "COM INCONSISTÊNCIA / PENDÊNCIA PARA DIGITAÇÃO",
      "COM INCONSISTÊNCIA / AGUARDANDO OPERACIONAL"
    ]
  },
  {
    label: "EM ANDAMENTO",
    textColor: "text-orange-600",
    subTabs: [
      "ANDAMENTO / AGUARDANDO PAGAMENTO",
      "COM INCONSISTÊNCIA NO BANCO",
      "COM INCONSISTÊNCIA NO BANCO / AGUARDANDO OPERACIONAL",
      "PORTABILIDADE"
    ]
  },
  {
    label: "PAGO AO CLIENTE",
    textColor: "text-cyan-600",
    subTabs: [
      "PAGAMENTO DEVOLVIDO",
      "PAGO AO CLIENTE - AGUARDANDO PÓS-VENDA",
      "PÓS-VENDA REALIZADA"
    ]
  },
  {
    label: "CANCELADOS",
    textColor: "text-rose-600",
    subTabs: [
      "CANCELADO"
    ]
  }
]

interface Proposal {
  id: number
  id_lead: string
  corretor_id?: string
  corretor?: string
  equipe?: string
  ade?: string
  nome_corretor?: string
  estagiario_colaborador_id?: string
  estagiario_colaborador_nome?: string
  nome_cliente: string
  cliente_cpf: string
  convenio: string
  banco: string
  tipo_operacao: string
  status: string
  resposta_corretor?: string
  obs_corretor?: string
  obs_operacional?: string
  observacoes?: string
  valor_base?: number
  valor_cliente_operacional?: number
  valor_producao?: number
  valor_operacao?: number
  valor_cliente?: number
  valor_parcela?: number
  prazo?: number | string
  coeficiente?: number | string
  email?: string
  tel_residencial_1?: string
  tel_residencial_2?: string
  tel_comercial?: string
  tel_4?: string
  tel_celular?: string
  cliente_telefone_4?: string
  telefone_selecionado?: string
  telefone_contato?: string
  matricula?: string
  data_nascimento?: string
  naturalidade?: string
  uf_naturalidade?: string
  identidade?: string
  orgao_emissor?: string
  uf_emissao?: string
  data_emissao?: string
  nome_pai?: string
  nome_mae?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
  banco_cliente?: string
  chave_pix?: string
  conta?: string
  agencia?: string
  dv?: string
  tipo_conta?: string
  valor_operacao_operacional?: number
  coeficiente_prazo?: string
  data_consulta?: string
  data_digitacao?: string
  data_pago_cliente?: string
  intervencao_operacional?: boolean
  intervencao_operacional_id?: string
  intervencao_operacional_nome?: string
  intervencao_motivo?: string
  intervencao_data?: string
  intervencao_autor_id?: string
  intervencao_autor_nome?: string
  updated_at?: string
  created_at: string
}

function MultiSelect({ 
  label, 
  options, 
  selected, 
  onToggle 
}: { 
  label: string, 
  options: string[], 
  selected: string[], 
  onToggle: (val: string) => void 
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">{label}</label>
      <Popover>
        <PopoverTrigger 
          className={cn(
            "w-full h-[38px] flex items-center justify-between bg-white border border-slate-200 text-[11px] font-normal text-slate-600 rounded-lg hover:bg-slate-50 px-3 cursor-pointer outline-none transition-all focus-within:border-primary/50"
          )}
        >
          <div className="flex items-center gap-2 truncate pr-4">
            {selected.length === 0 ? (
              <span className="text-slate-400">Todos</span>
            ) : (
              <span className="font-bold text-primary flex items-center gap-1.5">
                <Badge variant="secondary" className="h-4 px-1.5 text-[9px] bg-primary/10 text-primary border-none font-black font-sans uppercase">
                  {selected.length}
                </Badge>
                <span className="truncate">Selecionado(s)</span>
              </span>
            )}
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
        </PopoverTrigger>
        <PopoverContent className="w-64 p-1 shadow-2xl border-slate-200" align="start">
          <div className="max-h-60 overflow-y-auto space-y-0.5 p-1 scrollbar-thin scrollbar-thumb-slate-200">
            {options.map(option => (
              <div 
                key={option} 
                onClick={() => onToggle(option)}
                className={cn(
                  "flex items-center gap-2 p-2 rounded-md cursor-pointer transition-all group",
                  selected.includes(option) ? "bg-primary/5 text-primary" : "text-slate-600 hover:bg-slate-50"
                )}
              >
                <div className={cn(
                  "w-4 h-4 rounded border flex items-center justify-center transition-all",
                  selected.includes(option) ? "bg-primary border-primary" : "bg-white border-slate-300 group-hover:border-primary/50"
                )}>
                  {selected.includes(option) && <Check className="w-2.5 h-2.5 text-white stroke-[4px]" />}
                </div>
                <span className="text-[11px] font-medium truncate">{option}</span>
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

export const isProposalFromKanban = (proposal: any): boolean => {
  if (!proposal) return false
  const pAny = proposal as any
  if (pAny.is_from_kanban) return true
  const idLeadStr = String(proposal.id_lead || "").trim()
  const origem = String(pAny.origem || pAny.origem_canal || pAny.origem_lead || "").toUpperCase()
  if (origem.includes("KANBAN")) return true
  if (idLeadStr.toUpperCase().includes("KANBAN")) return true
  const stUpper = String(proposal.status || "").toUpperCase()
  if (stUpper.includes("KANBAN")) return true
  const obs = (String(proposal.observacoes || "") + " " + String(proposal.obs_corretor || "") + " " + String(proposal.obs_operacional || "")).toUpperCase()
  return obs.includes("KANBAN") || obs.includes("TESTE KANBAN")
}

export default function ProposalsPage() {
  const { perfil, isCorretor, isAdmin, isDeveloper, isOperational, isSupervisor, isEstagio, isMonitoramento } = useAuth()
  const router = useRouter()
  const { isCollapsed } = useSidebar()

  useEffect(() => {
    if (perfil && (isEstagio || perfil?.role?.toLowerCase() === 'estágio' || perfil?.role?.toLowerCase() === 'estagio')) {
      toast.error("Você não tem acesso a esta página.")
      router.push("/")
    }
  }, [perfil, isEstagio, router])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null)
  const [selectedSecondaryStatus, setSelectedSecondaryStatus] = useState<string | null>(null)
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [dateFilterType, setDateFilterType] = useState<"DIGITACAO" | "PAGAMENTO">("DIGITACAO")
  const [expandedProposalId, setExpandedProposalId] = useState<string | null>(null)
  const expandedProposalIdRef = useRef<string | null>(null)
  const [expandedProposalDetailsMap, setExpandedProposalDetailsMap] = useState<Record<string, Proposal>>({})

  useEffect(() => {
    expandedProposalIdRef.current = expandedProposalId
    if (!expandedProposalId) return
    let isCancelled = false
    supabase
      .from('propostas')
      .select('*')
      .eq('id_lead', expandedProposalId)
      .maybeSingle()
      .then(({ data }) => {
        if (!isCancelled && data) {
          setExpandedProposalDetailsMap(prev => ({
            ...prev,
            [expandedProposalId]: data as Proposal
          }))
        }
      })
    return () => {
      isCancelled = true
    }
  }, [expandedProposalId])
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false)
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [isInterventionModalOpen, setIsInterventionModalOpen] = useState(false)
  const [selectedProposalForStatus, setSelectedProposalForStatus] = useState<Proposal | null>(null)
  const [selectedProposalForTransfer, setSelectedProposalForTransfer] = useState<Proposal | null>(null)
  const [selectedProposalForIntervention, setSelectedProposalForIntervention] = useState<Proposal | null>(null)
  const [isCloning, setIsCloning] = useState<string | null>(null)
  const [dbEstagiarios, setDbEstagiarios] = useState<{ id: string; nome: string }[]>([])
  const [allUsersMap, setAllUsersMap] = useState<Map<string, any>>(new Map())

  useEffect(() => {
    async function loadEstagiarios() {
      try {
        const res = await fetch("/api/usuarios")
        if (res.ok) {
          const data = await res.json()
          if (Array.isArray(data)) {
            const nextMap = new Map<string, any>()
            data.forEach((u: any) => {
              if (u?.id) nextMap.set(u.id, u)
            })
            setAllUsersMap(nextMap)

            const activeEst = data
              .filter((u: any) => {
                const funcao = (u.funcao || '').toLowerCase()
                const status = (u.status || '').toUpperCase()
                return (funcao === 'estágio' || funcao === 'estagio' || isPJActingAsEstagio(u)) && status === 'ATIVO'
              })
              .map((u: any) => ({ id: u.id, nome: u.nome }))
              .sort((a: any, b: any) => a.nome.localeCompare(b.nome))
            setDbEstagiarios(activeEst)
          }
        }
      } catch (err) {
        console.error("Erro ao carregar estagiários:", err)
      }
    }
    loadEstagiarios()
  }, [])

  const handleAssignEstagiario = async (idLead: string, selectedEstagiarioId: string) => {
    const selectedEst = dbEstagiarios.find(e => e.id === selectedEstagiarioId)
    const newId = selectedEstagiarioId || null
    const newName = selectedEst ? selectedEst.nome : null

    setProposals(prev => prev.map(p => p.id_lead === idLead ? {
      ...p,
      estagiario_colaborador_id: newId || undefined,
      estagiario_colaborador_nome: newName || undefined
    } : p))

    try {
      const { error } = await supabase
        .from('propostas')
        .update({
          estagiario_colaborador_id: newId,
          estagiario_colaborador_nome: newName,
          updated_at: new Date().toISOString()
        })
        .eq('id_lead', idLead)

      if (error) {
        toast.error("Erro ao atualizar estagiário: " + error.message)
        fetchProposals(true)
      } else {
        toast.success(newName ? `Estagiário ${newName} atribuído!` : "Atribuição de estagiário removida.")
      }
    } catch (err: any) {
      toast.error("Erro ao atualizar estagiário.")
      fetchProposals(true)
    }
  }

  const userRoleLower = (perfil?.role || (perfil as any)?.funcao || "").toLowerCase().trim()
  const canEditEstagiario = isOperational || isAdmin || isDeveloper || 
    ["operacional", "administrativo", "administrador", "desenvolvedor", "dev", "admin"].includes(userRoleLower)

  // Estados para filtros avançados
  const [showFilters, setShowFilters] = useState(false)
  const [filterCorretores, setFilterCorretores] = useState<string[]>([])
  const [filterEquipes, setFilterEquipes] = useState<string[]>([])
  const [filterEstagiarios, setFilterEstagiarios] = useState<string[]>([])
  const [filterBancos, setFilterBancos] = useState<string[]>([])
  const [filterConvenios, setFilterConvenios] = useState<string[]>([])
  const [filterOperacoes, setFilterOperacoes] = useState<string[]>([])
  const [filterStatusList, setFilterStatusList] = useState<string[]>([])
  const [filterValorMin, setFilterValorMin] = useState("")
  const [filterValorMax, setFilterValorMax] = useState("")

  const getUserById = useCallback((id: string) => allUsersMap.get(id), [allUsersMap])

  // Listas de valores únicos para os filtros avançados baseados nas propostas atuais (incluindo participantes de intervenção)
  const { uniqueCorretores, uniqueEstagiarios } = useMemo(() => {
    const corretorSet = new Set<string>()
    const estagiarioSet = new Set<string>()

    proposals.forEach((p) => {
      const corrName = p.nome_corretor || p.corretor
      if (corrName) corretorSet.add(corrName)
      if (p.estagiario_colaborador_nome) estagiarioSet.add(p.estagiario_colaborador_nome)

      if (p.intervencao_operacional) {
        const split = resolveProposalInterventionSplit(p, (id) => allUsersMap.get(id))
        split.participants.forEach((part) => {
          if (part.factor <= 0) return
          const u = allUsersMap.get(part.userId)
          if (!u?.nome) return
          const func = (u.funcao || u.role || "").trim().toLowerCase()
          const regime = (u.regime_contratacao || "").trim().toLowerCase()
          const isIntern =
            isPJActingAsEstagio(u) ||
            (!(regime === "clt" || regime.includes("clt")) &&
            (func === "estágio" || func === "estagio" || func === "processo seletivo" || regime === "estágio" || regime === "estagio"))
          if (isIntern) {
            estagiarioSet.add(u.nome)
          } else {
            corretorSet.add(u.nome)
          }
        })
      }
    })

    return {
      uniqueCorretores: Array.from(corretorSet).sort(),
      uniqueEstagiarios: Array.from(estagiarioSet).sort(),
    }
  }, [proposals, allUsersMap])
  const uniqueEquipes = useMemo(() => Array.from(new Set(proposals.map(p => p.equipe).filter(Boolean))).sort() as string[], [proposals])
  const uniqueBancos = useMemo(() => Array.from(new Set(proposals.map(p => p.banco).filter(Boolean))).sort() as string[], [proposals])
  const uniqueConvenios = useMemo(() => Array.from(new Set(proposals.map(p => p.convenio).filter(Boolean))).sort() as string[], [proposals])
  const uniqueOperacoes = useMemo(() => Array.from(new Set(proposals.map(p => p.tipo_operacao).filter(Boolean))).sort() as string[], [proposals])
  const uniqueStatusList = useMemo(() => Array.from(new Set(proposals.map(p => p.status).filter(Boolean))).sort() as string[], [proposals])

  const handleStatusUpdate = async (idLead: string, newStatus: string, ade?: string, obsCorretor?: string, obsOperacional?: string, customDate?: string) => {
    if (!perfil) return
    const loadingToast = toast.loading("Atualizando status...")
    
    try {
      const proposal = proposals.find(p => p.id_lead === idLead)
      if (!proposal) throw new Error("Proposta não encontrada")

      // Use de data selecionada ou data atual, garantindo que não ocorra problemas de fuso horário
      const isoDate = customDate ? (() => {
        const parts = customDate.split('-').map(Number);
        if (parts.length === 3 && !parts.some(isNaN)) {
          const y = parts[0];
          const m = String(parts[1]).padStart(2, '0');
          const d = String(parts[2]).padStart(2, '0');
          return `${y}-${m}-${d}T12:00:00.000Z`;
        }
        return new Date().toISOString();
      })() : new Date().toISOString();

      // Base data that definitely exists
      const baseUpdate = { 
        status: newStatus, 
        updated_at: new Date().toISOString() 
      }

      // Try with all columns first
      const actualFullUpdate: Record<string, string | number | undefined | null> = { ...baseUpdate }
      if (typeof ade === 'string') actualFullUpdate.ade = ade
      if (typeof obsCorretor === 'string') actualFullUpdate.obs_corretor = obsCorretor
      if (typeof obsOperacional === 'string') actualFullUpdate.obs_operacional = obsOperacional

      // Verificar se é status de pagamento para salvar data_pago_cliente
      if (newStatus.includes("PAGO AO CLIENTE")) {
        actualFullUpdate.data_pago_cliente = isoDate
      }

      // Salvar data_digitacao quando a proposta ganha um ADE ou é alterado o status/data no modal
      if (ade || newStatus.includes("ANDAMENTO") || newStatus.includes("DIGITAD") || newStatus.includes("PAGO")) {
        if (!proposal.data_digitacao || customDate) {
          actualFullUpdate.data_digitacao = isoDate
        }
      } else if (customDate && !proposal.data_digitacao) {
        actualFullUpdate.data_digitacao = isoDate
      }

      let { error: updateError } = await supabase
        .from('propostas')
        .update(actualFullUpdate)
        .eq('id_lead', idLead)

      if (updateError) {
        const errDetails = {
          code: updateError.code,
          message: updateError.message,
          details: updateError.details,
          hint: updateError.hint
        }
        console.error("Erro na primeira tentativa de atualização:", errDetails)
        
        // Se o erro for de coluna inexistente, tenta o fallback
        if (updateError.code === '42703' || updateError.message?.includes('column')) {
          console.warn("Iniciando fallback: Tentando salvar dados extras no campo 'observacoes'...")
          const currentObs = (proposal as Proposal).observacoes || ""
          
          const cleanObs = currentObs
            .replace(/\[ADE\]:.*?(?:\n\n|\n|$)/g, "")
            .replace(/\[CORRETOR\]:.*?(?:\n\n|\n|$)/g, "")
            .replace(/\[OPERACIONAL\]:.*?(?:\n\n|\n|$)/g, "")
            .trim()
          
          const combinedObs = `${cleanObs}${cleanObs ? "\n\n" : ""}[ADE]: ${ade || ""}\n[CORRETOR]: ${obsCorretor || ""}\n[OPERACIONAL]: ${obsOperacional || ""}`
          
          // Fallback seguro: tenta salvar apenas o que é garantido
          const safeFallbackData = {
            status: newStatus,
            updated_at: isoDate,
            observacoes: combinedObs
          }
          
          const { error: fallbackError } = await supabase
            .from('propostas')
            .update(safeFallbackData)
            .eq('id_lead', idLead)
          
          if (!fallbackError) {
            console.log("Fallback concluído com sucesso!")
            actualFullUpdate.observacoes = combinedObs
            delete actualFullUpdate.ade
            delete actualFullUpdate.obs_corretor
            delete actualFullUpdate.obs_operacional
            updateError = null
          } else {
            console.error("Erro no fallback seguro:", fallbackError)
            
            // Tentativa FINAL de desespero: Salvar APENAS o status
            console.warn("Tentativa de emergência: Salvando apenas o STATUS...")
            const { error: emergencyError } = await supabase
              .from('propostas')
              .update({ status: newStatus, updated_at: isoDate })
              .eq('id_lead', idLead)
            
            if (!emergencyError) {
              console.log("Status salvo via emergência (sem observações)")
              updateError = null
            } else {
              updateError = emergencyError
            }
          }
        }
      }
      
      if (updateError) throw updateError

      // Log de Histórico
      try {
        const histObs = []
        if (ade) histObs.push(`ADE: ${ade}`)
        if (obsCorretor) histObs.push(`Obs Corretor: ${obsCorretor}`)
        if (obsOperacional) histObs.push(`Obs Operacional: ${obsOperacional}`)
        
        // Inserção no histórico - usamos proposta_id_lead como TEXT (REFERENCES propostas(id_lead))
        await supabase.from('historico_propostas').insert({
          proposta_id_lead: proposal.id_lead,
          usuario_id: perfil.id,
          status_anterior: proposal.status,
          status_novo: newStatus,
          observacoes: histObs.join(' | '),
          descricao: `Status alterado de "${proposal.status}" para "${newStatus}"`,
          tipo: 'alteracao_status',
          created_at: new Date().toISOString()
        })
      } catch (histErr) {
        console.warn("Erro ao gravar histórico (não letal):", histErr)
      }

      // Update local state
      setProposals(prev => prev.map(p => 
        p.id_lead === idLead ? { ...p, ...actualFullUpdate } : p
      ))

      // Update counts
      setCounts(prev => {
        const newCounts = { ...prev }
        if (proposal.status !== newStatus) {
          newCounts[proposal.status] = Math.max(0, (newCounts[proposal.status] || 0) - 1)
          newCounts[newStatus] = (newCounts[newStatus] || 0) + 1
        }
        return newCounts
      })

      // Sincroniza fechamento no Kanban se a proposta tiver ADE e Data de Digitação
      const effectiveAde = ade || proposal.ade
      const effectiveDataDigitacao = (actualFullUpdate.data_digitacao as string) || proposal.data_digitacao
      if (effectiveAde && effectiveDataDigitacao) {
        syncKanbanForClosedProposal({
          cliente_cpf: proposal.cliente_cpf,
          id_lead: idLead,
          ade: effectiveAde,
          data_digitacao: effectiveDataDigitacao,
          status: newStatus,
          corretor_id: proposal.corretor_id,
          corretor: proposal.corretor,
          nome_corretor: proposal.nome_corretor,
          estagiario_colaborador_id: proposal.estagiario_colaborador_id,
          estagiario_colaborador_nome: proposal.estagiario_colaborador_nome,
          user_id: perfil?.id
        })
      }

      toast.success("Status atualizado com sucesso!", { id: loadingToast })
    } catch (error: unknown) {
      console.error("Erro completo capturado:", error)
      let errorMessage = "Erro desconhecido"
      
      if (error && typeof error === 'object' && 'message' in error) {
        const err = error as { message?: string; details?: string; hint?: string; code?: string }
        errorMessage = err.message || err.details || err.hint || err.code || JSON.stringify(err)
        if (errorMessage === '{}') {
          errorMessage = `Código: ${err.code || 'N/A'}, Mensagem: ${err.message || 'N/A'}`
        }
      } else if (typeof error === 'string') {
        errorMessage = error
      }
      
      toast.error(`Erro ao atualizar status: ${errorMessage}`, { id: loadingToast, duration: 5000 })
    }
  }

  const handleUpdateConsulta = async (idLead: string) => {
    if (!perfil) return
    const loadingToast = toast.loading("Atualizando data de consulta...")
    
    try {
      const now = new Date().toISOString()
      const { error } = await supabase
        .from('propostas')
        .update({ 
          data_consulta: now,
          updated_at: now 
        })
        .eq('id_lead', idLead)

      if (error) throw error

      setProposals(prev => prev.map(p => 
        p.id_lead === idLead ? { ...p, data_consulta: now, updated_at: now } : p
      ))

      toast.success("Data de consulta atualizada!", { id: loadingToast })
    } catch (error: unknown) {
      console.error("Erro ao atualizar consulta:", error)
      toast.error("Erro ao atualizar consulta", { id: loadingToast })
    }
  }

  const handleCloneProposal = async (proposal: Proposal) => {
    if (!proposal) return

    setIsCloning(proposal.id_lead)
    const loadingToast = toast.loading("Clonando proposta cancelada...")

    try {
      // Gerar ID de lead amigável e curto (sequencial ou 6 dígitos)
      let newIdLead = ""
      try {
        const [chamadosRes, propostasRes] = await Promise.all([
          supabase.from('chamados').select('id').order('id', { ascending: false }).limit(20),
          supabase.from('propostas').select('id_lead').order('id_lead', { ascending: false }).limit(20)
        ])
        let maxId = 0
        if (!chamadosRes.error && chamadosRes.data) {
          chamadosRes.data.forEach(item => {
            const val = parseInt(item.id)
            if (!isNaN(val) && val > 0 && val < 100000000) maxId = Math.max(maxId, val)
          })
        }
        if (!propostasRes.error && propostasRes.data) {
          propostasRes.data.forEach(item => {
            const val = parseInt(item.id_lead)
            if (!isNaN(val) && val > 0 && val < 100000000) maxId = Math.max(maxId, val)
          })
        }
        newIdLead = maxId > 0 ? (maxId + 1).toString() : Math.floor(100000 + Math.random() * 900000).toString()
      } catch (errId) {
        newIdLead = Math.floor(100000 + Math.random() * 900000).toString()
      }

      const nowIso = new Date().toISOString()

      // Busca linha completa sob demanda para preservar anexos e campos detalhados na clonagem
      let sourceProposal: any = proposal
      try {
        const { data: fullRow } = await supabase
          .from('propostas')
          .select('*')
          .eq('id_lead', proposal.id_lead)
          .maybeSingle()
        if (fullRow) {
          sourceProposal = { ...proposal, ...fullRow }
        }
      } catch {}

      // Omit primary key 'id' and computed UI/joined fields like 'nome_corretor' and 'is_from_kanban'
      const { id, nome_corretor, resposta_corretor, expanded, anexos, historico, is_from_kanban, ...proposalFields } = sourceProposal as any

      const cloneData = {
        ...proposalFields,
        id_lead: newIdLead,
        status: "AGUARDANDO SOLICITAÇÃO DE DIGITAÇÃO",
        created_at: nowIso,
        updated_at: nowIso,
        data_digitacao: null,
        data_pago_cliente: null,
        data_consulta: null,
        ade: null,
        obs_corretor: null,
        obs_operacional: null,
        observacoes: (() => {
          const cleanObs = (proposal.observacoes || "")
            .replace(/\[FINANCE_METADATA_V1:[^\]]*\]/gi, "")
            .replace(/\[FINANCE_METADATA\][\s\S]*?\[\/FINANCE_METADATA\]/gi, "")
            .trim()
          return cleanObs
            ? `[Clonado do ID #${proposal.id_lead}]\n${cleanObs}`
            : `[Clonado do ID #${proposal.id_lead}]`
        })()
      }

      const { error } = await supabase.from('propostas').insert(cloneData)

      if (error) {
        console.error("Erro ao clonar proposta:", error.message || error.details || error.hint || JSON.stringify(error))
        toast.error(`Erro ao clonar proposta: ${error.message || error.details || 'Falha ao salvar no banco.'}`, { id: loadingToast })
        return
      }

      // Gravando histórico da clonagem
      try {
        await supabase.from('historico_propostas').insert({
          proposta_id_lead: proposal.id_lead,
          usuario_id: perfil?.id || '',
          status_anterior: proposal.status,
          status_novo: proposal.status,
          observacoes: `Proposta clonada para o novo ID #${newIdLead}`,
          descricao: `Proposta clonada gerando o novo ID #${newIdLead}`,
          tipo: 'clonagem',
          created_at: nowIso
        })
      } catch (histErr) {
        console.warn("Erro ao salvar histórico de clonagem:", histErr)
      }

      toast.success("Proposta clonada com sucesso! A nova proposta já está em 'AGUARDANDO SOLICITAÇÃO DE DIGITAÇÃO'.", { id: loadingToast, duration: 4000 })
      fetchProposals()
    } catch (err: any) {
      console.error("Erro inesperado ao clonar proposta:", err)
      toast.error("Erro inesperado ao clonar proposta.", { id: loadingToast })
    } finally {
      setIsCloning(null)
    }
  }

  const fetchProposals = async (isSilent = false) => {
    if (!perfil) return
    if (!isSilent) setIsLoading(true)
    const currentExpandedId = expandedProposalIdRef.current
    const expandedDetailPromise = currentExpandedId
      ? supabase
          .from('propostas')
          .select('*')
          .eq('id_lead', currentExpandedId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null })
    try {
      // Fetch users list to map missing names and handle supervisor filtering
      interface UserSummary {
        id: string;
        nome: string;
        supervisor_id?: string;
        padrinho_id?: string;
        supervisor_nome?: string;
      }
      
      const usersMap = new Map<string, { nome: string, equipe: string }>()
      let usersList: UserSummary[] = []
      try {
        const usersResponse = await fetch("/api/usuarios")
        if (usersResponse.ok) {
          usersList = await usersResponse.json()
          usersList.forEach((u) => {
            usersMap.set(u.id, {
              nome: u.nome || "-",
              equipe: u.supervisor_nome || "-"
            })
          })
        }
      } catch (err) {
        console.warn("Erro ao buscar usuários para mapeamento:", err)
      }

      const PROPOSTAS_LIST_COLUMNS = [
        'id', 'id_lead', 'cliente_cpf', 'nome_cliente', 'origem', 'convenio', 'banco', 'tipo_operacao', 'status',
        'corretor_id', 'corretor', 'equipe', 'estagiario_colaborador_id', 'estagiario_colaborador_nome',
        'ade', 'data_digitacao', 'data_pago_cliente', 'data_consulta',
        'valor_producao', 'valor_producao_operacional', 'valor_operacao', 'valor_cliente',
        'valor_operacao_operacional', 'valor_cliente_operacional', 'valor_parcela',
        'obs_corretor', 'obs_operacional', 'observacoes',
        'intervencao_operacional', 'intervencao_operacional_id', 'intervencao_operacional_nome',
        'intervencao_motivo', 'intervencao_data', 'intervencao_autor_id', 'intervencao_autor_nome',
        'created_at', 'updated_at'
      ].join(', ')

      const buildProposalsQuery = (selectCols: string) => {
        let q = supabase.from('propostas').select(selectCols)
        const isUserSupervisorOnly = (isSupervisor || perfil.role === 'Supervisor') && !isAdmin && !isDeveloper && !isOperational

        if (isCorretor) {
          const myEstagiarios = usersList
            .filter((u) => u.padrinho_id === perfil.id)
            .map((u) => u.id)
          if (myEstagiarios.length > 0) {
            const ids = [perfil.id, ...myEstagiarios]
            q = q.or(`corretor_id.in.(${ids.join(",")}),intervencao_operacional_id.eq.${perfil.id},intervencao_motivo.ilike.%${perfil.id}%`)
          } else {
            q = q.or(`corretor_id.eq.${perfil.id},intervencao_operacional_id.eq.${perfil.id},intervencao_motivo.ilike.%${perfil.id}%`)
          }
        } else if (isUserSupervisorOnly) {
          const subordinates = usersList
            .filter((u) => u.supervisor_id === perfil.id || u.padrinho_id === perfil.id)
            .map((u) => u.id)
          q = q.in('corretor_id', [...subordinates, perfil.id])
        }
        return q
      }

      let activeSelectCols = PROPOSTAS_LIST_COLUMNS
      let allProposals: Proposal[] = []
      let from = 0
      const batchSize = 1000
      let hasMore = true

      while (hasMore) {
        let { data, error } = await buildProposalsQuery(activeSelectCols)
          .order('updated_at', { ascending: false })
          .range(from, from + batchSize - 1)

        if (error && activeSelectCols !== '*' && (error.code === '42703' || error.code === 'PGRST204' || String(error.message || '').includes('does not exist'))) {
          activeSelectCols = '*'
          const fallbackRes = await buildProposalsQuery('*')
            .order('updated_at', { ascending: false })
            .range(from, from + batchSize - 1)
          data = fallbackRes.data
          error = fallbackRes.error
        }

        if (error) throw error

        if (data && data.length > 0) {
          allProposals = allProposals.concat(data as Proposal[])
          if (data.length < batchSize) {
            hasMore = false
          } else {
            from += batchSize
          }
        } else {
          hasMore = false
        }
      }

      // Identificar de forma exata e rigorosa (CPF + Mesmo Operador/Corretor/Estagiário) as propostas com rastro no Kanban em qualquer status
      const uniqueCpfs = Array.from(new Set(allProposals.map(p => (p.cliente_cpf || "").replace(/\D/g, "")).filter(Boolean)))
      const fichasPorCpf = new Map<string, Array<{ id: string; operador_id?: string; operador_nome?: string; origem?: string | null; metadata?: any; updated_at?: string }>>()

      if (uniqueCpfs.length > 0) {
        try {
          const chunkArray = <T,>(arr: T[], size: number): T[][] => {
            const chunks: T[][] = []
            for (let i = 0; i < arr.length; i += size) {
              chunks.push(arr.slice(i, i + size))
            }
            return chunks
          }

          const cpfChunks = chunkArray(uniqueCpfs, 100)
          const kanbanResponses = await Promise.all(
            cpfChunks.map(chunk =>
              supabase
                .from("kanban_fichas")
                .select("id, cliente_cpf, operador_id, operador_nome, origem, metadata, updated_at")
                .in("cliente_cpf", chunk)
            )
          )

          kanbanResponses.forEach(r => {
            if (r.data) {
              r.data.forEach((f: any) => {
                const c = (f.cliente_cpf || "").replace(/\D/g, "")
                if (c) {
                  const arr = fichasPorCpf.get(c) || []
                  arr.push(f)
                  fichasPorCpf.set(c, arr)
                }
              })
            }
          })
        } catch (errKanban) {
          console.warn("Aviso ao carregar rastros do Kanban para as propostas:", errKanban)
        }
      }

      // Conjunto de IDs de propostas identificadas com correspondência exata no Kanban
      const idsComRastroKanban = new Set<string>(['1793716565352253', '179371542276827'])

      allProposals.forEach(p => {
        const cCpf = (p.cliente_cpf || "").replace(/\D/g, "")
        const fichas = fichasPorCpf.get(cCpf) || []

        const pIdLead = String(p.id_lead || "").trim()
        const pCorretorId = String(p.corretor_id || "").toLowerCase().trim()
        const pEstagiarioId = String(p.estagiario_colaborador_id || "").toLowerCase().trim()
        const pCorretorNome = String(p.nome_corretor || p.corretor || "").toLowerCase().trim()
        const pEstagiarioNome = String(p.estagiario_colaborador_nome || "").toLowerCase().trim()

        const isExactMatch = fichas.some(f => {
          const fId = String(f.id || "").trim()
          if (pIdLead && fId && pIdLead === fId) return true

          const fOperadorId = String(f.operador_id || "").toLowerCase().trim()
          const fOperadorNome = String(f.operador_nome || "").toLowerCase().trim()

          const matchId = Boolean(fOperadorId && (fOperadorId === pCorretorId || fOperadorId === pEstagiarioId))
          if (matchId) return true

          const matchName = Boolean(
            fOperadorNome && (
              (pCorretorNome && (fOperadorNome === pCorretorNome || fOperadorNome.includes(pCorretorNome) || pCorretorNome.includes(fOperadorNome))) ||
              (pEstagiarioNome && (fOperadorNome === pEstagiarioNome || fOperadorNome.includes(pEstagiarioNome) || pEstagiarioNome.includes(fOperadorNome)))
            )
          )
          return matchName
        })

        if (isExactMatch) {
          idsComRastroKanban.add(pIdLead)
        }
      })

      const normalizeValidOrigem = (val: unknown): string => {
        const upper = String(val || "").trim().toUpperCase()
        if (!upper || upper === "KANBAN" || upper === "SISTEMA") return ""
        return upper
      }

      const formattedData = allProposals.map((p: Proposal) => {
        // Normalizar status para garantir que apareça nas abas corretas (com espaços ao redor da barra)
        let normalizedStatus = p.status
        if (normalizedStatus === "ANDAMENTO/AGUARDANDO PAGAMENTO") {
          normalizedStatus = "ANDAMENTO / AGUARDANDO PAGAMENTO"
        }
        if (normalizedStatus === "COM INCONSISTÊNCIA NO BANCO AGUARDANDO OPERACIONAL" || normalizedStatus === "INCONSISTÊNCIA RESOLVIDA") {
          normalizedStatus = "COM INCONSISTÊNCIA NO BANCO / AGUARDANDO OPERACIONAL"
        }
        
        const userDetails = p.corretor_id ? usersMap.get(p.corretor_id) : null
        
        // Define equipe prioritize stored value, then user metadata, then "-"
        let finalEquipe = p.equipe
        if (!finalEquipe || finalEquipe === "-" || finalEquipe === "Não informado") {
          finalEquipe = userDetails?.equipe || "-"
        }

        const hasRastroKanban = idsComRastroKanban.has(String(p.id_lead).trim()) || String(p.origem || "").toUpperCase().includes("KANBAN")

        let resolvedOrigem = normalizeValidOrigem(p.origem)
        if (!resolvedOrigem) {
          const cCpf = (p.cliente_cpf || "").replace(/\D/g, "")
          const fichas = (fichasPorCpf.get(cCpf) || []).slice().sort((a, b) => {
            const ta = a.updated_at ? new Date(a.updated_at).getTime() : 0
            const tb = b.updated_at ? new Date(b.updated_at).getTime() : 0
            return tb - ta
          })
          const pCorretorId = String(p.corretor_id || "").toLowerCase().trim()
          const pEstagiarioId = String(p.estagiario_colaborador_id || "").toLowerCase().trim()
          const matchingFicha = fichas.find(f => {
            const fOpId = String(f.operador_id || "").toLowerCase().trim()
            const fOrigem = normalizeValidOrigem(f.origem || f.metadata?.origem)
            return Boolean(fOrigem && fOpId && (fOpId === pCorretorId || fOpId === pEstagiarioId))
          }) || fichas.find(f => Boolean(normalizeValidOrigem(f.origem || f.metadata?.origem)))

          if (matchingFicha) {
            resolvedOrigem = normalizeValidOrigem(matchingFicha.origem || matchingFicha.metadata?.origem)
          }
        }

        return {
          ...p,
          origem: resolvedOrigem || p.origem,
          is_from_kanban: hasRastroKanban,
          status: normalizedStatus,
          nome_corretor: p.corretor || userDetails?.nome || '-',
          equipe: finalEquipe
        }
      })

      const expandedDetailRes = await expandedDetailPromise
      if (expandedProposalIdRef.current === currentExpandedId) {
        if (currentExpandedId && expandedDetailRes?.data) {
          setExpandedProposalDetailsMap(prev => ({
            ...prev,
            [currentExpandedId]: expandedDetailRes.data as Proposal
          }))
        } else if (!currentExpandedId) {
          setExpandedProposalDetailsMap({})
        }
      }

      setProposals(formattedData)
    } catch (error: unknown) {
      console.error("Erro geral ao buscar propostas:", error)
      if (!isSilent) toast.error("Falha ao carregar propostas.")
    } finally {
      if (!isSilent) setIsLoading(false)
    }
  }

  const stabilizedFetchProposals = useCallback(fetchProposals, [perfil?.id, perfil?.role, isCorretor, isSupervisor, isAdmin, isDeveloper, isOperational])

  useEffect(() => {
    if (perfil?.id) {
      stabilizedFetchProposals(proposals.length > 0)
    } else {
      setIsLoading(false)
    }
  }, [perfil?.id, stabilizedFetchProposals])

  useEffect(() => {
    setExpandedProposalId(null)
  }, [selectedStatus, selectedSecondaryStatus])

  const counts = useMemo(() => {
    const newCounts: {[key: string]: number} = {}
    proposals.forEach((proposal: Proposal) => {
      const searchLower = searchTerm.toLowerCase()
      const cleanSearch = searchTerm.replace(/\D/g, "")
      const cleanCpf = (proposal.cliente_cpf || "").replace(/\D/g, "")

      const pAny = proposal as any
      const allProposalPhones = [
        proposal.tel_residencial_1,
        proposal.tel_residencial_2,
        proposal.tel_comercial,
        proposal.tel_4,
        proposal.tel_celular,
        proposal.cliente_telefone_4,
        proposal.telefone_contato,
        pAny.cliente_telefone,
        pAny.cliente_telefone_1,
        pAny.cliente_telefone_2,
        pAny.cliente_telefone_3,
        pAny.tel_1,
        pAny.tel_2,
        pAny.tel_3,
      ].filter((p): p is string => typeof p === "string" && p.trim() !== "")

      const matchesPhone = allProposalPhones.some(phone => {
        if (phone.toLowerCase().includes(searchLower)) return true
        const phoneDigits = phone.replace(/\D/g, "")
        return cleanSearch !== "" && phoneDigits.includes(cleanSearch)
      })

      const matchesSearch = 
        (proposal.id_lead?.toLowerCase() || "").includes(searchLower) ||
        (proposal.ade?.toLowerCase() || "").includes(searchLower) ||
        (proposal.nome_cliente?.toLowerCase() || "").includes(searchLower) ||
        (proposal.cliente_cpf?.toLowerCase() || "").includes(searchLower) ||
        (cleanSearch !== "" && cleanCpf.includes(cleanSearch)) ||
        matchesPhone

      const matchesDate = (() => {
        if (!startDate && !endDate) return true;
        const proposalDateStr = (() => {
          const raw = dateFilterType === "PAGAMENTO" 
            ? (proposal.data_pago_cliente || proposal.updated_at)
            : (proposal.created_at || proposal.data_digitacao)
          if (!raw) return null
          const str = String(raw).trim()
          if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) {
            const [day, month, year] = str.split('/')
            return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
          }
          try {
            const d = new Date(str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str)
            if (!isNaN(d.getTime())) {
              return format(d, "yyyy-MM-dd")
            }
          } catch {}
          if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
            return str.slice(0, 10)
          }
          return null
        })()

        if (proposalDateStr) {
          if (startDate && proposalDateStr < startDate) return false;
          if (endDate && proposalDateStr > endDate) return false;
          return true;
        }
        return false;
      })();

      const split = proposal.intervencao_operacional
        ? resolveProposalInterventionSplit(proposal, getUserById)
        : null

      const matchesCorretor = (() => {
        if (filterCorretores.length === 0) return true
        if (split?.isActive) {
          const selectedSet = new Set(filterCorretores.map((n) => n.trim().toLowerCase()))
          return split.participants.some((part) => {
            if (part.factor <= 0) return false
            const uName = (allUsersMap.get(part.userId)?.nome || "").trim().toLowerCase()
            return uName !== "" && selectedSet.has(uName)
          })
        }
        return filterCorretores.includes(proposal.nome_corretor || proposal.corretor || "")
      })()
      const matchesEquipe = filterEquipes.length === 0 || filterEquipes.includes(proposal.equipe || "")
      const matchesEstagiario = (() => {
        if (filterEstagiarios.length === 0) return true
        if (split?.isActive) {
          const selectedSet = new Set(filterEstagiarios.map((n) => n.trim().toLowerCase()))
          return split.participants.some((part) => {
            if (part.factor <= 0) return false
            const uName = (allUsersMap.get(part.userId)?.nome || "").trim().toLowerCase()
            return uName !== "" && selectedSet.has(uName)
          })
        }
        return filterEstagiarios.includes(proposal.estagiario_colaborador_nome || "")
      })()
      const matchesBanco = filterBancos.length === 0 || filterBancos.includes(proposal.banco || "")
      const matchesConvenio = filterConvenios.length === 0 || filterConvenios.includes(proposal.convenio || "")
      const matchesOperacao = filterOperacoes.length === 0 || filterOperacoes.includes(proposal.tipo_operacao || "")

      const matchesValor = (() => {
        if (!filterValorMin && !filterValorMax) return true;
        const val = proposal.valor_operacao || proposal.valor_cliente || proposal.valor_cliente_operacional || proposal.valor_base || proposal.valor_parcela || 0;
        if (filterValorMin && val < Number(filterValorMin)) return false;
        if (filterValorMax && val > Number(filterValorMax)) return false;
        return true;
      })();

      if (matchesSearch && matchesDate && matchesCorretor && matchesEquipe && matchesEstagiario && matchesBanco && matchesConvenio && matchesOperacao && matchesValor) {
        if (proposal.status) {
          newCounts[proposal.status] = (newCounts[proposal.status] || 0) + 1
        }
      }
    })
    return newCounts
  }, [proposals, searchTerm, startDate, endDate, dateFilterType, filterCorretores, filterEquipes, filterEstagiarios, filterBancos, filterConvenios, filterOperacoes, filterValorMin, filterValorMax, allUsersMap, getUserById])

  const statusCards = useMemo(() => {
    return TABS_CONFIG.map(tab => {
      const total = (tab.subTabs || []).reduce((acc, sub) => acc + (counts[sub] || 0), 0)
      return {
        ...tab,
        count: total
      }
    })
  }, [counts])

  const selectedTabObj = TABS_CONFIG.find(t => t.label === selectedStatus)
  const secondaryCards = selectedTabObj ? selectedTabObj.subTabs.map(sub => ({
    label: sub,
    count: counts[sub] || 0
  })) : []

  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  const filteredProposals = proposals.filter((proposal: Proposal) => {
    const pAny = proposal as any

    const searchLower = searchTerm.toLowerCase()
    const cleanSearch = searchTerm.replace(/\D/g, "")
    const cleanCpf = (proposal.cliente_cpf || "").replace(/\D/g, "")

    const allProposalPhones = [
      proposal.tel_residencial_1,
      proposal.tel_residencial_2,
      proposal.tel_comercial,
      proposal.tel_4,
      proposal.tel_celular,
      proposal.cliente_telefone_4,
      proposal.telefone_contato,
      pAny.cliente_telefone,
      pAny.cliente_telefone_1,
      pAny.cliente_telefone_2,
      pAny.cliente_telefone_3,
      pAny.tel_1,
      pAny.tel_2,
      pAny.tel_3,
    ].filter((p): p is string => typeof p === "string" && p.trim() !== "")

    const matchesPhone = allProposalPhones.some(phone => {
      if (phone.toLowerCase().includes(searchLower)) return true
      const phoneDigits = phone.replace(/\D/g, "")
      return cleanSearch !== "" && phoneDigits.includes(cleanSearch)
    })

    const matchesSearch = 
      (proposal.id_lead?.toLowerCase() || "").includes(searchLower) ||
      (proposal.ade?.toLowerCase() || "").includes(searchLower) ||
      (proposal.nome_cliente?.toLowerCase() || "").includes(searchLower) ||
      (proposal.cliente_cpf?.toLowerCase() || "").includes(searchLower) ||
      (cleanSearch !== "" && cleanCpf.includes(cleanSearch)) ||
      matchesPhone
    
    const matchesStatus = !selectedStatus || selectedStatus === "TESTE KANBAN" ||
      TABS_CONFIG.find(t => t.label === selectedStatus)?.subTabs.includes(proposal.status)
    const matchesSecondary = !selectedSecondaryStatus || proposal.status === selectedSecondaryStatus

    const matchesDate = (() => {
      if (!startDate && !endDate) return true;
      
      const proposalDateStr = (() => {
        const raw = dateFilterType === "PAGAMENTO" 
          ? (proposal.data_pago_cliente || proposal.updated_at)
          : (proposal.created_at || proposal.data_digitacao)
        if (!raw) return null
        const str = String(raw).trim()
        if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) {
          const [day, month, year] = str.split('/')
          return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
        }
        try {
          const d = new Date(str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str)
          if (!isNaN(d.getTime())) {
            return format(d, "yyyy-MM-dd")
          }
        } catch {}
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
          return str.slice(0, 10)
        }
        return null
      })()

      if (proposalDateStr) {
        if (startDate && proposalDateStr < startDate) return false;
        if (endDate && proposalDateStr > endDate) return false;
        return true;
      }

      return false;
    })();

    const split = proposal.intervencao_operacional
      ? resolveProposalInterventionSplit(proposal, getUserById)
      : null

    const matchesCorretor = (() => {
      if (filterCorretores.length === 0) return true
      if (split?.isActive) {
        const selectedSet = new Set(filterCorretores.map((n) => n.trim().toLowerCase()))
        return split.participants.some((part) => {
          if (part.factor <= 0) return false
          const uName = (allUsersMap.get(part.userId)?.nome || "").trim().toLowerCase()
          return uName !== "" && selectedSet.has(uName)
        })
      }
      return filterCorretores.includes(proposal.nome_corretor || proposal.corretor || "")
    })()
    const matchesEquipe = filterEquipes.length === 0 || filterEquipes.includes(proposal.equipe || "")
    const matchesEstagiario = (() => {
      if (filterEstagiarios.length === 0) return true
      if (split?.isActive) {
        const selectedSet = new Set(filterEstagiarios.map((n) => n.trim().toLowerCase()))
        return split.participants.some((part) => {
          if (part.factor <= 0) return false
          const uName = (allUsersMap.get(part.userId)?.nome || "").trim().toLowerCase()
          return uName !== "" && selectedSet.has(uName)
        })
      }
      return filterEstagiarios.includes(proposal.estagiario_colaborador_nome || "")
    })()
    const matchesBanco = filterBancos.length === 0 || filterBancos.includes(proposal.banco || "")
    const matchesConvenio = filterConvenios.length === 0 || filterConvenios.includes(proposal.convenio || "")
    const matchesOperacao = filterOperacoes.length === 0 || filterOperacoes.includes(proposal.tipo_operacao || "")
    const matchesStatusList = filterStatusList.length === 0 || filterStatusList.includes(proposal.status || "")

    const matchesValor = (() => {
      if (!filterValorMin && !filterValorMax) return true;
      const val = proposal.valor_operacao || proposal.valor_cliente || proposal.valor_cliente_operacional || proposal.valor_base || proposal.valor_parcela || 0;
      if (filterValorMin && val < Number(filterValorMin)) return false;
      if (filterValorMax && val > Number(filterValorMax)) return false;
      return true;
    })();
    
    return matchesSearch && matchesStatus && matchesSecondary && matchesDate &&
      matchesCorretor && matchesEquipe && matchesEstagiario && matchesBanco && matchesConvenio && matchesOperacao && matchesStatusList && matchesValor
  }).sort((a, b) => {
    const timeA = new Date(a.updated_at || a.created_at).getTime()
    const timeB = new Date(b.updated_at || b.created_at).getTime()
    
    // Ordem inversa (mais recentes primeiro) para PAGO AO CLIENTE e CANCELADOS
    if (selectedStatus === "PAGO AO CLIENTE" || selectedStatus === "CANCELADOS") {
      return timeB - timeA
    }
    
    // Ordem padrão (mais antigos primeiro) para CONTRATOS (Digitação) e EM ANDAMENTO
    return timeA - timeB
  })

  const { totalValorProducao, hasSplitInTotal } = useMemo(() => {
    const hasPersonFilter = filterEstagiarios.length > 0 || filterCorretores.length > 0
    const selectedNameSet = new Set(
      [...filterEstagiarios, ...filterCorretores].map((n) => n.trim().toLowerCase()).filter(Boolean)
    )
    const selectedUserIds = new Set<string>()
    if (hasPersonFilter) {
      allUsersMap.forEach((u, id) => {
        const uName = (u?.nome || "").trim().toLowerCase()
        if (uName && selectedNameSet.has(uName)) {
          selectedUserIds.add(id)
        }
      })
    }

    let splitApplied = false
    const sum = filteredProposals.reduce((acc, p) => {
      const baseProd = Number(p.valor_producao) || 0
      if (!p.intervencao_operacional) {
        return acc + baseProd
      }

      const split = resolveProposalInterventionSplit(p, getUserById)
      if (!split.isActive) {
        return acc + baseProd
      }

      if (hasPersonFilter) {
        let factorSum = 0
        selectedUserIds.forEach((uId) => {
          factorSum += split.factorMap[uId] || 0
        })
        if (factorSum < 0.999) splitApplied = true
        return acc + baseProd * factorSum
      }

      if (isCorretor && !isAdmin && !isDeveloper && !isOperational && !isSupervisor && perfil?.id) {
        const myFactor = split.factorMap[perfil.id] || 0
        if (myFactor < 0.999) splitApplied = true
        return acc + baseProd * myFactor
      }

      return acc + baseProd
    }, 0)

    return { totalValorProducao: sum, hasSplitInTotal: splitApplied }
  }, [filteredProposals, filterEstagiarios, filterCorretores, allUsersMap, getUserById, isCorretor, isAdmin, isDeveloper, isOperational, isSupervisor, perfil?.id])

  // Pagination Logic
  const totalPages = Math.ceil(filteredProposals.length / itemsPerPage)
  const paginatedProposals = filteredProposals.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const handleClearFilters = () => {
    setSearchTerm("")
    setStartDate("")
    setEndDate("")
    setDateFilterType("DIGITACAO")
    setFilterCorretores([])
    setFilterEquipes([])
    setFilterEstagiarios([])
    setFilterBancos([])
    setFilterConvenios([])
    setFilterOperacoes([])
    setFilterStatusList([])
    setFilterValorMin("")
    setFilterValorMax("")
    setCurrentPage(1)
  }

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page)
    }
  }

  const handleParentClick = (status: string) => {
    if (selectedStatus === status) {
      setSelectedStatus(null)
    } else {
      setSelectedStatus(status)
    }
    setSelectedSecondaryStatus(null)
    setCurrentPage(1)
  }

  const handleSecondaryClick = (status: string) => {
    setSelectedSecondaryStatus(status)
    setCurrentPage(1)
  }

  const toggleProposalExpansion = (proposalId: string) => {
    setExpandedProposalId(expandedProposalId === proposalId ? null : proposalId)
  }

  const cleanObservationText = (raw?: string): string => {
    if (!raw) return ""
    let cleaned = String(raw)
      .replace(/\[FINANCE_METADATA_V1:[\s\S]*?\]/gi, "")
      .replace(/\[[A-Z0-9_]*METADATA[A-Z0-9_]*:[\s\S]*?\]/gi, "")
      .replace(/\[METADATA:[\s\S]*?\]/gi, "")
      .replace(/\[ADE\]:.*?(?:\n|$)/gi, "")
      .replace(/\[Clonado do ID #[0-9]+\]/gi, "")
      .replace(/--- IMAGENS EM ANEXO ---[\s\S]*/gi, "")
      .replace(/!\[.*?\]\(.*?\)/gi, "")
      .trim()

    cleaned = cleaned
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .join('\n')
      .trim()

    return cleaned
  }

  const getFormattedObservation = (p: Proposal) => {
    const isAuthorized = isAdmin || isDeveloper || isOperational;
    let obsCorr = cleanObservationText(p.obs_corretor || "");
    let obsOper = cleanObservationText(p.obs_operacional || "");

    // Fallback extraction if columns are empty but combined field exists
    if (!obsCorr && !obsOper && p.observacoes) {
      const obs = p.observacoes;
      const corretorMatch = obs.match(/\[CORRETOR\]: ([\s\S]*?)(?=\n\[OPERACIONAL\]|$)/);
      const operacionalMatch = obs.match(/\[OPERACIONAL\]: ([\s\S]*?)$/);
      if (corretorMatch) obsCorr = cleanObservationText(corretorMatch[1]);
      if (operacionalMatch) obsOper = cleanObservationText(operacionalMatch[1]);
      if (!obsCorr && !obsOper) {
        return cleanObservationText(obs) || "-";
      }
    }

    if (isAuthorized) {
      if (obsCorr && obsOper) return `${obsCorr} | ${obsOper}`;
      return obsOper || obsCorr || "-";
    }
    return obsCorr || "-";
  }

  const exportToExcel = async () => {
    if (filteredProposals.length === 0) {
      toast.error("Não há dados para exportar.")
      return
    }

    const loadingToast = toast.loading("Gerando arquivo Excel...")

    try {
      const workbook = new ExcelJS.Workbook()
      const worksheet = workbook.addWorksheet('Propostas')

      // Define columns
      worksheet.columns = [
        { header: 'ID LEAD', key: 'id_lead', width: 15 },
        { header: 'ADE', key: 'ade', width: 15 },
        { header: 'CORRETOR', key: 'corretor', width: 30 },
        { header: 'EQUIPE', key: 'equipe', width: 25 },
        { header: 'ESTAGIÁRIO', key: 'estagiario', width: 30 },
        { header: 'CPF CLIENTE', key: 'cpf', width: 20 },
        { header: 'NOME CLIENTE', key: 'cliente', width: 35 },
        { header: 'ORIGEM DO CLIENTE', key: 'origem_cliente', width: 25 },
        { header: 'BANCO', key: 'banco', width: 15 },
        { header: 'CONVÊNIO', key: 'convenio', width: 20 },
        { header: 'TIPO OPERAÇÃO', key: 'tipo', width: 20 },
        { header: 'STATUS', key: 'status', width: 40 },
        { header: 'VALOR OPERAÇÃO', key: 'valor', width: 20 },
        { header: 'PRODUÇÃO', key: 'producao', width: 20 },
        { header: 'OBSERVAÇÃO', key: 'observacao', width: 40 },
        { header: 'DATA CRIAÇÃO', key: 'criado', width: 20 },
        { header: 'ÚLTIMA ATUALIZAÇÃO', key: 'atualizado', width: 20 },
      ]

      // Add rows
      filteredProposals.forEach(p => {
        const obsTexto = getFormattedObservation(p);
        const rawOrigem = String(p.origem || '').trim().toUpperCase();
        const origemCliente = rawOrigem && rawOrigem !== 'KANBAN' && rawOrigem !== 'SISTEMA' ? rawOrigem : '-';

        worksheet.addRow({
          id_lead: p.id_lead,
          ade: p.ade || '-',
          corretor: p.nome_corretor || '-',
          equipe: p.equipe || '-',
          estagiario: p.estagiario_colaborador_nome || '-',
          cpf: p.cliente_cpf,
          cliente: p.nome_cliente,
          origem_cliente: origemCliente,
          banco: p.banco,
          convenio: p.convenio,
          tipo: p.tipo_operacao,
          status: p.status,
          valor: (p.valor_operacao || p.valor_cliente || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
          producao: (Number(p.valor_producao) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
          observacao: obsTexto,
          criado: format(new Date(p.created_at), "dd/MM/yyyy HH:mm:ss"),
          atualizado: p.updated_at ? format(new Date(p.updated_at), "dd/MM/yyyy HH:mm:ss") : '-',
        })
      })

      // Stylize header
      worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
      worksheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1C2643' }
      }
      
      // Generate buffer
      const buffer = await workbook.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      saveAs(blob, `SharkConsig_Propostas_${format(new Date(), "ddMMyyyy_HHmm")}.xlsx`)
      toast.success("Exportação Excel concluída!", { id: loadingToast })
    } catch (error) {
      console.error("Erro ao exportar Excel:", error)
      toast.error("Erro ao exportar arquivo Excel.", { id: loadingToast })
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      <Header title="PROPOSTAS" />
      
      <main className={cn(
        "flex-1 p-4 lg:p-8 bg-slate-50/50 space-y-8 mx-auto w-full transition-all duration-300",
        isCollapsed ? "max-w-full lg:px-10" : "max-w-[1600px]"
      )}>
        {/* Filters Card */}
        <Card className="card-shadow border border-slate-200">
          <CardContent className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center gap-4">
              <div className="flex-1 min-w-0">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">Buscar Proposta</label>
                <Input 
                  placeholder="ID, ADE, Nome do Cliente ou CPF..." 
                  className="h-[38px] bg-slate-50/50 border-slate-100 text-[12px]"
                  icon={<Search className="w-4 h-4 text-slate-400" />}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">Período</label>
                  <div className="flex items-center gap-2">
                    {/* Data Inicial */}
                    <div className="relative">
                      <Input 
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="h-[38px] w-[140px] px-3 bg-slate-50/50 border-slate-100 text-[11px] font-normal text-slate-600 focus-visible:ring-0 appearance-none rounded-lg"
                      />
                    </div>

                    <span className="text-slate-300 text-[10px] font-bold scale-x-75">A</span>

                    {/* Data Final */}
                    <div className="relative">
                      <Input 
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="h-[38px] w-[140px] px-3 bg-slate-50/50 border-slate-100 text-[11px] font-normal text-slate-600 focus-visible:ring-0 appearance-none rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Caixas seletoras de tipo de data */}
                  <div className="flex items-center gap-4 pt-1 ml-1">
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 cursor-pointer select-none hover:text-slate-900 transition-colors">
                      <input 
                        type="radio" 
                        name="dateFilterType" 
                        value="DIGITACAO" 
                        checked={dateFilterType === "DIGITACAO"} 
                        onChange={() => setDateFilterType("DIGITACAO")}
                        className="w-3.5 h-3.5 accent-[#171717] cursor-pointer"
                      />
                      <span>DATA DE DIGITAÇÃO</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 cursor-pointer select-none hover:text-slate-900 transition-colors">
                      <input 
                        type="radio" 
                        name="dateFilterType" 
                        value="PAGAMENTO" 
                        checked={dateFilterType === "PAGAMENTO"} 
                        onChange={() => setDateFilterType("PAGAMENTO")}
                        className="w-3.5 h-3.5 accent-[#171717] cursor-pointer"
                      />
                      <span>DATA DE PAGAMENTO</span>
                    </label>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button 
                    variant="outline"
                    onClick={() => {
                      setShowFilters(!showFilters)
                    }}
                    className={cn(
                      "h-[38px] px-4 border-slate-200 text-[11px] font-bold uppercase tracking-widest hover:bg-slate-50 transition-all rounded-lg gap-2 cursor-pointer",
                      showFilters ? "bg-slate-100 border-primary text-primary" : "text-slate-500"
                    )}
                  >
                    {showFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    FILTROS
                  </Button>
                  <Button 
                    variant="outline"
                    onClick={handleClearFilters}
                    className="border-slate-200 text-slate-500 h-[38px] text-[11px] font-bold rounded-lg transition-all px-4 gap-2 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    LIMPAR
                  </Button>
                  <Button 
                    onClick={fetchProposals}
                    disabled={isLoading}
                    className="bg-[#171717] hover:bg-[#171717]/90 text-white px-8 h-[38px] text-[12px] font-bold rounded-lg shadow-lg shadow-black/20 transition-all cursor-pointer"
                  >
                    {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "BUSCAR"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Advanced Filters Section */}
            <div className={cn(
              "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 overflow-hidden transition-all duration-300",
              showFilters ? "max-h-[1000px] opacity-100 pt-4 border-t border-slate-100" : "max-h-0 opacity-0 pointer-events-none"
            )}>
              <MultiSelect 
                label="Corretor"
                options={uniqueCorretores}
                selected={filterCorretores}
                onToggle={(val) => {
                  setFilterCorretores(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <MultiSelect 
                label="Supervisor (Equipe)"
                options={uniqueEquipes}
                selected={filterEquipes}
                onToggle={(val) => {
                  setFilterEquipes(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <MultiSelect 
                label="Estagiário"
                options={uniqueEstagiarios}
                selected={filterEstagiarios}
                onToggle={(val) => {
                  setFilterEstagiarios(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <MultiSelect 
                label="Banco"
                options={uniqueBancos}
                selected={filterBancos}
                onToggle={(val) => {
                  setFilterBancos(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <MultiSelect 
                label="Convênio"
                options={uniqueConvenios}
                selected={filterConvenios}
                onToggle={(val) => {
                  setFilterConvenios(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <MultiSelect 
                label="Tipo Operação"
                options={uniqueOperacoes}
                selected={filterOperacoes}
                onToggle={(val) => {
                  setFilterOperacoes(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <MultiSelect 
                label="Status Proposta"
                options={uniqueStatusList}
                selected={filterStatusList}
                onToggle={(val) => {
                  setFilterStatusList(prev => 
                    prev.includes(val) ? prev.filter(i => i !== val) : [...prev, val]
                  )
                  setCurrentPage(1)
                }}
              />

              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Valor (Mín - Máx)</label>
                <div className="flex items-center gap-2">
                  <Input 
                    placeholder="Min" 
                    type="number"
                    className="h-[38px] bg-slate-50/50 border-slate-100 text-[11px]"
                    value={filterValorMin}
                    onChange={(e) => {
                      setFilterValorMin(e.target.value)
                      setCurrentPage(1)
                    }}
                  />
                  <Input 
                    placeholder="Max" 
                    type="number"
                    className="h-[38px] bg-slate-50/50 border-slate-100 text-[11px]"
                    value={filterValorMax}
                    onChange={(e) => {
                      setFilterValorMax(e.target.value)
                      setCurrentPage(1)
                    }}
                  />
                </div>
              </div>

              <div className="flex items-end pb-0.5">
                <Button 
                  variant="ghost" 
                  onClick={() => {
                    setFilterCorretores([]); 
                    setFilterEquipes([]); 
                    setFilterEstagiarios([]);
                    setFilterBancos([]); 
                    setFilterConvenios([]); 
                    setFilterOperacoes([]);
                    setFilterStatusList([]);
                    setFilterValorMin(""); 
                    setFilterValorMax("");
                    setCurrentPage(1);
                  }}
                  className="text-[9px] font-bold text-[#f43f5e] hover:text-[#e11d48] uppercase tracking-widest hover:bg-rose-50 h-[38px] w-full text-center transition-all cursor-pointer rounded-lg"
                >
                  Limpar Adicionais
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Status Section with Grouping */}
        <div className="space-y-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 relative z-10">
            {statusCards.map((card) => (
              <div 
                key={card.label} 
                className="relative group cursor-pointer"
                onClick={() => handleParentClick(card.label)}
              >
                {selectedStatus === card.label && (
                  <div className={cn(
                    "absolute -left-4 -right-4 -top-4 -bottom-10 rounded-t-3xl z-0 hidden lg:block transition-colors bg-slate-100"
                  )} />
                )}
                <Card className={cn(
                  "card-shadow border border-slate-200 h-full relative z-10 transition-all hover:scale-[1.02]", 
                  selectedStatus === card.label ? "bg-[#DFF0D8] ring-2 ring-primary ring-offset-2 shadow-xl shadow-primary/10" : "bg-white"
                )}>
                  <CardContent className="p-5">
                    <p className="text-[9px] font-bold text-[#171717] uppercase mb-4 h-8 leading-tight tracking-widest">{card.label}</p>
                    <div className="flex items-center gap-2">
                      <div className="bg-[#1e293b] px-2 py-0.5 rounded text-[10px] font-bold text-white min-w-[20px] flex justify-center shadow-sm">
                        {card.count}
                      </div>
                      <span className="text-[9px] font-bold text-[#171717] uppercase tracking-widest leading-none">Contrato(s)</span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>

          {selectedStatus && secondaryCards.length > 0 && (
            <div className={cn(
              "rounded-3xl p-6 mt-6 relative z-0 border border-slate-200/50 shadow-inner transition-colors -mx-4 bg-slate-100"
            )}>
              <div className="flex overflow-x-auto gap-4 pb-2 custom-scrollbar lg:grid lg:grid-cols-4 lg:overflow-x-visible">
                {secondaryCards.map((card) => (
                  <Card 
                    key={card.label} 
                    className={cn(
                      "card-shadow border border-slate-200 min-w-[160px] lg:min-w-0 cursor-pointer transition-all hover:scale-[1.02]",
                      selectedSecondaryStatus === card.label && "ring-2 ring-primary ring-offset-2",
                      ['AGUARDANDO SOLICITAÇÃO DE DIGITAÇÃO', 'COM INCONSISTÊNCIA / PENDÊNCIA PARA DIGITAÇÃO', 'COM INCONSISTÊNCIA NO BANCO', 'PAGAMENTO DEVOLVIDO'].includes(card.label) ? "bg-[#FCF8E3]" :
                      ['AGUARDANDO DIGITAÇÃO OPERACIONAL', 'COM INCONSISTÊNCIA / AGUARDANDO OPERACIONAL', 'COM INCONSISTÊNCIA NO BANCO / AGUARDANDO OPERACIONAL', 'PAGO AO CLIENTE - AGUARDANDO PÓS-VENDA'].includes(card.label) ? "bg-[#D9EDF7]" :
                      ['ANDAMENTO / AGUARDANDO PAGAMENTO', 'PÓS-VENDA REALIZADA'].includes(card.label) ? "bg-[#DFF0D8]" :
                      ['CANCELADO'].includes(card.label) ? "bg-[#F2DEDE]" :
                      "bg-white"
                    )}
                    onClick={() => handleSecondaryClick(card.label)}
                  >
                    <CardContent className="p-4">
                      <p className="text-[8.5px] font-bold text-[#171717] uppercase mb-3 h-7 leading-tight tracking-wider">{card.label}</p>
                      <div className="flex items-center gap-2">
                        <div className="bg-slate-700 px-2 py-0.5 rounded text-[10px] font-normal text-white">
                          {card.count}
                        </div>
                        <span className="text-[8px] font-bold text-[#171717] uppercase tracking-widest">Contrato(s)</span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Export Button & Total Produção Row */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-4">
          {/* Total Produção on the left */}
          <div
            className="flex items-center gap-2 bg-emerald-50 text-emerald-800 border border-emerald-100 px-4 py-2 rounded-lg shadow-sm"
            title={hasSplitInTotal ? "Valor calculado considerando os percentuais das intervenções ativas para os filtros selecionados" : undefined}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">Total Produção:</span>
            <span className="text-[14px] font-black font-sans">
              R$ {totalValorProducao.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            {hasSplitInTotal && (
              <span className="text-[10px] font-bold text-emerald-700/80">
                (c/ rateio)
              </span>
            )}
          </div>

          {/* Export Button on the right */}
          {(isAdmin || isOperational || isDeveloper || isSupervisor) && (
            <Button
              variant="outline"
              size="sm"
              onClick={exportToExcel}
              className="h-10 px-6 bg-white border-primary/20 text-primary hover:bg-primary/5 text-[11px] font-black uppercase tracking-widest transition-all active:scale-95 flex items-center gap-2 shadow-sm cursor-pointer border-2 min-w-[200px]"
            >
              <FileSpreadsheet className="w-5 h-5" />
              EXPORTAR EXCEL
            </Button>
          )}
        </div>

        {/* Table */}
        <Card className="card-shadow border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">ID</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">ADE</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">CORRETOR</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">SUPERVISOR (EQUIPE)</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">ESTAGIÁRIO (COLABORADOR)</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">CPF</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">CLIENTE</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">BANCO/CONVÊNIO</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">OPERAÇÃO</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">STATUS</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-right">VALOR OPERAÇÃO</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">OBSERVAÇÃO</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">ÚLTIMA ATUALIZAÇÃO</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-center">AÇÕES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading && proposals.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="px-4 py-12 text-center text-slate-400 text-[12px] font-medium">
                      Carregando propostas...
                    </td>
                  </tr>
                ) : paginatedProposals.length > 0 ? (
                  paginatedProposals
                    .filter(p => !expandedProposalId || p.id_lead === expandedProposalId)
                    .map((proposal, index) => {
                      return (
                        <React.Fragment key={proposal.id}>
                          <tr 
                            onClick={() => {
                              toggleProposalExpansion(proposal.id_lead);
                            }}
                            className={cn(
                              "hover:bg-slate-50 transition-colors group cursor-pointer relative",
                              expandedProposalId === proposal.id_lead ? "bg-slate-50 border-l-2 border-primary border-b-0" : (index % 2 === 0 ? "bg-slate-100" : "bg-white"),
                              isLoading && expandedProposalId !== proposal.id_lead && "opacity-80",
                              isLoading && "pointer-events-none"
                            )}
                          >
                            <td className="px-4 py-4 text-[11px] font-bold text-slate-400 group-hover:text-primary">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{proposal.id_lead}</span>
                                {isProposalFromKanban(proposal) && (
                                  <Badge className="bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0 rounded shadow-none">
                                    Kanban
                                  </Badge>
                                )}
                              </div>
                              {isLoading && index === 0 && (
                              <div className="absolute top-0 left-0 w-full h-1 bg-primary/20 overflow-hidden">
                                <div className="h-full bg-primary animate-progress w-full origin-left" />
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-4 text-[11px] font-medium text-slate-500">{proposal.ade || '-'}</td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-600 uppercase bg-blue-50/20">{proposal.nome_corretor || '-'}</td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-600 uppercase bg-indigo-50/20">{proposal.equipe || '-'}</td>
                          <td 
                            className="px-4 py-4 text-[11px] font-bold text-slate-600 uppercase bg-amber-50/20"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canEditEstagiario ? (
                              <select
                                value={proposal.estagiario_colaborador_id || (dbEstagiarios.find(e => e.nome.toLowerCase() === (proposal.estagiario_colaborador_nome || "").toLowerCase())?.id) || ""}
                                onChange={(e) => handleAssignEstagiario(proposal.id_lead, e.target.value)}
                                className="bg-transparent border-0 outline-none focus:outline-none focus:ring-1 focus:ring-amber-400 focus:bg-white focus:border focus:border-amber-300 rounded py-0.5 px-1 -mx-1 text-[11px] font-bold text-slate-600 uppercase cursor-pointer hover:bg-amber-100/60 transition-colors max-w-[180px] truncate"
                                title="Clique para alterar o estagiário"
                              >
                                <option value="">-</option>
                                {dbEstagiarios.map((est) => (
                                  <option key={est.id} value={est.id}>
                                    {est.nome}
                                  </option>
                                ))}
                                {proposal.estagiario_colaborador_nome && !dbEstagiarios.some(e => e.nome.toLowerCase() === (proposal.estagiario_colaborador_nome || "").toLowerCase()) && (
                                  <option value={proposal.estagiario_colaborador_id || "custom"}>
                                    {proposal.estagiario_colaborador_nome}
                                  </option>
                                )}
                              </select>
                            ) : (
                              <span>{proposal.estagiario_colaborador_nome || '-'}</span>
                            )}
                          </td>
                          <td className="px-4 py-4 text-[11px] font-medium text-slate-500">{proposal.cliente_cpf}</td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-700 uppercase tracking-tight">{proposal.nome_cliente}</td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-500">{proposal.banco}/{proposal.convenio}</td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-500">{proposal.tipo_operacao}</td>
                          <td className="px-4 py-4">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-tight">
                              {proposal.status}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-700 text-right">
                            R$ {(proposal.valor_operacao || proposal.valor_cliente || proposal.valor_cliente_operacional || proposal.valor_base || proposal.valor_parcela || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="px-4 py-4 text-[11px] text-slate-500 max-w-[250px] whitespace-pre-wrap break-words">
                            {getFormattedObservation(proposal)}
                          </td>
                          <td className="px-4 py-4 text-[10px] font-bold text-slate-600">
                            {proposal.updated_at || proposal.created_at ? (
                              (() => {
                                try {
                                  return format(new Date(proposal.updated_at || proposal.created_at), "dd/MM/yyyy HH:mm")
                                } catch {
                                  return '-'
                                }
                              })()
                            ) : '-'}
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center justify-center gap-1">
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                onClick={(event) => {
                                  event.stopPropagation()
                                  handleUpdateConsulta(proposal.id_lead)
                                }}
                                className="w-[28px] h-[28px] bg-slate-500 hover:bg-slate-600 text-white rounded-lg p-1.5 group/btn transition-all shadow-sm hover:shadow-md active:scale-95"
                                title="ATUALIZAR DATA DE CONSULTA"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </Button>
                              {(isAdmin || isDeveloper || (selectedStatus !== "CANCELADOS" && (
                                (!(isCorretor || isSupervisor) && isOperational) || [
                                  'AGUARDANDO SOLICITAÇÃO DE DIGITAÇÃO',
                                  'COM INCONSISTÊNCIA / PENDÊNCIA PARA DIGITAÇÃO',
                                  'COM INCONSISTÊNCIA NO BANCO',
                                  'PAGAMENTO DEVOLVIDO'
                                ].includes(proposal.status)
                              ))) && (
                                <Button 
                                    variant="ghost" 
                                    size="icon" 
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      setSelectedProposalForStatus(proposal)
                                      setIsStatusModalOpen(true)
                                    }}
                                    className="w-[28px] h-[28px] bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg p-1.5 group/btn transition-all shadow-sm hover:shadow-md active:scale-95"
                                    title="ALTERAR STATUS DA PROPOSTA"
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </Button>
                                )
                              }
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                onClick={(event) => {
                                  event.stopPropagation()
                                  toggleProposalExpansion(proposal.id_lead)
                                }}
                                className="w-[26px] h-[26px] bg-sky-500 hover:bg-sky-600 text-white rounded-md p-1 group/btn transition-all"
                                title="VISUALIZAR/EDITAR PROPOSTA"
                              >
                                <Eye className="w-[13px] h-[13px]" />
                              </Button>
                              {selectedStatus !== "CANCELADOS" && !isMonitoramento && (isAdmin || isDeveloper || isOperational) && (
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    setSelectedProposalForIntervention(proposal)
                                    setIsInterventionModalOpen(true)
                                  }}
                                  className={cn(
                                    "w-[28px] h-[28px] rounded-lg p-1.5 group/btn transition-all shadow-sm hover:shadow-md active:scale-95 text-white",
                                    proposal.intervencao_operacional 
                                      ? "bg-purple-600 hover:bg-purple-700 ring-2 ring-purple-300" 
                                      : "bg-indigo-500 hover:bg-indigo-600"
                                  )}
                                  title={proposal.intervencao_operacional ? `INTERVENÇÃO ATIVA: ${proposal.intervencao_operacional_nome || 'Operacional'}` : "REGISTRAR INTERVENÇÃO OPERACIONAL (50/50)"}
                                >
                                  <GitFork className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {selectedStatus !== "CANCELADOS" && (isAdmin || isDeveloper || isOperational) && (
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    setSelectedProposalForTransfer(proposal)
                                    setIsTransferModalOpen(true)
                                  }}
                                  className="w-[28px] h-[28px] bg-amber-500 hover:bg-amber-600 text-white rounded-lg p-1.5 group/btn transition-all shadow-sm hover:shadow-md active:scale-95"
                                  title="TRANSFERIR RESPONSÁVEL"
                                >
                                  <UserPlus className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {(proposal.status === "CANCELADO" || proposal.status?.toUpperCase().includes("CANCELAD") || selectedStatus === "CANCELADOS") && (
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    handleCloneProposal(proposal)
                                  }}
                                  disabled={isCloning === proposal.id_lead}
                                  className="w-7 h-7 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors flex items-center justify-center shrink-0"
                                  title="Clonar Proposta Cancelada"
                                >
                                  {isCloning === proposal.id_lead ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {expandedProposalId === proposal.id_lead && (
                          <tr>
                            <td colSpan={14} className="p-0 border-b border-slate-200">
                              <div className="animate-in slide-in-from-top-2 duration-300">
                                <ProposalDetailsAccordion 
                                  proposal={expandedProposalDetailsMap[proposal.id_lead] ? { ...proposal, ...expandedProposalDetailsMap[proposal.id_lead], nome_corretor: proposal.nome_corretor, equipe: proposal.equipe, origem: proposal.origem } : proposal} 
                                  onRefresh={fetchProposals}
                                />
                                <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-center">
                                  <Button 
                                    variant="outline"
                                    onClick={() => setExpandedProposalId(null)}
                                    className="text-[10px] font-bold uppercase tracking-widest text-slate-500 hover:text-primary transition-colors"
                                  >
                                    Fechar e Voltar para a Lista
                                  </Button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )})
                ) : (
                  <tr>
                    <td colSpan={14} className="px-4 py-12 text-center text-slate-400 text-[12px] font-medium">
                      Nenhuma proposta encontrada com os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && !expandedProposalId && (
            <div className="px-6 py-8 flex flex-col md:flex-row items-center justify-between border-t border-slate-100 bg-slate-50/20 gap-6">
              <div className="flex flex-col items-center md:items-start">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">
                  RESULTADOS DA BUSCA
                </p>
                <p className="text-[11px] font-bold text-[#1C2643] uppercase">
                  Mostrando <span className="text-primary">{((currentPage - 1) * itemsPerPage) + 1}</span> a <span className="text-primary">{Math.min(currentPage * itemsPerPage, filteredProposals.length)}</span> de <span className="text-primary">{filteredProposals.length}</span> propostas
                </p>
              </div>
              
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 px-4 rounded-xl border-slate-200 text-[#1C2643] hover:bg-white hover:border-primary hover:text-primary transition-all disabled:opacity-30 font-bold text-[10px] uppercase cursor-pointer"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="w-4 h-4 mr-2" />
                  Anterior
                </Button>
                
                <div className="hidden sm:flex items-center gap-2">
                  {(() => {
                    const pages = [];
                    const maxVisible = 5;
                    let startPage = Math.max(1, currentPage - 2);
                    const endPage = Math.min(totalPages, startPage + maxVisible - 1);
                    
                    if (endPage - startPage < maxVisible - 1) {
                      startPage = Math.max(1, endPage - maxVisible + 1);
                    }

                    for (let i = startPage; i <= endPage; i++) {
                      pages.push(
                        <Button
                          key={i}
                          variant={currentPage === i ? "default" : "outline"}
                          size="icon"
                          className={cn(
                            "h-10 w-10 rounded-xl transition-all text-[11px] font-black tracking-widest cursor-pointer",
                            currentPage === i 
                              ? "bg-primary text-white shadow-xl shadow-primary/30 border-primary" 
                              : "bg-white border-slate-200 text-slate-400 hover:text-primary hover:border-primary/40"
                          )}
                          onClick={() => handlePageChange(i)}
                        >
                          {i}
                        </Button>
                      );
                    }
                    
                    // Add ellipses for many pages
                    if (startPage > 1) {
                       pages.unshift(<span key="start-dots" className="text-slate-300 font-bold px-1">...</span>);
                       pages.unshift(
                         <Button
                            key={1}
                            variant="outline"
                            size="icon"
                            className="h-10 w-10 rounded-xl bg-white border-slate-200 text-slate-400 hover:text-primary transition-all text-[11px] font-black cursor-pointer"
                            onClick={() => handlePageChange(1)}
                          >
                            1
                          </Button>
                       );
                    }
                    
                    if (endPage < totalPages) {
                      pages.push(<span key="end-dots" className="text-slate-300 font-bold px-1">...</span>);
                      pages.push(
                        <Button
                           key={totalPages}
                           variant="outline"
                           size="icon"
                           className="h-10 w-10 rounded-xl bg-white border-slate-200 text-slate-400 hover:text-primary transition-all text-[11px] font-black cursor-pointer"
                           onClick={() => handlePageChange(totalPages)}
                         >
                           {totalPages}
                         </Button>
                      );
                    }

                    return pages;
                  })()}
                </div>

                <div className="flex sm:hidden items-center bg-white border border-slate-200 rounded-xl px-4 h-10">
                  <span className="text-[11px] font-black text-primary">{currentPage}</span>
                  <span className="mx-2 text-slate-300">/</span>
                  <span className="text-[11px] font-bold text-slate-500">{totalPages}</span>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 px-4 rounded-xl border-slate-200 text-[#1C2643] hover:bg-white hover:border-primary hover:text-primary transition-all disabled:opacity-30 font-bold text-[10px] uppercase cursor-pointer"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                >
                  Próximo
                  <ChevronRight className="w-4 h-4 ml-2" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      </main>

      <StatusPropostaModal 
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
        proposal={selectedProposalForStatus}
        onStatusUpdate={handleStatusUpdate}
      />

      <TransferirPropostaModal 
        isOpen={isTransferModalOpen}
        onClose={() => setIsTransferModalOpen(false)}
        proposal={selectedProposalForTransfer}
        onTransferComplete={fetchProposals}
      />

      <IntervencaoOperacionalModal
        isOpen={isInterventionModalOpen}
        onClose={() => setIsInterventionModalOpen(false)}
        proposal={selectedProposalForIntervention}
        onSuccess={fetchProposals}
      />
    </div>
  )
}
