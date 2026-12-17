"use client"

import Image from "next/image"
import { useState, useEffect, useMemo, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Eye, History, FileText, Save, Loader2, Search, ChevronDown, UploadCloud, X, Copy, GitFork } from "lucide-react"
import { cn, isPJActingAsEstagio } from "@/lib/utils"
import { FichaPropostaModal } from "./ficha-proposta-modal"
import { FilePreviewModal } from "./file-preview-modal"
import { IntervencaoOperacionalModal } from "./intervencao-operacional-modal"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { useAuth } from "@/context/auth-context"
import { isProposalFromKanban } from "@/app/(dashboard)/propostas/page"
import { syncKanbanForClosedProposal } from "@/lib/sync-kanban-propostas"
import { getInterventionBadgeLabel } from "@/lib/intervencao-split"

const normalizeValidOrigem = (val: unknown): string => {
  const upper = String(val || "").trim().toUpperCase()
  if (!upper || upper === "KANBAN" || upper === "SISTEMA") return ""
  return upper
}

interface HistoryItem {
  id: string;
  created_at: string;
  status_anterior: string | null;
  status_novo: string;
  descricao: string;
  observacoes: string;
  tipo: string;
  alteracoes: Record<string, { old: string | number; new: string | number }> | null;
  usuario_id: string;
}

interface Proposal {
  id: number
  id_lead: string
  corretor_id?: string
  ade?: string
  nome_corretor?: string
  equipe?: string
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
  valor_parcela?: number
  updated_at?: string
  created_at: string
  data_nascimento?: string
  origem?: string
  matricula?: string
  naturalidade?: string
  uf_naturalidade?: string
  identidade?: string
  orgao_emissor?: string
  uf_emissao?: string
  data_emissao?: string
  nome_pai?: string
  nome_mae?: string
  tel_residencial_1?: string
  tel_residencial_2?: string
  tel_comercial?: string
  tel_4?: string
  tel_celular?: string
  cliente_telefone_4?: string
  telefone_selecionado?: string
  telefone_contato?: string
  email?: string
  cep?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  banco_cliente?: string
  chave_pix?: string
  conta?: string
  agencia?: string
  dv?: string
  tipo_conta?: string
  valor_operacao_operacional?: number
  valor_producao_operacional?: number
  valor_producao?: number
  valor_operacao?: number
  valor_cliente?: number
  valor_cliente_operacional?: number
  margem_utilizada?: number
  coeficiente_prazo?: string
  comissao_banco_porcentagem?: number | null
  comissao_banco_valor?: number | null
  prazo?: number | string
  coeficiente?: number | string
  valor_producao_corretor?: number
  data_consulta?: string
  data_digitacao?: string
  arquivo_rg_frente?: string
  arquivo_rg_verso?: string
  arquivo_contracheque?: string
  arquivo_extrato?: string
  arquivo_residencia?: string
  arquivo_outros?: string
  arquivo_outros_2?: string
  arquivo_outros_3?: string
  arquivo_outros_4?: string
  intervencao_operacional?: boolean
  intervencao_operacional_id?: string
  intervencao_operacional_nome?: string
  intervencao_motivo?: string
  intervencao_data?: string
  intervencao_autor_id?: string
  intervencao_autor_nome?: string
}

interface Regra {
  prazo: number | string;
  coeficiente: number | string;
  percentual_producao: number | string;
  percentual_comissao?: number | string;
  ativo?: boolean | null;
}

interface ProdutoConfig {
  id: string;
  nome_tabela: string | null;
  prazo: number | null;
  coeficiente: number | null;
  percentual_producao: number | null;
  percentual_comissao?: number | null;
  convenio_id: string | null;
  banco_id: string | null;
  operacoes: string[] | null;
  regras: Regra[] | null;
  ativo?: boolean | null;
  convenios: { nome: string } | null;
}

function normalizeConvenio(name: string | null | undefined): string {
  if (!name) return ""
  const upper = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim()

  const isCartaoBeneficio = upper.includes("CARTAO BENEFICIO") || upper.includes("CARTAO BENEF")

  if (
    upper.includes("PREF SAO PAULO") ||
    upper.includes("PREFEITURA SP") ||
    upper.includes("PREF SP") ||
    upper.includes("PMSP") ||
    (upper.includes("PREFEITURA") && upper.includes("SAO PAULO"))
  ) {
    return isCartaoBeneficio ? "PREF SAO PAULO CARTÃO BENEFICIO" : "PREF SAO PAULO"
  }

  if (upper.includes("GOVERNO SP") || upper.includes("GOV SP") || upper.includes("SPPREV")) {
    return isCartaoBeneficio ? "GOVERNO SP CARTÃO BENEFÍCIO" : "GOVERNO SP"
  }

  if (upper.includes("GOVERNO RJ") || upper.includes("GOV RJ") || upper.includes("RIO DE JANEIRO")) {
    return "GOVERNO RIO DE JANEIRO"
  }

  if (upper.includes("GOVERNO MG") || upper.includes("GOV MG") || upper.includes("MINAS GERAIS")) {
    return "GOVERNO MINAS GERAIS"
  }

  if (upper.includes("GOVERNO PIAUI") || upper.includes("GOVERNO PI") || upper.includes("GOV PI")) {
    return isCartaoBeneficio ? "GOVERNO PI  CARTÃO BENEFICIO" : "GOVERNO PIAUI"
  }

  if (upper.includes("SIAPE") || upper === "FEDERAL") {
    return isCartaoBeneficio ? "FEDERAL CARTÃO BENEFÍCIO" : "FEDERAL"
  }

  return upper
}

function isMatchingConvenio(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  if (a === b) return true
  const normA = normalizeConvenio(a)
  const normB = normalizeConvenio(b)
  if (normA && normB && normA === normB) return true
  if (
    (normA === "PREF SAO PAULO" && normB.startsWith("PREF SAO PAULO")) ||
    (normB === "PREF SAO PAULO" && normA.startsWith("PREF SAO PAULO"))
  ) {
    return true
  }
  return false
}

