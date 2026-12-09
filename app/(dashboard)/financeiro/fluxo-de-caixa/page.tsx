"use client"

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Header } from "@/components/layout/header"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/context/auth-context"
import { useSidebar } from "@/context/sidebar-context"
import {
  format,
  startOfMonth,
  endOfMonth,
  subMonths,
  subDays,
  addDays,
  startOfYear,
  endOfYear,
  isBefore,
  startOfDay,
  parseISO
} from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  Wallet,
  Landmark,
  Plus,
  Pencil,
  Trash2,
  ArrowUpRight,
  ArrowDownRight,
  ArrowLeftRight,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  FileSpreadsheet,
  Eraser,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  SlidersHorizontal,
  Banknote,
  Building2,
  CreditCard,
  X,
  Loader2,
  Calendar,
  ShieldCheck
} from "lucide-react"
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from "recharts"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import ExcelJS from "exceljs"
import { saveAs } from "file-saver"

// ==========================================
// TYPES & CONSTANTS
// ==========================================

type BankAccountType = "CORRENTE" | "PAGAMENTO" | "RESERVA" | "CAIXA"

interface BankAccount {
  id: string
  nome: string
  banco: string
  agencia?: string
  conta?: string
  tipo: BankAccountType
  saldo_inicial: number
  data_referencia: string // YYYY-MM-DD
  cor: string
  is_default_recebimento?: boolean
  is_default_pagamento?: boolean
  ativa: boolean
  updated_at: string
}

interface ManualCashMovement {
  id: string
  tipo: "ENTRADA" | "SAIDA" | "TRANSFERENCIA" | "AJUSTE"
  descricao: string
  categoria: string
  valor: number
  data: string // YYYY-MM-DD
  conta_id: string
  conta_destino_id?: string
  observacoes?: string
  created_at: string
}

interface BillRecord {
  id: string
  fornecedor: string
  valor: number
  data_vencimento: string
  categoria: string
  status: "Pendente" | "Pago" | "Atrasado"
  observacoes?: string
  created_at: string
}

interface ProposalLite {
  id: number
  id_lead: string
  nome_cliente: string
  cliente_cpf?: string
  corretor?: string
  corretor_id?: string
  banco?: string
  convenio?: string
  tipo_operacao?: string
  status: string
  observacoes?: string
  valor_operacao?: number
  valor_cliente?: number
  valor_cliente_operacional?: number
  valor_parcela?: number
  coeficiente_prazo?: string
  comissao_banco_porcentagem?: number | null
  comissao_banco_valor?: number | null
  valor_producao?: number | null
  data_pago_cliente?: string
  updated_at?: string
  created_at: string
}

interface HistoricoPJLite {
  id: string
  id_lead: string
  data_pagamento: string
  nome: string
  cliente?: string
  valor_operacao: number
  comissao_bruta: number
  proventos: number
  descontos: number
  comissao_liquida: number
  espelhado?: boolean
  created_at?: string
}

type IntegratedSource = "CONTAS_RECEBER" | "CONTAS_PAGAR" | "PAGAMENTOS_PJ" | "MANUAL"
type EntryStatus = "REALIZADO" | "PREVISTO" | "ATRASADO"

interface UnifiedCashEntry {
  uid: string
  sourceId: string
  source: IntegratedSource
  direction: "ENTRADA" | "SAIDA" | "TRANSFERENCIA"
  date: string // YYYY-MM-DD
  title: string
  subtitle: string
  category: string
  amount: number
  status: EntryStatus
  rawStatusLabel: string
  accountId: string
  targetAccountId?: string
  isTransferOut?: boolean
  sourceRef?: string
}

const STORAGE_KEYS = {
  BANK_ACCOUNTS: "sharkconsig_bank_accounts_v1",
  MANUAL_MOVEMENTS: "sharkconsig_cashflow_manual_v1",
  ACCOUNT_LINKS: "sharkconsig_cashflow_account_map_v1",
  BILLS: "sharkconsig_bills",
  RECEBER_STATUSES: "receber_payment_statuses",
  RECEBER_PAID_IDS: "receber_pago_status_ids",
  RECEBER_PAID_DATES: "receber_pago_dates",
  RECEBER_ESTORNADO_DATES: "receber_estornado_dates",
  RECEBER_CUSTOM_PERCENTS: "receber_custom_commission_percents",
  PJ_RECORDS_CACHE: "historico_pagamentos_pj_records"
}

const BANK_INSTITUTIONS = [
  "Itaú Unibanco",
  "Banco Inter",
  "Nubank PJ",
  "Bradesco",
  "Santander",
  "Banco do Brasil",
  "Caixa Econômica",
  "Cora",
  "Sicoob",
  "Sicredi",
  "BTG Pactual",
  "Mercado Pago",
  "Caixa Físico / Cofre",
  "Outro Banco"
]

const ACCOUNT_COLORS = [
  "#0F172A",
  "#059669",
  "#EA580C",
  "#2563EB",
  "#7C3AED",
  "#DC2626",
  "#0891B2"
]

const MANUAL_CATEGORIES = [
  "Conciliação de Saldo",
  "Aporte de Sócio / Capital",
  "Transferência entre Contas",
  "Rendimento Bancário",
  "Tarifa / IOF Bancário",
  "Retirada / Distribuição",
  "Recebimento Direto",
  "Pagamento Avulso",
  "Outros"
]

const METADATA_PREFIX = "[FINANCE_METADATA_V1:"
const METADATA_SUFFIX = "]"

// ==========================================
// HELPERS
// ==========================================

function formatBRL(val: number): string {
  const num = Number(val || 0)
  if (isNaN(num) || !isFinite(num)) return "R$ 0,00"
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(num)
}

function parseBRLInput(val: string | number | undefined | null): number {
  if (typeof val === "number") return isNaN(val) || !isFinite(val) ? 0 : val
  if (!val) return 0
  const isNegative = String(val).includes("-")
  let str = String(val).replace(/[^\d.,]/g, "").trim()
  if (!str) return 0
  const lastComma = str.lastIndexOf(",")
  const lastDot = str.lastIndexOf(".")
  if (lastComma !== -1 && lastDot !== -1) {
    str = lastComma > lastDot ? str.replace(/\./g, "").replace(",", ".") : str.replace(/,/g, "")
  } else if (lastComma !== -1) {
    const parts = str.split(",")
    str = parts.length > 2 ? str.replace(/,/g, "") : str.replace(",", ".")
  } else if (lastDot !== -1) {
    const parts = str.split(".")
    if (parts.length > 2 || (parts[1].length === 3 && parts[0].length <= 3)) {
      str = str.replace(/\./g, "")
    }
  }
  const num = parseFloat(str)
  if (isNaN(num) || !isFinite(num)) return 0
  return isNegative ? -num : num
}

function safeFloat(val: unknown): number {
  if (val === undefined || val === null || val === "") return 0
  if (typeof val === "number") return isNaN(val) ? 0 : val
  const str = String(val).trim()
  if (str.includes(",") && !str.includes(".")) {
    const p = parseFloat(str.replace(",", "."))
    return isNaN(p) ? 0 : p
  }
  if (str.includes(",") && str.includes(".")) {
    const p = parseFloat(str.replace(/\./g, "").replace(",", "."))
    return isNaN(p) ? 0 : p
  }
  const p = parseFloat(str)
  return isNaN(p) ? 0 : p
}

