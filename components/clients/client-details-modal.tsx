"use client"
import React, { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useAuth } from "@/context/auth-context"
import { SimulationModal } from "@/components/simulation/simulation-modal"
import { NovoChamadoModal } from "@/components/tickets/novo-chamado-modal"
import { NovaPropostaModal } from "@/components/propostas/nova-proposta-modal"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { 
  Loader2, 
  Eye, 
  EyeOff, 
  MessageCircle, 
  User, 
  FileText, 
  TrendingUp, 
  Landmark, 
  CreditCard, 
  Calendar, 
  Copy, 
  Check, 
  Building,
  AlertCircle,
  Calculator,
  MessageSquare,
  FileEdit,
  ChevronDown,
  X,
  Pencil
} from "lucide-react"
import { cn, withRetry, isPJActingAsEstagio } from "@/lib/utils"
import { supabase } from "@/lib/supabase"
import { translateOrgao } from "@/lib/orgaos-mapping"
import { getContractTypeInfo } from "@/lib/contratos-mapping"
import { TelefoneEmpresa, getLocalTelefonesEmpresa, fetchTelefonesEmpresa, EVENT_TELEFONES_UPDATED } from "@/lib/telefones-empresa"

interface LoanData {
  banco: string;
  orgao: string | null;
  contrato: string;
  parcela: number;
  prazo: number;
  tipo: string;
}