export function ProposalDetailsAccordion({ proposal, onRefresh: _onRefresh }: { proposal: Proposal; onRefresh: () => void }) {
  const { perfil: user, isAdmin, isDeveloper, isOperational, isCorretor, isSupervisor, isMonitoramento } = useAuth()

  const isSelectedPhone = (phoneKey: "tel_1" | "tel_2" | "tel_3" | "tel_4", phoneValue: string) => {
    const sel = (formData as any)?.telefone_selecionado || proposal.telefone_selecionado || "";
    const contato = (proposal as any)?.telefone_contato || "";

    if (sel === phoneKey) return true;
    if (sel === "tel_residencial_1" && phoneKey === "tel_1") return true;
    if (sel === "tel_residencial_2" && phoneKey === "tel_2") return true;
    if (sel === "tel_comercial" && phoneKey === "tel_3") return true;
    if ((sel === "tel_4" || sel === "tel_celular" || sel === "cliente_telefone_4") && phoneKey === "tel_4") return true;

    if (!phoneValue || !phoneValue.trim()) return false;
    const cleanVal = phoneValue.replace(/\D/g, "");
    if (!cleanVal) return false;

    if (sel) {
      const cleanSel = sel.replace(/\D/g, "");
      if (cleanSel && cleanSel === cleanVal) return true;
    }
    if (contato) {
      const cleanContato = contato.replace(/\D/g, "");
      if (cleanContato && cleanContato === cleanVal) return true;
    }

    return false;
  };
  const isPJ = !isPJActingAsEstagio(user) && ((user?.regime_contratacao || "").trim().toUpperCase() === "PJ" || (user?.role || "").trim().toUpperCase() === "PJ" || (user as any)?.funcao?.trim()?.toUpperCase() === "PJ")
  
  const isFinancialEditor = isAdmin || isDeveloper || isOperational || ['Administrativo', 'Admin', 'Administrador'].includes(user?.role || '')
  
  // Unrestricted roles: Admin, Developer, Operational. 
  // Restricted roles: Corretor and Supervisor (unless the proposal is in specific statuses).
  const canEditFields = (isAdmin || isDeveloper || isOperational) || 
    (!(isCorretor || isSupervisor)) || 
    ((isCorretor || isSupervisor) && [
      'AGUARDANDO SOLICITAÇÃO DE DIGITAÇÃO',
      'COM INCONSISTÊNCIA / PENDÊNCIA PARA DIGITAÇÃO',
      'PAGAMENTO DEVOLVIDO'
    ].includes(proposal.status));

  const userRole = (user?.role || "").trim().toLowerCase()
  const userFuncao = (user?.funcao || "").trim().toLowerCase()
  const isOperacionalOuAdmin = isAdmin || isDeveloper || isOperational || 
    userRole === 'operacional' || userRole === 'administrativo' || userRole === 'admin' || userRole === 'administrador' ||
    userFuncao.includes('operacional') || userFuncao.includes('administrativo') || userFuncao.includes('admin')

  // Somente para o usuário 'Operacional' e 'Administrativo', nas propostas já digitadas (originais ou clonadas), CONVÊNIO, BANCO e OPERAÇÃO são editáveis
  const canEditHeaderSelection = isOperacionalOuAdmin

  const canAttach = true;

  const canSave = (canEditFields || canAttach);

  const [activeTab, setActiveTab] = useState<"visualizar" | "historico" | "anexos">("visualizar")
  const [isFichaModalOpen, setIsFichaModalOpen] = useState(false)
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false)
  const [isInterventionModalOpen, setIsInterventionModalOpen] = useState(false)
  const [previewData, setPreviewData] = useState<{ url: string; label: string; extension: string }>({
    url: "",
    label: "",
    extension: ""
  })
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [usersMap, setUsersMap] = useState<Map<string, string>>(new Map())
  const [isSaving, setIsSaving] = useState(false)
  const [isCloning, setIsCloning] = useState(false)
  const [isSavingHeader, setIsSavingHeader] = useState(false)

  const handleSaveHeaderSelection = async () => {
    if (!proposal || !proposal.id_lead) return
    setIsSavingHeader(true)
    try {
      const { error } = await supabase
        .from('propostas')
        .update({
          convenio: selection.convenio,
          banco: selection.banco,
          tipo_operacao: selection.operacao,
          updated_at: new Date().toISOString()
        })
        .eq('id_lead', proposal.id_lead)

      if (error) throw error

      try {
        if (user?.id) {
          await supabase.from('historico_propostas').insert({
            proposta_id_lead: proposal.id_lead,
            usuario_id: user.id,
            status_anterior: proposal.status,
            status_novo: proposal.status,
            descricao: `Convênio (${selection.convenio}), Banco (${selection.banco}) e Operação (${selection.operacao}) atualizados`,
            tipo: 'info',
            observacoes: "Alteração de Convênio, Banco e Operação pelo Operacional/Administrativo.",
            created_at: new Date().toISOString()
          })
        }
      } catch (histErr) {
        console.warn("Erro ao gravar histórico:", histErr)
      }

      toast.success("Alteração realizada com sucesso!", { position: "bottom-right" })
      if (_onRefresh) _onRefresh()
    } catch (err) {
      console.error("Erro ao salvar Convênio, Banco e Operação:", err)
      toast.error("Erro ao salvar alteração.", { position: "bottom-right" })
    } finally {
      setIsSavingHeader(false)
    }
  }

  const handleCloneProposalInAccordion = async () => {
    if (!proposal) return

    setIsCloning(true)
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

      const { id, nome_corretor, resposta_corretor, expanded, anexos, historico, ...proposalFields } = proposal as any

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
          usuario_id: user?.id || '',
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
      if (_onRefresh) _onRefresh()
    } catch (err: any) {
      console.error("Erro inesperado ao clonar proposta:", err)
      toast.error("Erro ao clonar proposta. Tente novamente.", { id: loadingToast })
    } finally {
      setIsCloning(false)
    }
  }

  
  const [dbProdutosConfigs, setDbProdutosConfigs] = useState<ProdutoConfig[]>([])
  const [dbBancos, setDbBancos] = useState<{id: string, nome: string}[]>([])
  const [dbConvenios, setDbConvenios] = useState<{id: string, nome: string}[]>([])
  const [dbOperacoes, setDbOperacoes] = useState<{id: string, nome: string}[]>([])
  const [selectedCoefValue, setSelectedCoefValue] = useState<number | null>(
    (proposal.coeficiente !== undefined && proposal.coeficiente !== null) ? Number(proposal.coeficiente) : null
  )
  const [selectedPrazoValue, setSelectedPrazoValue] = useState<number | null>(
    (proposal.prazo !== undefined && proposal.prazo !== null) ? Number(proposal.prazo) : null
  )
  const [selectedProdPercent, setSelectedProdPercent] = useState<number | null>(null)
  const [selectedComissaoPercent, setSelectedComissaoPercent] = useState<number | null>(() => {
    if (proposal.comissao_pj_porcentagem !== undefined && proposal.comissao_pj_porcentagem !== null) {
      return Number(proposal.comissao_pj_porcentagem)
    }
    if (proposal.comissao_corretor_porcentagem !== undefined && proposal.comissao_corretor_porcentagem !== null) {
      return Number(proposal.comissao_corretor_porcentagem)
    }
    if (!isPJ && proposal.comissao_banco_porcentagem !== undefined && proposal.comissao_banco_porcentagem !== null) {
      return Number(proposal.comissao_banco_porcentagem)
    }
    return null
  })
  const [isCoefDropdownOpen, setIsCoefDropdownOpen] = useState(false)
  const [coefSearchTerm, setCoefSearchTerm] = useState("")
  const coefDropdownRef = useRef<HTMLDivElement>(null)

  const [selection, setSelection] = useState({
    convenio: proposal.convenio || "",
    banco: proposal.banco || "",
    operacao: proposal.tipo_operacao || ""
  })

  // Opções de Convênio de acordo com as tabelas de coeficientes existentes
  const availableConvenios = useMemo(() => {
    if (!dbProdutosConfigs || dbProdutosConfigs.length === 0) {
      return dbConvenios.map(c => c.nome)
    }
    const set = new Set<string>()
    dbProdutosConfigs.forEach(cfg => {
      if (cfg.ativo === false) return
      const convNome = cfg.convenios?.nome || dbConvenios.find(c => c.id === cfg.convenio_id)?.nome
      if (convNome) set.add(convNome)
    })
    if (set.size === 0) {
      dbConvenios.forEach(c => set.add(c.nome))
    }
    return Array.from(set).sort()
  }, [dbProdutosConfigs, dbConvenios])

  // Opções de Banco de acordo com as tabelas de coeficientes existentes (filtrado por convênio se selecionado)
  const availableBancos = useMemo(() => {
    if (!dbProdutosConfigs || dbProdutosConfigs.length === 0) {
      return dbBancos.map(b => b.nome)
    }
    const set = new Set<string>()
    const filteredByConv = selection.convenio 
      ? dbProdutosConfigs.filter(cfg => {
          if (cfg.ativo === false) return false
          const convNome = cfg.convenios?.nome || dbConvenios.find(c => c.id === cfg.convenio_id)?.nome
          return isMatchingConvenio(convNome, selection.convenio) || cfg.convenio_id === selection.convenio
        })
      : dbProdutosConfigs

    const targetList = filteredByConv.length > 0 ? filteredByConv : dbProdutosConfigs
    targetList.forEach(cfg => {
      if (cfg.ativo === false) return
      const bancoObj = dbBancos.find(b => b.id === cfg.banco_id || b.nome === cfg.banco_id)
      const bancoNome = bancoObj?.nome || cfg.banco_id
      if (bancoNome) set.add(bancoNome)
    })
    if (set.size === 0) {
      dbBancos.forEach(b => set.add(b.nome))
    }
    return Array.from(set).sort()
  }, [dbProdutosConfigs, dbBancos, dbConvenios, selection.convenio])

  // Opções de Operação de acordo com as tabelas de coeficientes existentes (filtrado por convênio e banco)
  const availableOperacoes = useMemo(() => {
    if (!dbProdutosConfigs || dbProdutosConfigs.length === 0) {
      return dbOperacoes.map(o => o.nome)
    }
    const filtered = dbProdutosConfigs.filter(cfg => {
      if (cfg.ativo === false) return false
      if (selection.convenio) {
        const convNome = cfg.convenios?.nome || dbConvenios.find(c => c.id === cfg.convenio_id)?.nome
        if (convNome && !isMatchingConvenio(convNome, selection.convenio) && cfg.convenio_id !== selection.convenio) return false
      }
      if (selection.banco) {
        const bancoObj = dbBancos.find(b => b.id === cfg.banco_id || b.nome === cfg.banco_id)
        const bancoNome = bancoObj?.nome || cfg.banco_id
        if (bancoNome && bancoNome !== selection.banco) return false
      }
      return true
    })

    const targetList = filtered.length > 0 ? filtered : dbProdutosConfigs
    const set = new Set<string>()
    targetList.forEach(cfg => {
      if (cfg.ativo === false) return
      if (cfg.operacoes && Array.isArray(cfg.operacoes)) {
        cfg.operacoes.forEach(op => {
          const opNome = dbOperacoes.find(o => o.id === op)?.nome || op
          if (opNome) set.add(opNome)
        })
      }
    })
    if (set.size === 0) {
      dbOperacoes.forEach(o => set.add(o.nome))
    }
    return Array.from(set).sort()
  }, [dbProdutosConfigs, dbOperacoes, dbConvenios, dbBancos, selection.convenio, selection.banco])

  useEffect(() => {
    async function fetchReferences() {
      try {
        const [
          { data: convData },
          { data: bancoData },
          { data: operData }
        ] = await Promise.all([
          supabase.from('convenios').select('id, nome').eq('ativo', true),
          supabase.from('bancos').select('id, nome').eq('ativo', true),
          supabase.from('tipos_operacao').select('id, nome').eq('ativo', true)
        ])
        setDbConvenios(convData || [])
        setDbBancos(bancoData || [])
        setDbOperacoes(operData || [])
      } catch (err) {
        console.warn("Erro ao buscar referências para propostas:", err)
      }
    }
    fetchReferences()
  }, [])

  useEffect(() => {
    async function fetchUsers() {
      try {
        const map = new Map<string, string>()

        if (user?.id) {
          const nameToUse = user.nome || user.username || user.email || 'Usuário'
          map.set(user.id, nameToUse)
          map.set(user.id.toLowerCase(), nameToUse)
        }

        const response = await fetch('/api/usuarios')
        if (response.ok) {
          const users = await response.json()
          users.forEach((u: { id: string; nome?: string; username?: string; email?: string }) => {
            if (u.id) {
              const nameToUse = u.nome && u.nome !== 'Sem Nome' ? u.nome : (u.username || u.email || 'Usuário')
              map.set(u.id, nameToUse)
              map.set(u.id.toLowerCase(), nameToUse)
            }
          })
        }

        try {
          const { data: perfisData } = await supabase.from('perfis').select('id, nome, username, email')
          if (perfisData) {
            perfisData.forEach((p: any) => {
              if (p.id) {
                const nameToUse = p.nome || p.username || p.email || 'Usuário'
                map.set(p.id, nameToUse)
                map.set(p.id.toLowerCase(), nameToUse)
              }
            })
          }
        } catch {
          // ignore error if table does not exist
        }

        setUsersMap(map)
      } catch (err) {
        console.warn("Erro ao buscar usuários para histórico:", err)
      }
    }
    fetchUsers()
  }, [user])

  useEffect(() => {
    async function fetchHistory() {
      if (activeTab !== "historico") return
      setIsLoadingHistory(true)
      try {
        const { data, error } = await supabase
          .from('historico_propostas')
          .select(`
            id,
            created_at,
            status_anterior,
            status_novo,
            descricao,
            observacoes,
            tipo,
            alteracoes,
            usuario_id
          `)
          .eq('proposta_id_lead', proposal.id_lead)
          .order('created_at', { ascending: false })
        
        if (error) {
          console.warn("Aviso na busca de histórico:", error.message)
          setHistory([])
        } else {
          // Remover duplicatas e eventos redundantes de alteração de status
          // Ocorre duplicidade quando o trigger do banco e o frontend registram a mesma mudança de status
          // Helper para parsing seguro de datas do histórico sem falhar em strings sem 'T'
          const parseHistoryTime = (dateVal: any) => {
            if (!dateVal) return 0;
            let str = String(dateVal).trim();
            if (!str.includes('T') && str.includes(' ')) {
              str = str.replace(' ', 'T');
            }
            const hasTimezone = str.endsWith('Z') || str.includes('+') || (str.indexOf('-', 10) > 10);
            if (!hasTimezone) {
              str = str + '-03:00';
            }
            const t = new Date(str).getTime();
            return isNaN(t) ? 0 : t;
          };

          const getRichnessScore = (item: any) => {
            let score = 0;
            if (item.observacoes && item.observacoes.trim().length > 0) score += 10;
            if (item.alteracoes && Object.keys(item.alteracoes).length > 0) score += 5;
            if (item.descricao && !item.descricao.toLowerCase().startsWith('status alterado')) score += 3;
            if (item.usuario_id && item.usuario_id !== 'system') score += 1;
            return score;
          };

          const rawList = data || [];
          const filteredList: typeof rawList = [];

          for (const item of rawList) {
            const itemTime = parseHistoryTime(item.created_at);
            const existingIdx = filteredList.findIndex(other => {
              const otherTime = parseHistoryTime(other.created_at);
              const timeDiff = Math.abs(otherTime - itemTime);
              const sameStatusNew = item.status_novo && other.status_novo && 
                item.status_novo.trim().toLowerCase() === other.status_novo.trim().toLowerCase();
              
              const sameStatusTransition = sameStatusNew && (
                !item.status_anterior || !other.status_anterior ||
                item.status_anterior.trim().toLowerCase() === other.status_anterior.trim().toLowerCase()
              );

              return sameStatusTransition && timeDiff < 120000;
            });

            if (existingIdx === -1) {
              filteredList.push(item);
            } else {
              const existingScore = getRichnessScore(filteredList[existingIdx]);
              const itemScore = getRichnessScore(item);
              const existingTime = parseHistoryTime(filteredList[existingIdx].created_at);

              let mergedObs = filteredList[existingIdx].observacoes || "";
              if (item.observacoes && item.observacoes.trim().length > 0) {
                if (!mergedObs) {
                  mergedObs = item.observacoes;
                } else if (!mergedObs.includes(item.observacoes.trim())) {
                  mergedObs = `${mergedObs} | ${item.observacoes}`;
                }
              }

              if (itemScore > existingScore) {
                const newerTimestamp = existingTime > itemTime
                  ? filteredList[existingIdx].created_at
                  : item.created_at;
                filteredList[existingIdx] = {
                  ...item,
                  observacoes: mergedObs,
                  created_at: newerTimestamp
                };
              } else {
                filteredList[existingIdx].observacoes = mergedObs;
              }
            }
          }

          // Garantir ordenação estrita por data/hora decrescente (mais recente primeiro)
          filteredList.sort((a, b) => parseHistoryTime(b.created_at) - parseHistoryTime(a.created_at));

          setHistory(filteredList)
        }
      } catch (err) {
        console.error("Exceção ao carregar histórico:", err)
        setHistory([])
      } finally {
        setIsLoadingHistory(false)
      }
    }
    fetchHistory()
  }, [activeTab, proposal.id_lead, proposal.updated_at])

  const formatDateDisplay = (dateStr: string | null | undefined) => {
    if (!dateStr) return "";
    try {
      if (dateStr.includes('/') && dateStr.split('/').length === 3) return dateStr;
      const [year, month, day] = dateStr.split('T')[0].split('-');
      if (!year || !month || !day) return "";
      return `${day}/${month}/${year}`;
    } catch {
      return "";
    }
  }

  const [formData, setFormData] = useState({
    nome: proposal.nome_cliente || "",
    cpf: proposal.cliente_cpf || "",
    nascimento: formatDateDisplay(proposal.data_nascimento),
    idLead: proposal.id_lead || "",
    origem: normalizeValidOrigem(proposal.origem),
    matricula: proposal.matricula || "",
    naturalidade: proposal.naturalidade || "",
    uf_naturalidade: proposal.uf_naturalidade || "",
    identidade: proposal.identidade || "",
    orgao_emissor: proposal.orgao_emissor || "",
    uf_emissao: proposal.uf_emissao || "",
    data_emissao: formatDateDisplay(proposal.data_emissao),
    nome_pai: proposal.nome_pai || "",
    nome_mae: proposal.nome_mae || "",
    tel_1: proposal.tel_residencial_1 || "",
    tel_2: proposal.tel_residencial_2 || "",
    tel_3: proposal.tel_comercial || "",
    email: proposal.email || "",
    cep: proposal.cep || "",
    endereco: proposal.endereco || "",
    numero: proposal.numero || "",
    complemento: proposal.complemento || "",
    bairro: proposal.bairro || "",
    cidade: proposal.cidade || "",
    uf: proposal.uf || "",
    banco_cliente: proposal.banco_cliente || "",
    chave_pix: proposal.chave_pix || "",
    conta: proposal.conta || "",
    agencia: proposal.agencia || "",
    dv: proposal.dv || "",
    tipo_conta: proposal.tipo_conta || "",
    valor_parcela: (proposal.valor_parcela !== undefined && proposal.valor_parcela !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_parcela) : "",
    valor_operacao_operacional: (proposal.valor_operacao_operacional !== undefined && proposal.valor_operacao_operacional !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_operacao_operacional) : "",
    valor_cliente_operacional: (proposal.valor_cliente_operacional !== undefined && proposal.valor_cliente_operacional !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_cliente_operacional) : "",
    valor_producao_operacional: (proposal.valor_producao_operacional !== undefined && proposal.valor_producao_operacional !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_producao_operacional) : "",
    margem_utilizada: (proposal.margem_utilizada !== undefined && proposal.margem_utilizada !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.margem_utilizada) : "",
    coeficiente_prazo: proposal.coeficiente_prazo || "",
    valor_producao: (proposal.valor_producao !== undefined && proposal.valor_producao !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_producao) : "",
    observacoes: proposal.observacoes || ""
  })

  const [selectedFiles, setSelectedFiles] = useState<{ [key: string]: File | null }>({
    frente: null,
    verso: null,
    contracheque: null,
    extrato: null,
    residencia: null,
    outros: null,
    outros_2: null,
    outros_3: null,
    outros_4: null
  })

  const [existingAttachments, setExistingAttachments] = useState<{ [key: string]: string | null }>({
    frente: (proposal.arquivo_rg_frente as string) || null,
    verso: (proposal.arquivo_rg_verso as string) || null,
    contracheque: (proposal.arquivo_contracheque as string) || null,
    extrato: (proposal.arquivo_extrato as string) || null,
    residencia: (proposal.arquivo_residencia as string) || null,
    outros: (proposal.arquivo_outros as string) || null,
    outros_2: (proposal.arquivo_outros_2 as string) || null,
    outros_3: (proposal.arquivo_outros_3 as string) || null,
    outros_4: (proposal.arquivo_outros_4 as string) || null
  })

  const [isSearchingCEP, setIsSearchingCEP] = useState(false)
  const [pastedImages, setPastedImages] = useState<File[]>([])

  // Sincronizar o estado interno do formulário e anexos quando a proposta recebida por prop mudar (atualizações em tempo real)
  useEffect(() => {
    setFormData({
      nome: proposal.nome_cliente || "",
      cpf: proposal.cliente_cpf || "",
      nascimento: formatDateDisplay(proposal.data_nascimento),
      idLead: proposal.id_lead || "",
      origem: normalizeValidOrigem(proposal.origem),
      matricula: proposal.matricula || "",
      naturalidade: proposal.naturalidade || "",
      uf_naturalidade: proposal.uf_naturalidade || "",
      identidade: proposal.identidade || "",
      orgao_emissor: proposal.orgao_emissor || "",
      uf_emissao: proposal.uf_emissao || "",
      data_emissao: formatDateDisplay(proposal.data_emissao),
      nome_pai: proposal.nome_pai || "",
      nome_mae: proposal.nome_mae || "",
      tel_1: proposal.tel_residencial_1 || "",
      tel_2: proposal.tel_residencial_2 || "",
      tel_3: proposal.tel_comercial || "",
      tel_4: proposal.tel_4 || (proposal as any).tel_celular || (proposal as any).cliente_telefone_4 || "",
      telefone_selecionado: proposal.telefone_selecionado || (proposal as any).telefone_contato || "",
      email: proposal.email || "",
      cep: proposal.cep || "",
      endereco: proposal.endereco || "",
      numero: proposal.numero || "",
      complemento: proposal.complemento || "",
      bairro: proposal.bairro || "",
      cidade: proposal.cidade || "",
      uf: proposal.uf || "",
      banco_cliente: proposal.banco_cliente || "",
      chave_pix: proposal.chave_pix || "",
      conta: proposal.conta || "",
      agencia: proposal.agencia || "",
      dv: proposal.dv || "",
      tipo_conta: proposal.tipo_conta || "",
      valor_parcela: (proposal.valor_parcela !== undefined && proposal.valor_parcela !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_parcela) : "",
      valor_operacao_operacional: (proposal.valor_operacao_operacional !== undefined && proposal.valor_operacao_operacional !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_operacao_operacional) : "",
      valor_cliente_operacional: (proposal.valor_cliente_operacional !== undefined && proposal.valor_cliente_operacional !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_cliente_operacional) : "",
      valor_producao_operacional: (proposal.valor_producao_operacional !== undefined && proposal.valor_producao_operacional !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_producao_operacional) : "",
      margem_utilizada: (proposal.margem_utilizada !== undefined && proposal.margem_utilizada !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.margem_utilizada) : "",
      coeficiente_prazo: proposal.coeficiente_prazo || "",
      valor_producao: (proposal.valor_producao !== undefined && proposal.valor_producao !== null) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(proposal.valor_producao) : "",
      observacoes: proposal.observacoes || ""
    });

    setExistingAttachments({
      frente: (proposal.arquivo_rg_frente as string) || null,
      verso: (proposal.arquivo_rg_verso as string) || null,
      contracheque: (proposal.arquivo_contracheque as string) || null,
      extrato: (proposal.arquivo_extrato as string) || null,
      residencia: (proposal.arquivo_residencia as string) || null,
      outros: (proposal.arquivo_outros as string) || null,
      outros_2: (proposal.arquivo_outros_2 as string) || null,
      outros_3: (proposal.arquivo_outros_3 as string) || null,
      outros_4: (proposal.arquivo_outros_4 as string) || null
    });

    setSelectedFiles({
      frente: null,
      verso: null,
      contracheque: null,
      extrato: null,
      residencia: null,
      outros: null,
      outros_2: null,
      outros_3: null,
      outros_4: null
    });

    setPastedImages([]);
  }, [proposal]);

  // Resolver automaticamente a Origem do Cliente a partir de Chamados ou Kanban caso a proposta ainda esteja sem origem válida (ex.: legado 'KANBAN')
  useEffect(() => {
    if (normalizeValidOrigem(proposal.origem)) return

    const cleanDigits = (proposal.cliente_cpf || "").replace(/\D/g, "")
    if (cleanDigits.length !== 11) return

    let cancelled = false
    const resolveMissingOrigem = async () => {
      try {
        const formattedCpf = cleanDigits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
        let foundOrigem = ""

        const { data: chamadosData } = await supabase
          .from("chamados")
          .select("origem")
          .in("cliente_cpf", Array.from(new Set([cleanDigits, formattedCpf])))
          .order("created_at", { ascending: false })
          .limit(5)

        const matchingChamado = (chamadosData || []).find(c => Boolean(normalizeValidOrigem(c.origem)))
        if (matchingChamado) {
          foundOrigem = normalizeValidOrigem(matchingChamado.origem)
        }

        if (!foundOrigem) {
          const { data: fichasData } = await supabase
            .from("kanban_fichas")
            .select("origem, metadata, operador_id, operador_nome")
            .eq("cliente_cpf", cleanDigits)
            .order("updated_at", { ascending: false })
            .limit(10)

          if (fichasData && fichasData.length > 0) {
            const pCorretorId = String(proposal.corretor_id || "").toLowerCase().trim()
            const pEstagiarioId = String((proposal as any).estagiario_colaborador_id || "").toLowerCase().trim()
            const preferredFicha = fichasData.find(f => {
              const fOpId = String(f.operador_id || "").toLowerCase().trim()
              return Boolean(fOpId && (fOpId === pCorretorId || fOpId === pEstagiarioId) && normalizeValidOrigem(f.origem || f.metadata?.origem))
            }) || fichasData.find(f => Boolean(normalizeValidOrigem(f.origem || f.metadata?.origem)))

            if (preferredFicha) {
              foundOrigem = normalizeValidOrigem(preferredFicha.origem || preferredFicha.metadata?.origem)
            }
          }
        }

        if (!cancelled && foundOrigem) {
          setFormData(prev => {
            if (normalizeValidOrigem(prev.origem)) return prev
            return { ...prev, origem: foundOrigem }
          })
        }
      } catch (err) {
        console.warn("Aviso ao resolver origem do cliente da proposta:", err)
      }
    }

    resolveMissingOrigem()
    return () => { cancelled = true }
  }, [proposal.id_lead, proposal.origem, proposal.cliente_cpf, proposal.corretor_id])

  // Sincronizar selectedCoefValue e selectedPrazoValue quando coeficiente_prazo mudar
  useEffect(() => {
    if (dbProdutosConfigs.length > 0 && formData.coeficiente_prazo) {
      const curBanco = selection.banco || proposal.banco || "";
      const curConvenio = selection.convenio || proposal.convenio || "";
      const curOperacao = selection.operacao || proposal.tipo_operacao || "";

      const candidateUserIds = [
        proposal.corretor_id ? String(proposal.corretor_id) : null,
        (proposal as any).estagiario_colaborador_id ? String((proposal as any).estagiario_colaborador_id) : null,
        user?.id ? String(user.id) : null
      ].filter(Boolean) as string[];

      const isPosVal = (v: any) => {
        if (v === null || v === undefined || v === "" || v === "--") return false;
        const num = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
        return !isNaN(num) && num > 0;
      };

      const getSpecificPJCom = (mapObj: Record<string, any> | undefined) => {
        if (!mapObj) return undefined;
        for (const uid of candidateUserIds) {
          if (mapObj[uid] !== undefined && isPosVal(mapObj[uid])) {
            const v = mapObj[uid];
            return typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
          }
        }
        return undefined;
      };

      const filtered = (dbProdutosConfigs as ProdutoConfig[]).filter(config => {
        if (config.ativo === false) return false;
        const matchBanco = !curBanco || 
          dbBancos.find(b => b.id === config.banco_id || b.nome === config.banco_id)?.nome === curBanco ||
          dbBancos.find(b => b.nome === curBanco)?.id === config.banco_id ||
          config.banco_id === curBanco;
        const configConvNome = config.convenios?.nome || dbConvenios.find(c => c.id === config.convenio_id || c.nome === config.convenio_id)?.nome;
        const matchConvenio = !curConvenio || 
          isMatchingConvenio(configConvNome, curConvenio) ||
          dbConvenios.find(c => c.id === curConvenio)?.id === config.convenio_id ||
          config.convenio_id === curConvenio;
        const matchOperacao = !curOperacao || 
          (config.operacoes && Array.isArray(config.operacoes) && config.operacoes.some((op: string) => 
            op === curOperacao || 
            dbOperacoes.find(o => o.id === op)?.nome === curOperacao
          ));
        return matchBanco && matchConvenio && matchOperacao;
      });

      const configsToUse = filtered.length > 0 ? filtered : (dbProdutosConfigs as ProdutoConfig[]);

      const allOptions = configsToUse.flatMap(config => {
        if (config.regras && config.regras.length > 0) {
          return config.regras
            .filter((r: Regra) => r.ativo !== false)
            .map((regra) => {
              let comPjVal = getSpecificPJCom(regra.comissoes_pj_corretores);
              if (comPjVal === undefined && isPosVal(regra.percentual_comissao_pj)) {
                comPjVal = typeof regra.percentual_comissao_pj === 'string' ? parseFloat(regra.percentual_comissao_pj.replace(',', '.')) : regra.percentual_comissao_pj;
              }
              if (comPjVal === undefined) comPjVal = getSpecificPJCom(config.comissoes_pj_corretores);
              if (comPjVal === undefined && isPosVal(config.percentual_comissao_pj)) {
                comPjVal = typeof config.percentual_comissao_pj === 'string' ? parseFloat(config.percentual_comissao_pj.replace(',', '.')) : config.percentual_comissao_pj;
              }
              let efPj: number | undefined = undefined;
              if (comPjVal !== undefined) {
                const rawComEmpresa = regra.percentual_comissao !== undefined ? regra.percentual_comissao : config.percentual_comissao;
                if (rawComEmpresa !== undefined && rawComEmpresa !== null && isPosVal(rawComEmpresa)) {
                  const valCom = typeof rawComEmpresa === 'number' ? rawComEmpresa : parseFloat(String(rawComEmpresa).replace(',', '.'));
                  efPj = parseFloat(((valCom * comPjVal) / 100).toFixed(2));
                } else {
                  efPj = comPjVal;
                }
              }
              return {
                nome_tabela: config.nome_tabela,
                prazo: typeof regra.prazo === 'string' ? parseInt(regra.prazo) : (regra.prazo as number),
                coeficiente: typeof regra.coeficiente === 'string' ? parseFloat(regra.coeficiente.replace(',', '.')) : (regra.coeficiente as number),
                percentual_producao: typeof regra.percentual_producao === 'string' ? parseFloat(regra.percentual_producao.replace(',', '.')) : (regra.percentual_producao as number),
                percentual_comissao: regra.percentual_comissao !== undefined ? (typeof regra.percentual_comissao === 'string' ? parseFloat(regra.percentual_comissao.replace(',', '.')) : (regra.percentual_comissao as number)) : undefined,
                percentual_comissao_pj: efPj,
                convenioNome: config.convenios?.nome
              };
            });
        }
        let rootPjVal = getSpecificPJCom(config.comissoes_pj_corretores);
        if (rootPjVal === undefined && isPosVal(config.percentual_comissao_pj)) {
          rootPjVal = typeof config.percentual_comissao_pj === 'string' ? parseFloat(config.percentual_comissao_pj.replace(',', '.')) : config.percentual_comissao_pj;
        }
        let efRootPj: number | undefined = undefined;
        if (rootPjVal !== undefined) {
          const rawComEmpresa = config.percentual_comissao;
          if (rawComEmpresa !== undefined && rawComEmpresa !== null && isPosVal(rawComEmpresa)) {
            const valCom = typeof rawComEmpresa === 'number' ? rawComEmpresa : parseFloat(String(rawComEmpresa).replace(',', '.'));
            efRootPj = parseFloat(((valCom * rootPjVal) / 100).toFixed(2));
          } else {
            efRootPj = rootPjVal;
          }
        }
        return [{
          nome_tabela: config.nome_tabela,
          prazo: typeof config.prazo === 'number' ? config.prazo : (config.prazo ? parseInt(config.prazo) : 0),
          coeficiente: typeof config.coeficiente === 'number' ? config.coeficiente : (config.coeficiente ? parseFloat(config.coeficiente.toString().replace(',', '.')) : 0),
          percentual_producao: typeof config.percentual_producao === 'number' ? config.percentual_producao : (config.percentual_producao ? parseFloat(config.percentual_producao.toString().replace(',', '.')) : 0),
          percentual_comissao: typeof config.percentual_comissao === 'number' ? config.percentual_comissao : (config.percentual_comissao ? parseFloat(config.percentual_comissao.toString().replace(',', '.')) : undefined),
          percentual_comissao_pj: efRootPj,
          convenioNome: config.convenios?.nome
        }];
      });

      const targetPrazoMatch = formData.coeficiente_prazo.match(/(\d+)\s*x/i);
      const targetPrazo = targetPrazoMatch ? parseInt(targetPrazoMatch[1], 10) : (proposal.prazo ? Number(proposal.prazo) : null);
      
      const targetCoefMatch = formData.coeficiente_prazo.match(/(?:x\s*[| ]\s*|\|\s*)([0-9]+[.,][0-9]+)/i) || formData.coeficiente_prazo.match(/([0-9]+[.,][0-9]+)/);
      const targetCoef = targetCoefMatch ? parseFloat(targetCoefMatch[1].replace(',', '.')) : (proposal.coeficiente ? Number(proposal.coeficiente) : null);

      let option = allOptions.find(opt => {
        const labelText = opt.nome_tabela 
          ? `${opt.nome_tabela} (${opt.prazo}x | ${opt.coeficiente})`
          : `${opt.convenioNome || 'Tabela'} - ${opt.prazo}x ${opt.coeficiente}`;
        const labelTextCommas = opt.nome_tabela
          ? `${opt.nome_tabela} (${opt.prazo}x | ${String(opt.coeficiente).replace('.', ',')})`
          : `${opt.convenioNome || 'Tabela'} - ${opt.prazo}x ${String(opt.coeficiente).replace('.', ',')}`;
        
        return labelText === formData.coeficiente_prazo || labelTextCommas === formData.coeficiente_prazo;
      });

      if (!option && targetPrazo !== null && targetCoef !== null) {
        option = allOptions.find(opt => 
          opt.prazo === targetPrazo && Math.abs(opt.coeficiente - targetCoef) < 0.0001
        );
      }

      if (!option && targetCoef !== null) {
        option = allOptions.find(opt => Math.abs(opt.coeficiente - targetCoef) < 0.0001);
      }

      if (!option && targetPrazo !== null) {
        option = allOptions.find(opt => opt.prazo === targetPrazo);
      }

      if (option) {
        setSelectedCoefValue(option.coeficiente);
        setSelectedPrazoValue(option.prazo);
        setSelectedProdPercent(option.percentual_producao);
        if (isPJ) {
          if (option.percentual_comissao_pj !== undefined) {
            setSelectedComissaoPercent(option.percentual_comissao_pj);
          }
        } else if (option.percentual_comissao !== undefined) {
          setSelectedComissaoPercent(option.percentual_comissao);
        }
      }
    }
  }, [dbProdutosConfigs, formData.coeficiente_prazo, selection, isPJ]);

  const fileRefs = {
    frente: useRef<HTMLInputElement>(null),
    verso: useRef<HTMLInputElement>(null),
    contracheque: useRef<HTMLInputElement>(null),
    extrato: useRef<HTMLInputElement>(null),
    residencia: useRef<HTMLInputElement>(null),
    outros: useRef<HTMLInputElement>(null),
    outros_2: useRef<HTMLInputElement>(null),
    outros_3: useRef<HTMLInputElement>(null),
    outros_4: useRef<HTMLInputElement>(null)
  }

  useEffect(() => {
    async function fetchConfigs() {
      try {
        const { data, error } = await supabase
          .from('produtos_config')
          .select(`
            id,
            nome_tabela,
            prazo,
            coeficiente,
            percentual_producao,
            convenio_id,
            banco_id,
            operacoes,
            regras,
            ativo,
            convenios (nome)
          `)
        if (error) throw error
        const filtered = (data || []).filter((p: { ativo?: boolean | null }) => p.ativo !== false)
        setDbProdutosConfigs(filtered)
      } catch (err) {
        console.error("Erro ao buscar tabelas de regras:", err)
      }
    }
    fetchConfigs()
  }, [])

  const handleSearchCEP = async () => {
    const cep = formData.cep.replace(/\D/g, "")
    if (cep.length !== 8) {
      toast.error("Por favor, informe um CEP válido com 8 dígitos.")
      return
    }
    setIsSearchingCEP(true)
    const loadingToast = toast.loading("Buscando endereço...")
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`)
      const data = await response.json()
      if (data.erro) {
        toast.error("CEP não encontrado.", { id: loadingToast })
      } else {
        setFormData(prev => ({
          ...prev,
          endereco: data.logradouro || prev.endereco,
          bairro: data.bairro || prev.bairro,
          cidade: data.localidade || prev.cidade,
          uf: data.uf || prev.uf
        }))
        toast.success("Endereço preenchido com sucesso!", { id: loadingToast })
      }
    } catch {
      toast.error("Erro ao conectar com o serviço de CEP.", { id: loadingToast })
    } finally {
      setIsSearchingCEP(false)
    }
  }

  // Helper to convert DD/MM/YYYY to YYYY-MM-DD for native input
  const toInputDate = (val: string) => {
    if (!val || !val.includes('/')) return val;
    const [d, m, y] = val.split('/');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  };

  // Helper to convert YYYY-MM-DD to DD/MM/YYYY for state
  const fromInputDate = (val: string) => {
    if (!val || !val.includes('-')) return val;
    const [y, m, d] = val.split('-');
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  };

  const handleFormChange = (field: string, value: string) => {
    let newValue = value
    if (field === "cep") {
      const digits = value.replace(/\D/g, "")
      if (digits.length <= 8) {
        if (digits.length > 5) newValue = `${digits.substring(0, 5)}-${digits.substring(5, 8)}`
        else newValue = digits
      } else return
    }
    if (["valor_parcela", "valor_operacao_operacional", "valor_cliente_operacional", "valor_producao_operacional", "margem_utilizada", "valor_producao"].includes(field)) {
      const digits = value.replace(/\D/g, "")
      if (digits) {
        const amount = parseFloat(digits) / 100
        newValue = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amount)
      } else newValue = ""
    }
    if (["nascimento", "data_emissao"].includes(field)) {
      const digits = value.replace(/\D/g, "")
      if (digits.length <= 8) {
        if (digits.length > 4) newValue = `${digits.substring(0, 2)}/${digits.substring(2, 4)}/${digits.substring(4, 8)}`
        else if (digits.length > 2) newValue = `${digits.substring(0, 2)}/${digits.substring(2, 4)}`
        else newValue = digits
      } else return
    }
    if (["tel_1", "tel_2", "tel_3"].includes(field)) {
      const digits = value.replace(/\D/g, "")
      if (digits.length <= 11) {
        if (digits.length > 2) {
          const part1 = digits.substring(0, 2), part2 = digits.substring(2, 7), part3 = digits.substring(7, 11)
          newValue = `(${part1}) ${part2}${part3 ? "-" + part3 : ""}`
        } else if (digits.length > 0) newValue = `(${digits}`
      } else return
    }
    setFormData(prev => {
      const updated = { ...prev, [field]: newValue }
      if (field === "margem_utilizada") updated.valor_parcela = newValue
      else if (field === "valor_parcela") updated.margem_utilizada = newValue
      
      // Operational field changes propagate to primary fields
      if (field === "valor_operacao_operacional") {
        updated.valor_cliente_operacional = newValue
        if (selectedProdPercent) {
          const rawOp = newValue.replace(/\D/g, "")
          if (rawOp) {
            const opValue = parseFloat(rawOp) / 100
            const prodValue = (opValue * selectedProdPercent) / 100
            updated.valor_producao_operacional = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(prodValue)
            updated.valor_producao = updated.valor_producao_operacional
          }
        }
      }

      if (field === "valor_producao_operacional") {
        updated.valor_producao = newValue
      }

      if (field === "valor_cliente_operacional") {
        // Updated requirement: Valor Cliente = Valor Operação
        updated.valor_operacao_operacional = newValue
        if (selectedProdPercent) {
          const rawVal = newValue.replace(/\D/g, "")
          if (rawVal) {
            const val = parseFloat(rawVal) / 100
            const prodValue = (val * selectedProdPercent) / 100
            updated.valor_producao_operacional = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(prodValue)
            updated.valor_producao = updated.valor_producao_operacional
          }
        }
      }

      if ((field === "margem_utilizada" || field === "valor_parcela") && selectedCoefValue) {
        const rawMargem = (field === "margem_utilizada" ? newValue : updated.margem_utilizada).replace(/\D/g, "")
        if (rawMargem && selectedCoefValue > 0) {
          const margemValue = parseFloat(rawMargem) / 100
          const valorOperacao = margemValue / selectedCoefValue
          
          const formattedOp = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valorOperacao)
          
          updated.valor_operacao_operacional = formattedOp
          updated.valor_cliente_operacional = formattedOp
          
          if (selectedProdPercent) {
            const valorProducao = (valorOperacao * selectedProdPercent) / 100
            const formattedProd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valorProducao)
            updated.valor_producao_operacional = formattedProd
            updated.valor_producao = formattedProd
          }
        } else {
          updated.valor_operacao_operacional = ""
          updated.valor_cliente_operacional = ""
          updated.valor_producao_operacional = ""
          updated.valor_producao = ""
        }
      }
      return updated
    })
  }

  const uploadFile = async (file: File, path: string) => {
    const fileExt = file.name.split('.').pop()
    const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`
    const fullPath = `${path}/${fileName}`
    const { error: uploadError } = await supabase.storage.from('propostas-attachments').upload(fullPath, file)
    if (uploadError) throw uploadError
    const { data } = supabase.storage.from('propostas-attachments').getPublicUrl(fullPath)
    return data.publicUrl
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        const blob = items[i].getAsFile();
        if (blob) files.push(new File([blob], `screenshot_${Date.now()}.png`, { type: blob.type }));
      }
    }
    if (files.length > 0) {
      setPastedImages(prev => [...prev, ...files]);
      toast.success(`${files.length} imagem(ns) colada(s)`);
    }
  };

  const handleUpdateProposal = async () => {
    setIsSaving(true)
    const loadingToast = toast.loading("Atualizando proposta...")
    try {
      const currentUser = user
      if (!currentUser) throw new Error("Usuário não autenticado")

      const fileUrls: { [key: string]: string | null } = {}
      for (const [key, file] of Object.entries(selectedFiles)) {
        if (file) fileUrls[key] = await uploadFile(file, `${currentUser.id}/${Date.now()}`)
      }

      const pastedUrls = []
      for (const file of pastedImages) pastedUrls.push(await uploadFile(file, `pasted/${currentUser.id}/${Date.now()}`))

      let finalObservations = formData.observacoes
      if (pastedUrls.length > 0) {
        finalObservations += "\n\n--- IMAGENS EM ANEXO ---\n" + pastedUrls.map((url, i) => `![Print ${i+1}](${url})`).join("\n")
      }

      const cleanMoney = (val: string) => {
        if (!val) return null
        const cleaned = val.replace(/[R$\s.]/g, "").replace(",", ".")
        return isNaN(parseFloat(cleaned)) ? null : parseFloat(cleaned)
      }

      const formatDate = (val: string) => {
        if (!val) return null
        const trimmed = val.trim()
        if (!trimmed) return null
        const upper = trimmed.toUpperCase()
        if (upper === "NÃO INFORMADO" || upper === "NAO INFORMADO" || upper === "N/A" || upper === "NULL" || upper === "UNDEFINED") {
          return null
        }
        try {
          const parts = trimmed.split('/')
          if (parts.length === 3) {
            const day = parts[0].padStart(2, '0')
            const month = parts[1].padStart(2, '0')
            const year = parts[2]
            if (year.length === 4 && !isNaN(Number(year)) && !isNaN(Number(month)) && !isNaN(Number(day))) {
              return `${year}-${month}-${day}`
            }
          }
          if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            return trimmed
          }
          return null
        } catch {
          return null
        }
      }

      const updateData: Record<string, string | number | null> = {
        updated_at: new Date().toISOString()
      };

      if (canEditFields) {
        Object.assign(updateData, {
          convenio: selection.convenio,
          banco: selection.banco,
          tipo_operacao: selection.operacao,
          cliente_cpf: formData.cpf.replace(/\D/g, ""),
          nome_cliente: formData.nome,
          data_nascimento: formatDate(formData.nascimento),
          origem: normalizeValidOrigem(formData.origem) || formData.origem,
          matricula: formData.matricula,
          naturalidade: formData.naturalidade,
          uf_naturalidade: formData.uf_naturalidade,
          identidade: formData.identidade,
          orgao_emissor: formData.orgao_emissor,
          uf_emissao: formData.uf_emissao,
          data_emissao: formatDate(formData.data_emissao),
          nome_pai: formData.nome_pai,
          nome_mae: formData.nome_mae,
          tel_residencial_1: formData.tel_1,
          tel_residencial_2: formData.tel_2,
          tel_comercial: formData.tel_3,
          tel_4: formData.tel_4,
          telefone_selecionado: (formData as any).telefone_selecionado || null,
          telefone_contato: (formData as any).telefone_selecionado ? ((formData as any)[(formData as any).telefone_selecionado] || null) : null,
          email: formData.email,
          cep: formData.cep,
          endereco: formData.endereco,
          numero: formData.numero,
          complemento: formData.complemento,
          bairro: formData.bairro,
          cidade: formData.cidade,
          uf: formData.uf,
          banco_cliente: formData.banco_cliente,
          chave_pix: formData.chave_pix,
          conta: formData.conta,
          agencia: formData.agencia,
          dv: formData.dv,
          tipo_conta: formData.tipo_conta,
          valor_parcela: cleanMoney(formData.valor_parcela),
          valor_operacao_operacional: cleanMoney(formData.valor_operacao_operacional),
          valor_cliente_operacional: cleanMoney(formData.valor_cliente_operacional),
          valor_producao_operacional: cleanMoney(formData.valor_producao_operacional),
          valor_producao: cleanMoney(formData.valor_producao),
          valor_operacao: cleanMoney(formData.valor_operacao_operacional),
          valor_cliente: cleanMoney(formData.valor_cliente_operacional),
          margem_utilizada: cleanMoney(formData.margem_utilizada),
          coeficiente_prazo: formData.coeficiente_prazo,
          comissao_banco_porcentagem: selectedComissaoPercent,
          comissao_banco_valor: (selectedComissaoPercent !== null && cleanMoney(formData.valor_operacao_operacional) !== null) 
            ? (cleanMoney(formData.valor_operacao_operacional)! * selectedComissaoPercent) / 100 
            : null,
          observacoes: finalObservations,
        });
      }

      if (canAttach) {
        Object.assign(updateData, {
          arquivo_rg_frente: fileUrls.frente || existingAttachments.frente,
          arquivo_rg_verso: fileUrls.verso || existingAttachments.verso,
          arquivo_contracheque: fileUrls.contracheque || existingAttachments.contracheque,
          arquivo_extrato: fileUrls.extrato || existingAttachments.extrato,
          arquivo_residencia: fileUrls.residencia || existingAttachments.residencia,
          arquivo_outros: fileUrls.outros || existingAttachments.outros,
          arquivo_outros_2: fileUrls.outros_2 || existingAttachments.outros_2,
          arquivo_outros_3: fileUrls.outros_3 || existingAttachments.outros_3,
          arquivo_outros_4: fileUrls.outros_4 || existingAttachments.outros_4,
        });
      }

      const { error } = await supabase.from('propostas').update(updateData).eq('id_lead', proposal.id_lead)

      if (error) throw error
      
      // Log de Histórico para Edição
      try {
        await supabase.from('historico_propostas').insert({
          proposta_id_lead: proposal.id_lead,
          usuario_id: currentUser.id,
          status_anterior: proposal.status,
          status_novo: proposal.status,
          descricao: "Dados da proposta atualizados pelo usuário",
          tipo: 'info',
          observacoes: "Edição de campos do formulário e/ou anexos.",
          created_at: new Date().toISOString()
        })
      } catch (histErr) {
        console.warn("Erro ao gravar histórico de edição:", histErr)
      }

      toast.success("Proposta atualizada com sucesso!", { id: loadingToast })

      // Sincroniza fechamento no Kanban se a proposta possuir ADE e Data de Digitação
      const effectiveAde = (updateData as any).ade || proposal.ade
      const effectiveDataDigitacao = (updateData as any).data_digitacao || proposal.data_digitacao || (proposal as any).created_at
      if (effectiveAde && effectiveDataDigitacao) {
        syncKanbanForClosedProposal({
          cliente_cpf: proposal.cliente_cpf,
          id_lead: proposal.id_lead,
          ade: effectiveAde,
          data_digitacao: effectiveDataDigitacao,
          status: (updateData as any).status || proposal.status,
          corretor_id: proposal.corretor_id,
          corretor: proposal.corretor,
          nome_corretor: proposal.nome_corretor,
          estagiario_colaborador_id: (proposal as any).estagiario_colaborador_id,
          estagiario_colaborador_nome: (proposal as any).estagiario_colaborador_nome,
          user_id: currentUser?.id
        })
      }
      if (_onRefresh) _onRefresh()
    } catch (error) {
      console.error("Erro ao atualizar:", error)
      toast.error("Erro ao atualizar proposta", { id: loadingToast })
    } finally {
      setIsSaving(false)
    }
  }

  const handleFileClick = (ref: React.RefObject<HTMLInputElement | null>) => ref.current?.click()
  const handleFileChange = (field: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null
    setSelectedFiles(prev => ({ ...prev, [field]: file }))
  }

  return (
    <div className="bg-slate-50/50 p-6 space-y-6 border-t border-slate-100">
      {/* Tabs */}
          <div className="flex justify-center gap-2">
            <Button 
              onClick={() => setActiveTab("visualizar")}
              className={cn(
                "h-8 px-4 text-[10px] font-bold uppercase tracking-widest transition-all",
                activeTab === "visualizar" 
                  ? "bg-[#00C853] hover:bg-[#00C853]/90 text-white shadow-md" 
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              )}
            >
              <Eye className="w-3.5 h-3.5 mr-2" />
              VISUALIZAR/EDITAR
            </Button>
            <Button 
              onClick={() => setActiveTab("historico")}
              className={cn(
                "h-8 px-4 text-[10px] font-bold uppercase tracking-widest transition-all",
                activeTab === "historico" 
                  ? "bg-[#00C853] hover:bg-[#00C853]/90 text-white shadow-md" 
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              )}
            >
              <History className="w-3.5 h-3.5 mr-2" />
              Histórico
            </Button>
            <Button 
              variant="outline"
              onClick={() => setIsFichaModalOpen(true)}
              className="h-8 px-4 text-[10px] font-bold uppercase tracking-widest bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            >
              <FileText className="w-3.5 h-3.5 mr-2" />
              Ficha Proposta
            </Button>
            <Button 
              onClick={() => setActiveTab("anexos")}
              className={cn(
                "h-8 px-4 text-[10px] font-bold uppercase tracking-widest transition-all",
                activeTab === "anexos" 
                  ? "bg-[#00C853] hover:bg-[#00C853]/90 text-white shadow-md" 
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              )}
            >
              <UploadCloud className="w-3.5 h-3.5 mr-2" />
              Anexos
            </Button>

            {(!isMonitoramento && (isAdmin || isDeveloper || isOperational)) && (
              <Button 
                onClick={() => setIsInterventionModalOpen(true)}
                className={cn(
                  "h-8 px-4 text-[10px] font-bold uppercase tracking-widest shadow-md transition-all flex items-center gap-1.5 text-white",
                  proposal.intervencao_operacional 
                    ? "bg-purple-600 hover:bg-purple-700 ring-2 ring-purple-300" 
                    : "bg-indigo-600 hover:bg-indigo-700"
                )}
                title="Redistribuir 50% da produção meta com o Operacional"
              >
                <GitFork className="w-3.5 h-3.5 mr-1 text-amber-300" />
                {getInterventionBadgeLabel(proposal)}
              </Button>
            )}

            {(proposal.status === "CANCELADO" || proposal.status?.toUpperCase().includes("CANCELAD")) && (
              <Button 
                onClick={handleCloneProposalInAccordion}
                disabled={isCloning}
                className="h-8 px-4 text-[10px] font-bold uppercase tracking-widest bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition-all flex items-center gap-1.5"
                title="Clonar esta proposta cancelada"
              >
                {isCloning ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                CLONAR PROPOSTA
              </Button>
            )}

            {/* Botão Deletar removido a pedido do usuário */}
          </div>

          <FichaPropostaModal 
            isOpen={isFichaModalOpen} 
            onClose={() => setIsFichaModalOpen(false)} 
            proposal={{
              ...proposal,
              cliente_cpf: formData.cpf,
              nome_cliente: formData.nome,
              data_nascimento: formData.nascimento ? formData.nascimento.split('/').reverse().join('-') : proposal.data_nascimento,
              matricula: formData.matricula,
              naturalidade: formData.naturalidade,
              uf_naturalidade: formData.uf_naturalidade,
              identidade: formData.identidade,
              orgao_emissor: formData.orgao_emissor,
              uf_emissao: formData.uf_emissao,
              data_emissao: formData.data_emissao ? formData.data_emissao.split('/').reverse().join('-') : proposal.data_emissao,
              nome_pai: formData.nome_pai,
              nome_mae: formData.nome_mae,
              tel_residencial_1: formData.tel_1,
              tel_residencial_2: formData.tel_2,
              tel_comercial: formData.tel_3,
              tel_4: formData.tel_4,
              telefone_selecionado: (formData as any).telefone_selecionado || proposal.telefone_selecionado,
              telefone_contato: (formData as any).telefone_selecionado ? ((formData as any)[(formData as any).telefone_selecionado] || null) : (proposal as any).telefone_contato,
              email: formData.email,
              cep: formData.cep,
              endereco: formData.endereco,
              numero: formData.numero,
              complemento: formData.complemento,
              bairro: formData.bairro,
              cidade: formData.cidade,
              uf: formData.uf,
              banco_cliente: formData.banco_cliente,
              chave_pix: formData.chave_pix,
              conta: formData.conta,
              agencia: formData.agencia,
              dv: formData.dv,
              tipo_conta: formData.tipo_conta,
              valor_parcela: parseFloat(formData.valor_parcela.replace(/[R$\s.]/g, "").replace(",", ".")) || proposal.valor_parcela,
              valor_operacao_operacional: parseFloat(formData.valor_operacao_operacional.replace(/[R$\s.]/g, "").replace(",", ".")) || proposal.valor_operacao_operacional,
              valor_cliente_operacional: parseFloat(formData.valor_cliente_operacional.replace(/[R$\s.]/g, "").replace(",", ".")) || proposal.valor_cliente_operacional,
              coeficiente_prazo: formData.coeficiente_prazo,
              prazo: selectedPrazoValue || undefined,
              coeficiente: selectedCoefValue || undefined,
              observacoes: formData.observacoes
            }} 
          />

          <FilePreviewModal 
            isOpen={isPreviewModalOpen}
            onClose={() => setIsPreviewModalOpen(false)}
            url={previewData.url}
            label={previewData.label}
            extension={previewData.extension}
          />

          {activeTab === "anexos" && (
            <div 
              id="section-anexos" 
              className="space-y-6 animate-in fade-in duration-500 min-h-[150px] border-t-2 border-slate-200 pt-8 mt-4 bg-slate-50/30 p-4 rounded-xl"
            >
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm relative">
            <button 
              onClick={() => setActiveTab("visualizar")}
              className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-900 transition-all border border-transparent hover:border-slate-200"
              title="Fechar Anexos"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-emerald-500/10 p-1.5 rounded-lg">
                <UploadCloud className="w-4 h-4 text-emerald-600" />
              </div>
              <h3 className="text-[11px] font-black text-slate-800 uppercase tracking-widest">
                Documentos em Anexo
              </h3>
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
              {Object.entries(existingAttachments).map(([key, url]) => {
                if (!url) return null
                const labelMap: { [key: string]: string } = {
                  frente: "RG/CNH (Frente)",
                  verso: "RG (Verso)",
                  contracheque: "Contracheque",
                  extrato: "Extrato",
                  residencia: "Comprovante de Residência",
                  outros: "Outro 1",
                  outros_2: "Outro 2",
                  outros_3: "Outro 3",
                  outros_4: "Outro 4"
                }
                const label = labelMap[key] || "Anexo"
                const extension = url.split('.').pop()?.split('?')[0].toUpperCase() || "PDF"

                return (
                  <button
                    key={key}
                    onClick={(e) => {
                      e.preventDefault()
                      setPreviewData({ url, label, extension })
                      setIsPreviewModalOpen(true)
                    }}
                    className="group relative bg-[#FAFAFA] p-4 rounded-xl border border-slate-200 hover:border-[#00C853] hover:bg-white hover:shadow-lg hover:shadow-[#00C853]/5 transition-all flex flex-col items-center text-center gap-3 w-full h-full"
                  >
                    <div className="bg-white w-14 h-14 flex items-center justify-center rounded-xl shadow-sm border border-slate-100 group-hover:scale-110 group-hover:rotate-2 transition-all relative overflow-hidden">
                      <div className="absolute inset-0 bg-gradient-to-br from-slate-50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      <FileText className="w-7 h-7 text-slate-400 group-hover:text-[#00C853] transition-colors relative z-10" />
                      <span className="absolute -bottom-0.5 -right-0.5 bg-slate-900 text-[6px] text-white px-1 py-0.5 font-black rounded-tl-md uppercase tracking-tighter z-20">{extension}</span>
                    </div>
                    <div className="flex flex-col min-w-0 w-full space-y-0.5">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-tight truncate leading-tight group-hover:text-[#00C853] transition-colors">
                        {label}
                      </span>
                      <div className="h-0.5 w-0 group-hover:w-full bg-[#00C853] transition-all duration-300 mx-auto rounded-full" />
                    </div>
                  </button>
                )
              })}

              {!Object.values(existingAttachments).some(url => !!url) && (
                <div className="col-span-full py-8 flex flex-col items-center justify-center text-slate-400 border border-dashed border-slate-200 rounded-lg bg-slate-50">
                  <FileText className="w-6 h-6 mb-2 opacity-20" />
                  <p className="text-[8px] font-black uppercase tracking-widest opacity-40">Sem anexos</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {(activeTab === "visualizar" || activeTab === "anexos") && (() => {
        const isPosVal = (v: any) => {
          if (v === null || v === undefined || v === "" || v === "--") return false;
          const num = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
          return !isNaN(num) && num > 0;
        };

        const candidateUserIds = [
          proposal.corretor_id ? String(proposal.corretor_id) : null,
          (proposal as any).estagiario_colaborador_id ? String((proposal as any).estagiario_colaborador_id) : null,
          user?.id ? String(user.id) : null
        ].filter(Boolean) as string[];

        const getSpecificPJCom = (mapObj: Record<string, any> | undefined) => {
          if (!mapObj) return undefined;
          for (const uid of candidateUserIds) {
            if (mapObj[uid] !== undefined && isPosVal(mapObj[uid])) {
              const v = mapObj[uid];
              return typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
            }
          }
          return undefined;
        };

        let comPjEfetivaPercent: number | undefined = undefined;
        let foundPrazo: number | undefined = selectedPrazoValue ?? (proposal.prazo ? Number(proposal.prazo) : undefined);
        let foundCoef: number | undefined = selectedCoefValue ?? (proposal.coeficiente ? Number(proposal.coeficiente) : undefined);

        const curBanco = selection.banco || proposal.banco || "";
        const curConvenio = selection.convenio || proposal.convenio || "";
        const curOperacao = selection.operacao || proposal.tipo_operacao || "";
        const curCoefPrazoStr = formData.coeficiente_prazo || proposal.coeficiente_prazo || "";

        if (dbProdutosConfigs.length > 0) {
          const filteredConfigs = (dbProdutosConfigs as ProdutoConfig[]).filter(config => {
            if (config.ativo === false) return false;
            const matchBanco = !curBanco || 
              dbBancos.find(b => b.id === config.banco_id || b.nome === config.banco_id)?.nome === curBanco ||
              dbBancos.find(b => b.nome === curBanco)?.id === config.banco_id ||
              config.banco_id === curBanco;
            const configConvNome = config.convenios?.nome || dbConvenios.find(c => c.id === config.convenio_id || c.nome === config.convenio_id)?.nome;
            const matchConvenio = !curConvenio || 
              isMatchingConvenio(configConvNome, curConvenio) ||
              dbConvenios.find(c => c.id === curConvenio)?.id === config.convenio_id ||
              config.convenio_id === curConvenio;
            const matchOperacao = !curOperacao || 
              (config.operacoes && Array.isArray(config.operacoes) && config.operacoes.some((op: string) => 
                op === curOperacao || 
                dbOperacoes.find(o => o.id === op)?.nome === curOperacao
              ));
            return matchBanco && matchConvenio && matchOperacao;
          });

          const configsToUse = filteredConfigs.length > 0 ? filteredConfigs : (dbProdutosConfigs as ProdutoConfig[]);

          let matchedRegra: any = null;
          let matchedConfig: any = null;

          if (curCoefPrazoStr) {
            const targetPrazoMatch = curCoefPrazoStr.match(/(\d+)\s*x/i);
            const targetPrazo = targetPrazoMatch ? parseInt(targetPrazoMatch[1], 10) : (foundPrazo || null);
            const targetCoefMatch = curCoefPrazoStr.match(/(?:x\s*[| ]\s*|\|\s*)([0-9]+[.,][0-9]+)/i) || curCoefPrazoStr.match(/([0-9]+[.,][0-9]+)/);
            const targetCoef = targetCoefMatch ? parseFloat(targetCoefMatch[1].replace(',', '.')) : (foundCoef || null);

            for (const config of configsToUse) {
              if (config.regras && config.regras.length > 0) {
                for (const r of config.regras) {
                  if (r.ativo === false) continue;
                  const pVal = typeof r.prazo === 'string' ? parseInt(r.prazo) : Number(r.prazo);
                  const cVal = typeof r.coeficiente === 'string' ? parseFloat(r.coeficiente.replace(',', '.')) : Number(r.coeficiente);
                  const label1 = config.nome_tabela 
                    ? `${config.nome_tabela} (${pVal}x | ${cVal})`
                    : `${config.convenios?.nome || 'Tabela'} - ${pVal}x ${cVal}`;
                  const label2 = `${config.convenios?.nome || 'Tabela'} - ${pVal}x ${cVal}`;
                  const label1Commas = config.nome_tabela 
                    ? `${config.nome_tabela} (${pVal}x | ${String(cVal).replace('.', ',')})`
                    : `${config.convenios?.nome || 'Tabela'} - ${pVal}x ${String(cVal).replace('.', ',')}`;

                  const isExact = curCoefPrazoStr === label1 || curCoefPrazoStr === label2 || curCoefPrazoStr === label1Commas;
                  const isMathMatch = targetPrazo !== null && targetCoef !== null && pVal === targetPrazo && Math.abs(cVal - targetCoef) < 0.0001;

                  if (isExact || isMathMatch) {
                    matchedRegra = r;
                    matchedConfig = config;
                    break;
                  }
                }
              } else {
                const pVal = typeof config.prazo === 'string' ? parseInt(config.prazo) : Number(config.prazo);
                const cVal = typeof config.coeficiente === 'string' ? parseFloat(config.coeficiente.toString().replace(',', '.')) : Number(config.coeficiente);
                const label1 = config.nome_tabela 
                  ? `${config.nome_tabela} (${pVal}x | ${cVal})`
                  : `${config.convenios?.nome || 'Tabela'} - ${pVal}x ${cVal}`;
                const label2 = `${config.convenios?.nome || 'Tabela'} - ${pVal}x ${cVal}`;
                const label1Commas = config.nome_tabela 
                  ? `${config.nome_tabela} (${pVal}x | ${String(cVal).replace('.', ',')})`
                  : `${config.convenios?.nome || 'Tabela'} - ${pVal}x ${String(cVal).replace('.', ',')}`;

                const isExact = curCoefPrazoStr === label1 || curCoefPrazoStr === label2 || curCoefPrazoStr === label1Commas;
                const isMathMatch = targetPrazo !== null && targetCoef !== null && pVal === targetPrazo && Math.abs(cVal - targetCoef) < 0.0001;

                if (isExact || isMathMatch) {
                  matchedConfig = config;
                }
              }
              if (matchedConfig) break;
            }
          }

          if (matchedConfig) {
            if (!foundPrazo && matchedRegra?.prazo) foundPrazo = typeof matchedRegra.prazo === 'string' ? parseInt(matchedRegra.prazo) : Number(matchedRegra.prazo);
            if (!foundPrazo && matchedConfig?.prazo) foundPrazo = typeof matchedConfig.prazo === 'string' ? parseInt(matchedConfig.prazo) : Number(matchedConfig.prazo);

            if (!foundCoef && matchedRegra?.coeficiente) foundCoef = typeof matchedRegra.coeficiente === 'string' ? parseFloat(matchedRegra.coeficiente.replace(',', '.')) : Number(matchedRegra.coeficiente);
            if (!foundCoef && matchedConfig?.coeficiente) foundCoef = typeof matchedConfig.coeficiente === 'string' ? parseFloat(matchedConfig.coeficiente.toString().replace(',', '.')) : Number(matchedConfig.coeficiente);

            let comPjVal = matchedRegra ? getSpecificPJCom(matchedRegra.comissoes_pj_corretores) : undefined;
            if (comPjVal === undefined && matchedRegra && isPosVal(matchedRegra.percentual_comissao_pj)) {
              comPjVal = typeof matchedRegra.percentual_comissao_pj === 'string' ? parseFloat(matchedRegra.percentual_comissao_pj.replace(',', '.')) : matchedRegra.percentual_comissao_pj;
            }
            if (comPjVal === undefined) {
              comPjVal = getSpecificPJCom(matchedConfig.comissoes_pj_corretores);
            }
            if (comPjVal === undefined && isPosVal(matchedConfig.percentual_comissao_pj)) {
              comPjVal = typeof matchedConfig.percentual_comissao_pj === 'string' ? parseFloat(matchedConfig.percentual_comissao_pj.replace(',', '.')) : matchedConfig.percentual_comissao_pj;
            }

            if (comPjVal !== undefined) {
              const rawComEmpresa = matchedRegra?.percentual_comissao !== undefined ? matchedRegra.percentual_comissao : matchedConfig.percentual_comissao;
              if (rawComEmpresa !== undefined && rawComEmpresa !== null && isPosVal(rawComEmpresa)) {
                const valCom = typeof rawComEmpresa === 'number' ? rawComEmpresa : parseFloat(String(rawComEmpresa).replace(',', '.'));
                comPjEfetivaPercent = parseFloat(((valCom * comPjVal) / 100).toFixed(2));
              } else {
                comPjEfetivaPercent = comPjVal;
              }
            }
          }
        }

        // Additional regex fallbacks if foundPrazo or foundCoef are missing
        if (!foundPrazo && curCoefPrazoStr) {
          const matchP = curCoefPrazoStr.match(/(\d+)x/i);
          if (matchP && matchP[1]) {
            foundPrazo = parseInt(matchP[1]);
          }
        }

        if (!foundCoef && curCoefPrazoStr) {
          const matchC = curCoefPrazoStr.match(/(?:\||\s|-)([0-9]+[.,][0-9]+)/);
          if (matchC && matchC[1]) {
            foundCoef = parseFloat(matchC[1].replace(',', '.'));
          }
        }

        if (comPjEfetivaPercent === undefined) {
          if (selectedComissaoPercent !== null && selectedComissaoPercent !== undefined && selectedComissaoPercent > 0) {
            comPjEfetivaPercent = selectedComissaoPercent;
          } else if (proposal.comissao_pj_porcentagem !== undefined && proposal.comissao_pj_porcentagem !== null && Number(proposal.comissao_pj_porcentagem) > 0) {
            comPjEfetivaPercent = Number(proposal.comissao_pj_porcentagem);
          } else if (proposal.comissao_corretor_porcentagem !== undefined && proposal.comissao_corretor_porcentagem !== null && Number(proposal.comissao_corretor_porcentagem) > 0) {
            comPjEfetivaPercent = Number(proposal.comissao_corretor_porcentagem);
          } else if (!isPJ && proposal.comissao_banco_porcentagem !== undefined && proposal.comissao_banco_porcentagem !== null && Number(proposal.comissao_banco_porcentagem) > 0) {
            comPjEfetivaPercent = Number(proposal.comissao_banco_porcentagem);
          }
        }

        const comissaoVal = comPjEfetivaPercent !== undefined ? `${comPjEfetivaPercent.toString().replace('.', ',')}%` : null;
        const prazoVal = foundPrazo ? `${foundPrazo}x` : null;
        const coefVal = foundCoef ? String(foundCoef).replace('.', ',') : null;

        return (
        <div className="space-y-12 animate-in fade-in duration-500 pb-10 max-h-[700px] overflow-y-auto pr-2 custom-scrollbar" onPaste={handlePaste}>
          <div className="flex flex-wrap md:flex-nowrap justify-center gap-2 md:gap-6 items-center bg-white py-4 px-6 md:px-8 rounded-2xl border border-slate-200 shadow-sm w-full max-w-5xl mx-auto overflow-x-auto mb-6 text-left">
            {isPJ ? (
              <>
                <div className="flex flex-col items-center md:items-start transition-all">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Operação</span>
                  <div className="flex items-center gap-1.5">
                    {canEditHeaderSelection ? (
                      <select
                        value={selection.operacao}
                        onChange={(e) => setSelection(prev => ({ ...prev, operacao: e.target.value }))}
                        className="h-8 px-2 rounded-lg bg-slate-50 text-[11px] font-black text-[#1A2B49] uppercase focus:outline-none cursor-pointer max-w-[280px]"
                      >
                        <option value="">Selecione a Operação</option>
                        {availableOperacoes.map(o => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                        {selection.operacao && !availableOperacoes.includes(selection.operacao) && (
                          <option value={selection.operacao}>{selection.operacao}</option>
                        )}
                      </select>
                    ) : (
                      <span className="text-[11px] font-black text-[#1A2B49] uppercase leading-tight text-center md:text-left max-w-[300px]">{selection.operacao || "-"}</span>
                    )}
                    {canEditHeaderSelection && (
                      <button
                        type="button"
                        onClick={handleSaveHeaderSelection}
                        disabled={isSavingHeader}
                        title="Salvar alterações"
                        className="h-8 w-8 min-w-[32px] ml-5 md:ml-7 bg-[#171717] hover:bg-[#171717]/90 text-white rounded-lg flex items-center justify-center shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingHeader ? (
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                        ) : (
                          <Save className="w-4 h-4 text-white" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-8 w-px bg-slate-100 hidden md:block" />

                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Convênio</span>
                  {canEditHeaderSelection ? (
                    <select
                      value={selection.convenio}
                      onChange={(e) => setSelection(prev => ({ ...prev, convenio: e.target.value }))}
                      className="h-8 px-2 rounded-lg bg-slate-50 text-[11px] font-black text-[#1A2B49] uppercase focus:outline-none cursor-pointer max-w-[200px]"
                    >
                      <option value="">Selecione Convênio</option>
                      {availableConvenios.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                      {selection.convenio && !availableConvenios.includes(selection.convenio) && (
                        <option value={selection.convenio}>{selection.convenio}</option>
                      )}
                    </select>
                  ) : (
                    <span className="text-[11px] font-black text-[#1A2B49] uppercase">{selection.convenio || "-"}</span>
                  )}
                </div>

                <div className="h-8 w-px bg-slate-100 hidden md:block" />

                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Banco</span>
                  {canEditHeaderSelection ? (
                    <select
                      value={selection.banco}
                      onChange={(e) => setSelection(prev => ({ ...prev, banco: e.target.value }))}
                      className="h-8 px-2 rounded-lg bg-slate-50 text-[11px] font-black text-[#1A2B49] uppercase focus:outline-none cursor-pointer max-w-[200px]"
                    >
                      <option value="">Selecione o Banco</option>
                      {availableBancos.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                      {selection.banco && !availableBancos.includes(selection.banco) && (
                        <option value={selection.banco}>{selection.banco}</option>
                      )}
                    </select>
                  ) : (
                    <span className="text-[11px] font-black text-[#1A2B49] uppercase">{selection.banco || "-"}</span>
                  )}
                </div>

                {comissaoVal && (
                  <>
                    <div className="h-8 w-px bg-slate-100 hidden md:block" />
                    <div className="flex flex-col items-center md:items-start bg-amber-50/80 border border-amber-200/60 px-3 py-1 rounded-lg">
                      <span className="text-[8px] font-bold text-amber-700/80 uppercase tracking-[0.2em] mb-0.5">Comissão</span>
                      <span className="text-[11px] font-black text-amber-900">{comissaoVal}</span>
                    </div>
                  </>
                )}

                {prazoVal && (
                  <>
                    <div className="h-8 w-px bg-slate-100 hidden md:block" />
                    <div className="flex flex-col items-center md:items-start bg-slate-100/80 border border-slate-200/60 px-3 py-1 rounded-lg">
                      <span className="text-[8px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-0.5">Prazo</span>
                      <span className="text-[11px] font-black text-slate-800">{prazoVal}</span>
                    </div>
                  </>
                )}

                {coefVal && (
                  <>
                    <div className="h-8 w-px bg-slate-100 hidden md:block" />
                    <div className="flex flex-col items-center md:items-start bg-slate-100/80 border border-slate-200/60 px-3 py-1 rounded-lg">
                      <span className="text-[8px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-0.5">COEF</span>
                      <span className="text-[11px] font-mono font-extrabold text-slate-800">{coefVal}</span>
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Convênio</span>
                  {canEditHeaderSelection ? (
                    <select
                      value={selection.convenio}
                      onChange={(e) => setSelection(prev => ({ ...prev, convenio: e.target.value }))}
                      className="h-8 px-2 rounded-lg bg-slate-50 text-[11px] font-black text-[#1A2B49] uppercase focus:outline-none cursor-pointer max-w-[200px]"
                    >
                      <option value="">Selecione Convênio</option>
                      {availableConvenios.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                      {selection.convenio && !availableConvenios.includes(selection.convenio) && (
                        <option value={selection.convenio}>{selection.convenio}</option>
                      )}
                    </select>
                  ) : (
                    <span className="text-[11px] font-black text-[#1A2B49] uppercase">{selection.convenio || "-"}</span>
                  )}
                </div>

                <div className="h-8 w-px bg-slate-100 hidden md:block" />

                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Banco</span>
                  {canEditHeaderSelection ? (
                    <select
                      value={selection.banco}
                      onChange={(e) => setSelection(prev => ({ ...prev, banco: e.target.value }))}
                      className="h-8 px-2 rounded-lg bg-slate-50 text-[11px] font-black text-[#1A2B49] uppercase focus:outline-none cursor-pointer max-w-[200px]"
                    >
                      <option value="">Selecione o Banco</option>
                      {availableBancos.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                      {selection.banco && !availableBancos.includes(selection.banco) && (
                        <option value={selection.banco}>{selection.banco}</option>
                      )}
                    </select>
                  ) : (
                    <span className="text-[11px] font-black text-[#1A2B49] uppercase">{selection.banco || "-"}</span>
                  )}
                </div>

                <div className="h-8 w-px bg-slate-100 hidden md:block" />

                <div className="flex flex-col items-center md:items-start transition-all">
                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Operação</span>
                  <div className="flex items-center gap-1.5">
                    {canEditHeaderSelection ? (
                      <select
                        value={selection.operacao}
                        onChange={(e) => setSelection(prev => ({ ...prev, operacao: e.target.value }))}
                        className="h-8 px-2 rounded-lg bg-slate-50 text-[11px] font-black text-[#1A2B49] uppercase focus:outline-none cursor-pointer max-w-[280px]"
                      >
                        <option value="">Selecione a Operação</option>
                        {availableOperacoes.map(o => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                        {selection.operacao && !availableOperacoes.includes(selection.operacao) && (
                          <option value={selection.operacao}>{selection.operacao}</option>
                        )}
                      </select>
                    ) : (
                      <span className="text-[11px] font-black text-[#1A2B49] uppercase leading-tight text-center md:text-left max-w-[300px]">{selection.operacao || "-"}</span>
                    )}
                    {canEditHeaderSelection && (
                      <button
                        type="button"
                        onClick={handleSaveHeaderSelection}
                        disabled={isSavingHeader}
                        title="Salvar alterações"
                        className="h-8 w-8 min-w-[32px] ml-5 md:ml-7 bg-[#171717] hover:bg-[#171717]/90 text-white rounded-lg flex items-center justify-center shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingHeader ? (
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                        ) : (
                          <Save className="w-4 h-4 text-white" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-12 shadow-sm text-left">
            {/* Top Info */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">ID Lead</label>
                <div className="flex items-center gap-2">
                  <span className="block text-xl font-black text-slate-900 tracking-tight py-1">
                    {formData.idLead}
                  </span>
                  {isProposalFromKanban(proposal) && (
                    <Badge className="bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0 rounded shadow-none">
                      Kanban
                    </Badge>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Origem do Cliente <span className="text-red-500">*</span></label>
                <select 
                  value={formData.origem}
                  onChange={(e) => handleFormChange("origem", e.target.value)}
                  disabled={!canEditFields}
                  className="w-full h-9 px-4 rounded-md border border-slate-100 bg-[#E8E8E8] text-[13px] font-medium focus:border-primary focus:outline-none transition-colors disabled:opacity-75 cursor-pointer disabled:cursor-not-allowed"
                >
                  <option value="">Selecione</option>
                  <option value="DISPARO">DISPARO</option>
                  <option value="TRÁFEGO">TRÁFEGO</option>
                  <option value="INDICAÇÃO">INDICAÇÃO</option>
                  <option value="CLIENTE DA CASA">CLIENTE DA CASA</option>
                  <option value="3C - DISCADOR">3C - DISCADOR</option>
                  <option value="LISTA MANUAL">LISTA MANUAL</option>
                  <option value="IA - 3C">IA - 3C</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Matrícula <span className="text-red-500">*</span></label>
                <Input 
                  value={formData.matricula}
                  onChange={(e) => handleFormChange("matricula", e.target.value)}
                  disabled={!canEditFields}
                  className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">ADE</label>
                <span className="block text-[13px] font-black text-slate-900 tracking-tight py-1">
                  {proposal.ade || "-"}
                </span>
              </div>
              {proposal.data_digitacao && (
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Data de Digitação</label>
                  <span className="block text-[13px] font-black text-[#00C853] tracking-tight py-1 italic">
                    {new Date(proposal.data_digitacao).toLocaleDateString('pt-BR')} {new Date(proposal.data_digitacao).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              )}
            </div>

            {/* Dados Pessoais */}
            <div className="space-y-10">
              <h3 className="text-center text-[11px] font-bold text-slate-900 uppercase tracking-[0.3em]">DADOS PESSOAIS</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
                <div className="md:col-span-1 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">CPF</label>
                  <Input 
                    value={formData.cpf}
                    onChange={(e) => handleFormChange("cpf", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Nome</label>
                  <Input 
                    value={formData.nome}
                    onChange={(e) => handleFormChange("nome", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Data de Nascimento</label>
                  <div className="relative">
                    <Input 
                      type="date"
                      value={toInputDate(formData.nascimento)}
                      onChange={(e) => handleFormChange("nascimento", fromInputDate(e.target.value))}
                      disabled={!canEditFields}
                      className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors px-3 text-[11px] font-normal text-slate-600 appearance-none disabled:opacity-75" 
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Naturalidade</label>
                  <Input 
                    value={formData.naturalidade}
                    onChange={(e) => handleFormChange("naturalidade", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">UF Naturalidade</label>
                  <select 
                    value={formData.uf_naturalidade}
                    onChange={(e) => handleFormChange("uf_naturalidade", e.target.value)}
                    disabled={!canEditFields}
                    className="w-full h-9 px-4 rounded-md border border-slate-300 bg-[#E8E8E8] text-[13px] font-medium focus:border-primary focus:outline-none transition-colors disabled:opacity-75 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <option value="">Selecione</option>
                    {["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(uf => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Identidade</label>
                  <Input 
                    value={formData.identidade}
                    onChange={(e) => handleFormChange("identidade", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Órgão Emissor</label>
                  <Input 
                    value={formData.orgao_emissor}
                    onChange={(e) => handleFormChange("orgao_emissor", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">UF Emissão</label>
                  <select 
                    value={formData.uf_emissao}
                    onChange={(e) => handleFormChange("uf_emissao", e.target.value)}
                    disabled={!canEditFields}
                    className="w-full h-9 px-4 rounded-md border border-slate-300 bg-[#E8E8E8] text-[13px] font-medium focus:border-primary focus:outline-none transition-colors disabled:opacity-75 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <option value="">Selecione</option>
                    {["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(uf => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Data de Emissão</label>
                  <div className="relative">
                    <Input 
                      type="date"
                      value={toInputDate(formData.data_emissao)}
                      onChange={(e) => handleFormChange("data_emissao", fromInputDate(e.target.value))}
                      disabled={!canEditFields}
                      className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors px-3 text-[11px] font-normal text-slate-600 appearance-none disabled:opacity-75" 
                    />
                  </div>
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Nome do Pai</label>
                  <Input 
                    value={formData.nome_pai}
                    onChange={(e) => handleFormChange("nome_pai", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Nome da Mãe</label>
                  <Input 
                    value={formData.nome_mae}
                    onChange={(e) => handleFormChange("nome_mae", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>

                {[
                  { key: 'tel_1' as const, label: 'Telefone 1' },
                  { key: 'tel_2' as const, label: 'Telefone 2' },
                  { key: 'tel_3' as const, label: 'Telefone 3' },
                  { key: 'tel_4' as const, label: 'Telefone 4' }
                ].map((item) => {
                  const val = formData[item.key] || "";
                  const selected = isSelectedPhone(item.key, val);
                  return (
                    <div key={item.key} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className={cn(
                          "text-[10px] font-bold uppercase tracking-widest",
                          selected ? "text-[#00875a]" : "text-black/90"
                        )}>
                          {item.label}
                        </label>
                        {selected && (
                          <span className="text-[9px] font-extrabold bg-[#e6f7f0] text-[#00875a] border border-[#00875a] px-2 py-0.5 rounded-full uppercase tracking-wider select-none">
                            SELECIONADO
                          </span>
                        )}
                      </div>
                      <Input 
                        value={val}
                        onChange={(e) => handleFormChange(item.key, e.target.value)}
                        onFocus={() => handleFormChange("telefone_selecionado", item.key)}
                        disabled={!canEditFields}
                        placeholder={item.key === 'tel_4' ? "(00) 00000-0000" : ""}
                        className={cn(
                          "h-9 transition-all text-[12px]",
                          selected ? (
                            "bg-[#e6f7f0] border-2 border-[#00b074] text-[#005c3b] font-bold shadow-sm focus:border-[#00b074] focus:ring-1 focus:ring-[#00b074]"
                          ) : (
                            "border-slate-100 bg-[#E8E8E8] focus:border-primary text-slate-800"
                          ),
                          !canEditFields && "opacity-75 disabled:cursor-not-allowed"
                        )}
                      />
                    </div>
                  );
                })}
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">E-MAIL</label>
                  <Input 
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleFormChange("email", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">CEP</label>
                  <div className="flex gap-2">
                    <Input 
                      value={formData.cep}
                      onChange={(e) => handleFormChange("cep", e.target.value)}
                      disabled={!canEditFields}
                      className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                      placeholder="00000-000"
                    />
                    <button 
                      type="button" 
                      disabled={isSearchingCEP || !canEditFields}
                      onClick={handleSearchCEP}
                      className="text-[10px] font-bold text-primary italic whitespace-nowrap hover:underline disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                    >
                      {isSearchingCEP ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                      Buscar CEP
                    </button>
                  </div>
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Endereço</label>
                  <Input 
                    value={formData.endereco}
                    onChange={(e) => handleFormChange("endereco", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Número</label>
                  <Input 
                    value={formData.numero}
                    onChange={(e) => handleFormChange("numero", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Complemento</label>
                  <Input 
                    value={formData.complemento}
                    onChange={(e) => handleFormChange("complemento", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Bairro</label>
                  <Input 
                    value={formData.bairro}
                    onChange={(e) => handleFormChange("bairro", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Cidade</label>
                  <Input 
                    value={formData.cidade}
                    onChange={(e) => handleFormChange("cidade", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">UF</label>
                  <select 
                    value={formData.uf}
                    onChange={(e) => handleFormChange("uf", e.target.value)}
                    disabled={!canEditFields}
                    className="w-full h-9 px-4 rounded-md border border-slate-300 bg-[#E8E8E8] text-[13px] font-medium focus:border-primary focus:outline-none transition-colors disabled:opacity-75 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <option value="">Selecione</option>
                    {["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(uf => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Dados Bancários */}
            <div className="space-y-10">
              <h3 className="text-center text-[11px] font-bold text-slate-900 uppercase tracking-[0.3em]">DADOS BANCÁRIOS</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Banco</label>
                  <Input 
                    value={formData.banco_cliente}
                    onChange={(e) => handleFormChange("banco_cliente", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">CHAVE PIX</label>
                  <Input 
                    value={formData.chave_pix}
                    onChange={(e) => handleFormChange("chave_pix", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Agência</label>
                  <Input 
                    value={formData.agencia}
                    onChange={(e) => handleFormChange("agencia", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Conta</label>
                  <Input 
                    value={formData.conta}
                    onChange={(e) => handleFormChange("conta", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">DV</label>
                  <Input 
                    value={formData.dv}
                    onChange={(e) => handleFormChange("dv", e.target.value)}
                    disabled={!canEditFields}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Tipo de Conta</label>
                  <select 
                    value={formData.tipo_conta}
                    onChange={(e) => handleFormChange("tipo_conta", e.target.value)}
                    disabled={!canEditFields}
                    className="w-full h-9 px-4 rounded-md border border-slate-300 bg-[#E8E8E8] text-[13px] font-medium focus:border-primary focus:outline-none transition-colors disabled:opacity-75 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <option value="">Selecione</option>
                    <option value="corrente">CORRENTE</option>
                    <option value="poupanca">POUPANÇA</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Dados da Operação */}
            <div className="space-y-10">
              <h3 className="text-center text-[11px] font-bold text-slate-900 uppercase tracking-[0.3em]">DADOS DA OPERAÇÃO</h3>
              
              {!isCorretor && (
                <div className="bg-[#FEFCE8] border border-amber-100 rounded-xl p-8 space-y-6 shadow-sm ring-1 ring-amber-200/50">
                  <p className="text-[11px] font-medium text-slate-600 leading-relaxed italic">
                    <span className="font-bold text-slate-900 not-italic">Operacional:</span> Preencha os campos abaixo em caso de divergência nos valores informados pelo corretor do valores do banco. Salvar valor operacional atualizará somente os campos abaixo.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-8 items-end">
                    <div className="space-y-2">
                       <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Parcela</label>
                      <Input 
                        id="operacional-valor-parcela"
                        value={formData.valor_parcela}
                        onChange={(e) => handleFormChange("valor_parcela", e.target.value)}
                        disabled={!isFinancialEditor && !canEditFields}
                        className="h-9 border-amber-200/50 bg-white/50 focus:border-primary transition-colors disabled:opacity-75" 
                        placeholder="R$ 0,00" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Valor Operação</label>
                      <Input 
                        id="operacional-valor-operacao"
                        value={formData.valor_operacao_operacional}
                        onChange={(e) => handleFormChange("valor_operacao_operacional", e.target.value)}
                        disabled={!isFinancialEditor && !canEditFields}
                        className="h-9 border-amber-200/50 bg-white/50 focus:border-primary transition-colors disabled:opacity-75" 
                        placeholder="R$ 0,00" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Valor Cliente</label>
                      <Input 
                        id="operacional-valor-cliente"
                        value={formData.valor_cliente_operacional}
                        onChange={(e) => handleFormChange("valor_cliente_operacional", e.target.value)}
                        disabled={!isFinancialEditor && !canEditFields}
                        className="h-9 border-amber-200/50 bg-white/50 focus:border-primary transition-colors disabled:opacity-75" 
                        placeholder="R$ 0,00" 
                      />
                    </div>
                    <Button 
                      id="save-divergencia-operacional"
                      onClick={handleUpdateProposal} 
                      className="h-9 bg-[#171717] hover:bg-[#171717]/90 text-white w-full md:w-12 p-0 shadow-lg shadow-slate-200"
                      disabled={isSaving}
                    >
                      {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Margem Utilizada</label>
                  <Input 
                    value={formData.margem_utilizada}
                    onChange={(e) => handleFormChange("margem_utilizada", e.target.value)}
                    disabled={!isFinancialEditor && (!isCorretor ? true : !canEditFields)}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                    placeholder="R$ 0,00" 
                  />
                </div>
                <div className="space-y-2 relative" ref={coefDropdownRef}>
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Coeficiente e Prazo</label>
                  <div 
                    className={cn(
                      "h-9 px-4 rounded-md border border-slate-800 bg-[#171717] flex items-center justify-between cursor-pointer focus-within:ring-2 focus-within:ring-primary/20 transition-all",
                      isCoefDropdownOpen && "ring-2 ring-primary/20 border-primary",
                      (!isFinancialEditor && (!isCorretor || !canEditFields)) && "opacity-75 cursor-not-allowed pointer-events-none"
                    )}
                    onClick={() => (isFinancialEditor || (isCorretor && canEditFields)) && setIsCoefDropdownOpen(!isCoefDropdownOpen)}
                  >
                    <span className="text-[13px] font-medium text-white truncate">
                      {formData.coeficiente_prazo || "Selecione uma tabela"}
                    </span>
                    <ChevronDown className={cn("w-4 h-4 text-white/70 transition-transform", isCoefDropdownOpen && "rotate-180")} />
                  </div>

                  {isCoefDropdownOpen && (
                    <div className="absolute top-full left-0 w-full mt-1 bg-white border border-slate-100 rounded-xl shadow-2xl z-[50] animate-in fade-in slide-in-from-top-2 duration-200 overflow-hidden flex flex-col max-h-[300px]">
                      <div className="p-2 border-b border-slate-50 bg-slate-50/50 sticky top-0 z-10">
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                          <input 
                            autoFocus
                            type="text"
                            placeholder="Buscar tabela..."
                            className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                            value={coefSearchTerm}
                            onChange={(e) => setCoefSearchTerm(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="overflow-y-auto custom-scrollbar p-1">
                        {(() => {
                          const bancoId = dbBancos.find(b => b.nome === selection.banco)?.id
                          const operacaoId = dbOperacoes.find(o => o.nome === selection.operacao)?.id

                          const options = (dbProdutosConfigs as ProdutoConfig[]).flatMap(config => {
                            // Aplicar mesma regra de filtragem da área 'DIGITAR PROPOSTA'
                            const configConvNome = config.convenios?.nome || dbConvenios.find(c => c.id === config.convenio_id)?.nome;
                            const matchBanco = !selection.banco || 
                              config.banco_id === bancoId || 
                              config.banco_id === selection.banco ||
                              dbBancos.find(b => b.id === config.banco_id)?.nome === selection.banco;
                            const matchConvenio = !selection.convenio || 
                              isMatchingConvenio(configConvNome, selection.convenio) || 
                              config.convenio_id === selection.convenio;
                            const matchOperacao = !selection.operacao || !operacaoId || (
                              config.operacoes && Array.isArray(config.operacoes) && config.operacoes.some(op => 
                                op === operacaoId || 
                                op === selection.operacao || 
                                dbOperacoes.find(o => o.id === op)?.nome === selection.operacao
                              )
                            );
                            
                            if (!matchBanco || !matchConvenio || !matchOperacao) return [];

                            if (config.regras && config.regras.length > 0) {
                              return config.regras
                                .filter((r: Regra) => r.ativo !== false)
                                .map((regra: Regra, idx: number) => ({
                                  id: `${config.id}-rule-${idx}`,
                                  nome_tabela: config.nome_tabela,
                                  convenioNome: configConvNome,
                                  prazo: typeof regra.prazo === 'string' ? parseInt(regra.prazo) : regra.prazo,
                                  coeficiente: typeof regra.coeficiente === 'string' ? parseFloat(regra.coeficiente.replace(',', '.')) : regra.coeficiente,
                                  percentual_producao: typeof regra.percentual_producao === 'string' ? parseFloat(regra.percentual_producao.replace(',', '.')) : regra.percentual_producao,
                                  percentual_comissao: regra.percentual_comissao !== undefined ? (typeof regra.percentual_comissao === 'string' ? parseFloat(regra.percentual_comissao.replace(',', '.')) : regra.percentual_comissao) : undefined,
                                }));
                            }
                            return [{
                              id: config.id,
                              nome_tabela: config.nome_tabela,
                              convenioNome: configConvNome,
                              prazo: config.prazo || 0,
                              coeficiente: config.coeficiente || 0,
                              percentual_producao: config.percentual_producao || 0,
                              percentual_comissao: config.percentual_comissao || undefined,
                            }];
                          }).filter(opt => {
                            const isPrefSp = (opt.convenioNome && /pref.*sao paulo|prefeitura/i.test(opt.convenioNome)) || 
                              (opt.nome_tabela && /pref.*sao paulo|prefeitura/i.test(opt.nome_tabela));
                            const aliasStr = isPrefSp ? ' prefeitura sp prefeitura de sao paulo pref sp pmsp' : '';
                            const searchStr = `${opt.nome_tabela || ''} ${opt.prazo || ''} ${opt.coeficiente || ''} ${opt.convenioNome || ''}${aliasStr}`.toLowerCase()
                            return searchStr.includes(coefSearchTerm.toLowerCase())
                          });

                          if (options.length === 0) {
                            return (
                              <div className="px-3 py-4 text-center text-[10px] text-slate-400 italic font-bold uppercase tracking-widest">
                                Nenhuma tabela encontrada
                              </div>
                            );
                          }

                          return options.map((option) => {
                            const label = option.nome_tabela 
                              ? `${option.nome_tabela} (${option.prazo}x | ${option.coeficiente})`
                              : `${option.convenioNome || 'Tabela'} - ${option.prazo}x ${option.coeficiente}`;
                            
                            return (
                              <div
                                key={option.id}
                                onClick={() => {
                                  handleFormChange("coeficiente_prazo", label)
                                  setSelectedCoefValue(option.coeficiente)
                                  setSelectedPrazoValue(option.prazo)
                                  setSelectedProdPercent(option.percentual_producao)
                                  
                                  // Auto-calculate Valor Operação (Margin / Coef)
                                  let currentValorOp = 0
                                  if (formData.margem_utilizada && option.coeficiente) {
                                    const rawMargem = formData.margem_utilizada.replace(/\D/g, "")
                                    const margemValue = parseFloat(rawMargem) / 100
                                    currentValorOp = margemValue / option.coeficiente
                                    const formattedOp = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(currentValorOp)
                                    handleFormChange("valor_operacao_operacional", formattedOp)
                                    handleFormChange("valor_cliente_operacional", formattedOp)
                                  } else if (formData.valor_operacao_operacional) {
                                    currentValorOp = parseFloat(formData.valor_operacao_operacional.replace(/\D/g, "")) / 100
                                  }

                                  // Auto-calculate production value based on Valor Operação
                                  if (currentValorOp && option.percentual_producao) {
                                    const valorProducao = (currentValorOp * option.percentual_producao) / 100
                                    const formatted = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valorProducao)
                                    handleFormChange("valor_producao_operacional", formatted)
                                    handleFormChange("valor_producao", formatted)
                                  }

                                  setIsCoefDropdownOpen(false)
                                  setCoefSearchTerm("")
                                }}
                                className={cn(
                                  "px-3 py-2.5 rounded-lg text-[11px] font-bold uppercase transition-all cursor-pointer flex flex-col gap-0.5 border-b border-slate-50 last:border-0",
                                  formData.coeficiente_prazo === label ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-50"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span>{option.nome_tabela || option.convenioNome || 'Tabela'}</span>
                                  {formData.coeficiente_prazo === label && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </div>
                                <span className={cn(
                                  "text-[9px] font-medium lowercase tracking-normal",
                                  formData.coeficiente_prazo === label ? "text-white/80" : "text-slate-400"
                                )}>
                                  prazo: {option.prazo}x | coef: {option.coeficiente}
                                </span>
                              </div>
                            )
                          });
                        })()}
                      </div>
                    </div>
                  )}
                </div>
                {!isPJ && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Valor Produção</label>
                    <Input 
                      value={formData.valor_producao}
                      onChange={(e) => handleFormChange("valor_producao", e.target.value)}
                      disabled={!isFinancialEditor && (!isCorretor ? true : !canEditFields)}
                      className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                      placeholder="R$ 0,00" 
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Parcela</label>
                  <Input 
                    value={formData.valor_parcela}
                    onChange={(e) => handleFormChange("valor_parcela", e.target.value)}
                    disabled={!isFinancialEditor && (!isCorretor ? true : !canEditFields)}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                    placeholder="R$ 0,00" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Valor Operação</label>
                  <Input 
                    value={formData.valor_operacao_operacional}
                    onChange={(e) => handleFormChange("valor_operacao_operacional", e.target.value)}
                    disabled={!isFinancialEditor && (!isCorretor ? true : !canEditFields)}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                    placeholder="R$ 0,00" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Valor Cliente</label>
                  <Input 
                    value={formData.valor_cliente_operacional}
                    onChange={(e) => handleFormChange("valor_cliente_operacional", e.target.value)}
                    disabled={!isFinancialEditor && (!isCorretor ? true : !canEditFields)}
                    className="h-9 border-slate-100 bg-[#E8E8E8] focus:border-primary transition-colors disabled:opacity-75" 
                    placeholder="R$ 0,00" 
                  />
                </div>
              </div>
            </div>

            {/* Outras Informações */}
            <div className="space-y-10">
              <h3 className="text-center text-[11px] font-bold text-slate-900 uppercase tracking-[0.3em]">OUTRAS INFORMAÇÕES</h3>
              <div className="space-y-3">
                <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest">Observações</label>
                <div className="border border-slate-100 rounded-lg overflow-hidden focus-within:border-primary transition-colors">
                  <textarea 
                    value={formData.observacoes}
                    onChange={(e) => handleFormChange("observacoes", e.target.value)}
                    disabled={!canEditFields}
                    className="w-full p-6 text-[14px] font-medium focus:outline-none min-h-[200px] bg-[#E8E8E8] disabled:opacity-75" 
                    placeholder="Digite suas observações aqui..."
                  />
                </div>
              </div>
            </div>

            {/* Anexos Editáveis */}
            <div className="space-y-8">
              <div className="text-center space-y-2">
                <h3 className="text-[11px] font-bold text-slate-900 uppercase tracking-[0.3em]">ANEXAR DOCUMENTOS</h3>
                <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Anexar RG VERSO somente se não tiver enviado um CNH.</p>
              </div>

              {pastedImages.length > 0 && (
                <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 flex flex-wrap gap-3">
                  {pastedImages.map((file, idx) => (
                    <div key={idx} className="relative group w-16 h-16 rounded-lg border border-emerald-200 overflow-hidden bg-white shadow-sm">
                      <Image 
                        src={URL.createObjectURL(file)} 
                        alt="Pasted" 
                        width={64} 
                        height={64} 
                        className="w-full h-full object-cover" 
                        unoptimized
                        referrerPolicy="no-referrer"
                      />
                      <button onClick={() => setPastedImages(prev => prev.filter((_, i) => i !== idx))} className="absolute top-0 right-0 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"><X className="w-3 h-3" /></button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[
                  { label: "RG ou CNH (FRENTE)", id: "frente", ref: fileRefs.frente },
                  { label: "RG (VERSO)", id: "verso", ref: fileRefs.verso },
                  { label: "CONTRA CHEQUE", id: "contracheque", ref: fileRefs.contracheque },
                  { label: "EXTRATO DE CONSIGNAÇÃO", id: "extrato", ref: fileRefs.extrato },
                  { label: "COMPROVANTE DE RESIDÊNCIA", id: "residencia", ref: fileRefs.residencia },
                  { label: "OUTROS", id: "outros", ref: fileRefs.outros },
                  { label: "OUTROS", id: "outros_2", ref: fileRefs.outros_2 },
                  { label: "OUTROS", id: "outros_3", ref: fileRefs.outros_3 },
                  { label: "OUTROS", id: "outros_4", ref: fileRefs.outros_4 }
                ].map((field) => (
                  <div key={field.id} className="space-y-2">
                    <label className="text-[10px] font-bold text-black/90 uppercase tracking-widest block">{field.label}</label>
                    <div 
                      onClick={() => canAttach && handleFileClick(field.ref)}
                      className={cn(
                        "w-full h-11 px-4 rounded-lg border text-[12px] flex items-center gap-3 cursor-pointer transition-all",
                        selectedFiles[field.id]
                          ? "bg-[#171717] text-white border-[#171717] shadow-lg"
                          : "bg-[#E8E8E8] text-slate-500 border-slate-100 hover:bg-slate-200",
                        !canAttach && "opacity-50 cursor-not-allowed pointer-events-none"
                      )}
                    >
                      <UploadCloud className={cn("w-5 h-5", selectedFiles[field.id] ? "text-white" : "text-slate-400")} />
                      <span className="truncate font-medium flex-1">
                        {selectedFiles[field.id] ? selectedFiles[field.id]?.name : "Selecionar arquivo..."}
                      </span>
                      {selectedFiles[field.id] && canAttach && (
                        <button 
                          onClick={(e) => { 
                            e.stopPropagation(); 
                            setSelectedFiles(prev => ({ ...prev, [field.id]: null })); 
                          }} 
                          className="p-1 hover:bg-white/10 rounded-full"
                        >
                          <X className="w-4 h-4 text-white/70" />
                        </button>
                      )}
                    </div>
                    <input type="file" ref={field.ref} className="hidden" onChange={(e) => handleFileChange(field.id, e)} />
                  </div>
                ))}
              </div>
            </div>

            {canSave && (
              <div className="flex justify-center pt-8">
                <Button 
                  onClick={handleUpdateProposal}
                  disabled={isSaving}
                  className="w-full max-w-md h-12 bg-[#171717] hover:bg-[#171717]/90 text-white text-[12px] font-bold uppercase tracking-widest shadow-xl transition-all hover:scale-[1.02]"
                >
                  {isSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> SALVANDO...</> : "SALVAR ALTERAÇÕES"}
                </Button>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {activeTab === "historico" && (
        <div className="space-y-8 animate-in fade-in duration-500 max-h-[700px] overflow-y-auto pb-10 px-4 custom-scrollbar border-t border-slate-100 pt-8">
          <div className="flex flex-col items-center">
            <h3 className="text-[12px] font-bold text-slate-800 uppercase tracking-[0.2em] mb-2">Rastreamento do Contrato</h3>
            <div className="w-full h-px bg-slate-100 max-w-2xl" />
          </div>

          {isLoadingHistory ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-primary/30" />
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Carregando Histórico...</span>
            </div>
          ) : (
            <div className="relative pt-4">
              {/* Central Line */}
              <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-1 bg-slate-200/60" />
              
              <div className="space-y-12 relative">
                {history.length > 0 ? history.map((event, index) => {
                  const isEven = index % 2 === 0;
                  const stepNumber = history.length - index;
                  
                  // Logic for status colors
                  let statusColor = "bg-[#D1D5DB]"; // Gray
                  const upperStatus = (event.status_novo || "").toUpperCase();
                  if (upperStatus.includes("PAGO") || upperStatus.includes("FINALIZADO") || upperStatus.includes("CONCLUÍDO")) {
                    statusColor = "bg-[#43A047]"; // Green
                  } else if (upperStatus.includes("BANCO") || upperStatus.includes("PENDENTE") || upperStatus.includes("REPROVADO") || upperStatus.includes("INCONSISTÊNCIA")) {
                    statusColor = "bg-[#FB8C00]"; // Orange
                  } else if (event.tipo === 'info' || upperStatus.includes("DIGITAÇÃO") || upperStatus.includes("AGUARDANDO")) {
                    statusColor = "bg-[#039BE5]"; // Blue
                  } else if (index === history.length - 1) {
                    statusColor = "bg-slate-400"; // Gray for first step
                  }

                  const formattedDate = formatHistoryDate(event.created_at);

                  return (
                    <div key={event.id} className="grid grid-cols-[1fr_auto_1fr] items-start w-full">
                      {/* Left Side */}
                      <div className={cn("px-4", isEven ? "text-right" : "")}>
                        {isEven ? (
                          <div className="space-y-0.5">
                            <p className="text-[11px] font-black text-slate-900">{formattedDate.date}</p>
                            <p className="text-[10px] font-medium text-slate-500">{formattedDate.time}</p>
                          </div>
                        ) : (
                          <HistoryCard 
                            event={event} 
                            usersMap={usersMap} 
                            isAuthorized={isAdmin || isDeveloper || isOperational} 
                          />
                        )}
                      </div>

                      {/* Center Badge */}
                      <div className="relative z-10 flex flex-col items-center">
                        <div className={cn(
                          "w-10 h-10 rounded-full border-4 border-white shadow-md flex items-center justify-center text-[13px] font-black text-white transition-transform hover:scale-110",
                          statusColor
                        )}>
                          {stepNumber}
                        </div>
                      </div>

                      {/* Right Side */}
                      <div className={cn("px-4", !isEven ? "text-left" : "")}>
                        {!isEven ? (
                          <div className="space-y-0.5">
                            <p className="text-[11px] font-black text-slate-900">{formattedDate.date}</p>
                            <p className="text-[10px] font-medium text-slate-500">{formattedDate.time}</p>
                          </div>
                        ) : (
                          <HistoryCard 
                            event={event} 
                            usersMap={usersMap} 
                            isAuthorized={isAdmin || isDeveloper || isOperational} 
                          />
                        )}
                      </div>
                    </div>
                  );
                }) : (
                  <div className="text-center py-20 relative z-10">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] bg-white px-4 py-2 rounded-full inline-block border border-slate-100">
                      Nenhum histórico encontrado
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <IntervencaoOperacionalModal
        isOpen={isInterventionModalOpen}
        onClose={() => setIsInterventionModalOpen(false)}
        proposal={proposal}
        onSuccess={() => {
          if (_onRefresh) _onRefresh()
        }}
      />

    </div>
  )
}

function formatHistoryDate(dateVal: string | Date | undefined | null) {
  if (!dateVal) return { date: "---", time: "---" };
  
  let d: Date;
  if (typeof dateVal === 'string') {
    let str = dateVal.trim();
    if (!str.includes('T') && str.includes(' ')) {
      str = str.replace(' ', 'T');
    }
    // Verificar se possui informação explícita de fuso horário (Z, +, ou - após a parte da data YYYY-MM-DD)
    const hasTimezone = str.endsWith('Z') || str.includes('+') || (str.indexOf('-', 10) > 10);
    if (!hasTimezone) {
      str = str + '-03:00';
    }
    d = new Date(str);
  } else {
    d = new Date(dateVal);
  }

  if (isNaN(d.getTime())) return { date: "---", time: "---" };

  const date = d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const time = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

  return { date, time };
}

function HistoryCard({ event, usersMap, isAuthorized }: { event: HistoryItem; usersMap: Map<string, string>; isAuthorized: boolean }) {
  const isUuid = (val: string | null | undefined) => !!val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());

  let rawName = usersMap.get(event.usuario_id) || usersMap.get(event.usuario_id?.toLowerCase() || "");

  let userName = "SISTEMA";
  if (rawName && !isUuid(rawName)) {
    userName = rawName;
  } else if (event.usuario_id && !isUuid(event.usuario_id) && event.usuario_id !== 'system' && event.usuario_id !== 'sistema') {
    userName = event.usuario_id;
  } else if (event.usuario_id && isUuid(event.usuario_id)) {
    userName = "Usuário";
  }
  
  // Verificar se a descrição é apenas uma repetição do status_novo
  const isRedundantDescription = event.status_novo && 
    (event.descricao === event.status_novo || 
     event.descricao.includes(`para ${event.status_novo}`) ||
     event.descricao.includes(`para "${event.status_novo}"`));

  return (
    <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3 w-full max-w-[450px] transition-all hover:shadow-md">
      <div className="space-y-1">
        <h4 className="text-[12px] font-black text-slate-900 uppercase tracking-tight leading-tight">
          {event.status_novo || event.descricao}
        </h4>
        <div className="flex flex-col gap-1">
          {event.status_anterior && event.status_anterior !== event.status_novo && (
            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">
              Status Anterior: <span className="text-slate-500 line-through">{event.status_anterior}</span>
            </p>
          )}
          {event.status_novo && event.descricao && !isRedundantDescription && (
            <div className="space-y-1 mt-2 border-t border-slate-100 pt-2">
              <p className="text-[9px] font-black text-slate-900 uppercase tracking-tight">
                Observações:
              </p>
              <p className="text-[11px] font-medium text-slate-600 leading-relaxed select-text cursor-text">
                {event.descricao}
              </p>
            </div>
          )}
        </div>
      </div>

      {event.alteracoes && Object.keys(event.alteracoes).length > 0 && (
        <div className="border border-slate-100 rounded overflow-hidden">
          <div className="bg-[#E3F2FD] px-3 py-1.5 flex justify-between items-center">
            <span className="text-[9px] font-black text-slate-800 uppercase tracking-tighter">Alterações no Contrato</span>
            <ChevronDown className="w-3 h-3 text-slate-500" />
          </div>
          <div className="p-3 space-y-3 bg-white">
            {Object.entries(event.alteracoes).map(([key, value], i) => (
              <div key={i} className="space-y-0.5">
                <p className="text-[9px] font-black text-slate-900 uppercase tracking-tighter">{key.replace(/_/g, ' ')}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] font-medium text-slate-500 italic">Nova:</span>
                  <span className="text-[10px] font-bold text-slate-800">
                    {typeof value.new === 'number' 
                      ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value.new)
                      : String(value.new || '---')}
                  </span>
                </div>
                {i < Object.keys(event.alteracoes!).length - 1 && (
                  <div className="border-b border-dotted border-slate-200 pt-1" />
                )}
              </div>
            ))}
          </div>
          <div className="bg-slate-50 h-1.5 flex items-center justify-end px-3">
             <ChevronDown className="w-3 h-3 text-slate-300 rotate-180" />
          </div>
        </div>
      )}

      {event.observacoes && (
        <div className="space-y-1 pt-2 border-t border-slate-50">
          <p className="text-[9px] font-black text-slate-900 uppercase tracking-tighter">Observações:</p>
          <p className="text-[10px] font-medium text-slate-700 whitespace-pre-line leading-snug select-text cursor-text">
            {(() => {
              if (isAuthorized) return event.observacoes;
              
              // Filter out operational observations for unauthorized users
              // Handles formats like "Obs Operacional: ..." and "[OPERACIONAL]: ..."
              return event.observacoes
                .split(' | ')
                .filter(part => !part.toLowerCase().includes('operacional'))
                .join(' | ') || "-";
            })()}
          </p>
        </div>
      )}

      <div className="pt-2 border-t border-slate-50">
        <p className="text-[9px] font-medium text-slate-400 italic">
          Alterado por: <span className="font-bold text-slate-500 uppercase">{userName}</span>
        </p>
      </div>
    </div>
  );
}