function toYMD(dateInput?: string | null): string {
  if (!dateInput) return format(new Date(), "yyyy-MM-dd")
  const str = String(dateInput).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10)
  }
  const brMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`
  }
  const parsed = new Date(str)
  if (!isNaN(parsed.getTime())) {
    return format(parsed, "yyyy-MM-dd")
  }
  return format(new Date(), "yyyy-MM-dd")
}

function formatShortDate(ymd: string): string {
  try {
    const d = parseISO(ymd)
    if (isNaN(d.getTime())) return ymd
    return format(d, "dd/MM/yyyy")
  } catch {
    return ymd
  }
}

function parseFinanceMetadata(observacoes?: string): {
  received?: boolean
  receivedDate?: string
  estornadoDate?: string
  paymentStatus?: "A_RECEBER" | "RECEBIDO" | "ESTORNADO"
} {
  if (!observacoes) return {}
  const startIndex = observacoes.indexOf(METADATA_PREFIX)
  if (startIndex === -1) return {}
  const endIndex = observacoes.indexOf(METADATA_SUFFIX, startIndex)
  if (endIndex === -1) return {}
  try {
    return JSON.parse(observacoes.substring(startIndex + METADATA_PREFIX.length, endIndex))
  } catch {
    return {}
  }
}

// ==========================================
// MAIN COMPONENT
// ==========================================

export default function FluxoDeCaixaPage() {
  const { perfil, isAdmin } = useAuth()
  const router = useRouter()
  const { isCollapsed } = useSidebar()

  // Access control matching Contas a Pagar / Contas a Receber
  useEffect(() => {
    if (perfil) {
      const allowedRoles = ["Administrador", "Desenvolvedor"]
      const roleStr = perfil?.role || ""
      const isAllowed = allowedRoles.some((r) => roleStr.toLowerCase() === r.toLowerCase()) || isAdmin
      if (!isAllowed) {
        toast.error("Você não tem acesso ao Fluxo de Caixa.")
        router.push("/")
      }
    }
  }, [perfil, isAdmin, router])

  // Core Data State
  const [isLoading, setIsLoading] = useState(true)
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [manualMovements, setManualMovements] = useState<ManualCashMovement[]>([])
  const [accountLinks, setAccountLinks] = useState<Record<string, string>>({})

  // Integrated Data State
  const [bills, setBills] = useState<BillRecord[]>([])
  const [proposals, setProposals] = useState<ProposalLite[]>([])
  const [pjPayments, setPjPayments] = useState<HistoricoPJLite[]>([])
  const [produtosConfigs, setProdutosConfigs] = useState<any[]>([])
  const [bancosList, setBancosList] = useState<any[]>([])
  const [receberLocalStatuses, setReceberLocalStatuses] = useState<Record<string, "A_RECEBER" | "RECEBIDO" | "ESTORNADO">>({})
  const [receberLocalPaidIds, setReceberLocalPaidIds] = useState<Record<string, boolean>>({})
  const [receberLocalPaidDates, setReceberLocalPaidDates] = useState<Record<string, string>>({})
  const [receberLocalEstornadoDates, setReceberLocalEstornadoDates] = useState<Record<string, string>>({})
  const [receberCustomPercents, setReceberCustomPercents] = useState<Record<string, number>>({})

  // Track whether optional Supabase tables exist to avoid repeated failed calls
  const supabaseAccountsTableAvailableRef = useRef<boolean | null>(null)
  const supabaseMovementsTableAvailableRef = useRef<boolean | null>(null)
  const supabaseLinksTableAvailableRef = useRef<boolean | null>(null)
  const supabaseBillsTableAvailableRef = useRef<boolean | null>(null)

  // Filters State
  const [periodPreset, setPeriodPreset] = useState<"HOJE" | "MES_ATUAL" | "MES_ANTERIOR" | "ULTIMOS_30" | "PROXIMOS_30" | "ANO_ATUAL" | "TUDO" | "CUSTOM">("MES_ATUAL")
  const [startDate, setStartDate] = useState<string>(() => format(startOfMonth(new Date()), "yyyy-MM-dd"))
  const [endDate, setEndDate] = useState<string>(() => format(endOfMonth(new Date()), "yyyy-MM-dd"))
  const [selectedAccountFilter, setSelectedAccountFilter] = useState<string>("TODAS")
  const [selectedSourceFilter, setSelectedSourceFilter] = useState<string>("TODAS")
  const [selectedStatusTab, setSelectedStatusTab] = useState<"TODOS" | "REALIZADO" | "PREVISTO" | "ATRASADO">("TODOS")
  const [searchTerm, setSearchTerm] = useState<string>("")
  const [currentPage, setCurrentPage] = useState<number>(1)
  const itemsPerPage = 15

  // Modals State
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false)
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null)
  const [accNome, setAccNome] = useState("")
  const [accBanco, setAccBanco] = useState(BANK_INSTITUTIONS[0])
  const [accAgencia, setAccAgencia] = useState("")
  const [accConta, setAccConta] = useState("")
  const [accTipo, setAccTipo] = useState<BankAccountType>("CORRENTE")
  const [accSaldoInicial, setAccSaldoInicial] = useState("")
  const [accDataRef, setAccDataRef] = useState(() => format(new Date(), "yyyy-MM-dd"))
  const [accCor, setAccCor] = useState(ACCOUNT_COLORS[0])
  const [accDefaultReceb, setAccDefaultReceb] = useState(false)
  const [accDefaultPag, setAccDefaultPag] = useState(false)

  // Reconcile Modal State
  const [reconcileTargetAccount, setReconcileTargetAccount] = useState<BankAccount | null>(null)
  const [reconcileRealBalanceInput, setReconcileRealBalanceInput] = useState("")
  const [reconcileDate, setReconcileDate] = useState(() => format(new Date(), "yyyy-MM-dd"))
  const [reconcileObs, setReconcileObs] = useState("")

  // Manual Movement / Transfer Modal State
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false)
  const [movTipo, setMovTipo] = useState<"ENTRADA" | "SAIDA" | "TRANSFERENCIA">("ENTRADA")
  const [movDescricao, setMovDescricao] = useState("")
  const [movCategoria, setMovCategoria] = useState(MANUAL_CATEGORIES[1])
  const [movValor, setMovValor] = useState("")
  const [movData, setMovData] = useState(() => format(new Date(), "yyyy-MM-dd"))
  const [movContaId, setMovContaId] = useState("")
  const [movContaDestinoId, setMovContaDestinoId] = useState("")
  const [movObs, setMovObs] = useState("")

  // ==========================================
  // PERSISTENCE HELPERS (SUPABASE + LOCAL FALLBACK)
  // ==========================================

  const saveAccountsLocally = useCallback((accounts: BankAccount[]) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEYS.BANK_ACCOUNTS, JSON.stringify(accounts))
      } catch (e) {
        console.error("Erro ao salvar contas bancárias localmente:", e)
      }
    }
  }, [])

  const saveManualLocally = useCallback((items: ManualCashMovement[]) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEYS.MANUAL_MOVEMENTS, JSON.stringify(items))
      } catch (e) {
        console.error("Erro ao salvar movimentações manuais localmente:", e)
      }
    }
  }, [])

  const saveAccountLinksLocally = useCallback((links: Record<string, string>) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEYS.ACCOUNT_LINKS, JSON.stringify(links))
      } catch (e) {
        console.error("Erro ao salvar vínculos de contas localmente:", e)
      }
    }
  }, [])

  const loadLocalIntegratedCaches = useCallback(() => {
    if (typeof window === "undefined") return
    try {
      const rawBills = localStorage.getItem(STORAGE_KEYS.BILLS)
      if (rawBills) {
        const parsed = JSON.parse(rawBills) as BillRecord[]
        const today = startOfDay(new Date())
        const normalized = (Array.isArray(parsed) ? parsed : []).map((b) => {
          if (b.status === "Pendente" && b.data_vencimento) {
            const due = startOfDay(new Date(b.data_vencimento))
            if (!isNaN(due.getTime()) && isBefore(due, today)) {
              return { ...b, status: "Atrasado" as const }
            }
          }
          return b
        })
        setBills(normalized)
      } else {
        setBills([])
      }

      const rawStatuses = localStorage.getItem(STORAGE_KEYS.RECEBER_STATUSES)
      if (rawStatuses) setReceberLocalStatuses(JSON.parse(rawStatuses))

      const rawPaidIds = localStorage.getItem(STORAGE_KEYS.RECEBER_PAID_IDS)
      if (rawPaidIds) setReceberLocalPaidIds(JSON.parse(rawPaidIds))

      const rawPaidDates = localStorage.getItem(STORAGE_KEYS.RECEBER_PAID_DATES)
      if (rawPaidDates) setReceberLocalPaidDates(JSON.parse(rawPaidDates))

      const rawEstornadoDates = localStorage.getItem(STORAGE_KEYS.RECEBER_ESTORNADO_DATES)
      if (rawEstornadoDates) setReceberLocalEstornadoDates(JSON.parse(rawEstornadoDates))

      const rawPercents = localStorage.getItem(STORAGE_KEYS.RECEBER_CUSTOM_PERCENTS)
      if (rawPercents) setReceberCustomPercents(JSON.parse(rawPercents))

      const rawAccounts = localStorage.getItem(STORAGE_KEYS.BANK_ACCOUNTS)
      if (rawAccounts) {
        const parsedAcc = JSON.parse(rawAccounts)
        if (Array.isArray(parsedAcc)) setBankAccounts(parsedAcc)
      }

      const rawManual = localStorage.getItem(STORAGE_KEYS.MANUAL_MOVEMENTS)
      if (rawManual) {
        const parsedMan = JSON.parse(rawManual)
        if (Array.isArray(parsedMan)) setManualMovements(parsedMan)
      }

      const rawLinks = localStorage.getItem(STORAGE_KEYS.ACCOUNT_LINKS)
      if (rawLinks) {
        const parsedLinks = JSON.parse(rawLinks)
        if (parsedLinks && typeof parsedLinks === "object") setAccountLinks(parsedLinks)
      }
    } catch (e) {
      console.error("Erro ao carregar caches financeiros locais:", e)
    }
  }, [])

  const fetchAllIntegratedData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true)

    loadLocalIntegratedCaches()

    try {
      const PROPOSTAS_CASHFLOW_COLS =
        "id, id_lead, nome_cliente, cliente_cpf, corretor, corretor_id, banco, convenio, tipo_operacao, status, observacoes, valor_operacao, valor_cliente, valor_cliente_operacional, valor_parcela, coeficiente_prazo, comissao_banco_porcentagem, comissao_banco_valor, valor_producao, data_pago_cliente, updated_at, created_at"
      const STATUS_RECEBER = ["PAGO AO CLIENTE - AGUARDANDO PÓS-VENDA", "PÓS-VENDA REALIZADA", "PAGAMENTO DEVOLVIDO"]

      // Lean parallel queries selecting only existing required columns to protect Supabase & Cloud Run memory
      const [propostasRes, pjRes, configsRes, bancosRes] = await Promise.all([
        supabase
          .from("propostas")
          .select(PROPOSTAS_CASHFLOW_COLS)
          .in("status", STATUS_RECEBER)
          .order("updated_at", { ascending: false })
          .range(0, 999),
        supabase
          .from("historico_pagamentos_pj")
          .select(
            "id, id_lead, data_pagamento, nome, cliente, valor_operacao, comissao_bruta, proventos, descontos, comissao_liquida, espelhado, created_at"
          )
          .order("data_pagamento", { ascending: false }),
        supabase
          .from("produtos_config")
          .select("id, nome_tabela, prazo, coeficiente, percentual_comissao, banco_id, regras, ativo, convenios(nome)"),
        supabase.from("bancos").select("id, nome")
      ])

      if (propostasRes.error) {
        console.error("Erro ao buscar propostas para Fluxo de Caixa:", propostasRes.error.message)
      } else if (Array.isArray(propostasRes.data)) {
        let allPropostas = propostasRes.data as ProposalLite[]
        // Paginate only when >1000 rows exist (capped at 5000 rows to protect DB/Cloud Run)
        let pageOffset = 1000
        while (allPropostas.length === pageOffset && pageOffset < 5000) {
          const { data: nextBatch, error: nextErr } = await supabase
            .from("propostas")
            .select(PROPOSTAS_CASHFLOW_COLS)
            .in("status", STATUS_RECEBER)
            .order("updated_at", { ascending: false })
            .range(pageOffset, pageOffset + 999)
          if (nextErr || !Array.isArray(nextBatch) || nextBatch.length === 0) break
          allPropostas = [...allPropostas, ...(nextBatch as ProposalLite[])]
          if (nextBatch.length < 1000) break
          pageOffset += 1000
        }

        const cleanProps = allPropostas.filter((p) => {
          const s = (p.status || "").trim().toUpperCase()
          return s !== "" && !s.includes("CANCELAD")
        })
        setProposals(cleanProps)
      }

      if (!pjRes.error && Array.isArray(pjRes.data)) {
        const mappedPj: HistoricoPJLite[] = pjRes.data.map((r: any) => ({
          id: String(r.id || ""),
          id_lead: String(r.id_lead || ""),
          data_pagamento: r.data_pagamento ? String(r.data_pagamento).slice(0, 10) : "",
          nome: String(r.nome || "Corretor PJ"),
          cliente: String(r.cliente || "").trim(),
          valor_operacao: safeFloat(r.valor_operacao),
          comissao_bruta: safeFloat(r.comissao_bruta),
          proventos: safeFloat(r.proventos),
          descontos: safeFloat(r.descontos),
          comissao_liquida: safeFloat(r.comissao_liquida),
          espelhado: Boolean(r.espelhado),
          created_at: r.created_at
        }))
        setPjPayments(mappedPj)
      } else if (typeof window !== "undefined") {
        const cachedPj = localStorage.getItem(STORAGE_KEYS.PJ_RECORDS_CACHE)
        if (cachedPj) {
          try {
            setPjPayments(JSON.parse(cachedPj))
          } catch {}
        }
      }

      if (!configsRes.error && Array.isArray(configsRes.data)) {
        setProdutosConfigs(configsRes.data)
      } else if (configsRes.error) {
        const { data: fallbackConfigs } = await supabase
          .from("produtos_config")
          .select("id, nome_tabela, prazo, coeficiente, percentual_comissao, banco_id, regras, ativo")
        if (Array.isArray(fallbackConfigs)) {
          setProdutosConfigs(fallbackConfigs)
        }
      }

      if (!bancosRes.error && Array.isArray(bancosRes.data)) {
        setBancosList(bancosRes.data)
      }

      // Sync bank accounts, external movements, account links & bills from Supabase (parallel with column projection)
      const [accRes, movRes, linkRes, billsRes] = await Promise.all([
        supabaseAccountsTableAvailableRef.current !== false
          ? supabase
              .from("financeiro_contas_bancarias")
              .select("id, nome, banco, agencia, conta, tipo, saldo_inicial, data_referencia, cor, is_default_recebimento, is_default_pagamento, ativa, updated_at")
              .order("created_at", { ascending: true })
          : Promise.resolve({ data: null, error: { message: "skipped" } as any }),
        supabaseMovementsTableAvailableRef.current !== false
          ? supabase
              .from("financeiro_fluxo_movimentacoes")
              .select("id, tipo, descricao, categoria, valor, data, conta_id, conta_destino_id, observacoes, created_at")
              .order("data", { ascending: false })
          : Promise.resolve({ data: null, error: { message: "skipped" } as any }),
        supabaseLinksTableAvailableRef.current !== false
          ? supabase.from("financeiro_fluxo_vinculos").select("uid, conta_id")
          : Promise.resolve({ data: null, error: { message: "skipped" } as any }),
        supabaseBillsTableAvailableRef.current !== false
          ? supabase
              .from("financeiro_contas_a_pagar")
              .select("id, fornecedor, valor, data_vencimento, categoria, status, observacoes, created_at")
              .order("data_vencimento", { ascending: false })
          : Promise.resolve({ data: null, error: { message: "skipped" } as any })
      ])

      if (!accRes.error && Array.isArray(accRes.data)) {
        supabaseAccountsTableAvailableRef.current = true
        const dbAccounts = accRes.data.map((a: any) => ({
          ...a,
          saldo_inicial: Number(a.saldo_inicial || 0)
        })) as BankAccount[]

        if (dbAccounts.length > 0) {
          setBankAccounts(dbAccounts)
          saveAccountsLocally(dbAccounts)
        } else if (typeof window !== "undefined") {
          const cachedRaw = localStorage.getItem(STORAGE_KEYS.BANK_ACCOUNTS)
          const cachedAcc = cachedRaw ? JSON.parse(cachedRaw) : []
          if (Array.isArray(cachedAcc) && cachedAcc.length > 0) {
            await supabase.from("financeiro_contas_bancarias").upsert(cachedAcc)
          }
        }
      } else if (accRes.error && accRes.error.message !== "skipped") {
        supabaseAccountsTableAvailableRef.current = false
      }

      if (!movRes.error && Array.isArray(movRes.data)) {
        supabaseMovementsTableAvailableRef.current = true
        const dbMovs = movRes.data.map((m: any) => ({
          ...m,
          valor: Number(m.valor || 0)
        })) as ManualCashMovement[]

        if (dbMovs.length > 0) {
          setManualMovements(dbMovs)
          saveManualLocally(dbMovs)
        } else if (typeof window !== "undefined") {
          const cachedRaw = localStorage.getItem(STORAGE_KEYS.MANUAL_MOVEMENTS)
          const cachedMov = cachedRaw ? JSON.parse(cachedRaw) : []
          if (Array.isArray(cachedMov) && cachedMov.length > 0) {
            await supabase.from("financeiro_fluxo_movimentacoes").upsert(cachedMov)
          }
        }
      } else if (movRes.error && movRes.error.message !== "skipped") {
        supabaseMovementsTableAvailableRef.current = false
      }

      if (!linkRes.error && Array.isArray(linkRes.data)) {
        supabaseLinksTableAvailableRef.current = true
        if (linkRes.data.length > 0) {
          const linkMap: Record<string, string> = {}
          linkRes.data.forEach((row: any) => {
            if (row.uid && row.conta_id) linkMap[String(row.uid)] = String(row.conta_id)
          })
          setAccountLinks(linkMap)
          saveAccountLinksLocally(linkMap)
        }
      } else if (linkRes.error && linkRes.error.message !== "skipped") {
        supabaseLinksTableAvailableRef.current = false
      }

      if (!billsRes.error && Array.isArray(billsRes.data)) {
        supabaseBillsTableAvailableRef.current = true
        if (billsRes.data.length > 0) {
          const today = startOfDay(new Date())
          const dbBills: BillRecord[] = billsRes.data.map((b: any) => {
            const venc = b.data_vencimento ? String(b.data_vencimento).slice(0, 10) : ""
            let st = (b.status || "Pendente") as BillRecord["status"]
            if (st === "Pendente" && venc) {
              const due = startOfDay(new Date(venc))
              if (!isNaN(due.getTime()) && isBefore(due, today)) {
                st = "Atrasado"
              }
            }
            return {
              id: String(b.id),
              fornecedor: String(b.fornecedor || ""),
              valor: Number(b.valor || 0),
              data_vencimento: venc,
              categoria: String(b.categoria || "Outros"),
              status: st,
              observacoes: b.observacoes || "",
              created_at: b.created_at || new Date().toISOString()
            }
          })
          setBills(dbBills)
          if (typeof window !== "undefined") {
            localStorage.setItem(STORAGE_KEYS.BILLS, JSON.stringify(dbBills))
          }
        } else if (typeof window !== "undefined") {
          const cachedRaw = localStorage.getItem(STORAGE_KEYS.BILLS)
          const cachedBills = cachedRaw ? JSON.parse(cachedRaw) : []
          if (Array.isArray(cachedBills) && cachedBills.length > 0) {
            await supabase.from("financeiro_contas_a_pagar").upsert(
              cachedBills.map((b: any) => ({
                id: b.id,
                fornecedor: b.fornecedor,
                valor: Number(b.valor || 0),
                data_vencimento: b.data_vencimento,
                categoria: b.categoria,
                status: b.status,
                observacoes: b.observacoes || null,
                created_at: b.created_at || new Date().toISOString()
              })),
              { onConflict: "id" }
            )
          }
        }
      } else if (billsRes.error && billsRes.error.message !== "skipped") {
        supabaseBillsTableAvailableRef.current = false
      }
    } catch (err) {
      console.error("Erro ao carregar dados integrados do Fluxo de Caixa:", err)
      toast.error("Não foi possível atualizar todos os módulos do Fluxo de Caixa.")
    } finally {
      setIsLoading(false)
    }
  }, [loadLocalIntegratedCaches, saveAccountsLocally, saveManualLocally, saveAccountLinksLocally])

  useEffect(() => {
    fetchAllIntegratedData(true)

    const handleStorageOrCustom = () => {
      loadLocalIntegratedCaches()
    }
    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleStorageOrCustom)
      window.addEventListener("historico_pj_updated", handleStorageOrCustom)
      window.addEventListener("contas_pagar_updated", handleStorageOrCustom)
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorageOrCustom)
        window.removeEventListener("historico_pj_updated", handleStorageOrCustom)
        window.removeEventListener("contas_pagar_updated", handleStorageOrCustom)
      }
    }
  }, [fetchAllIntegratedData, loadLocalIntegratedCaches])

  // ==========================================
  // COMMISSION CALCULATION (MIRRORS CONTAS A RECEBER)
  // ==========================================

  const getCommissionPercentage = useCallback(
    (proposal: ProposalLite): number | undefined => {
      if (
        proposal.comissao_banco_porcentagem !== undefined &&
        proposal.comissao_banco_porcentagem !== null &&
        !isNaN(Number(proposal.comissao_banco_porcentagem))
      ) {
        return Number(proposal.comissao_banco_porcentagem)
      }
      if (!proposal.coeficiente_prazo || produtosConfigs.length === 0) return undefined

      const parsePercent = (val: string | number | null | undefined) => {
        if (val === undefined || val === null || val === "") return undefined
        const parsed = typeof val === "string" ? parseFloat(val.replace(",", ".")) : Number(val)
        return isNaN(parsed) ? undefined : parsed
      }

      const normalizeStr = (s?: string | null) =>
        (s || "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]/g, "")
          .trim()

      const prazoMatch = proposal.coeficiente_prazo.match(/(\d+)\s*x/i) || proposal.coeficiente_prazo.match(/\((\d{1,3})\s*\|/)
      const parsedPrazo = prazoMatch ? parseInt(prazoMatch[1], 10) : null
      const coefMatch =
        proposal.coeficiente_prazo.match(/x\s*[| ]\s*([0-9]+[.,][0-9]+)/i) ||
        proposal.coeficiente_prazo.match(/(0[.,][0-9]{2,})/)
      const parsedCoef = coefMatch ? parseFloat(coefMatch[1].replace(",", ".")) : null
      const cpStr = proposal.coeficiente_prazo.trim()
      const parsedTableName = cpStr.includes("(") ? cpStr.split("(")[0].trim() : cpStr.includes("-") ? cpStr.split("-")[0].trim() : cpStr
      const normParsedName = normalizeStr(parsedTableName)
      const normProposalBanco = normalizeStr(proposal.banco)

      const allOptions = produtosConfigs.flatMap((config) => {
        const convNome = Array.isArray(config.convenios) ? config.convenios[0]?.nome : config.convenios?.nome
        const foundBanco = config.banco_id ? bancosList.find((b) => b.id === config.banco_id) : null
        const bancoNome = foundBanco?.nome

        if (config.regras && Array.isArray(config.regras) && config.regras.length > 0) {
          return config.regras
            .filter((r: any) => r.ativo !== false)
            .map((regra: any) => ({
              nome_tabela: config.nome_tabela,
              prazo: typeof regra.prazo === "string" ? parseInt(regra.prazo, 10) : regra.prazo,
              coeficiente: typeof regra.coeficiente === "string" ? parseFloat(regra.coeficiente.replace(",", ".")) : regra.coeficiente,
              percentual_comissao: parsePercent(regra.percentual_comissao) ?? parsePercent(config.percentual_comissao),
              convenioNome: convNome,
              bancoNome
            }))
        }
        return [
          {
            nome_tabela: config.nome_tabela,
            prazo: typeof config.prazo === "string" ? parseInt(config.prazo, 10) : config.prazo || 0,
            coeficiente: typeof config.coeficiente === "string" ? parseFloat(config.coeficiente.replace(",", ".")) : config.coeficiente || 0,
            percentual_comissao: parsePercent(config.percentual_comissao),
            convenioNome: convNome,
            bancoNome
          }
        ]
      })

      let bestMatch: (typeof allOptions)[0] | null = null
      let highestScore = -1

      for (const opt of allOptions) {
        const normOptBanco = normalizeStr(opt.bancoNome)
        const matchesBanco =
          normProposalBanco &&
          normOptBanco &&
          (normProposalBanco === normOptBanco || normProposalBanco.includes(normOptBanco) || normOptBanco.includes(normProposalBanco))
        if (!matchesBanco) continue

        let score = 0
        const matchesPrazo = parsedPrazo !== null && opt.prazo === parsedPrazo
        const matchesCoef = parsedCoef !== null && opt.coeficiente !== null && Math.abs(opt.coeficiente - parsedCoef) < 0.0001
        if (matchesPrazo && matchesCoef) score += 150
        else if (matchesPrazo || matchesCoef) score += 15

        const normOptName = normalizeStr(opt.nome_tabela || opt.convenioNome || "")
        if (normParsedName && normOptName) {
          if (normOptName === normParsedName) score += 100
          else if (normParsedName.startsWith(normOptName) || normOptName.startsWith(normParsedName)) score += 60
          else {
            const wordsParsed = normParsedName.split(/\s+/).filter((w) => w.length > 2)
            const wordsOpt = normOptName.split(/\s+/).filter((w) => w.length > 2)
            let matchCount = 0
            for (const wp of wordsParsed) {
              if (wordsOpt.includes(wp)) matchCount++
            }
            score += matchCount * 15
          }
        }

        if (score > highestScore) {
          highestScore = score
          bestMatch = opt
        }
      }

      if (bestMatch && highestScore >= 15 && bestMatch.percentual_comissao !== undefined) {
        return bestMatch.percentual_comissao
      }

      const exactClean = allOptions.find((opt) => {
        const normOptBanco = normalizeStr(opt.bancoNome)
        const matchesBanco =
          normProposalBanco &&
          normOptBanco &&
          (normProposalBanco === normOptBanco || normProposalBanco.includes(normOptBanco) || normOptBanco.includes(normProposalBanco))
        if (!matchesBanco) return false
        const labelTextDot = opt.nome_tabela
          ? `${opt.nome_tabela} (${opt.prazo}x | ${opt.coeficiente})`
          : `${opt.convenioNome || "Tabela"} - ${opt.prazo}x ${opt.coeficiente}`
        const labelTextComma = opt.nome_tabela
          ? `${opt.nome_tabela} (${opt.prazo}x | ${String(opt.coeficiente).replace(".", ",")})`
          : `${opt.convenioNome || "Tabela"} - ${opt.prazo}x ${String(opt.coeficiente).replace(".", ",")}`
        const cleanLabel = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()
        const cpClean = cleanLabel(proposal.coeficiente_prazo)
        return cleanLabel(labelTextDot) === cpClean || cleanLabel(labelTextComma) === cpClean
      })

      if (exactClean && exactClean.percentual_comissao !== undefined) {
        return exactClean.percentual_comissao
      }
      return undefined
    },
    [produtosConfigs, bancosList]
  )

  const getProposalCommissionValue = useCallback(
    (proposal: ProposalLite): number => {
      const valOp = safeFloat(
        proposal.valor_operacao ||
          proposal.valor_cliente ||
          proposal.valor_cliente_operacional ||
          proposal.valor_parcela ||
          0
      )
      const pct =
        receberCustomPercents[proposal.id_lead] !== undefined
          ? receberCustomPercents[proposal.id_lead]
          : getCommissionPercentage(proposal)
      const pctNum = pct !== undefined && pct !== null && !isNaN(Number(pct)) ? Number(pct) : 0
      if (pctNum > 0 && valOp > 0) {
        return (valOp * pctNum) / 100
      }
      if (
        proposal.comissao_banco_valor !== undefined &&
        proposal.comissao_banco_valor !== null &&
        !isNaN(Number(proposal.comissao_banco_valor)) &&
        Number(proposal.comissao_banco_valor) > 0
      ) {
        return Number(proposal.comissao_banco_valor)
      }
      return 0
    },
    [receberCustomPercents, getCommissionPercentage]
  )

  // ==========================================
  // UNIFIED CASH FLOW LEDGER & BANK BALANCES
  // ==========================================

  const defaultRecebimentoAccountId = useMemo(
    () => bankAccounts.find((a) => a.ativa && a.is_default_recebimento)?.id || "",
    [bankAccounts]
  )
  const defaultPagamentoAccountId = useMemo(
    () => bankAccounts.find((a) => a.ativa && a.is_default_pagamento)?.id || "",
    [bankAccounts]
  )

  const allUnifiedEntries = useMemo<UnifiedCashEntry[]>(() => {
    const entries: UnifiedCashEntry[] = []

    // 1. CONTAS A RECEBER (Comissões das Propostas)
    proposals.forEach((p) => {
      let meta = parseFinanceMetadata(p.observacoes)
      if (meta.receivedDate) {
        const recMs = new Date(meta.receivedDate).getTime()
        const createdMs = p.created_at ? new Date(p.created_at).getTime() : 0
        const pagoMs = p.data_pago_cliente ? new Date(p.data_pago_cliente).getTime() : 0
        const refMs = Math.min(createdMs || Infinity, pagoMs || Infinity)
        if (refMs !== Infinity && !isNaN(recMs) && recMs < refMs - 86400000) {
          meta = {}
        }
      }
      const paymentStatus: "A_RECEBER" | "RECEBIDO" | "ESTORNADO" =
        meta.paymentStatus ||
        (meta.received !== undefined ? (meta.received ? "RECEBIDO" : "A_RECEBER") : undefined) ||
        receberLocalStatuses[p.id_lead] ||
        (receberLocalPaidIds[p.id_lead] ? "RECEBIDO" : "A_RECEBER")

      const commissionVal = getProposalCommissionValue(p)
      if (commissionVal <= 0) return

      const uid = `rec-${p.id_lead}`
      const linkedAcc = accountLinks[uid] !== undefined ? accountLinks[uid] : defaultRecebimentoAccountId

      if (paymentStatus === "ESTORNADO") {
        const entradaOriginalRaw =
          meta.receivedDate || receberLocalPaidDates[p.id_lead] || p.data_pago_cliente
        if (entradaOriginalRaw) {
          entries.push({
            uid,
            sourceId: p.id_lead,
            source: "CONTAS_RECEBER",
            direction: "ENTRADA",
            date: toYMD(entradaOriginalRaw),
            title: p.nome_cliente || "Cliente sem nome",
            subtitle: `${p.banco || "Banco"} • ${p.convenio || "Convênio"} • Lead #${p.id_lead} (Estornado depois)`,
            category: "Comissão Bancária",
            amount: commissionVal,
            status: "REALIZADO",
            rawStatusLabel: "Recebido (Estornado)",
            accountId: linkedAcc,
            sourceRef: "/financeiro/contas-a-receber"
          })
        }

        const estornoDateStr = toYMD(
          meta.estornadoDate ||
            receberLocalEstornadoDates[p.id_lead] ||
            p.updated_at ||
            p.data_pago_cliente ||
            p.created_at
        )
        const estUid = `est-${p.id_lead}`
        const linkedEstAcc = accountLinks[estUid] !== undefined ? accountLinks[estUid] : linkedAcc

        entries.push({
          uid: estUid,
          sourceId: p.id_lead,
          source: "CONTAS_RECEBER",
          direction: "SAIDA",
          date: estornoDateStr,
          title: `Estorno — ${p.nome_cliente || "Cliente sem nome"}`,
          subtitle: `${p.banco || "Banco"} • ${p.convenio || "Convênio"} • Lead #${p.id_lead}`,
          category: "Estorno de Comissão",
          amount: commissionVal,
          status: "REALIZADO",
          rawStatusLabel: "Estornado",
          accountId: linkedEstAcc,
          sourceRef: "/financeiro/contas-a-receber"
        })
        return
      }

      const dateStr =
        paymentStatus === "RECEBIDO"
          ? toYMD(meta.receivedDate || receberLocalPaidDates[p.id_lead] || p.data_pago_cliente || p.updated_at || p.created_at)
          : toYMD(p.data_pago_cliente || p.updated_at || p.created_at)

      entries.push({
        uid,
        sourceId: p.id_lead,
        source: "CONTAS_RECEBER",
        direction: "ENTRADA",
        date: dateStr,
        title: p.nome_cliente || "Cliente sem nome",
        subtitle: `${p.banco || "Banco"} • ${p.convenio || "Convênio"} • Lead #${p.id_lead}`,
        category: "Comissão Bancária",
        amount: commissionVal,
        status: paymentStatus === "RECEBIDO" ? "REALIZADO" : "PREVISTO",
        rawStatusLabel: paymentStatus === "RECEBIDO" ? "Recebido" : "A Receber",
        accountId: linkedAcc,
        sourceRef: "/financeiro/contas-a-receber"
      })
    })

    // 2. CONTAS A PAGAR (Despesas Administrativas)
    bills.forEach((b) => {
      const val = Number(b.valor || 0)
      if (val <= 0) return

      const uid = `pag-${b.id}`
      const linkedAcc = accountLinks[uid] !== undefined ? accountLinks[uid] : defaultPagamentoAccountId
      const mappedStatus: EntryStatus =
        b.status === "Pago" ? "REALIZADO" : b.status === "Atrasado" ? "ATRASADO" : "PREVISTO"

      entries.push({
        uid,
        sourceId: b.id,
        source: "CONTAS_PAGAR",
        direction: "SAIDA",
        date: toYMD(b.data_vencimento || b.created_at),
        title: b.fornecedor || "Despesa",
        subtitle: b.observacoes || "Lançamento em Contas a Pagar",
        category: b.categoria || "Despesa Operacional",
        amount: val,
        status: mappedStatus,
        rawStatusLabel: b.status,
        accountId: linkedAcc,
        sourceRef: "/financeiro/contas-a-pagar"
      })
    })

    // 3. HISTÓRICO PAGAMENTOS PJ (Repasses Líquidos a Parceiros)
    pjPayments.forEach((pj) => {
      const netVal = Number(pj.comissao_liquida || 0)
      if (netVal <= 0) return

      const uid = `pj-${pj.id || pj.id_lead}`
      const linkedAcc = accountLinks[uid] !== undefined ? accountLinks[uid] : defaultPagamentoAccountId

      entries.push({
        uid,
        sourceId: pj.id || pj.id_lead,
        source: "PAGAMENTOS_PJ",
        direction: "SAIDA",
        date: toYMD(pj.data_pagamento || pj.created_at),
        title: `Repasse PJ — ${pj.nome}`,
        subtitle: pj.cliente ? `Cliente: ${pj.cliente} • Lead #${pj.id_lead}` : `Lead #${pj.id_lead}`,
        category: "Comissões PJ",
        amount: netVal,
        status: "REALIZADO",
        rawStatusLabel: "Pago PJ",
        accountId: linkedAcc,
        sourceRef: "/financeiro/historico-pagamentos-pj"
      })
    })

    // 4. MOVIMENTAÇÕES MANUAIS / CONCILIAÇÕES / TRANSFERÊNCIAS BANCÁRIAS
    manualMovements.forEach((m) => {
      if (m.tipo === "TRANSFERENCIA" && m.conta_destino_id) {
        entries.push({
          uid: `man-${m.id}-out`,
          sourceId: m.id,
          source: "MANUAL",
          direction: "TRANSFERENCIA",
          date: toYMD(m.data),
          title: m.descricao || "Transferência entre Contas",
          subtitle: m.observacoes || "Saída por transferência bancária",
          category: m.categoria || "Transferência entre Contas",
          amount: Math.abs(m.valor),
          status: "REALIZADO",
          rawStatusLabel: "Transferência (Saída)",
          accountId: m.conta_id,
          targetAccountId: m.conta_destino_id,
          isTransferOut: true
        })
        entries.push({
          uid: `man-${m.id}-in`,
          sourceId: m.id,
          source: "MANUAL",
          direction: "TRANSFERENCIA",
          date: toYMD(m.data),
          title: m.descricao || "Transferência entre Contas",
          subtitle: m.observacoes || "Entrada por transferência bancária",
          category: m.categoria || "Transferência entre Contas",
          amount: Math.abs(m.valor),
          status: "REALIZADO",
          rawStatusLabel: "Transferência (Entrada)",
          accountId: m.conta_destino_id,
          targetAccountId: m.conta_id,
          isTransferOut: false
        })
      } else {
        const isCredit = m.tipo === "ENTRADA" || (m.tipo === "AJUSTE" && m.valor >= 0)
        entries.push({
          uid: `man-${m.id}`,
          sourceId: m.id,
          source: "MANUAL",
          direction: isCredit ? "ENTRADA" : "SAIDA",
          date: toYMD(m.data),
          title: m.descricao,
          subtitle: m.observacoes || (m.tipo === "AJUSTE" ? "Conciliação bancária" : "Movimentação direta"),
          category: m.categoria || "Movimentação Bancária",
          amount: Math.abs(m.valor),
          status: "REALIZADO",
          rawStatusLabel: m.tipo === "AJUSTE" ? "Conciliado" : isCredit ? "Entrada Direta" : "Saída Direta",
          accountId: m.conta_id
        })
      }
    })

    // Sort descending by date
    return entries.sort((a, b) => b.date.localeCompare(a.date))
  }, [
    proposals,
    bills,
    pjPayments,
    manualMovements,
    accountLinks,
    receberLocalStatuses,
    receberLocalPaidIds,
    receberLocalPaidDates,
    receberLocalEstornadoDates,
    defaultRecebimentoAccountId,
    defaultPagamentoAccountId,
    getProposalCommissionValue
  ])

  // Calculate live balance per Bank Account (Base Balance + Realized entries >= data_referencia)
  const bankAccountsWithBalances = useMemo(() => {
    return bankAccounts.map((acc) => {
      let realizedIn = 0
      let realizedOut = 0
      let projectedIn = 0
      let projectedOut = 0

      allUnifiedEntries.forEach((e) => {
        if (e.accountId !== acc.id) return

        // Only movements on or after reference date affect the typed reference balance
        const isAfterRef = !acc.data_referencia || e.date >= acc.data_referencia

        if (e.status === "REALIZADO") {
          if (e.direction === "ENTRADA" || (e.direction === "TRANSFERENCIA" && !e.isTransferOut)) {
            if (isAfterRef) realizedIn += e.amount
          } else {
            if (isAfterRef) realizedOut += e.amount
          }
        } else {
          if (e.direction === "ENTRADA") projectedIn += e.amount
          else if (e.direction === "SAIDA") projectedOut += e.amount
        }
      })

      const currentBalance = Number(acc.saldo_inicial || 0) + realizedIn - realizedOut
      const projectedBalance = currentBalance + projectedIn - projectedOut

      return {
        ...acc,
        realizedIn,
        realizedOut,
        projectedIn,
        projectedOut,
        currentBalance,
        projectedBalance
      }
    })
  }, [bankAccounts, allUnifiedEntries])

  // Consolidated bank totals
  const consolidatedBankSummary = useMemo(() => {
    const activeAccounts = bankAccountsWithBalances.filter((a) => a.ativa)
    const targetList =
      selectedAccountFilter !== "TODAS" && selectedAccountFilter !== "SEM_CONTA"
        ? activeAccounts.filter((a) => a.id === selectedAccountFilter)
        : activeAccounts

    const totalSaldoAtual = targetList.reduce((acc, a) => acc + a.currentBalance, 0)
    const totalSaldoInicial = targetList.reduce((acc, a) => acc + Number(a.saldo_inicial || 0), 0)
    return {
      totalSaldoAtual,
      totalSaldoInicial,
      count: activeAccounts.length
    }
  }, [bankAccountsWithBalances, selectedAccountFilter])

  // Entries filtered by Period + Account + Source + Search + Status Tab
  const periodAndAccountEntries = useMemo(() => {
    return allUnifiedEntries.filter((e) => {
      if (startDate && e.date < startDate) return false
      if (endDate && e.date > endDate) return false

      if (selectedAccountFilter === "SEM_CONTA") {
        if (e.accountId) return false
      } else if (selectedAccountFilter !== "TODAS") {
        if (e.accountId !== selectedAccountFilter) return false
      }

      if (selectedSourceFilter !== "TODAS" && e.source !== selectedSourceFilter) return false

      return true
    })
  }, [allUnifiedEntries, startDate, endDate, selectedAccountFilter, selectedSourceFilter])

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return periodAndAccountEntries.filter((e) => {
      if (selectedStatusTab !== "TODOS" && e.status !== selectedStatusTab) return false
      if (q) {
        const match =
          e.title.toLowerCase().includes(q) ||
          e.subtitle.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.rawStatusLabel.toLowerCase().includes(q)
        if (!match) return false
      }
      return true
    })
  }, [periodAndAccountEntries, selectedStatusTab, searchTerm])

  useEffect(() => {
    setCurrentPage(1)
  }, [startDate, endDate, selectedAccountFilter, selectedSourceFilter, selectedStatusTab, searchTerm])

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / itemsPerPage))
  const paginatedEntries = useMemo(
    () => filteredEntries.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage),
    [filteredEntries, currentPage]
  )

  // Period KPI Summary (excludes internal transfers when viewing "TODAS" so company totals don't double-count)
  const periodMetrics = useMemo(() => {
    const isSingleAccount = selectedAccountFilter !== "TODAS" && selectedAccountFilter !== "SEM_CONTA"

    let entradasRealizadas = 0
    let entradasPrevistas = 0
    let saidasRealizadas = 0
    let saidasPrevistas = 0
    let saidasAtrasadas = 0
    let totalPjPeriodo = 0
    let totalReceberRecebido = 0
    let totalPagarPago = 0

    periodAndAccountEntries.forEach((e) => {
      if (e.direction === "TRANSFERENCIA") {
        if (!isSingleAccount) return
        if (e.isTransferOut) saidasRealizadas += e.amount
        else entradasRealizadas += e.amount
        return
      }

      if (e.direction === "ENTRADA") {
        if (e.status === "REALIZADO") {
          entradasRealizadas += e.amount
          if (e.source === "CONTAS_RECEBER") totalReceberRecebido += e.amount
        } else {
          entradasPrevistas += e.amount
        }
      } else if (e.direction === "SAIDA") {
        if (e.status === "REALIZADO") {
          saidasRealizadas += e.amount
          if (e.source === "PAGAMENTOS_PJ") totalPjPeriodo += e.amount
          if (e.source === "CONTAS_PAGAR") totalPagarPago += e.amount
        } else if (e.status === "ATRASADO") {
          saidasAtrasadas += e.amount
        } else {
          saidasPrevistas += e.amount
        }
      }
    })

    // Global open payables & receivables (for forward projection)
    let globalAReceber = 0
    let globalAPagarAberto = 0
    let globalAPagarAtrasado = 0
    let countAtrasadas = 0
    let unlinkedCount = 0

    allUnifiedEntries.forEach((e) => {
      if (!e.accountId && e.source !== "MANUAL") unlinkedCount++
      if (selectedAccountFilter !== "TODAS" && selectedAccountFilter !== "SEM_CONTA" && e.accountId !== selectedAccountFilter) return
      if (e.source === "CONTAS_RECEBER" && e.status === "PREVISTO") globalAReceber += e.amount
      if (e.source === "CONTAS_PAGAR" && e.status === "PREVISTO") globalAPagarAberto += e.amount
      if (e.source === "CONTAS_PAGAR" && e.status === "ATRASADO") {
        globalAPagarAtrasado += e.amount
        countAtrasadas++
      }
    })

    const resultadoLiquidoRealizado = entradasRealizadas - saidasRealizadas
    const saldoProjetadoGlobal = consolidatedBankSummary.totalSaldoAtual + globalAReceber - (globalAPagarAberto + globalAPagarAtrasado)
    const margemRetidaAposPJ = totalReceberRecebido - totalPjPeriodo

    return {
      entradasRealizadas,
      entradasPrevistas,
      saidasRealizadas,
      saidasPrevistas,
      saidasAtrasadas,
      totalPjPeriodo,
      totalReceberRecebido,
      totalPagarPago,
      resultadoLiquidoRealizado,
      globalAReceber,
      globalAPagarAberto,
      globalAPagarAtrasado,
      countAtrasadas,
      unlinkedCount,
      saldoProjetadoGlobal,
      margemRetidaAposPJ
    }
  }, [periodAndAccountEntries, allUnifiedEntries, selectedAccountFilter, consolidatedBankSummary.totalSaldoAtual])

  // Chart Data (Grouped daily for <= 45 days range, or monthly otherwise)
  const chartData = useMemo(() => {
    const isSingleAccount = selectedAccountFilter !== "TODAS" && selectedAccountFilter !== "SEM_CONTA"
    let groupByMonth = false
    if (startDate && endDate) {
      const diffMs = new Date(endDate).getTime() - new Date(startDate).getTime()
      const diffDays = diffMs / 86400000
      if (diffDays > 45) groupByMonth = true
    } else if (!startDate || !endDate) {
      groupByMonth = true
    }

    const buckets = new Map<string, { key: string; label: string; entradas: number; saidas: number; saldoDia: number }>()

    const sorted = [...periodAndAccountEntries].sort((a, b) => a.date.localeCompare(b.date))
    sorted.forEach((e) => {
      if (e.direction === "TRANSFERENCIA" && !isSingleAccount) return
      const key = groupByMonth ? e.date.slice(0, 7) : e.date
      const label = groupByMonth
        ? (() => {
            try {
              return format(parseISO(`${key}-01`), "MMM/yy", { locale: ptBR }).toUpperCase()
            } catch {
              return key
            }
          })()
        : (() => {
            try {
              return format(parseISO(key), "dd/MM")
            } catch {
              return key
            }
          })()

      const curr = buckets.get(key) || { key, label, entradas: 0, saidas: 0, saldoDia: 0 }
      if (e.direction === "ENTRADA" || (e.direction === "TRANSFERENCIA" && !e.isTransferOut)) {
        curr.entradas += e.amount
      } else {
        curr.saidas += e.amount
      }
      curr.saldoDia = curr.entradas - curr.saidas
      buckets.set(key, curr)
    })

    let runningSaldo = consolidatedBankSummary.totalSaldoAtual
    // Build cumulative projection relative to period net movement
    const list = Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key))
    let acc = 0
    return list.map((item) => {
      acc += item.entradas - item.saidas
      return {
        ...item,
        entradas: Math.round(item.entradas * 100) / 100,
        saidas: Math.round(item.saidas * 100) / 100,
        fluxoAcumulado: Math.round((runningSaldo === 0 ? acc : acc) * 100) / 100
      }
    })
  }, [periodAndAccountEntries, startDate, endDate, selectedAccountFilter, consolidatedBankSummary.totalSaldoAtual])

  // ==========================================
  // HANDLERS: PERIOD PRESETS
  // ==========================================

  const handleApplyPreset = (preset: typeof periodPreset) => {
    setPeriodPreset(preset)
    const now = new Date()
    if (preset === "HOJE") {
      const todayStr = format(now, "yyyy-MM-dd")
      setStartDate(todayStr)
      setEndDate(todayStr)
    } else if (preset === "MES_ATUAL") {
      setStartDate(format(startOfMonth(now), "yyyy-MM-dd"))
      setEndDate(format(endOfMonth(now), "yyyy-MM-dd"))
    } else if (preset === "MES_ANTERIOR") {
      const prev = subMonths(now, 1)
      setStartDate(format(startOfMonth(prev), "yyyy-MM-dd"))
      setEndDate(format(endOfMonth(prev), "yyyy-MM-dd"))
    } else if (preset === "ULTIMOS_30") {
      setStartDate(format(subDays(now, 30), "yyyy-MM-dd"))
      setEndDate(format(now, "yyyy-MM-dd"))
    } else if (preset === "PROXIMOS_30") {
      setStartDate(format(now, "yyyy-MM-dd"))
      setEndDate(format(addDays(now, 30), "yyyy-MM-dd"))
    } else if (preset === "ANO_ATUAL") {
      setStartDate(format(startOfYear(now), "yyyy-MM-dd"))
      setEndDate(format(endOfYear(now), "yyyy-MM-dd"))
    } else if (preset === "TUDO") {
      setStartDate("")
      setEndDate("")
    }
  }

  // ==========================================
  // HANDLERS: BANK ACCOUNTS CRUD & RECONCILIATION
  // ==========================================

  const openNewAccountModal = () => {
    setEditingAccount(null)
    setAccNome("")
    setAccBanco(BANK_INSTITUTIONS[0])
    setAccAgencia("")
    setAccConta("")
    setAccTipo("CORRENTE")
    setAccSaldoInicial("")
    setAccDataRef(format(new Date(), "yyyy-MM-dd"))
    setAccCor(ACCOUNT_COLORS[bankAccounts.length % ACCOUNT_COLORS.length])
    setAccDefaultReceb(bankAccounts.length === 0)
    setAccDefaultPag(bankAccounts.length === 0)
    setIsAccountModalOpen(true)
  }

  const openEditAccountModal = (acc: BankAccount) => {
    setEditingAccount(acc)
    setAccNome(acc.nome)
    setAccBanco(acc.banco)
    setAccAgencia(acc.agencia || "")
    setAccConta(acc.conta || "")
    setAccTipo(acc.tipo)
    setAccSaldoInicial(Number(acc.saldo_inicial || 0).toFixed(2).replace(".", ","))
    setAccDataRef(acc.data_referencia || format(new Date(), "yyyy-MM-dd"))
    setAccCor(acc.cor || ACCOUNT_COLORS[0])
    setAccDefaultReceb(Boolean(acc.is_default_recebimento))
    setAccDefaultPag(Boolean(acc.is_default_pagamento))
    setIsAccountModalOpen(true)
  }

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!accNome.trim()) {
      toast.error("Informe o apelido/nome da conta bancária.")
      return
    }
    const parsedSaldo = parseBRLInput(accSaldoInicial)
    const nowIso = new Date().toISOString()

    const payload: BankAccount = {
      id: editingAccount ? editingAccount.id : `bank-${Date.now()}`,
      nome: accNome.trim(),
      banco: accBanco,
      agencia: accAgencia.trim(),
      conta: accConta.trim(),
      tipo: accTipo,
      saldo_inicial: parsedSaldo,
      data_referencia: accDataRef || format(new Date(), "yyyy-MM-dd"),
      cor: accCor,
      is_default_recebimento: accDefaultReceb,
      is_default_pagamento: accDefaultPag,
      ativa: true,
      updated_at: nowIso
    }

    let updatedList = editingAccount
      ? bankAccounts.map((a) => (a.id === editingAccount.id ? payload : a))
      : [...bankAccounts, payload]

    // Ensure single default per type
    if (accDefaultReceb) {
      updatedList = updatedList.map((a) => ({ ...a, is_default_recebimento: a.id === payload.id }))
    }
    if (accDefaultPag) {
      updatedList = updatedList.map((a) => ({ ...a, is_default_pagamento: a.id === payload.id }))
    }

    setBankAccounts(updatedList)
    saveAccountsLocally(updatedList)

    if (supabaseAccountsTableAvailableRef.current === true) {
      try {
        await supabase.from("financeiro_contas_bancarias").upsert(updatedList)
      } catch {}
    }

    setIsAccountModalOpen(false)
    toast.success(editingAccount ? "Conta bancária atualizada!" : "Conta bancária cadastrada e integrada!")
  }

  const handleDeleteBankAccount = async (acc: BankAccount) => {
    const updated = bankAccounts.filter((a) => a.id !== acc.id)
    setBankAccounts(updated)
    saveAccountsLocally(updated)
    if (selectedAccountFilter === acc.id) setSelectedAccountFilter("TODAS")

    if (supabaseAccountsTableAvailableRef.current === true) {
      try {
        await supabase.from("financeiro_contas_bancarias").delete().eq("id", acc.id)
      } catch {}
    }
    toast.success(`Conta "${acc.nome}" removida.`)
  }

  const openReconcileModal = (acc: BankAccount & { currentBalance: number }) => {
    setReconcileTargetAccount(acc)
    setReconcileRealBalanceInput(acc.currentBalance.toFixed(2).replace(".", ","))
    setReconcileDate(format(new Date(), "yyyy-MM-dd"))
    setReconcileObs("")
  }

  const handleConfirmReconciliation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reconcileTargetAccount) return
    const targetAccWithBalance = bankAccountsWithBalances.find((a) => a.id === reconcileTargetAccount.id)
    if (!targetAccWithBalance) return

    const realBalance = parseBRLInput(reconcileRealBalanceInput)
    const diff = realBalance - targetAccWithBalance.currentBalance

    if (Math.abs(diff) < 0.005) {
      toast.success("O saldo informado já está 100% conciliado com o sistema!")
      setReconcileTargetAccount(null)
      return
    }

    const newAdjustment: ManualCashMovement = {
      id: `adj-${Date.now()}`,
      tipo: "AJUSTE",
      descricao: `Conciliação de Saldo — ${reconcileTargetAccount.nome}`,
      categoria: "Conciliação de Saldo",
      valor: diff,
      data: reconcileDate || format(new Date(), "yyyy-MM-dd"),
      conta_id: reconcileTargetAccount.id,
      observacoes:
        reconcileObs.trim() ||
        `Saldo ajustado de ${formatBRL(targetAccWithBalance.currentBalance)} para ${formatBRL(realBalance)} conforme extrato bancário.`,
      created_at: new Date().toISOString()
    }

    const updatedMovs = [newAdjustment, ...manualMovements]
    setManualMovements(updatedMovs)
    saveManualLocally(updatedMovs)

    if (supabaseMovementsTableAvailableRef.current === true) {
      try {
        await supabase.from("financeiro_fluxo_movimentacoes").insert([newAdjustment])
      } catch {}
    }

    setReconcileTargetAccount(null)
    toast.success(`Saldo de "${reconcileTargetAccount.nome}" conciliado para ${formatBRL(realBalance)}!`)
  }

  // ==========================================
  // HANDLERS: MANUAL MOVEMENTS / TRANSFERS / LINKS
  // ==========================================

  const openNewMovementModal = (presetType: "ENTRADA" | "SAIDA" | "TRANSFERENCIA" = "ENTRADA", presetAccId?: string) => {
    if (bankAccounts.length === 0) {
      toast.error("Cadastre ao menos uma conta bancária antes de lançar movimentações.")
      openNewAccountModal()
      return
    }
    setMovTipo(presetType)
    setMovDescricao("")
    setMovCategoria(
      presetType === "TRANSFERENCIA"
        ? "Transferência entre Contas"
        : presetType === "ENTRADA"
          ? "Aporte de Sócio / Capital"
          : "Pagamento Avulso"
    )
    setMovValor("")
    setMovData(format(new Date(), "yyyy-MM-dd"))
    const firstId = presetAccId || bankAccounts[0].id
    setMovContaId(firstId)
    const secondAcc = bankAccounts.find((a) => a.id !== firstId)
    setMovContaDestinoId(secondAcc?.id || firstId)
    setMovObs("")
    setIsMovementModalOpen(true)
  }

  const handleSaveManualMovement = async (e: React.FormEvent) => {
    e.preventDefault()
    const val = Math.abs(parseBRLInput(movValor))
    if (val <= 0) {
      toast.error("Informe um valor maior que zero.")
      return
    }
    if (!movContaId) {
      toast.error("Selecione a conta bancária.")
      return
    }
    if (movTipo === "TRANSFERENCIA" && (!movContaDestinoId || movContaDestinoId === movContaId)) {
      toast.error("Selecione uma conta de destino diferente da conta de origem.")
      return
    }

    const newItem: ManualCashMovement = {
      id: `mov-${Date.now()}`,
      tipo: movTipo,
      descricao:
        movDescricao.trim() ||
        (movTipo === "TRANSFERENCIA"
          ? `Transferência Bancária`
          : movTipo === "ENTRADA"
            ? "Entrada Bancária"
            : "Saída Bancária"),
      categoria: movCategoria,
      valor: val,
      data: movData || format(new Date(), "yyyy-MM-dd"),
      conta_id: movContaId,
      conta_destino_id: movTipo === "TRANSFERENCIA" ? movContaDestinoId : undefined,
      observacoes: movObs.trim() || undefined,
      created_at: new Date().toISOString()
    }

    const updated = [newItem, ...manualMovements]
    setManualMovements(updated)
    saveManualLocally(updated)

    if (supabaseMovementsTableAvailableRef.current === true) {
      try {
        await supabase.from("financeiro_fluxo_movimentacoes").insert([newItem])
      } catch {}
    }

    setIsMovementModalOpen(false)
    toast.success("Movimentação bancária registrada no Fluxo de Caixa!")
  }

  const handleDeleteManualMovement = async (sourceId: string) => {
    const updated = manualMovements.filter((m) => m.id !== sourceId)
    setManualMovements(updated)
    saveManualLocally(updated)
    if (supabaseMovementsTableAvailableRef.current === true) {
      try {
        await supabase.from("financeiro_fluxo_movimentacoes").delete().eq("id", sourceId)
      } catch {}
    }
    toast.success("Lançamento manual removido.")
  }

  const handleAssignAccountToEntry = async (uid: string, accountId: string) => {
    const nextLinks = { ...accountLinks }
    if (accountId) {
      nextLinks[uid] = accountId
    } else {
      delete nextLinks[uid]
    }
    setAccountLinks(nextLinks)
    saveAccountLinksLocally(nextLinks)

    if (supabaseLinksTableAvailableRef.current === true) {
      try {
        if (accountId) {
          await supabase.from("financeiro_fluxo_vinculos").upsert([
            {
              uid,
              conta_id: accountId,
              updated_at: new Date().toISOString()
            }
          ])
        } else {
          await supabase.from("financeiro_fluxo_vinculos").delete().eq("uid", uid)
        }
      } catch {}
    }
    toast.success("Vínculo com conta bancária atualizado!")
  }

  // Quick pay toggle for Contas a Pagar synced with Supabase and localStorage("sharkconsig_bills")
  const handleToggleBillPaid = async (billId: string) => {
    const target = bills.find((b) => b.id === billId)
    if (!target) return
    const today = startOfDay(new Date())
    const due = target.data_vencimento ? startOfDay(new Date(target.data_vencimento)) : today
    const unpayStatus: "Pendente" | "Atrasado" = !isNaN(due.getTime()) && isBefore(due, today) ? "Atrasado" : "Pendente"
    const nextStatus: BillRecord["status"] = target.status === "Pago" ? unpayStatus : "Pago"

    const updated = bills.map((b) => (b.id === billId ? { ...b, status: nextStatus } : b))
    setBills(updated)
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.BILLS, JSON.stringify(updated))
      window.dispatchEvent(new Event("storage"))
    }
    if (supabaseBillsTableAvailableRef.current !== false) {
      try {
        await supabase
          .from("financeiro_contas_a_pagar")
          .update({ status: nextStatus })
          .eq("id", billId)
      } catch {}
    }
    toast.success("Status da despesa atualizado em Contas a Pagar e no Fluxo de Caixa!")
  }

  // ==========================================
  // EXCEL EXPORT
  // ==========================================

  const handleExportExcel = async () => {
    if (filteredEntries.length === 0) {
      toast.error("Não há movimentações filtradas para exportar.")
      return
    }
    const workbook = new ExcelJS.Workbook()
    const ws = workbook.addWorksheet("Fluxo de Caixa")

    ws.columns = [
      { header: "Data", key: "date", width: 14 },
      { header: "Origem", key: "source", width: 20 },
      { header: "Descrição", key: "title", width: 32 },
      { header: "Categoria", key: "category", width: 22 },
      { header: "Conta Bancária", key: "account", width: 24 },
      { header: "Tipo", key: "direction", width: 15 },
      { header: "Valor (R$)", key: "amount", width: 18 },
      { header: "Status", key: "status", width: 16 }
    ]

    ws.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFF" } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "0F172A" } }
      cell.alignment = { horizontal: "center", vertical: "middle" }
    })
    ws.getRow(1).height = 24

    const sourceLabelMap: Record<IntegratedSource, string> = {
      CONTAS_RECEBER: "Contas a Receber",
      CONTAS_PAGAR: "Contas a Pagar",
      PAGAMENTOS_PJ: "Pagamentos PJ",
      MANUAL: "Movimentação Bancária"
    }

    filteredEntries.forEach((e) => {
      const accName = bankAccounts.find((a) => a.id === e.accountId)?.nome || "Não vinculada"
      const signedValue =
        e.direction === "SAIDA" || e.isTransferOut ? -Math.abs(e.amount) : Math.abs(e.amount)

      const row = ws.addRow({
        date: formatShortDate(e.date),
        source: sourceLabelMap[e.source],
        title: e.title,
        category: e.category,
        account: accName,
        direction: e.direction === "TRANSFERENCIA" ? "Transferência" : e.direction === "ENTRADA" ? "Entrada" : "Saída",
        amount: signedValue,
        status: e.rawStatusLabel
      })
      row.getCell("amount").numFmt = '"R$"#,##0.00;[Red]-"R$"#,##0.00'
    })

    const buffer = await workbook.xlsx.writeBuffer()
    saveAs(
      new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      `SharkConsig_Fluxo_de_Caixa_${format(new Date(), "yyyy-MM-dd")}.xlsx`
    )
    toast.success("Fluxo de Caixa exportado para Excel!")
  }

  // ==========================================
  // RENDER HELPERS
  // ==========================================

  const getSourceBadge = (source: IntegratedSource) => {
    switch (source) {
      case "CONTAS_RECEBER":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9.5px] font-extrabold uppercase tracking-wider">
            Contas a Receber
          </span>
        )
      case "CONTAS_PAGAR":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200 text-[9.5px] font-extrabold uppercase tracking-wider">
            Contas a Pagar
          </span>
        )
      case "PAGAMENTOS_PJ":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200 text-[9.5px] font-extrabold uppercase tracking-wider">
            Pagamentos PJ
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[9.5px] font-extrabold uppercase tracking-wider">
            Banco / Manual
          </span>
        )
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      <Header title="FLUXO DE CAIXA" />

      <main
        className={cn(
          "flex-1 p-4 lg:p-8 bg-slate-50/50 space-y-7 mx-auto w-full transition-all duration-300",
          isCollapsed ? "max-w-full lg:px-10" : "max-w-[1600px]"
        )}
      >
        {/* TOP HEADER & QUICK ACTIONS */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#171717] text-[#00D492] flex items-center justify-center shrink-0 shadow-sm">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight">
                Gestão Integrada de Fluxo de Caixa e Contas Bancárias
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Visão consolidada de saldos bancários integrada automaticamente com{" "}
                <strong className="text-slate-700">Contas a Receber</strong>,<br />
                <strong className="text-slate-700">Contas a Pagar</strong> e{" "}
                <strong className="text-slate-700">Histórico Pagamentos PJ</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-nowrap items-center gap-2 shrink-0 max-w-full overflow-x-auto pb-0.5 sm:pb-0">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
              {[
                { key: "HOJE", label: "Hoje" },
                { key: "MES_ATUAL", label: "Mês" },
                { key: "ANO_ATUAL", label: "Ano" }
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleApplyPreset(p.key as typeof periodPreset)}
                  className={cn(
                    "h-7 px-2.5 sm:px-3 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap",
                    periodPreset === p.key
                      ? "bg-[#171717] text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-2.5 h-9 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
              <input
                type="date"
                aria-label="Data início"
                title="Data início"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value)
                  setPeriodPreset("CUSTOM")
                }}
                className="bg-transparent text-[10.5px] sm:text-[11px] font-bold text-slate-700 focus:outline-none cursor-pointer w-[96px] sm:w-auto"
              />
              <span className="text-[10px] font-bold text-slate-400 uppercase shrink-0">até</span>
              <input
                type="date"
                aria-label="Data fim"
                title="Data fim"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value)
                  setPeriodPreset("CUSTOM")
                }}
                className="bg-transparent text-[10.5px] sm:text-[11px] font-bold text-slate-700 focus:outline-none cursor-pointer w-[96px] sm:w-auto"
              />
            </div>
          </div>
        </div>

        {/* EXECUTIVE KPI CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {/* KPI 1: Saldo Consolidado em Bancos */}
          <Card className="border border-slate-200 bg-white rounded-2xl shadow-sm hover:shadow-md transition-all">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[9.5px] font-extrabold text-slate-500 uppercase tracking-widest">
                  SALDO EM CONTAS BANCÁRIAS
                </p>
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                  <Landmark className="w-3.5 h-3.5" />
                </div>
              </div>
              <p
                className={cn(
                  "text-xl font-black tracking-tight tabular-nums mb-2.5",
                  consolidatedBankSummary.totalSaldoAtual >= 0 ? "text-slate-900" : "text-rose-600"
                )}
              >
                {formatBRL(consolidatedBankSummary.totalSaldoAtual)}
              </p>
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                  {consolidatedBankSummary.count} {consolidatedBankSummary.count === 1 ? "conta ativa" : "contas ativas"}
                </span>
                <span className="font-semibold text-slate-400">
                  Base: {formatBRL(consolidatedBankSummary.totalSaldoInicial)}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* KPI 2: Entradas no Período (Contas a Receber) */}
          <Card className="border border-slate-200 bg-white rounded-2xl shadow-sm hover:shadow-md transition-all">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[9.5px] font-extrabold text-slate-500 uppercase tracking-widest">
                  ENTRADAS NO PERÍODO
                </p>
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <p className="text-xl font-black text-emerald-600 tracking-tight tabular-nums mb-2.5">
                {formatBRL(periodMetrics.entradasRealizadas)}
              </p>
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold">Realizado</span>
                <span className="font-bold text-slate-500">
                  A receber: <strong className="text-slate-800">{formatBRL(periodMetrics.entradasPrevistas)}</strong>
                </span>
              </div>
            </CardContent>
          </Card>

          {/* KPI 3: Saídas no Período (Contas a Pagar + PJ) */}
          <Card className="border border-slate-200 bg-white rounded-2xl shadow-sm hover:shadow-md transition-all">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[9.5px] font-extrabold text-slate-500 uppercase tracking-widest">
                  SAÍDAS NO PERÍODO (DESPESAS + PJ)
                </p>
                <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <TrendingDown className="w-4 h-4" />
                </div>
              </div>
              <p className="text-xl font-black text-rose-600 tracking-tight tabular-nums mb-2.5">
                {formatBRL(periodMetrics.saidasRealizadas)}
              </p>
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-700 font-bold">
                  PJ: {formatBRL(periodMetrics.totalPjPeriodo)}
                </span>
                <span className="font-bold text-orange-600">
                  Aberto: {formatBRL(periodMetrics.saidasPrevistas + periodMetrics.saidasAtrasadas)}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* KPI 4: Saldo Projetado Inteligente */}
          <Card className="border border-slate-200 bg-white rounded-2xl shadow-sm hover:shadow-md transition-all">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[9.5px] font-extrabold text-slate-500 uppercase tracking-widest">
                  SALDO PROJETADO (LÍQUIDO)
                </p>
                <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                  <PiggyBank className="w-4 h-4" />
                </div>
              </div>
              <p
                className={cn(
                  "text-xl font-black tracking-tight tabular-nums mb-2.5",
                  periodMetrics.saldoProjetadoGlobal >= 0 ? "text-sky-700" : "text-rose-600"
                )}
              >
                {formatBRL(periodMetrics.saldoProjetadoGlobal)}
              </p>
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span
                  className={cn(
                    "px-2 py-0.5 rounded font-bold text-white",
                    periodMetrics.resultadoLiquidoRealizado >= 0 ? "bg-emerald-600" : "bg-rose-600"
                  )}
                >
                  Líq. Período: {formatBRL(periodMetrics.resultadoLiquidoRealizado)}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* CONTAS BANCÁRIAS DA EMPRESA */}
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-700" />
                <h2 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                  Contas Bancárias da Empresa
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Clique em <strong>Conciliar Saldo</strong> para ajustar ao saldo exato do seu extrato bancário
              </p>
            </div>
            {bankAccountsWithBalances.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openNewMovementModal("ENTRADA")}
                  className="h-9 px-3.5 text-[10px] font-black uppercase tracking-widest border-slate-200 bg-white hover:bg-slate-50 text-slate-800 rounded-lg cursor-pointer gap-1.5"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-600" />
                  Movimentar / Transferir
                </Button>
                <Button
                  type="button"
                  onClick={openNewAccountModal}
                  className="h-9 px-4 bg-[#171717] hover:bg-[#171717]/90 text-white text-[10px] font-black uppercase tracking-widest rounded-lg cursor-pointer gap-1.5 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5 text-[#00D492]" />
                  Nova Conta Bancária
                </Button>
              </div>
            )}
          </div>

          {bankAccountsWithBalances.length === 0 ? (
            <Card className="border border-dashed border-slate-300 bg-white rounded-2xl">
              <CardContent className="p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Landmark className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      Nenhuma conta bancária cadastrada ainda
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cadastre as contas correntes, contas digitais ou caixa da empresa para preencher os saldos iniciais e integrar automaticamente recebimentos e pagamentos.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openNewMovementModal("ENTRADA")}
                    className="h-10 px-4 text-[10px] font-black uppercase tracking-widest border-slate-200 bg-white hover:bg-slate-50 text-slate-800 rounded-xl cursor-pointer gap-1.5"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-600" />
                    Movimentar / Transferir
                  </Button>
                  <Button
                    type="button"
                    onClick={openNewAccountModal}
                    className="h-10 px-5 bg-[#171717] hover:bg-[#171717]/90 text-white text-[10px] font-black uppercase tracking-widest rounded-xl shrink-0 cursor-pointer gap-1.5"
                  >
                    <Plus className="w-4 h-4 text-[#00D492]" />
                    Nova Conta Bancária
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {bankAccountsWithBalances.map((acc) => {
                const isSelected = selectedAccountFilter === acc.id
                return (
                  <Card
                    key={acc.id}
                    className={cn(
                      "border bg-white rounded-2xl shadow-sm transition-all overflow-hidden",
                      isSelected ? "border-slate-900 ring-2 ring-slate-900/10" : "border-slate-200 hover:border-slate-300"
                    )}
                  >
                    <div className="h-1.5 w-full" style={{ backgroundColor: acc.cor || "#0F172A" }} />
                    <CardContent className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-black text-slate-900 truncate">{acc.nome}</h3>
                            {acc.is_default_recebimento && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-extrabold uppercase">
                                Padrão Receb.
                              </span>
                            )}
                            {acc.is_default_pagamento && (
                              <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-700 text-[9px] font-extrabold uppercase">
                                Padrão Pag.
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                            {acc.banco}
                            {(acc.agencia || acc.conta) && ` • Ag ${acc.agencia || "-"} / Cc ${acc.conta || "-"}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditAccountModal(acc)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                            title="Editar conta bancária"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBankAccount(acc)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Excluir conta bancária"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 flex items-center justify-between gap-3">
                        <div>
                          <span className="block text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">
                            Saldo Atual em Conta
                          </span>
                          <span
                            className={cn(
                              "block text-lg font-black tracking-tight tabular-nums mt-0.5",
                              acc.currentBalance >= 0 ? "text-slate-900" : "text-rose-600"
                            )}
                          >
                            {formatBRL(acc.currentBalance)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">
                            Saldo Projetado
                          </span>
                          <span className="block text-xs font-extrabold text-sky-700 tabular-nums mt-0.5">
                            {formatBRL(acc.projectedBalance)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[10px]">
                        <div className="bg-white border border-slate-100 rounded-lg px-2.5 py-1.5">
                          <span className="block text-slate-400 font-semibold">Base ({formatShortDate(acc.data_referencia)})</span>
                          <span className="font-extrabold text-slate-700 tabular-nums">{formatBRL(acc.saldo_inicial)}</span>
                        </div>
                        <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg px-2.5 py-1.5">
                          <span className="block text-emerald-600 font-semibold">+ Entradas</span>
                          <span className="font-extrabold text-emerald-700 tabular-nums">{formatBRL(acc.realizedIn)}</span>
                        </div>
                        <div className="bg-rose-50/50 border border-rose-100 rounded-lg px-2.5 py-1.5">
                          <span className="block text-rose-500 font-semibold">- Saídas</span>
                          <span className="font-extrabold text-rose-700 tabular-nums">{formatBRL(acc.realizedOut)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openReconcileModal(acc)}
                          className="flex-1 h-8 text-[10px] font-black uppercase tracking-wider border-slate-200 hover:bg-slate-50 text-slate-800 rounded-lg cursor-pointer gap-1"
                        >
                          <SlidersHorizontal className="w-3 h-3 text-emerald-600" />
                          Conciliar Saldo
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openNewMovementModal("TRANSFERENCIA", acc.id)}
                          className="h-8 px-2.5 text-[10px] font-bold uppercase tracking-wider border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg cursor-pointer"
                          title="Transferir desta conta"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant={isSelected ? "default" : "outline"}
                          onClick={() => setSelectedAccountFilter(isSelected ? "TODAS" : acc.id)}
                          className={cn(
                            "h-8 px-2.5 text-[10px] font-black uppercase tracking-wider rounded-lg cursor-pointer",
                            isSelected ? "bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                          )}
                        >
                          {isSelected ? "Filtrada" : "Extrato"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </section>

        {/* GRÁFICO DE EVOLUÇÃO + DIAGNÓSTICO INTELIGENTE DO ADMINISTRADOR */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Chart */}
          <Card className="xl:col-span-8 border border-slate-200 bg-white rounded-2xl shadow-sm">
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                    Evolução Financeira (Entradas x Saídas x Fluxo Acumulado)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Comparativo integrado do período selecionado para tomada de decisão gerencial.
                  </p>
                </div>
              </div>

              {chartData.length === 0 ? (
                <div className="h-[270px] flex items-center justify-center bg-slate-50/70 border border-dashed border-slate-200 rounded-xl text-xs font-semibold text-slate-400">
                  Nenhuma movimentação registrada no período selecionado para gerar o gráfico.
                </div>
              ) : (
                <div className="h-[270px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748B", fontWeight: 700 }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 10, fill: "#64748B", fontWeight: 700 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `R$${v >= 1000 || v <= -1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                      />
                      <Tooltip
                        formatter={(value: any, name: any) => [formatBRL(Number(value || 0)), name]}
                        contentStyle={{
                          borderRadius: "12px",
                          border: "1px solid #E2E8F0",
                          boxShadow: "0 10px 25px rgba(15,23,42,0.08)",
                          fontSize: "12px",
                          fontWeight: 700
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px", fontWeight: 700 }} />
                      <Bar dataKey="entradas" name="Entradas" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="saidas" name="Saídas" fill="#F43F5E" radius={[6, 6, 0, 0]} maxBarSize={28} />
                      <Line
                        type="monotone"
                        dataKey="fluxoAcumulado"
                        name="Fluxo Líquido Acumulado"
                        stroke="#0F172A"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Smart Financial Insights Panel */}
          <Card className="xl:col-span-4 border border-slate-200 bg-white rounded-2xl shadow-sm flex flex-col justify-between">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 uppercase tracking-widest">
                    Diagnóstico Inteligente
                  </h3>
                  <p className="text-[11px] text-slate-500">Resumo estratégico para o Administrador</p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                {/* Alert 1: Overdue bills */}
                {periodMetrics.countAtrasadas > 0 ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold text-rose-800">
                        {periodMetrics.countAtrasadas}{" "}
                        {periodMetrics.countAtrasadas === 1 ? "conta em atraso" : "contas em atraso"} ({formatBRL(periodMetrics.globalAPagarAtrasado)})
                      </p>
                      <p className="text-[11px] text-rose-700 mt-0.5">
                        Regularize no extrato abaixo ou em Contas a Pagar para manter o fluxo atualizado.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold text-emerald-800">Nenhuma despesa vencida em atraso</p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        Compromissos de Contas a Pagar estão em dia.
                      </p>
                    </div>
                  </div>
                )}

                {/* Insight 2: Margin retained after PJ */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600">Margem após Repasse PJ (período)</span>
                    <span
                      className={cn(
                        "font-black tabular-nums",
                        periodMetrics.margemRetidaAposPJ >= 0 ? "text-emerald-700" : "text-rose-600"
                      )}
                    >
                      {formatBRL(periodMetrics.margemRetidaAposPJ)}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 leading-snug">
                    Comissões recebidas ({formatBRL(periodMetrics.totalReceberRecebido)}) menos repasses PJ pagos ({formatBRL(periodMetrics.totalPjPeriodo)}).
                  </p>
                </div>

                {/* Insight 3: Unlinked entries alert */}
                {periodMetrics.unlinkedCount > 0 && bankAccounts.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold text-amber-800">
                        {periodMetrics.unlinkedCount} lançamentos sem conta bancária padrão
                      </p>
                      <p className="text-[11px] text-amber-700 mt-0.5">
                        Defina uma conta padrão de Recebimento/Pagamento ou vincule diretamente na tabela abaixo.
                      </p>
                    </div>
                  </div>
                )}

                {/* Quick module links */}
                <div className="pt-2 grid grid-cols-3 gap-2">
                  <Link
                    href="/financeiro/contas-a-receber"
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-center transition-colors"
                  >
                    <span className="block text-[9.5px] font-black text-emerald-700 uppercase">Receber</span>
                    <span className="text-[10px] text-slate-500 inline-flex items-center gap-0.5 mt-0.5">
                      Abrir <ExternalLink className="w-2.5 h-2.5" />
                    </span>
                  </Link>
                  <Link
                    href="/financeiro/contas-a-pagar"
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-center transition-colors"
                  >
                    <span className="block text-[9.5px] font-black text-orange-600 uppercase">Pagar</span>
                    <span className="text-[10px] text-slate-500 inline-flex items-center gap-0.5 mt-0.5">
                      Abrir <ExternalLink className="w-2.5 h-2.5" />
                    </span>
                  </Link>
                  <Link
                    href="/financeiro/historico-pagamentos-pj"
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-center transition-colors"
                  >
                    <span className="block text-[9.5px] font-black text-violet-700 uppercase">Hist. PJ</span>
                    <span className="text-[10px] text-slate-500 inline-flex items-center gap-0.5 mt-0.5">
                      Abrir <ExternalLink className="w-2.5 h-2.5" />
                    </span>
                  </Link>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* FILTERS & UNIFIED INTEGRATED LEDGER */}
        <Card className="border border-slate-200 bg-white rounded-2xl shadow-sm overflow-hidden">
          <CardContent className="p-5 space-y-4 border-b border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#00D492]" />
                Extrato Integrado de Movimentações ({filteredEntries.length})
              </h2>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "HOJE", label: "Hoje" },
                  { key: "MES_ATUAL", label: "Este Mês" },
                  { key: "MES_ANTERIOR", label: "Mês Passado" },
                  { key: "ULTIMOS_30", label: "Últ. 30 dias" },
                  { key: "PROXIMOS_30", label: "Próx. 30 dias" },
                  { key: "ANO_ATUAL", label: "Ano" },
                  { key: "TUDO", label: "Tudo" }
                ].map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handleApplyPreset(p.key as typeof periodPreset)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer",
                      periodPreset === p.key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filter Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">
                  Buscar Lançamento
                </label>
                <Input
                  type="text"
                  placeholder="Cliente, fornecedor, corretor PJ, banco..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-[36px] bg-white border-slate-200 text-[11px] font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">
                  Conta Bancária
                </label>
                <select
                  value={selectedAccountFilter}
                  onChange={(e) => setSelectedAccountFilter(e.target.value)}
                  className="h-[36px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-300"
                >
                  <option value="TODAS">TODAS AS CONTAS</option>
                  <option value="SEM_CONTA">SEM CONTA VINCULADA</option>
                  {bankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.nome} ({acc.banco})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">
                  Módulo de Origem
                </label>
                <select
                  value={selectedSourceFilter}
                  onChange={(e) => setSelectedSourceFilter(e.target.value)}
                  className="h-[36px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-300"
                >
                  <option value="TODAS">TODAS AS ORIGENS</option>
                  <option value="CONTAS_RECEBER">CONTAS A RECEBER</option>
                  <option value="CONTAS_PAGAR">CONTAS A PAGAR</option>
                  <option value="PAGAMENTOS_PJ">PAGAMENTOS PJ</option>
                  <option value="MANUAL">BANCO / MANUAL</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">
                  Data Inicial
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setPeriodPreset("CUSTOM")
                    setStartDate(e.target.value)
                  }}
                  className="h-[36px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-300"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1 block">
                  Data Final
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setPeriodPreset("CUSTOM")
                    setEndDate(e.target.value)
                  }}
                  className="h-[36px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-300"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "TODOS", label: "Todos" },
                  { key: "REALIZADO", label: "Realizados (Caixa)" },
                  { key: "PREVISTO", label: "Previstos (A Receber / A Pagar)" },
                  { key: "ATRASADO", label: "Em Atraso" }
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSelectedStatusTab(t.key as typeof selectedStatusTab)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border transition-colors cursor-pointer",
                      selectedStatusTab === t.key
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                        : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSearchTerm("")
                    setSelectedAccountFilter("TODAS")
                    setSelectedSourceFilter("TODAS")
                    setSelectedStatusTab("TODOS")
                    handleApplyPreset("MES_ATUAL")
                  }}
                  className="h-9 px-3.5 text-[10px] font-bold uppercase tracking-wider border-slate-200 text-slate-600 rounded-lg cursor-pointer gap-1"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Limpar
                </Button>
                <Button
                  type="button"
                  onClick={handleExportExcel}
                  className="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider rounded-lg cursor-pointer gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Exportar Excel
                </Button>
              </div>
            </div>
          </CardContent>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-100">
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">
                    Data
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">
                    Origem
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">
                    Descrição / Favorecido
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">
                    Conta Bancária Vinculada
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-right">
                    Valor
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-center">
                    Status
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-center">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-xs font-bold">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Integrando saldos bancários, Contas a Receber, Contas a Pagar e Pagamentos PJ...
                      </span>
                    </td>
                  </tr>
                ) : paginatedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-14 text-center text-slate-400 text-xs font-medium">
                      Nenhuma movimentação encontrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  paginatedEntries.map((entry) => {
                    const isPositive =
                      entry.direction === "ENTRADA" || (entry.direction === "TRANSFERENCIA" && !entry.isTransferOut)
                    return (
                      <tr key={entry.uid} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3.5 text-[11.5px] font-bold text-slate-700 whitespace-nowrap tabular-nums">
                          {formatShortDate(entry.date)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">{getSourceBadge(entry.source)}</td>
                        <td className="px-4 py-3.5 min-w-[230px]">
                          <div className="flex items-center gap-2">
                            {isPositive ? (
                              <ArrowUpRight className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <ArrowDownRight className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                            <div>
                              <p className="text-[12px] font-extrabold text-slate-900 leading-tight">{entry.title}</p>
                              <p className="text-[10.5px] text-slate-500 mt-0.5">
                                {entry.category} • {entry.subtitle}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {entry.source === "MANUAL" ? (
                            <span className="text-[11px] font-bold text-slate-700">
                              {bankAccounts.find((a) => a.id === entry.accountId)?.nome || "Conta removida"}
                            </span>
                          ) : (
                            <select
                              value={entry.accountId}
                              onChange={(e) => handleAssignAccountToEntry(entry.uid, e.target.value)}
                              className="h-7 text-[10.5px] font-bold border border-slate-200 rounded-md bg-white px-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-300 max-w-[180px]"
                            >
                              <option value="">Sem conta vinculada</option>
                              {bankAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.nome}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td
                          className={cn(
                            "px-4 py-3.5 text-right text-[12px] font-black tabular-nums whitespace-nowrap",
                            isPositive ? "text-emerald-600" : "text-rose-600"
                          )}
                        >
                          {isPositive ? "+ " : "- "}
                          {formatBRL(entry.amount)}
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <span
                            className={cn(
                              "px-2.5 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase tracking-wider",
                              entry.status === "REALIZADO"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : entry.status === "ATRASADO"
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : "bg-amber-50 text-amber-700 border border-amber-200"
                            )}
                          >
                            {entry.rawStatusLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          {entry.source === "CONTAS_PAGAR" ? (
                            <button
                              type="button"
                              onClick={() => handleToggleBillPaid(entry.sourceId)}
                              className={cn(
                                "px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer",
                                entry.status === "REALIZADO"
                                  ? "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                  : "bg-emerald-600 text-white hover:bg-emerald-700"
                              )}
                            >
                              {entry.status === "REALIZADO" ? "Reabrir" : "Baixar Pago"}
                            </button>
                          ) : entry.source === "MANUAL" ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteManualMovement(entry.sourceId)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Excluir lançamento manual"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : entry.sourceRef ? (
                            <Link
                              href={entry.sourceRef}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-slate-900"
                            >
                              Ver origem <ExternalLink className="w-3 h-3" />
                            </Link>
                          ) : (
                            <span className="text-[10px] text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-500">
                Página {currentPage} de {totalPages} ({filteredEntries.length} registros)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      </main>

      {/* MODAL: NOVA / EDITAR CONTA BANCÁRIA */}
      {isAccountModalOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4"
          onClick={() => setIsAccountModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#171717] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">
                  {editingAccount ? "Editar Conta Bancária" : "Cadastrar Conta Bancária"}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Configure os dados e o saldo de referência da conta da empresa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBankAccount} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    Nome da Conta *
                  </label>
                  <Input
                    required
                    placeholder="Ex: Itaú Matriz PJ"
                    value={accNome}
                    onChange={(e) => setAccNome(e.target.value)}
                    className="h-9 text-xs font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    Instituição Bancária
                  </label>
                  <select
                    value={accBanco}
                    onChange={(e) => setAccBanco(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                  >
                    {BANK_INSTITUTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Tipo</label>
                  <select
                    value={accTipo}
                    onChange={(e) => setAccTipo(e.target.value as BankAccountType)}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="CORRENTE">Conta Corrente</option>
                    <option value="PAGAMENTO">Conta Digital</option>
                    <option value="RESERVA">Reserva / Aplic.</option>
                    <option value="CAIXA">Caixa Físico</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Agência</label>
                  <Input
                    placeholder="0001"
                    value={accAgencia}
                    onChange={(e) => setAccAgencia(e.target.value)}
                    className="h-9 text-xs font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Conta</label>
                  <Input
                    placeholder="12345-6"
                    value={accConta}
                    onChange={(e) => setAccConta(e.target.value)}
                    className="h-9 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    Saldo Base Informado (R$)
                  </label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={accSaldoInicial}
                    onChange={(e) => setAccSaldoInicial(e.target.value)}
                    className="h-9 text-xs font-black text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    Data de Referência do Saldo
                  </label>
                  <input
                    type="date"
                    value={accDataRef}
                    onChange={(e) => setAccDataRef(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block">
                  Cor de Identificação
                </label>
                <div className="flex items-center gap-2">
                  {ACCOUNT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccCor(c)}
                      className={cn(
                        "w-6 h-6 rounded-full cursor-pointer transition-transform",
                        accCor === c ? "ring-2 ring-offset-2 ring-slate-900 scale-110" : "opacity-80 hover:opacity-100"
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accDefaultReceb}
                    onChange={(e) => setAccDefaultReceb(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Conta padrão para Recebimentos (Contas a Receber)
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accDefaultPag}
                    onChange={(e) => setAccDefaultPag(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Conta padrão para Pagamentos (Contas a Pagar e PJ)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setIsAccountModalOpen(false)} className="cursor-pointer text-xs font-bold">
                  Cancelar
                </Button>
                <Button type="submit" className="bg-[#171717] hover:bg-[#171717]/90 text-white text-xs font-black uppercase tracking-wider cursor-pointer">
                  {editingAccount ? "Salvar Alterações" : "Cadastrar Conta"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONCILIAR SALDO REAL */}
      {reconcileTargetAccount && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4"
          onClick={() => setReconcileTargetAccount(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#171717] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">Conciliar Saldo Bancário</h3>
                <p className="text-[11px] text-slate-300 mt-0.5">{reconcileTargetAccount.nome}</p>
              </div>
              <button type="button" onClick={() => setReconcileTargetAccount(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReconciliation} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  Saldo Real no Extrato Bancário (R$) *
                </label>
                <Input
                  type="text"
                  inputMode="decimal"
                  required
                  value={reconcileRealBalanceInput}
                  onChange={(e) => setReconcileRealBalanceInput(e.target.value)}
                  className="h-10 text-base font-black text-slate-900"
                />
                <p className="text-[11px] text-slate-500">
                  O sistema calculará automaticamente a diferença e gerará um ajuste de conciliação no extrato.
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  Data da Conciliação
                </label>
                <input
                  type="date"
                  value={reconcileDate}
                  onChange={(e) => setReconcileDate(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  Observação (opcional)
                </label>
                <Input
                  placeholder="Ex: Conferência extrato Itaú"
                  value={reconcileObs}
                  onChange={(e) => setReconcileObs(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setReconcileTargetAccount(null)} className="cursor-pointer text-xs font-bold">
                  Cancelar
                </Button>
                <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider cursor-pointer">
                  Confirmar Conciliação
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NOVA MOVIMENTAÇÃO / TRANSFERÊNCIA BANCÁRIA */}
      {isMovementModalOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4"
          onClick={() => setIsMovementModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#171717] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">
                  Lançamento / Transferência Bancária
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Registre aportes, tarifas, retiradas ou transferências entre contas da empresa.
                </p>
              </div>
              <button type="button" onClick={() => setIsMovementModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManualMovement} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: "ENTRADA", label: "Entrada (+)" },
                  { key: "SAIDA", label: "Saída (-)" },
                  { key: "TRANSFERENCIA", label: "Transferência" }
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setMovTipo(opt.key as typeof movTipo)}
                    className={cn(
                      "py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all cursor-pointer",
                      movTipo === opt.key
                        ? "bg-slate-900 border-slate-900 text-white"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    {movTipo === "TRANSFERENCIA" ? "Conta de Origem *" : "Conta Bancária *"}
                  </label>
                  <select
                    value={movContaId}
                    onChange={(e) => setMovContaId(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                  >
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nome} ({acc.banco})
                      </option>
                    ))}
                  </select>
                </div>

                {movTipo === "TRANSFERENCIA" ? (
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                      Conta de Destino *
                    </label>
                    <select
                      value={movContaDestinoId}
                      onChange={(e) => setMovContaDestinoId(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                    >
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.nome} ({acc.banco})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                      Categoria
                    </label>
                    <select
                      value={movCategoria}
                      onChange={(e) => setMovCategoria(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                    >
                      {MANUAL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    Valor (R$) *
                  </label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0,00"
                    value={movValor}
                    onChange={(e) => setMovValor(e.target.value)}
                    className="h-9 text-xs font-black text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Data *</label>
                  <input
                    type="date"
                    required
                    value={movData}
                    onChange={(e) => setMovData(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  Descrição
                </label>
                <Input
                  placeholder="Ex: Aporte de capital ou tarifa mensal"
                  value={movDescricao}
                  onChange={(e) => setMovDescricao(e.target.value)}
                  className="h-9 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  Observações
                </label>
                <Input
                  placeholder="Detalhes adicionais..."
                  value={movObs}
                  onChange={(e) => setMovObs(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setIsMovementModalOpen(false)} className="cursor-pointer text-xs font-bold">
                  Cancelar
                </Button>
                <Button type="submit" className="bg-[#171717] hover:bg-[#171717]/90 text-white text-xs font-black uppercase tracking-wider cursor-pointer">
                  Registrar Movimentação
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