function LoanRow({ loan }: { loan: LoanData }) {
  const [taxa, setTaxa] = useState(1.5);
  const i = taxa / 100;
  const n = loan.prazo;
  const p = loan.parcela;
  // Formula: SD = P * [(1 - (1 + i)^-n) / i]
  const saldo = p * ((1 - Math.pow(1 + i, -n)) / i);

  const info = getContractTypeInfo(loan.tipo);
  const displayedBank = info.bank || loan.banco;

  return (
    <tr className="group bg-blue-50/30 hover:bg-blue-50/50 transition-colors">
      <td className="py-4 pl-4 text-[12px] font-bold text-slate-700 rounded-l-xl border-y border-l border-blue-100">{displayedBank}</td>
      <td className="py-4 text-[12px] font-bold text-slate-900 text-center border-y border-blue-100">{loan.orgao || "-"}</td>
      <td className="py-4 text-[12px] font-bold text-slate-900 text-center border-y border-blue-100">{loan.contrato}</td>
      <td className="py-4 text-[12px] font-bold text-slate-900 text-center border-y border-blue-100">
        {loan.parcela.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
      </td>
      <td className="py-4 text-[12px] font-bold text-slate-900 text-center border-y border-blue-100">{loan.prazo}</td>
      <td className="py-4 text-center border-y border-blue-100">
        <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-sm">
          <input 
            type="number" 
            value={taxa}
            onChange={(e) => setTaxa(Number(e.target.value))}
            className="w-14 bg-transparent text-[12px] font-bold text-slate-900 focus:outline-none text-right pr-1"
            step="0.01"
          />
          <span className="text-[10px] font-bold text-slate-400">%</span>
        </div>
      </td>
      <td className="py-4 pr-4 text-[12px] font-bold text-slate-900 text-right rounded-r-xl border-y border-r border-blue-100">
        {saldo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
      </td>
    </tr>
  );
}

interface Contract {
  id?: string;
  tipo: string;
  banco: string;
  orgao: string | null;
  numero_do_contrato: string;
  parcela: number;
  prazo: number;
  [key: string]: unknown;
}

interface Instituidor {
  id: string;
  nome: string | null;
  itens_credito?: Contract[];
  [key: string]: unknown;
}

interface Lotacao {
  lotacao?: string;
  orgao?: string;
  mb_consignacoes?: number;
  md_consignacoes?: number;
  mb_cartao_credito?: number;
  md_cartao_credito?: number;
  mb_cartao_beneficio?: number;
  md_cartao_beneficio?: number;
  margem_emprestimo_consignado?: number;
  margem_disponivel_emprestimo?: number;
  margem_cartao_consignado?: number;
  margem_cartao_beneficio?: number;
  [key: string]: unknown;
}

interface Registration {
  id: string;
  numero_matricula: string;
  situacao_funcional: string | null;
  salario: number | null;
  orgao: string | null;
  regime_juridico: string | null;
  uf: string | null;
  instituidores?: Instituidor[];
  itens_credito?: Contract[];
  governo_sp_lotacoes?: Lotacao[];
  prefeitura_sp_lotacoes?: Lotacao[];
  governo_pi_lotacoes?: Lotacao[];
  governo_ma_lotacoes?: Lotacao[];
  governo_rr_instituidores?: Record<string, unknown>[];
  prefeitura_natal_lotacoes?: Lotacao[];
  prefeitura_porto_velho_lotacoes?: Lotacao[];
  matricula?: string;
  regime_contratacao?: string;
  displayId?: string;
  currentInstituidor?: string;
  [key: string]: unknown;
}

interface ClientData {
  id: string;
  nome: string | null;
  cpf: string;
  data_nascimento: string | null;
  idade?: number | null;
  telefone_1: string | null;
  telefone_2: string | null;
  telefone_3: string | null;
  ultima_atualizacao_lote_em?: string | null;
  ultima_atualizacao_lote_tipo?: string | null;
  [key: string]: unknown;
}

type ConvenioType = 'siape' | 'governo_sp' | 'prefeitura_sp' | 'governo_pi' | 'governo_ma' | 'governo_rr' | 'governo_rj' | 'prefeitura_santo_andre' | 'prefeitura_contagem' | 'governo_mg' | 'prefeitura_natal' | 'prefeitura_porto_velho' | 'governo_ba' | 'governo_am' | 'governo_ce' | 'governo_ro' | 'prefeitura_ponta_grossa' | 'prefeitura_foz_do_iguacu' | 'amazon_prev';

interface ConvenioProfile {
  type: ConvenioType;
  client: ClientData;
  registrations: Registration[];
}

function ensureArray<T>(val: unknown): T[] {
  if (!val) return [];
  if (Array.isArray(val)) return val as T[];
  return [val] as T[];
}

export interface LeadContactInfo {
  cpf: string;
  nome: string;
  telefones: string[];
  telefones_selecionados?: string[];
  convenio?: string;
  origem?: string;
  telefone_empresa?: string;
}

interface ClientDetailsModalProps {
  cpf: string;
  isOpen: boolean;
  onClose: () => void;
  initialMatricula?: string;
  onSelectTabulacao?: (
    tabulacao: "CLIENTE CHAMADO" | "NÃO EXISTE WHATSAPP" | "WHATSAPP DIVERGENTE",
    clientInfo: LeadContactInfo
  ) => Promise<void> | void;
  onTelefonesSelecionadosChange?: (cpf: string, selectedPhones: string[]) => void;
  title?: string;
  showTabulacoes?: boolean;
  hidePhoneSelectionBanner?: boolean;
  showPipelineActionButtons?: boolean;
  isEmAbordagem?: boolean;
  hideAbrirChamado?: boolean;
  hideDigitarProposta?: boolean;
  chamadoCheckAfter?: string | null;
}

export function ClientDetailsModal({ 
  cpf, 
  isOpen, 
  onClose, 
  initialMatricula, 
  onSelectTabulacao,
  onTelefonesSelecionadosChange,
  title,
  showTabulacoes,
  hidePhoneSelectionBanner,
  showPipelineActionButtons = false,
  isEmAbordagem = false,
  hideAbrirChamado = false,
  hideDigitarProposta = false,
  chamadoCheckAfter = null
}: ClientDetailsModalProps) {
  const [internalHasChamado, setInternalHasChamado] = useState(false)
  const [internalHasProposta, setInternalHasProposta] = useState(false)
  const [dbHasChamado, setDbHasChamado] = useState(false)

  useEffect(() => {
    if (!isOpen) {
      setInternalHasChamado(false)
      setInternalHasProposta(false)
      setDbHasChamado(false)
    }
  }, [isOpen])

  const [clienteOrigem, setClienteOrigem] = useState<string>("")
  const [selectedEmpresaPhone, setSelectedEmpresaPhone] = useState<string>("")
  const [searchEmpresaPhone, setSearchEmpresaPhone] = useState<string>("")
  const [empresaPhonesList, setEmpresaPhonesList] = useState<TelefoneEmpresa[]>(() => getLocalTelefonesEmpresa())
  const [isEmpresaPhoneOpen, setIsEmpresaPhoneOpen] = useState(false)
  const [isOrigemOpen, setIsOrigemOpen] = useState(false)
  const [isContractsCardExpanded, setIsContractsCardExpanded] = useState(false)
  const empresaPhoneRef = useRef<HTMLDivElement>(null)
  const origemRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handlePhonesUpdated = () => {
      setEmpresaPhonesList(getLocalTelefonesEmpresa())
    }
    window.addEventListener(EVENT_TELEFONES_UPDATED, handlePhonesUpdated)
    fetchTelefonesEmpresa(supabase).then(phones => {
      if (phones && phones.length > 0) {
        setEmpresaPhonesList(phones)
      }
    })
    return () => window.removeEventListener(EVENT_TELEFONES_UPDATED, handlePhonesUpdated)
  }, [])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (empresaPhoneRef.current && !empresaPhoneRef.current.contains(event.target as Node)) {
        setIsEmpresaPhoneOpen(false)
      }
      if (origemRef.current && !origemRef.current.contains(event.target as Node)) {
        setIsOrigemOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])
  const rawTitle = title || (isEmAbordagem ? "EM ABORDAGEM" : (onSelectTabulacao ? "Informações sobre o Lead" : "INFORMAÇÕES DO CLIENTE"))
  const modalTitle = title 
    ? ((title.toUpperCase() === "INFORMAÇÕES DO LEAD" || title.toUpperCase() === "INFORMACOES DO LEAD") 
      ? "Informações sobre o Lead" 
      : title)
    : (isEmAbordagem 
      ? "EM ABORDAGEM" 
      : ((rawTitle.toUpperCase() === "INFORMAÇÕES DO LEAD" || rawTitle.toUpperCase() === "INFORMACOES DO LEAD") 
        ? "Informações sobre o Lead" 
        : rawTitle))
  const hasTabulacoes = showTabulacoes !== undefined ? showTabulacoes : Boolean(onSelectTabulacao)
  const isKanbanLeadModal = isEmAbordagem || Boolean(onSelectTabulacao) || hasTabulacoes || modalTitle.toLowerCase().includes("lead")
  const router = useRouter()
  const { perfil, isEstagio, user } = useAuth()

  const [isSimulationModalOpen, setIsSimulationModalOpen] = useState(false)
  const [isNovoChamadoModalOpen, setIsNovoChamadoModalOpen] = useState(false)
  const [chamadoModalData, setChamadoModalData] = useState<any>(null)
  const [isNovaPropostaModalOpen, setIsNovaPropostaModalOpen] = useState(false)
  const [propostaModalData, setPropostaModalData] = useState<any>(null)
  const isUserEstagio = Boolean(isEstagio || isPJActingAsEstagio(perfil || user?.user_metadata) || perfil?.role?.toLowerCase()?.includes('estag') || perfil?.funcao?.toLowerCase()?.includes('estag'))
  const [isLoading, setIsLoading] = useState(false)
  const [showSensitiveData, setShowSensitiveData] = useState(false)
  const [client, setClient] = useState<ClientData | null>(null)
  const [clientType, setClientType] = useState<ConvenioType | null>(null)
  const [registrations, setRegistrations] = useState<Registration[]>([])
  const [profiles, setProfiles] = useState<ConvenioProfile[]>([])
  const [activeRegIndex, setActiveRegIndex] = useState(0)

  // Consulta direta na tabela 'chamados' para habilitar/desabilitar botão 'Abrir Chamado'
  useEffect(() => {
    let isMounted = true
    const activeCpf = (client?.cpf || cpf || "").replace(/\D/g, "")

    if (!isOpen || !activeCpf) {
      setDbHasChamado(false)
      return
    }

    const checkChamadoNoBanco = async () => {
      try {
        const cleanDigits = activeCpf.replace(/\D/g, "")
        const padded = cleanDigits.padStart(11, "0")
        const formattedClean = cleanDigits.length === 11 
          ? cleanDigits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") 
          : ""
        const formattedPadded = padded.length === 11 
          ? padded.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") 
          : ""

        const variants = Array.from(new Set([cleanDigits, padded, formattedClean, formattedPadded].filter(Boolean)))

        const minCreatedAt = chamadoCheckAfter && !isNaN(new Date(chamadoCheckAfter).getTime())
          ? chamadoCheckAfter
          : "2026-10-30T00:00:00"

        const { data, error } = await supabase
          .from("chamados")
          .select("id, user_id, user_nome, cliente_cpf")
          .gte("created_at", minCreatedAt)
          .in("cliente_cpf", variants)

        if (!isMounted) return

        if (error) {
          console.error("Erro ao verificar chamado diretamente na tabela chamados:", error)
          setDbHasChamado(false)
          return
        }

        if (!data || data.length === 0) {
          setDbHasChamado(false)
          return
        }

        const currentUserId = user?.id ? String(user.id).trim().toLowerCase() : ""
        const currentPerfilId = perfil?.id ? String(perfil.id).trim().toLowerCase() : ""
        const currentUserName = (perfil?.nome || "").trim().toLowerCase()
        const currentUserEmail = (perfil?.email || user?.email || "").trim().toLowerCase()
        const currentUsername = (perfil?.username || "").trim().toLowerCase()

        const hasMatch = data.some((ch: any) => {
          const chUserId = ch.user_id ? String(ch.user_id).trim().toLowerCase() : ""
          if (chUserId && (currentUserId || currentPerfilId)) {
            return chUserId === currentUserId || chUserId === currentPerfilId
          }

          const chUserName = (ch.user_nome || "").trim().toLowerCase()
          if (chUserName) {
            if (currentUserName && chUserName === currentUserName) return true
            if (currentUserEmail && chUserName === currentUserEmail) return true
            if (currentUsername && chUserName === currentUsername) return true

            if (currentUserName) {
              const normalizeName = (val: string) =>
                val
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .toLowerCase()
                  .replace(/\s+/g, " ")
                  .trim()
              const connectors = new Set(["de", "da", "do", "dos", "das", "e"])
              const getTokens = (val: string) =>
                normalizeName(val)
                  .split(" ")
                  .filter(t => t.length > 0 && !connectors.has(t))

              const normU = normalizeName(currentUserName)
              const normCh = normalizeName(chUserName)
              if (normU && normCh && normU === normCh) return true

              const uParts = getTokens(currentUserName)
              const chParts = getTokens(chUserName)
              if (uParts.length >= 2 && chParts.length >= 2 && uParts[0] === chParts[0]) {
                const uSurnames = uParts.slice(1)
                const chSurnames = chParts.slice(1)
                const sameLastSurname = uSurnames[uSurnames.length - 1] === chSurnames[chSurnames.length - 1]
                const uSubsetOfCh = uSurnames.every(t => chSurnames.includes(t))
                const chSubsetOfU = chSurnames.every(t => uSurnames.includes(t))
                if (sameLastSurname || uSubsetOfCh || chSubsetOfU) {
                  return true
                }
              }
            }
          }
          return false
        })

        setDbHasChamado(hasMatch)
      } catch (err) {
        console.error("Erro ao verificar chamado diretamente na tabela chamados:", err)
        if (isMounted) setDbHasChamado(false)
      }
    }

    checkChamadoNoBanco()

    return () => {
      isMounted = false
    }
  }, [isOpen, cpf, client?.cpf, user?.id, perfil?.id, perfil?.nome, perfil?.email, user?.email, chamadoCheckAfter])

  const allRegs = React.useMemo(() => {
    if (!client) return []
    if (clientType === "siape") {
      return registrations.flatMap(reg => {
        const isPension = reg.situacao_funcional === "BENEFICIARIO PENSAO"
        if (!reg.instituidores || reg.instituidores.length === 0) {
          const rawName = isPension ? "" : (reg.orgao || "")
          return [{
            ...reg,
            currentInstituidor: isPension ? rawName : translateOrgao(rawName),
            currentInstituidorId: null
          }]
        }
        return reg.instituidores.map((inst) => ({
          ...reg,
          ...inst,
          id: reg.id,
          instituidor_id: inst.id,
          currentInstituidor: inst.nome ? (isPension ? inst.nome : translateOrgao(inst.nome)) : (isPension ? "" : translateOrgao(reg.orgao || "")),
          currentInstituidorId: inst.id
        }))
      })
    }
    return registrations.map(reg => ({
      ...reg,
      displayId: reg.matricula || reg.identificacao || reg.numero_matricula || "---"
    }))
  }, [client, clientType, registrations])
  const [error, setError] = useState<string | null>(null)
  const [selectedStatuses, setSelectedStatuses] = useState<Record<string, boolean>>({})
  const [selectedPhones, setSelectedPhones] = useState<string[]>([])
  const [confirmedDisparoPhones, setConfirmedDisparoPhones] = useState<string[]>([])
  const [pendingConfirmPhone, setPendingConfirmPhone] = useState<string | null>(null)

  const isDisparoPhoneConfirmed = (p?: string | null) => {
    if (!p) return false
    const clean = p.replace(/\D/g, "")
    return confirmedDisparoPhones.some(cp => {
      const cleanCp = cp.replace(/\D/g, "")
      return cleanCp === clean || (clean.length >= 8 && cleanCp.slice(-8) === clean.slice(-8))
    })
  }

  const handleToggleSelectedPhone = async (phone: string | null, checked: boolean, skipDisparoConfirm = false) => {
    if (!phone) return
    const cleanPhone = phone.replace(/\D/g, "")
    if (!cleanPhone) return

    if (isEmAbordagem && clienteOrigem === "DISPARO" && checked && !skipDisparoConfirm) {
      setPendingConfirmPhone(phone)
      return
    }

    if (!checked) {
      setConfirmedDisparoPhones(prev =>
        prev.filter(p => {
          const c = p.replace(/\D/g, "")
          return c !== cleanPhone && (cleanPhone.length < 8 || c.slice(-8) !== cleanPhone.slice(-8))
        })
      )
    }

    const newSelected = checked
      ? Array.from(new Set([...selectedPhones, cleanPhone]))
      : selectedPhones.filter(p => {
          const c = p.replace(/\D/g, "")
          return c !== cleanPhone && c.slice(-8) !== cleanPhone.slice(-8)
        })

    setSelectedPhones(newSelected)

    if (newSelected.length === 0) {
      setSelectedStatuses(prev => ({
        ...prev,
        "CLIENTE CHAMADO": false
      }))
    }

    try {
      const digits = (client?.cpf || cpf).replace(/\D/g, "")
      const paddedCpf = digits.padStart(11, '0')
      let queryKf = supabase
        .from('kanban_fichas')
        .select('id, metadata')
        .or(`cliente_cpf.eq.${paddedCpf},cliente_cpf.eq.${digits}`)
        .order('updated_at', { ascending: false })

      const currentUserId = user?.id
      const currentUserName = perfil?.nome?.trim()
      if (currentUserId && currentUserName) {
        queryKf = queryKf.or(`operador_id.eq.${currentUserId},operador_nome.ilike.%${currentUserName}%`)
      } else if (currentUserId) {
        queryKf = queryKf.eq('operador_id', currentUserId)
      } else if (currentUserName) {
        queryKf = queryKf.ilike('operador_nome', `%${currentUserName}%`)
      }

      const { data: existingKfList } = await queryKf.limit(1)

      const existingKf = existingKfList?.[0]

      if (existingKf) {
        let { error: updateErr } = await supabase
          .from('kanban_fichas')
          .update({
            telefones_contatados: newSelected,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingKf.id)

        if (updateErr && (updateErr.message?.includes('does not exist') || updateErr.code === 'PGRST204')) {
          const currentMeta = (existingKf.metadata && typeof existingKf.metadata === 'object') ? existingKf.metadata : {}
          const fallback = await supabase
            .from('kanban_fichas')
            .update({
              metadata: { ...currentMeta, telefones_selecionados: newSelected },
              updated_at: new Date().toISOString()
            })
            .eq('id', existingKf.id)
          updateErr = fallback.error
        }

        if (updateErr) {
          console.error("Erro ao atualizar kanban_fichas:", updateErr)
          toast.error("Erro ao salvar seleção na ficha.")
        } else {
          toast.success(checked ? "Telefone registrado como contato efetivo!" : "Telefone desmarcado.")
          if (onTelefonesSelecionadosChange) {
            onTelefonesSelecionadosChange(paddedCpf, newSelected)
          }
        }
      } else {
        toast.info(checked ? "Telefone marcado como contato do cliente." : "Telefone desmarcado.")
        if (onTelefonesSelecionadosChange) {
          onTelefonesSelecionadosChange(paddedCpf, newSelected)
        }
      }
    } catch (err) {
      console.error("Erro ao salvar telefone em kanban_fichas:", err)
      toast.error("Erro ao registrar seleção do telefone.")
    }
  }

  const isPhoneSelected = (p?: string | null) => {
    if (!p) return false
    const clean = p.replace(/\D/g, "")
    return selectedPhones.some(sp => {
      const cleanSp = sp.replace(/\D/g, "")
      return cleanSp === clean || (clean.length >= 8 && cleanSp.slice(-8) === clean.slice(-8))
    })
  }

  const [isEditingTel1, setIsEditingTel1] = useState(false)
  const [tel1Draft, setTel1Draft] = useState("")
  const [isSavingTel1, setIsSavingTel1] = useState(false)
  const [pendingConfirmTel1Edit, setPendingConfirmTel1Edit] = useState<{
    previous: string | null
    nextFormatted: string
    nextDigits: string
  } | null>(null)

  const formatPhoneInput = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 11)
    if (!digits) return ""
    if (digits.length <= 2) return `(${digits}`
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }

  const handleStartEditTel1 = () => {
    if (!client) return
    const raw = client.telefone_1 && client.telefone_1 !== "0" && client.telefone_1 !== "NÃO INFORMADO"
      ? client.telefone_1
      : ""
    let digits = raw.replace(/\D/g, "")
    if (digits.length > 11 && digits.startsWith("55")) {
      digits = digits.slice(2)
    }
    setTel1Draft(formatPhoneInput(digits))
    setIsEditingTel1(true)
  }

  const handleRequestConfirmTel1 = () => {
    if (!client) return
    const nextDigits = tel1Draft.replace(/\D/g, "")
    if (nextDigits.length < 10 || nextDigits.length > 11) {
      toast.error("Informe um telefone válido com DDD (10 ou 11 dígitos).")
      return
    }
    const prevRaw = client.telefone_1 && client.telefone_1 !== "0" && client.telefone_1 !== "NÃO INFORMADO"
      ? client.telefone_1
      : ""
    let prevDigits = prevRaw.replace(/\D/g, "")
    if (prevDigits.length > 11 && prevDigits.startsWith("55")) {
      prevDigits = prevDigits.slice(2)
    }
    if (prevDigits === nextDigits) {
      setIsEditingTel1(false)
      return
    }
    setPendingConfirmTel1Edit({
      previous: client.telefone_1,
      nextFormatted: formatPhoneInput(nextDigits),
      nextDigits
    })
  }

  const handleConfirmSaveTel1 = async () => {
    if (!client || !pendingConfirmTel1Edit) return
    const { nextDigits } = pendingConfirmTel1Edit
    setIsSavingTel1(true)
    try {
      const cpfRaw = (client.cpf || cpf || "").replace(/\D/g, "")
      const paddedCpf = cpfRaw.padStart(11, "0")
      const formattedCpf = paddedCpf.length === 11
        ? `${paddedCpf.slice(0, 3)}.${paddedCpf.slice(3, 6)}.${paddedCpf.slice(6, 9)}-${paddedCpf.slice(9)}`
        : ""
      const cpfVariants = Array.from(new Set([cpfRaw, paddedCpf, formattedCpf, (client.cpf || cpf).trim()].filter(Boolean)))
      const cpfOrFilter = cpfVariants.map(c => `cpf.eq.${c}`).join(",")

      const CONVENIO_TABLES: Record<ConvenioType, string[]> = {
        siape: ['clientes', 'base_consulta_siape'],
        governo_sp: ['governo_sp_clientes', 'base_consulta_governo_sp'],
        prefeitura_sp: ['prefeitura_sp_clientes', 'base_consulta_prefeitura_sp'],
        governo_pi: ['governo_pi_clientes', 'base_consulta_governo_pi'],
        governo_ma: ['governo_ma_clientes', 'base_consulta_governo_ma'],
        governo_rr: ['governo_rr_clientes', 'base_consulta_governo_rr'],
        governo_rj: ['governo_rj_clientes', 'base_consulta_governo_rj'],
        prefeitura_santo_andre: ['prefeitura_santo_andre_clientes', 'base_consulta_prefeitura_santo_andre'],
        prefeitura_contagem: ['prefeitura_contagem_clientes', 'base_consulta_prefeitura_contagem'],
        governo_mg: ['governo_mg_clientes', 'base_consulta_governo_mg'],
        prefeitura_natal: ['prefeitura_natal_clientes', 'base_consulta_prefeitura_natal'],
        prefeitura_porto_velho: ['prefeitura_porto_velho_clientes', 'base_consulta_prefeitura_porto_velho'],
        governo_ba: ['governo_ba_clientes', 'base_consulta_governo_ba'],
        governo_am: ['governo_am_clientes', 'base_consulta_governo_am'],
        governo_ce: ['governo_ce_clientes', 'base_consulta_governo_ce'],
        governo_ro: ['governo_ro_clientes', 'base_consulta_governo_ro'],
        prefeitura_ponta_grossa: ['prefeitura_ponta_grossa_clientes', 'base_consulta_prefeitura_ponta_grossa'],
        prefeitura_foz_do_iguacu: ['prefeitura_foz_do_iguacu_clientes', 'base_consulta_prefeitura_foz_do_iguacu'],
        amazon_prev: ['amazon_prev_clientes', 'base_consulta_amazon_prev']
      }

      const activeType = clientType || 'siape'
      const targetTables = CONVENIO_TABLES[activeType] || ['clientes', 'base_consulta_siape']

      let anyUpdated = false
      let lastError: any = null

      await Promise.all(
        targetTables.map(async (tableName) => {
          try {
            const { data, error: updError } = await supabase
              .from(tableName)
              .update({ telefone_1: nextDigits })
              .or(cpfOrFilter)
              .select('cpf')

            if (updError) {
              lastError = updError
            } else if (Array.isArray(data) && data.length > 0) {
              anyUpdated = true
            }
          } catch (err) {
            lastError = err
          }
        })
      )

      if (!anyUpdated && lastError) {
        console.error("Erro ao atualizar Telefone 1 no banco:", lastError)
        toast.error("Erro ao salvar o Telefone 1 no banco de dados.")
        return
      }

      const prevDigits = (client.telefone_1 || "").replace(/\D/g, "")
      if (prevDigits && isPhoneSelected(client.telefone_1)) {
        const updatedSelected = Array.from(new Set(
          selectedPhones
            .filter(sp => {
              const c = sp.replace(/\D/g, "")
              return c !== prevDigits && (prevDigits.length < 8 || c.slice(-8) !== prevDigits.slice(-8))
            })
            .concat(nextDigits)
        ))
        setSelectedPhones(updatedSelected)
        if (onTelefonesSelecionadosChange) {
          onTelefonesSelecionadosChange(paddedCpf, updatedSelected)
        }
      }

      setClient(prev => prev ? { ...prev, telefone_1: nextDigits } : prev)
      setProfiles(prev => prev.map(p => p.type === activeType ? { ...p, client: { ...p.client, telefone_1: nextDigits } } : p))
      setPendingConfirmTel1Edit(null)
      setIsEditingTel1(false)
      toast.success("Telefone 1 atualizado com sucesso!")
    } catch (err) {
      console.error("Erro ao atualizar Telefone 1:", err)
      toast.error("Erro ao salvar o Telefone 1 no banco de dados.")
    } finally {
      setIsSavingTel1(false)
    }
  }

  const fetchClientData = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    setClient(null)
    setClientType(null)
    setRegistrations([])
    setProfiles([])
    setActiveRegIndex(0)
    setSelectedStatuses({})
    setSelectedPhones([])
    setConfirmedDisparoPhones([])
    setPendingConfirmPhone(null)
    setIsEditingTel1(false)
    setTel1Draft("")
    setPendingConfirmTel1Edit(null)
    setClienteOrigem("")
    setSelectedEmpresaPhone("")

    try {
      const digits = cpf.replace(/\D/g, "")
      const paddedCpf = digits.padStart(11, '0')
      const formattedCpf = paddedCpf.length === 11 
        ? `${paddedCpf.slice(0, 3)}.${paddedCpf.slice(3, 6)}.${paddedCpf.slice(6, 9)}-${paddedCpf.slice(9)}`
        : ""
      const cpfVariants = Array.from(new Set([digits, paddedCpf, formattedCpf, cpf.trim()].filter(Boolean)))
      const cpfOrFilter = cpfVariants.map(c => `cpf.eq.${c}`).join(",")
      const foundProfiles: ConvenioProfile[] = []

      // Pré-filtro concorrente paralelo: localiza simultaneamente em ~120ms os convênios que possuem cadastro
      const tableCheckList: { type: string; table: string }[] = [
        { type: 'siape', table: 'clientes' },
        { type: 'siape', table: 'base_consulta_siape' },
        { type: 'governo_sp', table: 'governo_sp_clientes' },
        { type: 'governo_sp', table: 'base_consulta_governo_sp' },
        { type: 'prefeitura_sp', table: 'prefeitura_sp_clientes' },
        { type: 'prefeitura_sp', table: 'base_consulta_prefeitura_sp' },
        { type: 'governo_pi', table: 'governo_pi_clientes' },
        { type: 'governo_pi', table: 'base_consulta_governo_pi' },
        { type: 'governo_ma', table: 'governo_ma_clientes' },
        { type: 'governo_ma', table: 'base_consulta_governo_ma' },
        { type: 'governo_rr', table: 'governo_rr_clientes' },
        { type: 'governo_rr', table: 'base_consulta_governo_rr' },
        { type: 'governo_rj', table: 'governo_rj_clientes' },
        { type: 'governo_rj', table: 'base_consulta_governo_rj' },
        { type: 'prefeitura_santo_andre', table: 'prefeitura_santo_andre_clientes' },
        { type: 'prefeitura_santo_andre', table: 'base_consulta_prefeitura_santo_andre' },
        { type: 'prefeitura_contagem', table: 'prefeitura_contagem_clientes' },
        { type: 'prefeitura_contagem', table: 'base_consulta_prefeitura_contagem' },
        { type: 'governo_mg', table: 'governo_mg_clientes' },
        { type: 'governo_mg', table: 'base_consulta_governo_mg' },
        { type: 'governo_ms', table: 'governo_ms_clientes' },
        { type: 'governo_ms', table: 'base_consulta_governo_ms' },
        { type: 'prefeitura_natal', table: 'prefeitura_natal_clientes' },
        { type: 'prefeitura_natal', table: 'base_consulta_prefeitura_natal' },
        { type: 'prefeitura_porto_velho', table: 'prefeitura_porto_velho_clientes' },
        { type: 'prefeitura_porto_velho', table: 'base_consulta_prefeitura_porto_velho' },
        { type: 'governo_ba', table: 'governo_ba_clientes' },
        { type: 'governo_ba', table: 'base_consulta_governo_ba' },
        { type: 'governo_am', table: 'governo_am_clientes' },
        { type: 'governo_am', table: 'base_consulta_governo_am' },
        { type: 'governo_ce', table: 'governo_ce_clientes' },
        { type: 'governo_ce', table: 'base_consulta_governo_ce' },
        { type: 'governo_ro', table: 'governo_ro_clientes' },
        { type: 'governo_ro', table: 'base_consulta_governo_ro' },
        { type: 'prefeitura_ponta_grossa', table: 'prefeitura_ponta_grossa_clientes' },
        { type: 'prefeitura_ponta_grossa', table: 'base_consulta_prefeitura_ponta_grossa' },
        { type: 'prefeitura_foz_do_iguacu', table: 'prefeitura_foz_do_iguacu_clientes' },
        { type: 'prefeitura_foz_do_iguacu', table: 'base_consulta_prefeitura_foz_do_iguacu' },
        { type: 'amazon_prev', table: 'amazon_prev_clientes' },
        { type: 'amazon_prev', table: 'base_consulta_amazon_prev' }
      ]

      const checkResults = await Promise.all(
        tableCheckList.map(async ({ type, table }) => {
          try {
            const { data } = await supabase.from(table).select('cpf').or(cpfOrFilter).limit(1).maybeSingle()
            return data ? type : null
          } catch {
            return null
          }
        })
      )
      const matchedTypes = new Set(checkResults.filter(Boolean) as string[])

      if (matchedTypes.size === 0) {
        setIsLoading(false)
        setError("Cliente não encontrado.")
        return
      }

      // 1. Try search in SIAPE Clients
      const { data: siapeData } = matchedTypes.has('siape')
        ? await withRetry<ClientData | null>(async () => await supabase.from('clientes').select('*').or(cpfOrFilter).maybeSingle())
        : { data: null }

      let resolvedSiapeData = siapeData
      if (!resolvedSiapeData && matchedTypes.has('siape')) {
        const { data: baseSiape } = await withRetry(async () => await supabase.from('base_consulta_siape').select('*').or(cpfOrFilter).maybeSingle())
        if (baseSiape) {
          resolvedSiapeData = {
            id: (baseSiape.id as string) || (baseSiape.cpf as string),
            nome: baseSiape.nome as string | null,
            cpf: baseSiape.cpf as string,
            data_nascimento: baseSiape.data_nascimento as string | null,
            idade: (baseSiape.idade as number | undefined) ?? null,
            telefone_1: baseSiape.telefone_1 as string | null,
            telefone_2: baseSiape.telefone_2 as string | null,
            telefone_3: baseSiape.telefone_3 as string | null,
          } as ClientData
        }
      }

      if (resolvedSiapeData) {
        const siapeCpfVariants = Array.from(new Set([
          resolvedSiapeData.cpf,
          resolvedSiapeData.cpf.replace(/\D/g, ""),
          resolvedSiapeData.cpf.replace(/\D/g, "").padStart(11, '0'),
          digits,
          paddedCpf,
          formattedCpf
        ].filter(Boolean)))
        const siapeMatriculasOr = siapeCpfVariants.map(c => `cliente_cpf.eq.${c}`).join(",")

        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase
            .from('matriculas')
            .select(`
              *,
              instituidores (
                *,
                itens_credito (*)
              )
            `)
            .or(siapeMatriculasOr)
        )

        let finalRegs = (regData as Registration[]) || []
        if (finalRegs.length === 0) {
          const { data: baseSiapeRegs } = await withRetry(async () => await supabase.from('base_consulta_siape').select('*').or(cpfOrFilter))
          if (baseSiapeRegs && baseSiapeRegs.length > 0) {
            finalRegs = baseSiapeRegs.map((b: any) => ({
              ...b,
              id: b.id || b.matricula || '---',
              numero_matricula: b.matricula || '---',
              matricula: b.matricula || '---',
              orgao: b.orgao || "SIAPE (FEDERAL)",
              situacao: b.situacao || null,
              vinculo: b.vinculo || b.situacao || null,
              margem_total: b.margem_total || 0,
              margem_disponivel: b.margem_disponivel || 0,
              uf: b.uf || 'DF',
              instituidores: []
            })) as unknown as Registration[]
          }
        }

        if (regError) console.error("Erro ao buscar matrículas SIAPE:", regError)
        foundProfiles.push({
          type: 'siape',
          client: resolvedSiapeData,
          registrations: finalRegs
        })
      }

      // 2. Try search in Governo SP Clients
      const { data: govSpData } = matchedTypes.has('governo_sp')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_sp_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (govSpData) {
        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('governo_sp_identificacoes')
            .select('*, governo_sp_lotacoes(*)')
            .eq('cliente_id', (govSpData as ClientData).id)
        )

        if (idError) console.error("Erro ao buscar identificações Governo SP:", idError)
        
        const mappedRegs = (idData || []).map((r: Record<string, unknown>) => {
          const lotacoes = ensureArray<Lotacao>(r.governo_sp_lotacoes)
          return {
            ...r,
            id: r.id as string,
            numero_matricula: (r.identificacao as string) || '---',
            identificacao: (r.identificacao as string) || '---',
            situacao_funcional: r.situacao_funcional as string | null,
            salario: 0,
            orgao: r.secretaria as string | null,
            regime_juridico: r.regime_juridico as string | null,
            uf: 'SP',
            governo_sp_lotacoes: lotacoes,
            instituidores: lotacoes.map((l) => ({
              id: (l.id as string) || (l.identificacao_id as string) || "---",
              nome: null,
              itens_credito: []
            }))
          }
        })

        foundProfiles.push({
          type: 'governo_sp',
          client: govSpData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 3. Try search in Prefeitura SP Clients
      const { data: pmspData } = matchedTypes.has('prefeitura_sp')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_sp_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (pmspData) {
        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('prefeitura_sp_identificacoes')
            .select('*, prefeitura_sp_lotacoes(*)')
            .eq('cliente_id', (pmspData as ClientData).id)
        )

        if (idError) console.error("Erro ao buscar identificações Prefeitura SP:", idError)
        
        const mappedRegs = (idData || []).map((r: Record<string, unknown>) => {
          const lotacoes = ensureArray<Lotacao>(r.prefeitura_sp_lotacoes)
          return {
            ...r,
            id: r.id as string,
            numero_matricula: (r.identificacao as string) || '---',
            identificacao: (r.identificacao as string) || '---',
            situacao_funcional: (r.tipo_vinculo as string) || (r.situacao_funcional as string) || null,
            salario: 0,
            orgao: (lotacoes[0]?.orgao as string) || (r.orgao as string) || (r.secretaria as string) || null,
            regime_juridico: (lotacoes[0]?.lotacao as string) || (r.regime_juridico as string) || null,
            uf: 'SP',
            prefeitura_sp_lotacoes: lotacoes,
            instituidores: lotacoes.map((l) => ({
              id: (l.id as string) || (l.identificacao_id as string) || "---",
              nome: null,
              itens_credito: []
            }))
          }
        })

        foundProfiles.push({
          type: 'prefeitura_sp',
          client: pmspData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 4. Try search in Governo PI Clients
      const { data: govPiData } = matchedTypes.has('governo_pi')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_pi_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (govPiData) {
        interface BasePiData {
          matricula?: string;
          vinculo?: string;
          orgao?: string;
          margem_disponivel_emprestimo?: number;
          margem_cartao_consignado?: number;
          margem_cartao_beneficio?: number;
          [key: string]: unknown;
        }

        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('governo_pi_identificacoes')
            .select(`
              *,
              governo_pi_lotacoes (*)
            `)
            .eq('cliente_id', (govPiData as ClientData).id)
        )

        // Robust fallback: query base_consulta_governo_pi directly by CPF
        const { data: basePiData } = await withRetry<BasePiData | null>(async () =>
          await supabase
            .from('base_consulta_governo_pi')
            .select('*')
            .eq('cpf', paddedCpf)
            .maybeSingle()
        )

        if (idError) console.error("Erro ao buscar identificações Governo PI:", idError)
        
        let mappedIdData: Registration[] = (idData || []) as unknown as Registration[];

        if (basePiData) {
          if (mappedIdData.length === 0) {
            mappedIdData = [{
              id: 'pseudo-pi',
              numero_matricula: basePiData.matricula || '---',
              matricula: basePiData.matricula || '---',
              vinculo: basePiData.vinculo || '---',
              situacao_funcional: null,
              salario: null,
              orgao: basePiData.orgao || '---',
              regime_juridico: null,
              uf: 'PI',
              governo_pi_lotacoes: [{
                orgao: basePiData.orgao || '---',
                lotacao: basePiData.orgao || '---',
                margem_disponivel_emprestimo: basePiData.margem_disponivel_emprestimo,
                margem_cartao_consignado: basePiData.margem_cartao_consignado,
                margem_cartao_beneficio: basePiData.margem_cartao_beneficio,
              }]
            }];
          } else {
            mappedIdData = mappedIdData.map(reg => {
              const currentLotacoes = reg.governo_pi_lotacoes;
              const hasMargins = Array.isArray(currentLotacoes)
                ? currentLotacoes.length > 0 && currentLotacoes[0].margem_disponivel_emprestimo !== undefined
                : currentLotacoes && currentLotacoes.margem_disponivel_emprestimo !== undefined;
              
              if (!hasMargins) {
                return {
                  ...reg,
                  governo_pi_lotacoes: [{
                    orgao: basePiData.orgao || (Array.isArray(currentLotacoes) ? currentLotacoes[0]?.orgao : currentLotacoes?.orgao) || '---',
                    lotacao: basePiData.orgao || (Array.isArray(currentLotacoes) ? currentLotacoes[0]?.lotacao : currentLotacoes?.lotacao) || '---',
                    margem_disponivel_emprestimo: basePiData.margem_disponivel_emprestimo,
                    margem_cartao_consignado: basePiData.margem_cartao_consignado,
                    margem_cartao_beneficio: basePiData.margem_cartao_beneficio
                  }]
                };
              } else {
                const resolvedLot = Array.isArray(currentLotacoes) ? currentLotacoes[0] : currentLotacoes;
                return {
                  ...reg,
                  governo_pi_lotacoes: [{
                    orgao: resolvedLot?.orgao || basePiData.orgao || '---',
                    lotacao: resolvedLot?.lotacao || basePiData.orgao || '---',
                    margem_disponivel_emprestimo: resolvedLot?.margem_disponivel_emprestimo !== undefined ? resolvedLot.margem_disponivel_emprestimo : basePiData.margem_disponivel_emprestimo,
                    margem_cartao_consignado: resolvedLot?.margem_cartao_consignado !== undefined ? resolvedLot.margem_cartao_consignado : basePiData.margem_cartao_consignado,
                    margem_cartao_beneficio: resolvedLot?.margem_cartao_beneficio !== undefined ? resolvedLot.margem_cartao_beneficio : basePiData.margem_cartao_beneficio
                  }]
                };
              }
            });
          }
        } else {
          mappedIdData = mappedIdData.map(reg => {
            const currentLotacoes = reg.governo_pi_lotacoes;
            const resolvedLot = Array.isArray(currentLotacoes) ? currentLotacoes[0] : currentLotacoes;
            if (resolvedLot) {
              return {
                ...reg,
                governo_pi_lotacoes: [resolvedLot]
              };
            }
            return reg;
          });
        }

        foundProfiles.push({
          type: 'governo_pi',
          client: govPiData,
          registrations: mappedIdData
        })
      }

      // 5. Try search in Governo MA Clients
      const { data: govMaData } = matchedTypes.has('governo_ma')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_ma_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (govMaData) {
        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('governo_ma_identificacoes')
            .select(`
              *,
              governo_ma_lotacoes (*)
            `)
            .eq('cliente_id', (govMaData as ClientData).id)
        )

        if (idError) console.error("Erro ao buscar identificações Governo MA:", idError)
        
        const mappedRegs = (idData || []).map((r: Record<string, unknown>) => {
          const lotacoes = ensureArray<Lotacao>(r.governo_ma_lotacoes)
          return {
            ...r,
            id: r.id as string,
            numero_matricula: (r.matricula as string) || '---',
            matricula: (r.matricula as string) || '---',
            situacao_funcional: r.situacao_funcional as string | null,
            salario: 0,
            orgao: r.secretaria as string | null,
            regime_juridico: r.regime_juridico as string | null,
            uf: 'MA',
            governo_ma_lotacoes: lotacoes,
            instituidores: lotacoes.map((l) => ({
              id: (l.id as string) || "---",
              nome: null,
              itens_credito: []
            }))
          }
        })

        foundProfiles.push({
          type: 'governo_ma',
          client: govMaData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 6. Try search in Governo RR Clients
      const { data: govRrData } = matchedTypes.has('governo_rr')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_rr_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (govRrData) {
        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('governo_rr_matriculas')
            .select(`
              *,
              governo_rr_instituidores (*)
            `)
            .eq('cliente_id', (govRrData as ClientData).id)
        )

        if (idError) console.error("Erro ao buscar matrículas Governo Roraima:", idError)

        // Query base_consulta_governo_rr for fallback/robust details
        const { data: baseRrData } = await withRetry<Record<string, unknown> | null>(async () =>
          await supabase
            .from('base_consulta_governo_rr')
            .select('*')
            .eq('cpf', paddedCpf)
            .maybeSingle()
        )

        let mappedIdData = (idData || []).map((r: Record<string, unknown>) => {
          const instituidores = ensureArray<Record<string, unknown>>(r.governo_rr_instituidores)
          return {
            ...r,
            id: r.id as string,
            numero_matricula: (r.matricula as string) || '---',
            matricula: (r.matricula as string) || '---',
            regime_contratacao: (r.regime_contratacao as string) || null,
            uf: 'RR',
            governo_rr_instituidores: instituidores,
            instituidores: instituidores.map((l) => ({
              id: (l.id as string) || "---",
              nome: null,
              itens_credito: []
            }))
          }
        })

        if (baseRrData) {
          if (mappedIdData.length === 0) {
            mappedIdData = [{
              id: 'pseudo-rr',
              numero_matricula: baseRrData.matricula || '---',
              matricula: baseRrData.matricula || '---',
              regime_contratacao: baseRrData.regime_contratacao || '---',
              uf: 'RR',
              governo_rr_instituidores: [{
                origem: baseRrData.origem || '---',
                margem_emprestimo: baseRrData.margem_emprestimo,
                margem_cartao: baseRrData.margem_cartao,
                margem_cartao_beneficio: baseRrData.margem_cartao_beneficio
              }],
              instituidores: [{
                id: 'pseudo-inst-rr',
                nome: null,
                itens_credito: []
              }]
            }];
          } else {
            mappedIdData = mappedIdData.map(reg => {
              const currentInsts = reg.governo_rr_instituidores;
              const hasMargins = Array.isArray(currentInsts)
                ? currentInsts.length > 0 && currentInsts[0].margem_emprestimo !== undefined
                : currentInsts && currentInsts.margem_emprestimo !== undefined;

              if (!hasMargins) {
                return {
                  ...reg,
                  governo_rr_instituidores: [{
                    origem: baseRrData.origem || (Array.isArray(currentInsts) ? currentInsts[0]?.origem : currentInsts?.origem) || '---',
                    margem_emprestimo: baseRrData.margem_emprestimo,
                    margem_cartao: baseRrData.margem_cartao,
                    margem_cartao_beneficio: baseRrData.margem_cartao_beneficio
                  }]
                };
              } else {
                const resolvedInst = Array.isArray(currentInsts) ? currentInsts[0] : currentInsts;
                return {
                  ...reg,
                  governo_rr_instituidores: [{
                    origem: resolvedInst?.origem || baseRrData.origem || '---',
                    margem_emprestimo: resolvedInst?.margem_emprestimo !== undefined ? resolvedInst.margem_emprestimo : baseRrData.margem_emprestimo,
                    margem_cartao: resolvedInst?.margem_cartao !== undefined ? resolvedInst.margem_cartao : baseRrData.margem_cartao,
                    margem_cartao_beneficio: resolvedInst?.margem_cartao_beneficio !== undefined ? resolvedInst.margem_cartao_beneficio : baseRrData.margem_cartao_beneficio
                  }]
                };
              }
            });
          }
        }

        foundProfiles.push({
          type: 'governo_rr',
          client: govRrData,
          registrations: mappedIdData as unknown as Registration[]
        })
      }

      // 7. Try search in Governo RJ Clients
      const { data: govRjData } = matchedTypes.has('governo_rj')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_rj_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (govRjData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('governo_rj_matriculas').select('*').eq('cliente_id', (govRjData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Governo RJ:", regError)
        
        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          situacao_funcional: null,
          salario: 0,
          orgao: r.orgao as string | null,
          regime_juridico: null,
          uf: 'RJ',
          instituidores: []
        }))

        foundProfiles.push({
          type: 'governo_rj',
          client: govRjData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 8. Try search in Prefeitura Santo André Clients
      const { data: saData } = matchedTypes.has('prefeitura_santo_andre')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_santo_andre_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (saData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('prefeitura_santo_andre_matriculas').select('*').eq('cliente_id', (saData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Santo André:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          situacao_funcional: null,
          salario: 0,
          orgao: r.orgao as string | null,
          vinculo: r.vinculo as string | null,
          regime_juridico: null,
          uf: 'SP',
          margem_bruta_cartao: r.margem_bruta_cartao || 0.00,
          margem_liquida_cartao: r.margem_liquida_cartao || 0.00,
          instituidores: []
        }))

        foundProfiles.push({
          type: 'prefeitura_santo_andre',
          client: saData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 9. Try search in Prefeitura Contagem Clients
      const { data: contagemData } = matchedTypes.has('prefeitura_contagem')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_contagem_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (contagemData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('prefeitura_contagem_matriculas').select('*').eq('cliente_id', (contagemData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Contagem:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          situacao_funcional: r.situacao_funcional as string | null,
          data_de_admissao: r.data_de_admissao as string | null,
          salario: 0,
          orgao: r.orgao as string | null,
          regime_juridico: null,
          uf: 'MG',
          margem_emprestimo_bruta: r.margem_emprestimo_bruta || 0.00,
          margem_emprestimo_liquida: r.margem_emprestimo_liquida || 0.00,
          margem_cartao_bruta: r.margem_cartao_bruta || 0.00,
          margem_cartao_liquida: r.margem_cartao_liquida || 0.00,
          instituidores: []
        }))

        foundProfiles.push({
          type: 'prefeitura_contagem',
          client: contagemData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 10. Try search in Governo MG Clients
      const { data: mgData } = matchedTypes.has('governo_mg')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_mg_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (mgData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('governo_mg_matriculas').select('*').eq('cliente_id', (mgData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Governo MG:", regError)

        let rawRegs = (regData && regData.length > 0) ? regData : []
        if (rawRegs.length === 0 || rawRegs.every(r => !r.cartao_credito && !r.cartao_beneficio && !r.margem_beneficio)) {
          const { data: baseRegs } = await withRetry<Record<string, unknown>[] | null>(async () =>
            await supabase.from('base_consulta_governo_mg').select('*').eq('cpf', paddedCpf)
          )
          if (baseRegs && baseRegs.length > 0) {
            rawRegs = baseRegs
          }
        }

        const mappedRegs = (rawRegs || []).map((r: Record<string, unknown>) => {
          const emp = Number(r.margem_emprestimo ?? r.margem_disponivel_emprestimo ?? 0)
          const rmc = Number(r.cartao_credito ?? r.margem_cartao_credito ?? r.margem_cartao ?? r.margem_cartao_consignado ?? 0)
          const rcc = Number(r.cartao_beneficio ?? r.margem_beneficio ?? r.margem_cartao_beneficio ?? 0)
          const s70 = r.margem_70 !== undefined && r.margem_70 !== null ? Number(r.margem_70) : (r.saldo_70 !== undefined && r.saldo_70 !== null ? Number(r.saldo_70) : null)
          return {
            ...r,
            id: (r.id as string) || (r.matricula as string) || '1',
            numero_matricula: (r.matricula as string) || '---',
            matricula: (r.matricula as string) || '---',
            orgao: r.orgao as string | null,
            uf: 'MG',
            margem_70: s70,
            saldo_70: s70,
            margem_emprestimo: emp,
            margem_disponivel_emprestimo: emp,
            cartao_credito: rmc,
            margem_cartao_credito: rmc,
            margem_cartao_consignado: rmc,
            cartao_beneficio: rcc,
            margem_beneficio: rcc,
            margem_cartao_beneficio: rcc,
            instituidores: []
          }
        })

        foundProfiles.push({
          type: 'governo_mg',
          client: mgData,
          registrations: mappedRegs as unknown as Registration[]
        })
      } else if (matchedTypes.has('governo_mg')) {
        const { data: baseData } = await withRetry<Record<string, unknown> | null>(async () =>
          await supabase.from('base_consulta_governo_mg').select('*').eq('cpf', paddedCpf).maybeSingle()
        )
        if (baseData) {
          const clientData: ClientData = {
            id: (baseData.id as string) || (baseData.cpf as string),
            cpf: baseData.cpf as string,
            nome: (baseData.nome as string) || null,
            data_nascimento: (baseData.data_nascimento as string) || null,
            telefone_1: (baseData.telefone_1 as string) || null,
            telefone_2: (baseData.telefone_2 as string) || null,
            telefone_3: (baseData.telefone_3 as string) || null,
          }
          const { data: baseRegs } = await withRetry<Record<string, unknown>[] | null>(async () =>
            await supabase.from('base_consulta_governo_mg').select('*').eq('cpf', paddedCpf)
          )
          const mappedRegs = (baseRegs || [baseData]).map((r: Record<string, unknown>) => {
            const emp = Number(r.margem_emprestimo ?? r.margem_disponivel_emprestimo ?? 0)
            const rmc = Number(r.cartao_credito ?? r.margem_cartao_credito ?? r.margem_cartao ?? r.margem_cartao_consignado ?? 0)
            const rcc = Number(r.cartao_beneficio ?? r.margem_beneficio ?? r.margem_cartao_beneficio ?? 0)
            const s70 = r.margem_70 !== undefined && r.margem_70 !== null ? Number(r.margem_70) : (r.saldo_70 !== undefined && r.saldo_70 !== null ? Number(r.saldo_70) : null)
            return {
              ...r,
              id: (r.id as string) || (r.matricula as string) || '1',
              numero_matricula: (r.matricula as string) || '---',
              matricula: (r.matricula as string) || '---',
              orgao: (r.orgao as string) || null,
              uf: 'MG',
              margem_70: s70,
              saldo_70: s70,
              margem_emprestimo: emp,
              margem_disponivel_emprestimo: emp,
              cartao_credito: rmc,
              margem_cartao_credito: rmc,
              margem_cartao_consignado: rmc,
              cartao_beneficio: rcc,
              margem_beneficio: rcc,
              margem_cartao_beneficio: rcc,
              instituidores: []
            }
          })
          foundProfiles.push({
            type: 'governo_mg',
            client: clientData,
            registrations: mappedRegs as unknown as Registration[]
          })
        }
      }

      // 11. Try search in Prefeitura Natal Clients
      const { data: natalData } = matchedTypes.has('prefeitura_natal')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_natal_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (natalData) {
        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('prefeitura_natal_identificacoes')
            .select('*, prefeitura_natal_lotacoes(*)')
            .eq('cliente_id', (natalData as ClientData).id)
        )

        if (idError) console.error("Erro ao buscar identificações Prefeitura Natal:", idError)
        
        const mappedRegs = (idData || []).map((r: Record<string, unknown>) => {
          const lotacoes = ensureArray<Lotacao>(r.prefeitura_natal_lotacoes)
          return {
            ...r,
            id: r.id as string,
            numero_matricula: (r.matricula as string) || '---',
            matricula: (r.matricula as string) || '---',
            situacao_funcional: (r.vinculo as string) || null,
            salario: 0,
            orgao: (lotacoes[0]?.orgao as string) || (r.orgao as string) || null,
            regime_juridico: null,
            uf: 'RN',
            prefeitura_natal_lotacoes: lotacoes,
            instituidores: lotacoes.map((l) => ({
              id: (l.id as string) || (l.identificacao_id as string) || "---",
              nome: null,
              itens_credito: []
            }))
          }
        })

        foundProfiles.push({
          type: 'prefeitura_natal',
          client: natalData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 12. Try search in Prefeitura Porto Velho Clients
      const { data: portoVelhoData } = matchedTypes.has('prefeitura_porto_velho')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_porto_velho_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (portoVelhoData) {
        const { data: idData, error: idError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase
            .from('prefeitura_porto_velho_identificacoes')
            .select('*, prefeitura_porto_velho_lotacoes(*)')
            .eq('cliente_id', (portoVelhoData as ClientData).id)
        )

        if (idError) console.error("Erro ao buscar identificações Prefeitura Porto Velho:", idError)
        
        const mappedRegs = (idData || []).map((r: Record<string, unknown>) => {
          const lotacoes = ensureArray<Lotacao>(r.prefeitura_porto_velho_lotacoes)
          return {
            ...r,
            id: r.id as string,
            numero_matricula: (r.matricula as string) || '---',
            matricula: (r.matricula as string) || '---',
            situacao_funcional: (r.vinculo as string) || null,
            salario: 0,
            orgao: (lotacoes[0]?.orgao as string) || (r.orgao as string) || null,
            regime_juridico: null,
            uf: 'RO',
            prefeitura_porto_velho_lotacoes: lotacoes,
            instituidores: lotacoes.map((l) => ({
              id: (l.id as string) || (l.identificacao_id as string) || "---",
              nome: null,
              itens_credito: []
            }))
          }
        })

        foundProfiles.push({
          type: 'prefeitura_porto_velho',
          client: portoVelhoData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 13. Try search in Governo BA Clients
      const { data: baData } = matchedTypes.has('governo_ba')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_ba_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (baData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('governo_ba_matriculas').select('*').eq('cliente_id', (baData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Governo BA:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          orgao: r.orgao as string | null,
          secretaria: r.secretaria as string | null,
          situacao: r.situacao as string | null,
          tipo_servidor: r.tipo_servidor as string | null,
          margem_emprestimo_total: r.margem_emprestimo_total || 0.00,
          margem_emprestimo_disponivel: r.margem_emprestimo_disponivel || 0.00,
          uf: 'BA',
          instituidores: []
        }))

        foundProfiles.push({
          type: 'governo_ba',
          client: baData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 14. Try search in Governo AM Clients
      const { data: amData } = matchedTypes.has('governo_am')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_am_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (amData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('governo_am_matriculas').select('*').eq('cliente_id', (amData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Governo AM:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          orgao: r.orgao as string | null,
          secretaria: r.secretaria as string | null,
          cargo: r.cargo as string | null,
          situacao: r.situacao as string | null,
          tipo_servidor: r.tipo_servidor as string | null,
          margem_consignavel: r.margem_consignavel || 0.00,
          margem_cartao: r.margem_cartao || 0.00,
          margem_cartao_beneficio: r.margem_cartao_beneficio || 0.00,
          margem_cartao_beneficio_saque: r.margem_cartao_beneficio_saque || 0.00,
          uf: 'AM',
          instituidores: []
        }))

        foundProfiles.push({
          type: 'governo_am',
          client: amData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 15. Try search in Governo CE Clients
      const { data: ceData } = matchedTypes.has('governo_ce')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_ce_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (ceData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('governo_ce_matriculas').select('*').eq('cliente_id', (ceData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Governo CE:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: '---',
          matricula: '---',
          orgao: r.orgao as string | null,
          secretaria: r.secretaria as string | null,
          vinculo: r.vinculo as string | null,
          salario: r.salario || 0.00,
          uf: 'CE',
          instituidores: []
        }))

        foundProfiles.push({
          type: 'governo_ce',
          client: ceData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 16. Try search in Governo RO Clients
      const { data: roData } = matchedTypes.has('governo_ro')
        ? await withRetry<ClientData | null>(async () => await supabase.from('governo_ro_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (roData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('governo_ro_matriculas').select('*').eq('cliente_id', (roData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Governo RO:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          orgao: (r.orgao as string) || "GOVERNO DE RONDÔNIA",
          secretaria: r.secretaria as string | null,
          cargo: r.cargo as string | null,
          vinculo: r.vinculo as string | null,
          salario: r.salario || 0.00,
          margem_emprestimo: r.margem_emprestimo || 0.00,
          margem_cartao: r.margem_cartao || 0.00,
          margem_cartao_beneficio: r.margem_cartao_beneficio || 0.00,
          uf: 'RO',
          instituidores: []
        }))

        foundProfiles.push({
          type: 'governo_ro',
          client: roData,
          registrations: mappedRegs as unknown as Registration[]
        })
      }

      // 17. Try search in Prefeitura Ponta Grossa Clients
      const { data: pgData } = matchedTypes.has('prefeitura_ponta_grossa')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_ponta_grossa_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }

      if (pgData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('prefeitura_ponta_grossa_matriculas').select('*').eq('cliente_id', (pgData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Prefeitura Ponta Grossa:", regError)

        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          orgao: (r.origem as string) || (r.orgao as string) || "PREFEITURA DE PONTA GROSSA",
          situacao: r.situacao as string | null,
          vinculo: (r.vinculo as string) || (r.situacao as string) || null,
          margem_total: r.margem_total || 0.00,
          margem_disponivel: r.margem_disponivel || 0.00,
          uf: 'PR',
          instituidores: []
        }))

        foundProfiles.push({
          type: 'prefeitura_ponta_grossa',
          client: pgData,
          registrations: mappedRegs as unknown as Registration[]
        })
      } else if (matchedTypes.has('prefeitura_ponta_grossa')) {
        // Fallback: search in base_consulta_prefeitura_ponta_grossa directly
        const { data: basePgData } = await withRetry<Record<string, unknown> | null>(async () =>
          await supabase.from('base_consulta_prefeitura_ponta_grossa').select('*').eq('cpf', paddedCpf).maybeSingle()
        )

        if (basePgData) {
          const mappedRegs = [{
            id: (basePgData.id as string) || (basePgData.matricula as string) || '---',
            numero_matricula: (basePgData.matricula as string) || '---',
            matricula: (basePgData.matricula as string) || '---',
            orgao: (basePgData.origem as string) || 'PREFEITURA DE PONTA GROSSA',
            situacao: (basePgData.situacao as string) || null,
            vinculo: (basePgData.vinculo as string) || (basePgData.situacao as string) || null,
            margem_total: basePgData.margem_total || 0.00,
            margem_disponivel: basePgData.margem_disponivel || 0.00,
            uf: 'PR',
            instituidores: []
          }]

          foundProfiles.push({
            type: 'prefeitura_ponta_grossa',
            client: {
              ...basePgData,
              nome: (basePgData.nome as string) || null,
              cpf: basePgData.cpf as string,
              data_nascimento: null,
              idade: (basePgData.idade as number | undefined) ?? null,
              telefone_1: (basePgData.telefone_1 as string) || null,
              telefone_2: (basePgData.telefone_2 as string) || null,
              telefone_3: (basePgData.telefone_3 as string) || null,
            } as ClientData,
            registrations: mappedRegs as unknown as Registration[]
          })
        }
      }

      // 17b. Try search in Prefeitura Foz do Iguaçu Clients
      const { data: prefFozData } = matchedTypes.has('prefeitura_foz_do_iguacu')
        ? await withRetry<ClientData | null>(async () => await supabase.from('prefeitura_foz_do_iguacu_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }
      if (prefFozData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () =>
          await supabase.from('prefeitura_foz_do_iguacu_matriculas').select('*').eq('cliente_id', (prefFozData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Prefeitura Foz do Iguaçu:", regError)
        let mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          orgao: (r.origem as string) || 'PREFEITURA DE FOZ DO IGUAÇU',
          origem: (r.origem as string) || null,
          vinculo: (r.vinculo as string) || null,
          margem_total: r.margem_total || 0.00,
          margem_disponivel: r.margem_disponivel || 0.00,
          margem_total_cartao: r.margem_total_cartao || 0.00,
          margem_disponivel_cartao: r.margem_disponivel_cartao || 0.00,
          uf: 'PR',
          instituidores: []
        }))
        if (mappedRegs.length === 0) {
          const { data: baseFozData } = await withRetry<Record<string, unknown> | null>(async () =>
            await supabase.from('base_consulta_prefeitura_foz_do_iguacu').select('*').eq('cpf', paddedCpf).maybeSingle()
          )
          if (baseFozData) {
            mappedRegs = [{
              id: (baseFozData.id as string) || (baseFozData.matricula as string) || '---',
              numero_matricula: (baseFozData.matricula as string) || '---',
              matricula: (baseFozData.matricula as string) || '---',
              orgao: (baseFozData.origem as string) || 'PREFEITURA DE FOZ DO IGUAÇU',
              origem: (baseFozData.origem as string) || null,
              vinculo: (baseFozData.vinculo as string) || null,
              margem_total: baseFozData.margem_total || 0.00,
              margem_disponivel: baseFozData.margem_disponivel || 0.00,
              margem_total_cartao: baseFozData.margem_total_cartao || 0.00,
              margem_disponivel_cartao: baseFozData.margem_disponivel_cartao || 0.00,
              uf: 'PR',
              instituidores: []
            }]
          }
        }
        foundProfiles.push({
          type: 'prefeitura_foz_do_iguacu',
          client: {
            ...(prefFozData as ClientData),
            data_nascimento: (prefFozData as ClientData).data_nascimento ?? null,
            telefone_1: (prefFozData as ClientData).telefone_1 ?? null,
            telefone_2: (prefFozData as ClientData).telefone_2 ?? null,
            telefone_3: (prefFozData as ClientData).telefone_3 ?? null,
          } as ClientData,
          registrations: mappedRegs as unknown as Registration[]
        })
      } else if (matchedTypes.has('prefeitura_foz_do_iguacu')) {
        const { data: baseFozData } = await withRetry<Record<string, unknown> | null>(async () =>
          await supabase.from('base_consulta_prefeitura_foz_do_iguacu').select('*').eq('cpf', paddedCpf).maybeSingle()
        )
        if (baseFozData) {
          const mappedRegs = [{
            id: (baseFozData.id as string) || (baseFozData.matricula as string) || '---',
            numero_matricula: (baseFozData.matricula as string) || '---',
            matricula: (baseFozData.matricula as string) || '---',
            orgao: (baseFozData.origem as string) || 'PREFEITURA DE FOZ DO IGUAÇU',
            origem: (baseFozData.origem as string) || null,
            vinculo: (baseFozData.vinculo as string) || null,
            margem_total: baseFozData.margem_total || 0.00,
            margem_disponivel: baseFozData.margem_disponivel || 0.00,
            margem_total_cartao: baseFozData.margem_total_cartao || 0.00,
            margem_disponivel_cartao: baseFozData.margem_disponivel_cartao || 0.00,
            uf: 'PR',
            instituidores: []
          }]
          foundProfiles.push({
            type: 'prefeitura_foz_do_iguacu',
            client: {
              ...baseFozData,
              nome: (baseFozData.nome as string) || null,
              cpf: baseFozData.cpf as string,
              data_nascimento: null,
              telefone_1: (baseFozData.telefone_1 as string) || null,
              telefone_2: (baseFozData.telefone_2 as string) || null,
              telefone_3: (baseFozData.telefone_3 as string) || null,
            } as ClientData,
            registrations: mappedRegs as unknown as Registration[]
          })
        }
      }

      // 18. Try search in Amazon Prev Clients
      const { data: amazonData } = matchedTypes.has('amazon_prev')
        ? await withRetry<ClientData | null>(async () => await supabase.from('amazon_prev_clientes').select('*').eq('cpf', paddedCpf).maybeSingle())
        : { data: null }
      if (amazonData) {
        const { data: regData, error: regError } = await withRetry<Record<string, unknown>[] | null>(async () => 
          await supabase.from('amazon_prev_matriculas').select('*').eq('cliente_id', (amazonData as ClientData).id)
        )
        if (regError) console.error("Erro ao buscar matrículas Amazon Prev:", regError)
        const mappedRegs = (regData || []).map((r: Record<string, unknown>) => ({
          ...r,
          id: r.id as string,
          numero_matricula: (r.matricula as string) || '---',
          matricula: (r.matricula as string) || '---',
          orgao: (r.orgao as string) || "AMAZON PREV",
          lotacao: (r.lotacao as string) || null,
          situacao_funcional: (r.situacao_funcional as string) || null,
          salario: r.salario || 0.00,
          margem: r.margem || 0.00,
          margem_total: r.margem || 0.00,
          margem_disponivel: r.margem || 0.00,
          margem_disponivel_emprestimo: r.margem || 0.00,
          uf: 'AM',
          instituidores: []
        }))
        foundProfiles.push({
          type: 'amazon_prev',
          client: amazonData,
          registrations: mappedRegs as unknown as Registration[]
        })
      } else if (matchedTypes.has('amazon_prev')) {
        // Fallback: search in base_consulta_amazon_prev directly
        const { data: baseAmazonData } = await withRetry<Record<string, unknown> | null>(async () =>
          await supabase.from('base_consulta_amazon_prev').select('*').eq('cpf', paddedCpf).maybeSingle()
        )
        if (baseAmazonData) {
          const mappedRegs = [{
            id: (baseAmazonData.id as string) || (baseAmazonData.matricula as string) || '---',
            numero_matricula: (baseAmazonData.matricula as string) || '---',
            matricula: (baseAmazonData.matricula as string) || '---',
            orgao: (baseAmazonData.orgao as string) || 'AMAZON PREV',
            lotacao: (baseAmazonData.lotacao as string) || null,
            situacao_funcional: (baseAmazonData.situacao_funcional as string) || null,
            salario: baseAmazonData.salario || 0.00,
            margem: baseAmazonData.margem || 0.00,
            margem_total: baseAmazonData.margem || 0.00,
            margem_disponivel: baseAmazonData.margem || 0.00,
            margem_disponivel_emprestimo: baseAmazonData.margem || 0.00,
            uf: 'AM',
            instituidores: []
          }]
          foundProfiles.push({
            type: 'amazon_prev',
            client: {
              ...baseAmazonData,
              nome: (baseAmazonData.nome as string) || null,
              cpf: baseAmazonData.cpf as string,
              data_nascimento: (baseAmazonData.data_nascimento as string) || null,
              telefone_1: (baseAmazonData.telefone_1 as string) || null,
              telefone_2: (baseAmazonData.telefone_2 as string) || null,
            } as ClientData,
            registrations: mappedRegs as unknown as Registration[]
          })
        }
      }

      if (foundProfiles.length > 0) {
        setProfiles(foundProfiles)
        // Select first profile or match initialMatricula if present
        let selectedProfile = foundProfiles[0]
        if (initialMatricula) {
          const matchProfile = foundProfiles.find(p => 
            p.registrations.some(r => 
              r.matricula === initialMatricula || 
              r.numero_matricula === initialMatricula || 
              r.identificacao === initialMatricula ||
              (r.instituidores && r.instituidores.some(i => i.numero_matricula === initialMatricula))
            )
          )
          if (matchProfile) {
            selectedProfile = matchProfile
          }
        }
        setClient(selectedProfile.client)
        setClientType(selectedProfile.type)
        setRegistrations(selectedProfile.registrations)

        // Buscar telefones já selecionados/conversados na tabela kanban_fichas
        // Se estiver no modal EM ABORDAGEM, não pré-preenche para iniciar abordagem limpa e independente
        if (!isEmAbordagem) {
          try {
            let queryKf = supabase
              .from('kanban_fichas')
              .select('metadata, telefones_contatados, origem, telefone_empresa, operador_id, operador_nome')
              .or(`cliente_cpf.eq.${paddedCpf},cliente_cpf.eq.${digits}`)
              .order('updated_at', { ascending: false })

            const currentUserId = user?.id
            const currentUserName = perfil?.nome?.trim()
            if (currentUserId && currentUserName) {
              queryKf = queryKf.or(`operador_id.eq.${currentUserId},operador_nome.ilike.%${currentUserName}%`)
            } else if (currentUserId) {
              queryKf = queryKf.eq('operador_id', currentUserId)
            } else if (currentUserName) {
              queryKf = queryKf.ilike('operador_nome', `%${currentUserName}%`)
            }

            const { data: kfRecords } = await queryKf.limit(1)

            let kfRecord = kfRecords?.[0] as any
            if (!kfRecord) {
              const { data: fallbackRecords } = await supabase
                .from('kanban_fichas')
                .select('metadata, telefones_contatados, origem, telefone_empresa')
                .or(`cliente_cpf.eq.${paddedCpf},cliente_cpf.eq.${digits}`)
                .order('updated_at', { ascending: false })
                .limit(1)
              kfRecord = fallbackRecords?.[0] as any
            }
            if (Array.isArray(kfRecord?.telefones_contatados)) {
              setSelectedPhones(kfRecord.telefones_contatados)
            } else if (kfRecord?.metadata && Array.isArray((kfRecord.metadata as any).telefones_selecionados)) {
              setSelectedPhones((kfRecord.metadata as any).telefones_selecionados)
            } else {
              setSelectedPhones([])
            }

            if (kfRecord?.origem) {
              setClienteOrigem(kfRecord.origem)
            } else if (kfRecord?.metadata?.origem) {
              setClienteOrigem(kfRecord.metadata.origem)
            }
            if (kfRecord?.telefone_empresa) {
              setSelectedEmpresaPhone(kfRecord.telefone_empresa)
            } else if (kfRecord?.metadata?.telefone_empresa) {
              setSelectedEmpresaPhone(kfRecord.metadata.telefone_empresa)
            }
          } catch (err) {
            console.error("Erro ao carregar dados de kanban_fichas:", err)
          }
        } else {
          setSelectedPhones([])
          setConfirmedDisparoPhones([])
          setPendingConfirmPhone(null)
          setClienteOrigem("")
          setSelectedEmpresaPhone("")
        }

        setIsLoading(false)
        return
      }

      setError("Cliente não encontrado.")
    } catch (err: unknown) {
      console.error("Erro na busca:", err)
      setError("Ocorreu um erro ao buscar os dados.")
    } finally {
      setIsLoading(false)
    }
  }, [cpf, initialMatricula, isEmAbordagem, user?.id, perfil?.nome])

  useEffect(() => {
    if (isOpen && cpf) {
      fetchClientData()
    } else if (!isOpen) {
      // Clear data when closing
      setClient(null)
      setRegistrations([])
      setActiveRegIndex(0)
      setIsContractsCardExpanded(false)
      setSelectedPhones([])
      setConfirmedDisparoPhones([])
      setPendingConfirmPhone(null)
      setIsEditingTel1(false)
      setTel1Draft("")
      setPendingConfirmTel1Edit(null)
      setClienteOrigem("")
      setSelectedEmpresaPhone("")
      setSearchEmpresaPhone("")
      setIsEmpresaPhoneOpen(false)
      setIsOrigemOpen(false)
    }
  }, [isOpen, cpf, fetchClientData])

  useEffect(() => {
    if (isOpen && registrations.length > 0 && initialMatricula) {
      let targetIndex = -1;
      
      if (clientType === 'siape') {
        const tempAllRegs = registrations.flatMap(reg => {
          if (!reg.instituidores || reg.instituidores.length === 0) return [reg];
          return reg.instituidores.map(inst => ({ ...reg, ...inst }));
        });
        targetIndex = tempAllRegs.findIndex(r => r.numero_matricula === initialMatricula);
      } else {
        targetIndex = registrations.findIndex((r: Registration) => 
          r.matricula === initialMatricula || 
          r.identificacao === initialMatricula || 
          r.numero_matricula === initialMatricula
        );
      }

      if (targetIndex !== -1) {
        setActiveRegIndex(targetIndex);
      }
    }
  }, [isOpen, registrations, initialMatricula, clientType]);

  const maskCPF = (cpf: string) => {
    if (!cpf) return ""
    if (showSensitiveData) {
      return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    }
    return cpf.replace(/(\d{3})\d{6}(\d{2})/, "$1.***.***-$2")
  }

  const maskPhone = (phone: string) => {
    if (!phone) return "NÃO INFORMADO"
    const isOrigemDisparo = clienteOrigem === "DISPARO" || (client as any)?.origem === "DISPARO"
    if (showSensitiveData || (isEmAbordagem && isOrigemDisparo)) {
      const cleaned = phone.replace(/\D/g, "")
      if (cleaned.length === 11) {
        return cleaned.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")
      }
      if (cleaned.length === 10) {
        return cleaned.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3")
      }
      return phone
    }
    const cleaned = phone.replace(/\D/g, "")
    if (cleaned.length >= 8) {
      return cleaned.slice(0, -4) + "****"
    }
    return phone.replace(/\d{4}$/, "****")
  }

  const calculateAge = (birthDate: string) => {
    if (!birthDate) return null
    const birth = new Date(birthDate)
    const today = new Date()
    let age = today.getFullYear() - birth.getFullYear()
    const m = today.getMonth() - birth.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--
    }
    return age
  }

  const formatCurrency = (value: number | null) => {
    if (value === null || value === undefined || isNaN(value)) return "R$ 0,00"
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  const handlePhoneClick = (phone: string | null | undefined) => {
    if (!phone || phone === '0' || phone === 'NÃO INFORMADO') return;
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) return;
    const finalPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
    window.open(`https://wa.me/${finalPhone}`, '_blank');
  };

  const getUtilizadaStatus = (bruta: number | null, liquida: number | null) => {
    const b = bruta || 0;
    const l = liquida || 0;
    return Math.abs(l - b) > 0.01 ? "SIM" : "NÃO"
  }

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "NÃO INFORMADO"
    const [year, month, day] = dateStr.split('-')
    return `${day}/${month}/${year}`
  }

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyToClipboard = (text: string, label: string) => {
    if (!text || text === "NÃO INFORMADO") return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedField(label);
      toast.success(`${label} copiado!`);
      setTimeout(() => setCopiedField(null), 2000);
    }
  };

  const getConvenioParam = (type: ConvenioType | null) => {
    switch (type) {
      case 'siape': return 'FEDERAL'
      case 'governo_sp': return 'GOVERNO SP'
      case 'prefeitura_sp': return 'PREFEITURA SP'
      case 'governo_pi': return 'GOVERNO PI'
      case 'governo_ma': return 'GOVERNO MA'
      case 'governo_rr': return 'GOVERNO RR'
      case 'governo_rj': return 'GOVERNO RJ'
      case 'prefeitura_santo_andre': return 'PREFEITURA SANTO ANDRÉ'
      case 'prefeitura_contagem': return 'PREFEITURA CONTAGEM'
      case 'governo_mg': return 'GOVERNO MG'
      case 'governo_ms': return 'GOVERNO MS'
      case 'prefeitura_natal': return 'PREFEITURA NATAL'
      case 'prefeitura_porto_velho': return 'PREFEITURA PORTO VELHO'
      case 'governo_ba': return 'GOVERNO BA'
      case 'governo_am': return 'GOVERNO AM'
      case 'governo_ce': return 'GOVERNO CE'
      case 'governo_ro': return 'GOVERNO RO'
      case 'prefeitura_ponta_grossa': return 'PREFEITURA PONTA GROSSA'
      case 'prefeitura_foz_do_iguacu': return 'PREFEITURA FOZ DO IGUAÇU'
      case 'amazon_prev': return 'AMAZON PREV'
      default: return 'FEDERAL'
    }
  };

  const handleAbrirChamado = (activeRegistration?: Registration) => {
    if (!client) return
    const rawCpf = client.cpf || cpf || ""
    const formattedCpf = rawCpf.replace(/\D/g, "").replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    const resolvedConvenio = getConvenioParam(clientType)
    const reg = activeRegistration || allRegs[activeRegIndex] || ({} as Registration)
    const selectedOrigemValue = (clienteOrigem && clienteOrigem !== "KANBAN") ? clienteOrigem : ((client as any)?.origem || "")

    // Extração normalizada de margens conforme padrão do convênio / lotações
    const anyReg = (reg || {}) as Record<string, unknown>;
    let margemEmpDisp = 0;
    let margemRmcDisp = 0;
    let margemRccDisp = 0;

    if (clientType === "siape") {
      margemEmpDisp = Number(anyReg.margem_35 ?? anyReg.margem_disponivel ?? anyReg.margem_emprestimo) || 0;
      margemRmcDisp = Number(anyReg.liquida_5 ?? anyReg.margem_cartao_credito ?? anyReg.cartao_credito) || 0;
      margemRccDisp = Number(anyReg.beneficio_liquida_5 ?? anyReg.margem_cartao_beneficio ?? anyReg.cartao_beneficio) || 0;
    } else {
      const lotacoes = (
        anyReg.governo_sp_lotacoes || 
        anyReg.prefeitura_sp_lotacoes || 
        anyReg.governo_pi_lotacoes || 
        anyReg.governo_ma_lotacoes ||
        anyReg.prefeitura_natal_lotacoes ||
        anyReg.prefeitura_porto_velho_lotacoes ||
        (anyReg as any).lotacoes
      ) as Lotacao[] | undefined;

      if (Array.isArray(lotacoes) && lotacoes.length > 0) {
        const l = lotacoes[0];
        margemEmpDisp = Number(l.md_consignacoes ?? l.margem_disponivel_emprestimo ?? l.margem_disponivel ?? l.liquida_consignacoes ?? 0) || 0;
        margemRmcDisp = Number(l.md_cartao_credito ?? l.margem_cartao_consignado ?? l.liquida_cartao ?? 0) || 0;
        margemRccDisp = Number(l.md_cartao_beneficio ?? l.margem_cartao_beneficio ?? l.liquida_beneficio ?? 0) || 0;
      } else {
        margemEmpDisp = Number(anyReg.md_consignacoes ?? anyReg.margem_emprestimo ?? anyReg.margem_disponivel_emprestimo ?? anyReg.margem_liquida_emprestimo ?? anyReg.margem_disponivel ?? anyReg.margem_consignavel ?? anyReg.margem_35 ?? 0) || 0;
        margemRmcDisp = Number(anyReg.md_cartao_credito ?? anyReg.cartao_credito ?? anyReg.margem_cartao_credito ?? anyReg.margem_cartao_consignado ?? anyReg.margem_disponivel_cartao ?? anyReg.margem_cartao ?? anyReg.margem_rmc ?? anyReg.liquida_5 ?? 0) || 0;
        margemRccDisp = Number(anyReg.md_cartao_beneficio ?? anyReg.cartao_beneficio ?? anyReg.margem_beneficio ?? anyReg.margem_cartao_beneficio ?? anyReg.margem_rcc ?? anyReg.beneficio_liquida_5 ?? 0) || 0;
      }
    }

    if (margemEmpDisp === 0) {
      margemEmpDisp = Number(anyReg.md_consignacoes ?? anyReg.margem_emprestimo ?? anyReg.margem_disponivel_emprestimo ?? anyReg.margem_liquida_emprestimo ?? anyReg.margem_disponivel ?? anyReg.margem_consignavel ?? anyReg.margem_35 ?? (client as any)?.margem_consignavel ?? 0) || 0;
    }
    if (margemRmcDisp === 0) {
      margemRmcDisp = Number(anyReg.md_cartao_credito ?? anyReg.cartao_credito ?? anyReg.margem_cartao_credito ?? anyReg.margem_cartao_consignado ?? anyReg.margem_disponivel_cartao ?? anyReg.margem_cartao ?? anyReg.margem_rmc ?? anyReg.liquida_5 ?? 0) || 0;
    }
    if (margemRccDisp === 0) {
      margemRccDisp = Number(anyReg.md_cartao_beneficio ?? anyReg.cartao_beneficio ?? anyReg.margem_beneficio ?? anyReg.margem_cartao_beneficio ?? anyReg.margem_rcc ?? anyReg.beneficio_liquida_5 ?? 0) || 0;
    }

    if (clienteOrigem === "DISPARO" || selectedOrigemValue === "DISPARO") {
      if (!selectedPhones || selectedPhones.length === 0) {
        toast.error("É obrigatório marcar o telefone que está em contato com o lead para abrir o chamado.")
        return
      }
      if (isEmAbordagem) {
        const hasConfirmedPhone = selectedPhones.some(sp => isDisparoPhoneConfirmed(sp))
        if (!hasConfirmedPhone) {
          const phoneToConfirm =
            [client.telefone_1, client.telefone_2, client.telefone_3].find(p => p && isPhoneSelected(p)) ||
            selectedPhones[0]
          if (phoneToConfirm) setPendingConfirmPhone(phoneToConfirm)
          toast.error("Confirme se o telefone selecionado é mesmo o telefone em contato com o cliente.")
          return
        }
        if (!selectedEmpresaPhone || !selectedEmpresaPhone.trim()) {
          toast.error("É obrigatório selecionar o 'TELEFONE DA EMPRESA UTILIZADO' para abrir o chamado.")
          return
        }
      }
    }

    const initialData = {
      nome: client.nome || "NOME NÃO INFORMADO",
      cpf: formattedCpf,
      tel1: (client.telefone_1 || "").replace(/\D/g, ""),
      tel2: (client.telefone_2 || "").replace(/\D/g, ""),
      tel3: (client.telefone_3 || "").replace(/\D/g, ""),
      telefones_selecionados: selectedPhones,
      origem: selectedOrigemValue,
      telefone_empresa: selectedEmpresaPhone || "",
      margem: formatCurrency(margemEmpDisp),
      liquida5: formatCurrency(margemRmcDisp),
      beneficio5: formatCurrency(margemRccDisp),
      convenio: resolvedConvenio,
      matricula: String(reg.numero_matricula || reg.identificacao || reg.matricula || ""),
      from_kanban: "true"
    }

    if (showPipelineActionButtons || isEmAbordagem || isKanbanLeadModal || clienteOrigem === "DISPARO") {
      setChamadoModalData(initialData)
      setIsNovoChamadoModalOpen(true)
      return
    }

    const params = new URLSearchParams(initialData)
    onClose()
    router.push(`/chamados/novo?${params.toString()}`)
  };

  const handleDigitarProposta = (activeRegistration?: Registration) => {
    if (!client) return
    const resolvedConvenio = getConvenioParam(clientType)
    const reg = activeRegistration || allRegs[activeRegIndex] || ({} as Registration)

    const rawOrigem = (clienteOrigem && clienteOrigem !== "KANBAN" && clienteOrigem !== "SISTEMA")
      ? clienteOrigem
      : ((client as any)?.origem || "")
    const normalizedOrigem = rawOrigem && !["KANBAN", "SISTEMA"].includes(String(rawOrigem).trim().toUpperCase())
      ? String(rawOrigem).trim().toUpperCase()
      : ""

    const initialData = {
      nome: client.nome || "NOME NÃO INFORMADO",
      cpf: (client.cpf || cpf || "").replace(/\D/g, ""),
      nascimento: formatDate(client.data_nascimento),
      matricula: String(reg.numero_matricula || reg.identificacao || reg.matricula || ""),
      tel1: (client.telefone_1 || "").replace(/\D/g, ""),
      tel2: (client.telefone_2 || "").replace(/\D/g, ""),
      tel3: (client.telefone_3 || "").replace(/\D/g, ""),
      origem: normalizedOrigem,
      convenio: resolvedConvenio
    }

    if (showPipelineActionButtons) {
      setPropostaModalData(initialData)
      setIsNovaPropostaModalOpen(true)
      return
    }

    const params = new URLSearchParams(initialData)
    onClose()
    router.push(`/propostas/nova?${params.toString()}`)
  };

  const getConvenioName = (type: ConvenioType | string | null | undefined) => {
    switch (type) {
      case "siape": return "SIAPE (Federal)";
      case "governo_sp": return "Governo de SP";
      case "prefeitura_sp": return "Prefeitura de SP";
      case "governo_pi": return "Governo do Piauí";
      case "governo_ma": return "Governo do Maranhão";
      case "governo_rr": return "Governo de Roraima";
      case "governo_rj": return "Governo do Rio de Janeiro";
      case "prefeitura_santo_andre": return "Prefeitura de Santo André";
      case "prefeitura_contagem": return "Prefeitura de Contagem";
      case "governo_mg": return "Governo de Minas Gerais";
      case "prefeitura_natal": return "Prefeitura de Natal";
      case "prefeitura_porto_velho": return "Prefeitura de Porto Velho";
      case "governo_ba": return "Governo da Bahia";
      case "governo_am": return "Governo do Amazonas";
      case "governo_ce": return "Governo do Ceará";
      case "governo_ro": return "Governo de Rondônia";
      case "prefeitura_ponta_grossa": return "Prefeitura de Ponta Grossa";
      case "prefeitura_foz_do_iguacu": return "Prefeitura de Foz do Iguaçu";
      case "amazon_prev": return "Amazon Prev";
      default: return String(type || "CONVÊNIO").toUpperCase();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="w-full max-w-[95vw] lg:max-w-6xl h-[92vh] max-h-[92vh] overflow-hidden p-0 border border-slate-200 bg-[#FBFBFB] rounded-2xl shadow-2xl flex flex-col">
        <DialogTitle className="sr-only">{modalTitle}</DialogTitle>

        {/* Modal Top Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
            <div>
              <h2 className="text-[15px] font-bold text-slate-900 tracking-tight">{modalTitle}</h2>
              {isEmAbordagem && modalTitle === "EM ABORDAGEM" && (
                <p className="text-[12px] font-medium text-slate-500 mt-0.5">
                  Realize o primeiro contato com o lead
                </p>
              )}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {isLoading ? (
          <div className="p-20 flex flex-col items-center justify-center gap-4 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
              Localizando dados do cliente...
            </p>
          </div>
        ) : error ? (
          <div className="p-16 text-center space-y-4">
            <p className="text-red-500 font-bold uppercase text-xs tracking-widest">{error}</p>
            <Button variant="outline" onClick={onClose}>Fechar</Button>
          </div>
        ) : client && (() => {
          const activeReg = allRegs[activeRegIndex] || allRegs[0];
          const isGovernoAm = clientType === 'governo_am' || 
            Boolean(
              (client as any)?.convenio && 
              String((client as any).convenio).toLowerCase().includes("amazonas")
            ) ||
            Boolean(
              (activeReg as any)?.orgao && 
              String((activeReg as any).orgao).toLowerCase().includes("amazonas")
            );

          // Extração normalizada de margens conforme padrão do sistema
          const anyReg = (activeReg || {}) as Record<string, unknown>;
          let margemEmpDisp = 0;
          let margemEmpBruta = 0;
          let margemRmcDisp = 0;
          let margemRmcBruta = 0;
          let margemRccDisp = 0;
          let margemRccBruta = 0;
          let saldo70Val: number | null = null;

          if (clientType === "siape") {
            margemEmpDisp = Number(anyReg.margem_35 ?? anyReg.margem_disponivel) || 0;
            margemEmpBruta = margemEmpDisp + (Number(anyReg.margem_utilizada) || 0);
            saldo70Val = anyReg.saldo_70 !== undefined && anyReg.saldo_70 !== null ? Number(anyReg.saldo_70) : null;
            margemRmcDisp = Number(anyReg.liquida_5 ?? anyReg.margem_cartao_credito) || 0;
            margemRmcBruta = Number(anyReg.bruta_5 ?? anyReg.margem_cartao_credito) || margemRmcDisp;
            margemRccDisp = Number(anyReg.beneficio_liquida_5 ?? anyReg.margem_cartao_beneficio) || 0;
            margemRccBruta = Number(anyReg.beneficio_bruta_5 ?? anyReg.margem_cartao_beneficio) || margemRccDisp;
          } else {
            const lotacoes = (anyReg.governo_sp_lotacoes || anyReg.prefeitura_sp_lotacoes || anyReg.governo_pi_lotacoes || anyReg.governo_ma_lotacoes) as Lotacao[] | undefined;
            if (Array.isArray(lotacoes) && lotacoes.length > 0) {
              const l = lotacoes[0];
              margemEmpDisp = Number(l.md_consignacoes ?? l.margem_disponivel_emprestimo ?? l.margem_disponivel ?? 0);
              margemEmpBruta = Number(l.mb_consignacoes ?? l.margem_emprestimo_consignado ?? l.margem_bruta ?? margemEmpDisp);
              margemRmcDisp = Number(l.md_cartao_credito ?? l.margem_cartao_consignado ?? 0);
              margemRmcBruta = Number(l.mb_cartao_credito ?? l.margem_cartao_consignado ?? margemRmcDisp);
              margemRccDisp = Number(l.md_cartao_beneficio ?? l.margem_cartao_beneficio ?? 0);
              margemRccBruta = Number(l.mb_cartao_beneficio ?? l.margem_cartao_beneficio ?? margemRccDisp);
            } else {
              saldo70Val = anyReg.saldo_70 !== undefined && anyReg.saldo_70 !== null 
                ? Number(anyReg.saldo_70) 
                : (anyReg.margem_70 !== undefined && anyReg.margem_70 !== null ? Number(anyReg.margem_70) : null);
              margemEmpDisp = Number(anyReg.margem_emprestimo ?? anyReg.margem_disponivel_emprestimo ?? anyReg.margem_liquida_emprestimo ?? anyReg.margem_disponivel ?? anyReg.margem_consignavel ?? anyReg.margem_35 ?? 0);
              margemEmpBruta = Number(anyReg.margem_bruta_emprestimo ?? anyReg.margem_bruta ?? anyReg.margem_total ?? margemEmpDisp);
              margemRmcDisp = Number(anyReg.cartao_credito ?? anyReg.margem_cartao_credito ?? anyReg.margem_cartao_consignado ?? anyReg.margem_cartao ?? anyReg.margem_rmc ?? anyReg.liquida_5 ?? 0);
              margemRmcBruta = Number(anyReg.cartao_credito ?? anyReg.margem_cartao_credito ?? anyReg.margem_bruta_cartao ?? anyReg.bruta_5 ?? margemRmcDisp);
              margemRccDisp = Number(anyReg.cartao_beneficio ?? anyReg.margem_beneficio ?? anyReg.margem_cartao_beneficio ?? anyReg.margem_rcc ?? anyReg.beneficio_liquida_5 ?? 0);
              margemRccBruta = Number(anyReg.cartao_beneficio ?? anyReg.margem_beneficio ?? anyReg.margem_cartao_beneficio ?? anyReg.margem_bruta_beneficio ?? anyReg.beneficio_bruta_5 ?? margemRccDisp);
            }
          }

          // Extração e deduplicação de contratos
          const rawContractsList: Contract[] = [];
          if (activeReg) {
            if (Array.isArray(activeReg.itens_credito)) {
              rawContractsList.push(...activeReg.itens_credito);
            }
            if (Array.isArray(activeReg.instituidores)) {
              for (const inst of activeReg.instituidores) {
                if (Array.isArray(inst.itens_credito)) {
                  rawContractsList.push(...inst.itens_credito);
                }
              }
            }
          }

          const seenContracts = new Set<string>();
          const deduplicatedContracts: Contract[] = [];
          for (const c of rawContractsList) {
            const key = `${c.numero_do_contrato || ""}_${c.banco || ""}_${c.parcela || 0}`;
            if (!seenContracts.has(key)) {
              seenContracts.add(key);
              deduplicatedContracts.push(c);
            }
          }

          const loanContracts = deduplicatedContracts.filter(c => getContractTypeInfo(c.tipo).category === "EMPRESTIMO");
          const consignadoCards = deduplicatedContracts.filter(c => getContractTypeInfo(c.tipo).category === "CARTAO_CONSIGNADO");
          const beneficioCards = deduplicatedContracts.filter(c => getContractTypeInfo(c.tipo).category === "CARTAO_BENEFICIO");

          return (
            <>
              {/* Conteúdo rolável idêntico à Página do Cliente */}
              <div className={cn(
                "flex-1 overflow-y-auto space-y-6 bg-[#FBFBFB] px-4 sm:px-6 lg:px-8 pb-4 sm:pb-6 lg:pb-8",
                isEmAbordagem ? "pt-2 sm:pt-3 lg:pt-4" : "pt-4 sm:pt-6 lg:pt-8"
              )}>
                {/* Convênios Vinculados */}
                {profiles.length > 1 && (
                  <div className="flex flex-col gap-2.5 bg-[#FAF9F6]/50 border border-slate-200/60 p-4 rounded-xl shadow-[0_2px_8px_-3px_rgba(0,0,0,0.05)]">
                    <p className="text-[10px] font-black uppercase tracking-widest text-[#171717]/40">
                      Convênios Vinculados a este CPF ({profiles.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {profiles.map((p) => {
                        const isActive = clientType === p.type;
                        const convenioDisplayName = 
                          p.type === 'siape' ? 'SIAPE' :
                          p.type === 'governo_sp' ? 'GOVERNO SP' :
                          p.type === 'prefeitura_sp' ? 'PREFEITURA SP' :
                          p.type === 'governo_pi' ? 'GOVERNO PIAUÍ' :
                          p.type === 'governo_ma' ? 'GOVERNO MARANHÃO' :
                          p.type === 'governo_rr' ? 'GOVERNO RORAIMA' :
                          p.type === 'governo_rj' ? 'GOVERNO RIO DE JANEIRO' :
                          p.type === 'prefeitura_santo_andre' ? 'PREFEITURA SANTO ANDRÉ' :
                          p.type === 'prefeitura_contagem' ? 'PREFEITURA CONTAGEM' :
                          p.type === 'governo_mg' ? 'GOVERNO MINAS GERAIS' : 
                          p.type === 'governo_ms' ? 'GOVERNO MATO GROSSO DO SUL' : 
                          p.type === 'prefeitura_natal' ? 'PREFEITURA DE NATAL' :
                          p.type === 'prefeitura_porto_velho' ? 'PREFEITURA DE PORTO VELHO' :
                          p.type === 'governo_ba' ? 'GOVERNO BAHIA' :
                          p.type === 'governo_am' ? 'GOVERNO AMAZONAS' :
                          p.type === 'governo_ce' ? 'GOVERNO CEARÁ' :
                          p.type === 'governo_ro' ? 'GOVERNO RONDÔNIA' :
                          p.type === 'prefeitura_ponta_grossa' ? 'PREFEITURA PONTA GROSSA' :
                          p.type === 'prefeitura_foz_do_iguacu' ? 'PREFEITURA FOZ DO IGUAÇU' :
                          p.type === 'amazon_prev' ? 'AMAZON PREV' : String(p.type).toUpperCase();

                        return (
                          <button
                            key={`profile-tab-${p.type}`}
                            type="button"
                            onClick={() => {
                              setClient(p.client);
                              setClientType(p.type);
                              setRegistrations(p.registrations);
                              setActiveRegIndex(0);
                              setIsEditingTel1(false);
                              setPendingConfirmTel1Edit(null);
                            }}
                            className={cn(
                              "px-4 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all border cursor-pointer",
                              isActive 
                                ? "bg-[#171717] text-white border-[#171717] shadow-sm font-black scale-102" 
                                : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                            )}
                          >
                            {convenioDisplayName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Dados Pessoais */}
                <Card className="card-shadow border border-slate-200">
                  <CardContent className="p-8 space-y-10">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                        <h3 className="text-[16px] font-bold text-slate-900">Dados Pessoais</h3>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setShowSensitiveData(!showSensitiveData)}
                        className="text-slate-500 hover:text-slate-700 transition-colors p-2 hover:bg-slate-100 rounded-full cursor-pointer"
                      >
                        {showSensitiveData ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                      </button>
                    </div>

                    {(client.ultima_atualizacao_lote_em || client.ultima_atualizacao_lote_tipo) && (() => {
                      const tipo = client.ultima_atualizacao_lote_tipo;
                      const info = tipo === 'NOVO_CLIENTE'
                        ? { label: 'Cliente novo (nova margem)', className: 'bg-emerald-50 border-emerald-200 text-emerald-800' }
                        : tipo === 'MARGEM_TELEFONE'
                        ? { label: 'Margem e Telefone atualizados', className: 'bg-blue-50 border-blue-200 text-blue-800' }
                        : tipo === 'MARGEM'
                        ? { label: 'Margem atualizada', className: 'bg-indigo-50 border-indigo-200 text-indigo-800' }
                        : tipo === 'TELEFONE'
                        ? { label: 'Telefone atualizado', className: 'bg-amber-50 border-amber-200 text-amber-800' }
                        : null;
                      const parsedDate = client.ultima_atualizacao_lote_em ? new Date(client.ultima_atualizacao_lote_em) : null;
                      const formattedDate = parsedDate && !isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                        : null;
                      if (!info && !formattedDate) return null;
                      return (
                        <div className={cn("flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium !-mt-5", info?.className || "bg-slate-50 border-slate-200 text-slate-700")}>
                          <div className="flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Última atualização em lote{formattedDate ? `: ${formattedDate}` : ''}
                            </span>
                          </div>
                          {info && (
                            <span className="font-bold uppercase tracking-wide text-[11px]">
                              {info.label}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-y-10 gap-x-12">
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome</p>
                        <p 
                          onClick={() => copyToClipboard(client.nome || "", "Nome")}
                          title="Clique para copiar o Nome"
                          className="text-[13px] font-bold text-slate-900 uppercase cursor-pointer hover:text-blue-600 transition-colors inline-flex items-center gap-1.5"
                        >
                          <span>{client.nome || "NÃO INFORMADO"}</span>
                          {client.nome && copiedField === "Nome" && (
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          )}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">CPF</p>
                        <p 
                          onClick={() => copyToClipboard(client.cpf || "", "CPF")}
                          title="Clique para copiar o CPF"
                          className="text-[13px] font-bold text-slate-900 cursor-pointer hover:text-blue-600 transition-colors inline-flex items-center gap-1.5"
                        >
                          <span>{maskCPF(client.cpf)}</span>
                          {client.cpf && copiedField === "CPF" && (
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          )}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                          {clientType === 'prefeitura_ponta_grossa' ? 'Idade' : 'Data de Nascimento'}
                        </p>
                        <div className="flex flex-col gap-0.5">
                          {clientType === 'prefeitura_ponta_grossa' ? (
                            <p className="text-[13px] font-bold text-slate-900">
                              {client.idade !== null && client.idade !== undefined
                                ? `${client.idade} ANOS`
                                : "NÃO INFORMADO"}
                            </p>
                          ) : (
                            <>
                              <p className="text-[13px] font-bold text-slate-900">{formatDate(client.data_nascimento)}</p>
                              {client.data_nascimento && (
                                <p className="text-[10px] font-bold text-slate-400 uppercase">{calculateAge(client.data_nascimento)} Anos</p>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* Card de orientação: Diga a origem do cliente (exclusivo para EM ABORDAGEM) */}
                      {isEmAbordagem && (
                        <div className="col-span-full -mb-4 bg-amber-50/90 border border-amber-200/90 rounded-lg p-3 flex items-center gap-2.5 text-amber-900 shadow-xs">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <p className="text-xs font-semibold text-amber-900 leading-none">
                            Diga a origem do cliente.
                          </p>
                        </div>
                      )}

                      {/* Campo Origem do Cliente (exclusivo para o modal EM ABORDAGEM ao buscar por CPF ou Telefone no Kanban) */}
                      {isEmAbordagem && (
                        <div ref={origemRef} className="col-span-full max-w-sm space-y-1.5 -mb-2">
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                            Origem do Cliente
                          </p>

                          {/* Caixa seletora com mesmo estilo do Telefone da Empresa Utilizado */}
                          <div
                            onClick={() => setIsOrigemOpen(prev => !prev)}
                            className="w-full h-[36px] px-3 rounded-lg border border-slate-200 bg-[#E8E8E8] text-[12px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all cursor-pointer flex items-center justify-between shadow-2xs select-none"
                          >
                            <span className={clienteOrigem ? "text-slate-800 font-semibold" : "text-slate-500 font-normal"}>
                              {clienteOrigem || "Selecione"}
                            </span>
                            <ChevronDown className={cn("w-4 h-4 text-slate-500 transition-transform", isOrigemOpen && "rotate-180")} />
                          </div>

                          {/* Dropdown de opções de Origem */}
                          {isOrigemOpen && (
                            <div className="w-full mt-1.5 bg-white border border-slate-200 rounded-lg shadow-sm p-1.5 space-y-0.5 animate-in fade-in duration-100">
                              <button
                                type="button"
                                onClick={() => {
                                  setClienteOrigem("")
                                  setIsOrigemOpen(false)
                                }}
                                className={cn(
                                  "w-full text-left px-2.5 py-1.5 text-[12px] rounded-md transition-colors flex items-center justify-between cursor-pointer",
                                  !clienteOrigem ? "bg-slate-100 text-slate-900 font-bold" : "text-slate-600 hover:bg-slate-50"
                                )}
                              >
                                <span>Selecione</span>
                              </button>
                              {["DISPARO", "TRÁFEGO", "INDICAÇÃO", "CLIENTE DA CASA", "3C - DISCADOR", "LISTA MANUAL", "IA - 3C"].map((origemOption) => (
                                <button
                                  key={origemOption}
                                  type="button"
                                  onClick={() => {
                                    setClienteOrigem(origemOption)
                                    setIsOrigemOpen(false)
                                    if (origemOption === "DISPARO") {
                                      setConfirmedDisparoPhones([])
                                      if (selectedPhones.length > 0) {
                                        const firstPhone =
                                          [client?.telefone_1, client?.telefone_2, client?.telefone_3].find(p => p && isPhoneSelected(p)) ||
                                          selectedPhones[0]
                                        if (firstPhone) setPendingConfirmPhone(firstPhone)
                                      }
                                    }
                                  }}
                                  className={cn(
                                    "w-full text-left px-2.5 py-1.5 text-[12px] rounded-md transition-colors flex items-center justify-between cursor-pointer",
                                    clienteOrigem === origemOption ? "bg-blue-50 text-blue-700 font-bold" : "text-slate-800 hover:bg-slate-50 font-semibold"
                                  )}
                                >
                                  <span>{origemOption}</span>
                                  {clienteOrigem === origemOption && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Card ambar de orientação para marcação dos telefones (exclusivo para o Kanban / Informações sobre o Lead) */}
                      {isKanbanLeadModal && !hidePhoneSelectionBanner && (
                        <div className="col-span-full -mb-4 bg-amber-50/90 border border-amber-200/90 rounded-lg p-3 flex items-center gap-2.5 text-amber-900 shadow-xs">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <p className="text-xs font-semibold text-amber-900 leading-none">
                            Marque o(s) telefone(s) que conseguiu contato com o cliente.
                          </p>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone 1</p>
                        {isEditingTel1 ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="tel"
                              value={tel1Draft}
                              onChange={(e) => setTel1Draft(formatPhoneInput(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault()
                                  handleRequestConfirmTel1()
                                } else if (e.key === "Escape") {
                                  e.preventDefault()
                                  setIsEditingTel1(false)
                                }
                              }}
                              placeholder="(00) 00000-0000"
                              maxLength={15}
                              autoFocus
                              disabled={isSavingTel1}
                              className="w-[138px] h-7 px-2 text-[12px] font-bold rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                            />
                            <button
                              type="button"
                              onClick={handleRequestConfirmTel1}
                              disabled={isSavingTel1}
                              className="h-7 w-7 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                              title="Salvar Telefone 1"
                              aria-label="Salvar Telefone 1"
                            >
                              {isSavingTel1 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsEditingTel1(false)}
                              disabled={isSavingTel1}
                              className="h-7 w-7 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                              title="Cancelar edição"
                              aria-label="Cancelar edição"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            {isKanbanLeadModal && client.telefone_1 && client.telefone_1 !== '0' && client.telefone_1 !== 'NÃO INFORMADO' && (
                              <input
                                type="checkbox"
                                checked={isPhoneSelected(client.telefone_1)}
                                onChange={(e) => handleToggleSelectedPhone(client.telefone_1, e.target.checked)}
                                className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer accent-sky-600 shrink-0"
                                title="Marcar como telefone em que conseguiu conversar com o cliente"
                              />
                            )}
                            <p 
                              className={cn(
                                "text-[13px] font-bold text-slate-900",
                                client.telefone_1 && client.telefone_1 !== '0' && client.telefone_1 !== 'NÃO INFORMADO' && "cursor-pointer hover:text-emerald-600 transition-colors"
                              )}
                              onClick={() => handlePhoneClick(client.telefone_1)}
                            >
                              {maskPhone(client.telefone_1)}
                            </p>
                            {client.telefone_1 && client.telefone_1 !== '0' && client.telefone_1 !== 'NÃO INFORMADO' && (
                              <MessageCircle className="w-3.5 h-3.5 text-[#25D366] fill-[#25D366]/10 shrink-0" />
                            )}
                            <button
                              type="button"
                              onClick={handleStartEditTel1}
                              className="p-0.5 rounded text-slate-400 hover:text-sky-600 hover:bg-sky-50 transition-colors cursor-pointer shrink-0"
                              title="Editar Telefone 1"
                              aria-label="Editar Telefone 1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone 2</p>
                        <div className="flex items-center gap-2">
                          {isKanbanLeadModal && client.telefone_2 && client.telefone_2 !== '0' && client.telefone_2 !== 'NÃO INFORMADO' && (
                            <input
                              type="checkbox"
                              checked={isPhoneSelected(client.telefone_2)}
                              onChange={(e) => handleToggleSelectedPhone(client.telefone_2, e.target.checked)}
                              className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer accent-sky-600 shrink-0"
                              title="Marcar como telefone em que conseguiu conversar com o cliente"
                            />
                          )}
                          <p 
                            className={cn(
                              "text-[13px] font-bold text-slate-900",
                              client.telefone_2 && client.telefone_2 !== '0' && client.telefone_2 !== 'NÃO INFORMADO' && "cursor-pointer hover:text-emerald-600 transition-colors"
                            )}
                            onClick={() => handlePhoneClick(client.telefone_2)}
                          >
                            {maskPhone(client.telefone_2)}
                          </p>
                          {client.telefone_2 && client.telefone_2 !== '0' && client.telefone_2 !== 'NÃO INFORMADO' && (
                            <MessageCircle className="w-3.5 h-3.5 text-[#25D366] fill-[#25D366]/10 shrink-0" />
                          )}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone 3</p>
                        <div className="flex items-center gap-2">
                          {isKanbanLeadModal && client.telefone_3 && client.telefone_3 !== '0' && client.telefone_3 !== 'NÃO INFORMADO' && (
                            <input
                              type="checkbox"
                              checked={isPhoneSelected(client.telefone_3)}
                              onChange={(e) => handleToggleSelectedPhone(client.telefone_3, e.target.checked)}
                              className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer accent-sky-600 shrink-0"
                              title="Marcar como telefone em que conseguiu conversar com o cliente"
                            />
                          )}
                          <p 
                            className={cn(
                              "text-[13px] font-bold text-slate-900",
                              client.telefone_3 && client.telefone_3 !== '0' && client.telefone_3 !== 'NÃO INFORMADO' && "cursor-pointer hover:text-emerald-600 transition-colors"
                            )}
                            onClick={() => handlePhoneClick(client.telefone_3)}
                          >
                            {maskPhone(client.telefone_3)}
                          </p>
                          {client.telefone_3 && client.telefone_3 !== '0' && client.telefone_3 !== 'NÃO INFORMADO' && (
                            <MessageCircle className="w-3.5 h-3.5 text-[#25D366] fill-[#25D366]/10 shrink-0" />
                          )}
                        </div>
                      </div>

                      {/* Card de orientação: Selecione o telefone da Acerto Fácil que você usou (exclusivo para EM ABORDAGEM) */}
                      {isEmAbordagem && (
                        <div className="col-span-full -mb-4 bg-amber-50/90 border border-amber-200/90 rounded-lg p-3 flex items-center gap-2.5 text-amber-900 shadow-xs">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <p className="text-xs font-semibold text-amber-900 leading-none">
                            Selecione o telefone da Acerto Fácil que você usou
                          </p>
                        </div>
                      )}

                      {/* Campo TELEFONE DA EMPRESA UTILIZADO (exclusivo para EM ABORDAGEM) */}
                      {isEmAbordagem && (
                        <div ref={empresaPhoneRef} className="col-span-full max-w-sm space-y-1.5 -mb-2">
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                            Telefone da Empresa Utilizado
                            {clienteOrigem === "DISPARO" && (
                              <span className="text-rose-500 ml-1">*</span>
                            )}
                          </p>

                          {/* Caixa seletora igual à de Origem do Cliente */}
                          <div
                            onClick={() => setIsEmpresaPhoneOpen(prev => !prev)}
                            className={cn(
                              "w-full h-[36px] px-3 rounded-lg border bg-[#E8E8E8] text-[12px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all cursor-pointer flex items-center justify-between shadow-2xs select-none",
                              clienteOrigem === "DISPARO" && !selectedEmpresaPhone ? "border-amber-400" : "border-slate-200"
                            )}
                          >
                            <span className={selectedEmpresaPhone ? "text-slate-800 font-semibold" : "text-slate-500 font-normal"}>
                              {selectedEmpresaPhone || "Selecione"}
                            </span>
                            <ChevronDown className={cn("w-4 h-4 text-slate-500 transition-transform", isEmpresaPhoneOpen && "rotate-180")} />
                          </div>

                          {/* Dropdown com Campo de Busca e Opções visíveis com rolagem */}
                          {isEmpresaPhoneOpen && (
                            <div className="w-full mt-1.5 bg-white border border-slate-200 rounded-lg shadow-sm p-2 space-y-2 animate-in fade-in duration-100">
                              {/* Campo de Busca por número pelos 4 últimos dígitos */}
                              <div className="relative">
                                <input
                                  type="text"
                                  value={searchEmpresaPhone}
                                  onChange={(e) => setSearchEmpresaPhone(e.target.value)}
                                  placeholder="Buscar por 4 dígitos ou número..."
                                  autoFocus
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-full h-8 px-2.5 text-[12px] font-medium rounded-md border border-slate-200 bg-slate-50 placeholder:text-slate-400 text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20"
                                />
                              </div>

                              {/* Lista de Opções: mostra pelo menos 3 e barra de rolagem para os demais */}
                              <div className="max-h-[120px] overflow-y-auto space-y-0.5 divide-y divide-slate-100 pr-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedEmpresaPhone("")
                                    setIsEmpresaPhoneOpen(false)
                                  }}
                                  className={cn(
                                    "w-full text-left px-2.5 py-1.5 text-[12px] rounded-md transition-colors flex items-center justify-between cursor-pointer",
                                    !selectedEmpresaPhone ? "bg-slate-100 text-slate-900 font-bold" : "text-slate-600 hover:bg-slate-50"
                                  )}
                                >
                                  <span>Selecione</span>
                                </button>
                                {(() => {
                                  const term = searchEmpresaPhone.trim().toLowerCase()
                                  const cleanSearch = searchEmpresaPhone.replace(/\D/g, "")
                                  const activePhones = empresaPhonesList.filter(t => t.ativo !== false)
                                  const filteredList = activePhones.filter(tel => {
                                    if (!term) return true
                                    const cleanPhone = tel.numero.replace(/\D/g, "")
                                    const matchDigits = cleanSearch.length > 0 && (
                                      cleanPhone.endsWith(cleanSearch) || 
                                      cleanPhone.includes(cleanSearch)
                                    )
                                    const matchText = tel.numero.toLowerCase().includes(term) ||
                                      Boolean(tel.descricao && tel.descricao.toLowerCase().includes(term))
                                    return matchDigits || matchText
                                  })

                                  if (filteredList.length === 0) {
                                    return (
                                      <p className="text-[11px] text-slate-400 italic px-2.5 py-2 text-center">Nenhum telefone encontrado</p>
                                    )
                                  }

                                  return filteredList.map(tel => {
                                    const isSelected = selectedEmpresaPhone === tel.numero
                                    return (
                                      <button
                                        key={tel.id}
                                        type="button"
                                        onClick={() => {
                                          setSelectedEmpresaPhone(tel.numero)
                                          setIsEmpresaPhoneOpen(false)
                                        }}
                                        className={cn(
                                          "w-full text-left px-2.5 py-2 text-[12px] rounded-md transition-colors flex items-center justify-between cursor-pointer",
                                          isSelected ? "bg-blue-50 text-blue-700 font-bold" : "text-slate-800 hover:bg-slate-50 font-semibold"
                                        )}
                                      >
                                        <div className="flex items-center gap-2 truncate">
                                          <span>{tel.numero}</span>
                                        </div>
                                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                                      </button>
                                    )
                                  })
                                })()}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Matrículas / Benefícios Section */}
                {allRegs.length > 0 && (() => {
                  return (
                    <div className="space-y-0">
                      {/* Tabs Navigation */}
                      {(allRegs.length > 1 || isGovernoAm) && (
                        <div className="flex flex-wrap gap-1 px-4 sm:px-8">
                          {allRegs.map((reg, idx) => (
                            <button
                              key={`tab-${reg.id || idx}-${idx}`}
                              onClick={() => setActiveRegIndex(idx)}
                              className={cn(
                                "px-6 py-3 text-[10px] font-bold uppercase tracking-widest transition-all rounded-t-2xl border-x border-t relative z-10 -mb-[1px] cursor-pointer",
                                activeRegIndex === idx 
                                  ? "bg-white border-slate-200 text-slate-900 shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.05)] font-black" 
                                  : "bg-slate-50 border-transparent text-slate-400 hover:bg-slate-100"
                              )}
                            >
                              <div className="flex flex-col items-center">
                                <span>{isGovernoAm ? `MATRÍCULA ${reg.matricula || reg.numero_matricula || reg.identificacao || idx + 1}` : `Matrícula ${reg.numero_matricula || reg.identificacao || reg.matricula || idx + 1}`}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Active Content Card */}
                      {activeReg && (
                        <Card className={cn("card-shadow border border-slate-200 animate-in fade-in duration-300", (allRegs.length > 1 || isGovernoAm) && "rounded-tl-none")}>
                          {isEmAbordagem && (
                            <div
                              onClick={() => setIsContractsCardExpanded(!isContractsCardExpanded)}
                              className="flex items-center justify-between p-4 sm:p-6 cursor-pointer hover:bg-slate-50/80 transition-colors select-none"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                                <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">
                                  Informações da Matrícula, Contratos e Cartões
                                </h3>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsContractsCardExpanded(!isContractsCardExpanded);
                                }}
                                aria-label={isContractsCardExpanded ? "Recolher informações" : "Expandir informações"}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                              >
                                <ChevronDown className={cn("w-5 h-5 transition-transform duration-200", isContractsCardExpanded && "rotate-180")} />
                              </button>
                            </div>
                          )}

                          {(!isEmAbordagem || isContractsCardExpanded) && (
                            <CardContent className={cn(
                              "p-4 sm:p-8 space-y-10 sm:space-y-12",
                              isEmAbordagem && "border-t border-slate-100 pt-6 sm:pt-8"
                            )}>
                              {isGovernoAm ? (
                                <div className="space-y-10 sm:space-y-12">
                                  {/* Informações da Matrícula (GOVERNO DO AMAZONAS) */}
                                  <div className="space-y-8 sm:space-y-10">
                                    <div className="flex items-center gap-3">
                                      <div className="w-1 h-5 bg-emerald-600 rounded-full"></div>
                                      <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">
                                        Informações da Matrícula (GOVERNO DO AMAZONAS)
                                      </h3>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-8 sm:gap-y-10 gap-x-6 sm:gap-x-12">
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                        <p className="text-[13px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "NÃO INFORMADA"}</p>
                                      </div>
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                        <p className="text-[13px] font-bold text-slate-900 uppercase">{(activeReg as any).orgao || "GOVERNO DO AMAZONAS"}</p>
                                      </div>
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Secretaria / Cargo</p>
                                        <p className="text-[13px] font-bold text-slate-900 uppercase">
                                          {(((activeReg as any).secretaria as string) || "N/I") + " / " + (((activeReg as any).cargo as string) || "N/I")}
                                        </p>
                                      </div>
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Situação / Vínculo</p>
                                        <p className="text-[13px] font-bold text-slate-900 uppercase">
                                          {(((activeReg as any).situacao as string) || "N/I") + " / " + (((activeReg as any).tipo_servidor as string) || "N/I")}
                                        </p>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Margens Disponíveis */}
                                  <div className="space-y-8 sm:space-y-10">
                                    <div className="flex items-center gap-3">
                                      <div className="w-1 h-5 bg-emerald-600 rounded-full"></div>
                                      <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Margens Disponíveis</h3>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                                      {/* Margem Consignável */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_consignavel) || 0;
                                        const isPositive = val > 0;
                                        return (
                                          <div className={cn(
                                            "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] transition-colors duration-200",
                                            isPositive ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                          )}>
                                            <div>
                                              <p className={cn(
                                                "text-[9px] font-bold uppercase tracking-widest",
                                                isPositive ? "text-emerald-700/60" : "text-red-700/60"
                                              )}>
                                                Margem Consignável
                                              </p>
                                              <p className={cn(
                                                "text-lg font-black tracking-tight leading-none mt-1",
                                                isPositive ? "text-emerald-950" : "text-red-950"
                                              )}>
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                            <div className="flex items-center gap-1.5 mt-2">
                                              <div className={cn("w-1.5 h-1.5 rounded-full", isPositive ? "bg-emerald-500" : "bg-red-500")}></div>
                                              <span className={cn(
                                                "text-[9px] font-bold uppercase tracking-widest",
                                                isPositive ? "text-emerald-600" : "text-red-600"
                                              )}>
                                                {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {/* Margem Cartão */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_cartao) || 0;
                                        const isPositive = val > 0;
                                        return (
                                          <div className={cn(
                                            "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] transition-colors duration-200",
                                            isPositive ? "bg-emerald-100/50 border-emerald-200" : "bg-slate-50 border-slate-200"
                                          )}>
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                                Margem Cartão (RMC)
                                              </p>
                                              <p className="text-lg font-black text-slate-900 tracking-tight leading-none mt-1">
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {/* Margem Cartão Benefício */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_cartao_beneficio) || 0;
                                        const isPositive = val > 0;
                                        return (
                                          <div className={cn(
                                            "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] transition-colors duration-200",
                                            isPositive ? "bg-emerald-100/50 border-emerald-200" : "bg-slate-50 border-slate-200"
                                          )}>
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                                Margem Cartão Benefício (RCC)
                                              </p>
                                              <p className="text-lg font-black text-slate-900 tracking-tight leading-none mt-1">
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {/* Margem Cartão Benefício Saque */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_cartao_beneficio_saque) || 0;
                                        const isPositive = val > 0;
                                        return (
                                          <div className={cn(
                                            "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] transition-colors duration-200",
                                            isPositive ? "bg-emerald-100/50 border-emerald-200" : "bg-slate-50 border-slate-200"
                                          )}>
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                                Margem Benefício Saque
                                              </p>
                                              <p className="text-lg font-black text-slate-900 tracking-tight leading-none mt-1">
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                </div>
                              ) : clientType === 'prefeitura_foz_do_iguacu' ? (
                                <div className="space-y-10 sm:space-y-12">
                                  {/* Informações da Matrícula (PREFEITURA DE FOZ DO IGUAÇU) */}
                                  <div className="space-y-8 sm:space-y-10">
                                    <div className="flex items-center gap-3">
                                      <div className="w-1 h-5 bg-teal-600 rounded-full"></div>
                                      <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">
                                        Informações da Matrícula (PREFEITURA DE FOZ DO IGUAÇU)
                                      </h3>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-8 sm:gap-y-10 gap-x-6 sm:gap-x-12">
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                        <p className="text-[13px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "NÃO INFORMADA"}</p>
                                      </div>
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Órgão / Origem</p>
                                        <p className="text-[13px] font-bold text-slate-900 uppercase">{((activeReg as any).origem as string) || (activeReg as any).orgao || "PREFEITURA DE FOZ DO IGUAÇU"}</p>
                                      </div>
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                        <p className="text-[13px] font-bold text-slate-900 uppercase">{((activeReg as any).vinculo as string) || "NÃO INFORMADO"}</p>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Margens Disponíveis */}
                                  <div className="space-y-8 sm:space-y-10">
                                    <div className="flex items-center gap-3">
                                      <div className="w-1 h-5 bg-teal-600 rounded-full"></div>
                                      <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Margens Disponíveis</h3>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                                      {/* Margem Total */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_total) || 0;
                                        return (
                                          <div className="p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] bg-slate-50 border-slate-200">
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                                Margem Total
                                              </p>
                                              <p className="text-lg font-black text-slate-900 tracking-tight leading-none mt-1">
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {/* Margem Disponível */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_disponivel) || 0;
                                        const isPositive = val > 0;
                                        return (
                                          <div className={cn(
                                            "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] transition-colors duration-200",
                                            isPositive ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                          )}>
                                            <div>
                                              <p className={cn(
                                                "text-[9px] font-bold uppercase tracking-widest",
                                                isPositive ? "text-emerald-700/60" : "text-red-700/60"
                                              )}>
                                                Margem Disponível
                                              </p>
                                              <p className={cn(
                                                "text-lg font-black tracking-tight leading-none mt-1",
                                                isPositive ? "text-emerald-950" : "text-red-950"
                                              )}>
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                            <div className="flex items-center gap-1.5 mt-2">
                                              <div className={cn("w-1.5 h-1.5 rounded-full", isPositive ? "bg-emerald-500" : "bg-red-500")}></div>
                                              <span className={cn(
                                                "text-[9px] font-bold uppercase tracking-widest",
                                                isPositive ? "text-emerald-600" : "text-red-600"
                                              )}>
                                                {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {/* Margem Total Cartão */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_total_cartao) || 0;
                                        return (
                                          <div className="p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] bg-slate-50 border-slate-200">
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                                Margem Total Cartão
                                              </p>
                                              <p className="text-lg font-black text-slate-900 tracking-tight leading-none mt-1">
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {/* Margem Disponível Cartão */}
                                      {(() => {
                                        const val = Number((activeReg as any).margem_disponivel_cartao) || 0;
                                        const isPositive = val > 0;
                                        return (
                                          <div className={cn(
                                            "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px] transition-colors duration-200",
                                            isPositive ? "bg-blue-100/50 border-blue-200" : "bg-red-100/50 border-red-200"
                                          )}>
                                            <div>
                                              <p className={cn(
                                                "text-[9px] font-bold uppercase tracking-widest",
                                                isPositive ? "text-blue-700/60" : "text-red-700/60"
                                              )}>
                                                Margem Disponível Cartão
                                              </p>
                                              <p className={cn(
                                                "text-lg font-black tracking-tight leading-none mt-1",
                                                isPositive ? "text-blue-950" : "text-red-950"
                                              )}>
                                                {formatCurrency(val)}
                                              </p>
                                            </div>
                                            <div className="flex items-center gap-1.5 mt-2">
                                              <div className={cn("w-1.5 h-1.5 rounded-full", isPositive ? "bg-blue-500" : "bg-red-500")}></div>
                                              <span className={cn(
                                                "text-[9px] font-bold uppercase tracking-widest",
                                                isPositive ? "text-blue-600" : "text-red-600"
                                              )}>
                                                {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  {/* Informações da Matrícula */}
                            <div className="space-y-8 sm:space-y-10">
                              <div className="flex items-center gap-3">
                                <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                                <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Informações da Matrícula</h3>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-8 sm:gap-y-10 gap-x-6 sm:gap-x-12">
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                  <p className="text-[13px] font-bold text-slate-900">{activeReg.numero_matricula || activeReg.identificacao || activeReg.matricula || "NÃO INFORMADA"}</p>
                                </div>
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Situação Funcional</p>
                                  <p className="text-[13px] font-bold text-slate-900 uppercase">{activeReg.situacao_funcional || "NÃO INFORMADO"}</p>
                                </div>
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Salário</p>
                                  <p className="text-[13px] font-bold text-slate-900">{formatCurrency(Number(activeReg.salario || (activeReg as unknown as Record<string, unknown>).renda || 0))}</p>
                                </div>
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                    {activeReg.situacao_funcional === 'BENEFICIARIO PENSAO' ? 'Instituidor' : 'Órgão (Vínculo)'}
                                  </p>
                                  <p className="text-[13px] font-bold text-slate-900 uppercase">
                                    {activeReg.currentInstituidor || activeReg.orgao || (activeReg as unknown as Record<string, unknown>).secretaria || "NÃO INFORMADO"}
                                  </p>
                                </div>
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Regime Jurídico</p>
                                  <p className="text-[13px] font-bold text-slate-900 uppercase">{activeReg.regime_juridico || (activeReg as unknown as Record<string, unknown>).regime_contratacao || "NÃO INFORMADO"}</p>
                                </div>
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">UF</p>
                                  <p className="text-[13px] font-bold text-slate-900 uppercase">{activeReg.uf || "NÃO INFORMADO"}</p>
                                </div>
                              </div>
                            </div>

                            {/* Margens Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                              {/* Row 1: Saldo 70% e Líquida Facultativa Global */}
                              {saldo70Val !== null && (
                                <div className="p-3.5 bg-slate-300/60 border border-slate-400/40 rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px]">
                                  <div>
                                    <p className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Saldo 70%</p>
                                    <p className="text-[17px] font-bold text-slate-900 tracking-tight">{formatCurrency(saldo70Val)}</p>
                                  </div>
                                  <div className="flex items-center gap-1.5 invisible">
                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-400"></div>
                                    <span className="text-[8px] font-bold uppercase tracking-widest">STATUS</span>
                                  </div>
                                </div>
                              )}
                              <div className={cn(
                                "p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px]",
                                saldo70Val !== null ? "sm:col-span-1 lg:col-span-2" : "sm:col-span-2 lg:col-span-3",
                                margemEmpDisp > 0 ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                              )}>
                                <div>
                                  <p className={cn(
                                    "text-[9px] font-bold uppercase tracking-widest",
                                    margemEmpDisp > 0 ? "text-emerald-700/60" : "text-red-700/60"
                                  )}>LÍQUIDA FACULTATIVA GLOBAL</p>
                                  <p className={cn(
                                    "text-[17px] font-bold tracking-tight",
                                    margemEmpDisp > 0 ? "text-emerald-700" : "text-red-700"
                                  )}>{formatCurrency(margemEmpDisp)}</p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <div className={cn("w-1.5 h-1.5 rounded-full", margemEmpDisp > 0 ? "bg-emerald-600" : "bg-red-600")}></div>
                                  <span className={cn("text-[8px] font-bold uppercase tracking-widest", margemEmpDisp > 0 ? "text-emerald-600" : "text-red-600")}>
                                    {margemEmpDisp > 0 ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                  </span>
                                </div>
                              </div>

                              {/* Row 2: 5% RMC */}
                              {(() => {
                                const isRmcUtilizada = getUtilizadaStatus(margemRmcBruta, margemRmcDisp) === "SIM"
                                const isRmcAvailable = isKanbanLeadModal ? (!isRmcUtilizada && margemRmcDisp > 0) : (margemRmcDisp > 0)

                                return (
                                  <>
                                    <div className="p-3.5 bg-[#F1F5F9] border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Bruta 5%</p>
                                      <p className="text-[17px] font-bold text-slate-900 tracking-tight">{formatCurrency(margemRmcBruta)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5 transition-colors duration-200",
                                      isRmcUtilizada ? "bg-red-100/50 border-red-200" : "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn(
                                        "text-[9px] font-bold uppercase tracking-widest",
                                        isRmcUtilizada ? "text-red-700/60" : "text-emerald-700/60"
                                      )}>Utilizada 5%</p>
                                      <p className={cn(
                                        "text-[17px] font-bold tracking-tight uppercase",
                                        isRmcUtilizada ? "text-red-700" : "text-emerald-700"
                                      )}>
                                        {getUtilizadaStatus(margemRmcBruta, margemRmcDisp)}
                                      </p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      isRmcAvailable ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn(
                                        "text-[9px] font-bold uppercase tracking-widest",
                                        isRmcAvailable ? "text-emerald-700/60" : "text-red-700/60"
                                      )}>Líquida 5%</p>
                                      <div className="flex flex-col">
                                        <p className={cn(
                                          "text-[17px] font-bold tracking-tight",
                                          isRmcAvailable ? "text-emerald-700" : "text-red-700"
                                        )}>{formatCurrency(margemRmcDisp)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", isRmcAvailable ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", isRmcAvailable ? "text-emerald-600" : "text-red-600")}>
                                            {isRmcAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </>
                                )
                              })()}

                              {/* Row 3: 5% RCC Benefício */}
                              {(() => {
                                const isRccUtilizada = getUtilizadaStatus(margemRccBruta, margemRccDisp) === "SIM"
                                const isRccAvailable = isKanbanLeadModal ? (!isRccUtilizada && margemRccDisp > 0) : (margemRccDisp > 0)

                                return (
                                  <>
                                    <div className="p-3.5 bg-[#F1F5F9] border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Benefício Bruta 5%</p>
                                      <p className="text-[17px] font-bold text-slate-900 tracking-tight">{formatCurrency(margemRccBruta)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5 transition-colors duration-200",
                                      isRccUtilizada ? "bg-red-100/50 border-red-200" : "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn(
                                        "text-[9px] font-bold uppercase tracking-widest",
                                        isRccUtilizada ? "text-red-700/60" : "text-emerald-700/60"
                                      )}>Benefício Utilizada 5%</p>
                                      <p className={cn(
                                        "text-[17px] font-bold tracking-tight uppercase",
                                        isRccUtilizada ? "text-red-700" : "text-emerald-700"
                                      )}>
                                        {getUtilizadaStatus(margemRccBruta, margemRccDisp)}
                                      </p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      isRccAvailable ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn(
                                        "text-[9px] font-bold uppercase tracking-widest",
                                        isRccAvailable ? "text-emerald-700/60" : "text-red-700/60"
                                      )}>Benefício Líquida 5%</p>
                                      <div className="flex flex-col">
                                        <p className={cn(
                                          "text-[17px] font-bold tracking-tight",
                                          isRccAvailable ? "text-emerald-700" : "text-red-700"
                                        )}>{formatCurrency(margemRccDisp)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", isRccAvailable ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", isRccAvailable ? "text-emerald-600" : "text-red-600")}>
                                            {isRccAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </>
                                )
                              })()}
                            </div>

                            {/* Contratos de Empréstimo */}
                            <div className="space-y-8">
                              <div className="flex items-center gap-3">
                                <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                                <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Contratos de Empréstimo</h3>
                              </div>
                              
                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-separate border-spacing-y-2">
                                  <thead>
                                    <tr>
                                      <th className="pb-2 pl-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Banco</th>
                                      <th className="pb-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-center">Órgão</th>
                                      <th className="pb-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-center">Contrato</th>
                                      <th className="pb-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-center">Parcela</th>
                                      <th className="pb-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-center">Prazo</th>
                                      <th className="pb-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-center">Taxa</th>
                                      <th className="pb-2 pr-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right">Saldo</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {loanContracts.length > 0 ? (
                                      loanContracts.map((loan, lIdx) => (
                                        <LoanRow key={lIdx} loan={{
                                          banco: loan.banco,
                                          orgao: loan.orgao,
                                          contrato: loan.numero_do_contrato || String(loan.id || lIdx + 1),
                                          parcela: Number(loan.parcela) || 0,
                                          prazo: Number(loan.prazo) || 0,
                                          tipo: loan.tipo
                                        }} />
                                      ))
                                    ) : (
                                      <tr>
                                        <td colSpan={7} className="py-8 text-center text-[11px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                                          Nenhum contrato de empréstimo encontrado
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>

                            {/* Cartões Section */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                              {/* Cartão Consignado */}
                              <div className="space-y-8">
                                <div className="flex items-center gap-3">
                                  <div className="w-1 h-5 bg-emerald-500 rounded-full"></div>
                                  <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Cartão Consignado</h3>
                                </div>
                                <div className="grid grid-cols-1 gap-3">
                                  {consignadoCards.length > 0 ? (
                                    consignadoCards.map((card, cIdx) => {
                                      const info = getContractTypeInfo(card.tipo);
                                      return (
                                        <div key={cIdx} className="p-5 bg-blue-50/30 border border-blue-100 rounded-2xl flex items-center justify-between group hover:border-emerald-200 transition-colors">
                                          <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm border border-slate-50">
                                              <Landmark className="w-5 h-5 text-slate-300" />
                                            </div>
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Banco</p>
                                              <p className="text-[12px] font-bold text-slate-900 uppercase">{info.bank || card.banco}</p>
                                            </div>
                                          </div>
                                          <div className="text-right">
                                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Parcela</p>
                                            <p className="text-[14px] font-black text-slate-900 tracking-tight">
                                              {formatCurrency(Number(card.parcela) || 0)}
                                            </p>
                                          </div>
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <div className="p-8 text-center text-[11px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                                      Nenhum cartão consignado
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Cartão Benefício */}
                              <div className="space-y-8">
                                <div className="flex items-center gap-3">
                                  <div className="w-1 h-5 bg-purple-500 rounded-full"></div>
                                  <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Cartão Benefício</h3>
                                </div>
                                <div className="grid grid-cols-1 gap-3">
                                  {beneficioCards.length > 0 ? (
                                    beneficioCards.map((card, bIdx) => {
                                      const info = getContractTypeInfo(card.tipo);
                                      return (
                                        <div key={bIdx} className="p-5 bg-blue-50/30 border border-blue-100 rounded-2xl flex items-center justify-between group hover:border-purple-200 transition-colors">
                                          <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm border border-slate-50">
                                              <Landmark className="w-5 h-5 text-slate-300" />
                                            </div>
                                            <div>
                                              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Banco</p>
                                              <p className="text-[12px] font-bold text-slate-900 uppercase">{info.bank || card.banco}</p>
                                            </div>
                                          </div>
                                          <div className="text-right">
                                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Parcela</p>
                                            <p className="text-[14px] font-black text-slate-900 tracking-tight">
                                              {formatCurrency(Number(card.parcela) || 0)}
                                            </p>
                                          </div>
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <div className="p-8 text-center text-[11px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                                      Nenhum cartão benefício
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </>
                        )}

                            {/* Botões de Ação do Pipeline: SIMULAR PROPOSTA, ABRIR CHAMADO e DIGITAR PROPOSTA */}
                            {showPipelineActionButtons && (
                              <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-6 border-t border-slate-100">
                                <Button
                                  type="button"
                                  onClick={() => setIsSimulationModalOpen(true)}
                                  className="w-full sm:w-auto h-11 px-8 text-[11px] font-bold uppercase tracking-widest bg-[#162546] hover:bg-[#162546]/90 text-white shadow-md transition-all rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  <Calculator className="w-4 h-4" />
                                  SIMULAR PROPOSTA
                                </Button>

                                {!(hideAbrirChamado || dbHasChamado || internalHasChamado) && (
                                  <Button
                                    type="button"
                                    onClick={() => handleAbrirChamado(activeReg)}
                                    className="w-full sm:w-auto h-11 px-8 text-[11px] font-bold uppercase tracking-widest bg-[#171717] hover:bg-black text-white shadow-md transition-all rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                                  >
                                    <MessageSquare className="w-4 h-4" />
                                    ABRIR CHAMADO
                                  </Button>
                                )}

                                {!isUserEstagio && !(hideDigitarProposta || internalHasProposta) && (
                                  <Button
                                    type="button"
                                    onClick={() => handleDigitarProposta(activeReg)}
                                    className="w-full sm:w-auto h-11 px-8 text-[11px] font-bold uppercase tracking-widest bg-white border-2 border-[#171717] text-[#171717] hover:bg-[#171717]/5 shadow-xs transition-all rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                                  >
                                    <FileEdit className="w-4 h-4" />
                                    DIGITAR PROPOSTA
                                  </Button>
                                )}
                              </div>
                            )}
                            </CardContent>
                          )}
                        </Card>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Footer */}
              {hasTabulacoes && (
                <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-6 bg-[#FBFBFB] shrink-0 flex-wrap">
                  {/* Se a origem for DISPARO, a caixa seletora (CLIENTE CHAMADO) é substituída pelo botão ABRIR CHAMADO */}
                  {clienteOrigem === "DISPARO" ? (
                    <Button
                      type="button"
                      onClick={() => {
                        if (!selectedPhones || selectedPhones.length === 0) {
                          toast.error("É obrigatório marcar o telefone que está em contato com o lead para abrir o chamado.")
                          return
                        }
                        if (isEmAbordagem && !selectedPhones.some(sp => isDisparoPhoneConfirmed(sp))) {
                          const phoneToConfirm =
                            [client?.telefone_1, client?.telefone_2, client?.telefone_3].find(p => p && isPhoneSelected(p)) ||
                            selectedPhones[0]
                          if (phoneToConfirm) setPendingConfirmPhone(phoneToConfirm)
                          toast.error("Confirme se o telefone selecionado é mesmo o telefone em contato com o cliente.")
                          return
                        }
                        if (isEmAbordagem && (!selectedEmpresaPhone || !selectedEmpresaPhone.trim())) {
                          toast.error("É obrigatório selecionar o 'TELEFONE DA EMPRESA UTILIZADO' para abrir o chamado.")
                          return
                        }
                        handleAbrirChamado(activeReg)
                      }}
                      className="w-full sm:w-auto h-11 px-8 text-[11px] font-bold uppercase tracking-widest bg-[#171717] hover:bg-black text-white shadow-md transition-all rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      ABRIR CHAMADO
                    </Button>
                  ) : (
                    <label
                      className="flex items-center gap-2 cursor-pointer select-none group py-1"
                    >
                      <input
                        type="checkbox"
                        checked={!!selectedStatuses["CLIENTE CHAMADO"]}
                        onChange={async (e) => {
                          const checked = e.target.checked;
                          if (checked) {
                            if (isEmAbordagem && (!clienteOrigem || !clienteOrigem.trim())) {
                              toast.error("É obrigatório selecionar a 'ORIGEM DO CLIENTE' para tabular 'CLIENTE CHAMADO'.");
                              return;
                            }
                            if (!selectedPhones || selectedPhones.length === 0) {
                              toast.error("É obrigatório marcar pelo menos 1 telefone contatado do cliente para poder selecionar a tabulação 'CLIENTE CHAMADO'.");
                              return;
                            }
                            if (isEmAbordagem && (!selectedEmpresaPhone || !selectedEmpresaPhone.trim())) {
                              toast.error("É obrigatório selecionar o 'TELEFONE DA EMPRESA UTILIZADO' para tabular 'CLIENTE CHAMADO'.");
                              return;
                            }
                            setSelectedStatuses({ ["CLIENTE CHAMADO"]: true });
                            if (onSelectTabulacao) {
                              const phones = client ? [client.telefone_1, client.telefone_2, client.telefone_3].filter(
                                (p): p is string => Boolean(p && p !== '0' && p !== 'NÃO INFORMADO')
                              ) : [];
                              const activeConvenio = 
                                clientType === 'siape' ? 'SIAPE' :
                                clientType === 'governo_sp' ? 'Governo São Paulo' :
                                clientType === 'prefeitura_sp' ? 'Prefeitura de São Paulo' :
                                clientType === 'governo_pi' ? 'Governo Piauí' :
                                clientType === 'governo_ma' ? 'Governo Maranhão' :
                                clientType === 'governo_rr' ? 'Governo Roraima' :
                                clientType === 'governo_rj' ? 'Governo Rio de Janeiro' :
                                clientType === 'prefeitura_santo_andre' ? 'Prefeitura Santo André' :
                                clientType === 'prefeitura_contagem' ? 'Prefeitura Contagem' :
                                clientType === 'governo_mg' ? 'Governo Minas Gerais' : 
                                clientType === 'governo_ms' ? 'Governo Mato Grosso do Sul' : 
                                clientType === 'prefeitura_natal' ? 'Prefeitura de Natal' :
                                clientType === 'prefeitura_porto_velho' ? 'Prefeitura de Porto Velho' :
                                clientType === 'governo_ba' ? 'Governo Bahia' :
                                clientType === 'governo_am' ? 'Governo Amazonas' :
                                clientType === 'governo_ce' ? 'Governo Ceará' :
                                clientType === 'governo_ro' ? 'Governo Rondônia' :
                                clientType === 'prefeitura_ponta_grossa' ? 'Prefeitura Ponta Grossa' :
                                clientType === 'prefeitura_foz_do_iguacu' ? 'Prefeitura Foz do Iguaçu' :
                                clientType === 'amazon_prev' ? 'Amazon Prev' : (clientType ? String(clientType).toUpperCase() : undefined);

                              await onSelectTabulacao("CLIENTE CHAMADO", {
                                cpf: client?.cpf || cpf,
                                nome: client?.nome || "Cliente sem Nome",
                                telefones: phones,
                                telefones_selecionados: selectedPhones,
                                convenio: activeConvenio,
                                origem: clienteOrigem || undefined,
                                telefone_empresa: selectedEmpresaPhone || undefined
                              });
                            }
                            onClose();
                          } else {
                            setSelectedStatuses(prev => ({
                              ...prev,
                              ["CLIENTE CHAMADO"]: false
                            }));
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-0 cursor-pointer accent-[#171717]"
                      />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 group-hover:text-slate-900 transition-colors">
                        CLIENTE CHAMADO
                      </span>
                    </label>
                  )}

                  {(["NÃO EXISTE WHATSAPP", "WHATSAPP DIVERGENTE"] as const).map((status) => {
                    const isChecked = !!selectedStatuses[status];
                    return (
                      <label
                        key={status}
                        className="flex items-center gap-2 cursor-pointer select-none group py-1"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={async (e) => {
                            const checked = e.target.checked;
                            if (checked) {
                              setSelectedStatuses({ [status]: true });
                              if (onSelectTabulacao) {
                                const phones = client ? [client.telefone_1, client.telefone_2, client.telefone_3].filter(
                                  (p): p is string => Boolean(p && p !== '0' && p !== 'NÃO INFORMADO')
                                ) : [];
                                const activeConvenio = 
                                  clientType === 'siape' ? 'SIAPE' :
                                  clientType === 'governo_sp' ? 'Governo São Paulo' :
                                  clientType === 'prefeitura_sp' ? 'Prefeitura de São Paulo' :
                                  clientType === 'governo_pi' ? 'Governo Piauí' :
                                  clientType === 'governo_ma' ? 'Governo Maranhão' :
                                  clientType === 'governo_rr' ? 'Governo Roraima' :
                                  clientType === 'governo_rj' ? 'Governo Rio de Janeiro' :
                                  clientType === 'prefeitura_santo_andre' ? 'Prefeitura Santo André' :
                                  clientType === 'prefeitura_contagem' ? 'Prefeitura Contagem' :
                                  clientType === 'governo_mg' ? 'Governo Minas Gerais' : 
                                  clientType === 'governo_ms' ? 'Governo Mato Grosso do Sul' : 
                                  clientType === 'prefeitura_natal' ? 'Prefeitura de Natal' :
                                  clientType === 'prefeitura_porto_velho' ? 'Prefeitura de Porto Velho' :
                                  clientType === 'governo_ba' ? 'Governo Bahia' :
                                  clientType === 'governo_am' ? 'Governo Amazonas' :
                                  clientType === 'governo_ce' ? 'Governo Ceará' :
                                  clientType === 'governo_ro' ? 'Governo Rondônia' :
                                  clientType === 'prefeitura_ponta_grossa' ? 'Prefeitura Ponta Grossa' :
                                  clientType === 'prefeitura_foz_do_iguacu' ? 'Prefeitura Foz do Iguaçu' :
                                  clientType === 'amazon_prev' ? 'Amazon Prev' : (clientType ? String(clientType).toUpperCase() : undefined);

                                await onSelectTabulacao(status, {
                                  cpf: client?.cpf || cpf,
                                  nome: client?.nome || "Cliente sem Nome",
                                  telefones: phones,
                                  telefones_selecionados: selectedPhones,
                                  convenio: activeConvenio,
                                  origem: clienteOrigem || undefined,
                                  telefone_empresa: selectedEmpresaPhone || undefined
                                });
                              }
                              onClose();
                            } else {
                              setSelectedStatuses(prev => ({
                                ...prev,
                                [status]: false
                              }));
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-0 cursor-pointer accent-[#171717]"
                        />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 group-hover:text-slate-900 transition-colors">
                          {status}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}

        {/* Modal de Simulação de Proposta */}
        {isSimulationModalOpen && (
          <SimulationModal 
            isOpen={isSimulationModalOpen} 
            onClose={() => setIsSimulationModalOpen(false)} 
            client={client} 
            registrations={allRegs as unknown as any[]} 
            perfil={perfil} 
            activeRegIndex={activeRegIndex}
          />
        )}

        {/* Modal de Abertura de Chamado */}
        {isNovoChamadoModalOpen && (
          <NovoChamadoModal
            isOpen={isNovoChamadoModalOpen}
            onClose={() => setIsNovoChamadoModalOpen(false)}
            initialData={chamadoModalData}
            onSuccess={async () => {
              setInternalHasChamado(true)
              setDbHasChamado(true)
              setIsNovoChamadoModalOpen(false)

              if (clienteOrigem === "DISPARO" || chamadoModalData?.origem === "DISPARO") {
                toast.success("Cartão de atendimento criado em 'Em interação ou retomada' no Kanban!")
                onClose()
              }
            }}
          />
        )}

        {/* Modal de Digitar Proposta */}
        {isNovaPropostaModalOpen && (
          <NovaPropostaModal
            isOpen={isNovaPropostaModalOpen}
            onClose={() => setIsNovaPropostaModalOpen(false)}
            initialData={propostaModalData}
            onSuccess={() => setInternalHasProposta(true)}
          />
        )}
        {/* Confirmação de telefone em contato na etapa EM ABORDAGEM + DISPARO */}
        {pendingConfirmPhone && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[260] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          >
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 border-b border-amber-100 bg-amber-50/70 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                    Confirmar Telefone do Cliente
                  </h4>
                </div>
              </div>

              <div className="p-6 space-y-3">
                <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                  O telefone <span className="font-black text-slate-900">{maskPhone(pendingConfirmPhone)}</span> selecionado é mesmo o telefone que você está falando com o cliente?
                </p>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const target = pendingConfirmPhone
                    setPendingConfirmPhone(null)
                    if (target && isPhoneSelected(target)) {
                      await handleToggleSelectedPhone(target, false, true)
                    }
                  }}
                  className="h-10 px-5 text-[11px] font-bold uppercase tracking-wider rounded-xl border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Não, alterar
                </Button>
                <Button
                  type="button"
                  onClick={async () => {
                    const target = pendingConfirmPhone
                    setPendingConfirmPhone(null)
                    if (target) {
                      const clean = target.replace(/\D/g, "")
                      if (clean) {
                        setConfirmedDisparoPhones(prev => Array.from(new Set([...prev, clean])))
                      }
                      if (!isPhoneSelected(target)) {
                        await handleToggleSelectedPhone(target, true, true)
                      } else {
                        toast.success("Telefone confirmado como contato com o cliente!")
                      }
                    }
                  }}
                  className="h-10 px-6 text-[11px] font-bold uppercase tracking-wider rounded-xl bg-[#171717] hover:bg-black text-white cursor-pointer"
                >
                  Sim, confirmar
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Confirmação de alteração do Telefone 1 */}
        {pendingConfirmTel1Edit && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[265] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          >
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 border-b border-amber-100 bg-amber-50/70 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                    Confirmar Alteração do Telefone 1
                  </h4>
                </div>
              </div>

              <div className="p-6 space-y-2">
                <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                  Deseja realmente alterar o <span className="font-black text-slate-900">Telefone 1</span>{" "}
                  {pendingConfirmTel1Edit.previous && pendingConfirmTel1Edit.previous !== "0" && pendingConfirmTel1Edit.previous !== "NÃO INFORMADO" ? (
                    <>
                      de <span className="font-black text-slate-900">{maskPhone(pendingConfirmTel1Edit.previous)}</span>{" "}
                    </>
                  ) : null}
                  para <span className="font-black text-emerald-700">{pendingConfirmTel1Edit.nextFormatted}</span>?
                </p>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingTel1}
                  onClick={() => setPendingConfirmTel1Edit(null)}
                  className="h-10 px-5 text-[11px] font-bold uppercase tracking-wider rounded-xl border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={isSavingTel1}
                  onClick={handleConfirmSaveTel1}
                  className="h-10 px-6 text-[11px] font-bold uppercase tracking-wider rounded-xl bg-[#171717] hover:bg-black text-white cursor-pointer flex items-center gap-2"
                >
                  {isSavingTel1 && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirmar Alteração
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
